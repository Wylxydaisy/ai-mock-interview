# AI 模拟面试与能力提升软件

> 2026 软服实验室新生实训项目 · 面向 **Java 后端** 与 **Web 前端** 两个技术岗位的本地可运行、可追溯 AI 模拟面试系统。

## 核心特性

- **双岗位差异化情景模拟**：内置 Java 后端（19 题 / 19 条知识）与 Web 前端（28 题 / 28 条知识）两套独立题库、知识库与岗位评分侧重，题库 `reference` 仅在服务端参与评分，答题阶段绝不通过接口下发。
- **面试准备与简历匹配（可选）**：粘贴简历或项目经历后，在本地浏览器按岗位能力维度进行关键词与否定词上下文分析，自动将薄弱/未提及维度的题目排在前面（简历仅驻留内存，不上传、不落盘）。
- **多模态交互**：支持**纯文字作答**、**普通输入框语音转文字（听写追加）**与**纯语音面试模式**（浏览器原生 TTS 自动播报题目与追问 + STT 连续识别自动提交）；麦克风不可用时纯文字链路始终可用。
- **动态多轮追问与代码级去重**：`/api/chat` 结合题干、命中的知识库要点、历史多轮对话（`history`）生成针对性追问；后端通过文本归一化 + bigram Dice 相似度检测重复追问并自动触发重写。
- **四维能力评分 + 可追溯评分证据链**：输出技术正确性、知识深度、表达逻辑、岗位匹配度四维评分，逐题并行调用模型生成可追溯证据（引用原话、判定结论、逐题得分、归属维度、得分/扣分理由、薄弱点、真实命中的知识条目 `k-xxx` 与改进建议），并独立生成追问复盘点评。
- **三态隔离与防注入保护**：
  - `real`（真实大模型评分，0–100 分）、`demo`（未配置 API Key 时的本地模拟演示）、`fallback`（模型调用或 JSON 校验连续 2 次失败后的本地规则兜底，规则分封顶 50 且记录 `fallbackReason`，绝不伪装成 `real`）。
  - 通过 `<answer>` 数据区隔离、标签清洗、正则检测与误报清理防止提示词注入干扰评分。
- **成长报告与定向复练闭环**：支持按岗位与时间粒度（天/周/月）统计 `mode = real` 历史报告趋势、提取高频薄弱点、自动匹配或手动挑选考点发起定向复练，并在复练完成后按稳定 `questionId` 与评分口径进行复练前后对比；支持浅色/深色双主题与报告打印导出。

## 系统架构与核心评分链路

```mermaid
flowchart LR
  UI["原生 Web 前端<br/>(选岗/准备/面试/报告/成长)"] -->|同源 REST API| CTRL["InterviewController<br/>(参数校验与编排)"]
  CTRL --> BANK["QuestionBank<br/>(data/questions.json)"]
  CTRL --> STORE["ReportStore<br/>(data/reports/*.json)"]
  CTRL --> AI["AiClient"]
  AI --> KB["KnowledgeBase<br/>(data/knowledge/*.json)"]
  AI -->|OpenAI 兼容接口| LLM["外部大模型<br/>(智谱 glm-4-flash)"]
  AI --> PARSER["ModelReportParser<br/>(严格 JSON 与字段校验)"]
  PARSER -->|校验失败重试 2 次后| FB["本地规则兜底<br/>(mode=fallback, 上限 50)"]
```

## 技术栈

- **后端**：Spring Boot 3.3.5 + Maven Wrapper（JDK 21）
- **前端**：原生 HTML + CSS + JavaScript（无构建工具，由 Spring Boot 静态资源托管，支持浅色/深色双主题）
- **数据与持久化**：本地 UTF-8 JSON 文件（`data/questions.json`、`data/reports/*.json`）
- **知识检索（RAG）**：本地结构化知识库（`data/knowledge/java.json`、`web.json`）+ 题干/回答加权关键词检索

## 目录结构

```text
ai-mock-interview/
├── src/main/java/com/interview/   # Spring Boot 后端、AI 主流程、JSON 校验、知识检索、报告持久化
├── src/main/resources/static/     # 原生前端页面（index.html / app.js / style.css / demo.html）
├── src/test/java/com/interview/   # JUnit 5 自动化单元测试
├── data/
│   ├── questions.json             # 两岗位统一面试题库（含稳定 id 与内部评分依据 reference）
│   ├── knowledge/                 # Java / Web 本地知识库（含 content / answer / mistakes）
│   └── reports/                   # 本地落盘评估报告（含示例与答辩用真实报告）
├── docs/                          # 需求、设计、接口、Prompt、知识库、测试日志与验收材料
├── config.properties.example      # 大模型 API 配置模板
└── pom.xml / mvnw / mvnw.cmd      # Maven 构建配置与包装器
```

