# AI 模块任务与进度记录

> 本文记录 AI 主流程、模型 JSON 解析与字段校验相关工作。完成状态以代码和测试记录为准。

## 1. 任务范围

| 任务 | 交付物 | 当前状态 |
|---|---|---|
| 梳理 AI 主流程 | AI 模块流程说明 | 已梳理 |
| 检查模型调用 | `AiClient` 调用、重试和降级逻辑 | 已检查现有实现 |
| 独立 JSON 解析与字段校验 | `ModelReportParser.java` | 本分支新增 |
| JSON 校验自动化测试 | `ModelReportParserTest.java` | 本分支新增 |
| AI 模块设计文档 | `AI模块设计与模型JSON校验说明.md` | 本分支新增 |
| README 工程路径修正 | 根目录工程说明 | 本分支更新 |

## 2. 现有实现梳理

- 模型调用由 `AiClient.callModel()` 负责，使用 Java HttpClient 发送请求。
- 追问由 `AiClient.followUp()` 负责，结合岗位、题目、回答和知识库检索结果生成 Prompt。
- 报告由 `AiClient.report()` 负责，模型评分失败时会重试并进入本地规则兜底。
- `InterviewController` 暴露 `/api/chat`、`/api/report` 等接口。
- `ReportStore` 保存报告到本地 JSON 文件。

## 3. 本次改进内容

- 将模型报告 JSON 解析与字段校验从 `AiClient` 中拆分为独立的 `ModelReportParser`。
- 对四项评分的必填性、整数类型和 0～100 范围进行校验。
- 对亮点、不足、建议数组及逐题证据字段进行类型校验。
- 允许 evidence 缺失，由现有后端补齐机制补足并标记来源。
- 校验失败继续复用现有两次重试与 fallback 机制，不把不合格 JSON 标记为真实模型评分。
- 新增单元测试覆盖正常、边界和异常输入。

## 4. 联调与验收记录

执行命令：

```powershell
.\mvnw.cmd test
```

执行结果：待在项目运行环境中执行并补充实际结果。

## 5. 后续待办

- 在配置真实模型 API Key 的环境下验证不同模型返回格式。
- 与前端联调，确认四维分数、反馈数组和逐题 evidence 展示正常。
- 将实际测试时间、结果和发现的问题补充到本文。
