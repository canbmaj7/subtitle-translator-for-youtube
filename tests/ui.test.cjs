// Panel saf mantık ve i18n anahtar eşleme testleri: node tests/ui.test.cjs
const assert = require('assert');
const fs = require('fs');
const path = require('path');

globalThis.YTR = { t: (k) => k };
const ext = (f) => path.join(__dirname, '../extension', f);
const APP = require(ext('ui-appearance.js'));
const TRANS_UI = require(ext('ui-transcript.js'));
const UI = require(ext('ui-pages.js'));
const POPUP = require(ext('popup.js'));

const en = JSON.parse(fs.readFileSync(ext('_locales/en/messages.json'), 'utf8'));
const tr = JSON.parse(fs.readFileSync(ext('_locales/tr/messages.json'), 'utf8'));

// 1) issueMessageKey: tüm hata kodları doğru i18n anahtarına eşlenir
assert.equal(UI.issueMessageKey('nokey'), 'issueNokey');
assert.equal(UI.issueMessageKey('invalid'), 'issueInvalid');
assert.equal(UI.issueMessageKey('quota'), 'issueQuota');
assert.equal(UI.issueMessageKey('network'), 'issueNetwork');
assert.equal(UI.issueMessageKey('timeout'), 'issueTimeout');
assert.equal(UI.issueMessageKey('server'), 'issueServer');
assert.equal(UI.issueMessageKey('mismatch'), 'issueMismatch');
assert.equal(UI.issueMessageKey('unknown'), 'issueUnknown');
assert.equal(UI.issueMessageKey('beklenmeyen-kod'), 'issueUnknown');
assert.equal(UI.issueMessageKey(null), 'issueUnknown');

// 2) keyBadgeInfo: keyStatus durumlarına göre rozet ve hasKey bilgisi
assert.deepEqual(UI.keyBadgeInfo(null, 'gemini'), {
  hasKey: false, state: 'missing', msgKey: 'keyStatusMissing',
});
assert.deepEqual(UI.keyBadgeInfo({}, 'groq'), {
  hasKey: false, state: 'missing', msgKey: 'keyStatusMissing',
});
assert.deepEqual(UI.keyBadgeInfo({ gemini: { state: 'valid', at: 1 } }, 'gemini'), {
  hasKey: true, state: 'valid', msgKey: 'keyStatusValid',
});
assert.deepEqual(UI.keyBadgeInfo({ gemini: { state: 'invalid', at: 1 } }, 'gemini'), {
  hasKey: true, state: 'invalid', msgKey: 'keyStatusInvalid',
});
assert.deepEqual(UI.keyBadgeInfo({ groq: { state: 'quota', at: 1 } }, 'groq'), {
  hasKey: true, state: 'quota', msgKey: 'keyStatusQuota',
});
assert.deepEqual(UI.keyBadgeInfo({ groq: { state: 'network', at: 1 } }, 'groq'), {
  hasKey: true, state: 'network', msgKey: 'keyStatusNetwork',
});
assert.deepEqual(UI.keyBadgeInfo({ gemini: { state: 'unchecked', at: 1 } }, 'gemini'), {
  hasKey: true, state: 'unchecked', msgKey: 'keyStatusUnchecked',
});

// 3) findRelevantIssue: seçili motora göre ilgili hata kaydını seçer
const sampleIssues = [
  { engine: 'Gemini', code: 'quota' },
  { engine: 'Groq', code: 'invalid' },
];
assert.equal(UI.findRelevantIssue('google', sampleIssues), null);
assert.deepEqual(UI.findRelevantIssue('gemini', sampleIssues), {
  engine: 'Gemini', code: 'quota', msgKey: 'issueQuota',
});
assert.deepEqual(UI.findRelevantIssue('groq', sampleIssues), {
  engine: 'Groq', code: 'invalid', msgKey: 'issueInvalid',
});
assert.deepEqual(UI.findRelevantIssue('auto', sampleIssues), {
  engine: 'Gemini', code: 'quota', msgKey: 'issueQuota',
});
assert.equal(UI.findRelevantIssue('auto', []), null);
assert.equal(UI.findRelevantIssue('gemini', null), null);

// 4) engineLabelKey: motor etiket anahtarları
assert.equal(UI.engineLabelKey('auto'), 'engineAuto');
assert.equal(UI.engineLabelKey('google'), 'engineGoogle');
assert.equal(UI.engineLabelKey('gemini'), 'engineGemini');
assert.equal(UI.engineLabelKey('groq'), 'engineGroq');
assert.equal(UI.engineLabelKey(''), 'engineAuto');

// 5) Görünüm (ui-appearance.js): değer aralığı kırpma, renk ön ayarı ve ayar doğrulama
assert.equal(APP.clampRange(100, 60, 200, 100), 100);
assert.equal(APP.clampRange(30, 60, 200, 100), 60);
assert.equal(APP.clampRange(350, 60, 200, 100), 200);
assert.equal(APP.clampRange('145', 60, 200, 100), 145);
assert.equal(APP.clampRange('abc', 60, 200, 100), 100);
assert.equal(APP.clampRange(null, 0, 100, 78), 78);
assert.equal(APP.clampRange(undefined, 0, 100, 78), 78);
assert.equal(APP.clampRange(true, 0, 100, 78), 78);
assert.equal(APP.clampRange(-20, 0, 100, 78), 0);
assert.equal(APP.clampRange(120, 0, 100, 78), 100);

