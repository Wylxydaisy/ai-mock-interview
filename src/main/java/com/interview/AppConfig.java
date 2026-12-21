package com.interview;

import org.springframework.stereotype.Component;
import jakarta.annotation.PostConstruct;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Properties;

/**
 * 读取 config.properties 配置文件（API Key、模型地址等），并支持环境变量兜底。
 * 用 @Component 让 Spring 自动创建这个对象；@PostConstruct 表示对象创建后立即读取配置。
 * 配置文件不进 Git（见 .gitignore），避免把密钥传到网上。
 */
@Component
public class AppConfig {
    static final String DEFAULT_API_URL = "https://open.bigmodel.cn/api/paas/v4/chat/completions";
    static final String DEFAULT_MODEL = "glm-4-flash";

    private String apiKey = "";
    private String apiUrl = DEFAULT_API_URL;
    private String model = DEFAULT_MODEL;

    @PostConstruct
    public void load() {
        File file = new File("config.properties");
        Properties props = new Properties();
        if (file.exists()) {
            try (InputStream in = new FileInputStream(file)) {
                props.load(new InputStreamReader(in, StandardCharsets.UTF_8));
            } catch (IOException e) {
                System.out.println("[配置] 读取 config.properties 失败：" + e.getMessage());
            }
        }
        loadFrom(props, System.getenv());

        if (isDemoMode()) {
            System.out.println("[配置] 未检测到有效 API Key，使用【演示模式】（AI 回复用模拟数据，不影响流程演示）");
        } else {
            System.out.println("[配置] 已加载 API Key，使用【真实 AI 模式】");
        }
    }

    /** 包级可见：便于单元测试验证 config.properties 与环境变量的优先级和兜底逻辑 */
    void loadFrom(Properties props, Map<String, String> env) {
        String key = props == null ? "" : props.getProperty("deepseek.api.key", "").trim();
        if (!isValidApiKey(key)) {
            key = firstValidKey(env, "AI_API_KEY", "GLM_API_KEY", "DEEPSEEK_API_KEY");
        }
        this.apiKey = key;

        String url = props == null ? "" : props.getProperty("deepseek.api.url", "").trim();
        if (url.isEmpty()) {
            url = firstNonBlank(env, "AI_API_URL", "GLM_API_URL", "DEEPSEEK_API_URL");
        }
        this.apiUrl = url.isEmpty() ? DEFAULT_API_URL : url;

        String m = props == null ? "" : props.getProperty("deepseek.model", "").trim();
        if (m.isEmpty()) {
            m = firstNonBlank(env, "AI_MODEL", "GLM_MODEL", "DEEPSEEK_MODEL");
        }
        this.model = m.isEmpty() ? DEFAULT_MODEL : m;
    }

    private static boolean isValidApiKey(String key) {
        return key != null && !key.isEmpty() && !key.startsWith("sk-在这里");
    }

    private static String firstValidKey(Map<String, String> env, String... names) {
        if (env == null) return "";
        for (String name : names) {
            String value = env.get(name);
            if (value != null) {
                String trimmed = value.trim();
                if (isValidApiKey(trimmed)) {
                    return trimmed;
                }
            }
        }
        return "";
    }

    private static String firstNonBlank(Map<String, String> env, String... names) {
        if (env == null) return "";
        for (String name : names) {
            String value = env.get(name);
            if (value != null && !value.trim().isEmpty()) {
                return value.trim();
            }
        }
        return "";
    }

    /** 是否处于演示模式（未配置有效 API Key 时为 true） */
    public boolean isDemoMode() {
        return !isValidApiKey(apiKey);
    }

    public String getApiKey() { return apiKey; }
    public String getApiUrl() { return apiUrl; }
    public String getModel() { return model; }
}
