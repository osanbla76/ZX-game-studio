'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const dir = 'fuse-smoke-results';
fs.mkdirSync(dir, { recursive: true });
const report = { started: new Date().toISOString(), resources: [], errors: [], samples: [], conclusion: 'incomplete' };
const save = () => fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
(async () => {
  const watchdog = setTimeout(() => { report.conclusion = 'timeout'; save(); process.exit(2); }, 45000);
  try {
    browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });
    const page = await browser.newPage();
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('crash', () => report.errors.push('renderer crashed'));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
    page.on('response', r => { if (/fuse\.(js|wasm|data)(\?|$)/.test(r.url())) report.resources.push({ file: r.url().split('/').pop(), status: r.status() }); });
    const response = await page.goto('http://127.0.0.1:8765/fuse.html', { waitUntil: 'domcontentloaded', timeout: 12000 });
    report.navigation = response.status();
    for (let i = 0; i < 3; i++) {
      await wait(4500);
      const sample = await Promise.race([
        page.evaluate(() => {
          const m = globalThis.Module || {};
          const s = m.fuse48ScreenStats || null;
          return { isolated: crossOriginIsolated, rom: m.fuse48RomInfo || null, screen: s ? JSON.parse(JSON.stringify(s)) : null };
        }),
        wait(2500).then(() => { throw new Error('JavaScript unresponsive'); })
      ]);
      report.samples.push(sample);
      save();
    }
    await Promise.race([page.screenshot({ path: path.join(dir, 'screenshot.png'), timeout: 4000 }), wait(4500).then(() => { throw new Error('Screenshot timeout'); })]);
    const resourcesOK = ['fuse.js','fuse.data','fuse.wasm'].every(f => report.resources.some(r => r.file === f && r.status === 200));
    const screens = report.samples.map(x => x.screen);
    const framesAdvance = screens.every(Boolean) && screens.at(-1).frames > screens[0].frames;
    const cyclesAdvance = screens.every(Boolean) && screens.at(-1).totalTstates > screens[0].totalTstates;
    const hashesChange = screens.every(Boolean) && new Set(screens.map(s => s.pixelHash)).size > 1;
    report.checks = { resourcesOK, rom16k: report.samples.every(x => x.rom?.bytes === 16384), framesAdvance, cyclesAdvance, hashesChange };
    report.conclusion = report.errors.length ? 'browser-error' : !resourcesOK ? 'missing-resources' : !screens.every(Boolean) ? 'telemetry-missing' : !framesAdvance || !cyclesAdvance ? 'emulation-not-progressing' : hashesChange ? 'framebuffer-changing' : 'framebuffer-static';
    report.finished = new Date().toISOString(); save();
    console.log(JSON.stringify({ conclusion: report.conclusion, checks: report.checks, samples: report.samples, errors: report.errors }, null, 2));
    process.exitCode = report.conclusion === 'framebuffer-changing' ? 0 : 1;
  } catch (e) { report.errors.push(e.message); report.conclusion = 'test-error'; save(); console.error(e.message); process.exitCode = 1; }
  finally { clearTimeout(watchdog); if (browser?.isConnected()) await Promise.race([browser.close().catch(() => {}), wait(1500)]); save(); }
})().catch(e => { report.errors.push(e.message); report.conclusion = 'fatal'; save(); process.exit(1); });
