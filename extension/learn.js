// Dil öğrenme modu: orijinal satırda tıklanabilir kelimeler, anlam balonu, cümleler arası gezinme.
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});
  const KEYS = { KeyA: -1, KeyS: 0, KeyD: 1 }; // önceki, tekrar, sonraki
  const MAX_CACHE = 300;

  // Metni { t, word } parçalarına ayırır; parçalar birleşince metnin aynısı çıkar
  function tokenize(text, lang) {
    const s = String(text || '');
    if (!s) return [];
    try {
      const seg = new Intl.Segmenter(lang && lang !== 'auto' ? lang : undefined, { granularity: 'word' });
      return Array.from(seg.segment(s), (x) => ({ t: x.segment, word: Boolean(x.isWordLike) }));
    } catch (_) {
      return (s.match(/[\p{L}\p{N}'’-]+|[^\p{L}\p{N}'’-]+/gu) || []).map((t) => ({ t, word: /[\p{L}\p{N}]/u.test(t) }));
    }
  }

  // delta: -1 önceki, 0 geçerli, 1 sonraki cümlenin başlangıcı (ms); yoksa null
  function seekTarget(sentences, ms, delta) {
    const list = sentences || [];
    if (!list.length) return null;
    let cur = -1;
    while (cur + 1 < list.length && list[cur + 1].s <= ms) cur++;
    const i = cur + delta;
    if (i >= list.length) return null;
    return list[Math.max(0, i)].s;
  }

  // Değiştirici tuşsuz A/S/D; yazı alanında yazarken null
  function keyDelta(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !(e.code in KEYS)) return null;
    const n = e.target;
    if (n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName || ''))) return null;
    return KEYS[e.code];
  }

  // lookup(word, sentence) -> Promise<string>; boş metin "bulunamadı" demektir
  function create({ getVideo, lookup }) {
    const cache = new Map();
    let tip = null, activeWord = null, pausedByUs = false, seq = 0;

    function close(resume = true) {
      seq++;
      if (activeWord) activeWord.classList.remove('ytr-word-on');
      activeWord = null;
      if (tip) tip.remove();
      const v = getVideo();
      if (pausedByUs && resume && v && v.paused) {
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      }
      pausedByUs = false;
    }

    function place(wordEl, player) {
      const w = wordEl.getBoundingClientRect(), p = player.getBoundingClientRect(), t = tip.getBoundingClientRect();
      const left = Math.max(8, Math.min(w.left - p.left + w.width / 2 - t.width / 2, p.width - t.width - 8));
      // Çeviriyi kapatmasın diye tüm altyazının üstüne konur
      const box = (wordEl.closest('#ytr-overlay') || wordEl).getBoundingClientRect();
      const above = box.top - p.top - t.height - 8;
      tip.style.left = left + 'px';
      tip.style.top = (above >= 8 ? above : box.bottom - p.top + 8) + 'px';
    }

    async function open(wordEl, sentence, key) {
      const again = activeWord === wordEl;
      const keepPaused = pausedByUs && !again;
      close(again);
      if (again) return; // aynı kelimeye ikinci tık kapatır
      const player = document.getElementById('movie_player');
      if (!player) return;
      const v = getVideo();
      pausedByUs = keepPaused;
      if (v && !v.paused) { pausedByUs = true; v.pause(); }
      activeWord = wordEl;
      wordEl.classList.add('ytr-word-on');
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'ytr-word-tip';
        tip.setAttribute('role', 'status');
      }
      const word = wordEl.textContent;
      const my = ++seq;
      const id = key + '|' + word.toLowerCase() + '|' + sentence;
      tip.textContent = cache.get(id) || '…';
      player.appendChild(tip);
      place(wordEl, player);
      if (cache.has(id)) return;
      let res = '';
      try { res = await lookup(word, sentence); } catch (_) {}
      if (res) {
        cache.set(id, res);
        if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      }
      if (my !== seq) return;
      tip.textContent = res || ns.t('lookupFailed');
      place(wordEl, player);
    }

    // Satırı kelime kelime doldurur; key: dil çifti (önbellek anahtarı)
    function fill(lineEl, text, lang, key) {
      for (const tok of tokenize(text, lang)) {
        if (!tok.word) { lineEl.append(tok.t); continue; }
        const w = document.createElement('span');
        w.className = 'ytr-word';
        w.textContent = tok.t;
        w.addEventListener('click', () => open(w, text, key));
        lineEl.appendChild(w);
      }
    }

    document.addEventListener('pointerdown', (e) => {
      if (!activeWord || (tip && tip.contains(e.target))) return;
      if (e.target.closest && e.target.closest('.ytr-word')) return;
      close();
    }, true);

    return { fill, close, isOpen: () => Boolean(activeWord) };
  }

  ns.learn = { tokenize, seekTarget, keyDelta, create };
  if (typeof module !== 'undefined') module.exports = ns.learn;
})();
