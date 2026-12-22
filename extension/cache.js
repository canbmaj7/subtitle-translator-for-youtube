// Çeviri önbelleği: aynı altyazı parçası (kaynak metin + dil çifti) yeniden çevrilmez.
// chrome.storage.local'de parça başına bir kayıt tutar, en eski kayıtlar atılır (LRU).
// Kayıtlar yalnızca bu cihazda kalır; anahtar veya video bilgisi içermez.
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});
  const VERSION = 4; // istem/biçim değişince artır: eski kayıtlar kullanılmaz
  const PREFIX = 'tc' + VERSION + ':';
  const INDEX = 'tcIndex' + VERSION;
  const MAX_ENTRIES = 500;

  // İki bağımsız 32 bit FNV-1a: çakışma olasılığı ihmal edilebilir
  function hash(str) {
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b + c, 0x85ebca6b) >>> 0;
    }
    return a.toString(36) + b.toString(36) + str.length.toString(36);
  }

  // Terim sözlüğü (glossary) için saf variant hesabı (boşsa '', değilse sıra duyarlı kararlı kısa hash)
  function variantOf(glossary) {
    if (!glossary) return '';
    if (typeof glossary === 'string') {
      const s = glossary.trim();
      return s ? hash(s) : '';
    }
    if (Array.isArray(glossary)) {
      if (!glossary.length) return '';
      const parts = [];
      for (const item of glossary) {
        if (!item) continue;
        if (typeof item === 'string') {
          const s = item.trim();
          if (s) parts.push(s);
        } else if (typeof item === 'object') {
          const src = item.src != null ? String(item.src).trim() : '';
          const dst = item.dst != null ? String(item.dst).trim() : '';
          if (src || dst) parts.push(src + '=>' + dst);
        }
      }
      if (!parts.length) return '';
      return hash(parts.join('\n'));
    }
    if (typeof glossary === 'object') {
      const entries = Object.entries(glossary).filter(([k, v]) => k || v);
      if (!entries.length) return '';
      return hash(entries.map(([k, v]) => `${k}=>${v}`).join('\n'));
    }
    return '';
  }

  function keyFor(lines, sl, tl, variant = '') {
    const v = variant == null ? '' : String(variant);
    return PREFIX + hash(String(sl) + '|' + String(tl) + '|' + v + '|' + lines.join('\u0001'));
  }

  // Google ile çevrilmiş kayıt, yapay zekâ motoru kullanılabilecekken kullanılmaz (kalite).
  // Kullanıcı açıkça gemini/groq/custom seçtiyse başka motorun kaydı kullanılmaz.
  // parts: modelin böldüğü kayıt; kelime sayısı bugünküyle aynı olmalı
  function usable(entry, lines, wantAI, enginePref, wordCount) {
    if (!entry || !Array.isArray(entry.res)) return false;
    if (entry.parts) {
      if (!Array.isArray(entry.parts) || !entry.parts.length || entry.parts[entry.parts.length - 1].to !== wordCount - 1) return false;
    } else if (entry.res.length !== lines.length || entry.res.some((x) => typeof x !== 'string')) return false;
    const pref = typeof enginePref === 'string' ? enginePref.toLowerCase() : '';
    const eng = typeof entry.engine === 'string' ? entry.engine.toLowerCase() : '';
    if (pref === 'gemini' || pref === 'groq' || pref === 'custom') {
      return eng === pref;
    }
    return !(eng === 'google' && wantAI);
  }

  // store: { get(keys) -> Promise<obj>, set(obj) -> Promise, remove(keys) -> Promise }
  function createCache(store, maxEntries = MAX_ENTRIES) {
    let queue = Promise.resolve(); // dizin okuma-değiştirme-yazma sırası

    async function get(lines, sl, tl, wantAI, variant = '', enginePref = '', wordCount = 0) {
      if (!lines || !lines.length) return null;
      const key = keyFor(lines, sl, tl, variant);
      const data = await store.get(key);
      const entry = data && data[key];
      if (!usable(entry, lines, wantAI, enginePref, wordCount)) return null;
      return { res: entry.res.slice(), engine: entry.engine, ...(entry.parts ? { parts: entry.parts } : {}) };
    }

    function put(lines, sl, tl, res, engine, variant = '', parts = null) {
      if (!lines || !lines.length || !Array.isArray(res) || (!parts && res.length !== lines.length)) return Promise.resolve();
      const key = keyFor(lines, sl, tl, variant);
      queue = queue.then(async () => {
        const idx = ((await store.get(INDEX))[INDEX] || []).filter((k) => k !== key);
        idx.push(key);
        const drop = idx.length > maxEntries ? idx.splice(0, idx.length - maxEntries) : [];
        await store.set({ [key]: { res, engine: engine || '', ...(parts ? { parts } : {}) }, [INDEX]: idx });
        if (drop.length) await store.remove(drop);
      }).catch(() => {});
      return queue;
    }

    async function clear() {
      const idx = (await store.get(INDEX))[INDEX] || [];
      if (idx.length) await store.remove(idx.concat(INDEX));
    }

    // Eski biçimdeki kayıtlar artık okunmaz, yer kaplamasın
    async function purgeOld() {
      for (let v = 1; v < VERSION; v++) {
        const old = 'tcIndex' + v;
        const idx = (await store.get(old))[old];
        if (Array.isArray(idx)) await store.remove(idx.concat(old));
      }
    }

    return { get, put, clear, purgeOld };
  }

  // Kullanıcının yapay zekâ motoru kullanabilir durumda olup olmadığı (anahtarın kendisi okunmaz)
  function wantsAI(enginePref, keyStatus) {
    if (enginePref === 'google') return false;
    const ks = keyStatus || {};
    return ['gemini', 'groq', 'custom'].some((p) => ks[p] && ks[p].state !== 'invalid');
  }

  // send(lines, ctx) fonksiyonunu önbellekle sarar; getLangs() -> { sl, tl, variant?, fresh? }; fresh: kaydı okuma, yenisini üzerine yaz
  function withCache(send, getLangs) {
    let cache = null;
    const area = () => (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) || null;
    const ensure = () => {
      if (cache) return cache;
      const s = area();
      if (!s) return null;
      cache = createCache({
        get: (k) => s.get(k),
        set: (o) => s.set(o),
        remove: (k) => s.remove(k),
      });
      cache.purgeOld().catch(() => {});
      return cache;
    };
    return async (lines, ctx) => {
      const c = ensure();
      const langs = (getLangs && getLangs()) || {};
      const { sl, tl } = langs;
      const variant = langs.variant != null ? String(langs.variant) : '';
      let wantAI = false;
      if (c) {
        try {
          const [sy, lo] = await Promise.all([
            chrome.storage.sync.get({ engine: 'auto' }),
            chrome.storage.local.get({ keyStatus: {} }),
          ]);
          const enginePref = String(sy.engine || 'auto').toLowerCase();
          wantAI = wantsAI(enginePref, lo.keyStatus);
          const hit = langs.fresh ? null : await c.get(lines, sl, tl, wantAI, variant, enginePref, ctx && ctx.words ? ctx.words.length : 0);
          if (hit) return { ok: true, res: hit.res, ...(hit.parts ? { parts: hit.parts } : {}), engine: hit.engine, cached: true };
        } catch (_) { /* önbellek bozuksa normal çeviriye düş */ }
      }
      const resp = await send(lines, ctx);
      if (c && resp && resp.ok && Array.isArray(resp.res)) c.put(lines, sl, tl, resp.res, resp.engine, variant, resp.parts);
      return resp;
    };
  }

  const api = { createCache, keyFor, usable, wantsAI, withCache, variantOf, VERSION };
  ns.cache = api;
  ns.withCache = withCache;
  ns.variantOf = variantOf;
  if (typeof module !== 'undefined') module.exports = api;
})();
