package com.interview;

import com.interview.QuestionBank.Question;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;

/**
 * 大模型客户端：封装对智谱 GLM（OpenAI 兼容接口）的调用。
 * askAI(prompt) 给追问和 /api/ask 用，失败降级演示模式，不影响流程。
 * report() 单独做严格处理：重试 → 校验 → 留日志 → 兜底，且兜底只标 fallback 不标 real。
 */
@Component
public class AiClient {
    private static final Logger log = LoggerFactory.getLogger(AiClient.class);
    private final AppConfig config;
    private final ObjectMapper mapper = new ObjectMapper();
    // 建连超时放宽到 30 秒，避免网络慢时过早失败；单次请求总超时见 callModel 的 60 秒
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(30)).build();

    public AiClient(AppConfig config) {
        this.config = config;
    }

    /** 模型调用异常：带 HTTP 状态码和原始返回片段，便于日志定位 */
    private static class ModelCallException extends Exception {
        private final int status;
        private final String rawBody;

        ModelCallException(String message, int status, String rawBody) {
            super(message);
            this.status = status;
            this.rawBody = rawBody == null ? "" : rawBody;
        }

        int status() { return status; }
        String rawBody() { return rawBody; }
    }

    /**
     * 真正发 HTTP 调模型：成功返回 content；失败抛异常（带状态码和原文）。
     * 这里绝不静默降级——要不要降级由调用方决定。
     */
    private String callModel(String prompt) throws ModelCallException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", config.getModel());
        body.put("messages", List.of(Map.of("role", "user", "content", prompt)));
        body.put("temperature", 0); // 评分场景要稳定，关闭随机性

        String json;
        try {
            json = mapper.writeValueAsString(body);
        } catch (Exception e) {
            throw new ModelCallException("请求体序列化失败: " + e.getMessage(), -1, "");
        }

        HttpRequest req;
        try {
            req = HttpRequest.newBuilder()
                    .uri(URI.create(config.getApiUrl()))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + config.getApiKey())
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();
        } catch (Exception e) {
            throw new ModelCallException("请求构造失败: " + e.getMessage(), -1, "");
        }

        HttpResponse<String> resp;
        try {
            resp = http.send(req, HttpResponse.BodyHandlers.ofString());
        } catch (Exception e) {
            throw new ModelCallException("网络请求失败: " + e.getMessage(), -1, "");
        }

        int status = resp.statusCode();
        String raw = resp.body() == null ? "" : resp.body();
        if (status < 200 || status >= 300) {
            throw new ModelCallException("HTTP 状态码 " + status, status, raw);
        }

        JsonNode root;
        try {
            root = mapper.readTree(raw);
        } catch (Exception e) {
            throw new ModelCallException("响应不是合法 JSON: " + e.getMessage(), status, raw);
        }
        String content = root.path("choices").path(0).path("message").path("content").asText();
        if (content == null || content.isBlank()) {
            throw new ModelCallException("响应缺少 choices[0].message.content", status, raw);
        }
        return content;
    }

    /** 通用模型调用函数：追问和 /api/ask 用；失败降级演示，不影响面试流程 */
    public String askAI(String prompt) {
        if (config.isDemoMode()) {
            return demoReply(prompt);
        }
        try {
            return callModel(prompt);
        } catch (ModelCallException e) {
            System.out.println("[AI] 追问调用失败，降级演示模式：HTTP=" + e.status() + " " + e.getMessage());
            return demoReply(prompt);
        }
    }

    /** 演示模式的回复：追问给固定句，评分给空对象（report 已不走 askAI，留作兼容） */
    private String demoReply(String prompt) {
        if (prompt.contains("评分") || prompt.contains("报告") || prompt.contains("JSON")) {
            return "{}";
        }
        return "那你在实际项目中是怎么处理的？能具体说说吗？";
    }

    /** 生成追问：根据题目和学生回答，让 AI 追问一句。真实模式交给模型；演示模式用模板。 */
    public String followUp(String job, String question, String answer) {
        if (config.isDemoMode()) {
            if (answer == null || answer.isBlank()) return "这道题你先说说自己的理解？";
            return "明白了。那" + question.replace("？", "") + "，你能再深入讲讲其中的关键点吗？";
        }
        String prompt = "你是" + ("java".equals(job) ? "Java 后端" : "Web 前端") + "技术面试官。"
                + "刚才问了：" + question + "\n学生回答：" + answer
                + "\n请针对他的回答追问一句，挖掘他的真实理解，只输出这一句追问。";
        return askAI(prompt);
    }

    /**
     * 生成评分报告：四个维度 + 亮点不足建议 + 可追溯证据字段。
     * 真实模式：最多重试 2 次 → 解析校验 → 成功才标 real；
     *          两次失败则走本地规则兜底并标 fallback（绝不伪装成 real）。
     */
    public Map<String, Object> report(String job, List<Map<String, String>> answers, QuestionBank bank) {
        if (!config.isDemoMode()) {
            String prompt = buildReportPrompt(job, answers, bank);
            for (int attempt = 1; attempt <= 2; attempt++) {
                String rawForLog = "";
                try {
                    String content = callModel(prompt);
                    String cleaned = content.replaceAll("(?s)^```json\\s*", "")
                            .replaceAll("(?s)```\\s*$", "").trim();
                    rawForLog = cleaned;
                    JsonNode node = mapper.readTree(cleaned);
                    @SuppressWarnings("unchecked")
                    Map<String, Object> result = mapper.convertValue(node, Map.class);
                    validateReport(result); // 空结果算失败，不能当成功返回
                    overrideKnowledgeWithReference(result, answers, bank, job); // 止血：knowledge 用题库本题 reference 原文，杜绝模型编造
                    result.put("mode", "real"); // 只有真实模型返回且校验通过才标 real
                    return result;
                } catch (Exception e) {
                    int status = (e instanceof ModelCallException mce) ? mce.status() : -1;
                    String raw = (e instanceof ModelCallException mce) ? mce.rawBody() : rawForLog;
                    log.error("[AI评分] 第 {}/2 次失败 | HTTP={} | 原因={} | 原始片段={}",
                            attempt, status, e.getMessage(), clip(raw));
                    if (attempt < 2) {
                        try {
                            Thread.sleep(1000);
                        } catch (InterruptedException ie) {
                            Thread.currentThread().interrupt();
                        }
                    }
                }
            }
            log.error("[AI评分] 两次真实调用均失败，切换本地规则兜底（mode=fallback）；本次分数非大模型生成，禁止对外称真实评分");
            @SuppressWarnings("unchecked")
            Map<String, Object> result = demoReport(job, answers, bank);
            result.put("mode", "fallback");
            capFallbackScores(result); // 规则分封顶 50，避免"AI 挂了分反而更高"
            return result;
        }
        return demoReport(job, answers, bank);
    }

    /**
     * 兜底分封顶 50：规则只能数关键词命中，没有能力判断技术正确性，
     * 给高分是虚高。封顶后视觉上就能区分：绿标 real 是真模型分，红标 fallback 是规则参考分。
     */
    @SuppressWarnings("unchecked")
    private void capFallbackScores(Map<String, Object> result) {
        Object scoresObj = result.get("scores");
        if (scoresObj instanceof Map) {
            Map<String, Object> scores = (Map<String, Object>) scoresObj;
            for (Map.Entry<String, Object> e : scores.entrySet()) {
                if (e.getValue() instanceof Number) {
                    e.setValue(Math.min(50, ((Number) e.getValue()).intValue()));
                }
            }
        }
        result.put("scoreNote", "规则参考分，范围 0~50，不可与真实模型分直接比较");
    }

    /** ② 解析后必须校验：scores 缺失或为空一律算失败 */
    private void validateReport(Map<String, Object> result) {
        if (result == null) {
            throw new IllegalStateException("模型返回为空");
        }
        Object scoresObj = result.get("scores");
        if (!(scoresObj instanceof Map) || ((Map<?, ?>) scoresObj).isEmpty()) {
            throw new IllegalStateException("模型返回缺少有效的 scores 字段: " + result);
        }
    }

    /**
     * 止血（12/17）：真实模式下，模型自由生成的 evidence[].knowledge 会编造知识条目
     * （如"Java 基本数据类型，引用类型"这种题库里不存在的话）。用本题题干去题库找到
     * reference 原文覆盖，保证"命中知识条目"可对照 questions.json 核对。
     * 共存关键：若 evidence 已带 knowledgeId（A 的 id 回填链路生效），跳过覆盖、保留 A 回填的真实条目，
     * 两边不互相盖掉。不能用"knowledge 是否为空"判断——模型编的内容非空，那样兜底永不触发。
     * 字段名 knowledge 不变，前端零改动；只处理真实模式成功返回，兜底模式本来就用 reference。
     * 不碰 buildReportPrompt（D 负责），不碰重试/校验/fallback 封顶/temperature 等稳定性逻辑。
     */
    @SuppressWarnings("unchecked")
    private void overrideKnowledgeWithReference(Map<String, Object> result,
                                                List<Map<String, String>> answers,
                                                QuestionBank bank, String job) {
        Object evObj = result.get("evidence");
        if (!(evObj instanceof List<?> evList) || answers == null) return;
        List<Question> pool = bank.byJob(job);
        for (Object item : evList) {
            if (!(item instanceof Map<?, ?>)) continue;
            Map<String, Object> ev = (Map<String, Object>) item;
            // A 的 knowledgeId 回填链路生效时跳过，避免抹掉 A 回填的真实条目
            Object kid = ev.get("knowledgeId");
            String kidStr = kid == null ? "" : String.valueOf(kid).trim();
            if (!kidStr.isEmpty() && !"null".equalsIgnoreCase(kidStr)) continue;
            String q = ev.get("question") == null ? "" : String.valueOf(ev.get("question"));
            Question matched = findQuestionByText(pool, q);
            if (matched != null) {
                ev.put("knowledge", matched.reference());
            }
        }
    }

    /** 按题干文本在题库里找对应题：先精确相等，再互相包含（兼顾模型回填题干时的小改写） */
    private Question findQuestionByText(List<Question> pool, String q) {
        if (q == null || q.isBlank()) return null;
        for (Question item : pool) {
            if (q.equals(item.question())) return item;
        }
        for (Question item : pool) {
            if (q.contains(item.question()) || item.question().contains(q)) return item;
        }
        return null;
    }

    /** 日志里的原始返回只留片段，避免整段刷屏 */
    private static String clip(String s) {
        if (s == null || s.isEmpty()) return "(空)";
        String compact = s.replaceAll("\\s+", " ").trim();
        return compact.length() <= 200 ? compact : compact.substring(0, 200) + "…(截断)";
    }

    /** 组装评分 Prompt */
    private String buildReportPrompt(String job, List<Map<String, String>> answers, QuestionBank bank) {
        StringBuilder sb = new StringBuilder();
        sb.append("你是技术面试官，请评估学生的面试回答，只输出 JSON，不要多余文字。\n");
        sb.append("岗位：").append("java".equals(job) ? "Java 后端" : "Web 前端").append("\n");
        sb.append("回答记录：\n");
        for (Map<String, String> a : answers) {
            sb.append("题目：").append(a.get("q")).append("\n回答：").append(a.get("a")).append("\n");
        }
        sb.append("请输出如下 JSON 结构：\n");
        sb.append("{\"scores\":{\"technical\":0,\"depth\":0,\"logic\":0,\"match\":0},");
        sb.append("\"highlights\":[\"亮点\"],\"weaknesses\":[\"不足\"],\"suggestions\":[\"建议\"],");
        sb.append("\"evidence\":[{\"question\":\"题目\",\"quote\":\"学生原话片段\",\"reason\":\"扣分理由\",\"weakPoint\":\"薄弱知识点\",\"knowledge\":\"命中的知识库条目\"}]}\n");
        sb.append("评分 0-100，必须基于学生回答的真实内容，不虚构。");
        return sb.toString();
    }

    /** 本地规则评分（演示/兜底共用）：按知识库命中判断内容质量，空白为 0 分 */
    @SuppressWarnings("unchecked")
    private Map<String, Object> demoReport(String job, List<Map<String, String>> answers, QuestionBank bank) {
        int totalScore = 0;
        int count = 0;
        List<Map<String, Object>> evidence = new ArrayList<>();

        if (answers != null) {
            for (Map<String, String> a : answers) {
                String q = a.getOrDefault("q", "");
                String ans = a.getOrDefault("a", "");
                count++;

                boolean blank = ans.isBlank();
                List<Question> hits = blank ? List.of() : bank.retrieve(job, ans, 2);
                int hitCount = hits.size();

                int score;
                if (blank) {
                    score = 0;
                } else if (hitCount == 0) {
                    score = 5;
                } else {
                    score = Math.min(95, 55 + hitCount * 12 + Math.min(20, ans.length() / 5));
                }
                totalScore += score;

                System.out.println("[检索] 题目《" + q + "》→ 命中知识库 " + hitCount + " 条："
                        + (hits.isEmpty() ? "无" : hits.stream().map(Question::point).toList()));

                Map<String, Object> ev = new LinkedHashMap<>();
                ev.put("question", q);
                ev.put("quote", ans.length() > 30 ? ans.substring(0, 30) + "…" : ans);
                ev.put("reason", blank ? "回答为空" : (hitCount == 0 ? "回答未覆盖核心考点" : "涵盖了部分考点，可进一步深入"));
                ev.put("weakPoint", hits.isEmpty() ? "相关基础知识" : hits.get(0).point());
                ev.put("knowledge", hits.isEmpty() ? "（无命中）" : hits.get(0).reference());
                evidence.add(ev);
            }
        }

        int avg = count == 0 ? 0 : totalScore / count;
        Map<String, Integer> scores = new LinkedHashMap<>();
        scores.put("technical", clamp(avg));
        scores.put("depth", clamp(avg - 5));
        scores.put("logic", clamp(avg + 3));
        scores.put("match", clamp(avg));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("scores", scores);
        result.put("highlights", avg >= 60 ? List.of("能够围绕核心考点展开回答", "表达思路较清晰") : List.of("参与了完整的面试流程"));
        result.put("weaknesses", avg < 60 ? List.of("回答较少涉及核心技术细节", "知识深度有待加强") : List.of("部分技术点可进一步深入"));
        result.put("suggestions", List.of("围绕岗位核心技术栈系统复习", "用 STAR 法则组织项目类回答", "多结合实际项目讲清技术选型原因"));
        result.put("evidence", evidence);
        result.put("mode", "demo");
        return result;
    }

    private int clamp(int v) {
        return Math.max(0, Math.min(100, v));
    }
}
