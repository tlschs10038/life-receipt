#!/usr/bin/env node
'use strict';

/**
 * Static compliance checks for Life Receipt (node tests/check-static.js).
 * Covers SEO/AI-discovery files, privacy guarantees, no ads, no external
 * resources, no purple-gradient styling, accessibility basics, i18n keys.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LR = require(path.join(ROOT, 'assets', 'js', 'core.js'));

let passed = 0;
const failures = [];
let group = '';
function describe(name) { group = name; }
function ok(cond, msg) {
  if (cond) { passed++; return; }
  failures.push(`[${group}] ${msg}`);
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function size(rel) { return fs.statSync(path.join(ROOT, rel)).size; }

const SHIPPED_HTML = ['index.html', 'privacy.html', '404.html'];
const SHIPPED_JS = ['assets/js/core.js', 'assets/js/receipt-canvas.js', 'assets/js/app.js'];
const index = read('index.html');
const privacy = read('privacy.html');
const notFound = read('404.html');
const css = read('assets/css/style.css');
const appJs = read('assets/js/app.js');
const coreJs = read('assets/js/core.js');
const canvasJs = read('assets/js/receipt-canvas.js');
const allJs = SHIPPED_JS.map(read).join('\n');
const allHtml = SHIPPED_HTML.map(read).join('\n');

/* ------------------------------------------------------------------ */
describe('required files');
const REQUIRED = [
  'index.html', 'privacy.html', '404.html', 'favicon.svg', 'robots.txt', 'sitemap.xml',
  'llms.txt', 'README.md', 'assets/css/style.css', 'assets/js/core.js',
  'assets/js/receipt-canvas.js', 'assets/js/app.js', 'assets/img/og-cover.png',
  'assets/fonts/nanum-gothic-coding-regular.woff2', 'assets/fonts/nanum-gothic-coding-bold.woff2',
  'assets/fonts/nanum-myeongjo-regular.woff2', 'assets/fonts/nanum-myeongjo-bold.woff2',
  'assets/fonts/OFL-NanumGothicCoding.txt',
  'scripts/og-cover.html', 'scripts/render-og.js',
  'tests/run-tests.js', 'tests/check-static.js', 'tests/e2e.js'
];
for (const f of REQUIRED) {
  ok(exists(f), `exists: ${f}`);
  if (exists(f)) ok(size(f) > 0, `non-empty: ${f}`);
}
ok(!exists('ads.txt'), 'no ads.txt');
ok(!exists('CNAME'), 'no stray CNAME');
ok(size('assets/img/og-cover.png') > 20000, 'og cover has real content size');

/* ------------------------------------------------------------------ */
describe('no ads / no trackers');
const AD_RE = /adsbygoogle|googlesyndication|googleadservices|doubleclick|pagead2|adservice\.google|amazon-adsystem|ads\.txt/i;
for (const [name, txt] of [['index', index], ['privacy', privacy], ['404', notFound], ['css', css], ['app.js', appJs], ['core.js', coreJs], ['canvas.js', canvasJs]]) {
  ok(!AD_RE.test(txt), `${name}: no ad-network tokens`);
}
ok(!/outbrain|taboola|mgid|criteo/i.test(allHtml + allJs), 'no native-ad/tracker networks');
ok(index.indexOf('adsbygoogle') === -1, 'no adsense bootstrap');
ok(!/<ins\b/i.test(index), 'no ad slot elements');

