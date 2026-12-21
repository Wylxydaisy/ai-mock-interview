package com.interview;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class QuestionBankTest {

    @Test
    void bundledQuestionsHaveStableUniqueIdsAndCanBeResolvedById() {
        QuestionBank bank = new QuestionBank();

        assertEquals("java-001", bank.byJob("java").get(0).id());
        assertEquals("web-001", bank.byJob("web").get(0).id());
        List<QuestionBank.Question> all = java.util.stream.Stream
                .concat(bank.byJob("java").stream(), bank.byJob("web").stream()).toList();
        Set<String> ids = all.stream().map(QuestionBank.Question::id).collect(Collectors.toSet());
        assertEquals(all.size(), ids.size(), "题库中的稳定 ID 必须全局唯一");

        QuestionBank.Question first = bank.byJob("java").get(0);
        assertEquals(first, bank.findById("java", first.id()).orElseThrow());
        assertEquals(first.id(), bank.findByQuestion("java", first.question()).orElseThrow().id());
        assertTrue(bank.findById("web", first.id()).isEmpty());
        assertTrue(bank.findById("java", "missing-id").isEmpty());
    }
}
