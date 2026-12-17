# AI 模拟面试与能力提升软件

2026 软服实验室新生实训项目。系统支持选择 Java 后端 / Web 前端岗位，通过文本或语音作答，AI 多轮追问，最后给出四维评分、亮点、不足、改进建议和可追溯的评分证据。

## 技术栈
- 后端：Spring Boot 3.3.5 + Maven Wrapper（JDK 21）
- 前端：原生 HTML + CSS + JavaScript（由 Spring Boot 托管在 `src/main/resources/static/`）
- 数据：本地 JSON 文件（题库、会话与报告），不引入数据库
- 知识库：本地知识文件 + 关键词检索（朴素 RAG，不做向量库）
- 大模型：统一通过 `askAI(prompt)` 调用；未配置 Key 时自动进入演示模式

## 目录结构（与实际代码一致）

```
ai-mock-interview/
├── src/main/java/com/interview/   # 后端 Java 代码
│   ├── InterviewApplication.java  # Spring Boot 启动类
│   ├── InterviewController.java   # REST 接口（/api/**）
│   ├── AiClient.java              # askAI 模型调用、追问、报告生成
│   ├── QuestionBank.java          # 题库加载与题库关键词匹配
│   ├── KnowledgeRetriever.java    # 知识检索器接口（D 可替换为正式实现）
│   ├── TempKeywordRetriever.java  # 临时关键词检索实现（保底）
│   ├── KnowledgeItem.java          # 知识条目记录
│   ├── ReportValidator.java        # 报告结构 / 分数 / 引用范围校验
│   ├── ReportStore.java            # 报告本地 JSON 落盘 / 读取
│   └── AppConfig.java             # config.properties 配置读取
├── src/main/resources/static/      # 前端页面（index.html / app.js / style.css / demo.html）
├── data/
│   ├── questions.json              # 题库（java / web）
│   ├── knowledge/                  # 两岗位知识条目（A 定格式与种子，D 扩充维护）
│   └── reports/                   # 已落盘报告（保留 sample.json 作示例）
├── docs/                          # 接口文档、测试记录等过程文档
├── config.properties.example      # 模型配置模板（复制为 config.properties 使用）
├── mvnw / mvnw.cmd                # Maven Wrapper，无需本机安装 Maven
└── pom.xml
```

## 环境要求
- JDK 21（`JAVA_HOME` 指向 JDK 21 安装目录）
- Git
- 浏览器：Chrome 或 Edge（语音识别仅支持这两个，Firefox 不行）

## 快速运行
1. 克隆仓库并进入项目根目录：
   ```bash
   git clone https://github.com/Wylxydaisy/ai-mock-interview.git
   cd ai-mock-interview
   ```
2. （可选）配置真实模型：把 `config.properties.example` 复制一份改名为 `config.properties`，填入 API Key、接口地址和模型名。**不填 Key 也能跑**，程序自动用演示模式返回模拟数据。
3. 在项目根目录启动服务（Windows）：
   ```powershell
   # 如未配置 JAVA_HOME，先设置：
   # set JAVA_HOME=你的JDK21安装路径
   .\mvnw.cmd spring-boot:run
   ```
   Linux / macOS：
   ```bash
   ./mvnw spring-boot:run
   ```
4. 看到日志 `=== AI 模拟面试服务已启动：http://localhost:8080 ===` 后，浏览器打开：
   - 接口测试页：http://localhost:8080/demo.html
   - 正式页面：http://localhost:8080/index.html

> 修改 `data/questions.json` 后必须重启服务才生效（题库启动时只读一次）。

## 配置说明（config.properties）
| 字段 | 含义 |
|---|---|
| `deepseek.api.key` | 大模型 API Key；留空或填占位值走演示模式 |
| `deepseek.api.url` | 模型兼容接口地址 |
| `deepseek.model` | 模型名（当前使用 glm-4-flash） |

`config.properties` 已被 `.gitignore` 排除，**不要提交真实密钥**。

## 提交材料路径（答辩核对用）
1. 项目源代码：`src/`
2. 本地知识库资料：`data/knowledge/`、`data/questions.json`
3. 工程开发过程文档：`docs/`（接口文档、测试记录等）

## 分支与提交规范
- `main` 为可演示稳定版本；新功能从 `main` 拉功能分支开发，完成后合并。
- 提交信息前缀：`feat`（新功能）、`fix`（缺陷修复）、`docs`（文档）、`refactor`（重构）、`test`（测试）。
- 推送前先 `git pull` 同步远端，避免与他人改动冲突；只改自己负责模块的文件。
- 接口字段、Prompt 输入、报告结构有改动时，先在群里同步全体，再改代码并更新 `docs/api.md`。

## 安全注意
- `config.properties`、`*.key`、`.env` 等含密钥文件不进 Git。
- `/api/ask` 是万能模型代理，**只在本地 localhost 演示，不要暴露到公网**。
- 报告与题库运行数据按 `.gitignore` 约定处理，仅保留示例文件入库。

## 成员分工
| 成员 | 职责 | 主要交付 |
|---|---|---|
| A | 队长 · 需求与 AI 工程化 | AI 主流程、模型 JSON 解析与字段校验、需求/进度/文档/答辩组织、通用题库格式 |
| B | Java 后端 | Spring Boot 接口、`askAI(prompt)`、会话与报告 JSON 持久化、Java 题库 |
| C | Web 前端 | 原生页面、文本与语音交互、报告与证据展示、Web 题库 |
| D | Prompt · 知识检索 · 测试 | Prompt 模板、两岗位知识库、关键词检索代码及测试、测试用例与记录 |
