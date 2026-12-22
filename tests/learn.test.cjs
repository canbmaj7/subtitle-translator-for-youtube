// Dil öğrenme modu ve altyazı taşıma: saf yardımcılar.
const assert = require('assert');
const path = require('path');
globalThis.YTR = {};
const L = require(path.join(__dirname, '../extension/learn.js'));
const D = require(path.join(__dirname, '../extension/drag.js'));

// 1) tokenize: metin aynen korunur, noktalama kelime sayılmaz, CJK bölünür
const words = (t, l) => L.tokenize(t, l).filter((x) => x.word).map((x) => x.t);
const s = "Don't stop, it's 2 easy!";
assert.equal(L.tokenize(s, 'en').map((x) => x.t).join(''), s);
assert.deepEqual(words(s, 'en'), ["Don't", 'stop', "it's", '2', 'easy']);
assert.ok(words('私は学生です', 'ja').length > 1);
assert.deepEqual(L.tokenize('', 'en'), []);
assert.deepEqual(words('Hi there', 'auto'), ['Hi', 'there']);

// 2) seekTarget: önceki / tekrar / sonraki, sınırlar
const sn = [{ s: 1000 }, { s: 4000 }, { s: 9000 }];
assert.equal(L.seekTarget(sn, 5000, -1), 1000);
assert.equal(L.seekTarget(sn, 5000, 0), 4000);
assert.equal(L.seekTarget(sn, 5000, 1), 9000);
assert.equal(L.seekTarget(sn, 9500, 1), null);
assert.equal(L.seekTarget(sn, 0, 1), 1000);
assert.equal(L.seekTarget(sn, 1500, -1), 1000);
assert.equal(L.seekTarget([], 0, 0), null);

// 3) keyDelta: değiştirici tuş ve yazı alanı yok sayılır
assert.equal(L.keyDelta({ code: 'KeyA', target: { tagName: 'DIV' } }), -1);
assert.equal(L.keyDelta({ code: 'KeyS', ctrlKey: true }), null);
assert.equal(L.keyDelta({ code: 'KeyD', target: { tagName: 'INPUT' } }), null);
assert.equal(L.keyDelta({ code: 'KeyD', target: { tagName: 'DIV', isContentEditable: true } }), null);
assert.equal(L.keyDelta({ code: 'KeyK' }), null);

// 4) Konum: sınırlar ve bozuk değerler
assert.equal(D.posFromDrag(28, -100, 400, 50), 32);
assert.equal(D.posFromDrag(28, 500, 400, 50), 0);
assert.equal(D.posFromDrag(28, -5000, 400, 50), 87.5);
assert.equal(D.posFromDrag(28, -10, 0, 50), 0);
for (const bad of [undefined, null, NaN, -5, 'x']) assert.equal(D.normalizePosY(bad), 0);
assert.equal(D.normalizePosY(500), 90);

console.log('4/4 öğrenme modu testi geçti');
