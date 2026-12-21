# 后端接口文档（供前端 C 使用）

> 服务地址：`http://localhost:8080`
> 所有接口前缀：`/api`
> 所有 POST 请求都要带请求头：`Content-Type: application/json`
> 本文档依据 `InterviewController.java` 实际代码整理，路径已与跑通的服务核对。

## 重要说明（先看）

- **无会话 ID**：这是无状态设计，没有 `interviewId`，也没有 `start/answer/finish` 三步接口。
  前端按顺序调用即可：`取岗位 → 取题目 → 逐题提交回答拿追问 → 结束生成报告`。
- **字段名要对准**：题目字段是 `question`（不是 title）；提交回答时题目用 `q`、回答用 `a`。
  名字写错后端读不到，会拿到空值。
- **当前是演示模式**：未填 API Key 时，追问和评分由模拟逻辑生成，流程完整可演示。
  填了 Key 后自动切换真实 AI，接口路径和字段**不变**。
- **语音输入不需要后端接口**：用浏览器原生 `webkitSpeechRecognition` 在前端把语音识别成文字，
  再把文字放进 `/api/chat` 的 `answer` 字段即可。**不要去找语音接口，没有也不需要。**
  文字输入始终保留作为兜底。

---

## 错误响应格式

请求失败时（如参数不合法、读取报告不存在），后端返回统一格式：

```json
{ "error": "错误说明", "code": 400 }
```

前端判断：响应里出现 `error` 字段即视为失败，把它显示给用户即可。

---

## 接口 1：获取岗位列表

- 方法：`GET`
- 路径：`/api/jobs`
- 请求体：无

响应示例：

```json
{
  "jobs": [
    { "id": "java", "name": "Java 后端" },
    { "id": "web", "name": "Web 前端" }
  ]
}
```

---

## 接口 2：获取某岗位的题目

- 方法：`GET`
- 路径：`/api/questions?job=java`
- 查询参数：`job` —— `java` 或 `web`（不传默认 `java`）
- 请求体：无

响应示例：

```json
{
  "job": "java",
  "questions": [
    {
      "id": "java-005",
      "question": "说说 HashMap 的底层实现原理？",
      "point": "集合 / 数据结构"
    }
  ]
}
```

字段说明：

| 字段 | 含义 |
|---|---|
| `id` | 题库稳定 ID（例如 `java-005`），用于两次练习按题精确对齐 |
| `question` | 面试题目（显示在题目区） |
| `point` | 考点（可显示为标签） |

---

## 接口 3：AI 追问

- 方法：`POST`
- 路径：`/api/chat`
- 请求体：

```json
{
  "job": "java",
  "question": "说说 HashMap 的底层实现原理？",
  "answer": "基于数组和链表实现"
}
```

| 字段 | 含义 |
|---|---|
| `job` | 岗位，`java` 或 `web` |
| `question` | 当前这道题目原文 |
| `answer` | 学生本次回答（**语音识别出的文字也放这里**） |
| `history` | 可选。这道题之前的对话（前端 `buildChatHistory` 拼的文本，最多 3 轮/1500 字符）；不传时与旧行为一致 |

响应示例：

```json
{
  "followUp": "明白了。那HashMap原理，你能再深入讲讲其中的关键点吗？"
}
```

> 前端拿到 `followUp` 后可显示在对话框，作为 AI 面试官的下一句追问。
> **多轮上下文**：`history` 现在是可选入参，传了之后追问会接续上一轮（2026-12-19 起）。
> **追问去重（2026-12-20 起）**：传了 `history` 时，后端会取出其中“面试官追问：”开头的句子，与模型新生成的追问做归一化比对；如果是同一句或只是换了说法，会带着“已问过的问题列表”自动让模型重写一次（最多一次），仍重复或失败则保留原句。日志有 `[追问] 与历史追问重复，自动重写一次` / `[追问] 重复已重写为`。前端无需改。

---

## 接口 4：生成评分报告（同时落盘）

- 方法：`POST`
- 路径：`/api/report`
- 请求体：

