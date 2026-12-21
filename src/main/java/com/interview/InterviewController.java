package com.interview;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.*;

/**
 * REST API 控制器：前端通过 HTTP 调用这些接口。
 * @RestController 表示这个类处理网页请求；Spring 自动把返回的对象转成 JSON（不用手写序列化）。
 */
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*") // 允许前端跨域访问（本地开发用；上线可收紧为具体域名）
public class InterviewController {

    private final QuestionBank bank;
    private final AiClient ai;
    private final ReportStore store;

    public InterviewController(QuestionBank bank, AiClient ai, ReportStore store) {
        this.bank = bank;
        this.ai = ai;
        this.store = store;
    }

    /** 1. 获取岗位列表 */
    @GetMapping("/jobs")
    public Map<String, Object> jobs() {
        return Map.of("jobs", List.of(
                Map.of("id", "java", "name", "Java 后端"),
                Map.of("id", "web", "name", "Web 前端")
        ));
    }

    /**
     * 2. 获取某岗位的公开题目字段。
     * reference 是内部评分依据，不能通过题目接口下发给前端。
     */
    @GetMapping("/questions")
    public Map<String, Object> questions(@RequestParam(defaultValue = "java") String job) {
        List<Map<String, String>> publicQuestions = bank.byJob(job).stream()
                .map(q -> Map.of(
                        "id", q.id(),
                        "question", q.question(),
                        "point", q.point()
                ))
                .toList();
        return Map.of("job", job, "questions", publicQuestions);
    }

    /** 3. AI 追问：前端传题目和回答，返回一句追问 */
    @PostMapping("/chat")
    public Map<String, Object> chat(@RequestBody Map<String, String> req) {
        String job = req.getOrDefault("job", "java");
        String question = req.getOrDefault("question", "");
        String answer = req.getOrDefault("answer", "");
        String history = req.getOrDefault("history", "");
        String followUp = ai.followUp(job, question, answer, history);
        return Map.of("followUp", followUp);
    }

    /** 4. 生成评分报告：前端传回答列表，返回结构化报告（含证据字段） */
    @PostMapping("/report")
    public ResponseEntity<Map<String, Object>> report(@RequestBody ReportRequest req) {
        String job = req.job() == null || req.job().isBlank() ? "java" : req.job().trim().toLowerCase(Locale.ROOT);
        // 岗位只允许 java / web：非法值直接 400，避免被静默当成 Web 前端评分
        if (!"java".equals(job) && !"web".equals(job)) {
            return badReportRequest("job 只允许 java 或 web，收到：" + req.job());
        }
        // 空 answers 直接 400：否则模型会对着空白材料编出一份有分数的报告（问题 17）
        if (req.answers() == null || req.answers().isEmpty()) {
            return badReportRequest("answers 不能为空，至少要有一道题的作答。");
        }
        // 把请求里的 Answer 对象逐个转成 Map（q=题目, a=回答），类型安全，不会强转崩掉
        List<Map<String, String>> answers = new ArrayList<>();
        // 追问轮次扁平化：每轮带题号(qi)、轮号(ti)、追问(q)、回答(a)，供一次性汇总点评。
        // 老前端不传 turns 时这里始终为空 → 不触发点评调用 → 行为与原来完全一致。
        List<Map<String, Object>> followTurns = new ArrayList<>();
        // 纯主回答单独落盘：报告页"你的回答"用它渲染，不展示拼接后的 a（a 只用于送模型评分）。
        // 老前端不传 mainAnswer 时不落盘，前端回退到 quote，行为与原来完全一致。
        Map<Integer, String> mainAnswers = new LinkedHashMap<>();
        if (req.answers() != null) {
            int qi = 0;
            for (ReportRequest.Answer a : req.answers()) {
                if (a == null) continue;
                qi++;
                Map<String, String> m = new LinkedHashMap<>();
                m.put("q", a.q() == null ? "" : a.q());
                m.put("a", a.a() == null ? "" : a.a());
                if (a.questionId() != null && !a.questionId().isBlank()) {
                    m.put("questionId", a.questionId().trim());
                }
                if (a.answerStatus() != null && !a.answerStatus().isBlank()) {
                    m.put("answerStatus", a.answerStatus().trim());
                }
                answers.add(m);
                if (a.mainAnswer() != null && !a.mainAnswer().isBlank()) {
                    mainAnswers.put(qi, a.mainAnswer());
                }
                if (a.turns() != null) {
                    int ti = 0;
                    for (ReportRequest.Turn t : a.turns()) {
                        if (t == null) continue;
                        ti++;
                        Map<String, Object> tm = new LinkedHashMap<>();
                        tm.put("qi", qi);
                        tm.put("ti", ti);
                        tm.put("q", t.q() == null ? "" : t.q());
                        tm.put("a", t.a() == null ? "" : t.a());
                        followTurns.add(tm);
                    }
                }
            }
        }
        // 主评分：完全沿用原链路，入参只含 q/a（C 已把追问拼进 a），不受 turns / mainAnswer 影响
        boolean hasAnyAnswer = answers.stream().anyMatch(m -> m.getOrDefault("a", "").trim().length() > 0);
        if (!hasAnyAnswer) {
            return badReportRequest("answers 中没有有效作答（所有回答为空），无法生成报告。");
        }
        Map<String, Object> result = ai.report(job, answers, bank);
        // 追问点评：独立一次调用；失败只在对应轮显示"未生成点评"，不改 mode / 四维分数
        if (!followTurns.isEmpty()) {
            Map<String, Map<String, String>> comments = ai.reviewFollowUps(followTurns);
            attachFollowUps(result, followTurns, comments);
        }
        // 纯主回答挂到对应 evidence，随报告落盘；历史报告重开时 principal 仍在
        if (!mainAnswers.isEmpty()) {
            attachMainAnswers(result, mainAnswers);
        }
        // 岗位字段随报告落盘：成长报告页据此按 Java/Web 区分历史记录、支持一键复练。
        // 放在 store.save 之前，确保落盘 JSON 含 job；老报告无此字段，前端按缺省处理即可。
        result.put("job", job);
        result.put("reportFile", store.save(result)); // 落盘，答辩可展示 data/reports/
        return ResponseEntity.ok(result);
    }

