package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 报告结构校验与规范化（成员 A 负责）。
 * 校验目标是"防异常、防伪造"，不评判学生水平高低：
 * 字段齐全、分数为 0-100 整数、证据理由非空、引用知识条目必须在本次命中集合内。
 * 不合法时抛出带中文原因的异常，由上层转为明确的 error 响应，不用默认值伪造报告。
 */
public class ReportValidator {

    /** 四个评分维度，顺序与前端雷达图一致 */
    private static final String[] SCORE_KEYS = {"technical", "depth", "logic", "match"};
    private static final Map<String, String> SCORE_LABEL = Map.of(
            "technical", "技术正确性", "depth", "知识深度", "logic", "表达逻辑", "match", "岗位匹配度");
    /** 三类反馈列表 */
    private static final String[] LIST_KEYS = {"highlights", "weaknesses", "suggestions"};
    /** 单条证据的文本字段 */
    private static final String[] EVIDENCE_KEYS = {"question", "quote", "reason", "weakPoint", "knowledge"};

    /**
     * 校验并规范化报告。
     *
     * @param root                模型输出去掉代码块后的 JSON 节点
     * @param allowedKnowledgeIds 本次检索命中的知识条目 id 集合；0 命中传空集合
     * @return 规范化后的报告 Map
     * @throws IllegalArgumentException 结构缺失、字段类型错误、分数越界或引用越界时，带明确原因
     */
    public Map<String, Object> validate(JsonNode root, Set<String> allowedKnowledgeIds) {
        Set<String> allowed = allowedKnowledgeIds == null ? Set.of() : allowedKnowledgeIds;
        if (root == null || !root.isObject()) {
            throw new IllegalArgumentException("模型返回不是 JSON 对象");
        }

        Map<String, Object> result = new LinkedHashMap<>();

        JsonNode scoresNode = root.get("scores");
        if (scoresNode == null || !scoresNode.isObject()) {
            throw new IllegalArgumentException("报告缺少 scores 评分对象");
        }
        Map<String, Object> scores = new LinkedHashMap<>();
        List<Integer> scoreValues = new ArrayList<>();
        for (String key : SCORE_KEYS) {
            int value = validateScore(scoresNode.get(key), key);
            scores.put(key, value);
            scoreValues.add(value);
        }
        validateNotLazy(scoreValues);
        result.put("scores", scores);

        for (String key : LIST_KEYS) {
            result.put(key, toStringList(root.get(key)));
        }

        result.put("evidence", toEvidenceList(root.get("evidence"), allowed));
        return result;
    }

    /** 校验单个维度分数：非空、可解析为 0-100 的整数 */
    private int validateScore(JsonNode node, String key) {
        String label = SCORE_LABEL.getOrDefault(key, key);
        if (node == null || node.isNull()) {
            throw new IllegalArgumentException("评分维度缺失：" + label);
        }
        double n;
        if (node.isNumber()) {
            n = node.asDouble();
        } else if (node.isTextual()) {
            try {
                n = Double.parseDouble(node.asText().trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException(label + "不是合法数字：" + node.asText());
            }
        } else {
            throw new IllegalArgumentException(label + "不是数值");
        }
        if (Double.isNaN(n) || Double.isInfinite(n) || n < 0 || n > 100) {
            throw new IllegalArgumentException(label + "分数越界：实际 " + format(n) + "，要求 0-100 的整数");
        }
        if (n != Math.rint(n)) {
            throw new IllegalArgumentException(label + "不是整数：实际 " + format(n));
        }
        return (int) n;
    }

    /**
     * 防偷懒：四维不能完全相同（全 0 是真实结果，放行）；不能全部落在 ≥95 满分区间。
     * 单个维度 0 或 100 不拦，岗位匹配度满分是可能的。
     */
    private void validateNotLazy(List<Integer> scores) {
        int first = scores.get(0);
        boolean allSame = scores.stream().allMatch(s -> s == first);
        if (allSame && first > 0) {
            throw new IllegalArgumentException("四维分数完全相同（" + join(scores) + "），疑似模型未区分维度");
        }
        boolean allHigh = scores.stream().allMatch(s -> s >= 95);
        if (allHigh) {
            throw new IllegalArgumentException("四维分数全部 ≥95（" + join(scores) + "），满分区间缺乏区分度");
        }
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

    /** 证据列表：reason 必填；knowledgeId 必须在命中集合内；0 命中禁止引用知识条目 */
    private List<Map<String, Object>> toEvidenceList(JsonNode node, Set<String> allowed) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (node == null || !node.isArray()) {
            return list;
        }
        int index = 0;
        for (JsonNode item : node) {
            index++;
            if (item == null || !item.isObject()) {
                continue;
            }
            String reason = textOf(item, "reason");
            if (reason.isBlank()) {
                throw new IllegalArgumentException("第 " + index + " 条证据缺少评分理由 reason");
            }
            String knowledgeId = textOf(item, "knowledgeId");
            String knowledge = textOf(item, "knowledge");
            if (!knowledgeId.isBlank() && !allowed.contains(knowledgeId)) {
                throw new IllegalArgumentException("引用知识条目 " + knowledgeId + " 不在本次命中范围内");
            }
            if (allowed.isEmpty() && !knowledge.isBlank() && !"（无命中）".equals(knowledge)) {
                throw new IllegalArgumentException("本次无知识命中，但报告引用了知识条目：" + knowledge);
            }

            Map<String, Object> ev = new LinkedHashMap<>();
            for (String key : EVIDENCE_KEYS) {
                ev.put(key, textOf(item, key));
            }
            ev.put("knowledgeId", knowledgeId);
            list.add(ev);
        }
        return list;
    }

    private static String textOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v == null ? "" : v.asText("").trim();
    }

