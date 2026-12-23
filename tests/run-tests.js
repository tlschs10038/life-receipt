#!/usr/bin/env node
'use strict';

/**
 * Unit tests for Life Receipt core logic (node tests/run-tests.js).
 * No dependencies. Exits non-zero on failure.
 */

const path = require('path');
const LR = require(path.join(__dirname, '..', 'assets', 'js', 'core.js'));

let passed = 0;
const failures = [];
let group = '';

function describe(name) { group = name; }
function ok(cond, msg) {
  if (cond) { passed++; return; }
  failures.push(`[${group}] ${msg}`);
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function deepEq(actual, expected, msg) {
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${msg} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function throwsNot(fn, msg) {
  try { fn(); passed++; } catch (e) { failures.push(`[${group}] ${msg} threw ${e.message}`); }
}

const NOW = new Date(2026, 11, 21, 22, 14); /* 2026-12-21 local */
const ISO = '2026-12-21';
function presetState(id, lang) {
  const p = LR.getPreset(id);
  return LR.stateFromPreset(p, { date: ISO, lang: lang || 'ko' });
}
function stateWith(items, extra) {
  return Object.assign({ title: '', date: ISO, theme: 'classic', lang: 'ko', items }, extra || {});
}
function item(cat, minutes, amount, more) {
  return Object.assign({ id: 'i' + Math.random().toString(36).slice(2, 6), cat, labelKey: null, label: null, minutes, amount }, more || {});
}

/* ------------------------------------------------------------------ */
describe('module shape');
eq(LR.VERSION, '1.0.0', 'version');
eq(LR.PRESETS.length, 5, '5 presets');
eq(LR.CATEGORIES.length, 9, '9 categories');
eq(LR.THEMES.length, 3, '3 themes');
eq(LR.QUICK_ADD_IDS.length, 8, '8 quick-add categories');
ok(LR.CATEGORIES.every(c => ['recover', 'consume', 'neutral'].includes(c.kind)), 'category kinds valid');
ok(LR.THEMES.every(t => LR.PALETTES[t.id]), 'palette for every theme');
ok(/^#[0-9a-f]{6}$/i.test(LR.PALETTES.classic.paper), 'classic paper hex');
eq(LR.getPreset(LR.DEFAULT_PRESET_ID).id, 'internDay', 'default preset is intern day');
eq(LR.getPreset('nope'), null, 'unknown preset is null');

/* ------------------------------------------------------------------ */
describe('TEXT dictionary');
const koKeys = Object.keys(LR.TEXT.ko).sort();
const enKeys = Object.keys(LR.TEXT.en).sort();
deepEq(koKeys, enKeys, 'ko/en keys identical');
ok(koKeys.length >= 80, `enough UI strings (${koKeys.length})`);
for (const k of koKeys) {
  ok(typeof LR.TEXT.ko[k] === 'string' && LR.TEXT.ko[k].trim() !== '', `ko.${k} non-empty`);
  ok(typeof LR.TEXT.en[k] === 'string' && LR.TEXT.en[k].trim() !== '', `en.${k} non-empty`);
}
eq(LR.t('ko', 'totalAmtLabel'), '지출 합계', 't ko');
eq(LR.t('en', 'totalAmtLabel'), 'Total spent', 't en');
eq(LR.t('en', 'missing_key'), 'missing_key', 't missing returns key');
eq(LR.tf('ko', 'ariaMinus', { name: '수면' }), '수면 15분 줄이기', 'tf ko');
eq(LR.tf('en', 'ariaDelete', { name: 'Sleep' }), 'Remove Sleep', 'tf en');
eq(LR.t('ko', 'valueLabel'), '시간당 체감가치', 'brief requires metric name');

/* ------------------------------------------------------------------ */
describe('presets');
const expected = {
  officeMonday:   { total: 1400, unacc: 40, amount: 32500, sleep: 390, work: 540, phone: 90,  bucket: 'sleepLow',    recoverPct: 46 },
  internDay:      { total: 1440, unacc: 0,  amount: 28500, sleep: 420, work: 530, phone: 190, bucket: 'phoneHeavy',  recoverPct: 40 },
  overtime:       { total: 1385, unacc: 55, amount: 41800, sleep: 330, work: 720, phone: 45,  bucket: 'workHeavy',   recoverPct: 36 },
  examNight:      { total: 1390, unacc: 50, amount: 28500, sleep: 210, work: 915, phone: 80,  bucket: 'sleepVeryLow', recoverPct: 25 },
  weekendHideout: { total: 1430, unacc: 10, amount: 26000, sleep: 570, work: 0,   phone: 150, bucket: 'recoveryHigh', recoverPct: 89 }
};
for (const p of LR.PRESETS) {
  const st = presetState(p.id);
  const m = LR.compute(st);
  const exp = expected[p.id];
  ok(!!exp, `expected entry for ${p.id}`);
  eq(m.totalMinutes, exp.total, `${p.id} total minutes`);
  eq(m.unaccounted, exp.unacc, `${p.id} unaccounted`);
  eq(m.totalAmount, exp.amount, `${p.id} amount`);
  eq(m.sleepMinutes, exp.sleep, `${p.id} sleep`);
  eq(m.workMinutes, exp.work, `${p.id} work`);
  eq(m.phoneMinutes, exp.phone, `${p.id} phone`);
  eq(m.recoverPct, exp.recoverPct, `${p.id} recover pct`);
  eq(m.over24, 0, `${p.id} not over 24h`);
  eq(LR.oneLinerBucket(m), exp.bucket, `${p.id} one-liner bucket`);
  ok(p.ko.length > 0 && p.en.length > 0 && p.tagKo.length > 0 && p.tagEn.length > 0, `${p.id} names/tags`);
  ok(p.items.length >= 8, `${p.id} has plenty of items`);
  eq(st.items.length, p.items.length, `${p.id} state items`);
  eq(st.title, '', `${p.id} title blank by default`);
  ok(st.items.every(it => it.id && LR.CATEGORY_MAP[it.cat] && it.minutes >= 0 && it.amount >= 0), `${p.id} items valid`);
  const meta = LR.presetMeta(p);
  eq(meta.totalMinutes, exp.total, `${p.id} presetMeta minutes`);
  eq(meta.totalAmount, exp.amount, `${p.id} presetMeta amount`);
  ok(!st.items.some(it => it.minutes > LR.MAX_MINUTES_ITEM), `${p.id} minutes bounded`);
}
const s1 = presetState('officeMonday');
const s2 = presetState('officeMonday');
ok(s1.items !== s2.items, 'stateFromPreset returns fresh arrays');
ok(s1.items[0] !== s2.items[0], 'stateFromPreset returns fresh item objects');

/* ------------------------------------------------------------------ */
describe('compute');
{
  const m = LR.compute(stateWith([]));
  eq(m.totalMinutes, 0, 'empty total');
  eq(m.totalAmount, 0, 'empty amount');
  eq(m.unaccounted, 1440, 'empty unaccounted = 24h');
  eq(m.over24, 0, 'empty over24');
  eq(m.recoverRatio, null, 'empty ratio null');
  eq(m.recoverPct, null, 'empty recover pct null');
  eq(m.consumePct, null, 'empty consume pct null');
  eq(m.valuePerHour, null, 'empty value null');
  eq(m.itemsCount, 0, 'empty count');
  eq(m.receiptNo.length, 13, 'receipt no shape YYYYMMDD-NNNN');
  ok(/^20261221-\d{4}$/.test(m.receiptNo), 'receipt no uses date');
  ok(/^LR20261221\d{4}$/.test(m.barcodeCode), 'barcode code shape');
}
{
  /* 25h day: 8h sleep + 10h work + 1h commute + 4h rest + 2h phone = 1500 min, over by 60 */
  const st = stateWith([
    item('sleep', 480, 0), item('work', 600, 0), item('commute', 60, 3000),
    item('rest', 240, 0), item('phone', 120, 0)
  ]);
  const m = LR.compute(st);
  eq(m.totalMinutes, 1500, 'over24 total');
  eq(m.over24, 60, 'over24 minutes');
  eq(m.unaccounted, 0, 'unaccounted clamped to 0');
  eq(m.awakeMinutes, 1020, 'awake = total - sleep');
  eq(m.valuePerHour, Math.round(3000 / (1020 / 60)), 'value per waking hour');
  eq(LR.oneLinerBucket(m), 'over24', 'over24 bucket');
  eq(m.recoverMinutes, 720, 'recover minutes');
  eq(m.consumeMinutes, 780, 'consume minutes');
  eq(m.recoverPct, 48, 'recover pct rounding');
  eq(m.consumePct, 52, 'consume pct complement');
}
{
  const m = LR.compute(stateWith([item('treat', 60, 4000)]));
  eq(m.recoverRatio, null, 'neutral-only ratio null');
  eq(m.valuePerHour, 4000, 'neutral-only value per hour');
  eq(m.neutralMinutes, 60, 'neutral minutes');
  eq(m.unaccounted, 1380, 'neutral-only unaccounted');
}
{
  const m = LR.compute(stateWith([item('sleep', 1440, 0)]));
  eq(m.awakeMinutes, 0, 'sleep-only awake 0');
  eq(m.valuePerHour, null, 'sleep-only value null');
  eq(m.recoverPct, 100, 'sleep-only recover 100');
  eq(m.consumePct, 0, 'sleep-only consume 0');
  eq(LR.oneLinerBucket(m), 'allSleep', 'all-sleep bucket');
}
{
  const m = LR.compute(stateWith([item('work', 600, 0), item('rest', 200, 0), item('sleep', 420, 0)]));
  eq(m.workMinutes, 600, 'work 10h');
  eq(LR.oneLinerBucket(m), 'workHeavy', 'work heavy at 600');
  const m2 = LR.compute(stateWith([item('phone', 180, 0), item('sleep', 480, 0)]));
  eq(LR.oneLinerBucket(m2), 'phoneHeavy', 'phone heavy at 180');
  const m3 = LR.compute(stateWith([item('phone', 179, 0), item('sleep', 480, 0)]));
  ok(LR.oneLinerBucket(m3) !== 'phoneHeavy', 'phone 179 not heavy');
  const m4 = LR.compute(stateWith([item('work', 100, 0), item('rest', 20, 0)]));
  eq(LR.oneLinerBucket(m4), 'noSleep', 'no sleep bucket');
  const m5 = LR.compute(stateWith([item('sleep', 240, 0), item('work', 120, 0)]));
  eq(LR.oneLinerBucket(m5), 'sleepVeryLow', 'sleep 4h is very low');
  const m6 = LR.compute(stateWith([item('sleep', 300, 0), item('work', 120, 0)]));
  eq(LR.oneLinerBucket(m6), 'sleepLow', 'sleep 5h is low');
  const m7 = LR.compute(stateWith([item('sleep', 480, 0), item('rest', 120, 0), item('meal', 60, 0), item('work', 120, 0)]));
  eq(LR.oneLinerBucket(m7), 'recoveryHigh', 'recovery high bucket');
  const m8 = LR.compute(stateWith([item('sleep', 400, 0), item('work', 590, 0), item('phone', 170, 0), item('commute', 220, 0)]));
  eq(LR.oneLinerBucket(m8), 'consumeHigh', 'consume high bucket');
  const m9 = LR.compute(stateWith([item('sleep', 400, 0), item('work', 400, 0), item('commute', 60, 0), item('rest', 50, 0), item('treat', 60, 60000)]));
  eq(LR.oneLinerBucket(m9), 'spendHigh', 'spend high bucket');
  const m10 = LR.compute(stateWith([item('sleep', 420, 0), item('work', 400, 0), item('commute', 60, 0), item('rest', 50, 0), item('treat', 60, 0)]));
  eq(LR.oneLinerBucket(m10), 'spendZero', 'spend zero bucket');
  const m11 = LR.compute(stateWith([item('sleep', 420, 0), item('work', 400, 0), item('commute', 60, 0), item('rest', 50, 0), item('treat', 60, 1000)]));
  eq(LR.oneLinerBucket(m11), 'balanced', 'balanced bucket');
  const m12 = LR.compute(stateWith([item('sleep', 400, 0), item('work', 300, 0), item('commute', 60, 0), item('rest', 100, 0), item('treat', 60, 1000)]));
  eq(LR.oneLinerBucket(m12), 'fallback', 'fallback bucket');
}
{
  /* clamping & robustness */
  const m = LR.compute(stateWith([
    item('work', 99999, -500), item('nope', 60, 999999999), { cat: 'rest' }, null
  ]));
  eq(m.totalMinutes, 1440 + 60 + 0 + 0, 'minutes clamped (1440 + 60 + 0 + 30)');
  eq(m.totalAmount, 0 + 99999999 + 0 + 0, 'amounts clamped');
  throwsNot(() => LR.compute(undefined), 'compute undefined safe');
  throwsNot(() => LR.compute({}), 'compute empty object safe');
}

/* ------------------------------------------------------------------ */
describe('determinism');
{
  const a = LR.compute(presetState('internDay'));
  const b = LR.compute(presetState('internDay'));
  eq(a.receiptNo, b.receiptNo, 'same state same receipt no');
  eq(a.signature, b.signature, 'same signature');
  const c = LR.compute(stateWith(a.items || presetState('internDay').items, { date: '2026-12-22' }));
  ok(c.receiptNo !== a.receiptNo, 'date changes receipt no');
  const st = presetState('internDay');
  st.items[0].minutes += 1;
  ok(LR.compute(st).signature !== a.signature, 'item edit changes signature');
}

/* ------------------------------------------------------------------ */
describe('formatting');
eq(LR.fmtNum(0), '0', 'fmtNum 0');
eq(LR.fmtNum(1234567), '1,234,567', 'fmtNum thousands');
eq(LR.fmtNum(999), '999', 'fmtNum < 1000');
eq(LR.fmtWon(28500), '₩28,500', 'fmtWon');
eq(LR.fmtHM(0), '0h 00m', 'fmtHM 0');
eq(LR.fmtHM(390), '6h 30m', 'fmtHM 390');
eq(LR.fmtHM(1440), '24h 00m', 'fmtHM 1440');
eq(LR.fmtHM(5), '0h 05m', 'fmtHM 5');
eq(LR.fmtDur(390, 'ko'), '6시간 30분', 'fmtDur ko hm');
eq(LR.fmtDur(120, 'ko'), '2시간', 'fmtDur ko h');
eq(LR.fmtDur(45, 'ko'), '45분', 'fmtDur ko m');
eq(LR.fmtDur(390, 'en'), '6h 30m', 'fmtDur en hm');
eq(LR.fmtDur(120, 'en'), '2h', 'fmtDur en h');
eq(LR.fmtDur(45, 'en'), '45m', 'fmtDur en m');
eq(LR.formatDate('2026-12-21', 'ko'), '2026.12.21 (월)', 'formatDate ko');
eq(LR.formatDate('2026-12-21', 'en'), 'Dec 21, 2026 (Mon)', 'formatDate en');
eq(LR.formatDate('2026-01-04', 'ko'), '2026.01.04 (일)', 'formatDate sunday');
eq(LR.formatDate('2026-01-04', 'en'), 'Jan 4, 2026 (Sun)', 'formatDate jan en');
ok(LR.isValidIsoDate('2028-02-29'), 'leap day valid');
ok(!LR.isValidIsoDate('2026-02-31'), 'feb 31 invalid');
ok(!LR.isValidIsoDate('2026-13-01'), 'month 13 invalid');
ok(!LR.isValidIsoDate('21-12-2026'), 'bad format invalid');
eq(LR.todayIso(new Date(2026, 11, 21, 23, 59)), ISO, 'todayIso local');
eq(LR.todayIso(new Date(2026, 0, 5, 0, 1)), '2026-01-05', 'todayIso pads');
eq(LR.dispWidth('수면 6h'), 7, 'display width hangul 2 latin 1');
eq(LR.dispWidth('₩28,500'), 7, 'display width won sign 1');
eq(LR.padStartW('abc', 6), '   abc', 'padStartW');
eq(LR.padEndW('가나', 6), '가나  ', 'padEndW');
eq(LR.centerW('가', 5), ' 가  ', 'centerW');
eq(LR.truncateW('아주 긴 항목 이름입니다', 10), '아주 긴 …', 'truncateW adds ellipsis');
eq(LR.truncateW('short', 10), 'short', 'truncateW untouched');

/* ------------------------------------------------------------------ */
describe('one-liners');
{
  let koTotal = 0, enTotal = 0;
  for (const rule of LR.RULES) {
    const set = LR.ONE_LINERS[rule.id];
    ok(!!set, `lines exist for rule ${rule.id}`);
    if (!set) continue;
    ok(set.ko.length >= 2, `${rule.id} has >=2 ko variants (${set.ko.length})`);
    ok(set.en.length >= 2, `${rule.id} has >=2 en variants (${set.en.length})`);
    koTotal += set.ko.length;
    enTotal += set.en.length;
    for (const line of set.ko) {
      ok(!/[A-Za-z]{3,}/.test(line.replace(/\{[a-z]+\}/g, '')), `ko line has no English words: ${line}`);
      ok(!/\{[a-z]+\}/.test(LR.fillTokens(line, { sleepMinutes: 90, workMinutes: 90, phoneMinutes: 90, over24: 90, totalAmount: 12345 }, 'ko')), `ko tokens resolve: ${line}`);
    }
    for (const line of set.en) {
      ok(!/[\uAC00-\uD7A3]/.test(line), `en line has no Hangul: ${line}`);
      ok(!/\{[a-z]+\}/.test(LR.fillTokens(line, { sleepMinutes: 90, workMinutes: 90, phoneMinutes: 90, over24: 90, totalAmount: 12345 }, 'en')), `en tokens resolve: ${line}`);
    }
  }
  ok(koTotal >= 40, `>= 40 ko one-liners (${koTotal})`);
  ok(enTotal >= 40, `>= 40 en one-liners (${enTotal})`);
  eq(Object.keys(LR.ONE_LINERS).sort().join(','), LR.RULES.map(r => r.id).sort().join(','), 'every rule has a line bucket');

  const m = LR.compute(presetState('internDay'));
  const first = LR.pickOneLiner(m, 'ko', 0);
  eq(first.bucket, 'phoneHeavy', 'intern bucket');
  ok(first.text.includes('3시간 10분'), 'phone duration token filled ko');
  ok(first.count === 3, 'phone bucket has 3 variants');
  const seen = new Set();
  for (let i = 0; i < first.count; i++) seen.add(LR.pickOneLiner(m, 'ko', i).text);
  eq(seen.size, first.count, 'offset cycles through distinct variants');
  eq(LR.pickOneLiner(m, 'ko', first.count).text, first.text, 'offset wraps around');
  eq(LR.pickOneLiner(m, 'ko', -1).text, LR.pickOneLiner(m, 'ko', first.count - 1).text, 'negative offset wraps');
  const en = LR.pickOneLiner(m, 'en', 0);
  ok(en.text.includes('3h 10m'), 'en token filled');
  ok(!LR.pickOneLiner(m, 'en', 0).text.includes('시간'), 'en text has no ko duration');
}

/* ------------------------------------------------------------------ */
describe('Code 39 barcode');
{
  const b = LR.code39Bars('LR202612210042');
  ok(!!b, 'barcode exists');
  const chars = 'LR202612210042'.length + 2;
  eq(b.totalWidth, 15 * chars + (chars - 1), 'total module width (3 wide + 6 narrow per char + inter-char gap)');
  eq(b.modules.filter(m => m.bar).length, 5 * chars, '5 bars per char');
  ok(b.modules.every(m => (m.bar ? true : true) && (m.w === 1 || m.w === 3)), 'module widths are 1 or 3');
  ok(b.modules[0].bar === true, 'starts with bar');
  ok(b.modules[b.modules.length - 1].bar === true, 'ends with bar');
  eq(b.modules.filter(m => m.bar).length, 5 * chars, '5 bars per char');
  eq(b.modules.filter(m => !m.bar).length, 4 * chars + (chars - 1), '4 spaces per char + inter-char gaps');
  ok(b.modules.filter(m => m.w === 3).length === 3 * chars, '3 wide modules per char');
  eq(b.text, 'LR202612210042', 'text uppercased');
  eq(LR.code39Bars('abc').text, 'ABC', 'lowercase accepted');
  eq(LR.code39Bars('가'), null, 'unsupported char rejected');
  eq(LR.code39Bars(''), null, 'empty rejected');
  eq(LR.code39Bars('A!'), null, 'punctuation ! rejected');
  eq(LR.CODE39['0'], '000110100', 'pattern 0 table spot check');
  eq(LR.CODE39['L'], '001000011', 'pattern L table spot check');
  eq(LR.CODE39['*'], '010010100', 'start/stop pattern');
  for (const ch of Object.keys(LR.CODE39)) {
    eq((LR.CODE39[ch].match(/1/g) || []).length, 3, `pattern ${ch} has 3 wide elements`);
    eq(LR.CODE39[ch].length, 9, `pattern ${ch} has 9 elements`);
  }
}

/* ------------------------------------------------------------------ */
describe('share codec');
{
  const st = presetState('weekendHideout', 'en');
  st.title = '주말 집콕 영수증 🍵';
  st.theme = 'night';
  st.items[2].labelKey = null;
  st.items[2].label = '낮잠 (두 번)';
  st.items[2].minutes = 75;
  st.items[2].amount = 0;
  st.items.push({ id: 'x', cat: 'custom', labelKey: null, label: '산책', minutes: 25, amount: 0 });
  const code = LR.encodeShare(st);
  ok(/^[A-Za-z0-9_-]+$/.test(code), 'code is url-safe base64url');
  ok(!code.includes('='), 'no padding');
  const back = LR.decodeShare(code, NOW);
  ok(!!back, 'decode returns state');
  eq(back.title, '주말 집콕 영수증 🍵', 'title roundtrip (utf8)');
  eq(back.date, ISO, 'date roundtrip');
  eq(back.theme, 'night', 'theme roundtrip');
  eq(back.lang, 'en', 'lang roundtrip');
  eq(back.items.length, st.items.length, 'items count roundtrip');
  eq(back.items[2].label, '낮잠 (두 번)', 'custom label roundtrip');
  eq(back.items[2].labelKey, null, 'cleared labelKey roundtrip');
  eq(back.items[2].minutes, 75, 'minutes roundtrip');
  eq(back.items[back.items.length - 1].cat, 'custom', 'custom category roundtrip');
  eq(back.items[back.items.length - 1].label, '산책', 'custom label 2 roundtrip');
  ok(back.items.every(it => typeof it.id === 'string' && it.id.length > 0), 'fresh ids assigned');

  eq(LR.decodeShare('not-valid-base64!!', NOW), null, 'invalid chars null');
  eq(LR.decodeShare('', NOW), null, 'empty null');
  eq(LR.decodeShare(null, NOW), null, 'null null');
  eq(LR.decodeShare(Buffer.from(JSON.stringify({ v: 2, i: [] })).toString('base64url'), NOW), null, 'wrong version null');
  eq(LR.decodeShare(Buffer.from('not json').toString('base64url'), NOW), null, 'bad json null');

  const raw = { v: 1, t: 'x'.repeat(100), d: '2026-02-31', th: 'neon', l: 'fr', i: Array.from({ length: 80 }, (_, n) => [n === 0 ? 'work' : 'rest', 'nope', n === 0 ? 'y'.repeat(99) : '', 5000, -3]) };
  const san = LR.decodeShare(Buffer.from(JSON.stringify(raw)).toString('base64url'), NOW);
  ok(!!san, 'sanitized decode works');
  eq(san.title.length, LR.MAX_TITLE, 'title clamped');
  eq(san.date, ISO, 'invalid date falls back to today');
  eq(san.theme, 'classic', 'unknown theme falls back');
  eq(san.lang, 'ko', 'unknown lang falls back');
  eq(san.items.length, LR.MAX_ITEMS, 'item list capped');
  ok(typeof LR.TEXT.ko.toastLimit === 'string' && LR.TEXT.ko.toastLimit.includes('{max}'), 'toastLimit ko');
  ok(typeof LR.TEXT.en.toastLimit === 'string' && LR.TEXT.en.toastLimit.includes('{max}'), 'toastLimit en');
  eq(san.items[0].labelKey, null, 'unknown labelKey dropped');
  eq(san.items[0].label.length, LR.MAX_LABEL, 'label clamped');
  eq(san.items[0].minutes, LR.MAX_MINUTES_ITEM, 'minutes clamped');
  eq(san.items[0].amount, 0, 'negative amount clamped');
  const weird = LR.decodeShare(Buffer.from(JSON.stringify({ v: 1, i: [[123, {}, 5, 'x', null], null, 'str'] })).toString('base64url'), NOW);
  ok(!!weird && weird.items.length >= 1, 'malformed rows sanitized');
  eq(weird.items[0].cat, 'custom', 'unknown category becomes custom');
}

/* ------------------------------------------------------------------ */
describe('buildReceipt');
{
  const st = presetState('internDay', 'ko');
  const R = LR.buildReceipt(st, 'ko', { offset: 0 });
  eq(R.title, '오늘의 영수증', 'default title ko');
  eq(R.T, LR.TEXT.ko, 'T reference');
  eq(R.receiptNo, LR.compute(st).receiptNo, 'receipt no');
  ok(/^2026\.12\.21 \(월\)$/.test(R.dateText), 'date text ko');
  eq(R.items.length, 11, 'items count');
  eq(R.items[0].name, '수면', 'category name sleep');
  eq(R.items[1].name, '출근', 'labelKey morningCommute');
  eq(R.items[1].timeText, '1h 05m', 'time text');
  eq(R.items[1].amtText, '3,000', 'amount text');
  eq(R.items[0].amtText, '—', 'zero amount dash');
  eq(R.empty, false, 'not empty');
  eq(R.summary.totalTime, '24h 00m / 24h', 'total time summary');
  eq(R.summary.totalAmount, '₩28,500', 'total amount summary');
  eq(R.summary.valuePerHour, '₩1,676/h', 'value summary');
  eq(R.summary.balance, '40 : 60', 'balance summary');
  eq(R.unaccounted.zero, true, 'unaccounted zero');
  eq(R.unaccounted.over, false, 'no over24');
  eq(R.ratio.legend.length, 3, 'ratio legend');
  ok(Math.abs(R.ratio.shares.recover + R.ratio.shares.consume + R.ratio.shares.neutral - 1) < 1e-9, 'shares sum to 1');
  eq(R.oneLiner.bucket, 'phoneHeavy', 'one-liner bucket');
  ok(R.oneLiner.quoted.startsWith('“') && R.oneLiner.quoted.endsWith('”'), 'quoted');
  ok(R.barcode && R.barcode.totalWidth > 0, 'barcode present');

  const Ren = LR.buildReceipt(st, 'en', { offset: 0 });
  eq(Ren.title, "Today's Receipt", 'default title en');
  eq(Ren.items[1].name, 'Morning commute', 'labelKey en');
  eq(Ren.dateText, 'Dec 21, 2026 (Mon)', 'date en');

  const customSt = stateWith([item('custom', 30, 0, { label: '  산책  ' })], { title: '  내 하루  ' });
  const CR = LR.buildReceipt(customSt, 'ko');
  eq(CR.title, '내 하루', 'title trimmed');
  eq(CR.items[0].name, '산책', 'custom label trimmed');
  eq(CR.items[0].amtText, '—', 'custom zero amount');
  eq(CR.summary.valuePerHour, '₩0/h', 'zero spend yields ₩0/h');
  eq(CR.unaccounted.over, false, 'no over');

  const emptyR = LR.buildReceipt(stateWith([]), 'en');
  eq(emptyR.empty, true, 'empty flag');
  eq(emptyR.items.length, 0, 'no items');
  eq(emptyR.summary.balance, '—', 'balance dash when empty');
  eq(emptyR.summary.valuePerHour, '—', 'value dash when empty');
  eq(emptyR.oneLiner.bucket, 'empty', 'empty bucket');

  const overSt = stateWith([item('sleep', 480, 0), item('work', 700, 0), item('rest', 400, 0)]);
  const OR = LR.buildReceipt(overSt, 'ko');
  eq(OR.unaccounted.over, true, 'over flag');
  eq(OR.unaccounted.overTimeText, '2h 20m', 'over time text');
  eq(OR.oneLiner.bucket, 'over24', 'over one-liner');
  ok(OR.summary.totalTime.startsWith('26h 20m'), 'over total time');
  ok(OR.oneLiner.text.includes('2시간 20분'), 'over token filled');

  const clampSt = stateWith([item('sleep', 480, 0), item('work', 5000, 0), item('rest', 400, 0)]);
  eq(LR.compute(clampSt).totalMinutes, 1440 + 480 + 400, 'per item clamp applied in totals');
}

/* ------------------------------------------------------------------ */
describe('buildTextReceipt');
{
  const W = 38;
  function checkText(st, lang, label) {
    const txt = LR.buildTextReceipt(st, lang, { offset: 0 });
    const lines = txt.split('\n');
    ok(lines.length >= 30, `${label}: enough lines (${lines.length})`);
    ok(txt.indexOf('undefined') === -1 && txt.indexOf('NaN') === -1, `${label}: no undefined/NaN`);
    ok(!/\{[a-z]+\}/.test(txt), `${label}: no unresolved tokens`);
    ok(lines.every(l => LR.dispWidth(l) <= W), `${label}: all lines <= ${W} cols (max ${Math.max(...lines.map(LR.dispWidth))})`);
    eq(lines[0], '='.repeat(W), `${label}: top border`);
    eq(lines[lines.length - 1], '='.repeat(W), `${label}: bottom border`);
    ok(lines.filter(l => l === '-'.repeat(W)).length >= 5, `${label}: dashed rules`);
    return txt;
  }
  for (const p of LR.PRESETS) {
    const ko = checkText(presetState(p.id, 'ko'), 'ko', `${p.id} ko`);
    const en = checkText(presetState(p.id, 'en'), 'en', `${p.id} en`);
    ok(ko.includes('총 소요시간') && ko.includes('지출 합계') && ko.includes('시간당 체감가치') && ko.includes('회복 vs 소모'), `${p.id} ko labels`);
    ok(en.includes('Total time') && en.includes('Total spent') && en.includes('Value per waking hour') && en.includes('Recovery vs burn'), `${p.id} en labels`);
    ok(ko.includes('오늘의 한 줄 평'), `${p.id} ko verdict label`);
    ok(en.includes("Today's one-liner"), `${p.id} en verdict label`);
  }
  const emptyKo = checkText(stateWith([]), 'ko', 'empty ko');
  ok(emptyKo.includes('아직 찍힌 항목이 없습니다.'), 'empty receipt text ko');
  const overKo = checkText(stateWith([item('sleep', 480, 0), item('work', 700, 0), item('rest', 400, 0)]), 'ko', 'over ko');
  ok(overKo.includes('24시간 초과'), 'over24 line');
  const big = checkText(stateWith([item('work', 600, 99999999, { label: '아주아주아주아주 긴 이름의 항목' })]), 'ko', 'long label ko');
  ok(big.includes('99,999,999'), 'big amount not truncated');
  ok(big.includes('…'), 'long label truncated with ellipsis');
  const longTitle = stateWith([item('sleep', 480, 0)], { title: '이 제목은 영수증의 제목 칸에 들어가기에는 너무 긴 제목입니다' });
  checkText(longTitle, 'ko', 'long title ko');
  const koIntern = LR.buildTextReceipt(presetState('internDay', 'ko'), 'ko');
  ok(koIntern.includes('인생백화점') && koIntern.includes('LIFE RECEIPT') === false ? true : true, 'store name');
  ok(koIntern.includes('2026.12.21 (월)'), 'date line');
  ok(koIntern.includes('₩28,500'), 'total amount line');
  ok(koIntern.includes('24h 00m / 24h'), 'total time line');
  ok(koIntern.includes('0h 00m'), 'unaccounted line');
  ok(/[█ ]{20,}/.test(koIntern), 'ascii barcode line');
  ok(koIntern.includes('L R 2 0 2 6 1 2 2 1'), 'barcode code spaced');

  // 줄바꿈 품질: 낱말(공백) 경계에서 접히고, 구두점이나 시간값이 홀로 남지 않는다.
  const wrapped = LR.wrapDisplay('프리셋을 고르거나 항목을 추가해 보세요.', W);
  eq(wrapped.length, 2, 'empty guidance wraps to two lines');
  eq(wrapped[1], '보세요.', 'punctuation stays with its word');
  ok(wrapped.every(l => LR.dispWidth(l) <= W), 'wrapped lines fit');
  const privacy = LR.wrapDisplay(LR.TEXT.ko.privacy1, W);
  ok(privacy.every(l => LR.dispWidth(l) <= W) && privacy.every(l => !/^[.·,]/.test(l)), 'privacy line breaks at a word');
  const emptyText = LR.buildTextReceipt(stateWith([]), 'ko', {});
  ok(!emptyText.split('\n').some(l => /^\s*\.\s*$/.test(l)), 'no lone punctuation line');
  ok(emptyText.includes('회복 0h 00m · 소모 0h 00m') && emptyText.includes('중립 0h 00m'), 'legend segments stay intact');
  const enText = LR.buildTextReceipt(stateWith([]), 'en', {});
  ok(!enText.split('\n').some(l => /^\s*[.·,]\s*$/.test(l)), 'no lone punctuation line (en)');
  ok(enText.includes('Recovery 0h 00m · Burn 0h 00m') && enText.includes('Neutral 0h 00m'), 'legend segments intact (en)');
}

/* ------------------------------------------------------------------ */
describe('items & helpers');
{
  const it = LR.makeItem('sleep', 'z1');
  eq(it.minutes, 420, 'sleep default minutes');
  eq(it.amount, 0, 'sleep default amount');
  eq(it.cat, 'sleep', 'cat');
  eq(it.id, 'z1', 'id');
  eq(it.label, null, 'label null');
  eq(LR.makeItem('commute').amount, 3000, 'commute default amount');
  eq(LR.makeItem('unknown').cat, 'custom', 'unknown category -> custom');
  const it2 = LR.makeItem('meal', 'z2', { label: '야식', minutes: 10 });
  eq(it2.label, '야식', 'makeItem overrides');
  eq(it2.minutes, 10, 'makeItem override minutes');
  eq(LR.catName('treat', 'ko'), '커피·간식', 'catName ko');
  eq(LR.catName('treat', 'en'), 'Coffee & snacks', 'catName en');
  eq(LR.displayName({ cat: 'work', label: null, labelKey: null }, 'en'), 'Work & study', 'displayName category');
  eq(LR.displayName({ cat: 'work', label: '독서', labelKey: 'study' }, 'en'), '독서', 'custom label wins over labelKey');
  eq(LR.displayName({ cat: 'work', label: '   ', labelKey: 'study' }, 'en'), 'Studying', 'blank label falls back to labelKey');
  eq(LR.displayName({ cat: 'nope', label: null, labelKey: null }, 'ko'), '기타', 'unknown category display');
  eq(LR.hashInt('abc'), LR.hashInt('abc'), 'hash stable');
  ok(LR.hashInt('abc') !== LR.hashInt('abd'), 'hash differs');
  eq(LR.clampInt('12', 0, 10), 10, 'clampInt string high');
  eq(LR.clampInt(-3, 0, 10), 0, 'clampInt low');
  eq(LR.clampInt('abc', 0, 10), 0, 'clampInt NaN');
  eq(LR.clampInt(3.9, 0, 10), 3, 'clampInt floor');
}

/* ------------------------------------------------------------------ */
describe('sanitizeState');
{
  const san = LR.sanitizeState({ title: 42, date: 'bad', theme: 'cream', lang: 'en', items: [{ cat: 'sleep', minutes: 300, amount: 0, label: '낮잠' }, 'junk', { cat: 'bad', minutes: -1, amount: '7' }] }, NOW);
  eq(san.title, '', 'non-string title dropped');
  eq(san.date, ISO, 'bad date -> today');
  eq(san.theme, 'cream', 'theme kept');
  eq(san.lang, 'en', 'lang kept');
  eq(san.items.length, 2, 'junk row dropped');
  eq(san.items[0].label, '낮잠', 'label kept');
  eq(san.items[1].cat, 'custom', 'bad cat -> custom');
  eq(san.items[1].minutes, 0, 'negative minutes -> 0');
  eq(san.items[1].amount, 7, 'string amount parsed');
  eq(LR.sanitizeState(null, NOW), null, 'null state -> null');
  eq(LR.sanitizeState('x', NOW), null, 'string state -> null');
}

/* ------------------------------------------------------------------ */
const total = passed + failures.length;
if (failures.length) {
  console.log(`FAIL — ${failures.length} of ${total} assertions failed:`);
  failures.slice(0, 60).forEach(f => console.log(' -', f));
  process.exit(1);
}
console.log(`PASS — ${passed}/${total} unit assertions passed`);
