// Gerçek anahtarla deneme: node scripts/live-test.cjs [gemini|groq] [hedef dil] [satırdaki kelime sayısı]
// Parça sınırı 25 satır sonra gelir; kelime sayısı değişince sınır başka yere düşer.
// Anahtar GKEY / GROQ_KEY ortam değişkeninden ya da gizli olarak uçbirimden okunur; kaydedilmez, yazdırılmaz.
// Noktalamasız konuşma bilerek cümle ortasından iki parçaya bölünür; sınırdaki cümle bütün çıkmalı.
// Sonuç dist/live-<motor>.txt dosyasına da yazılır.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const engine = process.argv[2] === 'groq' ? 'groq' : 'gemini';
const tl = process.argv[3] || 'tr';
const PER_LINE = Number(process.argv[4]) || 7;

const TEXT = `so today i want to talk about something that a lot of people get wrong when they start growing tomatoes at home
the first thing you need to understand is that tomatoes love the sun and they need at least six hours of direct light every day
if you put them in a dark corner of your balcony they will grow tall and thin but you will not get much fruit
now the second mistake is watering them too often because most people think that more water means more tomatoes
but what actually happens is that the roots start to rot and the leaves turn yellow and then you think the plant needs even more water
so the rule i follow is really simple i put my finger in the soil and if the top part feels dry i water it and if it feels wet i leave it alone
another thing that surprised me when i was starting out was how important it is to remove the small shoots that grow between the main stem and the branches
because those little shoots steal energy from the plant and if you leave them there you end up with a huge bush and only a few tiny tomatoes
my grandmother taught me this trick when i was a kid and she used to grow the best tomatoes in the whole village
and finally please do not forget to give the plant some support because once the fruit gets heavy the stem can break in a single windy night
i learned that the hard way last summer when i lost three of my best plants in one storm
alright that is all for today let me know in the comments what you are growing this year and i will see you in the next one`.split(/\s+/);

function askKey(label) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) { console.error('Anahtar yok: betiği uçbirimde çalıştırın.'); process.exit(1); }
    process.stdout.write(`${label} anahtarı (yazarken görünmez): `);
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    let v = '';
    process.stdin.on('data', (d) => {
      for (const ch of d) {
        if (ch === '\u0003') process.exit(130);
        if (ch === '\r' || ch === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); resolve(v.replace(/\x1b\[20[01]~/g, '').trim()); return; }
        if (ch === '\u007f') v = v.slice(0, -1); else v += ch;
      }
    });
  });
}

(async () => {
  const key = process.env[engine === 'groq' ? 'GROQ_KEY' : 'GKEY'] || await askKey(engine === 'groq' ? 'Groq' : 'Gemini');
  const local = { [engine + 'Key']: key };
  const area = (o) => ({ get: async (d) => ({ ...d, ...o }), set: async (x) => { Object.assign(o, x); }, remove: async () => {} });
  globalThis.chrome = {
    storage: { local: area(local), sync: area({ engine }), onChanged: { addListener() {} } },
    permissions: { contains: async () => true }, commands: { onCommand: { addListener() {} } }, runtime: {},
  };
  globalThis.YTR = {};
  const bg = require(path.join(root, 'extension/background.js'));
  require(path.join(root, 'extension/sentences.js'));
  require(path.join(root, 'extension/scheduler.js'));

  const lines = [];
  const add = (t = '') => { console.log(t); lines.push(t); };
  let list = [];
  for (let i = 0; i < TEXT.length; i += PER_LINE) {
    const toks = TEXT.slice(i, i + PER_LINE).map((t, k) => ({ t, s: (i + k) * 350, e: (i + k + 1) * 350 }));
    list.push({ s: toks[0].s, e: toks[toks.length - 1].e, text: toks.map((k) => k.t).join(' '), tr: '', join: ' ', toks });
  }
  add(`sınır: … ${TEXT.slice(PER_LINE * 25 - 6, PER_LINE * 25).join(' ')} | ${TEXT.slice(PER_LINE * 25, PER_LINE * 25 + 6).join(' ')} …`);
  let bad = 0, seams = 0, busy = 0, last = Date.now();
  await new Promise((resolve) => {
    let timer = null;
    const sched = YTR.createScheduler({
      sentences: list, sl: 'en', target: tl, gen: 1, getPlayheadMs: () => 0,
      send: async (l, ctx) => {
        const t0 = Date.now();
        busy++;
        try {
          const r = await bg.translate(l, 'en', tl, ctx);
          add(`[istek] ${ctx.words.length} kelime, ${Date.now() - t0} ms, ${r.parts ? 'parça yöntemi' : 'SATIR YÖNTEMİ (yanıt metne oturmadı)'}`);
          if (!r.parts) bad++;
          return { ok: true, ...r };
        } catch (e) { bad++; add('[hata] ' + (e.issues ? JSON.stringify(e.issues) : e.message)); return { ok: false, retryAfterMs: e.retryAfterMs }; } finally { busy--; last = Date.now(); }
      },
      onChunkDone: (c) => {
        if (c.isSeam) { seams++; add(`[dikiş] önce: ${c.map((x) => x.tr).join(' || ')}`); add(`[dikiş] sonra: ${c.out.map((x) => x.tr).join(' || ')}`); }
        const at = list.indexOf(c[0]);
        if (c.out && at >= 0) list = [...list.slice(0, at), ...c.out, ...list.slice(at + c.length)];
      },
      onProgress: (p) => { if (!p.active && p.done + p.failed === p.total && !timer) timer = setInterval(() => { if (!busy && Date.now() - last > 4000) { clearInterval(timer); sched.stop(); resolve(); } }, 500); },
    });
  });
  add();
  for (const x of list) { add('  ' + x.text); add('> ' + ((x.parts || []).map((p) => p.tr).join(' / ') || x.tr)); }
  const same = list.flatMap((x) => x.toks.map((k) => k.t)).join(' ') === TEXT.join(' ');
  add();
  add(`motor: ${engine}, dikiş: ${seams}, sorunlu istek: ${bad}, kelimeler eksiksiz: ${same ? 'evet' : 'HAYIR'}`);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', `live-${engine}-${PER_LINE}.txt`), lines.join('\n') + '\n');
  process.exit(same && !bad ? 0 : 1);
})();
