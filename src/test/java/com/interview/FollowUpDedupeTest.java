package com.interview;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 追问去重（问题 18）相关纯函数测试：
 * 从 history 里取之前问过的追问、归一化、判断“同一句 / 换了个说法”。
 * 不调用真实模型，不依赖网络。
 */
class FollowUpDedupeTest {

    @Test
    void priorFollowUpQuestionsExtractsOnlyInterviewerLines() {
        String history = "面试官追问：微任务队列和宏任务队列的执行顺序是怎样的？\n"
                + "候选人：微任务包括 Promise.then；宏任务包括 setTimeout。\n"
                + "面试官追问：重写 equals 为什么必须重写 hashCode？\n"
                + "候选人：因为哈希值要一致。";
        List<String> asked = AiClient.priorFollowUpQuestions(history);
        assertEquals(2, asked.size());
        assertEquals("微任务队列和宏任务队列的执行顺序是怎样的？", asked.get(0));
        assertEquals("重写 equals 为什么必须重写 hashCode？", asked.get(1));
    }

    @Test
    void priorFollowUpQuestionsHandlesNullAndBlank() {
        assertTrue(AiClient.priorFollowUpQuestions(null).isEmpty());
        assertTrue(AiClient.priorFollowUpQuestions("").isEmpty());
        assertTrue(AiClient.priorFollowUpQuestions("候选人：不知道").isEmpty(), "只有候选人行时不应拿到追问");
    }

    @Test
    void normalizeIgnoresPunctuationPrefixAndWording() {
        String a = AiClient.normalizeForCompare("面试官追问：微任务队列和宏任务队列的执行顺序是怎样的？");
        String b = AiClient.normalizeForCompare("微任务队列和宏任务队列的执行顺序是怎样的");
        assertEquals(a, b);
        assertEquals(AiClient.normalizeForCompare("重载和重写有什么区别？"),
                AiClient.normalizeForCompare("重载和重写有什么不同？"), "“不同”应统一成“区别”");
        assertEquals(AiClient.normalizeForCompare("HashMap 如何解决哈希冲突？"),
                AiClient.normalizeForCompare("HashMap 怎样解决哈希冲突"), "如何/怎样应统一成怎么");
        assertEquals(AiClient.normalizeForCompare("String 为什么不可变？"),
                AiClient.normalizeForCompare("你能否说说 String 为什么不可变"), "前缀和“你能否”应去掉");
    }

    @Test
    void exactSameFollowUpIsDuplicate() {
        assertTrue(AiClient.isDuplicateFollowUp(
                "微任务队列和宏任务队列的执行顺序是怎样的？",
                List.of("微任务队列和宏任务队列的执行顺序是怎样的？")));
    }

    @Test
    void rewordingOfSameQuestionIsDuplicate() {
        assertTrue(AiClient.isDuplicateFollowUp("微任务和宏任务的执行顺序是怎样的？",
                List.of("微任务队列和宏任务队列的执行顺序是怎样的？")));
        assertTrue(AiClient.isDuplicateFollowUp("堆和虚拟机栈都是线程共享的吗？",
                List.of("堆和虚拟机栈是线程共享的吗？")));
        assertTrue(AiClient.isDuplicateFollowUp("重载和重写有什么不同？",
                List.of("重载和重写有什么区别？")));
    }

    @Test
    void differentAngleIsNotDuplicate() {
        // 同一道题的下一层追问属于正常递进，不能被误判为重复
        assertFalse(AiClient.isDuplicateFollowUp("volatile 能保证可见性吗？",
                List.of("volatile 能保证原子性吗？")), "换考点的追问不应判重");
        assertFalse(AiClient.isDuplicateFollowUp("HashMap 的扩容机制是什么？",
                List.of("HashMap 的底层实现是什么？")));
        assertFalse(AiClient.isDuplicateFollowUp("ArrayList 和 LinkedList 哪个更快？",
                List.of("ArrayList 和 LinkedList 的区别？")));
        assertFalse(AiClient.isDuplicateFollowUp("HashMap 是线程安全的吗？为什么？",
                List.of("HashMap 是线程安全的吗？")), "在同一句后追加“为什么”属于加深，不应判重");
        assertFalse(AiClient.isDuplicateFollowUp("synchronized 和 ReentrantLock 有什么区别？",
                List.of("synchronized 和 Lock 有什么区别？")));
        assertFalse(AiClient.isDuplicateFollowUp("HashMap 底层实现是什么？",
                List.of("HashMap 底层原理是什么？")));
    }

    @Test
    void emptyCandidateIsNeverDuplicate() {
        assertFalse(AiClient.isDuplicateFollowUp("", List.of("微任务和宏任务的执行顺序是怎样的？")));
        assertFalse(AiClient.isDuplicateFollowUp(null, List.of("微任务和宏任务的执行顺序是怎样的？")));
        assertFalse(AiClient.isDuplicateFollowUp("HashMap 的底层实现是什么？", null));
    }

    @Test
    void shortQuestionsAreNotDedupedByHeuristic() {
        // 长度不足 6 的问题只做归一化全等比较，避免把短问题误判成重复
        assertTrue(AiClient.isDuplicateFollowUp("什么是闭包？", List.of("什么是闭包？")));
        assertFalse(AiClient.isDuplicateFollowUp("什么是闭包？", List.of("闭包有什么用途？")));
    }

    @Test
    void duplicateCheckWorksAgainstAnyPriorRound() {
        List<String> asked = List.of(
                "微任务队列和宏任务队列的执行顺序是怎样的？",
                "重写 equals 为什么必须重写 hashCode？");
        assertTrue(AiClient.isDuplicateFollowUp("重写 equals 为什么必须重写 hashCode？", asked), "与第 2 轮重复也要识别");
        assertFalse(AiClient.isDuplicateFollowUp("微任务包括哪些？", asked));
    }
}
