package com.interview;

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
    public Map<String, Object> report(@RequestBody ReportRequest req) {
        String job = req.job() == null ? "java" : req.job();
        // 把请求里的 Answer 对象逐个转成 Map（q=题目, a=回答），类型安全，不会强转崩掉
        List<Map<String, String>> answers = new ArrayList<>();
        if (req.answers() != null) {
            for (ReportRequest.Answer a : req.answers()) {
                if (a == null) continue;
                Map<String, String> m = new LinkedHashMap<>();
                m.put("q", a.q() == null ? "" : a.q());
                m.put("a", a.a() == null ? "" : a.a());
                answers.add(m);
            }
        }
        Map<String, Object> result = ai.report(job, answers, bank);
        result.put("reportFile", store.save(result)); // 落盘，答辩可展示 data/reports/
        return result;
    }

    /** 6. 已落盘的报告列表（答辩演示"持久化"用） */
    @GetMapping("/reports")
    public Map<String, Object> reports() {
        return Map.of("reports", store.list());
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

    /** 请求体：报告接口用（job + answers 数组） */
    public record ReportRequest(String job, List<Answer> answers) {
        public record Answer(String q, String a) {}
    }
}
