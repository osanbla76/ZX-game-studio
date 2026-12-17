'use strict';
const playwrightModule = process.env.FUSE_PLAYWRIGHT_MODULE || 'playwright';
if (!['playwright', 'playwright-core'].includes(playwrightModule)) {
  throw new Error('FUSE_PLAYWRIGHT_MODULE must be playwright or playwright-core');
}
const { chromium } = require(playwrightModule);
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const output = 'fuse-smoke-results';
const manifestPath = process.env.FUSE_BUILD_MANIFEST;
const baseURL = process.env.FUSE_SMOKE_URL || 'http://127.0.0.1:8765';
fs.mkdirSync(output, { recursive: true });
const report = { started: new Date().toISOString(), responses: [], errors: [], samples: [], conclusion: 'incomplete' };
const save = () => fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
(async () => {
  const watchdog = setTimeout(() => { report.conclusion = 'timeout'; save(); process.exit(2); }, 90000);
  try {
    if (!manifestPath) throw new Error('FUSE_BUILD_MANIFEST must identify the newly built assets');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    // Only the isolated CI runner may disable the sandbox, and only while the
    // page is restricted to the local server that serves the freshly built Fuse.
    const noSandbox = process.env.FUSE_SMOKE_NO_SANDBOX === '1';
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.FUSE_CHROMIUM_PATH || undefined,
      args: ['--disable-dev-shm-usage'],
      chromiumSandbox: !noSandbox,
      ...(noSandbox ? {} : { ignoreDefaultArgs: ['--no-sandbox'] })
    });
    report.chromiumSandbox = !noSandbox;
    const context = await browser.newContext();
    await context.route('**/*', route =>
      route.request().url().startsWith(`${baseURL}/`) ? route.continue() : route.abort());
    const page = await context.newPage();
    const responseTasks = [];
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('crash', () => report.errors.push('renderer crashed'));
    page.on('console', m => {
      if (m.type() === 'error' || /\bAborted\s*\(/i.test(m.text())) report.errors.push(m.text());
    });
    page.on('response', r => {
      const name = path.basename(new URL(r.url()).pathname);
      if (['fuse.js', 'fuse.data', 'fuse.wasm'].includes(name)) {
        responseTasks.push((async () => {
          const entry = { name, status: r.status() };
          try { entry.sha256 = crypto.createHash('sha256').update(await r.body()).digest('hex'); }
          catch (error) { entry.error = error.message; }
          report.responses.push(entry);
        })());
      }
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const response = await page.goto(`${baseURL}/fuse.html`, { waitUntil: 'domcontentloaded', timeout: 12000 });
    report.navigation = response?.status() ?? null;
    const baseline = await cdp.send('Performance.getMetrics');
    const baselineTask = baseline.metrics.find(x => x.name === 'TaskDuration')?.value;
    const started = performance.now();
    for (let i = 0; i < 120; i++) {
      await delay(250);
      const video = await Promise.race([
        page.evaluate(() => {
          const canvas = document.querySelector('#canvas');
          const context = canvas?.getContext('2d');
          const stats = window.Module?.fuse48ScreenStats;
          if (!canvas || !context || !stats) return null;
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let hash = 2166136261;
          for (const byte of pixels) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
          return { ...stats, canvasWidth: canvas.width, canvasHeight: canvas.height, canvasHash: hash.toString(16).padStart(8, '0') };
        }),
        delay(1500).then(() => { throw new Error('Video telemetry timed out'); })
      ]);
      report.samples.push(video);
    }
    const metrics = await cdp.send('Performance.getMetrics');
    const elapsed = (performance.now() - started) / 1000;
    const task = metrics.metrics.find(x => x.name === 'TaskDuration')?.value - baselineTask;
    await Promise.all(responseTasks);
    report.pageState = await page.evaluate(() => ({
      isolated: crossOriginIsolated,
      started: document.querySelector('#output')?.value.includes('The Free Unix Spectrum Emulator (Fuse) version 1.10.2.') ?? false
    }));
    await page.screenshot({ path: path.join(output, 'screenshot.png'), timeout: 4000 });
    const videos = report.samples.filter(Boolean);
    const first = videos[0], last = videos.at(-1);
    report.checks = {
      freshAssets: ['fuse.js', 'fuse.data', 'fuse.wasm'].every(name =>
        report.responses.some(r => r.name === name && r.status === 200 && r.sha256 === manifest.assets?.[name] && !!r.sha256)),
      responsive: elapsed >= 30 && Number.isFinite(task) && task / elapsed <= 0.5,
      started: report.navigation === 200 && report.pageState.isolated && report.pageState.started,
      telemetry: videos.length >= 2,
      rom: last?.is48k === true && last.romBytes === 16384 && last.romFnv1a === '8985adc2',
      geometry: last?.width === 320 && last?.height === 240 && last?.canvasWidth === 320 && last?.canvasHeight === 240,
      cpu: !!first && last.frames - first.frames >= 100 && last.totalTstates - first.totalTstates >= 6988800 &&
        new Set(videos.map(v => v.pc)).size > 1,
      framebuffer: !!first && last.pixelWrites > first.pixelWrites && last.plot8Calls > 0 && last.frameEndCalls > first.frameEndCalls &&
        new Set(videos.map(v => v.pixelHash)).size > 1,
      canvas: new Set(videos.map(v => v.canvasHash)).size > 1
    };
    report.mainThread = { elapsedSeconds: elapsed, taskDurationSeconds: task };
    report.conclusion = report.errors.length === 0 && Object.values(report.checks).every(Boolean) ? 'passed' : 'failed';
    report.finished = new Date().toISOString();
    save();
    console.log(JSON.stringify({ conclusion: report.conclusion, checks: report.checks, mainThread: report.mainThread, errors: report.errors }, null, 2));
    process.exitCode = report.conclusion === 'passed' ? 0 : 1;
  } catch (error) {
    report.errors.push(error.stack || error.message);
    report.conclusion = 'test-error';
    save();
    console.error(error);
    process.exitCode = 1;
  } finally {
    clearTimeout(watchdog);
    if (browser?.isConnected()) await browser.close();
    save();
  }
})().catch(error => { console.error(error); process.exit(1); });
