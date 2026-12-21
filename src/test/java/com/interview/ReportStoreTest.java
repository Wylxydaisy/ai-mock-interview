package com.interview;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** ReportStore 落盘、防同秒覆盖、详情汇总与路径穿越防御单元测试。 */
class ReportStoreTest {

    @Test
    void saveWritesReportFileInsideJsonAndAvoidsSameSecondOverwrite(@TempDir Path tempDir) {
        ReportStore store = new ReportStore(tempDir);

        Map<String, Object> first = new LinkedHashMap<>();
        first.put("job", "java");
        first.put("mode", "real");
        first.put("scores", Map.of("technical", 90, "depth", 85, "logic", 88, "match", 86));

        Map<String, Object> second = Map.of(
                "job", "web",
                "mode", "demo",
                "scores", Map.of("technical", 70, "depth", 65, "logic", 73, "match", 70)
        );

        String file1 = store.save(first);
        String file2 = store.save(second);

        assertNotNull(file1);
        assertNotNull(file2);
        assertNotEquals(file1, file2, "同秒连续保存不应覆盖前一份报告");
        assertTrue(file1.matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}\\.json$"));
        assertTrue(file2.matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}\\.json$"));
        assertEquals(file1, first.get("reportFile"));

        Map<String, Object> loaded1 = store.read(file1);
        Map<String, Object> loaded2 = store.read(file2);
        assertEquals(file1, loaded1.get("reportFile"));
        assertEquals("java", loaded1.get("job"));
        assertEquals(file2, loaded2.get("reportFile"));
        assertEquals("web", loaded2.get("job"));

        List<Map<String, Object>> details = store.listDetails();
        assertEquals(2, details.size());
        assertEquals(file2, details.get(0).get("file"));
        assertEquals("web", details.get(0).get("job"));
        assertEquals("demo", details.get(0).get("mode"));
        assertFalse(String.valueOf(details.get(0).get("createdAt")).isBlank());
    }

    @Test
    void readBackfillsReportFileForLegacyJsonAndBlocksPathTraversal(@TempDir Path tempDir) throws Exception {
        ReportStore store = new ReportStore(tempDir);
        String legacyFile = "2026-12-20T18-00-00.json";
        Files.writeString(tempDir.resolve(legacyFile),
                "{\"mode\":\"real\",\"scores\":{\"technical\":80,\"depth\":75,\"logic\":80,\"match\":80}}",
                StandardCharsets.UTF_8);

        Map<String, Object> loaded = store.read(legacyFile);
        assertEquals(legacyFile, loaded.get("reportFile"));
        assertEquals("real", loaded.get("mode"));

        assertEquals("非法文件名", store.read("../config.properties").get("error"));
        assertEquals("非法文件名", store.read("a/b.json").get("error"));
        assertEquals("非法文件名", store.read("a\\b.json").get("error"));
        assertEquals("报告不存在", store.read("non-existent.json").get("error"));
    }
}
