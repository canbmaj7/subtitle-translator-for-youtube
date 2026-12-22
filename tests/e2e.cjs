// Uçtan uca test: gerçek eklenti, sahte YouTube sayfasında (ağ istekleri yerelde taklit edilir).
// Çalıştırma: node tests/e2e.cjs [senaryolar, ör. D ya da ABC]   (Playwright ve Chromium gerekir; yoksa atlanır)
// Ortam: PLAYWRIGHT_CORE=<playwright-core yolu>  CHROME_PATH=<chromium çalıştırılabilir>
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

function findPlaywright() {
  const cands = [process.env.PLAYWRIGHT_CORE, 'playwright-core', 'playwright',
    path.join(os.homedir(), '.local/lib/node_modules/@playwright/mcp/node_modules/playwright-core')].filter(Boolean);
  for (const c of cands) { try { return require(c); } catch (_) { /* sıradaki */ } }
  return null;
}
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), '.cache/ms-playwright');
  if (!fs.existsSync(base)) return null;
  const dirs = fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]));
  for (const d of dirs) { const p = path.join(base, d, 'chrome-linux64', 'chrome'); if (fs.existsSync(p)) return p; }
  return null;
}

const pw = findPlaywright();
const chromePath = findChrome();
if (!pw || !chromePath) { console.log('e2e: Playwright/Chromium bulunamadı, atlandı'); process.exit(0); }

const EXT = path.join(__dirname, '../extension');
const EVENTS = [
  { tStartMs: 0, dDurationMs: 3000, segs: [{ utf8: 'React lets you build user interfaces from components.' }] },
  { tStartMs: 3000, dDurationMs: 3000, segs: [{ utf8: 'A component is just a JavaScript function.' }] },
  { tStartMs: 6000, dDurationMs: 3000, segs: [{ utf8: 'State changes update the screen.' }] },
];
// 60 dakikalık video: ilk parça dışındakiler 10 dk'lık çeviri penceresinin dışında kalır
const LONG_EVENTS = Array.from({ length: 60 }, (_, i) => ({ tStartMs: i * 60000, dDurationMs: 5000, segs: [{ utf8: `Long sentence number ${i}.` }] }));
const PAGE = `<!doctype html><html><head><title>Test Video Title - YouTube</title><meta property="og:url" content="https://www.youtube.com/watch?v=previousvid"><meta property="og:description" content="Stale description"></head><body>
<h1 class="ytd-watch-metadata"><yt-formatted-string>Test Video Title</yt-formatted-string></h1>
<ytd-video-owner-renderer><div id="channel-name"><a>Test Channel</a></div></ytd-video-owner-renderer>
<div id="movie_player" style="position:relative;width:640px;height:360px;background:#000">
  <video></video>
  <div class="ytp-right-controls"><button class="ytp-subtitles-button"></button><button class="ytp-settings-button"></button></div>
</div>
<script>
  window.__t = 1;
  const v = document.querySelector('video');
  Object.defineProperty(v, 'currentTime', { get: () => window.__t, set: (x) => { window.__t = x; }, configurable: true });
  const vid = new URLSearchParams(location.search).get('v');
  document.getElementById('movie_player').getPlayerResponse = () => ({ videoDetails: { videoId: vid, title: 'Test Video Title', author: 'Test Channel', shortDescription: 'Player description' } });
  if (!vid.startsWith('vidnone')) fetch('/api/timedtext?v=' + vid + '&lang=en&fmt=json3').then((r) => r.text());
</script></body></html>`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000, what = 'koşul') {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (_) { /* yeniden dene */ } await wait(150); }
  throw new Error('zaman aşımı: ' + what);
}

