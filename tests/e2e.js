#!/usr/bin/env node
'use strict';

/**
 * End-to-end browser verification for Life Receipt.
 *
 * Local: serves the repository on 127.0.0.1 and tests it.
 * Live:  BASE_URL=https://tlschs10038.github.io/life-receipt/ node tests/e2e.js
 *
 * Run with the bundled Chrome headless shell:
 *   LD_LIBRARY_PATH=/workspace/.tools/sysroot/usr/lib/x86_64-linux-gnu:/workspace/.tools/sysroot/lib/x86_64-linux-gnu \
 *   NODE_PATH=/workspace/.tools/node_modules \
 *   /workspace/.tools/node-v26.15.0-linux-x64/bin/node tests/e2e.js
 *
 * Env:
 *   BASE_URL   optional live base URL (must end with /)
 *   SHOTS      optional directory for screenshots
 *   DL         optional directory for downloaded PNGs (default: os.tmpdir())
 */

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const EXE =
  process.env.CHROME_BIN ||
  '/workspace/.tools/browsers/chrome-headless-shell/linux-131.0.6778.204/chrome-headless-shell-linux64/chrome-headless-shell';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(fs.readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}/` });
    });
  });
}

const problems = [];
const consoleErrors = [];
const failedRequests = [];
const stats = { pushed: 0 };

function note(msg) { problems.push(msg); }
function check(cond, msg) {
  stats.pushed += 1;
  if (!cond) note(msg);
  return !!cond;
}
function eq(actual, expected, msg) {
  return check(actual === expected, `${msg} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitFor(fn, timeout, label) {
  const start = Date.now();
  let last;
  while (Date.now() - start < (timeout || 4000)) {
    try { last = await fn(); if (last) return last; } catch (err) { last = err.message; }
    await sleep(60);
  }
  note(`timeout waiting for ${label || fn.toString().slice(0, 60)} (last: ${JSON.stringify(last)})`);
  return null;
}

async function audit(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const isVisible = (el) => {
      if (el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      if (r.bottom < 0) return false; /* off-screen above (e.g. docked skip link) */
      return true;
    };
    const sel = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="tab"], [tabindex]';
    const bad = [];
    for (const el of Array.from(document.querySelectorAll(sel))) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 32 || r.height < 32) {
        bad.push({
          tag: el.tagName,
          type: el.type || '',
          id: el.id || '',
          cls: String(el.className || '').slice(0, 48),
          text: (el.getAttribute('aria-label') || el.textContent || el.placeholder || '').trim().slice(0, 36),
          w: Math.round(r.width),
          h: Math.round(r.height)
        });
      }
    }
    const unlabeled = [];
    for (const el of document.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
      if (el.closest('[hidden]')) continue;
      const has = (el.labels && el.labels.length > 0) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      if (!has) unlabeled.push(el.id || el.className || el.type);
    }
    const unnamed = [];
    for (const el of document.querySelectorAll('button, a[href]')) {
      if (el.closest('[hidden]')) continue;
      const name = (el.getAttribute('aria-label') || el.textContent || '').trim();
      if (!name) unnamed.push(el.id || String(el.className));
    }
    return {
      overflow: doc.scrollWidth > doc.clientWidth + 1 ? doc.scrollWidth - doc.clientWidth : 0,
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      badTargets: bad,
      unlabeled,
      unnamed
    };
  });
}

async function auditPage(page, name) {
  const m = await audit(page);
  if (m.overflow) note(`[${name}] horizontal overflow ${m.scrollWidth} > ${m.clientWidth}`);
  for (const b of m.badTargets) note(`[${name}] target <32px: ${JSON.stringify(b)}`);
  if (m.unlabeled.length) note(`[${name}] unlabeled inputs: ${m.unlabeled.join(', ')}`);
  if (m.unnamed.length) note(`[${name}] unnamed controls: ${m.unnamed.join(', ')}`);
  check(m.overflow === 0 && m.badTargets.length === 0 && m.unlabeled.length === 0 && m.unnamed.length === 0, `[${name}] a11y/layout audit clean`);
  return m;
}

async function selectAllType(page, selector, text) {
  await page.focus(selector);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  if (text !== '') await page.keyboard.type(text, { delay: 8 });
}

