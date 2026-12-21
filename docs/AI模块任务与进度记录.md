# AI 模块任务与进度记录

> 负责人：A（Wylxydaisy）
>
> 本文记录 AI 主流程、模型报告 JSON 解析与字段校验、自动化测试及真实模型联调情况。完成状态以已提交代码和实际测试记录为准；尚未完成的前后端联调单独列为待办。

## 1. 任务范围与交付物

| 任务 | 交付物 | 当前状态 |
|---|---|---|
| 梳理 AI 主流程 | AI 模块流程说明 | 已完成 |
| 检查模型调用、重试与降级 | `AiClient` | 已完成 |
| 独立 JSON 解析与字段校验 | `ModelReportParser.java` | 已完成 |
| JSON 校验自动化测试 | `ModelReportParserTest.java` | 已完成，10/10 通过 |
| AI 模块设计文档 | `docs/AI模块设计与模型JSON校验说明.md` | 已完成 |
| AI 模块任务进度记录 | 本文档 | 已更新 |
| README 工程说明 | 根目录 `README.md` | 仓库已有，仍需结合最终运行环境复核 |

## 2. 现有 AI 主流程梳理

- 模型调用由 `AiClient.callModel()` 负责，使用 Java `HttpClient` 发送请求。
- 追问由 `AiClient.followUp()` 负责，结合岗位、题目、回答和知识库检索结果生成 Prompt。
- 报告由 `AiClient.report()` 负责；模型评分失败时按现有逻辑重试，并在失败后进入本地规则兜底流程。
- `InterviewController` 暴露面试交互和报告相关 API。
- `ReportStore` 将报告保存为本地 JSON 文件。

## 3. 本阶段完成的代码改进

1. 将模型报告 JSON 解析与字段校验从 `AiClient` 中拆分为独立的 `ModelReportParser`，降低模型调用与数据校验逻辑的耦合。
2. 对四项评分进行校验：`technical`（技术正确性）、`depth`（知识深度）、`logic`（表达逻辑）、`match`（岗位匹配度）；四项均要求存在、为整数且范围为 0～100。
3. 对 `highlights`、`weaknesses`、`suggestions` 三个反馈字段进行字符串数组校验。
4. 对逐题 `evidence` 的结构和字段类型进行校验；允许模型未返回 evidence，由现有后端补齐机制补足。
5. 解析或校验失败时继续使用现有重试与 fallback 机制，不将不符合约定的模型输出作为有效的真实模型报告。
6. 新增单元测试，覆盖正常解析、Markdown JSON 代码围栏、缺失 evidence、评分字段缺失、评分越界、小数评分、反馈数组类型错误、证据字段类型错误、根节点类型错误和空内容等情况。

## 4. 自动化测试记录

执行命令（项目根目录）：

```powershell
.\mvnw.cmd test
```

- 执行时间：2026-12-18 15:22:23 ～ 15:22:30（UTC+8）。
- 测试类：`com.interview.ModelReportParserTest`（10 个用例）。
- 执行结果：**Tests run: 10, Failures: 0, Errors: 0, Skipped: 0**。
- Maven 构建结果：**BUILD SUCCESS**，Total time 3.893 s。
- 结论：本次记录的 10 个解析器单元测试全部通过。

| 测试用例 | 覆盖点 | 结果 |
|---|---|---|
| `parsesPlainJsonObject` | 正常 JSON 对象解析 | 通过 |
| `parsesMarkdownJsonCodeFence` | 带 json Markdown 代码围栏的解析 | 通过 |
| `allowsMissingEvidenceBecauseBackendCanFillIt` | evidence 缺失时由后端补齐 | 通过 |
| `rejectsMissingScoreDimension` | 缺少某一维评分时拒绝 | 通过 |
| `rejectsScoreOutsideRange` | 分数超出 0～100 时拒绝 | 通过 |
| `rejectsDecimalScore` | 小数分数时拒绝 | 通过 |
| `rejectsNonStringFeedbackListItem` | 反馈数组包含非字符串元素时拒绝 | 通过 |
| `rejectsMalformedEvidenceField` | evidence 字段类型错误时拒绝 | 通过 |
| `rejectsArrayAsRootNode` | JSON 根节点为数组时拒绝 | 通过 |
| `rejectsEmptyContent` | 模型返回内容为空时拒绝 | 通过 |

