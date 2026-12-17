package com.interview;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 报告结构校验与规范化（成员 A 负责）。
 * 校验大模型返回的评分报告是否字段齐全、分数合法；不合法时抛出带中文原因的异常，
 * 由上层转为明确的 error 响应——不抛 500，也不用默认值伪造一份报告。
 */
public class ReportValidator {

    /** 四个评分维度，顺序与前端雷达图一致 */
    private static final String[] SCORE_KEYS = {"technical", "depth", "logic", "match"};
    /** 三类反馈列表 */
    private static final String[] LIST_KEYS = {"highlights", "weaknesses", "suggestions"};
    /** 单条证据的文本字段 */
    private static final String[] EVIDENCE_KEYS = {"question", "quote", "reason", "weakPoint", "knowledge"};

    /**
     * 校验并把模型返回的 JsonNode 规范化为可直接序列化的 Map。
     *
     * @param root 模型输出去掉代码块后的 JSON 节点
     * @return 规范化后的报告 Map
     * @throws IllegalArgumentException 结构缺失、字段类型错误或分数越界时，带明确原因
     */
    public Map<String, Object> validate(JsonNode root) {
        if (root == null || !root.isObject()) {
            throw new IllegalArgumentException("模型返回不是 JSON 对象");
        }

        Map<String, Object> result = new LinkedHashMap<>();

        // 四维分数：必须齐全，且为 0-100 的合法数值
        JsonNode scoresNode = root.get("scores");
        if (scoresNode == null || !scoresNode.isObject()) {
            throw new IllegalArgumentException("报告缺少 scores 评分对象");
        }
        Map<String, Object> scores = new LinkedHashMap<>();
        for (String key : SCORE_KEYS) {
            scores.put(key, validateScore(scoresNode.get(key), key));
        }
        result.put("scores", scores);

        // 亮点 / 不足 / 建议：缺失按空数组处理，元素统一转字符串
        for (String key : LIST_KEYS) {
            result.put(key, toStringList(root.get(key)));
        }

        // 逐题证据：逐项补齐文本字段，缺字段补空串
        result.put("evidence", toEvidenceList(root.get("evidence")));
        return result;
    }

    /** 校验单个维度分数：可解析为数字且落在 0-100 */
    private int validateScore(JsonNode node, String key) {
        if (node == null || node.isNull()) {
            throw new IllegalArgumentException("评分维度缺失：" + key);
        }
        double n;
        if (node.isNumber()) {
            n = node.asDouble();
        } else if (node.isTextual()) {
            try {
                n = Double.parseDouble(node.asText().trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException("评分维度不是合法数字：" + key);
            }
        } else {
            throw new IllegalArgumentException("评分维度不是数值：" + key);
        }
        if (Double.isNaN(n) || Double.isInfinite(n) || n < 0 || n > 100) {
            throw new IllegalArgumentException("评分越界（须 0-100）：" + key + "=" + n);
        }
        return (int) Math.round(n);
    }

    /** 文本列表：过滤空值，统一为字符串 */
    private List<String> toStringList(JsonNode node) {
        List<String> list = new ArrayList<>();
        if (node == null || !node.isArray()) {
            return list;
        }
        for (JsonNode item : node) {
            if (item == null || item.isNull()) {
                continue;
            }
            String s = item.asText("").trim();
            if (!s.isEmpty()) {
                list.add(s);
            }
        }
        return list;
    }

    /** 证据列表：逐字段补齐，缺省为空串 */
    private List<Map<String, Object>> toEvidenceList(JsonNode node) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (node == null || !node.isArray()) {
            return list;
        }
        for (JsonNode item : node) {
            if (item == null || !item.isObject()) {
                continue;
            }
            Map<String, Object> ev = new LinkedHashMap<>();
            for (String key : EVIDENCE_KEYS) {
                JsonNode field = item.get(key);
                ev.put(key, field == null ? "" : field.asText("").trim());
            }
            list.add(ev);
        }
        return list;
    }
}
