package com.interview;

import org.springframework.stereotype.Component;
import jakarta.annotation.PostConstruct;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Properties;

/**
 * 读取 config.properties 配置文件（API Key、模型地址等）。
 * 用 @Component 让 Spring 自动创建这个对象；@PostConstruct 表示对象创建后立即读取配置。
 * 配置文件不进 Git（见 .gitignore），避免把密钥传到网上。
 */
@Component
public class AppConfig {
    private String apiKey = "";
    private String apiUrl = "https://api.deepseek.com/chat/completions";
    private String model = "deepseek-chat";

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
        String key = props.getProperty("deepseek.api.key", "").trim();
        this.apiKey = key;
        this.apiUrl = props.getProperty("deepseek.api.url", apiUrl).trim();
        this.model = props.getProperty("deepseek.model", model).trim();

        if (apiKey.isEmpty() || apiKey.startsWith("sk-在这里")) {
            System.out.println("[配置] 未检测到有效 API Key，使用【演示模式】（AI 回复用模拟数据，不影响流程演示）");
        } else {
            System.out.println("[配置] 已加载 API Key，使用【真实 AI 模式】");
        }
    }

    /** 是否处于真实 AI 模式 */
    public boolean isDemoMode() {
        return apiKey.isEmpty() || apiKey.startsWith("sk-在这里");
    }

    public String getApiKey() { return apiKey; }
    public String getApiUrl() { return apiUrl; }
    public String getModel() { return model; }
}