    private static String join(List<Integer> scores) {
        return scores.stream().map(String::valueOf).reduce((a, b) -> a + "/" + b).orElse("");
    }

    private static String format(double n) {
        return n == Math.rint(n) ? String.valueOf((int) n) : String.valueOf(n);
    }

    /** 简易自测：合法报告放行，越界 / 全等 / 引用越界被拦。答辩可直接运行本类演示拦截效果 */
    public static void main(String[] args) throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        ReportValidator validator = new ReportValidator();
        Set<String> allowed = Set.of("k-java-001");

        String ok = "{\"scores\":{\"technical\":82,\"depth\":75,\"logic\":88,\"match\":70},"
                + "\"highlights\":[\"不错\"],\"weaknesses\":[\"偏浅\"],\"suggestions\":[\"多练\"],"
                + "\"evidence\":[{\"question\":\"q\",\"quote\":\"a\",\"reason\":\"覆盖了核心考点\","
                + "\"weakPoint\":\"集合\",\"knowledgeId\":\"k-java-001\",\"knowledge\":\"== 与 equals 的区别\"}]}";
        check(mapper, validator, "合法报告放行", ok, allowed, true);

        String over = "{\"scores\":{\"technical\":120,\"depth\":67,\"logic\":75,\"match\":72}}";
        check(mapper, validator, "越界分数被拦", over, allowed, false);

        String same = "{\"scores\":{\"technical\":70,\"depth\":70,\"logic\":70,\"match\":70}}";
        check(mapper, validator, "四维全等被拦", same, allowed, false);

        String foreign = "{\"scores\":{\"technical\":82,\"depth\":75,\"logic\":88,\"match\":70},"
                + "\"evidence\":[{\"question\":\"q\",\"quote\":\"a\",\"reason\":\"理由\","
                + "\"knowledgeId\":\"k-java-099\",\"knowledge\":\"不在命中集合的条目\"}]}";
        check(mapper, validator, "引用越界被拦", foreign, allowed, false);
    }

    private static void check(ObjectMapper mapper, ReportValidator validator, String label,
                              String json, Set<String> allowed, boolean expectPass) throws Exception {
        try {
            validator.validate(mapper.readTree(json), allowed);
            System.out.println((expectPass ? "[PASS] " : "[FAIL] ") + label + "：未拦截（预期" + (expectPass ? "放行" : "拦截") + "）");
        } catch (IllegalArgumentException e) {
            System.out.println((!expectPass ? "[PASS] " : "[FAIL] ") + label + "：已拦截（" + e.getMessage() + "）");
        }
    }
}
