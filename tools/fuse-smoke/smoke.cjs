const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  fs.mkdirSync('fuse-smoke-results', { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const logs = [], requests = [];
  page.on('console', msg => logs.push('console ' + msg.type() + ': ' + msg.text()));
  page.on('pageerror', e => logs.push('pageerror: ' + e.message));
  page.on('requestfailed', req => logs.push('requestfailed: ' + req.url() + ' ' + (req.failure()?.errorText || '')));
  page.on('response', res => { if (/\.(wasm|data|js)(\?|$)/.test(res.url())) requests.push({ url: res.url(), status: res.status() }); });
  let navigationError = null;
  try { await page.goto('http://127.0.0.1:8765/fuse.html', { waitUntil: 'domcontentloaded', timeout: 30000 }); }
  catch (e) { navigationError = e.message; }
  await page.waitForTimeout(12000);
  const state = await page.evaluate(() => ({ isolated: crossOriginIsolated, title: document.title, hasCanvas: !!document.querySelector('canvas') })).catch(e => ({ error: e.message }));
  await page.screenshot({ path: 'fuse-smoke-results/screenshot.png', fullPage: true }).catch(() => {});
  const report = { navigationError, state, requests, logs };
  fs.writeFileSync('fuse-smoke-results/report.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  if (navigationError || !state.isolated || !requests.some(x => x.url.includes('.wasm') && x.status === 200) || logs.some(x => x.startsWith('pageerror:'))) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
