'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const output = 'fuse-smoke-results';
fs.mkdirSync(output, { recursive: true });
const report = { started: new Date().toISOString(), responses: [], events: [], samples: [], conclusion: 'incomplete' };
const log = (kind, message) => report.events.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 1200) });
const save = () => fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
(async () => {
  const watchdog = setTimeout(() => { report.conclusion = 'timeout'; log('watchdog', '45 seconds'); save(); process.exit(2); }, 45000);
  try {
    browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('console', m => log('console-' + m.type(), m.text()));
    page.on('pageerror', e => log('pageerror', e.message));
    page.on('crash', () => log('page-crash', 'Renderer crashed'));
    page.on('response', r => { if (/fuse\.(js|wasm|data)(\?|$)/.test(r.url())) report.responses.push({ url: r.url(), status: r.status() }); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    try { const r = await page.goto('http://127.0.0.1:8765/fuse.html', { waitUntil: 'domcontentloaded', timeout: 12000 }); report.navigation = r?.status(); }
    catch (e) { report.navigationError = e.message; }
    for (let i = 0; i < 5; i++) {
      await delay(3000);
      const sample = { second: (i + 1) * 3, closed: page.isClosed() };
      try { const m = await Promise.race([cdp.send('Performance.getMetrics'), delay(1500).then(() => { throw Error('CDP timeout'); })]); sample.metrics = Object.fromEntries(m.metrics.filter(x => ['TaskDuration','ScriptDuration'].includes(x.name)).map(x => [x.name,x.value])); }
      catch (e) { sample.error = e.message; }
      report.samples.push(sample); save();
      if (page.isClosed()) break;
    }
    try {
      report.state = await Promise.race([
        page.evaluate(() => {
          const m = globalThis.Module || {};
          const rom = m.fuse48RomInfo || null;
          const screen = m.fuse48ScreenStats || null;
          return { isolated: crossOriginIsolated, title: document.title, canvas: !!document.querySelector('canvas'), rom, screen };
        }),
        delay(2500).then(() => { throw Error('JavaScript unresponsive'); })
      ]);
    } catch (e) { report.state = { error: e.message }; }
    const loaded = ['fuse.js','fuse.data','fuse.wasm'].every(n => report.responses.some(r => r.url.includes(n) && r.status === 200));
    const errors = report.events.filter(x => x.kind === 'pageerror' || x.kind === 'page-crash');
    const s = report.state || {};
    report.conclusion = !loaded ? 'missing-resources' : errors.length ? 'browser-error' : s.error ? 'javascript-unresponsive' : !s.rom || !s.screen ? 'telemetry-missing' : 'telemetry-present-not-emulation-verified';
    report.finished = new Date().toISOString(); save();
    console.log(JSON.stringify({ conclusion: report.conclusion, state: report.state, responses: report.responses, errors }, null, 2));
    process.exitCode = report.conclusion === 'telemetry-present-not-emulation-verified' ? 0 : 1;
  } catch (e) { log('fatal', e.stack || e.message); report.conclusion = 'test-error'; save(); process.exitCode = 1; }
  finally { if (browser?.isConnected()) await Promise.race([browser.close().catch(() => {}), delay(1500)]); clearTimeout(watchdog); save(); }
})().catch(e => { log('unhandled', e.message); save(); process.exit(1); });
