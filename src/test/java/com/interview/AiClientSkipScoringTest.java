package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

/** 跳过/未作答不参与四维与均分，逐题 evidence 保留原始状态且不伪造 0 分。 */
class AiClientSkipScoringTest {

    private static final String Q1 = "讲讲 Java 中 == 和 equals 的区别？";
    private static final String Q2 = "什么是 JVM 内存模型？";
    private static final String A1 = "== 比较基本类型的值，引用类型比较地址；equals 比较对象内容，Integer 的 equals 比数值。";

    private static Map<String, String> answer(String q, String a, String status) {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("q", q);
        m.put("a", a);
        m.put("answerStatus", status);
        return m;
    }

    private static List<Map<String, String>> oneAnsweredOneSkipped() {
        return new ArrayList<>(List.of(
                answer(Q1, A1, "answered"),
                answer(Q2, "", "skipped")));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> scores(Map<String, Object> report) {
        return (Map<String, Object>) report.get("scores");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> evidence(Map<String, Object> report) {
        return (List<Map<String, Object>>) report.get("evidence");
    }

    private static int score(Map<String, Object> ev) {
        Object v = ev.get("score");
        return v instanceof Number n ? n.intValue() : -1;
    }

    @Test
    void demoModeExcludesSkippedFromAverageAndKeepsEvidence() {
        AiClient ai = new AiClient(new AppConfig(), new KnowledgeBase());
        Map<String, Object> report = ai.report("java", oneAnsweredOneSkipped(), new QuestionBank());

        assertEquals("demo", report.get("mode"));
        Map<String, Object> onlyAnswered = ai.report("java",
                List.of(answer(Q1, A1, "answered")), new QuestionBank());
        assertEquals(scores(onlyAnswered), scores(report),
                "跳过题不应拉低四维均分");
        assertEquals(2, evidence(report).size());
        assertEquals("skipped", evidence(report).get(1).get("answerStatus"));
        assertNull(evidence(report).get(1).get("score"), "跳过题不应伪造 0 分");
        assertEquals(Q2, evidence(report).get(1).get("question"), "逐题 evidence 仍保留原始记录");
        assertTrue(String.valueOf(report.get("scoreScopeNote"))
                .contains("本次跳过 1 题，评分仅基于已作答的 1 题"));
    }

    @Test
    void demoModeWarnsWhenSkippedRatioIsHigh() {
        AiClient ai = new AiClient(new AppConfig(), new KnowledgeBase());
        Map<String, Object> report = ai.report("java", List.of(
                answer(Q1, A1, "answered"),
                answer(Q2, "", "skipped"),
                answer("Spring 中 Bean 的生命周期？", "", "skipped")), new QuestionBank());

        assertEquals(1, report.get("scoredCount"));
        assertEquals(2, report.get("skippedCount"));
        assertTrue(String.valueOf(report.get("scoreScopeNote"))
                .contains("有效作答样本不足，评分参考性有限"));
    }

    @Test
    void realModeExcludesSkippedFromPromptScoresAndEvidence() throws Exception {
        List<String> prompts = new ArrayList<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            JsonNode req = new ObjectMapper().readTree(body);
            String prompt = req.path("messages").path(0).path("content").asText("");
            prompts.add(prompt);
            String content = prompt.contains("【评分维度】")
                    ? "{\"scores\":{\"technical\":95,\"depth\":90,\"logic\":98,\"match\":95},\"highlights\":[\"回答准确\"],\"weaknesses\":[],\"suggestions\":[]}"
                    : "{\"questionIndex\":1,\"question\":\"" + Q1 + "\",\"quote\":\"== 比较基本类型的值\","
                      + "\"verdict\":\"pass\",\"score\":95,\"dimension\":\"technical\","
                      + "\"reason\":\"准确说明 equals 比较数值\",\"weakPoint\":\"无\",\"knowledge\":\"（无命中）\",\"suggestion\":\"无\"}";
            String resp = "{\"choices\":[{\"message\":{\"content\":" + quoteJson(content) + "}}]}";
            byte[] bytes = resp.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) { os.write(bytes); }
        });
        server.start();
        try {
            AppConfig config = new AppConfig();
            Properties props = new Properties();
            props.setProperty("deepseek.api.key", "test-key");
            props.setProperty("deepseek.api.url", "http://127.0.0.1:" + server.getAddress().getPort() + "/");
            config.loadFrom(props, Map.of());

            AiClient ai = new AiClient(config, new KnowledgeBase());
            Map<String, Object> report = ai.report("java", oneAnsweredOneSkipped(), new QuestionBank());

            assertEquals("real", report.get("mode"));
            assertEquals(95, ((Number) scores(report).get("technical")).intValue(),
                    "real 四维应只由已作答题目决定");
            assertEquals(90, ((Number) scores(report).get("depth")).intValue());
            assertEquals(98, ((Number) scores(report).get("logic")).intValue());
            assertEquals(95, ((Number) scores(report).get("match")).intValue());
            assertEquals(2, evidence(report).size());
            assertEquals(-1, score(evidence(report).get(1)), "跳过题 evidence.score 不应为 0");
            assertEquals("skipped", evidence(report).get(1).get("answerStatus"));
            assertEquals(Q2, evidence(report).get(1).get("question"));
            assertTrue(String.valueOf(report.get("scoreScopeNote"))
                    .contains("本次跳过 1 题，评分仅基于已作答的 1 题"));
            // 评分主 Prompt 不含跳过题；跳过题也不额外调用模型生成 evidence
            assertEquals(2, prompts.size(), "仅主评分与已作答题的 evidence 各调用一次");
            assertTrue(prompts.get(0).contains(Q1));
            assertFalse(prompts.get(0).contains(Q2), "跳过题不应进入评分 Prompt");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void fallbackModeExcludesSkippedAndKeepsFiftyCap() {
        AppConfig config = new AppConfig();
        Properties props = new Properties();
        props.setProperty("deepseek.api.key", "test-key");
        props.setProperty("deepseek.api.url", "http://127.0.0.1:1/unreachable");
        config.loadFrom(props, Map.of());

        AiClient ai = new AiClient(config, new KnowledgeBase());
        Map<String, Object> report = ai.report("java", oneAnsweredOneSkipped(), new QuestionBank());
        Map<String, Object> onlyAnswered = ai.report("java",
                List.of(answer(Q1, A1, "answered")), new QuestionBank());

        assertEquals("fallback", report.get("mode"));
        assertEquals(scores(onlyAnswered), scores(report), "fallback 跳过题不应拉低四维");
        assertTrue(((Number) scores(report).get("technical")).intValue() <= 50, "fallback 上限 50 不变");
        assertEquals(2, evidence(report).size());
        assertEquals("skipped", evidence(report).get(1).get("answerStatus"));
        assertNull(evidence(report).get(1).get("score"));
        assertTrue(String.valueOf(report.get("scoreScopeNote"))
                .contains("本次跳过 1 题，评分仅基于已作答的 1 题"));
    }

    private static String quoteJson(String raw) {
        return new ObjectMapper().valueToTree(raw).toString();
    }
}