## 5. 真实模型联调记录

**联调时间：** 2026-12-18 15:42（UTC+8）

使用临时注入的内部 API Key 调用 `AiClient.report()`，验证真实模型报告生成流程。密钥未写入仓库文件或提交记录。

- 模型：智谱 `glm-4-flash`。
- 调用结果：**1/1 通过**，单次调用耗时约 22.7 秒，测试构建成功。
- 返回模式：`mode=real`。
- 四维分数：`technical=90`、`depth=80`、`logic=80`、`match=80`，均为 0～100 整数并通过校验。
- 逐题证据：生成 2 条 evidence，与本次题目数一致。
- 知识库回填：命中并回填 `k-java-001`（与 equals 的区别）和 `k-java-005`（HashMap 的底层实现原理），来源标记为 `source=model`。
- 异常处理：另以临时用例验证重试和 fallback 标记；兜底结果分数封顶 50，标记 `mode=fallback` 并带有 `scoreNote`，不冒充真实评分。
- 清理说明：联调密钥仅临时注入内存；测试类和报告产物在测试后删除，未将密钥写入项目文件。

**本次验证结论：** 真实 HTTP 调用 → 模型返回 JSON → `ModelReportParser` 解析校验 → 四维评分和 evidence 生成 → 知识库命中内容回填，这条 AI 报告链路已通过本次真实模型联调。

> 本节证明后端真实模型报告调用与解析链路通过。浏览器端真实模式完整流程的后续验收见第 6 节：D 于 2026-12-20 完成 F34、F40 走查；逐题评分明细代码则于 2026-12-21 随 PR #4 合并进入 main。

## 6. 当前完成情况与剩余验收事项

| 优先级 | 事项 | 验收依据 | 状态 |
|---|---|---|---|
| 高 | 与前端 C 联调报告展示 | 四维分数、反馈数组、逐题 evidence 和知识依据已在浏览器联调记录中验证；PR #4（逐题 score/dimension 字段及报告页评分明细）已于 2026-12-21 合并到 main，合并提交为 `09905267794d2993d86f2f7ce9025a540ebbcc0a` | 已完成（PR #4 代码已进入 main；逐题评分明细新 UI 建议在最终演示前专项复核） |
| 高 | 浏览器端完整真实模式演示 | D 的 F34 Web 岗位完整走查、F40 重启 8080 后真实模式冒烟：岗位选择、作答、两轮追问、real 报告、知识命中及成长报告均有记录 | 已完成（F34、F40） |
| 中 | 最终环境配置复核 | 正式部署环境的 API Key 通过环境变量或安全配置注入，不提交密钥 | 已完成（`AppConfig` 已支持 `config.properties` 优先 + `AI_API_KEY`/`GLM_API_KEY`/`DEEPSEEK_API_KEY` 环境变量兜底，新增 `AppConfigTest` 覆盖） |
| 中 | 更新最终验收材料 | 已更新本目录下《验收结论》，补充 12-20 F27–F40 和真实模式浏览器验收结果，并记录 PR #4、PR #5 合并状态 | 已完成 |

## 7. 本人工作总结

本人（A：Wylxydaisy）负责 AI 主流程梳理、模型报告 JSON 解析与字段校验、相关自动化测试及 AI 模块技术文档。本阶段已完成独立解析器开发、四维评分和反馈/evidence 结构校验，10 个单元测试全部通过，并完成一次真实模型报告生成与知识库证据回填验证。

截至 2026-12-21，AI 后端真实模型调用、解析校验、知识库证据回填、环境变量配置兜底、真实模式浏览器流程和报告页逐题评分明细代码均已完成，全量自动化单元测试已扩展至 74 项并全部通过。
