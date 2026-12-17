package com.interview;

import java.util.List;

/**
 * 知识检索器接口：根据岗位、题干和学生回答，返回相关度最高的知识条目。
 * 先由 TempKeywordRetriever 提供保底实现；后续 D 可替换为正式检索类，不改动调用方。
 */
public interface KnowledgeRetriever {

    /**
     * 检索命中的知识条目。
     *
     * @param job     岗位标识（java / web）
     * @param question 题干原文
     * @param answer  学生本次回答
     * @param topK    最多返回条数
     * @return 按相关度降序的命中条目；无命中返回空列表，绝不返回全库兜底
     */
    List<KnowledgeItem> search(String job, String question, String answer, int topK);
}
