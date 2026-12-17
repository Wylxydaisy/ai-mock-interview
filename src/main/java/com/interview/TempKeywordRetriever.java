package com.interview;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 临时关键词检索器（D 正式检索类接入前的保底实现）。
 * 启动时一次性把 java.json / web.json 读进内存，不每次请求读盘；
 * 按关键词与标题加权打分，无命中返回空列表，不做全库兜底。
 */
@Component
public class TempKeywordRetriever implements KnowledgeRetriever {

    private static final String DIR = "data/knowledge";
    private static final Map<String, String> FILES = Map.of("java", "java.json", "web", "web.json");

    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, List<KnowledgeItem>> store = new HashMap<>();

    @PostConstruct
    public void init() {
        for (Map.Entry<String, String> entry : FILES.entrySet()) {
            String job = entry.getKey();
            File file = new File(DIR, entry.getValue());
            List<KnowledgeItem> items = new ArrayList<>();
            if (file.isFile()) {
                try {
                    JsonNode root = mapper.readTree(file);
                    if (root != null && root.isArray()) {
                        for (JsonNode node : root) {
                            if (node == null || !node.isObject()) {
                                continue;
                            }
                            List<String> keywords = new ArrayList<>();
                            JsonNode kwNode = node.get("keywords");
                            if (kwNode != null && kwNode.isArray()) {
                                for (JsonNode k : kwNode) {
                                    if (k != null && !k.asText().isBlank()) {
                                        keywords.add(k.asText().trim());
                                    }
                                }
                            }
                            items.add(new KnowledgeItem(
                                    textOf(node, "id"), job, textOf(node, "topic"), textOf(node, "title"),
                                    List.copyOf(keywords), textOf(node, "content"), textOf(node, "answer")));
                        }
                    }
                } catch (IOException e) {
                    System.out.println("[知识库] 读取 " + file.getName() + " 失败：" + e.getMessage());
                }
            }
            store.put(job, items);
        }
        int total = store.values().stream().mapToInt(List::size).sum();
        System.out.println("[知识库] 临时检索器已加载 " + total + " 条知识条目");
    }

    @Override
    public List<KnowledgeItem> search(String job, String question, String answer, int topK) {
        String jobKey = job == null ? "" : job.toLowerCase();
        List<KnowledgeItem> pool = store.getOrDefault(jobKey, List.of());
        String q = question == null ? "" : question;
        String a = answer == null ? "" : answer;

        List<Map.Entry<KnowledgeItem, Integer>> scored = new ArrayList<>();
        for (KnowledgeItem item : pool) {
            int score = 0;
            for (String kw : item.keywords()) {
                if (kw.isBlank()) {
                    continue;
                }
                if (a.contains(kw)) {
                    score += 2;
                }
                if (q.contains(kw)) {
                    score += 3; // 题干命中权重高于回答命中
                }
            }
            if (!item.title().isBlank() && (q.contains(item.title()) || a.contains(item.title()))) {
                score += 3;
            }
            scored.add(Map.entry(item, score));
        }

        scored.sort((x, y) -> Integer.compare(y.getValue(), x.getValue()));
        List<KnowledgeItem> hits = scored.stream()
                .filter(e -> e.getValue() > 0)
                .limit(topK)
                .map(Map.Entry::getKey)
                .toList();

        System.out.println("[检索] 本次命中：" + (hits.isEmpty() ? "无"
                : hits.stream().map(KnowledgeItem::id).collect(Collectors.joining(", "))));
        return hits;
    }

    private static String textOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v == null ? "" : v.asText().trim();
    }
}
