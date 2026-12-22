// İzole dünya: altyazıyı çeker, hedef dile çevirtir, videonun üstüne çizer.
(() => {
  const TAG = 'yt-tr-ext';
  const log = (...a) => console.log('[YTR]', ...a);
  const baseLang = (c) => (c || '').split('-')[0].toLowerCase();

  const DEFAULT_SETTINGS = {
    enabled: true,
    showOriginal: false,
    size: 100,
    bgOpacity: 78,
    textColor: 'white',
    origPosition: 'below',
    target: YTR.defaultTarget ? YTR.defaultTarget() : 'tr',
    waitForTranslation: false,
    engine: 'auto',
    geminiModel: 'fast',
    learnMode: false,
    posY: 0,
  };

  const state = {
    gen: 0,
    videoId: null,
    key: null,
    rawUrl: null,
    events: null,
    sl: null,
    sentences: [],
    cues: [],
    idx: 0,
    raf: 0,
    ensureTimer: 0,
    engine: '',
    progress: null,
    summary: null,
    terms: null, // { tl, list }: videonun terim listesi, hedef dile özel
    summaryReady: false,
    playerMeta: null,
    skip: null,
  };

  let lastShown = null;
  let lastContentPlayheadMs = 0;
  let ensureTries = 0;
  let ccOff = false, lastCc = null; // kullanıcı YouTube'un CC düğmesiyle altyazıyı kapattı mı
  let needsProcess = false; // çeviri kapalıyken dil/motor/sözlük değişti: açılınca yeniden işle
  let syncLoaded = false, localLoaded = false, settingsLoaded = false;
  let pendingTimedText = null;
  let settings = { ...DEFAULT_SETTINGS };
  let glossaryVariant = '';
  let channelLang = {};
  let currentTarget = null;
  let scheduler = null;
  const pendingWrites = {};

  const waitCtrl = YTR.createWaitController ? YTR.createWaitController({
    getVideo: () => document.querySelector('#movie_player video'),
    isEnabled: () => !!settings.waitForTranslation,
    getProgress: () => state.progress,
  }) : null;

  const getVideo = () => document.querySelector('#movie_player video');
  let dragCtrl = null, shownCueStart = null;
  const learner = YTR.learn.create({
    getVideo,
    lookup: async (word, sentence) => {
      const r = await chrome.runtime.sendMessage({ type: 'lookup', word, sentence, sl: state.sl, tl: YTR.getTarget() });
      return (r && r.ok && r.text) || '';
    },
  });

  const getVideoTitle = () => YTR.getVideoTitle(state.videoId, state.playerMeta);
  const getVideoMeta = () => YTR.getVideoMeta(state.videoId, state.playerMeta);

  function isAdShowing() {
    const p = document.getElementById('movie_player');
    return Boolean(p && p.classList && p.classList.contains('ad-showing'));
  }

  // Yalnızca açık -> kapalı geçişi sayılır: YouTube düğme durumunu bildirmezse katman hiç gizlenmez
  function setCcOff(off) {
    if (ccOff === off) return;
    ccOff = off;
    if (off && waitCtrl) waitCtrl.reset(true);
    if (YTR.setNote) YTR.setNote(off ? 'noteCcOff' : null);
  }
  function resetCc() { setCcOff(false); lastCc = null; }
  function trackCc() {
    const b = document.querySelector('#movie_player .ytp-subtitles-button');
    const cur = b ? b.getAttribute('aria-pressed') : null;
    if (cur === 'true') setCcOff(false);
    else if (cur === 'false' && lastCc === 'true') setCcOff(true);
    lastCc = cur;
  }

  function getPlayheadMs() {
    if (isAdShowing()) return lastContentPlayheadMs;
    const v = document.querySelector('#movie_player video');
    if (!v) return 0;
    const ms = v.currentTime * 1000;
    lastContentPlayheadMs = ms;
    return ms;
  }

  function writeSync(obj) {
    try {
      const p = chrome.storage.sync.set(obj);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function writeLocal(obj) {
    try {
      const p = chrome.storage.local.set(obj);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function getChannelKey() {
    try {
      const meta = getVideoMeta();
      const name = (meta && meta.channel) || '';
      return (name && YTR.channel && YTR.channel.keyOf) ? YTR.channel.keyOf(name) : '';
    } catch (_) {
      return '';
    }
  }

  function resolveTarget() {
    const key = getChannelKey();
    if (key && YTR.channel && YTR.channel.pick) {
      try {
        const picked = YTR.channel.pick(channelLang, key);
        if (picked) return picked;
      } catch (_) {}
    }
    return settings.target || DEFAULT_SETTINGS.target;
  }

  function currentCacheVariant() {
    const gm = settings.geminiModel || 'fast';
    return glossaryVariant + (gm !== 'fast' ? '|q:' + gm : '');
  }

  YTR.getTarget = () => currentTarget || resolveTarget();

  YTR.pickTarget = (code) => {
    if (typeof code !== 'string' || !code) return;
    if (Array.isArray(YTR.LANGS) && !YTR.LANGS.includes(code)) return;
    const prevTarget = YTR.getTarget();
    const key = getChannelKey();
    if (key && YTR.channel && YTR.channel.put) {
      try {
        channelLang = YTR.channel.put(channelLang, key, code);
        writeLocal({ channelLang });
      } catch (_) {}
    }
    settings.target = code;
    writeSync({ target: code });
    const nextTarget = resolveTarget();
    if (nextTarget !== prevTarget) {
      onTargetChanged();
    } else {
      currentTarget = nextTarget;
      if (YTR.refreshUI) YTR.refreshUI();
    }
  };

  // Önbellekteki çeviriyi kullanmadan videoyu baştan çevirir
  YTR.retranslate = () => { if (settings.enabled && state.events && state.sl) process(true); };

  YTR.translateAll = () => scheduler && scheduler.translateAll();

  YTR.getTranscript = () => ({
    sentences: state.sentences,
    sl: state.sl,
    title: getVideoTitle(),
    target: YTR.getTarget(),
    progress: state.progress,
  });

  YTR.retryFailed = () => {
    const run = () => { if (scheduler) scheduler.retryFailed(); };
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && chrome.runtime.sendMessage) {
        const p = chrome.runtime.sendMessage({ type: 'clearCooldown' });
        if (p && typeof p.then === 'function') {
          p.then(run, run);
          return;
        }
      }
    } catch (_) {}
    run();
  };

  function stopEnsure() {
    if (state.ensureTimer) {
      clearTimeout(state.ensureTimer);
      state.ensureTimer = 0;
    }
  }

  function startEnsure() {
    if (state.ensureTimer) return;
    const v = new URLSearchParams(location.search).get('v');
    if (!v || location.pathname !== '/watch' || !settings.enabled) return;
    if (state.key || state.events || state.skip === v) return;
    ensureTries = 0;
    const ensure = () => {
      state.ensureTimer = 0;
      const curV = new URLSearchParams(location.search).get('v');
      if (!curV || curV !== v || state.key || state.skip === v || location.pathname !== '/watch' || !settings.enabled || ensureTries >= 5) return;
      ensureTries++;
      window.postMessage({ source: TAG + '-cmd', type: 'ensureCaptions' }, '*');
      if (ensureTries < 5) {
        state.ensureTimer = setTimeout(ensure, 2500);
      }
    };
    state.ensureTimer = setTimeout(ensure, 2500);
  }

  const applySettings = () => {
    if (!settings.enabled) {
      deactivate();
    } else {
      if (!settings.waitForTranslation && waitCtrl && waitCtrl.isWaiting()) waitCtrl.resume();
      if (needsProcess && state.events && state.sl) process();
      else if (state.cues.length) activate();
      else if (state.events && state.sl) process(); // kapalıyken yüklenen altyazıyı yeniden açılınca işle
      else if (!state.key && !state.events && state.skip !== (state.videoId || new URLSearchParams(location.search).get('v'))) startEnsure();
    }
    if (YTR.refreshUI) YTR.refreshUI();
  };

  function updateSettings(patch) {
    if (!patch || typeof patch !== 'object') return;
    let glossaryChanged = false;
    if ('glossary' in patch) {
      let nextVar = '';
      try {
        nextVar = (YTR.cache && YTR.cache.variantOf) ? YTR.cache.variantOf(patch.glossary) : '';
      } catch (_) {}
      if (nextVar !== glossaryVariant) {
        glossaryVariant = nextVar;
        glossaryChanged = true;
      }
    }

    const changed = {};
    let anyChanged = glossaryChanged;
    for (const k of Object.keys(patch)) {
      if (k === 'glossary') continue;
      const nextVal = (patch[k] === undefined && k in DEFAULT_SETTINGS) ? DEFAULT_SETTINGS[k] : patch[k];
      if (settings[k] !== nextVal) {
        settings[k] = nextVal;
        changed[k] = true;
        anyChanged = true;
      }
    }

    if (!anyChanged) return;
    if (changed.enabled && settings.enabled) resetCc(); // çeviriyi açmak CC kapalıyken de altyazıyı gösterir

    if (!settings.enabled) {
      if (changed.target) currentTarget = resolveTarget();
      if (changed.target || changed.engine || changed.geminiModel || glossaryChanged) needsProcess = true;
      applySettings();
    } else if (changed.target && resolveTarget() !== currentTarget) {
      onTargetChanged();
    } else if (changed.engine || changed.geminiModel || glossaryChanged) {
      if (state.events && state.sl) process();
      else applySettings();
      if (YTR.refreshUI) YTR.refreshUI();
    } else {
      applySettings();
    }
  }

  function setSetting(k, v) {
    updateSettings({ [k]: v });
    if (k === 'size' || k === 'bgOpacity') {
      if (pendingWrites[k]) clearTimeout(pendingWrites[k]);
      pendingWrites[k] = setTimeout(() => {
        delete pendingWrites[k];
        writeSync({ [k]: settings[k] });
      }, 300);
    } else {
      writeSync({ [k]: v });
    }
  }

  function checkInitialReady() {
    if (settingsLoaded || !syncLoaded || !localLoaded) return;
    settingsLoaded = true;
    applySettings();
    if (pendingTimedText) {
      const { url, body, meta } = pendingTimedText;
      pendingTimedText = null;
      onTimedText(url, body, meta);
    }
  }

  // Ayarlar (sync) ve channelLang (local) birlikte yüklenmeden çeviri başlamaz
  try {
    chrome.storage.sync.get({ ...DEFAULT_SETTINGS, glossary: null }, (s) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      if (s) {
        if ('glossary' in s) {
          try {
            glossaryVariant = (YTR.cache && YTR.cache.variantOf) ? YTR.cache.variantOf(s.glossary) : '';
          } catch (_) {}
          delete s.glossary;
        }
        settings = { ...settings, ...s };
      }
      syncLoaded = true;
      checkInitialReady();
    });
  } catch (_) {}

  try {
    chrome.storage.local.get({ lastEngine: '', lastError: '', channelLang: {} }, (s) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      if (s) {
        if (s.channelLang && typeof s.channelLang === 'object') channelLang = s.channelLang;
        if (YTR.setStatus) YTR.setStatus(s.lastEngine, s.lastError);
      }
      localLoaded = true;
      checkInitialReady();
    });
  } catch (_) {}

  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      try {
        if (area === 'local') {
          if (ch.channelLang) {
            channelLang = (ch.channelLang.newValue && typeof ch.channelLang.newValue === 'object') ? ch.channelLang.newValue : {};
          }
          if (ch.lastEngine || ch.lastError) {
            if (YTR.setStatus) YTR.setStatus(ch.lastEngine ? ch.lastEngine.newValue : null, ch.lastError ? ch.lastError.newValue : '');
          }
          return;
        }
        const patch = {};
        for (const k in ch) {
          if (Object.prototype.hasOwnProperty.call(pendingWrites, k)) continue;
          const nv = ch[k].newValue;
          if (k === 'glossary') {
            patch.glossary = nv;
          } else if (k in DEFAULT_SETTINGS) {
            patch[k] = nv === undefined ? DEFAULT_SETTINGS[k] : nv;
          } else {
            patch[k] = nv;
          }
        }
        updateSettings(patch);
      } catch (_) {}
    });
  } catch (_) {}

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ytr:getTarget') {
          sendResponse({ target: YTR.getTarget() });
          return;
        }
        if (msg.type === 'ytr:pickTarget') {
          if (typeof msg.target === 'string' && Array.isArray(YTR.LANGS) && YTR.LANGS.includes(msg.target)) {
            YTR.pickTarget(msg.target);
            sendResponse({ ok: true });
          } else {
            sendResponse({ ok: false });
          }
        }
      });
    }
  } catch (_) {}

  // ---- Altyazı adresi yakalama ----
  YTR.initUI(() => settings, setSetting);

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== TAG) return;
    if (e.data.type === 'timedtext') {
      const meta = e.data.meta || null;
      if (!settingsLoaded) { pendingTimedText = { url: e.data.url, body: e.data.body, meta }; return; }
      onTimedText(e.data.url, e.data.body, meta);
    } else if (e.data.type === 'ensureResult') {
      if (e.data.tracks === 0 && ensureTries >= 2 && !state.key && !state.skip) {
        if (YTR.setNote) YTR.setNote('noteNoCaptions');
      }
    }
  });

  function onTimedText(rawUrl, body, meta) {
    let u;
    try { u = new URL(rawUrl); } catch (_) { return; }
    const v = u.searchParams.get('v');
    const lang = u.searchParams.get('lang') || 'auto';
    const tlang = u.searchParams.get('tlang');
    if (!v) return;

    if (state.videoId !== v) {
      state.summary = null; state.terms = null;
      state.playerMeta = null;
      state.events = null; state.sl = null; state.skip = null; // eski videonun altyazısı kalmasın
      lastContentPlayheadMs = 0;
      state.videoId = v;
    }
    if (meta && typeof meta === 'object' && meta.videoId === v) {
      state.playerMeta = meta;
    }

    state.rawUrl = rawUrl;
    currentTarget = resolveTarget();
    const target = currentTarget;
    const targetBase = baseLang(target);
    const srcBase = baseLang(lang);
    const tlangBase = tlang ? baseLang(tlang) : null;

    // CC kapatılıp açılınca YouTube çift altyazı için kendi çevirisini de ister: bu videoda zaten
    // çalışıyorsak kenara çekilme (YouTube'unki gizli kalır)
    if (tlang && state.key && state.key.startsWith(v + '|')) return;

    // Kaynak dil veya YouTube'un kendi tlang çevirisi hedefe eşitse karışma
    if ((!tlang && srcBase === targetBase) || (tlang && (tlang === target || tlangBase === targetBase))) {
      stopEnsure();
      state.videoId = v; state.sl = lang;
      // Yalnızca gerçek kaynak altyazıyı önbelleğe al (tlang gövdesi zaten çevrilmiştir)
      if (body && !tlang) { try { state.events = JSON.parse(body).events; } catch (_) {} }
      resetFor(v, null);
      state.skip = v;
      if (YTR.setNote) YTR.setNote(tlang ? 'noteYtAuto' : 'noteSameLang');
      return;
    }

    u.searchParams.delete('tlang');
    u.searchParams.set('fmt', 'json3');
    const key = v + '|' + lang + '|' + (u.searchParams.get('kind') || '');
    if (key === state.key) return;
    stopEnsure();
    resetFor(v, key);
    load(u.toString(), lang, tlang ? null : body);
  }

  function resetFor(videoId, key) {
    resetCc();
    if (YTR.setNote) YTR.setNote(null);
    if (scheduler) { scheduler.stop(); scheduler = null; }
    if (waitCtrl) waitCtrl.reset();
    if (state.videoId !== videoId) {
      state.summary = null; state.terms = null;
      lastContentPlayheadMs = 0;
      if (!state.playerMeta || state.playerMeta.videoId !== videoId) state.playerMeta = null;
    }
    state.gen++; state.videoId = videoId; state.key = key; state.sentences = []; state.cues = []; state.idx = 0; state.progress = null;
    currentTarget = resolveTarget();
    if (YTR.setProgress) YTR.setProgress(null);
    if (YTR.onTranscriptUpdate) YTR.onTranscriptUpdate();
    if (YTR.refreshUI) YTR.refreshUI();
    deactivate(false);
  }

  function ensureJson3Url(rawUrl) {
    try {
      const u = new URL(rawUrl);
      u.searchParams.set('fmt', 'json3');
      return u.toString();
    } catch (_) {
      return rawUrl;
    }
  }

  async function load(url, sl, body) {
    const curGen = ++state.gen;
    const jsonUrl = ensureJson3Url(url);
    try {
      let json = null;
      if (body) {
        try {
          json = JSON.parse(body);
        } catch (_) {
          json = null;
        }
      }
      if (!json) {
        const r = await fetch(jsonUrl, { credentials: 'include' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const txt = await r.text();
        if (curGen !== state.gen) return;
        if (!txt) {
          log('altyazı boş döndü');
          state.key = null;
          return;
        }
        json = JSON.parse(txt);
      }
      if (curGen !== state.gen) return;
      if (!json || !Array.isArray(json.events)) {
        state.key = null;
        return;
      }
      state.events = json.events;
      state.sl = sl;
      process();
    } catch (err) {
      if (curGen === state.gen) state.key = null;
      log('altyazı yüklenemedi', err);
    }
  }

  async function fetchSummary(videoId, sentences, curGen, target) {
    if (state.summary && state.terms && state.terms.tl === target) return;
    if (!videoId || typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id || !chrome.storage) return;
    try {
      const [sy, lo] = await Promise.all([
        chrome.storage.sync.get({ engine: 'auto' }),
        chrome.storage.local.get({ keyStatus: {} }),
      ]);
      const wantsAI = YTR.cache && YTR.cache.wantsAI;
      if (!wantsAI || !wantsAI(String((sy && sy.engine) || 'auto').toLowerCase(), lo && lo.keyStatus)) return;
      if (curGen !== state.gen || state.videoId !== videoId) return;

      let timer;
      const req = chrome.runtime.sendMessage({
        type: 'summarize',
        videoId,
        meta: getVideoMeta(),
        sample: sentences.slice(0, 60).map((s) => s.text),
        tl: target,
      });
      const timeout = new Promise((ok) => { timer = setTimeout(() => ok(null), 30000); });
      const res = await Promise.race([req, timeout]).finally(() => clearTimeout(timer));
      if (curGen === state.gen && state.videoId === videoId && res && res.ok && res.summary) {
        state.summary = res.summary;
        state.terms = { tl: target, list: Array.isArray(res.terms) ? res.terms : [] };
      }
    } catch (_) {}
  }

  // Geçici hatada (kota, ağ) kullanıcıya bırakmadan dakikada bir yeniden dener
  let autoRetryTimer = 0;
  function scheduleAutoRetry() {
    if (autoRetryTimer) return;
    autoRetryTimer = setTimeout(() => {
      autoRetryTimer = 0;
      if (!scheduler) return;
      const p = scheduler.getProgress();
      if (!p.failed) return;
      if (settings.enabled && !ccOff && !document.hidden && !p.active) scheduler.retryFailed();
      else scheduleAutoRetry();
    }, 60000);
  }
  window.addEventListener('online', () => { if (scheduler && settings.enabled) scheduler.retryFailed(); });

  // Ham olaylardan cümle ve çeviri akışını başlatır
  function process(fresh = false) {
    const curGen = ++state.gen;
    needsProcess = false;
    if (scheduler) { scheduler.stop(); scheduler = null; }
    if (waitCtrl) waitCtrl.reset(true);
    if (!state.events || !state.sl || !settings.enabled) return;
    currentTarget = resolveTarget();
    const target = currentTarget;
    const targetBase = baseLang(target);
    const srcBase = baseLang(state.sl);

    // Kaynak dil tabanı hedef dil tabanına eşitse katmanı kapat
    if (srcBase === targetBase) {
      if (YTR.setNote) YTR.setNote('noteSameLang');
      deactivate(true);
      if (YTR.refreshUI) YTR.refreshUI();
      return;
    }

    if (YTR.setNote) YTR.setNote(null);
    const sentences = YTR.buildSentences(state.events, state.sl);
    state.sentences = sentences;
    rebuild();
    log(sentences.length, 'cümle,', state.cues.length, 'parça, dil:', state.sl, '->', target);
    activate();
    if (YTR.onTranscriptUpdate) YTR.onTranscriptUpdate();
    if (YTR.refreshUI) YTR.refreshUI();

    // Uzaktaki parçalar terim listesini (en çok 6 sn) bekler ki terimler baştan sona aynı olsun
    state.summaryReady = false;
    const ready = () => { if (curGen === state.gen) state.summaryReady = true; };
    fetchSummary(state.videoId, sentences, curGen, target).finally(ready);
    setTimeout(ready, 6000);

    if (YTR.createScheduler) {
      scheduler = YTR.createScheduler({
        sentences, sl: state.sl, target, gen: curGen,
        getGen: () => state.gen,
        getPlayheadMs,
        isReady: () => state.summaryReady,
        isPaused: () => !settings.enabled || ccOff,
        send: (YTR.withCache || ((f) => f))(async (lines, ctx) => {
          const meta = getVideoMeta();
          const before = (ctx && Array.isArray(ctx.before)) ? ctx.before : [];
          const after = (ctx && Array.isArray(ctx.after)) ? ctx.after : [];
          try {
            return await chrome.runtime.sendMessage({
              type: 'translate',
              lines,
              sl: state.sl,
              tl: target,
              meta,
              before,
              after,
              summary: state.summary,
              words: ctx && ctx.words,
              terms: state.terms && state.terms.tl === target ? state.terms.list : undefined,
            });
          } catch (err) {
            const msg = String(err && err.message ? err.message : err);
            // Eklenti yenilendi/güncellendi ve bu sayfadaki betik yetim kaldı: boşuna yeniden deneme
            if (!(chrome.runtime && chrome.runtime.id) || /context invalidated/i.test(msg)) {
              if (scheduler) { scheduler.stop(); scheduler = null; }
              if (YTR.setProgress) YTR.setProgress(null);
              if (YTR.setNote) YTR.setNote('noteReloadPage');
            }
            return { ok: false, error: msg };
          }
        }, () => ({ sl: state.sl, tl: target, variant: currentCacheVariant(), fresh })),
        onChunkDone: (chunk, res) => {
          // Yapay zekâ cümleleri yeniden kurduysa eskilerinin yerine geçer
          const at = chunk.out ? state.sentences.indexOf(chunk[0]) : -1;
          if (at >= 0) state.sentences = [...state.sentences.slice(0, at), ...chunk.out, ...state.sentences.slice(at + chunk.length)];
          if (res && res.engine && res.engine !== state.engine) { state.engine = res.engine; log('çeviri motoru:', res.engine); }
          rebuild();
          if (waitCtrl) waitCtrl.onChunkDone();
          if (YTR.onTranscriptUpdate) YTR.onTranscriptUpdate();
        },
        onProgress: (p) => {
          state.progress = p;
          if (YTR.setProgress) YTR.setProgress(p);
          if (p.failed) scheduleAutoRetry();
          if (!p.active && YTR.onTranscriptUpdate) YTR.onTranscriptUpdate(); // "Tümünü çevir" düğmesi hatada kilitli kalmasın
        },
      });
    }
  }

  function onTargetChanged() {
    currentTarget = resolveTarget();
    if (scheduler) { scheduler.stop(); scheduler = null; }
    if (waitCtrl) waitCtrl.reset(true);
    if (YTR.refreshUI) YTR.refreshUI();
    if (!settings.enabled) { needsProcess = true; return; }
    if (state.skip === state.videoId) state.skip = null;
    if (state.events && state.sl) process();
    else if (state.rawUrl) {
      let u = state.rawUrl;
      try {
        const parsed = new URL(u);
        parsed.searchParams.delete('tlang');
        parsed.searchParams.set('fmt', 'json3');
        u = parsed.toString();
      } catch (_) {}
      load(u, state.sl || 'auto', null);
    } else {
      startEnsure();
    }
  }

  // ---- Çeviri ve Zamanlama ----
  function rebuild() {
    const curTarget = currentTarget || settings.target;
    const isCjk = YTR.isCjk ? YTR.isCjk(curTarget) : /^(zh|ja|ko|th)/.test(curTarget);
    state.cues = YTR.toCues(state.sentences, isCjk ? 30 : 70);
    state.idx = 0;
  }

  function overlay() {
    const player = document.getElementById('movie_player');
    if (!player) return null;
    let el = document.getElementById('ytr-overlay');
    if (!el) {
      el = document.createElement('div'); el.id = 'ytr-overlay';
      dragCtrl = YTR.drag.attach(el, {
        onStart: () => learner.close(),
        onDrop: (pos) => setSetting('posY', pos),
        // Altyazıya tıklamak, videoya tıklamak gibi oynatır/durdurur
        onClick: (e) => {
          if (e.target.closest('.ytr-word')) return;
          const v = getVideo();
          if (!v) return;
          if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
        },
      });
    }
    const curTarget = currentTarget || settings.target;
    const rtl = YTR.isRtl ? YTR.isRtl(curTarget) : /^(ar|he|fa|ur)/.test(curTarget);
    el.dir = rtl ? 'rtl' : 'ltr';
    if (el.parentElement !== player) player.appendChild(el);
    return el;
  }

  function activate() {
    if (!settings.enabled || !state.cues.length) return;
    document.documentElement.classList.add('ytr-active');
    if (!state.raf) state.raf = requestAnimationFrame(tick);
  }

  function deactivate(resumePlayback = true) {
    document.documentElement.classList.remove('ytr-active');
    cancelAnimationFrame(state.raf); state.raf = 0;
    if (!settings.enabled) stopEnsure();
    if (waitCtrl) waitCtrl.reset(resumePlayback);
    learner.close(resumePlayback);
    const el = document.getElementById('ytr-overlay');
    if (el) el.replaceChildren();
    lastShown = null;
  }

  function tick() {
    state.raf = requestAnimationFrame(tick);
    const video = document.querySelector('#movie_player video');
    const el = overlay();
    if (!video || !el) return;

    if (isAdShowing()) {
      learner.close(!isAdShowing()); // açık kelime balonu asılı kalmasın
      if (el.childNodes.length) el.replaceChildren();
      lastShown = null;
      lastCc = null; // reklam sırasındaki düğme değişimi kullanıcıdan değildir
      return;
    }
    trackCc();
    if (ccOff) {
      learner.close(!isAdShowing()); // açık kelime balonu asılı kalmasın
      if (el.childNodes.length) el.replaceChildren();
      lastShown = null;
      return;
    }

    const curTarget = currentTarget || settings.target;
    const rtl = YTR.isRtl ? YTR.isRtl(curTarget) : /^(ar|he|fa|ur)/.test(curTarget);
    const targetDir = rtl ? 'rtl' : 'ltr';
    if (el.dir !== targetDir) el.dir = targetDir;

    const app = YTR.normalizeAppearance ? YTR.normalizeAppearance(settings) : { size: settings.size || 100, bgAlpha: 0.78, colorCss: '#ffffff', origPosition: 'below' };
    const fs = Math.max(13, Math.round(el.parentElement.clientWidth * 0.023 * (app.size / 100)));
    if (el.dataset.fs !== String(fs)) { el.dataset.fs = fs; el.style.fontSize = fs + 'px'; }
    el.style.setProperty('--ytr-bg-alpha', String(app.bgAlpha));
    el.style.setProperty('--ytr-color', app.colorCss);
    if (dragCtrl && dragCtrl.isDragging()) return; // sürüklerken satır değişmesin
    el.style.setProperty('--ytr-pos', YTR.drag.normalizePosY(settings.posY) + '%');
    const t = video.currentTime * 1000;
    lastContentPlayheadMs = t;
    const cues = state.cues;
    if (state.idx >= cues.length || (cues[state.idx] && cues[state.idx].s > t)) state.idx = 0; // geri sarıldı
    while (state.idx + 1 < cues.length && cues[state.idx + 1].s <= t) state.idx++;
    let cue = cues[state.idx];
    if (cue && !(cue.s <= t && t < cue.e)) cue = null;

    const waitStatus = waitCtrl && waitCtrl.check(cue);
    if (waitStatus && waitStatus.waiting) {
      const sig = 'waiting|' + (cue ? cue.s : 0) + '|' + app.size + '|' + app.bgAlpha + '|' + app.colorCss;
      if (sig === lastShown) return;
      lastShown = sig;
      learner.close(false);
      el.replaceChildren();
      const line = document.createElement('div');
      line.className = 'ytr-line ytr-pending';
      line.textContent = YTR.t ? YTR.t('waitingText') : 'Çevriliyor…';
      el.appendChild(line);
      return;
    }

    const sig = cue ? `${cue.s}|${cue.tr || ''}|${settings.showOriginal}|${settings.learnMode}|${app.size}|${app.bgAlpha}|${app.colorCss}|${app.origPosition}|${curTarget}` : null;
    if (sig === lastShown) return;
    // Kelime balonu açıkken aynı parçayı yeniden çizme (arka planda çeviri gelse de balon kapanmasın)
    if (learner.isOpen() && cue && cue.s === shownCueStart && settings.learnMode) return;
    lastShown = sig;
    learner.close();
    shownCueStart = cue ? cue.s : null;
    el.replaceChildren();
    if (!cue) return;
    const setOriginal = (node) => {
      if (!settings.learnMode) { node.textContent = cue.t; return; }
      node.classList.add('ytr-learn');
      node.dir = YTR.isRtl(state.sl) ? 'rtl' : 'ltr';
      learner.fill(node, cue.t, state.sl, state.sl + '>' + curTarget);
    };
    const line = document.createElement('div');
    line.className = 'ytr-line' + (cue.tr ? '' : ' ytr-pending');
    if (cue.tr) line.textContent = cue.tr; else setOriginal(line);
    if ((settings.showOriginal || settings.learnMode) && cue.tr) {
      const o = document.createElement('div');
      o.className = 'ytr-line ytr-orig';
      setOriginal(o);
      if (app.origPosition === 'above') el.append(o, line);
      else el.append(line, o);
    } else {
      el.appendChild(line);
    }
  }

  // Dil öğrenme modu kısayolları (A/S/D); YouTube'dan önce yakalanır
  window.addEventListener('keydown', (e) => {
    if (!settings.learnMode || !settings.enabled || ccOff || !state.raf || location.pathname !== '/watch' || isAdShowing()) return;
    const delta = YTR.learn.keyDelta(e);
    const v = delta === null ? null : getVideo();
    if (!v) return;
    const ms = YTR.learn.seekTarget(state.sentences, v.currentTime * 1000, delta);
    if (ms === null) return;
    e.preventDefault(); e.stopImmediatePropagation();
    learner.close(false);
    v.currentTime = ms / 1000 + 0.01;
    if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
  }, true);

  // ---- Video değişimi (YouTube SPA) ve altyazıyı açtırma ----
  function onNavigate() {
    const v = new URLSearchParams(location.search).get('v');
    if (v && v === state.videoId && state.key) return;
    if (v !== state.videoId) {
      stopEnsure();
      state.events = null; state.sl = null; state.rawUrl = null; state.skip = null; state.summary = null; state.terms = null; state.playerMeta = null;
      resetFor(v, null);
    }
    startEnsure();
  }
  document.addEventListener('yt-navigate-finish', onNavigate);
  if (document.readyState !== 'loading') onNavigate();
  else document.addEventListener('DOMContentLoaded', onNavigate);
})();
