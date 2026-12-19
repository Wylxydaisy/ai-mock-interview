package com.interview;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 关键词检索单元测试（D 负责的检索代码）。
 * 规则：关键词出现在题目里 +3 分，出现在回答里 +1 分，总分 >= 2 才算命中；
 * 按分数从高到低返回前 topN 条，分数相同保持文件顺序；岗位之间互不串。
 */
class KnowledgeBaseTest {
    private final KnowledgeBase kb = new KnowledgeBase();

    @Test
    void loadsBothJobKnowledgeFiles() {
        assertTrue(kb.byJob("java").size() >= 15, "java 至少 15 条");
        assertTrue(kb.byJob("web").size() >= 25, "web 至少 25 条");
        assertTrue(kb.byJob("unknown").isEmpty(), "未知岗位返回空列表");
    }

    @Test
    void questionKeywordHitWinsOverAnswerOnlyHit() {
        // 题干“讲讲 Java 中 == 和 equals 的区别？”命中 k-java-001 的 == / equals 两个关键词（3+3=6）
        List<KnowledgeBase.Hit> hits = kb.retrieve("java", "讲讲 Java 中 == 和 equals 的区别？", "", 3);
        assertFalse(hits.isEmpty());
        assertEquals("k-java-001", hits.get(0).knowledge().id());
        assertTrue(hits.get(0).score() >= 6, "题干命中两个关键词应 >= 6");
    }

    @Test
    void answerKeywordAddsSmallerWeight() {
        // 只有回答里提到“HashMap”：“数组、链表”等关键词也在回答里
        String answer = "HashMap 的底层是数组加链表";
        List<KnowledgeBase.Hit> hits = kb.retrieve("java", "说说集合", answer, 3);
        assertFalse(hits.isEmpty(), "回答命中关键词应能命中");
        KnowledgeBase.Hit hashMap = hits.stream()
                .filter(h -> h.knowledge().id().equals("k-java-005")).findFirst().orElse(null);
        assertNotNull(hashMap, "应命中 HashMap 底层实现原理");
        // 回答里 HashMap(+1) 数组(+1) 链表(+1) 底层实现? “底层实现”不在回答中；至少 >=2
        assertTrue(hashMap.score() >= 2 && hashMap.score() < 6, "回答命中的分数应低于题干命中");
    }

    @Test
    void belowThresholdReturnsEmpty() {
        // 只有一个回答关键词命中 = 1 分，低于阈值 2
        List<KnowledgeBase.Hit> hits = kb.retrieve("java", "", "HashMap", 5);
        assertTrue(hits.isEmpty(), "单关键词回答只有 1 分，不应命中");
    }

    @Test
    void noKeywordAtAllReturnsEmpty() {
        assertTrue(kb.retrieve("java", "你好世界", "今天天气不错", 5).isEmpty());
        assertTrue(kb.retrieve("java", null, null, 5).isEmpty(), "null 输入不抛异常、返回空");
    }

    @Test
    void resultsSortedByScoreDescending() {
        List<KnowledgeBase.Hit> hits = kb.retrieve("java", "HashMap 的底层实现原理和扩容", "数组链表红黑树", 10);
        assertTrue(hits.size() >= 2);
        for (int i = 1; i < hits.size(); i++) {
            assertTrue(hits.get(i - 1).score() >= hits.get(i).score(), "应按分数降序");
        }
    }

    @Test
    void topNLimitsResultSize() {
        List<KnowledgeBase.Hit> all = kb.retrieve("java", "HashMap 底层实现 哈希冲突 扩容", "数组 链表 红黑树", 10);
        List<KnowledgeBase.Hit> top1 = kb.retrieve("java", "HashMap 底层实现 哈希冲突 扩容", "数组 链表 红黑树", 1);
        assertEquals(1, top1.size());
        assertEquals(all.get(0).knowledge().id(), top1.get(0).knowledge().id());
    }

    @Test
    void jobsAreIsolated() {
        // Java 题在 web 岗位检索不应拿到 Java 条目
        List<KnowledgeBase.Hit> webHits = kb.retrieve("web", "讲讲 Java 中 == 和 equals 的区别？", "", 5);
        assertTrue(webHits.isEmpty(), "web 岗位不应命中 java 知识条目");
        List<KnowledgeBase.Hit> webOwn = kb.retrieve("web", "什么是事件循环（Event Loop）？", "", 2);
        assertFalse(webOwn.isEmpty());
        assertEquals("k-web-001", webOwn.get(0).knowledge().id());
    }

    @Test
    void hitExposesIdTitleAndMistakes() {
        KnowledgeBase.Knowledge k = kb.retrieve("java", "HashMap 是线程安全的吗", "HashMap 是线程安全的", 1)
                .get(0).knowledge();
        assertEquals("k-java-005", k.id());
        assertEquals("k-java-005 HashMap 的底层实现原理", k.label(), "label 必须带编号，供报告回填");
        assertFalse(k.mistakesText().isEmpty(), "知识条目应带常见错误说法");
        assertTrue(k.mistakesText().contains("HashMap 是线程安全的"), "常见错误说法应包含典型误答");
    }

    @Test
    void everyQuestionHasAtLeastOneKnowledgeHit() {
        // 题库 47 题（java 19 / web 28）用题干检索，每题都应有至少一条知识命中
        for (String job : List.of("java", "web")) {
            for (QuestionBank.Question q : new QuestionBank().byJob(job)) {
                List<KnowledgeBase.Hit> hits = kb.retrieve(job, q.question(), "", 1);
                assertFalse(hits.isEmpty(), job + " 题「" + q.question() + "」题干检索不到知识条目");
            }
        }
    }

    @Test
    void newEntriesCoverProjectAndBehaviorQuestions() {
        assertEquals("k-java-016", kb.retrieve("java", "介绍一个你做过或最熟悉的项目。", "", 1).get(0).knowledge().id());
        assertEquals("k-web-027", kb.retrieve("web", "做一个搜索框，输入后实时请求接口搜索，你会怎么设计？", "", 1).get(0).knowledge().id());
        assertEquals("k-web-028", kb.retrieve("web", "产品经理临时加需求，但明天就要上线，你会怎么处理？", "", 1).get(0).knowledge().id());
    }
}
