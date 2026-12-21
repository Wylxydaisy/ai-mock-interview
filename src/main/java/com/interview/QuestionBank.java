package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * 岗位题库 + 知识库（本地 JSON 文件，不连数据库）。
 * 题目来自根目录 data/questions.json（对应赛题"本地知识库资料"那一项）。
 * 改题只需编辑 JSON，不用动 Java 代码、不用重新编译。
 */
@Component
public class QuestionBank {

    /** 题库文件路径（相对项目根目录，和 config.properties 一致） */
    private static final String QUESTIONS_FILE = "data/questions.json";

    /** 一道题：题干 + 考点 + 参考要点（参考要点同时用作知识库依据和评分依据） */
    public record Question(String id, String job, String question, String point, String reference) {}

    private final List<Question> questions = new ArrayList<>();

    public QuestionBank() {
        File file = new File(QUESTIONS_FILE);
        if (!file.isFile()) {
            throw new IllegalStateException("[题库] 找不到题库文件 " + QUESTIONS_FILE
                    + "，请确认从项目根目录启动，且文件存在");
        }
        ObjectMapper mapper = new ObjectMapper();
        JsonNode root;
        try {
            root = mapper.readTree(file);
        } catch (IOException e) {
            throw new IllegalStateException("[题库] 读取题库文件失败：" + e.getMessage(), e);
        }
        if (root == null || !root.isArray()) {
            throw new IllegalStateException("[题库] 题库文件格式错误：根节点必须是 JSON 数组");
        }
        Set<String> seen = new HashSet<>();
        Set<String> seenIds = new HashSet<>();
        for (JsonNode node : root) {
            String id = require(node, "id");
            String job = require(node, "job");
            String question = require(node, "question");
            String point = require(node, "point");
            String reference = require(node, "reference");
            // 校验 job 取值：只允许 java / web（与通用题库格式规范一致）
            if (!"java".equalsIgnoreCase(job) && !"web".equalsIgnoreCase(job)) {
                throw new IllegalStateException("[题库] 非法 job 取值 '" + job + "'，只允许 java / web：" + node.toString());
            }
            // 校验同一岗位内题干不重复（key 带岗位，跨岗位同题不冲突）
            String dedupKey = job.toLowerCase() + "|" + question.trim();
            if (!seen.add(dedupKey)) {
                throw new IllegalStateException("[题库] 同岗位存在重复题干：" + question);
            }
            if (!seenIds.add(id)) {
                throw new IllegalStateException("[题库] 题目 ID 重复：" + id);
            }
            questions.add(new Question(id, job, question, point, reference));
        }
        if (questions.isEmpty()) {
            throw new IllegalStateException("[题库] 题库文件为空：" + QUESTIONS_FILE);
        }
        System.out.println("[题库] 已从 " + QUESTIONS_FILE + " 加载 " + questions.size() + " 道题");
    }

    /** 读取必填字段，缺失或非文本就抛错，避免静默产生空题目 */
    private static String require(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || !value.isTextual() || value.asText().isBlank()) {
            throw new IllegalStateException("[题库] 题目缺少必填字段 '" + field + "'：" + node.toString());
        }
        return value.asText();
    }

    /** 取某个岗位的全部题目 */
    public List<Question> byJob(String job) {
        return questions.stream().filter(q -> q.job().equalsIgnoreCase(job)).toList();
    }

        /** 按稳定 ID 查找题目；跨岗位也不会混淆。 */
    public Optional<Question> findById(String job, String id) {
        if (id == null || id.isBlank()) return Optional.empty();
        return byJob(job).stream().filter(q -> q.id().equals(id.trim())).findFirst();
    }

    /** 按题目原文精确查找一道题（评分时用它的 reference 作标准解释） */
    public Optional<Question> findByQuestion(String job, String questionText) {
        if (questionText == null) return Optional.empty();
        return byJob(job).stream()
                .filter(q -> q.question().equals(questionText.trim()))
                .findFirst();
    }

    /** 取全部岗位名称（按题库里出现的顺序去重） */
    public List<String> jobs() {
        LinkedHashSet<String> set = new LinkedHashSet<>();
        for (Question q : questions) set.add(q.job());
        return List.copyOf(set);
    }

    /**
     * 朴素 RAG：按关键词检索知识库。
     * 题目里命中越多关键词，得分越高；返回得分最高的若干条参考要点。
     * 这个方法就是"知识库检索"的落地，命中结果会打印日志证明它真的参与了回答。
     */
    public List<Question> retrieve(String job, String answer, int topN) {
        if (answer == null) answer = "";
        final String text = answer;
        // 简单分词：按常见分隔符切开，取长度>=2 的片段作为关键词
        List<String> keywords = new ArrayList<>();
        for (String part : text.split("[，。！？；,.\s、]+")) {
            if (part.length() >= 2) keywords.add(part);
        }
        // 对每道题算命中分数
        List<Map.Entry<Question, Integer>> scored = new ArrayList<>();
        for (Question q : byJob(job)) {
            int score = 0;
            String pool = q.question() + q.point() + q.reference();
            for (String kw : keywords) {
                if (pool.contains(kw)) score++;
            }
            scored.add(Map.entry(q, score));
        }
        scored.sort((a, b) -> Integer.compare(b.getValue(), a.getValue()));
        return scored.stream()
                .filter(e -> e.getValue() > 0)
                .limit(topN)
                .map(Map.Entry::getKey)
                .toList();
    }
}