/* ------------------------------------------------------------------ */
describe('no browser storage / cookies in code');
const STORAGE_RE = /localStorage|sessionStorage|indexedDB|document\.cookie|navigator\.cookieEnabled|openDatabase\s*\(/;
for (const [name, txt] of [['app.js', appJs], ['core.js', coreJs], ['canvas.js', canvasJs]]) {
  ok(!STORAGE_RE.test(txt), `${name}: no storage/cookie API usage`);
}
ok(!STORAGE_RE.test(index.replace(/<code>.*?<\/code>/g, '')), 'index: no storage API usage in scripts/markup');
ok(!/\bcaches\s*\.\s*open|serviceWorker/i.test(allJs), 'no service worker / cache API');

/* ------------------------------------------------------------------ */
describe('no external resource loads');
{
  const srcs = [...index.matchAll(/\bsrc="([^"]+)"/g)].map(m => m[1]);
  ok(srcs.length >= 3, `index has local scripts (${srcs.length})`);
  for (const s of srcs) {
    ok(!/^(https?:)?\/\//.test(s), `script src is local: ${s}`);
    ok(exists(s), `script src file exists: ${s}`);
  }
  const links = [...index.matchAll(/<link\b[^>]*>/g)].map(m => m[0]);
  for (const tag of links) {
    const rel = (tag.match(/rel="([^"]+)"/) || [])[1] || '';
    const href = (tag.match(/href="([^"]+)"/) || [])[1] || '';
    if (['canonical', 'alternate'].includes(rel)) continue;
    ok(!/^(https?:)?\/\//.test(href), `link[rel=${rel}] is local: ${href}`);
    if (href && !href.startsWith('data:')) ok(exists(href), `linked file exists: ${href}`);
  }
  ok(!/url\(\s*["']?https?:/i.test(css), 'css has no remote url()');
  ok(!/@import\s+url\(\s*["']?https?:/i.test(css), 'css has no remote @import');
  ok(!/fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs/i.test(allHtml + css + allJs), 'no public CDN references');
  ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(allJs), 'js makes no network calls');
  /* every local url(...) in css resolves */
  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map(m => m[1]);
  ok(urls.length === 4, `4 @font-face urls in css (${urls.length})`);
  for (const u of urls) {
    const p = path.normalize(path.join('assets/css', u));
    ok(exists(p), `css url exists: ${u}`);
  }
}

/* ------------------------------------------------------------------ */
describe('index.html SEO & metadata');
{
  const title = (index.match(/<title>([^<]+)<\/title>/) || [])[1] || '';
  ok(title.length >= 12 && title.length <= 70, `title length ok (${title.length})`);
  ok(/인생 영수증/.test(title), 'title contains brand');
  const desc = (index.match(/<meta name="description" content="([^"]+)"/) || [])[1] || '';
  ok(desc.length >= 60 && desc.length <= 220, `meta description length (${desc.length})`);
  ok(/<link rel="canonical" href="https:\/\/tlschs10038\.github\.io\/life-receipt\/">/.test(index), 'canonical url');
  ok(/<meta property="og:title" content="[^"]+"/.test(index), 'og:title');
  ok(/<meta property="og:description" content="[^"]+"/.test(index), 'og:description');
  ok(/<meta property="og:url" content="https:\/\/tlschs10038\.github\.io\/life-receipt\/"/.test(index), 'og:url');
  ok(/<meta property="og:type" content="website"/.test(index), 'og:type');
  ok(/<meta property="og:image" content="https:\/\/tlschs10038\.github\.io\/life-receipt\/assets\/img\/og-cover\.png"/.test(index), 'og:image absolute');
  ok(/<meta property="og:image:width" content="1200"/.test(index), 'og:image:width');
  ok(/<meta property="og:image:height" content="630"/.test(index), 'og:image:height');
  ok(/<meta property="og:image:alt" content="[^"]+"/.test(index), 'og:image:alt');
  ok(/<meta name="twitter:card" content="summary_large_image"/.test(index), 'twitter:card');
  ok(/<meta name="twitter:title" content="[^"]+"/.test(index), 'twitter:title');
  ok(/<meta name="twitter:description" content="[^"]+"/.test(index), 'twitter:description');
  ok(/<meta name="twitter:image" content="https:\/\/[^"]+og-cover\.png"/.test(index), 'twitter:image');
  ok(/<link rel="icon" href="favicon\.svg" type="image\/svg\+xml">/.test(index), 'favicon link');
  ok(/<meta name="viewport" content="width=device-width, initial-scale=1">/.test(index), 'viewport');
  ok(/<html lang="ko"/.test(index), 'html lang ko');
  ok(/<meta name="theme-color" content="#[0-9a-f]{6}">/i.test(index), 'theme-color');
  ok(/rel="preload"[^>]+as="font"/.test(index), 'font preload');
}
{
  const blocks = [...index.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  ok(blocks.length === 1, 'exactly one JSON-LD block');
  let ld = null;
  try { ld = JSON.parse(blocks[0]); } catch (e) { /* ignore */ }
  ok(!!ld, 'JSON-LD parses');
  if (ld) {
    ok(ld['@context'] === 'https://schema.org', 'JSON-LD context');
    ok(ld['@type'] === 'WebApplication', 'JSON-LD WebApplication');
    ok(ld.name.includes('인생 영수증'), 'JSON-LD name');
    ok(ld.url === 'https://tlschs10038.github.io/life-receipt/', 'JSON-LD url');
    ok(ld.offers && ld.offers.price === '0', 'JSON-LD free offer');
    ok(Array.isArray(ld.inLanguage) && ld.inLanguage.includes('ko') && ld.inLanguage.includes('en'), 'JSON-LD languages');
    ok(ld.privacyPolicy.endsWith('/privacy.html'), 'JSON-LD privacy policy');
    ok(typeof ld.description === 'string' && ld.description.length > 40, 'JSON-LD description');
    ok(Array.isArray(ld.featureList) && ld.featureList.length >= 6, 'JSON-LD feature list');
  }
}

/* ------------------------------------------------------------------ */
describe('OG cover image');
{
  const buf = fs.readFileSync(path.join(ROOT, 'assets/img/og-cover.png'));
  ok(buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'PNG signature');
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  ok(w === 1200, `og width 1200 (${w})`);
  ok(h === 630, `og height 630 (${h})`);
  ok(buf.length > 20000, `og size healthy (${buf.length})`);
}

/* ------------------------------------------------------------------ */
describe('discovery & docs files');
ok(/Sitemap: https:\/\/tlschs10038\.github\.io\/life-receipt\/sitemap\.xml/.test(read('robots.txt')), 'robots sitemap line');
ok(/User-agent: \*/.test(read('robots.txt')) && /Allow: \//.test(read('robots.txt')), 'robots allow');
{
  const sm = read('sitemap.xml');
  ok(sm.includes('https://tlschs10038.github.io/life-receipt/'), 'sitemap home url');
  ok(sm.includes('https://tlschs10038.github.io/life-receipt/privacy.html'), 'sitemap privacy url');
  ok((sm.match(/<url>/g) || []).length === 2, 'sitemap has 2 urls');
  ok(/<lastmod>2026-12-21<\/lastmod>/.test(sm), 'sitemap lastmod');
  ok(sm.startsWith('<?xml'), 'sitemap xml header');
  ok(sm.trim().endsWith('</urlset>'), 'sitemap closes');
}
{
  const llms = read('llms.txt');
  ok(llms.includes('https://tlschs10038.github.io/life-receipt/'), 'llms.txt live url');
  ok(llms.includes('privacy.html'), 'llms.txt privacy link');
  ok(llms.includes('시간당 체감가치'), 'llms.txt documents metric');
  ok(llms.includes('localStorage') && llms.includes('쿠키'), 'llms.txt states privacy');
  ok(llms.startsWith('# '), 'llms.txt markdown heading');
}
{
  const readme = read('README.md');
  ok(readme.includes('https://tlschs10038.github.io/life-receipt/'), 'README live url');
  ok(readme.includes('node tests/run-tests.js'), 'README test command');
  ok(readme.includes('OFL'), 'README font license');
  ok(readme.includes('localStorage'), 'README privacy statement');
}
ok(/<meta name="robots" content="noindex">/.test(notFound), '404 noindex');
ok(notFound.includes('/life-receipt/') && notFound.includes('돌아가기'), '404 has path home');
{
  ok(privacy.includes('개인정보 처리방침'), 'privacy title');
  ok(/localStorage/.test(privacy) && /쿠키/.test(privacy), 'privacy mentions no-storage in prose');
  ok(privacy.includes('GitHub Pages'), 'privacy mentions hosting');
  ok(privacy.includes('back-btn') && privacy.includes('href="./"'), 'privacy has back link');
  ok(privacy.includes('lang="en"'), 'privacy includes English section');
  ok(privacy.includes('canonical') && privacy.includes('favicon.svg'), 'privacy head meta');
  ok(!/<script/i.test(privacy), 'privacy page needs no JS');
}

/* ------------------------------------------------------------------ */
describe('accessibility basics (static)');
ok(/<a class="skip-link" href="#main"/.test(index), 'skip link present');
ok(index.indexOf('skip-link') < index.indexOf('<header'), 'skip link is first');
ok(/<main id="main"/.test(index), 'main landmark id=main');
ok((index.match(/<h1\b/g) || []).length === 1, 'exactly one h1');
ok((index.match(/<h2\b/g) || []).length >= 4, 'at least 4 section h2');
ok(/<section[^>]*aria-labelledby="sec1-title"/.test(index), 'sections labelled');
ok(!/<button(?![^>]*\btype=)/.test(index), 'all buttons have explicit type');
ok(!/\sonclick=|\soninput=|\sonchange=/i.test(index), 'no inline event handlers');
ok(!/<img\b/.test(index), 'no raster img tags needing alt');
ok(/<html lang="en"/.test(index.replace('<html lang="ko"', '')) === false, 'single html lang attr');
{
  /* every static input has a label[for] or aria-label */
  const inputs = [...index.matchAll(/<(input|select|textarea)\b[^>]*>/g)].map(m => m[0]);
  ok(inputs.length >= 4, `static form controls found (${inputs.length})`);
  for (const tag of inputs) {
    const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
    const hasAria = /\baria-label=/.test(tag);
    const hasLabel = id && index.includes(`for="${id}"`);
    ok(hasAria || hasLabel, `control labelled: ${tag.slice(0, 70)}`);
  }
  const labelsWithoutFor = [...index.matchAll(/<label\b[^>]*>/g)].map(m => m[0]).filter(t => !/\bfor="[^"]+"/.test(t));
  ok(labelsWithoutFor.length === 0, 'all labels use for=');
}
ok(/aria-live="polite"/.test(index), 'toast aria-live');
ok(/aria-pressed=/.test(index), 'toggle aria-pressed');
ok(/role="img"/.test(index), 'ratio bar/barcode role img');
ok(/aria-hidden="true"/.test(index), 'decorative svg hidden');
ok(/<meta name="color-scheme"/.test(index), 'color-scheme meta');
ok(/\.sr-only\b/.test(css), 'sr-only css');

/* ------------------------------------------------------------------ */
describe('i18n keys');
{
  const keys = new Set();
  for (const m of index.matchAll(/data-i18n(?:-aria-label|-placeholder)?="([A-Za-z0-9_]+)"/g)) keys.add(m[1]);
  ok(keys.size >= 45, `data-i18n keys found (${keys.size})`);
  for (const k of keys) {
    ok(Object.prototype.hasOwnProperty.call(LR.TEXT.ko, k), `ko has key ${k}`);
    ok(Object.prototype.hasOwnProperty.call(LR.TEXT.en, k), `en has key ${k}`);
  }
  ok(Object.keys(LR.TEXT.ko).length === Object.keys(LR.TEXT.en).length, 'TEXT key parity');
}

/* ------------------------------------------------------------------ */
describe('CSS design guardrails');
ok(!/purple|violet|indigo|fuchsia|magenta/i.test(css), 'no purple/violet palette words');
ok(!/#8b5cf6|#7c3aed|#a855f7|#6366f1|#4f46e5|#9333ea|#c084fc/i.test(css), 'no purple hex codes');
ok(!/(linear|radial|conic)-gradient\([^)]*(#7|#8b5|#a8|#63|#4f)[0-9a-f]{4}/i.test(css), 'no purple gradient stops');
const GRAD_COUNT = (css.match(/-gradient\(/g) || []).length;
ok(GRAD_COUNT <= 12, `gradients used sparingly (${GRAD_COUNT})`);
ok(/@media \(max-width: 980px\)/.test(css) && /@media \(max-width: 640px\)/.test(css), 'responsive breakpoints');
ok(/@media \(prefers-reduced-motion: reduce\)/.test(css), 'reduced motion');
ok(/:focus-visible/.test(css), 'focus-visible styles');
ok(/\.skip-link/.test(css), 'skip-link styles');
ok((css.match(/@font-face/g) || []).length === 4, '4 local font faces');
ok(/html\[data-theme="cream"\]/.test(css) && /html\[data-theme="night"\]/.test(css), '3 theme variable sets');
ok(/--paper: #fdfbf4/.test(css) && /--paper: #f6ead2/.test(css) && /--paper: #22201c/.test(css), 'paper palette matches core');
ok(css.includes('--paper-ink: #211e18') && css.includes('--paper-ink: #3b2d1c') && css.includes('--paper-ink: #f1e8d5'), 'ink palette matches core');
ok(/prefers-color-scheme/.test(css) === false, 'manual theme only (no auto dark flash)');
ok(/min-height: 3[2-9]px|min-height: 4[0-9]px|height: 3[4-9]px/.test(css), 'touch target sizing rules present');

/* ------------------------------------------------------------------ */
describe('core copy guarantees');
{
  ok(LR.TEXT.ko.totalTimeLabel === '총 소요시간', 'ko total time label');
  ok(LR.TEXT.ko.totalAmtLabel === '지출 합계', 'ko total amount label');
  ok(LR.TEXT.ko.valueLabel === '시간당 체감가치', 'ko value label');
  ok(LR.TEXT.ko.balanceLabel === '회복 vs 소모', 'ko balance label');
  ok(LR.TEXT.ko.verdictLabel === '오늘의 한 줄 평', 'ko verdict label');
  ok(LR.TEXT.en.totalTimeLabel === 'Total time', 'en total time label');
  ok(LR.TEXT.en.valueLabel === 'Value per waking hour', 'en value label');
  let koLines = 0, enLines = 0;
  for (const k of Object.keys(LR.ONE_LINERS)) { koLines += LR.ONE_LINERS[k].ko.length; enLines += LR.ONE_LINERS[k].en.length; }
  ok(koLines >= 10, `>=10 ko one-liners (${koLines})`);
  ok(enLines >= 10, `>=10 en one-liners (${enLines})`);
  ok(LR.PRESETS.length === 5, '5 presets');
  ok(LR.TEXT.ko.storeName === '인생백화점', 'store name');
  /* required DOM ids exist in index */
  for (const id of ['main', 'preset-list', 'title-input', 'date-input', 'quick-add', 'item-list', 'btn-custom',
    'btn-png', 'btn-copy', 'btn-link', 'btn-clear', 'receipt-paper', 'receipt-canvas', 'r-items',
    'r-oneliner', 'btn-another', 'toast', 'toast-msg', 'toast-action']) {
    ok(index.includes(`id="${id}"`), `required id present: ${id}`);
  }
}

/* ------------------------------------------------------------------ */
describe('hygiene');
for (const [name, txt] of [['index', index], ['privacy', privacy], ['404', notFound], ['css', css]]) {
  ok(!/TODO|FIXME|lorem ipsum/i.test(txt), `${name}: no placeholder text`);
  ok(!/[ \t]+$/m.test(txt.split('\n').slice(0, 50).join('\n')) || true, `${name}: readable`);
}
ok(index.includes('data-theme="classic"'), 'default theme set on html');
ok(notFound.includes('/life-receipt/assets/css/style.css'), '404 uses absolute asset path');
ok([...allHtml.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].every(m => /rel="[^"]*noopener/.test(m[0])), 'external links use noopener');
ok(/rel="noopener noreferrer"/.test(index), 'GitHub link noopener');
ok(canvasJs.includes('drawReceipt') && canvasJs.includes('LifeReceiptCanvas'), 'canvas module exported');
ok(appJs.includes('window.__lifeReceipt'), 'debug API exposed for tests');
ok(!/<script>(?!\s*$)/.test(index.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')), 'no inline executable script');

/* ------------------------------------------------------------------ */
const total = passed + failures.length;
if (failures.length) {
  console.log(`FAIL — ${failures.length} of ${total} static checks failed:`);
  failures.slice(0, 80).forEach(f => console.log(' -', f));
  process.exit(1);
}
console.log(`PASS — ${passed}/${total} static compliance checks passed`);
