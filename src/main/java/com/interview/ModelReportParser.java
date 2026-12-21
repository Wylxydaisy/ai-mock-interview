package com.interview;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 独立解析并校验大模型生成的面试评估报告 JSON。 */
public final class ModelReportParser {
    private static final List<String> SCORE_FIELDS = List.of("technical", "depth", "logic", "match");
    private static final List<String> TEXT_LIST_FIELDS = List.of("highlights", "weaknesses", "suggestions");
    private static final List<String> EVIDENCE_TEXT_FIELDS =
            List.of("question", "quote", "verdict", "reason", "weakPoint", "knowledge", "suggestion", "scoreSource");
    private static final List<String> EVIDENCE_DIMENSIONS = List.of("technical", "depth", "logic", "match");

    private ModelReportParser() {}

    /**
     * 解析模型报告并校验字段类型及取值范围。
     * @throws IllegalArgumentException 模型内容为空、JSON 格式错误或字段不符合约定
     */
    public static Map<String, Object> parseAndValidate(String content, ObjectMapper mapper) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("模型返回内容为空");
        }
        if (mapper == null) {
            throw new IllegalArgumentException("ObjectMapper 不能为空");
        }

        final JsonNode root;
        try {
            root = mapper.readTree(extractJson(content));
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("模型返回不是合法 JSON: " + e.getOriginalMessage(), e);
        }
        if (root == null || !root.isObject()) {
            throw new IllegalArgumentException("模型返回的根节点必须是 JSON 对象");
        }

        validateScores(root.path("scores"));
        for (String field : TEXT_LIST_FIELDS) {
            validateStringArray(root, field);
        }
        validateEvidence(root.get("evidence"));

        return mapper.convertValue(root, new TypeReference<LinkedHashMap<String, Object>>() {});
    }

    /** 支持原始 JSON、Markdown JSON 代码块，以及 JSON 前有少量说明文字的输出。 */
    private static String extractJson(String content) {
        String text = content.trim();
        if (text.startsWith("\uFEFF")) {
            text = text.substring(1).trim();
        }

        if (text.startsWith("```")) {
            int firstLineEnd = text.indexOf('\n');
            int closingFence = text.lastIndexOf("```");
            if (firstLineEnd < 0 || closingFence <= firstLineEnd) {
                throw new IllegalArgumentException("模型返回的 Markdown JSON 代码块不完整");
            }
            text = text.substring(firstLineEnd + 1, closingFence).trim();
        }

        // 数组根节点保留完整内容，交由根节点校验明确拒绝。
        if (text.startsWith("[") || text.startsWith("{")) {
            return text;
        }

        int start = text.indexOf('{');
        if (start < 0) {
            throw new IllegalArgumentException("模型返回中未找到 JSON 对象");
        }

        boolean inString = false;
        boolean escaped = false;
        int depth = 0;
        for (int i = start; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (ch == '\\') {
                    escaped = true;
                } else if (ch == '"') {
                    inString = false;
                }
                continue;
            }
            if (ch == '"') {
                inString = true;
            } else if (ch == '{') {
                depth++;
            } else if (ch == '}') {
                depth--;
                if (depth == 0) {
                    return text.substring(start, i + 1);
                }
            }
        }
        throw new IllegalArgumentException("模型返回中的 JSON 对象未闭合");
    }

    private static void validateScores(JsonNode scores) {
        if (scores == null || !scores.isObject()) {
            throw new IllegalArgumentException("scores 必须是 JSON 对象");
        }
        for (String field : SCORE_FIELDS) {
            JsonNode value = scores.get(field);
            if (value == null || !value.isIntegralNumber() || !value.canConvertToInt()) {
                throw new IllegalArgumentException("scores." + field + " 必须是整数");
            }
            int score = value.intValue();
            if (score < 0 || score > 100) {
                throw new IllegalArgumentException("scores." + field + " 必须在 0 到 100 之间");
            }
        }
    }

    private static void validateStringArray(JsonNode root, String field) {
        JsonNode value = root.get(field);
        if (value == null || !value.isArray()) {
            throw new IllegalArgumentException(field + " 必须是字符串数组");
        }
        ArrayNode cleaned = ((ObjectNode) root).putArray(field);
        for (int i = 0; i < value.size(); i++) {
            JsonNode item = value.get(i);
            if (!item.isTextual()) {
                throw new IllegalArgumentException(field + "[" + i + "] 必须是字符串");
            }
            // 模型用空字符串表示“没有内容”时按空数组处理，不让整份报告降级。
            if (!item.asText().isBlank()) {
                cleaned.add(item.asText());
            }
        }
    }

    /**
     * evidence 可缺省或为空，由 AiClient.ensureEvidence 按实际回答补齐；
     * 但模型一旦返回 evidence，其容器和字段类型必须正确。
     */
    private static void validateEvidence(JsonNode evidence) {
        if (evidence == null) return;
        if (!evidence.isArray()) {
            throw new IllegalArgumentException("evidence 必须是数组");
        }
        for (int i = 0; i < evidence.size(); i++) {
            JsonNode item = evidence.get(i);
            if (!item.isObject()) {
                throw new IllegalArgumentException("evidence[" + i + "] 必须是 JSON 对象");
            }
            // 单条 evidence 的文本字段允许缺失或为空，由 AiClient 逐题补齐；
            // 但字段一旦出现，类型必须是字符串，避免把结构错误静默吞掉。
            for (String field : EVIDENCE_TEXT_FIELDS) {
                JsonNode value = item.get(field);
                if (value != null && !value.isNull() && !value.isTextual()) {
                    throw new IllegalArgumentException(
                            "evidence[" + i + "]." + field + " 必须是字符串");
                }
            }
            JsonNode questionIndex = item.get("questionIndex");
            if (questionIndex != null && (!questionIndex.isIntegralNumber() || questionIndex.intValue() < 1)) {
                throw new IllegalArgumentException("evidence[" + i + "].questionIndex 必须是正整数");
            }
            validateEvidenceScore(item, "evidence[" + i + "]");
            validateEvidenceDimension(item, "evidence[" + i + "]");
            JsonNode source = item.get("source");
            if (source != null && !source.isTextual()) {
                throw new IllegalArgumentException("evidence[" + i + "].source 必须是字符串");
            }
        }
    }

    private static void validateEvidenceScore(JsonNode item, String prefix) {
        JsonNode score = item.get("score");
        if (score == null || score.isNull()) return;
        if (!score.isIntegralNumber() || !score.canConvertToInt()) {
            throw new IllegalArgumentException(prefix + ".score 必须是 0 到 100 的整数或 null");
        }
        int value = score.intValue();
        if (value < 0 || value > 100) {
            throw new IllegalArgumentException(prefix + ".score 必须在 0 到 100 之间");
        }
    }

    private static void validateEvidenceDimension(JsonNode item, String prefix) {
        JsonNode dimension = item.get("dimension");
        if (dimension == null || dimension.isNull()) return;
        if (!dimension.isTextual() || !EVIDENCE_DIMENSIONS.contains(dimension.asText())) {
            throw new IllegalArgumentException(prefix + ".dimension 必须是 technical/depth/logic/match 之一");
        }
    }

    /**
     * 解析模型对“单道题”返回的 evidence JSON 对象（逐题调用用）。
     * 字段允许缺失（由 AiClient 补齐），但一旦出现类型必须正确。
     */
    public static Map<String, Object> parseEvidenceItem(String content, ObjectMapper mapper) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("模型返回内容为空");
        }
        if (mapper == null) {
            throw new IllegalArgumentException("ObjectMapper 不能为空");
        }
        final JsonNode root;
        try {
            root = mapper.readTree(extractJson(content));
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("模型返回不是合法 JSON: " + e.getOriginalMessage(), e);
        }
        if (root == null || !root.isObject()) {
            throw new IllegalArgumentException("单题 evidence 的根节点必须是 JSON 对象");
        }
        for (String field : EVIDENCE_TEXT_FIELDS) {
            JsonNode value = root.get(field);
            if (value != null && !value.isNull() && !value.isTextual()) {
                throw new IllegalArgumentException("evidence." + field + " 必须是字符串");
            }
        }
        JsonNode questionIndex = root.get("questionIndex");
        if (questionIndex != null && (!questionIndex.isIntegralNumber() || questionIndex.intValue() < 1)) {
            throw new IllegalArgumentException("evidence.questionIndex 必须是正整数");
        }
        validateEvidenceScore(root, "evidence");
        validateEvidenceDimension(root, "evidence");
        return mapper.convertValue(root, new TypeReference<LinkedHashMap<String, Object>>() {});
    }
}
