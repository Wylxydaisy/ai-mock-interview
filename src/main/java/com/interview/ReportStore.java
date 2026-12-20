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
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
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

    /** 文件名形如 2026-12-20T19-59-44.json → 2026-12-20T19:59:44，与前端 parseReportTime 的正则一致 */
    private static final Pattern REPORT_TIME = Pattern.compile(
            "^(\\d{4}-\\d{2}-\\d{2})T(\\d{2})-(\\d{2})-(\\d{2})\\.json$");

    /** 从文件名解析创建时间；非标准文件名（如 sample.json）返回空串 */
    private static String createdAtOf(String file) {
        if (file == null) return "";
        Matcher m = REPORT_TIME.matcher(file);
        if (!m.matches()) return "";
        return m.group(1) + "T" + m.group(2) + ":" + m.group(3) + ":" + m.group(4);
    }

    /**
     * 报告列表详情：每项含 file / job / mode / createdAt / scores。
     * 供成长报告按岗位分组筛选、按 mode 决定是否计入趋势；老报告缺 job 时按缺省处理。
     * 单份读取失败（缺字段/损坏）不影响其余报告。
     */
    public List<Map<String, Object>> listDetails() {
        List<Map<String, Object>> details = new ArrayList<>();
        for (String file : list()) {
            Map<String, Object> raw = read(file);
            if (raw == null || raw.containsKey("error")) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("file", file);
            Object job = raw.get("job");
            item.put("job", job == null ? "" : job);
            Object mode = raw.get("mode");
            item.put("mode", mode == null ? "unknown" : mode);
            item.put("createdAt", createdAtOf(file));
            Object scores = raw.get("scores");
            item.put("scores", scores == null ? Map.of() : scores);
            details.add(item);
        }
        return details;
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
