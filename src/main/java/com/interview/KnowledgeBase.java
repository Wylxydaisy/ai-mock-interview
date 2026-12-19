package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.util.*;

/**
 * 知识库：从 data/knowledge/java.json、web.json 读取知识条目，并按关键词检索。
 *
 * 检索规则（朴素关键词匹配，不用向量、不连数据库）：
 *   - 条目的关键词出现在【题目】里，每个 +3 分；
 *   - 条目的关键词出现在【回答】里，每个 +1 分；
 *   - 总分 >= 2 才算命中，按分数从高到低返回前 N 条，分数相同时保持文件里的先后顺序。
 * 题目权重更高，是因为题目决定了这道题考的是哪个知识点；回答里的关键词用来补充相关条目。
 *
 * 文件缺失或格式错误时只打印提示、返回空结果，不影响服务启动。
 */
@Component
public class KnowledgeBase {

    private static final String KNOWLEDGE_DIR = "data/knowledge";
    private static final int QUESTION_WEIGHT = 3;
    private static final int ANSWER_WEIGHT = 1;
    private static final int MIN_SCORE = 2;

    /** 一条知识：编号、主题、标题、关键词、要点说明、面试标准回答要点、常见错误说法 */
    public record Knowledge(String id, String topic, String title,
                            List<String> keywords, String content, String answer,
                            List<String> mistakes) {
        /** 展示用的短名称，例如“k-java-001 == 与 equals 的区别” */
        public String label() {
            return id + " " + title;
        }

        /** 常见错误说法合并成一句，供 Prompt 展示 */
        public String mistakesText() {
            return mistakes == null || mistakes.isEmpty() ? "" : String.join("；", mistakes);
        }
    }

    /** 一次命中：条目 + 得分 */
    public record Hit(Knowledge knowledge, int score) {}

    private final Map<String, List<Knowledge>> byJob = new HashMap<>();

    public KnowledgeBase() {
        ObjectMapper mapper = new ObjectMapper();
        for (String job : List.of("java", "web")) {
            List<Knowledge> list = new ArrayList<>();
            File file = new File(KNOWLEDGE_DIR, job + ".json");
            if (!file.isFile()) {
                System.out.println("[知识库] 未找到 " + file.getPath() + "，该岗位的知识检索将返回空结果");
            } else {
                try {
                    JsonNode root = mapper.readTree(file);
                    if (root == null || !root.isArray()) {
                        System.out.println("[知识库] " + file.getPath() + " 格式错误：最外层必须是数组");
                    } else {
                        for (JsonNode n : root) {
                            List<String> keywords = new ArrayList<>();
                            JsonNode kwNode = n.get("keywords");
                            if (kwNode != null && kwNode.isArray()) {
                                for (JsonNode k : kwNode) keywords.add(k.asText());
                            }
                            List<String> mistakes = new ArrayList<>();
                            JsonNode mkNode = n.get("mistakes");
                            if (mkNode != null && mkNode.isArray()) {
                                for (JsonNode mk : mkNode) {
                                    String m = mk.asText("").trim();
                                    if (!m.isEmpty()) mistakes.add(m);
                                }
                            }
                            list.add(new Knowledge(
                                    text(n, "id"), text(n, "topic"), text(n, "title"),
                                    keywords, text(n, "content"), text(n, "answer"), mistakes));
                        }
                    }
                } catch (IOException e) {
                    System.out.println("[知识库] 读取 " + file.getPath() + " 失败：" + e.getMessage());
                }
            }
            byJob.put(job, list);
            System.out.println("[知识库] " + job + " 已加载 " + list.size() + " 条知识");
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return (v == null || v.isNull()) ? "" : v.asText();
    }

    /** 某个岗位的全部知识条目 */
    public List<Knowledge> byJob(String job) {
        return byJob.getOrDefault(job == null ? "" : job.toLowerCase(), List.of());
    }

    /** 按关键词检索：返回得分最高的前 topN 条，没有命中则返回空列表 */
    public List<Hit> retrieve(String job, String question, String answer, int topN) {
        String q = question == null ? "" : question.toLowerCase();
        String a = answer == null ? "" : answer.toLowerCase();
        List<Hit> hits = new ArrayList<>();
        for (Knowledge k : byJob(job)) {
            int score = 0;
            for (String kw : k.keywords()) {
                String w = kw == null ? "" : kw.toLowerCase().trim();
                if (w.isEmpty()) continue;
                if (q.contains(w)) score += QUESTION_WEIGHT;
                if (a.contains(w)) score += ANSWER_WEIGHT;
            }
            if (score >= MIN_SCORE) hits.add(new Hit(k, score));
        }
        hits.sort((x, y) -> Integer.compare(y.score(), x.score())); // List.sort 是稳定排序
        return hits.size() > topN ? new ArrayList<>(hits.subList(0, topN)) : hits;
    }
}