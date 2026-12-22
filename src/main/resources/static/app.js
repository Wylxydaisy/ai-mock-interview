/* ===== AI 模拟面试 前端逻辑（原生 JS，无框架） ===== */
(function () {
  'use strict';

  /* ===== 主题：浅色 / 深色（只持久化主题偏好，简历等业务数据仍不落盘） ===== */
  var THEME_KEY = 'ai-interview-theme';
  var THEME_LIST = ['light', 'dark'];

  function storedTheme() {
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      return THEME_LIST.indexOf(saved) >= 0 ? saved : '';
    } catch (e) {
      return '';
    }
  }

  function applyTheme(theme) {
    var next = THEME_LIST.indexOf(theme) >= 0 ? theme : 'light';
    document.documentElement.setAttribute('data-theme', next);

    var lightBtn = el('btn-theme-light');
    var darkBtn = el('btn-theme-dark');
    if (lightBtn) {
      lightBtn.classList.toggle('is-active', next === 'light');
      lightBtn.setAttribute('aria-pressed', next === 'light' ? 'true' : 'false');
    }
    if (darkBtn) {
      darkBtn.classList.toggle('is-active', next === 'dark');
      darkBtn.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
    }
    return next;
  }

  function setTheme(theme) {
    var next = applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch (e) {
      // 隐私模式下写入失败不影响本次切换
    }
  }

  // 首屏尽早应用，避免深色用户看到白屏闪烁
  applyTheme(storedTheme() || 'light');

  // 接口统一走同源相对路径，由 Spring Boot 静态资源 + /api 一起提供
  var ENDPOINTS = {
    jobs: '/api/jobs',
    questions: function (job) { return '/api/questions?job=' + encodeURIComponent(job); },
    chat: '/api/chat',
    report: '/api/report',
    reports: '/api/reports',
    reportDetails: '/api/reports/details',
    reportFile: function (file) { return '/api/reports/' + encodeURIComponent(file); }
  };

  var JOB_NAME_FALLBACK = { java: 'Java 后端', web: 'Web 前端' };

  var VOICE_IDLE_HINT = '语音识别使用浏览器能力（zh-CN），首次使用需允许麦克风权限。';

  var DIMENSIONS = [
    ['technical', '技术正确性'],
    ['depth', '知识深度'],
    ['logic', '表达逻辑'],
    ['match', '岗位匹配度']
  ];

  // 岗位能力模型（静态展示 + 简历关键词匹配用；第三项为该维度的关键词）
  var JOB_MODELS = {
    java: {
      name: 'Java 后端',
      summary: '偏服务端实现与稳定性，重视原理深度和问题定位能力。',
      dimensions: [
        ['语言与集合', 'Java 基础语法、集合源码、泛型与异常处理',
          ['Java', '集合', 'HashMap', 'ArrayList', '泛型', '异常', 'Stream', '重写', '重载', 'String']],
        ['并发与 JVM', '线程池、锁与内存模型、GC、类加载',
          ['线程', '并发', '锁', 'synchronized', 'volatile', '线程池', 'JVM', 'GC', '垃圾回收', '内存模型', '类加载']],
        ['框架与工程', 'Spring Boot 自动配置、REST 接口、参数校验',
          ['Spring', 'Spring Boot', 'SpringBoot', 'MVC', 'REST', '接口', '参数校验', 'AOP', 'IOC', '日志']],
        ['数据与存储', 'SQL 与索引、缓存、事务边界',
          ['MySQL', 'SQL', '索引', '事务', 'Redis', '缓存', '数据库', '分库', '分表']],
        ['项目与排错', '技术选型理由、线上问题定位、STAR 表达',
          ['项目', '负责', '排查', '定位', '上线', '压测', '性能优化', '故障', '日志分析']]
      ]
    },
    web: {
      name: 'Web 前端',
      summary: '偏页面实现与用户体验，重视布局、异步与性能。',
      dimensions: [
        ['HTML / CSS', '语义化、盒模型、Flex / Grid、响应式与 BFC',
          ['HTML', 'CSS', '盒模型', 'Flex', 'Grid', '响应式', '语义化', 'BFC', '选择器', '布局']],
        ['JavaScript', '闭包与原型、this、事件循环、Promise 与拷贝',
          ['JavaScript', '闭包', '原型', 'this', '事件循环', 'Promise', 'async', 'await', '深拷贝', '浅拷贝', '数组']],
        ['浏览器与网络', 'HTTP 缓存、跨域、WebSocket、性能与白屏排查',
          ['HTTP', '缓存', '跨域', 'CORS', 'WebSocket', '性能优化', '白屏', '浏览器', '首屏', '网络']],
        ['框架基础', 'Vue / React 响应式、组件通信、虚拟 DOM、路由',
          ['Vue', 'React', '响应式', '组件', '虚拟 DOM', '虚拟DOM', 'diff', '路由', 'Vuex', 'Pinia', 'Redux']],
        ['项目与协作', '组件设计、联调排期、需求变更沟通',
          ['项目', '负责', '协作', '联调', '需求', '排期', '组件库', '重构']]
      ]
    }
  };

  var state = {
    jobId: '',
    jobName: '',
    questions: [],
    index: 0,
    threads: Object.create(null),   // 题号 -> 聊天记录
    answers: Object.create(null),   // 题号 -> 最终回答（含后续追问回答）
    mainAnswers: Object.create(null), // 题号 -> 首次主回答（不追问覆盖）
    drafts: Object.create(null),    // 题号 -> textarea 草稿
    skippedIndexes: [],             // 题号列表：用户主动跳过（进入下一题/上一题且本题无有效回答）
    practicePoint: '',              // 专项复练的考点（空表示完整面试）
    practiceKind: '',               // ''=普通/准备页复练，'growth'=历史薄弱点复练
    practiceSource: '',             // 'auto'=自动匹配，'manual'=手动选择考点
    practiceTopic: '',              // 手动选择的考点/分类
    practiceQuestionTexts: [],      // 本次复练题目题干（题库无 id，用题干做关联键）
    practiceEvidence: null,         // 复练前的原证据（weakPoint/question/verdict/reason/knowledge）
    practiceSourceReportId: '',     // 复练前报告文件名
    practiceSourceWeakPoint: '',    // 原薄弱方向
    practiceSourceQuestion: '',     // 原 evidence.question
    practicePointTotal: 0,          // 手动选择时该考点题目总数
    practiceSession: null,          // 当前复练会话（本地存储快照）
    practiceSessionId: '',          // 当前复练会话 ID（防止内存对象丢失后无法写回）
    resumeText: '',                 // 面试准备：简历/项目文本（仅本地，不持久化）
    matchResult: null,              // 面试准备：各维度证据状态
    focusPlan: null,                // 面试准备：本轮重点考察方向
    prepJob: null,                  // 面试准备中的岗位
    liveReport: null,               // 本次面试生成的报告
    endReason: '',                  // 本次面试的结束原因（仅前端记录，用于页面展示/摘要）
    reportView: null,               // 当前报告页展示的数据 { report, meta }：演示/复制/导出共用
    growth: null,                   // 成长报告聚合结果缓存（前端缓存，刷新才重拉）
    historyFiles: [],               // 历史报告文件名缓存（判断原报告是否可打开）
    practiceReportCandidates: null, // 复练记录中心：报告候选缓存（file/job/createdAt）
    voiceSupported: false,
    voiceMode: false,               // false=纯文字，true=纯语音（仅内存，切题保留）
    voiceSubmitting: false,         // 语音回答自动提交中
    listening: false,
    recognition: null,
    dictating: false,               // 文本输入框语音输入中（只转写，不自动提交）
    dictationRec: null,             // 语音输入专用识别实例（与语音模式互不共用）
    dictationBase: '',              // 开始录音时输入框已有内容
    dictationFinal: '',             // 本轮已确认的识别文本
    dictationInterim: '',           // 本轮临时识别文本（停止时一并保留，避免丢最后一句）
    busy: false,
    busyPhase: '',                  // '' | 'answer' | 'followup'：本次请求是首答还是追问，仅影响按钮文案
    followUpSkipped: Object.create(null), // 题号 -> true：本轮的追问被用户主动跳过（仅前端会话状态）
    uncertainIndexes: Object.create(null), // 题号 -> true：提交结果不确定（超时 / 网络 / 5xx），答案尚未确认入库
    timerLimitSec: 0,               // 0=不限时，180 / 300 = 每题秒数（仅本次面试会话，不伪造剩余时间）
    timer: {
      questionIndex: -1,
      running: false,
      expired: false,
      deadlineAt: 0,
      remainingMs: 0,
      reason: '',                   // ''|'judging'|'dialog'|'hidden'|'done'|'skipped'|'expired'
      followUp: false,
      warned30: false
    },
    timerRestorePending: false,     // 刷新恢复：只恢复偏好，不恢复精确剩余时间
    retryContext: null              // 最近一次可重试失败（仅内存，不落盘）
  };

  // 报告渲染令牌：异步对比结果回来时，只有当前这一次渲染还能写入 DOM
  var reportRenderToken = 0;

  function el(id) {
    return document.getElementById(id);
  }

  /* ===== 请求封装：统一处理网络异常、HTTP 状态码、业务 error 字段 ===== */
  function ApiError(message, code) {
    this.name = 'ApiError';
    this.message = message || '未知错误';
    this.code = code || '';
  }
  ApiError.prototype = Object.create(Error.prototype);

  // 单次请求上限：避免网络挂起时按钮与题号一直停在“等待判断”
  var API_TIMEOUT_MS = 60000;

  /* ===== 诊断信息：只记录最近 5 次失败的操作 / 接口 / 错误码 / 摘要 =====
     不记录回答内容、简历、token 等敏感信息；控制台可通过 __aiInterviewDiagnostics() 查看。 */
  var diagnostics = [];

  function recordDiagnostic(action, detail) {
    var info = detail || {};
    var item = {
      at: new Date().toISOString(),
      action: asText(action, 'unknown'),
      path: asText(info.path, ''),
      code: asText(info.code, ''),
      message: asText(info.message, '')
    };
    diagnostics.push(item);
    if (diagnostics.length > 5) {
      diagnostics.shift();
    }
    try {
      console.warn('[诊断]', item);
    } catch (e) {
      // 控制台不可用时忽略
    }
  }

  if (typeof window !== 'undefined') {
    window.__aiInterviewDiagnostics = function () {
      return diagnostics.slice();
    };
  }

  /** 统一构造并记录请求错误，避免每个分支重复写诊断日志 */
  function apiFailure(action, path, code, message) {
    recordDiagnostic(action || path, { path: path, code: code, message: message });
    return new ApiError(message, code);
  }

  async function apiFetch(path, options) {
    var opts = Object.assign({ headers: {} }, options || {});
    var action = asText(opts.action, '') || path;
    delete opts.action;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = 0;
    if (controller) {
      opts.signal = controller.signal;
      timer = window.setTimeout(function () {
        controller.abort();
      }, API_TIMEOUT_MS);
    }

    var res;
    var data = null;
    var badJson = false;
    try {
      res = await fetch(path, opts);
      try {
        data = await res.json();
      } catch (e) {
        badJson = true;
      }
    } catch (e) {
      if (e && (e.name === 'AbortError' || e.code === 20)) {
        throw apiFailure(action, path, 'TIMEOUT',
          '请求超时（' + Math.round(API_TIMEOUT_MS / 1000) + ' 秒），请稍后重试（' + path + '）。');
      }
      throw apiFailure(action, path, 'NETWORK',
        '网络请求失败，请确认后端服务已启动（' + path + '）。');
    } finally {
      if (timer) {
        window.clearTimeout(timer);
      }
    }

    if (!res.ok) {
      var msg = data && typeof data.error === 'string' && data.error
        ? data.error
        : '请求失败（HTTP ' + res.status + '）';
      throw apiFailure(action, path,
        data && data.code ? String(data.code) : 'HTTP_' + res.status, msg);
    }

    // 后端部分接口（如 /api/reports/{file}）出错时仍是 200 + { error }
    if (data && typeof data === 'object' && typeof data.error === 'string' && data.error) {
      throw apiFailure(action, path, data.code ? String(data.code) : 'BUSINESS_ERROR', data.error);
    }

    if (badJson) {
      throw apiFailure(action, path, 'BAD_JSON', '服务端返回的内容不是合法 JSON。');
    }
    return data;
  }

  function postJSON(path, payload, action) {
    return apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      action: action || ''
    });
  }

  /* ===== 防御性取值工具 ===== */
  function asText(value, fallback) {
    if (typeof value === 'string') {
      return value.trim() ? value : fallback;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return fallback;
  }

  function asList(value) {
    if (Array.isArray(value)) {
      return value.filter(function (item) {
        return item !== null && item !== undefined && String(item).trim() !== '';
      }).map(String);
    }
    if (typeof value === 'string' && value.trim()) {
      return [value];
    }
    return [];
  }

  function asScore(value) {
    var n = typeof value === 'number' ? value : Number(value);
    if (!isFinite(n)) {
      return 0;
    }
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  /* ===== Markdown 安全渲染（报告类文本的唯一入口） =====
     只解析受控的 Markdown 子集，并且全部用 DOM API 生成节点，不拼 innerHTML：
     1) 普通文本一律走 createTextNode，天然转义，不会被当作 HTML 执行；
     2) 链接只允许 http / https / mailto，javascript:、data: 等危险链接按纯文本展示；
     3) 不支持原始 HTML、script、iframe、事件属性，出现时只当普通文字输出；
     4) 支持：代码块、行内代码、粗体、斜体、删除线、有序/无序列表、标题、引用、分隔线、段落与换行。 */
  var MD_FENCE_LINE = /^\s*```([A-Za-z0-9_+-]*)\s*$/;
  var MD_HEADING_LINE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  var MD_UL_LINE = /^\s{0,3}[-*+]\s+(.*)$/;
  var MD_OL_LINE = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
  var MD_QUOTE_LINE = /^\s{0,3}>\s?(.*)$/;
  var MD_HR_LINE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
  var MD_INLINE = /(`[^`\n]*`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_|\[[^\]\n]*\]\([^)\s]*\))/g;

  /** 链接白名单：只放行 http/https/mailto，其它（含相对路径与伪协议）返回空串 */
  function markdownSafeHref(raw) {
    var href = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!href) {
      return '';
    }
    if (/^https?:\/\/\S+$/i.test(href) || /^mailto:\S+$/i.test(href)) {
      return href;
    }
    return '';
  }

  /** 行内语法：行内代码 / 粗体 / 删除线 / 斜体 / 链接；递归解析，文本节点天然转义 */
  function appendMarkdownInline(parent, text) {
    var source = String(text === null || text === undefined ? '' : text);
    // 每次都用独立的 RegExp：递归解析粗体/斜体时不会互相重置 lastIndex
    var pattern = new RegExp(MD_INLINE.source, 'g');
    var last = 0;
    var match;
    while ((match = pattern.exec(source)) !== null) {
      if (match.index > last) {
        parent.appendChild(document.createTextNode(source.slice(last, match.index)));
      }
      var token = match[0];
      var head = token.slice(0, 2);
      if (token.charAt(0) === '`') {
        var code = document.createElement('code');
        code.className = 'md-code';
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (head === '**' || head === '__') {
        var strong = document.createElement('strong');
        strong.className = 'md-strong';
        appendMarkdownInline(strong, token.slice(2, -2));
        parent.appendChild(strong);
      } else if (head === '~~') {
        var del = document.createElement('del');
        del.className = 'md-del';
        appendMarkdownInline(del, token.slice(2, -2));
        parent.appendChild(del);
      } else if (token.charAt(0) === '[') {
        var split = token.indexOf('](');
        var label = token.slice(1, split);
        var href = markdownSafeHref(token.slice(split + 2, -1));
        if (href) {
          var link = document.createElement('a');
          link.className = 'md-link';
          link.href = href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = label || href;
          parent.appendChild(link);
        } else {
          // 危险或未知协议：不生成 <a>，按原文展示
          parent.appendChild(document.createTextNode(token));
        }
      } else {
        var em = document.createElement('em');
        em.className = 'md-em';
        appendMarkdownInline(em, token.slice(1, -1));
        parent.appendChild(em);
      }
      last = match.index + token.length;
    }
    if (last < source.length) {
      parent.appendChild(document.createTextNode(source.slice(last)));
    }
  }

  /** 按行切块：代码块 / 标题 / 引用 / 列表 / 分隔线 / 段落 */
  function markdownBlocks(text) {
    var lines = String(text === null || text === undefined ? '' : text)
      .replace(/\r\n?/g, '\n')
      .split('\n');
    var blocks = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) {
        i += 1;
        continue;
      }

      var fence = line.match(MD_FENCE_LINE);
      if (fence) {
        var codeLines = [];
        i += 1;
        while (i < lines.length && !MD_FENCE_LINE.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) {
          i += 1; // 跳过结束围栏
        }
        blocks.push({ type: 'code', lang: fence[1] || '', text: codeLines.join('\n') });
        continue;
      }

      var heading = line.match(MD_HEADING_LINE);
      if (heading) {
        blocks.push({ type: 'heading', level: Math.min(heading[1].length, 4), text: heading[2] });
        i += 1;
        continue;
      }

      if (MD_HR_LINE.test(line)) {
        blocks.push({ type: 'hr' });
        i += 1;
        continue;
      }

      if (MD_QUOTE_LINE.test(line)) {
        var quoteLines = [];
        while (i < lines.length && MD_QUOTE_LINE.test(lines[i])) {
          quoteLines.push(lines[i].match(MD_QUOTE_LINE)[1]);
          i += 1;
        }
        blocks.push({ type: 'quote', lines: quoteLines });
        continue;
      }

      if (MD_UL_LINE.test(line)) {
        var ulItems = [];
        while (i < lines.length && MD_UL_LINE.test(lines[i])) {
          ulItems.push(lines[i].match(MD_UL_LINE)[1]);
          i += 1;
        }
        blocks.push({ type: 'ul', items: ulItems });
        continue;
      }

      if (MD_OL_LINE.test(line)) {
        var olItems = [];
        while (i < lines.length && MD_OL_LINE.test(lines[i])) {
          olItems.push(lines[i].match(MD_OL_LINE)[2]);
          i += 1;
        }
        blocks.push({ type: 'ol', items: olItems });
        continue;
      }

      var paragraph = [line];
      i += 1;
      while (i < lines.length && lines[i].trim() &&
        !MD_FENCE_LINE.test(lines[i]) && !MD_HEADING_LINE.test(lines[i]) &&
        !MD_UL_LINE.test(lines[i]) && !MD_OL_LINE.test(lines[i]) &&
        !MD_QUOTE_LINE.test(lines[i]) && !MD_HR_LINE.test(lines[i])) {
        paragraph.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: 'paragraph', lines: paragraph });
    }
    return blocks;
  }

  function appendMarkdownParagraph(parent, lines, tagName) {
    var p = document.createElement(tagName || 'p');
    p.className = 'md-p';
    lines.forEach(function (line, index) {
      if (index) {
        p.appendChild(document.createElement('br'));
      }
      appendMarkdownInline(p, line);
    });
    parent.appendChild(p);
    return p;
  }

  function appendMarkdownBlocks(parent, blocks) {
    blocks.forEach(function (block) {
      if (block.type === 'code') {
        var pre = document.createElement('pre');
        pre.className = 'md-pre';
        if (block.lang) {
          pre.setAttribute('data-lang', block.lang);
        }
        var code = document.createElement('code');
        code.className = 'md-code-block';
        code.textContent = block.text;
        pre.appendChild(code);
        parent.appendChild(pre);
        return;
      }
      if (block.type === 'heading') {
        var heading = document.createElement('h5');
        heading.className = 'md-heading md-heading--' + block.level;
        appendMarkdownInline(heading, block.text);
        parent.appendChild(heading);
        return;
      }
      if (block.type === 'hr') {
        var hr = document.createElement('hr');
        hr.className = 'md-hr';
        parent.appendChild(hr);
        return;
      }
      if (block.type === 'quote') {
        var quote = document.createElement('blockquote');
        quote.className = 'md-quote';
        appendMarkdownParagraph(quote, block.lines);
        parent.appendChild(quote);
        return;
      }
      if (block.type === 'ul' || block.type === 'ol') {
        var list = document.createElement(block.type === 'ul' ? 'ul' : 'ol');
        list.className = 'md-list';
        block.items.forEach(function (item) {
          var li = document.createElement('li');
          appendMarkdownInline(li, item);
          list.appendChild(li);
        });
        parent.appendChild(list);
        return;
      }
      appendMarkdownParagraph(parent, block.lines || []);
    });
  }

  /**
   * 统一渲染入口：返回一个节点。
   * 只有单个段落时用 <p>（可继续复用原有的 p 样式），含代码块/列表/多段落时用 <div>。
   */
  function renderMarkdown(text, className) {
    var blocks = markdownBlocks(text);
    var inlineOnly = blocks.length === 0 ||
      (blocks.length === 1 && blocks[0].type === 'paragraph');
    var node = document.createElement(inlineOnly ? 'p' : 'div');
    node.className = 'md' + (inlineOnly ? ' md--inline' : '') + (className ? ' ' + className : '');
    if (!blocks.length) {
      return node;
    }
    if (inlineOnly) {
      var lines = blocks[0].lines || [];
      lines.forEach(function (line, index) {
        if (index) {
          node.appendChild(document.createElement('br'));
        }
        appendMarkdownInline(node, line);
      });
      return node;
    }
    appendMarkdownBlocks(node, blocks);
    return node;
  }

  /** 追加渲染：已有标签行（如“你的回答：”）后面接 Markdown 内容时使用，父容器需为 div */
  function appendMarkdown(parent, text) {
    var blocks = markdownBlocks(text);
    var inlineOnly = blocks.length === 0 ||
      (blocks.length === 1 && blocks[0].type === 'paragraph');
    if (!inlineOnly) {
      appendMarkdownBlocks(parent, blocks);
      return;
    }
    var wrap = document.createElement('span');
    wrap.className = 'md md--inline';
    var lines = blocks.length ? blocks[0].lines : [];
    lines.forEach(function (line, index) {
      if (index) {
        wrap.appendChild(document.createElement('br'));
      }
      appendMarkdownInline(wrap, line);
    });
    parent.appendChild(wrap);
  }

  /* ===== 视图切换 ===== */
  // 成长报告已并入首页视图（data-page="growth"），不再作为独立 view
  var VIEWS = ['jobs', 'prep', 'interview', 'report'];

  function showView(name, options) {
    var opts = options || {};
    if (name !== 'interview') {
      stopDictation(false); // 离开答题页立即停止录音并释放麦克风
    }
    if (name === 'jobs' && (state.prepJob || state.resumeText || state.focusPlan)) {
      clearPrepState(); // 回到岗位选择即视为重新选岗位，清空准备状态
    }
    VIEWS.forEach(function (view) {
      el('view-' + view).hidden = view !== name;
    });
    window.scrollTo(0, 0);

    // 从历史报告详情返回：切回历史报告页并恢复原滚动位置
    if (name === 'jobs' && homeReturn) {
      var restore = homeReturn;
      homeReturn = null;
      setHomePage(restore.page || 'home', { silent: true, keepScroll: true });
      var applyScroll = function () {
        window.scrollTo(0, restore.y || 0);
      };
      window.requestAnimationFrame(function () {
        applyScroll();
        window.requestAnimationFrame(applyScroll);
        window.setTimeout(applyScroll, 140);
      });
    }

    // 报告返回入口文案跟随来源：历史报告详情返回列表，其余回岗位选择
    if (name === 'interview') {
      reportOrigin = '';
    }
    var reportHomeBtn = el('btn-home');
    if (reportHomeBtn) {
      reportHomeBtn.textContent = reportOrigin === 'history' ? '返回历史报告' : '返回选择岗位';
    }


    // 地址栏同步：答题页 / 报告页 / 首页内部页面
    // 由 hashchange 触发的切换要保留浏览器已写入的 hash，不能再改写
    if (opts.keepHash) {
      return;
    }
    if (name === 'interview') {
      replaceHashSilently('#interview');
    } else if (name === 'report') {
      replaceHashSilently('#report');
    } else if (name === 'jobs') {
      replaceHashSilently(HOME_HASH[homePage] || '#home');
    }
  }

  /* ===== 通用 UI 片段 ===== */
  function stateNode(text, variant) {
    var p = document.createElement('p');
    p.className = 'state' + (variant ? ' state--' + variant : '');
    p.textContent = text;
    return p;
  }

  /* ===== 空状态插画：图片缺失或加载失败时自动隐藏，只保留原文案与按钮 ===== */
  var EMPTY_IMAGES = {
    reports: 'images/empty-reports.png',
    practice: 'images/empty-practice.png',
    match: 'images/empty-match.png'
  };

  function emptyIllustration(src) {
    var fig = document.createElement('div');
    fig.className = 'empty-illustration';
    var img = document.createElement('img');
    img.className = 'empty-illustration-img';
    img.src = src;
    img.alt = '';
    img.loading = 'eager';
    img.decoding = 'async';
    img.addEventListener('load', function () {
      fig.classList.add('is-ready');
    });
    img.addEventListener('error', function () {
      fig.hidden = true;
    });
    fig.appendChild(img);
    return fig;
  }

  /** 带插画的空状态：保留原有 .state 文案样式，调用方可继续追加按钮 */
  function emptyStateBox(image, text, variant) {
    var box = document.createElement('div');
    box.className = 'empty-state' + (variant ? ' empty-state--' + variant : '');
    box.appendChild(emptyIllustration(image));
    var p = document.createElement('p');
    p.className = 'state empty-state-text';
    p.textContent = text;
    box.appendChild(p);
    return box;
  }

  function errorNode(err, retry) {
    var box = document.createElement('div');
    box.className = 'state state--error';
    var p = document.createElement('p');
    p.textContent = (err && err.message) ? err.message : '发生未知错误。';
    box.appendChild(p);
    if (typeof retry === 'function') {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-ghost btn-sm';
      btn.textContent = '重试';
      btn.addEventListener('click', retry);
      box.appendChild(btn);
    }
    return box;
  }

  function panelTitle(text) {
    var h = document.createElement('h3');
    h.className = 'panel-title';
    h.textContent = text;
    return h;
  }

  var toastTimer = null;

  function showToast(text) {
    var toast = el('toast');
    toast.textContent = text;
    toast.hidden = false;
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 3600);
  }

  /* ===== 失败重试条：只重放可安全重试的请求，不自动重复提交 ===== */
  function clearRetry() {
    state.retryContext = null;
    var bar = el('retry-bar');
    if (bar) {
      bar.hidden = true;
    }
  }

  function showRetry(context) {
    state.retryContext = context || null;
    var bar = el('retry-bar');
    var text = el('retry-text');
    var btn = el('btn-retry');
    if (!bar || !text || !btn) {
      return;
    }
    text.textContent = asText(context && context.message, '操作失败，可重试。');
    btn.textContent = asText(context && context.retryLabel, '重试');
    bar.hidden = false;
  }

  async function retryLastAction() {
    var ctx = state.retryContext;
    if (!ctx || state.busy) {
      return;
    }
    if (ctx.index !== state.index) {
      clearRetry(); // 已切题，不再重放旧题的请求
      return;
    }
    if (ctx.kind !== 'chat') {
      return;
    }

    var input = el('answer-input');
    var currentText = input ? input.value.trim() : '';
    // 超时 / 断网属于“结果不确定”，重新提交前必须让用户确认重复提交风险
    var confirmed = await askResubmitConfirm();
    if (!confirmed) {
      showToast('已保留答案与草稿，未重新提交。');
      if (input && !state.voiceMode) {
        input.focus();
      }
      return; // 重试入口保留，可稍后再决定
    }
    delete state.uncertainIndexes[ctx.index];
    clearRetry();

    // 用户改过输入内容：按一次全新的提交处理
    if (currentText && currentText !== asText(ctx.answer, '')) {
      sendAnswer(currentText, { clearInput: true });
      return;
    }
    // 失败时没有写入用户气泡与正式回答，重试一律按首次提交重放
    sendAnswer(ctx.answer, { clearInput: true });
  }

  /** 结果不确定时重新提交前的确认：明确告知可能重复提交，默认落在“暂不提交” */
  function askResubmitConfirm() {
    return askConfirm({
      title: '可能重复提交',
      text: '请求超时或网络异常，答案可能已经提交，也可能未提交。重新提交可能产生重复记录，请确认后再继续。',
      cancel: '暂不提交，保留答案',
      ok: '仍然重新提交',
      cancelPrimary: true
    });
  }

  /* ===== 答题中断恢复 =====
     只保存前端能确认的状态（岗位 / 题目 / 题号 / 已提交回答 / 草稿 / 跳过 / 气泡 / 追问跳过 / 复练关联）。
     追问内容与“等待 AI 判断”由后端决定，刷新后不自动重发请求，只在 wasBusy 时提示用户确认。 */
  var INTERVIEW_SNAPSHOT_KEY = 'aiMockInterview.interviewDraft.v1';
  var INTERVIEW_SNAPSHOT_HOURS = 24;
  var interviewSnapshotTimer = null;
  var interviewSnapshotRestoring = false;
  var interviewSnapshotWarned = false;
  var resumeNoticeIndex = -1;   // 快照里“刷新时正在等待 AI”的题号
  var resumeNoticePhase = '';   // 该次等待是首答（answer）还是追问（followup）

  /** 只保留非空字符串，避免把 null / 对象写进快照 */
  function snapshotTextMap(source) {
    var out = Object.create(null);
    if (!source || typeof source !== 'object') {
      return out;
    }
    Object.keys(source).forEach(function (key) {
      var value = source[key];
      if (typeof value === 'string' && value.trim()) {
        out[key] = value;
      }
    });
    return out;
  }

  /** 气泡只保留 ai / user；错误提示是临时 UI，不作为恢复内容 */
  function snapshotThreadMap(source) {
    var out = Object.create(null);
    if (!source || typeof source !== 'object') {
      return out;
    }
    Object.keys(source).forEach(function (key) {
      var list = source[key];
      if (!Array.isArray(list)) {
        return;
      }
      var kept = [];
      list.forEach(function (msg) {
        if (!msg || typeof msg !== 'object') {
          return;
        }
        var role = msg.role === 'user' ? 'user' : (msg.role === 'ai' ? 'ai' : '');
        var text = asText(msg.text, '');
        if (!role || !text.trim()) {
          return;
        }
        var item = { role: role, text: text };
        if (msg.note) {
          item.note = true;
        }
        if (msg.pending) {
          item.pending = true; // 保留“待确认”标记，刷新后重试仍能去重
        }
        kept.push(item);
      });
      if (kept.length) {
        out[key] = kept;
      }
    });
    return out;
  }

  function interviewSnapshotPayload() {
    if (!state.jobId || !Array.isArray(state.questions) || !state.questions.length || state.liveReport) {
      return null;
    }
    return {
      version: 1,
      savedAt: isoNow(),
      jobId: state.jobId,
      jobName: state.jobName,
      questions: state.questions,
      index: state.index,
      answers: snapshotTextMap(state.answers),
      mainAnswers: snapshotTextMap(state.mainAnswers),
      drafts: snapshotTextMap(state.drafts),
      skippedIndexes: Array.isArray(state.skippedIndexes) ? state.skippedIndexes.slice() : [],
      threads: snapshotThreadMap(state.threads),
      followUpSkipped: Object.keys(state.followUpSkipped || {}).filter(function (key) {
        return state.followUpSkipped[key] === true;
      }),
      uncertainIndexes: Object.keys(state.uncertainIndexes || {}).filter(function (key) {
        return state.uncertainIndexes[key] === true;
      }),
      focusPlan: Array.isArray(state.focusPlan) ? state.focusPlan : null,
      practice: {
        point: state.practicePoint,
        kind: state.practiceKind,
        source: state.practiceSource,
        topic: state.practiceTopic,
        questionTexts: state.practiceQuestionTexts,
        evidence: state.practiceEvidence,
        sourceReportId: state.practiceSourceReportId,
        sourceWeakPoint: state.practiceSourceWeakPoint,
        sourceQuestion: state.practiceSourceQuestion,
        pointTotal: state.practicePointTotal,
        sessionId: state.practiceSessionId
      },
      // 只有“正在等 AI 判断回答 / 追问”才需要刷新后提示确认；
      // 生成报告期间的 busy 不代表某道题提交状态未知，不做成恢复提示。
      wasBusy: !!state.busy && !!state.busyPhase,
      busyPhase: state.busyPhase || '',
      timerLimitSec: timerLimitSec() // 只保存偏好；剩余时间不落盘，刷新后不伪造
    };
  }

  function saveInterviewSnapshot() {
    if (interviewSnapshotRestoring) {
      return;
    }
    // 只在答题页可见时保存：查看历史报告 / 岗位选择页不再写入旧面试快照
    var view = el('view-interview');
    if (!view || view.hidden) {
      return;
    }
    var payload = interviewSnapshotPayload();
    if (!payload) {
      return;
    }
    // 当前题的未提交文本还在 textarea 里，单独带上，避免只保存已切走的草稿
    var input = el('answer-input');
    var currentDraft = input ? input.value : '';
    if (typeof currentDraft === 'string' && currentDraft.trim()) {
      payload.currentDraft = currentDraft;
    }
    try {
      window.localStorage.setItem(INTERVIEW_SNAPSHOT_KEY, JSON.stringify(payload));
    } catch (err) {
      if (!interviewSnapshotWarned) {
        interviewSnapshotWarned = true;
        recordDiagnostic('interview-snapshot-write', {
          path: INTERVIEW_SNAPSHOT_KEY,
          code: (err && err.name) || 'WRITE_FAILED',
          message: '本次答题进度无法写入本地存储'
        });
        showToast('浏览器本地存储不可用或空间不足，刷新后可能无法恢复本次答题进度；当前作答仍可继续。');
      }
    }
  }

  function scheduleInterviewSnapshot(delay) {
    if (interviewSnapshotRestoring) {
      return;
    }
    if (interviewSnapshotTimer) {
      clearTimeout(interviewSnapshotTimer);
    }
    interviewSnapshotTimer = setTimeout(function () {
      interviewSnapshotTimer = null;
      saveInterviewSnapshot();
    }, typeof delay === 'number' ? delay : 400);
  }

  function clearInterviewSnapshot() {
    if (interviewSnapshotTimer) {
      clearTimeout(interviewSnapshotTimer);
      interviewSnapshotTimer = null;
    }
    try {
      window.localStorage.removeItem(INTERVIEW_SNAPSHOT_KEY);
    } catch (e) {
      // 存储不可用时忽略：没有可清理的内容
    }
  }

  function readInterviewSnapshot() {
    var raw;
    try {
      raw = window.localStorage.getItem(INTERVIEW_SNAPSHOT_KEY);
    } catch (err) {
      recordDiagnostic('interview-snapshot-read', {
        path: INTERVIEW_SNAPSHOT_KEY,
        code: (err && err.name) || 'UNAVAILABLE',
        message: '本地存储不可用，跳过答题进度恢复'
      });
      return null; // 隐私模式：不提示，直接按新面试开始
    }
    if (!raw) {
      return null;
    }
    var parsed = null;
    var broken = false;
    try {
      parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
          Number(parsed.version) !== 1 || !asText(parsed.jobId, '') ||
          !Array.isArray(parsed.questions) || !parsed.questions.length) {
        broken = true;
      }
    } catch (e) {
      broken = true;
    }
    if (broken) {
      var removed = false;
      try {
        window.localStorage.removeItem(INTERVIEW_SNAPSHOT_KEY);
        removed = true;
      } catch (e) {
        removed = false;
      }
      recordDiagnostic('interview-snapshot-read', {
        path: INTERVIEW_SNAPSHOT_KEY,
        code: 'BAD_DATA',
        message: '答题草稿数据损坏，已清理'
      });
      showToast(removed
        ? '上次的答题草稿数据已损坏，已自动清理，不影响重新开始面试。'
        : '本地答题草稿无法读取（可能是隐私模式或存储被限制），已忽略。');
      return null;
    }
    var savedAt = Date.parse(asText(parsed.savedAt, ''));
    if (!isFinite(savedAt) || (Date.now() - savedAt) > INTERVIEW_SNAPSHOT_HOURS * 3600 * 1000) {
      try {
        window.localStorage.removeItem(INTERVIEW_SNAPSHOT_KEY);
      } catch (e) {
        // 过期数据清理失败不影响本次面试
      }
      return null;
    }
    return parsed;
  }

  function hideResumeBanner() {
    var banner = el('resume-banner');
    if (banner) {
      banner.hidden = true;
    }
  }

  function hideResumeNotice() {
    var notice = el('resume-notice');
    if (notice) {
      notice.hidden = true;
    }
    resumeNoticeIndex = -1;
    resumeNoticePhase = '';
  }

  /** “等待 AI 判断时被刷新”：明确说明无法确认，只提供人工确认后的操作 */
  function showResumeNotice(busyPhase) {
    var notice = el('resume-notice');
    var text = el('resume-notice-text');
    if (!notice || !text) {
      return;
    }
    var followupPhase = busyPhase === 'followup';
    var draftText = typeof state.drafts[state.index] === 'string' ? state.drafts[state.index].trim() : '';
    var hasAnswer = !!mainAnswerText(state.index) || !!draftText;
    text.textContent = followupPhase
      ? '上次刷新时正在等待 AI 判断追问，无法确认服务端是否已完成这次判断。请先确认本题状态，再选择下面的操作。'
      : '上次刷新时正在提交回答，无法确认服务端是否已保存。请先确认本题状态，再选择下面的操作。';
    var judgeBtn = el('btn-resume-judge');
    if (judgeBtn) {
      // 没有可重放的回答文本时，只保留“重新作答 / 跳过此题”
      judgeBtn.hidden = !hasAnswer;
      judgeBtn.disabled = !hasAnswer;
    }
    notice.hidden = false;
  }

  /** 清空某一题在前端恢复出的回答 / 气泡 / 草稿（不触碰其它题） */
  function discardQuestionState(index) {
    delete state.answers[index];
    delete state.mainAnswers[index];
    delete state.threads[index];
    delete state.drafts[index];
    delete state.followUpSkipped[index];
    delete state.uncertainIndexes[index];
    clearRetry();
    if (index === state.index) {
      var input = el('answer-input');
      if (input) {
        input.value = '';
      }
    }
    clearQuestionSkipped(index);
  }

  function currentResumeIndex() {
    return resumeNoticeIndex >= 0 ? resumeNoticeIndex : state.index;
  }

  function resumeJudgeFollowUp() {
    if (state.busy) {
      return;
    }
    var index = currentResumeIndex();
    if (index !== state.index) {
      showToast('请先在题目导航中回到这道题，再重新提交。');
      return;
    }
    var answer = typeof state.answers[index] === 'string' ? state.answers[index].trim() : '';
    if (!answer && typeof state.drafts[index] === 'string') {
      answer = state.drafts[index].trim(); // 刷新前的提交内容通常只恢复在草稿里
    }
    if (!answer) {
      showToast('本题没有可重放的回答文本，请选择「重新作答」。');
      return;
    }
    // 重新提交前同样要确认重复提交风险
    askResubmitConfirm().then(function (confirmed) {
      if (!confirmed) {
        showToast('已保留答案与草稿，未重新提交。');
        return;
      }
      hideResumeNotice();
      // 刷新前那次请求没有写入用户气泡与正式回答，这里按首次提交重放（成功后才会落状态）
      delete state.uncertainIndexes[index];
      clearRetry();
      sendAnswer(answer, { clearInput: true });
    });
  }

  function resumeRetryAnswer() {
    if (state.busy) {
      return;
    }
    var index = currentResumeIndex();
    if (index !== state.index) {
      showToast('请先在题目导航中回到这道题，再重新作答。');
      return;
    }
    askConfirm({
      title: '重新作答本题',
      text: '将清空本题已恢复的回答与追问记录。若上次提交其实已经成功，重新提交可能产生重复记录，请确认后再继续。',
      cancel: '取消',
      ok: '清空并重新作答',
      cancelPrimary: true
    }).then(function (confirmed) {
      if (!confirmed) {
        return;
      }
      discardQuestionState(index);
      hideResumeNotice();
      renderQuestion();
      var input = el('answer-input');
      if (input) {
        input.focus();
      }
      showToast('已清空本题，可重新作答。');
      scheduleInterviewSnapshot(0);
    });
  }

  function resumeSkipQuestion() {
    if (state.busy) {
      return;
    }
    var index = currentResumeIndex();
    if (index !== state.index) {
      showToast('请先在题目导航中回到这道题，再跳过。');
      return;
    }
    askConfirm({
      title: '跳过本题',
      text: '将丢弃本题已恢复的回答，并把本题记为跳过（不计入报告中的回答）。是否继续？',
      cancel: '取消',
      ok: '跳过本题',
      cancelPrimary: true
    }).then(function (confirmed) {
      if (!confirmed) {
        return;
      }
      discardQuestionState(index);
      markQuestionSkipped(index);
      hideResumeNotice();
      if (index + 1 < state.questions.length) {
        state.index = index + 1;
        renderQuestion();
        showToast('已跳过本题，进入下一题。');
      } else {
        renderQuestion();
        showToast('已跳过本题，这是最后一题，可点击「结束并生成报告」。');
      }
      scheduleInterviewSnapshot(0);
    });
  }

  /**
   * 用快照恢复答题页。busy 一律恢复为 false：
   * 绝不把“等待 AI 判断”的 loading 状态永久留在页面上。
   */
  function restoreInterviewSnapshot(snap) {
    if (!snap) {
      return false;
    }
    var questions = snap.questions.filter(function (q) {
      return q && typeof q === 'object' && asText(q.question, '');
    });
    if (!questions.length) {
      clearInterviewSnapshot();
      return false;
    }

    interviewSnapshotRestoring = true;
    try {
      state.jobId = asText(snap.jobId, '');
      if (!state.jobId) {
        return false;
      }
      state.jobName = asText(snap.jobName, '') || JOB_NAME_FALLBACK[state.jobId] || state.jobId;
      state.questions = questions;
      state.index = Math.min(Math.max(Number(snap.index) || 0, 0), questions.length - 1);
      state.answers = snapshotTextMap(snap.answers);
      state.mainAnswers = snapshotTextMap(snap.mainAnswers);
      state.drafts = snapshotTextMap(snap.drafts);
      state.threads = snapshotThreadMap(snap.threads);

      state.followUpSkipped = Object.create(null);
      (Array.isArray(snap.followUpSkipped) ? snap.followUpSkipped : []).forEach(function (key) {
        var idx = Number(key);
        if (idx >= 0 && idx < questions.length) {
          state.followUpSkipped[idx] = true;
        }
      });

      // 提交结果不确定的题目：刷新后仍保留“待确认”，绝不当成已回答
      state.uncertainIndexes = Object.create(null);
      (Array.isArray(snap.uncertainIndexes) ? snap.uncertainIndexes : []).forEach(function (key) {
        var idx = Number(key);
        if (idx >= 0 && idx < questions.length) {
          state.uncertainIndexes[idx] = true;
        }
      });
      if (snap.wasBusy) {
        // 等待 AI 判断时被刷新：服务端是否已保存无法确认，标记为“提交结果不确定”
        state.uncertainIndexes[state.index] = true;
      }

      state.skippedIndexes = [];
      (Array.isArray(snap.skippedIndexes) ? snap.skippedIndexes : []).forEach(function (key) {
        var idx = Number(key);
        if (idx >= 0 && idx < questions.length && state.skippedIndexes.indexOf(idx) === -1) {
          state.skippedIndexes.push(idx);
        }
      });

      // 当前题的 textarea 内容优先于 drafts，避免互相覆盖
      var currentDraft = typeof snap.currentDraft === 'string' ? snap.currentDraft : '';
      if (currentDraft.trim()) {
        state.drafts[state.index] = currentDraft;
      } else {
        delete state.drafts[state.index];
      }

      var practice = (snap.practice && typeof snap.practice === 'object') ? snap.practice : {};
      state.practicePoint = asText(practice.point, '');
      state.practiceKind = asText(practice.kind, '');
      state.practiceSource = asText(practice.source, '');
      state.practiceTopic = asText(practice.topic, '');
      state.practiceQuestionTexts = Array.isArray(practice.questionTexts) ? practice.questionTexts.slice() : [];
      state.practiceEvidence = (practice.evidence && typeof practice.evidence === 'object') ? practice.evidence : null;
      state.practiceSourceReportId = asText(practice.sourceReportId, '');
      state.practiceSourceWeakPoint = asText(practice.sourceWeakPoint, '');
      state.practiceSourceQuestion = asText(practice.sourceQuestion, '');
      state.practicePointTotal = Number(practice.pointTotal) || 0;
      // 复练会话以本地存储中的记录为准，避免快照与存储里出现两份不一致的会话
      state.practiceSession = null;
      state.practiceSessionId = asText(practice.sessionId, '');
      if (state.practiceSessionId) {
        state.practiceSession = listPracticeSessions().filter(function (item) {
          return item.sessionId === state.practiceSessionId;
        })[0] || null;
        if (!state.practiceSession) {
          state.practiceSessionId = '';
        }
      }

      state.focusPlan = Array.isArray(snap.focusPlan) ? snap.focusPlan : null;
      state.liveReport = null;
      state.busy = false;
      state.busyPhase = '';
      state.retryContext = null;

      // 计时：刷新只恢复“不限时 / 3 分钟 / 5 分钟”偏好，剩余秒数交给用户重新开始
      var restoredLimit = Number(snap.timerLimitSec);
      state.timerLimitSec = TIMER_LIMIT_OPTIONS.indexOf(restoredLimit) >= 0 ? restoredLimit : 0;
      state.timerRestorePending = true;
      timerResetState(state.index);
      stopTimerTick();

      hideResumeNotice();
      clearRetry();

      el('job-badge').textContent = state.jobName;
      el('progress').textContent = '';
      el('answer-box').hidden = false;
      renderPracticeBanner(state.practicePoint, questions.length, state.practiceKind);
      renderFocusBanner();
      showView('interview');
      renderQuestion();
    } finally {
      interviewSnapshotRestoring = false;
    }

    var pendingAny = Object.keys(state.threads).some(function (key) {
      return hasPendingFollowUp(Number(key));
    });
    var draftAny = Object.keys(state.drafts).some(function (key) {
      return typeof state.drafts[key] === 'string' && state.drafts[key].trim();
    });
    // 有草稿 / 待回答追问 / 刷新时正在等待 AI：都要提示，不伪装成完整恢复
    if (snap.wasBusy || pendingAny || draftAny) {
      var banner = el('resume-banner');
      if (banner) {
        banner.hidden = false;
      }
    }
    if (snap.wasBusy) {
      resumeNoticeIndex = state.index;
      resumeNoticePhase = asText(snap.busyPhase, '');
      showResumeNotice(resumeNoticePhase);
    }
    // “提交结果不确定”也要能刷新后恢复：草稿仍在，重试入口需要重新确认
    if (state.uncertainIndexes[state.index] && !snap.wasBusy) {
      var pendingAnswer = typeof state.drafts[state.index] === 'string'
        ? state.drafts[state.index].trim()
        : '';
      if (pendingAnswer) {
        showRetry({
          kind: 'chat',
          index: state.index,
          answer: pendingAnswer,
          replyingToFollowUp: false,
          message: '上次提交超时或网络异常，答案可能已经提交，也可能未提交。请确认后再重试。你的输入已恢复。',
          retryLabel: '重试提交（需确认）'
        });
      }
    }
    // 恢复完成后刷新一次 savedAt，并让 wasBusy 不再重复提示（等待状态已交还给用户确认）
    scheduleInterviewSnapshot();
    return true;
  }

  /** 页面初始化时尝试恢复：任何异常都退回岗位选择，不让页面崩溃 */
  function restoreInterviewOnLoad() {
    var snap = readInterviewSnapshot();
    if (!snap) {
      return;
    }
    try {
      restoreInterviewSnapshot(snap);
    } catch (err) {
      clearInterviewSnapshot();
      recordDiagnostic('interview-snapshot-restore', {
        path: INTERVIEW_SNAPSHOT_KEY,
        code: (err && err.name) || 'RESTORE_FAILED',
        message: '恢复答题进度失败，已回到岗位选择'
      });
      showToast('上次的答题进度无法恢复，已回到岗位选择。');
      try {
        resetInterview();
      } catch (e) {
        // 恢复失败后的清理也失败时，保持岗位页可用
      }
      showView('jobs');
    }
  }

  /* ===== 视图一：岗位选择 ===== */
  async function loadJobs() {
    var box = el('jobs-list');
    box.textContent = '';
    box.appendChild(stateNode('正在加载岗位…'));

    try {
      var data = await apiFetch(ENDPOINTS.jobs, { action: 'load-jobs' });
      var jobs = data && Array.isArray(data.jobs)
        ? data.jobs.filter(function (job) { return job && typeof job === 'object'; })
        : [];

      box.textContent = '';
      if (!jobs.length) {
        box.appendChild(stateNode('暂无可选岗位。'));
        return;
      }
      jobs.forEach(function (job) {
        box.appendChild(jobCard(job));
      });
    } catch (err) {
      box.textContent = '';
      box.appendChild(errorNode(err, loadJobs));
    }
  }

  // 岗位卡关键词：取自岗位能力模型的前三个维度名（已有真实数据，不额外编造题数）
  var JOB_KEYWORDS = (function () {
    var map = Object.create(null);
    Object.keys(JOB_MODELS).forEach(function (key) {
      map[key] = JOB_MODELS[key].dimensions.slice(0, 3).map(function (dim) {
        return dim[0];
      }).join(' · ');
    });
    return map;
  })();

  // 岗位卡图标（统一 20×20 线性描边，颜色跟随 currentColor）
  var JOB_ICON_SVG = {
    java: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7.5h9v5a4.5 4.5 0 0 1-4.5 4.5A4.5 4.5 0 0 1 5 12.5Z"></path><path d="M14 8.5h1.5a2.4 2.4 0 0 1 0 4.8H14"></path><path d="M4 19h10.5"></path><path d="M8 4.6v1.2M11 4.6v1.2"></path></svg>',
    web: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"></circle><path d="M3 10h14"></path><path d="M10 3c2.2 2.3 3.3 4.6 3.3 7s-1.1 4.7-3.3 7c-2.2-2.3-3.3-4.6-3.3-7s1.1-4.7 3.3-7Z"></path></svg>',
    generic: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="14" height="12" rx="2.5"></rect><path d="M3 8h14"></path><path d="M7.6 11.4 6.2 13l1.4 1.6M12.4 11.4 13.8 13l-1.4 1.6"></path></svg>'
  };

  function jobCard(job) {
    var id = typeof job.id === 'string' ? job.id : '';
    var name = asText(job.name, id || '未命名岗位');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'job-card';

    var iconNode = document.createElement('span');
    iconNode.className = 'job-card-icon';
    iconNode.setAttribute('aria-hidden', 'true');
    iconNode.innerHTML = JOB_ICON_SVG[id] || JOB_ICON_SVG.generic;

    var nameNode = document.createElement('span');
    nameNode.className = 'job-name';
    nameNode.textContent = name;

    // 关键词优先用岗位能力模型；缺失时退回岗位摘要或岗位标识，不生成假数据
    var keywords = JOB_KEYWORDS[id] || '';
    if (!keywords && JOB_MODELS[id]) {
      keywords = JOB_MODELS[id].summary || '';
    }
    if (!keywords) {
      keywords = id ? '岗位标识：' + id : '岗位信息以题库为准';
    }

    var keywordsNode = document.createElement('span');
    keywordsNode.className = 'job-keywords';
    keywordsNode.textContent = keywords;

    var goNode = document.createElement('span');
    goNode.className = 'job-go';
    goNode.appendChild(document.createTextNode('开始面试'));
    var arrowNode = document.createElement('span');
    arrowNode.className = 'job-go-arrow';
    arrowNode.setAttribute('aria-hidden', 'true');
    arrowNode.textContent = '→';
    goNode.appendChild(arrowNode);

    btn.appendChild(iconNode);
    btn.appendChild(nameNode);
    btn.appendChild(keywordsNode);
    btn.appendChild(goNode);
    btn.addEventListener('click', function (event) {
      // 卡片内的独立可点区域（若有）自行处理，避免重复触发整卡选择
      if (event.target && event.target.closest && event.target.closest('[data-card-action]')) {
        return;
      }
      openPrep({ id: id, name: name });
    });
    return btn;
  }

  /* ===== 视图一点五：面试准备（简历与岗位匹配，轻量版） ===== */
  var RESUME_LIMIT = 1200;
  var RESUME_WINDOW = 10; // 关键词前后各取约 10 个字符判断否定/熟练度
  var RESUME_NEGATIONS = ['不会', '没有', '无', '未', '不熟悉', '不了解', '没用过', '没做过', '缺乏', '零基础', '暂无', '无经验', '未接触'];
  var RESUME_EXPERIENCE = ['精通', '熟练', '掌握', '熟悉', '了解', '接触过', '项目', '实习', '负责', '主导', '使用', '开发'];
  var PREP_SAMPLES = {
    java: '负责公司订单系统的后端开发：使用 Spring Boot 编写 REST 接口，用 MyBatis 操作 MySQL，做过慢查询与索引优化，并用 Redis 缓存热点数据；用线程池处理批量任务，排查过一次 JVM 频繁 GC 的问题，最终通过调整堆参数和对象复用解决。',
    web: '负责后台管理系统的前端开发：使用 Vue 3 + Vue Router + Pinia 搭建页面，封装通用表格与表单组件；做过长列表虚拟滚动首屏优化，处理过跨域与白屏排查，熟悉 Flex 布局、响应式适配和组件通信。'
  };

  function openPrep(job) {
    state.prepJob = {
      id: job.id || '',
      name: job.name || JOB_NAME_FALLBACK[job.id] || job.id || '未知岗位'
    };
    state.matchResult = null;
    state.focusPlan = null;

    el('prep-job-badge').textContent = state.prepJob.name;
    el('resume-input').value = state.resumeText || '';
    updateResumeCount();

    var result = el('prep-result');
    result.textContent = '';
    result.appendChild(stateNode('简历为选填。填写后可生成匹配分析与重点题序；不填直接开始，题目顺序与现在完全一致。'));
    showView('prep');
  }

  function updateResumeCount() {
    var input = el('resume-input');
    var counter = el('resume-count');
    if (!input || !counter) {
      return;
    }
    var length = input.value.length;
    counter.textContent = String(length);
    var box = counter.parentNode;
    if (box) {
      box.className = 'prep-count' + (length >= RESUME_LIMIT ? ' prep-count--full' : '');
    }
  }

  function fillResumeSample() {
    var job = state.prepJob || {};
    var sample = PREP_SAMPLES[job.id] || '';
    if (!sample) {
      showToast('暂无该岗位的示例，可自行填写。');
      return;
    }
    var input = el('resume-input');
    input.value = sample;
    state.resumeText = sample;
    updateResumeCount();
    showToast('已填充示例简历，可自行修改后再生成计划。');
  }

  function prepStatusClass(status) {
    if (status === '已有证据') {
      return 'ok';
    }
    if (status === '证据不足') {
      return 'warn';
    }
    if (status === '需要验证') {
      return 'verify';
    }
    return 'none';
  }

  function hasAnyWord(text, words) {
    for (var i = 0; i < words.length; i++) {
      if (words[i] && text.indexOf(words[i]) >= 0) {
        return true;
      }
    }
    return false;
  }

  var RESUME_BREAKS = /[，。；、！？,.;!?\n\r]/;

  /** 取关键词前后约 10 字上下文，遇到标点即停，避免把下一句的否定词算进来 */
  function contextWindow(text, at, length) {
    var start = at;
    var left = 0;
    while (start > 0 && left < RESUME_WINDOW) {
      if (RESUME_BREAKS.test(text.charAt(start - 1))) {
        break;
      }
      start -= 1;
      left += 1;
    }
    var end = at + length;
    var right = 0;
    while (end < text.length && right < RESUME_WINDOW) {
      if (RESUME_BREAKS.test(text.charAt(end))) {
        break;
      }
      end += 1;
      right += 1;
    }
    return text.slice(start, end);
  }

  /**
   * 只按简历关键词标注信息量，不下能力结论。
   * 每个关键词的出现位置取前后约 10 字窗口：窗口内有否定词则不计为肯定命中，
   * 并单独记录，避免「不会 MySQL」被算成证据。
   */
  function analyzeResume(jobId, text) {
    var model = JOB_MODELS[jobId];
    if (!model || !Array.isArray(model.dimensions)) {
      return [];
    }
    var lower = String(text || '').toLowerCase();

    return model.dimensions.map(function (dim, index) {
      var keywords = Array.isArray(dim[2]) ? dim[2] : [];
      var positive = [];   // 肯定命中的关键词（去重）
      var negated = [];    // 命中但被否定的关键词（去重）
      var experienced = []; // 邻近熟练度/项目经验词的肯定关键词（去重）

      keywords.forEach(function (kw) {
        var word = String(kw || '').toLowerCase();
        if (!word) {
          return;
        }
        var from = 0;
        while (true) {
          var at = lower.indexOf(word, from);
          if (at < 0) {
            break;
          }
          from = at + word.length;

          var windowText = contextWindow(lower, at, word.length);

          if (hasAnyWord(windowText, RESUME_NEGATIONS)) {
            if (negated.indexOf(kw) === -1) {
              negated.push(kw);
            }
            continue; // 该次出现不计入肯定命中
          }
          if (positive.indexOf(kw) === -1) {
            positive.push(kw);
          }
          if (hasAnyWord(windowText, RESUME_EXPERIENCE) && experienced.indexOf(kw) === -1) {
            experienced.push(kw);
          }
        }
      });

      var status;
      if (!negated.length) {
        // 无否定：沿用原阈值；熟练度/项目经验词可在 2 个关键词时加强为已有证据
        if (positive.length >= 3 || (positive.length >= 2 && experienced.length >= 2)) {
          status = '已有证据';
        } else if (positive.length === 2) {
          status = '证据不足';
        } else if (positive.length === 1) {
          status = '需要验证';
        } else {
          status = '暂未提及';
        }
      } else if (positive.length >= 2) {
        status = '证据不足'; // 存在否定表述，最高只能到证据不足
      } else {
        status = '需要验证';
      }

      return {
        key: String(index),
        name: dim[0],
        status: status,
        hits: positive,
        negated: negated,
        experienced: experienced
      };
    });
  }

  function buildFocusPlan(matchResult) {
    var list = Array.isArray(matchResult) ? matchResult : [];
    var order = { '暂未提及': 0, '需要验证': 1, '证据不足': 2 };
    var reasons = {
      '暂未提及': '简历未体现相关经历，本轮重点验证',
      '需要验证': '简历只有简单提及，需要追问细节',
      '证据不足': '简历提到但描述较浅，本轮重点验证'
    };

    var candidates = list.filter(function (m) { return m.status !== '已有证据'; });
    candidates.sort(function (a, b) {
      var diff = (order[a.status] === undefined ? 9 : order[a.status]) -
        (order[b.status] === undefined ? 9 : order[b.status]);
      return diff !== 0 ? diff : a.hits.length - b.hits.length;
    });

    var plan = candidates.slice(0, 4).map(function (m) {
      return { key: m.key, name: m.name, reason: reasons[m.status] || '本轮重点验证' };
    });

    if (plan.length < 2) {
      list.forEach(function (m) {
        if (plan.length >= 2) {
          return;
        }
        var exists = plan.some(function (p) { return p.key === m.key; });
        if (!exists) {
          plan.push({ key: m.key, name: m.name, reason: '简历覆盖较好，本轮用于验证深度与细节' });
        }
      });
    }
    return plan.slice(0, 4);
  }

  function generatePrepPlan() {
    var input = el('resume-input');
    var text = input.value.trim();
    state.resumeText = input.value; // 仅保存在内存，不写 localStorage、不上传
    updateResumeCount();

    var result = el('prep-result');
    if (!text) {
      result.textContent = '';
      result.appendChild(stateNode('请先粘贴简历/项目经历，或点「填充示例」；也可以直接点「跳过，直接开始」。'));
      state.matchResult = null;
      state.focusPlan = null;
      return;
    }

    state.matchResult = analyzeResume((state.prepJob && state.prepJob.id) || '', text);
    state.focusPlan = buildFocusPlan(state.matchResult);
    renderPrepResult();
  }

  function renderPrepResult() {
    var root = el('prep-result');
    root.textContent = '';

    var matches = Array.isArray(state.matchResult) ? state.matchResult : [];
    var plan = Array.isArray(state.focusPlan) ? state.focusPlan : [];

    var matchPanel = document.createElement('section');
    matchPanel.className = 'panel';
    matchPanel.appendChild(panelTitle('简历匹配（只表示简历里的信息量，不代表能力结论）'));

    var list = document.createElement('ul');
    list.className = 'prep-match-list';
    matches.forEach(function (m) {
      var li = document.createElement('li');

      var head = document.createElement('div');
      head.className = 'prep-match-head';

      var name = document.createElement('strong');
      name.textContent = asText(m.name, '未命名维度');
      head.appendChild(name);

      var status = document.createElement('span');
      status.className = 'prep-status prep-status--' + prepStatusClass(m.status);
      status.textContent = asText(m.status, '暂未提及');
      head.appendChild(status);

      li.appendChild(head);

      var detail = document.createElement('p');
      detail.className = 'prep-match-detail';
      var hits = Array.isArray(m.hits) ? m.hits : [];
      detail.textContent = hits.length
        ? ('命中关键词：' + hits.join('、'))
        : '简历中未出现该维度的关键词';
      li.appendChild(detail);

      var negatedRaw = Array.isArray(m.negated) ? m.negated : [];
      // 展示时去掉被更长关键词包含的项（如 MySQL 已包含 SQL），避免重复噪音
      var negated = negatedRaw.filter(function (word) {
        return !negatedRaw.some(function (other) {
          return other !== word && String(other).toLowerCase().indexOf(String(word).toLowerCase()) >= 0;
        });
      });
      if (negated.length) {
        var warning = document.createElement('p');
        warning.className = 'prep-negation';
        warning.textContent = '否定/待验证：' + negated.join('、') +
          ' —— 简历存在否定或缺乏经验表述，建议面试验证。';
        li.appendChild(warning);
      }

      list.appendChild(li);
    });
    matchPanel.appendChild(list);
    root.appendChild(matchPanel);

    var planPanel = document.createElement('section');
    planPanel.className = 'panel';
    planPanel.appendChild(panelTitle('本轮重点考察方向'));

    if (!plan.length) {
      planPanel.appendChild(stateNode('未生成重点方向，可直接开始面试，题目顺序保持不变。'));
    } else {
      var ol = document.createElement('ol');
      ol.className = 'prep-plan-list';
      plan.forEach(function (item) {
        var li = document.createElement('li');

        var strong = document.createElement('strong');
        strong.textContent = asText(item.name, '未命名维度');
        li.appendChild(strong);

        var reason = document.createElement('p');
        reason.className = 'prep-plan-reason';
        reason.textContent = asText(item.reason, '本轮重点验证');
        li.appendChild(reason);

        ol.appendChild(li);
      });
      planPanel.appendChild(ol);
    }

    var note = document.createElement('p');
    note.className = 'prep-note';
    note.textContent = '题目会按重点维度的关键词优先排序；题库中没有匹配题时自动回退原题序。简历只在本地浏览器使用，不会上传或保存。';
    planPanel.appendChild(note);

    var actions = document.createElement('div');
    actions.className = 'prep-actions';
    var startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.id = 'btn-prep-start';
    startBtn.className = 'btn btn-primary';
    startBtn.textContent = plan.length ? '开始面试（按重点题序）' : '开始面试';
    startBtn.addEventListener('click', startPlannedInterview);
    actions.appendChild(startBtn);
    planPanel.appendChild(actions);

    root.appendChild(planPanel);
  }

  /** 按重点维度的关键词把相关题排到前面（不改题目内容，只改顺序） */
  function reorderQuestionsByPlan(questions, jobId, plan) {
    var list = Array.isArray(questions) ? questions.slice() : [];
    var model = JOB_MODELS[jobId];
    var keywords = [];

    (Array.isArray(plan) ? plan : []).forEach(function (item) {
      var index = Number(item && item.key);
      var dim = model && Array.isArray(model.dimensions) ? model.dimensions[index] : null;
      if (dim && Array.isArray(dim[2])) {
        keywords = keywords.concat(dim[2]);
      }
    });

    if (!keywords.length) {
      return { list: list, matched: false };
    }

    var focused = [];
    var rest = [];
    list.forEach(function (q) {
      var text = (asText(q && q.question, '') + ' ' + asText(q && q.point, '')).toLowerCase();
      var hit = keywords.some(function (kw) {
        return kw && text.indexOf(String(kw).toLowerCase()) >= 0;
      });
      (hit ? focused : rest).push(q);
    });

    if (!focused.length) {
      return { list: list, matched: false };
    }
    return { list: focused.concat(rest), matched: true };
  }

  function setPrepBusy(value) {
    ['btn-prep-sample', 'btn-prep-plan', 'btn-prep-skip'].forEach(function (id) {
      var btn = el(id);
      if (btn) {
        btn.disabled = value;
      }
    });
    var startBtn = el('btn-prep-start');
    if (startBtn) {
      startBtn.disabled = value;
    }
  }

  async function startPlannedInterview() {
    if (state.busy) {
      return;
    }
    var job = state.prepJob;
    if (!job || !job.id) {
      showToast('岗位信息缺失，请返回重新选择。');
      return;
    }
    var plan = Array.isArray(state.focusPlan) ? state.focusPlan : [];
    setPrepBusy(true);
    try {
      var data = await apiFetch(ENDPOINTS.questions(job.id), { action: 'load-questions' });
      var all = data && Array.isArray(data.questions)
        ? data.questions.filter(function (q) { return q && typeof q === 'object'; })
        : [];
      if (!all.length) {
        showToast('该岗位暂无可用题目。');
        return;
      }
      var order = reorderQuestionsByPlan(all, job.id, plan);
      startInterview(job, { questions: order.list, focusPlan: plan });
      if (plan.length) {
        showToast(order.matched ? '已按简历重点调整题序。' : '题库暂无匹配重点题，已回退原题序。');
      }
    } catch (err) {
      showToast('加载题目失败：' + ((err && err.message) || '未知错误'));
    } finally {
      setPrepBusy(false);
    }
  }

  /** 跳过准备：不填简历时完全走原有流程与题序 */
  function skipPrep() {
    var job = state.prepJob;
    if (!job) {
      showView('jobs');
      return;
    }
    state.resumeText = el('resume-input').value;
    state.matchResult = null;
    state.focusPlan = null;
    startInterview(job);
  }

  function backFromPrep() {
    clearPrepState();
    showView('jobs');
  }

  function clearPrepState() {
    state.resumeText = '';
    state.matchResult = null;
    state.focusPlan = null;
    state.prepJob = null;

    var input = el('resume-input');
    if (input) {
      input.value = '';
    }
    var result = el('prep-result');
    if (result) {
      result.textContent = '';
    }
    var badge = el('prep-job-badge');
    if (badge) {
      badge.textContent = '岗位';
    }
    updateResumeCount();
    renderFocusBanner();
  }

  /** 面试页顶部个性化重点提示 */
  function renderFocusBanner() {
    var banner = el('focus-banner');
    if (!banner) {
      return;
    }
    var plan = Array.isArray(state.focusPlan) ? state.focusPlan : [];
    if (!plan.length || state.practicePoint) {
      banner.hidden = true;
      banner.textContent = '';
      return;
    }
    var names = plan
      .map(function (item) { return asText(item && item.name, ''); })
      .filter(Boolean);
    if (!names.length) {
      banner.hidden = true;
      banner.textContent = '';
      return;
    }
    banner.hidden = false;
    banner.textContent = '本轮重点：' + names.join('、') + '（按简历匹配生成，题目已优先排序）';
  }

  /* ===== 视图二：面试对话 ===== */
  // options.questions：预置题目（专项复练用）；options.practicePoint：复练考点
  async function startInterview(job, options) {
    haltVoice(); // 进入新面试前先收口语音，避免上一轮识别残留
    haltSpeech(); // 停止上一轮播报
    clearInterviewSnapshot(); // 新面试开始即作废上一场的恢复快照，避免刷新后串场
    var opts = options || {};
    var preset = Array.isArray(opts.questions) && opts.questions.length ? opts.questions : null;

    state.jobId = job.id || '';
    state.jobName = job.name || JOB_NAME_FALLBACK[job.id] || job.id || '未知岗位';
    state.questions = [];
    state.index = 0;
    state.threads = Object.create(null);
    state.answers = Object.create(null);
    state.mainAnswers = Object.create(null);
    state.drafts = Object.create(null);
    state.skippedIndexes = [];
    state.practicePoint = preset ? asText(opts.practicePoint, '') : '';
    state.practiceKind = preset ? asText(opts.practiceKind, '') : '';
    state.practiceSource = preset ? asText(opts.practiceSource, '') : '';
    state.practiceTopic = preset ? asText(opts.practiceTopic, '') : '';
    state.practiceQuestionTexts = preset && Array.isArray(opts.practiceQuestionTexts)
      ? opts.practiceQuestionTexts.slice()
      : [];
    state.practiceEvidence = preset && opts.practiceEvidence && typeof opts.practiceEvidence === 'object'
      ? opts.practiceEvidence
      : null;
    state.practiceSourceReportId = preset ? asText(opts.practiceSourceReportId, '') : '';
    state.practiceSourceWeakPoint = preset ? asText(opts.practiceSourceWeakPoint, '') : '';
    state.practiceSourceQuestion = preset ? asText(opts.practiceSourceQuestion, '') : '';
    state.practicePointTotal = preset ? (Number(opts.practicePointTotal) || 0) : 0;
    state.practiceSession = preset ? (opts.practiceSession || state.practiceSession) : null;
    state.practiceSessionId = state.practiceSession ? state.practiceSession.sessionId : '';
    state.focusPlan = Array.isArray(opts.focusPlan) && opts.focusPlan.length ? opts.focusPlan : null;
    state.liveReport = null;
    state.busy = false;
    state.busyPhase = '';
    state.followUpSkipped = Object.create(null);
    state.uncertainIndexes = Object.create(null);
    state.retryContext = null;
    state.endReason = '';
    // 计时偏好只属于单场面试：新面试默认关闭，且不伪造任何剩余时间
    state.timerLimitSec = 0;
    timerResetState(-1);
    stopTimerTick();
    hideTimerHint();

    el('job-badge').textContent = state.jobName;
    el('progress').textContent = preset ? '' : '正在加载题目…';
    renderPracticeBanner(state.practicePoint, preset ? preset.length : 0, state.practiceKind);
    renderFocusBanner();

    var card = el('question-card');
    card.textContent = '';
    if (!preset) {
      card.appendChild(stateNode('正在加载题目…'));
    }

    var thread = el('thread');
    thread.textContent = '';
    thread.hidden = true;

    el('answer-box').hidden = !preset;
    el('answer-input').value = '';
    if (state.voiceSupported) {
      setVoiceStatus(VOICE_IDLE_HINT, '');
    }
    setBusy(false);
    updateVoiceModeUI();

    showView('interview');

    if (preset) {
      state.questions = preset;
      state.index = Math.min(Math.max(Number(opts.startIndex) || 0, 0), preset.length - 1);
      renderQuestion();
      return;
    }

    try {
      var data = await apiFetch(ENDPOINTS.questions(state.jobId), { action: 'load-questions' });
      var list = data && Array.isArray(data.questions)
        ? data.questions.filter(function (q) { return q && typeof q === 'object'; })
        : [];

      if (!list.length) {
        el('progress').textContent = '';
        var emptyProgress = el('interview-progress');
        if (emptyProgress) {
          emptyProgress.hidden = true;
        }
        card.textContent = '';
        card.appendChild(emptyStateBox(EMPTY_IMAGES.match, '该岗位暂时没有可用题目。', 'plain'));
        return;
      }

      state.questions = list;
      state.index = 0;
      el('answer-box').hidden = false;
      renderQuestion();
    } catch (err) {
      el('progress').textContent = '';
      var errorProgress = el('interview-progress');
      if (errorProgress) {
        errorProgress.hidden = true;
      }
      card.textContent = '';
      card.appendChild(errorNode(err, function () {
        // 重试时带上原 opts，保留专项复练 / 重点题序上下文
        startInterview({ id: state.jobId, name: state.jobName }, {
          questions: opts.questions,
          practicePoint: opts.practicePoint,
          practiceKind: opts.practiceKind,
          focusPlan: opts.focusPlan,
          practiceSession: state.practiceSession
        });
      }));
    }
  }

  /**
   * 面试进度：只读取当前前端会话状态（切题 / 提交 / 跳过 / 恢复会话后都会重新计算），
   * 不猜测后端是否已持久化；顶部保留“第 X / Y 题”的紧凑文案，详细进度放在独立进度块。
   */
  function updateProgress() {
    var total = state.questions.length;
    var block = el('interview-progress');
    if (!total) {
      el('progress').textContent = '';
      if (block) {
        block.hidden = true;
      }
      renderQuestionNav();
      return;
    }
    var flags = Object.create(null);
    var i;
    for (i = 0; i < total; i++) {
      if (typeof state.answers[i] === 'string' && state.answers[i].trim()) {
        flags[i] = true;
      }
    }
    // 刷新恢复：答案本身不落盘，已答状态来自 session.answeredIndexes（仅统计有效题目范围）
    if (state.practiceSession && Array.isArray(state.practiceSession.answeredIndexes)) {
      state.practiceSession.answeredIndexes.forEach(function (idx) {
        if (typeof idx === 'number' && idx >= 0 && idx < total) {
          flags[idx] = true;
        }
      });
    }
    var answered = Object.keys(flags).length;

    // 主动跳过：内存（普通面试）+ 复练会话快照（刷新后仍能恢复），已作答的不再算跳过
    var skippedFlags = Object.create(null);
    var skippedSources = [state.skippedIndexes];
    if (state.practiceSession && Array.isArray(state.practiceSession.skippedIndexes)) {
      skippedSources.push(state.practiceSession.skippedIndexes);
    }
    skippedSources.forEach(function (list) {
      if (!Array.isArray(list)) {
        return;
      }
      list.forEach(function (idx) {
        if (typeof idx === 'number' && idx >= 0 && idx < total && !flags[idx]) {
          skippedFlags[idx] = true;
        }
      });
    });
    var skipped = Object.keys(skippedFlags).length;
    var unanswered = Math.max(0, total - answered - skipped);

    // 追问状态：只统计已作答题目里的待回答追问与被跳过的追问
    var pendingFollowUps = 0;
    var skippedFollowUps = 0;
    Object.keys(flags).forEach(function (key) {
      var idx = Number(key);
      if (hasPendingFollowUp(idx)) {
        pendingFollowUps += 1;
      } else if (isFollowUpSkipped(idx)) {
        skippedFollowUps += 1;
      }
    });
    var completed = Math.max(0, answered - pendingFollowUps - skippedFollowUps);

    el('progress').textContent = '第 ' + (state.index + 1) + ' / ' + total + ' 题';

    if (!block) {
      return;
    }
    block.hidden = false;

    var current = state.questions[state.index] || {};
    var pointText = asText(current.point, '未标注考点');
    el('ip-step').textContent = '第 ' + (state.index + 1) + ' / ' + total + ' 题';
    el('ip-point').textContent = (state.practicePoint && state.practicePoint !== pointText)
      ? '复练考点：' + state.practicePoint + ' · 本题考点：' + pointText
      : '本题考点：' + pointText;

    // 当前题状态：未作答 / 未提交 / 判断中 / 追问中 / 已完成 / 已跳过
    var phase = currentAnswerPhase();
    var phaseText = {
      idle: { text: '未作答', key: 'idle' },
      typing: { text: '未提交', key: 'typing' },
      judging: { text: '判断中', key: 'pending' },
      'followup-judging': { text: '判断中', key: 'pending' },
      followup: { text: '追问中', key: 'followup' },
      done: { text: '已完成', key: 'done' },
      skipped: { text: '已跳过', key: 'skipped' },
      uncertain: { text: '提交结果不确定', key: 'pending' }
    }[phase] || { text: '未作答', key: 'idle' };
    var stateNodeEl = el('ip-state');
    if (stateNodeEl) {
      // 只在状态真正变化时写 DOM：连续输入不会重复触发 aria-live 播报
      var nextStateText = '当前题：' + phaseText.text;
      if (stateNodeEl.textContent !== nextStateText) {
        stateNodeEl.textContent = nextStateText;
      }
      var nextStateClass = 'ip-state ip-state--' + phaseText.key;
      if (stateNodeEl.className !== nextStateClass) {
        stateNodeEl.className = nextStateClass;
      }
    }

    // 追问轮次 / 预算：每道题最多 2 轮追问，剩余次数由前端本地计算
    var budgetNode = el('followup-budget');
    if (budgetNode) {
      var roundStats = followUpRoundStats(state.index);
      if (!roundStats.asked && !roundStats.answered) {
        budgetNode.hidden = true;
        budgetNode.textContent = '';
      } else {
        var remainingRounds = Math.max(0, MAX_FOLLOW_UPS_PER_QUESTION - roundStats.asked);
        budgetNode.textContent = '追问：已答 ' + roundStats.answered + ' / 已问 ' + roundStats.asked +
          ' 轮 · 剩余 ' + remainingRounds + ' 轮';
        budgetNode.hidden = false;
      }
    }

    var track = el('ip-track');
    var fill = el('ip-fill');
    if (track) {
      track.setAttribute('aria-valuemax', String(total));
      track.setAttribute('aria-valuenow', String(state.index + 1));
    }
    if (fill) {
      fill.style.width = Math.round(((state.index + 1) / total) * 100) + '%';
    }
    var answeredNode = el('ip-answered');
    if (answeredNode) {
      answeredNode.textContent = '已完成 ' + completed;
      answeredNode.title = '已提交回答且当前没有待回答追问（仅前端会话状态）';
    }
    var pendingNode = el('ip-pending');
    if (pendingNode) {
      pendingNode.textContent = '追问中 ' + pendingFollowUps;
      pendingNode.title = '已提交主回答、仍有面试官追问待回答';
    }
    var skippedNode = el('ip-skipped');
    if (skippedNode) {
      skippedNode.textContent = '已跳过 ' + (skipped + skippedFollowUps);
      skippedNode.title = '整题主动跳过 ' + skipped + ' 题 · 跳过追问 ' + skippedFollowUps + ' 题';
    }
    var unansweredNode = el('ip-unanswered');
    if (unansweredNode) {
      unansweredNode.textContent = '未答 ' + unanswered;
    }
    el('ip-left').textContent = '预计剩余 ' + unanswered + ' 题';
    renderQuestionNav();
  }

  /** 专项复练提示条：只在复练时显示，普通面试隐藏 */
  function renderPracticeBanner(point, count, kind) {
    var banner = el('practice-banner');
    if (!banner) {
      return;
    }
    var target = asText(point, '').trim();
    if (!target) {
      banner.hidden = true;
      banner.textContent = '';
      removePracticeSourceCard();
      return;
    }
    banner.hidden = false;
    if (kind === 'growth') {
      if (state.practiceSource === 'manual') {
        var selectedText = state.practicePointTotal > count
          ? '该考点共 ' + state.practicePointTotal + ' 题，已从该考点中选取 ' + count + ' 道'
          : '已从该考点中选取 ' + count + ' 道题';
        banner.textContent = '手动选择考点复练 · ' + state.jobName + ' · 考点「' + target + '」· ' +
          selectedText + '（结束后仍会生成新的评估报告）';
        renderPracticeSourceCard(banner);
        return;
      }
      banner.textContent = '历史薄弱点复练 · ' + state.jobName + ' · 考点「' + target + '」· 共 ' + count +
        ' 题（结束后仍会生成新的评估报告）';
      renderPracticeSourceCard(banner);
      return;
    }
    banner.textContent = '专项复练 · 考点「' + target + '」· 共 ' + count + ' 题（结束后仍会生成新的评估报告）' +
      (state.practiceEvidence && (state.practiceEvidence.mainAnswer || state.practiceEvidence.quote || state.practiceEvidence.reason)
        ? ' · 当前复盘基于本题记录'
        : '');
    removePracticeSourceCard();
  }

  function removePracticeSourceCard() {
    var old = document.querySelector('.practice-source-card');
    if (old && old.parentNode) {
      old.parentNode.removeChild(old);
    }
  }

  function practiceSourceRow(parent, label, value) {
    if (!value) {
      return;
    }
    var row = document.createElement('div');
    row.className = 'practice-source-row';
    var name = document.createElement('span');
    name.className = 'practice-source-label';
    name.textContent = label;
    var text = document.createElement('span');
    text.className = 'practice-source-value';
    text.textContent = value;
    row.appendChild(name);
    row.appendChild(text);
    parent.appendChild(row);
  }

  /** 复练来源卡片：只展示来源字段与题目数，不展示答案 */
  function renderPracticeSourceCard(banner) {
    removePracticeSourceCard();
    var session = state.practiceSession;
    var texts = (session && Array.isArray(session.selectedQuestionTexts))
      ? session.selectedQuestionTexts
      : (state.practiceQuestionTexts || []);
    var point = (session && session.practicePoint) || state.practicePoint;
    var topic = (session && session.practiceTopic) || state.practiceTopic;
    var weakPoint = (session && session.sourceWeakPoint) || state.practiceSourceWeakPoint;
    var evidenceQuestion = (session && session.sourceEvidenceQuestion) || state.practiceSourceQuestion;
    var sourceReport = (session && session.sourceReportId) || state.practiceSourceReportId;
    var sourceTime = session && session.sourceReportCreatedAt ? formatSessionTime(session.sourceReportCreatedAt) : '';
    var mode = (session && session.practiceSource) || state.practiceSource;

    var card = document.createElement('div');
    card.className = 'practice-source-card';

    var head = document.createElement('div');
    head.className = 'practice-source-head';
    var title = document.createElement('strong');
    title.textContent = '复练来源';
    head.appendChild(title);
    var countNode = document.createElement('span');
    countNode.className = 'practice-source-count';
    countNode.textContent = (texts.length || 0) + ' 题';
    head.appendChild(countNode);
    card.appendChild(head);

    practiceSourceRow(card, '复练方式', mode === 'manual' ? '手动选择考点' : '自动匹配');
    practiceSourceRow(card, '原薄弱点', weakPoint);
    practiceSourceRow(card, '原证据题干', evidenceQuestion);
    practiceSourceRow(card, '原报告', sourceTime ? (sourceReport + ' · ' + sourceTime) : sourceReport);
    practiceSourceRow(card, '本次考点', topic && topic !== point ? (point + '（' + topic + '）') : point);

    if (texts.length) {
      var list = document.createElement('ol');
      list.className = 'practice-source-list';
      texts.slice(0, 5).forEach(function (text) {
        var li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
      });
      card.appendChild(list);
      if (texts.length > 5) {
        var more = document.createElement('p');
        more.className = 'practice-source-more';
        more.textContent = '另有 ' + (texts.length - 5) + ' 道题未展开。';
        card.appendChild(more);
      }
    }

    if (session && session.missingQuestionCount > 0) {
      var missingRow = document.createElement('p');
      missingRow.className = 'practice-source-missing';
      missingRow.textContent = '原选择中有 ' + session.missingQuestionCount +
        ' 道题在当前题库中不存在，已跳过。';
      card.appendChild(missingRow);
    }

    if (banner && banner.parentNode) {
      banner.parentNode.insertBefore(card, banner.nextSibling);
    }
  }

  function renderQuestion() {
    haltVoice(); // 新题渲染时统一回到未聆听状态，不携带上一题的聆听提示或禁用态
    stopDictation(false); // 切题后不再保留上一题的语音输入
    haltVoiceAnswer(); // 停止上一题的语音回答识别
    haltSpeech(); // 切题时停止上一题的播报，避免旧声音串到新题
    hideVoiceTranscript();
    if (state.practiceSession) {
      updatePracticeSession({ currentIndex: state.index });
    }
    var q = state.questions[state.index] || {};
    updateProgress();

    var card = el('question-card');
    card.textContent = '';

    var chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = asText(q.point, '未标注考点');

    var text = document.createElement('p');
    text.className = 'question-text';
    text.textContent = asText(q.question, '（题干缺失）');

    card.appendChild(chip);
    card.appendChild(text);

    // 恢复本题草稿；没有草稿就清空，避免上一题的输入串到本题
    var saved = state.drafts[state.index];
    el('answer-input').value = typeof saved === 'string' ? saved : '';
    renderThread();

    var isLast = state.index >= state.questions.length - 1;
    var nextBtn = el('btn-next');
    nextBtn.textContent = isLast ? '已到最后一题' : '下一题';
    nextBtn.title = isLast ? '这是最后一题，可直接点击「结束并生成报告」' : '';

    updateAnswerPrompt();
    applyModeUI();
    setBusy(false);

    // 语音模式下朗读当前题目（纯文字模式不发声）
    if (state.voiceMode) {
      setVoiceState(
        state.voiceSupported ? 'AI 正在提问…' : '当前浏览器不支持语音识别，请切换到纯文字模式作答。',
        state.voiceSupported ? '' : 'error'
      );
      speakCurrentQuestion();
    }
    scheduleInterviewSnapshot(); // 切题 / 恢复后同步落盘，刷新能回到同一题
    onQuestionRendered(); // 新题按当前设置重新计时（恢复时不伪造剩余秒数）
  }

  function renderThread() {
    var box = el('thread');
    box.textContent = '';
    var msgs = state.threads[state.index] || [];
    if (!msgs.length) {
      box.hidden = true;
      updateAnswerPrompt();
      return;
    }
    box.hidden = false;
    var aiRound = 0;
    msgs.forEach(function (msg) {
      var tag = threadTagFor(msg, aiRound);
      if (msg && msg.role === 'ai' && !msg.note) {
        aiRound += 1;
      }
      box.appendChild(bubbleNode(msg, tag));
    });
    syncThinkingBubble();
    updateAnswerPrompt();
  }

  // 每道题最多 2 轮追问（前端本地常量，用于展示剩余次数）
  var MAX_FOLLOW_UPS_PER_QUESTION = 2;

  /** 本题追问轮次：已问 = AI 追问条数（排除“没有额外追问”提示），已答 = 已确认提交的追问回答 */
  function followUpRoundStats(index) {
    var msgs = state.threads[typeof index === 'number' ? index : state.index] || [];
    var asked = 0;
    var answered = 0;
    var waiting = false;
    msgs.forEach(function (msg) {
      if (!msg || msg.role === 'error') {
        return;
      }
      if (msg.role === 'ai') {
        if (!msg.note) {
          asked += 1;
          waiting = true;
        }
        return;
      }
      if (msg.role === 'user' && !msg.pending && waiting) {
        answered += 1;
        waiting = false;
      }
    });
    return { asked: asked, answered: answered, waiting: waiting };
  }

  /** 当前题是否还有待回答的面试官追问：“没有额外追问”的提示与已跳过的追问都不算 */
  function hasPendingFollowUp(index) {
    var idx = typeof index === 'number' ? index : state.index;
    if (state.followUpSkipped[idx]) {
      return false;
    }
    var msgs = state.threads[idx] || [];
    // 错误气泡只是临时提示，pending 的用户气泡尚未确认提交：都跳过，继续找最后一条有效消息
    var last = null;
    for (var i = msgs.length - 1; i >= 0; i -= 1) {
      var msg = msgs[i];
      if (msg && (msg.role === 'error' || (msg.role === 'user' && msg.pending))) {
        continue;
      }
      last = msg;
      break;
    }
    return !!(last && last.role === 'ai' && !last.note && asText(last.text, '').trim());
  }

  function isFollowUpSkipped(index) {
    return !!state.followUpSkipped[index];
  }

  /** 当前题的答题状态（仅前端会话状态，不代表后端已持久化） */
  function currentAnswerPhase() {
    if (state.busy) {
      return state.busyPhase === 'followup' ? 'followup-judging' : 'judging';
    }
    if (hasPendingFollowUp()) {
      return 'followup';
    }
    // 整题已跳过时优先显示“已跳过”：输入框残留草稿不覆盖该结论（补答提交后会清除跳过标记）
    if (!mainAnswerText(state.index) && isQuestionSkipped(state.index)) {
      return 'skipped';
    }
    // 提交结果不确定：输入仍在，但答案尚未确认入库，不能算“已回答”
    if (state.uncertainIndexes && state.uncertainIndexes[state.index]) {
      return 'uncertain';
    }
    var input = el('answer-input');
    if (input && input.value.trim()) {
      return 'typing'; // 已提交后继续输入补充内容时，仍提示“未提交”，避免补充内容被静默丢弃
    }
    if (mainAnswerText(state.index)) {
      return 'done';
    }
    return 'idle';
  }

  // 各状态对应的主按钮文案与提示，集中一处维护
  var ANSWER_PHASE_CONFIG = {
    idle: { submit: '提交回答', tip: '请输入回答，或选择跳过本题。' },
    typing: { submit: '提交回答', tip: '回答尚未提交。' },
    judging: { submit: '正在判断是否追问', tip: '面试官正在判断是否继续追问。', disabled: true },
    followup: { submit: '继续回答追问', tip: '请回答面试官的追问，也可以跳过追问。' },
    'followup-judging': { submit: '正在判断', tip: '面试官正在判断是否继续追问。', disabled: true },
    done: { submit: '进入下一题', tip: '本轮回答完成，可以进入下一题。' },
    skipped: { submit: '提交回答', tip: '本题已跳过；可补答后提交，或直接进入下一题。' },
    uncertain: { submit: '重新提交', tip: '上次提交结果不确定：答案可能已提交，也可能未提交。重新提交前会再次确认。' }
  };

  /**
   * 按当前答题状态刷新输入区标题、动态提示、主按钮、下一题与「跳过追问」的可用性。
   * 所有文案只反映前端会话状态，不代表后端已持久化。
   */
  function updateAnswerPrompt() {
    var label = el('answer-label');
    var input = el('answer-input');
    var hint = el('followup-hint');
    if (!label || !input || !hint) {
      return;
    }

    var pending = hasPendingFollowUp();
    var phase = currentAnswerPhase();
    var config = ANSWER_PHASE_CONFIG[phase] || ANSWER_PHASE_CONFIG.idle;
    var isLast = state.index >= state.questions.length - 1;

    label.textContent = pending ? '继续回答面试官追问' : '你的回答';
    input.placeholder = pending ? '可继续输入回答追问' : '输入你的回答';
    hint.hidden = !pending;

    var submitBtn = el('btn-submit');
    if (submitBtn) {
      var submitText = config.submit;
      var typedText = input.value.trim();
      if (phase === 'done') {
        // 本轮已完成：普通题主按钮 = 进入下一题；最后一题 = 查看报告（有补充文本时才回到提交）
        submitText = isLast ? (typedText ? '提交补充说明' : '查看报告') : '进入下一题';
      }
      var disabled = !!config.disabled || state.busy;
      submitBtn.textContent = submitText;
      submitBtn.disabled = disabled;
      submitBtn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
      if (phase === 'done') {
        submitBtn.title = isLast
          ? '本轮回答完成，点击查看能力评估报告'
          : '本轮回答已完成，点击进入下一题';
      } else if (pending) {
        submitBtn.title = '提交对追问的回答';
      } else if (phase === 'uncertain') {
        submitBtn.title = '重新提交前会提示可能重复提交的风险';
      } else if (disabled) {
        submitBtn.title = '正在等待面试官判断，请稍候';
      } else {
        submitBtn.title = '';
      }
    }

    var nextBtn = el('btn-next');
    if (nextBtn) {
      var nextDisabled = state.busy || isLast;
      // 本轮已完成时主按钮已经是“进入下一题 / 查看报告”，底部不再重复显示“下一题”
      nextBtn.hidden = phase === 'done';
      nextBtn.disabled = nextDisabled;
      nextBtn.textContent = isLast ? '已到最后一题' : '下一题';
      nextBtn.setAttribute('aria-disabled', nextDisabled ? 'true' : 'false');
      if (pending) {
        nextBtn.title = '还有追问未回答，点击后会二次确认是否跳过追问';
      } else if (isLast) {
        nextBtn.title = '这是最后一题，可直接点击「结束并生成报告」';
      } else {
        nextBtn.title = '';
      }
    }

    var skipBtn = el('btn-skip-followup');
    if (skipBtn) {
      var showSkip = pending && !state.voiceMode && !state.busy;
      skipBtn.hidden = !showSkip;
      skipBtn.disabled = !showSkip;
      skipBtn.setAttribute('aria-disabled', showSkip ? 'false' : 'true');
    }

    var tip = el('answer-tip');
    if (tip) {
      // 完成态下最后一题没有“下一题”，文案同步改为可查看报告，避免自相矛盾
      tip.textContent = (phase === 'done' && isLast)
        ? '本轮回答完成，可查看报告；如需补充可直接输入后提交。'
        : config.tip;
    }

    renderQuestionNav(); // 题号状态跟随当前答题状态实时刷新
  }

  /* ===== 可选倒计时：只做节奏提醒，绝不自动提交 / 自动跳题 ===== */
  var TIMER_LIMIT_OPTIONS = [0, 180, 300];
  var TIMER_WARN_SEC = 30;
  var timerTickId = 0;
  var timerPausedByDialog = false;
  var timerPausedByHidden = false;

  function timerLimitSec() {
    var value = Number(state.timerLimitSec);
    return TIMER_LIMIT_OPTIONS.indexOf(value) >= 0 ? value : 0;
  }

  function timerCanCount(phase) {
    // 只有真正可作答的阶段才计时；判断中 / 完成 / 已跳过都不计
    return phase === 'idle' || phase === 'typing' || phase === 'followup' || phase === 'uncertain';
  }

  function timerResetState(index) {
    state.timer = {
      questionIndex: typeof index === 'number' ? index : -1,
      running: false,
      expired: false,
      deadlineAt: 0,
      remainingMs: 0,
      reason: '',
      followUp: false,
      warned30: false
    };
  }

  function stopTimerTick() {
    if (timerTickId) {
      clearInterval(timerTickId);
      timerTickId = 0;
    }
  }

  function scheduleTimerTick() {
    stopTimerTick();
    timerTickId = setInterval(timerTick, 250);
  }

  function formatTimerClock(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
  }

  /** 屏幕阅读器只在关键节点播报，避免每秒朗读 */
  function announceTimer(text) {
    var live = el('timer-live');
    if (live) {
      live.textContent = asText(text, '');
    }
  }

  function renderTimer() {
    var display = el('timer-display');
    var select = el('timer-limit');
    var limit = timerLimitSec();
    if (select && Number(select.value) !== limit) {
      select.value = String(limit);
    }
    if (!display) {
      return;
    }
    if (!limit) {
      display.hidden = true;
      display.textContent = '';
      display.className = 'timer-display';
      display.removeAttribute('title');
      return;
    }
    var timer = state.timer || {};
    var prefix = timer.followUp ? '追问 ' : '';
    var text = '';
    var className = 'timer-display';
    if (timer.running) {
      text = prefix + formatTimerClock(timer.remainingMs);
      if (timer.remainingMs <= TIMER_WARN_SEC * 1000) {
        className += ' timer-display--warn';
      }
    } else if (timer.expired) {
      text = '00:00';
      className += ' timer-display--expired';
    } else if (timer.reason === 'judging') {
      text = '等待判断';
      className += ' timer-display--muted';
    } else if (timer.reason === 'done') {
      text = '已完成';
      className += ' timer-display--muted';
    } else if (timer.reason === 'skipped') {
      text = '已跳过';
      className += ' timer-display--muted';
    } else if (timer.remainingMs > 0) {
      text = prefix + formatTimerClock(timer.remainingMs);
      if (timer.remainingMs <= TIMER_WARN_SEC * 1000) {
        className += ' timer-display--warn';
      }
    } else {
      text = '--:--';
      className += ' timer-display--muted';
    }
    display.hidden = false;
    if (display.textContent !== text) {
      display.textContent = text;
    }
    if (display.className !== className) {
      display.className = className;
    }
    display.title = '本题倒计时（前端本地估算，仅作节奏提醒；不会自动提交或跳题）';
  }

  function startQuestionTimer(options) {
    var opts = options || {};
    var limit = timerLimitSec();
    stopTimerTick();
    timerPausedByDialog = false;
    timerResetState(state.index);
    state.timer.followUp = hasPendingFollowUp();
    hideTimerHint();
    if (!limit) {
      renderTimer();
      return;
    }
    if (!timerCanCount(currentAnswerPhase())) {
      renderTimer();
      return;
    }
    state.timer.running = true;
    state.timer.remainingMs = limit * 1000;
    state.timer.deadlineAt = Date.now() + state.timer.remainingMs;
    scheduleTimerTick();
    renderTimer();
    if (opts.announce) {
      announceTimer(state.timer.followUp
        ? '追问单独计时开始，限时 ' + Math.round(limit / 60) + ' 分钟。'
        : '本题计时开始，限时 ' + Math.round(limit / 60) + ' 分钟。');
    }
  }

  function pauseQuestionTimer(reason) {
    if (!state.timer.running) {
      return;
    }
    state.timer.remainingMs = Math.max(0, state.timer.deadlineAt - Date.now());
    state.timer.running = false;
    state.timer.reason = reason || 'paused';
    stopTimerTick();
    renderTimer();
  }

  function resumeQuestionTimer() {
    if (timerLimitSec() <= 0 || state.timer.running || state.timer.expired) {
      return;
    }
    if (state.timer.remainingMs <= 0 || state.timer.questionIndex !== state.index) {
      return;
    }
    if (!timerCanCount(currentAnswerPhase())) {
      return;
    }
    state.timer.running = true;
    state.timer.reason = '';
    state.timer.deadlineAt = Date.now() + state.timer.remainingMs;
    scheduleTimerTick();
    renderTimer();
  }

  function stopQuestionTimer(reason) {
    stopTimerTick();
    state.timer.running = false;
    state.timer.deadlineAt = 0;
    state.timer.remainingMs = 0;
    state.timer.reason = reason || 'done';
    renderTimer();
  }

  function timerTick() {
    if (!state.timer.running) {
      return;
    }
    var left = state.timer.deadlineAt - Date.now();
    if (left <= 0) {
      state.timer.remainingMs = 0;
      expireQuestionTimer();
      return;
    }
    state.timer.remainingMs = left;
    if (!state.timer.warned30 && left <= TIMER_WARN_SEC * 1000) {
      state.timer.warned30 = true;
      renderTimer();
      announceTimer('剩余不足 30 秒，请抓紧作答；时间到后不会自动提交。');
      return;
    }
    renderTimer();
  }

  /** 时间到：只提示，不提交、不清空、不跳题 */
  function expireQuestionTimer() {
    stopTimerTick();
    state.timer.running = false;
    state.timer.deadlineAt = 0;
    state.timer.expired = true;
    state.timer.reason = 'expired';
    renderTimer();
    showTimerHint('时间到，可提交答案或继续作答；不会自动提交或跳题。', true);
    announceTimer('时间到，可提交答案或继续作答。');
  }

  function showTimerHint(text, showRestart) {
    var hint = el('timer-hint');
    var textNode = el('timer-hint-text');
    var restartBtn = el('btn-timer-restart');
    if (!hint || !textNode) {
      return;
    }
    textNode.textContent = asText(text, '');
    if (restartBtn) {
      restartBtn.hidden = !showRestart;
    }
    hint.hidden = false;
  }

  function hideTimerHint() {
    var hint = el('timer-hint');
    if (hint) {
      hint.hidden = true;
    }
  }

  /** 每次渲染题目后：新题重新计时；刷新恢复时只提示可重新开始，不伪造剩余时间 */
  function onQuestionRendered() {
    stopTimerTick();
    hideTimerHint();
    if (state.timerRestorePending) {
      state.timerRestorePending = false;
      timerResetState(state.index);
      var restoredPhase = currentAnswerPhase();
      if (timerLimitSec() > 0 && timerCanCount(restoredPhase)) {
        renderTimer();
        showTimerHint('计时已中断（刷新只恢复偏好，不恢复剩余秒数），可重新开始当前题计时。', true);
        announceTimer('计时已中断，可重新开始当前题计时。');
      } else {
        if (timerLimitSec() > 0) {
          // 已完成 / 已跳过的题目没有可计时的作答阶段，直接显示对应状态
          state.timer.reason = restoredPhase === 'skipped' ? 'skipped' : 'done';
        }
        renderTimer();
      }
      return;
    }
    if (timerLimitSec() <= 0) {
      timerResetState(state.index);
      renderTimer();
      return;
    }
    var phase = currentAnswerPhase();
    if (!timerCanCount(phase)) {
      timerResetState(state.index);
      state.timer.reason = phase === 'skipped' ? 'skipped' : (phase === 'done' ? 'done' : 'judging');
      renderTimer();
      return;
    }
    startQuestionTimer();
  }

  /** 提交结束（成功 / 失败）后：追问重新计时，完成/跳过停表，失败恢复剩余时间 */
  function syncTimerAfterSubmit() {
    if (timerLimitSec() <= 0) {
      renderTimer();
      return;
    }
    var phase = currentAnswerPhase();
    if (phase === 'followup') {
      // 追问单独计时：每收到一条新追问都重新获得完整时长
      startQuestionTimer({ announce: true });
      return;
    }
    if (phase === 'done') {
      stopQuestionTimer('done');
      return;
    }
    if (phase === 'skipped') {
      stopQuestionTimer('skipped');
      return;
    }
    // 提交失败 / 结果不确定：沿用暂停时的剩余时间继续提醒，不覆盖错误提示
    resumeQuestionTimer();
    if (!state.timer.running) {
      renderTimer();
    }
  }

  function syncTimerAfterSkip() {
    var phase = currentAnswerPhase();
    if (phase === 'done' || phase === 'skipped') {
      stopQuestionTimer(phase === 'skipped' ? 'skipped' : 'done');
      hideTimerHint();
      return;
    }
    renderTimer();
  }

  function setTimerLimit(value) {
    var next = Number(value);
    if (TIMER_LIMIT_OPTIONS.indexOf(next) < 0) {
      next = 0;
    }
    state.timerLimitSec = next;
    var select = el('timer-limit');
    if (select && Number(select.value) !== next) {
      select.value = String(next);
    }
    scheduleInterviewSnapshot(0); // 只保存偏好，不保存剩余时间
    if (!next) {
      stopTimerTick();
      timerResetState(state.index);
      hideTimerHint();
      renderTimer();
      showToast('已关闭倒计时（不限时）。');
      return;
    }
    if (timerCanCount(currentAnswerPhase())) {
      startQuestionTimer({ announce: true });
      showToast('已开启每题 ' + Math.round(next / 60) + ' 分钟，当前题已重新计时。');
    } else {
      timerResetState(state.index);
      state.timer.reason = 'done';
      renderTimer();
      showToast('已设置为每题 ' + Math.round(next / 60) + ' 分钟，将在下一题开始计时。');
    }
  }

  function pauseTimerForDialog() {
    if (state.timer.running) {
      timerPausedByDialog = true;
      pauseQuestionTimer('dialog');
    }
  }

  function resumeTimerAfterDialog() {
    if (!timerPausedByDialog) {
      return;
    }
    timerPausedByDialog = false;
    if (state.timer.reason !== 'dialog' || state.timer.expired) {
      return;
    }
    resumeQuestionTimer();
  }

  /**
   * 输入内容变化后的统一刷新：只同步答题状态 UI，不发起任何网络请求。
   * 用 requestAnimationFrame 合并连续输入，保证状态反馈几乎无延迟。
   */
  var answerRefreshQueued = false;

  function refreshAnswerState() {
    if (answerRefreshQueued) {
      return;
    }
    answerRefreshQueued = true;
    var run = function () {
      answerRefreshQueued = false;
      updateAnswerPrompt(); // answer-tip / 主按钮 / 题号导航
      updateProgress();     // 进度卡“当前题”状态与统计
      scheduleInterviewSnapshot(0); // 每次输入/修改都立即写入本地草稿快照
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(run);
    } else {
      window.setTimeout(run, 16);
    }
  }

  /* AI 标志：与页头共用同一套「Y + 橙星」SVG（160x200，左臂浅色 / 右臂+主干深色两条渐变） */
  var AI_MARK_LEFT = 'M80 108 L36 61';
  var AI_MARK_RIGHT = 'M126 42 L80 108 L80 172';
  var AI_MARK_STAR = 'M80 14 C82.4 23.5 85.8 27 95 29.5 C85.8 32 82.4 35.5 80 45 C77.6 35.5 74.2 32 65 29.5 C74.2 27 77.6 23.5 80 14 Z';
  var AI_MARK_LEFT_STOPS = [
    ['0%', '#C2D0FF'],
    ['55%', '#9AB1FF'],
    ['100%', '#7F9CFF']
  ];
  var AI_MARK_RIGHT_STOPS = [
    ['0%', '#5F89FF'],
    ['45%', '#3F6BF5'],
    ['100%', '#1E3EC4']
  ];
  var aiMarkSeq = 0;

  function aiGradientNode(NS, id, attrs, stops) {
    var grad = document.createElementNS(NS, 'linearGradient');
    grad.setAttribute('id', id);
    Object.keys(attrs).forEach(function (key) {
      grad.setAttribute(key, attrs[key]);
    });
    stops.forEach(function (stopDef) {
      var stop = document.createElementNS(NS, 'stop');
      stop.setAttribute('offset', stopDef[0]);
      stop.setAttribute('stop-color', stopDef[1]);
      grad.appendChild(stop);
    });
    return grad;
  }

  function aiMarkNode(size) {
    var NS = 'http://www.w3.org/2000/svg';
    var seq = ++aiMarkSeq;
    var leftId = 'y-left-grad-' + seq;
    var rightId = 'y-right-grad-' + seq;

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 160 200');
    svg.setAttribute('width', String(Math.round(size * 0.8 * 100) / 100));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('aria-hidden', 'true');

    var defs = document.createElementNS(NS, 'defs');
    defs.appendChild(aiGradientNode(NS, leftId, {
      x1: '15%', y1: '10%', x2: '85%', y2: '90%'
    }, AI_MARK_LEFT_STOPS));
    defs.appendChild(aiGradientNode(NS, rightId, {
      x1: '70%', y1: '8%', x2: '25%', y2: '95%'
    }, AI_MARK_RIGHT_STOPS));
    svg.appendChild(defs);

    var leftArm = document.createElementNS(NS, 'path');
    leftArm.setAttribute('d', AI_MARK_LEFT);
    leftArm.setAttribute('stroke', 'url(#' + leftId + ')');
    leftArm.setAttribute('stroke-width', '27');
    leftArm.setAttribute('stroke-linecap', 'round');
    svg.appendChild(leftArm);

    var rightArm = document.createElementNS(NS, 'path');
    rightArm.setAttribute('d', AI_MARK_RIGHT);
    rightArm.setAttribute('stroke', 'url(#' + rightId + ')');
    rightArm.setAttribute('stroke-width', '29');
    rightArm.setAttribute('stroke-linecap', 'round');
    rightArm.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(rightArm);

    var star = document.createElementNS(NS, 'path');
    star.setAttribute('d', AI_MARK_STAR);
    star.setAttribute('fill', '#F5A623');
    svg.appendChild(star);

    return svg;
  }

  /** 气泡结构：AI 左侧品牌头像 + 角色/类型标签，用户右侧小猫头像 */
  function bubbleNode(msg, tagText) {
    var role = msg && msg.role ? msg.role : 'ai';
    var isUser = role === 'user';

    var wrap = document.createElement('div');
    wrap.className = 'msg msg--' + (isUser ? 'user' : 'ai');

    var avatar = document.createElement('span');
    avatar.className = 'msg-avatar';
    if (isUser) {
      avatar.setAttribute('role', 'img');
      avatar.setAttribute('aria-label', '用户头像');
      // 用户头像：浅色银灰猫 / 深色黑猫，两张图由主题切换显隐；缺失时退回“我”
      ['light', 'dark'].forEach(function (tone) {
        var cat = document.createElement('img');
        cat.className = 'msg-avatar-img msg-cat msg-cat--' + tone;
        cat.alt = '';
        cat.setAttribute('aria-hidden', 'true');
        cat.src = tone === 'light'
          ? 'images/avatar-cat-light.png'
          : 'images/avatar-cat-dark.png';
        cat.addEventListener('error', function () {
          cat.hidden = true;
        });
        avatar.appendChild(cat);
      });
      var fallback = document.createElement('span');
      fallback.className = 'msg-avatar-fallback';
      fallback.setAttribute('aria-hidden', 'true');
      fallback.textContent = '我';
      avatar.appendChild(fallback);
    } else {
      avatar.className = 'msg-avatar msg-avatar--ai';
      avatar.appendChild(aiMarkNode(40));
    }

    var main = document.createElement('div');
    main.className = 'msg-main';

    var label = document.createElement('div');
    label.className = 'msg-role';

    var nameNode = document.createElement('span');
    nameNode.className = 'msg-role-name';
    nameNode.textContent = isUser ? '我' : (role === 'error' ? '提示' : 'AI 面试官');
    label.appendChild(nameNode);

    if (tagText) {
      var tagNode = document.createElement('span');
      tagNode.className = 'msg-tag' + (role === 'error' ? ' msg-tag--error' : '');
      tagNode.textContent = tagText;
      label.appendChild(tagNode);
    }

    var bubble = document.createElement('div');
    bubble.className = 'bubble bubble--' + role + (msg && msg.pending ? ' bubble--pending' : '');

    var body = document.createElement('p');
    body.className = 'bubble-text';
    body.textContent = msg.text;
    bubble.appendChild(body);

    main.appendChild(label);
    main.appendChild(bubble);
    wrap.appendChild(avatar);
    wrap.appendChild(main);
    return wrap;
  }

  /** 每条 AI 消息的类型标签：提问 / 追问 n/2 / 说明；用户待确认消息标注“待确认” */
  function threadTagFor(msg, aiRound) {
    if (!msg) {
      return '';
    }
    if (msg.role === 'error') {
      return '错误提示';
    }
    if (msg.role === 'user') {
      return msg.pending ? '待确认' : '';
    }
    if (msg.role === 'ai' && msg.note) {
      return '说明';
    }
    if (aiRound <= 0) {
      return '提问';
    }
    return '追问 ' + aiRound + '/' + MAX_FOLLOW_UPS_PER_QUESTION;
  }

  /** 等待 AI 返回时的单条“思考中”气泡（最多一条，不进入 state.threads） */
  function syncThinkingBubble() {
    var box = el('thread');
    if (!box) {
      return;
    }
    var existing = box.querySelector('.msg--thinking');
    if (!state.busy) {
      if (existing) {
        existing.remove();
      }
      return;
    }
    if (box.hidden || existing) {
      return;
    }
    var node = document.createElement('div');
    node.className = 'msg msg--ai msg--thinking';

    var avatar = document.createElement('span');
    avatar.className = 'msg-avatar msg-avatar--ai';
    avatar.appendChild(aiMarkNode(40));

    var main = document.createElement('div');
    main.className = 'msg-main';

    var label = document.createElement('div');
    label.className = 'msg-role';
    var nameNode = document.createElement('span');
    nameNode.className = 'msg-role-name';
    nameNode.textContent = 'AI 面试官';
    var tagNode = document.createElement('span');
    tagNode.className = 'msg-tag';
    tagNode.textContent = '思考中';
    label.appendChild(nameNode);
    label.appendChild(tagNode);

    var bubble = document.createElement('div');
    bubble.className = 'bubble bubble--ai bubble--thinking';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-label', 'AI 面试官正在思考');
    for (var i = 0; i < 3; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'thinking-dot';
      dot.setAttribute('aria-hidden', 'true');
      bubble.appendChild(dot);
    }

    main.appendChild(label);
    main.appendChild(bubble);
    node.appendChild(avatar);
    node.appendChild(main);
    box.appendChild(node);
  }

  function pushMessage(role, text, meta) {
    if (!state.threads[state.index]) {
      state.threads[state.index] = [];
    }
    var msg = { role: role, text: text };
    if (meta && meta.note) {
      msg.note = true; // “没有额外追问”等提示：不是追问轮次，不参与待回答判断
    }
    if (meta && meta.pending) {
      msg.pending = true; // 已显示但尚未确认服务端保存：不进入 history / 不算已回答
    }
    state.threads[state.index].push(msg);
    renderThread();
    scheduleInterviewSnapshot(); // 追问 / 回答气泡一并保存，刷新后能显示已完成的追问轮次
  }

  /**
   * 提交时先展示用户回答气泡（pending：尚未确认已保存）。
   * 若本题末尾已有待确认的用户气泡，就地更新文本，保证重试 / 多次重试不会重复插入同一回答。
   */
  function showPendingUserAnswer(index, answer) {
    var list = state.threads[index];
    if (!Array.isArray(list)) {
      list = [];
      state.threads[index] = list;
    }
    for (var i = list.length - 1; i >= 0; i -= 1) {
      var msg = list[i];
      if (!msg) {
        continue;
      }
      if (msg.role === 'error') {
        continue; // 错误提示可以直接跳过
      }
      if (msg.role === 'user' && msg.pending) {
        msg.text = answer;
        renderThread();
        scheduleInterviewSnapshot();
        return msg;
      }
      break; // 末尾已是确认过的气泡，需要新增
    }
    var added = { role: 'user', text: answer, pending: true };
    list.push(added);
    renderThread();
    scheduleInterviewSnapshot();
    return added;
  }

  /** 提交成功后确认用户气泡：清除 pending 标记（气泡本身保留，不重建线程） */
  function confirmPendingUserAnswer(index) {
    var list = state.threads[index];
    if (!Array.isArray(list)) {
      return false;
    }
    var changed = false;
    list.forEach(function (msg) {
      if (msg && msg.role === 'user' && msg.pending) {
        delete msg.pending;
        changed = true;
      }
    });
    if (changed) {
      renderThread();
      scheduleInterviewSnapshot();
    }
    return changed;
  }

  /** 移除某题末尾的错误气泡：重试成功或再次失败时避免同一错误刷屏 */
  function dropTrailingErrorMessages(index) {
    var list = state.threads[index];
    if (!Array.isArray(list) || !list.length) {
      return false;
    }
    var changed = false;
    while (list.length && list[list.length - 1] && list[list.length - 1].role === 'error') {
      list.pop();
      changed = true;
    }
    if (changed) {
      renderThread();
      scheduleInterviewSnapshot();
    }
    return changed;
  }

  var CHAT_HISTORY_ROUNDS = 3;      // 最多保留最近 3 轮
  var CHAT_HISTORY_LIMIT = 1500;    // 约 1500 字符，防 payload 过大

  /**
   * 把当前题已有的对话拼成 /api/chat 的可选字段 history。
   * 调用方必须在 pushMessage('user', answer) 之前取，确保不含本次回答。
   */
  function buildChatHistory(threads) {
    if (!Array.isArray(threads) || !threads.length) {
      return '';
    }
    var lines = [];
    threads.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        return;
      }
      var role = asText(item.role, '');
      var text = asText(item.text, '').trim();
      if (!text || item.note || item.pending) {
        return; // 空文本、“没有额外追问”提示与未确认提交的回答都不进入 history
      }
      if (role === 'ai') {
        lines.push('面试官追问：' + text);
      } else if (role === 'user') {
        lines.push('候选人：' + text);
      }
      // error 等界面提示不进入 history
    });
    if (!lines.length) {
      return '';
    }
    // 先按轮数裁剪（1 轮 = 追问 + 回答，最多 2 行），再按字符数兜底
    lines = lines.slice(-CHAT_HISTORY_ROUNDS * 2);
    var text = lines.join('\n');
    if (text.length > CHAT_HISTORY_LIMIT) {
      text = text.slice(text.length - CHAT_HISTORY_LIMIT);
      var firstBreak = text.indexOf('\n');
      if (firstBreak >= 0) {
        text = text.slice(firstBreak + 1); // 丢弃可能被截断的首行
      }
    }
    return text;
  }

  async function submitAnswer() {
    if (state.busy) {
      return;
    }
    stopDictation(true); // 正在语音输入时先收口，把已识别文本并入本次回答
    var input = el('answer-input');
    var answer = input.value.trim();
    if (!answer) {
      showToast('请先输入你的回答，或切换到语音模式作答。');
      input.focus();
      return;
    }
    // 上次提交结果不确定（超时 / 断网 / 5xx）：先确认可能重复提交，再重新提交
    if (state.uncertainIndexes[state.index]) {
      var confirmed = await askResubmitConfirm();
      if (!confirmed) {
        showToast('已保留答案与草稿，未重新提交。');
        input.focus();
        return;
      }
      delete state.uncertainIndexes[state.index];
      clearRetry();
    }
    await sendAnswer(answer, { clearInput: true });
  }

  /** 主按钮：本轮已完成且不是最后一题时直接进入下一题，否则按提交处理 */
  function handlePrimaryAction() {
    if (state.busy || confirmOpen) {
      return;
    }
    var phase = currentAnswerPhase();
    if (phase === 'done') {
      if (state.index < state.questions.length - 1) {
        goNext();
        return;
      }
      // 最后一题：输入框有补充内容时仍按提交处理，否则直接查看报告
      var input = el('answer-input');
      if (input && input.value.trim()) {
        submitAnswer();
        return;
      }
      finishInterview();
      return;
    }
    submitAnswer();
  }

  /**
   * 文本模式与纯语音模式共用的提交逻辑。
   * 保持 /api/chat 的 history、mainAnswers 与追问行为不变。
   */
  async function sendAnswer(answer, options) {
    var opts = options || {};
    if (state.busy) {
      return false;
    }
    var q = state.questions[state.index];
    if (!q) {
      return false;
    }

    var questionIndex = state.index;
    clearRetry(); // 新的提交会作废旧的重试入口

    // 先取历史（本次回答尚未写入 threads，错误气泡也不进 history）
    var history = buildChatHistory(state.threads[questionIndex]);
    // 本次提交是否在回答追问：只影响等待中的按钮文案
    var replyingToFollowUp = hasPendingFollowUp();

    // 先展示“待确认”的用户气泡：失败时保留，重试时就地复用，成功后再确认，避免重复插入
    showPendingUserAnswer(questionIndex, answer);

    // 请求返回前不写 answers / mainAnswers，也不清空输入与草稿。
    // 只有 /api/chat 明确成功后才视为“已提交”；失败则保留输入并标记“结果不确定”。
    pauseQuestionTimer('judging'); // 等待 AI 判断期间不计入普通作答时间
    state.busyPhase = replyingToFollowUp ? 'followup' : 'answer';
    setBusy(true);
    state.voiceSubmitting = true;
    updateVoiceAnswerButton();

    try {
      var payload = {
        job: state.jobId,
        question: asText(q.question, ''),
        answer: answer
      };
      if (history) {
        payload.history = history; // 首次提交无历史时不传该字段
      }
      var data = await postJSON(ENDPOINTS.chat, payload, 'chat-followup');
      var followUp = data && typeof data.followUp === 'string' ? data.followUp.trim() : '';

      // 接口明确成功：这时才写入正式回答、清空已提交的输入并切换状态
      clearRetry();
      delete state.uncertainIndexes[questionIndex]; // 结果已确认，撤销“待确认”标记
      dropTrailingErrorMessages(questionIndex);
      confirmPendingUserAnswer(questionIndex); // 保留原气泡，只去掉“待确认”标记
      delete state.followUpSkipped[questionIndex]; // 已回答追问，撤销“跳过追问”标记
      state.answers[questionIndex] = answer;       // 记录本题最新一次回答（含追问回答）
      clearQuestionSkipped(questionIndex);         // 补答后不再是“主动跳过”
      var existingMain = state.mainAnswers[questionIndex];
      if (!(typeof existingMain === 'string' && existingMain.trim())) {
        state.mainAnswers[questionIndex] = answer; // 首次提交作为主回答，后续追问不覆盖
      }
      // 只在输入框仍是刚提交的内容（或调用方要求清空）时清空，避免误删用户新输入
      var submitInput = el('answer-input');
      var leftText = submitInput ? submitInput.value.trim() : '';
      if (opts.clearInput || !leftText || leftText === answer.trim()) {
        if (submitInput) {
          submitInput.value = '';
        }
        state.drafts[questionIndex] = '';
      }
      updateProgress();

      if (followUp) {
        pushMessage('ai', followUp);
      } else {
        // 明确的“没有追问”提示：标记为 note，避免被当成待回答的追问或追问轮次
        pushMessage('ai', '面试官没有额外追问，你可以补充要点，或进入下一题。', { note: true });
      }

      if (state.voiceMode) {
        if (followUp) {
          setVoiceState('AI 正在追问…', 'busy');
          speakText(followUp); // 语音模式下朗读追问，字幕仍保留在气泡里
        } else {
          setVoiceState('AI 没有额外追问，可点「下一题」继续。', '');
        }
      }
      if (state.practiceSession) {
        var answeredIndexes = Array.isArray(state.practiceSession.answeredIndexes)
          ? state.practiceSession.answeredIndexes.slice()
          : [];
        if (answeredIndexes.indexOf(questionIndex) === -1) {
          answeredIndexes.push(questionIndex);
        }
        updatePracticeSession({
          currentIndex: questionIndex,
          answeredIndexes: answeredIndexes,
          answeredCount: answeredIndexes.length
        });
      }
      return true;
    } catch (err) {
      var failureCode = err && err.code ? String(err.code) : '';
      var failureDetail = (err && err.message) ? err.message : '未知错误';
      var isTimeout = failureCode === 'TIMEOUT';
      var isNetwork = failureCode === 'NETWORK';
      // 区分“可能已到达服务器”和“可能没到达”，但都不承诺一定未提交
      var causeText = isTimeout
        ? '请求超时（' + Math.round(API_TIMEOUT_MS / 1000) + ' 秒）：请求可能已到达服务器，结果不确定。'
        : isNetwork
          ? '网络已断开：请求可能未到达服务器，但也不能保证一定未提交。'
          : '提交失败（' + (failureDetail || '未知错误') + '）：服务端是否已保存无法确认。';
      var failureText = causeText + '答案可能已经提交，也可能未提交，请确认后再重试。你的输入已保留。';

      // 结果不确定：保留输入与草稿，不写入 answers，只标记“待确认”
      state.uncertainIndexes[questionIndex] = true;
      dropTrailingErrorMessages(questionIndex); // 同一错误不刷屏
      pushMessage('error', failureText);

      showRetry({
        kind: 'chat',
        index: questionIndex,
        answer: answer,
        replyingToFollowUp: replyingToFollowUp,
        message: failureText,
        retryLabel: '重试提交（需确认）'
      });
      if (state.voiceMode) {
        setVoiceState('提交失败，可重试或切换到纯文字模式。', 'error');
      }
      return false;
    } finally {
      setBusy(false);
      state.voiceSubmitting = false;
      updateVoiceAnswerButton();
      syncTimerAfterSubmit(); // 成功：追问重新计时 / 完成停表；失败：沿用剩余时间
    }
  }

  function keepTypedAnswer() {
    var typed = el('answer-input').value.trim();
    if (typed) {
      state.answers[state.index] = typed;
      clearQuestionSkipped(state.index);
    }
  }

  /** 离开当前题目前保存 textarea 草稿（气泡与最终回答在提交时已按题号存好） */
  function saveCurrentQuestionState() {
    state.drafts[state.index] = el('answer-input').value;
  }

  /**
   * 记录“用户主动跳过”：进入下一题/上一题且本题没有有效回答。
   * 普通面试只记在内存（state.skippedIndexes），复练会话同时写回本地会话快照。
   */
  function markQuestionSkipped(index) {
    if (mainAnswerText(index)) {
      return;
    }
    if (!Array.isArray(state.skippedIndexes)) {
      state.skippedIndexes = [];
    }
    if (state.skippedIndexes.indexOf(index) === -1) {
      state.skippedIndexes.push(index);
    }
    if (!state.practiceSession) {
      return;
    }
    var answered = Array.isArray(state.practiceSession.answeredIndexes)
      ? state.practiceSession.answeredIndexes
      : [];
    if (answered.indexOf(index) >= 0) {
      return;
    }
    var skipped = Array.isArray(state.practiceSession.skippedIndexes)
      ? state.practiceSession.skippedIndexes.slice()
      : [];
    if (skipped.indexOf(index) === -1) {
      skipped.push(index);
      updatePracticeSession({ skippedIndexes: skipped });
    }
  }

  /** 本题补答后撤销“跳过”标记，避免状态残留 */
  function clearQuestionSkipped(index) {
    if (Array.isArray(state.skippedIndexes)) {
      var pos = state.skippedIndexes.indexOf(index);
      if (pos >= 0) {
        state.skippedIndexes.splice(pos, 1);
      }
    }
    if (state.practiceSession && Array.isArray(state.practiceSession.skippedIndexes)) {
      var left = state.practiceSession.skippedIndexes.filter(function (idx) {
        return idx !== index;
      });
      if (left.length !== state.practiceSession.skippedIndexes.length) {
        updatePracticeSession({ skippedIndexes: left });
      }
    }
  }

  function goPrev() {
    if (state.busy || confirmOpen || state.index <= 0) {
      return;
    }
    stopDictation(true); // 切题前先把已识别文本写入输入框与草稿
    saveCurrentQuestionState();
    keepTypedAnswer();
    markQuestionSkipped(state.index);
    haltVoice(); // 切换题目时停止识别，避免语音结果落到另一题
    state.index -= 1;
    renderQuestion();
  }

  /** 主动跳过当前待回答的追问：不伪造回答，追问轮次仍按未作答进入报告 */
  function skipFollowUp() {
    if (state.busy || !hasPendingFollowUp()) {
      return;
    }
    var index = state.index;
    state.followUpSkipped[index] = true; // 只跳过本轮追问，不提交、不自动跳题
    // 没有有效主回答时按整题“已跳过”处理，不伪造完整回答
    if (!mainAnswerText(index)) {
      markQuestionSkipped(index);
    }
    var isLast = index >= state.questions.length - 1;
    showToast(isLast
      ? '已跳过本轮追问，本题结束，可查看报告。'
      : '已跳过本轮追问，本轮回答完成，可进入下一题。');
    updateAnswerPrompt();
    updateProgress(); // 进度卡、题号导航与统计一起刷新
    syncTimerAfterSkip(); // 本轮已完成：停止倒计时，不再按作答时间提醒
    scheduleInterviewSnapshot(0); // “跳过追问”标记要能刷新后恢复，避免再次追问
  }

  /**
   * 离开当前题的统一确认：有未回答追问 / 有未提交内容 / 整题未作答都必须显式确认。
   * 「下一题」与题号导航共用，避免绕过校验。
   */
  async function confirmLeaveCurrentQuestion() {
    var input = el('answer-input');
    var typed = input ? input.value.trim() : '';
    var hasMain = !!mainAnswerText(state.index);

    if (hasPendingFollowUp()) {
      var skipFollowUpConfirmed = await askConfirm({
        title: '还有追问未回答',
        text: '当前还有面试官追问未回答，离开会把这轮追问记为未作答。是否跳过追问并继续？',
        cancel: '返回回答',
        ok: '跳过追问并继续',
        cancelPrimary: true
      });
      if (!skipFollowUpConfirmed) {
        return false;
      }
      state.followUpSkipped[state.index] = true;
      showToast('已跳过本轮追问。');
      return true;
    }

    if (typed) {
      // 已输入但未提交：不静默切题
      return askConfirm({
        title: '回答尚未提交',
        text: hasMain
          ? '当前有未提交的补充内容，离开后不会计入报告。是否仍然离开本题？'
          : '当前回答尚未提交，离开后可能不会计入报告。是否仍然离开本题？',
        cancel: '返回作答',
        ok: '仍然离开',
        cancelPrimary: true
      });
    }

    if (!hasMain) {
      return askConfirm({
        title: '尚未提交回答',
        text: '你还没有提交当前回答。直接离开本题将记为未作答，是否继续？',
        cancel: '返回作答',
        ok: '仍然跳过',
        cancelPrimary: true
      });
    }

    return true;
  }

  /** 切到目标题：保留草稿、未作答按现有逻辑记为跳过，不写入或覆盖任何回答 */
  function moveToQuestion(target) {
    var hasMain = !!mainAnswerText(state.index);
    clearRetry(); // 切题后旧的重试入口失效，避免误重放别的题请求
    stopDictation(true); // 切题前先把已识别文本写入草稿
    saveCurrentQuestionState(); // 草稿保留：返回本题还能继续编辑
    if (!hasMain) {
      // 已确认未提交就离开：不写入 answers，按现有逻辑记为主动跳过
      markQuestionSkipped(state.index);
    }
    haltVoice();
    state.index = target;
    renderQuestion();
  }

  async function goNext() {
    if (state.busy || confirmOpen) {
      return;
    }
    if (state.index >= state.questions.length - 1) {
      return;
    }

    if (!(await confirmLeaveCurrentQuestion())) {
      var input = el('answer-input');
      if (input) {
        input.focus();
      }
      return;
    }
    moveToQuestion(state.index + 1);
  }

  /* ===== 题号导航：状态全部来自前端会话，不落盘、不虚构后端状态 ===== */
  var QUESTION_NAV_META = {
    unanswered: { label: '未作答' },
    typing: { label: '已输入未提交' },
    answered: { label: '已回答' },
    skipped: { label: '已跳过' },
    judging: { label: '正在等待 AI 判断' },
    followup: { label: '有未回答追问' },
    uncertain: { label: '提交结果不确定' }
  };
  var questionNavSignature = '';

  /* ===== 题目导航折叠：默认展开，偏好写入 localStorage ===== */
  var QNAV_COLLAPSED_KEY = 'ai-mock-interview.qnav-collapsed';

  function qnavIsCollapsed() {
    try {
      return window.localStorage.getItem(QNAV_COLLAPSED_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function applyQnavCollapsed(collapsed, persist) {
    var nav = el('question-nav');
    var btn = el('btn-qnav-toggle');
    var label = el('qnav-toggle-label');
    if (nav) {
      nav.classList.toggle('is-collapsed', !!collapsed);
    }
    if (btn) {
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      btn.setAttribute('aria-label', collapsed ? '展开题目导航' : '收起题目导航');
    }
    if (label) {
      label.textContent = collapsed ? '展开' : '收起';
    }
    if (persist) {
      try {
        window.localStorage.setItem(QNAV_COLLAPSED_KEY, collapsed ? '1' : '0');
      } catch (e) {
        // 隐私模式写入失败不影响本次折叠
      }
    }
  }

  function setupQuestionNavToggle() {
    var nav = el('question-nav');
    var btn = el('btn-qnav-toggle');
    var head = document.querySelector('#question-nav .question-nav-head');
    if (!nav) {
      return;
    }
    var toggle = function () {
      applyQnavCollapsed(!nav.classList.contains('is-collapsed'), true);
    };
    if (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        toggle();
      });
    }
    if (head) {
      head.addEventListener('click', function (event) {
        if (event.target && event.target.closest('button')) {
          return;
        }
        toggle();
      });
    }
    applyQnavCollapsed(qnavIsCollapsed(), false);
  }

  function questionDraftText(index) {
    if (index === state.index) {
      var input = el('answer-input');
      return input ? input.value.trim() : '';
    }
    var draft = state.drafts[index];
    return typeof draft === 'string' ? draft.trim() : '';
  }

  function isQuestionSkipped(index) {
    if (Array.isArray(state.skippedIndexes) && state.skippedIndexes.indexOf(index) >= 0) {
      return true;
    }
    return !!(state.practiceSession && Array.isArray(state.practiceSession.skippedIndexes) &&
      state.practiceSession.skippedIndexes.indexOf(index) >= 0);
  }

  /**
   * 是否已作答：优先看本次会话的回答文本；恢复复练会话时文本不落盘，
   * 但 session.answeredIndexes 记录了“刷新前已提交”，导航据此显示已回答。
   */
  function isQuestionAnswered(index) {
    if (mainAnswerText(index)) {
      return true;
    }
    return !!(state.practiceSession && Array.isArray(state.practiceSession.answeredIndexes) &&
      state.practiceSession.answeredIndexes.indexOf(index) >= 0);
  }

  /** 单个题号状态：当前题直接复用 currentAnswerPhase，保证与主按钮、进度条一致 */
  function questionNavState(index) {
    if (index === state.index) {
      var phase = currentAnswerPhase();
      if (phase === 'typing') {
        return 'typing';
      }
      if (phase === 'judging' || phase === 'followup-judging') {
        return 'judging';
      }
      if (phase === 'followup') {
        return 'followup';
      }
      if (phase === 'done') {
        return 'answered';
      }
      if (phase === 'skipped') {
        return 'skipped';
      }
      if (phase === 'uncertain') {
        return 'uncertain';
      }
      return isQuestionAnswered(index) ? 'answered' : 'unanswered';
    }
    if (hasPendingFollowUp(index)) {
      return 'followup';
    }
    if (isQuestionAnswered(index)) {
      return 'answered';
    }
    if (isQuestionSkipped(index)) {
      return 'skipped';
    }
    // 提交结果不确定：既不是已回答，也不是未作答
    if (state.uncertainIndexes && state.uncertainIndexes[index]) {
      return 'uncertain';
    }
    if (questionDraftText(index)) {
      return 'typing';
    }
    return 'unanswered';
  }

  async function jumpToQuestion(target) {
    if (state.busy) {
      showToast('正在等待 AI 返回，完成后再切换题目。');
      return;
    }
    if (confirmOpen) {
      return; // 弹窗已打开时由弹窗自己处理，避免叠加确认
    }
    if (typeof target !== 'number' || target < 0 || target >= state.questions.length) {
      return;
    }
    if (target === state.index) {
      return;
    }
    // 复用“下一题”的确认流程，不绕过未提交 / 未回答追问 / 跳过校验
    if (!(await confirmLeaveCurrentQuestion())) {
      var input = el('answer-input');
      if (input) {
        input.focus();
      }
      return;
    }
    moveToQuestion(target);
    // 跳转后滚动到题目卡片，焦点落到输入区（语音模式为语音作答按钮）
    var card = el('question-card');
    if (card && card.scrollIntoView) {
      var reduceMotion = window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    var input = el('answer-input');
    var voiceBtn = el('btn-voice-answer');
    if (state.voiceMode && voiceBtn && !voiceBtn.disabled) {
      voiceBtn.focus({ preventScroll: true });
    } else if (input) {
      input.focus({ preventScroll: true });
      try {
        input.setSelectionRange(input.value.length, input.value.length);
      } catch (e) {
        // 部分输入类型不支持设置光标位置，忽略即可
      }
    }
  }

  function renderQuestionNav() {
    var nav = el('question-nav');
    var list = el('question-nav-list');
    if (!nav || !list) {
      return;
    }
    var total = state.questions.length;
    if (!total) {
      nav.hidden = true;
      questionNavSignature = '';
      return;
    }

    var states = [];
    var i;
    for (i = 0; i < total; i += 1) {
      states.push(questionNavState(i));
    }
    var signature = states.join('|') + '#' + state.index + '#' + (state.busy ? '1' : '0');
    if (signature === questionNavSignature) {
      return; // 状态未变化不重建，避免打断正在聚焦的按钮
    }

    nav.hidden = false;
    list.textContent = '';

    var counts = { answered: 0, typing: 0, followup: 0, judging: 0, skipped: 0, uncertain: 0, unanswered: 0 };
    states.forEach(function (key) {
      if (counts[key] === undefined) {
        counts[key] = 0; // 防御：新增状态未登记时也不出现 NaN
      }
      counts[key] += 1;
    });

    var summary = el('question-nav-summary');
    if (summary) {
      summary.textContent = '共 ' + total + ' 题 · 已回答 ' + counts.answered +
        ' · 待提交 ' + counts.typing + ' · 追问中 ' + counts.followup +
        (counts.uncertain ? ' · 待确认 ' + counts.uncertain : '') +
        ' · 未作答 ' + counts.unanswered;
    }
    var currentChip = el('question-nav-current');
    if (currentChip) {
      currentChip.textContent = '第 ' + (state.index + 1) + '/' + total + ' 题';
    }

    states.forEach(function (key, index) {
      var meta = QUESTION_NAV_META[key];
      var answered = isQuestionAnswered(index);
      var hasDraft = !!questionDraftText(index);
      var stateText;
      if (key === 'followup') {
        // 已回答 + 有未回答追问：无障碍名称里同时说明两件事
        stateText = (answered ? '已回答' : '未作答') + '，有未回答追问';
      } else if (key === 'uncertain') {
        stateText = '提交结果不确定，答案可能已提交也可能未提交';
      } else {
        stateText = meta.label;
      }
      if (key === 'answered' && answered && !mainAnswerText(index)) {
        stateText += '（刷新前已提交，回答内容未恢复）';
      }
      if (key === 'skipped' && hasDraft) {
        stateText += '，有未提交草稿';
      }

      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qnav-btn qnav-btn--' + key +
        (index === state.index ? ' is-current' : '') +
        (key === 'skipped' && hasDraft ? ' has-draft' : '') +
        (key === 'uncertain' && hasDraft ? ' has-draft' : '');
      btn.textContent = String(index + 1);
      btn.title = '第 ' + (index + 1) + ' 题 · ' + stateText;
      btn.setAttribute('data-state', key);
      btn.setAttribute('aria-label', '第 ' + (index + 1) + ' 题，' + stateText +
        (index === state.index ? '，当前题' : ''));
      if (index === state.index) {
        btn.setAttribute('aria-current', 'step');
      }
      if (state.busy) {
        btn.disabled = true; // 等待 AI 判断期间不切题，与上一题/下一题保持一致
        btn.setAttribute('aria-disabled', 'true');
      } else if (index !== state.index) {
        btn.addEventListener('click', function () {
          jumpToQuestion(index);
        });
      }
      li.appendChild(btn);
      list.appendChild(li);
    });

    questionNavSignature = signature; // 重建成功后再记录，异常时不阻塞下次恢复
  }

  /** 放弃当前面试：清空岗位、题目、回答、气泡、草稿、报告，回到干净的初始状态 */
  function resetInterview() {
    haltVoice();
    state.jobId = '';
    state.jobName = '';
    state.questions = [];
    state.index = 0;
    state.threads = Object.create(null);
    state.answers = Object.create(null);
    state.mainAnswers = Object.create(null);
    state.drafts = Object.create(null);
    state.skippedIndexes = [];
    state.practicePoint = '';
    state.practiceKind = '';
    state.practiceSource = '';
    state.practiceTopic = '';
    state.practiceQuestionTexts = [];
    state.practiceEvidence = null;
    state.practiceSourceReportId = '';
    state.practiceSourceWeakPoint = '';
    state.practiceSourceQuestion = '';
    state.practicePointTotal = 0;
    state.practiceSession = null;
    state.practiceSessionId = '';
    state.liveReport = null;
    state.busy = false;
    state.busyPhase = '';
    state.followUpSkipped = Object.create(null);
    state.uncertainIndexes = Object.create(null);
    state.retryContext = null;
    state.endReason = '';
    state.timerLimitSec = 0;
    timerResetState(-1);
    stopTimerTick();
    hideTimerHint();
    renderTimer();

    el('job-badge').textContent = '岗位';
    el('progress').textContent = '';
    var resetProgress = el('interview-progress');
    if (resetProgress) {
      resetProgress.hidden = true;
    }
    var resetNav = el('question-nav');
    if (resetNav) {
      resetNav.hidden = true;
    }
    var resetRetry = el('retry-bar');
    if (resetRetry) {
      resetRetry.hidden = true;
    }
    questionNavSignature = '';
    renderPracticeBanner('', 0);
    el('question-card').textContent = '';
    el('thread').textContent = '';
    el('thread').hidden = true;
    el('answer-input').value = '';
    el('answer-box').hidden = true;
    el('report-root').textContent = '';
    el('history-list').textContent = '';
    if (state.voiceSupported) {
      setVoiceStatus(VOICE_IDLE_HINT, '');
    }
    clearPrepState(); // 重新选岗位/重新面试时清空准备状态
    setVoiceMode(false); // 重新选岗位后回到纯文字模式
    haltSpeech();
    haltVoiceAnswer();
    haltVoice();
    setBusy(false);
    clearInterviewSnapshot(); // 放弃本次面试：连恢复快照一起清掉
    hideResumeBanner();
    hideResumeNotice();
  }

  // 页面内自定义确认弹窗（原生 <dialog>），替代浏览器原生 confirm
  var confirmOpen = false;

  /**
   * 通用页面内确认框（原生 <dialog>）：Esc / 点击遮罩 = 取消，焦点默认落在取消按钮。
   * options: { title, text, cancel, ok, cancelPrimary, okPrimary }
   */
  function askConfirm(options) {
    var opts = options || {};
    var dialog = el('confirm-dialog');
    if (!dialog) {
      return Promise.resolve(false);
    }
    if (confirmOpen) {
      return Promise.resolve(false); // 防重复弹窗
    }
    confirmOpen = true;
    pauseTimerForDialog(); // 打开确认框时暂停倒计时，取消后按剩余时间继续
    var titleNode = el('confirm-title');
    var textNode = el('confirm-text');
    var cancelBtn = el('confirm-cancel');
    var okBtn = el('confirm-ok');

    titleNode.textContent = asText(opts.title, '确认操作');
    textNode.textContent = asText(opts.text, '');
    cancelBtn.textContent = asText(opts.cancel, '取消');
    okBtn.textContent = asText(opts.ok, '确定');
    // 默认“确定”为主按钮；跳过类确认把“返回作答”设为主操作
    cancelBtn.className = opts.cancelPrimary ? 'btn btn-primary' : 'btn btn-ghost';
    okBtn.className = opts.okPrimary === false ? 'btn btn-ghost' : 'btn btn-primary';

    var useModal = typeof dialog.showModal === 'function';
    if (!useModal) {
      dialog.classList.add('confirm-dialog--fallback'); // 不支持 showModal 时用 box-shadow 充当遮罩
    }

    return new Promise(function (resolve) {
      function finish(result) {
        dialog.removeEventListener('cancel', onEsc);
        dialog.removeEventListener('click', onBackdrop);
        cancelBtn.removeEventListener('click', onCancel);
        okBtn.removeEventListener('click', onOk);
        confirmOpen = false;
        dialog.classList.remove('confirm-dialog--fallback');
        if (dialog.open) {
          if (typeof dialog.close === 'function') {
            dialog.close();
          } else {
            dialog.removeAttribute('open');
          }
        }
        resumeTimerAfterDialog(); // 取消 / 确认后恢复（若期间进入判断中则保持暂停）
        resolve(result);
      }

      function onCancel() {
        finish(false);
      }

      function onOk() {
        finish(true);
      }

      // ESC：原生 cancel 事件，阻止默认关闭后统一走清理逻辑
      function onEsc(event) {
        event.preventDefault();
        finish(false);
      }

      // 点击遮罩（dialog 自身区域，非内容卡片）视为取消
      function onBackdrop(event) {
        if (event.target === dialog) {
          finish(false);
        }
      }

      cancelBtn.addEventListener('click', onCancel);
      okBtn.addEventListener('click', onOk);
      dialog.addEventListener('cancel', onEsc);
      dialog.addEventListener('click', onBackdrop);

      try {
        if (useModal) {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      } catch (e) {
        dialog.setAttribute('open', '');
      }
      cancelBtn.focus();
    });
  }

  function askReselectConfirm() {
    return askConfirm({
      title: '重新选择岗位',
      text: '确定放弃当前面试并重新选择岗位吗？',
      cancel: '取消',
      ok: '确定'
    });
  }

  async function reselectJob() {
    if (state.busy || confirmOpen) {
      return;
    }
    var confirmed = await askReselectConfirm();
    if (!confirmed) {
      return; // 取消：保留草稿、气泡、回答、题号、语音状态
    }
    resetInterview();
    showView('jobs');
    loadJobs(); // 重新拉取岗位，保证下一次是干净的新面试
  }

  function setBusy(value) {
    state.busy = value;
    if (!value) {
      state.busyPhase = '';
    }

    el('btn-finish').disabled = value;
    el('btn-prev').disabled = value || state.index <= 0;
    el('btn-reselect').disabled = value;

    // 主按钮文案、下一题与跳过追问的可用性、动态提示统一由状态机刷新
    updateAnswerPrompt();
    updateProgress();
    syncThinkingBubble();

    // 等待 AI 判断时立即落盘 wasBusy，刷新后才能提示“无法确认是否已提交”
    if (value) {
      saveInterviewSnapshot();
    } else {
      scheduleInterviewSnapshot();
    }
  }

  /* ===== 语音识别（浏览器原生 SpeechRecognition，纯语音模式使用） ===== */
  // 语音会话号：每次启动或中止都自增，旧识别残留的回调凭它自动失效
  var voiceSession = 0;

  function getRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function setVoiceStatus(text, variant) {
    var node = el('voice-status');
    if (!node) {
      return; // 旧的文本语音入口已移除，语音状态改由语音模式面板展示
    }
    node.textContent = text || '';
    node.className = 'voice-status' + (variant ? ' voice-status--' + variant : '');
  }

  function updateVoiceUI(listening) {
    var btn = el('btn-voice');
    if (!btn) {
      return;
    }
    if (!state.voiceSupported) {
      btn.disabled = true;
      return;
    }
    btn.disabled = false;
    btn.textContent = listening ? '结束语音识别' : '语音识别';
    btn.classList.toggle('btn--recording', !!listening);
  }

  function setupVoice() {
    var btn = el('btn-voice');
    if (!getRecognitionCtor()) {
      state.voiceSupported = false;
      if (btn) {
        btn.disabled = true;
        btn.title = '当前浏览器不支持语音识别';
      }
      setVoiceStatus('当前浏览器不支持语音识别，请使用 Chrome / Edge，或直接使用文本输入。', 'warn');
      return;
    }
    state.voiceSupported = true;
    if (!btn) {
      return; // 文本入口已移除，仅保留语音模式面板
    }
    btn.addEventListener('click', toggleVoice);
    setVoiceStatus(VOICE_IDLE_HINT, '');
  }

  function toggleVoice() {
    if (state.listening && state.recognition) {
      try {
        state.recognition.stop();
      } catch (e) {
        /* 忽略停止异常 */
      }
      return;
    }
    startVoice();
  }

  /**
   * 统一收口语音：先立即重置 UI 与标志，再 abort 底层识别。
   * 不摘除 onend 等回调，而是靠 voiceSession 让旧回调失效，
   * 因此重置不依赖可能丢失的 onend 回调。
   */
  function haltVoice() {
    var rec = state.recognition;
    voiceSession += 1; // 旧识别的 onstart/onresult/onerror/onend 全部作废，防止串音
    resetVoiceIdle();
    if (!rec) {
      return;
    }
    try {
      rec.abort();
    } catch (e) {
      /* 忽略中止异常 */
    }
  }

  /** 恢复未聆听状态：标志清零、语音按钮文案与可点状态复原、清掉“正在聆听”提示 */
  function resetVoiceIdle() {
    state.listening = false;
    state.recognition = null;
    updateVoiceUI(false);
    setVoiceStatus('', '');
  }

  /* ===== 普通文字输入框的语音输入（复用 SpeechRecognition，只转写填入） ===== */
  var dictationSession = 0; // 语音输入会话号：停止/取消后旧回调自动失效

  function dictationErrorMessage(code) {
    var map = {
      'not-allowed': '麦克风权限被拒绝，请在地址栏允许麦克风后重试，或直接输入文字。',
      'service-not-allowed': '浏览器禁止使用语音识别服务，可直接输入文字。',
      'audio-capture': '没有检测到可用的麦克风设备，可直接输入文字。',
      'no-speech': '没有检测到语音，请靠近麦克风重试或直接输入文字。',
      'network': '语音识别服务网络异常，请检查网络后重试。',
      'aborted': '语音输入已停止。'
    };
    return map[code] || ('语音识别失败（' + (code || '未知') + '），可直接输入文字。');
  }

  function setDictationStatus(text, variant) {
    var node = el('dictate-status');
    if (!node) {
      return;
    }
    node.textContent = text || '';
    node.className = 'dictate-status' + (variant ? ' dictate-status--' + variant : '');
  }

  function updateDictationUI() {
    var btn = el('btn-dictate');
    var cancel = el('btn-dictate-cancel');
    if (!btn) {
      return;
    }
    var on = !!state.dictating;
    btn.classList.toggle('is-recording', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '停止语音输入' : '语音输入');
    btn.title = on
      ? '正在录音，点击停止并填入输入框'
      : '语音输入：识别结果会追加到输入框，不会自动提交';
    var label = el('dictate-label');
    if (label) {
      label.textContent = on ? '停止语音输入' : '语音输入';
    }
    if (cancel) {
      cancel.hidden = !on;
    }
  }

  /** 追加拼接：已有内容结尾是空白就直接接，否则补一个空格 */
  function appendDictationText(base, text) {
    var left = typeof base === 'string' ? base : '';
    var right = asText(text, '');
    if (!left) {
      return right;
    }
    if (!right) {
      return left;
    }
    return /[\s]$/.test(left) ? left + right : left + ' ' + right;
  }

  /**
   * 结束语音输入：commit=true 把已识别文本追加进输入框；false 丢弃（取消）。
   * 统一在这里 abort 并让旧回调失效，保证不会同时存在多个识别会话。
   */
  function stopDictation(commit) {
    if (!state.dictating && !state.dictationRec) {
      return;
    }
    var rec = state.dictationRec;
    var base = state.dictationBase || '';
    var spoken = asText(state.dictationFinal + state.dictationInterim, '').trim();
    dictationSession += 1; // 本次识别的 onresult / onerror / onend 全部失效
    state.dictationRec = null;
    state.dictating = false;
    state.dictationBase = '';
    state.dictationFinal = '';
    state.dictationInterim = '';
    if (rec) {
      try {
        rec.abort();
      } catch (e) {
        /* 忽略中止异常 */
      }
    }
    var input = el('answer-input');
    if (input && commit && spoken) {
      input.value = appendDictationText(base, spoken);
      state.drafts[state.index] = input.value;
    }
    if (commit && spoken) {
      refreshAnswerState(); // 程序写入的语音文本也要同步进度卡与题号状态
      scheduleInterviewSnapshot(); // 语音输入的文字也要能刷新后恢复为草稿
    }
    updateDictationUI();
    if (!commit) {
      setDictationStatus('已取消语音输入，未写入文本。', '');
    } else if (spoken) {
      setDictationStatus('已填入输入框，可继续编辑后手动提交。', 'ok');
    } else {
      setDictationStatus('没有识别到语音内容，可直接输入文字或重试。', 'warn');
    }
  }

  function startDictation() {
    var input = el('answer-input');
    if (!input || state.voiceMode || state.busy) {
      return;
    }
    var Ctor = getRecognitionCtor();
    if (!Ctor) {
      setDictationStatus('当前浏览器不支持语音识别，可直接输入文字。', 'warn');
      return;
    }
    if (state.dictating) {
      stopDictation(true);
      return;
    }

    haltVoice();  // 复用同一套识别能力，先停掉连续语音识别，避免串音
    haltSpeech(); // 播报声会被录进去，先停播报

    var rec;
    try {
      rec = new Ctor();
    } catch (e) {
      setDictationStatus('语音识别启动失败，可直接输入文字。', 'error');
      return;
    }

    var session = ++dictationSession;
    var failed = '';

    state.dictationBase = input.value;
    state.dictationFinal = '';
    state.dictationInterim = '';
    state.dictationRec = rec;
    state.dictating = true;
    updateDictationUI();
    setDictationStatus('正在录音，点击「停止语音输入」结束；按 Esc 取消。', '');

    rec.lang = 'zh-CN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = function (event) {
      if (session !== dictationSession) {
        return;
      }
      var finals = '';
      var interim = '';
      var results = event && event.results ? event.results : [];
      var start = event && typeof event.resultIndex === 'number' ? event.resultIndex : 0;
      for (var i = start; i < results.length; i++) {
        var result = results[i];
        var piece = result && result[0] && result[0].transcript ? result[0].transcript : '';
        if (result && result.isFinal) {
          finals += piece;
        } else {
          interim += piece;
        }
      }
      if (finals) {
        state.dictationFinal += finals;
      }
      state.dictationInterim = interim;
      // 只做状态预览，不实时改写输入框，避免覆盖用户手动编辑
      var preview = asText(state.dictationFinal + interim, '').trim();
      setDictationStatus('正在录音：' + (preview.length > 40 ? preview.slice(-40) + '…' : preview), '');
    };
    rec.onerror = function (event) {
      if (session !== dictationSession) {
        return;
      }
      failed = dictationErrorMessage(event && event.error ? String(event.error) : '');
    };
    rec.onend = function () {
      if (session !== dictationSession) {
        return; // 已由 stopDictation 收口
      }
      state.dictationRec = null;
      state.dictating = false;
      state.dictationBase = '';
      var spoken = asText(state.dictationFinal + state.dictationInterim, '').trim();
      state.dictationFinal = '';
      state.dictationInterim = '';
      updateDictationUI();
      if (spoken && input) {
        input.value = appendDictationText(input.value, spoken);
        state.drafts[state.index] = input.value;
        refreshAnswerState();
        scheduleInterviewSnapshot();
      }
      if (failed) {
        setDictationStatus(failed, 'error');
      } else if (spoken) {
        setDictationStatus('已填入输入框，可继续编辑后手动提交。', 'ok');
      } else {
        setDictationStatus('没有识别到语音内容，可直接输入文字或重试。', 'warn');
      }
    };

    try {
      rec.start();
    } catch (e) {
      dictationSession += 1;
      state.dictationRec = null;
      state.dictating = false;
      state.dictationBase = '';
      state.dictationFinal = '';
      updateDictationUI();
      setDictationStatus('语音识别启动失败，可直接输入文字。', 'error');
    }
  }

  /** 语音输入入口：不支持语音识别时禁用并说明原因，不留下点了没反应的按钮 */
  function setupDictation() {
    var btn = el('btn-dictate');
    if (!btn) {
      return;
    }
    if (!getRecognitionCtor()) {
      btn.disabled = true;
      btn.setAttribute('aria-label', '语音输入不可用：当前浏览器不支持语音识别');
      btn.title = '当前浏览器不支持语音识别，可直接输入文字';
      setDictationStatus('当前浏览器不支持语音识别，可直接输入文字。', 'warn');
      return;
    }
    btn.addEventListener('click', function () {
      if (state.dictating) {
        stopDictation(true);
      } else {
        startDictation();
      }
    });
    var cancel = el('btn-dictate-cancel');
    if (cancel) {
      cancel.addEventListener('click', function () {
        stopDictation(false);
      });
    }
    // 键盘取消：录音期间按 Esc 丢弃本次识别结果
    document.addEventListener('keydown', function (event) {
      if (!state.dictating || event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      stopDictation(false);
    });
  }

  /* ===== 语音模式：题目/追问播报（浏览器原生 speechSynthesis） ===== */
  var ttsSupported = typeof window !== 'undefined' && !!window.speechSynthesis &&
    typeof window.SpeechSynthesisUtterance === 'function';
  var ttsUtterance = null;
  var ttsQueue = [];
  var ttsCursor = 0;
  var ttsSession = 0;      // 播报会话号：停止/切题后旧回调自动失效
  var ttsVoices = [];
  var ttsVoice = null;     // 当前选中的最佳中文音色
  var ttsVoicesBound = false;

  var TTS_NATURAL = ['natural', 'online', 'xiaoxiao', 'xiaoyi', 'yunxi', 'yunjian', 'xiaomeng', 'yunjia', 'yunyang', 'xiaohan'];
  var TTS_WIN = ['huihui', 'yaoyao', 'kangkang'];
  var TTS_AVOID = ['cantonese', 'hokkien', 'taiwanese', 'dialect', '方言', '粤语', '粤語', '台语', '閩南', '闽南', 'english', 'zira', 'david', 'mark'];

  function voiceScore(voice) {
    if (!voice) {
      return -1;
    }
    var name = String(voice.name || '').toLowerCase();
    var lang = String(voice.lang || '').toLowerCase();
    if (lang.indexOf('zh') !== 0) {
      return -1; // 只要中文音色，排除英文与其它语言
    }
    for (var i = 0; i < TTS_AVOID.length; i++) {
      if (name.indexOf(TTS_AVOID[i]) >= 0) {
        return -1; // 排除方言/低质音色
      }
    }

    var score = 10;
    var isCn = lang.indexOf('zh-cn') === 0 || lang.indexOf('zh_hans') === 0 || lang === 'zh';
    var isTwHk = lang.indexOf('zh-tw') >= 0 || lang.indexOf('zh-hk') >= 0;
    if (isCn) {
      score += 30;
    }
    if (isTwHk) {
      score -= 12;
    }

    var natural = false;
    for (var j = 0; j < TTS_NATURAL.length; j++) {
      if (name.indexOf(TTS_NATURAL[j]) >= 0) {
        natural = true;
        break;
      }
    }
    if (natural) {
      score += 70;
    }
    if (name.indexOf('natural') >= 0 && name.indexOf('online') >= 0) {
      score += 10;
    }
    if (name.indexOf('google') >= 0) {
      score += isCn ? 45 : 10;
    }
    for (var k = 0; k < TTS_WIN.length; k++) {
      if (name.indexOf(TTS_WIN[k]) >= 0) {
        score += 25;
        break;
      }
    }
    if (voice.localService === false) {
      score += 3;
    }
    if (name.indexOf('microsoft') >= 0) {
      score += 2;
    }
    return score;
  }

  /** 语音列表可能延迟加载：每次刷新都重新挑选最佳中文音色 */
  function refreshTtsVoices() {
    if (!ttsSupported) {
      return;
    }
    try {
      ttsVoices = window.speechSynthesis.getVoices() || [];
    } catch (e) {
      ttsVoices = [];
    }
    var best = null;
    var bestScore = 0;
    ttsVoices.forEach(function (voice) {
      var score = voiceScore(voice);
      if (score > bestScore) {
        bestScore = score;
        best = voice;
      }
    });
    ttsVoice = best;
  }

  function initTtsVoices() {
    if (!ttsSupported || ttsVoicesBound) {
      return;
    }
    ttsVoicesBound = true;
    refreshTtsVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', refreshTtsVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = refreshTtsVoices;
    }
  }

  function ttsVoiceLabel() {
    return ttsVoice && ttsVoice.name ? ttsVoice.name : '系统默认音色';
  }

  function setTtsStatus(text, variant) {
    var node = el('tts-status');
    if (!node) {
      return;
    }
    node.className = 'voice-status' + (variant ? ' voice-status--' + variant : '');
    node.textContent = text || '';
  }

  function updateTtsControls() {
    var stopBtn = el('btn-tts-stop');
    var replayBtn = el('btn-tts-replay');
    if (stopBtn) {
      stopBtn.hidden = !state.voiceMode;
      stopBtn.disabled = !ttsUtterance;
    }
    if (replayBtn) {
      replayBtn.hidden = !state.voiceMode;
    }

    var textBtn = el('btn-mode-text');
    var voiceBtn = el('btn-mode-voice');
    if (textBtn) {
      textBtn.classList.toggle('is-active', !state.voiceMode);
      textBtn.setAttribute('aria-pressed', String(!state.voiceMode));
    }
    if (voiceBtn) {
      voiceBtn.classList.toggle('is-active', state.voiceMode);
      voiceBtn.setAttribute('aria-pressed', String(state.voiceMode));
    }
  }

  function updateVoiceModeUI() {
    updateTtsControls();
    if (!state.voiceMode) {
      setTtsStatus('', '');
    }
  }

  /** 停止播报并清空队列（切题、重选岗位、切回纯文字时调用） */
  function haltSpeech() {
    ttsSession += 1;
    ttsQueue = [];
    ttsCursor = 0;
    ttsUtterance = null;
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        /* 忽略取消异常 */
      }
    }
    updateTtsControls();
  }

  /**
   * 按中文标点切分长文本（每段不超过约 100 字），保留标点与中英文原样，
   * 避免长句吞字或截断；短句会合并，减少机械停顿。
   */
  function splitSpeechText(text) {
    var src = asText(text, '');
    if (!src) {
      return [];
    }
    var chunks = [];
    var buf = '';

    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      buf += ch;
      var hard = '。！？；!?;'.indexOf(ch) >= 0 || ch === '\n';
      var soft = '，、,：:'.indexOf(ch) >= 0;

      if (hard && buf.trim().length >= 8) {
        chunks.push(buf);
        buf = '';
        continue;
      }
      if (soft && buf.trim().length >= 65) {
        chunks.push(buf);
        buf = '';
        continue;
      }
      if (buf.length >= 100) {
        var cut = buf.lastIndexOf(' ');
        if (cut < 60) {
          cut = buf.length - 1; // 中文没有空格时直接按长度切
        }
        chunks.push(buf.slice(0, cut + 1));
        buf = buf.slice(cut + 1);
      }
    }
    if (buf.trim()) {
      chunks.push(buf);
    }

    var merged = [];
    chunks.forEach(function (piece) {
      if (!piece.trim()) {
        return;
      }
      if (merged.length && piece.trim().length < 8) {
        merged[merged.length - 1] += piece;
      } else {
        merged.push(piece);
      }
    });
    return merged;
  }

  function speakNext(session) {
    if (session !== ttsSession) {
      return; // 已被停止或切题，旧队列作废
    }
    if (ttsCursor >= ttsQueue.length) {
      ttsUtterance = null;
      updateTtsControls();
      if (state.voiceMode && state.voiceSupported) {
        setVoiceState('朗读完毕，可点「开始语音回答」。', '');
      }
      return;
    }

    var piece = ttsQueue[ttsCursor++];
    var utterance = new window.SpeechSynthesisUtterance(piece);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.97;     // 稍慢一点，听感更稳
    utterance.pitch = 1.03;    // 柔和，不尖
    utterance.volume = 1;
    if (ttsVoice) {
      utterance.voice = ttsVoice;
    }

    utterance.onend = function () {
      if (session !== ttsSession) {
        return;
      }
      ttsUtterance = null;
      speakNext(session);
    };
    utterance.onerror = function (event) {
      if (session !== ttsSession) {
        return;
      }
      ttsUtterance = null;
      updateTtsControls();
      if (event && event.error === 'not-allowed') {
        setTtsStatus('浏览器阻止了自动播报，可点「重播当前提问」再试，或直接文字作答。', 'error');
      }
    };

    ttsUtterance = utterance;
    try {
      window.speechSynthesis.speak(utterance);
      var extra = ttsVoice ? '' : '（未检测到中文音色，建议使用 Edge）';
      var preview = piece.length > 24 ? piece.slice(0, 24) + '…' : piece;
      setTtsStatus('正在播报（' + ttsVoiceLabel() + '）' + extra + '：' + preview, '');
      updateTtsControls();
    } catch (e) {
      ttsUtterance = null;
      updateTtsControls();
      setTtsStatus('语音播报启动失败，可继续文字作答。', 'error');
    }
  }

  function speakText(text) {
    var content = asText(text, '').trim();
    if (!state.voiceMode || !content) {
      return;
    }
    if (!ttsSupported) {
      setTtsStatus('当前浏览器不支持语音播报，题目与追问以文字显示，可直接文字作答。', 'error');
      return;
    }

    initTtsVoices();
    if (!ttsVoices.length) {
      refreshTtsVoices();
    }

    haltSpeech();
    ttsQueue = splitSpeechText(content);
    ttsCursor = 0;
    if (!ttsQueue.length) {
      return;
    }
    speakNext(ttsSession);
  }

  function speakCurrentQuestion() {
    if (!state.voiceMode) {
      return;
    }
    var q = state.questions[state.index];
    speakText(q && q.question);
  }

  /** 重播文本：优先当前题最后一条非空 AI 追问，没有追问才回退主题目 */
  function getReplayText() {
    var q = state.questions[state.index];
    var questionText = asText(q && q.question, '');
    var msgs = state.threads[state.index];
    if (!Array.isArray(msgs)) {
      return questionText;
    }
    for (var i = msgs.length - 1; i >= 0; i--) {
      var msg = msgs[i];
      if (msg && msg.role === 'ai') {
        var text = asText(msg.text, '').trim();
        if (text) {
          return text;
        }
      }
    }
    return questionText;
  }

  /* ===== 纯语音模式：只读字幕 + 识别后自动提交 ===== */
  var voiceAnswerSession = 0;
  var voiceAnswerRec = null;
  var voiceRestartTimer = null;
  var voiceUserStopped = false;
  var voiceSubmitPending = null; // 自动重启间隙内用户点「停止回答」时的提交入口

  function clearVoiceRestartTimer() {
    if (voiceRestartTimer) {
      clearTimeout(voiceRestartTimer);
      voiceRestartTimer = null;
    }
  }

  function setVoiceState(text, variant) {
    var node = el('voice-state');
    if (!node) {
      return;
    }
    node.className = 'voice-state' + (variant ? ' voice-state--' + variant : '');
    node.textContent = text || '';
  }

  function setVoiceTranscript(text) {
    var box = el('voice-transcript');
    if (!box) {
      return;
    }
    var value = asText(text, '').trim();
    box.textContent = value || '（正在识别…）';
    box.hidden = false;
  }

  function hideVoiceTranscript() {
    var box = el('voice-transcript');
    if (box) {
      box.hidden = true;
      box.textContent = '';
    }
  }

  function updateVoiceAnswerButton() {
    var btn = el('btn-voice-answer');
    if (!btn) {
      return;
    }
    btn.textContent = state.listening ? '停止回答' : '开始语音回答';
    btn.disabled = !!state.voiceSubmitting || !state.voiceMode;
  }

  /** 文本模式 ↔ 纯语音模式的显隐切换 */
  function applyModeUI() {
    var voice = !!state.voiceMode;
    var label = el('answer-label');
    var input = el('answer-input');
    var voiceWrap = el('btn-voice') ? el('btn-voice').parentNode : null;
    var submitBtn = el('btn-submit');
    var textTip = document.querySelector('#answer-box .answer-tip');
    var toolbar = document.querySelector('#answer-box .answer-toolbar');
    var panel = el('voice-panel');

    if (label) {
      label.hidden = voice;
    }
    if (input) {
      input.hidden = voice;
    }
    if (voiceWrap) {
      voiceWrap.hidden = true; // 旧的文本语音入口已移除
    }
    if (submitBtn) {
      submitBtn.hidden = voice;
    }
    if (textTip) {
      textTip.hidden = voice;
    }
    if (toolbar) {
      toolbar.hidden = voice; // 语音模式下由语音面板接管，不再显示文本框语音输入
    }
    if (panel) {
      panel.hidden = !voice;
    }
    updateVoiceAnswerButton();
    updateAnswerPrompt(); // 语音模式下隐藏「跳过追问」等文本区控件，保持原有语音流程
  }

  /** 停止语音回答的识别，并让旧回调失效 */
  function haltVoiceAnswer() {
    voiceAnswerSession += 1;
    clearVoiceRestartTimer();
    voiceUserStopped = false;
    voiceSubmitPending = null;
    if (voiceAnswerRec) {
      try {
        voiceAnswerRec.abort();
      } catch (e) {
        /* 忽略中止异常 */
      }
    }
    voiceAnswerRec = null;
    state.listening = false;
    updateVoiceAnswerButton();
  }

  function toggleVoiceAnswer() {
    if (state.voiceSubmitting) {
      return;
    }
    if (state.listening) {
      voiceUserStopped = true; // 用户主动停止：识别结束后自动提交
      clearVoiceRestartTimer();
      if (voiceAnswerRec) {
        try {
          voiceAnswerRec.stop();
        } catch (e) {
          /* 忽略停止异常 */
        }
      } else if (voiceSubmitPending) {
        voiceSubmitPending(); // 自动重启间隙：直接提交已累计文本
      }
      return;
    }
    startVoiceAnswer();
  }

  function startVoiceAnswer() {
    if (!state.voiceMode || state.voiceSubmitting) {
      return;
    }
    var Ctor = getRecognitionCtor();
    if (!Ctor) {
      setVoiceState('当前浏览器不支持语音识别，请切换到纯文字模式作答。', 'error');
      return;
    }

    haltSpeech(); // 先停播报，避免把播报内容录进回答
    haltVoice();  // 清掉可能残留的文本识别
    haltVoiceAnswer();

    var session = voiceAnswerSession;
    var voiceFinalText = '';
    var voiceInterimText = '';
    var hadError = false;
    var emptyRounds = 0;
    voiceUserStopped = false;

    function renderVoiceTranscript() {
      setVoiceTranscript((voiceFinalText + voiceInterimText).trim());
    }

    function submitAccumulated() {
      if (session !== voiceAnswerSession) {
        return;
      }
      voiceSubmitPending = null;
      clearVoiceRestartTimer();
      var text = (voiceFinalText + voiceInterimText).trim();
      state.listening = false;
      voiceAnswerRec = null;
      updateVoiceAnswerButton();
      if (!text) {
        setVoiceState('未检测到语音，请重试。', 'error');
        return;
      }
      hideVoiceTranscript(); // 本轮提交后清空只读字幕，气泡保留记录
      setVoiceState('正在提交…', 'busy');
      sendAnswer(text);
    }

    voiceSubmitPending = function () {
      if (session !== voiceAnswerSession) {
        return;
      }
      submitAccumulated();
    };

    function stopListeningWithError(message) {
      hadError = true;
      state.listening = false;
      voiceAnswerRec = null;
      updateVoiceAnswerButton();
      setVoiceState(message, 'error');
    }

    function startRecognition() {
      if (session !== voiceAnswerSession) {
        return; // 已切题/已切换模式，旧会话不再重启
      }
      if (!state.voiceMode || state.voiceSubmitting) {
        return;
      }

      var rec;
      try {
        rec = new Ctor();
      } catch (e) {
        stopListeningWithError('语音识别初始化失败，请重试或切换到纯文字模式。');
        return;
      }

      voiceAnswerRec = rec;
      rec.lang = 'zh-CN';
      rec.continuous = true;      // 连续识别，停顿时不立即结束
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = function () {
        if (session !== voiceAnswerSession) {
          return;
        }
        state.listening = true;
        updateVoiceAnswerButton();
        setVoiceState('正在聆听，请回答…（停顿后可继续说）', 'listening');
        renderVoiceTranscript();
      };

      rec.onresult = function (event) {
        if (session !== voiceAnswerSession) {
          return; // 已切题/已停止，旧识别不得写入新题
        }
        var interim = '';
        for (var i = event.resultIndex; i < event.results.length; i++) {
          var result = event.results[i];
          var piece = result && result[0] ? result[0].transcript || '' : '';
          if (result.isFinal) {
            voiceFinalText += piece; // 已确认结果累加，避免丢前文
          } else {
            interim += piece;
          }
        }
        voiceInterimText = interim; // 临时结果每次覆盖
        renderVoiceTranscript();
      };

      rec.onerror = function (event) {
        if (session !== voiceAnswerSession) {
          return;
        }
        var code = (event && event.error) || '';
        if (code === 'no-speech') {
          return; // 交给 onend 的重启逻辑处理
        }
        if (code === 'aborted') {
          return; // 主动停止或切题，忽略
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          stopListeningWithError('麦克风权限被拒绝，请允许后重试，或切换到纯文字模式。');
        } else if (code === 'audio-capture') {
          stopListeningWithError('未检测到麦克风，请检查设备，或切换到纯文字模式。');
        } else {
          stopListeningWithError('语音识别失败（' + (code || '未知错误') + '），请重试或切换到纯文字模式。');
        }
      };

      rec.onend = function () {
        if (session !== voiceAnswerSession) {
          return;
        }
        voiceAnswerRec = null;
        if (hadError) {
          state.listening = false;
          updateVoiceAnswerButton();
          return;
        }

        var text = (voiceFinalText + voiceInterimText).trim();

        if (voiceUserStopped) {
          // 用户主动点「停止回答」：有文本才自动提交
          submitAccumulated();
          return;
        }

        // 停顿/静音导致浏览器自动结束：不提交，稍后继续聆听
        if (!text) {
          emptyRounds += 1;
          if (emptyRounds >= 3) {
            state.listening = false;
            updateVoiceAnswerButton();
            setVoiceState('连续未检测到语音，请检查麦克风或切换到纯文字模式。', 'error');
            return;
          }
        } else {
          emptyRounds = 0;
        }

        if (!state.voiceMode || state.voiceSubmitting) {
          state.listening = false;
          updateVoiceAnswerButton();
          return;
        }

        state.listening = true; // 保持在聆听会话中，按钮仍为「停止回答」
        updateVoiceAnswerButton();
        setVoiceState('正在聆听，请回答…（停顿后会自动继续）', 'listening');
        clearVoiceRestartTimer();
        voiceRestartTimer = setTimeout(function () {
          voiceRestartTimer = null;
          if (session !== voiceAnswerSession) {
            return;
          }
          startRecognition();
        }, 300);
      };

      try {
        rec.start();
        state.listening = true;
        updateVoiceAnswerButton();
        setVoiceState('正在聆听，请回答…（停顿后可继续说）', 'listening');
        renderVoiceTranscript();
      } catch (e) {
        stopListeningWithError('语音识别启动失败，请重试或切换到纯文字模式。');
      }
    }

    startRecognition();
  }

  function setVoiceMode(enabled) {
    var next = !!enabled;
    stopDictation(false); // 进入语音模式前结束文本框语音输入，避免两套识别同时占用麦克风
    if (state.voiceMode === next) {
      applyModeUI();
      updateVoiceModeUI();
      return;
    }
    state.voiceMode = next;

    if (!next) {
      haltSpeech();
      haltVoiceAnswer();
      haltVoice();
      hideVoiceTranscript(); // 切回纯文字清空只读字幕
      setVoiceState('', '');
      setTtsStatus('', '');
      applyModeUI();
      var input = el('answer-input');
      if (input) {
        input.value = state.drafts[state.index] || ''; // 恢复纯文字草稿
      }
    } else {
      saveCurrentQuestionState(); // 先保存草稿
      var textInput = el('answer-input');
      if (textInput) {
        textInput.value = ''; // 隐藏的文本不混入语音回答
      }
      hideVoiceTranscript();
      applyModeUI();

      if (!ttsSupported) {
        setTtsStatus('当前浏览器不支持语音播报，题目将以文字显示。', 'error');
      } else {
        initTtsVoices();
        if (!ttsVoices.length) {
          refreshTtsVoices();
        }
        if (!ttsVoice) {
          setTtsStatus('未检测到中文音色，将使用系统默认音色，建议使用 Edge。', 'warn');
        } else {
          setTtsStatus('', '');
        }
      }

      if (!state.voiceSupported) {
        setVoiceState('当前浏览器不支持语音识别，请切换到纯文字模式作答。', 'error');
      } else {
        setVoiceState('AI 正在提问…', '');
      }
      speakCurrentQuestion();
    }
    updateVoiceModeUI();
  }

  function startVoice() {
    haltSpeech(); // 开始识别前停止播报，避免把播报内容录进回答
    var Ctor = getRecognitionCtor();
    if (!Ctor) {
      return;
    }

    var input = el('answer-input');
    var baseText = input.value;
    var recognition;

    try {
      recognition = new Ctor();
    } catch (e) {
      setVoiceStatus('语音识别初始化失败：' + ((e && e.message) || '未知错误'), 'error');
      return;
    }

    recognition.lang = 'zh-CN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    var finalText = '';
    var hasError = false;
    var session = ++voiceSession;
    // 本次识别是否已过期（切题/中止/重新启动都会让 session 失配）
    function isStale() {
      return session !== voiceSession;
    }

    recognition.onstart = function () {
      if (isStale()) {
        return;
      }
      state.listening = true;
      updateVoiceUI(true);
      setVoiceStatus('正在聆听，请说话…再次点击按钮可结束。', '');
    };

    recognition.onresult = function (event) {
      if (isStale()) {
        return; // 已切题/已中止的识别结果不得写入当前输入框
      }
      var interim = '';
      var finalChunk = '';
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var result = event.results[i];
        if (!result || !result[0]) {
          continue;
        }
        var piece = typeof result[0].transcript === 'string' ? result[0].transcript : '';
        if (result.isFinal) {
          finalChunk += piece;
        } else {
          interim += piece;
        }
      }
      if (finalChunk) {
        finalText += finalChunk;
      }
      input.value = baseText + finalText + interim;
      refreshAnswerState();
      scheduleInterviewSnapshot(); // 连续语音识别中随时刷新也不丢已识别内容
    };

    recognition.onerror = function (event) {
      if (isStale()) {
        return;
      }
      hasError = true;
      var code = (event && event.error) ? String(event.error) : 'unknown';
      var messages = {
        'not-allowed': '麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试。',
        'service-not-allowed': '浏览器禁止使用语音识别服务，请检查权限设置或改用文本输入。',
        'audio-capture': '没有检测到可用的麦克风设备。',
        'no-speech': '没有检测到语音，请靠近麦克风再试一次。',
        'network': '语音识别服务网络异常，请检查网络后重试。',
        'aborted': '语音识别已中断。'
      };
      setVoiceStatus(messages[code] || ('语音识别失败（' + code + '），可改用文本输入。'), 'error');
    };

    recognition.onend = function () {
      if (isStale()) {
        return; // 已由 haltVoice 统一重置，旧回调不再改 UI、不再回写文本
      }
      state.listening = false;
      state.recognition = null;
      updateVoiceUI(false);

      if (finalText) {
        input.value = baseText + finalText;
        refreshAnswerState();
        scheduleInterviewSnapshot();
        setVoiceStatus('识别完成，可继续编辑后提交。', '');
      } else if (!hasError) {
        setVoiceStatus('未获取到语音内容，可重试或直接输入文字。', 'warn');
      }
    };

    state.recognition = recognition;
    try {
      recognition.start();
    } catch (e) {
      state.recognition = null;
      state.listening = false;
      updateVoiceUI(false);
      setVoiceStatus('语音识别启动失败：' + ((e && e.message) || '未知错误'), 'error');
    }
  }

  /* ===== 视图三：评估报告 ===== */
  /**
   * 从本题 threads 中按顺序提取追问轮次（面试官追问 + 我的回答）。
   * 配对与去重按消息下标 + role 判断，不再用文本 value 当唯一 key：
   * 用户重复同一段回答、或回答恰好与某条追问文本相同时都不会被丢弃。
   * role=error 等界面提示不是对话轮次，不进入 turns（也不会被当成题干）。
   */
  function extractFollowUpTurns(msgs) {
    var list = Array.isArray(msgs) ? msgs : [];
    var turns = [];
    var used = Object.create(null);

    function roleOf(msg) {
      return asText(msg && msg.role, '').trim().toLowerCase();
    }

    for (var i = 0; i < list.length; i++) {
      var msg = list[i];
      if (!msg || roleOf(msg) !== 'ai' || msg.note || used['m' + i]) {
        continue;
      }
      var question = asText(msg.text, '').trim();
      used['m' + i] = true;
      var reply = '';
      for (var j = i + 1; j < list.length; j++) {
        var next = list[j];
        if (!next || used['m' + j]) {
          continue;
        }
        var nextRole = roleOf(next);
        if (nextRole === 'ai') {
          break;
        }
        if (nextRole === 'user') {
          reply = asText(next.text, '').trim();
          used['m' + j] = true;
          i = j; // 已配对，跳过这条回答，避免下一轮重复配对
          break;
        }
      }
      if (question || reply) {
        turns.push({ question: question, answer: reply });
      }
    }
    return turns;
  }

  /** 纯主回答（首次提交，不拼追问）：报告页"你的回答"用它单独渲染，不展示拼接文本 */
  function mainAnswerText(index) {
    var main = typeof state.mainAnswers[index] === 'string' ? state.mainAnswers[index].trim() : '';
    if (main) return main;
    return typeof state.answers[index] === 'string' ? state.answers[index].trim() : '';
  }

  /** 报告里的 a：无追问时与旧逻辑完全一致；有追问时主回答 + 追问轮次。仅用于送模型评分，不作为展示数据源 */
  function buildAnswerText(index) {
    var legacy = typeof state.answers[index] === 'string' ? state.answers[index] : '';
    var turns = extractFollowUpTurns(state.threads[index]);
    if (!turns.length) {
      return legacy; // 未发生追问：保持原有报告内容不变
    }

    var main = mainAnswerText(index);

    var parts = [];
    if (main) {
      parts.push('【主回答】' + main);
    }
    turns.forEach(function (turn, i) {
      var no = i + 1;
      if (turn.question) {
        parts.push('【追问' + no + '】' + turn.question);
      }
      if (turn.answer) {
        parts.push('【追问回答' + no + '】' + turn.answer);
      }
    });
    return parts.join('\n');
  }

  /** 本题作答状态：answered / unanswered / skipped（skipped 只有前端知道） */
  function questionAnswerStatus(index) {
    if (mainAnswerText(index)) {
      return 'answered';
    }
    var skipped = Array.isArray(state.skippedIndexes) ? state.skippedIndexes : [];
    var sessionSkipped = state.practiceSession && Array.isArray(state.practiceSession.skippedIndexes)
      ? state.practiceSession.skippedIndexes
      : [];
    if (skipped.indexOf(index) >= 0 || sessionSkipped.indexOf(index) >= 0) {
      return 'skipped';
    }
    return 'unanswered';
  }

  /** 真实题目 ID：只用题目自带字段，前端不生成、不伪造 id */
  function reportQuestionId(question) {
    return asText(question && (question.questionId || question.question_id || question.id || question.code), '')
      .trim();
  }

  async function finishInterview() {
    if (state.busy) {
      return;
    }
    haltSpeech();      // 结束前停止播报
    haltVoiceAnswer(); // 结束前停止语音回答识别
    haltVoice();
    stopDictation(true); // 结束前把语音输入的识别结果并入回答
    stopQuestionTimer('done'); // 结束面试：不再按作答时间提醒
    hideTimerHint();
    keepTypedAnswer();

    // 提交范围：已作答 + 主动跳过 +（复练子集内）未作答的题；普通面试未接触的题不上报
    var practiceScope = !!(state.practicePoint || state.practiceKind);
    var answers = [];
    state.questions.forEach(function (q, i) {
      var answerStatus = questionAnswerStatus(i);
      if (answerStatus === 'unanswered' && !practiceScope) {
        return;
      }
      var turns = extractFollowUpTurns(state.threads[i]).map(function (t) {
        return { q: t.question, a: t.answer };
      });
      var item = {
        q: asText(q && q.question, ''),
        a: buildAnswerText(i),
        turns: turns,
        mainAnswer: mainAnswerText(i), // 纯主回答，单独落盘供报告页展示（a 仍只送模型）
        answerStatus: answerStatus
      };
      var questionId = reportQuestionId(q);
      if (questionId) {
        item.questionId = questionId;
      }
      answers.push(item);
    });

    var hasAnyText = answers.some(function (item) { return item.a.trim() !== ''; });
    if (!hasAnyText) {
      showToast('请先至少完成一道题的回答。');
      return;
    }

    // 结束原因：前端只能确定“全部答完 / 主动结束”
    var answeredTotal = countAnswered();
    var allAnswered = state.questions.length > 0 && answeredTotal >= state.questions.length;
    state.endReason = allAnswered ? 'completed_all' : 'user_finished';

    // job 只发送 java / web，避免后端 400
    var jobId = asText(state.jobId, '').toLowerCase();
    if (jobId !== 'java' && jobId !== 'web') {
      showToast('岗位信息异常，请返回岗位选择重新开始。');
      showView('jobs');
      return;
    }

    var root = el('report-root');
    root.textContent = '';
    var loadingNode = stateNode('正在生成评估报告…（正在评估整场四维表现，真实模型约需 15–25 秒）');
    root.appendChild(loadingNode);
    var loadingStartAt = Date.now();
    var reportTimer = setInterval(function () {
      if (!loadingNode.isConnected) {
        clearInterval(reportTimer);
        return;
      }
      var sec = Math.max(1, Math.floor((Date.now() - loadingStartAt) / 1000));
      var stage = sec < 5
        ? '正在评估整场四维表现'
        : (sec < 15 ? '正在检索知识库并生成逐题证据' : '正在汇总追问复盘与格式校验');
      loadingNode.textContent = '正在生成评估报告…（已等待 ' + sec + ' 秒 · ' + stage + '）';
    }, 1000);
    el('history-list').textContent = '';
    el('history-list').appendChild(stateNode('正在加载历史报告…'));

    showView('report');
    setBusy(true);

    try {
      var data = await postJSON(ENDPOINTS.report, { job: jobId, answers: answers }, 'generate-report');
      clearInterval(reportTimer);
      state.liveReport = (data && typeof data === 'object') ? data : {};
      state.growth = null; // 新报告落盘后让成长报告缓存失效
      renderReport(state.liveReport, { source: 'live' });
      loadHistory();
      clearInterviewSnapshot(); // 报告已生成：不再需要中断恢复快照
      hideResumeBanner();
      hideResumeNotice();

      // 复练会话完成：写回新报告关联（仅前端本地存储）
      var finishedSessionId = state.practiceSession ? state.practiceSession.sessionId : state.practiceSessionId;
      var finishedSession = finishedSessionId
        ? (state.practiceSession && state.practiceSession.sessionId === finishedSessionId
          ? state.practiceSession
          : listPracticeSessions().filter(function (s) { return s.sessionId === finishedSessionId; })[0])
        : null;
      if (finishedSession && finishedSession.status !== 'completed') {
        state.practiceSession = finishedSession;
        var newReportId = asText(state.liveReport && state.liveReport.reportFile, '');
        var newReportTime = newReportId ? parseReportTime(newReportId) : null;
        var hasPerQuestionScore = Array.isArray(state.liveReport && state.liveReport.evidence) &&
          state.liveReport.evidence.some(function (ev) { return ev && isScoreValue(ev.score); });
        updatePracticeSession({
          status: 'completed',
          newReportId: newReportId,
          newReportCreatedAt: newReportTime ? newReportTime.toISOString() : isoNow(),
          completedAt: isoNow(),
          comparisonAvailable: true,
          comparisonNote: hasPerQuestionScore
            ? '支持逐题分数、作答状态、结论、命中知识与理由对比'
            : '当前报告没有逐题分数，只比较作答状态、结论、命中知识和扣分理由'
        });
        // 完成后岗位页不再显示可点击的“继续上次复练”
        refreshJobsResumeCard();
      }

      if (state.practicePoint) {
        showToast('专项复练报告已生成：' + state.practicePoint);
      }
    } catch (err) {
      clearInterval(reportTimer);
      root.textContent = '';
      root.appendChild(errorNode(err, finishInterview));
    } finally {
      clearInterval(reportTimer);
      setBusy(false);
    }
  }

  /** 报告生成后把当前复练会话标记为完成（幂等，可重复调用） */
  function completePracticeSessionWithReport(report) {
    var sessionId = state.practiceSession ? state.practiceSession.sessionId : state.practiceSessionId;
    if (!sessionId) {
      return;
    }
    var session = (state.practiceSession && state.practiceSession.sessionId === sessionId)
      ? state.practiceSession
      : listPracticeSessions().filter(function (s) { return s.sessionId === sessionId; })[0];
    if (!session || session.status !== 'active') {
      return;
    }
    var reportId = asText(report && report.reportFile, '');
    var reportTime = reportId ? parseReportTime(reportId) : null;
    var hasPerQuestionScore = Array.isArray(report && report.evidence) &&
      report.evidence.some(function (ev) { return ev && isScoreValue(ev.score); });
    session.status = 'completed';
    session.newReportId = reportId || session.newReportId || null;
    session.newReportCreatedAt = reportTime ? reportTime.toISOString() : isoNow();
    session.completedAt = isoNow();
    session.comparisonAvailable = true;
    session.comparisonNote = hasPerQuestionScore
      ? '支持逐题分数、作答状态、结论、命中知识与理由对比'
      : '当前报告没有逐题分数，只比较作答状态、结论、命中知识和扣分理由';
    session.updatedAt = isoNow();
    savePracticeSession(session);
    state.practiceSession = session;
    state.practiceSessionId = sessionId;
    refreshJobsResumeCard();
  }

  function renderReport(raw, meta) {
    var report = (raw && typeof raw === 'object') ? raw : {};
    var info = meta || {};
    var token = ++reportRenderToken;
    // 复制摘要 / 导出 JSON / 演示模式都基于这份数据，避免各自再解析一遍 DOM
    state.reportView = { report: report, meta: info };

    // 实时报告落盘后统一完成复练会话（即使 finish 流程里 state 出现异常也能写回）
    if (info.source === 'live' && state.practiceKind === 'growth') {
      completePracticeSessionWithReport(report);
    }
    // 新报告落盘后，首页历史报告缓存失效，下次进入会重新拉取
    if (info.source === 'live') {
      homeHistoryLoaded = false;
    }
    var root = el('report-root');
    root.textContent = '';

    // 历史报告提示条
    if (info.source === 'history') {
      var banner = document.createElement('div');
      banner.className = 'banner';

      var bannerText = document.createElement('span');
      bannerText.textContent = '正在查看历史报告：' + asText(info.file, '未命名文件');
      banner.appendChild(bannerText);

      // 字段缺失 / 读取异常时可直接查看原始 JSON，便于定位问题
      if (asText(info.file, '')) {
        var rawLink = document.createElement('a');
        rawLink.className = 'btn btn-ghost btn-sm';
        rawLink.href = ENDPOINTS.reportFile(asText(info.file, ''));
        rawLink.target = '_blank';
        rawLink.rel = 'noopener noreferrer';
        rawLink.textContent = '查看原始 JSON';
        rawLink.title = '在新标签页打开该报告的原始 JSON';
        banner.appendChild(rawLink);
      }

      if (state.liveReport) {
        var backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'btn btn-ghost btn-sm';
        backBtn.textContent = '返回本次报告';
        backBtn.addEventListener('click', function () {
          renderReport(state.liveReport, { source: 'live' });
        });
        banner.appendChild(backBtn);
      }
      root.appendChild(banner);
    }

    // 报告头部：岗位、文件名、评分模式（历史报告优先读 report.job，不借用内存中的 state.jobName）
    var isHistory = info.source === 'history';
    var reportJobId = asText(report.job, '').trim().toLowerCase();
    if (!reportJobId && !isHistory) {
      reportJobId = asText(state.jobId, '').trim().toLowerCase();
    }
    var reportJobName = reportJobId
      ? (JOB_NAME_FALLBACK[reportJobId] || (reportJobId === state.jobId ? state.jobName : reportJobId))
      : (!isHistory ? state.jobName : '');

    var head = document.createElement('div');
    head.className = 'card report-head';
    head.id = 'rp-overview'; // 演示模式目录锚点

    var headTitle = document.createElement('h3');
    headTitle.textContent = reportJobName ? reportJobName + ' · 面试评估' : '面试评估';
    head.appendChild(headTitle);

    var fileName = asText(report.reportFile, isHistory ? asText(info.file, '') : '');
    var metaLine = document.createElement('p');
    metaLine.className = 'report-meta';

    // 防守：缺少字段时只显示确定的信息，不猜测旧历史报告的岗位/作答数
    var metaParts = [];
    if (fileName) {
      metaParts.push('报告文件：' + fileName);
    }
    // 评分口径标注：标明本次追问轮数；若全部未作答则如实标注“未计入”，否则为“已计入评分”
    var followUpRoundCount = 0;
    var unansweredRoundCount = 0;
    (Array.isArray(report.evidence) ? report.evidence : []).forEach(function (e) {
      if (e && Array.isArray(e.followUps)) {
        followUpRoundCount += e.followUps.length;
        e.followUps.forEach(function (r) {
          if (r && asText(r.verdict, '').trim().toLowerCase() === 'unanswered') unansweredRoundCount++;
        });
      }
    });
    if (followUpRoundCount) {
      var allUnanswered = unansweredRoundCount === followUpRoundCount;
      metaParts.push('本次含 ' + followUpRoundCount + ' 轮追问（' + (allUnanswered ? '未作答，未计入评分' : '已计入评分') + '）');
    }
    if (reportJobName) {
      metaParts.push('岗位：' + reportJobName);
    }
    // 结束原因只有本次面试才能确定（历史报告不展示）
    if (info.source !== 'history') {
      var endReasonText = endReasonLabel();
      if (endReasonText) {
        metaParts.push('结束原因：' + endReasonText);
      }
    }
    if (!isHistory) {
      var answeredCount = countAnswered();
      if (answeredCount) {
        metaParts.push('本次作答：' + answeredCount + ' 题');
      }
      if (state.practicePoint) {
        metaParts.push('专项复练考点：' + state.practicePoint);
      }
    }
    metaLine.textContent = metaParts.length ? metaParts.join(' · ') : '本次报告未返回文件名。';
    head.appendChild(metaLine);

    if (report.mode === 'demo') {
      var demoNotice = document.createElement('p');
      demoNotice.className = 'notice notice--demo';
      demoNotice.textContent = '当前为模拟评分模式（后端未配置真实大模型 API Key，评分由本地知识库关键词匹配生成）。';
      head.appendChild(demoNotice);
    } else if (report.mode === 'fallback') {
      var fallbackNotice = document.createElement('p');
      fallbackNotice.className = 'notice notice--fallback';
      var fallbackReason = report.fallbackReason || null;
      var fallbackType = fallbackReason && typeof fallbackReason === 'object'
        ? fallbackReason.type : fallbackReason;
      var fallbackMessage = fallbackReason && typeof fallbackReason === 'object'
        ? fallbackReason.message : '';
      var fallbackText = '本次评估由本地规则兜底生成；规则参考分范围 0~50，不可与真实模型分直接比较。';
      if (fallbackType === 'model_output_invalid') {
        fallbackText = '模型已返回，但内容未通过格式校验，本次评估已切换为本地规则兜底；规则参考分范围 0~50，不可与真实模型分直接比较。';
      } else if (fallbackType === 'ai_call_failed') {
        fallbackText = 'AI 服务调用失败，本次评估已切换为本地规则兜底；规则参考分范围 0~50，不可与真实模型分直接比较。';
      } else if (fallbackType === 'report_processing_failed') {
        fallbackText = '模型返回并通过格式校验，但报告后续处理失败，本次评估已切换为本地规则兜底；规则参考分范围 0~50，不可与真实模型分直接比较。';
      }
      if (fallbackMessage) fallbackText += '（原因：' + fallbackMessage + '）';
      fallbackNotice.textContent = fallbackText;
      head.appendChild(fallbackNotice);
    } else if (report.mode === 'real') {
      var realNotice = document.createElement('p');
      realNotice.className = 'notice notice--real';
      realNotice.textContent = '本报告由真实大模型生成。';
      head.appendChild(realNotice);
    } else {
      var unknownNotice = document.createElement('p');
      unknownNotice.className = 'notice notice--fallback';
      unknownNotice.textContent = '本次评估未标明评分来源，请勿作为真实大模型评分引用。';
      head.appendChild(unknownNotice);
    }
    // 有效评分样本标注：跳过/未作答不参与四维与均分，报告顶部显式告知样本数
    var scopeNote = asText(report.scoreScopeNote, '').trim();
    if (scopeNote) {
      var scopeNotice = document.createElement('p');
      scopeNotice.className = 'notice notice--fallback';
      scopeNotice.textContent = scopeNote;
      head.appendChild(scopeNotice);
    }
    root.appendChild(head);

    // 岗位能力模型（静态展示，仅用于强化岗位差异；演示模式下作为次要信息隐藏）
    var capabilitySection = capabilityModelSection(reportJobId);
    capabilitySection.classList.add('panel--capability');
    root.appendChild(capabilitySection);

    // 四维分数
    var scores = (report.scores && typeof report.scores === 'object') ? report.scores : {};
    var scoreSection = document.createElement('section');
    scoreSection.className = 'panel';
    scoreSection.id = 'rp-scores';
    scoreSection.appendChild(panelTitle('四维评分'));

    var scoreGrid = document.createElement('div');
    scoreGrid.className = 'score-grid';
    DIMENSIONS.forEach(function (dim) {
      var dimState = dimensionScoreState(report, scores, dim[0]);
      scoreGrid.appendChild(scoreCard(dim[1], dimState, scores[dim[0]]));
    });
    scoreSection.appendChild(scoreGrid);
    root.appendChild(scoreSection);

    // 评分计算过程（默认收起，只用报告已有字段，不反推权重）
    root.appendChild(scoreDetailSection(report, scores));

    // 与上次报告对比（异步填充）
    var compareSection = document.createElement('section');
    compareSection.className = 'panel panel--compare';
    compareSection.id = 'rp-compare';
    compareSection.appendChild(panelTitle('与上次报告对比'));
    var compareBody = document.createElement('div');
    compareBody.id = 'compare-body';
    compareBody.appendChild(stateNode('正在读取历史报告…'));
    compareSection.appendChild(compareBody);
    root.appendChild(compareSection);

    // 亮点 / 不足 / 建议
    var listSection = document.createElement('section');
    listSection.className = 'panel';
    listSection.id = 'rp-summary';
    listSection.appendChild(panelTitle('总体评价'));

    var generalSuggestions = asList(report.suggestions);
    var listGrid = document.createElement('div');
    listGrid.className = 'list-grid';
    listGrid.appendChild(listPanel('亮点', asList(report.highlights)));
    listGrid.appendChild(listPanel('不足', asList(report.weaknesses)));
    listGrid.appendChild(listPanel('建议', generalSuggestions));
    listSection.appendChild(listGrid);
    root.appendChild(listSection);

    // 逐题证据
    var evidenceNode = evidenceSection(report.evidence, generalSuggestions, reportJobId, isHistory);
    if (evidenceNode) {
      evidenceNode.id = 'rp-evidence';
      root.appendChild(evidenceNode);
    }

    // 复练来源与前后对比：live 用内存会话；history 按新报告文件名构造只读上下文，不改写全局 state
    var practiceCtx = null;
    if (info.source === 'live' && state.practiceKind === 'growth') {
      practiceCtx = practiceContextFromState();
    } else if (info.source === 'history') {
      var linkedSession = findSessionByReport(info.file);
      if (linkedSession) {
        practiceCtx = practiceContextFromSession(linkedSession);
      }
    }
    if (practiceCtx) {
      var practiceSourceNode = practiceSourcePanel(practiceCtx);
      if (practiceSourceNode) {
        root.appendChild(practiceSourceNode);
      }
      var compareSectionNode = practiceCompareSection(report, practiceCtx);
      if (compareSectionNode) {
        compareSectionNode.id = 'rp-practice-diff'; // 演示模式「复练差异」目录锚点
        root.appendChild(compareSectionNode);
      }
    }

    // 对比数据异步填充，token 变化后旧结果自动丢弃
    fillComparison(token, report, scores, fileName);

    // 新报告渲染完成后同步演示模式、目录与复制/导出按钮状态
    refreshReportToolbar();
  }

  /* ===== 报告页：演示模式 / 复制文本摘要 / 导出 JSON（纯前端） ===== */
  var REPORT_DEMO_KEY = 'aiMockInterview.reportDemo.v1';
  var reportTocSpyBound = false;
  var reportTocFrame = 0;

  function reportDemoEnabled() {
    return document.body.classList.contains('report-demo');
  }

  /** 演示模式展开所有追问记录；退出时只关闭本次自动展开的，尊重用户手动状态 */
  function openReportDemoDetails() {
    var root = el('report-root');
    if (!root) {
      return;
    }
    Array.prototype.forEach.call(root.querySelectorAll('.followup-details'), function (node) {
      if (!node.hasAttribute('open')) {
        node.setAttribute('open', '');
        node.setAttribute('data-demo-opened', '1');
      }
    });
  }

  function closeReportDemoDetails() {
    var root = el('report-root');
    if (!root) {
      return;
    }
    Array.prototype.forEach.call(root.querySelectorAll('details[data-demo-opened="1"]'), function (node) {
      node.removeAttribute('open');
      node.removeAttribute('data-demo-opened');
    });
  }

  function setReportDemo(on, options) {
    var enabled = !!on;
    var opts = options || {};
    document.body.classList.toggle('report-demo', enabled);
    try {
      window.localStorage.setItem(REPORT_DEMO_KEY, enabled ? '1' : '0');
    } catch (e) {
      // 隐私模式下仅本次生效
    }
    var btn = el('btn-demo');
    if (btn) {
      btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      btn.textContent = enabled ? '退出演示' : '演示模式';
      btn.classList.toggle('is-active', enabled);
    }
    var toc = el('report-toc');
    if (toc) {
      toc.hidden = !enabled;
    }
    if (enabled) {
      openReportDemoDetails();
      bindReportTocSpy();
      updateReportTocActive();
    } else {
      closeReportDemoDetails();
    }
    if (!opts.silent) {
      showToast(enabled ? '已进入演示模式（Esc 或「退出演示」可返回完整报告）。' : '已退出演示模式。');
    }
  }

  function jumpReportSection(targetId) {
    var target = targetId ? document.getElementById(targetId) : null;
    if (!target) {
      showToast('当前报告没有该模块。');
      return;
    }
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  function bindReportTocSpy() {
    if (reportTocSpyBound) {
      return;
    }
    reportTocSpyBound = true;
    window.addEventListener('scroll', function () {
      if (!reportDemoEnabled() || reportTocFrame) {
        return;
      }
      reportTocFrame = window.requestAnimationFrame(function () {
        reportTocFrame = 0;
        updateReportTocActive();
      });
    }, { passive: true });
  }

  function updateReportTocActive() {
    var links = document.querySelectorAll('#report-toc .report-toc-link');
    if (!links.length) {
      return;
    }
    var currentId = '';
    var offset = 120;
    Array.prototype.forEach.call(links, function (link) {
      var targetId = asText(link.getAttribute('data-target'), '');
      var target = targetId ? document.getElementById(targetId) : null;
      if (!target) {
        return;
      }
      if (target.getBoundingClientRect().top - offset <= 0) {
        currentId = targetId;
      }
    });
    if (!currentId) {
      for (var i = 0; i < links.length; i += 1) {
        var tid = asText(links[i].getAttribute('data-target'), '');
        var node = tid ? document.getElementById(tid) : null;
        if (node && node.getBoundingClientRect().top >= 0) {
          currentId = tid;
          break;
        }
      }
    }
    Array.prototype.forEach.call(links, function (link) {
      var active = link.getAttribute('data-target') === currentId;
      link.classList.toggle('is-active', active);
      link.setAttribute('aria-current', active ? 'true' : 'false');
    });
  }

  /** 报告渲染完成后统一刷新：目录可用项、追问锚点、复制/导出按钮、演示模式 */
  function refreshReportToolbar() {
    var view = state.reportView;
    var copyBtn = el('btn-copy-summary');
    var exportBtn = el('btn-export-json');
    if (copyBtn) {
      copyBtn.disabled = !(view && view.report);
    }
    if (exportBtn) {
      exportBtn.disabled = !(view && view.report);
    }
    hideCopyFallback();

    var root = el('report-root');
    if (root) {
      var firstFollowUp = root.querySelector('.followup-details');
      if (firstFollowUp && !document.getElementById('rp-followups')) {
        firstFollowUp.id = 'rp-followups'; // 「追问记录」目录锚点：定位到第一处追问
      }
    }
    var toc = el('report-toc');
    if (toc) {
      Array.prototype.forEach.call(toc.querySelectorAll('.report-toc-item'), function (item) {
        var targetId = asText(item.getAttribute('data-target'), '');
        item.hidden = !(targetId && document.getElementById(targetId));
      });
    }
    var stored = '0';
    try {
      stored = window.localStorage.getItem(REPORT_DEMO_KEY) || '0';
    } catch (e) {
      stored = '0';
    }
    setReportDemo(stored === '1', { silent: true });
  }

  /** 报告时间：优先用报告文件名里的时间戳，其次当前时间 */
  function reportStampInfo(file) {
    var time = file ? parseReportTime(file) : null;
    if (!time || isNaN(time.getTime())) {
      time = new Date();
    }
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return {
      dateTime: time.getFullYear() + '-' + pad(time.getMonth() + 1) + '-' + pad(time.getDate()) +
        ' ' + pad(time.getHours()) + ':' + pad(time.getMinutes()),
      fileName: time.getFullYear() + pad(time.getMonth() + 1) + pad(time.getDate()) +
        '-' + pad(time.getHours()) + pad(time.getMinutes())
    };
  }

  function reportModeText(mode) {
    var m = asText(mode, '').trim().toLowerCase();
    if (m === 'real') return '真实大模型评分';
    if (m === 'demo') return '模拟评分（本地知识库关键词）';
    if (m === 'fallback') return '本地规则兜底评分（0~50 口径）';
    return '未标明评分来源';
  }

  /** 纯文本压缩：去 Markdown 记号与多余空白，供摘要使用 */
  function plainSummaryText(value, max) {
    var text = asText(value, '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[`*_>#]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) {
      return '';
    }
    return text.length > max ? text.slice(0, max) + '…' : text;
  }

  function reportScoreSummary(report) {
    var scores = (report && report.scores && typeof report.scores === 'object') ? report.scores : {};
    var lines = [];
    var values = [];
    DIMENSIONS.forEach(function (dim) {
      var value = scores[dim[0]];
      if (isScoreValue(value)) {
        values.push(Number(value));
        lines.push('- ' + dim[1] + '：' + Math.round(Number(value)) + ' / 100');
      } else {
        lines.push('- ' + dim[1] + '：未提供');
      }
    });
    var totalText = '未提供';
    if (values.length) {
      var avg = Math.round(values.reduce(function (sum, v) { return sum + v; }, 0) / values.length);
      totalText = avg + ' / 100（四维平均）';
    }
    return { totalText: totalText, dimsText: lines.join('\n') };
  }

  /** 复练差异摘要：只读会话里已有的对比字段，不重新计算差异 */
  function practiceDiffSummaryLines(reportView) {
    var view = reportView || state.reportView;
    if (!view || !view.report) {
      return [];
    }
    var info = view.meta || {};
    var file = asText(view.report.reportFile, info.file || '');
    var session = null;
    if (info.source === 'live' && state.practiceSession) {
      session = state.practiceSession;
    } else if (file) {
      session = findSessionByReport(file);
    }
    if (!session) {
      return [];
    }
    var point = asText(session.practicePoint, '') || asText(session.sourceWeakPoint, '');
    if (!point && !session.sourceReportId) {
      return [];
    }
    var lines = [];
    if (point) {
      lines.push('- 复练考点：' + point);
    }
    if (session.sourceReportId) {
      lines.push('- 原报告：' + session.sourceReportId);
    }
    if (session.newReportId) {
      lines.push('- 本次报告：' + session.newReportId);
    }
    if (session.answeredCount) {
      lines.push('- 本次复练已答：' + session.answeredCount + ' 题');
    }
    if (session.comparisonNote) {
      lines.push('- 对比口径：' + session.comparisonNote);
    }
    return lines;
  }

  /** 复制用纯文本摘要：只含报告展示字段，不含接口地址 / 调试信息 */
  function buildReportSummaryText() {
    var view = state.reportView;
    if (!view || !view.report) {
      return '';
    }
    var report = view.report;
    var info = view.meta || {};
    var jobId = asText(report.job, '').trim().toLowerCase();
    if (!jobId && info.source !== 'history') {
      jobId = asText(state.jobId, '').trim().toLowerCase();
    }
    var jobName = JOB_NAME_FALLBACK[jobId] || (!info.source || info.source === 'live' ? state.jobName : '') || jobId || '未记录';
    var file = asText(report.reportFile, info.source === 'history' ? asText(info.file, '') : '');
    var stamp = reportStampInfo(file);

    var lines = [];
    lines.push('AI 模拟面试 · 能力评估摘要');
    lines.push('');
    lines.push('岗位：' + jobName);
    lines.push('评分模式：' + reportModeText(report.mode));
    if (file) {
      lines.push('报告 ID：' + file);
      lines.push('面试时间：' + stamp.dateTime);
    }
    lines.push('数据来源：' + (info.source === 'history' ? '历史报告' : '本次面试'));
    if (info.source !== 'history' && endReasonLabel()) {
      lines.push('结束原因：' + endReasonLabel());
    }

    var scores = reportScoreSummary(report);
    lines.push('');
    lines.push('总分：' + scores.totalText);
    lines.push('四维评分：');
    lines.push(scores.dimsText);

    var highlights = asList(report.highlights);
    var weaknesses = asList(report.weaknesses);
    var suggestions = asList(report.suggestions);
    if (highlights.length || weaknesses.length || suggestions.length) {
      lines.push('');
      lines.push('核心结论：');
      if (highlights.length) {
        lines.push('亮点：' + highlights.map(function (t) { return plainSummaryText(t, 80); }).join('；'));
      }
      if (weaknesses.length) {
        lines.push('不足：' + weaknesses.map(function (t) { return plainSummaryText(t, 80); }).join('；'));
      }
      if (suggestions.length) {
        lines.push('建议：' + suggestions.map(function (t) { return plainSummaryText(t, 80); }).join('；'));
      }
    }

    var evidence = Array.isArray(report.evidence) ? report.evidence : [];
    if (evidence.length) {
      lines.push('');
      lines.push('逐题作答：');
      evidence.forEach(function (item, index) {
        var data = item && typeof item === 'object' ? item : {};
        lines.push((index + 1) + '. ' + asText(data.question, '（题干缺失）'));
        var verdict = verdictInfo(data.verdict);
        var metaParts = [];
        metaParts.push(verdict ? '结论：' + verdict.text : '结论：未提供');
        var status = asText(data.answerStatus, '').trim().toLowerCase();
        if (status === 'skipped') {
          metaParts.push('状态：已跳过');
        } else if (status === 'unanswered') {
          metaParts.push('状态：未作答');
        }
        if (isScoreValue(data.score)) {
          var scoreText = Math.round(Number(data.score));
          if (isScoreValue(data.maxScore)) {
            scoreText += ' / ' + Math.round(Number(data.maxScore));
          }
          metaParts.push('得分：' + scoreText);
        } else {
          metaParts.push('得分：未提供');
        }
        lines.push('   ' + metaParts.join('；'));
        var answerText = plainSummaryText(asText(data.mainAnswer, '') || data.quote, 90);
        if (answerText) {
          lines.push('   回答摘要：' + answerText);
        }
        var reasonText = plainSummaryText(data.reason, 110);
        if (reasonText) {
          lines.push('   主要依据：' + reasonText);
        }
        // 原文依据 / 缺失内容 / 知识条目：真实报告有值才输出，缺失整段省略
        var quoteText = plainSummaryText(meaningfulReportText(data.quote), 90);
        if (quoteText && normalizeKey(data.quote) !== normalizeKey(asText(data.mainAnswer, ''))) {
          lines.push('   原文依据：' + quoteText);
        }        var missingText = plainSummaryText(meaningfulReportText(data.weakPoint), 90);
        if (missingText) {
          lines.push('   缺失内容：' + missingText);
        }
        var knowledgeText = plainSummaryText(meaningfulReportText(data.knowledge), 80);
        if (knowledgeText) {
          lines.push('   知识条目：' + knowledgeText);
        }
        var rounds = Array.isArray(data.followUps) ? data.followUps : [];
        if (rounds.length) {
          lines.push('   追问轮次：共 ' + rounds.length + ' 轮');
        }
        rounds.forEach(function (round, i) {
          var q = plainSummaryText(round && round.q, 60);
          var a = plainSummaryText(round && round.a, 60);
          if (!q && !a) {
            return;
          }
          lines.push('   追问 ' + (i + 1) + '：' + (q || '（无追问问题）') + ' → ' + (a || '（未作答）'));
        });
      });
    }

    var diffLines = practiceDiffSummaryLines(view);
    if (diffLines.length) {
      lines.push('');
      lines.push('复练差异：');
      lines.push(diffLines.join('\n'));
    }

    lines.push('');
    lines.push('（本摘要由报告页生成，仅含页面展示字段，不含接口地址与调试信息）');
    return lines.join('\n');
  }

  function legacyCopyText(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    var ok = false;
    try {
      area.select();
      ok = document.execCommand && document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(area);
    return !!ok;
  }

  function showCopyFallback(text) {
    var box = el('copy-fallback');
    var area = el('copy-fallback-text');
    if (!box || !area) {
      return;
    }
    area.value = text;
    box.hidden = false;
    area.focus();
    try {
      area.select();
    } catch (e) {
      // 选择失败时仍保留文本，供用户手动选中
    }
  }

  function hideCopyFallback() {
    var box = el('copy-fallback');
    if (box) {
      box.hidden = true;
    }
  }

  async function copyReportSummary() {
    var text = buildReportSummaryText();
    if (!text) {
      showToast('当前没有可复制的报告内容，请先打开或生成报告。');
      return;
    }
    var copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (e) {
        copied = false;
      }
    }
    if (!copied) {
      copied = legacyCopyText(text);
    }
    if (copied) {
      hideCopyFallback();
      showToast('已复制文本摘要，可直接粘贴到文档或聊天窗口。');
      return;
    }
    showCopyFallback(text);
    showToast('浏览器不允许自动复制，已在下方生成可手动复制的文本。');
  }

  /* 导出过滤：敏感字段、调试字段、内部接口地址一律不写入文件 */
  var EXPORT_BLOCKED_KEY = /(token|authorization|cookie|password|passwd|secret|api[-_]?key|access[-_]?key|private[-_]?key|phone|mobile|idcard|id_card|身份证|手机号|debug|stack|trace|prompt|headers)/i;
  var EXPORT_BLOCKED_VALUE = /^(https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$))|^\/api\//i;

  function sanitizeReportValue(value, depth) {
    if (depth > 8) {
      return undefined; // 防止异常深层的循环结构
    }
    if (Array.isArray(value)) {
      var arr = [];
      value.forEach(function (item) {
        var next = sanitizeReportValue(item, depth + 1);
        if (next !== undefined) {
          arr.push(next);
        }
      });
      return arr;
    }
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        if (EXPORT_BLOCKED_KEY.test(key)) {
          return;
        }
        var next = sanitizeReportValue(value[key], depth + 1);
        if (next !== undefined) {
          out[key] = next;
        }
      });
      return out;
    }
    if (typeof value === 'string') {
      return EXPORT_BLOCKED_VALUE.test(value.trim()) ? '[内部地址已过滤]' : value;
    }
    return value;
  }

  /** 只统计“缺失”，不补造任何字段值 */
  function collectMissingReportFields(report) {
    var missing = [];
    if (!report || typeof report !== 'object') {
      return ['report'];
    }
    if (!report.scores || typeof report.scores !== 'object') {
      missing.push('scores');
    } else {
      DIMENSIONS.forEach(function (dim) {
        if (!isScoreValue(report.scores[dim[0]])) {
          missing.push('scores.' + dim[0]);
        }
      });
    }
    var evidence = Array.isArray(report.evidence) ? report.evidence : [];
    if (!evidence.length) {
      missing.push('evidence');
      return missing;
    }
    evidence.forEach(function (item, index) {
      var data = item && typeof item === 'object' ? item : {};
      if (!asText(data.question, '')) {
        missing.push('evidence[' + index + '].question');
      }
      if (!asText(data.verdict, '')) {
        missing.push('evidence[' + index + '].verdict');
      }
      if (!isScoreValue(data.score)) {
        missing.push('evidence[' + index + '].score');
      }
      if (!meaningfulReportText(data.quote)) {
        missing.push('evidence[' + index + '].quote');
      }
    });
    return missing;
  }

  function exportReportJson() {
    var view = state.reportView;
    if (!view || !view.report) {
      showToast('当前没有可导出的报告，请先打开或生成报告。');
      return;
    }
    var info = view.meta || {};
    var report = view.report;
    var jobId = asText(report.job, '').trim().toLowerCase();
    if (!jobId && info.source !== 'history') {
      jobId = asText(state.jobId, '').trim().toLowerCase();
    }
    var jobName = JOB_NAME_FALLBACK[jobId] || (!info.source || info.source === 'live' ? state.jobName : '') || jobId || '未记录';
    var mode = asText(report.mode, '').trim().toLowerCase() || 'unknown';
    var file = asText(report.reportFile, info.source === 'history' ? asText(info.file, '') : '');
    var stamp = reportStampInfo(file);
    var payload = {
      schema: 'ai-mock-interview/report-export@1',
      exportedAt: isoNow(),
      source: info.source === 'history' ? 'history' : 'live',
      job: jobId || '',
      jobName: jobName,
      mode: mode,
      endReason: (info.source === 'history' || !endReasonLabel())
        ? undefined
        : { value: state.endReason, label: endReasonLabel(), source: 'frontend' },
      reportFile: file,
      missingFields: collectMissingReportFields(report),
      report: sanitizeReportValue(report, 0) || {}
    };
    var name = 'report-' + (jobId || 'unknown') + '-' + mode + '-' + stamp.fileName + '.json';
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    showToast('已导出 JSON：' + name);
  }

  /** 岗位能力模型：两个岗位并列展示，按报告所属岗位高亮 */
  function capabilityModelSection(activeJobId) {
    var section = document.createElement('section');
    section.className = 'panel';
    section.appendChild(panelTitle('岗位能力模型'));

    var grid = document.createElement('div');
    grid.className = 'model-grid';

    Object.keys(JOB_MODELS).forEach(function (key) {
      var model = JOB_MODELS[key];
      var isCurrent = !!activeJobId && activeJobId === key;
      var card = document.createElement('div');
      card.className = 'model-card' + (isCurrent ? ' model-card--current' : '');

      var headRow = document.createElement('div');
      headRow.className = 'model-head';

      var name = document.createElement('h4');
      name.className = 'model-name';
      name.textContent = asText(model.name, '未命名岗位');
      headRow.appendChild(name);

      if (isCurrent) {
        var badge = document.createElement('span');
        badge.className = 'badge badge--current';
        badge.textContent = '当前岗位';
        headRow.appendChild(badge);
      }
      card.appendChild(headRow);

      var summary = document.createElement('p');
      summary.className = 'model-summary';
      summary.textContent = asText(model.summary, '');
      card.appendChild(summary);

      var ul = document.createElement('ul');
      ul.className = 'model-list';
      (Array.isArray(model.dimensions) ? model.dimensions : []).forEach(function (dim) {
        var li = document.createElement('li');
        var strong = document.createElement('strong');
        strong.textContent = asText(dim[0], '') + '：';
        li.appendChild(strong);
        li.appendChild(document.createTextNode(asText(dim[1], '')));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      grid.appendChild(card);
    });

    section.appendChild(grid);
    return section;
  }

  /** 与上一份历史报告对比四维分数；缺失字段显示“无记录”，口径不同不计算差值 */
  async function fillComparison(token, report, currentScores, currentFile, retryCount) {
    var body = el('compare-body');
    if (!body) {
      return;
    }
    if (!currentFile) {
      body.textContent = '';
      body.appendChild(stateNode('当前报告没有文件名，无法定位“上次报告”，暂不显示对比。'));
      return;
    }

    try {
      var detailsData = await apiFetch(ENDPOINTS.reportDetails);
      if (token !== reportRenderToken) {
        return;
      }
      var items = detailsData && Array.isArray(detailsData.reports)
        ? detailsData.reports.filter(function (item) {
          return item && typeof item.file === 'string' && item.file;
        })
        : [];
      // 时间优先取后端 createdAt，缺失时回退文件名内的时间戳
      var itemTimeOf = function (item) {
        if (item && item.createdAt) {
          var parsed = new Date(item.createdAt);
          if (isFinite(parsed.getTime())) {
            return parsed;
          }
        }
        return (item && parseReportTime(item.file)) || null;
      };
      items.sort(function (a, b) {
        var ta = itemTimeOf(a);
        var tb = itemTimeOf(b);
        return (tb ? tb.getTime() : 0) - (ta ? ta.getTime() : 0);
      });

      var currentItem = items.filter(function (item) { return item.file === currentFile; })[0] || null;
      var currentTime = itemTimeOf(currentItem) || parseReportTime(currentFile);

      var prevItem = null;
      for (var i = 0; i < items.length; i++) {
        if (items[i].file === currentFile) {
          continue;
        }
        var itemTime = itemTimeOf(items[i]);
        if (!currentTime || (itemTime && itemTime.getTime() < currentTime.getTime())) {
          prevItem = items[i];
          break;
        }
      }

      body.textContent = '';
      if (!prevItem) {
        body.appendChild(stateNode('暂无可对比的历史报告（这是目前最早的一份，或没有更早的报告）。'));
        return;
      }

      var prevScores = (prevItem.scores && typeof prevItem.scores === 'object') ? prevItem.scores : {};
      var prevFile = prevItem.file;
      var currentMode = asText(report.mode, 'unknown');
      var prevMode = asText(prevItem.mode, 'unknown');
      var currentJob = asText(report.job, '') || (currentItem ? asText(currentItem.job, '') : '');
      var prevJob = asText(prevItem.job, '');
      var sameJob = !(prevJob && currentJob) || prevJob === currentJob;

      var meta = document.createElement('div');
      meta.className = 'report-detail-compare-meta';
      var metaParts = ['对比报告：' + prevFile];
      var prevTime = prevItem.createdAt || (parseReportTime(prevFile)
        ? formatSessionTime(parseReportTime(prevFile).toISOString()) : '');
      metaParts.push(prevTime || '时间未记录');
      metaParts.push(prevJob ? growthJobLabel(prevJob) : '岗位未记录');
      meta.textContent = metaParts.join(' · ');
      body.appendChild(meta);

      if (!sameJob) {
        var jobNote = document.createElement('p');
        jobNote.className = 'report-detail-compare-note';
        jobNote.textContent = '岗位不同，仅供参考：仅显示两次原始分数，不计算差值。';
        body.appendChild(jobNote);
      }

      var hasPrevScores = Object.keys(prevScores).some(function (key) {
        return isScoreValue(prevScores[key]);
      });
      if (!hasPrevScores) {
        body.appendChild(stateNode('该历史报告缺少可比较的维度评分，无法计算差值（逐题分不能替代四维总分）。'));
        return;
      }

      var sameCaliber = currentMode === prevMode;
      var dimStates = {};
      var hasUnscoredCurrent = false;
      DIMENSIONS.forEach(function (dim) {
        var dimState = dimensionScoreState(report, currentScores, dim[0]);
        dimStates[dim[0]] = dimState;
        if (dimState !== 'scored') {
          hasUnscoredCurrent = true;
        }
      });

      var grid = document.createElement('div');
      grid.className = 'compare-grid report-detail-compare-grid';
      DIMENSIONS.forEach(function (dim) {
        grid.appendChild(compareItem(
          dim[1],
          currentScores[dim[0]],
          prevScores[dim[0]],
          {
            sameCaliber: sameCaliber,
            sameJob: sameJob,
            currentState: dimStates[dim[0]]
          }
        ));
      });
      body.appendChild(grid);

      var note = document.createElement('p');
      note.className = 'compare-note report-detail-compare-note';
      var noteParts = [];
      if (hasUnscoredCurrent) {
        noteParts.push('本次存在未评分维度（未计入评分或无有效分数），这些维度不计算差值。');
      }
      if (sameCaliber) {
        noteParts.push('评分口径：' + currentMode + '；差值 = 本次 − 上次（整场四维评价），仅代表两次整体评价的变化，不等同于逐题得分加权变化。');
      } else {
        noteParts.push('两次报告评分口径不同（本次 ' + currentMode + ' / 上次 ' + prevMode +
          '），仅显示原始分数，不计算差值。');
      }
      note.textContent = noteParts.join(' ');
      body.appendChild(note);
    } catch (err) {
      if (token !== reportRenderToken) {
        return;
      }
      body.textContent = '';
      var retry = function () {
        fillComparison(token, report, currentScores, currentFile, (retryCount || 0) + 1);
      };
      body.appendChild(errorNode(new Error('历史报告信息加载失败：' + ((err && err.message) || '未知错误')), retry));
    }
  }

  /** 有效分数：必须是 0~100 的有限数；null / 空串 / 非法文本都返回 false（不当 0 分） */
  function isScoreValue(value) {
    if (value === null || value === undefined) {
      return false;
    }
    if (typeof value === 'string' && !value.trim()) {
      return false;
    }
    var n = typeof value === 'number' ? value : Number(value);
    return isFinite(n) && n >= 0 && n <= 100;
  }

  /** 后端可选评分状态字段 → 'unscored' 未计分 / 'scored' 已计分 / '' 无法确认 */
  function explicitScoreState(value) {
    if (value === false) {
      return 'unscored';
    }
    if (value === true) {
      return 'scored';
    }
    var text = asText(value, '').trim().toLowerCase();
    if (!text) {
      return '';
    }
    if (text.indexOf('未计入') >= 0 || text.indexOf('未评分') >= 0 || text.indexOf('不计分') >= 0 ||
        text.indexOf('无有效评分') >= 0 || text.indexOf('未作答') >= 0 || text.indexOf('跳过') >= 0 ||
        /unscored|not[_\s-]?scored|skipped|unanswered|not[_\s-]?graded/.test(text)) {
      return 'unscored';
    }
    if (text.indexOf('已计入') >= 0 || text.indexOf('已评分') >= 0 ||
        /(^|[^a-z])scored|graded/.test(text)) {
      return 'scored';
    }
    return '';
  }

  /** 报告级 / 维度级显式状态：优先读后端字段，字段不存在时返回空串（不猜测） */
  function explicitScoreStateFor(report, dim) {
    var keys = ['scoreStatus', 'scoringStatus', 'gradeStatus', 'scoringState', 'scoreState', 'scored'];
    var i;
    for (i = 0; i < keys.length; i++) {
      var value = report ? report[keys[i]] : undefined;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (dim) {
          var dimState = explicitScoreState(value[dim]);
          if (dimState) {
            return dimState;
          }
        }
        continue;
      }
      var state = explicitScoreState(value);
      if (state) {
        return state;
      }
    }
    if (dim) {
      var maps = ['dimensionScoreStatus', 'dimensionStatus', 'scoreStates'];
      for (i = 0; i < maps.length; i++) {
        var map = report ? report[maps[i]] : undefined;
        if (map && typeof map === 'object' && !Array.isArray(map)) {
          var mapped = explicitScoreState(map[dim]);
          if (mapped) {
            return mapped;
          }
        }
      }
    }
    return '';
  }

  /** 主问题证据（追问不计入维度题数与评分状态判断） */
  function mainEvidenceOf(report) {
    return (Array.isArray(report && report.evidence) ? report.evidence : []).filter(function (item) {
      return item && typeof item === 'object';
    });
  }

  /**
   * 维度评分状态：
   * scored=有有效数字分 / unscored=明确未计入评分 / missing=无有效分数 / unknown=0 分但无法确认
   */
  function dimensionScoreState(report, scores, dim) {
    var raw = scores && typeof scores === 'object' ? scores[dim] : null;
    var hasValue = isScoreValue(raw);
    var explicit = explicitScoreStateFor(report, dim);
    if (explicit === 'unscored') {
      return 'unscored';
    }
    if (explicit === 'scored') {
      return hasValue ? 'scored' : 'unscored';
    }
    if (!hasValue) {
      return 'missing';
    }
    if (Math.round(Number(raw)) === 0) {
      var allEvidence = mainEvidenceOf(report);
      var dimEvidence = allEvidence.filter(function (item) {
        return asText(item.dimension, '').trim() === dim;
      });
      // 维度证据缺失时退回整场证据判断，避免把旧报告的“真实 0 分”误判为未评分
      var pool = dimEvidence.length ? dimEvidence : allEvidence;
      if (!pool.length) {
        return 'unknown';
      }
      var counted = pool.filter(function (item) {
        var key = scoreQuestionStatus(item).key;
        return key !== 'unanswered' && key !== 'skipped' && key !== 'missing';
      }).length;
      if (!counted) {
        return 'unscored';
      }
    }
    return 'scored';
  }

  /** 逐题评分状态：未作答/跳过/缺失/明确未计分时按“未评分”处理，不把缺失当 0 */
  function questionScoreState(item) {
    var key = scoreQuestionStatus(item).key;
    if (key === 'unanswered' || key === 'skipped' || key === 'missing') {
      return 'unscored';
    }
    var explicit = explicitScoreState(item && item.scoreStatus) ||
      explicitScoreState(item && item.scoringStatus) ||
      explicitScoreState(item && item.status);
    if (explicit === 'unscored') {
      return 'unscored';
    }
    var valid = item && typeof item.score === 'number' && isFinite(item.score) &&
      Math.floor(item.score) === item.score && item.score >= 0 && item.score <= 100;
    return valid ? 'scored' : 'missing';
  }

  /**
   * 单个维度对比卡片。
   * 差值只由“本次四维分 − 上次四维分”计算（均为有效数值时才计算），
   * 不复用题量、权重、评分状态等其他字段，缺失/未评分/口径不同一律不计算差值。
   */
  function compareItem(label, current, previous, options) {
    var opts = options || {};
    var currentState = opts.currentState || (isScoreValue(current) ? 'scored' : 'missing');
    var currentScored = currentState === 'scored' && isScoreValue(current);
    var prevScored = isScoreValue(previous);
    var currentValue = currentScored ? Math.round(Number(current)) : null;
    var prevValue = prevScored ? Math.round(Number(previous)) : null;

    var item = document.createElement('div');
    item.className = 'compare-item report-detail-compare-item';

    var name = document.createElement('span');
    name.className = 'compare-name';
    name.textContent = label;
    item.appendChild(name);

    // 本次 / 上次都用带“分”的完整文案，避免只出现一个没有标签的数字
    var values = document.createElement('span');
    values.className = 'compare-values' + (currentScored ? '' : ' report-detail-compare-values--unscored');
    values.textContent = '本次 ' + (currentScored ? currentValue + ' 分' : '未评分') +
      ' · 上次 ' + (prevScored ? prevValue + ' 分' : '无记录');
    item.appendChild(values);

    var delta = document.createElement('span');
    delta.className = 'delta';
    var deltaText;
    var deltaTitle;
    var deltaKind = 'none';
    if (!currentScored) {
      deltaText = '无法比较';
      deltaTitle = '本次该维度未评分或缺少有效分数，不计算差值';
    } else if (!prevScored) {
      deltaText = '无法比较';
      deltaTitle = '上次该维度缺少有效分数，不计算差值';
    } else if (opts.sameCaliber === false) {
      deltaText = '口径不同';
      deltaTitle = '两次报告评分口径不同，仅显示原始分数';
    } else if (opts.sameJob === false) {
      deltaText = '岗位不同';
      deltaTitle = '两次报告岗位不同，仅显示原始分数';
    } else {
      var diff = currentValue - prevValue;
      if (!isFinite(diff)) {
        deltaText = '无法比较';
        deltaTitle = '两侧分数无法解析，不计算差值';
      } else if (diff > 0) {
        deltaKind = 'up';
        deltaText = '差值 +' + diff;
        deltaTitle = '本次比上次高 ' + diff + ' 分';
      } else if (diff < 0) {
        deltaKind = 'down';
        deltaText = '差值 ' + diff;
        deltaTitle = '本次比上次低 ' + Math.abs(diff) + ' 分';
      } else {
        deltaKind = 'flat';
        deltaText = '差值 0（持平）';
        deltaTitle = '两次整场评价分数相同';
      }
    }

    delta.classList.add('delta--' + deltaKind);
    delta.textContent = deltaText;
    if (deltaTitle) {
      delta.title = deltaTitle;
    }
    item.appendChild(delta);

    return item;
  }

  /** 四维分数卡片：只有后端返回有效数字分才显示数字；未评分用中性样式与虚线进度条 */
  function scoreCard(label, state, value) {
    var card = document.createElement('div');
    card.className = 'score-card report-detail-score-card';

    var name = document.createElement('div');
    name.className = 'score-name';
    name.textContent = label;

    var val = document.createElement('div');
    val.className = 'score-value report-detail-score-value';

    var track = document.createElement('div');
    track.className = 'bar-track';

    card.appendChild(name);
    card.appendChild(val);
    card.appendChild(track);

    if (state !== 'scored') {
      card.classList.add('report-detail-score-card--unscored');
      val.textContent = '未评分';
      track.classList.add('report-detail-bar-track--empty');
      var note = document.createElement('p');
      note.className = 'report-detail-score-note';
      note.textContent = state === 'unscored'
        ? '本次未计入评分'
        : (state === 'unknown' ? '无法确认评分，不按 0 分处理' : '无有效评分记录');
      card.appendChild(note);
      return card;
    }

    val.textContent = String(value);
    var unit = document.createElement('span');
    unit.className = 'score-unit';
    unit.textContent = '分';
    val.appendChild(unit);

    if (Math.round(Number(value)) === 0) {
      card.classList.add('report-detail-score-card--zero');
    }

    var fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = value + '%';
    track.appendChild(fill);

    return card;
  }

  /** 单题是否作答：优先 answerStatus，其次 verdict，再退回原话/主回答与理由文案 */
  function scoreEvidenceState(item) {
    var answerStatus = asText(item && (item.answerStatus || item.answer_status), '').trim().toLowerCase();
    if (answerStatus === 'skipped' || answerStatus === 'unanswered') {
      return 'unanswered';
    }
    var v = asText(item.verdict, '').trim().toLowerCase();
    if (v === 'unanswered') {
      return 'unanswered';
    }
    var quote = asText(item.quote, '').trim();
    var main = asText(item.mainAnswer, '').trim();
    var reason = asText(item.reason, '').trim();
    if (!quote && !main && reason.indexOf('回答为空') >= 0) {
      return 'unanswered';
    }
    if (v === 'pass' || v === 'partial' || v === 'fail') {
      return 'answered';
    }
    return (quote || main) ? 'answered' : 'unknown';
  }

  /**
   * 评分计算过程：只用报告已有字段。
   * 报告没有逐题分数/权重/维度归属时不反推，只展示 verdict、理由、命中知识与来源。
   */
  /**
   * 评分计算过程：只展示报告实际保存的逐题分数和维度，不反推权重或总分贡献。
   * 维度统计只计算主问题 evidence；followUps 仅统计轮数，不参与维度题数和均分。
   */
  function scoreDetailSection(report, scores) {
    var details = document.createElement('details');
    details.className = 'panel score-detail';

    var summary = document.createElement('summary');
    summary.className = 'score-detail-summary';
    summary.textContent = '查看评分明细';
    details.appendChild(summary);

    var body = document.createElement('div');
    body.className = 'score-detail-body';

    var mode = asText(report.mode, 'unknown');
    // 真实模型/演示模式按 100 分展示；本地 fallback 明确采用 50 分参考口径。
    // 未标注模式的旧报告不猜测满分。
    var questionScoreMax = mode === 'fallback' ? 50 : ((mode === 'real' || mode === 'demo') ? 100 : null);
    var sourceLine;
    if (mode === 'real') {
      sourceLine = '本次四维总分为大模型对整场面试的整体评价（mode = real）';
    } else if (mode === 'demo') {
      sourceLine = '本次四维总分由本地知识库关键词规则计算（mode = demo）';
    } else if (mode === 'fallback') {
      sourceLine = '本次四维总分由本地规则兜底计算（mode = fallback，0~50 分口径）';
    } else {
      sourceLine = '评分来源未标注（mode = unknown）';
    }

    var evidence = (Array.isArray(report.evidence) ? report.evidence : [])
      .filter(function (item) { return item && typeof item === 'object'; });
    var scoredEvidence = evidence.filter(function (item) {
      return typeof item.score === 'number' && isFinite(item.score) &&
        Math.floor(item.score) === item.score && item.score >= 0 && item.score <= 100;
    });
    var dimensionEvidence = scoredEvidence.filter(function (item) {
      return ['technical', 'depth', 'logic', 'match'].indexOf(asText(item.dimension, '').trim()) >= 0;
    });
    var dimensionsAvailable = dimensionEvidence.length > 0;

    var mainAnswered = 0;
    var mainUnanswered = 0;
    var mainUnknown = 0;
    var followTotal = 0;
    var followAnswered = 0;
    var followUnanswered = 0;
    var modelCount = 0;
    var localCount = 0;
    var sourceUnknown = 0;

    evidence.forEach(function (item) {
      var state = scoreEvidenceState(item);
      if (state === 'unanswered') {
        mainUnanswered += 1;
      } else if (state === 'answered') {
        mainAnswered += 1;
      } else {
        mainUnknown += 1;
      }

      // 追问只统计轮数和作答情况，不纳入逐题分数及维度均分。
      var rounds = Array.isArray(item.followUps)
        ? item.followUps.filter(function (round) { return round && typeof round === 'object'; })
        : [];
      followTotal += rounds.length;
      rounds.forEach(function (round) {
        if (asText(round.verdict, '').trim().toLowerCase() === 'unanswered') {
          followUnanswered += 1;
        } else {
          followAnswered += 1;
        }
      });

      var scoreSrc = asText(item.scoreSource, '').trim().toLowerCase();
      if (scoreSrc === 'model') {
        modelCount += 1;
      } else if (scoreSrc === 'rule') {
        localCount += 1;
      } else {
        sourceUnknown += 1;
      }
    });

    var note = document.createElement('p');
    note.className = 'score-detail-note';
    note.textContent = sourceLine +
      '。下方展示每道题的得分、满分、主归属维度、扣分原因和命中知识；逐题分数仅用于本题展示和维度内统计，不参与四维总分合成，也不计算单题对总分的贡献。';
    body.appendChild(note);

    var stats = document.createElement('ul');
    stats.className = 'score-detail-stats';
    [
      '主问题证据：' + evidence.length + ' 题（已作答 ' + mainAnswered + '，未作答 ' + mainUnanswered +
        '，未标注 ' + mainUnknown + '）',
      '追问证据：' + followTotal + ' 轮（已作答 ' + followAnswered + '，未作答 ' + followUnanswered +
        '；不计入维度题数与均分）',
      '逐题分数来源：大模型 ' + modelCount + ' 题 · 规则兜底 ' + localCount + ' 题' +
        (sourceUnknown ? ' · 未标注/旧报告 ' + sourceUnknown + ' 题' : '')
    ].forEach(function (text) {
      var li = document.createElement('li');
      li.textContent = text;
      stats.appendChild(li);
    });
    body.appendChild(stats);

    DIMENSIONS.forEach(function (dim) {
      var block = document.createElement('div');
      block.className = 'score-dim';

      var head = document.createElement('div');
      head.className = 'score-dim-head';
      var name = document.createElement('strong');
      name.textContent = dim[1];
      head.appendChild(name);
      var value = document.createElement('span');
      value.className = 'score-dim-value';
      var dimState = dimensionScoreState(report, scores, dim[0]);
      if (dimState === 'scored') {
        value.textContent = Math.round(Number(scores[dim[0]])) + ' 分（整场总分）';
      } else {
        value.classList.add('report-detail-dim-value--unscored');
        value.textContent = dimState === 'unscored' ? '未评分（本次未计入评分）'
          : (dimState === 'unknown' ? '未评分（无法确认，不按 0 分展示）' : '未评分（无有效分数）');
      }
      head.appendChild(value);
      block.appendChild(head);

      var matched = dimensionEvidence.filter(function (item) {
        return item.dimension === dim[0];
      });
      var meta = document.createElement('p');
      meta.className = 'score-dim-meta';
      if (matched.length) {
        var dimensionAnswered = 0;
        var dimensionUnanswered = 0;
        var dimensionSkipped = 0;
        var dimensionSkippedKnown = 0;
        var dimensionFollowUps = 0;
        var dimensionScores = [];
        matched.forEach(function (item) {
          var itemState = scoreEvidenceState(item);
          if (itemState === 'unanswered') {
            dimensionUnanswered += 1;
          } else {
            dimensionAnswered += 1;
          }
          var skipStatus = scoreQuestionStatus(item);
          if (skipStatus.key === 'skipped') {
            dimensionSkipped += 1;
            dimensionSkippedKnown += 1;
          }
          if (Array.isArray(item.followUps)) {
            dimensionFollowUps += item.followUps.filter(function (round) {
              return round && typeof round === 'object';
            }).length;
          }
          if (questionScoreState(item) === 'scored') {
            dimensionScores.push(item.score);
          }
        });
        var total = dimensionScores.reduce(function (sum, value) { return sum + value; }, 0);
        var average = dimensionScores.length
          ? Math.round((total / dimensionScores.length) * 10) / 10
          : null;
        var statText = '主问题 ' + matched.length + ' 题 · 已答 ' + dimensionAnswered +
          ' · 未答 ' + dimensionUnanswered + ' · 跳过 ' +
          (dimensionSkippedKnown ? String(dimensionSkipped) : '未记录') +
          ' · 追问 ' + dimensionFollowUps + ' 轮';
        if (average !== null) {
          statText += ' · 逐题平均分 ' + average + ' 分 · 最高 ' + Math.max.apply(null, dimensionScores) +
            ' 分 · 最低 ' + Math.min.apply(null, dimensionScores) + ' 分';
        } else {
          statText += ' · 逐题平均分/最高/最低：无记录';
        }
        meta.textContent = statText + '（仅统计 score 合法且 dimension=' + dim[0] + ' 的 evidence）';
      } else {
        meta.textContent = dimensionsAvailable
          ? '主问题 0 题 · 已答 0 · 未答 0 · 跳过未记录 · 追问 0 轮 · 暂无该维度的有效逐题分数'
          : '当前报告没有可用的逐题 score / dimension 字段，旧报告或未评估题目不做推算。';
      }
      block.appendChild(meta);
      var sourceHint = document.createElement('p');
      sourceHint.className = 'score-dim-source';
      sourceHint.textContent = '维度总分与数据来源：' + sourceLine +
        '；逐题分数不参与总分合成（报告未保存权重与公式）。';
      block.appendChild(sourceHint);
      body.appendChild(block);
    });

    if (!evidence.length) {
      var empty = document.createElement('p');
      empty.className = 'score-detail-note';
      empty.textContent = '当前报告缺少逐题证据，暂无法展示逐题评分明细。';
      body.appendChild(empty);
      details.appendChild(body);
      return details;
    }

    var listTitle = document.createElement('h4');
    listTitle.className = 'score-q-title';
    listTitle.textContent = '逐题评分明细（仅主问题；追问不计入维度统计）';
    body.appendChild(listTitle);

    var list = document.createElement('div');
    list.className = 'score-q-list';

    evidence.forEach(function (item, index) {
      var state = scoreEvidenceState(item);
      var verdict = verdictInfo(item.verdict);
      var rounds = Array.isArray(item.followUps)
        ? item.followUps.filter(function (round) { return round && typeof round === 'object'; })
        : [];
      var unansweredRounds = rounds.filter(function (round) {
        return asText(round.verdict, '').trim().toLowerCase() === 'unanswered';
      }).length;

      var card = document.createElement('div');
      card.className = 'score-q-item';

      var headRow = document.createElement('div');
      headRow.className = 'score-q-head';

      var title = document.createElement('span');
      title.className = 'score-q-name';
      title.textContent = '题目 ' + (index + 1) + '：' + asText(item.question, '（题干缺失）');
      headRow.appendChild(title);

      if (verdict) {
        var badge = document.createElement('span');
        badge.className = 'evidence-verdict evidence-verdict--' + verdict.key;
        badge.textContent = verdict.text;
        headRow.appendChild(badge);
      } else if (state === 'answered') {
        var answeredBadge = document.createElement('span');
        answeredBadge.className = 'evidence-verdict evidence-verdict--partial';
        answeredBadge.textContent = '已作答（未标注结论）';
        headRow.appendChild(answeredBadge);
      } else if (state === 'unanswered') {
        var missingBadge = document.createElement('span');
        missingBadge.className = 'evidence-verdict evidence-verdict--unanswered';
        missingBadge.textContent = '未作答';
        headRow.appendChild(missingBadge);
      }
      card.appendChild(headRow);

      var questionState = questionScoreState(item);
      var scoreValid = questionState === 'scored';
      var scoreSrc = asText(item.scoreSource, '').trim().toLowerCase();
      var scoreSrcText = scoreSrc === 'model' ? '大模型' : (scoreSrc === 'rule' ? '规则参考' : '未标注/旧报告');
      var dimensionNames = {
        technical: '技术正确性',
        depth: '知识深度',
        logic: '表达逻辑',
        match: '岗位匹配度'
      };
      var dimensionName = dimensionNames[asText(item.dimension, '').trim()] || '未记录';

      var statusInfo = scoreQuestionStatus(item);
      var tags = document.createElement('div');
      tags.className = 'report-detail-tags';
      var dimTag = document.createElement('span');
      dimTag.className = 'report-detail-tag report-detail-tag--dim';
      dimTag.textContent = '维度：' + dimensionName;
      tags.appendChild(dimTag);
      var statusTag = document.createElement('span');
      statusTag.className = 'report-detail-tag report-detail-tag--status report-detail-tag--' + statusInfo.key;
      statusTag.textContent = '状态：' + statusInfo.text;
      tags.appendChild(statusTag);
      var scoreTag = document.createElement('span');
      scoreTag.className = 'report-detail-tag report-detail-tag--score';
      if (questionState === 'scored') {
        scoreTag.textContent = '得分：' + item.score + ' 分';
      } else if (questionState === 'unscored') {
        scoreTag.classList.add('report-detail-tag--unscored');
        scoreTag.textContent = '得分：未评分（不计分）';
      } else {
        scoreTag.classList.add('report-detail-tag--unscored');
        scoreTag.textContent = '得分：无有效分数';
      }
      tags.appendChild(scoreTag);
      card.appendChild(tags);

      var meta = document.createElement('p');
      meta.className = 'score-q-meta';
      meta.textContent = '逐题得分：' + (questionState === 'scored'
          ? (questionScoreMax ? item.score + ' / ' + questionScoreMax + ' 分' : item.score + ' 分（满分口径未标注）')
          : (questionState === 'unscored' ? '未评分（本题未计入评分，不按 0 分处理）' : '暂无有效分数')) +
        ' · 主归属维度：' + dimensionName +
        ' · 分数来源：' + scoreSrcText +
        ' · 命中知识：' + asText(item.knowledge, '（未记录）') +
        (rounds.length ? ' · 追问 ' + rounds.length + ' 轮（未作答 ' + unansweredRounds + '）' : '');
      card.appendChild(meta);

      var reason = document.createElement('div');
      reason.className = 'score-q-reason';
      reason.appendChild(document.createTextNode(
        state === 'unanswered' ? '未作答说明：' : '得分依据 / 扣分理由：'));
      appendMarkdown(reason, asText(item.reason, '（报告未提供理由）'));
      card.appendChild(reason);

      var extra = document.createElement('p');
      extra.className = 'score-q-extra';
      var weightParts = [];
      if (isScoreValue(item.weight)) {
        weightParts.push('题目在维度内权重 ' + item.weight + '%');
      }
      if (isScoreValue(item.dimensionWeight)) {
        weightParts.push('维度权重 ' + item.dimensionWeight + '%');
      }
      if (typeof item.dimensionContribution === 'number' && isFinite(item.dimensionContribution)) {
        weightParts.push('折算到维度贡献 ' + item.dimensionContribution + ' 分');
      }
      if (typeof item.totalContribution === 'number' && isFinite(item.totalContribution)) {
        weightParts.push('折算到总分贡献 ' + item.totalContribution + ' 分');
      }
      if (weightParts.length) {
        extra.textContent = '报告提供的权重/折算：' + weightParts.join(' · ') +
          '；未提供的字段不推算。';
      } else if (scoreValid && dimensionNames[asText(item.dimension, '').trim()]) {
        extra.textContent = '本题分数仅用于逐题展示及所属维度的题数/均分统计；报告未保存题目权重、维度权重和总分合成公式，因此不计算本题对四维总分的贡献。';
      } else if (questionState === 'unscored') {
        extra.textContent = '本题未计入评分（未作答、跳过或报告注明未评分），不按 0 分处理，也不推算维度/总分贡献。';
      } else {
        extra.textContent = '该题缺少有效的逐题分数或维度字段（常见于旧报告、未评估题目），不推算、不补造。';
      }
      card.appendChild(extra);

      list.appendChild(card);
    });

    body.appendChild(list);
    details.appendChild(body);
    return details;
  }

  /** 逐题状态：已回答 / 未回答 / 跳过 / 题目缺失 / 无法解析（无字段时不伪造） */
  function scoreQuestionStatus(item) {
    if (!asText(item.question, '')) {
      return { key: 'missing', text: '题目缺失' };
    }
    // 后端 evidence.answerStatus 是显式状态，优先于任何文本推断
    var answerStatus = asText(item.answerStatus || item.answer_status, '').trim().toLowerCase();
    if (answerStatus === 'skipped') {
      return { key: 'skipped', text: '主动跳过' };
    }
    if (answerStatus === 'unanswered') {
      return { key: 'unanswered', text: '未回答' };
    }
    if (answerStatus === 'answered') {
      return { key: 'answered', text: '已回答' };
    }
    var verdict = asText(item.verdict, '').trim().toLowerCase();
    var statusField = asText(item.status, '').trim().toLowerCase();
    if (statusField === 'skipped' || statusField === 'skip' || item.skipped === true || verdict === 'skipped') {
      return { key: 'skipped', text: '跳过' };
    }
    if (verdict === 'unanswered' || scoreEvidenceState(item) === 'unanswered') {
      return { key: 'unanswered', text: '未回答' };
    }
    // 结论为答错但原话/主回答都为空：按未作答处理，避免把“没答”当 0 分
    if (verdict === 'fail' && !asText(item.quote, '').trim() && !asText(item.mainAnswer, '').trim()) {
      return { key: 'unanswered', text: '未回答' };
    }
    if (verdict === 'pass' || verdict === 'partial' || verdict === 'fail' || verdict === 'ok' ||
        scoreEvidenceState(item) === 'answered') {
      return { key: 'answered', text: '已回答' };
    }
    return { key: 'unparsed', text: '无法解析' };
  }

  function listPanel(title, items) {
    var panel = document.createElement('div');

    var h = document.createElement('h4');
    h.className = 'list-title';
    h.textContent = title;
    panel.appendChild(h);

    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'list-empty';
      empty.textContent = '暂无内容';
      panel.appendChild(empty);
      return panel;
    }

    var ul = document.createElement('ul');
    ul.className = 'list';
    items.forEach(function (text) {
      var li = document.createElement('li');
      appendMarkdown(li, text);
      ul.appendChild(li);
    });
    panel.appendChild(ul);
    return panel;
  }

  /** 薄弱点归一化：空值或“无”不标红，改为中性提示 */
  function weakPointInfo(value) {
    var text = asText(value, '').trim();
    var noneValues = ['', '无', '暂无', '（无）', '无命中', 'null', 'undefined', '—', '-'];
    if (noneValues.indexOf(text) >= 0) {
      return { text: '未发现明显薄弱点', ok: true, point: '' };
    }
    // 后端补齐的证据不做薄弱点评估，照实说明，也不标红
    var unknownValues = ['未评估', '（待回填）', '待评估'];
    if (unknownValues.indexOf(text) >= 0) {
      return { text: '本条未做薄弱点评估', ok: true, point: '' };
    }
    return { text: text, ok: false, point: text };
  }

  /** 单题结论徽标：pass 答对 / partial 部分正确 / fail 答错 / unanswered 未作答；无结论（旧报告、本地补齐）不显示 */
  function verdictInfo(value) {
    var v = asText(value, '').trim().toLowerCase();
    if (v === 'pass') return { key: 'pass', text: '回答正确', pass: true };
    if (v === 'partial') return { key: 'partial', text: '部分正确', pass: false };
    if (v === 'fail') return { key: 'fail', text: '答错 / 未答', pass: false };
    if (v === 'unanswered') return { key: 'unanswered', text: '未作答', pass: false };
    return null;
  }

  /**
   * 优秀回答范例（参考要点）：默认折叠，仅报告页使用。
   * 全文用 textContent 渲染，不拼 HTML；非字符串/空字符串时返回 null，整块不渲染。
   */
  function referenceAnswerBlock(value) {
    if (typeof value !== 'string' || !value.trim()) {
      return null;
    }
    var text = value.trim();

    var details = document.createElement('details');
    details.className = 'reference-answer';

    var summary = document.createElement('summary');
    summary.className = 'reference-summary';
    summary.textContent = '查看优秀回答范例（参考要点）';
    details.appendChild(summary);

    var body = document.createElement('div');
    body.className = 'reference-body';

    // 含代码块 / 列表 / 标题等块级 Markdown 时整体交给统一渲染器；
    // 否则保留原有的“按换行分段、单行按分号拆条目”排版。
    var richBlocks = markdownBlocks(text);
    var structured = richBlocks.length > 1 ||
      (richBlocks.length === 1 && richBlocks[0].type !== 'paragraph');
    if (structured) {
      body.appendChild(renderMarkdown(text, 'reference-text'));
    } else {
      // 优先按换行分段；只有一行且较长时，再按分号拆成条目
      var lines = text.split(/\r?\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (lines.length === 1) {
        var parts = lines[0].split(/[；;]/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (parts.length > 1 && text.length > 60) {
          lines = parts;
        }
      }

      if (lines.length > 1) {
        var ol = document.createElement('ol');
        ol.className = 'reference-list';
        lines.forEach(function (line) {
          var li = document.createElement('li');
          appendMarkdown(li, line);
          ol.appendChild(li);
        });
        body.appendChild(ol);
      } else {
        body.appendChild(renderMarkdown(lines[0] || text, 'reference-text'));
      }
    }

    var tip = document.createElement('p');
    tip.className = 'reference-tip';
    tip.textContent = '仅供复盘学习，不计入本次评分';
    body.appendChild(tip);

    details.appendChild(body);
    return details;
  }

  /**
   * 追问分析折叠块：每题证据卡下方，默认收起，点开显示每轮「追问 / 我的回答 / 复盘提示 / 参考回答要点」。
   * 未作答由程序确定性判定（灰色徽标）；作答轮次的判定/点评/要点均为 AI 生成，明确标注来源与局限。
   * 后端没返回 followUps（无追问 / 老报告）时返回 null，不渲染，行为与原来一致。
   */
  function followUpBlock(followUps) {
    var rounds = Array.isArray(followUps)
      ? followUps.filter(function (r) { return r && typeof r === 'object'; })
      : [];
    if (!rounds.length) {
      return null;
    }

    var details = document.createElement('details');
    details.className = 'followup-details';

    // 整题追问全未作答时如实标注，避免"已计入评分"的误导
    var allUnanswered = rounds.every(function (r) {
      return asText(r.verdict, '').trim().toLowerCase() === 'unanswered';
    });

    var summary = document.createElement('summary');
    summary.className = 'followup-summary';
    summary.textContent = '查看追问分析（本题 ' + rounds.length + ' 轮 · ' + (allUnanswered ? '未作答' : '已计入评分') + '）';
    details.appendChild(summary);

    var body = document.createElement('div');
    body.className = 'followup-body';

    // 口径说明：全未作答时不计入评分；否则说明已计入，判定/点评/参考要点均为 AI 生成、仅供参考
    var note = document.createElement('p');
    note.className = 'followup-note';
    note.textContent = allUnanswered
      ? '本题追问未作答，未计入评分。'
      : '本轮追问已计入本次评分；下方判定与点评由 AI 生成，仅供学习参考、可能有误。';
    body.appendChild(note);

    rounds.forEach(function (round, i) {
      var item = document.createElement('div');
      item.className = 'followup-round';

      var head = document.createElement('div');
      head.className = 'followup-round-head';
      head.textContent = '第 ' + (i + 1) + ' 轮追问';
      var v = asText(round.verdict, '').trim().toLowerCase();
      // 未作答由程序确定性判定，显示灰色徽章；作答轮次显示 AI 判定徽章并标注来源
      var verdict = verdictInfo(round.verdict);
      if (verdict) {
        var badge = document.createElement('span');
        badge.className = 'evidence-verdict evidence-verdict--' + verdict.key + ' followup-verdict';
        badge.textContent = verdict.text;
        head.appendChild(badge);
        var vHint = document.createElement('span');
        vHint.className = 'followup-ref-hint';
        vHint.textContent = v === 'unanswered' ? '（程序判定）' : '（AI 判定）';
        head.appendChild(vHint);
      }
      item.appendChild(head);

      var qRow = document.createElement('div');
      qRow.className = 'followup-line followup-line--q';
      qRow.appendChild(strongLabel('面试官：'));
      appendMarkdown(qRow, asText(round.q, ''));
      if (asText(round.q, '')) {
        item.appendChild(qRow);
      }

      var answerText = asText(round.a, '');
      if (answerText) {
        var aRow = document.createElement('div');
        aRow.className = 'followup-line followup-line--a';
        aRow.appendChild(strongLabel('你的回答：'));
        appendMarkdown(aRow, answerText);
        item.appendChild(aRow);
      }

      var commentText = asText(round.comment, '');
      if (commentText) {
        var cRow = document.createElement('div');
        cRow.className = 'followup-line followup-line--c';
        cRow.appendChild(strongLabel('评价说明：'));
        appendMarkdown(cRow, commentText);
        if (v !== 'unanswered') {
          // 未作答的点评是程序写死的"本题未作答"，不是 AI 生成，无需标注
          var cHint = document.createElement('span');
          cHint.className = 'followup-ref-hint';
          cHint.textContent = '（AI 生成，仅供复盘，可能有误）';
          cRow.appendChild(cHint);
        }
        item.appendChild(cRow);
      }

      // 参考回答要点：所有轮次都显示（含未作答），标注 AI 生成、非标准答案；为空则不渲染
      var correct = asText(round.correct, '').trim();
      if (correct) {
        var rRow = document.createElement('div');
        rRow.className = 'followup-line followup-line--r';
        rRow.appendChild(strongLabel('正确性说明 / 参考答案：'));
        appendMarkdown(rRow, correct);
        var rHint = document.createElement('span');
        rHint.className = 'followup-ref-hint';
        rHint.textContent = '（AI 生成，供学习参考，非标准答案）';
        rRow.appendChild(rHint);
        item.appendChild(rRow);
      }

      body.appendChild(item);
    });

    details.appendChild(body);
    return details;
  }

  function strongLabel(text) {
    var strong = document.createElement('strong');
    strong.textContent = text;
    return strong;
  }

  /** 报告 evidence 的稳定题目 ID：只有后端明确提供时才用，前端不生成 */
  function evidenceStableId(item) {
    return asText(item && (item.questionId || item.question_id || item.id || item.code), '').trim();
  }

  /** 题干二元组相似度（0~1），用于模糊匹配时给出可解释的置信度 */
  function questionSimilarity(a, b) {
    if (!a || !b) {
      return 0;
    }
    var setA = Object.create(null);
    var setB = Object.create(null);
    var i;
    for (i = 0; i < a.length - 1; i++) {
      setA[a.substr(i, 2)] = true;
    }
    for (i = 0; i < b.length - 1; i++) {
      setB[b.substr(i, 2)] = true;
    }
    var keysA = Object.keys(setA);
    var keysB = Object.keys(setB);
    if (!keysA.length || !keysB.length) {
      return 0;
    }
    var shared = keysA.filter(function (key) { return setB[key]; }).length;
    return shared / Math.max(keysA.length, keysB.length);
  }

  /**
   * 两段题干是否可视为同一题内容。
   * 归一化后完全相等 → 一致；短题包含关系且长度接近、或相似度达到模糊阈值 → 视为一致；
   * 文本缺失时不做冲突判定（返回 true，交由“待确认”标记处理）。
   */
  function questionTextConsistent(a, b) {
    var na = normalizeMatchText(a);
    var nb = normalizeMatchText(b);
    if (!na || !nb) {
      return true;
    }
    if (na === nb) {
      return true;
    }
    var shortSide = Math.min(na.length, nb.length);
    var longSide = Math.max(na.length, nb.length) || 1;
    if (shortSide >= 8 && (na.indexOf(nb) >= 0 || nb.indexOf(na) >= 0) && shortSide / longSide >= 0.6) {
      return true;
    }
    return questionSimilarity(na, nb) >= 0.8;
  }

  /**
   * 在一组 evidence 中查找目标题目。
   * 返回 { state: 'exact'|'conflict'|'fuzzy'|'none', item, by }：
   * 优先级：稳定 ID → 归一化题干完全相等 → 包含关系 / 高相似度（标记 fuzzy）。
   * questionId 命中但题干明显不一致时返回 conflict，调用方不得据此计算差值。
   */
  function findEvidenceForQuestion(evidence, questionText, stableId) {
    var list = Array.isArray(evidence) ? evidence.filter(function (item) {
      return item && typeof item === 'object';
    }) : [];
    var targetId = asText(stableId, '').trim();
    if (targetId) {
      var byId = list.filter(function (item) { return evidenceStableId(item) === targetId; })[0];
      if (byId) {
        if (!questionTextConsistent(byId.question, questionText)) {
          return { state: 'conflict', item: byId, by: 'id' };
        }
        return { state: 'exact', item: byId, by: 'id' };
      }
    }
    var target = normalizeMatchText(questionText);
    if (!target) {
      return { state: 'none', item: null, by: '' };
    }
    var exact = list.filter(function (item) {
      return normalizeMatchText(item.question) === target;
    })[0];
    if (exact) {
      return { state: 'exact', item: exact, by: 'text' };
    }

    var fuzzy = null;
    list.forEach(function (item) {
      var q = normalizeMatchText(item.question);
      if (!q) {
        return;
      }
      var shortSide = Math.min(q.length, target.length);
      var longSide = Math.max(q.length, target.length) || 1;
      var contains = shortSide >= 5 && (q.indexOf(target) >= 0 || target.indexOf(q) >= 0);
      var ratio = contains ? shortSide / longSide : 0;
      var similarity = questionSimilarity(q, target);
      var confidence = Math.max(ratio, similarity);
      if (confidence >= 0.8 && (!fuzzy || confidence > fuzzy.score)) {
        fuzzy = { state: 'fuzzy', item: item, by: contains ? 'contains' : 'similarity', score: confidence };
      }
    });
    if (fuzzy) {
      return fuzzy;
    }
    return { state: 'none', item: null, by: '' };
  }

  /** 新报告 evidence 与本次复练题目匹配：优先稳定 ID，其次归一化题干，最后模糊匹配 */
  function matchPracticeEvidence(evidence, targetTexts, targetIds) {
    var list = Array.isArray(evidence) ? evidence.filter(function (item) {
      return item && typeof item === 'object';
    }) : [];
    var idSet = Object.create(null);
    (targetIds || []).forEach(function (id) {
      var text = asText(id, '').trim();
      if (text) {
        idSet[text] = true;
      }
    });
    var normTargets = (targetTexts || []).map(function (text) {
      return normalizeMatchText(text);
    }).filter(Boolean);

    // 1) questionId 精确匹配优先；id 命中但题干明显不一致时返回 conflict（不计算差值）
    var idHit = null;
    list.forEach(function (item) {
      var id = evidenceStableId(item);
      if (!idHit && id && idSet[id]) {
        idHit = item;
      }
    });
    if (idHit) {
      var consistent = !normTargets.length || normTargets.some(function (target) {
        return questionTextConsistent(idHit.question, target);
      });
      return consistent
        ? { state: 'exact', item: idHit, by: 'id' }
        : { state: 'conflict', item: idHit, by: 'id' };
    }

    var best = null;
    list.forEach(function (item) {
      var q = normalizeMatchText(item.question);
      if (!q) {
        return;
      }
      if (normTargets.some(function (target) { return target === q; })) {
        best = { state: 'exact', item: item, by: 'text' };
        return;
      }
      if (best && best.state === 'exact') {
        return;
      }
      var confidence = 0;
      normTargets.forEach(function (target) {
        var shortSide = Math.min(q.length, target.length);
        var longSide = Math.max(q.length, target.length) || 1;
        // 题干较短时只做相等匹配，避免“事件循环”误配到所有相关题
        if (shortSide >= 5 && (q.indexOf(target) >= 0 || target.indexOf(q) >= 0)) {
          confidence = Math.max(confidence, shortSide / longSide);
        }
        confidence = Math.max(confidence, questionSimilarity(q, target));
      });
      if (confidence >= 0.8 && (!best || best.state !== 'exact')) {
        best = { state: 'fuzzy', item: item, by: 'similarity', score: confidence };
      }
    });
    return best;
  }

  /**
   * 复练前后配对结论：questionId 优先，其次是题干。
   * state：'id' 精确（ID 一致）/ 'text' 精确（题干一致）/ 'fuzzy' 模糊待确认 /
   *        'conflict' ID 相同但内容不一致 / 'different' 两侧 ID 不同 / 'topic' 同考点不同题 / 'none'
   */
  function practicePairMatch(beforeItem, afterItem, baseMatch) {
    var base = baseMatch && typeof baseMatch === 'object' ? baseMatch : { state: 'none' };
    if (!beforeItem || !afterItem) {
      return { state: 'none' };
    }
    var beforeId = evidenceStableId(beforeItem);
    var afterId = evidenceStableId(afterItem);
    if (beforeId && afterId) {
      if (beforeId !== afterId) {
        return { state: 'different' };
      }
      if (!questionTextConsistent(beforeItem.question, afterItem.question)) {
        return { state: 'conflict' };
      }
      return { state: 'id' };
    }
    if (base.state === 'exact' && base.by === 'text') {
      return { state: 'text' };
    }
    if (base.state === 'fuzzy') {
      return { state: 'fuzzy', score: base.score };
    }
    return { state: 'topic' };
  }

  /** 报告声明的逐题满分：未声明返回 null（不默认 100） */
  function declaredMaxScore(item) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    var raw = item.maxScore !== undefined ? item.maxScore : item.max_score;
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) {
      return null;
    }
    var n = Number(raw);
    return isFinite(n) && n > 0 ? n : null;
  }

  /** 满分口径是否可比：两侧都必须明确声明满分，且数值一致；缺失时只展示分数、不计算差值 */
  function maxScoreCompatible(a, b) {
    var ma = declaredMaxScore(a);
    var mb = declaredMaxScore(b);
    return ma !== null && mb !== null && ma === mb;
  }

  /** 逐题分数文案：只有有效数字分才显示数字，未评分不按 0 分处理 */
  function practiceScoreText(item) {
    if (!item) {
      return '无记录';
    }
    var qState = questionScoreState(item);
    if (qState === 'scored') {
      return item.score + ' 分';
    }
    if (qState === 'unscored') {
      return '未评分（未计入评分）';
    }
    return '无有效分数';
  }

  /** 原报告整场四维分（仅在原报告缺逐题数据时用于对照，不冒充逐题分） */
  function practiceOverallScoreText(scores) {
    if (!scores || typeof scores !== 'object') {
      return '';
    }
    var parts = [];
    DIMENSIONS.forEach(function (dim) {
      if (isScoreValue(scores[dim[0]])) {
        parts.push(dim[1] + ' ' + Math.round(Number(scores[dim[0]])));
      }
    });
    return parts.length ? parts.join(' · ') : '';
  }

  /** 逐题作答状态 key：answered / unanswered / skipped / ''（无法确认，不猜测） */
  function answerStatusKeyOf(item) {
    if (!item) {
      return '';
    }
    var raw = asText(item.answerStatus || item.answer_status, '').trim().toLowerCase();
    if (raw === 'answered' || raw === 'unanswered' || raw === 'skipped') {
      return raw;
    }
    var key = scoreQuestionStatus(item).key;
    if (key === 'answered' || key === 'unanswered' || key === 'skipped') {
      return key;
    }
    return '';
  }

  function practiceAnswerStateText(item) {
    if (!item) {
      return '未记录';
    }
    var key = answerStatusKeyOf(item);
    if (key === 'skipped') {
      return '主动跳过';
    }
    if (key === 'unanswered') {
      return '未作答';
    }
    if (key === 'answered') {
      var v = asText(item.verdict, '').trim().toLowerCase();
      var label = v === 'pass' ? '回答正确' : (v === 'partial' ? '部分正确' : (v === 'fail' ? '答错' : ''));
      return label ? '已作答（' + label + '）' : '已作答（结论未标注）';
    }
    return '未记录';
  }

  /** 从当前内存状态构造只读复练视图上下文 */
  function practiceContextFromState() {
    return {
      practiceKind: state.practiceKind,
      practiceSource: state.practiceSource,
      practicePoint: state.practicePoint,
      practiceTopic: state.practiceTopic,
      practiceQuestionTexts: Array.isArray(state.practiceQuestionTexts)
        ? state.practiceQuestionTexts.slice()
        : [],
      practiceSourceWeakPoint: state.practiceSourceWeakPoint,
      practiceSourceQuestion: state.practiceSourceQuestion,
      practiceSourceReportId: state.practiceSourceReportId,
      practiceEvidence: state.practiceEvidence,
      practiceSession: state.practiceSession
    };
  }

  /** 从本地复练会话构造只读复练视图上下文（不污染全局 state，避免返回本次报告时串台） */
  function practiceContextFromSession(session) {
    if (!session) {
      return null;
    }
    var sourceReportId = asText(session.sourceReportId, '');
    var sourceWeakPoint = asText(session.sourceWeakPoint, '');
    var sourceQuestion = asText(session.sourceEvidenceQuestion, '');
    return {
      practiceKind: 'growth',
      practiceSource: asText(session.practiceSource, ''),
      practicePoint: asText(session.practicePoint, ''),
      practiceTopic: asText(session.practiceTopic, ''),
      practiceQuestionTexts: Array.isArray(session.selectedQuestionTexts)
        ? session.selectedQuestionTexts.slice()
        : [],
      practiceSourceWeakPoint: sourceWeakPoint,
      practiceSourceQuestion: sourceQuestion,
      practiceSourceReportId: sourceReportId,
      practiceEvidence: (session.sourceEvidence && typeof session.sourceEvidence === 'object')
        ? session.sourceEvidence
        : (sourceQuestion ? {
          reportFile: sourceReportId,
          weakPoint: sourceWeakPoint,
          question: sourceQuestion,
          verdict: '',
          reason: '',
          knowledge: ''
        } : null),
      practiceSession: session
    };
  }

  /** 新报告页「本次复练来源」 */
  function practiceSourcePanel(practiceCtx) {
    var pctx = practiceCtx || practiceContextFromState();
    var session = pctx.practiceSession;
    var sessionLike = session || {
      practiceSource: pctx.practiceSource,
      sourceReportId: pctx.practiceSourceReportId,
      sourceWeakPoint: pctx.practiceSourceWeakPoint,
      sourceEvidenceQuestion: pctx.practiceSourceQuestion,
      practicePoint: pctx.practicePoint,
      practiceTopic: pctx.practiceTopic,
      selectedQuestionTexts: pctx.practiceQuestionTexts,
      completedAt: ''
    };
    if (!sessionLike.practicePoint && !sessionLike.sourceWeakPoint) {
      return null;
    }

    var section = document.createElement('section');
    section.className = 'panel practice-source-panel';
    section.appendChild(panelTitle('本次复练来源'));

    practiceSourceRow(section, '复练方式', sessionLike.practiceSource === 'manual' ? '手动选择考点' : '自动匹配');
    practiceSourceRow(section, '原薄弱点', asText(sessionLike.sourceWeakPoint, ''));
    practiceSourceRow(section, '原证据题干', asText(sessionLike.sourceEvidenceQuestion, ''));
    practiceSourceRow(section, '原报告', asText(sessionLike.sourceReportId, '') ||
      (sessionLike.sourceReportCreatedAt ? formatSessionTime(sessionLike.sourceReportCreatedAt) : ''));
    practiceSourceRow(section, '本次考点', asText(sessionLike.practicePoint, ''));
    practiceSourceRow(section, '复练题目数', String((sessionLike.selectedQuestionTexts || []).length));
    practiceSourceRow(section, '完成时间', formatSessionTime(sessionLike.completedAt || sessionLike.updatedAt || ''));

    var sourceId = asText(sessionLike.sourceReportId, '');
    var available = !!sourceId &&
      (!state.historyFiles.length || state.historyFiles.indexOf(sourceId) >= 0);
    var viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn-ghost btn-sm practice-source-open';
    viewBtn.textContent = '查看原报告';
    if (!available) {
      viewBtn.disabled = true;
      viewBtn.title = '原报告记录不可用';
    } else {
      viewBtn.addEventListener('click', function () {
        openHistoryReport(sourceId, viewBtn);
      });
    }
    section.appendChild(viewBtn);
    if (!available) {
      var miss = document.createElement('p');
      miss.className = 'practice-source-missing';
      miss.textContent = '原报告记录不可用（可能已被清理）。';
      section.appendChild(miss);
    }
    return section;
  }


  function practiceCompareStatus(source, after) {
    if (!after) {
      return { key: 'unknown', text: '无法比较' };
    }
    var afterKey = answerStatusKeyOf(after);
    if (afterKey === 'skipped') {
      return { key: 'unanswered', text: '本次主动跳过' };
    }
    if (afterKey === 'unanswered' || scoreEvidenceState(after) === 'unanswered') {
      return { key: 'unanswered', text: '未作答' };
    }
    var v = asText(after.verdict, '').trim().toLowerCase();
    if (v === 'pass') {
      return { key: 'improved', text: '改善' };
    }
    if (v === 'fail') {
      var beforeVerdict = source ? asText(source.verdict, '').trim().toLowerCase() : '';
      return beforeVerdict === 'pass'
        ? { key: 'weak', text: '出现新问题' }
        : { key: 'weak', text: '仍需加强' };
    }
    if (v === 'partial') {
      return { key: 'weak', text: '仍需加强' };
    }
    return { key: 'unknown', text: '无法比较（结论未标注）' };
  }

  function practiceCompareRow(label, value) {
    var row = document.createElement('div');
    row.className = 'compare-row';
    var name = document.createElement('span');
    name.className = 'compare-label';
    name.textContent = label;
    row.appendChild(name);
    row.appendChild(renderMarkdown(value, 'compare-value'));
    return row;
  }

  /**
   * 复练前后逐题分数文案：只有两侧都有效已评分、岗位/评分口径/满分口径一致、
   * 且匹配结论为精确（稳定 ID 或题干一致）时才计算差值；模糊待确认与
   * skipped / unanswered 等均不计算差值。
   * 返回 { text, diff }，diff 为 null 表示本次没有计算差值。
   */
  function buildPracticeScoreText(beforeItem, afterItem, options) {
    var opts = options || {};
    var pairState = asText(opts.pairState, 'none');
    var beforeScore = beforeItem && questionScoreState(beforeItem) === 'scored' && isScoreValue(beforeItem.score)
      ? Math.round(Number(beforeItem.score)) : null;
    var afterScore = afterItem && questionScoreState(afterItem) === 'scored' && isScoreValue(afterItem.score)
      ? Math.round(Number(afterItem.score)) : null;
    var beforeAnswerKey = answerStatusKeyOf(beforeItem);
    var afterAnswerKey = answerStatusKeyOf(afterItem);
    var pairComparable = pairState === 'id' || pairState === 'text';
    var text = '';
    var diffValue = null;

    if (beforeScore !== null && afterScore !== null) {
      if (!opts.sameJob) {
        text = '本题分数：' + beforeScore + ' → ' + afterScore +
          ' 分（岗位信息缺失或岗位不同，不计算差值）。';
      } else if (!opts.sameMode) {
        text = '本题分数：' + beforeScore + ' → ' + afterScore +
          ' 分（评分来源未标注或评分模式不同，不计算差值）。';
      } else if (!pairComparable) {
        text = '本题分数：' + beforeScore + ' → ' + afterScore +
          (pairState === 'fuzzy'
            ? ' 分（题目为模糊匹配待确认，不计算差值）。'
            : ' 分（题目匹配不可信，不计算差值）。');
      } else if (!maxScoreCompatible(beforeItem, afterItem)) {
        text = '本题分数：' + beforeScore + ' → ' + afterScore +
          ' 分（满分口径缺失或不一致，不计算差值）。';
      } else {
        diffValue = afterScore - beforeScore;
        text = '本题分数：' + beforeScore + ' → ' + afterScore + ' 分，差值 ' +
          (diffValue > 0 ? '+' + diffValue : (diffValue < 0 ? String(diffValue) : '0（持平）')) + '。';
      }
    } else if (afterScore !== null) {
      if (beforeAnswerKey === 'skipped') {
        text = '原状态：主动跳过；本次状态：已作答并评分（' + afterScore +
          ' 分）。跳过不按 0 分计算，因此不显示提高分数。';
      } else if (beforeAnswerKey === 'unanswered') {
        text = '原状态：未作答；本次状态：已作答并评分（' + afterScore +
          ' 分）。原题未作答不按 0 分处理，因此不计算差值。';
      } else {
        text = '本题分数：原报告无有效逐题分 → ' + afterScore + ' 分（无法计算差值）。';
      }
    } else if (beforeScore !== null) {
      if (afterAnswerKey === 'skipped') {
        text = '本题分数：' + beforeScore + ' 分 → 本次主动跳过（不按 0 分计算，不计算差值）。';
      } else if (afterAnswerKey === 'unanswered') {
        text = '本题分数：' + beforeScore + ' 分 → 本次未作答（不按 0 分计算，不计算差值）。';
      } else if (!afterItem) {
        text = '本题分数：' + beforeScore + ' 分；新报告未匹配到对应题目，无法计算差值。';
      } else {
        text = '本题分数：' + beforeScore + ' 分 → 新报告无有效逐题分（无法计算差值）。';
      }
    } else if (beforeItem || afterItem) {
      text = '本题分数：两侧均无有效逐题分，不计算差值。';
    }
    return { text: text, diff: diffValue };
  }

  /** 复练对照用：空值、“无命中”“未评估”等占位文案统一视为“报告未记录” */
  var PRACTICE_NONE_TEXT = ['', '无', '暂无', '（无）', '无命中', '（无命中）', '未评估', '（待回填）',
    '待评估', 'null', 'undefined', '—', '-'];

  function practiceRealField(value) {
    var text = asText(value, '').trim();
    return PRACTICE_NONE_TEXT.indexOf(text) >= 0 ? '' : text;
  }

  /** 结论文案：作答状态 + 结论；已作答时状态文案里已含结论，不重复拼接 */
  function practiceConclusionText(item) {
    var stateText = practiceAnswerStateText(item);
    var verdict = verdictTextOf(item.verdict);
    if (!verdict || stateText.indexOf('（') >= 0 || verdict === '未作答' || verdict === '主动跳过') {
      return stateText;
    }
    return stateText + '（' + verdict + '）';
  }

  /**
   * 复练前后「差异摘要」：只对照两份报告真实保存的字段
   * （verdict / reason / knowledge / answerStatus / scoreStatus / maxScore / mode / job），
   * 不推算“提高了多少分”“掌握了几个知识点”。
   * 精确匹配且字段完整的题进“可比较”；模糊/冲突/同考点题只标“疑似变化”；
   * 未作答、主动跳过、无有效分、满分口径或岗位/模式不一致的题进“无法比较”。
   */
  function practiceDiffSummary(ctx, report, pair, beforeItem, afterItem, matchInfo) {
    var info = matchInfo || {};
    var evidence = (Array.isArray(report && report.evidence) ? report.evidence : [])
      .filter(function (item) { return item && typeof item === 'object'; });
    var matched = (ctx && Array.isArray(ctx.matchedList)) ? ctx.matchedList : [];
    var originalEvidence = (ctx && ctx.original && Array.isArray(ctx.original.evidence))
      ? ctx.original.evidence.filter(function (item) { return item && typeof item === 'object'; })
      : [];

    var groups = { compare: [], suspect: [], unknown: [] };
    var seenKeys = Object.create(null);

    function pushEntry(key, entry, dedupeKey) {
      var dedupe = dedupeKey || '';
      if (dedupe && seenKeys[key + '|' + dedupe]) {
        return;
      }
      if (dedupe) {
        seenKeys[key + '|' + dedupe] = true;
      }
      groups[key].push(entry);
    }

    /** 题目标题：题号 + 完整题干（不截断，换行交给 CSS） */
    function questionTitle(item) {
      var pos = evidence.indexOf(item);
      return {
        title: pos >= 0 ? '题目 ' + (pos + 1) : '本次报告题目',
        question: asText(item && item.question, '（题干缺失）')
      };
    }

    matched.forEach(function (entryItem) {
      var after = entryItem.item;
      var isPair = !!afterItem && after === afterItem;
      var before = isPair ? beforeItem : null;
      var state = isPair ? pair.state : asText(entryItem.state, '');
      var title = questionTitle(after);

      if (!before) {
        pushEntry('unknown', {
          title: title.title,
          question: title.question,
          reason: '原报告未匹配到该题（或原报告缺逐题证据），只展示本次结论「' +
            practiceAnswerStateText(after) + '」，不判断变化。'
        }, title.title + '|unmatched');
        return;
      }

      var beforeKey = answerStatusKeyOf(before);
      var afterKey = answerStatusKeyOf(after);
      var reliable = state === 'id' || state === 'text';
      var suspectReason = state === 'conflict'
        ? '题目 ID 相同但题干不一致'
        : (state === 'fuzzy' ? '模糊匹配待确认' : '同考点不同题');
      var fields = [];

      // 1) 结论变化：只描述两侧报告记录的状态与结论，不做好坏评价
      var beforeConclusion = practiceConclusionText(before);
      var afterConclusion = practiceConclusionText(after);
      if (beforeConclusion !== afterConclusion) {
        fields.push({ type: 'conclusion', label: '结论变化', before: beforeConclusion, after: afterConclusion });
      }

      // 2) 命中知识：只在报告真实保存 knowledge 时对照，空值显式标注
      var beforeKnowledge = practiceRealField(before.knowledge);
      var afterKnowledge = practiceRealField(after.knowledge);
      if ((beforeKnowledge || afterKnowledge) && beforeKnowledge !== afterKnowledge) {
        fields.push({
          type: 'knowledge',
          label: beforeKnowledge ? '命中知识变化' : '新增命中知识',
          before: beforeKnowledge,
          after: afterKnowledge
        });
      }

      // 3) 扣分理由：仅精确匹配、两侧都已作答且字段齐全时对照
      var beforeReason = practiceRealField(before.reason);
      var afterReason = practiceRealField(after.reason);
      var bothAnswered = beforeKey === 'answered' && afterKey === 'answered';
      if (reliable && bothAnswered && (beforeReason || afterReason) && beforeReason !== afterReason) {
        fields.push({
          type: 'reason',
          label: '扣分理由变化',
          before: beforeReason,
          after: afterReason
        });
      }

      // 4) 仍需加强：只取本次报告里的薄弱点字段
      var afterWeak = practiceRealField(after.weakPoint);
      if (afterWeak) {
        fields.push({ type: 'weak', label: '仍需加强', text: afterWeak });
      }

      if (fields.length) {
        pushEntry(reliable ? 'compare' : 'suspect', {
          title: title.title,
          question: title.question,
          suspect: reliable ? '' : suspectReason,
          fields: fields
        }, title.title + '|' + fields.map(function (field) {
          return field.type + ':' + (field.before || field.text || '') + '>' + (field.after || '');
        }).join(';'));
      }

      // 5) 无法比较：把不满足差值条件的原因如实列出（不计算差值）
      var blockers = [];
      if (beforeKey === 'skipped') blockers.push('原题主动跳过');
      if (beforeKey === 'unanswered') blockers.push('原题未作答');
      if (!beforeKey) blockers.push('原报告未记录作答状态');
      if (afterKey === 'skipped') blockers.push('本次主动跳过');
      if (afterKey === 'unanswered') blockers.push('本次未作答');
      if (!beforeKey && questionScoreState(before) !== 'scored') blockers.push('原报告无有效逐题分');
      if (afterKey !== 'skipped' && afterKey !== 'unanswered' && questionScoreState(after) !== 'scored') {
        blockers.push('本次无有效逐题分');
      }
      if (questionScoreState(before) === 'scored' && questionScoreState(after) === 'scored' &&
          !maxScoreCompatible(before, after)) {
        blockers.push('满分口径缺失或不一致');
      }
      if (!info.sameMode) blockers.push('评分模式不同或未标注');
      if (!info.sameJob) blockers.push('岗位不同或未标注');
      if (!reliable) blockers.push(suspectReason);
      if (blockers.length) {
        pushEntry('unknown', {
          title: title.title,
          question: title.question,
          reason: '分数差值不计算（' + blockers.join('、') + '）。'
        }, title.title + '|blockers|' + blockers.join(','));
      }
    });

    function pushMessage(text) {
      pushEntry('unknown', { title: '', question: '', reason: text }, 'msg|' + text);
    }

    if (info.loading) {
      pushMessage('原报告正在读取，摘要会随读取结果更新。');
    } else if (info.sourceFile && !ctx.original) {
      pushMessage('原报告无法读取（' + (ctx.originalError || '文件不存在或读取失败') +
        '），无法做前后对照。');
    } else if (ctx.original && !originalEvidence.length) {
      pushMessage('原报告缺少逐题证据（evidence），无法逐题对照。');
    }
    if (!matched.length) {
      pushMessage('本次报告未匹配到复练题目，无法逐题对照；可在下方逐题证据链中人工核对。');
    }

    var wrap = document.createElement('div');
    wrap.className = 'diff-summary';

    var title = document.createElement('h4');
    title.className = 'diff-summary-title';
    title.textContent = '差异摘要';
    wrap.appendChild(title);

    var total = groups.compare.length + groups.suspect.length + groups.unknown.length;
    if (!total) {
      var empty = document.createElement('p');
      empty.className = 'diff-summary-empty';
      empty.textContent = '当前报告字段不足，暂无法生成差异摘要。';
      wrap.appendChild(empty);
      return wrap;
    }

    var hint = document.createElement('p');
    hint.className = 'diff-summary-hint';
    hint.textContent = '仅依据两份报告已保存的字段（结论 / 扣分理由 / 命中知识 / 作答状态 / 分数口径）汇总，' +
      '不推算分数提升' + (info.text ? '；当前匹配：' + info.text : '') + '。';
    wrap.appendChild(hint);

    /** 单侧内容块：原 / 本次 */
    function sideNode(tagText, text, className) {
      var side = document.createElement('div');
      side.className = 'diff-side ' + className;

      var tag = document.createElement('span');
      tag.className = 'diff-side-tag';
      tag.textContent = tagText;
      side.appendChild(tag);

      appendMarkdown(side, text || '未记录');
      return side;
    }

    /** 单个字段：结论 / 命中知识用左右对照，扣分理由用引用块，仍需加强用整段文本 */
    function fieldNode(field) {
      var box = document.createElement('div');
      box.className = 'diff-field diff-field--' + field.type;

      var label = document.createElement('span');
      label.className = 'diff-field-label';
      label.textContent = field.label;
      box.appendChild(label);

      if (field.type === 'weak') {
        var text = document.createElement('p');
        text.className = 'diff-field-text';
        appendMarkdown(text, field.text);
        box.appendChild(text);
        return box;
      }

      if (field.type === 'reason') {
        if (!field.before) {
          var missingNote = document.createElement('p');
          missingNote.className = 'diff-note';
          missingNote.textContent = '原报告未记录扣分理由。';
          box.appendChild(missingNote);
        }
        if (field.before) {
          var beforeBlock = document.createElement('blockquote');
          beforeBlock.className = 'diff-reason diff-reason--before';
          var beforeTag = document.createElement('span');
          beforeTag.className = 'diff-side-tag';
          beforeTag.textContent = '原';
          beforeBlock.appendChild(beforeTag);
          appendMarkdown(beforeBlock, field.before);
          box.appendChild(beforeBlock);
        }
        if (field.after) {
          var afterBlock = document.createElement('blockquote');
          afterBlock.className = 'diff-reason diff-reason--after';
          var afterTag = document.createElement('span');
          afterTag.className = 'diff-side-tag';
          afterTag.textContent = '本次';
          afterBlock.appendChild(afterTag);
          appendMarkdown(afterBlock, field.after);
          box.appendChild(afterBlock);
        } else {
          var reasonNote = document.createElement('p');
          reasonNote.className = 'diff-note';
          reasonNote.textContent = '本次报告未再给出扣分理由。';
          box.appendChild(reasonNote);
        }
        return box;
      }

      var change = document.createElement('div');
      change.className = 'diff-change';
      change.appendChild(sideNode('原', field.before, 'diff-side--before'));

      var arrow = document.createElement('span');
      arrow.className = 'diff-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      change.appendChild(arrow);

      change.appendChild(sideNode('本次', field.after, 'diff-side--after'));
      box.appendChild(change);
      return box;
    }

    function itemNode(entry, kind) {
      var li = document.createElement('li');
      li.className = 'diff-item diff-item--' + kind;
      if (entry.suspect && kind !== 'suspect') {
        li.classList.add('diff-item--suspect');
      }

      if (entry.title || entry.question) {
        var q = document.createElement('p');
        q.className = 'diff-item-q';
        if (entry.title) {
          var strong = document.createElement('strong');
          strong.textContent = entry.title;
          q.appendChild(strong);
        }
        if (entry.question) {
          q.appendChild(document.createTextNode(entry.title ? '：' : ''));
          q.appendChild(document.createTextNode(entry.question));
        }
        li.appendChild(q);
      }

      if (Array.isArray(entry.fields)) {
        entry.fields.forEach(function (field) {
          li.appendChild(fieldNode(field));
        });
      }

      if (entry.reason) {
        var reason = document.createElement('p');
        reason.className = 'diff-item-reason';
        appendMarkdown(reason, entry.reason);
        li.appendChild(reason);
      }
      return li;
    }

    [
      ['compare', '可比较的变化'],
      ['suspect', '疑似变化（仅供参考，需人工确认）'],
      ['unknown', '无法比较的题目 / 原因']
    ].forEach(function (group) {
      var list = groups[group[0]];
      if (!list.length) {
        return;
      }
      var block = document.createElement('div');
      block.className = 'diff-block diff-block--' + group[0];

      var blockTitle = document.createElement('p');
      blockTitle.className = 'diff-block-title';
      blockTitle.textContent = group[1] + ' · ' + list.length + ' 项';
      block.appendChild(blockTitle);

      var ul = document.createElement('ul');
      ul.className = 'diff-list';
      list.forEach(function (entry) {
        ul.appendChild(itemNode(entry, group[0]));
      });
      block.appendChild(ul);
      wrap.appendChild(block);
    });

    return wrap;
  }

  /**
   * 复练前后对比：
   * - 复练前：优先重新读取原报告（/api/reports/{file}）及其逐题 evidence；
   * - 复练后：使用当前报告 evidence，按“稳定 ID → 归一化题干 → 模糊匹配”顺序匹配；
   * - 匹配不到或报告缺逐题数据时只做明确提示，不伪造题目、分数、状态或理由。
   */
  function practiceCompareSection(report, practiceCtx) {
    var pctx = practiceCtx || practiceContextFromState();
    if (pctx.practiceKind !== 'growth') {
      return null;
    }
    var session = pctx.practiceSession || null;
    var source = pctx.practiceEvidence || null;
    var evidence = (Array.isArray(report.evidence) ? report.evidence : [])
      .filter(function (item) { return item && typeof item === 'object'; });
    var sourceFile = asText((source && source.reportFile) || pctx.practiceSourceReportId, '');
    var sourceQuestionText = asText((source && source.question) || pctx.practiceSourceQuestion, '');
    var sourceQuestionId = asText(source && source.questionId, '');
    if (!source && !sourceQuestionText && !evidence.length && !sourceFile) {
      return null;
    }

    var targetTexts = (pctx.practiceQuestionTexts || []).map(function (text) {
      return asText(text, '');
    }).filter(Boolean);
    var targetIds = (session && Array.isArray(session.selectedQuestions) ? session.selectedQuestions : [])
      .map(function (record) { return asText(record && record.questionId, ''); })
      .filter(Boolean);

    var ctx = {
      original: null,
      originalError: '',
      loading: !!sourceFile,
      match: { state: 'none', item: null, by: '' },
      afterMatch: null,
      matchedList: []
    };

    var section = document.createElement('section');
    section.className = 'panel practice-compare';
    var body = document.createElement('div');
    section.appendChild(body);

    function computeMatches() {
      // 复练前证据自带 questionId 时优先按 ID 匹配（两侧都有 ID 才可能命中）
      ctx.afterMatch = sourceQuestionText
        ? findEvidenceForQuestion(evidence, sourceQuestionText, sourceQuestionId)
        : { state: 'none', item: null, by: '' };
      if (!ctx.afterMatch || ctx.afterMatch.state === 'none') {
        ctx.afterMatch = matchPracticeEvidence(evidence, targetTexts, targetIds);
      }
      ctx.matchedList = [];
      evidence.forEach(function (item) {
        var hit = matchPracticeEvidence([item], targetTexts, targetIds);
        if (hit && hit.state !== 'none') {
          ctx.matchedList.push({ item: item, state: hit.state, by: hit.by, score: hit.score });
        }
      });
      if (ctx.afterMatch && ctx.afterMatch.state !== 'none' &&
          !ctx.matchedList.some(function (entry) { return entry.item === ctx.afterMatch.item; })) {
        ctx.matchedList.unshift({
          item: ctx.afterMatch.item,
          state: ctx.afterMatch.state,
          by: ctx.afterMatch.by,
          score: ctx.afterMatch.score
        });
      }
      if (ctx.matchedList.length > 3) {
        ctx.matchedList = ctx.matchedList.slice(0, 3);
      }
    }

    function render() {
      body.textContent = '';
      var compareTitle = pctx.practiceSourceWeakPoint
        ? '薄弱点复练前后对比'
        : (pctx.practicePoint ? '考点复练前后对比' : '复练前后对比');
      body.appendChild(panelTitle(compareTitle +
        (pctx.practicePoint ? '（' + pctx.practicePoint + '）' : '')));

      var originalEvidence = (ctx.original && Array.isArray(ctx.original.evidence) ? ctx.original.evidence : [])
        .filter(function (item) { return item && typeof item === 'object'; });
      var beforeItem = ctx.match && ctx.match.state !== 'none' ? ctx.match.item : null;
      var afterItem = ctx.afterMatch && ctx.afterMatch.state !== 'none' ? ctx.afterMatch.item : null;
      var pair = practicePairMatch(beforeItem, afterItem, ctx.afterMatch);
      var crossQuestion = pair.state === 'topic' || pair.state === 'different';

      // 匹配状态：questionId 精确 / 题干精确 / 模糊待确认 / ID 冲突 / 未匹配 / 报告缺逐题
      var matchBadge;
      if (ctx.loading) {
        matchBadge = { key: 'unknown', text: '正在读取原报告…' };
      } else if (!evidence.length) {
        matchBadge = { key: 'unknown', text: '新报告缺逐题数据' };
      } else if (sourceFile && !ctx.original) {
        matchBadge = { key: 'unknown', text: '原报告不可用（仅展示会话记录的薄弱点）' };
      } else if (sourceFile && !originalEvidence.length) {
        matchBadge = { key: 'unknown', text: '原报告缺逐题数据' };
      } else if (!beforeItem) {
        matchBadge = { key: 'unknown', text: '未匹配到原题' };
      } else if (!afterItem) {
        matchBadge = { key: 'unknown', text: '新报告中未匹配到原题' };
      } else if (pair.state === 'id') {
        matchBadge = { key: 'steady', text: '已精确匹配（questionId 一致）' };
      } else if (pair.state === 'text') {
        matchBadge = { key: 'steady', text: '已精确匹配（题干一致）' };
      } else if (pair.state === 'conflict') {
        matchBadge = { key: 'weak', text: '题目 ID 相同但内容不一致，待确认' };
      } else if (pair.state === 'different') {
        matchBadge = { key: 'weak', text: '题目 ID 不同，非同一题' };
      } else if (pair.state === 'fuzzy') {
        matchBadge = { key: 'weak', text: '模糊匹配待确认' };
      } else {
        matchBadge = { key: 'weak', text: '同考点不同题（按考点关联）' };
      }
      var statusBadge = document.createElement('span');
      statusBadge.className = 'compare-status compare-status--' + matchBadge.key;
      statusBadge.textContent = matchBadge.text;
      body.appendChild(statusBadge);

      if (beforeItem && afterItem) {
        var change = practiceCompareStatus(beforeItem, afterItem);
        var changeBadge = document.createElement('span');
        changeBadge.className = 'compare-status compare-status--' + change.key + ' practice-match-change';
        changeBadge.textContent = (crossQuestion ? '同考点变化：' : '变化：') + change.text;
        body.appendChild(changeBadge);
      }

      // 逐题分数：两侧都已评分、口径一致、匹配结论为精确（ID/题干一致）时才计算差值
      var originalMode = asText(ctx.original && ctx.original.mode, '').trim().toLowerCase();
      var currentMode = asText(report.mode, '').trim().toLowerCase();
      var knownModes = ['real', 'demo', 'fallback'];
      // 只有两侧模式都明确且一致时才允许进入差值计算；unknown 不视为相同模式。
      var sameMode = !!ctx.original &&
        knownModes.indexOf(originalMode) >= 0 &&
        knownModes.indexOf(currentMode) >= 0 &&
        originalMode === currentMode;
      var originalJob = asText(ctx.original && ctx.original.job, '').trim();
      var currentJob = asText(report.job, '').trim();
      // 岗位信息缺失也不推定为相同岗位。
      var sameJob = !!ctx.original && !!originalJob && !!currentJob &&
        originalJob === currentJob;
      var scoreResult = buildPracticeScoreText(beforeItem, afterItem, {
        pairState: pair.state,
        sameMode: sameMode,
        sameJob: sameJob
      });
      if (scoreResult.text) {
        var scoreLine = document.createElement('p');
        scoreLine.className = 'practice-compare-score';
        scoreLine.textContent = scoreResult.text;
        body.appendChild(scoreLine);
      }

      // 差异摘要：只用真实字段汇总，数据不足时给出明确文案而不是空白
      body.appendChild(practiceDiffSummary(ctx, report, pair, beforeItem, afterItem, {
        text: matchBadge.text,
        sameMode: sameMode,
        sameJob: sameJob,
        loading: !!ctx.loading,
        sourceFile: !!sourceFile
      }));

      var note = document.createElement('p');
      note.className = 'practice-compare-note';
      note.textContent = '逐题分数与状态只来自报告实际保存的 score / answerStatus；' +
        'skipped、unanswered、未评分、模糊匹配待确认、满分口径不一致或题目匹配不可信时都不计算差值。' +
        (pctx.practiceSource === 'manual' ? '本次为手动选择考点复练。' : '');
      body.appendChild(note);

      var grid = document.createElement('div');
      grid.className = 'compare-grid practice-compare-grid';

      // 复练前
      var beforeCol = document.createElement('div');
      beforeCol.className = 'compare-col';
      var beforeTitle = document.createElement('h4');
      beforeTitle.className = 'compare-col-title';
      beforeTitle.textContent = '复练前';
      beforeCol.appendChild(beforeTitle);

      if (ctx.loading) {
        beforeCol.appendChild(stateNode('正在读取原报告逐题数据…'));
      } else if (beforeItem) {
        beforeCol.appendChild(practiceCompareRow('匹配状态', ctx.match.state === 'fuzzy'
          ? '模糊匹配待确认（题干相似度 ' + Math.round((ctx.match.score || 0) * 100) + '%）'
          : (ctx.match.state === 'conflict'
            ? '题目 ID 相同但内容不一致，待确认'
            : (ctx.match.by === 'id' ? '已精确匹配（questionId 一致）' : '已精确匹配（题干一致）'))));
        beforeCol.appendChild(practiceCompareRow('原题干', asText(beforeItem.question,
          sourceQuestionText || '（未记录）')));
        beforeCol.appendChild(practiceCompareRow('原作答状态', practiceAnswerStateText(beforeItem)));
        beforeCol.appendChild(practiceCompareRow('原作答内容',
          asText(beforeItem.quote, '') || asText(beforeItem.mainAnswer, '') || '（报告未保存作答原文）'));
        beforeCol.appendChild(practiceCompareRow('原结论', verdictTextOf(beforeItem.verdict) || '（未标注）'));
        beforeCol.appendChild(practiceCompareRow('原扣分理由', asText(beforeItem.reason, '（未记录）')));
        beforeCol.appendChild(practiceCompareRow('原命中知识', asText(beforeItem.knowledge, '（未记录）')));
        beforeCol.appendChild(practiceCompareRow('原题分数', practiceScoreText(beforeItem)));
      } else {
        beforeCol.appendChild(practiceCompareRow('原薄弱方向', asText(pctx.practiceSourceWeakPoint, '（未记录）')));
        beforeCol.appendChild(practiceCompareRow('原题干/证据', sourceQuestionText || '（未记录）'));
        if (ctx.original) {
          var overall = practiceOverallScoreText(ctx.original.scores);
          if (overall) {
            beforeCol.appendChild(practiceCompareRow('原报告整场四维分',
              overall + '（整场评价，非逐题分）'));
          }
        }
        beforeCol.appendChild(practiceCompareRow('匹配状态', !ctx.original
          ? '原报告不可用'
          : (originalEvidence.length ? '未匹配到原题（需人工确认）' : '原报告缺逐题数据')));
      }
      if (sourceFile) {
        beforeCol.appendChild(practiceCompareRow('原报告', sourceFile));
      }
      grid.appendChild(beforeCol);

      // 复练后
      var afterCol = document.createElement('div');
      afterCol.className = 'compare-col';
      var afterTitle = document.createElement('h4');
      afterTitle.className = 'compare-col-title';
      afterTitle.textContent = '复练后';
      afterCol.appendChild(afterTitle);

      if (ctx.matchedList.length) {
        ctx.matchedList.forEach(function (entry) {
          var item = entry.item;
          var card = document.createElement('div');
          card.className = 'compare-item';

          var head = document.createElement('div');
          head.className = 'compare-item-head';
          var q = document.createElement('span');
          q.className = 'compare-item-q';
          q.textContent = asText(item.question, '（题干缺失）');
          head.appendChild(q);
          var verdict = verdictInfo(item.verdict);
          if (verdict) {
            var badge = document.createElement('span');
            badge.className = 'evidence-verdict evidence-verdict--' + verdict.key;
            badge.textContent = verdict.text;
            head.appendChild(badge);
          } else if (scoreEvidenceState(item) === 'unanswered') {
            var ua = document.createElement('span');
            ua.className = 'evidence-verdict evidence-verdict--unanswered';
            ua.textContent = '未作答';
            head.appendChild(ua);
          }
          card.appendChild(head);
          card.appendChild(practiceCompareRow('匹配状态',
            entry.state === 'exact'
              ? (entry.by === 'id' ? '已精确匹配（questionId 一致）' : '已精确匹配（题干一致）')
              : (entry.state === 'conflict' ? '题目 ID 相同但内容不一致，待确认' : '模糊匹配待确认')));
          card.appendChild(practiceCompareRow('复练作答状态', practiceAnswerStateText(item)));
          card.appendChild(practiceCompareRow('复练作答内容',
            asText(item.quote, '') || asText(item.mainAnswer, '') || '（报告未保存作答原文）'));
          card.appendChild(practiceCompareRow('复练结论', verdictTextOf(item.verdict) || '（未标注）'));
          card.appendChild(practiceCompareRow('复练理由', asText(item.reason, '（未记录）')));
          card.appendChild(practiceCompareRow('复练命中知识', asText(item.knowledge, '（未记录）')));
          card.appendChild(practiceCompareRow('本题分数', practiceScoreText(item)));
          var cardCross = !!(beforeItem &&
            normalizeMatchText(beforeItem.question || sourceQuestionText) &&
            normalizeMatchText(item.question) &&
            normalizeMatchText(beforeItem.question || sourceQuestionText) !== normalizeMatchText(item.question));
          card.appendChild(practiceCompareRow(cardCross ? '同考点变化状态' : '变化状态',
            practiceCompareStatus(beforeItem, item).text));
          afterCol.appendChild(card);
        });
      } else if (!evidence.length) {
        afterCol.appendChild(stateNode('新报告缺逐题数据。'));
      } else {
        afterCol.appendChild(stateNode('新报告中未匹配到复练题目（需人工确认）。'));
      }
      grid.appendChild(afterCol);
      body.appendChild(grid);

      // 未匹配时不伪造关联，只列出本次报告证据（明确标注非逐题对应）
      if (!ctx.matchedList.length && evidence.length) {
        var unmatchedNote = document.createElement('p');
        unmatchedNote.className = 'practice-compare-note';
        unmatchedNote.textContent = '未匹配到原题，以下仅展示本次报告证据（非逐题对应），请人工核对题干与报告文件。';
        body.appendChild(unmatchedNote);

        var summaryList = document.createElement('div');
        summaryList.className = 'compare-col practice-compare-summary';
        var summaryTitle = document.createElement('h4');
        summaryTitle.className = 'compare-col-title';
        summaryTitle.textContent = '本次报告证据（非逐题对应）';
        summaryList.appendChild(summaryTitle);
        evidence.slice(0, 3).forEach(function (item) {
          var card = document.createElement('div');
          card.className = 'compare-item';
          var q = document.createElement('div');
          q.className = 'compare-item-q';
          q.textContent = asText(item.question, '（题干缺失）');
          card.appendChild(q);
          card.appendChild(practiceCompareRow('作答状态', practiceAnswerStateText(item)));
          card.appendChild(practiceCompareRow('结论', verdictTextOf(item.verdict) || '（未标注）'));
          card.appendChild(practiceCompareRow('理由', asText(item.reason, '（未记录）')));
          card.appendChild(practiceCompareRow('命中知识', asText(item.knowledge, '（未记录）')));
          card.appendChild(practiceCompareRow('本题分数', practiceScoreText(item)));
          summaryList.appendChild(card);
        });
        body.appendChild(summaryList);
      }

      if (beforeItem && afterItem) {
        var beforeQ = normalizeMatchText(beforeItem.question || sourceQuestionText);
        var afterQ = normalizeMatchText(afterItem.question);
        if (pair.state === 'fuzzy') {
          var fuzzyNote = document.createElement('p');
          fuzzyNote.className = 'practice-compare-note';
          fuzzyNote.textContent = '模糊匹配只按题干相似度关联，需人工确认是否为同一道题；待确认前不计算分数差值。';
          body.appendChild(fuzzyNote);
        } else if (pair.state === 'conflict') {
          var conflictNote = document.createElement('p');
          conflictNote.className = 'practice-compare-note';
          conflictNote.textContent = '两次报告的 questionId 相同，但题干内容明显不一致，已标记“待确认”，不计算分数差值。';
          body.appendChild(conflictNote);
        } else if (pair.state === 'different') {
          var idNote = document.createElement('p');
          idNote.className = 'practice-compare-note';
          idNote.textContent = '两侧 questionId 不同，按不同题目处理，不计算分数差值。';
          body.appendChild(idNote);
        } else if (beforeQ && afterQ && beforeQ !== afterQ) {
          var diffNote = document.createElement('p');
          diffNote.className = 'practice-compare-note';
          diffNote.textContent = '同考点不同题：原题干与本次复练题干不同，按考点关联，不代表同一道题。';
          body.appendChild(diffNote);
        }
      }

      if (!source && !sourceFile) {
        var fallbackNote = document.createElement('p');
        fallbackNote.className = 'practice-compare-note';
        fallbackNote.textContent = '暂无法自动关联本次复练前记录；已保留本次报告的逐题证据，可在下方逐题证据链中查看。';
        body.appendChild(fallbackNote);
      }
    }

    function loadOriginal() {
      if (!sourceFile) {
        ctx.loading = false;
        computeMatches();
        render();
        return;
      }
      apiFetch(ENDPOINTS.reportFile(sourceFile)).then(function (original) {
        if (original && typeof original === 'object' && !original.error) {
          ctx.original = original;
          var originalEvidence = Array.isArray(original.evidence) ? original.evidence : [];
          ctx.match = findEvidenceForQuestion(originalEvidence, sourceQuestionText, sourceQuestionId);
        } else {
          ctx.originalError = (original && original.error) || '读取失败';
        }
        ctx.loading = false;
        computeMatches();
        if (body.isConnected) {
          render();
        }
      }).catch(function (err) {
        ctx.originalError = (err && err.message) || '读取失败';
        ctx.loading = false;
        computeMatches();
        if (body.isConnected) {
          render();
        }
      });
    }

    computeMatches();
    render();
    loadOriginal();

    return section;
  }

  function verdictTextOf(value) {
    var info = verdictInfo(value);
    return info ? info.text : '';
  }


  /* ===== 报告可追溯性：回答状态 / 原文依据 / 结束原因（按真实报告字段展示，缺失即隐藏） ===== */
  var ANSWER_STATUS_MAP = {
    answered: '已回答',
    skipped: '已跳过',
    unanswered: '未回答'
  };

  function answerStatusInfo(value) {
    var raw = asText(value, '').trim();
    if (!raw) {
      return null;
    }
    var key = raw.toLowerCase();
    return { key: key, text: ANSWER_STATUS_MAP[key] || raw };
  }

  /** 报告里用“无”“暂无”表示没有内容，一律视为缺失，不渲染空标签 */
  function meaningfulReportText(value) {
    var text = asText(value, '').trim();
    if (!text) {
      return '';
    }
    if (text === '无' || text === '无。' || text === '暂无' || text === 'null' || text === 'undefined') {
      return '';
    }
    return text;
  }

  /** 结束原因：只用前端本地记录；历史报告或无法判断时不展示 */
  function endReasonLabel() {
    if (state.endReason === 'completed_all') {
      return '答完最后一题';
    }
    if (state.endReason === 'user_finished') {
      return '用户主动结束';
    }
    return '';
  }

  /** 原文依据：真实报告使用 evidence[].quote；历史报告没有 mainAnswer 时也能回退 */
  function evidenceQuoteText(item) {
    if (!item || typeof item !== 'object') {
      return '';
    }
    return meaningfulReportText(item.quote) || meaningfulReportText(item.mainAnswer);
  }

  function evidenceSection(evidence, generalSuggestions, reportJobId, isHistory) {
    var items = Array.isArray(evidence)
      ? evidence.filter(function (item) { return item && typeof item === 'object'; })
      : [];
    if (!items.length) {
      return null; // evidence 缺失或为空：整块不渲染，不留空标题
    }
    var effectiveJobId = asText(reportJobId, '').trim().toLowerCase() ||
      (isHistory ? '' : asText(state.jobId, '').trim().toLowerCase());

    var section = document.createElement('section');
    section.className = 'panel';
    section.appendChild(panelTitle('逐题分析'));

    var list = document.createElement('div');
    list.className = 'evidence-list';

    items.forEach(function (item, index) {
      var verdict = verdictInfo(item.verdict);
      var isPass = !!(verdict && verdict.pass);
      var card = document.createElement('article');
      card.className = 'evidence-card' + (isPass ? ' evidence-card--pass' : '');

      var headRow = document.createElement('div');
      headRow.className = 'evidence-head';

      var title = document.createElement('h4');
      title.className = 'evidence-question';
      title.textContent = '题目 ' + (index + 1) + '：' + asText(item.question, '（题干缺失）');
      headRow.appendChild(title);

      var weak = weakPointInfo(item.weakPoint);

      // 结论徽标：让“答对”和“答错”一眼可分
      if (verdict) {
        var verdictNode = document.createElement('span');
        verdictNode.className = 'evidence-verdict evidence-verdict--' + verdict.key;
        verdictNode.textContent = verdict.text;
        headRow.appendChild(verdictNode);
      }

      // 回答状态：answerStatus = answered / skipped / unanswered；没有就完全不显示
      var answerStatus = answerStatusInfo(item.answerStatus);
      if (answerStatus) {
        var statusNode = document.createElement('span');
        statusNode.className = 'answer-status answer-status--' + answerStatus.key;
        statusNode.textContent = answerStatus.text;
        headRow.appendChild(statusNode);
      }

      // 专项复练：优先按薄弱点（即 point）筛同类题；薄弱点为“无”时退回到本题考点
      var practiceBtn = document.createElement('button');
      practiceBtn.type = 'button';
      practiceBtn.className = 'btn btn-ghost btn-sm';
      practiceBtn.textContent = '专项复练';
      var hasQuestion = !!asText(item.question, '').trim();
      if (!effectiveJobId) {
        practiceBtn.disabled = true;
        practiceBtn.title = isHistory
          ? '该历史报告未记录岗位，无法确定对应题库'
          : '无法确定当前岗位，请重新选择岗位后再复练';
      } else if (!weak.point && !hasQuestion) {
        practiceBtn.disabled = true;
        practiceBtn.title = '该题缺少题目与考点信息，无法安排专项复练';
      } else {
        practiceBtn.title = weak.point
          ? '按考点「' + weak.point + '」筛同类题复练'
          : '按本题考点筛同类题复练';
        practiceBtn.addEventListener('click', function () {
          startPractice(weak.point, item.question, effectiveJobId, item);
        });
      }
      headRow.appendChild(practiceBtn);
      card.appendChild(headRow);

      // 按真实报告字段逐条渲染：有值才显示，缺失或“无”直接隐藏，不出现占位文案
      var rows = [];
      var rowNo = 1;
      var mainAnswer = meaningfulReportText(item.mainAnswer);
      var quote = meaningfulReportText(item.quote);
      if (mainAnswer && (!quote || normalizeKey(mainAnswer) !== normalizeKey(quote))) {
        rows.push([(rowNo++) + ' 你的回答', mainAnswer, 'quote']);
      }
      if (quote) {
        rows.push([(rowNo++) + ' 原文依据', quote, 'quote']);
      }
      var reasonText = meaningfulReportText(item.reason);
      if (reasonText) {
        rows.push([(rowNo++) + ' 评价理由', reasonText, 'reason']);
      }
      var weakText = meaningfulReportText(item.weakPoint);
      if (weakText) {
        rows.push([(rowNo++) + ' 缺失内容', weakText, 'weak']);
      }
      var knowledgeText = meaningfulReportText(item.knowledge);
      if (knowledgeText) {
        rows.push([(rowNo++) + ' 知识条目', knowledgeText, 'knowledge']);
      }
      var sourceText = meaningfulReportText(item.source);
      if (sourceText) {
        rows.push([(rowNo++) + ' 来源', sourceText, 'muted']);
      }
      var suggestionText = meaningfulReportText(item.suggestion);
      if (suggestionText) {
        rows.push([(rowNo++) + ' 改进建议', suggestionText, 'advice']);
      }
      if (isScoreValue(item.score)) {
        var scoreText = Math.round(Number(item.score));
        if (isScoreValue(item.maxScore)) {
          scoreText += ' / ' + Math.round(Number(item.maxScore));
        }
        rows.push([(rowNo++) + ' 本题得分', scoreText, 'score']);
      }

      rows.forEach(function (row) {
        var rowNode = document.createElement('div');
        rowNode.className = 'evidence-row evidence-row--' + row[2];

        var labelNode = document.createElement('span');
        labelNode.className = 'evidence-label';
        labelNode.textContent = row[0];

        var valueNode = renderMarkdown(row[1], 'evidence-value');

        rowNode.appendChild(labelNode);
        rowNode.appendChild(valueNode);
        card.appendChild(rowNode);
      });

      // 优秀回答范例：仅在报告页、且后端返回了纯字符串 referenceAnswer 时才渲染
      var referenceBlock = referenceAnswerBlock(item.referenceAnswer);
      if (referenceBlock) {
        card.appendChild(referenceBlock);
      }

      // 追问分析：默认收起，点开看每轮问答与一句 AI 复盘提示；无追问时不渲染
      var fuBlock = followUpBlock(item.followUps);
      if (fuBlock) {
        card.appendChild(fuBlock);
      }

      list.appendChild(card);
    });

    section.appendChild(list);
    return section;
  }

  /** 去掉空白和常见标点，用于题目原文/考点的宽松匹配 */
  function normalizeKey(value) {
    return asText(value, '')
      .replace(/[\s，。！？、；：,.!?;:"'“”‘’（）()【】\[\]《》<>—\-]/g, '')
      .toLowerCase();
  }

  /**
   * 专项复练：定位 evidence 对应题目的 point，再从当前岗位题库筛同类题。
   * 真实模型的 weakPoint 往往是细粒度描述（如“微任务队列处理细节”），
   * 因此先用题目原文反查该题真实 point，找不到再退回 weakPoint 自身匹配。
   */
  async function startPractice(point, questionText, explicitJobId, evidenceItem) {
    if (state.busy) {
      return;
    }
    var target = asText(point, '').trim();
    var questionKey = normalizeKey(questionText);
    if (!target && !questionKey) {
      showToast('该题未标注考点，无法安排专项复练。');
      return;
    }
    var jobId = asText(explicitJobId, '').trim().toLowerCase() || asText(state.jobId, '').trim().toLowerCase();
    if (!jobId) {
      showToast('无法确定当前岗位，请返回岗位选择后重新开始面试。');
      return;
    }
    var jobName = JOB_NAME_FALLBACK[jobId] || (jobId === state.jobId ? state.jobName : jobId);

    try {
      var data = await apiFetch(ENDPOINTS.questions(jobId));
      var all = data && Array.isArray(data.questions)
        ? data.questions.filter(function (q) { return q && typeof q === 'object'; })
        : [];

      // 1) 用题目原文反查这道题的真实 point
      var pointKey = '';
      if (questionKey) {
        var matched = null;
        for (var i = 0; i < all.length; i++) {
          if (normalizeKey(all[i].question) === questionKey) {
            matched = all[i];
            break;
          }
        }
        if (matched) {
          pointKey = asText(matched.point, '').trim();
        }
      }
      // 2) 反查失败时，直接用 weakPoint 当考点
      if (!pointKey) {
        pointKey = target;
      }
      if (!pointKey) {
        showToast('未能确定本题考点，暂时无法安排同类题复练。');
        return;
      }

      var list = all.filter(function (q) {
        return asText(q.point, '').trim() === pointKey;
      });

      // 3) 仍无结果时做包含匹配，避免只因写法差异漏题
      if (!list.length) {
        var looseKey = normalizeKey(pointKey);
        list = all.filter(function (q) {
          var pointNorm = normalizeKey(q.point);
          return pointNorm && looseKey && (
            pointNorm === looseKey ||
            pointNorm.indexOf(looseKey) >= 0 ||
            looseKey.indexOf(pointNorm) >= 0
          );
        });
      }

      if (!list.length) {
        showToast('题库中暂未找到与「' + (target || pointKey) + '」对应的同类题。');
        return;
      }

      // 复盘上下文：把本题题干 / 回答 / 评分依据 / 原文证据 / 缺失点 / 追问一并带入复练会话
      // （若后端暂不支持上下文参数，至少在前端保留完整对象，界面注明“当前复盘基于本题记录”）
      var source = evidenceItem && typeof evidenceItem === 'object' ? evidenceItem : null;
      var reportView = state.reportView || {};
      var practiceEvidence = source ? {
        reportFile: asText(reportView.report && reportView.report.reportFile, '') ||
          asText(reportView.meta && reportView.meta.file, ''),
        question: asText(source.question, ''),
        questionId: asText(source.questionId, ''),
        weakPoint: asText(source.weakPoint, ''),
        verdict: asText(source.verdict, ''),
        reason: asText(source.reason, ''),
        knowledge: asText(source.knowledge, ''),
        suggestion: asText(source.suggestion, ''),
        mainAnswer: asText(source.mainAnswer, ''),
        quote: evidenceQuoteText(source),
        dimension: asText(source.dimension, ''),
        weakPoint: meaningfulReportText(source.weakPoint),
        scoreStatus: asText(source.scoreStatus, ''),
        followUps: Array.isArray(source.followUps) ? source.followUps.slice(0, 6) : []
      } : null;

      startInterview({ id: jobId, name: jobName }, {
        questions: list,
        practicePoint: pointKey,
        practiceEvidence: practiceEvidence,
        practiceSourceReportId: practiceEvidence ? practiceEvidence.reportFile : '',
        practiceSourceWeakPoint: practiceEvidence ? practiceEvidence.weakPoint : '',
        practiceSourceQuestion: practiceEvidence ? practiceEvidence.question : ''
      });
      showToast('已进入专项复练：' + pointKey + '（共 ' + list.length + ' 题）');
    } catch (err) {
      showToast('加载复练题目失败：' + ((err && err.message) || '未知错误'));
    }
  }

  /** 已作答题数（报告页进度摘要用） */
  function countAnswered() {
    var count = 0;
    Object.keys(state.answers).forEach(function (key) {
      var ans = state.answers[key];
      if (typeof ans === 'string' && ans.trim()) {
        count += 1;
      }
    });
    return count;
  }

  /* ===== 历史报告 ===== */
  async function loadHistory() {
    var box = el('history-list');
    box.textContent = '';
    box.appendChild(stateNode('正在加载历史报告…'));

    try {
      var data = await apiFetch(ENDPOINTS.reports, { action: 'load-report-list' });
      var files = data && Array.isArray(data.reports)
        ? data.reports.filter(function (f) { return typeof f === 'string' && f.trim(); })
        : [];
      state.historyFiles = files;

      box.textContent = '';
      if (!files.length) {
        box.appendChild(emptyStateBox(EMPTY_IMAGES.reports, '暂无历史报告。'));
        return;
      }

      files.forEach(function (file) {
        box.appendChild(historyButton(file));
      });
    } catch (err) {
      box.textContent = '';
      box.appendChild(errorNode(err, loadHistory));
    }
  }

  async function loadReportFiles(force) {
    if (!force && state.historyFiles.length) {
      return state.historyFiles;
    }
    try {
      var data = await apiFetch(ENDPOINTS.reports, { action: 'load-report-list' });
      state.historyFiles = data && Array.isArray(data.reports)
        ? data.reports.filter(function (f) { return typeof f === 'string' && f.trim(); })
        : [];
    } catch (err) {
      // 列表加载失败时保留旧缓存，不阻塞成长报告
    }
    return state.historyFiles;
  }

  function historyButton(file) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-item';
    btn.textContent = file;
    btn.title = '点击查看该报告';
    btn.addEventListener('click', function () {
      openHistoryReport(file, btn);
    });
    return btn;
  }

  async function openHistoryReport(file, btn) {
    if (btn) {
      btn.disabled = true;
    }
    try {
      var data = await apiFetch(ENDPOINTS.reportFile(file), { action: 'load-report' });
      renderReport(data, { source: 'history', file: file });
      showView('report');
    } catch (err) {
      showToast('读取历史报告失败：' + ((err && err.message) || '未知错误') +
        ' 可再次点击该报告重试。');
      loadHistory(); // 报告可能已被删除，刷新列表，避免继续点已失效的文件
    } finally {
      if (btn) {
        btn.disabled = false;
      }
    }
  }

  /* ===== 首页侧边目录 + 历史报告入口（仅展示，复用现有接口与报告详情渲染） ===== */
  var homeReturn = null;
  var homePage = 'home';
  var homeHistoryLoaded = false;
  var suppressHomeHash = false;
  var reportOrigin = '';
  var historyScrollY = 0;
  var HOME_HASH = { home: '#home', jobs: '#jobs', history: '#history', growth: '#growth' };
  var HASH_HOME = { '#home': 'home', '#jobs': 'jobs', '#history': 'history', '#growth': 'growth' };

  function setHomeNavActive(page) {
    var items = document.querySelectorAll('.home-nav-item');
    Array.prototype.forEach.call(items, function (btn) {
      var on = btn.getAttribute('data-home-page') === page;
      btn.classList.toggle('is-active', on);
      if (on) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  /** 更新 hash 但不触发 hashchange 里的路由逻辑 */
  function setHashSilently(hash) {
    if (location.hash === hash) {
      return;
    }
    suppressHomeHash = true;
    location.hash = hash;
    window.setTimeout(function () {
      suppressHomeHash = false;
    }, 0);
  }

  /** 只替换地址栏 hash，不新增历史记录（用于答题页 / 报告页 / 内部同步） */
  function replaceHashSilently(hash) {
    if (location.hash === hash || !window.history || !window.history.replaceState) {
      return;
    }
    window.history.replaceState(null, '', hash);
  }

  /** 切换首页内部页面：home / jobs / history */
  function setHomePage(page, options) {
    var opts = options || {};
    if (!HOME_HASH[page]) {
      page = 'home';
    }
    homePage = page;
    Array.prototype.forEach.call(document.querySelectorAll('.home-page'), function (sec) {
      sec.hidden = sec.getAttribute('data-page') !== page;
    });
    setHomeNavActive(page);
    if (!opts.silent) {
      setHashSilently(HOME_HASH[page]);
    }
    if (!opts.keepScroll) {
      window.scrollTo(0, 0);
    }
  }

  function isInterviewActive() {
    var view = el('view-interview');
    return !!view && !view.hidden;
  }

  function setupHomeSidebar() {
    var links = Array.prototype.slice.call(document.querySelectorAll('[data-home-page]'));
    if (!links.length) {
      return;
    }
    links.forEach(function (node) {
      node.addEventListener('click', function (event) {
        var page = node.getAttribute('data-home-page');
        if (!HOME_HASH[page]) {
          return;
        }
        if (node.tagName === 'A') {
          event.preventDefault();
        }
        if (state.busy) {
          showToast('正在等待 AI 返回，完成后再切换页面。');
          return;
        }
        if (confirmOpen) {
          return;
        }
        if (isInterviewActive()) {
          showToast('面试进行中，请先完成或重新选择岗位。');
          return;
        }
        if (page === 'growth') {
          openGrowth(false);
          return;
        }
        showView('jobs');
        setHomePage(page);
        if (page === 'history') {
          loadHomeHistory();
        }
      });
    });

    // 浏览器前进 / 后退：按 hash 恢复页面；面试进行中则拦截，避免丢失未提交内容
    window.addEventListener('hashchange', function () {
      if (suppressHomeHash) {
        return;
      }
      var page = HASH_HOME[location.hash];
      if (!page) {
        return;
      }
      if (isInterviewActive() && state.questions.length) {
        showToast('面试进行中，请先完成或重新选择岗位。');
        replaceHashSilently('#interview');
        return;
      }
      if (confirmOpen || state.busy) {
        replaceHashSilently(HOME_HASH[homePage]);
        return;
      }
      // 成长报告需要重新渲染聚合数据，走统一的 openGrowth 入口
      if (page === 'growth') {
        if (homePage === 'growth' && el('view-jobs') && !el('view-jobs').hidden) {
          return;
        }
        openGrowth(false, { keepHash: true });
        return;
      }
      if (page === homePage && el('view-jobs') && !el('view-jobs').hidden) {
        return;
      }
      showView('jobs', { keepHash: true });
      setHomePage(page, { silent: true });
      if (page === 'history') {
        loadHomeHistory();
      }
    });

    // 首次加载：有 #jobs / #history 时恢复到对应页面
    window.setTimeout(function () {
      var view = el('view-jobs');
      if (!view || view.hidden) {
        return;
      }
      var initial = HASH_HOME[location.hash];
      if (initial === 'growth') {
        openGrowth(false, { keepHash: true });
      } else if (initial) {
        setHomePage(initial, { silent: true, keepScroll: true });
        if (initial === 'history') {
          loadHomeHistory();
        }
      } else {
        setHomePage(homePage, { silent: true, keepScroll: true });
        // 刷新在 #interview / #report 上但已回到岗位页：清掉失效 hash，避免地址与页面不一致
        if (location.hash && !HASH_HOME[location.hash]) {
          replaceHashSilently(HOME_HASH[homePage]);
        }
      }
    }, 0);
  }

  function homeReportTimeText(item) {
    var d = item && item.createdAt ? new Date(item.createdAt) : parseReportTime(item && item.file);
    if (!d || isNaN(d.getTime())) {
      return '时间未知';
    }
    function pad(n) {
      return n < 10 ? '0' + n : String(n);
    }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function homeReportModeText(mode) {
    if (mode === 'real') {
      return '真实评分';
    }
    if (mode === 'demo') {
      return '演示模式';
    }
    if (mode === 'fallback') {
      return '兜底数据';
    }
    return mode ? asText(mode, '模式未知') : '模式未知';
  }

  function homeReportCard(item) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'home-report-card';
    card.title = '查看该历史报告';

    var head = document.createElement('span');
    head.className = 'home-report-head';

    var job = document.createElement('span');
    job.className = 'badge badge--current';
    job.textContent = JOB_NAME_FALLBACK[item.job] || asText(item.job, '未知岗位');

    var mode = document.createElement('span');
    mode.className = 'home-report-mode';
    mode.textContent = homeReportModeText(item.mode);

    var time = document.createElement('span');
    time.className = 'home-report-time';
    time.textContent = homeReportTimeText(item);

    head.appendChild(job);
    head.appendChild(mode);
    head.appendChild(time);

    var dims = document.createElement('span');
    dims.className = 'home-report-dims';
    var scores = item && item.scores ? item.scores : {};
    var dimFields = [
      ['technical', '技术正确性'],
      ['depth', '知识深度'],
      ['logic', '表达逻辑'],
      ['match', '岗位匹配度']
    ];
    var hasScore = dimFields.some(function (pair) {
      return typeof scores[pair[0]] === 'number' && scores[pair[0]] > 0;
    });
    if (hasScore) {
      dimFields.forEach(function (pair) {
        var cell = document.createElement('span');
        cell.className = 'home-report-dim';
        var value = scores[pair[0]];
        cell.textContent = pair[1] + ' ' + (typeof value === 'number' ? value : '—');
        dims.appendChild(cell);
      });
    } else {
      var none = document.createElement('span');
      none.className = 'home-report-dim home-report-dim--muted';
      none.textContent = '未评分';
      dims.appendChild(none);
    }

    var foot = document.createElement('span');
    foot.className = 'home-report-foot';
    var file = document.createElement('span');
    file.className = 'home-report-file';
    file.textContent = item.file;
    var cta = document.createElement('span');
    cta.className = 'home-report-cta';
    cta.textContent = '查看报告';
    foot.appendChild(file);
    foot.appendChild(cta);

    card.appendChild(head);
    card.appendChild(dims);
    card.appendChild(foot);

    card.addEventListener('click', function () {
      openHomeReport(item.file, card);
    });
    return card;
  }

  async function loadHomeHistory(force) {
    var box = el('home-history-list');
    if (!box) {
      return;
    }
    if (!force && homeHistoryLoaded) {
      return;
    }
    box.textContent = '';
    box.appendChild(stateNode('正在加载历史报告…'));

    try {
      var data = await apiFetch(ENDPOINTS.reportDetails, { action: 'load-report-list' });
      var items = data && Array.isArray(data.reports)
        ? data.reports.filter(function (item) {
          return item && typeof item.file === 'string' && item.file.trim();
        })
        : [];

      box.textContent = '';
      var sub = el('home-history-sub');
      if (sub) {
        sub.textContent = items.length
          ? '共 ' + items.length + ' 份 · 数据来自服务器报告目录，点击可查看完整报告'
          : '完成模拟面试后，可在这里回看评分、追问记录与改进建议。';
      }

      if (!items.length) {
        var empty = document.createElement('p');
        empty.className = 'home-history-empty';
        empty.textContent = '还没有历史报告。完成一次模拟面试后，可在这里查看评分、追问记录和改进建议。';
        box.appendChild(empty);
        return;
      }

      items.forEach(function (item) {
        box.appendChild(homeReportCard(item));
      });
      homeHistoryLoaded = true;
    } catch (err) {
      homeHistoryLoaded = false;
      box.textContent = '';
      box.appendChild(errorNode(err, loadHomeHistory));
    }
  }

  function openHomeReport(file, card) {
    reportOrigin = 'history';
    historyScrollY = window.scrollY || window.pageYOffset || 0;
    homeReturn = {
      y: historyScrollY,
      page: 'history'
    };
    openHistoryReport(file, card).finally(function () {
      var report = el('view-report');
      if (!report || report.hidden) {
        homeReturn = null;
        reportOrigin = '';
      }
    });
  }

  /* ===== 视图四：成长报告（纯前端聚合历史报告） ===== */
  var GROWTH_LIMIT = 30; // 最多读取最近 30 份
  var DIMENSION_ADVICE = {
    technical: '先把基础概念讲准：定义、边界与常见错误各准备一句，再补充原因。',
    depth: '从一个结论往下追两层：底层原理或机制，再加一个实际使用场景。',
    logic: '用「结论 → 关键点 → 例子」的结构作答，先给判断再展开。',
    match: '把回答落到岗位真实场景，说明你在项目中怎么用、为什么这样选。'
  };
  var WEAKPOINT_EXCLUDE = ['', '无', '未评估', '（无命中）', '无命中', '暂无', '—', '-', 'null', 'undefined'];

  /** 从文件名解析时间戳，解析不了就返回 null（如 sample.json） */
  function parseReportTime(file) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})\.json$/.exec(file || '');
    if (!m) {
      return null;
    }
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4]), Number(m[5]), Number(m[6]));
    return isNaN(d.getTime()) ? null : d;
  }

  /** 自然周的周一（周一至周日为一周） */
  function weekStartOf(date) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }

  function formatMonthDay(d) {
    return (d.getMonth() + 1) + '.' + d.getDate();
  }

  function weekLabelOf(start) {
    var end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return formatMonthDay(start) + '–' + formatMonthDay(end);
  }

  /** 把一份报告收敛成统计需要的结构，缺字段一律兜底 */
  function normalizeHistoryReport(file, raw) {
    var obj = (raw && typeof raw === 'object') ? raw : {};
    var scoresObj = (obj.scores && typeof obj.scores === 'object') ? obj.scores : null;
    var scores = null;
    if (scoresObj) {
      scores = {
        technical: asScore(scoresObj.technical),
        depth: asScore(scoresObj.depth),
        logic: asScore(scoresObj.logic),
        match: asScore(scoresObj.match)
      };
    }
    var evidence = Array.isArray(obj.evidence) ? obj.evidence : [];
    // 保留复练反查与复练前快照所需的轻量标量字段，最多 40 条，控制内存
    var evidenceBrief = evidence
      .filter(function (e) { return e && typeof e === 'object'; })
      .slice(0, 40)
      .map(function (e) {
        return {
          questionId: evidenceStableId(e),
          question: asText(e.question, '').trim(),
          weakPoint: asText(e.weakPoint, '').trim(),
          verdict: asText(e.verdict, '').trim(),
          reason: asText(e.reason, '').trim(),
          knowledge: asText(e.knowledge, '').trim(),
          score: isScoreValue(e.score) ? e.score : null,
          maxScore: declaredMaxScore(e),
          scoreStatus: asText(e.scoreStatus, '').trim(),
          answerStatus: asText(e.answerStatus, '').trim(),
          quote: asText(e.quote, ''),
          mainAnswer: asText(e.mainAnswer, '')
        };
      })
      .filter(function (e) { return e.question || e.weakPoint; });
    var reportTime = parseReportTime(file);
    var createdRaw = asText(obj.createdAt, '');
    if (createdRaw) {
      var createdDate = new Date(createdRaw);
      if (!isNaN(createdDate.getTime())) {
        reportTime = createdDate; // 优先使用报告内的创建时间
      }
    }
    return {
      file: file,
      time: reportTime,
      job: asText(obj.job, ''),
      mode: asText(obj.mode, 'unknown'),
      scores: scores,
      weaknesses: asList(obj.weaknesses),
      suggestions: asList(obj.suggestions),
      evidence: evidenceBrief,
      weakPoints: evidenceBrief
        .map(function (e) { return e.weakPoint; })
        .filter(Boolean)
    };
  }

  function avgScoresFor(list) {
    if (!Array.isArray(list) || !list.length) {
      return null;
    }
    var sums = { technical: 0, depth: 0, logic: 0, match: 0 };
    var count = 0;
    list.forEach(function (r) {
      if (!r || !r.scores) {
        return;
      }
      DIMENSIONS.forEach(function (dim) {
        sums[dim[0]] += r.scores[dim[0]];
      });
      count += 1;
    });
    if (!count) {
      return null;
    }
    var avg = {};
    DIMENSIONS.forEach(function (dim) {
      avg[dim[0]] = Math.round(sums[dim[0]] / count);
    });
    return avg;
  }

  function avgTotalFor(list) {
    var avg = avgScoresFor(list);
    if (!avg) {
      return 0;
    }
    var sum = DIMENSIONS.reduce(function (acc, dim) { return acc + avg[dim[0]]; }, 0);
    return Math.round(sum / DIMENSIONS.length);
  }

  function lowestDimensionOf(avg) {
    if (!avg) {
      return null;
    }
    var best = null;
    DIMENSIONS.forEach(function (dim) {
      var score = avg[dim[0]];
      if (!best || score < best.score) {
        best = { key: dim[0], name: dim[1], score: score };
      }
    });
    return best;
  }

  /** 读取并聚合历史报告：列表 → 最近 30 份 → 逐份读取（并发 4，失败跳过） */
  async function fetchGrowthData(force) {
    if (!force && state.growth) {
      return state.growth;
    }
    var detailData = await apiFetch(ENDPOINTS.reportDetails);
    var items = (detailData && Array.isArray(detailData.reports) ? detailData.reports : [])
      .filter(function (it) { return it && typeof it.file === 'string' && parseReportTime(it.file); });

    items.sort(function (a, b) { return parseReportTime(b.file) - parseReportTime(a.file); });
    items = items.slice(0, GROWTH_LIMIT);

    var reports = [];
    var skipped = 0;
    var cursor = 0;

    async function worker() {
      while (cursor < items.length) {
        var item = items[cursor++];
        if (!hasFullScores(item.scores)) {
          skipped += 1; // 缺四维分数的报告不参与统计
          continue;
        }
        try {
          // 详情只给四项摘要，弱项/建议仍需逐份读取正文
          var raw = await apiFetch(ENDPOINTS.reportFile(item.file));
          var norm = normalizeHistoryReport(item.file, raw);
          // 以 /api/reports/details 为准，避免老报告缺字段
          norm.job = asText(item.job, '');
          norm.mode = asText(item.mode, 'unknown');
          norm.scores = {
            technical: asScore(item.scores.technical),
            depth: asScore(item.scores.depth),
            logic: asScore(item.scores.logic),
            match: asScore(item.scores.match)
          };
          reports.push(norm);
        } catch (e) {
          skipped += 1; // 单份失败不影响整体
        }
      }
    }

    await Promise.all([worker(), worker(), worker(), worker()]);
    reports.sort(function (a, b) { return a.time - b.time; });

    var prevFilter = (state.growth && state.growth.jobFilter) || 'all';
    var prevGranularity = (state.growth && state.growth.granularity) || 'week';

    state.growth = {
      at: Date.now(),
      total: items.length,
      skipped: skipped,
      modes: countModesOf(reports),
      reports: reports,
      jobFilter: prevFilter,
      granularity: prevGranularity
    };
    return state.growth;
  }

  /** 统计各 mode 份数；未知 mode 归入 unknown */
  function countModesOf(reports) {
    var modes = { real: 0, demo: 0, fallback: 0, unknown: 0 };
    (reports || []).forEach(function (r) {
      if (modes[r.mode] === undefined) {
        modes.unknown += 1;
      } else {
        modes[r.mode] += 1;
      }
    });
    return modes;
  }

  function hasFullScores(scores) {
    if (!scores || typeof scores !== 'object') {
      return false;
    }
    return DIMENSIONS.every(function (dim) {
      return isFinite(Number(scores[dim[0]]));
    });
  }

  function filterReportsByJob(reports, filter) {
    var list = reports || [];
    if (!filter || filter === 'all') {
      return list.slice();
    }
    return list.filter(function (r) { return r.job === filter; });
  }

  function growthJobLabel(filter) {
    return filter === 'java' ? 'Java 后端' : (filter === 'web' ? 'Web 前端' : '全部');
  }

  function updateGrowthProgress(data) {
    var progress = el('growth-progress');
    if (!progress || !data) {
      return;
    }
    var filter = data.jobFilter || 'all';
    var visible = filterReportsByJob(data.reports, filter);
    var stamp = new Date(data.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    progress.textContent = '已统计 ' + data.reports.length + ' 份 · ' + growthJobLabel(filter) + ' ' +
      visible.length + ' 份 · 更新于 ' + stamp;
  }

  /* ===== 复练会话本地存储（最小字段：不含答案、语音、报告全文） ===== */
  var PRACTICE_STORE_KEY = 'aiMockInterview.practiceSessions.v1';
  var PRACTICE_STORE_LIMIT = 20;
  var PRACTICE_ACTIVE_HOURS = 24;
  var practiceStoreWarned = false;
  var practiceStoreCorrupted = false;

  function isoNow() {
    return new Date().toISOString();
  }

  function practiceStoreRead() {
    try {
      var raw = window.localStorage.getItem(PRACTICE_STORE_KEY);
      if (!raw) {
        return { version: 1, sessions: [] };
      }
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.sessions)) {
        throw new Error('bad shape');
      }
      return parsed;
    } catch (err) {
      practiceStoreCorrupted = true;
      // 隔离损坏数据：删除无法解析的键，避免每次读取都失败；删除失败说明存储本身不可用
      var removable = false;
      try {
        window.localStorage.removeItem(PRACTICE_STORE_KEY);
        removable = true;
      } catch (e) {
        removable = false;
      }
      recordDiagnostic('practice-store-read', {
        path: PRACTICE_STORE_KEY,
        code: (err && err.name) || 'READ_FAILED',
        message: '本地复练记录读取失败，已改用临时记录'
      });
      if (!practiceStoreWarned) {
        practiceStoreWarned = true;
        showToast(removable
          ? '本地复练记录已损坏，已重置该缓存（不影响本次面试）。'
          : '浏览器本地存储不可用（可能是隐私模式），复练记录仅保存在当前页面。');
      }
      return { version: 1, sessions: [] };
    }
  }

  function practiceStoreWrite(store) {
    try {
      var sessions = (store.sessions || []).filter(function (s) { return s && typeof s === 'object'; });
      // 受保护记录：进行中的会话、已关联新报告的完成会话、当前会话
      var protectedIds = Object.create(null);
      sessions.forEach(function (s) {
        if (s.status === 'active' || (s.status === 'completed' && s.newReportId)) {
          protectedIds[s.sessionId] = true;
        }
      });
      if (state.practiceSession && state.practiceSession.sessionId) {
        protectedIds[state.practiceSession.sessionId] = true;
      }

      var keptIds = Object.create(null);
      var protectedCount = 0;
      sessions.forEach(function (s) {
        if (protectedIds[s.sessionId]) {
          keptIds[s.sessionId] = true;
          protectedCount += 1;
        }
      });

      // 受保护记录超过上限时不删除受保护记录，按需扩大上限（避免丢 active / 可用于对比的完成记录）
      var limit = Math.max(PRACTICE_STORE_LIMIT, protectedCount);
      var rest = sessions.filter(function (s) { return !protectedIds[s.sessionId]; });
      var keepQuota = Math.max(0, limit - protectedCount);
      if (keepQuota > 0) {
        // 只从非保护记录中淘汰最旧记录，保留最新 keepQuota 条
        rest.slice(-keepQuota).forEach(function (s) {
          keptIds[s.sessionId] = true;
        });
      } else {
        // keepQuota 为 0：受保护记录已达或超过上限。
        // 为避免误删 active / 已关联报告 / 当前会话，暂不淘汰，直接保留全部记录；
        // 这里刻意不走 slice(-0)（slice(-0) 等于 slice(0)，语义容易被误解）。
        rest.forEach(function (s) {
          keptIds[s.sessionId] = true;
        });
      }

      var result = sessions.filter(function (s) { return keptIds[s.sessionId]; });
      // 兜底：当前会话必须在写入结果中
      if (state.practiceSession && state.practiceSession.sessionId &&
          !keptIds[state.practiceSession.sessionId]) {
        result.push(state.practiceSession);
      }

      window.localStorage.setItem(PRACTICE_STORE_KEY, JSON.stringify({ version: 1, sessions: result }));
      return true;
    } catch (err) {
      var quota = err && (err.name === 'QuotaExceededError' || err.code === 22 ||
        err.code === 1014 || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      recordDiagnostic('practice-store-write', {
        path: PRACTICE_STORE_KEY,
        code: quota ? 'QUOTA_EXCEEDED' : ((err && err.name) || 'WRITE_FAILED'),
        message: quota ? '本地存储空间不足' : '本地存储不可用'
      });
      if (!practiceStoreWarned) {
        practiceStoreWarned = true;
        showToast(quota
          ? '浏览器本地存储空间不足，复练记录未保存；继续答题时会再次尝试。'
          : '复练记录保存失败（浏览器存储不可用，可能是隐私模式），本次面试仍可继续。');
      }
      return false;
    }
  }

  function newPracticeSessionId() {
    return 'practice-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }

  /** 题干规范化：仅用于生成临时 ID 与匹配，不改变展示文本 */
  function normalizeQuestionText(text) {
    return asText(text, '')
      .replace(/[\uFF01-\uFF5E]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
      })
      .replace(/\u3000/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[，。！？、；：""''《》〈〉（）()【】\[\]{}<>·…—\-_,.!?;:'"`~@#$%^&*+=|\\/]/g, '');
  }

  function hashQuestionText(text) {
    var s = normalizeQuestionText(text);
    var h = 5381;
    var i;
    for (i = 0; i < s.length; i += 1) {
      h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    }
    return 'q-' + h.toString(36);
  }

  function questionStableId(q) {
    var id = asText(q && (q.questionId || q.question_id || q.id || q.code), '');
    return id || hashQuestionText(q && q.question);
  }

  /** 只保存题目可取得的字段，缺失一律空字符串 / null，不编造 */
  function questionRecordOf(q, point) {
    return {
      questionId: questionStableId(q),
      questionText: asText(q && q.question, ''),
      point: asText(q && q.point, '') || asText(point, ''),
      topic: asText(q && q.topic, ''),
      category: asText(q && q.category, ''),
      knowledge: asText(q && q.knowledge, ''),
      difficulty: (q && q.difficulty !== undefined && q.difficulty !== null) ? String(q.difficulty) : null,
      source: (q && q.source !== undefined && q.source !== null) ? String(q.source) : null
    };
  }

  function savePracticeSession(session) {
    if (!session) {
      return null;
    }
    var store = practiceStoreRead();
    var index = -1;
    store.sessions.forEach(function (item, i) {
      if (item && item.sessionId === session.sessionId) {
        index = i;
      }
    });
    if (index >= 0) {
      store.sessions[index] = session;
    } else {
      store.sessions.push(session);
    }
    practiceStoreWrite(store);
    state.practiceSession = session;
    state.practiceSessionId = session.sessionId;
    return session;
  }

  function updatePracticeSession(patch) {
    if (!state.practiceSession) {
      return null;
    }
    var session = state.practiceSession;
    Object.keys(patch || {}).forEach(function (key) {
      session[key] = patch[key];
    });
    session.updatedAt = isoNow();
    return savePracticeSession(session);
  }

  function listPracticeSessions() {
    return practiceStoreRead().sessions.filter(function (s) {
      return s && typeof s === 'object' && typeof s.sessionId === 'string';
    });
  }

  /** 未完成且时间未过期的复练会话（默认 24 小时内） */
  function findActivePracticeSession() {
    var now = Date.now();
    var items = listPracticeSessions().filter(function (s) {
      if (s.status !== 'active') {
        return false;
      }
      var t = Date.parse(s.updatedAt || s.createdAt || '');
      return isFinite(t) && (now - t) < PRACTICE_ACTIVE_HOURS * 3600 * 1000;
    });
    items.sort(function (a, b) {
      return Date.parse(b.updatedAt || b.createdAt || '') - Date.parse(a.updatedAt || a.createdAt || '');
    });
    return items[0] || null;
  }

  /** 同一岗位 + 同一薄弱点的最近一次已完成复练 */
  function findCompletedSession(job, weakPoint) {
    var target = asText(weakPoint, '');
    if (!target) {
      return null;
    }
    var items = listPracticeSessions().filter(function (s) {
      return s.status === 'completed' && s.job === job && s.sourceWeakPoint === target;
    });
    items.sort(function (a, b) {
      return Date.parse(b.completedAt || b.updatedAt || '') - Date.parse(a.completedAt || a.updatedAt || '');
    });
    return items[0] || null;
  }

  function findSessionByReport(reportId) {
    if (!reportId) {
      return null;
    }
    var items = listPracticeSessions().filter(function (s) {
      return s.status === 'completed' && s.newReportId === reportId;
    });
    return items[0] || null;
  }

  function formatSessionTime(value) {
    var t = Date.parse(value || '');
    if (!isFinite(t)) {
      return '';
    }
    var d = new Date(t);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ===== 历史薄弱点定向复练（前端轻量闭环，不改后端接口） ===== */
  var GROWTH_PRACTICE_MAX_POINTS = 3;
  var GROWTH_PRACTICE_MAX_QUESTIONS = 5;
  var jobQuestionsCache = Object.create(null);

  function loadJobQuestions(job) {
    if (jobQuestionsCache[job]) {
      return Promise.resolve(jobQuestionsCache[job]);
    }
    return apiFetch(ENDPOINTS.questions(job)).then(function (data) {
      var list = data && Array.isArray(data.questions)
        ? data.questions.filter(function (q) {
          return q && typeof q === 'object' && asText(q.question, '').trim();
        })
        : [];
      jobQuestionsCache[job] = list;
      return list;
    });
  }

  function ensureGrowthQuestions(filter, done) {
    if (filter !== 'java' && filter !== 'web') {
      done();
      return;
    }
    loadJobQuestions(filter).then(done, done);
  }

  function isUsableWeakPoint(text) {
    var t = asText(text, '').trim();
    if (!t || WEAKPOINT_EXCLUDE.indexOf(t) >= 0) {
      return false;
    }
    return !/^(无|未评估|无命中|（无命中）|\(无命中\)|空|暂无)$/.test(t);
  }

  /**
   * 薄弱方向关键词 → 题库关键词规则。
   * evidence 命中任一“方向词”后，题库题干必须同时命中每组 bank 词之一，才算可靠匹配；
   * 规则是白名单式的，不会因为单个常见词就误匹配。
   */
  var PRACTICE_KEYWORD_RULES = [
    {
      // “HashMap 扩容机制 / 哈希表扩容 / 扩容机制”归并为同一核心考点
      evidence: ['扩容机制', '哈希表扩容', 'hashmap扩容', 'rehash', 'resize', '扩容'],
      bank: [['扩容'], ['hashmap', '哈希表', '哈希']]
    },
    {
      evidence: ['哈希冲突', 'hash冲突', '散列冲突'],
      bank: [['冲突'], ['hashmap', '哈希表', '哈希']]
    },
    {
      evidence: ['事件循环', 'eventloop', '微任务', '宏任务'],
      bank: [['事件循环']]
    }
  ];

  /** 匹配用归一化：去空白、标点、括号、引号，统一小写 */
  function normalizeMatchText(text) {
    return asText(text, '')
      .toLowerCase()
      .replace(/[\s\u3000]/g, '')
      .replace(/[，。！？、；：""''《》〈〉（）()【】\[\]{}<>·…—\-_,.!?;:'"`~@#$%^&*+=|\\/]/g, '');
  }

  /** 历史 evidence.question 与题库题干反查：精确 → 包含 → 明确关键词规则 */
  function matchQuestionPoint(bank, questionText, weakPointText) {
    var target = asText(questionText, '').trim();
    var targetNorm = normalizeMatchText(target);
    var weakNorm = normalizeMatchText(weakPointText);
    if (!targetNorm && !weakNorm) {
      return null;
    }

    var i;
    // 1) 精确（trim 后逐字相等）
    for (i = 0; i < bank.length; i += 1) {
      if (target && bank[i].question === target) {
        return bank[i];
      }
    }
    // 2) 归一化后相等 / 互相包含
    if (targetNorm) {
      for (i = 0; i < bank.length; i += 1) {
        if (bank[i].norm === targetNorm) {
          return bank[i];
        }
      }
      for (i = 0; i < bank.length; i += 1) {
        if (bank[i].norm.indexOf(targetNorm) >= 0 || targetNorm.indexOf(bank[i].norm) >= 0) {
          return bank[i];
        }
      }
    }

    // 3) 明确关键词规则：方向词 + 题库关键词双重命中
    var signature = targetNorm + '|' + weakNorm;
    var best = null;
    var bestScore = 0;
    PRACTICE_KEYWORD_RULES.forEach(function (rule) {
      var hitTerm = '';
      rule.evidence.forEach(function (term) {
        var normTerm = normalizeMatchText(term);
        if (normTerm && signature.indexOf(normTerm) >= 0 && normTerm.length > hitTerm.length) {
          hitTerm = normTerm;
        }
      });
      if (!hitTerm) {
        return;
      }
      bank.forEach(function (item) {
        var allGroupsHit = rule.bank.every(function (group) {
          return group.some(function (term) {
            return item.norm.indexOf(normalizeMatchText(term)) >= 0;
          });
        });
        if (!allGroupsHit) {
          return;
        }
        // 方向词越长越具体，优先级越高
        var score = hitTerm.length;
        if (score > bestScore) {
          best = item;
          bestScore = score;
        }
      });
    });
    return best;
  }

  /** 按筛选后的报告聚合历史薄弱点 → 题库考点 → 复练题集；无映射返回 null */
  function buildGrowthPractice(reports, job) {
    if (job !== 'java' && job !== 'web') {
      return null;
    }
    var bank = (jobQuestionsCache[job] || []).map(function (q) {
      return {
        question: asText(q.question, '').trim(),
        norm: normalizeMatchText(q.question),
        point: asText(q.point, '').trim(),
        ref: q
      };
    }).filter(function (q) { return q.question; });
    if (!bank.length) {
      return null;
    }

    var pointCounter = {};
    var weakPointPoints = Object.create(null); // weakPoint -> { point: 次数 }
    var pointSources = Object.create(null);    // point -> 复练前证据
    var weakPointSources = Object.create(null); // weakPoint -> 复练前证据

    reports.forEach(function (r) {
      // 只统计真实模式，且报告岗位必须与当前筛选岗位一致
      if (r.mode !== 'real' || r.job !== job) {
        return;
      }
      (r.evidence || []).forEach(function (ev) {
        if (!isUsableWeakPoint(ev.weakPoint)) {
          return;
        }
        var hit = matchQuestionPoint(bank, ev.question, ev.weakPoint);
        if (!hit || !hit.point) {
          return;
        }
        pointCounter[hit.point] = (pointCounter[hit.point] || 0) + 1;
        if (!weakPointPoints[ev.weakPoint]) {
          weakPointPoints[ev.weakPoint] = Object.create(null);
        }
        var map = weakPointPoints[ev.weakPoint];
        map[hit.point] = (map[hit.point] || 0) + 1;

        var evidenceRef = {
          reportFile: asText(r.file, ''),
          questionId: evidenceStableId(ev),
          weakPoint: ev.weakPoint,
          question: ev.question,
          verdict: asText(ev.verdict, ''),
          reason: asText(ev.reason, ''),
          knowledge: asText(ev.knowledge, ''),
          score: isScoreValue(ev.score) ? ev.score : null,
          maxScore: declaredMaxScore(ev),
          scoreStatus: asText(ev.scoreStatus, ''),
          answerStatus: asText(ev.answerStatus, ''),
          quote: asText(ev.quote, ''),
          mainAnswer: asText(ev.mainAnswer, '')
        };
        if (!pointSources[hit.point]) {
          pointSources[hit.point] = evidenceRef;
        }
        if (!weakPointSources[ev.weakPoint]) {
          weakPointSources[ev.weakPoint] = evidenceRef;
        }
      });
    });

    var topPoints = Object.keys(pointCounter)
      .sort(function (a, b) { return pointCounter[b] - pointCounter[a]; })
      .slice(0, GROWTH_PRACTICE_MAX_POINTS);

    function questionsForPoints(points) {
      var picked = [];
      points.forEach(function (point) {
        bank.forEach(function (q) {
          if (picked.length >= GROWTH_PRACTICE_MAX_QUESTIONS || q.point !== point) {
            return;
          }
          if (picked.some(function (p) { return p.question === q.question; })) {
            return;
          }
          picked.push(q);
        });
      });
      return picked;
    }

    var allQuestions = questionsForPoints(topPoints);
    if (!topPoints.length || !allQuestions.length) {
      return null;
    }

    return {
      job: job,
      points: topPoints.filter(function (point) {
        return allQuestions.some(function (q) { return q.point === point; });
      }),
      questions: allQuestions,
      pointCounter: pointCounter,
      weakPointPoints: weakPointPoints,
      pointSources: pointSources,
      weakPointSources: weakPointSources
    };
  }

  /** 单个努力方向 → 可复练的考点与题目（无法映射返回 null） */
  function practiceForWeakPoint(practice, weakPoint) {
    if (!practice) {
      return null;
    }
    var map = practice.weakPointPoints[weakPoint];
    if (!map) {
      return null;
    }
    var points = Object.keys(map)
      .sort(function (a, b) { return map[b] - map[a]; })
      .filter(function (point) {
        return practice.questions.some(function (q) { return q.point === point; });
      });
    if (!points.length) {
      return null;
    }
    var list = practice.questions.filter(function (q) {
      return points.indexOf(q.point) >= 0;
    }).slice(0, GROWTH_PRACTICE_MAX_QUESTIONS);
    if (!list.length) {
      return null;
    }
    return { points: points, questions: list, source: practice.weakPointSources[weakPoint] || null };
  }

  function startGrowthPractice(practice, only, options) {
    if (!practice) {
      return;
    }
    var opts = options || {};
    var points = only ? only.points : practice.points;
    var questions = only ? only.questions : practice.questions;
    if (!points.length || !questions.length) {
      return;
    }
    var source = opts.source || (only && only.source) ||
      (practice.pointSources ? practice.pointSources[points[0]] : null) || null;
    var texts = questions.map(function (q) { return asText(q.question, '').trim(); }).filter(Boolean);
    var records = questions.map(function (q) {
      return questionRecordOf(q.ref, q.point || points[0]);
    });
    var sourceTime = source && source.reportFile ? parseReportTime(source.reportFile) : null;

    var now = isoNow();
    var session = {
      sessionId: newPracticeSessionId(),
      createdAt: now,
      updatedAt: now,
      status: 'active',
      job: practice.job,
      practiceKind: 'growth',
      practiceSource: opts.manual ? 'manual' : 'auto',
      sourceReportId: source ? asText(source.reportFile, '') : '',
      sourceReportCreatedAt: sourceTime ? sourceTime.toISOString() : null,
      sourceWeakPoint: asText(opts.weakPoint, '') || (source ? asText(source.weakPoint, '') : ''),
      sourceEvidenceQuestion: source ? asText(source.question, '') : '',
      // 会话内保留原证据快照，刷新/恢复后仍能展示真实结论、理由与分数（不依赖后端）
      sourceEvidence: source ? {
        reportFile: asText(source.reportFile, ''),
        questionId: asText(source.questionId, ''),
        weakPoint: asText(source.weakPoint, ''),
        question: asText(source.question, ''),
        verdict: asText(source.verdict, ''),
        reason: asText(source.reason, ''),
        knowledge: asText(source.knowledge, ''),
        score: isScoreValue(source.score) ? source.score : null,
        maxScore: declaredMaxScore(source),
        scoreStatus: asText(source.scoreStatus, ''),
        answerStatus: asText(source.answerStatus, ''),
        quote: asText(source.quote, ''),
        mainAnswer: asText(source.mainAnswer, '')
      } : null,
      sourceDirectionType: asText(opts.directionType, '') ||
        ((source && source.weakPoint) ? 'weakpoint' : 'auto'),
      practicePoint: points.join('、'),
      practiceTopic: asText(opts.topic, '') || points[0],
      selectedQuestions: records,
      selectedQuestionTexts: texts,
      originalSelectedQuestionTexts: texts.slice(),
      missingQuestionCount: 0,
      currentIndex: 0,
      answeredIndexes: [],
      skippedIndexes: [],
      answeredCount: 0,
      completedAt: null,
      newReportId: null,
      newReportCreatedAt: null,
      comparisonAvailable: false,
      comparisonNote: '当前报告没有逐题分数，只比较作答状态、结论、命中知识和扣分理由'
    };
    savePracticeSession(session);

    startInterview(
      { id: practice.job, name: JOB_NAME_FALLBACK[practice.job] || practice.job },
      {
        questions: questions.map(function (q) { return q.ref; }),
        practicePoint: points.join('、'),
        practiceKind: 'growth',
        practiceSource: opts.manual ? 'manual' : 'auto',
        practiceTopic: asText(opts.topic, '') || points[0],
        practiceQuestionTexts: texts,
        practiceEvidence: source,
        practiceSourceReportId: source ? asText(source.reportFile, '') : '',
        practiceSourceWeakPoint: session.sourceWeakPoint,
        practiceSourceQuestion: source ? asText(source.question, '') : '',
        practicePointTotal: opts.pointTotal || questions.length,
        practiceSession: session
      }
    );
  }

  async function openGrowth(force, options) {
    var opts = options || {};
    // 成长报告已是首页视图内的独立页面：先切回岗位视图，再切到 growth 页
    showView('jobs', { keepHash: !!opts.keepHash });
    setHomePage('growth', { silent: !!opts.keepHash });
    var root = el('growth-root');
    var progress = el('growth-progress');
    var refreshBtn = el('btn-growth-refresh');

    progress.textContent = '正在读取历史报告…';
    root.textContent = '';
    root.appendChild(stateNode('正在读取历史报告并聚合…'));
    if (refreshBtn) {
      refreshBtn.disabled = true;
    }

    try {
      await loadReportFiles();
      var data = await fetchGrowthData(force);
      var filter = data.jobFilter || 'all';
      if (filter === 'java' || filter === 'web') {
        // 定向复练需要当前岗位题库做考点反查；失败不阻塞成长报告渲染
        await loadJobQuestions(filter).catch(function () {});
      }
      updateGrowthProgress(data);
      renderGrowth(data);
    } catch (err) {
      progress.textContent = '';
      root.textContent = '';
      root.appendChild(errorNode(err, function () { openGrowth(true); }));
    } finally {
      if (refreshBtn) {
        refreshBtn.disabled = false;
      }
    }
  }

  var GROWTH_GRANULARITIES = [['day', '天'], ['week', '周'], ['month', '月']];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function granularityUnitOf(granularity) {
    return granularity === 'day' ? '日' : (granularity === 'month' ? '月' : '周');
  }

  /** 按天 / 自然周（周一至周日）/ 月分组；主曲线只用 mode=real 的报告 */
  function buildPeriodBuckets(reports, granularity) {
    var mode = (granularity === 'day' || granularity === 'month') ? granularity : 'week';
    var map = new Map();
    (reports || []).forEach(function (r) {
      var date = r.time instanceof Date ? r.time : new Date(r.time);
      if (!date || isNaN(date.getTime())) {
        return;
      }
      var start;
      var key;
      var label;
      var shortLabel;
      if (mode === 'day') {
        start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        key = 'd' + start.getTime();
        label = start.getFullYear() + '-' + pad2(start.getMonth() + 1) + '-' + pad2(start.getDate());
        shortLabel = pad2(start.getMonth() + 1) + '-' + pad2(start.getDate());
      } else if (mode === 'month') {
        start = new Date(date.getFullYear(), date.getMonth(), 1);
        key = 'm' + start.getTime();
        label = start.getFullYear() + '年' + (start.getMonth() + 1) + '月';
        shortLabel = start.getFullYear() + '-' + pad2(start.getMonth() + 1);
      } else {
        start = weekStartOf(date);
        key = 'w' + start.getTime();
        label = weekLabelOf(start);
        shortLabel = label;
      }
      if (!map.has(key)) {
        map.set(key, {
          start: start,
          label: label,
          shortLabel: shortLabel,
          granularity: mode,
          all: [],
          real: []
        });
      }
      var bucket = map.get(key);
      bucket.all.push(r);
      if (r.mode === 'real') {
        bucket.real.push(r);
      }
    });
    var periods = Array.from(map.values()).sort(function (a, b) { return a.start - b.start; });
    periods.forEach(function (p) {
      p.avg = avgScoresFor(p.real);
      p.total = p.real.length ? avgTotalFor(p.real) : 0;
    });
    return periods;
  }

  function growthPanel(title) {
    var section = document.createElement('section');
    section.className = 'panel';
    section.appendChild(panelTitle(title));
    return section;
  }

  /* ===== 复练会话恢复入口 ===== */
  function completedSessionsFor(job, weakPoint) {
    var target = asText(weakPoint, '');
    if (!target) {
      return [];
    }
    var items = listPracticeSessions().filter(function (s) {
      return s.status === 'completed' && s.job === job && s.sourceWeakPoint === target;
    });
    items.sort(function (a, b) {
      return Date.parse(b.completedAt || b.updatedAt || '') - Date.parse(a.completedAt || a.updatedAt || '');
    });
    return items;
  }

  function abandonPracticeSession(session) {
    if (!session) {
      return;
    }
    var latest = listPracticeSessions().filter(function (s) {
      return s.sessionId === session.sessionId;
    })[0] || session;
    latest.status = 'abandoned';
    latest.updatedAt = isoNow();
    savePracticeSession(latest);
    if (state.practiceSession && state.practiceSession.sessionId === latest.sessionId) {
      state.practiceSession = null;
      state.practiceSessionId = '';
    }
    refreshJobsResumeCard();
    if (state.growth) {
      renderGrowth(state.growth);
    }
  }

  /** 岗位页恢复卡片：按最新 localStorage 重建，放弃 / 完成 / 关联后立即刷新 */
  function refreshJobsResumeCard() {
    var jobsView = el('view-jobs');
    if (!jobsView) {
      return;
    }
    var host = jobsView.querySelector('.practice-resume-host');
    if (!host) {
      host = document.createElement('div');
      host.className = 'practice-resume-host';
      jobsView.insertBefore(host, jobsView.firstChild);
    }
    host.textContent = '';

    if (practiceStoreCorrupted) {
      var storeWarn = document.createElement('p');
      storeWarn.className = 'practice-store-warn';
      storeWarn.textContent = '复练记录读取失败（本地存储内容损坏），已改用临时记录；不影响本次面试与成长报告。';
      host.appendChild(storeWarn);
    }

    var active = findActivePracticeSession();
    if (active) {
      host.appendChild(practiceResumePanel(active));
    }
  }

  async function resumePracticeSession(session) {
    if (!session || !session.sessionId) {
      showToast('复练记录无效，无法继续。');
      return false;
    }
    // 以最新 localStorage 为准，避免使用页面内存中的过期对象
    var latest = listPracticeSessions().filter(function (s) {
      return s.sessionId === session.sessionId;
    })[0] || null;
    if (!latest) {
      showToast('复练记录不存在或已被清理。');
      refreshJobsResumeCard();
      return false;
    }
    if (latest.status !== 'active') {
      showToast('该复练已结束或已放弃，不能继续。');
      refreshJobsResumeCard();
      if (state.growth) {
        renderGrowth(state.growth);
      }
      return false;
    }
    var updatedAt = Date.parse(latest.updatedAt || latest.createdAt || '');
    if (!isFinite(updatedAt) || (Date.now() - updatedAt) > PRACTICE_ACTIVE_HOURS * 3600 * 1000) {
      latest.status = 'abandoned';
      latest.updatedAt = isoNow();
      savePracticeSession(latest);
      showToast('该复练已超过可恢复时间，已标记为放弃。');
      refreshJobsResumeCard();
      if (state.growth) {
        renderGrowth(state.growth);
      }
      return false;
    }

    var job = asText(latest.job, '');
    if (job !== 'java' && job !== 'web') {
      showToast('复练记录的岗位不可用，请重新开始。');
      return false;
    }
    var bank;
    try {
      bank = await loadJobQuestions(job);
    } catch (err) {
      showToast('题库加载失败，暂无法继续上次复练。');
      return false;
    }
    var byText = Object.create(null);
    bank.forEach(function (q) {
      var key = normalizeQuestionText(q.question);
      if (key && !byText[key]) {
        byText[key] = q;
      }
    });

    var originalTexts = Array.isArray(latest.selectedQuestionTexts) ? latest.selectedQuestionTexts.slice() : [];
    var questions = [];
    originalTexts.forEach(function (text) {
      var hit = byText[normalizeQuestionText(text)];
      if (hit) {
        questions.push(hit);
      }
    });
    var missingCount = originalTexts.length - questions.length;
    if (!questions.length) {
      showToast('原选择题目在当前题库中不存在，无法恢复；请重新选择考点。');
      if (state.growth) {
        renderGrowth(state.growth);
      }
      return false;
    }
    if (missingCount > 0) {
      showToast('原选择中有 ' + missingCount + ' 道题在当前题库中不存在，已跳过。');
    }

    // 有效题目写回 session，保证来源卡片、进度与面试题数一致
    var validRecords = questions.map(function (q) {
      return questionRecordOf(q, latest.practicePoint);
    });
    var maxIndex = questions.length - 1;
    var answeredIndexes = (Array.isArray(latest.answeredIndexes) ? latest.answeredIndexes : [])
      .filter(function (idx) { return typeof idx === 'number' && idx >= 0 && idx <= maxIndex; });
    var skippedIndexes = (Array.isArray(latest.skippedIndexes) ? latest.skippedIndexes : [])
      .filter(function (idx) {
        return typeof idx === 'number' && idx >= 0 && idx <= maxIndex &&
          answeredIndexes.indexOf(idx) === -1;
      });
    var restoredIndex = Math.min(Math.max(Number(latest.currentIndex) || 0, 0), maxIndex);

    // 刷新后内存里没有当前会话，直接写回最新对象并挂到 state，避免 updatePracticeSession 空转
    latest.selectedQuestions = validRecords;
    latest.selectedQuestionTexts = validRecords.map(function (r) { return r.questionText; });
    latest.originalSelectedQuestionTexts = originalTexts;
    latest.missingQuestionCount = missingCount;
    latest.currentIndex = restoredIndex;
    latest.answeredIndexes = answeredIndexes;
    latest.skippedIndexes = skippedIndexes;
    latest.answeredCount = answeredIndexes.length;
    latest.updatedAt = isoNow();
    savePracticeSession(latest);

    startInterview(
      { id: job, name: JOB_NAME_FALLBACK[job] || job },
      {
        questions: questions,
        practicePoint: latest.practicePoint,
        practiceKind: 'growth',
        practiceSource: latest.practiceSource,
        practiceTopic: latest.practiceTopic,
        practiceQuestionTexts: validRecords.map(function (r) { return r.questionText; }),
        practiceEvidence: (latest.sourceEvidence && typeof latest.sourceEvidence === 'object')
          ? latest.sourceEvidence
          : (latest.sourceEvidenceQuestion ? {
            reportFile: latest.sourceReportId,
            weakPoint: latest.sourceWeakPoint,
            question: latest.sourceEvidenceQuestion,
            verdict: '',
            reason: '',
            knowledge: ''
          } : null),
        practiceSourceReportId: latest.sourceReportId,
        practiceSourceWeakPoint: latest.sourceWeakPoint,
        practiceSourceQuestion: latest.sourceEvidenceQuestion,
        practicePointTotal: validRecords.length,
        practiceSession: state.practiceSession,
        startIndex: restoredIndex
      }
    );
    return true;
  }

  function practiceResumePanel(session) {
    var section = document.createElement('section');
    section.className = 'panel practice-resume';

    var head = document.createElement('div');
    head.className = 'practice-resume-head';
    var title = document.createElement('strong');
    title.textContent = '继续上次复练';
    head.appendChild(title);
    var time = document.createElement('span');
    time.className = 'practice-resume-time';
    time.textContent = formatSessionTime(session.updatedAt || session.createdAt);
    head.appendChild(time);
    section.appendChild(head);

    var text = document.createElement('p');
    text.className = 'practice-resume-text';
    text.textContent = (JOB_NAME_FALLBACK[session.job] || session.job || '未知岗位') +
      ' · 考点「' + asText(session.practicePoint, '未记录') + '」· ' +
      ((session.selectedQuestionTexts || []).length) + ' 题';
    section.appendChild(text);

    if (session.missingQuestionCount > 0) {
      var missingNote = document.createElement('p');
      missingNote.className = 'practice-resume-warn';
      missingNote.textContent = '原选择中有 ' + session.missingQuestionCount +
        ' 道题在当前题库中不存在，已跳过。';
      section.appendChild(missingNote);
    }

    // 题库已缓存时先判断可恢复题数；全部缺失则禁用恢复入口
    var cachedBank = jobQuestionsCache[session.job] || [];
    var matchable = null;
    if (cachedBank.length) {
      var cachedTexts = Object.create(null);
      cachedBank.forEach(function (q) {
        var key = normalizeQuestionText(q.question);
        if (key) {
          cachedTexts[key] = true;
        }
      });
      matchable = (session.selectedQuestionTexts || []).filter(function (t) {
        return cachedTexts[normalizeQuestionText(t)];
      }).length;
    }

    var filter = state.growth ? state.growth.jobFilter : 'all';
    if (filter !== 'all' && filter !== session.job) {
      var warn = document.createElement('p');
      warn.className = 'practice-resume-warn';
      warn.textContent = '该复练属于「' + (JOB_NAME_FALLBACK[session.job] || session.job) +
        '」岗位，继续后会切换到该岗位题库。';
      section.appendChild(warn);
    }

    var actions = document.createElement('div');
    actions.className = 'practice-resume-actions';

    var resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'btn btn-primary btn-sm';
    resumeBtn.textContent = '继续复练';
    if (matchable === 0) {
      resumeBtn.disabled = true;
      resumeBtn.title = '原选择题目在当前题库中不存在，请重新选择考点';
      var blocked = document.createElement('p');
      blocked.className = 'practice-resume-warn';
      blocked.textContent = '原选择题目在当前题库中不存在，无法继续；请重新选择考点。';
      section.appendChild(blocked);
    } else {
      resumeBtn.addEventListener('click', function () {
        resumeBtn.disabled = true;
        resumePracticeSession(session).catch(function () {
          resumeBtn.disabled = false;
        });
      });
    }
    actions.appendChild(resumeBtn);

    var abandonBtn = document.createElement('button');
    abandonBtn.type = 'button';
    abandonBtn.className = 'btn btn-ghost btn-sm';
    abandonBtn.textContent = '放弃复练';
    abandonBtn.addEventListener('click', function () {
      abandonPracticeSession(session);
    });
    actions.appendChild(abandonBtn);
    section.appendChild(actions);

    return section;
  }

  function unlinkedPracticePanel() {
    var items = listPracticeSessions().filter(function (s) {
      return s.status === 'completed' && !s.newReportId;
    });
    if (!items.length) {
      return null;
    }
    var section = document.createElement('section');
    section.className = 'panel practice-unlinked';
    section.appendChild(panelTitle('关联复练报告'));

    var desc = document.createElement('p');
    desc.className = 'practice-resume-text';
    desc.textContent = '有 ' + items.length + ' 次复练已完成，但尚未关联到新报告。请选择对应报告完成关联。';
    section.appendChild(desc);

    // 已被其他 session 关联的报告不能再被重复关联
    var usedReports = Object.create(null);
    listPracticeSessions().forEach(function (s) {
      if (s.newReportId) {
        usedReports[s.newReportId] = s.sessionId;
      }
    });
    var files = state.historyFiles.filter(function (file) {
      return !usedReports[file];
    }).slice(0, 20);

    items.slice(0, 3).forEach(function (session) {
      var row = document.createElement('div');
      row.className = 'practice-unlinked-row';

      var text = document.createElement('span');
      text.className = 'practice-done-text';
      text.textContent = formatSessionTime(session.completedAt) + ' · ' +
        asText(session.practicePoint, '未记录');
      row.appendChild(text);

      var select = document.createElement('select');
      select.className = 'manual-search practice-unlinked-select';
      files.forEach(function (file) {
        var option = document.createElement('option');
        option.value = file;
        option.textContent = file;
        select.appendChild(option);
      });
      row.appendChild(select);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-ghost btn-sm';
      btn.textContent = '关联';
      if (!files.length) {
        btn.disabled = true;
        btn.title = '暂无可关联报告（可能已被其他复练关联）';
        var blocked = document.createElement('span');
        blocked.className = 'practice-done-text';
        blocked.textContent = '暂无可关联报告（可能已被其他复练关联）。';
        row.appendChild(blocked);
      } else {
        btn.addEventListener('click', function () {
          var chosen = select.value;
          if (!chosen) {
            return;
          }
          // 以最新存储为准，避免并发/重复关联
          var latest = listPracticeSessions().filter(function (s) {
            return s.sessionId === session.sessionId;
          })[0] || null;
          if (!latest) {
            showToast('该复练记录已被清理，无法关联。');
            return;
          }
          if (latest.newReportId === chosen) {
            showToast('该报告已关联，无需重复操作。');
            return;
          }
          var occupied = listPracticeSessions().some(function (s) {
            return s.sessionId !== latest.sessionId && s.newReportId === chosen;
          });
          if (occupied) {
            showToast('该报告已被另一次复练关联，请选择其他报告。');
            if (state.growth) {
              renderGrowth(state.growth);
            }
            return;
          }
          var t = parseReportTime(chosen);
          latest.status = 'completed';
          latest.completedAt = latest.completedAt || isoNow();
          latest.newReportId = chosen;
          latest.newReportCreatedAt = t ? t.toISOString() : isoNow();
          latest.updatedAt = isoNow();
          savePracticeSession(latest);
          showToast('已关联复练报告：' + chosen);
          refreshJobsResumeCard();
          if (state.growth) {
            renderGrowth(state.growth);
          }
        });
      }
      row.appendChild(btn);
      section.appendChild(row);
    });
    return section;
  }

  /* ===== 复练记录中心（只读/维护 localStorage 会话，不涉及后端） ===== */
  var practiceCenter = { status: 'all', job: 'all', keyword: '' };
  var practiceCenterDom = null;
  var practiceCenterEscHandler = null;

  function practiceHistoryStatusOf(session) {
    if (!session) {
      return { key: 'unknown', text: '未知状态' };
    }
    if (session.status === 'active') {
      return { key: 'active', text: '进行中' };
    }
    if (session.status === 'completed') {
      return session.newReportId
        ? { key: 'completed', text: '已完成' }
        : { key: 'pending', text: '待关联' };
    }
    if (session.status === 'abandoned') {
      return { key: 'abandoned', text: '已放弃' };
    }
    return { key: 'unknown', text: '未知状态' };
  }

  function practiceHistoryCountsOf(session) {
    var texts = Array.isArray(session.selectedQuestionTexts) ? session.selectedQuestionTexts : [];
    var total = texts.length;
    var missing = Math.max(0, Number(session.missingQuestionCount) || 0);
    var valid = Math.max(0, total - missing);
    var answeredFlags = Object.create(null);
    (Array.isArray(session.answeredIndexes) ? session.answeredIndexes : []).forEach(function (idx) {
      if (typeof idx === 'number' && idx >= 0 && idx < valid) {
        answeredFlags[idx] = true;
      }
    });
    var skipped = 0;
    (Array.isArray(session.skippedIndexes) ? session.skippedIndexes : []).forEach(function (idx) {
      if (typeof idx === 'number' && idx >= 0 && idx < valid && !answeredFlags[idx]) {
        skipped += 1;
      }
    });
    var answered = Object.keys(answeredFlags).length;
    return {
      total: total,
      missing: missing,
      valid: valid,
      answered: answered,
      skipped: skipped,
      unanswered: Math.max(0, valid - answered - skipped)
    };
  }

  function practiceHistorySortTime(session) {
    return Date.parse(session.updatedAt || session.createdAt || '') || 0;
  }

  function sortedPracticeSessions() {
    return listPracticeSessions().slice().sort(function (a, b) {
      return practiceHistorySortTime(b) - practiceHistorySortTime(a);
    });
  }

  function practiceHistoryMatches(session) {
    var status = practiceHistoryStatusOf(session);
    if (practiceCenter.status !== 'all' && status.key !== practiceCenter.status) {
      return false;
    }
    if (practiceCenter.job !== 'all' && session.job !== practiceCenter.job) {
      return false;
    }
    var keyword = normalizeMatchText(practiceCenter.keyword);
    if (!keyword) {
      return true;
    }
    var hay = [
      session.practicePoint,
      session.practiceTopic,
      session.sourceWeakPoint,
      session.sourceEvidenceQuestion,
      session.newReportId,
      session.job
    ].join(' ');
    return normalizeMatchText(hay).indexOf(keyword) >= 0;
  }

  function practiceHistoryMeta(parent, label, value, title) {
    if (!value) {
      return;
    }
    var row = document.createElement('div');
    row.className = 'practice-history-meta';
    var name = document.createElement('span');
    name.className = 'practice-history-meta-label';
    name.textContent = label;
    var text = document.createElement('span');
    text.className = 'practice-history-meta-value';
    text.textContent = value;
    if (title) {
      text.title = title;
    }
    row.appendChild(name);
    row.appendChild(text);
    parent.appendChild(row);
  }

  function practiceHistoryTimeText(value) {
    return formatSessionTime(value) || '未记录';
  }

  function practiceHistoryButton(text, variant, onClick, disabled, title) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm ' + (variant || 'btn-ghost');
    btn.textContent = text;
    if (disabled) {
      btn.disabled = true;
      if (title) {
        btn.title = title;
      }
    } else if (typeof onClick === 'function') {
      btn.addEventListener('click', onClick);
    }
    return btn;
  }

  /** 报告候选：文件 / 岗位 / 时间（加载失败抛出，由调用方显示重试） */
  async function loadPracticeReportCandidates(force) {
    if (!force && state.practiceReportCandidates) {
      return state.practiceReportCandidates;
    }
    var data = await apiFetch(ENDPOINTS.reportDetails);
    var reports = (data && Array.isArray(data.reports)) ? data.reports : [];
    state.practiceReportCandidates = reports
      .filter(function (item) { return item && typeof item.file === 'string' && item.file; })
      .map(function (item) {
        return {
          file: item.file,
          job: asText(item.job, ''),
          createdAt: asText(item.createdAt, '')
        };
      });
    return state.practiceReportCandidates;
  }

  function practiceReportUsedByOther(sessionId, file) {
    return listPracticeSessions().some(function (s) {
      return s.sessionId !== sessionId && s.newReportId === file;
    });
  }

  async function openPracticeLinkPanel(session, host) {
    host.hidden = false;
    host.textContent = '';
    host.appendChild(stateNode('正在加载报告列表…'));

    var candidates;
    try {
      candidates = await loadPracticeReportCandidates(true);
    } catch (err) {
      host.textContent = '';
      host.appendChild(errorNode(new Error('报告列表加载失败，请重试。'), function () {
        openPracticeLinkPanel(session, host);
      }));
      return;
    }

    var available = candidates.filter(function (item) {
      return !practiceReportUsedByOther(session.sessionId, item.file);
    });
    if (!available.length) {
      host.textContent = '';
      host.appendChild(stateNode('暂无可关联报告（可能都已被其他复练关联）。'));
      return;
    }

    host.textContent = '';
    var search = document.createElement('input');
    search.type = 'search';
    search.className = 'manual-search practice-history-link-search';
    search.placeholder = '搜索报告文件名或岗位';
    host.appendChild(search);

    var select = document.createElement('select');
    select.className = 'manual-search practice-history-link-select';
    host.appendChild(select);

    function fillOptions() {
      var keyword = normalizeMatchText(search.value);
      var filtered = available.filter(function (item) {
        if (!keyword) {
          return true;
        }
        return normalizeMatchText(item.file + ' ' + item.job + ' ' + item.createdAt).indexOf(keyword) >= 0;
      });
      select.textContent = '';
      filtered.forEach(function (item) {
        var option = document.createElement('option');
        option.value = item.file;
        option.textContent = item.file + (item.job ? ' · ' + growthJobLabel(item.job) : '') +
          (item.createdAt ? ' · ' + item.createdAt : '');
        select.appendChild(option);
      });
      if (!filtered.length) {
        var option = document.createElement('option');
        option.value = '';
        option.textContent = '没有匹配的报告';
        select.appendChild(option);
      }
    }
    fillOptions();
    search.addEventListener('input', fillOptions);

    var actions = document.createElement('div');
    actions.className = 'practice-history-link-actions';
    var confirmBtn = practiceHistoryButton('关联该报告', 'btn-primary', function () {
      var chosen = select.value;
      if (!chosen) {
        showToast('请选择一份报告。');
        return;
      }
      var latest = listPracticeSessions().filter(function (s) {
        return s.sessionId === session.sessionId;
      })[0] || null;
      if (!latest) {
        showToast('该复练记录已被清理，无法关联。');
        return;
      }
      if (latest.newReportId === chosen) {
        showToast('该报告已关联，无需重复操作。');
        return;
      }
      if (practiceReportUsedByOther(latest.sessionId, chosen)) {
        showToast('该报告已被另一次复练关联，请选择其他报告。');
        return;
      }
      var candidate = candidates.filter(function (item) { return item.file === chosen; })[0] || null;
      if (candidate && candidate.job && latest.job && candidate.job !== latest.job) {
        var ok = window.confirm('该报告岗位为「' + growthJobLabel(candidate.job) +
          '」，与本次复练岗位「' + growthJobLabel(latest.job) + '」不一致。仍要关联吗？');
        if (!ok) {
          return;
        }
      }
      var time = candidate && candidate.createdAt ? new Date(candidate.createdAt) : parseReportTime(chosen);
      latest.status = 'completed';
      latest.completedAt = latest.completedAt || isoNow();
      latest.newReportId = chosen;
      latest.newReportCreatedAt = (time && isFinite(time.getTime())) ? time.toISOString() : isoNow();
      latest.updatedAt = isoNow();
      savePracticeSession(latest);
      refreshJobsResumeCard();
      if (state.growth) {
        renderGrowth(state.growth);
      }
      showToast('已关联复练报告：' + chosen);
      refreshPracticeHistoryList();
    });
    actions.appendChild(confirmBtn);
    host.appendChild(actions);
  }

  function deletePracticeSessionFromCenter(session) {
    if (!session) {
      return;
    }
    var ok = window.confirm('删除后将无法继续恢复本次复练记录，也不会删除已生成的报告文件。');
    if (!ok) {
      return;
    }
    // 先清理内存引用，避免写入时的“当前会话兜底”把已删除记录重新写回
    if (state.practiceSession && state.practiceSession.sessionId === session.sessionId) {
      state.practiceSession = null;
      state.practiceSessionId = '';
    }
    var store = practiceStoreRead();
    store.sessions = (store.sessions || []).filter(function (s) {
      return s && s.sessionId !== session.sessionId;
    });
    practiceStoreWrite(store);
    refreshJobsResumeCard();
    if (state.growth) {
      renderGrowth(state.growth);
    }
    refreshPracticeHistoryList();
    showToast('已删除复练记录。');
  }

  async function openPracticeReportFromCenter(file) {
    if (!file) {
      showToast('报告记录不可用。');
      return;
    }
    try {
      await loadReportFiles();
    } catch (err) {
      // 列表加载失败时仍尝试打开，失败由报告页提示
    }
    if (state.historyFiles.length && state.historyFiles.indexOf(file) < 0) {
      showToast('报告记录不可用（文件可能已被清理）。');
      return;
    }
    closePracticeHistory();
    openHistoryReport(file);
  }

  function practiceHistoryCard(session) {
    var status = practiceHistoryStatusOf(session);
    var counts = practiceHistoryCountsOf(session);
    var card = document.createElement('article');
    card.className = 'practice-history-card practice-history-card--' + status.key;

    var head = document.createElement('div');
    head.className = 'practice-history-card-head';
    var badge = document.createElement('span');
    badge.className = 'practice-history-badge practice-history-badge--' + status.key;
    badge.textContent = status.text;
    head.appendChild(badge);

    var method = document.createElement('span');
    method.className = 'practice-history-method';
    method.textContent = session.practiceSource === 'manual'
      ? '手动选择考点'
      : (session.practiceSource === 'auto' ? '自动匹配' : '方式未记录');
    head.appendChild(method);

    var job = document.createElement('span');
    job.className = 'practice-history-job';
    job.textContent = growthJobLabel(session.job) || '岗位未记录';
    head.appendChild(job);
    card.appendChild(head);

    var title = document.createElement('h4');
    title.className = 'practice-history-title';
    title.textContent = asText(session.practicePoint, '考点未记录');
    card.appendChild(title);

    practiceHistoryMeta(card, '原薄弱点', asText(session.sourceWeakPoint, ''));
    practiceHistoryMeta(card, '原证据题干', asText(session.sourceEvidenceQuestion, ''),
      asText(session.sourceEvidenceQuestion, ''));
    practiceHistoryMeta(card, '本次考点', asText(session.practiceTopic, ''));
    practiceHistoryMeta(card, '题目', '共 ' + counts.total + ' 题 · 有效 ' + counts.valid +
      ' 题 · 缺失 ' + counts.missing + ' 题');
    practiceHistoryMeta(card, '进度', '已答 ' + counts.answered + ' · 已跳过 ' + counts.skipped +
      ' · 未答 ' + counts.unanswered);
    practiceHistoryMeta(card, '创建时间', practiceHistoryTimeText(session.createdAt));
    practiceHistoryMeta(card, '最近更新', practiceHistoryTimeText(session.updatedAt));
    practiceHistoryMeta(card, '完成时间', session.completedAt ? practiceHistoryTimeText(session.completedAt) : '');
    practiceHistoryMeta(card, '关联报告', asText(session.newReportId, ''));

    var sourceHost = document.createElement('div');
    sourceHost.className = 'practice-history-source';
    sourceHost.hidden = true;

    var linkHost = document.createElement('div');
    linkHost.className = 'practice-history-link';
    linkHost.hidden = true;

    var actions = document.createElement('div');
    actions.className = 'practice-history-actions';

    if (status.key === 'active') {
      var cachedBank = jobQuestionsCache[session.job] || [];
      var matchable = null;
      if (cachedBank.length) {
        var matchedCount = 0;
        var normalizedSet = Object.create(null);
        cachedBank.forEach(function (q) {
          var key = normalizeQuestionText(q.question);
          if (key) {
            normalizedSet[key] = true;
          }
        });
        (session.selectedQuestionTexts || []).forEach(function (text) {
          if (normalizedSet[normalizeQuestionText(text)]) {
            matchedCount += 1;
          }
        });
        matchable = matchedCount;
      }
      var jobValid = session.job === 'java' || session.job === 'web';
      var continueDisabled = !jobValid || matchable === 0;
      var continueTitle = !jobValid ? '岗位信息不可用' :
        (matchable === 0 ? '原选择题目在当前题库中不存在，请重新选择考点' : '');
      actions.appendChild(practiceHistoryButton('继续复练', 'btn-primary', function () {
        continuePracticeFromCenter(session);
      }, continueDisabled, continueTitle));
      actions.appendChild(practiceHistoryButton('放弃复练', 'btn-ghost', function () {
        abandonPracticeSession(session);
        refreshPracticeHistoryList();
      }));
      if (continueDisabled && continueTitle) {
        var blockNote = document.createElement('p');
        blockNote.className = 'practice-history-note';
        blockNote.textContent = continueTitle;
        card.appendChild(blockNote);
      }
    } else if (status.key === 'completed') {
      actions.appendChild(practiceHistoryButton('查看复练报告', 'btn-ghost', function () {
        openPracticeReportFromCenter(session.newReportId);
      }));
      actions.appendChild(practiceHistoryButton('查看前后对比', 'btn-ghost', function () {
        openPracticeReportFromCenter(session.newReportId);
      }));
      if (session.sourceReportId) {
        var sourceAvailable = !state.historyFiles.length ||
          state.historyFiles.indexOf(session.sourceReportId) >= 0;
        actions.appendChild(practiceHistoryButton('查看原报告', 'btn-ghost', function () {
          openPracticeReportFromCenter(session.sourceReportId);
        }, !sourceAvailable, '原报告记录不可用'));
      }
    } else if (status.key === 'pending') {
      actions.appendChild(practiceHistoryButton('关联报告', 'btn-primary', function () {
        openPracticeLinkPanel(session, linkHost);
        linkHost.scrollIntoView({ block: 'nearest' });
      }));
    } else if (status.key === 'abandoned') {
      actions.appendChild(practiceHistoryButton('查看来源', 'btn-ghost', function () {
        sourceHost.hidden = !sourceHost.hidden;
      }));
    }

    actions.appendChild(practiceHistoryButton('删除记录', 'btn-ghost', function () {
      deletePracticeSessionFromCenter(session);
    }));
    card.appendChild(actions);

    // 来源详情（复用已有字段，不编造）
    if (status.key === 'abandoned') {
      practiceHistoryMeta(sourceHost, '复练方式', session.practiceSource === 'manual' ? '手动选择考点' : '自动匹配');
      practiceHistoryMeta(sourceHost, '原报告', asText(session.sourceReportId, ''));
      practiceHistoryMeta(sourceHost, '原报告时间', session.sourceReportCreatedAt
        ? practiceHistoryTimeText(session.sourceReportCreatedAt) : '');
      practiceHistoryMeta(sourceHost, '原薄弱点', asText(session.sourceWeakPoint, ''));
      practiceHistoryMeta(sourceHost, '原证据题干', asText(session.sourceEvidenceQuestion, ''));
      practiceHistoryMeta(sourceHost, '本次考点', asText(session.practicePoint, ''));
      card.appendChild(sourceHost);
    }
    card.appendChild(linkHost);

    return card;
  }

  function refreshPracticeHistoryList() {
    if (!practiceCenterDom || !practiceCenterDom.list) {
      return;
    }
    var list = practiceCenterDom.list;
    list.textContent = '';

    if (practiceStoreCorrupted) {
      var warn = document.createElement('p');
      warn.className = 'practice-store-warn';
      warn.textContent = '复练记录读取失败（本地存储内容损坏），已改用临时记录。';
      list.appendChild(warn);
    }

    var all = sortedPracticeSessions();
    if (!all.length) {
      list.appendChild(emptyStateBox(EMPTY_IMAGES.practice,
        '还没有复练记录。可从成长报告的「手动选择考点」或「复练该方向」开始一次定向复练。'));
      return;
    }
    var visible = all.filter(practiceHistoryMatches);
    var summary = document.createElement('p');
    summary.className = 'practice-history-summary';
    summary.textContent = '共 ' + visible.length + ' 条记录' + (visible.length !== all.length
      ? '（全部 ' + all.length + ' 条）' : '');
    list.appendChild(summary);

    if (!visible.length) {
      list.appendChild(emptyStateBox(EMPTY_IMAGES.practice, '当前筛选条件下没有记录。'));
      return;
    }
    visible.forEach(function (session) {
      list.appendChild(practiceHistoryCard(session));
    });
  }

  function openPracticeHistoryCenter() {
    closePracticeHistory();
    practiceCenter.status = 'all';
    var growthFilter = state.growth ? state.growth.jobFilter : 'all';
    practiceCenter.job = (growthFilter === 'java' || growthFilter === 'web') ? growthFilter : 'all';
    practiceCenter.keyword = '';

    var overlay = document.createElement('div');
    overlay.className = 'practice-history-overlay';
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) {
        closePracticeHistory();
      }
    });

    var panel = document.createElement('div');
    panel.className = 'practice-history-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', '复练记录中心');

    var head = document.createElement('div');
    head.className = 'practice-history-head';
    var heading = document.createElement('h3');
    heading.textContent = '复练记录中心';
    head.appendChild(heading);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-ghost btn-sm practice-history-close';
    closeBtn.textContent = '关闭';
    closeBtn.addEventListener('click', closePracticeHistory);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var filters = document.createElement('div');
    filters.className = 'practice-history-filters';

    var statusGroup = document.createElement('div');
    statusGroup.className = 'mode-switch practice-history-status-switch';
    [['all', '全部'], ['active', '进行中'], ['completed', '已完成'],
      ['pending', '未关联报告'], ['abandoned', '已放弃']].forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn' + (practiceCenter.status === item[0] ? ' is-active' : '');
      btn.textContent = item[1];
      btn.addEventListener('click', function () {
        practiceCenter.status = item[0];
        Array.prototype.forEach.call(statusGroup.children, function (child) {
          child.classList.toggle('is-active', child === btn);
        });
        refreshPracticeHistoryList();
      });
      statusGroup.appendChild(btn);
    });
    filters.appendChild(statusGroup);

    var jobSelect = document.createElement('select');
    jobSelect.className = 'manual-search practice-history-job-select';
    [['all', '全部岗位'], ['java', 'Java 后端'], ['web', 'Web 前端']].forEach(function (item) {
      var option = document.createElement('option');
      option.value = item[0];
      option.textContent = item[1];
      if (practiceCenter.job === item[0]) {
        option.selected = true;
      }
      jobSelect.appendChild(option);
    });
    jobSelect.addEventListener('change', function () {
      practiceCenter.job = jobSelect.value;
      refreshPracticeHistoryList();
    });
    filters.appendChild(jobSelect);

    var search = document.createElement('input');
    search.type = 'search';
    search.className = 'manual-search practice-history-search';
    search.placeholder = '搜索考点、薄弱点、题干或报告';
    search.addEventListener('input', function () {
      practiceCenter.keyword = search.value;
      refreshPracticeHistoryList();
    });
    filters.appendChild(search);
    panel.appendChild(filters);

    var list = document.createElement('div');
    list.className = 'practice-history-list';
    panel.appendChild(list);

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    practiceCenterDom = { overlay: overlay, list: list };
    practiceCenterEscHandler = function (event) {
      if (event.key === 'Escape') {
        closePracticeHistory();
      }
    };
    document.addEventListener('keydown', practiceCenterEscHandler);
    refreshPracticeHistoryList();
  }

  function continuePracticeFromCenter(session) {
    if (!session) {
      return;
    }
    resumePracticeSession(session).then(function (ok) {
      if (ok) {
        closePracticeHistory();
      } else {
        refreshPracticeHistoryList();
      }
    }).catch(function () {
      showToast('继续复练失败，请重试。');
    });
  }

  function closePracticeHistory() {
    if (practiceCenterEscHandler) {
      document.removeEventListener('keydown', practiceCenterEscHandler);
      practiceCenterEscHandler = null;
    }
    if (practiceCenterDom && practiceCenterDom.overlay && practiceCenterDom.overlay.parentNode) {
      practiceCenterDom.overlay.parentNode.removeChild(practiceCenterDom.overlay);
    }
    practiceCenterDom = null;
  }

  function renderGrowth(data) {
    var root = el('growth-root');
    root.textContent = '';

    var filter = data.jobFilter || 'all';
    var allReports = data.reports || [];
    var visible = filterReportsByJob(allReports, filter);
    var filteredData = {
      reports: visible,
      modes: countModesOf(visible),
      skipped: data.skipped,
      total: visible.length,
      jobFilter: filter
    };

    root.appendChild(growthFilterBar(filter, allReports, visible));

    var activeSession = findActivePracticeSession();
    if (activeSession) {
      root.appendChild(practiceResumePanel(activeSession));
    }
    var unlinkedPanel = unlinkedPracticePanel();
    if (unlinkedPanel) {
      root.appendChild(unlinkedPanel);
    }

    if (!allReports.length) {
      root.appendChild(growthEmptyPanel(filteredData, { filter: filter, allCount: 0 }));
      return;
    }

    root.appendChild(growthNotesPanel(filteredData, allReports, filter));

    var granularity = data.granularity || 'week';
    var periods = buildPeriodBuckets(visible, granularity);
    var realPeriods = periods.filter(function (p) { return p.real.length > 0; });

    // 岗位筛选无匹配、或没有 real 报告时都不画空图
    if (!visible.length || !realPeriods.length) {
      root.appendChild(growthEmptyPanel(filteredData, { filter: filter, allCount: allReports.length }));
      return;
    }

    root.appendChild(growthStatsPanel(realPeriods, granularity));
    root.appendChild(growthChartPanel(realPeriods, granularity, visible));

    // 成长小结与努力方向并排（窄屏自动变单列）
    var twoCol = document.createElement('div');
    twoCol.className = 'growth-two-col';
    twoCol.appendChild(growthSummaryPanel(filteredData, realPeriods, granularity));
    twoCol.appendChild(growthDirectionsPanel(filteredData));
    root.appendChild(twoCol);
  }

  /** 岗位筛选分段条（复用 mode-switch 样式，不改既有按钮 id） */
  function growthFilterBar(active, allReports, visible) {
    var bar = document.createElement('div');
    bar.className = 'growth-filter-bar';

    var group = document.createElement('div');
    group.className = 'mode-switch growth-job-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '岗位筛选');

    [['all', '全部'], ['java', 'Java 后端'], ['web', 'Web 前端']].forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn' + (active === item[0] ? ' is-active' : '');
      btn.textContent = item[1];
      btn.setAttribute('aria-pressed', active === item[0] ? 'true' : 'false');
      btn.addEventListener('click', function () {
        if (!state.growth || state.growth.jobFilter === item[0]) {
          return;
        }
        state.growth.jobFilter = item[0];
        ensureGrowthQuestions(item[0], function () {
          if (!state.growth) {
            return;
          }
          renderGrowth(state.growth);
          updateGrowthProgress(state.growth);
        });
      });
      group.appendChild(btn);
    });
    bar.appendChild(group);

    var note = document.createElement('p');
    note.className = 'growth-filter-note';
    var oldCount = allReports.filter(function (r) { return !r.job; }).length;
    if (active === 'all') {
      note.textContent = '全部岗位 ' + visible.length + ' 份' +
        (oldCount ? '（其中 ' + oldCount + ' 份旧报告未记录岗位）' : '');
    } else {
      note.textContent = growthJobLabel(active) + ' ' + visible.length + ' 份' +
        (oldCount ? '；已排除 ' + oldCount + ' 份未记录岗位的旧报告' : '');
    }
    bar.appendChild(note);

    var historyBtn = document.createElement('button');
    historyBtn.type = 'button';
    historyBtn.className = 'btn btn-ghost btn-sm practice-history-open';
    historyBtn.textContent = '复练记录';
    historyBtn.addEventListener('click', openPracticeHistoryCenter);
    bar.appendChild(historyBtn);

    return bar;
  }

  /** 空状态：岗位筛选无匹配、没有 real 报告、或完全没有历史报告时使用 */
  function growthEmptyPanel(data, opts) {
    var filter = opts.filter || 'all';
    var visible = data.reports || [];
    var modes = data.modes || {};
    var jobOnlyEmpty = filter !== 'all' && !visible.length;
    var hasAnyReport = !!opts.allCount;

    var section = growthPanel(jobOnlyEmpty
      ? '暂无该岗位已记录报告'
      : (hasAnyReport ? '暂无可统计的真实模式报告' : '还没有历史报告'));

    var p = document.createElement('p');
    p.className = 'growth-empty-text';
    p.textContent = jobOnlyEmpty
      ? '暂无该岗位已记录报告；旧历史报告未记录岗位，请重新面试生成新报告。'
      : (hasAnyReport
        ? '暂无可统计的真实模式报告，请先完成一次真实面试。'
        : '完成一次模拟面试后，这里会展示你的历史评分和能力变化趋势。');
    section.appendChild(p);

    // 有报告但没有可计入的 real 数据：明确说明不足以生成趋势，避免误读为 0 分趋势
    if (hasAnyReport && !jobOnlyEmpty && !modes.real) {
      var unsupported = document.createElement('p');
      unsupported.className = 'growth-empty-hint';
      unsupported.textContent = '当前数据暂不足以生成趋势图，完成更多真实面试后再查看能力变化。';
      section.appendChild(unsupported);
    }

    if (jobOnlyEmpty && opts.allCount) {
      var oldHint = document.createElement('p');
      oldHint.className = 'growth-empty-hint';
      oldHint.textContent = '已读取 ' + opts.allCount + ' 份历史报告，但均未记录岗位或岗位不匹配，因此未计入 ' +
        growthJobLabel(filter) + ' 统计。';
      section.appendChild(oldHint);
    }

    if (visible.length || modes.demo || modes.fallback || modes.unknown) {
      var hint = document.createElement('p');
      hint.className = 'growth-empty-hint';
      hint.textContent = '当前筛选已读取 ' + visible.length + ' 份报告：real ' + (modes.real || 0) +
        ' 份（计入）、demo ' + (modes.demo || 0) + ' 份、fallback ' + (modes.fallback || 0) +
        ' 份、unknown ' + (modes.unknown || 0) + ' 份；非 real 报告均未计入主曲线。';
      section.appendChild(hint);
    }
    if (modes.fallback) {
      var fb = document.createElement('p');
      fb.className = 'growth-empty-hint';
      fb.textContent = '兜底（fallback）报告为 0~50 分口径，与 real 的 0~100 分不可比，因此不参与趋势统计。';
      section.appendChild(fb);
    }

    section.appendChild(growthGoJobsButton('去岗位选择开始面试'));
    return section;
  }

  function growthGoJobsButton(text) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-sm growth-cta';
    btn.textContent = text;
    btn.addEventListener('click', function () {
      showView('jobs');
      setHomePage('jobs');
    });
    return btn;
  }

  function growthNotesPanel(data, allReports, filter) {
    var section = growthPanel('统计范围与口径');
    var modes = data.modes || {};
    var counts = {
      real: modes.real || 0,
      demo: modes.demo || 0,
      fallback: modes.fallback || 0,
      unknown: modes.unknown || 0
    };
    var all = allReports || [];
    var oldCount = all.filter(function (r) { return !r.job; }).length;
    var excludedByJob = all.length - (data.reports || []).length;

    // 份数胶囊：real 已计入，其余未计入
    var chips = document.createElement('ul');
    chips.className = 'scope-chips';
    [
      ['real · ' + counts.real + ' 份', '已计入', 'real'],
      ['demo · ' + counts.demo + ' 份', '未计入', 'demo'],
      ['fallback · ' + counts.fallback + ' 份', '未计入', 'fallback'],
      ['unknown · ' + counts.unknown + ' 份', '未计入', 'unknown']
    ].forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'scope-chip scope-chip--' + item[2];
      li.textContent = item[0];
      var tag = document.createElement('span');
      tag.className = 'scope-chip-tag';
      tag.textContent = item[1];
      li.appendChild(tag);
      chips.appendChild(li);
    });
    section.appendChild(chips);

    var ul = document.createElement('ul');
    ul.className = 'growth-notes';

    var notes = [];
    if (filter === 'all') {
      notes.push('历史报告未记录岗位，当前按全部岗位合并统计。');
      if (oldCount) {
        notes.push('其中 ' + oldCount + ' 份旧报告未记录岗位，已按「未记录岗位」计入全部统计。');
      }
    } else {
      notes.push('当前只统计 job = ' + filter + '（' + growthJobLabel(filter) + '）的报告。');
      notes.push('历史旧报告未记录岗位，未计入该岗位筛选；请重新面试生成带岗位的新报告。');
      if (excludedByJob) {
        notes.push('已排除 ' + excludedByJob + ' 份未记录岗位或岗位不匹配的报告。');
      }
    }
    notes.push('主曲线仅统计 mode = real 的报告；时间粒度可在趋势卡切换为天 / 周 / 月，周口径为周一至周日。');
    notes.push('最多读取最近 ' + GROWTH_LIMIT + ' 份报告；数据来自前端缓存，点击「刷新数据」会重新读取。');
    if (counts.fallback) {
      notes.push('兜底（fallback）报告为 0~50 分口径，与 real 的 0~100 分不可比，未计入主曲线。');
    }
    if (counts.demo) {
      notes.push('模拟模式（demo）报告仅用于演示，未计入主曲线。');
    }
    if (counts.unknown) {
      notes.push('未知来源（unknown）报告无法判断口径，未计入主曲线。');
    }
    if (data.skipped) {
      notes.push('有 ' + data.skipped + ' 份报告读取失败或缺少四维分数，已跳过。');
    }

    notes.forEach(function (text) {
      var li = document.createElement('li');
      li.textContent = text;
      ul.appendChild(li);
    });
    section.appendChild(ul);

    // 未纳入明细：列文件名与来源
    var excluded = data.reports.filter(function (r) { return r.mode !== 'real'; });
    if (excluded.length) {
      var details = document.createElement('details');
      details.className = 'scope-details';
      var summary = document.createElement('summary');
      summary.className = 'scope-details-summary';
      summary.textContent = '查看未纳入明细（' + excluded.length + ' 份）';
      details.appendChild(summary);

      var list = document.createElement('ul');
      list.className = 'scope-file-list';
      excluded.forEach(function (r) {
        var li = document.createElement('li');
        var badge = document.createElement('span');
        badge.className = 'scope-file-mode scope-file-mode--' + r.mode;
        badge.textContent = r.mode;
        li.appendChild(badge);
        li.appendChild(document.createTextNode(r.file));
        list.appendChild(li);
      });
      details.appendChild(list);
      section.appendChild(details);
    }

    // 岗位筛选排除明细：哪些报告因岗位不匹配/未记录岗位被排除
    var jobExcluded = all.filter(function (r) { return r.job !== filter; });
    if (filter !== 'all' && jobExcluded.length) {
      var jobDetails = document.createElement('details');
      jobDetails.className = 'scope-details';
      var jobSummary = document.createElement('summary');
      jobSummary.className = 'scope-details-summary';
      jobSummary.textContent = '查看未纳入该岗位的报告（' + jobExcluded.length + ' 份）';
      jobDetails.appendChild(jobSummary);

      var jobList = document.createElement('ul');
      jobList.className = 'scope-file-list';
      jobExcluded.forEach(function (r) {
        var li = document.createElement('li');
        var badge = document.createElement('span');
        badge.className = 'scope-file-mode scope-file-mode--none';
        badge.textContent = r.job || '未记录岗位';
        li.appendChild(badge);
        li.appendChild(document.createTextNode(r.file));
        jobList.appendChild(li);
      });
      jobDetails.appendChild(jobList);
      section.appendChild(jobDetails);
    }

    return section;
  }

  function growthStatsPanel(realPeriods, granularity) {
    var unit = granularityUnitOf(granularity);
    var periodName = granularity === 'day' ? '当日' : (granularity === 'month' ? '本月' : '本周');
    var deltaName = granularity === 'day' ? '较前一日' : (granularity === 'month' ? '较上月' : '较上周');
    var section = growthPanel(periodName + '概览');
    if (!realPeriods.length) {
      section.appendChild(stateNode('暂无真实模式（real）报告，无法计算' + periodName + '统计。'));
      return section;
    }

    var latest = realPeriods[realPeriods.length - 1];
    var prev = realPeriods.length > 1 ? realPeriods[realPeriods.length - 2] : null;
    var delta = prev ? Math.round(latest.total - prev.total) : null;
    var lowest = lowestDimensionOf(latest.avg);

    var grid = document.createElement('div');
    grid.className = 'stat-grid';
    grid.appendChild(growthStatCard(periodName + '（' + latest.label + '）', latest.real.length + ' 次'));
    grid.appendChild(growthStatCard('平均总分', String(latest.total)));
    grid.appendChild(growthStatCard(
      deltaName,
      delta === null ? '—' : (delta > 0 ? '+' + delta : String(delta)),
      delta === null ? 'flat' : (delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat'))
    ));
    grid.appendChild(growthStatCard(
      '最低维度',
      lowest ? (lowest.name + ' ' + lowest.score) : '—'
    ));

    section.appendChild(grid);
    if (!prev) {
      var note = document.createElement('p');
      note.className = 'compare-note';
      note.textContent = '当前粒度下只有 1 个' + unit + '有真实模式数据，暂无环比。';
      section.appendChild(note);
    }
    return section;
  }

  function growthStatCard(name, value, variant) {
    var card = document.createElement('div');
    card.className = 'stat-card';

    var label = document.createElement('span');
    label.className = 'stat-name';
    label.textContent = name;

    var val = document.createElement('strong');
    val.className = 'stat-value' + (variant ? ' stat-value--' + variant : '');
    val.textContent = value;

    card.appendChild(label);
    card.appendChild(val);
    return card;
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function growthChartPanel(realPeriods, granularity) {
    var unit = granularityUnitOf(granularity);
    var section = growthPanel('四维分数趋势（按' + unit + '，仅 real）');
    if (!realPeriods.length) {
      section.appendChild(stateNode('暂无真实模式（real）报告，主曲线为空。'));
      return section;
    }

    var head = document.createElement('div');
    head.className = 'growth-chart-head';

    var legend = document.createElement('ul');
    legend.className = 'chart-legend';
    DIMENSIONS.forEach(function (dim) {
      var li = document.createElement('li');
      var dot = document.createElement('span');
      dot.className = 'legend-dot legend-dot--' + dim[0];
      li.appendChild(dot);
      li.appendChild(document.createTextNode(dim[1]));
      legend.appendChild(li);
    });
    head.appendChild(legend);
    head.appendChild(growthGranularitySwitch(granularity));
    section.appendChild(head);

    if (realPeriods.length === 1) {
      var sparse = document.createElement('p');
      sparse.className = 'chart-hint';
      sparse.textContent = '当前时间范围内数据较少，暂无法展示明显趋势。';
      section.appendChild(sparse);
    }

    var wrap = document.createElement('div');
    wrap.className = 'chart-wrap';
    wrap.appendChild(buildTrendChart(realPeriods, granularity));
    section.appendChild(wrap);

    section.appendChild(buildPeriodTable(realPeriods, granularity));
    return section;
  }

  /** 时间粒度切换：天 / 周 / 月（复用现有分段按钮样式） */
  function growthGranularitySwitch(active) {
    var group = document.createElement('div');
    group.className = 'mode-switch growth-granularity-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '时间粒度');

    GROWTH_GRANULARITIES.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn' + (active === item[0] ? ' is-active' : '');
      btn.textContent = item[1];
      btn.setAttribute('aria-pressed', active === item[0] ? 'true' : 'false');
      btn.addEventListener('click', function () {
        if (!state.growth || state.growth.granularity === item[0]) {
          return;
        }
        state.growth.granularity = item[0];
        renderGrowth(state.growth);
      });
      group.appendChild(btn);
    });
    return group;
  }

  /** 图表下方明细表：按当前时间粒度成行，只有有 real 数据的组才展示 */
  function buildPeriodTable(periods, granularity) {
    var unit = granularityUnitOf(granularity);
    var firstHeader = granularity === 'day' ? '日期' : (granularity === 'month' ? '月份' : '自然周');

    var block = document.createElement('div');
    block.className = 'week-table-block';

    var subtitle = document.createElement('h4');
    subtitle.className = 'week-table-title';
    subtitle.textContent = '按' + unit + '明细（仅 real）';
    block.appendChild(subtitle);

    var wrap = document.createElement('div');
    wrap.className = 'table-wrap';

    var table = document.createElement('table');
    table.className = 'week-table';

    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    [firstHeader, '真实面试次数', '平均总分', '技术正确性', '知识深度', '表达逻辑', '岗位匹配度']
      .forEach(function (text) {
        var th = document.createElement('th');
        th.textContent = text;
        headRow.appendChild(th);
      });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    periods.forEach(function (p) {
      if (!p.real.length || !p.avg) {
        return;
      }
      var tr = document.createElement('tr');
      var cells = [p.label, String(p.real.length), String(p.total)];
      DIMENSIONS.forEach(function (dim) {
        cells.push(String(p.avg[dim[0]]));
      });
      cells.forEach(function (text, i) {
        var td = document.createElement('td');
        td.textContent = text;
        if (i === 0) {
          td.className = 'week-table-week';
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    wrap.appendChild(table);
    block.appendChild(wrap);
    return block;
  }

  function buildTrendChart(periods, granularity) {
    var unit = granularityUnitOf(granularity);

    // X 轴标签宽度估算：字号 11px（.chart-axis），数字/字母、标点、全角符号分开算
    function estimateLabelWidth(text) {
      var total = 0;
      String(text).split('').forEach(function (ch) {
        if (ch === '.' || ch === ',' || ch === ':' || ch === "'") {
          total += 3.2;
        } else if (ch === '–' || ch === '—' || ch === '-') {
          total += 10;
        } else if (/[0-9A-Za-z]/.test(ch)) {
          total += 6.2;
        } else {
          total += 11; // 中文等全角字符
        }
      });
      return total;
    }

    var labelTexts = periods.map(function (p) {
      return p.shortLabel == null ? '' : String(p.shortLabel);
    });
    var maxLabelWidth = labelTexts.reduce(function (max, text) {
      return Math.max(max, estimateLabelWidth(text));
    }, 0);

    // 右边距按最长标签的一半 + 余量预留（下限 56），保证末位标签完整显示
    var PAD = {
      l: 46,
      r: Math.max(56, Math.ceil(maxLabelWidth / 2) + 16),
      t: 18,
      b: 40
    };
    // 数据点多时按点数加宽，外层容器横向滚动，避免标签重叠
    var W = Math.max(720, periods.length * 72 + PAD.l + PAD.r + 20);
    var H = 300;
    var innerW = W - PAD.l - PAD.r;
    var innerH = H - PAD.t - PAD.b;

    var svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      width: W,
      height: H,
      class: 'trend-chart',
      role: 'img',
      'aria-label': '四维分数按' + unit + '的趋势折线图'
    });
    if (W > 720) {
      svg.style.minWidth = W + 'px';
    }

    [0, 25, 50, 75, 100].forEach(function (value) {
      var y = PAD.t + innerH - innerH * value / 100;
      svg.appendChild(svgEl('line', {
        x1: PAD.l, y1: y, x2: W - PAD.r, y2: y, class: 'chart-grid'
      }));
      var label = svgEl('text', {
        x: PAD.l - 8, y: y + 4, class: 'chart-axis', 'text-anchor': 'end'
      });
      label.textContent = String(value);
      svg.appendChild(label);
    });

    var n = periods.length;
    function xAt(i) {
      return n === 1 ? PAD.l + innerW / 2 : PAD.l + innerW * i / (n - 1);
    }

    // 采样刻度：先按约 8 个标签取步长，末位单独补齐且避免与倒数第二个挨太近
    var step = Math.max(1, Math.ceil(n / 8));
    var labelIndexes = [];
    for (var li = 0; li < n; li += step) {
      labelIndexes.push(li);
    }
    if (labelIndexes[labelIndexes.length - 1] !== n - 1) {
      var prevIndex = labelIndexes[labelIndexes.length - 1];
      var lastGap = Math.abs(xAt(n - 1) - xAt(prevIndex));
      if (labelIndexes.length > 1 && lastGap < maxLabelWidth * 1.15) {
        labelIndexes[labelIndexes.length - 1] = n - 1;
      } else {
        labelIndexes.push(n - 1);
      }
    }

    labelIndexes.forEach(function (i) {
      var text = labelTexts[i];
      var x = xAt(i);
      var half = estimateLabelWidth(text) / 2;
      // 靠近左右边界时改用 start / end 对齐，避免标签超出画布被裁切
      var anchor = 'middle';
      if (x - half < 6) {
        anchor = 'start';
      } else if (x + half > W - 6) {
        anchor = 'end';
      }
      var label = svgEl('text', {
        x: x, y: H - 14, class: 'chart-axis', 'text-anchor': anchor
      });
      label.textContent = text;
      svg.appendChild(label);
    });

    DIMENSIONS.forEach(function (dim) {
      var key = dim[0];
      var points = [];
      periods.forEach(function (p, i) {
        if (!p.avg) {
          return;
        }
        points.push({
          x: xAt(i),
          y: PAD.t + innerH - innerH * p.avg[key] / 100,
          value: p.avg[key]
        });
      });
      if (!points.length) {
        return;
      }

      if (points.length > 1) {
        svg.appendChild(svgEl('polyline', {
          points: points.map(function (p) { return p.x + ',' + p.y; }).join(' '),
          class: 'chart-line chart-line--' + key
        }));
      }
      points.forEach(function (p) {
        var circle = svgEl('circle', {
          cx: p.x, cy: p.y, r: 4.5,
          class: 'chart-dot chart-dot--' + key
        });
        var title = svgEl('title');
        title.textContent = dim[1] + '：' + p.value;
        circle.appendChild(title);
        svg.appendChild(circle);
      });
    });

    // 每个时间组一个透明热区：hover / 点按显示时间、样本数与四维分数
    periods.forEach(function (p, i) {
      if (!p.avg) {
        return;
      }
      var hit = svgEl('circle', {
        cx: xAt(i),
        cy: PAD.t + innerH / 2,
        r: 18,
        class: 'chart-hit'
      });
      var prefix = granularity === 'day'
        ? '日期 ' + p.label
        : (granularity === 'month' ? p.label : '第 ' + p.label + ' 周');
      var hitTitle = svgEl('title');
      hitTitle.textContent = prefix + '：真实 ' + p.real.length + ' 次，平均总分 ' + p.total +
        '；' + DIMENSIONS.map(function (dim) {
          return dim[1] + ' ' + p.avg[dim[0]];
        }).join('，');
      hit.appendChild(hitTitle);
      svg.appendChild(hit);
    });

    return svg;
  }

  function growthSummaryPanel(data, realPeriods, granularity) {
    var unit = granularityUnitOf(granularity);
    var deltaName = granularity === 'day' ? '较前一日' : (granularity === 'month' ? '较上月' : '较上周');
    var section = growthPanel('成长小结（规则生成，未调用大模型）');
    var modes = data.modes || {};
    var lines = [];

    var otherModes = [];
    if (modes.demo) {
      otherModes.push('模拟模式（demo）' + modes.demo + ' 份');
    }
    if (modes.fallback) {
      otherModes.push('兜底（fallback）' + modes.fallback + ' 份');
    }
    if (modes.unknown) {
      otherModes.push('未知来源（unknown）' + modes.unknown + ' 份');
    }
    var modeText = '最近 ' + data.reports.length + ' 份报告中，真实模式（real）' + (modes.real || 0) + ' 份已计入主曲线';
    modeText += otherModes.length ? '；' + otherModes.join('、') + '未计入主曲线。' : '。';
    lines.push(modeText);

    if (realPeriods.length) {
      var latest = realPeriods[realPeriods.length - 1];
      var prev = realPeriods.length > 1 ? realPeriods[realPeriods.length - 2] : null;
      var text = '最近一个' + unit + '（' + latest.label + '）完成 ' + latest.real.length + ' 次真实面试，平均总分 ' + latest.total + '。';
      if (prev) {
        var diff = Math.round(latest.total - prev.total);
        if (diff > 0) {
          text += deltaName + '提升 ' + diff + ' 分。';
        } else if (diff < 0) {
          text += deltaName + '下降 ' + Math.abs(diff) + ' 分。';
        } else {
          text += '与上一' + unit + '持平。';
        }
        var best = null;
        DIMENSIONS.forEach(function (dim) {
          var d = latest.avg[dim[0]] - prev.avg[dim[0]];
          if (!best || d > best.diff) {
            best = { name: dim[1], diff: d };
          }
        });
        if (best && best.diff > 0) {
          text += '提升最明显的是' + best.name + '（+' + Math.round(best.diff) + '）。';
        }
      } else {
        text += '当前粒度下只有 1 个' + unit + '有真实数据，暂无环比。';
      }
      var highest = null;
      DIMENSIONS.forEach(function (dim) {
        if (!highest || latest.avg[dim[0]] > highest.score) {
          highest = { name: dim[1], score: latest.avg[dim[0]] };
        }
      });
      if (highest) {
        text += '当前最高维度是' + highest.name + '（' + highest.score + '）。';
      }
      var lowest = lowestDimensionOf(latest.avg);
      if (lowest) {
        text += '当前最薄弱的是' + lowest.name + '（' + lowest.score + '）。';
      }
      lines.push(text);
    } else {
      lines.push('目前还没有真实模式（real）报告，主曲线与周统计暂为空；完成一次真实评分的面试后即可开始记录趋势。');
    }

    var groupText = granularity === 'day'
      ? '按本地日期（YYYY-MM-DD）分组'
      : (granularity === 'month' ? '按自然月（YYYY-MM）分组' : '按自然周（周一至周日）分组');
    lines.push('统计口径：' + groupText + '；主曲线仅统计 mode = real 的报告；' +
      (data.jobFilter && data.jobFilter !== 'all'
        ? '当前按岗位「' + growthJobLabel(data.jobFilter) + '」筛选统计，未记录岗位的旧报告未计入。'
        : '历史报告未记录岗位，按全部岗位合并统计。'));

    lines.forEach(function (text) {
      var p = document.createElement('p');
      p.className = 'growth-line';
      p.textContent = text;
      section.appendChild(p);
    });
    return section;
  }

  /** 从筛选后的报告中找某个薄弱方向的原证据（用于复练前后对比） */
  function findEvidenceForWeakPoint(reports, weakPoint) {
    var target = asText(weakPoint, '').trim();
    if (!target) {
      return null;
    }
    var found = null;
    (reports || []).some(function (r) {
      if (r.mode !== 'real') {
        return false;
      }
      (r.evidence || []).some(function (ev) {
        if (asText(ev.weakPoint, '').trim() !== target) {
          return false;
        }
        found = {
          reportFile: asText(r.file, ''),
          questionId: evidenceStableId(ev),
          weakPoint: target,
          question: ev.question,
          verdict: asText(ev.verdict, ''),
          reason: asText(ev.reason, ''),
          knowledge: asText(ev.knowledge, ''),
          score: isScoreValue(ev.score) ? ev.score : null,
          maxScore: declaredMaxScore(ev),
          scoreStatus: asText(ev.scoreStatus, ''),
          answerStatus: asText(ev.answerStatus, ''),
          quote: asText(ev.quote, ''),
          mainAnswer: asText(ev.mainAnswer, '')
        };
        return true;
      });
      return !!found;
    });
    return found;
  }

  /** 题库按考点分组（兼容 point / topic / category / knowledge 字段） */
  function groupBankByPoint(bank) {
    var map = new Map();
    (bank || []).forEach(function (q) {
      var point = asText(q.point, '') || asText(q.topic, '') || asText(q.category, '') ||
        asText(q.knowledge, '') || '未标注考点';
      if (!map.has(point)) {
        map.set(point, []);
      }
      map.get(point).push(q);
    });
    return map;
  }

  /**
   * 手动选择考点面板：只读取当前岗位题库，支持搜索、题目预览，确认后进入定向复练。
   */
  function growthManualPickerPanel(job, weakPoint, sourceEvidence, onClose) {
    var panel = document.createElement('div');
    panel.className = 'manual-picker';

    var head = document.createElement('div');
    head.className = 'manual-picker-head';
    var title = document.createElement('strong');
    title.textContent = '手动选择考点 · ' + growthJobLabel(job) +
      (weakPoint ? '（原方向：' + weakPoint + '）' : '');
    head.appendChild(title);
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-ghost btn-sm manual-close';
    closeBtn.textContent = '收起';
    closeBtn.addEventListener('click', function () {
      if (typeof onClose === 'function') {
        onClose();
      }
    });
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var search = document.createElement('input');
    search.type = 'search';
    search.className = 'manual-search';
    search.placeholder = '搜索考点名称或题干关键词';
    search.setAttribute('aria-label', '搜索考点');
    panel.appendChild(search);

    var status = document.createElement('p');
    status.className = 'manual-status';
    panel.appendChild(status);

    var list = document.createElement('div');
    list.className = 'manual-point-list';
    panel.appendChild(list);

    var preview = document.createElement('div');
    preview.className = 'manual-preview';
    panel.appendChild(preview);

    var bank = jobQuestionsCache[job] || [];
    if (!bank.length) {
      status.textContent = '题库加载失败或当前岗位暂无题目，请重试。';
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-ghost btn-sm';
      retry.textContent = '重新加载题库';
      retry.addEventListener('click', function () {
        retry.disabled = true;
        status.textContent = '正在重新加载题库…';
        loadJobQuestions(job).then(function () {
          var next = growthManualPickerPanel(job, weakPoint, sourceEvidence, onClose);
          if (panel.parentNode) {
            panel.parentNode.replaceChild(next, panel);
          }
        }).catch(function () {
          retry.disabled = false;
          status.textContent = '题库加载失败，请重试。';
        });
      });
      preview.appendChild(retry);
      return panel;
    }

    var groups = groupBankByPoint(bank);
    var selectedPoint = '';

    var selected = [];

    function renderPreview() {
      preview.textContent = '';
      var qs = groups.get(selectedPoint) || [];
      if (!qs.length) {
        return;
      }
      var note = document.createElement('p');
      note.className = 'manual-preview-note';
      note.textContent = '考点「' + selectedPoint + '」共 ' + qs.length + ' 题，最多选取 ' +
        GROWTH_PRACTICE_MAX_QUESTIONS + ' 道；可在下方已选列表中移除。';
      preview.appendChild(note);

      var selectedTitle = document.createElement('h4');
      selectedTitle.className = 'manual-selected-title';
      selectedTitle.textContent = '已选题目（' + selected.length + '/' + GROWTH_PRACTICE_MAX_QUESTIONS + '）';
      preview.appendChild(selectedTitle);

      if (selected.length) {
        var selectedList = document.createElement('ol');
        selectedList.className = 'manual-selected-list';
        selected.forEach(function (q, index) {
          var li = document.createElement('li');
          var text = document.createElement('span');
          text.className = 'manual-selected-text';
          text.textContent = asText(q.question, '（题干缺失）');
          li.appendChild(text);
          var remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'btn btn-ghost btn-sm manual-remove';
          remove.textContent = '移除';
          remove.addEventListener('click', function () {
            selected.splice(index, 1);
            renderPreview();
          });
          li.appendChild(remove);
          selectedList.appendChild(li);
        });
        preview.appendChild(selectedList);
      } else {
        var emptySelected = document.createElement('p');
        emptySelected.className = 'manual-status';
        emptySelected.textContent = '还没有选择题目，请从下方题目列表加入。';
        preview.appendChild(emptySelected);
      }

      var rest = qs.filter(function (q) { return selected.indexOf(q) === -1; });
      if (rest.length) {
        var restTitle = document.createElement('h4');
        restTitle.className = 'manual-selected-title';
        restTitle.textContent = '考点内其他题目';
        preview.appendChild(restTitle);

        var restList = document.createElement('div');
        restList.className = 'manual-question-list';
        rest.forEach(function (q) {
          var row = document.createElement('div');
          row.className = 'manual-question-row';
          var text = document.createElement('span');
          text.className = 'manual-question-text';
          text.textContent = asText(q.question, '（题干缺失）');
          row.appendChild(text);
          var add = document.createElement('button');
          add.type = 'button';
          add.className = 'btn btn-ghost btn-sm';
          add.textContent = '加入';
          if (selected.length >= GROWTH_PRACTICE_MAX_QUESTIONS) {
            add.disabled = true;
            add.title = '最多选择 ' + GROWTH_PRACTICE_MAX_QUESTIONS + ' 道题';
          } else {
            add.addEventListener('click', function () {
              selected.push(q);
              renderPreview();
            });
          }
          row.appendChild(add);
          restList.appendChild(row);
        });
        preview.appendChild(restList);
      }

      var actions = document.createElement('div');
      actions.className = 'manual-actions';
      var go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn btn-primary btn-sm';
      go.textContent = '开始定向复练（' + selected.length + ' 题）';
      if (!selected.length) {
        go.disabled = true;
      } else {
        go.addEventListener('click', function () {
          var questions = selected.map(function (q) {
            return { question: asText(q.question, '').trim(), point: selectedPoint, ref: q };
          }).filter(function (q) { return q.question; });
          if (!questions.length) {
            return;
          }
          startGrowthPractice(
            { job: job, points: [selectedPoint], questions: questions, pointSources: Object.create(null) },
            { points: [selectedPoint], questions: questions, source: sourceEvidence || null },
            {
              manual: true,
              weakPoint: weakPoint,
              topic: selectedPoint,
              pointTotal: qs.length,
              source: sourceEvidence || null,
              directionType: 'weakpoint'
            }
          );
        });
      }
      actions.appendChild(go);
      preview.appendChild(actions);
    }

    function renderList() {
      list.textContent = '';
      var kw = normalizeMatchText(search.value);
      var points = Array.from(groups.keys()).filter(function (point) {
        if (!kw) {
          return true;
        }
        if (normalizeMatchText(point).indexOf(kw) >= 0) {
          return true;
        }
        return groups.get(point).some(function (q) {
          return normalizeMatchText(asText(q.question, '') + asText(q.reference, '')).indexOf(kw) >= 0;
        });
      });

      if (!points.length) {
        status.textContent = '未匹配到考点。';
        preview.textContent = '';
        preview.appendChild(emptyStateBox(EMPTY_IMAGES.match,
          '没有匹配的考点，请换个关键词，或清空搜索后从下方考点列表中选择。'));
        return;
      }
      var staleEmpty = preview.querySelector('.empty-state');
      if (staleEmpty) {
        staleEmpty.remove();
      }
      status.textContent = kw
        ? '匹配到 ' + points.length + ' 个考点'
        : '当前岗位共 ' + groups.size + ' 个考点，选择后最多练 ' + GROWTH_PRACTICE_MAX_QUESTIONS + ' 题。';

      points.forEach(function (point) {
        var qs = groups.get(point);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'manual-point-btn' + (selectedPoint === point ? ' is-active' : '');
        var name = document.createElement('span');
        name.className = 'manual-point-name';
        name.textContent = point;
        btn.appendChild(name);
        var count = document.createElement('span');
        count.className = 'manual-point-count';
        count.textContent = qs.length + ' 题';
        btn.appendChild(count);
        btn.addEventListener('click', function () {
          selectedPoint = point;
          selected = (groups.get(point) || []).slice(0, GROWTH_PRACTICE_MAX_QUESTIONS);
          Array.prototype.forEach.call(list.children, function (child) {
            child.classList.toggle('is-active', child === btn);
          });
          renderPreview();
        });
        list.appendChild(btn);
      });
    }

    search.addEventListener('input', renderList);
    renderList();
    return panel;
  }

  function growthDirectionsPanel(data) {
    var section = growthPanel('努力方向（Top 3）');
    var items = [];

    // 1) 高频薄弱点
    var counter = {};
    data.reports.forEach(function (r) {
      r.weakPoints.forEach(function (wp) {
        var text = asText(wp, '').trim();
        if (WEAKPOINT_EXCLUDE.indexOf(text) >= 0) {
          return;
        }
        counter[text] = (counter[text] || 0) + 1;
      });
    });
    Object.keys(counter)
      .sort(function (a, b) { return counter[b] - counter[a]; })
      .slice(0, 2)
      .forEach(function (text) {
        items.push({
          title: text,
          meta: '高频薄弱点 · 出现 ' + counter[text] + ' 次',
          tag: '逐题证据',
          kind: 'weakpoint',
          advice: '回到题库定位该考点，按「定义 → 原理 → 场景」各准备一段 30 秒表述，再让 AI 追问一次。'
        });
      });

    // 2) 最低分维度（仅 real）
    var realAvg = avgScoresFor(data.reports.filter(function (r) { return r.mode === 'real'; }));
    if (realAvg) {
      var lowest = lowestDimensionOf(realAvg);
      items.push({
        title: '补齐「' + lowest.name + '」',
        meta: '最低维度 · 均分 ' + lowest.score,
        tag: '四维能力',
        kind: 'dimension',
        advice: DIMENSION_ADVICE[lowest.key]
      });
    }

    // 3) 近期报告建议兜底
    var latestSuggestions = [];
    data.reports.slice().reverse().forEach(function (r) {
      r.suggestions.forEach(function (s) {
        var text = asText(s, '').trim();
        if (!text || WEAKPOINT_EXCLUDE.indexOf(text) >= 0) {
          return;
        }
        if (latestSuggestions.indexOf(text) === -1) {
          latestSuggestions.push(text);
        }
      });
    });
    if (latestSuggestions.length) {
      items.push({
        title: '落实近期报告建议',
        meta: '历史建议 · 来自历史报告',
        tag: '历史报告',
        kind: 'suggestion',
        advice: latestSuggestions[0]
      });
    }

    if (!items.length) {
      items.push({
        title: '先完成一次完整面试',
        meta: '暂无足够数据',
        tag: '待补充',
        kind: 'empty',
        advice: '生成真实模式报告后，这里会根据薄弱点与低分维度给出针对性方向。'
      });
    }

    var practice = buildGrowthPractice(data.reports, data.jobFilter);
    var jobKey = data.jobFilter;
    var practiceAvailable = !!(practice && practice.points.length && practice.questions.length);
    var manualHost = document.createElement('div');
    manualHost.className = 'manual-picker-host';

    var list = document.createElement('ol');
    list.className = 'direction-list';
    items.slice(0, 3).forEach(function (item) {
      var li = document.createElement('li');
      var head = document.createElement('div');
      head.className = 'direction-head';

      var title = document.createElement('strong');
      appendMarkdown(title, item.title);
      head.appendChild(title);

      var meta = document.createElement('span');
      meta.className = 'direction-badge';
      meta.textContent = item.meta;
      head.appendChild(meta);

      li.appendChild(head);

      if (item.tag) {
        var tag = document.createElement('span');
        tag.className = 'direction-tag';
        tag.textContent = item.tag;
        li.appendChild(tag);
      }

      var advice = document.createElement('div');
      advice.className = 'direction-advice';
      appendMarkdown(advice, item.advice);

      li.appendChild(advice);

      // 定向复练：仅具体薄弱点才可自动映射；四维能力建议 / 通用建议始终禁用
      var only = item.kind === 'weakpoint' && practice ? practiceForWeakPoint(practice, item.title) : null;
      var actionRow = document.createElement('div');
      actionRow.className = 'direction-actions';

      var practiceBtn = document.createElement('button');
      practiceBtn.type = 'button';
      practiceBtn.className = 'btn btn-sm direction-practice' + (only ? ' btn-primary' : ' btn-ghost');
      practiceBtn.textContent = '复练该方向';
      if (!only) {
        practiceBtn.disabled = true;
        if (item.kind === 'weakpoint') {
          practiceBtn.title = (jobKey === 'java' || jobKey === 'web')
            ? '当前题库未收录该方向的可复练题目，可先完成其他已匹配方向，或补充对应题库后再练习。'
            : '请先切换到具体岗位筛选，再使用定向复练';
        } else {
          practiceBtn.title = '该方向属于通用能力建议，无法直接映射到单一题库考点。';
        }
      } else {
        practiceBtn.addEventListener('click', function () {
          startGrowthPractice(practice, only);
        });
      }
      actionRow.appendChild(practiceBtn);

      // 具体薄弱点（无论自动匹配成功或失败）都提供手动选择考点入口
      if (item.kind === 'weakpoint' && (jobKey === 'java' || jobKey === 'web')) {
        var manualBtn = document.createElement('button');
        manualBtn.type = 'button';
        manualBtn.className = 'btn btn-ghost btn-sm direction-practice';
        manualBtn.textContent = '手动选择考点';
        manualBtn.title = only
          ? '不使用自动匹配结果，从当前岗位题库中自行选择考点'
          : '自动匹配失败，可从当前岗位题库中手动选择考点';
        manualBtn.addEventListener('click', function () {
          manualHost.textContent = '';
          manualHost.appendChild(growthManualPickerPanel(
            jobKey,
            item.title,
            findEvidenceForWeakPoint(data.reports, item.title),
            function () {
              manualHost.textContent = '';
            }
          ));
          if (manualHost.scrollIntoView) {
            manualHost.scrollIntoView({ block: 'nearest' });
          }
        });
        actionRow.appendChild(manualBtn);
      }

      li.appendChild(actionRow);

      // 已完成复练记录（同一岗位 + 同一薄弱点，仅展示最近一次）
      if (item.kind === 'weakpoint' && (jobKey === 'java' || jobKey === 'web')) {
        var doneSessions = completedSessionsFor(jobKey, item.title);
        if (doneSessions.length) {
          var latestDone = doneSessions[0];
          var doneBox = document.createElement('div');
          doneBox.className = 'practice-done';

          var doneText = document.createElement('span');
          doneText.className = 'practice-done-text';
          doneText.textContent = '最近复练：' + formatSessionTime(latestDone.completedAt) +
            ' · 考点「' + asText(latestDone.practicePoint, '未记录') + '」· ' +
            ((latestDone.selectedQuestionTexts || []).length) + ' 题';
          doneBox.appendChild(doneText);

          var reportAvailable = !!latestDone.newReportId &&
            (!state.historyFiles.length || state.historyFiles.indexOf(latestDone.newReportId) >= 0);

          var viewBtn = document.createElement('button');
          viewBtn.type = 'button';
          viewBtn.className = 'btn btn-ghost btn-sm';
          viewBtn.textContent = '查看复练报告';
          if (reportAvailable) {
            viewBtn.addEventListener('click', function () {
              openHistoryReport(latestDone.newReportId, viewBtn);
            });
          } else {
            viewBtn.disabled = true;
            viewBtn.title = '复练报告记录不可用';
          }
          doneBox.appendChild(viewBtn);

          var compareBtn = document.createElement('button');
          compareBtn.type = 'button';
          compareBtn.className = 'btn btn-ghost btn-sm';
          compareBtn.textContent = '查看对比结果';
          if (reportAvailable) {
            compareBtn.addEventListener('click', function () {
              openHistoryReport(latestDone.newReportId, compareBtn);
            });
          } else {
            compareBtn.disabled = true;
            compareBtn.title = '复练报告记录不可用';
          }
          doneBox.appendChild(compareBtn);
          li.appendChild(doneBox);

          if (doneSessions.length > 1) {
            var doneHistory = document.createElement('details');
            doneHistory.className = 'practice-done-history';
            var summary = document.createElement('summary');
            summary.textContent = '查看历史复练记录（' + doneSessions.length + '）';
            doneHistory.appendChild(summary);
            var ul = document.createElement('ul');
            doneSessions.forEach(function (s) {
              var item = document.createElement('li');
              item.textContent = formatSessionTime(s.completedAt) + ' · ' +
                asText(s.practicePoint, '未记录') + ' · ' +
                ((s.selectedQuestionTexts || []).length) + ' 题';
              ul.appendChild(item);
            });
            doneHistory.appendChild(ul);
            li.appendChild(doneHistory);
          }
        }
      }

      list.appendChild(li);
    });
    section.appendChild(list);
    section.appendChild(manualHost);

    var actions = document.createElement('div');
    actions.className = 'growth-actions';
    actions.appendChild(growthGoJobsButton('去岗位选择重新面试'));

    var mainPractice = document.createElement('button');
    mainPractice.type = 'button';
    mainPractice.className = 'btn btn-primary btn-sm growth-practice-btn';
    mainPractice.textContent = '按历史薄弱点开始复练';
    if (!practiceAvailable) {
      mainPractice.disabled = true;
      mainPractice.title = (jobKey === 'java' || jobKey === 'web')
        ? '当前岗位历史报告暂无可映射的薄弱点证据'
        : '历史报告未记录岗位，无法确定岗位题库';
    } else {
      mainPractice.addEventListener('click', function () {
        startGrowthPractice(practice);
      });
    }
    actions.appendChild(mainPractice);
    section.appendChild(actions);

    var caution = document.createElement('p');
    caution.className = 'growth-caution';
    if (jobKey !== 'java' && jobKey !== 'web') {
      caution.textContent = '历史报告未记录岗位，无法确定岗位题库，因此不提供一键定向复练；请先切换到具体岗位筛选并重新面试，生成带岗位的新报告。';
    } else if (!practiceAvailable) {
      caution.textContent = '当前岗位的历史报告暂无可映射的薄弱点证据（需要含 evidence 的 real 报告）；请先在该岗位完成一次面试生成新报告。';
    } else {
      caution.textContent = '将按历史薄弱点匹配当前岗位题库的考点生成复练题集；复练结束仍会生成新的评估报告，返回成长报告刷新后计入统计。';
    }
    section.appendChild(caution);

    return section;
  }

  /* ===== 初始化 ===== */
  function init() {
    // 主题切换（浅色 / 深色），刷新后按 localStorage 恢复
    var lightThemeBtn = el('btn-theme-light');
    var darkThemeBtn = el('btn-theme-dark');
    if (lightThemeBtn) {
      lightThemeBtn.addEventListener('click', function () {
        setTheme('light');
      });
    }
    if (darkThemeBtn) {
      darkThemeBtn.addEventListener('click', function () {
        setTheme('dark');
      });
    }
    applyTheme(storedTheme() || 'light');

    // 刷新后：岗位页按最新 localStorage 重建未完成复练入口（不自动开始）
    refreshJobsResumeCard();

    el('btn-submit').addEventListener('click', handlePrimaryAction);
    el('btn-prev').addEventListener('click', goPrev);
    el('btn-next').addEventListener('click', goNext);
    var skipFollowUpBtn = el('btn-skip-followup');
    if (skipFollowUpBtn) {
      skipFollowUpBtn.addEventListener('click', skipFollowUp);
    }
    var retryBtn = el('btn-retry');
    if (retryBtn) {
      retryBtn.addEventListener('click', retryLastAction);
    }
    var retryDismissBtn = el('btn-retry-dismiss');
    if (retryDismissBtn) {
      retryDismissBtn.addEventListener('click', clearRetry);
    }
    // 输入变化时同步“未提交 / 已输入”等提示、主按钮、进度卡与题号导航状态
    el('answer-input').addEventListener('input', function () {
      refreshAnswerState();
      scheduleInterviewSnapshot(); // 未提交草稿实时落盘（防抖）
    });

    // 中断恢复提示条与“等待 AI 判断被刷新”后的安全操作
    var resumeKeepBtn = el('btn-resume-keep');
    if (resumeKeepBtn) {
      resumeKeepBtn.addEventListener('click', hideResumeBanner);
    }
    var resumeDiscardBtn = el('btn-resume-discard');
    if (resumeDiscardBtn) {
      resumeDiscardBtn.addEventListener('click', function () {
        askConfirm({
          title: '重新开始面试',
          text: '将清空已恢复的草稿、回答与追问记录，并回到岗位选择。是否继续？',
          cancel: '保留恢复内容',
          ok: '重新开始',
          cancelPrimary: true
        }).then(function (confirmed) {
          if (!confirmed) {
            return;
          }
          resetInterview();
          showView('jobs');
          loadJobs();
        });
      });
    }
    var resumeJudgeBtn = el('btn-resume-judge');
    if (resumeJudgeBtn) {
      resumeJudgeBtn.addEventListener('click', resumeJudgeFollowUp);
    }
    var resumeAnswerBtn = el('btn-resume-answer');
    if (resumeAnswerBtn) {
      resumeAnswerBtn.addEventListener('click', resumeRetryAnswer);
    }
    var resumeSkipBtn = el('btn-resume-skip');
    if (resumeSkipBtn) {
      resumeSkipBtn.addEventListener('click', resumeSkipQuestion);
    }
    el('btn-finish').addEventListener('click', finishInterview);
    el('btn-reselect').addEventListener('click', reselectJob);
    el('btn-history-refresh').addEventListener('click', loadHistory);

    // 可选倒计时：偏好切换、手动重新开始、页面隐藏时暂停（基于时间戳，避免节流偏差）
    var timerSelect = el('timer-limit');
    if (timerSelect) {
      timerSelect.addEventListener('change', function () {
        setTimerLimit(timerSelect.value);
      });
    }
    var timerRestartBtn = el('btn-timer-restart');
    if (timerRestartBtn) {
      timerRestartBtn.addEventListener('click', function () {
        if (timerLimitSec() <= 0) {
          showToast('当前为不限时，请先选择 3 分钟或 5 分钟。');
          return;
        }
        hideTimerHint();
        startQuestionTimer({ announce: true });
      });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state.timer.running) {
          timerPausedByHidden = true;
          pauseQuestionTimer('hidden');
        }
        return;
      }
      if (timerPausedByHidden) {
        timerPausedByHidden = false;
        if (state.timer.reason === 'hidden') {
          resumeQuestionTimer();
        }
      }
    });

    var printBtn = el('btn-print');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        window.print();
      });
    }

    var restartBtn = el('btn-restart-interview');
    if (restartBtn) {
      restartBtn.addEventListener('click', function () {
        clearPrepState();
        setVoiceMode(false); // 重新面试回到纯文字模式，保持既有自动化流程
        if (state.jobId) {
          startInterview({ id: state.jobId, name: state.jobName });
        } else {
          showView('jobs');
        }
      });
    }

    el('btn-home').addEventListener('click', function () {
      if (reportOrigin === 'history') {
        reportOrigin = '';
        homeReturn = { y: historyScrollY, page: 'history' };
      } else {
        reportOrigin = '';
        homeReturn = { y: 0, page: 'jobs' };
      }
      showView('jobs');
    });

    // 报告页「更多操作」：点击菜单项后自动收起，点击外部或按 Esc 也收起
    var reportMoreMenu = el('report-more-menu');
    if (reportMoreMenu) {
      reportMoreMenu.addEventListener('click', function (event) {
        var target = event.target;
        if (target && target.closest && target.closest('.more-menu-list')) {
          reportMoreMenu.open = false;
        }
      });
      reportMoreMenu.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          reportMoreMenu.open = false;
          var summary = reportMoreMenu.querySelector('summary');
          if (summary) {
            summary.focus();
          }
        }
      });
      document.addEventListener('click', function (event) {
        if (reportMoreMenu.open && !reportMoreMenu.contains(event.target)) {
          reportMoreMenu.open = false;
        }
      });
    }

    // 报告页：演示模式 / 复制文本摘要 / 导出 JSON（纯前端，不依赖后端账号）
    var demoBtn = el('btn-demo');
    if (demoBtn) {
      demoBtn.addEventListener('click', function () {
        setReportDemo(!reportDemoEnabled());
      });
    }
    var demoExitBtn = el('btn-demo-exit');
    if (demoExitBtn) {
      demoExitBtn.addEventListener('click', function () {
        setReportDemo(false);
      });
    }
    var copyBtn = el('btn-copy-summary');
    if (copyBtn) {
      copyBtn.addEventListener('click', copyReportSummary);
    }
    var exportBtn = el('btn-export-json');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportReportJson);
    }
    var copySelectBtn = el('btn-copy-select');
    if (copySelectBtn) {
      copySelectBtn.addEventListener('click', function () {
        var area = el('copy-fallback-text');
        if (!area) {
          return;
        }
        area.focus();
        try {
          area.select();
          showToast('已全选，请按 Ctrl+C / Cmd+C 复制。');
        } catch (e) {
          showToast('请手动点击文本框后全选复制。');
        }
      });
    }
    var copyCloseBtn = el('btn-copy-close');
    if (copyCloseBtn) {
      copyCloseBtn.addEventListener('click', hideCopyFallback);
    }
    Array.prototype.forEach.call(document.querySelectorAll('#report-toc .report-toc-link'), function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        jumpReportSection(link.getAttribute('data-target'));
      });
    });
    // 演示模式下 Esc 退出，避免全屏演示时必须找按钮
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && reportDemoEnabled() && !confirmOpen) {
        setReportDemo(false);
      }
    });

    // 面试准备（简历与岗位匹配）
    el('btn-prep-sample').addEventListener('click', fillResumeSample);
    el('btn-prep-plan').addEventListener('click', generatePrepPlan);
    el('btn-prep-skip').addEventListener('click', skipPrep);
    el('btn-prep-back').addEventListener('click', backFromPrep);
    el('resume-input').addEventListener('input', function () {
      state.resumeText = el('resume-input').value; // 只写内存，不持久化
      updateResumeCount();
    });

    // 语音模式：纯文字 / 语音切换 + 播报控制
    el('btn-mode-text').addEventListener('click', function () {
      setVoiceMode(false);
    });
    el('btn-mode-voice').addEventListener('click', function () {
      setVoiceMode(true);
    });
    el('btn-voice-answer').addEventListener('click', toggleVoiceAnswer);
    el('btn-voice-fallback').addEventListener('click', function () {
      setVoiceMode(false);
    });
    el('btn-tts-stop').addEventListener('click', function () {
      haltSpeech();
      setTtsStatus('已停止播报。', '');
    });
    el('btn-tts-replay').addEventListener('click', function () {
      haltSpeech(); // 先停止当前播报并清空旧队列
      speakText(getReplayText()); // 有追问重播追问，否则重播主题目
    });

    // 成长报告入口与导航
    el('btn-growth-jobs').addEventListener('click', function () {
      openGrowth(false);
    });
    el('btn-growth').addEventListener('click', function () {
      openGrowth(false);
    });
    el('btn-growth-refresh').addEventListener('click', function () {
      openGrowth(true);
    });
    var growthPrintBtn = el('btn-growth-print');
    if (growthPrintBtn) {
      growthPrintBtn.addEventListener('click', function () {
        window.print();
      });
    }
    el('btn-growth-back').addEventListener('click', function () {
      // 有已渲染的报告（实时或历史详情）就回到报告详情，否则回首页
      if (state.reportView) {
        showView('report');
        return;
      }
      showView('jobs');
      setHomePage('home');
    });
    el('btn-growth-home').addEventListener('click', function () {
      showView('jobs');
      setHomePage('home');
    });

    setupVoice();
    setupDictation();
    initTtsVoices();
    setBusy(false);
    setupHomeBanner();
    setupQuestionNavToggle();
    setupHomeSidebar();
    var homeHistoryRefresh = el('btn-home-history-refresh');
    if (homeHistoryRefresh) {
      homeHistoryRefresh.addEventListener('click', function () {
        loadHomeHistory(true);
      });
    }
    loadHomeHistory();
    // 刷新 / 关闭页面前同步保存一次，避免防抖窗口内的输入丢失
    window.addEventListener('pagehide', saveInterviewSnapshot);
    restoreInterviewOnLoad(); // 有可恢复的答题进度时直接进入答题页并给出温和提示
    loadJobs();
  }

  /** 首页 Banner：图片缺失时降级为渐变占位；按钮只滚动到岗位列表，不新增业务流程 */
  function setupHomeBanner() {
    var banner = el('home-banner');
    var img = el('home-banner-img');
    if (banner && img) {
      var markMissing = function () {
        banner.classList.add('home-banner--no-image');
      };
      if (img.complete && !img.naturalWidth) {
        markMissing();
      } else if (img.complete && img.naturalWidth) {
        banner.classList.add('home-banner--image-ready');
      }
      img.addEventListener('load', function () {
        banner.classList.add('home-banner--image-ready');
      });
      img.addEventListener('error', markMissing);
    }

    var startBtn = el('btn-banner-start');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        // 从首页切到岗位选择页，再滚到岗位标题并聚焦第一个岗位卡
        if (homePage !== 'jobs') {
          setHomePage('jobs');
        }
        var list = el('jobs-list');
        if (!list) {
          return;
        }
        var firstJob = list.querySelector('.job-card');
        if (firstJob) {
          firstJob.focus({ preventScroll: true });
        }
        // 滚到「选择面试岗位」标题，标题与列表都设了 scroll-margin-top，避免被顶部区域压住
        var target = el('jobs-heading') || list;
        var reduceMotion = window.matchMedia
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