## 快速启动

### 1. 环境要求
- JDK 21（或向下兼容的更高版本 JDK）
- 浏览器：推荐使用 **Chrome** 或 **Edge**（完整支持语音识别与语音播报）

### 2. 配置大模型 API Key（可选）
- **演示模式（零配置）**：不配置密钥直接启动，系统自动进入【演示模式】，完整体验全部交互流程。
- **真实 AI 模式（二选一，密钥绝不入库）**：
  - **方式 A（本地配置文件）**：复制 `config.properties.example` 为根目录 `config.properties`（已加入 `.gitignore`），填入智谱 BigModel（默认 `glm-4-flash`）或其他 OpenAI 兼容接口的 API Key；
  - **方式 B（环境变量）**：设置环境变量 `AI_API_KEY`（或 `GLM_API_KEY` / `DEEPSEEK_API_KEY`），可选设置 `AI_API_URL`、`AI_MODEL`。

### 3. 启动服务

```powershell
# Windows
.\mvnw.cmd spring-boot:run
```

```bash
# macOS / Linux
./mvnw spring-boot:run
```

启动后访问：<http://localhost:8080>（接口联调测试页：<http://localhost:8080/demo.html>）。

### 4. 运行自动化测试

```powershell
# Windows
.\mvnw.cmd test
```

```bash
# macOS / Linux
./mvnw test
```

## REST API 概览

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/jobs` | 获取岗位列表（`java` / `web`） |
| `GET` | `/api/questions?job=java` | 获取岗位公开题目字段（`id` / `question` / `point`，不含 `reference`） |
| `POST` | `/api/chat` | 生成动态追问（支持 `history` 多轮上下文与重复追问自动重写） |
| `POST` | `/api/report` | 生成四维评估报告、逐题可追溯证据、追问复盘并自动落盘 |
| `GET` | `/api/reports` | 获取已落盘报告文件名列表（按时间倒序） |
| `GET` | `/api/reports/details` | 获取报告摘要列表（`file` / `job` / `mode` / `createdAt` / `scores`，供成长报告与历史对比） |
| `GET` | `/api/reports/{file}` | 读取单份已落盘报告 JSON（含路径穿越防护） |
| `POST` | `/api/ask` | 通用模型调用调试接口（仅限本地演示使用） |

完整字段契约与错误码见 [docs/api.md](docs/api.md)。

## 提交材料与过程文档索引

1. **项目源代码**：`src/main/`、`src/test/`、`pom.xml`、`mvnw*`
2. **本地题库与知识库资料**：`data/questions.json`、`data/knowledge/java.json`、`data/knowledge/web.json`
3. **工程开发过程文档**：
   - 流程总记录：[docs/工程开发流程与过程记录.md](docs/工程开发流程与过程记录.md)
   - 系统需求说明书：[docs/系统需求说明书.md](docs/系统需求说明书.md)
   - 后端接口文档：[docs/api.md](docs/api.md)
   - 通用题库格式规范：[docs/通用题库格式规范.md](docs/通用题库格式规范.md)
   - AI 模块设计与 JSON 校验说明：[docs/AI模块设计与模型JSON校验说明.md](docs/AI模块设计与模型JSON校验说明.md)
   - 知识库与检索说明：[docs/知识库与检索说明.md](docs/知识库与检索说明.md)
   - Prompt 模板与评分标准：[docs/Prompt模板.md](docs/Prompt模板.md)
   - AI 模块任务与进度记录：[docs/AI模块任务与进度记录.md](docs/AI模块任务与进度记录.md)
   - 逐日与全流程测试记录：[docs/test-log-2026-12-14.md](docs/test-log-2026-12-14.md)、[docs/test-log-2026-12-15.md](docs/test-log-2026-12-15.md)、[docs/test-log-D-2026-12-15.md](docs/test-log-D-2026-12-15.md)
4. **验收记录与证据**：[docs/验收材料/验收结论.md](docs/验收材料/验收结论.md) 及 `docs/验收材料/`、`docs/screenshots/`
