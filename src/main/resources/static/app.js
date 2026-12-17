/* ===== AI 模拟面试 前端逻辑（原生 JS，无框架） ===== */
(function () {
  'use strict';

  // 接口统一走同源相对路径，由 Spring Boot 静态资源 + /api 一起提供
  var ENDPOINTS = {
    jobs: '/api/jobs',
    questions: function (job) { return '/api/questions?job=' + encodeURIComponent(job); },
    chat: '/api/chat',
    report: '/api/report',
    reports: '/api/reports',
    reportFile: function (file) { return '/api/reports/' + encodeURIComponent(file); }
  };

  var JOB_NAME_FALLBACK = { java: 'Java 后端', web: 'Web 前端' };

  var VOICE_IDLE_HINT = '语音输入使用浏览器识别（zh-CN），首次使用需允许麦克风权限。';

  var DIMENSIONS = [
    ['technical', '技术正确性'],
    ['depth', '知识深度'],
    ['logic', '表达逻辑'],
    ['match', '岗位匹配度']
  ];

  var state = {
    jobId: '',
    jobName: '',
    questions: [],
    index: 0,
    threads: Object.create(null),   // 题号 -> 聊天记录
    answers: Object.create(null),   // 题号 -> 最终回答
    drafts: Object.create(null),    // 题号 -> textarea 草稿
    liveReport: null,               // 本次面试生成的报告
    voiceSupported: false,
    listening: false,
    recognition: null,
    busy: false
  };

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

  async function apiFetch(path, options) {
    var opts = Object.assign({ headers: {} }, options || {});
    var res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      throw new ApiError('网络请求失败，请确认后端服务已启动（' + path + '）。', 'NETWORK');
    }

    var data = null;
    var badJson = false;
    try {
      data = await res.json();
    } catch (e) {
      badJson = true;
    }

    if (!res.ok) {
      var msg = data && typeof data.error === 'string' && data.error
        ? data.error
        : '请求失败（HTTP ' + res.status + '）';
      throw new ApiError(msg, data && data.code ? String(data.code) : 'HTTP_' + res.status);
    }

    // 后端部分接口（如 /api/reports/{file}）出错时仍是 200 + { error }
    if (data && typeof data === 'object' && typeof data.error === 'string' && data.error) {
      throw new ApiError(data.error, data.code ? String(data.code) : '');
    }

    if (badJson) {
      throw new ApiError('服务端返回的内容不是合法 JSON。', 'BAD_JSON');
    }
    return data;
  }

  function postJSON(path, payload) {
    return apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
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

  /* ===== 视图切换 ===== */
  var VIEWS = ['jobs', 'interview', 'report'];

  function showView(name) {
    VIEWS.forEach(function (view) {
      el('view-' + view).hidden = view !== name;
    });
    window.scrollTo(0, 0);
  }

  /* ===== 通用 UI 片段 ===== */
  function stateNode(text, variant) {
    var p = document.createElement('p');
    p.className = 'state' + (variant ? ' state--' + variant : '');
    p.textContent = text;
    return p;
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

  /* ===== 视图一：岗位选择 ===== */
  async function loadJobs() {
    var box = el('jobs-list');
    box.textContent = '';
    box.appendChild(stateNode('正在加载岗位…'));

    try {
      var data = await apiFetch(ENDPOINTS.jobs);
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

  function jobCard(job) {
    var id = typeof job.id === 'string' ? job.id : '';
    var name = asText(job.name, id || '未命名岗位');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'job-card';

    var nameNode = document.createElement('span');
    nameNode.className = 'job-name';
    nameNode.textContent = name;

    var metaNode = document.createElement('span');
    metaNode.className = 'job-meta';
    metaNode.textContent = '岗位标识：' + (id || '未提供');

    var goNode = document.createElement('span');
    goNode.className = 'job-go';
    goNode.textContent = '开始面试 →';

    btn.appendChild(nameNode);
    btn.appendChild(metaNode);
    btn.appendChild(goNode);
    btn.addEventListener('click', function () {
      startInterview({ id: id, name: name });
    });
    return btn;
  }

  /* ===== 视图二：面试对话 ===== */
  async function startInterview(job) {
    haltVoice(); // 进入新面试前先收口语音，避免上一轮识别残留
    state.jobId = job.id || '';
    state.jobName = job.name || JOB_NAME_FALLBACK[job.id] || job.id || '未知岗位';
    state.questions = [];
    state.index = 0;
    state.threads = Object.create(null);
    state.answers = Object.create(null);
    state.drafts = Object.create(null);
    state.liveReport = null;
    state.busy = false;

    el('job-badge').textContent = state.jobName;
    el('progress').textContent = '正在加载题目…';

    var card = el('question-card');
    card.textContent = '';
    card.appendChild(stateNode('正在加载题目…'));

    var thread = el('thread');
    thread.textContent = '';
    thread.hidden = true;

    el('answer-box').hidden = true;
    el('answer-input').value = '';
    if (state.voiceSupported) {
      setVoiceStatus(VOICE_IDLE_HINT, '');
    }
    setBusy(false);

    showView('interview');

    try {
      var data = await apiFetch(ENDPOINTS.questions(state.jobId));
      var list = data && Array.isArray(data.questions)
        ? data.questions.filter(function (q) { return q && typeof q === 'object'; })
        : [];

      if (!list.length) {
        el('progress').textContent = '';
        card.textContent = '';
        card.appendChild(stateNode('该岗位暂时没有可用题目。'));
        return;
      }

      state.questions = list;
      state.index = 0;
      el('answer-box').hidden = false;
      renderQuestion();
    } catch (err) {
      el('progress').textContent = '';
      card.textContent = '';
      card.appendChild(errorNode(err, function () {
        startInterview({ id: state.jobId, name: state.jobName });
      }));
    }
  }

  function renderQuestion() {
    haltVoice(); // 新题渲染时统一回到未聆听状态，不携带上一题的聆听提示或禁用态
    var q = state.questions[state.index] || {};
    el('progress').textContent = '第 ' + (state.index + 1) + ' / ' + state.questions.length + ' 题';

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

    setBusy(false);
  }

  function renderThread() {
    var box = el('thread');
    box.textContent = '';
    var msgs = state.threads[state.index] || [];
    if (!msgs.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    msgs.forEach(function (msg) {
      box.appendChild(bubbleNode(msg));
    });
  }

  function bubbleNode(msg) {
    var wrap = document.createElement('div');
    wrap.className = 'bubble bubble--' + (msg.role || 'ai');

    var label = document.createElement('span');
    label.className = 'bubble-label';
    label.textContent = msg.role === 'user' ? '我' : (msg.role === 'error' ? '提示' : '面试官追问');

    var body = document.createElement('p');
    body.className = 'bubble-text';
    body.textContent = msg.text;

    wrap.appendChild(label);
    wrap.appendChild(body);
    return wrap;
  }

  function pushMessage(role, text) {
    if (!state.threads[state.index]) {
      state.threads[state.index] = [];
    }
    state.threads[state.index].push({ role: role, text: text });
    renderThread();
  }

  async function submitAnswer() {
    if (state.busy) {
      return;
    }
    var q = state.questions[state.index];
    if (!q) {
      return;
    }

    var input = el('answer-input');
    var answer = input.value.trim();
    if (!answer) {
      showToast('请先输入你的回答，或使用语音输入。');
      input.focus();
      return;
    }

    pushMessage('user', answer);
    state.answers[state.index] = answer; // 记录本题最新一次回答作为最终回答
    input.value = '';
    state.drafts[state.index] = '';      // 已提交，清掉本题草稿，避免切回来重复出现
    setBusy(true);

    try {
      var data = await postJSON(ENDPOINTS.chat, {
        job: state.jobId,
        question: asText(q.question, ''),
        answer: answer
      });
      var followUp = data && typeof data.followUp === 'string' ? data.followUp.trim() : '';
      pushMessage('ai', followUp || '面试官没有额外追问，你可以补充要点，或进入下一题。');
    } catch (err) {
      var code = err && err.code ? '（' + err.code + '）' : '';
      pushMessage('error', 'AI 追问请求失败' + code + '：' + ((err && err.message) || '未知错误'));
    } finally {
      setBusy(false);
    }
  }

  function keepTypedAnswer() {
    var typed = el('answer-input').value.trim();
    if (typed) {
      state.answers[state.index] = typed;
    }
  }

  /** 离开当前题目前保存 textarea 草稿（气泡与最终回答在提交时已按题号存好） */
  function saveCurrentQuestionState() {
    state.drafts[state.index] = el('answer-input').value;
  }

  function goPrev() {
    if (state.busy || state.index <= 0) {
      return;
    }
    saveCurrentQuestionState();
    haltVoice(); // 切换题目时停止识别，避免语音结果落到另一题
    state.index -= 1;
    renderQuestion();
  }

  function goNext() {
    if (state.busy) {
      return;
    }
    if (state.index >= state.questions.length - 1) {
      return;
    }
    saveCurrentQuestionState();
    keepTypedAnswer();
    haltVoice();
    state.index += 1;
    renderQuestion();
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
    state.drafts = Object.create(null);
    state.liveReport = null;
    state.busy = false;

    el('job-badge').textContent = '岗位';
    el('progress').textContent = '';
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
    setBusy(false);
  }

  function reselectJob() {
    if (state.busy) {
      return;
    }
    if (!window.confirm('确定放弃当前面试并重新选择岗位吗？')) {
      return;
    }
    resetInterview();
    showView('jobs');
    loadJobs(); // 重新拉取岗位，保证下一次是干净的新面试
  }

  function setBusy(value) {
    state.busy = value;
    var isLast = state.index >= state.questions.length - 1;

    el('btn-submit').disabled = value;
    el('btn-submit').textContent = value ? '提交中…' : '提交回答';
    el('btn-finish').disabled = value;
    el('btn-next').disabled = value || isLast;
    el('btn-prev').disabled = value || state.index <= 0;
    el('btn-reselect').disabled = value;
  }

  /* ===== 语音输入（浏览器原生 SpeechRecognition） ===== */
  // 语音会话号：每次启动或中止都自增，旧识别残留的回调凭它自动失效
  var voiceSession = 0;

  function getRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function setVoiceStatus(text, variant) {
    var node = el('voice-status');
    node.textContent = text || '';
    node.className = 'voice-status' + (variant ? ' voice-status--' + variant : '');
  }

  function updateVoiceUI(listening) {
    var btn = el('btn-voice');
    if (!state.voiceSupported) {
      btn.disabled = true;
      return;
    }
    btn.disabled = false;
    btn.textContent = listening ? '结束语音输入' : '语音输入';
    btn.classList.toggle('btn--recording', !!listening);
  }

  function setupVoice() {
    var btn = el('btn-voice');
    if (!getRecognitionCtor()) {
      state.voiceSupported = false;
      btn.disabled = true;
      btn.title = '当前浏览器不支持语音识别';
      setVoiceStatus('当前浏览器不支持语音输入，请使用 Chrome / Edge，或直接使用文本输入。', 'warn');
      return;
    }
    state.voiceSupported = true;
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

  function startVoice() {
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
  async function finishInterview() {
    if (state.busy) {
      return;
    }
    keepTypedAnswer();

    var answers = state.questions
      .map(function (q, i) {
        return {
          q: asText(q && q.question, ''),
          a: typeof state.answers[i] === 'string' ? state.answers[i] : ''
        };
      })
      .filter(function (item) {
        return item.a.trim() !== '';
      });

    if (!answers.length) {
      showToast('还没有有效回答，请至少完成一道题的作答。');
      return;
    }

    var root = el('report-root');
    root.textContent = '';
    root.appendChild(stateNode('正在生成评估报告…'));
    el('history-list').textContent = '';
    el('history-list').appendChild(stateNode('正在加载历史报告…'));

    showView('report');
    setBusy(true);

    try {
      var data = await postJSON(ENDPOINTS.report, { job: state.jobId, answers: answers });
      state.liveReport = (data && typeof data === 'object') ? data : {};
      renderReport(state.liveReport, { source: 'live' });
      loadHistory();
    } catch (err) {
      root.textContent = '';
      root.appendChild(errorNode(err, finishInterview));
    } finally {
      setBusy(false);
    }
  }

  function renderReport(raw, meta) {
    var report = (raw && typeof raw === 'object') ? raw : {};
    var info = meta || {};
    var root = el('report-root');
    root.textContent = '';

    // 历史报告提示条
    if (info.source === 'history') {
      var banner = document.createElement('div');
      banner.className = 'banner';

      var bannerText = document.createElement('span');
      bannerText.textContent = '正在查看历史报告：' + asText(info.file, '未命名文件');
      banner.appendChild(bannerText);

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

    // 报告头部：岗位、文件名、评分模式
    var head = document.createElement('div');
    head.className = 'card report-head';

    var headTitle = document.createElement('h3');
    headTitle.textContent = state.jobName ? state.jobName + ' · 面试评估' : '面试评估';
    head.appendChild(headTitle);

    var fileName = asText(report.reportFile, info.source === 'history' ? asText(info.file, '') : '');
    var metaLine = document.createElement('p');
    metaLine.className = 'report-meta';
    metaLine.textContent = fileName ? '报告文件：' + fileName : '本次报告未返回文件名。';
    head.appendChild(metaLine);

    if (report.mode === 'demo') {
      var demoNotice = document.createElement('p');
      demoNotice.className = 'notice notice--demo';
      demoNotice.textContent = '当前为模拟评分模式（后端未配置真实大模型 API Key，评分由本地知识库关键词匹配生成）。';
      head.appendChild(demoNotice);
    } else if (report.mode === 'fallback') {
      var fallbackNotice = document.createElement('p');
      fallbackNotice.className = 'notice notice--fallback';
      fallbackNotice.textContent = '本次评估由本地规则生成（AI 服务暂不可用）；规则参考分范围 0~50，不可与真实模型分直接比较。';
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
    root.appendChild(head);

    // 四维分数
    var scores = (report.scores && typeof report.scores === 'object') ? report.scores : {};
    var scoreSection = document.createElement('section');
    scoreSection.className = 'panel';
    scoreSection.appendChild(panelTitle('四维评分'));

    var scoreGrid = document.createElement('div');
    scoreGrid.className = 'score-grid';
    DIMENSIONS.forEach(function (dim) {
      scoreGrid.appendChild(scoreCard(dim[1], asScore(scores[dim[0]])));
    });
    scoreSection.appendChild(scoreGrid);
    root.appendChild(scoreSection);

    // 亮点 / 不足 / 建议
    var listSection = document.createElement('section');
    listSection.className = 'panel';
    listSection.appendChild(panelTitle('总体评价'));

    var listGrid = document.createElement('div');
    listGrid.className = 'list-grid';
    listGrid.appendChild(listPanel('亮点', asList(report.highlights)));
    listGrid.appendChild(listPanel('不足', asList(report.weaknesses)));
    listGrid.appendChild(listPanel('建议', asList(report.suggestions)));
    listSection.appendChild(listGrid);
    root.appendChild(listSection);

    // 逐题证据
    root.appendChild(evidenceSection(report.evidence));
  }

  function scoreCard(label, value) {
    var card = document.createElement('div');
    card.className = 'score-card';

    var name = document.createElement('div');
    name.className = 'score-name';
    name.textContent = label;

    var val = document.createElement('div');
    val.className = 'score-value';
    val.textContent = String(value);

    var unit = document.createElement('span');
    unit.className = 'score-unit';
    unit.textContent = '分';
    val.appendChild(unit);

    var track = document.createElement('div');
    track.className = 'bar-track';
    var fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = value + '%';
    track.appendChild(fill);

    card.appendChild(name);
    card.appendChild(val);
    card.appendChild(track);
    return card;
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
      li.textContent = text;
      ul.appendChild(li);
    });
    panel.appendChild(ul);
    return panel;
  }

  function evidenceSection(evidence) {
    var items = Array.isArray(evidence)
      ? evidence.filter(function (item) { return item && typeof item === 'object'; })
      : [];

    var section = document.createElement('section');
    section.className = 'panel';
    section.appendChild(panelTitle('逐题证据（可追溯）'));

    if (!items.length) {
      section.appendChild(stateNode('本次报告没有返回逐题证据。'));
      return section;
    }

    var list = document.createElement('div');
    list.className = 'evidence-list';

    items.forEach(function (item, index) {
      var card = document.createElement('article');
      card.className = 'evidence-card';

      var title = document.createElement('h4');
      title.className = 'evidence-question';
      title.textContent = (index + 1) + '. ' + asText(item.question, '（题干缺失）');
      card.appendChild(title);

      var rows = [
        ['原话', asText(item.quote, '（未记录原话）'), 'quote'],
        ['扣分理由', asText(item.reason, '（未提供理由）'), 'reason'],
        ['薄弱知识点', asText(item.weakPoint, '（未标明薄弱点）'), 'weak'],
        ['命中知识条目', asText(item.knowledge, '（未命中知识库条目）'), 'knowledge']
      ];

      rows.forEach(function (row) {
        var rowNode = document.createElement('div');
        rowNode.className = 'evidence-row evidence-row--' + row[2];

        var labelNode = document.createElement('span');
        labelNode.className = 'evidence-label';
        labelNode.textContent = row[0];

        var valueNode = document.createElement('p');
        valueNode.className = 'evidence-value';
        valueNode.textContent = row[1];

        rowNode.appendChild(labelNode);
        rowNode.appendChild(valueNode);
        card.appendChild(rowNode);
      });

      list.appendChild(card);
    });

    section.appendChild(list);
    return section;
  }

  /* ===== 历史报告 ===== */
  async function loadHistory() {
    var box = el('history-list');
    box.textContent = '';
    box.appendChild(stateNode('正在加载历史报告…'));

    try {
      var data = await apiFetch(ENDPOINTS.reports);
      var files = data && Array.isArray(data.reports)
        ? data.reports.filter(function (f) { return typeof f === 'string' && f.trim(); })
        : [];

      box.textContent = '';
      if (!files.length) {
        box.appendChild(stateNode('暂无历史报告。'));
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
      var data = await apiFetch(ENDPOINTS.reportFile(file));
      renderReport(data, { source: 'history', file: file });
      showView('report');
    } catch (err) {
      showToast('读取历史报告失败：' + ((err && err.message) || '未知错误'));
    } finally {
      if (btn) {
        btn.disabled = false;
      }
    }
  }

  /* ===== 初始化 ===== */
  function init() {
    el('btn-submit').addEventListener('click', submitAnswer);
    el('btn-prev').addEventListener('click', goPrev);
    el('btn-next').addEventListener('click', goNext);
    el('btn-finish').addEventListener('click', finishInterview);
    el('btn-reselect').addEventListener('click', reselectJob);
    el('btn-history-refresh').addEventListener('click', loadHistory);

    el('btn-retry').addEventListener('click', function () {
      if (state.jobId) {
        startInterview({ id: state.jobId, name: state.jobName });
      } else {
        showView('jobs');
      }
    });

    el('btn-home').addEventListener('click', function () {
      showView('jobs');
    });

    setupVoice();
    setBusy(false);
    loadJobs();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
