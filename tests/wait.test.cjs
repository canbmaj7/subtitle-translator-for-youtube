// "Çeviriyi bekle" modu: sahte video nesnesiyle duraklatma/devam ettirme kuralları.
const assert = require('assert');
const path = require('path');
globalThis.YTR = {};
require(path.join(__dirname, '../extension/wait.js'));

function fakeVideo(paused = false) {
  const h = { play: [], pause: [] };
  const fire = (t) => queueMicrotask(() => h[t].forEach((f) => f())); // tarayıcı gibi eşzamansız olay
  return {
    paused, plays: 0,
    addEventListener: (t, f) => h[t].push(f),
    removeEventListener: (t, f) => { h[t] = h[t].filter((x) => x !== f); },
    play() { this.plays++; this.paused = false; fire('play'); return Promise.resolve(); },
    pause() { this.paused = true; fire('pause'); },
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
function setup(paused) {
  const video = fakeVideo(paused);
  const s = { enabled: true };
  const ctrl = globalThis.YTR.createWaitController({
    getVideo: () => video, isEnabled: () => s.enabled, getProgress: () => ({ active: true, failed: 0 }),
  });
  return { video, s, ctrl };
}

(async () => {
  let passed = 0;
  { // 1) Çeviri yoksa duraklatır, gelince sürdürür
    const { video, ctrl } = setup();
    assert.equal(ctrl.check({ s: 0, tr: null }).waiting, true);
    assert.equal(video.paused, true);
    await flush();
    ctrl.check({ s: 0, tr: 'çeviri' });
    assert.equal(video.paused, false);
    passed++;
  }
  { // 2) Kullanıcının durdurduğu video beklemeye alınmaz ve kendiliğinden oynamaz
    const { video, ctrl } = setup(true);
    assert.equal(ctrl.check({ s: 0, tr: null }).waiting, false);
    assert.equal(ctrl.isWaiting(), false);
    assert.equal(video.plays, 0);
    passed++;
  }
  { // 3) reset(true) sürdürür; hemen ardından gelen yeni bekleme 'play' olayıyla bozulmaz
    const { video, ctrl } = setup();
    ctrl.check({ s: 0, tr: null });
    await flush();
    ctrl.reset(true);
    assert.equal(video.paused, false);
    ctrl.check({ s: 1, tr: null });
    await flush();
    assert.equal(ctrl.isWaiting(), true, 'yeni bekleme sürmeli');
    ctrl.reset(true);
    assert.equal(video.paused, false);
    passed++;
  }
  { // 4) reset() (video değişimi) oynatmaz
    const { video, ctrl } = setup();
    ctrl.check({ s: 0, tr: null });
    await flush();
    ctrl.reset();
    assert.equal(video.plays, 0);
    passed++;
  }
  { // 5) Ayar bekleme sırasında kapatılırsa hemen sürer
    const { video, s, ctrl } = setup();
    ctrl.check({ s: 0, tr: null });
    await flush();
    s.enabled = false;
    assert.equal(ctrl.check({ s: 0, tr: null }).waiting, false);
    assert.equal(video.paused, false);
    passed++;
  }
  console.log(`${passed}/5 bekleme testi geçti`);
})().catch((e) => { console.error('BAŞARISIZ:', e.message); process.exit(1); });