```json
{
  "job": "java",
  "answers": [
    { "q": "说说 HashMap 的底层实现原理？", "a": "基于数组加链表，通过 hash 计算下标", "questionId": "java-005" },
    { "q": "ArrayList 和 LinkedList 的区别？", "a": "一个数组一个链表", "questionId": "java-006", "answerStatus": "answered" }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `job` | 岗位，只允许 `java` / `web`（忽略大小写与首尾空格；缺省按 `java`） |
| `answers` | 回答数组，每项 `q`=题目原文，`a`=学生回答；**不能为空**，且至少一条回答非空白 |
| `answers[].questionId` | 可选。题库稳定 ID；新前端建议随题目一起传，后端以岗位范围内有效的题库 ID 为准。旧前端不传时，后端才按题库题干精确匹配补齐 |
| `answers[].answerStatus` | 可选。当前仅 `skipped` 表示用户主动跳过；其他情况由后端按答案文本判定：有文本为 `answered`，空文本为 `unanswered`。C 接入跳过状态后传此字段 |
| `answers[].mainAnswer` | 可选。纯主回答文本（不含拼接追问），随报告落盘到 `evidence[].mainAnswer`，供报告页“你的回答”单独展示 |
| `answers[].turns` | 可选。本题追问轮次数组 `[{ q, a }]`；有值时触发独立一次追问复盘点评，写回 `evidence[].followUps`，不影响四维总分 |

> 主动跳过的题也要在 `answers` 中保留一项，至少传 `q`、`questionId`、`a: ""` 和 `answerStatus: "skipped"`；不要直接从请求数组中删掉该题。报告仍要求至少有一题存在非空回答。

**参数校验（2026-12-20 起）**：以下情况返回 HTTP 400，响应体 `{ "error": "...", "code": 400 }`，不落报告、不调用模型：
- `answers` 为 `null` 或空数组：`answers 不能为空，至少要有一道题的作答。`
- `job` 不是 `java`/`web`：`job 只允许 java 或 web，收到：xxx`
- `answers` 里所有 `a` 都是空白：`answers 中没有有效作答（所有回答为空），无法生成报告。`

> 说明：前端 `finishInterview` 早就会拦截“没有任何有效回答”，正常页面不会触发这三个 400；加校验是为了防止直接调接口生成“没有作答却有分数”的假报告（测试记录问题 17）。跳题/未作答的题仍按正常流程处理（有至少一条非空回答即可）。

响应示例：

```json
{
  "scores": {
    "technical": 72,
    "depth": 67,
    "logic": 75,
    "match": 72
  },
  "highlights": ["能够围绕核心考点展开回答", "表达思路较清晰"],
  "weaknesses": ["部分技术点可进一步深入"],
  "suggestions": ["围绕岗位核心技术栈系统复习", "多结合实际项目讲清技术选型原因"],
  "evidence": [
    {
      "question": "HashMap原理",
      "quote": "基于数组加链表实现",
      "reason": "涵盖了部分考点，可进一步深入",
      "weakPoint": "集合 / 数据结构",
      "knowledge": "HashMap 基于数组加链表实现……",
      "score": 76,
      "dimension": "technical",
      "scoreSource": "model",
      "questionId": "java-005",
      "answerStatus": "answered",
      "scoreStatus": "demo",
      "maxScore": 100
    }
  ],
  "mode": "demo",
  "reportFile": "2026-12-13T16-40-12.json"
}
```

字段说明：

| 字段 | 含义 | 用途 |
|---|---|---|
| `scores` | 四维分数（0-100），**英文 key** | 画雷达图 / 分数表 |
| `highlights` | 表现亮点 | 报告页列表 |
| `weaknesses` | 不足之处 | 报告页列表 |
| `suggestions` | 改进建议 | 报告页列表 |
| `evidence` | 逐题评分依据（可追溯） | 展示引用原话、逐题得分、主归属维度、扣分理由和命中知识 |
| `evidence[].score` | 单题得分（整数或 null；正常 real/demo 口径为 0-100，fallback 口径封顶 50） | 模型未提供时按 verdict 规则兜底（pass=85、partial=60、fail=0、unknown=null）；报告页按评分模式显示对应满分 |
| `evidence[].dimension` | 主归属维度：`technical` / `depth` / `logic` / `match` | 按题目主要考察点归属一个维度，用于统计参与题数和逐题均分 |
| `evidence[].scoreSource` | `model` 或 `rule` | 标明逐题分数来自模型还是后端规则兜底 |
| `evidence[].questionId` | 题库稳定 ID，例如 `java-005` | 前后两次练习按同一道题精确对齐；优先取本次提交的有效题库 ID；旧请求没有 ID 时按题干精确匹配，匹配不到为 `null` |
| `evidence[].answerStatus` | `answered` / `unanswered` / `skipped` | 区分已答、空白未答和用户主动跳过；旧请求按答案文本判断，只有前端明确传 `skipped` 才标主动跳过 |
| `evidence[].scoreStatus` | `real` / `demo` / `fallback` | 标明本条 evidence 所属报告的评分模式；未知模式不会伪装成以上任一状态 |
| `evidence[].maxScore` | 整数，real/demo 为 100，fallback 为 50 | 展示得分/满分，并识别不同分制；real/demo 与 fallback 不能直接相减比较 |
| `mode` | `demo`、`real` 或 `fallback` | 当前是演示模式、真实 AI 评分或本地规则兜底 |
| `job` | `java` 或 `web` | 随报告落盘的岗位标识，供成长报告按岗位筛选与历史报告标题展示 |
| `reportFile` | 落盘文件名（同时写入落盘 JSON 内部） | 后端已把这份报告存到 `data/reports/`，同秒并发自动顺延秒数防覆盖 |
| `scoreNote` | 仅 `mode=fallback` 时返回 | 规则参考分口径提示（0~50，不可与真实模型分直接比较） |
| `evidence[].mainAnswer` | 可选字符串 | 落盘的纯主回答，报告页优先用它展示“你的回答” |
| `evidence[].referenceAnswer` | 可选字符串 | 交卷后由后端按题干回填的题库参考要点，报告页默认折叠供复盘 |
| `evidence[].followUps` | 可选数组 `[{q,a,verdict,comment,correct}]` | 追问逐轮复盘分析（未作答轮次由后端固定 `verdict=unanswered`），不参与维度均分 |
| `fallbackReason` | fallback 原因对象，仅 `mode=fallback` 时返回 | `type` 区分 `model_output_invalid`（模型已返回但格式校验失败）、`ai_call_failed`（模型调用失败）、`report_processing_failed`（模型返回并通过校验，但报告后续处理失败）；`message` 为最后一次失败的简要原因。旧报告可能没有此字段 |

**scores 的四个 key 是英文，前端显示时映射成中文标签：**

| key | 中文标签 |
|---|---|
| `technical` | 技术正确性 |
| `depth` | 知识深度 |
| `logic` | 表达逻辑 |
| `match` | 岗位匹配度 |

画雷达图时按 `technical → depth → logic → match` 这个顺序取值。
前端映射示例：`labels = {technical:'技术正确性', depth:'知识深度', logic:'表达逻辑', match:'岗位匹配度'}`。

> fallback 模式下，后端会把四维规则分和每条 evidence 的非空逐题分数都封顶到 50，并将逐题分数来源标为 `rule`；`null` 仍表示未评估，不会补造分数。
> 维度参与题数与逐题均分只统计主问题 `evidence[]` 中同时具有合法 `score` 和 `dimension` 的记录；`followUps[]` 是追问复盘，不参与主问题维度统计，也不要求提供逐题分数。
> `evidence` 字段就是"评分可追溯"创新点的落地：报告里引用学生原话片段、给出扣分理由、
> 显示命中的知识库条目，并补充逐题分数与主归属维度。报告页逐题明细同时显示满分：`real/demo` 按 100 分口径，`fallback` 按 50 分规则参考口径；旧报告未标注评分模式时不猜测满分。
> **注意：现有四维总分仍由模型对整场面试整体评价，逐题分数不参与总分合成；当前没有题目权重、维度权重和明确的总分合成公式，因此不计算单题对四维总分的贡献，也不得把逐题分数相加后宣称等于四维总分。**
> 旧报告可能没有 `questionId`、`answerStatus`、`scoreStatus`、`maxScore`、`score`、`dimension`、`scoreSource`。后端不会伪造历史字段；前端应显示“未记录/待确认”，不要仅凭题干猜测稳定 ID，也不要把不同 `scoreStatus` 或不同满分口径的原始分数直接相减。

---

## 接口 5：已落盘的报告列表（答辩演示持久化用）

- 方法：`GET`
- 路径：`/api/reports`
- 请求体：无

响应示例：

```json
{
  "reports": ["2026-12-13T16-40-12.json", "2026-12-13T16-35-02.json"]
}
```

> 每次调 `/api/report` 都会自动写一份到 `data/reports/`。答辩时可打开这个目录，
> 说"每次评估都落盘了，可以追溯"。

---

## 接口 5b：已落盘报告摘要列表（成长报告 / 历史对比用）

- 方法：`GET`
- 路径：`/api/reports/details`
- 请求体：无

响应示例：

```json
{
  "reports": [
    {
      "file": "2026-12-21T18-08-26.json",
      "job": "java",
      "mode": "real",
      "createdAt": "2026-12-21T18:08:26",
      "scores": { "technical": 95, "depth": 90, "logic": 90, "match": 90 }
    }
  ]
}
```

> 新增接口，不破坏原 `/api/reports`（仍返回文件名字符串数组）。供成长报告按 `job` 分组、按 `mode` 过滤趋势及报告页定位“上次报告”对比使用；旧报告缺少 `job` 时返回空串 `""`。

---

## 接口 6：读取某一份已落盘的报告

- 方法：`GET`
- 路径：`/api/reports/{file}`（例：`/api/reports/2026-12-13T16-40-12.json`）
- 请求体：无

响应：即该报告的完整 JSON（结构与接口 4 的响应相同，后端读取时对旧报告亦自动补齐 `reportFile` 字段）。
文件不存在时返回 `{"error":"报告不存在"}`；含 `..` / `/` / `\` 的非法文件名返回 `{"error":"非法文件名"}`。

---

## 接口 7：通用模型调用（预留，前端一般不用）

- 方法：`POST`
- 路径：`/api/ask`
- 请求体：

```json
{ "prompt": "用一句话解释什么是 Java" }
```

响应示例：

```json
{ "reply": "Java 是一种面向对象的编程语言……" }
```

> ⚠️ 安全提醒：这是万能模型代理。**本地演示没问题，但绝不能暴露到公网**——
> 别人拿到地址就能刷你的 API 额度。只用 localhost 演示即可。

---

## 前端调用顺序（伪代码）

```javascript
const BASE = 'http://localhost:8080';
const post = (path, body) => fetch(BASE + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
}).then(r => r.json());