async function launch(profile) {
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    headless: false, executablePath: chromePath, viewport: { width: 900, height: 600 }, locale: 'en-US',
    args: ['--headless=new', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let sw = ctx.serviceWorkers()[0];
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  return { ctx, sw };
}

async function routes(ctx, counters, geminiHandler) {
  await ctx.route('https://www.youtube.com/**', (route) => {
    const url = route.request().url();
    if (url.includes('/api/timedtext')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ events: url.includes('vidlong') ? LONG_EVENTS : EVENTS }) });
    return route.fulfill({ contentType: 'text/html', body: PAGE });
  });
  await ctx.route('https://translate.googleapis.com/**', async (route) => {
    counters.google++;
    (counters.tls = counters.tls || []).push(new URL(route.request().url()).searchParams.get('tl'));
    if (counters.googleMode === 'fail') return route.fulfill({ status: 500, body: 'boom' });
    if (counters.googleMode === 'slow') await wait(2500);
    const q = new URLSearchParams(route.request().postData() || '').get('q') || '';
    const out = q.split('\n').map((l) => 'TR:' + l).join('\n');
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify([[[out, q]]]) });
  });
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    let user = null;
    try { user = JSON.parse(body.contents[0].parts[0].text); } catch (_) { /* özet isteği düz metin olabilir */ }
    const lines = user && (Array.isArray(user) ? user : user.lines);
    if (user && typeof user.text === 'string') {
      counters.gemini++;
      counters.geminiBodies.push({ body, headers: route.request().headers(), url: route.request().url() });
      const words = user.text.split(' ').map((w) => w.replace(/#\d+$/, ''));
      const parts = [];
      let from = 0;
      words.forEach((w, i) => { if (/[.!?]$/.test(w) || i === words.length - 1) { parts.push({ to: i, tr: 'AI:' + words.slice(from, i + 1).join(' '), end: true }); from = i + 1; } });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ parts }) }] } }] }) });
    }
    if (!Array.isArray(lines)) {
      // video özeti isteği: çeviri sayaçlarına karışmaz
      counters.geminiSummary = (counters.geminiSummary || 0) + 1;
      const text = JSON.stringify({ topic: 'Test video', domain: 'tech', tone: 'neutral', terms: ['React'] });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
    }
    counters.gemini++;
    counters.geminiBodies.push({ body, headers: route.request().headers(), url: route.request().url() });
    const text = JSON.stringify({ translations: lines.map((l) => 'AI:' + l) });
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
  });
}

// Senaryo başına test sayısı. `node tests/e2e.cjs D` yalnızca D'yi koşar (paralel koşum için)
const COUNTS = { A: 5, B: 2, C: 1, D: 1, E: 1, F: 6, G: 4, H: 6 };
const picked = process.argv.slice(2).join('').toUpperCase();
const want = (k) => !picked || picked.includes(k);

