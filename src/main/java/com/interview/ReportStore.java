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
    // 默认报告存放目录（相对项目根目录）
    private static final String DEFAULT_DIR = "data/reports";
    private final Path dir;
    private final ObjectMapper mapper = new ObjectMapper();
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH-mm-ss");

    public ReportStore() {
        this(Paths.get(DEFAULT_DIR));
    }

    /** 包级可见：供单元测试使用临时目录隔离测试 */
    ReportStore(Path dir) {
        this.dir = dir;
    }

    @PostConstruct
    public void init() {
        try {
            Files.createDirectories(dir);
            System.out.println("[存储] 报告目录就绪：" + dir);
        } catch (IOException e) {
            System.out.println("[存储] 创建报告目录失败：" + e.getMessage());
        }
    }

    /** 保存一份报告，落盘 JSON 同时含 reportFile；同秒并发自动顺延秒数避免覆盖；失败返回 null */
    public synchronized String save(Map<String, Object> report) {
        try {
            Files.createDirectories(dir);
            LocalDateTime dt = LocalDateTime.now();
            String name = dt.format(FMT) + ".json";
            Path file = dir.resolve(name);
            while (Files.exists(file)) {
                dt = dt.plusSeconds(1);
                name = dt.format(FMT) + ".json";
                file = dir.resolve(name);
            }
            Map<String, Object> toWrite = new LinkedHashMap<>(report);
            toWrite.put("reportFile", name);
            mapper.writerWithDefaultPrettyPrinter().writeValue(file.toFile(), toWrite);
            try {
                report.put("reportFile", name);
            } catch (UnsupportedOperationException ignored) {
                // 入参为不可变 Map 时仅落盘写入 reportFile，不抛异常
            }
            System.out.println("[存储] 报告已落盘：" + file);
            return name;
        } catch (IOException e) {
            System.out.println("[存储] 报告落盘失败：" + e.getMessage());
            return null;
        }
    }

    /** 列出所有报告文件名（最新的在前） */
    public List<String> list() {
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
            Path file = dir.resolve(name);
            if (!Files.exists(file)) {
                res.put("error", "报告不存在");
                return res;
            }
            String json = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            @SuppressWarnings("unchecked")
            Map<String, Object> map = mapper.readValue(json, Map.class);
            if (map != null && !map.containsKey("error")) {
                map.putIfAbsent("reportFile", name);
            }
            return map;
        } catch (Exception e) {
            res.put("error", "读取失败：" + e.getMessage());
            return res;
        }
    }
}
