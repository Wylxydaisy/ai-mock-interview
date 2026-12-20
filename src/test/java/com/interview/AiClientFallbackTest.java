package com.interview;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class AiClientFallbackTest {

    @Test
    void capsOverallAndPerQuestionFallbackScoresAtFifty() {
        Map<String, Object> scores = new LinkedHashMap<>();
        scores.put("technical", 50);
        scores.put("depth", 95);
        scores.put("logic", 42);
        scores.put("match", 80);

        Map<String, Object> high = new LinkedHashMap<>();
        high.put("score", 95);
        high.put("scoreSource", "model");
        Map<String, Object> alreadyBelowCap = new LinkedHashMap<>();
        alreadyBelowCap.put("score", 40);
        Map<String, Object> notEvaluated = new LinkedHashMap<>();
        notEvaluated.put("score", null);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("scores", scores);
        result.put("evidence", new ArrayList<>(List.of(high, alreadyBelowCap, notEvaluated)));

        AiClient.capFallbackScores(result);

        assertEquals(50, ((Number) scores.get("depth")).intValue());
        assertEquals(42, ((Number) scores.get("logic")).intValue());
        assertEquals(50, ((Number) scores.get("match")).intValue());
        assertEquals(50, ((Number) high.get("score")).intValue());
        assertEquals("rule", high.get("scoreSource"));
        assertEquals(40, ((Number) alreadyBelowCap.get("score")).intValue());
        assertEquals("rule", alreadyBelowCap.get("scoreSource"));
        assertNull(notEvaluated.get("score"));
        assertEquals("rule", notEvaluated.get("scoreSource"));
        assertEquals("规则参考分，范围 0~50，不可与真实模型分直接比较", result.get("scoreNote"));
    }
}
