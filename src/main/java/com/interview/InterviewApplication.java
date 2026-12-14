package com.interview;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * 程序入口：Spring Boot 主类。
 * 加了 @SpringBootApplication 后，Spring 会自动扫描本包下的所有组件，
 * 并启动内置的 Tomcat 服务器（默认 8080 端口）。
 */
@SpringBootApplication
public class InterviewApplication {
    public static void main(String[] args) {
        SpringApplication.run(InterviewApplication.class, args);
        System.out.println("=== AI 模拟面试服务已启动：http://localhost:8080 ===");
    }
}