assert.equal(APP.normalizeColor('yellow'), 'yellow');
assert.equal(APP.normalizeColor('GREEN'), 'green');
assert.equal(APP.normalizeColor('cyan'), 'cyan');
assert.equal(APP.normalizeColor('#ffc53d'), 'yellow');
assert.equal(APP.normalizeColor('#ffeb3b'), 'yellow');
assert.equal(APP.normalizeColor('magenta'), 'white');
assert.equal(APP.normalizeColor(null), 'white');
assert.equal(APP.colorHex('yellow'), '#ffc53d');
assert.equal(APP.colorHex('cyan'), '#22d3ee');
assert.equal(APP.colorHex('invalid'), '#ffffff');

assert.equal(APP.normalizeOrigPosition('above'), 'above');
assert.equal(APP.normalizeOrigPosition('ABOVE'), 'above');
assert.equal(APP.normalizeOrigPosition('below'), 'below');
assert.equal(APP.normalizeOrigPosition('side'), 'below');
assert.equal(APP.normalizeOrigPosition(null), 'below');

assert.deepEqual(APP.normalizeAppearance({}), {
  size: 100,
  bgOpacity: 78,
  bgAlpha: 0.78,
  textColor: 'white',
  colorCss: '#ffffff',
  origPosition: 'below',
});
assert.deepEqual(APP.normalizeAppearance({ size: 250, bgOpacity: -5, textColor: 'yellow', origPosition: 'above' }), {
  size: 200,
  bgOpacity: 0,
  bgAlpha: 0,
  textColor: 'yellow',
  colorCss: '#ffc53d',
  origPosition: 'above',
});

// 6) Transkript satır durumu (ui-transcript.js): çevrilmiş vs bekleyen cümle
assert.deepEqual(TRANS_UI.formatRowState({ text: 'Hello', tr: 'Merhaba' }), {
  mainText: 'Merhaba',
  origText: 'Hello',
  showOrig: true,
  pending: false,
});
assert.deepEqual(TRANS_UI.formatRowState({ text: 'Hello', tr: null }), {
  mainText: 'Hello',
  origText: 'Hello',
  showOrig: false,
  pending: true,
});

// 7) Popup saf mantık (popup.js): rozet seçimi, aksiyon kararı, motor soluklaştırma ve hata mesajı
assert.deepEqual(POPUP.popupKeyBadge('gemini', '', { gemini: { state: 'valid' } }, false), {
  visible: false, state: 'missing', msgKey: '', tone: '',
});
assert.deepEqual(POPUP.popupKeyBadge('gemini', '   ', null, true), {
  visible: false, state: 'missing', msgKey: '', tone: '',
});
assert.deepEqual(POPUP.popupKeyBadge('gemini', 'secret-key', { gemini: { state: 'valid' } }, true), {
  visible: true, state: 'testing', msgKey: 'keyStatusTesting', tone: 'gray',
});
assert.deepEqual(POPUP.popupKeyBadge('gemini', 'secret-key', { gemini: { state: 'valid' } }, false), {
  visible: true, state: 'valid', msgKey: 'keyStatusValid', tone: 'green',
});
assert.deepEqual(POPUP.popupKeyBadge('gemini', 'secret-key', { gemini: { state: 'invalid' } }, false), {
  visible: true, state: 'invalid', msgKey: 'keyBadgeInvalid', tone: 'red',
});
assert.deepEqual(POPUP.popupKeyBadge('groq', 'secret-key', { groq: { state: 'quota' } }, false), {
  visible: true, state: 'quota', msgKey: 'keyStatusQuota', tone: 'orange',
});
assert.deepEqual(POPUP.popupKeyBadge('groq', 'secret-key', { groq: { state: 'network' } }, false), {
  visible: true, state: 'network', msgKey: 'keyBadgeNetwork', tone: 'gray',
});
assert.deepEqual(POPUP.popupKeyBadge('gemini', 'secret-key', {}, false), {
  visible: true, state: 'unchecked', msgKey: 'keyStatusUnchecked', tone: 'gray',
});

// Anahtar boş/dolu durumunda aksiyon kararı (paste / blur / test / input)
assert.deepEqual(POPUP.decideKeyAction('  yeni-anahtar ', '', 'paste'), {
  action: 'validate', value: 'yeni-anahtar', shouldSave: true, shouldValidate: true,
});
assert.deepEqual(POPUP.decideKeyAction('yeni-anahtar', '', 'blur'), {
  action: 'validate', value: 'yeni-anahtar', shouldSave: true, shouldValidate: true,
});
assert.deepEqual(POPUP.decideKeyAction('ayni-anahtar', 'ayni-anahtar', 'blur'), {
  action: 'noop', value: 'ayni-anahtar', shouldSave: false, shouldValidate: false,
});
assert.deepEqual(POPUP.decideKeyAction('ayni-anahtar', 'ayni-anahtar', 'test'), {
  action: 'validate', value: 'ayni-anahtar', shouldSave: false, shouldValidate: true,
});
assert.deepEqual(POPUP.decideKeyAction('   ', 'eski-anahtar', 'blur'), {
  action: 'clear', value: '', shouldSave: true, shouldValidate: false,
});
assert.deepEqual(POPUP.decideKeyAction('', '', 'blur'), {
  action: 'clear', value: '', shouldSave: false, shouldValidate: false,
});
assert.deepEqual(POPUP.decideKeyAction('', 'eski-anahtar', 'input'), {
  action: 'clear', value: '', shouldSave: true, shouldValidate: false,
});
assert.deepEqual(POPUP.decideKeyAction('yaziliyor', 'eski-anahtar', 'input'), {
  action: 'noop', value: 'yaziliyor', shouldSave: false, shouldValidate: false,
});

