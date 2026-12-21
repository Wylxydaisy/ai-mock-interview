package com.interview;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** 演示模式评分与追问回归测试。 */
class AiClientDemoModeTest {

    @Test
    void noKeywordHitGetsNeutralScoreBetweenFortyAndFiftyFive() {
        assertEquals(40, AiClient.demoScore(false, 0, 0));
        assertEquals(45, AiClient.demoScore(false, 0, 50));
        assertEquals(55, AiClient.demoScore(false, 0, 150));
        assertTrue(AiClient.demoScore(false, 0, 500) <= 55);
    }

    @Test
    void blankAnswerStillGetsZeroAndFail() {
        assertEquals(0, AiClient.demoScore(true, 0, 0));
        assertEquals("fail", AiClient.demoVerdict(true));
    }

    @Test
    void nonBlankAnswerWithoutKeywordHitIsPartial() {
        assertEquals("partial", AiClient.demoVerdict(false));
    }

    @Test
    void keywordHitKeepsExistingScoringRule() {
        assertEquals(71, AiClient.demoScore(false, 1, 20));
    }

    @Test
    void answerStatusUsesAnswerTextAndPreservesExplicitSkip() {
        assertEquals("answered", AiClient.resolveAnswerStatus("有内容", ""));
        assertEquals("answered", AiClient.resolveAnswerStatus("有内容", "unanswered"));
        assertEquals("unanswered", AiClient.resolveAnswerStatus("  ", ""));
        assertEquals("skipped", AiClient.resolveAnswerStatus("", "skipped"));
        assertEquals("skipped", AiClient.resolveAnswerStatus("有内容", "SKIPPED"));
    }

    @Test
    void scoreStatusAndMaximumScoreFollowReportMode() {
        assertEquals("real", AiClient.scoreStatusForMode("real"));
        assertEquals("fallback", AiClient.scoreStatusForMode(" FALLBACK "));
        assertEquals("demo", AiClient.scoreStatusForMode("demo"));
        assertEquals("fallback", AiClient.scoreStatusForMode("fallback"));
        assertEquals(Integer.valueOf(100), AiClient.maxScoreForMode("real"));
        assertEquals(Integer.valueOf(100), AiClient.maxScoreForMode("demo"));
        assertEquals(Integer.valueOf(50), AiClient.maxScoreForMode("fallback"));
        assertNull(AiClient.maxScoreForMode("unknown"));
    }

    @Test
    void demoFollowUpUsesKnowledgePointInsteadOfRepeatingQuestion() {
        AiClient ai = new AiClient(new AppConfig(), new KnowledgeBase());
        String question = "讲讲 Java 中 == 和 equals 的区别？";
        String followUp = ai.followUp("java", question,
                "== 比较基本类型的值，引用类型比较地址；equals 用于比较对象内容。");

        assertTrue(followUp.contains("equals"));
        assertFalse(followUp.contains(question), "追问不应复读整段题干");
        assertTrue(followUp.contains("具体是怎么实现的"));
    }
}
