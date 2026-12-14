'use strict';
// ZX OSpectrum: bounded Chromium diagnostic for Fuse. No claim of emulation success.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const output = 'fuse-smoke-results';
const maxMainThreadTaskRatio = 0.5;
const sampleIntervalMs = 3000;
const sampleCount = 10;
fs.mkdirSync(output, { recursive: true });
const report = { started: new Date().toISOString(), navigation: null, responses: [], events: [], samples: [], conclusion: 'incomplete' };
const log = (kind, message) => {
  report.events.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 1200) });
};
const save = () => fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
(async () => {
  const watchdog = setTimeout(() => { log('watchdog', 'Global 75-second limit reached'); report.conclusion = 'timeout'; save(); process.exit(2); }, 75000);
  watchdog.unref();
  try {
    browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });
    browser.on('disconnected', () => { log('browser', 'Chromium disconnected'); save(); });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('crash', () => log('page', 'Chromium page crashed'));
    page.on('close', () => log('page', 'Page closed'));
    page.on('console', m => log('console-' + m.type(), m.text()));
    page.on('pageerror', e => log('pageerror', e.message));
    page.on('requestfailed', r => log('requestfailed', r.url() + ' ' + (r.failure()?.errorText || '')));
    page.on('response', r => {
      if (/fuse\.(js|wasm|data)(\?|$)/.test(r.url())) report.responses.push({ url: r.url(), status: r.status() });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable').catch(e => log('cdp', e.message));
    try {
      const response = await page.goto('http://127.0.0.1:8765/fuse.html', { waitUntil: 'domcontentloaded', timeout: 12000 });
      report.navigation = { status: response?.status() ?? null };
    } catch (e) {
      report.navigation = { error: e.message };
      log('navigation', e.message);
    }
    // Sample in a bounded way. CDP works even when page JavaScript is busy.
    let baselineTaskDuration;
    try {
      const baseline = await cdp.send('Performance.getMetrics');
      baselineTaskDuration = baseline.metrics.find(x => x.name === 'TaskDuration')?.value;
    } catch (e) { log('cdp-baseline', e.message); }
    const samplingStartedAt = Number(process.hrtime.bigint()) / 1e9;
    for (let i = 0; i < sampleCount; i++) {
      await delay(sampleIntervalMs);
      const sample = {
        second: (i + 1) * sampleIntervalMs / 1000,
        monotonicSeconds: Number(process.hrtime.bigint()) / 1e9,
        pageClosed: page.isClosed()
      };
      try {
        const metrics = await Promise.race([
          cdp.send('Performance.getMetrics'),
          delay(1500).then(() => { throw Error('CDP metrics timed out'); })
        ]);
        const keep = new Set(['TaskDuration', 'ScriptDuration', 'JSHeapUsedSize', 'Nodes']);
        sample.metrics = Object.fromEntries(metrics.metrics.filter(x => keep.has(x.name)).map(x => [x.name, x.value]));
      } catch (e) { sample.cdpError = e.message; }
      report.samples.push(sample);
      save();
      if (page.isClosed()) break;
    }
    // Evaluate is intentionally time-boxed: blocked JS must not hang the job.
    try {
      report.pageState = await Promise.race([
        page.evaluate(() => ({
          isolated: crossOriginIsolated,
          title: document.title,
          started: document.querySelector('#output')?.value.includes('The Free Unix Spectrum Emulator (Fuse) version 1.10.2.') ?? false
        })),
        delay(2500).then(() => { throw Error('Page JavaScript unresponsive after 2.5 seconds'); })
      ]);
    } catch (e) { report.pageState = { error: e.message }; }
    try {
      await Promise.race([page.screenshot({ path: path.join(output, 'screenshot.png'), timeout: 2500 }), delay(3000)]);
    } catch (e) { log('screenshot', e.message); }
    const loaded = ['fuse.js', 'fuse.data', 'fuse.wasm'].every(n => report.responses.some(r => r.url.includes(n) && r.status === 200));
    const errors = report.events.filter(x => x.kind === 'pageerror' || x.kind === 'page');
    report.abortedErrors = report.events.filter(x =>
      /\bAborted\s*\(\s*\)|\bAborted(?:!|:)/i.test(x.message));
    const metricSamples = report.samples.filter(sample =>
      Number.isFinite(sample.metrics?.TaskDuration) && Number.isFinite(sample.monotonicSeconds));
    if (metricSamples.length === sampleCount && Number.isFinite(baselineTaskDuration)) {
      const last = metricSamples[metricSamples.length - 1];
      const elapsedSeconds = last.monotonicSeconds - samplingStartedAt;
      const taskDurationSeconds = last.metrics.TaskDuration - baselineTaskDuration;
      report.mainThread = {
        elapsedSeconds: +elapsedSeconds.toFixed(3),
        taskDurationSeconds: +taskDurationSeconds.toFixed(3),
        taskRatio: +(taskDurationSeconds / elapsedSeconds).toFixed(3)
      };
    } else {
      report.mainThread = { error: 'Insufficient CDP TaskDuration samples' };
    }
    report.conclusion = !loaded ? 'missing-resources' :
      errors.length ? 'browser-error' :
      report.abortedErrors.length ? 'fuse-aborted' :
      report.pageState?.error ? 'javascript-unresponsive' :
      !report.pageState?.isolated ? 'cross-origin-isolation-missing' :
      !report.pageState?.started ? 'fuse-not-started' :
      report.samples.length !== sampleCount ? 'incomplete-30-second-sampling' :
      report.mainThread?.error ? 'main-thread-metrics-unavailable' :
      report.mainThread.taskRatio > maxMainThreadTaskRatio ? 'main-thread-busy' :
      'browser-responsive-fuse-started-not-emulation-verified';
    report.finished = new Date().toISOString();
    save();
    console.log(JSON.stringify({ conclusion: report.conclusion, pageState: report.pageState, mainThread: report.mainThread, responses: report.responses, samples: report.samples, errors, abortedErrors: report.abortedErrors }, null, 2));
    process.exitCode = report.conclusion === 'browser-responsive-fuse-started-not-emulation-verified' ? 0 : 1;
  } catch (e) {
    log('fatal', e.stack || e.message); report.conclusion = 'test-error'; save(); console.error(e); process.exitCode = 1;
  } finally {
    if (browser?.isConnected()) await Promise.race([browser.close().catch(() => {}), delay(1500)]);
    clearTimeout(watchdog);
    save();
  }
})().catch(e => { log('unhandled', e.stack || e.message); save(); console.error(e); process.exit(1); });
