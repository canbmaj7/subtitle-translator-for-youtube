// Ayar paneli alt sayfaları ve saf durum/hata yardımcıları.
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});

  const ISSUE_KEYS = {
    nokey: 'issueNokey', invalid: 'issueInvalid', quota: 'issueQuota', network: 'issueNetwork',
    timeout: 'issueTimeout', server: 'issueServer', mismatch: 'issueMismatch', permission: 'issuePermission', unknown: 'issueUnknown',
  };
  const BADGE_KEYS = {
    valid: 'keyStatusValid', invalid: 'keyStatusInvalid', quota: 'keyStatusQuota',
    network: 'keyStatusNetwork', permission: 'keyStatusPermission', unchecked: 'keyStatusUnchecked',
  };
  const ENGINE_LABEL_KEYS = {
    auto: 'engineAuto', google: 'engineGoogle', gemini: 'engineGemini', groq: 'engineGroq', custom: 'engineCustom',
  };

  const ENGINE_DESC_KEYS = { auto: 'engineAutoDesc', google: 'engineGoogleDesc', gemini: 'engineAiDesc', groq: 'engineAiDesc' };

  // Dil adı (yerel ve kendi dilinde) ya da koduyla arama; aksan ve büyük/küçük harf fark etmez
  function matchLangs(codes, labelOf, query) {
    const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').trim();
    const q = fold(query);
    return q ? codes.filter((c) => fold(labelOf(c)).includes(q) || fold(c) === q) : codes.slice();
  }

  function openSettings() {
    try { chrome.runtime.sendMessage({ type: 'openSettings' }, () => void chrome.runtime.lastError); } catch (_) {}
  }

  function issueMessageKey(code) {
    return ISSUE_KEYS[String(code || '').toLowerCase()] || 'issueUnknown';
  }

  function keyBadgeInfo(keyStatus, provider) {
    const p = String(provider || '').toLowerCase();
    const entry = keyStatus && typeof keyStatus === 'object' ? keyStatus[p] : null;
    const state = entry && typeof entry.state === 'string' ? entry.state.toLowerCase() : '';
    if (state && BADGE_KEYS[state]) return { hasKey: true, state, msgKey: BADGE_KEYS[state] };
    return { hasKey: false, state: 'missing', msgKey: 'keyStatusMissing' };
  }

  function findRelevantIssue(enginePref, lastIssues) {
    if (!Array.isArray(lastIssues) || !lastIssues.length) return null;
    const pref = String(enginePref || 'auto').toLowerCase();
    const match = pref === 'auto'
      ? lastIssues.find((i) => i && i.code)
      : lastIssues.find((i) => i && i.code && (!i.engine || String(i.engine).toLowerCase() === pref));
    return match ? { engine: match.engine || '', code: match.code, msgKey: issueMessageKey(match.code) } : null;
  }

  function engineLabelKey(enginePref) {
    return ENGINE_LABEL_KEYS[String(enginePref || 'auto').toLowerCase()] || 'engineAuto';
  }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null && text !== '') e.textContent = text;
    return e;
  };

  const SVGNS = 'http://www.w3.org/2000/svg';
  function makeChevronRight() {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '12'); svg.setAttribute('height', '12');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ytr-row-arrow-svg');
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', 'M6 3.5 L10.5 8 L6 12.5'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function makeSwitch() {
    const wrap = el('span', 'ytr-switch'); wrap.setAttribute('aria-hidden', 'true');
    const input = el('input'); input.type = 'checkbox'; input.tabIndex = -1;
    wrap.append(input, el('span', 'ytr-switch-slider'));
    return { wrap, input };
  }

  function makeCheckboxRow(labelText, descText, onToggle) {
    const r = el('div', 'ytr-row ytr-menuitem');
    r.setAttribute('role', 'menuitemcheckbox'); r.setAttribute('aria-checked', 'false'); r.tabIndex = 0;
    const sw = makeSwitch();
    if (descText) {
      const w = el('div', 'ytr-row-text');
      w.append(el('span', 'ytr-row-label', labelText), el('span', 'ytr-row-sub', descText));
      r.append(w, sw.wrap);
    } else {
      r.append(el('span', 'ytr-row-label', labelText), sw.wrap);
    }
    r.addEventListener('click', (e) => { e.stopPropagation(); onToggle(!sw.input.checked); });
    const setChecked = (val) => { sw.input.checked = !!val; r.setAttribute('aria-checked', String(!!val)); };
    return { row: r, input: sw.input, setChecked };
  }

  function makeNavRow(labelText, pageId, onOpen) {
    const r = el('div', 'ytr-row ytr-menuitem');
    r.setAttribute('role', 'menuitem'); r.setAttribute('aria-haspopup', 'true'); r.dataset.subpage = pageId; r.tabIndex = 0;
    const right = el('span', 'ytr-row-right');
    const val = el('span', 'ytr-row-value');
    const arr = el('span', 'ytr-row-arrow'); arr.appendChild(makeChevronRight());
    right.append(val, arr);
    r.append(el('span', 'ytr-row-label', labelText), right);
    r.addEventListener('click', (e) => { e.stopPropagation(); onOpen(pageId); });
    return { row: r, val };
  }

  function makeBackHeader(titleText, onBack) {
    const r = el('div', 'ytr-row ytr-menuitem ytr-back-row');
    r.setAttribute('role', 'menuitem'); r.tabIndex = 0;
    r.setAttribute('aria-label', ns.t('btnBack') + ': ' + titleText);
    const arr = el('span', 'ytr-back-arrow'); arr.appendChild(makeChevronRight());
    r.append(arr, el('span', 'ytr-subpage-title', titleText));
    r.addEventListener('click', (e) => { e.stopPropagation(); onBack(); });
    return r;
  }

  // Yan yana seçenekler (Gemini kalitesi, orijinal satırın yeri)
  function makeSegment(labelText, options, onPick) {
    const row = el('div', 'ytr-quality-row');
    row.append(el('span', 'ytr-row-label', labelText));
    const group = el('div', 'ytr-quality-group');
    group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', labelText);
    const btns = {};
    for (const [id, text] of options) {
      const b = el('button', 'ytr-quality-btn', text);
      b.type = 'button'; b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', 'false');
      b.addEventListener('click', (e) => { e.stopPropagation(); onPick(id); });
      group.appendChild(b);
      btns[id] = b;
    }
    row.appendChild(group);
    const setValue = (val) => {
      for (const [id, b] of Object.entries(btns)) {
        b.classList.toggle('ytr-selected', id === val); b.setAttribute('aria-checked', String(id === val));
      }
    };
    return { row, setValue };
  }

  function build(ctx) {
    const { getSettings, setSetting, getLocalState, showPage, getTargetName, refs } = ctx;
    const pages = {};

    // Ana Sayfa: başlıktaki anahtar çeviriyi açar/kapatır, altındaki tek satır durumu anlatır
    const pMain = el('div', 'ytr-page');
    const chkEnabled = makeCheckboxRow(ns.t('panelTitle'), null, (v) => setSetting('enabled', v));
    chkEnabled.row.classList.add('ytr-header');
    chkEnabled.row.setAttribute('aria-label', ns.t('rowTranslation'));

    const statusBox = el('div', 'ytr-status-box');
    const statusRow = el('div', 'ytr-status-row');
    const dot = el('span', 'ytr-dot');
    const status = el('span', 'ytr-status', ns.t('chipIdle'));
    const engineName = el('span', 'ytr-status-engine');
    const retryBtn = el('button', 'ytr-retry-btn', ns.t('btnRetry'));
    retryBtn.type = 'button'; retryBtn.hidden = true;
    retryBtn.setAttribute('role', 'menuitem');
    retryBtn.addEventListener('click', (e) => { e.stopPropagation(); if (ns.retryFailed) ns.retryFailed(); });
    statusRow.append(dot, status, engineName, retryBtn);
    const progBar = el('div', 'ytr-progress-bar'); progBar.hidden = true;
    const progFill = el('div', 'ytr-progress-fill');
    progBar.append(progFill);
    const note = el('div', 'ytr-note'); note.hidden = true;
    statusBox.append(statusRow, progBar, note);

    const chkOrig = makeCheckboxRow(ns.t('rowShowOriginal'), null, (v) => setSetting('showOriginal', v));
    // Satır sırası: yalnızca orijinal metin görünürken
    const origPos = makeSegment(ns.t('rowOrigPosition'), [['above', ns.t('origPosAbove')], ['below', ns.t('origPosBelow')]], (id) => setSetting('origPosition', id));
    const chkLearn = makeCheckboxRow(ns.t('rowLearnMode'), ns.t('descLearnMode'), (v) => setSetting('learnMode', v));
    const navLang = makeNavRow(ns.t('rowTargetLang'), 'lang', showPage);
    const navEng = makeNavRow(ns.t('navEngine'), 'engine', showPage);
    const navTrans = makeNavRow(ns.t('navTranscript'), 'transcript', showPage);
    const navApp = makeNavRow(ns.t('navAppearance'), 'appearance', showPage);

    // Tek satırlık alt bilgi: sürüm, kısayol ve GitHub bağlantısı
    const footer = el('div', 'ytr-footer');
    const footerMeta = el('span', 'ytr-footer-meta');
    let ver = '';
    try { if (typeof chrome !== 'undefined' && chrome && chrome.runtime && chrome.runtime.getManifest) ver = chrome.runtime.getManifest().version || ''; } catch (_) {}
    const verEl = el('span', 'ytr-footer-ver', ver ? 'v' + ver : '');
    verEl.hidden = !ver;
    const kbdEl = el('span', 'ytr-footer-kbd', 'Alt+Shift+T');
    kbdEl.title = ns.t('shortcutNote');
    footerMeta.append(verEl, kbdEl);
    const repoLink = el('a', 'ytr-footer-link', ns.t('rowRepoPrivacy') + ' ↗');
    repoLink.setAttribute('role', 'menuitem'); repoLink.tabIndex = 0;
    repoLink.href = 'https://github.com/canbmaj7/subtitle-translator-for-youtube';
    repoLink.target = '_blank'; repoLink.rel = 'noopener noreferrer';
    repoLink.title = ns.t('rowRepoPrivacy');
    footer.append(footerMeta, repoLink);

    pMain.append(
      chkEnabled.row, statusBox,
      navLang.row, chkOrig.row, origPos.row, chkLearn.row, el('div', 'ytr-sep'),
      navTrans.row, navApp.row, navEng.row, footer
    );
    pages.main = pMain;

    // Dil Sayfası: arama + tek liste
    const pLang = el('div', 'ytr-page ytr-list-page'); pLang.hidden = true;
    const langSearch = el('input', 'ytr-search-input');
    langSearch.type = 'search'; langSearch.autocomplete = 'off'; langSearch.spellcheck = false;
    langSearch.placeholder = ns.t('searchLanguage'); langSearch.setAttribute('aria-label', ns.t('searchLanguage'));
    langSearch.addEventListener('keydown', (e) => { if (e.key !== 'Escape' && e.key !== 'ArrowDown') e.stopPropagation(); });
    const langSearchWrap = el('div', 'ytr-trans-search-wrap'); langSearchWrap.append(langSearch);
    const langList = el('div', 'ytr-lang-list');
    const langEmpty = el('div', 'ytr-placeholder', ns.t('langNoMatch')); langEmpty.hidden = true;
    const langItems = {};
    const labelOf = (code) => (ns.langLabel ? ns.langLabel(code) : code);
    const filterLangs = () => {
      const hits = matchLangs(Object.keys(langItems), labelOf, langSearch.value);
      for (const [code, item] of Object.entries(langItems)) item.hidden = !hits.includes(code);
      langEmpty.hidden = hits.length > 0;
    };
    langSearch.addEventListener('input', filterLangs);
    for (const code of (ns.LANGS || ['tr', 'en'])) {
      const item = el('div', 'ytr-row ytr-menuitem ytr-radio-row');
      item.setAttribute('role', 'menuitemradio'); item.setAttribute('aria-checked', 'false'); item.tabIndex = 0;
      item.append(el('span', 'ytr-radio-check', '✓'), el('span', 'ytr-row-label', labelOf(code)));
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (ns.pickTarget) {
          const res = ns.pickTarget(code);
          if (ns.refreshUI) ns.refreshUI();
          if (res && typeof res.then === 'function') res.then(() => { if (ns.refreshUI) ns.refreshUI(); }, () => {});
        } else {
          setSetting('target', code);
        }
      });
      langList.appendChild(item);
      langItems[code] = item;
    }
    langList.appendChild(langEmpty);
    pLang.append(makeBackHeader(ns.t('rowTargetLang'), () => showPage('main')), langSearchWrap, langList);
    pages.lang = pLang;

    // Çeviri Motoru Sayfası
    const pEng = el('div', 'ytr-page'); pEng.hidden = true;
    const engItems = {}, engBadges = {};
    const issueBox = el('div', 'ytr-issue-box'); issueBox.hidden = true;

    for (const code of ['auto', 'google', 'gemini', 'groq', 'custom']) {
      const item = el('div', 'ytr-row ytr-menuitem ytr-radio-row');
      item.setAttribute('role', 'menuitemradio'); item.setAttribute('aria-checked', 'false'); item.tabIndex = 0;
      const text = el('span', 'ytr-row-text');
      text.append(el('span', 'ytr-row-label', ns.t(engineLabelKey(code))));
      if (ENGINE_DESC_KEYS[code]) text.append(el('span', 'ytr-row-sub', ns.t(ENGINE_DESC_KEYS[code])));
      item.append(el('span', 'ytr-radio-check', '✓'), text);
      if (code === 'gemini' || code === 'groq' || code === 'custom') {
        const badge = el('span', 'ytr-key-badge');
        badge.addEventListener('click', (e) => {
          if (keyBadgeInfo(getLocalState().keyStatus, code).hasKey) return;
          e.stopPropagation();
          openSettings();
        });
        item.appendChild(badge);
        engBadges[code] = badge;
      }
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        setSetting('engine', code);
      });
      engItems[code] = item;
    }

    // Gemini Kalite Seçimi
    const quality = makeSegment(ns.t('labelGeminiQuality'), [['fast', ns.t('qualityFast')], ['balanced', ns.t('qualityBalanced')], ['quality', ns.t('qualityBest')]], (tier) => setSetting('geminiModel', tier));
    const geminiQualityRow = quality.row; geminiQualityRow.hidden = true;
    const chkWait = makeCheckboxRow(ns.t('rowWaitForTranslation'), ns.t('descWaitForTranslation'), (v) => setSetting('waitForTranslation', v));

    // Anahtarlar tarayıcı sekmesinde açılan ayarlarda girilir
    const keysBtn = el('button', 'ytr-action-btn ytr-wide-btn', ns.t('btnManageKeys'));
    keysBtn.type = 'button'; keysBtn.setAttribute('role', 'menuitem');
    keysBtn.addEventListener('click', (e) => { e.stopPropagation(); openSettings(); });

    pEng.append(
      makeBackHeader(ns.t('navEngine'), () => showPage('main')),
      engItems.auto, engItems.google, engItems.gemini, engItems.groq, engItems.custom,
      geminiQualityRow, issueBox, keysBtn, el('div', 'ytr-sep'), chkWait.row
    );
    pages.engine = pEng;

    // Transkript ve Görünüm alt sayfaları
    const subCtx = { ...ctx, makeBackHeader, makeSegment };
    const transSub = ns.pages && ns.pages.transcript ? ns.pages.transcript.build(subCtx) : { page: el('div', 'ytr-page') };
    const appSub = ns.pages && ns.pages.appearance ? ns.pages.appearance.build(subCtx) : { page: el('div', 'ytr-page') };
    pages.transcript = transSub.page;
    pages.appearance = appSub.page;

    Object.assign(refs, {
      status, dot, engineName, note, progBar, progFill, retryBtn,
    });

    function refreshPages(target, enginePref) {
      const s = getSettings(), loc = getLocalState();
      chkEnabled.setChecked(!!s.enabled); chkOrig.setChecked(!!s.showOriginal); chkWait.setChecked(!!s.waitForTranslation); chkLearn.setChecked(!!s.learnMode);
      origPos.row.hidden = !(s.showOriginal || s.learnMode); origPos.setValue(s.origPosition === 'above' ? 'above' : 'below');
      navLang.val.textContent = getTargetName(target); navEng.val.textContent = ns.t(engineLabelKey(enginePref));
      const trData = (ns.getTranscript && ns.getTranscript()) || {};
      const trCount = Array.isArray(trData.sentences) ? trData.sentences.length : 0;
      navTrans.val.textContent = trCount > 0 ? String(trCount) : '';
      const app = ns.normalizeAppearance ? ns.normalizeAppearance(s) : { size: s.size || 100 };
      navApp.val.textContent = app.size + '%';
      if (transSub.refresh) transSub.refresh();
      if (appSub.refresh) appSub.refresh();

      for (const [code, item] of Object.entries(langItems)) {
        const active = code === target;
        item.classList.toggle('ytr-selected', active); item.setAttribute('aria-checked', String(active));
      }
      for (const [code, item] of Object.entries(engItems)) {
        const active = code === enginePref;
        item.classList.toggle('ytr-selected', active); item.setAttribute('aria-checked', String(active));
        if (code === 'gemini' || code === 'groq' || code === 'custom') {
          const info = keyBadgeInfo(loc.keyStatus, code);
          item.classList.toggle('ytr-item-dim', !info.hasKey);
          engBadges[code].className = 'ytr-key-badge ytr-key-' + info.state;
          engBadges[code].textContent = ns.t(info.msgKey);
        }
      }
      geminiQualityRow.hidden = (enginePref !== 'gemini');
      quality.setValue(s.geminiModel || 'fast');

      const issue = findRelevantIssue(enginePref, loc.lastIssues);
      issueBox.hidden = !issue;
      issueBox.textContent = issue ? (issue.engine ? issue.engine + ': ' : '') + ns.t(issue.msgKey) : '';
    }

    function onPageActive(pageId, isOpen) {
      if (isOpen && pageId === 'lang') {
        langSearch.value = ''; filterLangs();
        const sel = Object.values(langItems).find((i) => i.classList.contains('ytr-selected'));
        if (sel) ns.scrollInList(langList, sel, true);
      }
      if (transSub.setActive) transSub.setActive(Boolean(isOpen && pageId === 'transcript'));
    }

    return { pages, refreshPages, onPageActive };
  }

  ns.issueMessageKey = issueMessageKey;
  ns.keyBadgeInfo = keyBadgeInfo;
  ns.findRelevantIssue = findRelevantIssue;
  ns.engineLabelKey = engineLabelKey;
  ns.pages = Object.assign(ns.pages || {}, { build, issueMessageKey, keyBadgeInfo, findRelevantIssue, engineLabelKey, matchLangs });
  if (typeof module !== 'undefined') module.exports = ns.pages;
})();
