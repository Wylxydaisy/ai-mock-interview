package com.interview;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * /api/report 参数校验（问题 17）：空 answers、非法 job、全部空回答都必须 400，
 * 不能落一份“没回答却有分数”的报告；正常请求仍走原链路。
 */
class InterviewControllerValidationTest {
    /** 只用于校验路径的控制器：参数不合法时在调用 AiClient/ReportStore 前就返回 */
    private final InterviewController controller = new InterviewController(null, null, null);

    private static InterviewController.ReportRequest req(String job, List<InterviewController.ReportRequest.Answer> answers) {
        return new InterviewController.ReportRequest(job, answers);
    }

    private static InterviewController.ReportRequest.Answer ans(String q, String a) {
        return new InterviewController.ReportRequest.Answer(q, a, null, null, null, null);
    }

    @Test
    void emptyAnswersReturns400() {
        ResponseEntity<Map<String, Object>> r = controller.report(req("java", List.of()));
        assertEquals(400, r.getStatusCode().value());
        assertEquals(400, r.getBody().get("code"));
        assertTrue(String.valueOf(r.getBody().get("error")).contains("answers 不能为空"));
    }

    @Test
    void nullAnswersReturns400() {
        ResponseEntity<Map<String, Object>> r = controller.report(req("java", null));
        assertEquals(400, r.getStatusCode().value());
        assertTrue(String.valueOf(r.getBody().get("error")).contains("answers 不能为空"));
    }

    @Test
    void unknownJobReturns400() {
        ResponseEntity<Map<String, Object>> r = controller.report(
                req("python", List.of(ans("讲讲 Java 中 == 和 equals 的区别？", "不知道"))));
        assertEquals(400, r.getStatusCode().value());
        assertEquals(400, r.getBody().get("code"));
        assertTrue(String.valueOf(r.getBody().get("error")).contains("job 只允许 java 或 web"));
    }

    @Test
    void allBlankAnswersReturn400() {
        ResponseEntity<Map<String, Object>> r = controller.report(req("java",
                List.of(ans("讲讲 Java 中 == 和 equals 的区别？", "   "), ans("String 为什么不可变？", ""))));
        assertEquals(400, r.getStatusCode().value());
        assertTrue(String.valueOf(r.getBody().get("error")).contains("没有有效作答"));
    }

    @Test
    void oneBlankAnswerAmongOthersStillAllowed() {
        // 只有存在至少一条非空回答就允许：跳过/未作答的题由证据链按“未作答”处理
        // 这里只验证不会命中“全部为空”的 400；不使用真实 AiClient，所以用 demo 控制器
        AppConfig config = new AppConfig(); // 无 key → 演示模式，不调真实模型
        AiClient ai = new AiClient(config, new KnowledgeBase());
        ReportStore noDisk = new ReportStore() {
            @Override
            public String save(Map<String, Object> report) {
                return "test-not-saved.json";
            }
        };
        InterviewController demo = new InterviewController(new QuestionBank(), ai, noDisk);
        ResponseEntity<Map<String, Object>> r = demo.report(req("java",
                List.of(ans("讲讲 Java 中 == 和 equals 的区别？", ""),
                        ans("String 为什么不可变？", "String 的字符数组是 final 的，创建后不可变。"))));
        assertEquals(200, r.getStatusCode().value());
        assertEquals("demo", r.getBody().get("mode"));
        assertEquals("test-not-saved.json", r.getBody().get("reportFile"));
    }

    @Test
    void jobIsTrimmedAndLowerCase() {
        AppConfig config = new AppConfig();
        AiClient ai = new AiClient(config, new KnowledgeBase());
        ReportStore noDisk = new ReportStore() {
            @Override
            public String save(Map<String, Object> report) {
                return "test-not-saved.json";
            }
        };
        InterviewController demo = new InterviewController(new QuestionBank(), ai, noDisk);
        ResponseEntity<Map<String, Object>> r = demo.report(req(" Web ", List.of(ans("什么是事件循环（Event Loop）？", "事件循环是单线程处理异步任务的机制。"))));
        assertEquals(200, r.getStatusCode().value());
        assertEquals("demo", r.getBody().get("mode"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void questionsEndpointExposesOnlyPublicFieldsAndNeverLeaksReference() {
        InterviewController ctrl = new InterviewController(new QuestionBank(), null, null);
        for (String job : List.of("java", "web")) {
            Map<String, Object> body = ctrl.questions(job);
            assertEquals(job, body.get("job"));
            List<Map<String, String>> questions = (List<Map<String, String>>) body.get("questions");
            assertNotNull(questions);
            assertFalse(questions.isEmpty(), job + " 岗位题目不应为空");
            for (Map<String, String> q : questions) {
                assertNotNull(q.get("id"));
                assertFalse(q.get("id").isBlank());
                assertNotNull(q.get("question"));
                assertFalse(q.get("question").isBlank());
                assertNotNull(q.get("point"));
                assertFalse(q.get("point").isBlank());
                assertFalse(q.containsKey("reference"), "题目接口绝不能下发内部评分依据 reference");
            }
        }
    }
}