    /** 报告请求参数不合法时的统一 400 响应：{error, code}，与 docs/api.md 的错误格式一致 */
    private static ResponseEntity<Map<String, Object>> badReportRequest(String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", message);
        body.put("code", 400);
        return ResponseEntity.badRequest().body(body);
    }

    /** 把追问问答和逐轮点评挂到对应 evidence；任何结构异常都跳过，不影响主报告 */
    @SuppressWarnings("unchecked")
    private void attachFollowUps(Map<String, Object> result,
                                 List<Map<String, Object>> followTurns,
                                 Map<String, Map<String, String>> comments) {
        Object evObj = result.get("evidence");
        if (!(evObj instanceof List)) return;
        List<Object> evidence = (List<Object>) evObj;
        for (Map<String, Object> t : followTurns) {
            int qi = ((Number) t.get("qi")).intValue();
            if (qi < 1 || qi > evidence.size()) continue;
            Object itemObj = evidence.get(qi - 1);
            if (!(itemObj instanceof Map)) continue;
            Map<String, Object> item = (Map<String, Object>) itemObj;
            Object fuObj = item.get("followUps");
            List<Map<String, Object>> fuList;
            if (fuObj instanceof List) {
                fuList = (List<Map<String, Object>>) fuObj;
            } else {
                fuList = new ArrayList<>();
                item.put("followUps", fuList);
            }
            Map<String, Object> round = new LinkedHashMap<>();
            round.put("q", t.get("q"));
            round.put("a", t.get("a"));
            Map<String, String> review = comments.get(qi + "-" + t.get("ti"));
            round.put("verdict", review == null ? "" : review.get("verdict"));
            round.put("comment", review == null || review.get("comment") == null || review.get("comment").isBlank()
                    ? "未生成点评" : review.get("comment"));
            round.put("correct", review == null || review.get("correct") == null ? "" : review.get("correct"));
            fuList.add(round);
        }
    }

    /** 把每道题的纯主回答挂到对应 evidence，供报告页单独渲染"你的回答"；结构异常一律跳过 */
    @SuppressWarnings("unchecked")
    private void attachMainAnswers(Map<String, Object> result, Map<Integer, String> mainAnswers) {
        Object evObj = result.get("evidence");
        if (!(evObj instanceof List)) return;
        List<Object> evidence = (List<Object>) evObj;
        for (Map.Entry<Integer, String> entry : mainAnswers.entrySet()) {
            int qi = entry.getKey();
            if (qi < 1 || qi > evidence.size()) continue;
            Object itemObj = evidence.get(qi - 1);
            if (!(itemObj instanceof Map)) continue;
            ((Map<String, Object>) itemObj).put("mainAnswer", entry.getValue());
        }
    }

    /** 6. 已落盘的报告列表（答辩演示"持久化"用）；保持返回文件名数组，老前端三处调用不变 */
    @GetMapping("/reports")
    public Map<String, Object> reports() {
        return Map.of("reports", store.list());
    }

    /**
     * 6b. 报告列表详情：每项带 file / job / mode / createdAt / scores。
     * 供成长报告按 job 分组筛选、按 mode 决定是否计入趋势、按 scores 做历史对比；
     * 新增接口，不改原 /reports，避免破坏历史对比/历史列表/成长报告三处旧调用。
     */
    @GetMapping("/reports/details")
    public Map<String, Object> reportDetails() {
        return Map.of("reports", store.listDetails());
    }

    /** 7. 读取某一份已落盘的报告 */
    @GetMapping("/reports/{file}")
    public Map<String, Object> readReport(@PathVariable String file) {
        return store.read(file);
    }

    /** 5. 通用模型调用函数（给 D 的 AI 模块预留，传一段 prompt 拿回复） */
    @PostMapping("/ask")
    public Map<String, Object> ask(@RequestBody Map<String, String> req) {
        String prompt = req.getOrDefault("prompt", "");
        return Map.of("reply", ai.askAI(prompt));
    }

    /** 请求体：报告接口用；questionId / answerStatus 为可选兼容字段，旧前端不传时后端按题库和答案文本补齐。 */
    public record ReportRequest(String job, List<Answer> answers) {
        public record Answer(String q, String a, List<Turn> turns, String mainAnswer,
                             String questionId, String answerStatus) {}
        public record Turn(String q, String a) {}
    }
}
