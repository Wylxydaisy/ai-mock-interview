package com.interview;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class QuestionBankTest {

    @Test
    void bundledQuestionsHaveStableUniqueIdsAndCanBeResolvedById() {
        QuestionBank bank = new QuestionBank();

        assertEquals("java-001", bank.byJob("java").get(0).id());
        assertEquals("web-001", bank.byJob("web").get(0).id());
        assertEquals(47, bank.byJob("java").size() + bank.byJob("web").size());

        QuestionBank.Question first = bank.byJob("java").get(0);
        assertEquals(first, bank.findById("java", first.id()).orElseThrow());
        assertEquals(first.id(), bank.findByQuestion("java", first.question()).orElseThrow().id());
        assertTrue(bank.findById("web", first.id()).isEmpty());
        assertTrue(bank.findById("java", "missing-id").isEmpty());
    }
}
