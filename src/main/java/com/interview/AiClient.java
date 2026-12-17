package com.interview;

import com.interview.QuestionBank.Question;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;

/**
 * 大模型客户端：封装对 DeepSeek 的调用。
 * 对外提供一个统一方法 askAI(prompt)，对话和评分都复用它（对应分工里 B 的 askAI 函数）。
 * 没配 API Key 时自动走【演示模式】，用模拟数据让整套流程照样能跑、能演示。
 */
@Component
public class AiClient {
    private final AppConfig config;
    private final KnowledgeRetriever retriever;
    private final ObjectMapper mapper = new ObjectMapper();
    private final ReportValidator validator = new ReportValidator();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    public AiClient(AppConfig config, KnowledgeRetriever retriever) {
        this.config = config;
        this.retriever = retriever;
    }

    /**
     * 通用模型调用函数：发一段 Prompt，拿回模型回复文本。
     * 这是 B 提供给 D 的核心接口，D 的对话和评分逻辑都通过它间接调用模型。
     */
    public String askAI(String prompt) {
        if (config.isDemoMode()) {
            return demoReply(prompt);
        }
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", config.getModel());
            body.put("messages", List.of(Map.of("role", "user", "content", prompt)));
            body.put("temperature", 0.7);
            String json = mapper.writeValueAsString(body);

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(config.getApiUrl()))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + config.getApiKey())
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();

            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            JsonNode root = mapper.readTree(resp.body());
            return root.path("choices").path(0).path("message").path("content").asText();
        } catch (Exception e) {
            System.out.println("[AI] 真实模型调用失败，降级为演示模式：" + e.getMessage());
            return demoReply(prompt);
        }
    }

    /** 演示模式：根据 Prompt 里是否含"评分/报告"关键词，返回不同的模拟内容 */
    private String demoReply(String prompt) {
        if (prompt.contains("评分") || prompt.contains("报告") || prompt.contains("JSON")) {
            return "{}"; // 评分在 report 方法里单独用演示逻辑生成
        }
        return "那你在实际项目中是怎么处理的？能具体说说吗？";
    }

    /**
     * 生成追问：根据题目和学生回答，让 AI 追问一句。
     * 真实模式交给模型；演示模式按回答内容给一句固定的追问。
     */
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
     * 返回的是 Map，Spring 会自动转成 JSON 给前端。
     */
    public Map<String, Object> report(String job, List<Map<String, String>> answers, QuestionBank bank) {
        // ---- 真实模式：先检索命中条目，让模型按固定 JSON 输出，再由校验器核对分数与引用范围 ----
        if (!config.isDemoMode()) {
            List<List<KnowledgeItem>> khitsByAnswer = new ArrayList<>();
            Set<String> allowedIds = new HashSet<>();
            for (Map<String, String> a : answers) {
                String q = a.getOrDefault("q", "");
                String ans = a.getOrDefault("a", "");
                List<KnowledgeItem> khits = retriever.search(job, q, ans, 2);
                khitsByAnswer.add(khits);
                khits.forEach(k -> allowedIds.add(k.id()));
            }
            String prompt = buildReportPrompt(job, answers, bank, khitsByAnswer);
            try {
                String text = askAI(prompt);
                String cleaned = stripCodeFence(text);
                JsonNode node = mapper.readTree(cleaned);
                Map<String, Object> result = validator.validate(node, allowedIds);
                result.put("mode", "real"); // 明确标记真实 AI 模式，前端按此字段判断（演示模式为 demo）
                return result;
            } catch (Exception e) {
                // 解析或校验失败：返回明确错误，不降级伪造一份评分报告
                System.out.println("[AI] 报告校验/解析失败：" + e.getMessage());
                Map<String, Object> err = new LinkedHashMap<>();
                err.put("error", "模型评分结果不可用：" + e.getMessage());
                err.put("code", 400);
                err.put("mode", "real");
                return err;
            }
        }

        // ---- 演示模式：按【内容质量】打分，不再按字数 ----
        return demoReport(job, answers, bank);
    }

    /** 组装评分 Prompt：先注入本题检索命中的题库考点和知识条目，再附学生回答；knowledge 只能引用命中条目 */
    private String buildReportPrompt(String job, List<Map<String, String>> answers, QuestionBank bank,
                                     List<List<KnowledgeItem>> khitsByAnswer) {
        StringBuilder sb = new StringBuilder();
        sb.append("你是技术面试官，请评估学生的面试回答，只输出 JSON，不要多余文字。\n");
        sb.append("岗位：").append("java".equals(job) ? "Java 后端" : "Web 前端").append("\n\n");

        // 检索增强：把每题真实命中的题库考点和知识条目列给模型，作为评分和 knowledge 字段的唯一依据
        sb.append("【可参考的知识库条目】（评分依据和 evidence.knowledge / knowledgeId 只能引用下面给出的条目，禁止自行编造；无命中就填“（无命中）”，knowledgeId 留空）\n");
        for (int i = 0; i < answers.size(); i++) {
            Map<String, String> a = answers.get(i);
            String q = a.getOrDefault("q", "");
            String ans = a.getOrDefault("a", "");
            List<Question> hits = bank.retrieve(job, ans, 2);
            List<KnowledgeItem> khits = i < khitsByAnswer.size() ? khitsByAnswer.get(i) : List.of();
            sb.append("题目：").append(q).append("\n");
            if (hits.isEmpty() && khits.isEmpty()) {
                sb.append("命中条目：（无命中）\n");
            } else {
                for (Question h : hits) {
                    sb.append("- 题库考点：").append(h.point()).append("；依据：").append(h.reference()).append("\n");
                }
                for (KnowledgeItem k : khits) {
                    sb.append("- 知识条目 id：").append(k.id()).append("；标题：").append(k.title())
                            .append("；回答要点：").append(k.answer()).append("\n");
                }
            }
            sb.append("\n");
        }

        sb.append("【学生回答记录】\n");
        for (Map<String, String> a : answers) {
            sb.append("题目：").append(a.get("q")).append("\n回答：").append(a.get("a")).append("\n");
        }
        sb.append("请输出如下 JSON 结构：\n");
        sb.append("{\"scores\":{\"technical\":0,\"depth\":0,\"logic\":0,\"match\":0},");
        sb.append("\"highlights\":[\"亮点\"],\"weaknesses\":[\"不足\"],\"suggestions\":[\"建议\"],");
        sb.append("\"evidence\":[{\"question\":\"题目\",\"quote\":\"学生原话片段\",\"reason\":\"评分理由\",\"weakPoint\":\"薄弱知识点\",\"knowledgeId\":\"命中条目 id，无命中留空\",\"knowledge\":\"命中的知识库条目，无命中则填（无命中）\"}]}\n");
        sb.append("分数为 0-100 的整数，四维要有区分度；必须基于学生回答的真实内容，不虚构。\n");
        return sb.toString();
    }

    /** 去掉模型回复首尾可能包裹的 ```json ... ``` 代码块标记 */
    private String stripCodeFence(String text) {
        if (text == null) {
            return "";
        }
        return text.replaceAll("(?s)^```json\\s*", "").replaceAll("(?s)```\\s*$", "").trim();
    }

    /** 演示模式的评分：按关键词命中判断内容质量，全答"不知道"只会得低分 */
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

                // 边界：只有空白/全空格算无效回答，其余一律交给检索评分逻辑判断
                boolean blank = ans.isBlank();

                // 用检索命中数衡量内容质量（命中知识越多的题目，答得越具体）
                List<Question> hits = blank ? List.of() : bank.retrieve(job, ans, 2);
                List<KnowledgeItem> khits = blank ? List.of() : retriever.search(job, q, ans, 2);
                int hitCount = hits.size() + khits.size();

                // 打分：空白 0 分；零命中（如"不知道"）自然落到低分 5；
                // 有命中则基础分 55 + 每个命中知识点加 12 分，上限 95
                int score;
                if (blank) {
                    score = 0;
                } else if (hitCount == 0) {
                    score = 5;
                } else {
                    score = Math.min(95, 55 + hitCount * 12 + Math.min(20, ans.length() / 5));
                }
                totalScore += score;

                // 检索日志：证明知识库真的参与了生成
                System.out.println("[检索] 题目《" + q + "》→ 命中知识库 " + hitCount + " 条："
                        + (hits.isEmpty() ? "无" : hits.stream().map(Question::point).toList()));

                // 可追溯证据字段：优先展示独立知识条目，回退到题库考点
                String weakPoint = !khits.isEmpty() ? khits.get(0).topic()
                        : (!hits.isEmpty() ? hits.get(0).point() : "相关基础知识");
                String knowledge = !khits.isEmpty() ? khits.get(0).answer()
                        : (!hits.isEmpty() ? hits.get(0).reference() : "（无命中）");
                Map<String, Object> ev = new LinkedHashMap<>();
                ev.put("question", q);
                ev.put("quote", ans.length() > 30 ? ans.substring(0, 30) + "…" : ans);
                ev.put("reason", blank ? "回答为空" : (hitCount == 0 ? "回答未覆盖核心考点" : "涵盖了部分考点，可进一步深入"));
                ev.put("weakPoint", weakPoint);
                ev.put("knowledge", knowledge);
                evidence.add(ev);
            }
        }

        int avg = count == 0 ? 0 : totalScore / count;
        // 四个维度围绕平均分做微调，让报告看起来有区分度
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
