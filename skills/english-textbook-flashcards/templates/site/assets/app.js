/**
 * 英文闪卡园 · 交互逻辑（无依赖、无构建）
 * - 5 Tab：单词 / 情景 / 音乐 / 故事会 / 游戏
 * - 单词只按教材年级（1–6 / 拓展）筛选，不再按主题分类
 * - 音标默认隐藏，点击卡片显示音标并朗读；未读词高亮
 * - 场景对话 & 英文歌谣播放器（Web Audio 旋律 + 文字跟读）
 * - 故事会：逐句朗读，支持单句/连续播放
 * - 互动游戏：听音选词 + 看中文选英文，支持错词加权与「错词本」
 * - 间隔重复（Leitner 1/2/4/7/15 天）：卡片标「认识 / 不认识」，今日复习入口
 * - 深浅色主题，记忆在 localStorage
 * - 学习记录键名与家庭学习站统一：learn:wrong:english / learn:srs:english / learn:daily:english /
 *   learn:done:english / learn:goal:english，连续打卡 learn:streak 三站共用；旧 flashcard:* 键自动迁移
 */
(function () {
  'use strict';

  var ALL_CATEGORIES = Array.isArray(window.WORD_CATEGORIES) ? window.WORD_CATEGORIES : [];
  var CATEGORIES = ALL_CATEGORIES.filter(function (c) { return !c.hidden; });
  var SCENES = Array.isArray(window.DIALOGUE_SCENES) ? window.DIALOGUE_SCENES : [];
  var SONGS = Array.isArray(window.SONG_LIBRARY) ? window.SONG_LIBRARY : [];
  var STORIES = Array.isArray(window.STORY_LIBRARY) ? window.STORY_LIBRARY : [];
  var STORY_GLOSSARY = window.STORY_GLOSSARY || {};

  if (!CATEGORIES.length) return;

  var KEY_THEME = 'flashcard:theme';
  var KEY_GAME_SCORE = 'flashcard:gameScore';
  // 学习记录：与语文站、数学站统一使用 learn:<用途>:<学科> 约定
  var KEY_SEEN = 'learn:done:english';
  var KEY_SRS = 'learn:srs:english';
  var KEY_WRONG = 'learn:wrong:english';
  var KEY_DAILY = 'learn:daily:english';
  var KEY_GOAL = 'learn:goal:english';
  var KEY_STREAK = 'learn:streak';
  // 迁移期旧键（只读兜底，迁移成功后删除）
  var LEGACY_KEYS = {
    seen: 'flashcard:seen',
    srs: 'flashcard:srs',
    wrong: 'flashcard:wrong',
    daily: 'flashcard:daily',
    goal: 'flashcard:goal'
  };
  var KEY_COMPACT = 'flashcard:compact';
  // Leitner 5 盒：认识后依次间隔 1 / 2 / 4 / 7 / 15 天，不认识则当天再复习
  var SRS_INTERVALS = [1, 2, 4, 7, 15];
  var DEFAULT_GOAL = 10;
  var DAILY_KEEP_DAYS = 60;

  var rootEl = document.documentElement;
  var synth = window.speechSynthesis;
  var supportsSpeech = !!synth && typeof window.SpeechSynthesisUtterance === 'function';

  /* ============ Scene context tags ============ */
  var SCHOOL_SCENE_IDS = ['class','asking','identify','time','sports','weekend','bedtime',
                          'packing-bag','show-and-tell','five-senses','protect-earth','future-plans','art-class'];
  var LIFE_SCENE_IDS   = ['washup','morning','noon','evening','eating','toilet','feelings',
                          'transport-bus','restaurant','doctor','shopping-store','post-office','fix-thing',
                          'directions','birthday',
                          'favourite-season','on-the-farm','sounds-around','childrens-day',
                          'growing-sunflower','grandparents-day','safety-first'];

  function getSceneGroup(id) {
    if (SCHOOL_SCENE_IDS.indexOf(id) !== -1) return 'school';
    if (LIFE_SCENE_IDS.indexOf(id) !== -1)  return 'life';
    return 'fun';
  }

  /* ============ Storage ============ */
  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) {}
  }
  function loadJsonStore(key) {
    try {
      var obj = JSON.parse(readStore(key) || '{}');
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  }
  // 旧 flashcard:* 学习键 → learn:*:<subject>：新键缺失时复制旧值并删除旧键
  function migrateKey(newKey, oldKey) {
    try {
      if (window.localStorage.getItem(newKey) != null) return;
      var old = window.localStorage.getItem(oldKey);
      if (old == null) return;
      window.localStorage.setItem(newKey, old);
      window.localStorage.removeItem(oldKey);
    } catch (e) {}
  }

  /* ============ 录音跟读：MediaRecorder，音频只存内存 Blob，不落盘不上传 ============ */
  var MAX_RECORD_SEC = 8;
  function createVoiceRecorder(opts) {
    var rec = null, chunks = [], stream = null, url = null, timer = null, sec = 0, active = false;
    function stop() {
      if (timer) { window.clearInterval(timer); timer = null; }
      if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
      if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (e) {} }
      active = false;
      opts.onStop();
    }
    function cleanup() {
      if (timer) { window.clearInterval(timer); timer = null; }
      if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
      if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (e) {} }
      active = false;
      if (url) { URL.revokeObjectURL(url); url = null; }
    }
    function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        opts.onFallback('当前环境不支持录音，已降级为「听标准音 + 自评」');
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        stream = s; chunks = [];
        try { rec = new MediaRecorder(s); } catch (e) {
          cleanup();
          opts.onFallback('录音初始化失败，已降级为「听标准音 + 自评」');
          return;
        }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          if (url) { URL.revokeObjectURL(url); url = null; }
          if (!chunks.length) return;
          url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
          opts.onReady(url);
        };
        rec.start();
        active = true;
        sec = 0;
        opts.onTick(0);
        opts.onStart();
        timer = window.setInterval(function () {
          sec++;
          opts.onTick(sec);
          if (sec >= MAX_RECORD_SEC) stop();
        }, 1000);
      }).catch(function () {
        cleanup();
        opts.onFallback('麦克风未授权或不可用，已降级为「听标准音 + 自评」');
      });
    }
    return { start: start, stop: stop, cleanup: cleanup, isActive: function () { return active; } };
  }
  // 按本地自然日计天数，避免跨时区或 UTC 零点导致的复习日错位
  function todayIndex() {
    var d = new Date();
    return Math.floor((Date.now() - d.getTimezoneOffset() * 60000) / 86400000);
  }
  migrateKey(KEY_SEEN, LEGACY_KEYS.seen);
  migrateKey(KEY_SRS, LEGACY_KEYS.srs);
  migrateKey(KEY_WRONG, LEGACY_KEYS.wrong);
  migrateKey(KEY_DAILY, LEGACY_KEYS.daily);
  migrateKey(KEY_GOAL, LEGACY_KEYS.goal);

  var srs = loadJsonStore(KEY_SRS);
  var wrongWords = loadJsonStore(KEY_WRONG);
  // 每日学习记录：{ 'YYYY-MM-DD': ['apple', ...] }，只留近 60 天
  var daily = loadJsonStore(KEY_DAILY);
  var goal = parseInt(readStore(KEY_GOAL) || '', 10) || DEFAULT_GOAL;

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  // todayIndex 是本地自然日序号，用 UTC 读回日期得到 YYYY-MM-DD
  function dayKey(idx) {
    var d = new Date(idx * 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function dailyList(idx) {
    var list = daily[dayKey(idx)];
    return Array.isArray(list) ? list : [];
  }
  // 三站共用总打卡 { last, days }：与数学站 learn:streak 同口径，同一天只增加一次
  function bumpSharedStreak(idx) {
    var st = loadJsonStore(KEY_STREAK);
    var d = dayKey(idx);
    if (st.last === d) return;
    st.days = st.last === dayKey(idx - 1) ? (Number(st.days) || 0) + 1 : 1;
    st.last = d;
    writeStore(KEY_STREAK, JSON.stringify(st));
  }
  function recordStudy(en) {
    var idx = todayIndex();
    var key = dayKey(idx);
    var list = Array.isArray(daily[key]) ? daily[key] : [];
    if (list.indexOf(en) === -1) list.push(en);
    daily[key] = list;
    var cutoff = dayKey(idx - DAILY_KEEP_DAYS);
    Object.keys(daily).forEach(function (k) { if (k < cutoff) delete daily[k]; });
    writeStore(KEY_DAILY, JSON.stringify(daily));
    bumpSharedStreak(idx);
  }
  // 今天还没学则从昨天往回数，保证“昨晚学的、今天早上还连着”
  function currentStreak() {
    // 优先显示三站共用的总打卡天数
    var shared = loadJsonStore(KEY_STREAK);
    if (typeof shared.days === 'number' && shared.days > 0) return shared.days;
    var idx = todayIndex();
    if (!dailyList(idx).length) idx -= 1;
    var n = 0;
    while (idx > 0 && dailyList(idx).length) { n++; idx--; }
    return n;
  }
  function bestStreak() {
    var idxs = Object.keys(daily)
      .filter(function (k) { return Array.isArray(daily[k]) && daily[k].length && !isNaN(Date.parse(k + 'T00:00:00Z')); })
      .map(function (k) { return Math.round(Date.parse(k + 'T00:00:00Z') / 86400000); })
      .sort(function (a, b) { return a - b; });
    var best = 0, run = 0, prev = -999;
    idxs.forEach(function (i) {
      run = i === prev + 1 ? run + 1 : 1;
      if (run > best) best = run;
      prev = i;
    });
    var shared = loadJsonStore(KEY_STREAK);
    if (typeof shared.days === 'number' && shared.days > best) best = shared.days;
    return best;
  }

  function isDue(en) {
    var rec = srs[en];
    return !!rec && typeof rec.due === 'number' && rec.due <= todayIndex();
  }
  function wrongCount() { return Object.keys(wrongWords).length; }

  // 卡片与游戏共用一套掌握度记录：认识 → 升级盒并推迟复习；不认识 → 回第 1 盒并进错词本
  // 错词连续答对 2 次自动移出错词本
  function rateWord(en, known) {
    var day = todayIndex();
    var rec = srs[en] || { box: 0, right: 0, wrong: 0 };
    if (known) {
      rec.box = Math.min(SRS_INTERVALS.length, (Number(rec.box) || 0) + 1);
      rec.right = (Number(rec.right) || 0) + 1;
      rec.due = day + SRS_INTERVALS[rec.box - 1];
      var w = wrongWords[en];
      if (w) {
        w.streak = (Number(w.streak) || 0) + 1;
        w.last = day;
        if (w.streak >= 2) delete wrongWords[en];
      }
    } else {
      rec.box = 1;
      rec.wrong = (Number(rec.wrong) || 0) + 1;
      rec.due = day;
      var w2 = wrongWords[en] || { count: 0, streak: 0 };
      w2.count = (Number(w2.count) || 0) + 1;
      w2.streak = 0;
      w2.last = day;
      wrongWords[en] = w2;
    }
    rec.last = day;
    srs[en] = rec;
    recordStudy(en);
    writeStore(KEY_SRS, JSON.stringify(srs));
    writeStore(KEY_WRONG, JSON.stringify(wrongWords));
    updateWrongUi();
    updateReviewUi();
    updateProgressUi();
    return rec;
  }
  function srsLabel(rec) {
    if (!rec) return '';
    var left = (Number(rec.due) || 0) - todayIndex();
    if (left <= 0) return '↻ 今天再复习一次';
    return '✓ ' + left + ' 天后复习';
  }

  /* ============ 浏览器兼容 / 语音可用性 ============ */
  var KEY_COMPAT_DISMISS = 'flashcard:compatTipDismissed';
  var KEY_COMPAT_SESSION = 'flashcard:compatTipShown';
  var COMPAT_BROWSERS = 'Chrome / Safari / Edge';

  // 内置浏览器通常缺少英文语音包，表现为“点了没声音”，需要单独提示
  var WEAK_BROWSERS = [
    { re: /HuaweiBrowser|HMSCore/i, name: '华为浏览器' },
    { re: /MicroMessenger/i, name: '微信内置浏览器' },
    { re: /\bQQ\//i, name: 'QQ 内置浏览器' },
    { re: /UCBrowser|UBrowser/i, name: 'UC 浏览器' },
    { re: /Quark/i, name: '夸克浏览器' },
    { re: /MiuiBrowser/i, name: '小米浏览器' },
    { re: /baiduboxapp/i, name: '百度 App' },
    { re: /DingTalk/i, name: '钉钉内置浏览器' },
    { re: /AlipayClient/i, name: '支付宝内置浏览器' },
    { re: /Weibo/i, name: '微博内置浏览器' }
  ];

  function detectWeakBrowser() {
    var ua = navigator.userAgent || '';
    for (var i = 0; i < WEAK_BROWSERS.length; i++) {
      if (WEAK_BROWSERS[i].re.test(ua)) return WEAK_BROWSERS[i].name;
    }
    // HarmonyOS 自带浏览器：UA 里没有主流内核标识，同样按弱环境处理
    if (/HarmonyOS/i.test(ua) && !/(Chrome|CriOS|Edg|Firefox|FxiOS|SamsungBrowser)\//.test(ua)) {
      return '华为浏览器';
    }
    return '';
  }

  var weakBrowser = detectWeakBrowser();
  var speechBroken = !supportsSpeech;
  // 一次朗读失败不能把整页语音判死刑：冷却一段时间后自动重试（下一段可能就好了）
  var speechCooldownUntil = 0;
  var SPEECH_COOLDOWN_MS = 15000;
  var compatEl = null;
  var compatTextEl = null;
  var compatCopyBtn = null;
  var compatHideTimer = null;

  function canSpeak() { return supportsSpeech && (!speechBroken || Date.now() >= speechCooldownUntil); }

  function readTipSession() {
    try { return window.sessionStorage.getItem(KEY_COMPAT_SESSION) || ''; } catch (e) { return ''; }
  }
  function tipShownThisSession(reason) {
    return readTipSession().split('|').indexOf(reason) !== -1;
  }
  function markTipShown(reason) {
    var list = readTipSession().split('|');
    if (list.indexOf(reason) !== -1) return;
    list.push(reason);
    try { window.sessionStorage.setItem(KEY_COMPAT_SESSION, list.join('|')); } catch (e) {}
  }

  function compatMessage(reason) {
    if (reason === 'env') {
      return '当前是' + weakBrowser + '，语音朗读可能没有声音。建议改用 ' + COMPAT_BROWSERS + ' 打开本页。';
    }
    if (reason === 'audio') {
      return '音频加载失败，请先检查网络；如果仍然不行，请改用 ' + COMPAT_BROWSERS + ' 打开本页。';
    }
    if (reason === 'autoplay') {
      return '浏览器拦截了自动播放，请点一下播放器上的 ▶ 再试。';
    }
    return '当前浏览器没能朗读出来：可能没有可用的英文语音（只剩在线音色时，需要能访问 Google / Microsoft 的语音服务），或系统缺少英语语音包。可以试试 Edge 浏览器，或在系统里安装英语语音后刷新本页。';
  }

  function copyCompatLink() {
    var url = window.location.href;
    var done = function () {
      if (!compatCopyBtn) return;
      var label = compatCopyBtn.textContent;
      compatCopyBtn.textContent = '已复制 ✓';
      window.setTimeout(function () {
        if (compatCopyBtn) compatCopyBtn.textContent = label;
      }, 1600);
    };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) {}
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, fallback);
    } else {
      fallback();
    }
  }

  function buildCompatTip() {
    if (compatEl) return compatEl;
    var wrap = document.createElement('div');
    wrap.className = 'compat-tip';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    wrap.hidden = true;

    var icon = document.createElement('span');
    icon.className = 'compat-tip-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '🔈';

    var body = document.createElement('div');
    body.className = 'compat-tip-body';

    var text = document.createElement('p');
    text.className = 'compat-tip-text';

    var actions = document.createElement('div');
    actions.className = 'compat-tip-actions';

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'compat-tip-btn is-primary';
    copy.textContent = '复制本页链接';
    copy.addEventListener('click', copyCompatLink);

    var know = document.createElement('button');
    know.type = 'button';
    know.className = 'compat-tip-btn';
    know.textContent = '知道了';
    know.addEventListener('click', function () {
      writeStore(KEY_COMPAT_DISMISS, '1');
      hideCompatTip();
    });

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'compat-tip-close';
    close.setAttribute('aria-label', '关闭提示');
    close.textContent = '×';
    close.addEventListener('click', hideCompatTip);

    actions.appendChild(copy);
    actions.appendChild(know);
    body.appendChild(text);
    body.appendChild(actions);
    wrap.appendChild(icon);
    wrap.appendChild(body);
    wrap.appendChild(close);
    document.body.appendChild(wrap);

    compatEl = wrap;
    compatTextEl = text;
    compatCopyBtn = copy;
    return wrap;
  }

  function hideCompatTip() {
    if (!compatEl) return;
    if (compatHideTimer) { window.clearTimeout(compatHideTimer); compatHideTimer = null; }
    compatEl.classList.remove('is-visible');
    window.setTimeout(function () {
      if (compatEl && !compatEl.classList.contains('is-visible')) compatEl.hidden = true;
    }, 220);
  }

  function showCompatTip(reason) {
    var proactive = reason === 'env' || reason === 'nospeech';
    if (proactive && readStore(KEY_COMPAT_DISMISS) === '1') return;
    if (tipShownThisSession(reason)) return;
    // 已经提示过整体环境问题，就不再重复弹“朗读失败”
    if (!proactive && (tipShownThisSession('env') || tipShownThisSession('nospeech'))) return;
    markTipShown(reason);

    var el = buildCompatTip();
    if (compatTextEl) compatTextEl.textContent = compatMessage(reason);
    if (compatHideTimer) { window.clearTimeout(compatHideTimer); compatHideTimer = null; }
    el.hidden = false;
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
    // 自动播放被拦截只是一次性提示，看到即可，不打扰阅读
    if (reason === 'autoplay') compatHideTimer = window.setTimeout(hideCompatTip, 6000);
  }

  /* ---- 朗读发音：优先自然音，其次本机音，统一英式 ---- */
  var KEY_VOICE = 'flashcard:voice';
  var VOICE_AUTO = 'auto';
  var voiceCache = [];
  var preferredVoice = null;
  // 打不通的在线音色记在本地（6 小时有效）：刷新后不必再把它试一遍
  var KEY_VOICE_BAD = 'flashcard:voiceBad';
  var VOICE_BAD_TTL_MS = 6 * 60 * 60 * 1000;
  var badVoiceKeys = (function () {
    try {
      var raw = JSON.parse(readStore(KEY_VOICE_BAD) || '{}');
      var now = Date.now();
      var out = {};
      Object.keys(raw || {}).forEach(function (k) {
        if (typeof raw[k] === 'number' && now - raw[k] < VOICE_BAD_TTL_MS) out[k] = raw[k];
      });
      return out;
    } catch (e) { return {}; }
  })();
  function saveBadVoices() {
    try { writeStore(KEY_VOICE_BAD, JSON.stringify(badVoiceKeys)); } catch (e) {}
  }
  var lastVoiceSync = 0;
  var voiceSelectEl = document.getElementById('voice-select');
  var voicePickerEl = document.getElementById('voice-picker');

  function normalizeVoiceLang(lang) {
    return String(lang || '').replace(/_/g, '-').toLowerCase();
  }

  function isEnglishVoice(v) {
    return !!v && /^en(-|$)/.test(normalizeVoiceLang(v.lang));
  }

  function isBritishVoice(v) {
    return !!v && normalizeVoiceLang(v.lang) === 'en-gb';
  }

  function voiceKeyOf(v) {
    return v ? String(v.voiceURI || v.name || '') : '';
  }

  function shortVoiceName(v) {
    var raw = String((v && v.name) || 'English');
    var name = raw
      .replace(/^Microsoft\s+/i, '')
      .replace(/\s*[-–—]\s*English.*$/i, '')
      // 非英语系统音色（名字带语言后缀，如「Huihui - Chinese (Simplified, PRC)」）只留人名
      .replace(/\s*[-–—]\s*(Chinese|Chinese \(Simplified|Chinese \(Traditional)[^)]*\).*$/i, '')
      .replace(/\s*Online\s*\(Natural\)/i, '')
      .replace(/\s*\((?:Natural|Neural|Enhanced|Premium)\)\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return name || raw;
  }

  // 打分：自然音 > 在线音 > 本机音；英式 > 其他英语
  function voiceScore(v) {
    var lang = normalizeVoiceLang(v && v.lang);
    var name = String((v && v.name) || '');
    var score = 0;
    if (lang === 'en-gb') score += 100;
    else if (/^en-(ie|au|nz|za|in|sg)$/.test(lang)) score += 55;
    else if (lang === 'en-us') score += 30;
    else if (/^en(-|$)/.test(lang)) score += 20;
    else return -1;

    if (/natural|neural/i.test(name)) score += 120;
    else if (/online/i.test(name)) score += 60;
    else if (/enhanced|premium/i.test(name)) score += 45;

    if (/google uk english female/i.test(name)) score += 95;
    else if (/google uk english male/i.test(name)) score += 90;
    else if (/\b(libby|sonia|maisie|ryan|thomas|hollie|bella|alfie)\b/i.test(name)) score += 70;
    else if (/\b(serena|kate|daniel|arthur|martha|stephanie|oliver|karen|moira|tessa)\b/i.test(name)) score += 55;
    else if (/\bhazel\b/i.test(name)) score += 35;
    else if (/\b(george|susan)\b/i.test(name)) score += 10;

    // 明显机械/非英语朗读器降权
    if (/compact|espeak|festival|pico|robot|synthesizer|chinese|中文/i.test(name)) score -= 150;
    return score;
  }

  function englishVoices() {
    var out = [];
    for (var i = 0; i < voiceCache.length; i++) {
      var v = voiceCache[i];
      if (!isEnglishVoice(v)) continue;
      var key = voiceKeyOf(v);
      if (key && badVoiceKeys[key]) continue;
      out.push(v);
    }
    out.sort(function (a, b) { return voiceScore(b) - voiceScore(a); });
    return out;
  }

  function pickEnglishVoice() {
    var list = englishVoices();
    return list.length ? list[0] : null;
  }

  function findPreferredVoice() {
    var saved = readStore(KEY_VOICE);
    if (saved && saved !== VOICE_AUTO) {
      for (var i = 0; i < voiceCache.length; i++) {
        var v = voiceCache[i];
        var key = voiceKeyOf(v);
        if (key === saved && isEnglishVoice(v) && !badVoiceKeys[key]) return v;
      }
    }
    // 上次真正出声的音色优先（不一定是英语音色：在线英语音色全部不可用时，
    // 会上次兔底到本机中文音色）：避免每次打开都先等打不通的在线音色超时
    var good = readStore('flashcard:voiceGood');
    if (good) {
      for (var j = 0; j < voiceCache.length; j++) {
        var gv = voiceCache[j];
        if (voiceKeyOf(gv) === good && !badVoiceKeys[good]) return gv;
      }
    }
    return pickEnglishVoice();
  }

  function rememberGoodVoice(voice) {
    var key = voiceKeyOf(voice);
    if (key && readStore('flashcard:voiceGood') !== key) writeStore('flashcard:voiceGood', key);
  }

  // 系统默认（通常是本地中文）音色：英文在线音色全部不可用时的最后一道兔底
  function systemDefaultVoice() {
    var i;
    for (i = 0; i < voiceCache.length; i++) { if (voiceCache[i].default) return voiceCache[i]; }
    for (i = 0; i < voiceCache.length; i++) { if (voiceCache[i].localService !== false) return voiceCache[i]; }
    return null;
  }

  function getActiveVoice() {
    return findPreferredVoice() || preferredVoice || null;
  }

  function applyVoice(u) {
    syncVoicesThrottled();
    var v = getActiveVoice();
    // 英文音色全挂了（全部在线音色都打不通）：退回系统默认音色，总比无声好
    if (!v) v = systemDefaultVoice();
    if (v) { u.voice = v; u.lang = v.lang || 'en-GB'; }
    else { u.lang = u.lang || 'en-GB'; }
  }

  // Edge 等浏览器的在线自然音常常晚于页面加载才出现，朗读前节流刷新一次
  function syncVoicesThrottled() {
    if (!supportsSpeech) return;
    var now = Date.now();
    if (now - lastVoiceSync < 1500) return;
    lastVoiceSync = now;
    refreshSpeechVoices();
  }

  // 在线自然音首次发声偏慢，给它更长等待时间
  function speechStartTimeout() {
    var v = getActiveVoice();
    return v && v.localService === false ? 5000 : 1800;
  }

  /* ---- 角色化发音：场景按说话人分音色，故事分旁白/对白 ---- */
  var FEMALE_VOICE_RE = /(libby|sonia|olivia|maisie|bella|hollie|hazel|susan|serena|kate|martha|stephanie|moira|tessa|karen|samantha|victoria|michelle|aria|jenny|emma|ava|allison|joanna|salli|kimberly|ivy|kendra|zira|ana|female|woman|girl)/i;
  var MALE_VOICE_RE = /(ryan|thomas|george|daniel|arthur|oliver|elliot|ethan|noah|alfie|guy|david|mark|alex|james|eric|steffan|brian|christopher|roger|william|fred|ralph|male|man|boy)/i;
  var CHILD_VOICE_RE = /(alfie|bella|hollie|maisie|noah|\bana\b|child|kid|junior)/i;

  function voiceGender(v) {
    var name = String((v && v.name) || '');
    if (FEMALE_VOICE_RE.test(name)) return 'female';
    if (MALE_VOICE_RE.test(name)) return 'male';
    return '';
  }

  function isChildVoice(v) {
    return CHILD_VOICE_RE.test(String((v && v.name) || ''));
  }

  var PROFILE_ADULT_F = { gender: 'female', age: 'adult', rate: 1.0 };
  var PROFILE_ADULT_M = { gender: 'male', age: 'adult', rate: 0.98 };
  var PROFILE_CHILD = { gender: '', age: 'child', rate: 1.05 };
  var PROFILE_CHILD_F = { gender: 'female', age: 'child', rate: 1.06 };
  var PROFILE_CHILD_M = { gender: 'male', age: 'child', rate: 1.04 };
  var PROFILE_GROUP = { gender: '', age: 'group', rate: 0.98 };
  var PROFILE_NEUTRAL = { gender: '', age: 'adult', rate: 1.0 };

  var FEMALE_SPEAKERS = ['mom','mum','mother','grandma','granny','teacher','nurse','lily','amy','lucy','anna','emma','mrs','ms','miss','queen','princess','witch','sister'];
  var MALE_SPEAKERS = ['tom','ben','dad','father','grandpa','doctor','driver','mr','king','prince','brother','uncle'];
  var CHILD_FEMALE_SPEAKERS = ['amy','lily','lucy','anna','emma','girl'];
  var CHILD_MALE_SPEAKERS = ['tom','ben','jack','leo','boy'];
  var GROUP_SPEAKERS = ['class','everyone','everybody','children','students','family'];

  function speakerProfile(who) {
    var key = String(who || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!key) return PROFILE_NEUTRAL;
    if (GROUP_SPEAKERS.indexOf(key) !== -1) return PROFILE_GROUP;
    if (CHILD_FEMALE_SPEAKERS.indexOf(key) !== -1) return PROFILE_CHILD_F;
    if (CHILD_MALE_SPEAKERS.indexOf(key) !== -1) return PROFILE_CHILD_M;
    if (FEMALE_SPEAKERS.indexOf(key) !== -1) return PROFILE_ADULT_F;
    if (MALE_SPEAKERS.indexOf(key) !== -1) return PROFILE_ADULT_M;
    return PROFILE_NEUTRAL;
  }

  // 音色与角色匹配度：小孩优先童声、女性优先女声、男性优先男声
  function castVoiceRank(v, profile, kidVoicesAvailable) {
    var kid = isChildVoice(v);
    var g = voiceGender(v);
    if (profile.age === 'child') {
      if (kid) return 220;
      // 没有童声时不再区分男女：挑音色最清楚的那个，靠音高塑成童声
      if (!kidVoicesAvailable) return 50;
      if (g === profile.gender) return 60;
      return g ? 40 : 50;
    }
    var rank = kid ? -70 : 30;
    if (profile.gender) {
      if (g === profile.gender) rank += 70;
      else if (g) rank -= 45;
    }
    return rank;
  }

  // usage 记录每个音色在本场被用了几次：同一场里不同角色尽量拿到不同音色
  function pickCastVoice(profile, usage) {
    var list = englishVoices();
    if (!list.length) return null;
    var kidVoicesAvailable = false;
    for (var k = 0; k < list.length; k++) {
      if (isChildVoice(list[k])) { kidVoicesAvailable = true; break; }
    }
    var best = null;
    var bestRank = -Infinity;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var key = voiceKeyOf(v);
      var rank = castVoiceRank(v, profile, kidVoicesAvailable) - (usage[key] || 0) * 400 - i * 0.01;
      if (rank > bestRank) { bestRank = rank; best = v; }
    }
    return best;
  }

  // 有匹配音色就用本色；缺童声/同性音色时，用音高和语速把音色掰成角色该有的样子
  // 童声变调幅度刻意收窄到 1.2 左右：抬太高会把成年音色读出“含混”的失真感
  function castEntry(profile, voice) {
    var vg = voiceGender(voice);
    var kidVoice = isChildVoice(voice);
    var pitch = 1;
    if (profile.age === 'child') {
      // 童声只在成年音色上做轻微抬升（1.1 左右）：抬得越多越容易出现“含混”的失真
      pitch = kidVoice ? 1 : (vg === 'male' ? 1.1 : 1.14);
    } else if (profile.age === 'group') {
      pitch = kidVoice ? 1.12 : 1.06;
    } else if (profile.gender === 'female') {
      pitch = kidVoice ? 1.12 : (vg === 'male' ? 1.14 : 1);
    } else if (profile.gender === 'male') {
      pitch = kidVoice ? 0.8 : (vg === 'female' ? 0.8 : 0.94);
    } else {
      pitch = kidVoice ? 1.06 : (vg === 'male' ? 0.94 : 1);
    }
    return {
      voice: voice || null,
      pitch: pitch,
      rate: profile.rate || 1,
      gender: profile.gender || vg,
      age: profile.age || 'adult'
    };
  }

  function pitchSlotKey(voice, pitch) {
    return voiceKeyOf(voice) + '@' + Number(pitch).toFixed(2);
  }

  // 系统只有一两个英语音色时，同音色的角色再按音高错开，避免听起来是同一个人
  function separateCastPitches(cast) {
    var taken = {};
    var offsets = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36];
    Object.keys(cast).forEach(function (name) {
      var entry = cast[name];
      if (!entry) return;
      var base = Math.min(1.7, Math.max(0.6, entry.pitch || 1));
      var picked = base;
      for (var i = 0; i < offsets.length; i++) {
        var cand = Number(Math.min(1.7, Math.max(0.6, base + offsets[i])).toFixed(2));
        if (!taken[pitchSlotKey(entry.voice, cand)]) { picked = cand; break; }
      }
      entry.pitch = picked;
      taken[pitchSlotKey(entry.voice, picked)] = true;
    });
    return cast;
  }

  function buildSceneCast(lines) {
    var cast = {};
    var usage = {};
    var speakers = [];
    (lines || []).forEach(function (line) {
      if (line && line.who && speakers.indexOf(line.who) === -1) speakers.push(line.who);
    });
    speakers.forEach(function (who) {
      var profile = speakerProfile(who);
      var voice = pickCastVoice(profile, usage);
      if (voice) {
        var key = voiceKeyOf(voice);
        usage[key] = (usage[key] || 0) + 1;
      }
      cast[who] = castEntry(profile, voice);
    });
    return separateCastPitches(cast);
  }

  function voiceSignature() {
    return englishVoices().map(voiceKeyOf).join('|');
  }

  // 音色列表可能晚于首屏到达，按签名判断是否需要重新分配角色音色
  function getSceneCast(state) {
    var sig = voiceSignature();
    if (!state.cast || state.castSig !== sig) {
      state.cast = buildSceneCast(state.lines);
      state.castSig = sig;
    }
    return state.cast;
  }

  function applyCastVoice(u, entry) {
    if (entry && entry.voice && !badVoiceKeys[voiceKeyOf(entry.voice)]) {
      u.voice = entry.voice;
      u.lang = entry.voice.lang || 'en-GB';
      return true;
    }
    applyVoice(u);
    return false;
  }

  /* ---- 故事朗读：旁白 + 对白分段，读出讲故事的语气 ---- */
  var STORY_QUOTE_DEFAULT = {
    'ugly-duckling': 'child', 'lion-and-mouse': 'male', 'fox-and-grapes': 'male',
    'tortoise-and-hare': 'male', 'ant-and-grasshopper': 'male', 'fox-and-crow': 'male',
    'town-mouse-country-mouse': 'male', 'golden-eggs': 'male', 'wind-and-sun': 'neutral',
    'boy-who-cried-wolf': 'male', 'crow-and-pitcher': 'male', 'red-riding-hood': 'child',
    'hansel-and-gretel': 'child', 'snow-white': 'female', 'cinderella': 'female',
    'rapunzel': 'female', 'rumpelstiltskin': 'female', 'frog-prince': 'female',
    'little-match-girl': 'child', 'little-mermaid': 'female', 'thumbelina': 'female',
    'emperors-new-clothes': 'child', 'bremen-musicians': 'male', 'elves-and-shoemaker': 'male',
    'sima-guang': 'child', 'kong-rong': 'child', 'cao-chong': 'child',
    'waiting-by-tree': 'male', 'pulling-seedlings': 'male', 'mending-fold': 'male',
    'mulan': 'female', 'story-of-nian': 'neutral', 'chang-e': 'female'
  };

  // 把一句话拆成「旁白 / 引号里的对白」，对白单独换音色和语调
  function splitStoryParts(text) {
    var parts = [];
    var re = /"([^"]*)"|“([^”]*)”/g;
    var last = 0;
    var m;
    while ((m = re.exec(text))) {
      var pre = text.slice(last, m.index).replace(/^[\s,;:.!?]+/, '').trim();
      if (pre) parts.push({ text: pre, quote: false });
      var quoted = (m[1] !== undefined ? m[1] : m[2]).trim();
      if (quoted) parts.push({ text: quoted, quote: true });
      last = m.index + m[0].length;
    }
    var rest = text.slice(last).replace(/^[\s,;:.!?]+/, '').trim();
    if (rest) parts.push({ text: rest, quote: false });
    if (!parts.length) parts.push({ text: text, quote: false });
    return parts;
  }

  function storyDialogueKey(sentence, storyId) {
    var outside = String(sentence || '').replace(/"[^"]*"|“[^”]*”/g, ' ');
    var t = ' ' + outside.toLowerCase() + ' ';
    if (/\b(child|children|girl|boy|kids?)\b/.test(t)) return 'child';
    if (/\b(witch|stepmother|mother|grandmother|queen|princess|snow white|rapunzel|she|her|sister|nurse)\b/.test(t)) return 'female';
    if (/\b(wolf|father|king|prince|shepherd|hare|fox|ant|frog|tortoise|mouse|neighbour|brothers?|he|his|him|uncle)\b/.test(t)) return 'male';
    if (/\b(everyone|everybody|class|students|friends)\b/.test(t)) return 'group';
    return STORY_QUOTE_DEFAULT[storyId] || 'neutral';
  }

  var STORY_CAST_PROFILES = {
    female: PROFILE_ADULT_F,
    male: PROFILE_ADULT_M,
    child: PROFILE_CHILD,
    group: PROFILE_GROUP,
    neutral: PROFILE_NEUTRAL
  };

  function buildStoryCast(sentences, storyId) {
    var usage = {};
    var narratorVoice = getActiveVoice();
    if (narratorVoice) usage[voiceKeyOf(narratorVoice)] = 1;
    var narrator = castEntry(PROFILE_NEUTRAL, narratorVoice);
    narrator.pitch = 1.0;
    narrator.rate = 0.97;
    var cast = { narrator: narrator };

    // 只给故事里真正出现过的角色分配音色，没用到的角色不占音色名额
    var order = [];
    (sentences || []).forEach(function (sent) {
      if (!sent || !/["“]/.test(sent.en)) return;
      var key = storyDialogueKey(sent.en, storyId);
      if (order.indexOf(key) === -1) order.push(key);
    });

    order.forEach(function (key) {
      var profile = STORY_CAST_PROFILES[key] || PROFILE_NEUTRAL;
      var voice = pickCastVoice(profile, usage);
      if (voice) {
        var vk = voiceKeyOf(voice);
        usage[vk] = (usage[vk] || 0) + 1;
      }
      cast[key] = castEntry(profile, voice);
    });
    return separateCastPitches(cast);
  }

  function renderVoicePicker() {
    if (!voiceSelectEl) return;
    var list = englishVoices();
    if (voicePickerEl) voicePickerEl.hidden = list.length < 2;
    if (list.length < 2) return;

    var selected = readStore(KEY_VOICE) || VOICE_AUTO;
    var frag = document.createDocumentFragment();

    var autoOpt = document.createElement('option');
    autoOpt.value = VOICE_AUTO;
    // 手机上空间窄，只显示「自动」，避免被截断
    var narrow = !!(window.matchMedia && window.matchMedia('(max-width: 560px)').matches);
    var activeVoice = getActiveVoice();
    autoOpt.textContent = narrow
      ? '自动'
      : '自动 · ' + shortVoiceName(activeVoice || list[0]) + (activeVoice && !isEnglishVoice(activeVoice) ? '（系统音色）' : '');
    frag.appendChild(autoOpt);

    var groups = [
      { label: '英式发音（推荐）', items: list.filter(isBritishVoice) },
      { label: '其他英语发音', items: list.filter(function (v) { return !isBritishVoice(v); }) }
    ];
    groups.forEach(function (group) {
      if (!group.items.length) return;
      var og = document.createElement('optgroup');
      og.label = group.label;
      group.items.forEach(function (v) {
        var opt = document.createElement('option');
        opt.value = voiceKeyOf(v);
        opt.textContent = shortVoiceName(v) + (v.localService === false ? ' · 在线' : '');
        og.appendChild(opt);
      });
      frag.appendChild(og);
    });

    voiceSelectEl.innerHTML = '';
    voiceSelectEl.appendChild(frag);
    voiceSelectEl.value = selected;
    if (voiceSelectEl.value !== selected) voiceSelectEl.value = VOICE_AUTO;
  }

  // 在线音失败（断网/超时）时拉黑它，自动退回本机音
  function markVoiceFailed(voice, type) {
    if (!voice || voice.localService !== false) return false;
    if (type !== 'timeout' && type !== 'network' && type !== 'synthesis-failed' &&
        type !== 'audio-busy' && type !== 'not-allowed') return false;
    var key = voiceKeyOf(voice);
    if (!key) return false;
    badVoiceKeys[key] = Date.now();
    saveBadVoices();
    if (readStore(KEY_VOICE) === key) writeStore(KEY_VOICE, VOICE_AUTO);
    preferredVoice = pickEnglishVoice();
    renderVoicePicker();
    return !!preferredVoice;
  }

  function previewVoice() {
    if (!canSpeak()) return;
    window.setTimeout(function () {
      if (!canSpeak()) return;
      var v = getActiveVoice();
      try {
        synth.cancel();
        var u = new window.SpeechSynthesisUtterance('Hello');
        u.lang = v && v.lang ? v.lang : 'en-GB';
        if (v) u.voice = v;
        u.rate = 0.95;
        synth.speak(u);
      } catch (e) {}
    }, 60);
  }

  function refreshSpeechVoices() {
    if (!supportsSpeech) return;
    lastVoiceSync = Date.now();
    var voices = [];
    try { voices = synth.getVoices() || []; } catch (e) { return; }
    if (!voices.length) return;
    voiceCache = voices;
    preferredVoice = pickEnglishVoice();
    if (preferredVoice) speechBroken = false;
    // 用户选过的语音已不存在时回落到自动
    var saved = readStore(KEY_VOICE);
    if (saved && saved !== VOICE_AUTO) {
      var found = false;
      for (var i = 0; i < voiceCache.length; i++) {
        if (voiceKeyOf(voiceCache[i]) === saved && isEnglishVoice(voiceCache[i])) { found = true; break; }
      }
      if (!found) writeStore(KEY_VOICE, VOICE_AUTO);
    }
    renderVoicePicker();
  }

  if (voiceSelectEl) {
    voiceSelectEl.addEventListener('change', function () {
      writeStore(KEY_VOICE, voiceSelectEl.value || VOICE_AUTO);
      preferredVoice = pickEnglishVoice();
      previewVoice();
    });
  }

  function markSpeechBroken(btn) {
    speechBroken = true;
    speechCooldownUntil = Date.now() + SPEECH_COOLDOWN_MS;
    if (speechStartTimer) { window.clearTimeout(speechStartTimer); speechStartTimer = null; }
    if (btn) {
      btn.classList.remove('is-speaking');
      if (speakingBtn === btn) speakingBtn = null;
    }
    showCompatTip('failed');
  }

  function flashButton(btn) {
    if (!btn) return;
    btn.classList.add('is-speaking');
    window.setTimeout(function () { btn.classList.remove('is-speaking'); }, 600);
  }

  function initCompat() {
    if (supportsSpeech) {
      try {
        if (typeof synth.addEventListener === 'function') {
          synth.addEventListener('voiceschanged', refreshSpeechVoices);
        } else {
          synth.onvoiceschanged = refreshSpeechVoices;
        }
      } catch (e) {}
      refreshSpeechVoices();
      // 部分浏览器语音列表异步返回，稍后再刷新几次
      window.setTimeout(refreshSpeechVoices, 500);
      window.setTimeout(refreshSpeechVoices, 1500);
    }
    if (weakBrowser || !supportsSpeech) {
      window.setTimeout(function () {
        showCompatTip(weakBrowser ? 'env' : 'nospeech');
      }, 700);
    }
  }

  /* ============ 单词音标标注 ============ */
  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 在文本中给命中 dict 的单词加上音标。
   * once=true：同一行内每个单词只标注一次（场景对话）；
   * once=false：每次出现都标注（故事会）。
   */
  function appendAnnotated(container, text, dict, once) {
    var words = dict ? Object.keys(dict) : [];
    if (!words.length) { container.textContent = text; return; }
    var values = {};
    words.forEach(function (w) { values[w.toLowerCase()] = dict[w]; });
    words = words.slice().sort(function (a, b) { return b.length - a.length; });
    var pattern = words.map(escapeRegExp).join('|');
    var re = new RegExp('\\b(' + pattern + ')\\b', 'gi');
    var used = {};
    var last = 0, match;
    while ((match = re.exec(text)) !== null) {
      var lower = match[0].toLowerCase();
      if (!values[lower]) continue;
      if (once && used[lower]) continue;
      if (match.index > last) container.appendChild(document.createTextNode(text.slice(last, match.index)));
      used[lower] = true;
      var wrap = document.createElement('span');
      wrap.className = 'word-note';
      wrap.appendChild(document.createTextNode(match[0] + ' '));
      var ipa = document.createElement('span');
      ipa.className = 'word-ipa'; ipa.lang = 'en'; ipa.textContent = values[lower];
      wrap.appendChild(ipa);
      container.appendChild(wrap);
      last = match.index + match[0].length;
    }
    if (last < text.length) container.appendChild(document.createTextNode(text.slice(last)));
  }

  /* ============ Theme ============ */
  function currentTheme() {
    return rootEl.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function syncThemeUi(theme) {
    var isDark = theme === 'dark';
    var label = isDark ? '切换到浅色模式' : '切换到深色模式';
    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', label);
      themeBtn.title = label;
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#1C1B19' : '#FAF7F0');
  }

  var themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      rootEl.setAttribute('data-theme', next);
      writeStore(KEY_THEME, next);
      syncThemeUi(next);
    });
  }

  /* ============ TABS & SEARCH ============ */
  var tabs = document.querySelectorAll('.tab');
  var panels = document.querySelectorAll('.tab-panel');
  var searchWrap = document.getElementById('top-search');
  var searchInput = document.getElementById('global-search');
  var searchClear = document.getElementById('search-clear');
  var searchQuery = '';
  var SEARCH_PLACEHOLDERS = {
    words: '搜索单词（英文 / 中文 / 音标）',
    scenes: '搜索场景对话',
    songs: '搜索歌曲与歌词',
    stories: '搜索故事（标题 / 正文）',
    games: ''
  };

  function activeTab() {
    var el = document.querySelector('.tab.active');
    return el ? el.dataset.tab : 'words';
  }
  function switchTab(name) {
    if (typeof clearGameSpeak === 'function') clearGameSpeak();
    PLAYERS.forEach(function (p) { if (p.cleanupRoleplay) p.cleanupRoleplay(); });
    tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.tab === name); });
    panels.forEach(function (p) { p.classList.toggle('active', p.id === 'tab-' + name); });
    if (searchWrap) searchWrap.hidden = name === 'games';
    if (searchInput) searchInput.placeholder = SEARCH_PLACEHOLDERS[name] || '搜索…';
    applySearch();
  }
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
  });

  function searchTextOf(item) {
    if (!item) return '';
    var parts = [item.en, item.zh, item.id, item.ipa];
    if (Array.isArray(item.lines)) {
      item.lines.forEach(function (l) { parts.push(l.en, l.zh, l.who); });
    }
    if (Array.isArray(item.sentences)) {
      item.sentences.forEach(function (s) { parts.push(s.en, s.zh); });
    }
    if (Array.isArray(item.words)) {
      item.words.forEach(function (w) { parts.push(w.en, w.zh, w.ipa); });
    }
    return parts.join(' ').toLowerCase();
  }
  function matchesSearch(item) {
    return !searchQuery || searchTextOf(item).indexOf(searchQuery) !== -1;
  }
  function ensureSearchEmpty(tabsEl, panelEl) {
    var empty = document.getElementById('search-empty-' + tabsEl.id);
    if (!empty) {
      empty = document.createElement('div');
      empty.id = 'search-empty-' + tabsEl.id;
      empty.className = 'search-empty';
      empty.hidden = true;
      panelEl.parentNode.insertBefore(empty, panelEl.nextSibling);
    }
    return empty;
  }
  // 过滤一种播放器（情景 / 歌曲 / 故事）的导航胶囊；不重建播放器，避免打断播放状态
  function filterPlayerTabs(tabsEl, panelEl, items, dataAttr) {
    if (!tabsEl || !panelEl) return;
    var pills = tabsEl.querySelectorAll('.pill');
    var firstMatch = null;
    pills.forEach(function (pill) {
      var id = pill.getAttribute('data-' + dataAttr);
      var item = items.filter(function (x) { return x.id === id; })[0];
      var ok = matchesSearch(item);
      pill.hidden = !ok;
      if (ok && !firstMatch) firstMatch = pill;
    });
    var active = tabsEl.querySelector('.pill.is-active');
    if (active && active.hidden && firstMatch) firstMatch.click();
    var empty = ensureSearchEmpty(tabsEl, panelEl);
    var noMatch = !!searchQuery && !firstMatch;
    empty.hidden = !noMatch;
    if (noMatch) empty.textContent = '没有找到与「' + searchInput.value.trim() + '」匹配的内容';
    panelEl.hidden = noMatch;
  }

  function applySearch() {
    var tab = activeTab();
    if (tab === 'games') return;
    if (tab === 'words') renderWords();
    if (tab === 'scenes' || !searchQuery) {
      filterPlayerTabs(document.getElementById('scene-tabs'), document.getElementById('scene-panel'), getFilteredScenes(), 'scene');
    }
    if (tab === 'songs' || !searchQuery) {
      filterPlayerTabs(document.getElementById('song-tabs'), document.getElementById('song-panel'), SONGS, 'song');
    }
    if (tab === 'stories' || !searchQuery) {
      filterPlayerTabs(document.getElementById('story-tabs'), document.getElementById('story-panel'), STORIES, 'story');
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      searchQuery = searchInput.value.trim().toLowerCase();
      if (searchClear) searchClear.hidden = !searchInput.value;
      applySearch();
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { searchInput.value = ''; searchInput.dispatchEvent(new Event('input')); searchInput.blur(); }
    });
  }
  if (searchClear) {
    searchClear.addEventListener('click', function () {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input'));
      searchInput.focus();
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target || {};
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
    if (activeTab() === 'games' || !searchInput) return;
    ev.preventDefault();
    searchInput.focus();
  });

  /* ============ WORDS TAB ============ */
  var gridEl = document.getElementById('word-grid');
  var emptyEl = document.getElementById('word-empty');
  var emptyTextEl = document.getElementById('word-empty-text');

  // 单词只按教材年级（1–6 / 拓展）筛选，不再保留场景分组与主题分类
  var state = { grade: readStore('flashcard:grade') || 'all', review: false };

  var seenWords = loadJsonStore(KEY_SEEN);
  var reviewToggle = document.getElementById('review-toggle');
  var reviewCountEl = document.getElementById('review-count');
  var reviewHintEl = document.getElementById('review-hint');

  /* ---- 学习进度面板 ---- */
  var GRADE_LABELS = { all: '全部单词', '1': '一年级', '2': '二年级', '3': '三年级', '4': '四年级', '5': '五年级', '6': '六年级', ext: '拓展词' };
  var STAGES = [
    { icon: '🌱', name: '小种子', min: 0 },
    { icon: '🌿', name: '发芽', min: 5 },
    { icon: '🪴', name: '长叶', min: 20 },
    { icon: '🌳', name: '成树', min: 50 },
    { icon: '🌸', name: '开花', min: 120 }
  ];
  var GOAL_OPTIONS = [5, 10, 20, 30];

  var progressScopeEl = document.getElementById('progress-scope');
  var progressStageEl = document.getElementById('progress-stage');
  var progressHintEl = document.getElementById('progress-hint');
  var pbarMasteredEl = document.getElementById('pbar-mastered');
  var pbarLearningEl = document.getElementById('pbar-learning');
  var pstatMasteredEl = document.getElementById('pstat-mastered');
  var pstatLearningEl = document.getElementById('pstat-learning');
  var pstatNewEl = document.getElementById('pstat-new');
  var pstatWrongEl = document.getElementById('pstat-wrong');
  var todayDoneEl = document.getElementById('today-done');
  var todayGoalEl = document.getElementById('today-goal');
  var todayBarEl = document.getElementById('today-bar');
  var goalChipsEl = document.getElementById('goal-chips');
  var streakDaysEl = document.getElementById('streak-days');
  var streakBestEl = document.getElementById('streak-best');
  var weekStripEl = document.getElementById('week-strip');
  var wrongPracticeBtn = document.getElementById('wrong-practice');
  var progressPanelEl = document.getElementById('progress-panel');
  var densityBtn = document.getElementById('progress-density');
  var compact = readStore(KEY_COMPACT) !== '0';
  var compactNoticeTimer = null;

  function syncDensityUi() {
    if (progressPanelEl) progressPanelEl.classList.toggle('is-compact', compact);
    if (densityBtn) {
      densityBtn.textContent = compact ? '展开' : '紧凑';
      densityBtn.setAttribute('aria-pressed', compact ? 'true' : 'false');
    }
  }
  if (densityBtn) {
    densityBtn.addEventListener('click', function () {
      compact = !compact;
      writeStore(KEY_COMPACT, compact ? '1' : '0');
      syncDensityUi();
    });
  }
  syncDensityUi();

  function showProgressNotice(msg) {
    if (!progressHintEl) return;
    progressHintEl.textContent = msg;
    if (progressPanelEl) progressPanelEl.classList.add('has-notice');
    if (compactNoticeTimer) window.clearTimeout(compactNoticeTimer);
    compactNoticeTimer = window.setTimeout(function () {
      if (progressPanelEl) progressPanelEl.classList.remove('has-notice');
      updateProgressUi();
    }, 5000);
  }

  var WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

  function masteredTotal() {
    var n = 0;
    CATEGORIES.forEach(function (cat) {
      cat.words.forEach(function (w) {
        var rec = srs[w.en];
        if (rec && (Number(rec.box) || 0) >= SRS_INTERVALS.length) n++;
      });
    });
    return n;
  }

  function renderWeekStrip() {
    if (!weekStripEl) return;
    var today = todayIndex();
    var counts = [];
    for (var i = 6; i >= 0; i--) counts.push(dailyList(today - i).length);
    var max = Math.max.apply(null, counts.concat([1]));
    weekStripEl.textContent = '';
    counts.forEach(function (n, i) {
      var idx = today - 6 + i;
      var col = document.createElement('span');
      col.className = 'week-col' + (i === 6 ? ' is-today' : '');
      col.title = dayKey(idx).slice(5) + ' · ' + n + ' 词';
      var bar = document.createElement('span');
      bar.className = 'week-bar' + (n ? '' : ' is-empty');
      bar.style.height = (n ? Math.max(6, Math.round(n / max * 26)) : 3) + 'px';
      var day = document.createElement('span');
      day.className = 'week-day';
      day.textContent = WEEKDAY_LABELS[new Date(idx * 86400000).getUTCDay()];
      col.appendChild(bar);
      col.appendChild(day);
      weekStripEl.appendChild(col);
    });
  }

  function updateProgressUi() {
    if (!progressScopeEl) return;
    var items = collectWords();
    var mastered = 0, learning = 0, fresh = 0;
    items.forEach(function (it) {
      var rec = srs[it.word.en];
      if (!rec) fresh++;
      else if ((Number(rec.box) || 0) >= SRS_INTERVALS.length) mastered++;
      else learning++;
    });
    var total = items.length || 1;
    progressScopeEl.textContent = GRADE_LABELS[state.grade] || '全部单词';
    if (pbarMasteredEl) pbarMasteredEl.style.width = (mastered / total * 100) + '%';
    if (pbarLearningEl) pbarLearningEl.style.width = (learning / total * 100) + '%';
    if (pstatMasteredEl) pstatMasteredEl.textContent = String(mastered);
    if (pstatLearningEl) pstatLearningEl.textContent = String(learning);
    if (pstatNewEl) pstatNewEl.textContent = String(fresh);
    if (pstatWrongEl) pstatWrongEl.textContent = String(wrongCount());

    var done = dailyList(todayIndex()).length;
    if (todayDoneEl) todayDoneEl.textContent = String(done);
    if (todayGoalEl) todayGoalEl.textContent = String(goal);
    if (todayBarEl) todayBarEl.style.width = Math.min(100, done / goal * 100) + '%';
    if (goalChipsEl) {
      goalChipsEl.querySelectorAll('.goal-chip').forEach(function (b) {
        b.classList.toggle('is-active', Number(b.dataset.goal) === goal);
      });
    }
    if (streakDaysEl) streakDaysEl.textContent = String(currentStreak());
    if (streakBestEl) streakBestEl.textContent = '最长 ' + bestStreak() + ' 天';

    var totalMastered = masteredTotal();
    var stageIdx = 0;
    for (var i = 0; i < STAGES.length; i++) {
      if (totalMastered >= STAGES[i].min) stageIdx = i;
    }
    var stage = STAGES[stageIdx];
    var next = STAGES[stageIdx + 1];
    if (progressStageEl) progressStageEl.textContent = stage.icon + ' ' + stage.name;
    if (progressHintEl) {
      if (!Object.keys(srs).length) progressHintEl.textContent = '点开卡片标「认识 / 不认识」，这里就会长出来啦';
      else if (next) progressHintEl.textContent = '再掌握 ' + (next.min - totalMastered) + ' 词 → ' + next.icon + ' ' + next.name;
      else progressHintEl.textContent = '已经到最高阶段啦 🎉';
    }
    if (wrongPracticeBtn) {
      var n = wrongCount();
      wrongPracticeBtn.classList.toggle('is-idle', n < 4);
      wrongPracticeBtn.title = n < 4
        ? '错词本不足 4 个，先在单词卡标「不认识」或答错几题吧'
        : '集中练习错词本里的 ' + n + ' 个单词';
    }
    renderWeekStrip();
  }

  if (goalChipsEl) {
    goalChipsEl.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.goal-chip') : null;
      if (!btn) return;
      goal = parseInt(btn.dataset.goal, 10) || DEFAULT_GOAL;
      writeStore(KEY_GOAL, String(goal));
      updateProgressUi();
    });
  }
  if (wrongPracticeBtn) {
    wrongPracticeBtn.addEventListener('click', function () {
      if (wrongCount() < 4) {
        showProgressNotice('错词本还不到 4 个词，先在单词卡标「不认识」，或答错几题就能来练啦');
        return;
      }
      switchTab('games');
      if (gameCatSelect) {
        gameCatSelect.value = 'wrong';
        gameCatSelect.dispatchEvent(new Event('change'));
      }
      startGame();
    });
  }

  /* ---- 学习周报卡片（简洁版，纯本地 canvas 绘制） ---- */
  var reportModal = document.getElementById('report-modal');
  var reportCanvas = document.getElementById('report-canvas');
  var reportStatusEl = document.getElementById('report-status');
  var reportQr = new Image();
  var REPORT_FONT = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", system-ui, sans-serif';
  var REPORT_COLORS = {
    bg: '#FAF7F0', card: '#FFFFFF', text: '#2A2A2E', muted: '#6E6A64',
    border: 'rgba(0,0,0,0.09)', brand: '#F6A94D', green: '#2f9e5f',
    orange: '#E68A2E', soft: '#FFF5E6', line: 'rgba(0,0,0,0.07)'
  };
  reportQr.onload = function () {
    if (reportModal && !reportModal.hidden) drawReportCard();
  };
  reportQr.src = 'assets/qr-project.png?v=report1';

  function reportData() {
    var today = todayIndex();
    var days = [];
    var weekSet = {};
    for (var i = 6; i >= 0; i--) {
      var idx = today - i;
      var list = dailyList(idx);
      days.push({ idx: idx, key: dayKey(idx), count: list.length });
      list.forEach(function (en) { weekSet[en] = 1; });
    }
    var masteredWeek = 0;
    Object.keys(srs).forEach(function (en) {
      var rec = srs[en];
      if (rec && (Number(rec.box) || 0) >= SRS_INTERVALS.length &&
          typeof rec.last === 'number' && rec.last >= today - 6 && rec.last <= today) masteredWeek++;
    });
    var totalMastered = masteredTotal();
    var stageIdx = 0;
    for (var s = 0; s < STAGES.length; s++) { if (totalMastered >= STAGES[s].min) stageIdx = s; }
    return {
      range: dayKey(today - 6).slice(5) + ' ~ ' + dayKey(today).slice(5),
      masteredWeek: masteredWeek,
      totalMastered: totalMastered,
      stage: STAGES[stageIdx],
      stageIdx: stageIdx,
      next: STAGES[stageIdx + 1],
      streak: currentStreak(),
      best: bestStreak(),
      weekWords: Object.keys(weekSet).length,
      goal: goal,
      todayDone: dailyList(today).length,
      days: days
    };
  }

  function reportRoundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function reportText(ctx, s, x, y, size, color, weight, align) {
    ctx.font = (weight || 400) + ' ' + size + 'px ' + REPORT_FONT;
    ctx.fillStyle = color || REPORT_COLORS.text;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
    ctx.textAlign = 'left';
  }

  function drawReportCard() {
    if (!reportCanvas) return null;
    var ctx = reportCanvas.getContext('2d');
    var C = REPORT_COLORS;
    var d = reportData();
    ctx.clearRect(0, 0, 750, 1420);

    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 750, 1420);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.08)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    reportRoundRect(ctx, 36, 36, 678, 1348, 28); ctx.fillStyle = C.card; ctx.fill();
    ctx.restore();
    reportRoundRect(ctx, 36, 36, 678, 1348, 28); ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    reportRoundRect(ctx, 36, 36, 678, 1348, 28); ctx.clip();
    ctx.fillStyle = C.brand; ctx.fillRect(36, 36, 678, 12);
    ctx.restore();

    // 标题区（来源与统计口径真实，不写姓名/学校/定位）
    reportText(ctx, '🃏', 76, 116, 40, C.text, 700);
    reportText(ctx, '英文闪卡园', 132, 112, 34, C.text, 800);
    reportText(ctx, 'Flashcard Garden · 学习周报', 132, 146, 19, C.muted, 500);
    reportRoundRect(ctx, 76, 170, 598, 1, 0); ctx.fillStyle = C.line; ctx.fill();
    reportText(ctx, d.range, 76, 206, 18, C.muted, 500);
    reportText(ctx, '本周', 674, 206, 17, C.orange, 700, 'right');

    // 主视觉：成长阶段 + 本周掌握
    reportRoundRect(ctx, 76, 236, 598, 186, 20); ctx.fillStyle = C.soft; ctx.fill();
    reportText(ctx, d.stage.icon, 120, 340, 76, C.text, 400);
    reportText(ctx, d.stage.name, 120, 392, 20, C.orange, 700);
    reportText(ctx, '本周掌握', 270, 294, 22, C.muted, 600);
    reportText(ctx, String(d.masteredWeek), 270, 372, 70, C.green, 800);
    ctx.font = '800 70px ' + REPORT_FONT;
    reportText(ctx, '词', 270 + ctx.measureText(String(d.masteredWeek)).width + 12, 372, 26, C.green, 700);
    reportText(ctx, d.next ? '再掌握 ' + (d.next.min - d.totalMastered) + ' 词 → ' + d.next.icon + ' ' + d.next.name : '已经到最高阶段啦 🎉', 270, 404, 18, C.muted, 600);

    // 三个指标卡
    var metrics = [
      { label: '连续打卡', value: d.streak + ' 天', sub: '最长 ' + d.best + ' 天' },
      { label: '本周学习', value: d.weekWords + ' 词', sub: '不同单词' },
      { label: '今日目标', value: d.todayDone + ' / ' + d.goal, sub: '每天一点点' }
    ];
    metrics.forEach(function (m, i) {
      var x = 76 + i * 204, y = 448, w = 190, h = 132;
      reportRoundRect(ctx, x, y, w, h, 16); ctx.fillStyle = C.card; ctx.fill();
      ctx.strokeStyle = C.border; ctx.lineWidth = 2; ctx.stroke();
      reportText(ctx, m.label, x + 20, y + 35, 18, C.muted, 600);
      reportText(ctx, m.value, x + 20, y + 86, 34, C.text, 800);
      reportText(ctx, m.sub, x + 20, y + 114, 16, C.muted, 400);
    });

    // 最近 7 天柱状图
    reportText(ctx, '最近 7 天', 76, 634, 24, C.text, 800);
    reportText(ctx, '每天学过的不同单词', 674, 634, 17, C.muted, 400, 'right');
    reportRoundRect(ctx, 76, 656, 598, 210, 16); ctx.fillStyle = '#FDFBF7'; ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
    var maxV = Math.max.apply(null, d.days.map(function (x) { return x.count; }).concat([1]));
    var baseY = 818, maxBar = 112, barW = 42, gap = 40;
    d.days.forEach(function (item, i) {
      var x = 108 + i * (barW + gap);
      var h = Math.max(10, Math.round(item.count / maxV * maxBar));
      var isToday = i === 6;
      reportRoundRect(ctx, x, baseY - h, barW, h, 8);
      ctx.fillStyle = isToday ? C.brand : '#F3CFA0'; ctx.fill();
      reportText(ctx, String(item.count), x + barW / 2, baseY - h - 10, 17, isToday ? C.orange : C.muted, 700, 'center');
      reportText(ctx, isToday ? '今天' : WEEKDAY_LABELS[new Date(item.idx * 86400000).getUTCDay()], x + barW / 2, baseY + 28, 16, isToday ? C.orange : C.muted, isToday ? 700 : 400, 'center');
    });

    // 五阶成长条
    var yStage = 914;
    reportText(ctx, '小苗成长', 76, yStage, 22, C.text, 800);
    var stageNames = ['小种子', '发芽', '长叶', '成树', '开花'];
    ctx.strokeStyle = C.line; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(126, yStage + 46); ctx.lineTo(626, yStage + 46); ctx.stroke();
    STAGES.forEach(function (st, i) {
      var cx = 126 + i * 125;
      ctx.beginPath(); ctx.arc(cx, yStage + 46, 26, 0, Math.PI * 2);
      ctx.fillStyle = i <= d.stageIdx ? C.soft : '#F5F3EE'; ctx.fill();
      ctx.strokeStyle = i <= d.stageIdx ? C.green : C.border; ctx.lineWidth = 2; ctx.stroke();
      reportText(ctx, st.icon, cx, yStage + 56, 26, C.text, 400, 'center');
      reportText(ctx, stageNames[i], cx, yStage + 100, 15, i <= d.stageIdx ? C.green : C.muted, i === d.stageIdx ? 700 : 400, 'center');
    });

    // 本周小结（简洁版，不含错词）
    reportRoundRect(ctx, 76, 1046, 598, 168, 16); ctx.fillStyle = '#F4F9F5'; ctx.fill();
    ctx.strokeStyle = 'rgba(47,158,95,0.18)'; ctx.lineWidth = 2; ctx.stroke();
    reportText(ctx, '✨ 本周小结', 100, 1084, 22, C.green, 800);
    reportText(ctx, '连续打卡 ' + d.streak + ' 天，本周学了 ' + d.weekWords + ' 个词，', 100, 1122, 19, C.text, 500);
    reportText(ctx, '继续保持每天一点点，小苗正在慢慢长大～', 100, 1156, 19, C.text, 500);

    // 底部：仅保留右下项目二维码
    if (reportQr.complete && reportQr.naturalWidth) {
      reportRoundRect(ctx, 566, 1250, 108, 108, 10); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.strokeStyle = C.border; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.drawImage(reportQr, 572, 1256, 96, 96);
      reportText(ctx, '扫码打开', 620, 1374, 15, C.muted, 600, 'center');
    }
    return d;
  }

  function closeReportModal() {
    if (reportModal) reportModal.hidden = true;
  }
  if (reportModal) {
    reportModal.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('[data-report-close]')) closeReportModal();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !reportModal.hidden) closeReportModal();
    });
  }
  var reportOpenBtn = document.getElementById('report-open');
  if (reportOpenBtn) {
    reportOpenBtn.addEventListener('click', function () {
      drawReportCard();
      if (reportModal) reportModal.hidden = false;
      if (reportStatusEl) reportStatusEl.textContent = '简洁版 · 不含错词 · 纯本地生成，不上传任何数据';
    });
  }
  var reportCloseBtn = document.getElementById('report-close');
  if (reportCloseBtn) reportCloseBtn.addEventListener('click', closeReportModal);
  var reportDownloadBtn = document.getElementById('report-download');
  if (reportDownloadBtn) {
    reportDownloadBtn.addEventListener('click', function () {
      if (!reportCanvas) return;
      var a = document.createElement('a');
      a.download = 'flashcard-weekly-report-' + dayKey(todayIndex()) + '.png';
      a.href = reportCanvas.toDataURL('image/png');
      a.click();
      if (reportStatusEl) reportStatusEl.textContent = '已下载周报卡片 PNG，可直接发给家长 / 长辈';
    });
  }
  var reportShareBtn = document.getElementById('report-share');
  if (reportShareBtn) {
    reportShareBtn.addEventListener('click', function () {
      if (!reportCanvas) return;
      reportCanvas.toBlob(function (blob) {
        if (!blob) { if (reportStatusEl) reportStatusEl.textContent = '当前浏览器不支持导出，请点「下载 PNG」'; return; }
        var file = new File([blob], 'flashcard-weekly-report.png', { type: 'image/png' });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: '英文闪卡园 · 学习周报' })
            .then(function () { if (reportStatusEl) reportStatusEl.textContent = '已唤起系统分享'; })
            .catch(function () { if (reportStatusEl) reportStatusEl.textContent = '已取消分享，可点「下载 PNG」'; });
        } else if (reportStatusEl) {
          reportStatusEl.textContent = '当前浏览器不支持文件分享，可点「下载 PNG」或长按图片保存';
        }
      }, 'image/png');
    });
  }

  function updateReviewUi() {
    var n = collectWords().filter(function (it) { return isDue(it.word.en); }).length;
    if (reviewCountEl) reviewCountEl.textContent = String(n);
    if (reviewToggle) {
      reviewToggle.classList.toggle('is-active', state.review);
      reviewToggle.setAttribute('aria-pressed', state.review ? 'true' : 'false');
    }
    if (reviewHintEl) {
      reviewHintEl.textContent = state.review
        ? '正在复习到期的单词 · 再点「今日复习」返回全部'
        : '点开卡片标「认识 / 不认识」，按 1 / 2 / 4 / 7 / 15 天自动复习';
    }
  }
  function updateWrongUi() {
    var sel = document.getElementById('game-cat');
    var opt = sel && sel.querySelector('option[value="wrong"]');
    if (opt) opt.textContent = '📕 错词本（' + wrongCount() + '）';
    var sc = document.getElementById('score-wrong-count');
    if (sc) sc.textContent = String(wrongCount());
    var sp = document.getElementById('score-wrong');
    if (sp) sp.hidden = wrongCount() === 0;
  }

  function wordPassesGrade(w) {
    if (state.grade === 'all') return true;
    if (state.grade === 'ext') return w.level === 'extension';
    return w.grade === Number(state.grade);
  }

  // 按「年级 → 学期 → 单元」排列，拓展词排在最后
  function wordSortKey(w) {
    var isCore = w.level === 'core' && w.grade;
    return [isCore ? w.grade : 99, isCore ? (w.term || 99) : 99, isCore ? (w.unit || 99) : 99];
  }

  function collectWords() {
    var items = [];
    CATEGORIES.forEach(function (cat) {
      cat.words.forEach(function (w) {
        if (wordPassesGrade(w)) items.push({ word: w, cat: cat, order: items.length });
      });
    });
    // 同一单元内保持教材原始顺序（words.js 里的顺序），不再按字母重排，
    // 否则「三年级第 2 个词」会变成 I，而教材里是 sad。
    items.sort(function (a, b) {
      var ka = wordSortKey(a.word);
      var kb = wordSortKey(b.word);
      for (var i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i]) return ka[i] - kb[i];
      }
      return a.order - b.order;
    });
    return items;
  }

  function updateCounts(filtered) {
    var totalVisible = 0;
    CATEGORIES.forEach(function (c) { totalVisible += c.words.length; });
    var tabWordCount = document.getElementById('tab-words-count');
    if (tabWordCount) tabWordCount.textContent = String(filtered);
    var totalEl = document.getElementById('total-count');
    if (totalEl) totalEl.textContent = String(totalVisible);
    var sceneCount = SCENES.length;
    var songCount = SONGS.length;
    var storyCount = STORIES.length;
    var pairs = [
      ['tab-scenes-count', sceneCount], ['scene-total', sceneCount],
      ['tab-songs-count', songCount], ['song-total', songCount],
      ['tab-stories-count', storyCount], ['story-total', storyCount]
    ];
    pairs.forEach(function (p) {
      var el = document.getElementById(p[0]);
      if (el) el.textContent = String(p[1]);
    });
  }

  /* ============ 语境例句：只用场景 / 故事 / 童谣的真实语料，不编造 ============ */
  var CONTEXT_GROUPS = [];
  var CONTEXT_BY_EN = {};
  var CONTEXT_CACHE = {};
  CATEGORIES.forEach(function (cat) {
    cat.words.forEach(function (w) {
      if (!CONTEXT_BY_EN[w.en.toLowerCase()]) CONTEXT_BY_EN[w.en.toLowerCase()] = w;
    });
  });
  SCENES.forEach(function (s) {
    CONTEXT_GROUPS.push({ src: '场景 · ' + s.zh, id: 'scene:' + s.id, lines: (s.lines || []).map(function (l) { return { en: l.en, zh: l.zh }; }) });
  });
  STORIES.forEach(function (s) {
    CONTEXT_GROUPS.push({ src: '故事 · ' + s.zh, id: 'story:' + s.id, lines: (s.sentences || []).map(function (l) { return { en: l.en, zh: l.zh }; }) });
  });
  SONGS.filter(function (s) { return (s.lines || []).length; }).forEach(function (s) {
    CONTEXT_GROUPS.push({ src: '歌曲 · ' + s.zh, id: 'song:' + s.id, lines: (s.lines || []).map(function (l) { return { en: l.en, zh: l.zh }; }) });
  });
  // 词表词条与语料里的等价写法（均来自项目真实语料，可追溯）
  var CONTEXT_ALIASES = {
    'school bag': ['bag for school', 'schoolbag'],
    'pencil case': ['pencil-case', 'pencil box'],
    'go to school': ['goes to school', 'going to school'],
    'after school': ['after class']
  };
  var META_SENTENCE_RE = /it['’]s\s+["“]|it means\s+["“]|spell\s+["“]|how do you spell/i;

  function hasWholeWord(text, word) {
    return new RegExp('\\b(' + escapeRegExp(word) + ')\\b', 'i').test(text);
  }
  function matchContextForm(text, word) {
    if (hasWholeWord(text, word)) return word;
    var list = CONTEXT_ALIASES[String(word).toLowerCase()] || [];
    for (var i = 0; i < list.length; i++) {
      if (hasWholeWord(text, list[i])) return list[i];
    }
    return null;
  }
  function zhSenseKey(zh) {
    return String(zh || '').replace(/^[a-z]+\./i, '').replace(/[（(][^）)]*[）)]/g, '')
      .split(/[；;、,，/]/)[0].trim();
  }
  function pickContextExamples(word) {
    if (Object.prototype.hasOwnProperty.call(CONTEXT_CACHE, word.en)) return CONTEXT_CACHE[word.en];
    var key = zhSenseKey(word.zh);
    var out = [];
    CONTEXT_GROUPS.forEach(function (g) {
      g.lines.forEach(function (l, idx) {
        var form = matchContextForm(l.en, word.en);
        if (!form || META_SENTENCE_RE.test(l.en)) return;
        var senseOk = !key || String(l.zh || '').indexOf(key) !== -1;
        out.push({ en: l.en, zh: l.zh, src: g.src, group: g, idx: idx, senseOk: senseOk, form: form, isScene: g.src.indexOf('场景') === 0 });
      });
    });
    // 义项匹配优先 → 场景优先 → 短句优先
    out.sort(function (a, b) {
      if (a.senseOk !== b.senseOk) return a.senseOk ? -1 : 1;
      if (a.isScene !== b.isScene) return a.isScene ? -1 : 1;
      return a.en.length - b.en.length;
    });
    CONTEXT_CACHE[word.en] = out;
    return out;
  }
  function coOccurringWords(ex, word) {
    if (!ex) return [];
    var g = ex.group;
    var score = {};
    g.lines.forEach(function (l, i) {
      var w = Math.abs(i - ex.idx) === 0 ? 3 : (Math.abs(i - ex.idx) === 1 ? 2 : 1);
      Object.keys(CONTEXT_BY_EN).forEach(function (k) {
        if (k === word.en.toLowerCase() || k.length < 3 || !CONTEXT_BY_EN[k].pos) return;
        if (hasWholeWord(l.en, k)) score[k] = (score[k] || 0) + w;
      });
    });
    var out = Object.keys(score).map(function (k) { return { w: score[k], item: CONTEXT_BY_EN[k] }; });
    out.sort(function (a, b) {
      var as = a.item.pos === word.pos ? 1 : 0, bs = b.item.pos === word.pos ? 1 : 0;
      if (as + a.w !== bs + b.w) return (bs + b.w) - (as + a.w);
      return a.item.en.localeCompare(b.item.en);
    });
    return out.slice(0, 4).map(function (x) { return x.item; });
  }

  var ctxPopover = document.getElementById('context-popover');
  function closeContextPopover() {
    if (!ctxPopover) return;
    ctxPopover.hidden = true;
    ctxPopover.textContent = '';
    ctxPopover.dataset.word = '';
  }
  function openContextPopover(word, cardEl) {
    if (!ctxPopover) return;
    var examples = pickContextExamples(word);
    if (!examples.length) { closeContextPopover(); return; }
    var pick = 0;
    ctxPopover.textContent = '';
    ctxPopover.dataset.word = word.en;
    var head = document.createElement('div');
    head.className = 'ctx-head';
    var title = document.createElement('strong');
    title.lang = 'en'; title.textContent = word.en;
    var zh = document.createElement('span'); zh.textContent = word.zh;
    head.appendChild(title); head.appendChild(zh);
    var close = document.createElement('button');
    close.type = 'button'; close.className = 'ctx-close'; close.textContent = '关闭';
    close.addEventListener('click', function (ev) { ev.stopPropagation(); closeContextPopover(); });
    head.appendChild(close);
    ctxPopover.appendChild(head);

    var exBox = document.createElement('div');
    ctxPopover.appendChild(exBox);
    function drawExample() {
      var ex = examples[pick];
      exBox.textContent = '';
      var label = document.createElement('div'); label.className = 'ctx-label'; label.textContent = '例句';
      var exEn = document.createElement('div'); exEn.className = 'ctx-en'; exEn.lang = 'en'; exEn.textContent = ex.en;
      var exZh = document.createElement('div'); exZh.className = 'ctx-zh'; exZh.textContent = ex.zh || '';
      var src = document.createElement('div'); src.className = 'ctx-src';
      src.textContent = ex.src + (ex.form !== word.en ? '　·　句中写作：' + ex.form + '（与 ' + word.en + ' 同义）' : '');
      exBox.appendChild(label); exBox.appendChild(exEn); exBox.appendChild(exZh); exBox.appendChild(src);

      var row = document.createElement('div'); row.className = 'ctx-actions';
      var hear = document.createElement('button');
      hear.type = 'button'; hear.className = 'ctx-btn'; hear.textContent = '朗读例句';
      hear.addEventListener('click', function (ev) { ev.stopPropagation(); speak(ex.en, hear); });
      row.appendChild(hear);
      if (examples.length > 1) {
        var next = document.createElement('button');
        next.type = 'button'; next.className = 'ctx-btn';
        next.textContent = '换一句 (' + (pick + 1) + '/' + examples.length + ')';
        next.addEventListener('click', function (ev) { ev.stopPropagation(); pick = (pick + 1) % examples.length; drawExample(); });
        row.appendChild(next);
      }
      exBox.appendChild(row);

      var co = coOccurringWords(ex, word);
      if (co.length) {
        var coWrap = document.createElement('div'); coWrap.className = 'ctx-co';
        var coLabel = document.createElement('div'); coLabel.className = 'ctx-label'; coLabel.textContent = '一起出现过的词';
        coWrap.appendChild(coLabel);
        var coRow = document.createElement('div'); coRow.className = 'ctx-co-row';
        co.forEach(function (cw) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'ctx-co-btn';
          b.textContent = cw.en + ' ' + cw.zh;
          b.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var target = gridEl.querySelector('[data-en="' + cw.en.replace(/"/g, '') + '"]');
            if (target) {
              closeContextPopover();
              target.scrollIntoView({ behavior: 'auto', block: 'center' });
              target.click();
            }
          });
          coRow.appendChild(b);
        });
        coWrap.appendChild(coRow);
        exBox.appendChild(coWrap);
      }
    }
    drawExample();
    ctxPopover.hidden = false;
    // 定位在卡片下方，空间不足则移到上方，并夹在视口内
    var r = cardEl.getBoundingClientRect();
    var pw = ctxPopover.offsetWidth, ph = ctxPopover.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), window.innerWidth - pw - 8);
    var top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);
    ctxPopover.style.left = left + 'px';
    ctxPopover.style.top = top + 'px';
  }
  if (ctxPopover) {
    ctxPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.addEventListener('click', function (ev) {
      if (ctxPopover.hidden) return;
      if (ctxPopover.contains(ev.target)) return;
      var card = ev.target && ev.target.closest ? ev.target.closest('.card') : null;
      if (card && card.dataset.en === ctxPopover.dataset.word) return;
      closeContextPopover();
    });
    window.addEventListener('scroll', closeContextPopover, true);
    window.addEventListener('resize', closeContextPopover);
  }

  function createCard(word, cat, index) {
    // 用 div + role=button，卡片内部才能合法嵌套「认识 / 不认识」小按钮
    var card = document.createElement('div');
    card.className = 'card';
    card.dataset.en = word.en;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.style.setProperty('--cat', cat.color);
    card.style.animationDelay = Math.min(index, 11) * 22 + 'ms';
    var seen = !!seenWords[word.en];
    if (!seen) card.classList.add('is-new');
    card.title = '点击显示音标并播放发音：' + word.en;
    card.setAttribute('aria-label', '播放 ' + word.en + '（' + word.zh + '）的发音并显示音标');
    var figure = document.createElement('span');
    figure.className = 'card-figure';
    if (word.swatch) {
      // 颜色类单词直接用真实色块，比任何 emoji 都准确
      var swatch = document.createElement('span');
      swatch.className = 'card-swatch';
      swatch.style.background = word.swatch;
      swatch.setAttribute('aria-hidden', 'true');
      figure.appendChild(swatch);
    } else if (word.icon && /\.svg$/i.test(word.icon)) {
      // 没有对应 emoji 的实物，用本地手绘 SVG，保证图物一致
      var pic = document.createElement('img');
      pic.className = 'card-img';
      pic.src = word.icon + (word.icon.indexOf('?') === -1 ? '?v=srs2' : '&v=srs2');
      pic.alt = '';
      pic.width = 56;
      pic.height = 56;
      pic.decoding = 'async';
      pic.loading = 'lazy';
      figure.appendChild(pic);
    } else if (word.icon) {
      var emoji = document.createElement('span');
      emoji.className = 'card-emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = word.icon;
      figure.appendChild(emoji);
    } else {
      // 抽象词没有合适图标时用首字母色块，避免拿“看起来像”的图凑数
      var letter = document.createElement('span');
      letter.className = 'card-letter';
      letter.setAttribute('aria-hidden', 'true');
      letter.textContent = word.en.charAt(0).toUpperCase();
      figure.appendChild(letter);
    }
    var body = document.createElement('span');
    body.className = 'card-body';
    var en = document.createElement('span');
    en.className = 'card-en'; en.lang = 'en'; en.textContent = word.en;
    var ipa = document.createElement('span');
    ipa.className = 'card-ipa'; ipa.lang = 'en'; ipa.textContent = word.ipa || '';
    var ipaHint = document.createElement('span');
    ipaHint.className = 'card-ipa-hint'; ipaHint.textContent = '点按看音标';
    var zh = document.createElement('span');
    zh.className = 'card-zh'; zh.textContent = word.zh;
    var meta = document.createElement('span');
    meta.className = 'card-meta';
    if (word.level === 'core' && word.grade) {
      var cn = ['', '一', '二', '三', '四', '五', '六'][word.grade] || word.grade;
      meta.textContent = word.unit
        ? cn + '年级' + (word.term === 2 ? '下' : '上') + ' · U' + word.unit
        : cn + '年级';
      meta.classList.add('is-core');
    } else {
      meta.textContent = '拓展';
    }
    body.appendChild(en);
    body.appendChild(ipaHint);
    body.appendChild(ipa);
    body.appendChild(zh);
    body.appendChild(meta);
    var srsNote = document.createElement('span');
    srsNote.className = 'card-srs';
    if (srs[word.en]) {
      srsNote.textContent = srsLabel(srs[word.en]);
      srsNote.classList.add('is-visible');
    }
    body.appendChild(srsNote);

    var rating = document.createElement('span');
    rating.className = 'card-rating';
    var knownBtn = document.createElement('button');
    knownBtn.type = 'button'; knownBtn.className = 'rate-btn is-known';
    knownBtn.textContent = '✓ 认识';
    knownBtn.title = '记住了，延长下次复习间隔';
    var againBtn = document.createElement('button');
    againBtn.type = 'button'; againBtn.className = 'rate-btn is-again';
    againBtn.textContent = '✗ 不认识';
    againBtn.title = '没记住，加入错词本并今天再复习';
    [knownBtn, againBtn].forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var known = b === knownBtn;
        var rec = rateWord(word.en, known);
        if (state.review) {
          renderWords();
        } else {
          srsNote.textContent = srsLabel(rec);
          srsNote.classList.add('is-visible');
          card.classList.toggle('is-known', known);
          card.classList.toggle('is-again', !known);
        }
      });
    });
    rating.appendChild(knownBtn);
    rating.appendChild(againBtn);
    card.appendChild(figure);
    card.appendChild(body);
    card.appendChild(rating);

    var reveal = function () {
      if (!card.classList.contains('is-revealed')) {
        card.classList.add('is-revealed');
        card.classList.remove('is-new');
        seenWords[word.en] = 1;
        try { writeStore(KEY_SEEN, JSON.stringify(seenWords)); } catch (e) {}
      }
      speak(word.en, card);
      openContextPopover(word, card);
    };
    card.addEventListener('click', reveal);
    card.addEventListener('keydown', function (ev) {
      if (ev.target !== card) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        reveal();
      }
    });
    return card;
  }

  function renderWords() {
    var items = collectWords();
    if (state.review) items = items.filter(function (it) { return isDue(it.word.en); });
    if (searchQuery) items = items.filter(function (it) {
      return (it.word.en + ' ' + it.word.zh + ' ' + (it.word.ipa || '')).toLowerCase().indexOf(searchQuery) !== -1;
    });
    gridEl.textContent = '';
    if (!items.length) {
      gridEl.hidden = true;
      emptyEl.hidden = false;
      emptyTextEl.textContent = searchQuery
        ? '没有找到与「' + searchInput.value.trim() + '」匹配的单词，试试别的关键词或清空搜索'
        : state.review
          ? '今天没有到期的复习词，点开新卡片标「认识 / 不认识」就能安排复习啦'
          : (state.grade === 'ext' ? '暂无拓展词' : '该年级暂无单词');
    } else {
      gridEl.hidden = false;
      emptyEl.hidden = true;
      var frag = document.createDocumentFragment();
      items.forEach(function (item, i) { frag.appendChild(createCard(item.word, item.cat, i)); });
      gridEl.appendChild(frag);
    }
    updateCounts(items.length);
    updateReviewUi();
    updateProgressUi();
  }

  if (reviewToggle) reviewToggle.addEventListener('click', function () {
    state.review = !state.review;
    renderWords();
  });

  var gradePills = document.querySelectorAll('.grade-pill[data-grade]');
  function syncGradePills() {
    gradePills.forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.grade === state.grade);
    });
  }
  gradePills.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.grade = btn.dataset.grade;
      writeStore('flashcard:grade', state.grade);
      syncGradePills();
      renderWords();
    });
  });

  /* ============ SPEAK ============ */
  var speakingBtn = null;
  var speakTimer = null;
  var speechStartTimer = null;
  // 每次尝试（speak → start）一个序号：被取消的旧 utterance 的迟到事件不能干扰新一次尝试
  var speechAttempt = 0;

  function speak(text, btn, cast, tone) {
    stopAllPlayback();
    if (!canSpeak()) {
      flashButton(btn);
      showCompatTip('failed');
      return;
    }
    if (speakingBtn && speakingBtn !== btn) speakingBtn.classList.remove('is-speaking');
    speakingBtn = btn;
    btn.classList.add('is-speaking');
    if (speakTimer) { window.clearTimeout(speakTimer); speakTimer = null; }
    if (speechStartTimer) { window.clearTimeout(speechStartTimer); speechStartTimer = null; }

    var retried = 0;
    // 英文音色全部不行时（常见：Chrome 只剩在线 Google 音色、而网络不通），
    // 退回系统默认音色：中文音色读英文会带口音，但至少能出声
    var triedDefaultVoice = false;
    var finish = function () {
      btn.classList.remove('is-speaking');
      if (speakingBtn === btn) speakingBtn = null;
    };

    var useDefaultVoice = function () {
      if (triedDefaultVoice) return false;
      triedDefaultVoice = true;
      try { synth.cancel(); } catch (e) {}
      start(true);
      return true;
    };

    var start = function (systemDefault) {
      if (speechStartTimer) { window.clearTimeout(speechStartTimer); speechStartTimer = null; }
      var myAttempt = ++speechAttempt;
      var stale = function () { return myAttempt !== speechAttempt; };
      var utter = new window.SpeechSynthesisUtterance(text);
      utter.lang = 'en-GB';
      if (systemDefault) {
        var dv = systemDefaultVoice();
        if (dv) { utter.voice = dv; utter.lang = dv.lang || 'en-GB'; }
      } else {
        applyCastVoice(utter, cast);
      }
      var toneRate = tone ? tone.rateDelta : 0;
      var tonePitch = tone ? tone.pitch : 1;
      utter.rate = Math.min(1.6, Math.max(0.55, (0.9 + toneRate) * (cast && cast.rate ? cast.rate : 1)));
      utter.pitch = Math.min(1.9, Math.max(0.45, tonePitch * (cast && cast.pitch ? cast.pitch : 1)));
      // 童声抬得过高会失真、听不清，统一压一个上限
      if (utter.pitch > 1.32) utter.pitch = 1.32;
      var voice = utter.voice || null;
      var remote = !!(voice && voice.localService === false);
      var started = false;
      var myWatch = null;
      var clearStartTimer = function () {
        if (myWatch && speechStartTimer === myWatch) {
          window.clearTimeout(myWatch);
          speechStartTimer = null;
        }
        myWatch = null;
      };
      utter.onstart = function () {
        if (stale()) return;
        started = true;
        speechBroken = false;
        clearStartTimer();
        if (voice) rememberGoodVoice(voice);
      };
      utter.onend = function () {
        if (stale()) return;
        started = true;
        clearStartTimer();
        finish();
      };
      utter.onerror = function (ev) {
        // 已被取消 / 被下一次尝试取代的旧 utterance，它的事件一律忽略，
        // 否则它迟到的 interrupted 会把新一次尝试的超时定时器清掉
        if (stale()) return;
        clearStartTimer();
        var type = ev && ev.error ? ev.error : '';
        // interrupted / canceled 是我们主动打断，不代表浏览器不支持
        if (started || type === 'interrupted' || type === 'canceled') { finish(); return; }
        // 在线自然音失败时，退回本机语音再试
        if (markVoiceFailed(voice, type) && retried < 2) {
          retried += 1;
          window.setTimeout(function () {
            try { synth.cancel(); } catch (e) {}
            start(false);
          }, 80);
          return;
        }
        if (voice && useDefaultVoice()) return;
        finish();
        markSpeechBroken(btn);
      };
      // 部分浏览器（如华为、微信内置内核）接口存在但永远不播放，用超时兜底
      myWatch = window.setTimeout(function () {
        if (speechStartTimer === myWatch) speechStartTimer = null;
        if (stale() || started) return;
        if (markVoiceFailed(voice, 'timeout') && retried < 2) {
          retried += 1;
          try { synth.cancel(); } catch (e) {}
          start(false);
          return;
        }
        if (voice && useDefaultVoice()) return;
        finish();
        markSpeechBroken(btn);
      }, remote ? 3500 : 1800);
      speechStartTimer = myWatch;
      try { synth.speak(utter); } catch (e) { markSpeechBroken(btn); finish(); }
    };

    if (synth.speaking || synth.pending) {
      synth.cancel();
      speakTimer = window.setTimeout(function () { start(false); }, 60);
    } else { start(false); }
  }

  function stopAllPlayback() {
    if (speechStartTimer) { window.clearTimeout(speechStartTimer); speechStartTimer = null; }
    PLAYERS.forEach(function (p) { p.stop(); });
  }

  /* ============ MOOD TONES ============ */
  function getMoodTone(mood) {
    var map = {
      calm:       { rateDelta: -0.03, pitch: 0.95 },
      warm:       { rateDelta:  0.00, pitch: 1.02 },
      normal:     { rateDelta:  0.00, pitch: 1.00 },
      energetic:  { rateDelta:  0.08, pitch: 1.10 },
      wonder:     { rateDelta:  0.03, pitch: 1.12 },
      sleepy:     { rateDelta: -0.10, pitch: 0.86 },
      curious:    { rateDelta:  0.02, pitch: 1.07 },
      emotional:  { rateDelta:  0.02, pitch: 1.06 },
      serious:    { rateDelta: -0.06, pitch: 0.90 },
      happy:      { rateDelta:  0.05, pitch: 1.08 },
      excited:    { rateDelta:  0.10, pitch: 1.15 },
      concerned:  { rateDelta: -0.04, pitch: 0.94 },
    };
    return map[mood] || map.normal;
  }

  // 句子的情绪色彩：场景氛围 + 标点 + 常见情绪词，避免整段一个调子干读
  var TONE_HAPPY_RE = /\b(wow|great|hooray|yay|amazing|wonderful|nice|delicious|love|lovely|happy|fun|thank you|thanks)\b/i;
  var TONE_URGENT_RE = /\b(hurry|quick|come on|look out|watch out|stop|wait|oh no)\b/i;
  var TONE_SAD_RE = /\b(sorry|sad|unfortunately|afraid|miss you)\b/i;
  var TONE_SURPRISE_RE = /^(oh|wow|ah|hey|really)\b/i;

  function sentenceTone(text, mood) {
    var tone = getMoodTone(mood);
    var t = String(text || '').trim();
    var rate = tone.rateDelta;
    var pitch = tone.pitch;
    if (/[!！]\s*$/.test(t)) { rate += 0.07; pitch += 0.07; }
    else if (/[?？]\s*$/.test(t)) { rate += 0.01; pitch += 0.05; }
    else if (/(\.\.\.|…)/.test(t)) { rate -= 0.07; pitch -= 0.03; }
    if (TONE_HAPPY_RE.test(t)) { rate += 0.04; pitch += 0.05; }
    else if (TONE_URGENT_RE.test(t)) { rate += 0.08; pitch += 0.04; }
    else if (TONE_SAD_RE.test(t)) { rate -= 0.05; pitch -= 0.05; }
    else if (TONE_SURPRISE_RE.test(t)) { pitch += 0.05; }
    return {
      rateDelta: Math.min(0.2, Math.max(-0.16, rate)),
      pitch: Math.min(1.28, Math.max(0.8, pitch))
    };
  }

  // 句间停顿也跟着语气走：感叹句紧一点，迟疑句留白长一点
  function lineGap(text, base) {
    var t = String(text || '').trim();
    if (/(\.\.\.|…)/.test(t)) return base + 300;
    if (/[!！]\s*$/.test(t)) return Math.max(180, base - 160);
    if (/[?？]\s*$/.test(t)) return Math.max(220, base - 80);
    return base;
  }

  /* ============ 中文显示开关（全局，只影响中文） ============ */
  var KEY_HIDE_ZH = 'flashcard:hideZh';
  var hideZh = readStore(KEY_HIDE_ZH) !== '0';

  function applyZhPreference() {
    document.body.classList.toggle('hide-zh', hideZh);
    var btn = document.getElementById('zh-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', hideZh ? 'false' : 'true');
      btn.setAttribute('title', hideZh ? '中文已隐藏，点击显示' : '中文已显示，点击隐藏');
      btn.setAttribute('data-on', hideZh ? 'off' : 'on');
    }
  }

  function toggleZh() {
    hideZh = !hideZh;
    writeStore(KEY_HIDE_ZH, hideZh ? '1' : '0');
    applyZhPreference();
  }

  /* ============ Common player factory ============ */
  var PLAYERS = [];

  function createPlayer(config) {
    var list = Array.isArray(config.items) ? config.items : [];
    if (!list.length || !config.tabsEl || !config.panelEl) return null;
    var tabs = {};
    var state2 = { id: '', item: null, playing: false, audioActive: false, roleplay: false, myRole: '', token: 0, lines: [], lineEls: [], playBtn: null };
    var roleRec = null, roleUrl = null, roleAudio = null;
    var roleBtns = {};
    function cleanupRoleplay() {
      if (roleRec) roleRec.cleanup();
      roleUrl = null;
      if (roleAudio) { roleAudio.pause(); roleAudio.removeAttribute('src'); }
      if (roleBtns.rec) { roleBtns.rec.textContent = '开始录音'; roleBtns.rec.disabled = false; }
      if (roleBtns.replay) roleBtns.replay.disabled = true;
      if (roleBtns.ok) roleBtns.ok.disabled = true;
      if (roleBtns.again) roleBtns.again.disabled = true;
    }
    if (config.roleplay) {
      roleRec = createVoiceRecorder({
        onStart: function () {
          if (roleBtns.rec) roleBtns.rec.textContent = '结束录音';
          if (roleBtns.status) roleBtns.status.textContent = '正在录音… 最多 8 秒';
          if (roleBtns.replay) roleBtns.replay.disabled = true;
          if (roleBtns.ok) roleBtns.ok.disabled = true;
          if (roleBtns.again) roleBtns.again.disabled = true;
        },
        onTick: function (s) { if (roleBtns.status && s) roleBtns.status.textContent = '正在录音… ' + s + 's / 8s'; },
        onReady: function (url) {
          roleUrl = url;
          if (roleAudio) roleAudio.src = url;
          if (roleBtns.replay) roleBtns.replay.disabled = false;
          if (roleBtns.ok) roleBtns.ok.disabled = false;
          if (roleBtns.again) roleBtns.again.disabled = false;
          if (roleBtns.status) roleBtns.status.textContent = '录好了！回放听听，再选「我读对了」或「再练一次」';
        },
        onFallback: function (msg) {
          if (roleBtns.status) roleBtns.status.textContent = msg;
          if (roleBtns.ok) roleBtns.ok.disabled = false;
          if (roleBtns.again) roleBtns.again.disabled = false;
        },
        onStop: function () { if (roleBtns.rec) roleBtns.rec.textContent = '开始录音'; }
      });
    }

    function buildTabs() {
      var frag = document.createDocumentFragment();
      list.forEach(function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill';
        btn.dataset[config.tabData] = item.id;
        btn.style.setProperty('--cat', item.color);
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', 'false');
        btn.setAttribute('aria-controls', config.panelEl.id);
        var icon = document.createElement('span');
        icon.className = 'pill-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = item.icon;
        var zh = document.createElement('span'); zh.className = 'pill-zh'; zh.textContent = item.zh;
        var en = document.createElement('span'); en.className = 'pill-en'; en.textContent = item.en;
        btn.appendChild(icon); btn.appendChild(zh); btn.appendChild(en);
        btn.addEventListener('click', function () {
          if (state2.id === item.id) return;
          var autoplay = state2.playing ? 'speech' : (state2.audioActive ? 'audio' : '');
          stop(); render(item.id, autoplay);
        });
        frag.appendChild(btn);
        tabs[item.id] = btn;
      });
      config.tabsEl.appendChild(frag);
    }

    function syncTabs() {
      Object.keys(tabs).forEach(function (id) {
        var isActive = id === state2.id;
        tabs[id].classList.toggle('is-active', isActive);
        tabs[id].setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
    }

    function appendWithNotes(container, text, notes) {
      appendAnnotated(container, text, notes, true);
    }

    function buildRoleplayBar(item) {
      var roles = [];
      state2.lines.forEach(function (l) { if (l.who && roles.indexOf(l.who) === -1) roles.push(l.who); });
      if (!roles.length) return document.createTextNode('');
      if (!state2.myRole || roles.indexOf(state2.myRole) === -1) state2.myRole = roles[roles.length - 1];
      var myIdx = -1;
      for (var i = 0; i < state2.lines.length; i++) {
        if (state2.lines[i].who === state2.myRole && i > 0 && state2.lines[i - 1].who !== state2.myRole) { myIdx = i; break; }
      }
      if (myIdx === -1) {
        for (var j = 0; j < state2.lines.length; j++) { if (state2.lines[j].who === state2.myRole) { myIdx = j; break; } }
      }
      var mine = state2.lines[myIdx] || {};
      var other = myIdx > 0 ? state2.lines[myIdx - 1] : null;
      var wrap = document.createElement('div'); wrap.className = 'roleplay-bar';

      var roleRow = document.createElement('div'); roleRow.className = 'roleplay-row';
      roleRow.appendChild(document.createTextNode('我演：'));
      roles.forEach(function (r) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'speak-btn' + (r === state2.myRole ? ' is-primary' : '');
        b.textContent = r;
        b.addEventListener('click', function () { state2.myRole = r; render(item.id); });
        roleRow.appendChild(b);
      });
      wrap.appendChild(roleRow);

      if (other) {
        var otherRow = document.createElement('div'); otherRow.className = 'roleplay-row';
        var otherText = document.createElement('span');
        otherText.className = 'roleplay-other';
        otherText.textContent = other.who + '：' + other.en + '（' + other.zh + '）';
        otherRow.appendChild(otherText);
        var playOther = document.createElement('button');
        playOther.type = 'button'; playOther.className = 'speak-btn';
        playOther.textContent = '播放对方台词';
        playOther.addEventListener('click', function () {
          var cast = getSceneCast(state2);
          speak(other.en, playOther, other.who ? cast[other.who] : null, sentenceTone(other.en, item.mood));
        });
        otherRow.appendChild(playOther);
        wrap.appendChild(otherRow);
      }

      var mineRow = document.createElement('div'); mineRow.className = 'roleplay-row';
      var mineText = document.createElement('span');
      mineText.className = 'roleplay-mine';
      mineText.textContent = '我来说：' + (mine.zh || '');
      mineRow.appendChild(mineText);
      wrap.appendChild(mineRow);

      var btns = document.createElement('div'); btns.className = 'game-speak-actions';
      var recBtn = document.createElement('button');
      recBtn.type = 'button'; recBtn.className = 'speak-btn is-primary'; recBtn.textContent = '开始录音';
      recBtn.addEventListener('click', function () {
        if (roleRec.isActive()) roleRec.stop(); else roleRec.start();
      });
      var replayBtn = document.createElement('button');
      replayBtn.type = 'button'; replayBtn.className = 'speak-btn'; replayBtn.textContent = '回放录音'; replayBtn.disabled = true;
      replayBtn.addEventListener('click', function () { if (roleUrl) { try { roleAudio.play(); } catch (e) {} } });
      var okBtn = document.createElement('button');
      okBtn.type = 'button'; okBtn.className = 'speak-btn is-ok'; okBtn.textContent = '我读对了'; okBtn.disabled = true;
      var againBtn = document.createElement('button');
      againBtn.type = 'button'; againBtn.className = 'speak-btn is-again'; againBtn.textContent = '再练一次'; againBtn.disabled = true;
      function judge(ok) {
        roleBtns.status.textContent = ok
          ? '接话成功！参考句：' + (mine.en || '')
          : '再听一遍对方台词，试着接出：' + (mine.en || '');
        if (ok) speak(mine.en, null, null, null);
        cleanupRoleplay();
      }
      okBtn.addEventListener('click', function () { judge(true); });
      againBtn.addEventListener('click', function () { judge(false); });
      [recBtn, replayBtn, okBtn, againBtn].forEach(function (b) { btns.appendChild(b); });
      wrap.appendChild(btns);

      var status = document.createElement('p'); status.className = 'game-speak-status';
      status.textContent = '先听对方台词，再点「开始录音」接话';
      wrap.appendChild(status);
      var audioEl = document.createElement('audio'); audioEl.hidden = true;
      wrap.appendChild(audioEl);
      roleAudio = audioEl;
      roleBtns = { rec: recBtn, replay: replayBtn, ok: okBtn, again: againBtn, status: status };
      return wrap;
    }

    function render(id, autoplay) {
      var item = list.find(function (s) { return s.id === id; }) || list[0];
      if (!item) return;
      state2.id = item.id;
      state2.item = item;
      state2.lines = item.lines || [];
      state2.cast = null;
      state2.castSig = '';
      state2.lineEls = [];
      state2.playing = false;
      state2.audioActive = false;
      cleanupRoleplay();
      state2.token += 1;
      var panel = config.panelEl;
      if (state2.audioEl) { try { state2.audioEl.pause(); } catch (e) {} state2.audioEl = null; }
      panel.textContent = '';
      panel.style.setProperty('--cat', item.color);

      var top = document.createElement('div'); top.className = 'scene-top';
      var icon = document.createElement('span'); icon.className = 'scene-icon';
      icon.setAttribute('aria-hidden', 'true'); icon.textContent = item.icon;
      var meta = document.createElement('div'); meta.className = 'scene-meta';
      var title = document.createElement('h3'); title.className = 'scene-title';
      var titleZh = document.createElement('span'); titleZh.className = 'zh-aux'; titleZh.textContent = item.zh;
      var titleEn = document.createElement('span'); titleEn.textContent = item.en;
      var sep = document.createElement('span'); sep.className = 'title-sep'; sep.textContent = ' · ';
      title.appendChild(titleZh); title.appendChild(sep); title.appendChild(titleEn);
      var desc = document.createElement('p'); desc.className = 'scene-desc zh-aux';
      desc.textContent = item.desc;
      meta.appendChild(title);
      // 教材配套场景显示「三年级上 · U8」这样的单元标签
      if (item.unitTitle) {
        var gradeCn = ['', '一', '二', '三', '四', '五', '六'][item.grade] || item.grade;
        var unitTag = document.createElement('span');
        unitTag.className = 'scene-unit';
        unitTag.textContent = gradeCn + '年级' + (item.term === 2 ? '下' : '上') + ' · U' + item.unit;
        meta.appendChild(unitTag);
        desc.classList.add('scene-desc-with-unit');
      }
      meta.appendChild(desc);
      var actions = document.createElement('div'); actions.className = 'scene-actions';
      var playBtn = null;
      if (state2.lines.length) {
        playBtn = document.createElement('button');
        playBtn.type = 'button'; playBtn.className = 'play-btn';
        playBtn.textContent = config.playLabel;
        playBtn.addEventListener('click', togglePlayback);
        actions.appendChild(playBtn);
        if (config.roleplay) {
          var rpBtn = document.createElement('button');
          rpBtn.type = 'button'; rpBtn.className = 'play-btn';
          rpBtn.textContent = state2.roleplay ? '退出角色扮演' : '角色扮演';
          rpBtn.addEventListener('click', function () {
            state2.roleplay = !state2.roleplay;
            render(item.id);
          });
          actions.appendChild(rpBtn);
        }
      }
      top.appendChild(icon); top.appendChild(meta); top.appendChild(actions);

      // 音频播放器（歌谣页）
      if (config.audio && item.audio) {
        var audioWrap = document.createElement('div');
        audioWrap.className = 'audio-card';
        var audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = item.audio;
        audio.className = 'audio-player';
        state2.audioEl = audio;
        audio.addEventListener('error', function () {
          showCompatTip('audio');
        });
        audio.addEventListener('play', function () {
          state2.audioActive = true;
          try { synth.cancel(); } catch (e) {}
          PLAYERS.forEach(function (p) { if (p !== api) p.stop(); });
        });
        audio.addEventListener('pause', function () {
          if (audio.ended) return;
          state2.audioActive = false;
        });
        audio.addEventListener('ended', function () {
          state2.audioActive = false;
        });
        audioWrap.appendChild(audio);
        panel.appendChild(audioWrap);
      }

      if (config.roleplay && state2.roleplay && state2.lines.length) {
        panel.appendChild(buildRoleplayBar(item));
      }

      var listEl = document.createElement('ol'); listEl.className = 'dialog';
      state2.lines.forEach(function (line) {
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'line';
        btn.setAttribute('aria-label', '播放 ' + (line.who ? line.who + '：' : '') + line.en);
        if (line.who) {
          var who = document.createElement('span');
          who.className = 'line-who'; who.textContent = line.who;
          btn.appendChild(who);
        }
        var en = document.createElement('span');
        en.className = 'line-en'; en.lang = 'en';
        if (config.roleplay && state2.roleplay && line.who === state2.myRole) {
          en.classList.add('is-hidden-en');
          en.textContent = '（我来说）';
        } else {
          appendWithNotes(en, line.en, line.notes);
        }
        var zh = document.createElement('span');
        zh.className = 'line-zh'; zh.textContent = line.zh;
        btn.appendChild(en); btn.appendChild(zh);
        btn.addEventListener('click', function () {
          if (state2.playing) stop();
          var cast = getSceneCast(state2);
          speak(line.en, btn, line.who ? cast[line.who] : null, sentenceTone(line.en, item.mood));
        });
        li.appendChild(btn);
        listEl.appendChild(li);
        state2.lineEls.push(btn);
      });
      state2.playBtn = playBtn;
      panel.appendChild(top);
      if (state2.lines.length) {
        panel.appendChild(listEl);
      } else {
        var note = document.createElement('p');
        note.className = 'audio-note';
        var noteIcon = document.createElement('span');
        noteIcon.setAttribute('aria-hidden', 'true');
        noteIcon.textContent = '🎧';
        note.appendChild(noteIcon);
        note.appendChild(document.createTextNode(
          item.note || '纯享版 · 暂无歌词，先听旋律磨耳朵'
        ));
        panel.appendChild(note);
      }
      syncTabs();
      if (autoplay === 'audio' && state2.audioEl) {
        try {
          var p = state2.audioEl.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function (err) {
              if (err && err.name === 'NotAllowedError') showCompatTip('autoplay');
              else showCompatTip('audio');
            });
          }
        } catch (e) { showCompatTip('audio'); }
      } else if (autoplay === 'speech' && state2.lines.length) {
        startPlayback();
      }
    }

    function clearLineHighlight() {
      state2.lineEls.forEach(function (el) { el.classList.remove('is-speaking'); });
    }
    function updatePlayBtn() {
      if (!state2.playBtn) return;
      state2.playBtn.textContent = state2.playing ? '■ 停止' : config.playLabel;
      state2.playBtn.classList.toggle('is-playing', state2.playing);
    }
    function stop() {
      var wasPlaying = state2.playing;
      state2.playing = false;
      state2.audioActive = false;
      state2.token += 1;
      clearLineHighlight();
      updatePlayBtn();
      cleanupRoleplay();
      if (state2.audioEl) { try { state2.audioEl.pause(); } catch (e) {} }
      if (!wasPlaying) return;
      if (speakTimer) { window.clearTimeout(speakTimer); speakTimer = null; }
      try { synth.cancel(); } catch (e) {}
    }
    function finishPlayback() {
      state2.playing = false;
      state2.token += 1;
      clearLineHighlight();
      updatePlayBtn();
    }
    function togglePlayback() {
      if (state2.playing) { stop(); return; }
      if (!canSpeak()) { showCompatTip('failed'); return; }
      PLAYERS.forEach(function (p) { if (p !== api) p.stop(); });
      if (state2.audioEl) { try { state2.audioEl.pause(); } catch (e) {} }
      startPlayback();
    }
    function startPlayback() {
      var lines = state2.lines;
      var els = state2.lineEls;
      if (!lines.length) return;
      state2.playing = true;
      var token = (state2.token += 1);
      var index = 0;
      var rate = state2.item && state2.item.rate ? state2.item.rate : config.rate;
      var mood = state2.item && state2.item.mood ? state2.item.mood : 'normal';
      var cast = getSceneCast(state2);
      var playGen = 0;
      var lineTries = 0;
      updatePlayBtn();
      function next() {
        if (token !== state2.token || !state2.playing) return;
        if (index >= lines.length) { finishPlayback(); return; }
        var current = index; index += 1;
        lineTries = 0;
        playLine(current);
      }
      function playLine(current) {
        if (token !== state2.token || !state2.playing) return;
        var gen = ++playGen;
        var alive = function () { return gen === playGen && token === state2.token; };
        clearLineHighlight();
        if (els[current]) els[current].classList.add('is-speaking');
        var line = lines[current];
        if (!cast) cast = getSceneCast(state2);
        var entry = line.who ? cast[line.who] : null;
        var tone = sentenceTone(line.en, mood);
        var utter = new window.SpeechSynthesisUtterance(line.en);
        utter.lang = 'en-GB';
        applyCastVoice(utter, entry);
        var lineRate = (rate + tone.rateDelta) * (entry && entry.rate ? entry.rate : 1);
        var linePitch = tone.pitch * (entry && entry.pitch ? entry.pitch : 1);
        utter.rate = Math.min(2, Math.max(0.1, lineRate));
        utter.pitch = Math.min(1.32, Math.max(0.1, linePitch));
        var started = false;
        var watch = null;
        var clearWatch = function () { if (watch) { window.clearTimeout(watch); watch = null; } };
        utter.onstart = function () { if (!alive()) return; started = true; clearWatch(); };
        utter.onend = function () {
          if (!alive()) return;
          clearWatch();
          window.setTimeout(next, lineGap(line.en, config.gap));
        };
        utter.onerror = function (ev) {
          if (!alive()) return;
          clearWatch();
          markVoiceFailed(utter.voice, ev && ev.error ? ev.error : '');
          finishPlayback();
        };
        // 音色卡住（在线音色打不通）：标记失效、重新分音，换下一个音色重试同一句
        watch = window.setTimeout(function () {
          if (!alive() || started) return;
          if (lineTries >= 3) { finishPlayback(); return; }
          lineTries += 1;
          markVoiceFailed(utter.voice, 'timeout');
          cast = null;
          try { synth.cancel(); } catch (e) {}
          playLine(current);
        }, (utter.voice && utter.voice.localService === false) ? 3500 : 1800);
        try { synth.speak(utter); } catch (e) { clearWatch(); finishPlayback(); }
      }
      window.setTimeout(next, 120);
    }

    var api = { buildTabs: buildTabs, render: render, stop: stop, cleanupRoleplay: cleanupRoleplay };
    PLAYERS.push(api);
    return api;
  }

  /* ============ SCENES TAB ============ */
  var sceneTabsEl = document.getElementById('scene-tabs');
  var scenePanelEl = document.getElementById('scene-panel');
  var sceneTotalEl = document.getElementById('scene-total');
  var sceneGroup = 'all';

  document.querySelectorAll('[data-scene-group]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-scene-group]').forEach(function (b) { b.classList.remove('is-active'); });
      btn.classList.add('is-active');
      sceneGroup = btn.dataset.sceneGroup;
      initScenePlayer();
      applySearch();
    });
  });

  function getFilteredScenes() {
    if (sceneGroup === 'all') return SCENES;
    return SCENES.filter(function (s) { return getSceneGroup(s.id) === sceneGroup; });
  }

  function initScenePlayer() {
    if (sceneTabsEl) sceneTabsEl.textContent = '';
    if (scenePanelEl) scenePanelEl.textContent = '';
    // Keep PLAYERS but only clear scene players
    PLAYERS = PLAYERS.filter(function (p) { return p._type !== 'scene'; });
    var scenes = getFilteredScenes();
    var scenePlayer = createPlayer({
      items: scenes,
      tabsEl: sceneTabsEl,
      panelEl: scenePanelEl,
      tabData: 'scene',
      playLabel: '▶ 播放全部',
      rate: 0.85,
      gap: 500,
      roleplay: true,
    });
    if (scenePlayer) {
      scenePlayer._type = 'scene';
      scenePlayer.buildTabs();
      scenePlayer.render(scenes[0] ? scenes[0].id : '');
    }
    if (sceneTotalEl) sceneTotalEl.textContent = String(scenes.length);
  }

  /* ============ SONGS TAB — 本地音频 + 歌词跟读 ============ */
  var songTabsEl = document.getElementById('song-tabs');
  var songPanelEl = document.getElementById('song-panel');
  var songTotalEl = document.getElementById('song-total');

  function stopAllAudio() {
    document.querySelectorAll('audio').forEach(function (a) {
      try { a.pause(); } catch (e) {}
    });
  }

  function initSongPlayer() {
    if (songTabsEl) songTabsEl.textContent = '';
    if (songPanelEl) songPanelEl.textContent = '';
    PLAYERS = PLAYERS.filter(function (p) { return p._type !== 'song'; });
    var songs = SONGS;
    var songPlayer = createPlayer({
      items: songs,
      tabsEl: songTabsEl,
      panelEl: songPanelEl,
      tabData: 'song',
      playLabel: '▶ 朗读歌词',
      rate: 0.78,
      gap: 420,
      audio: true,
    });
    if (songPlayer) {
      songPlayer._type = 'song';
      songPlayer.buildTabs();
      songPlayer.render(songs[0] ? songs[0].id : '');
    }
    if (songTotalEl) songTotalEl.textContent = String(songs.length);
    var songTabCount = document.getElementById('tab-songs-count');
    if (songTabCount) songTabCount.textContent = String(songs.length);
  }

  /* ============ STORIES TAB ============ */
  var storyTabsEl = document.getElementById('story-tabs');
  var storyPanelEl = document.getElementById('story-panel');
  var storyTotalEl = document.getElementById('story-total');
  var storyPlayers = [];

  function initStoryPlayer() {
    if (storyTabsEl) storyTabsEl.textContent = '';
    if (storyPanelEl) storyPanelEl.textContent = '';
    storyPlayers = [];
    var stories = STORIES;
    if (storyTotalEl) storyTotalEl.textContent = String(stories.length);
    var storyTabCount = document.getElementById('tab-stories-count');
    if (storyTabCount) storyTabCount.textContent = String(stories.length);

    var storyTabs = {};
    var storyState = { id: '', item: null, playing: false, token: 0, sentences: [], sentenceEls: [], playBtn: null, currentIdx: 0, cast: null, castSig: '' };

    function buildTabs() {
      var frag = document.createDocumentFragment();
      stories.forEach(function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill';
        btn.dataset.story = item.id;
        btn.style.setProperty('--cat', item.color);
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', 'false');
        var icon = document.createElement('span');
        icon.className = 'pill-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = item.icon;
        var zh = document.createElement('span'); zh.className = 'pill-zh'; zh.textContent = item.zh;
        var en = document.createElement('span'); en.className = 'pill-en'; en.textContent = item.en;
        btn.appendChild(icon); btn.appendChild(zh); btn.appendChild(en);
        btn.addEventListener('click', function () {
          if (storyState.id === item.id) return;
          var wasPlaying = storyState.playing;
          stopStory(); renderStory(item.id, wasPlaying);
        });
        frag.appendChild(btn);
        storyTabs[item.id] = btn;
      });
      storyTabsEl.appendChild(frag);
    }

    function syncTabs() {
      Object.keys(storyTabs).forEach(function (id) {
        var isActive = id === storyState.id;
        storyTabs[id].classList.toggle('is-active', isActive);
        storyTabs[id].setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
    }

    function stopStory() {
      storyState.playing = false;
      storyState.token += 1;
      storyState.sentenceEls.forEach(function (el) { el.classList.remove('is-speaking'); });
      if (storyState.playBtn) {
        storyState.playBtn.textContent = '▶ 朗读故事';
        storyState.playBtn.classList.remove('is-playing');
      }
      if (storySpeakTimer) { clearTimeout(storySpeakTimer); storySpeakTimer = null; }
      try { synth.cancel(); } catch (e) {}
    }

    var storySpeakTimer = null;
    var storyErrors = 0;

    function renderStory(id, autoplay) {
      var item = stories.find(function (s) { return s.id === id; }) || stories[0];
      if (!item) return;
      stopStory();
      storyState.id = item.id;
      storyState.item = item;
      storyState.sentences = item.sentences;
      storyState.cast = null;
      storyState.castSig = '';
      storyState.sentenceEls = [];
      storyState.playing = false;
      storyState.currentIdx = 0;
      storyState.token += 1;

      var panel = storyPanelEl;
      panel.textContent = '';
      panel.style.setProperty('--cat', item.color);

      var top = document.createElement('div'); top.className = 'scene-top';
      var icon = document.createElement('span'); icon.className = 'scene-icon';
      icon.setAttribute('aria-hidden', 'true'); icon.textContent = item.icon;
      var meta = document.createElement('div'); meta.className = 'scene-meta';
      var title = document.createElement('h3'); title.className = 'scene-title';
      var titleZh = document.createElement('span'); titleZh.className = 'zh-aux'; titleZh.textContent = item.zh;
      var titleEn = document.createElement('span'); titleEn.textContent = item.en;
      var sep = document.createElement('span'); sep.className = 'title-sep'; sep.textContent = ' · ';
      title.appendChild(titleZh); title.appendChild(sep); title.appendChild(titleEn);
      var desc = document.createElement('p'); desc.className = 'scene-desc zh-aux';
      desc.textContent = item.desc;
      meta.appendChild(title); meta.appendChild(desc);
      var actions = document.createElement('div'); actions.className = 'scene-actions';
      var playBtn = document.createElement('button');
      playBtn.type = 'button'; playBtn.className = 'play-btn';
      playBtn.textContent = '▶ 朗读故事';
      playBtn.addEventListener('click', toggleStoryPlayback);
      actions.appendChild(playBtn);
      top.appendChild(icon); top.appendChild(meta); top.appendChild(actions);

      var listEl = document.createElement('ol'); listEl.className = 'dialog';
      item.sentences.forEach(function (sent, idx) {
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'line story-line';
        btn.setAttribute('aria-label', '播放第 ' + (idx + 1) + ' 句');
        var en = document.createElement('span');
        en.className = 'line-en'; en.lang = 'en';
        appendAnnotated(en, sent.en, STORY_GLOSSARY, false);
        var zh = document.createElement('span');
        zh.className = 'line-zh'; zh.textContent = sent.zh;
        btn.appendChild(en); btn.appendChild(zh);
        btn.addEventListener('click', function () {
          stopStory();
          PLAYERS.forEach(function (p) { if (p._type !== 'story') p.stop(); });
          stopAllAudio();
          storyState.currentIdx = idx;
          storyState.playing = true;
          storySpeakTimer = setTimeout(function () { playNextSentence(idx); }, 90);
        });
        li.appendChild(btn);
        listEl.appendChild(li);
        storyState.sentenceEls.push(btn);
      });
      storyState.playBtn = playBtn;
      panel.appendChild(top);
      panel.appendChild(listEl);
      syncTabs();
      if (autoplay) startStoryPlayback();
    }

    function storyFinish() {
      storyState.playing = false;
      storyState.sentenceEls.forEach(function (el) { el.classList.remove('is-speaking'); });
      if (storyState.playBtn) {
        storyState.playBtn.textContent = '▶ 朗读故事';
        storyState.playBtn.classList.remove('is-playing');
      }
    }

    function playNextSentence(idx) {
      var token = storyState.token;
      if (idx >= storyState.sentences.length) {
        storyFinish();
        return;
      }
      storyState.currentIdx = idx;
      storyState.sentenceEls.forEach(function (el, i) {
        el.classList.toggle('is-speaking', i === idx);
      });
      var sent = storyState.sentences[idx];
      var sig = voiceSignature();
      if (!storyState.cast || storyState.castSig !== sig) {
        storyState.cast = buildStoryCast(storyState.sentences, storyState.id);
        storyState.castSig = sig;
      }
      var cast = storyState.cast;
      var parts = splitStoryParts(sent.en);
      var dialogueKey = storyDialogueKey(sent.en, storyState.id);
      var partIndex = 0;

      function playPart() {
        if (token !== storyState.token || !storyState.playing) return;
        if (partIndex >= parts.length) {
          storyErrors = 0;
          storySpeakTimer = setTimeout(function () { playNextSentence(idx + 1); }, 620);
          return;
        }
        var part = parts[partIndex];
        partIndex += 1;
        var entry = part.quote ? cast[dialogueKey] : cast.narrator;
        var utter = new window.SpeechSynthesisUtterance(part.text);
        utter.lang = 'en-GB';
        applyCastVoice(utter, entry);
        var rate = 0.85 * (entry && entry.rate ? entry.rate : 1);
        var pitch = entry && entry.pitch ? entry.pitch : 1;
        // 感叹句、疑问句再抬一点语调，避免念得像说明书
        if (part.quote) {
          if (/[!！]$/.test(part.text)) { rate += 0.05; pitch += 0.06; }
          else if (/[?？]$/.test(part.text)) { rate += 0.02; pitch += 0.03; }
        }
        utter.rate = Math.min(1.5, Math.max(0.6, rate));
        utter.pitch = Math.min(1.32, Math.max(0.5, pitch));
        var started = false;
        var partWatch = null;
        var clearPartWatch = function () { if (partWatch) { window.clearTimeout(partWatch); partWatch = null; } };
        utter.onstart = function () { started = true; clearPartWatch(); };
        utter.onend = function () {
          if (token !== storyState.token || !storyState.playing) return;
          clearPartWatch();
          storySpeakTimer = setTimeout(playPart, part.quote ? 180 : 120);
        };
        utter.onerror = function (ev) {
          if (token !== storyState.token) return;
          clearPartWatch();
          markVoiceFailed(utter.voice, ev && ev.error ? ev.error : '');
          storyErrors += 1;
          if (storyErrors > 2) { markSpeechBroken(null); stopStory(); return; }
          storyState.cast = buildStoryCast(storyState.sentences, storyState.id);
          cast = storyState.cast;
          storySpeakTimer = setTimeout(playPart, 80);
        };
        // 音色卡住（在线音色打不通）：标记失效、重新分音，重试这一句
        partWatch = window.setTimeout(function () {
          if (started || token !== storyState.token || !storyState.playing) return;
          markVoiceFailed(utter.voice, 'timeout');
          storyErrors += 1;
          if (storyErrors > 3) { markSpeechBroken(null); stopStory(); return; }
          storyState.cast = buildStoryCast(storyState.sentences, storyState.id);
          cast = storyState.cast;
          partIndex -= 1;
          storySpeakTimer = setTimeout(playPart, 80);
        }, (utter.voice && utter.voice.localService === false) ? 3500 : 1800);
        try { synth.speak(utter); } catch (e) { clearPartWatch(); storySpeakTimer = setTimeout(playPart, 80); }
      }
      playPart();
    }

    function startStoryPlayback() {
      if (!canSpeak()) { showCompatTip('failed'); return; }
      PLAYERS.forEach(function (p) { if (p._type !== 'story') p.stop(); });
      stopAllAudio();
      storyState.playing = true;
      storyState.token += 1;
      storyErrors = 0;
      storyState.castSig = voiceSignature();
      storyState.cast = buildStoryCast(storyState.sentences, storyState.id);
      var token = storyState.token;
      if (storyState.playBtn) {
        storyState.playBtn.textContent = '■ 停止';
        storyState.playBtn.classList.add('is-playing');
      }
      // 先读故事标题，再读正文
      var startBody = function () {
        if (token !== storyState.token || !storyState.playing) return;
        storySpeakTimer = setTimeout(function () { playNextSentence(0); }, 450);
      };
      var titleTries = 0;
      var titleGen = 0;
      var speakTitle = function () {
        var gen = ++titleGen;
        var current = function () { return gen === titleGen && token === storyState.token && storyState.playing; };
        var titleUtter = new window.SpeechSynthesisUtterance(storyState.item ? storyState.item.en : '');
        titleUtter.lang = 'en-GB';
        var titleEntry = storyState.cast && storyState.cast.narrator;
        applyCastVoice(titleUtter, titleEntry);
        titleUtter.rate = 0.85 * (titleEntry && titleEntry.rate ? titleEntry.rate : 1);
        // 华为/微信内核可能接口存在但永远不触发 start/end；在线音色也可能打不通。
        // 超时先换一个音色重试，全部失败才提示并停止
        var titleStarted = false;
        var titleWatch = window.setTimeout(function () {
          if (titleStarted || !current()) return;
          if (titleTries >= 3) { markSpeechBroken(null); stopStory(); return; }
          titleTries += 1;
          markVoiceFailed(titleUtter.voice, 'timeout');
          storyState.cast = buildStoryCast(storyState.sentences, storyState.id);
          try { synth.cancel(); } catch (e) {}
          speakTitle();
        }, Math.max(2400, speechStartTimeout()));
        var clearTitleWatch = function () {
          titleStarted = true;
          window.clearTimeout(titleWatch);
        };
        titleUtter.onstart = function () { if (current()) clearTitleWatch(); };
        titleUtter.onend = function () { if (!current()) return; clearTitleWatch(); startBody(); };
        titleUtter.onerror = function (ev) {
          if (!current()) return;
          markVoiceFailed(titleUtter.voice, ev && ev.error ? ev.error : '');
          clearTitleWatch();
          startBody();
        };
        try { synth.speak(titleUtter); } catch (e) { clearTitleWatch(); startBody(); }
      };
      speakTitle();
    }

    function toggleStoryPlayback() {
      if (storyState.playing) { stopStory(); return; }
      startStoryPlayback();
    }

    var api = { buildTabs: buildTabs, render: renderStory, stop: stopStory };
    api._type = 'story';
    storyPlayers.push(api);
    PLAYERS.push(api);
    return api;
  }

  function initStories() {
    var player = initStoryPlayer();
    if (player) {
      player.buildTabs();
      player.render(STORIES[0] ? STORIES[0].id : '');
    }
  }

  /* ============ GAMES TAB ============ */
  var gameArea = document.getElementById('game-area');
  var gamePrompt = document.getElementById('game-prompt');
  var gameWord = document.getElementById('game-word');
  var gameContext = document.getElementById('game-context');
  var gameOptions = document.getElementById('game-options');
  var gameFeedback = document.getElementById('game-feedback');
  var gameScoreboard = document.getElementById('game-scoreboard');
  var gameStartBtn = document.getElementById('game-start');
  var gameRestartBtn = document.getElementById('game-restart');
  var gameModeSelect = document.getElementById('game-mode');
  var gameCatSelect = document.getElementById('game-cat');
  var gameCorrectEl = document.getElementById('game-correct');
  var gameTotalEl2 = document.getElementById('game-total');
  var gameStreakEl = document.getElementById('game-streak');
  var tabGamesScore = document.getElementById('tab-games-score');
  var gameReplay = document.getElementById('game-replay');
  var gameSpellBox = document.getElementById('game-spell');
  var gameSpellInput = document.getElementById('game-spell-input');
  var gameSpellSubmit = document.getElementById('game-spell-submit');
  var gameSpellHint = document.getElementById('game-spell-hint');
  var gameSpeakBox = document.getElementById('game-speak');
  var gameSpeakStd = document.getElementById('game-speak-std');
  var gameSpeakRec = document.getElementById('game-speak-rec');
  var gameSpeakReplay = document.getElementById('game-speak-replay');
  var gameSpeakOk = document.getElementById('game-speak-ok');
  var gameSpeakAgain = document.getElementById('game-speak-again');
  var gameSpeakStatus = document.getElementById('game-speak-status');
  var gameSpeakAudio = document.getElementById('game-speak-audio');
  var gameSpeakUrl = null;
  var gameSpeakJudged = false;
  var gameSpeakRecorder = createVoiceRecorder({
    onStart: function () {
      gameSpeakRec.textContent = '结束录音';
      gameSpeakStatus.textContent = '正在录音… 最多 8 秒';
      gameSpeakReplay.disabled = true; gameSpeakOk.disabled = true; gameSpeakAgain.disabled = true;
    },
    onTick: function (s) {
      if (s) gameSpeakStatus.textContent = '正在录音… ' + s + 's / 8s';
    },
    onReady: function (url) {
      gameSpeakUrl = url;
      if (gameSpeakAudio) gameSpeakAudio.src = url;
      gameSpeakReplay.disabled = false; gameSpeakOk.disabled = false; gameSpeakAgain.disabled = false;
      gameSpeakStatus.textContent = '录好了！回放听听，再点「我读对了」或「再练一次」';
    },
    onFallback: function (msg) {
      gameSpeakStatus.textContent = msg;
      gameSpeakOk.disabled = false; gameSpeakAgain.disabled = false;
    },
    onStop: function () {
      gameSpeakRec.textContent = '开始录音';
    }
  });
  function clearGameSpeak() {
    gameSpeakRecorder.cleanup();
    gameSpeakUrl = null;
    if (gameSpeakAudio) { gameSpeakAudio.pause(); gameSpeakAudio.removeAttribute('src'); }
    gameSpeakJudged = false;
    if (gameSpeakRec) { gameSpeakRec.textContent = '开始录音'; gameSpeakRec.disabled = false; }
    if (gameSpeakReplay) gameSpeakReplay.disabled = true;
    if (gameSpeakOk) gameSpeakOk.disabled = true;
    if (gameSpeakAgain) gameSpeakAgain.disabled = true;
  }

  var game = { mode: 'en-zh', cat: 'all', queue: [], index: 0, correct: 0, total: 0, streak: 0, maxStreak: 0, active: false };

  if (gameCatSelect) {
    CATEGORIES.forEach(function (cat) {
      var opt = document.createElement('option');
      opt.value = cat.id; opt.textContent = cat.icon + ' ' + cat.zh;
      gameCatSelect.appendChild(opt);
    });
  }

  function getGamePool() {
    var cats = game.cat === 'wrong' || game.cat === 'all'
      ? CATEGORIES
      : CATEGORIES.filter(function (c) { return c.id === game.cat; });
    var pool = [];
    cats.forEach(function (cat) {
      cat.words.forEach(function (w) {
        if (!wordPassesGrade(w)) return;
        if (game.cat === 'wrong' && !wrongWords[w.en]) return;
        pool.push(Object.assign({}, w, { cat: cat.zh, catId: cat.id, catColor: cat.color }));
      });
    });
    return pool;
  }

  // 错词 50% + 到期复习 30% + 其余随机 20%，桶不足自动从剩余词补齐
  function pickWeightedQueue(pool, size) {
    var day = todayIndex();
    var buckets = { wrong: [], due: [], rest: [] };
    pool.forEach(function (w) {
      var rec = srs[w.en];
      if (wrongWords[w.en]) buckets.wrong.push(w);
      else if (rec && rec.due <= day) buckets.due.push(w);
      else buckets.rest.push(w);
    });
    buckets.wrong = shuffle(buckets.wrong);
    buckets.due = shuffle(buckets.due);
    buckets.rest = shuffle(buckets.rest);
    var wantWrong = Math.min(buckets.wrong.length, Math.round(size * 0.5));
    var wantDue = Math.min(buckets.due.length, Math.round(size * 0.3));
    var queue = buckets.wrong.slice(0, wantWrong)
      .concat(buckets.due.slice(0, wantDue))
      .concat(buckets.rest.slice(0, Math.max(0, size - wantWrong - wantDue)));
    if (queue.length < size) {
      var picked = {};
      queue.forEach(function (w) { picked[w.en] = 1; });
      var leftover = shuffle(pool.filter(function (w) { return !picked[w.en]; }));
      queue = queue.concat(leftover.slice(0, size - queue.length));
    }
    return shuffle(queue);
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // 拼写题型只取短词：纯字母/撇号/连字符/空格，且不超过 12 个字符（避免长短语、带括号或感叹号的句子）
  function spellable(w) {
    return /^[A-Za-z][A-Za-z' -]*$/.test(w.en) && w.en.length <= 12;
  }
  // 拼写比对：不分大小写、统一弯引号、合并多余空格
  function normalizeSpell(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
  }

  // 游戏里的发音（听音选词 / 拼写答对后）统一复用 speak()：
  // 共享同一套音色回退、系统默认音色兑底与超时恢复
  var gameSpeakBtn = document.createElement('span');
  function speakGameWord(text) {
    if (!canSpeak()) return;
    speak(text, gameSpeakBtn);
  }

  function startGame() {
    // 收起点按「开始游戏」留下的焦点，避免按钮/选项出现像「已选中」的高亮
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    game.mode = gameModeSelect ? gameModeSelect.value : 'en-zh';
    var pool = getGamePool();
    if (game.mode === 'spell') pool = pool.filter(spellable);
    if (pool.length < 4) {
      alert(game.mode === 'spell'
        ? '这个范围的短单词不足 4 个，换一个分类或改选其他题型吧'
        : game.cat === 'wrong'
          ? '错词本里还不到 4 个词，先在单词卡标「不认识」或答错几题积累一下吧'
          : '该分类单词不足，请选择其他分类');
      return;
    }
    game.queue = game.cat === 'wrong' ? shuffle(pool).slice(0, 20) : pickWeightedQueue(pool, 20);
    game.index = 0; game.correct = 0; game.total = 0;
    game.streak = 0; game.maxStreak = 0; game.active = true;
    if (gameScoreboard) gameScoreboard.hidden = true;
    if (gameArea) gameArea.hidden = false;
    updateGameStats();
    showQuestion();
  }

  function showQuestion() {
    if (!game.active || game.index >= game.queue.length) { endGame(); return; }
    var q = game.queue[game.index];
    var mode = game.mode;
    var speechOk = canSpeak();
    if (gameFeedback) gameFeedback.hidden = true;
    if (gameOptions) gameOptions.textContent = '';
    if (gameReplay) gameReplay.hidden = mode !== 'listen';
    if (gameSpellBox) gameSpellBox.hidden = mode !== 'spell';
    if (gameSpellHint) gameSpellHint.hidden = mode !== 'spell';
    if (gameSpellInput) { gameSpellInput.value = ''; gameSpellInput.disabled = false; }
    if (gameSpellSubmit) gameSpellSubmit.disabled = false;
    if (mode === 'speak') {
      clearGameSpeak();
      if (gameSpeakStatus) gameSpeakStatus.textContent = '先听标准发音，再点「开始录音」';
    } else {
      clearGameSpeak();
    }
    if (gameSpeakBox) gameSpeakBox.hidden = mode !== 'speak';

    if (mode === 'en-zh') {
      if (gameWord) { gameWord.textContent = q.en; gameWord.lang = 'en'; }
      if (gameContext) gameContext.textContent = '听发音，选出正确的中文意思';
    } else if (mode === 'zh-en') {
      if (gameWord) { gameWord.textContent = q.zh; gameWord.lang = 'zh'; }
      if (gameContext) gameContext.textContent = '看中文，选出正确的英文单词';
    } else if (mode === 'listen') {
      if (speechOk) {
        if (gameWord) { gameWord.textContent = '🔊'; gameWord.lang = 'en'; }
        if (gameContext) gameContext.textContent = '听发音，选出正确的英文单词';
      } else {
        // 浏览器不能朗读时降级为「看中文选英文」，不至于整题无法作答
        showCompatTip('failed');
        if (gameWord) { gameWord.textContent = q.zh; gameWord.lang = 'zh'; }
        if (gameContext) gameContext.textContent = '当前浏览器无法朗读，已改为看中文选英文';
      }
    } else if (mode === 'speak') {
      if (gameWord) { gameWord.textContent = q.zh; gameWord.lang = 'zh'; }
      if (gameContext) gameContext.textContent = '看中文，说出英文单词';
    } else if (mode === 'spell') {
      if (gameWord) { gameWord.textContent = q.zh; gameWord.lang = 'zh'; }
      if (gameContext) gameContext.textContent = '看中文，拼出英文单词';
      if (gameSpellHint) {
        var letters = q.en.replace(/[^A-Za-z]/g, '').length;
        gameSpellHint.textContent = '共 ' + letters + ' 个字母 ';
        var tipBtn = document.createElement('button');
        tipBtn.type = 'button';
        tipBtn.className = 'spell-tip-btn';
        tipBtn.textContent = '💡 提示首字母';
        tipBtn.addEventListener('click', function () {
          gameSpellHint.textContent = '共 ' + letters + ' 个字母 · 首字母 ' + q.en.charAt(0) + ' · 末字母 ' + q.en.charAt(q.en.length - 1);
          if (gameSpellInput && !gameSpellInput.disabled) {
            try { gameSpellInput.focus({ preventScroll: true }); } catch (e) { gameSpellInput.focus(); }
          }
        });
        gameSpellHint.appendChild(tipBtn);
      }
    }

    if (mode !== 'spell' && mode !== 'speak') {
      var fullPool = getGamePool();
      var labelKey = mode === 'en-zh' ? 'zh' : 'en';
      // 优先用同分类词做干扰项，更像教材里的同类词练习
      var sameCat = fullPool.filter(function (w) { return w.catId === q.catId; });
      var candidates = shuffle(sameCat).concat(shuffle(fullPool));
      // 听音选词：优先选长度接近的词，考拼写辨识而不是一眼排除长词
      if (mode === 'listen') {
        var qLen = q.en.length;
        candidates.sort(function (a, b) {
          return Math.abs(a.en.length - qLen) - Math.abs(b.en.length - qLen);
        });
      }
      var used = {};
      used[labelKey === 'zh' ? q.zh : q.en] = 1;
      var opts = [];
      for (var i = 0; i < candidates.length && opts.length < 3; i++) {
        var val = candidates[i][labelKey];
        if (!val || used[val]) continue;
        used[val] = 1;
        opts.push(val);
      }
      opts.push(labelKey === 'zh' ? q.zh : q.en);
      opts = shuffle(opts);

      opts.forEach(function (opt) {
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'game-opt';
        btn.textContent = opt;
        btn.addEventListener('click', function () { checkAnswer(opt); });
        if (gameOptions) gameOptions.appendChild(btn);
      });
    }

    if (mode === 'en-zh') {
      if (!speechOk) showCompatTip('failed');
      else speakGameWord(q.en);
    } else if (mode === 'listen' && speechOk) {
      speakGameWord(q.en);
    } else if (mode === 'spell' && gameSpellInput) {
      try { gameSpellInput.focus({ preventScroll: true }); } catch (e) { gameSpellInput.focus(); }
    }
  }

  function judgeSpeak(ok) {
    if (!game.active || game.mode !== 'speak' || gameSpeakJudged) return;
    gameSpeakJudged = true;
    var q = game.queue[game.index];
    game.total++;
    if (ok) {
      game.correct++; game.streak++;
      if (game.streak > game.maxStreak) game.maxStreak = game.streak;
    } else { game.streak = 0; }
    rateWord(q.en, ok);
    if (gameSpeakOk) gameSpeakOk.disabled = true;
    if (gameSpeakAgain) gameSpeakAgain.disabled = true;
    if (gameSpeakRec) gameSpeakRec.disabled = true;
    updateGameStats();
    if (gameFeedback) {
      gameFeedback.hidden = false;
      gameFeedback.textContent = ok
        ? '读对了！' + q.en + ' 已记入掌握度'
        : '再练一次：' + q.en + (q.ipa ? ' ' + q.ipa : '') + '，已记入错词本';
      gameFeedback.className = 'game-feedback ' + (ok ? 'feedback-correct' : 'feedback-wrong');
    }
    if (gameSpeakStatus) gameSpeakStatus.textContent = ok ? '很好，继续下一题' : '再听一遍标准音，下一题继续';
    if (ok) speakGameWord(q.en);
    var token = game.index;
    window.setTimeout(function () {
      gameSpeakRecorder.cleanup();
      if (game.active && game.index === token) { game.index++; showQuestion(); }
    }, ok ? 1200 : 1800);
  }

  function checkAnswer(selected) {
    if (!game.active) return;
    var q = game.queue[game.index];
    var correct = game.mode === 'en-zh' ? q.zh : q.en;
    game.total++;
    var isCorrect = game.mode === 'spell'
      ? normalizeSpell(selected) === normalizeSpell(correct)
      : selected === correct;
    if (isCorrect) {
      game.correct++; game.streak++;
      if (game.streak > game.maxStreak) game.maxStreak = game.streak;
    } else { game.streak = 0; }
    // 答题结果同步进间隔重复与错词本
    rateWord(q.en, isCorrect);
    // Highlight buttons
    var allBtns = gameOptions ? gameOptions.querySelectorAll('.game-opt') : [];
    allBtns.forEach(function (b) {
      if (b.textContent === correct) b.classList.add('correct');
      else if (b.textContent === selected && !isCorrect) b.classList.add('wrong');
    });
    // 拼写题提交后锁住输入框，避免连点重复判题
    if (gameSpellInput) gameSpellInput.disabled = true;
    if (gameSpellSubmit) gameSpellSubmit.disabled = true;
    // 点过的选项立即失焦，下一题不会残留焦点环/悬停高亮
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    updateGameStats();
    if (gameFeedback) {
      gameFeedback.hidden = false;
      gameFeedback.textContent = isCorrect
        ? '✓ 正确！'
        : '✗ 正确答案：' + correct + (game.mode === 'spell' && selected ? '（你写的是 ' + selected + '）' : '');
      gameFeedback.className = 'game-feedback ' + (isCorrect ? 'feedback-correct' : 'feedback-wrong');
    }
    // 拼写答对后把单词读一遍，加深音形对应
    if (game.mode === 'spell' && isCorrect) speakGameWord(q.en);
    setTimeout(function () {
      game.index++;
      showQuestion();
    }, isCorrect ? 800 : 1500);
  }

  function updateGameStats() {
    if (gameCorrectEl) gameCorrectEl.textContent = game.correct;
    if (gameTotalEl2) gameTotalEl2.textContent = game.total;
    if (gameStreakEl) gameStreakEl.textContent = game.streak;
    if (tabGamesScore) tabGamesScore.textContent = game.total > 0 ? game.streak + '🔥' : '0';
  }

  function endGame() {
    game.active = false;
    clearGameSpeak();
    if (gameArea) gameArea.hidden = true;
    if (gameScoreboard) {
      gameScoreboard.hidden = false;
      var pct = game.total > 0 ? Math.round(game.correct / game.total * 100) : 0;
      var pctEl = document.getElementById('score-pct');
      var streakEl = document.getElementById('score-streak');
      if (pctEl) pctEl.textContent = pct;
      if (streakEl) streakEl.textContent = game.maxStreak;
    }
    var prev = parseInt(readStore(KEY_GAME_SCORE) || '0', 10);
    if (game.total > 0) writeStore(KEY_GAME_SCORE, String(Math.max(prev, game.correct)));
    updateWrongUi();
  }

  if (gameCatSelect) gameCatSelect.addEventListener('change', function () {
    game.cat = gameCatSelect.value;
  });
  if (gameReplay) {
    gameReplay.addEventListener('click', function () {
      if (!game.active || game.mode !== 'listen') return;
      var q = game.queue[game.index];
      if (q) speakGameWord(q.en);
    });
  }
  function submitSpell() {
    if (!game.active || game.mode !== 'spell') return;
    var val = gameSpellInput ? gameSpellInput.value : '';
    if (!normalizeSpell(val)) return; // 空输入不判题
    checkAnswer(val);
  }
  if (gameSpeakStd) {
    gameSpeakStd.addEventListener('click', function () {
      if (!game.active || game.mode !== 'speak') return;
      var q = game.queue[game.index];
      if (q) speakGameWord(q.en);
    });
  }
  if (gameSpeakRec) {
    gameSpeakRec.addEventListener('click', function () {
      if (!game.active || game.mode !== 'speak' || gameSpeakJudged) return;
      if (gameSpeakRecorder.isActive()) gameSpeakRecorder.stop();
      else gameSpeakRecorder.start();
    });
  }
  if (gameSpeakReplay) {
    gameSpeakReplay.addEventListener('click', function () {
      if (!gameSpeakUrl || !gameSpeakAudio) return;
      try { gameSpeakAudio.play(); } catch (e) {}
    });
  }
  if (gameSpeakOk) gameSpeakOk.addEventListener('click', function () { judgeSpeak(true); });
  if (gameSpeakAgain) gameSpeakAgain.addEventListener('click', function () { judgeSpeak(false); });

  if (gameSpellSubmit) gameSpellSubmit.addEventListener('click', submitSpell);
  if (gameSpellInput) {
    gameSpellInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); submitSpell(); }
    });
  }
  if (gameStartBtn) gameStartBtn.addEventListener('click', startGame);
  if (gameRestartBtn) gameRestartBtn.addEventListener('click', startGame);

  /* ============ Jump to games ============ */
  var jumpGamesBtn = document.getElementById('jump-games');
  if (jumpGamesBtn) {
    jumpGamesBtn.addEventListener('click', function () { switchTab('games'); });
  }

  /* ============ INIT ============ */
  function init() {
    closeContextPopover();
    syncGradePills();
    updateWrongUi();
    syncThemeUi(currentTheme());
    initCompat();
    initScenePlayer();
    initSongPlayer();
    initStories();
    switchTab('words');
    // 全局中文开关（只影响中文，英文与音标始终显示）
    var zhToggle = document.getElementById('zh-toggle');
    if (zhToggle) zhToggle.addEventListener('click', toggleZh);
    applyZhPreference();
    window.addEventListener('pagehide', function () {
      if (synth && synth.speaking) synth.cancel();
      stopAllAudio();
    });
  }

  init();

  // 自动化回归用：?debug=cast 时暴露角色分音结果，正常访问不生效
  if (/[?&]debug=cast\b/.test(window.location.search)) {
    window.__castDebug = {
      scene: function (id) {
        var scene = (window.DIALOGUE_SCENES || []).filter(function (s) { return s.id === id; })[0];
        return scene ? buildSceneCast(scene.lines) : null;
      },
      story: function (id) {
        var story = (window.STORY_LIBRARY || []).filter(function (s) { return s.id === id; })[0];
        return story ? buildStoryCast(story.sentences, story.id) : null;
      },
      voiceSignature: voiceSignature,
      tone: sentenceTone
    };
  }
})();