// 1. 选岗位页：取岗位
const jobs = await (await fetch(BASE + '/api/jobs')).json();

// 2. 面试页：取题目
const qs = await (await fetch(BASE + '/api/questions?job=java')).json();
const firstQ = qs.questions[0];

// 3. 学生回答后（打字或语音识别成的文字），取追问
const ch = await post('/api/chat', {
  job: 'java', question: firstQ.question, answer: '学生的回答（或语音转的文字）'
});
console.log(ch.followUp);

// 4. 结束时，取报告（后端自动落盘）
const report = await post('/api/report', {
  job: 'java',
  answers: [{ q: firstQ.question, a: '学生的回答', questionId: firstQ.id }]
});
const labels = { technical:'技术正确性', depth:'知识深度', logic:'表达逻辑', match:'岗位匹配度' };
console.log(report.scores, report.evidence, report.reportFile);
// 用户主动跳过某题时，在该题的 answer 对象中传 answerStatus: 'skipped'。
```

## 本地联调注意

- 前端若用 `file://` 直接打开 HTML，跨域请求可能被浏览器拦截。
  建议前端文件放在 `src/main/resources/static/` 下，通过 `http://localhost:8080/` 访问，同源无跨域问题。
- `InterviewController` 已配置 `@CrossOrigin(origins = "*")`，前后端分开端口也能调通。
