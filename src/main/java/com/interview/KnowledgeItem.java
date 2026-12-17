package com.interview;

import java.util.List;

/**
 * 一条知识条目：id、岗位、分类、标题、检索关键词、要点、面试回答要点。
 * 检索器（临时关键词实现 / 后续 D 的正式实现）统一返回本记录。
 */
public record KnowledgeItem(String id, String job, String topic, String title,
                            List<String> keywords, String content, String answer) {
}
