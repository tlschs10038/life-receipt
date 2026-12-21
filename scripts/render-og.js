#!/usr/bin/env node
'use strict';

/**
 * Render scripts/og-cover.html to assets/img/og-cover.png (1200x630) using the
 * bundled Chrome headless shell. Run from anywhere:
 *
 *   LD_LIBRARY_PATH=/workspace/.tools/sysroot/usr/lib/x86_64-linux-gnu:/workspace/.tools/sysroot/lib/x86_64-linux-gnu \
 *   NODE_PATH=/workspace/.tools/node_modules \
 *   /workspace/.tools/node-v26.15.0-linux-x64/bin/node scripts/render-og.js
 */

const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const HTML = 'file://' + path.join(ROOT, 'scripts', 'og-cover.html');
const OUT = path.join(ROOT, 'assets', 'img', 'og-cover.png');
const EXE =
  process.env.CHROME_BIN ||
  '/workspace/.tools/browsers/chrome-headless-shell/linux-131.0.6778.204/chrome-headless-shell-linux64/chrome-headless-shell';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: EXE,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files', '--force-color-profile=srgb']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
  await page.goto(HTML, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT, type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  console.log('wrote', OUT);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
