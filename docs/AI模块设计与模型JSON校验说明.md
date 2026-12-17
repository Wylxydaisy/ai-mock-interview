# AI 模块设计与模型 JSON 校验说明

## 1. 模块职责

AI 主流程由 Spring Boot 后端负责，主要入口位于 `src/main/java/com/interview/`：

- `InterviewController`：接收前端请求，组织岗位、题目、追问和报告接口。
- `AiClient`：调用兼容 OpenAI Chat Completions 格式的大模型接口，构造追问和评分 Prompt。
- `ModelReportParser`：独立解析并校验模型生成的评估报告 JSON。
- `KnowledgeBase`：读取 `data/knowledge/java.json`、`data/knowledge/web.json` 并检索知识条目。
- `ReportStore`：把生成的报告写入 `data/reports/`。

## 2. AI 评分主流程

1. 前端提交岗位和逐题回答到 `POST /api/report`。
2. `InterviewController` 将请求中的 `q`、`a` 转成后端统一结构。
3. `AiClient.report()` 结合题目标准解释和知识库命中结果构造评分 Prompt。
4. `AiClient.callModel()` 请求模型，读取响应中的 `choices[0].message.content`。
5. `ModelReportParser.parseAndValidate()` 清理 JSON 代码块并解析对象，校验字段结构。
6. 校验成功后标记 `mode=real`，补齐逐题证据、回填知识库条目并过滤占位文本。
7. 模型调用或 JSON 校验连续失败时重试；仍失败则使用本地规则评分，标记 `mode=fallback`，并限制规则分上限。
8. `ReportStore` 保存报告，接口将结构化报告返回前端。

## 3. 模型报告 JSON 字段约定

| 字段 | 类型 | 校验规则 |
|---|---|---|
| `scores` | object | 必须包含 `technical`、`depth`、`logic`、`match` 四个字段 |
| 四个评分字段 | integer | 每项必须是 0～100 的整数 |
| `highlights` | string[] | 必须存在；每项为非空字符串；允许空数组 |
| `weaknesses` | string[] | 必须存在；每项为非空字符串；允许空数组 |
| `suggestions` | string[] | 必须存在；每项为非空字符串；允许空数组 |
| `evidence` | object[] | 可缺省或为空，由后端按回答补齐 |
| evidence.question | string | 非空题目原文 |
| evidence.quote | string | 非空回答引用 |
| evidence.reason | string | 非空评分理由 |
| evidence.weakPoint | string | 非空薄弱点；没有明显薄弱点可写“无” |
| evidence.knowledge | string | 非空知识条目说明；无命中可写“（无命中）” |
| evidence.source | string | 可选，标记 `model` 或 `local` |

解析器允许原始 JSON、Markdown JSON 代码块，以及 JSON 前有少量说明文字的输出；根节点必须是对象。不会把 JSON 数组误识别成报告对象。

## 4. 异常处理与降级策略

- 模型 HTTP 请求失败、响应缺少 content、JSON 格式错误或字段校验失败，均进入同一重试流程。
- 最多进行两次模型调用尝试；第二次仍失败，生成规则参考报告。
- 真实模型结果标记为 `real`；规则降级结果标记为 `fallback`；未配置 API Key 时标记为 `demo`。
- `fallback` 分数最高为 50，并附带 `scoreNote`，避免将关键词规则分误认为真实模型评分。
- 日志保留失败原因和截断后的原始响应片段，便于定位问题。

## 5. 测试

测试类：`src/test/java/com/interview/ModelReportParserTest.java`

覆盖场景：

- 合法 JSON 对象解析；
- Markdown JSON 代码块解析；
- evidence 缺失时允许后端补齐；
- 评分字段缺失、超范围、非整数；
- 反馈数组元素类型错误；
- evidence 字段类型错误；
- 根节点为数组、模型内容为空。

在项目根目录执行：

```bash
./mvnw test
```

Windows PowerShell：

```powershell
.\mvnw.cmd test
```

## 6. 相关代码位置

- AI 调用和评分流程：`src/main/java/com/interview/AiClient.java`
- JSON 解析与字段校验：`src/main/java/com/interview/ModelReportParser.java`
- JSON 校验测试：`src/test/java/com/interview/ModelReportParserTest.java`
- 面试接口：`src/main/java/com/interview/InterviewController.java`
- 模型配置：`src/main/java/com/interview/AppConfig.java`
