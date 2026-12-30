// Çeviri zamanlayıcısı: Cümleleri pencereli olarak 3 paralel worker ile çevirir.
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});

  const BEHIND_MS = 60 * 1000; // Oynatma konumunun 60 sn gerisi
  const LOOKAHEAD_MS = 10 * 60 * 1000; // 10 dakika ilerisi
  const RETRY_DELAYS = [3000, 10000, 30000];
  const MAX_FAILS = 3;
  const WORKER_COUNT = 3;
  const POLL_INTERVAL_MS = 1500;
  const NEAR_MS = 30 * 1000; // terim listesi beklenirken yalnızca bu kadar yakındaki parçalar çevrilir

  ns.createScheduler = ({
    sentences = [],
    sl,
    target,
    gen,
    getGen,
    getPlayheadMs,
    isPaused,
    send,
    onChunkDone,
    onProgress,
    isReady,
  }) => {
    // 1) Chunk'lara böl: en fazla 25 cümle ve 2500 karakter
    const chunks = [];
    let cur = [], len = 0, startIdx = 0;
    // Parça sınırı: son cümleler arasında noktalamadan ya da en uzun duraklamadan sonra
    const cutPoint = (list) => {
      let best = list.length, bestScore = -1;
      for (let k = list.length; k > 0 && k >= list.length * 0.7; k--) {
        const a = list[k - 1], b = k < list.length ? list[k] : sentences[startIdx + k];
        const lastTok = a.toks && a.toks[a.toks.length - 1];
        const score = /[.!?…。！？]["'”’)\]]*$/.test(a.text || '') ? Infinity : Math.max(0, (b ? b.s : 0) - (lastTok ? lastTok.e : a.e));
        if (score > bestScore) { bestScore = score; best = k; }
      }
      return best;
    };
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      const textLen = (s.text || '').length;
      if (cur.length >= 25 || (cur.length > 0 && len + textLen > 2500)) {
        const rest = cur.splice(cutPoint(cur));
        cur.startIdx = startIdx;
        cur.endIdx = startIdx + cur.length - 1;
        chunks.push(cur);
        startIdx += cur.length;
        cur = rest;
        len = rest.reduce((a, x) => a + (x.text || '').length + 1, 0);
      }
      cur.push(s);
      len += textLen + 1;
    }
    if (cur.length) {
      cur.startIdx = startIdx;
      cur.endIdx = sentences.length - 1;
      chunks.push(cur);
    }

    chunks.forEach((c) => {
      c.s = c[0].s;
      c.e = c[c.length - 1].e;
      c.done = false;
      c.inFlight = false;
      c.fails = 0;
      c.retryAt = 0;
      c.failed = false;
      const bStart = Math.max(0, c.startIdx - 4);
      const beforeSlice = sentences.slice(bStart, c.startIdx);
      const afterSlice = sentences.slice(c.endIdx + 1, c.endIdx + 3);
      c.ctx = {
        before: beforeSlice.map((s) => (s && s.text != null ? String(s.text) : '')),
        after: afterSlice.map((s) => (s && s.text != null ? String(s.text) : '')),
      };
      // Kelime zamanı varsa yapay zekâ cümleleri kendisi kurabilir
      const words = c.flatMap((s) => (s.toks || []).map((k) => k.t));
      if (words.length > c.length) c.ctx.words = words;
    });

    // Dikişler: iki parçanın sınırında kesilen cümle, iki taraf da bitince bütün olarak yeniden çevrilir.
    // İlerleme sayısına girmez; başarısız olursa eldeki iki yarım çeviri kalır.
    const seams = [];
    const addSeam = (i) => {
      const a = chunks[i], b = chunks[i + 1];
      if (!a || !b || a.seamed || !a.out || !b.out) return;
      const left = a.out[a.out.length - 1], right = b.out[0];
      const lastPart = left.parts && left.parts[left.parts.length - 1];
      if (!lastPart || lastPart.end !== false) return;
      // Tek cümlelik ara parçanın cümlesi iki dikişe birden girmesin
      if ((a.out.length < 2 && i > 0) || (b.out.length < 2 && i + 1 < chunks.length - 1)) return;
      a.seamed = true;
      const seam = [left, right];
      Object.assign(seam, {
        isSeam: true, s: left.s, e: right.e, done: false, inFlight: false, failed: false, fails: 0, retryAt: 0,
        ctx: {
          before: a.out.slice(-5, -1).map((x) => x.text),
          after: b.out.slice(1, 3).map((x) => x.text),
          words: seam.flatMap((x) => x.toks.map((k) => k.t)),
        },
      });
      seams.push(seam);
    };

    let stopped = false;
    let allMode = false;
    let runningWorkers = 0;
    const sleepers = new Set();

    const isStale = () => stopped || (getGen && getGen() !== gen);

    // İlerleme durumunu hesapla
    const computeProgress = () => {
      const total = chunks.length;
      const done = chunks.filter((c) => c.done).length;
      const failed = chunks.filter((c) => c.failed).length;
      const inFlight = chunks.some((c) => c.inFlight);

      let hasPending;
      if (allMode) {
        hasPending = chunks.some((c) => !c.done && !c.failed);
      } else {
        const t = getPlayheadMs ? getPlayheadMs() : 0;
        const wStart = t - BEHIND_MS;
        const wEnd = t + LOOKAHEAD_MS;
        hasPending = chunks.some(
          (c) => !c.done && !c.failed && c.e >= wStart && c.s <= wEnd
        );
      }
      const active = inFlight || hasPending;
      return { total, done, failed, active, all: allMode };
    };

    const notifyProgress = () => {
      if (onProgress) {
        try { onProgress(computeProgress()); } catch (_) {}
      }
    };

    // Aday chunk seçimi
    const pickNext = (now, playhead) => {
      const wStart = playhead - BEHIND_MS;
      const wEnd = playhead + LOOKAHEAD_MS;
      let best = null, bestDist = Infinity;

      for (const c of [...chunks, ...seams]) {
        if (c.done || c.failed || c.inFlight) continue;
        if (c.retryAt > now) continue;
        if (isReady && !isReady() && c.s > playhead + NEAR_MS) continue;
        // allMode değilse [c.s, c.e] ile [wStart, wEnd] kesişimi şart
        if (!allMode && (c.e < wStart || c.s > wEnd)) continue;

        // Oynatma konumuna uzaklık
        const d = playhead < c.s ? c.s - playhead : (playhead > c.e ? playhead - c.e : 0);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      if (best) best.inFlight = true;
      return best;
    };

    const sleep = (ms) => new Promise((resolve) => {
      const entry = {
        timer: setTimeout(() => {
          sleepers.delete(entry);
          resolve();
        }, ms),
        resolve,
      };
      sleepers.add(entry);
    });

    const wakeWorkers = () => {
      for (const entry of Array.from(sleepers)) {
        clearTimeout(entry.timer);
        sleepers.delete(entry);
        entry.resolve();
      }
    };

    const runWorker = async () => {
      runningWorkers++;
      try {
        while (!isStale()) {
          const now = Date.now();
          const playhead = getPlayheadMs ? getPlayheadMs() : 0;
          // Çeviri kapalıyken yeni istek gönderme (kota harcanmasın), açılınca kaldığı yerden sürer
          const chunk = isPaused && isPaused() ? null : pickNext(now, playhead);

          if (chunk) {
            notifyProgress();
            let res = null;
            try {
              res = await send(chunk.map((c) => c.text), chunk.ctx || { before: [], after: [] });
            } catch (err) {
              res = { ok: false, error: err };
            }

            if (isStale()) return;
            chunk.inFlight = false;

            chunk.out = res && res.ok && res.parts && ns.applyParts ? ns.applyParts(chunk, res.parts) : null;
            if (chunk.isSeam && !chunk.out && res && res.ok) {
              chunk.done = true; // satır yöntemiyle gelen cevap dikişe yaramaz
            } else if (chunk.out || (res && res.ok && !res.parts && Array.isArray(res.res))) {
              chunk.done = true;
              if (!chunk.out) chunk.forEach((c, i) => {
                c.tr = ((res.res[i] != null ? res.res[i] : '') || '').trim() || c.text;
              });
              notifyProgress();
              if (onChunkDone) {
                try { onChunkDone(chunk, res); } catch (_) {}
              }
              if (!chunk.isSeam) {
                const i = chunks.indexOf(chunk);
                addSeam(i - 1);
                addSeam(i);
              }
            } else {
              chunk.fails++;
              const ra = (res && typeof res.retryAfterMs === 'number' && Number.isFinite(res.retryAfterMs))
                ? res.retryAfterMs
                : 0;
              if (ra > 120000 || chunk.fails >= MAX_FAILS) {
                chunk.failed = true;
              } else {
                const baseDelay = RETRY_DELAYS[chunk.fails - 1] || 30000;
                const delay = ra > 0 ? Math.max(baseDelay, ra + 250) : baseDelay;
                chunk.retryAt = Date.now() + delay;
              }
              notifyProgress();
            }
            continue;
          }

          const allFinished = [...chunks, ...seams].every((c) => c.done || c.failed);
          if (allFinished) break;

          await sleep(POLL_INTERVAL_MS);
        }
      } finally {
        runningWorkers--;
      }
    };

    const ensureWorkers = () => {
      if (isStale() || !chunks.length) return; // boş listede işçi hemen biter, döngü sonsuza gider
      wakeWorkers();
      while (runningWorkers < WORKER_COUNT) {
        runWorker();
      }
    };

    const retryFailed = () => {
      let resetAny = false;
      for (const c of chunks) {
        if (c.failed) {
          c.failed = false;
          c.fails = 0;
          c.retryAt = 0;
          resetAny = true;
        }
      }
      if (resetAny) {
        notifyProgress();
        ensureWorkers();
      }
    };

    const translateAll = () => {
      allMode = true;
      for (const c of chunks) {
        if (c.failed) {
          c.failed = false;
          c.fails = 0;
          c.retryAt = 0;
        }
      }
      notifyProgress();
      ensureWorkers();
    };

    const stop = () => {
      stopped = true;
      for (const entry of sleepers) clearTimeout(entry.timer);
      sleepers.clear();
      for (const c of chunks) {
        if (c.inFlight) c.inFlight = false;
      }
    };

    // Başlangıç bildirimi ve worker'ları başlat
    notifyProgress();
    ensureWorkers();

    return {
      retryFailed,
      translateAll,
      stop,
      getProgress: computeProgress,
      notifyProgress,
    };
  };
})();