function wirePage(page, name, base) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = (m.location && m.location().url) || '';
    consoleErrors.push(`[${name}] ${m.text()} (${loc})`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`[${name}] pageerror ${e.message}`));
  page.on('requestfailed', (r) => {
    failedRequests.push(`[${name}] ${r.url()} ${r.failure() ? r.failure().errorText : ''}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) note(`[${name}] HTTP ${r.status()} ${r.url()}`);
  });
}

async function readClipboard(page) {
  try {
    await page.bringToFront();
    return await page.evaluate(() => navigator.clipboard.readText());
  } catch (err) {
    note('clipboard read failed: ' + err.message);
    return null;
  }
}

async function runMainFlow(browser, base, origin, dlDir, shots) {
  const name = 'desktop-1280';
  const context = await browser.createBrowserContext();
  await context.overridePermissions(origin, ['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  wirePage(page, name, base);
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });

  const res = await page.goto(base, { waitUntil: 'load', timeout: 60000 });
  eq(res && res.status(), 200, `${name} home HTTP 200`);
  await page.waitForSelector('#receipt-paper .r-item');
  await page.evaluate(() => document.fonts.ready);
  await sleep(400);

  const title = await page.title();
  check(title.includes('인생 영수증'), `${name} document title`);
  const fontsOk = await page.evaluate(() => ({
    g400: document.fonts.check('400 12.5px "Nanum Gothic Coding"'),
    g700: document.fonts.check('700 12.5px "Nanum Gothic Coding"'),
    m800: document.fonts.check('800 30px "Nanum Myeongjo"'),
    fam: getComputedStyle(document.getElementById('receipt-paper')).fontFamily,
    h1fam: getComputedStyle(document.getElementById('hero-title')).fontFamily
  }));
  check(fontsOk.g400 && fontsOk.g700, `${name} Nanum Gothic Coding 400/700 loaded`);
  check(fontsOk.m800, `${name} Nanum Myeongjo 800 loaded`);
  check(/Nanum Gothic Coding/.test(fontsOk.fam), `${name} receipt uses Nanum Gothic Coding (${fontsOk.fam})`);
  check(/Nanum Myeongjo/.test(fontsOk.h1fam), `${name} headline uses Nanum Myeongjo`);

  await auditPage(page, `${name} initial`);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(200);
  await auditPage(page, `${name} scrolled-bottom`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(150);

  /* skip link: hidden until first Tab, then jumps to #main */
  const skipBefore = await page.evaluate(() => { const r = document.querySelector('.skip-link').getBoundingClientRect(); return { bottom: r.bottom, h: r.height }; });
  check(skipBefore.bottom < 0, `skip link hidden until focused (bottom ${skipBefore.bottom})`);
  await page.keyboard.press('Tab');
  await sleep(200);
  const skipFocused = await page.evaluate(() => { const el = document.activeElement; const r = el.getBoundingClientRect(); return { cls: String(el.className || ''), top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
  check(skipFocused.cls.includes('skip-link') && skipFocused.top >= 0, `first Tab focuses visible skip link (${JSON.stringify(skipFocused)})`);
  await page.keyboard.press('Enter');
  await sleep(200);
  check(await page.evaluate(() => document.getElementById('main').getBoundingClientRect().top <= 140), 'skip link jumps to #main');
  await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await sleep(150);

  /* ---------- initial state ---------- */
  const init = await page.evaluate(() => {
    const st = window.__lifeReceipt.getState();
    const R = window.__lifeReceipt.receipt();
    return {
      st, bucket: R.oneLiner.bucket, count: R.items.length,
      activePreset: document.querySelector('[data-preset][aria-pressed="true"]')?.getAttribute('data-preset'),
      totalTime: document.getElementById('r-total-time').textContent,
      totalAmt: document.getElementById('r-total-amt').textContent,
      value: document.getElementById('r-value').textContent,
      balance: document.getElementById('r-balance').textContent,
      oneliner: document.getElementById('r-oneliner').textContent,
      rno: document.getElementById('r-no').textContent,
      date: document.getElementById('r-date').textContent,
      titleText: document.getElementById('r-title').textContent,
      itemCount: document.querySelectorAll('#r-items .r-item').length,
      store: document.getElementById('r-store').textContent,
      barcodeRects: document.querySelectorAll('#r-barcode rect').length,
      segments: document.querySelectorAll('#r-ratio-bar .r-seg').length,
      legend: document.getElementById('r-ratio-legend').textContent,
      note: document.getElementById('r-value-note').textContent,
      today: window.LifeReceipt.todayIso(),
      dateTextToday: window.LifeReceipt.formatDate(window.LifeReceipt.todayIso(), 'ko'),
      fonts: [...document.fonts].filter(f => f.status === 'loaded').length
    };
  });
  eq(init.st.lang, 'ko', `${name} default language ko`);
  eq(init.st.theme, 'classic', `${name} default theme classic`);
  eq(init.st.items.length, 11, `${name} default preset item count`);
  eq(init.activePreset, 'internDay', `${name} default preset is intern day`);
  eq(init.bucket, 'phoneHeavy', `${name} default one-liner bucket`);
  eq(init.totalTime, '24h 00m / 24h', `${name} initial total time`);
  eq(init.totalAmt, '₩28,500', `${name} initial total amount`);
  eq(init.value, '₩1,676/h', `${name} initial value per waking hour`);
  eq(init.balance, '40 : 60', `${name} initial recover vs burn`);
  check(init.oneliner.includes('3시간 10분') && init.oneliner.startsWith('“'), `${name} initial one-liner (${init.oneliner})`);
  check(/^20\d{6}-\d{4}$/.test(init.rno), `${name} receipt number shape (${init.rno})`);
  eq(init.date, init.dateTextToday, `${name} date text is today`);
  eq(init.titleText, '오늘의 영수증', `${name} default title`);
  eq(init.itemCount, 11, `${name} receipt rows rendered`);
  eq(init.store, '인생백화점', `${name} store header`);
  check(init.barcodeRects >= 50, `${name} barcode rects (${init.barcodeRects})`);
  eq(init.segments, 3, `${name} ratio bar segments`);
  check(init.legend.includes('회복') && init.legend.includes('소모') && init.legend.includes('중립'), `${name} ratio legend`);
  check(init.note.includes('지출 합계 ÷ 깨어 있던 시간'), `${name} value note formula`);
  eq(init.st.date, init.today, `${name} state date is today`);
  await page.screenshot({ path: path.join(shots, 'pc-home.png') });

  /* ---------- presets ---------- */
  await page.click('[data-preset="overtime"]');
  await sleep(120);
  const ot = await page.evaluate(() => ({
    total: document.getElementById('r-total-time').textContent,
    amt: document.getElementById('r-total-amt').textContent,
    one: document.getElementById('r-oneliner').textContent,
    bucket: window.__lifeReceipt.receipt().oneLiner.bucket,
    pressed: document.querySelector('[data-preset="overtime"]').getAttribute('aria-pressed'),
    count: window.__lifeReceipt.getState().items.length
  }));
  eq(ot.total, '23h 05m / 24h', 'overtime preset total');
  eq(ot.amt, '₩41,800', 'overtime preset amount');
  eq(ot.bucket, 'workHeavy', 'overtime preset bucket');
  check(ot.one.includes('12시간'), 'overtime one-liner mentions 12 hours');
  eq(ot.pressed, 'true', 'overtime preset pressed');
  eq(ot.count, 11, 'overtime preset items');
  await sleep(450);

  await page.click('[data-preset="weekendHideout"]');
  await sleep(120);
  const wk = await page.evaluate(() => ({
    total: document.getElementById('r-total-time').textContent,
    amt: document.getElementById('r-total-amt').textContent,
    balance: document.getElementById('r-balance').textContent,
    bucket: window.__lifeReceipt.receipt().oneLiner.bucket,
    unacc: document.getElementById('r-unaccounted').textContent
  }));
  eq(wk.total, '23h 50m / 24h', 'weekend preset total');
  eq(wk.amt, '₩26,000', 'weekend preset amount');
  eq(wk.balance, '89 : 11', 'weekend preset balance');
  eq(wk.bucket, 'recoveryHigh', 'weekend preset bucket');
  eq(wk.unacc, '0h 10m', 'weekend unaccounted');

  for (const pid of ['officeMonday', 'examNight']) {
    await page.click(`[data-preset="${pid}"]`);
    await sleep(80);
    const pc = await page.evaluate(() => ({ bucket: window.__lifeReceipt.receipt().oneLiner.bucket, total: document.getElementById('r-total-time').textContent }));
    if (pid === 'officeMonday') { eq(pc.bucket, 'sleepLow', 'officeMonday bucket'); eq(pc.total, '23h 20m / 24h', 'officeMonday total'); }
    if (pid === 'examNight') { eq(pc.bucket, 'sleepVeryLow', 'examNight bucket'); eq(pc.total, '23h 10m / 24h', 'examNight total'); }
  }
  await page.click('[data-preset="internDay"]');
  await sleep(500);

  /* ---------- title & date ---------- */
  await selectAllType(page, '#title-input', '테스트의 하루');
  eq(await page.$eval('#r-title', el => el.textContent), '테스트의 하루', 'title edit updates receipt');
  await selectAllType(page, '#title-input', '');
  eq(await page.$eval('#r-title', el => el.textContent), '오늘의 영수증', 'empty title falls back to default');

  const tomorrowIso = await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return window.LifeReceipt.todayIso(d);
  });
  await page.$eval('#date-input', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, tomorrowIso);
  await sleep(80);
  const dateRes = await page.evaluate(() => ({
    stateDate: window.__lifeReceipt.getState().date,
    rdate: document.getElementById('r-date').textContent,
    expected: window.LifeReceipt.formatDate(window.__lifeReceipt.getState().date, 'ko'),
    rno: document.getElementById('r-no').textContent
  }));
  eq(dateRes.stateDate, tomorrowIso, 'date input updates state');
  eq(dateRes.rdate, dateRes.expected, 'date change updates receipt date');
  check(dateRes.rno.startsWith(tomorrowIso.replace(/-/g, '')), `receipt no follows date (${dateRes.rno})`);

  /* ---------- add item, steppers, time edits, delete + undo ---------- */
  await page.click('#quick-add [data-add="sleep"]');
  await sleep(160);
  let added = await page.evaluate(() => {
    const st = window.__lifeReceipt.getState();
    const last = st.items[st.items.length - 1];
    const li = document.querySelector(`.item[data-id="${last.id}"]`);
    return {
      count: st.items.length, minutes: last.minutes, amount: last.amount, cat: last.cat,
      h: li.querySelector('.num-h').value, m: li.querySelector('.num-m').value,
      total: document.getElementById('r-total-time').textContent,
      overHidden: document.getElementById('r-over').hidden,
      overTime: document.getElementById('r-over-time').textContent,
      name: li.querySelector('.item-name').value,
      presetCleared: document.querySelectorAll('[data-preset][aria-pressed="true"]').length,
      lastId: last.id
    };
  });
  eq(added.count, 12, 'quick add appends an item');
  eq(added.cat, 'sleep', 'quick add uses category');
  eq(added.minutes, 420, 'sleep default minutes 420');
  eq(added.amount, 0, 'sleep default amount 0');
  eq(added.h, '7', 'hours input synced');
  eq(added.m, '0', 'minutes input synced');
  eq(added.name, '수면', 'new item uses localized name');
  eq(added.total, '31h 00m / 24h', 'total updates after add (24h + 7h)');
  eq(added.overHidden, false, 'over-24h row shows');
  eq(added.overTime, '+7h 00m', 'over-24h amount');
  eq(added.presetCleared, 0, 'editing clears active preset');

  await page.click(`.item[data-id="${added.lastId}"] [data-step="-15"]`);
  await sleep(80);
  let stepped = await page.evaluate((id) => {
    const st = window.__lifeReceipt.getState();
    const last = st.items[st.items.length - 1];
    const li = document.querySelector(`.item[data-id="${id}"]`);
    return { minutes: last.minutes, h: li.querySelector('.num-h').value, m: li.querySelector('.num-m').value, total: document.getElementById('r-total-time').textContent };
  }, added.lastId);
  eq(stepped.minutes, 405, 'minus step subtracts 15 min');
  eq(stepped.h, '6', 'hours synced after step');
  eq(stepped.m, '45', 'minutes synced after step');
  eq(stepped.total, '30h 45m / 24h', 'total after minus step');

  await page.click(`.item[data-id="${added.lastId}"] [data-step="15"]`);
  await page.click(`.item[data-id="${added.lastId}"] [data-step="15"]`);
  await sleep(100);
  stepped = await page.evaluate((id) => {
    const st = window.__lifeReceipt.getState();
    const last = st.items[st.items.length - 1];
    return { minutes: last.minutes, total: document.getElementById('r-total-time').textContent };
  }, added.lastId);
  eq(stepped.minutes, 435, 'plus steps add 15 min each');
  eq(stepped.total, '31h 15m / 24h', 'total after plus steps');

  /* direct minute input typing */
  await selectAllType(page, `.item[data-id="${added.lastId}"] .num-m`, '30');
  await page.keyboard.press('Tab');
  await sleep(80);
  eq(await page.evaluate((id) => window.__lifeReceipt.getState().items.find(i => i.id === id).minutes, added.lastId), 450, 'typing minutes updates item');
  eq(await page.$eval('#r-total-time', el => el.textContent), '31h 30m / 24h', 'typing minutes updates total');

  /* non-digits stripped */
  await selectAllType(page, `.item[data-id="${added.lastId}"] .num-m`, 'x9y');
  await page.keyboard.press('Tab');
  await sleep(80);
  eq(await page.evaluate((id) => window.__lifeReceipt.getState().items.find(i => i.id === id).minutes, added.lastId), 429, 'non-digits ignored in minute field (7h 09m)');

  /* hours typed over 24 clamp */
  await selectAllType(page, `.item[data-id="${added.lastId}"] .num-m`, '0');
  await page.keyboard.press('Tab');
  await selectAllType(page, `.item[data-id="${added.lastId}"] .num-h`, '25');
  await page.keyboard.press('Tab');
  await sleep(80);
  const clampedH = await page.evaluate((id) => {
    const st = window.__lifeReceipt.getState();
    const li = document.querySelector(`.item[data-id="${id}"]`);
    return { minutes: st.items.find(i => i.id === id).minutes, h: li.querySelector('.num-h').value, m: li.querySelector('.num-m').value };
  }, added.lastId);
  eq(clampedH.minutes, 1440, '24h cap per item');
  eq(clampedH.h, '24', 'hours clamped to 24');
  eq(clampedH.m, '0', 'minutes zeroed at 24h');

  /* delete + undo + delete again */
  await page.click(`.item[data-id="${added.lastId}"] [data-del]`);
  await sleep(120);
  const afterDel = await page.evaluate(() => ({
    count: window.__lifeReceipt.getState().items.length,
    toastHidden: document.getElementById('toast').hidden,
    toastMsg: document.getElementById('toast-msg').textContent,
    undoHidden: document.getElementById('toast-action').hidden,
    undoText: document.getElementById('toast-action').textContent,
    rows: document.querySelectorAll('#r-items .r-item').length,
    total: document.getElementById('r-total-time').textContent
  }));
  eq(afterDel.count, 11, 'delete removes item from state');
  eq(afterDel.rows, 11, 'delete removes receipt row');
  eq(afterDel.total, '24h 00m / 24h', 'delete restores total');
  eq(afterDel.toastHidden, false, 'delete toast visible');
  check(afterDel.toastMsg.length > 0, 'delete toast has message');
  eq(afterDel.undoHidden, false, 'delete toast has undo');
  await page.click('#toast-action');
  await sleep(120);
  const restored = await page.evaluate(() => ({
    count: window.__lifeReceipt.getState().items.length,
    toastMsg: document.getElementById('toast-msg').textContent,
    total: document.getElementById('r-total-time').textContent
  }));
  eq(restored.count, 12, 'undo restores item');
  eq(restored.total, '48h 00m / 24h', 'undo restores total (24h preset + 24h clamped item)');
  await page.click('#item-list .item:last-child [data-del]');
  await sleep(120);
  eq(await page.evaluate(() => window.__lifeReceipt.getState().items.length), 11, 'delete again leaves 11');
  await auditPage(page, `${name} after item edits`);

  /* ---------- amount editing ---------- */
  const firstId = await page.evaluate(() => window.__lifeReceipt.getState().items[0].id);
  const amtSel = `.item[data-id="${firstId}"] .num-amt`;
  await selectAllType(page, amtSel, '12345');
  await sleep(80);
  eq(await page.$eval(amtSel, el => el.value), '12,345', 'amount formats with commas');
  eq(await page.evaluate((id) => window.__lifeReceipt.getState().items.find(i => i.id === id).amount, firstId), 12345, 'amount state updated');
  eq(await page.$eval('#r-total-amt', el => el.textContent), '₩40,845', 'total amount updates live');
  await page.keyboard.type('9', { delay: 10 });
  await sleep(80);
  eq(await page.evaluate((id) => window.__lifeReceipt.getState().items.find(i => i.id === id).amount, firstId), 123459, 'appending digit extends amount');
  eq(await page.$eval(amtSel, el => el.value), '123,459', 'amount reformats after append');
  await page.keyboard.press('Tab');
  await sleep(80);
  eq(await page.$eval(amtSel, el => el.value), '123,459', 'amount stays formatted on blur');
  await selectAllType(page, amtSel, '0');
  await page.keyboard.press('Tab');
  await sleep(80);
  eq(await page.$eval('#r-total-amt', el => el.textContent), '₩28,500', 'amount back to baseline total');

  /* ---------- custom item ---------- */
  await page.click('#btn-custom');
  await sleep(160);
  const customAdd = await page.evaluate(() => {
    const st = window.__lifeReceipt.getState();
    const last = st.items[st.items.length - 1];
    return { count: st.items.length, cat: last.cat, name: last.cat === 'custom' ? document.getElementById('name-' + last.id).value : '', focused: document.activeElement && document.activeElement.id === 'name-' + last.id, id: last.id };
  });
  eq(customAdd.count, 12, 'custom add appends item');
  eq(customAdd.cat, 'custom', 'custom add uses custom category');
  eq(customAdd.name, '기타', 'custom add default name');
  eq(customAdd.focused, true, 'custom add focuses name input');
  await page.keyboard.type('산책', { delay: 10 });
  await sleep(100);
  const customNamed = await page.evaluate((id) => ({
    label: window.__lifeReceipt.getState().items.find(i => i.id === id).label,
    lastReceiptName: [...document.querySelectorAll('#r-items .r-name')].pop().textContent,
    bubble: document.querySelectorAll('#r-items .r-item').length
  }), customAdd.id);
  eq(customNamed.label, '산책', 'custom label stored');
  eq(customNamed.lastReceiptName, '산책', 'custom name appears on receipt');
  eq(customNamed.bubble, 12, 'receipt row added');
  await page.click('#item-list .item:last-child [data-del]');
  await sleep(120);
  eq(await page.evaluate(() => window.__lifeReceipt.getState().items.length), 11, 'custom item deleted');

  /* ---------- another one-liner ---------- */
  const oneBefore = await page.$eval('#r-oneliner', el => el.textContent);
  await page.click('#btn-another');
  await sleep(100);
  const oneAfter = await page.$eval('#r-oneliner', el => el.textContent);
  check(oneAfter !== oneBefore, 'another line changes the one-liner');
  const cycleInfo = await page.evaluate(() => window.__lifeReceipt.receipt().oneLiner);
  for (let i = 0; i < cycleInfo.count - 1; i++) { await page.click('#btn-another'); await sleep(40); }
  await sleep(80);
  eq(await page.$eval('#r-oneliner', el => el.textContent), oneBefore, 'another line cycles back around');

  /* ---------- themes ---------- */
  const paperColor = () => page.$eval('#receipt-paper', el => getComputedStyle(el).backgroundColor);
  await page.click('label[for="theme-night"]');
  await sleep(120);
  let th = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), state: window.__lifeReceipt.getState().theme, meta: document.querySelector('meta[name="theme-color"]').content }));
  eq(th.theme, 'night', 'night theme applied to html');
  eq(th.state, 'night', 'night theme in state');
  eq(th.meta, '#141311', 'theme-color meta follows night');
  await auditPage(page, `${name} night`);
  await page.screenshot({ path: path.join(shots, 'pc-night.png') });
  await page.click('label[for="theme-cream"]');
  await sleep(120);
  th = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const pcs = getComputedStyle(document.getElementById('receipt-paper'));
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      paperVar: cs.getPropertyValue('--paper').trim(),
      inkVar: cs.getPropertyValue('--paper-ink').trim(),
      paperBgImage: pcs.backgroundImage
    };
  });
  eq(th.theme, 'cream', 'cream theme applied');
  eq(th.paperVar, '#f6ead2', 'cream paper token matches palette');
  eq(th.inkVar, '#3b2d1c', 'cream ink token matches palette');
  check(th.paperBgImage.includes('rgb(246, 234, 210)'), 'cream paper background layer uses palette colour');
  const nightVar = await (async () => {
    await page.click('label[for="theme-night"]'); await sleep(100);
    const v = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim());
    await page.click('label[for="theme-cream"]'); await sleep(100);
    return v;
  })();
  eq(nightVar, '#22201c', 'night paper token matches palette');
  await page.screenshot({ path: path.join(shots, 'pc-cream.png') });

  /* ---------- language switch (cream still on) ---------- */
  await page.click('#lang-en');
  await sleep(180);
  const en = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    h1: document.getElementById('hero-title').textContent,
    store: document.getElementById('r-store').textContent,
    sub: document.getElementById('r-sub').textContent,
    totalLabel: document.querySelector('.r-summary dt').textContent,
    totalTime: document.getElementById('r-total-time').textContent,
    amt: document.getElementById('r-total-amt').textContent,
    value: document.getElementById('r-value').textContent,
    valueNote: document.getElementById('r-value-note').textContent,
    one: document.getElementById('r-oneliner').textContent,
    firstItem: document.querySelector('#r-items .r-name').textContent,
    chip: document.querySelector('#quick-add .chip-label').textContent,
    presetName: document.querySelector('[data-preset="internDay"] .preset-name').textContent,
    btnPng: document.getElementById('btn-png-label').textContent,
    another: document.querySelector('#btn-another span').textContent,
    metaDesc: document.querySelector('meta[name="description"]').content,
    legend: document.getElementById('r-ratio-legend').textContent,
    unacc: document.querySelector('.r-row--soft span').textContent,
    activeLang: document.getElementById('lang-en').getAttribute('aria-pressed'),
    hash: location.hash
  }));
  eq(en.lang, 'en', 'html lang switched to en');
  check(en.title.startsWith('Life Receipt'), 'document title switched');
  eq(en.h1, 'Your day,\nitemized.', 'hero headline en');
  eq(en.store, 'LIFE RECEIPT', 'receipt store en');
  check(en.sub.includes('인생백화점'), 'receipt sub en');
  eq(en.totalLabel, 'Total time', 'receipt label en');
  eq(en.amt, '₩28,500', 'total amount stays');
  check(en.valueNote.includes('total spent ÷ hours awake'), 'value note en');
  check(!/[\uAC00-\uD7A3]/.test(en.one), 'one-liner has no Hangul in en');
  eq(en.firstItem, 'Sleep', 'item names translate to en');
  eq(en.chip, 'Sleep', 'quick add chips translate');
  eq(en.presetName, "Intern's Day", 'preset names translate');
  eq(en.btnPng, 'Save PNG', 'buttons translate');
  eq(en.another, 'Another line', 'receipt controls translate');
  check(en.metaDesc.includes('thermal receipt'), 'meta description en');
  check(en.legend.includes('Recovery') && en.legend.includes('Burn') && en.legend.includes('Neutral'), 'legend en');
  check(en.unacc.includes('Unaccounted'), 'unaccounted label en');
  eq(en.activeLang, 'true', 'EN button pressed');
  await auditPage(page, `${name} english`);
  await page.screenshot({ path: path.join(shots, 'pc-en.png') });
  await page.click('#lang-ko');
  await sleep(150);
  eq(await page.evaluate(() => document.documentElement.lang), 'ko', 'language switched back to ko');

  /* ---------- copy text ---------- */
  await page.click('#btn-copy');
  await waitFor(() => page.evaluate(() => !document.getElementById('toast').hidden && document.getElementById('toast-msg').textContent === '영수증 텍스트를 복사했어요'), 2500, 'copy toast');
  await sleep(120);
  const clipText = await readClipboard(page);
  if (clipText !== null) {
    check(clipText.includes('인생백화점'), 'clipboard text has store name');
    check(clipText.includes('총 소요시간') && clipText.includes('지출 합계') && clipText.includes('시간당 체감가치'), 'clipboard text has summary labels');
    check(clipText.includes('24h 00m / 24h') && clipText.includes('₩28,500'), 'clipboard text has totals');
    check(clipText.includes('오늘의 한 줄 평'), 'clipboard text has verdict');
    await page.evaluate(() => { document.getElementById('toast').hidden = true; });
  }

  /* ---------- share link ---------- */
  await selectAllType(page, '#title-input', '링크 영수증');
  await sleep(60);
  await page.click('#btn-link');
  await waitFor(() => page.evaluate(() => !document.getElementById('toast').hidden && document.getElementById('toast-msg').textContent === '링크를 복사했어요'), 2500, 'link toast');
  await sleep(120);
  const clipUrl = await readClipboard(page);
  if (clipUrl !== null) {
    check(clipUrl.indexOf('#r=') > 0, 'share link carries #r= payload');
    check(clipUrl.startsWith(origin), 'share link uses current origin');
    const p2 = await context.newPage();
    wirePage(p2, 'shared-link', base);
    await p2.setViewport({ width: 1280, height: 900 });
    await p2.goto(clipUrl, { waitUntil: 'load' });
    await p2.waitForSelector('#receipt-paper .r-item');
    await p2.evaluate(() => document.fonts.ready);
    await sleep(250);
    const shared = await p2.evaluate(() => ({
      title: document.getElementById('title-input').value,
      rtitle: document.getElementById('r-title').textContent,
      theme: document.documentElement.getAttribute('data-theme'),
      count: window.__lifeReceipt.getState().items.length,
      total: document.getElementById('r-total-amt').textContent,
      hash: location.hash,
      href: location.href,
      lang: document.documentElement.lang
    }));
    eq(shared.title, '링크 영수증', 'shared link restores title');
    eq(shared.rtitle, '링크 영수증', 'shared link receipt title');
    eq(shared.theme, 'cream', 'shared link restores theme');
    eq(shared.count, 11, 'shared link restores items');
    eq(shared.total, '₩28,500', 'shared link restores totals');
    eq(shared.hash, '', 'shared link hash cleared after load');
    eq(shared.lang, 'ko', 'shared link restores language');
    await auditPage(p2, 'shared-link');
    await p2.close();
  }
  await page.evaluate(() => document.getElementById('toast').hidden = true);

  /* ---------- PNG save ---------- */
  const beforeFiles = new Set(fs.existsSync(dlDir) ? fs.readdirSync(dlDir) : []);
  await page.click('#btn-png');
  const pngInfo = await waitFor(() => page.evaluate(() => window.__lifeReceipt.lastPng), 6000, 'lastPng');
  await waitFor(() => page.evaluate(() => document.getElementById('toast-msg').textContent === 'PNG로 저장했어요' && !document.getElementById('toast').hidden), 3000, 'png toast');
  if (pngInfo) {
    eq(pngInfo.width, 840, 'PNG width 2x (840)');
    check(pngInfo.height > 1200, `PNG height reasonable (${pngInfo.height})`);
    check(pngInfo.bytes > 25000, `PNG bytes healthy (${pngInfo.bytes})`);
  }
  const dlFile = await waitFor(() => {
    const files = fs.existsSync(dlDir) ? fs.readdirSync(dlDir).filter(f => f.endsWith('.png') && !beforeFiles.has(f)) : [];
    return files.length ? files[0] : null;
  }, 5000, 'downloaded png file');
  if (dlFile) {
    const buf = fs.readFileSync(path.join(dlDir, dlFile));
    check(buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'downloaded file has PNG signature');
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    eq(w, 840, 'downloaded PNG width 840');
    check(h > 1200, `downloaded PNG height (${h})`);
    check(/^life-receipt-\d{4}-\d{2}-\d{2}\.png$/.test(dlFile), 'downloaded PNG filename');
    fs.copyFileSync(path.join(dlDir, dlFile), path.join(shots, 'receipt-canvas.png'));
    const pixel = await page.evaluate(() => {
      const c = document.getElementById('receipt-canvas');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let opaque = 0, ink = 0, total = 0;
      for (let i = 0; i < d.length; i += 4 * 97) {
        total++;
        if (d[i + 3] === 255) opaque++;
        if (d[i + 3] === 255 && d[i] < 90 && d[i + 1] < 90) ink++;
      }
      const corner = ctx.getImageData(1, 1, 1, 1).data;
      const body = ctx.getImageData(18, 240, 1, 1).data;
      return { opaqueRatio: opaque / total, ink, corner: [corner[0], corner[1], corner[2], corner[3]], body: [body[0], body[1], body[2], body[3]], w: c.width, h: c.height };
    });
    eq(pixel.corner[3], 0, 'PNG corners are transparent (serrated cut)');
    check(pixel.opaqueRatio > 0.8, `PNG mostly opaque (${pixel.opaqueRatio.toFixed(2)})`);
    check(pixel.ink > 100, `PNG contains ink pixels (${pixel.ink})`);
    eq(pixel.body.slice(0, 3).join(','), '246,234,210', 'PNG paper matches cream palette');
    const fsize = fs.statSync(path.join(dlDir, dlFile)).size;
    check(fsize > 25000, `downloaded PNG file size (${fsize})`);
  }
  await page.evaluate(() => document.getElementById('toast').hidden = true);

  /* back to classic for the remaining screenshots/tests */
  await page.click('label[for="theme-classic"]');
  await selectAllType(page, '#title-input', '');
  await sleep(100);

  /* ---------- clear all + undo ---------- */
  await page.click('#btn-clear');
  await sleep(120);
  let cleared = await page.evaluate(() => ({
    count: window.__lifeReceipt.getState().items.length,
    emptyHidden: document.getElementById('r-empty').hidden,
    ulHidden: document.getElementById('r-items').hidden,
    total: document.getElementById('r-total-time').textContent,
    amt: document.getElementById('r-total-amt').textContent,
    balance: document.getElementById('r-balance').textContent,
    value: document.getElementById('r-value').textContent,
    bucket: window.__lifeReceipt.receipt().oneLiner.bucket,
    toast: document.getElementById('toast-msg').textContent,
    undo: document.getElementById('toast-action').hidden === false,
    legend: document.getElementById('r-ratio-legend').textContent
  }));
  eq(cleared.count, 0, 'clear empties items');
  eq(cleared.emptyHidden, false, 'empty state shows');
  eq(cleared.ulHidden, true, 'receipt list hidden when empty');
  eq(cleared.total, '0h 00m / 24h', 'empty total time');
  eq(cleared.amt, '₩0', 'empty amount');
  eq(cleared.balance, '—', 'empty balance dash');
  eq(cleared.value, '—', 'empty value dash');
  eq(cleared.bucket, 'empty', 'empty one-liner bucket');
  eq(cleared.undo, true, 'clear toast has undo');
  await auditPage(page, `${name} empty`);
  await page.screenshot({ path: path.join(shots, 'pc-empty.png') });
  await page.click('#toast-action');
  await sleep(120);
  const undoClear = await page.evaluate(() => ({
    count: window.__lifeReceipt.getState().items.length,
    total: document.getElementById('r-total-time').textContent,
    toast: document.getElementById('toast-msg').textContent,
    emptyHidden: document.getElementById('r-empty').hidden
  }));
  eq(undoClear.count, 11, 'undo restores cleared items');
  eq(undoClear.total, '24h 00m / 24h', 'undo restores total');
  eq(undoClear.emptyHidden, true, 'empty state hides after undo');
  eq(undoClear.toast, '되돌렸어요', 'restore toast');

  /* ---------- storage untouched ---------- */
  const storage = await page.evaluate(() => {
    const out = { local: null, session: null, cookie: null };
    try { out.local = window.localStorage.length; } catch (e) { out.local = 'err'; }
    try { out.session = window.sessionStorage.length; } catch (e) { out.session = 'err'; }
    out.cookie = document.cookie;
    return out;
  });
  eq(storage.local, 0, 'localStorage untouched');
  eq(storage.session, 0, 'sessionStorage untouched');
  eq(storage.cookie, '', 'no cookies set');

  /* ---------- privacy page ---------- */
  const pr = await page.goto(base + 'privacy.html', { waitUntil: 'load' });
  eq(pr && pr.status(), 200, 'privacy page HTTP 200');
  const prInfo = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1').textContent,
    back: !!document.querySelector('a.back-btn[href="./"]'),
    en: !!document.querySelector('section[lang="en"]'),
    hasScript: document.querySelectorAll('script').length,
    localStorage: (() => { try { return localStorage.length; } catch (e) { return 'err'; } })()
  }));
  check(prInfo.title.includes('개인정보'), 'privacy title');
  eq(prInfo.h1, '개인정보 처리방침', 'privacy h1');
  eq(prInfo.back, true, 'privacy back link');
  eq(prInfo.en, true, 'privacy English section');
  eq(prInfo.hasScript, 0, 'privacy page ships no JS');
  await auditPage(page, `${name} privacy`);
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('#receipt-paper .r-item');

  /* ---------- live asset check ---------- */
  const assets = ['', 'privacy.html', 'favicon.svg', 'assets/css/style.css', 'assets/js/core.js', 'assets/js/receipt-canvas.js', 'assets/js/app.js',
    'assets/img/og-cover.png', 'assets/fonts/nanum-gothic-coding-regular.woff2', 'assets/fonts/nanum-gothic-coding-bold.woff2',
    'assets/fonts/nanum-myeongjo-regular.woff2', 'assets/fonts/nanum-myeongjo-bold.woff2', 'assets/fonts/OFL-NanumGothicCoding.txt',
    'robots.txt', 'sitemap.xml', 'llms.txt', 'README.md'];
  const assetRes = [];
  for (const a of assets) {
    try {
      const r = await fetch(base + a, { cache: 'no-store' });
      assetRes.push({ a, status: r.status, len: (await r.text()).length });
    } catch (e) { assetRes.push({ a, status: 0, err: e.message }); }
  }
  try {
    const nf = await fetch(base + 'no-such-page-xyz.html', { cache: 'no-store' });
    assetRes.push({ a: '404-check', status: nf.status });
  } catch (e) { assetRes.push({ a: '404-check', status: 0, err: e.message }); }
  for (const r of assetRes) {
    if (r.a === '404-check') {
      if (base === 'http://127.0.0.1/') continue;
      check(r.status === 404, `unknown path returns 404 (got ${r.status})`);
    } else {
      eq(r.status, 200, `asset HTTP 200: ${r.a || 'index'}`);
      if (r.a !== '') check(r.len > 20, `asset has body: ${r.a}`);
    }
  }

  if (shots) {
    await page.goto(base, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await sleep(300);
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.screenshot({ path: path.join(shots, 'pc-home.png') });
    await page.screenshot({ path: path.join(shots, 'pc-full.png'), fullPage: true });
    await page.click('label[for="theme-night"]');
    await sleep(200);
    await page.screenshot({ path: path.join(shots, 'pc-night.png') });
    await page.click('label[for="theme-classic"]');
    await page.click('#lang-en');
    await sleep(200);
    await page.setViewport({ width: 1280, height: 1100, deviceScaleFactor: 1 });
    await page.screenshot({ path: path.join(shots, 'pc-en.png') });
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
  }

  await context.close();
}

async function runMobile(browser, base, origin, shots) {
  const name = 'mobile-390';
  const context = await browser.createBrowserContext();
  await context.overridePermissions(origin, ['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  wirePage(page, name, base);
  const res = await page.goto(base, { waitUntil: 'load', timeout: 60000 });
  eq(res && res.status(), 200, `${name} home HTTP 200`);
  await page.waitForSelector('#receipt-paper .r-item');
  await page.evaluate(() => document.fonts.ready);
  await sleep(350);

  await auditPage(page, `${name} initial`);
  await page.screenshot({ path: path.join(shots, 'mobile-home.png') });

  /* mobile order: presets → receipt → settings → items → share */
  const order = await page.evaluate(() => {
    const tops = ['#sec-presets', '.receipt-col', '#sec-settings', '#sec-items', '#sec-share'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top + window.scrollY));
    return { tops, ordered: tops.every((v, i) => i === 0 || v > tops[i - 1]) };
  });
  eq(order.ordered, true, `${name} mobile section order (presets → receipt → settings → items → share)`);

  const elShot = async (sel, file) => {
    const el = await page.$(sel);
    if (el) await el.screenshot({ path: path.join(shots, file) });
  };
  await elShot('.receipt-col', 'mobile-receipt.png');

  /* tap a preset on mobile */
  await page.click('[data-preset="overtime"]');
  await sleep(150);
  eq(await page.$eval('#r-total-amt', el => el.textContent), '₩41,800', `${name} preset tap works`);
  await page.click('[data-preset="internDay"]');
  await sleep(120);

  /* add category with touch, step & delete */
  await page.click('#quick-add [data-add="treat"]');
  await sleep(160);
  let m = await page.evaluate(() => ({
    count: window.__lifeReceipt.getState().items.length,
    total: document.getElementById('r-total-amt').textContent,
    minutes: window.__lifeReceipt.getState().items.slice(-1)[0].minutes
  }));
  eq(m.count, 12, `${name} quick add works`);
  eq(m.minutes, 20, `${name} treat default 20 min`);
  eq(m.total, '₩32,500', `${name} total after adding treat`);
  await page.click('#item-list .item:last-child [data-del]');
  await sleep(120);
  eq(await page.evaluate(() => window.__lifeReceipt.getState().items.length), 11, `${name} delete works`);
  await page.evaluate(() => document.getElementById('toast').hidden = true);

  /* theme + language on mobile with audits */
  await page.click('label[for="theme-night"]');
  await sleep(130);
  await auditPage(page, `${name} night`);
  await elShot('.receipt-col', 'mobile-receipt-night.png');
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(120);
    await page.screenshot({ path: path.join(shots, 'mobile-night.png') });
  }
  await page.click('label[for="theme-classic"]');
  await page.click('#lang-en');
  await sleep(200);
  await auditPage(page, `${name} english`);
  await elShot('#sec-items', 'mobile-items-en.png');
  await elShot('.receipt-col', 'mobile-receipt-en.png');
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(120);
    await page.screenshot({ path: path.join(shots, 'mobile-en.png') });
  }
  await page.click('#lang-ko');
  await sleep(160);

  /* amount & time inputs usable by tap */
  const lastId = await page.evaluate(() => window.__lifeReceipt.getState().items[0].id);
  await page.evaluate((id) => document.getElementById('h-' + id).scrollIntoView({ block: 'center', behavior: 'instant' }), lastId);
  await sleep(300);
  await page.tap(`#item-list .item:first-child [data-step="15"]`);
  await sleep(150);
  eq(await page.evaluate(() => window.__lifeReceipt.getState().items[0].minutes), 435, `${name} tap stepper works`);
  await page.tap(`#item-list .item:first-child [data-step="-15"]`);
  await sleep(150);
  eq(await page.evaluate(() => window.__lifeReceipt.getState().items[0].minutes), 420, `${name} tap stepper back works`);

  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(150);
  await auditPage(page, `${name} final`);
  await context.close();
}

async function runSmall(browser, base, width) {
  const name = `small-${width}`;
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height: 720, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  wirePage(page, name, base);
  const res = await page.goto(base, { waitUntil: 'load', timeout: 60000 });
  eq(res && res.status(), 200, `${name} HTTP 200`);
  await page.waitForSelector('#receipt-paper .r-item');
  await page.evaluate(() => document.fonts.ready);
  await sleep(250);
  await auditPage(page, `${name} ko`);
  await page.click('#lang-en');
  await sleep(180);
  await auditPage(page, `${name} en`);
  await context.close();
}

(async () => {
  const live = process.env.BASE_URL || '';
  const base = live || '';
  let server = null;
  let resolvedBase = base;
  if (!base) {
    const s = await startServer();
    server = s.server;
    resolvedBase = s.base;
  }
  if (!resolvedBase.endsWith('/')) resolvedBase += '/';
  const origin = new URL(resolvedBase).origin;
  const shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const dlDir = process.env.DL || fs.mkdtempSync(path.join(os.tmpdir(), 'life-receipt-dl-'));
  fs.mkdirSync(dlDir, { recursive: true });

  console.log(`Testing ${resolvedBase}${live ? ' (live)' : ' (local)'}`);
  const browser = await puppeteer.launch({
    executablePath: EXE,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb']
  });
  try {
    await runMainFlow(browser, resolvedBase, origin, dlDir, shots);
    await runMobile(browser, resolvedBase, origin, shots);
    await runSmall(browser, resolvedBase, 320);
  } finally {
    await browser.close();
    if (server) server.close();
  }

  if (consoleErrors.length) {
    console.log(`Console/page errors: ${consoleErrors.length}`);
    consoleErrors.slice(0, 12).forEach(e => console.log('  -', e));
    problems.push('console errors');
  } else {
    console.log('Console errors: 0');
  }
  if (failedRequests.length) {
    console.log(`Failed requests: ${failedRequests.length}`);
    failedRequests.slice(0, 12).forEach(e => console.log('  -', e));
    problems.push('failed requests');
  } else {
    console.log('Failed requests: 0');
  }

  if (problems.length) {
    console.log(`\nFAILED (${problems.length}):`);
    Array.from(new Set(problems)).slice(0, 60).forEach(p => console.log(' -', p));
    process.exit(1);
  }
  console.log(`PASS — ${stats.pushed} checks · PC 1280 + mobile 390 + 320 sanity · 0 console errors · 0 overflow · 0 targets <32px · flows OK`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
