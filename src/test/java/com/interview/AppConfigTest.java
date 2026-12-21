package com.interview;

import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

/** AppConfig 默认值、占位符过滤及环境变量兜底单元测试。 */
class AppConfigTest {

    @Test
    void defaultsAlignWithBigModelAndStayDemoWithoutKey() {
        AppConfig config = new AppConfig();
        assertTrue(config.isDemoMode());
        assertEquals(AppConfig.DEFAULT_API_URL, config.getApiUrl());
        assertEquals(AppConfig.DEFAULT_MODEL, config.getModel());
    }

    @Test
    void fallsBackToEnvironmentVariablesWhenPropertiesMissingOrPlaceholder() {
        AppConfig config = new AppConfig();
        Properties props = new Properties();
        props.setProperty("deepseek.api.key", "sk-在这里填你的密钥");

        config.loadFrom(props, Map.of(
                "AI_API_KEY", "test-env-key-123",
                "AI_API_URL", "https://example.invalid/v1/chat/completions",
                "AI_MODEL", "custom-model"
        ));

        assertFalse(config.isDemoMode());
        assertEquals("test-env-key-123", config.getApiKey());
        assertEquals("https://example.invalid/v1/chat/completions", config.getApiUrl());
        assertEquals("custom-model", config.getModel());
    }

    @Test
    void supportsGlmAndDeepseekEnvironmentVariableAliases() {
        AppConfig config = new AppConfig();
        config.loadFrom(new Properties(), Map.of("GLM_API_KEY", "glm-env-key"));
        assertFalse(config.isDemoMode());
        assertEquals("glm-env-key", config.getApiKey());
        assertEquals(AppConfig.DEFAULT_API_URL, config.getApiUrl());
        assertEquals(AppConfig.DEFAULT_MODEL, config.getModel());
    }

    @Test
    void propertiesTakePrecedenceOverEnvironmentVariables() {
        AppConfig config = new AppConfig();
        Properties props = new Properties();
        props.setProperty("deepseek.api.key", "prop-key-456");
        props.setProperty("deepseek.api.url", "https://prop.invalid/chat");
        props.setProperty("deepseek.model", "prop-model");

        config.loadFrom(props, Map.of(
                "AI_API_KEY", "env-key-999",
                "AI_API_URL", "https://env.invalid/chat",
                "AI_MODEL", "env-model"
        ));

        assertFalse(config.isDemoMode());
        assertEquals("prop-key-456", config.getApiKey());
        assertEquals("https://prop.invalid/chat", config.getApiUrl());
        assertEquals("prop-model", config.getModel());
    }
}
