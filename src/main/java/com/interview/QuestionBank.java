package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.util.*;

/**
 * 岗位题库：从 data/questions.json 加载题目（题干 + 考点 + 参考要点）。
 * 独立知识库条目由 KnowledgeRetriever 负责，本类不再维护。
 * 改题只需编辑 JSON，不用动 Java 代码、不用重新编译。
 */
@Component
public class QuestionBank {

    /** 题库文件路径（相对项目根目录，和 config.properties 一致） */
    private static final String QUESTIONS_FILE = "data/questions.json";

    /** 一道题：题干 + 考点 + 参考要点（参考要点同时用作评分依据） */
    public record Question(String job, String question, String point, String reference) {}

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
        for (JsonNode node : root) {
            String job = require(node, "job");
            String question = require(node, "question");
            String point = require(node, "point");
            String reference = require(node, "reference");
            questions.add(new Question(job, question, point, reference));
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

    /** 朴素关键词检索题库：题干/考点/参考要点命中越多得分越高，返回得分最高的若干题 */
    public List<Question> retrieve(String job, String answer, int topN) {
        List<String> tokens = tokenize(answer);
        List<Map.Entry<Question, Integer>> scored = new ArrayList<>();
        for (Question q : byJob(job)) {
            int score = 0;
            String pool = q.question() + q.point() + q.reference();
            for (String kw : tokens) {
                if (pool.contains(kw)) {
                    score++;
                }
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

    /** 简单分词：按常见分隔符切开，取长度>=2 的片段作为关键词 */
    private static List<String> tokenize(String text) {
        List<String> tokens = new ArrayList<>();
        if (text == null) {
            return tokens;
        }
        for (String part : text.split("[，。！？；,.\\s、]+")) {
            if (part.length() >= 2) {
                tokens.add(part);
            }
        }
        return tokens;
    }
}