const overlayText = (page) => page.evaluate(() => (document.getElementById('ytr-overlay') || {}).innerText || '');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytr-e2e-'));
  let passed = 0;
  const total = Object.keys(COUNTS).filter(want).reduce((a, k) => a + COUNTS[k], 0);
  try {
    // ---- Senaryo A: anahtarsız (Google), tıklama davranışı, ipucu, önbellek ----
    if (want('A')) {
      const { ctx, sw } = await launch(path.join(tmp, 'a'));
      const c = { google: 0, gemini: 0, geminiBodies: [] };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('https://www.youtube.com/watch?v=vid12345678');

      // 1) Katman çevrilmiş altyazıyı gösterir
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 15000, 'çevrilmiş altyazı');
      assert.ok(c.google >= 1, 'Google çevirisi çağrılmalı');
      passed++;

      // 2) Sol tık çeviriyi kapatır/açar, sağ tık paneli açar
      const btn = page.locator('.ytr-btn');
      await btn.click();
      await until(() => page.evaluate(() => document.querySelector('.ytr-btn').classList.contains('ytr-off')), 3000, 'kapalı sınıfı');
      await until(() => overlayText(page).then((t) => t === ''), 3000, 'katman boşalmalı');
      assert.equal(await page.evaluate(() => document.querySelector('.ytr-panel').hidden), true, 'sol tık paneli açmamalı');
      await btn.click();
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 8000, 'yeniden açılınca katman');
      await btn.click({ button: 'right' });
      await until(() => page.evaluate(() => !document.querySelector('.ytr-panel').hidden), 3000, 'panel açılmalı');
      await page.keyboard.press('Escape');
      passed++;

      // 3) İlk kullanım ipucu bir kez gösterilir
      await until(() => page.evaluate(() => { const t = document.querySelector('.ytr-toast'); return t && /Right-click/.test(t.textContent); }), 6000, 'ilk ipucu');
      assert.equal((await sw.evaluate(() => chrome.storage.local.get('hintSeen'))).hintSeen, true);
      passed++;

      // 4) Önbellek kaydı yazıldı
      const keys = Object.keys(await sw.evaluate(() => chrome.storage.local.get(null)));
      assert.ok(keys.some((k) => k.startsWith('tc3:')), 'önbellek kaydı olmalı');
      passed++;

      // 5) Sayfa yenilenince yeniden çeviri istemi YOK, ipucu tekrar çıkmaz
      const before = c.google;
      await page.reload();
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 15000, 'önbellekten altyazı');
      await wait(1500);
      assert.equal(c.google, before, 'önbellek isabetinde ağ isteği olmamalı');
      assert.equal(await page.evaluate(() => { const t = document.querySelector('.ytr-toast'); return !t || t.hidden || !/Right-click/.test(t.textContent); }), true, 'ipucu tekrar çıkmamalı');
      passed++;

      assert.deepEqual(errors, [], 'sayfa hatası olmamalı: ' + errors.join(' | '));
      await ctx.close();
    }

    // ---- Senaryo B: Gemini anahtarı (sahte), bağlamlı istem, anahtar URL'de değil ----
    if (want('B')) {
      const { ctx, sw } = await launch(path.join(tmp, 'b'));
      const c = { google: 0, gemini: 0, geminiBodies: [] };
      await routes(ctx, c);
      const FAKE = 'AIzaSyFAKE_e2e_key_000000000000000000';
      await sw.evaluate((k) => chrome.storage.local.set({ geminiKey: k }), FAKE);
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => overlayText(page).then((t) => t.includes('AI:React lets you build')), 15000, 'Gemini çevirisi');

      // 6) İstem video bağlamını taşır, kelimeler numaralı gider
      const g = c.geminiBodies[0];
      const sys = g.body.systemInstruction.parts[0].text;
      assert.ok(sys.includes('Test Video Title') && sys.includes('Test Channel'), 'başlık ve kanal istemde olmalı');
      assert.ok(sys.includes('Player description') && !sys.includes('Stale description'), 'açıklama oynatıcıdan gelmeli, bayat sayfa etiketinden değil');
      const user = JSON.parse(g.body.contents[0].parts[0].text);
      assert.ok(typeof user.text === 'string' && user.text.startsWith('React#0 lets#1'), 'kelimeler numaralı gitmeli');
      assert.equal(c.google, 0, 'Gemini çalışırken Google çağrılmamalı');
      passed++;

      // 7) Anahtar yalnızca başlıkta; URL, gövde veya depolanan durumda geçmez
      assert.equal(g.headers['x-goog-api-key'], FAKE);
      assert.ok(!g.url.includes(FAKE) && !JSON.stringify(g.body).includes(FAKE));
      const stored = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(['keyStatus', 'lastIssues', 'lastError', 'lastEngine'])));
      assert.ok(!stored.includes(FAKE), 'anahtar durum kayıtlarına sızmamalı');
      passed++;
      await ctx.close();
    }

    // ---- Senaryo C: hızlı aç-kapa, yavaş çeviri sırasında katman tutarlı kalır ----
    if (want('C')) {
      const { ctx, sw } = await launch(path.join(tmp, 'c'));
      const c = { google: 0, gemini: 0, geminiBodies: [], googleMode: 'slow' };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => page.evaluate(() => !!document.querySelector('.ytr-btn')), 10000, 'düğme');
      const btn = page.locator('.ytr-btn');
      for (let i = 0; i < 6; i++) { await btn.click(); await wait(120); } // 6 tık: kapalı/açık sonu çift sayı = açık
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 20000, 'yavaş çeviri sonrası katman');
      const st = await page.evaluate(() => ({ active: document.documentElement.classList.contains('ytr-active'), on: document.querySelector('.ytr-btn').classList.contains('ytr-on') }));
      assert.deepEqual(st, { active: true, on: true }, 'düğme açıkken katman etkin olmalı');
      passed++;
      await ctx.close();
    }

    // ---- Senaryo D: ardışık hata sonrası "Retry" çeviriyi kurtarır ----
    if (want('D')) {
      const { ctx, sw } = await launch(path.join(tmp, 'd'));
      const c = { google: 0, gemini: 0, geminiBodies: [], googleMode: 'fail' };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'google' }));
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => page.evaluate(() => { const r = document.querySelector('.ytr-retry-btn'); return r && !r.hidden; }), 70000, 'Retry düğmesi (3 hata sonrası)');
      c.googleMode = 'ok';
      await page.evaluate(() => document.querySelector('.ytr-retry-btn').click());
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 15000, 'Retry sonrası çeviri');
      passed++;
      await ctx.close();
    }

    // ---- Senaryo E: eklenti yenilenince yetim sayfa "sayfayı yenile" uyarısı verir ----
    if (want('E')) {
      const { ctx, sw } = await launch(path.join(tmp, 'e'));
      const c = { google: 0, gemini: 0, geminiBodies: [], googleMode: 'ok' };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => overlayText(page).then((t) => t.includes('TR:React lets you build')), 15000, 'ilk çeviri');
      await until(() => page.evaluate(() => !!document.querySelector('.ytr-panel')), 8000, 'panel oluşmalı');
      await sw.evaluate(() => chrome.runtime.reload()).catch(() => {});
      await wait(2500);
      // Sayfa yenilenmeden yeni bir altyazı isteği: yetim betik çeviri göndermeyi dener
      await page.evaluate(() => fetch('/api/timedtext?v=other1234567&lang=en&fmt=json3').then((r) => r.text()));
      await until(() => page.evaluate(() => /Reload this page|sayfayı yenile/i.test(document.querySelector('.ytr-panel').innerText + document.querySelector('.ytr-panel').textContent)), 25000, 'yetim uyarısı');
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await wait(3500);
      assert.ok(errs.length <= 1, 'yetim betik saniyede bir hata fırlatmamalı: ' + errs.length + ' hata');
      passed++;
      await ctx.close();
    }

    // ---- Senaryo F: kanal dili, reklam, tümünü çevir, altyazısız video ----
    if (want('F')) {
      const { ctx, sw } = await launch(path.join(tmp, 'f'));
      const c = { google: 0, gemini: 0, geminiBodies: [] };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.local.set({ channelLang: { 'Test Channel': 'de' }, hintSeen: true }));
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      const btnLang = () => page.evaluate(() => document.querySelector('.ytr-btn text').textContent);
      const shown = (s) => overlayText(page).then((t) => t.includes(s));
      await page.goto('https://www.youtube.com/watch?v=vid12345678');

      // 11) Kanal dili düğmede görünür; genel dille aynı dil seçilince de uygulanır ve kanala yazılır
      await until(() => shown('TR:React'), 15000, 'kanal diliyle çeviri');
      assert.equal(c.tls[0], 'de');
      await until(async () => (await btnLang()) === 'DE', 5000, 'düğme DE');
      await page.locator('.ytr-btn').click({ button: 'right' });
      await page.evaluate(() => [...document.querySelectorAll('.ytr-lang-list .ytr-row')].find((r) => /Turkish/.test(r.textContent)).click());
      await until(() => c.tls.includes('tr'), 8000, 'Türkçe istek');
      await until(async () => (await btnLang()) === 'TR', 3000, 'düğme TR');
      await until(async () => (await sw.evaluate(() => chrome.storage.local.get('channelLang'))).channelLang['Test Channel'] === 'tr', 3000, 'kanal kaydı');
      passed++;

      // 12) Reklam sırasında katman boş, bitince geri gelir
      await until(() => shown('TR:React'), 8000, 'çeviri');
      await page.evaluate(() => document.getElementById('movie_player').classList.add('ad-showing'));
      await until(() => overlayText(page).then((t) => t === ''), 3000, 'reklamda katman boş');
      await page.evaluate(() => document.getElementById('movie_player').classList.remove('ad-showing'));
      await until(() => shown('TR:React'), 3000, 'reklam sonrası katman');
      passed++;

      // 13) Uzun videoda yalnız pencere çevrilir; "Tümünü çevir" kalanı tamamlar
      await page.goto('https://www.youtube.com/watch?v=vidlong1234');
      await until(() => shown('TR:Long sentence'), 15000, 'uzun video');
      await wait(1000);
      const left = () => page.evaluate(() => document.querySelectorAll('.ytr-trans-pending').length);
      await page.locator('.ytr-btn').click({ button: 'right' });
      await page.evaluate(() => document.querySelector('[data-subpage="transcript"]').click());
      assert.ok(await left() > 0, 'pencere dışı cümleler çevrilmemiş olmalı');
      await page.locator('.ytr-translate-all-btn').click();
      await until(async () => (await left()) === 0, 10000, 'tüm cümleler');
      assert.equal(await page.locator('.ytr-translate-all-btn').isHidden(), true);
      if (process.env.E2E_SHOTS) {
        await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'transcript.png') });
        await page.keyboard.press('Escape');
        await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'panel.png') });
        await page.evaluate(() => document.querySelector('[data-subpage="transcript"]').click());
      }
      passed++;

      // 14) "Yeniden çevir" önbelleği atlar
      const beforeRe = c.google;
      await page.locator('.ytr-action-btn', { hasText: 'Retranslate' }).click();
      await until(() => c.google > beforeRe, 5000, 'yeniden çeviri isteği');
      await until(() => shown('TR:Long sentence'), 5000, 'yeniden çeviri sonrası katman');
      passed++;

      // 15) CC kapatılınca katman gizlenir, açılınca ya da çeviri yeniden açılınca döner
      const cc = (v) => page.evaluate((x) => document.querySelector('.ytp-subtitles-button').setAttribute('aria-pressed', x), v);
      await cc('false'); await wait(300);
      assert.ok(await shown('TR:Long sentence'), 'hiç açık görülmemiş CC katmanı gizlememeli');
      await cc('true'); await wait(300); await cc('false');
      await until(() => overlayText(page).then((t) => t === ''), 3000, 'CC kapalıyken katman boş');
      await cc('true');
      await until(() => shown('TR:Long sentence'), 3000, 'CC açılınca katman');
      await cc('false');
      await until(() => overlayText(page).then((t) => t === ''), 3000, 'CC yeniden kapalı');
      await page.evaluate(() => { const b = document.querySelector('.ytr-btn'); b.click(); b.click(); });
      await until(() => shown('TR:Long sentence'), 3000, 'çeviri açılınca katman');
      passed++;

      // 16) Altyazısız videoda panel notu
      await page.goto('https://www.youtube.com/watch?v=vidnone1234');
      await until(() => page.evaluate(() => { const n = document.querySelector('.ytr-note'); return n && !n.hidden && /no captions/.test(n.textContent); }), 12000, 'altyazı yok notu');
      passed++;
      await ctx.close();
    }

    // ---- Senaryo G: dil öğrenme modu ve altyazıyı taşıma ----
    if (want('G')) {
      const { ctx, sw } = await launch(path.join(tmp, 'g'));
      const c = { google: 0, gemini: 0, geminiBodies: [] };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.local.set({ hintSeen: true }));
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto', learnMode: true }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => overlayText(page).then((t) => t.includes('TR:React')), 15000, 'çeviri');
      // Eklenti yalıtılmış dünyada çalışır, sayfadaki taklitleri görmez: gerçekten oynayan 60 sn sessiz WAV
      await page.evaluate(async () => {
        const n = 8000 * 60, h = new DataView(new ArrayBuffer(44));
        const str = (o, x) => [...x].forEach((c, k) => h.setUint8(o + k, c.charCodeAt(0)));
        str(0, 'RIFF'); h.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); h.setUint32(16, 16, true);
        h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, 8000, true); h.setUint32(28, 8000, true);
        h.setUint16(32, 1, true); h.setUint16(34, 8, true); str(36, 'data'); h.setUint32(40, n, true);
        const v = document.querySelector('video');
        delete v.currentTime;
        v.muted = true;
        v.src = URL.createObjectURL(new Blob([h, new Uint8Array(n).fill(128)], { type: 'audio/wav' }));
        await v.play();
      });
      const paused = () => page.evaluate(() => document.querySelector('video').paused);
      const seek = (t) => page.evaluate((x) => { document.querySelector('video').currentTime = x; }, t);
      const near = async (t, what) => {
        const now = await page.evaluate(() => document.querySelector('video').currentTime);
        assert.ok(now >= t && now < t + 1, `${what}: ${t} sn beklenirken ${now}`);
      };

      // 1) Kelimeye tık: video durur, anlam çıkar; ikinci tık kapatıp sürdürür
      const word = page.locator('.ytr-word', { hasText: /^build$/ });
      await word.click();
      await until(() => page.evaluate(() => (document.querySelector('.ytr-word-tip') || {}).textContent === 'TR:build'), 5000, 'kelime anlamı');
      assert.equal(await paused(), true);
      if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'learn.png') });
      await word.click();
      assert.equal(await page.locator('.ytr-word-tip').count(), 0);
      assert.equal(await paused(), false);
      passed++;

      // Balon açıkken CC kapatılırsa balon da kapanır, CC açılınca altyazı döner
      const ccSet = (v) => page.evaluate((x) => document.querySelector('.ytp-subtitles-button').setAttribute('aria-pressed', x), v);
      await seek(0.2);
      await ccSet('true'); await wait(300);
      await word.click();
      await until(() => page.locator('.ytr-word-tip').count(), 3000, 'balon');
      await ccSet('false');
      await until(async () => (await page.locator('.ytr-word-tip').count()) === 0, 3000, 'balon kapanmalı');
      assert.equal(await overlayText(page), '');
      await seek(0.2);
      await ccSet('true');
      await until(() => overlayText(page).then((t) => t.includes('TR:React')), 3000, 'CC açılınca altyazı');
      passed++;

      // 2) A/S/D cümleler arasında gezer
      await seek(0.2);
      await page.keyboard.press('d'); await near(3, 'sonraki');
      await seek(5);
      await page.keyboard.press('s'); await near(3, 'tekrar');
      await page.keyboard.press('a'); await near(0, 'önceki');
      passed++;

      // 3) Sürükleme taşır ve kaydeder, videoyu durdurmaz; "Konumu sıfırla" geri alır
      await until(() => overlayText(page).then((t) => t.includes('TR:React')), 3000, 'ilk cümle');
      const box = () => page.locator('#ytr-overlay').boundingBox();
      const b0 = await box();
      const x = b0.x + b0.width / 2, y = b0.y + 12;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x, y - 60, { steps: 4 }); await page.mouse.move(x, y - 120, { steps: 4 });
      await page.mouse.up();
      const pos = await until(async () => (await sw.evaluate(() => chrome.storage.sync.get('posY'))).posY, 3000, 'konum kaydı');
      await wait(300);
      const b1 = await box();
      assert.ok(Math.abs(b0.y - 120 - b1.y) < 4, `120 px yukarı taşınmalı: ${b0.y} -> ${b1.y} (posY ${pos})`);
      assert.equal(await paused(), false, 'sürükleme oynatmayı değiştirmemeli');
      await page.evaluate(() => document.querySelector('.ytr-reset-pos').click());
      await wait(400);
      assert.ok(Math.abs((await box()).y - b0.y) < 2, 'sıfırlanınca eski yerine dönmeli');
      assert.deepEqual(errors, []);
      passed++;
      await ctx.close();
    }

    // ---- Senaryo H: panel ve ayar sayfası ----
    if (want('H')) {
      const { ctx, sw } = await launch(path.join(tmp, 'h'));
      const c = { google: 0, gemini: 0, geminiBodies: [] };
      await routes(ctx, c);
      await sw.evaluate(() => chrome.storage.local.set({ hintSeen: true }));
      await sw.evaluate(() => chrome.storage.sync.set({ target: 'tr', enabled: true, engine: 'auto' }));
      const page = await ctx.newPage();
      await page.goto('https://www.youtube.com/watch?v=vid12345678');
      await until(() => overlayText(page).then((t) => t.includes('TR:React')), 15000, 'çeviri');
      await page.locator('.ytr-btn').click({ button: 'right' });

      // 0) YouTube kendi çevirisini de isterse (CC kapat/aç, çift altyazı) bizimki çalışmayı sürdürür
      await page.evaluate(() => fetch('/api/timedtext?v=vid12345678&lang=en&tlang=tr&fmt=json3').then((r) => r.text()));
      await wait(700);
      assert.ok((await overlayText(page)).includes('TR:React'), 'tlang isteği çeviriyi kapatmamalı');
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('ytr-active')), true);
      passed++;

      // Ters sıra: YouTube'un çevirisi önce gelirse orijinal altyazı gelince yine devreye gireriz
      const p2 = await ctx.newPage();
      await p2.goto('https://www.youtube.com/watch?v=vidnone1234');
      await wait(800);
      const tt = (q) => p2.evaluate((x) => fetch('/api/timedtext?v=vidnone1234&lang=en&fmt=json3' + x).then((r) => r.text()), q);
      await tt('&tlang=tr'); await wait(500);
      assert.equal(await p2.evaluate(() => document.documentElement.classList.contains('ytr-active')), false);
      await tt('');
      await until(() => overlayText(p2).then((t) => t.includes('TR:React')), 8000, 'ters sırada çeviri');
      await p2.close(); await page.bringToFront();
      passed++;

      // 1) Panel altyazıyı kapatmaz
      await wait(300);
      const line = await page.locator('#ytr-overlay .ytr-line').first().boundingBox();
      const panel = await page.locator('.ytr-panel').boundingBox();
      assert.ok(line.x + line.width <= panel.x, `altyazı panelin altında kalmamalı: ${line.x + line.width} > ${panel.x}`);
      passed++;

      // Orijinal satırın yeri ana panelden değişir; orijinal kapalıyken seçenek görünmez
      const posRow = page.locator('.ytr-panel .ytr-quality-row', { hasText: 'Above' });
      assert.equal(await posRow.isVisible(), false);
      await page.locator('.ytr-panel .ytr-row', { hasText: 'Show original text' }).click();
      await posRow.getByText('Above translation').click();
      await until(() => overlayText(page).then((t) => t.indexOf('React') === 0 && t.includes('TR:React')), 3000, 'orijinal üstte');
      passed++;

      // 2) Dil araması süzer, seçim uygulanır; sayfa açılırken arkadaki sayfa kaymaz
      await page.evaluate(() => { document.body.style.height = '3000px'; });
      await page.locator('[data-subpage="lang"]').click();
      assert.equal(await page.evaluate(() => scrollY), 0, 'arka sayfa kaymamalı');
      await page.locator('.ytr-lang-list').locator('xpath=..').locator('.ytr-search-input').fill('deutsch');
      assert.equal(await page.locator('.ytr-lang-list .ytr-row:visible').count(), 1);
      await page.locator('.ytr-lang-list .ytr-row:visible').click();
      await until(async () => (await sw.evaluate(() => chrome.storage.sync.get('target'))).target === 'de', 3000, 'dil kaydı');
      await page.keyboard.press('Escape');
      passed++;

      // 3) "Anahtar ekle" ayarları sekmede, Gemini alanı açık getirir; motor seçimi kaydedilir
      await page.locator('[data-subpage="engine"]').click();
      const [settings] = await Promise.all([ctx.waitForEvent('page'), page.locator('.ytr-key-missing').first().click()]);
      await settings.waitForLoadState();
      assert.ok(settings.url().endsWith('/popup.html'), settings.url());
      await until(() => settings.locator('#geminiKey').isVisible(), 3000, 'Gemini alanı');
      await settings.locator('#engine').selectOption('custom');
      await until(() => settings.locator('#customEndpoint').isVisible(), 3000, 'özel motor alanları');
      await until(async () => (await sw.evaluate(() => chrome.storage.sync.get('engine'))).engine === 'custom', 3000, 'motor kaydı');
      passed++;
      await ctx.close();
    }

    console.log(`${passed}/${total} uçtan uca test geçti`);
    if (passed !== total) process.exitCode = 1;
  } catch (e) {
    console.error('BAŞARISIZ:', e.message);
    process.exitCode = 1;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    process.exit(process.exitCode || 0); // hatada açık kalan tarayıcı süreci asmasın
  }
})();
