package com.interview;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;
import jakarta.annotation.PostConstruct;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * 报告落盘：每次生成报告后写一份 JSON 到 data/reports/。
 * 这是"本地 JSON 持久化"和答辩"数据可追溯"的实证。
 */
@Component
public class ReportStore {
    // 报告存放目录（相对项目根目录）
    private static final String DIR = "data/reports";
    private final ObjectMapper mapper = new ObjectMapper();
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH-mm-ss");

    @PostConstruct
    public void init() {
        try {
            Files.createDirectories(Paths.get(DIR));
            System.out.println("[存储] 报告目录就绪：" + DIR);
        } catch (IOException e) {
            System.out.println("[存储] 创建报告目录失败：" + e.getMessage());
        }
    }

    /** 保存一份报告，返回文件名；失败返回 null（不影响主流程） */
    public String save(Map<String, Object> report) {
        String name = LocalDateTime.now().format(FMT) + ".json";
        try {
            Path file = Paths.get(DIR, name);
            mapper.writerWithDefaultPrettyPrinter().writeValue(file.toFile(), report);
            System.out.println("[存储] 报告已落盘：" + file);
            return name;
        } catch (IOException e) {
            System.out.println("[存储] 报告落盘失败：" + e.getMessage());
            return null;
        }
    }

    /** 列出所有报告文件名（最新的在前） */
    public List<String> list() {
        Path dir = Paths.get(DIR);
        if (!Files.isDirectory(dir)) return List.of();
        try (Stream<Path> s = Files.list(dir)) {
            return s.filter(p -> p.toString().endsWith(".json"))
                    .map(p -> p.getFileName().toString())
                    .sorted(Comparator.reverseOrder())
                    .toList();
        } catch (IOException e) {
            return List.of();
        }
    }

    /** 读取某一份报告；文件名做了防目录穿越校验 */
    public Map<String, Object> read(String name) {
        Map<String, Object> res = new LinkedHashMap<>();
        if (name == null || name.contains("/") || name.contains("\\") || name.contains("..")) {
            res.put("error", "非法文件名");
            return res;
        }
        try {
            Path file = Paths.get(DIR, name);
            if (!Files.exists(file)) {
                res.put("error", "报告不存在");
                return res;
            }
            String json = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            return mapper.readValue(json, Map.class);
        } catch (Exception e) {
            res.put("error", "读取失败：" + e.getMessage());
            return res;
        }
    }
}
