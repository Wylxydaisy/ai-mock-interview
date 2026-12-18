# AI 模拟面试与能力提升软件

2026 软服实验室新生实训项目

## 技术栈
- 后端：Spring Boot + Maven Wrapper（JDK 21）
- 前端：原生 HTML + CSS + JavaScript（由 Spring Boot 托管静态页面）
- 数据：本地 JSON 文件
- 知识库：本地知识文件 + 关键词检索

## 目录结构
- src/main/java/com/interview/    Spring Boot 后端、AI 主流程、知识检索
- src/main/resources/static/    前端页面
- data/questions.json    岗位面试题库
- data/knowledge/    两岗位知识库
- docs/    需求、设计、接口、任务与测试记录
- src/test/    自动化测试

## 运行方法
Windows：`mvnw.cmd spring-boot:run`；macOS/Linux：`./mvnw spring-boot:run`。访问 http://localhost:8080。需使用真实模型时，在项目根目录创建本地 `config.properties` 并填写 API Key（该文件已加入 .gitignore）。

## 提交材料路径
1. 项目源代码：根目录 `src/main/`、`pom.xml`、`mvnw*`
2. 本地知识库资料：data/knowledge/
3. 工程开发过程文档：`docs/`（流程总记录：`docs/工程开发流程与过程记录.md`；系统需求：`docs/系统需求说明书.md`；通用题库规范：`docs/通用题库格式规范.md`；AI 模块设计：`docs/AI模块设计与模型JSON校验说明.md`；任务进度：`docs/AI模块任务与进度记录.md`；逐日测试：`docs/test-log-2026-12-14.md`、`docs/test-log-2026-12-15.md`）
6. 单人联调验收记录：`docs/AI模拟面试单人联调验收记录.md`；验收证据：`docs/验收材料/`（验收结论、接口原始响应、前端抓包与渲染截图）