// Çeviri motoru seçeneği soluklaştırma ve "anahtar yok" notu
assert.deepEqual(POPUP.engineOptionState('auto', { geminiKey: '', groqKey: '' }, {}), {
  code: 'auto', labelKey: 'engineAuto', hasKey: true, dim: false, noteKey: '',
});
assert.deepEqual(POPUP.engineOptionState('google', { geminiKey: '', groqKey: '' }, {}), {
  code: 'google', labelKey: 'engineGoogle', hasKey: true, dim: false, noteKey: '',
});
assert.deepEqual(POPUP.engineOptionState('gemini', { geminiKey: '', groqKey: '' }, {}), {
  code: 'gemini', labelKey: 'engineGemini', hasKey: false, dim: true, noteKey: 'engineNoKey',
});
assert.deepEqual(POPUP.engineOptionState('groq', { geminiKey: '', groqKey: 'gsk_test' }, {}), {
  code: 'groq', labelKey: 'engineGroq', hasKey: true, dim: false, noteKey: '',
});

// Seçili motorun son hatası ve anahtar sızdırmama garantisi
const SECRET = 'AIzaSy_SECRET_DO_NOT_LEAK_12345';
const badgeDump = JSON.stringify(POPUP.popupKeyBadge('gemini', SECRET, { gemini: { state: 'invalid' } }, false));
assert.ok(!badgeDump.includes(SECRET), 'popupKeyBadge çıktısında anahtar yer almamalı');
assert.deepEqual(POPUP.formatEngineIssue('gemini', sampleIssues, (k) => tr[k].message), {
  engine: 'Gemini', code: 'quota', msgKey: 'issueQuota', text: 'Gemini: ' + tr.issueQuota.message,
});
assert.equal(POPUP.formatEngineIssue('google', sampleIssues, (k) => tr[k].message), null);

// 8) Döndürülen tüm mesaj anahtarları hem en hem tr messages.json'da tanımlı olmalı
const keysToCheck = [
  'issueNokey', 'issueInvalid', 'issueQuota', 'issueNetwork',
  'issueTimeout', 'issueServer', 'issueMismatch', 'issueUnknown',
  'keyStatusValid', 'keyStatusInvalid', 'keyStatusQuota',
  'keyStatusNetwork', 'keyStatusUnchecked', 'keyStatusMissing', 'searchLanguage', 'langNoMatch', 'engineAutoDesc', 'engineGoogleDesc', 'engineAiDesc', 'btnManageKeys',
  'btnTestKey', 'keyStatusTesting', 'keyBadgeInvalid', 'keyBadgeNetwork', 'engineNoKey',
  'engineAuto', 'engineGoogle', 'engineGemini', 'engineGroq',
  'toastTranslationOn', 'toastTranslationOff', 'btnBack',
  'rowTargetLang', 'navEngine', 'navTranscript', 'navAppearance',
  'noteNoCaptions', 'btnTranslateAll', 'noteCcOff', 'btnRetranslate',
  'rowLearnMode', 'descLearnMode', 'lookupFailed', 'rowSubtitlePosition', 'dragHint', 'btnResetPosition',
  'rowRepoPrivacy', 'rowFontSize', 'rowBgOpacity',
  'rowTextColor', 'colorWhite', 'colorYellow', 'colorGreen', 'colorCyan',
  'rowOrigPosition', 'origPosAbove', 'origPosBelow',
  'searchPlaceholder', 'transcriptEmpty', 'transcriptNoMatch',
  'btnCopy', 'msgCopied', 'btnDownloadSrt', 'btnDownloadTxt',
  'cardGlossaryTitle', 'cardGlossaryDesc', 'placeholderGlossary',
];
for (const k of keysToCheck) {
  assert.ok(en[k] && en[k].message, `en messages.json içinde ${k} eksik`);
  assert.ok(tr[k] && tr[k].message, `tr messages.json içinde ${k} eksik`);
}

// 9) Custom uç nokta (parseCustomEndpoint): https uç nokta kabul edilir ve origin izin deseni doğru üretilir
assert.deepEqual(POPUP.parseCustomEndpoint('https://api.openai.com/v1'), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com/v1',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});
assert.deepEqual(POPUP.parseCustomEndpoint('https://api.openai.com'), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});
assert.deepEqual(POPUP.parseCustomEndpoint('https://my-proxy.internal:8443/v1'), {
  ok: true,
  error: '',
  endpoint: 'https://my-proxy.internal:8443/v1',
  origin: 'https://my-proxy.internal:8443',
  permissionPattern: 'https://my-proxy.internal:8443/*',
});

