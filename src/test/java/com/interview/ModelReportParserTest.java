package com.interview;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ModelReportParserTest {
    private final ObjectMapper mapper = new ObjectMapper();

    private static final String VALID_JSON = """
            {
              "scores": {
                "technical": 80,
                "depth": 75,
                "logic": 88,
                "match": 82
              },
              "highlights": ["回答覆盖了核心概念"],
              "weaknesses": ["底层原理还可以展开"],
              "suggestions": ["结合项目说明技术取舍"],
              "evidence": [{
                "question": "HashMap 的底层实现是什么？",
                "quote": "数组加链表",
                "reason": "没有说明哈希冲突处理",
                "weakPoint": "集合 / 数据结构",
                "knowledge": "k-java-001 HashMap"
              }]
            }
            """;

    @Test
    void parsesPlainJsonObject() {
        Map<String, Object> result = ModelReportParser.parseAndValidate(VALID_JSON, mapper);
        assertNotNull(result.get("scores"));
        assertEquals("回答覆盖了核心概念", ((List<?>) result.get("highlights")).get(0));
    }

    @Test
    void parsesMarkdownJsonCodeFence() {
        Map<String, Object> result = ModelReportParser.parseAndValidate(
                "```json\n" + VALID_JSON + "\n```", mapper);
        assertNotNull(result.get("scores"));
    }

    @Test
    void allowsMissingEvidenceBecauseBackendCanFillIt() {
        int evidenceIndex = VALID_JSON.indexOf("  \"evidence\"");
        String withoutEvidence = VALID_JSON.substring(0, evidenceIndex).stripTrailing();
        withoutEvidence = withoutEvidence.substring(0, withoutEvidence.length() - 1) + "\n}";
        Map<String, Object> result = ModelReportParser.parseAndValidate(withoutEvidence, mapper);
        assertFalse(result.containsKey("evidence"));
    }

    @Test
    void rejectsMissingScoreDimension() {
        String json = VALID_JSON.replaceFirst(",\\s*\"match\":\\s*82", "");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }

    @Test
    void rejectsScoreOutsideRange() {
        String json = VALID_JSON.replace("\"technical\": 80", "\"technical\": 101");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }

    @Test
    void rejectsDecimalScore() {
        String json = VALID_JSON.replace("\"technical\": 80", "\"technical\": 80.5");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }

    @Test
    void rejectsNonStringFeedbackListItem() {
        String json = VALID_JSON.replace("\"highlights\": [\"回答覆盖了核心概念\"]",
                "\"highlights\": [123]");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }

    @Test
    void rejectsMalformedEvidenceField() {
        String json = VALID_JSON.replace("\"quote\": \"数组加链表\"",
                "\"quote\": 123");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }

    @Test
    void rejectsArrayAsRootNode() {
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate("[{}]", mapper));
    }

    @Test
    void rejectsEmptyContent() {
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate("  ", mapper));
    }
    @Test
    void allowsMissingFieldsInsideEvidenceForBackendCompletion() {
        String json = VALID_JSON.replace("\"reason\": \"没有说明哈希冲突处理\",", "");
        Map<String, Object> result = ModelReportParser.parseAndValidate(json, mapper);
        List<?> evidence = (List<?>) result.get("evidence");
        Map<?, ?> item = (Map<?, ?>) evidence.get(0);
        assertFalse(item.containsKey("reason"));
    }
    @Test
    void localEvidenceSuggestionsAreSpecificToEachQuestion() {
        String first = AiClient.localSuggestion(
                "HashMap 的底层实现是什么？", "数组加链表", "未评估", "（待回填）");
        String second = AiClient.localSuggestion(
                "String 为什么设计成不可变？", "方便共享", "未评估", "（无命中）");
        String third = AiClient.localSuggestion(
                "线程池的核心参数有哪些？", "核心线程数和最大线程数", "未评估", "（待回填）");

        assertNotEquals(first, second);
        assertNotEquals(first, third);
        assertNotEquals(second, third);
        assertTrue(first.contains("HashMap"));
        assertTrue(second.contains("String"));
        assertTrue(third.contains("线程池"));
        assertFalse(first.contains("复习“未评估”"));
    }

    @Test
    void rejectsNonPositiveEvidenceQuestionIndex() {
        String json = VALID_JSON.replace("\"question\": \"HashMap 的底层实现是什么？\"",
                "\"questionIndex\": 0, \"question\": \"HashMap 的底层实现是什么？\"");
        assertThrows(IllegalArgumentException.class,
                () -> ModelReportParser.parseAndValidate(json, mapper));
    }
}