// 10) Custom uç nokta (parseCustomEndpoint): http://, boş, geçersiz metin reddedilir
assert.deepEqual(POPUP.parseCustomEndpoint('http://api.openai.com/v1'), {
  ok: false, error: 'https_required', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint('ftp://api.openai.com/v1'), {
  ok: false, error: 'https_required', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint(''), {
  ok: false, error: 'empty', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint('   '), {
  ok: false, error: 'empty', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint('///'), {
  ok: false, error: 'empty', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint(null), {
  ok: false, error: 'empty', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint(undefined), {
  ok: false, error: 'empty', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint('not-a-url'), {
  ok: false, error: 'invalid', endpoint: '', origin: '', permissionPattern: '',
});
assert.deepEqual(POPUP.parseCustomEndpoint('https://'), {
  ok: false, error: 'invalid', endpoint: '', origin: '', permissionPattern: '',
});

// 11) Custom uç nokta (parseCustomEndpoint): sondaki / ve fazladan boşluk temizlenir
assert.deepEqual(POPUP.parseCustomEndpoint('  https://api.openai.com/v1/  '), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com/v1',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});
assert.deepEqual(POPUP.parseCustomEndpoint('https://api.openai.com/v1///'), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com/v1',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});
assert.deepEqual(POPUP.parseCustomEndpoint('  https://api.openai.com/v1/chat/completions/  '), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com/v1',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});
assert.deepEqual(POPUP.parseCustomEndpoint('  https://api.openai.com/  '), {
  ok: true,
  error: '',
  endpoint: 'https://api.openai.com',
  origin: 'https://api.openai.com',
  permissionPattern: 'https://api.openai.com/*',
});

// 12) normalizeGeminiModel: bilinmeyen/boş değerde 'fast' döndürür, fast/balanced/quality'yi korur
assert.equal(POPUP.normalizeGeminiModel(null), 'fast');
assert.equal(POPUP.normalizeGeminiModel(undefined), 'fast');
assert.equal(POPUP.normalizeGeminiModel(''), 'fast');
assert.equal(POPUP.normalizeGeminiModel('   '), 'fast');
assert.equal(POPUP.normalizeGeminiModel('unknown'), 'fast');
assert.equal(POPUP.normalizeGeminiModel('ultra'), 'fast');
assert.equal(POPUP.normalizeGeminiModel('pro'), 'fast');
assert.equal(POPUP.normalizeGeminiModel('fast'), 'fast');
assert.equal(POPUP.normalizeGeminiModel('balanced'), 'balanced');
assert.equal(POPUP.normalizeGeminiModel('quality'), 'quality');
assert.equal(POPUP.normalizeGeminiModel('FAST'), 'fast');
assert.equal(POPUP.normalizeGeminiModel('Balanced'), 'balanced');
assert.equal(POPUP.normalizeGeminiModel('QUALITY'), 'quality');

// 13) custom alanlarının görünürlüğü yalnızca motor 'custom' iken (ilgili fonksiyon varsa)
assert.equal(POPUP.shouldShowCustomFields('custom'), true);
assert.equal(POPUP.shouldShowCustomFields('CUSTOM'), true);
assert.equal(POPUP.shouldShowCustomFields('gemini'), false);
assert.equal(POPUP.shouldShowCustomFields('groq'), false);
assert.equal(POPUP.shouldShowCustomFields('auto'), false);
assert.equal(POPUP.shouldShowCustomFields('google'), false);
assert.equal(POPUP.shouldShowCustomFields(''), false);
assert.equal(POPUP.shouldShowCustomFields(null), false);
assert.equal(POPUP.shouldShowCustomFields(undefined), false);

assert.equal(POPUP.shouldShowGeminiQuality('gemini'), true);
assert.equal(POPUP.shouldShowGeminiQuality('GEMINI'), true);
assert.equal(POPUP.shouldShowGeminiQuality('custom'), false);
assert.equal(POPUP.shouldShowGeminiQuality('groq'), false);
assert.equal(POPUP.shouldShowGeminiQuality('auto'), false);
assert.equal(POPUP.shouldShowGeminiQuality(null), false);

assert.deepEqual(POPUP.engineOptionState('custom', { customKey: 'sk-test' }, {}), {
  code: 'custom', labelKey: 'engineCustom', hasKey: true, dim: false, noteKey: '',
});
assert.deepEqual(POPUP.engineOptionState('custom', { customKey: '' }, {}), {
  code: 'custom', labelKey: 'engineCustom', hasKey: false, dim: true, noteKey: 'engineNoKey',
});
assert.deepEqual(POPUP.popupKeyBadge('custom', 'sk-test', { custom: { state: 'permission' } }, false), {
  visible: true, state: 'permission', msgKey: 'keyBadgePermission', tone: 'orange',
});

// 14) Terim sözlüğü ayrıştırma (parseGlossaryText): kırpma, = ayırma, boş satır, ≤60 karakter, <> temizliği, 50 sınırı, yineleme
// a) = ayırma: dst yoksa olduğu gibi bırak ({ src }), varsa { src, dst }
assert.deepEqual(POPUP.parseGlossaryText('framework'), [{ src: 'framework' }]);
assert.deepEqual(POPUP.parseGlossaryText('framework = çerçeve'), [{ src: 'framework', dst: 'çerçeve' }]);
assert.deepEqual(POPUP.parseGlossaryText('framework ='), [{ src: 'framework' }]);
assert.deepEqual(POPUP.parseGlossaryText('framework =   '), [{ src: 'framework' }]);
assert.deepEqual(POPUP.parseGlossaryText('formula = a = b'), [{ src: 'formula', dst: 'a = b' }]);

// b) kırpma: baştaki, sondaki ve = etrafındaki boşluklar kırpılır
assert.deepEqual(POPUP.parseGlossaryText('   machine learning   =   makine öğrenimi   '), [
  { src: 'machine learning', dst: 'makine öğrenimi' },
]);
assert.deepEqual(POPUP.parseGlossaryText('  \tReact\t  '), [{ src: 'React' }]);

// c) boş satır: ardışık ve baştaki/sondaki boş satırlar atılır, boş/geçersiz girdide []
assert.deepEqual(POPUP.parseGlossaryText('\n\n  \nframework = çerçeve\n\n\nlibrary\n   \n\n'), [
  { src: 'framework', dst: 'çerçeve' },
  { src: 'library' },
]);
assert.deepEqual(POPUP.parseGlossaryText(''), []);
assert.deepEqual(POPUP.parseGlossaryText('   \n  \t  \n  '), []);
assert.deepEqual(POPUP.parseGlossaryText(null), []);
assert.deepEqual(POPUP.parseGlossaryText(undefined), []);

// d) alan ≤60 karakter: 60 karakterden uzun src ve dst kırpılır
const longSrc = 'a'.repeat(80);
const longDst = 'b'.repeat(80);
assert.deepEqual(POPUP.parseGlossaryText(`${longSrc} = ${longDst}`), [
  { src: 'a'.repeat(60), dst: 'b'.repeat(60) },
]);

// e) <> temizliği: < ve > karakterleri temizlenir, boş kalırsa satır/dst atılır
assert.deepEqual(POPUP.parseGlossaryText('<Kubernetes> = <K8s>'), [{ src: 'Kubernetes', dst: 'K8s' }]);
assert.deepEqual(POPUP.parseGlossaryText('<FastAPI>'), [{ src: 'FastAPI' }]);
assert.deepEqual(POPUP.parseGlossaryText('<<<Vue>>> = >>>UI<<<'), [{ src: 'Vue', dst: 'UI' }]);
assert.deepEqual(POPUP.parseGlossaryText('<> = hedef'), []);
assert.deepEqual(POPUP.parseGlossaryText('kaynak = <>'), [{ src: 'kaynak' }]);

// f) 50 sınırı: 50'den fazla kayıt girildiğinde ilk 50'si alınır
const sixtyLines = Array.from({ length: 60 }, (_, i) => `term${i} = val${i}`).join('\n');
const parsed50 = POPUP.parseGlossaryText(sixtyLines);
assert.equal(parsed50.length, 50, 'En fazla 50 kayıt alınmalı');
assert.equal(parsed50[0].src, 'term0');
assert.equal(parsed50[49].src, 'term49');

// g) yineleme: yinelenen src tek kayıt olarak korunur (ilk kayıt kalır)
assert.deepEqual(POPUP.parseGlossaryText('framework = çerçeve\nframework = çatı\nFRAMEWORK = başka'), [
  { src: 'framework', dst: 'çerçeve' },
]);

// 15) Terim sözlüğü metne dönüştürme ve gidiş-dönüş (glossaryToText)
assert.equal(
  POPUP.glossaryToText([{ src: 'framework' }, { src: 'library', dst: 'kütüphane' }]),
  'framework\nlibrary = kütüphane'
);
assert.equal(POPUP.glossaryToText([]), '');
assert.equal(POPUP.glossaryToText(null), '');
assert.equal(POPUP.glossaryToText(undefined), '');

// Gidiş-dönüş (round-trip): parse -> toText -> parse ve toText -> parse -> toText
const testEntries = [
  { src: 'Kubernetes' },
  { src: 'FastAPI', dst: 'HızlıAPI' },
  { src: 'Prompt Engineering', dst: 'İstem Mühendisliği' },
];
const textFromEntries = POPUP.glossaryToText(testEntries);
assert.deepEqual(POPUP.parseGlossaryText(textFromEntries), testEntries);
assert.equal(POPUP.glossaryToText(POPUP.parseGlossaryText(textFromEntries)), textFromEntries);

// 16) Terim sözlüğü sayacı (formatGlossaryCount / updateGlossaryCounter)
assert.equal(POPUP.formatGlossaryCount(0), '0/50');
assert.equal(POPUP.formatGlossaryCount(5), '5/50');
assert.equal(POPUP.formatGlossaryCount(50), '50/50');
assert.equal(POPUP.formatGlossaryCount(null), '0/50');
assert.equal(POPUP.formatGlossaryCount(-3), '0/50');

const mockEl = { textContent: '' };
const counterRes = POPUP.updateGlossaryCounter(mockEl, 12, 50);
assert.equal(counterRes, '12/50');
assert.equal(mockEl.textContent, '12/50');

// popup-glossary modül kontrolü
const GLOSS = require(ext('popup-glossary.js'));
assert.equal(typeof GLOSS.parseGlossaryText, 'function');
assert.equal(typeof GLOSS.glossaryToText, 'function');
assert.equal(typeof GLOSS.updateGlossaryCounter, 'function');

// 17) 8 dilin tamamında yeni anahtarlar (noteNoCaptions, btnTranslateAll) tanımlı ve eski anahtarlar (navAdvanced, rowVersion) kaldırılmış olmalı
const ALL_LOCALES = ['en', 'tr', 'de', 'es', 'fr', 'pt_BR', 'ru', 'ar'];
for (const loc of ALL_LOCALES) {
  const dict = JSON.parse(fs.readFileSync(ext(`_locales/${loc}/messages.json`), 'utf8'));
  assert.ok(dict.noteNoCaptions && dict.noteNoCaptions.message, `${loc} içinde noteNoCaptions eksik`);
  assert.ok(dict.btnTranslateAll && dict.btnTranslateAll.message, `${loc} içinde btnTranslateAll eksik`);
  assert.equal(dict.navAdvanced, undefined, `${loc} içinde navAdvanced silinmiş olmalı`);
  assert.equal(dict.rowVersion, undefined, `${loc} içinde rowVersion silinmiş olmalı`);
}
assert.equal(en.noteNoCaptions.message, 'This video has no captions, so there is nothing to translate.');
assert.equal(tr.noteNoCaptions.message, 'Bu videoda altyazı yok, çevrilecek bir şey bulunamadı.');
assert.equal(en.btnTranslateAll.message, 'Translate all');
assert.equal(tr.btnTranslateAll.message, 'Tümünü çevir');

// Hafif DOM taklidi: ui-pages, ui-transcript ve ui.js davranış testleri için
function createMockDocument() {
  let activeElement = null;
  function matchPart(node, sel) {
    const s = sel.trim();
    if (!s || node.isFragment) return false;
    if (s.startsWith('.')) return node.classList.contains(s.slice(1));
    if (s.startsWith('#')) return node.id === s.slice(1);
    const attrM = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (attrM) return node.getAttribute(attrM[1]) === attrM[2];
    return node.tagName === s.toUpperCase();
  }
  function matches(node, selector) {
    return String(selector).split(',').some((part) => matchPart(node, part));
  }
  function makeNode(tag, isFragment) {
    const classes = new Set();
    const attrs = {};
    const listeners = {};
    const node = {
      isFragment: Boolean(isFragment),
      tagName: String(tag || '').toUpperCase(),
      id: '',
      textContent: '',
      hidden: false,
      disabled: false,
      tabIndex: -1,
      type: '',
      value: '',
      checked: false,
      href: '',
      target: '',
      rel: '',
      title: '',
      style: {},
      dataset: {},
      parentElement: null,
      children: [],
      isConnected: true,
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      classList: {
        add: (...cs) => cs.forEach((c) => c && classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          const next = force !== undefined ? Boolean(force) : !classes.has(c);
          if (next) classes.add(c); else classes.delete(c);
          return next;
        },
      },
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === 'class') node.className = v;
        if (k === 'id') node.id = String(v);
      },
      getAttribute(k) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) return attrs[k];
        if (k.startsWith('data-')) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          if (Object.prototype.hasOwnProperty.call(node.dataset, camel)) return String(node.dataset[camel]);
        }
        return null;
      },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
      appendChild(child) {
        if (!child) return child;
        if (child.isFragment) {
          for (const c of [...child.children]) node.appendChild(c);
          child.children = [];
          return child;
        }
        if (child.parentElement) {
          const idx = child.parentElement.children.indexOf(child);
          if (idx >= 0) child.parentElement.children.splice(idx, 1);
        }
        child.parentElement = node;
        node.children.push(child);
        return child;
      },
      append(...kids) { kids.forEach((k) => { if (k != null) node.appendChild(typeof k === 'string' ? makeNode('span') : k); }); },
      prepend(...kids) {
        const existing = [...node.children];
        node.children = [];
        for (const c of existing) c.parentElement = null;
        node.append(...kids, ...existing);
      },
      closest(selector) {
        for (let cur = node; cur; cur = cur.parentElement) if (matches(cur, selector)) return cur;
        return null;
      },
      get nextSibling() {
        if (!node.parentElement) return null;
        const idx = node.parentElement.children.indexOf(node);
        return idx >= 0 && idx + 1 < node.parentElement.children.length ? node.parentElement.children[idx + 1] : null;
      },
      replaceChildren(...kids) {
        for (const c of node.children) c.parentElement = null;
        node.children = [];
        node.append(...kids);
      },
      insertBefore(child, ref) {
        const idx = ref ? node.children.indexOf(ref) : -1;
        node.appendChild(child);
        if (idx >= 0) {
          node.children.pop();
          node.children.splice(idx, 0, child);
        }
        return child;
      },
      remove() {
        if (node.parentElement) {
          const idx = node.parentElement.children.indexOf(node);
          if (idx >= 0) node.parentElement.children.splice(idx, 1);
          node.parentElement = null;
        }
      },
      contains(other) {
        for (let cur = other; cur; cur = cur.parentElement) if (cur === node) return true;
        return false;
      },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      removeEventListener(ev, fn) {
        if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
      },
      dispatch(ev, extra) {
        const e = Object.assign({ type: ev, target: node, stopPropagation() {}, preventDefault() {} }, extra);
        for (const fn of (listeners[ev] || [])) fn(e);
      },
      click() { node.dispatch('click'); },
      focus() { activeElement = node; },
      scrollIntoView() {},
      querySelectorAll(selector) {
        const out = [];
        (function walk(parent) {
          for (const ch of parent.children) {
            if (matches(ch, selector)) out.push(ch);
            walk(ch);
          }
        })(node);
        return out;
      },
      querySelector(selector) { return node.querySelectorAll(selector)[0] || null; },
    };
    return node;
  }
  const body = makeNode('body');
  return {
    body,
    get activeElement() { return activeElement; },
    set activeElement(v) { activeElement = v; },
    createElement: (tag) => makeNode(tag, false),
    createElementNS: (_ns, tag) => makeNode(tag, false),
    createDocumentFragment: () => makeNode('#fragment', true),
    addEventListener() {},
    querySelector: (s) => body.querySelector(s),
    getElementById: (id) => body.querySelector('#' + id),
  };
}

// 18) Gelişmiş (advanced) sayfası kaldırılmış, ana sayfa altında .ytr-footer var ve yedek sürüm boş
require(ext('transcript.js'));
globalThis.document = createMockDocument();
globalThis.YTR.t = (k, subs) => (subs && subs.length ? `${k}:${subs.join(',')}` : k);
globalThis.YTR.LANGS = ['tr', 'en', 'de'];

const settingsState = { enabled: true, target: 'tr', engine: 'auto', geminiModel: 'balanced', showOriginal: true, size: 100 };
const setCalls = [];
const builtPages = UI.build({
  getSettings: () => settingsState,
  setSetting: (k, v) => { settingsState[k] = v; setCalls.push([k, v]); },
  getLocalState: () => ({ keyStatus: {}, lastIssues: [] }),
  showPage: () => {},
  getTargetName: (c) => c.toUpperCase(),
  refs: {},
});

assert.equal(builtPages.pages.advanced, undefined, 'advanced sayfası oluşturulmamalı');
assert.ok(!builtPages.pages.main.children.some((n) => n.dataset && n.dataset.subpage === 'advanced'), 'ana menüde advanced satırı olmamalı');

const footerEl = builtPages.pages.main.querySelector('.ytr-footer');
assert.ok(footerEl, 'ana sayfanın altında .ytr-footer bulunmalı');
const verNode = footerEl.querySelector('.ytr-footer-ver');
assert.equal(verNode.textContent, '', 'sabit 0.5.2 yerine yedek sürüm boş metin olmalı');
assert.equal(verNode.hidden, true);
const kbdNode = footerEl.querySelector('.ytr-footer-kbd');
assert.equal(kbdNode.textContent, 'Alt+Shift+T');
assert.equal(kbdNode.title, 'shortcutNote');
const linkNode = footerEl.querySelector('.ytr-footer-link');
assert.equal(linkNode.getAttribute('role'), 'menuitem');
assert.equal(linkNode.target, '_blank');
assert.equal(linkNode.rel, 'noopener noreferrer');
assert.equal(linkNode.textContent, 'rowRepoPrivacy ↗');

// 19) Dil seçimi pickTarget sözleşmesi ve Gemini kalite düğmeleri erişilebilirliği
const langRadios = builtPages.pages.lang.querySelectorAll('[role="menuitemradio"]');
assert.equal(langRadios.length, 3);
langRadios[2].click(); // pickTarget yokken setSetting('target', 'de')
assert.deepEqual(setCalls[setCalls.length - 1], ['target', 'de']);

let pickedLang = '';
let refreshCount = 0;
globalThis.YTR.pickTarget = (code) => { pickedLang = code; };
globalThis.YTR.refreshUI = () => { refreshCount++; };
const prevCallsLen = setCalls.length;
langRadios[1].click(); // pickTarget varken onu çağırır ve refreshUI tetikler
assert.equal(pickedLang, 'en');
assert.equal(refreshCount, 1);
assert.equal(setCalls.length, prevCallsLen, 'pickTarget varken setSetting doğrudan çağrılmamalı');
delete globalThis.YTR.pickTarget;
delete globalThis.YTR.refreshUI;

const qBtns = builtPages.pages.engine.querySelectorAll('.ytr-quality-btn');
assert.equal(qBtns.length, 3);
for (const qb of qBtns) assert.equal(qb.getAttribute('role'), 'menuitemradio');
builtPages.refreshPages('tr', 'google');
assert.equal(builtPages.pages.engine.querySelector('.ytr-quality-row').hidden, true);
builtPages.refreshPages('tr', 'gemini');
assert.equal(builtPages.pages.engine.querySelector('.ytr-quality-row').hidden, false);
assert.equal(qBtns[0].getAttribute('aria-checked'), 'false');
assert.equal(qBtns[1].getAttribute('aria-checked'), 'true');
assert.equal(qBtns[2].getAttribute('aria-checked'), 'false');

// 20) Transkript sayfası: btnTranslateAll, onTranscriptUpdate, showOriginal ve isListening temizliği
let trState = {
  sentences: [
    { s: 0, e: 1000, text: 'Hello', tr: 'Merhaba' },
    { s: 1000, e: 2000, text: 'World', tr: '' },
  ],
  sl: 'en',
  title: 'Demo Video - YouTube',
  target: 'de',
  progress: null,
};
let translateAllCalled = 0;
globalThis.YTR.getTranscript = () => trState;
globalThis.YTR.translateAll = () => {
  translateAllCalled++;
  trState.progress = { total: 2, done: 1, failed: 0, active: true, all: true };
};

const transBuilt = TRANS_UI.build({
  getSettings: () => settingsState,
  showPage: () => {},
});
assert.equal(transBuilt.isListening, undefined, 'kullanılmayan isListening silinmiş olmalı');
transBuilt.setActive(true);

const trAllBtn = transBuilt.page.querySelector('.ytr-translate-all-btn');
assert.ok(trAllBtn, 'btnTranslateAll düğmesi bulunmalı');
assert.equal(trAllBtn.hidden, false, 'çevrilmemiş cümle varken görünür olmalı');
assert.equal(trAllBtn.disabled, false);
assert.equal(trAllBtn.textContent, 'btnTranslateAll');

trAllBtn.click();
assert.equal(translateAllCalled, 1);
assert.equal(trAllBtn.disabled, true, 'progress.all && progress.active iken devre dışı olmalı');
assert.equal(trAllBtn.textContent, '1/2', 'çevrilen/toplam cümle sayısını göstermeli');

// Cümlelerin tamamı çevrilip onTranscriptUpdate tetiklenince düğme gizlenmeli
trState.sentences[1].tr = 'Dünya';
trState.progress = { total: 2, done: 2, failed: 0, active: false, all: true };
globalThis.YTR.onTranscriptUpdate();
assert.equal(trAllBtn.hidden, true, 'tüm cümleler çevrilince gizlenmeli');

// Kopyala/SRT/TXT: showOriginal açıkken 'both', kapalıyken 'translation'; dosya adında getTranscript().target öncelikli
const downloads = [];
const origBlob = globalThis.Blob;
const origURL = globalThis.URL;
globalThis.Blob = class MockBlob { constructor(parts) { this.text = parts.join(''); } };
globalThis.URL = Object.assign({}, origURL, {
  createObjectURL: (b) => { downloads.push({ content: b.text }); return 'blob:mock'; },
  revokeObjectURL: () => {},
});
const origCreateEl = globalThis.document.createElement;
globalThis.document.createElement = (tag) => {
  const n = origCreateEl(tag);
  if (tag === 'a') n.click = () => { if (downloads.length) downloads[downloads.length - 1].filename = n.download; };
  return n;
};
const origSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn) => { fn(); return 0; };
const actionBtns = transBuilt.page.querySelectorAll('.ytr-action-btn');
const byLabel = (k) => Array.from(actionBtns).find((b) => b.textContent === k);
const srtBtnEl = byLabel('btnDownloadSrt');
// "Yeniden çevir" ns.retranslate'i çağırır
let retranslated = 0;
globalThis.YTR.retranslate = () => { retranslated++; };
byLabel('btnRetranslate').click();
assert.equal(retranslated, 1);
settingsState.showOriginal = true;
srtBtnEl.click();
assert.equal(downloads[0].filename, 'Demo_Video.de.srt', 'getTranscript().target dosya adında kullanılmalı');
assert.ok(downloads[0].content.includes('Merhaba\nHello'), 'showOriginal açıkken both kipi kullanılmalı');

settingsState.showOriginal = false;
trState.target = '';
srtBtnEl.click();
assert.equal(downloads[1].filename, 'Demo_Video.de.srt');
assert.ok(!downloads[1].content.includes('Hello'), 'showOriginal kapalıyken yalnızca çeviri kipi kullanılmalı');
globalThis.setTimeout = origSetTimeout;
globalThis.document.createElement = origCreateEl;
globalThis.Blob = origBlob;
globalThis.URL = origURL;

// 21) ui.js: getTarget kullanımı, noteNoCaptions notu ve gizli ata filtrelemesi (getActiveMenuItems)
const player = globalThis.document.createElement('div');
player.id = 'movie_player';
const rightControls = globalThis.document.createElement('div');
rightControls.className = 'ytp-right-controls';
player.appendChild(rightControls);
globalThis.document.body.appendChild(player);

const origSetInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
require(ext('ui.js'));
globalThis.YTR.getTarget = () => 'fr';
globalThis.YTR.initUI(() => ({ enabled: true, target: 'tr', engine: 'google', geminiModel: 'fast' }), () => {});
globalThis.setInterval = origSetInterval;

const btnEl = rightControls.querySelector('.ytr-btn');
assert.equal(btnEl.querySelector('text').textContent, 'FR', 'düğme ikonu ns.getTarget dil kodunu göstermeli');
assert.ok(btnEl.title.includes('French'), 'düğme başlığı ns.getTarget dil adını kullanmalı');

globalThis.YTR.setNote('noteNoCaptions');
const panelEl = player.querySelector('.ytr-panel');
assert.equal(panelEl.querySelector('.ytr-note').textContent, 'noteNoCaptions');

// Motor google iken geminiQualityRow gizlidir; engine sayfasında ArrowUp odaklaması gizli kalite düğmelerine girmemeli
btnEl.dispatch('contextmenu');
const engNav = panelEl.querySelector('[data-subpage="engine"]');
engNav.click();
assert.notEqual(globalThis.document.activeElement.className.includes('ytr-quality-btn'), true);
panelEl.dispatch('keydown', { key: 'End' });
assert.equal(
  globalThis.document.activeElement.classList.contains('ytr-quality-btn'),
  false,
  'gizli geminiQualityRow içindeki kalite düğmeleri getActiveMenuItems listesine girmemeli'
);

// Durum satırı: kapalı > ilerleme > bölüm hatası > motor hatası > hazır > boşta
const view = globalThis.YTR.statusView;
assert.equal(view(false, { total: 5, done: 1, active: true }, 'Google').state, 'off');
assert.deepEqual(view(true, { total: 5, done: 1, failed: 0, active: true }, ''), { state: 'busy', key: 'progressTranslating', subs: ['1', '5'] });
assert.equal(view(true, { total: 5, done: 1, failed: 2, active: false }, 'Google').state, 'error');
assert.equal(view(true, null, '', 'boom').key, 'statusError');
assert.equal(view(true, { total: 5, done: 3, failed: 0, active: false }, 'Google').state, 'ok');
assert.equal(view(true, null, '').state, 'idle');

// Dil araması: aksan, büyük harf ve kod
const names = { tr: 'Turkish (Türkçe)', de: 'German (Deutsch)', id: 'Indonesian' };
const find = (q) => UI.matchLangs(Object.keys(names), (c) => names[c], q);
assert.deepEqual(find('TURKCE'), ['tr']);
assert.deepEqual(find('de'), ['de']);
assert.deepEqual(find(''), ['tr', 'de', 'id']);
assert.deepEqual(find('zzz'), []);

delete globalThis.document;

console.log('21/21 arayüz testi geçti');
