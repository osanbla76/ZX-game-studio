'use strict';
// ZX OSpectrum: bounded Chromium diagnostic for Fuse. No claim of emulation success.
let playwrightModule;
try {
  playwrightModule = require.resolve('playwright');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  playwrightModule = require.resolve('playwright-core');
}
const { chromium } = require(playwrightModule);
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const output = 'fuse-smoke-results';
const maxMainThreadTaskRatio = 0.5;
const require48kVideo = process.env.FUSE_REQUIRE_48K_VIDEO === '1';
const sampleIntervalMs = require48kVideo ? 250 : 3000;
const sampleCount = require48kVideo ? 120 : 10;
const expected48kRom = { bytes: 16384, fnv1a: '8985adc2' };
let buildManifest = null;
let buildManifestError = null;
if (require48kVideo) {
  try {
    buildManifest = JSON.parse(fs.readFileSync(process.env.FUSE_BUILD_MANIFEST, 'utf8'));
  } catch (error) {
    buildManifestError = error.message;
  }
}
fs.mkdirSync(output, { recursive: true });
const report = {
  started: new Date().toISOString(),
  videoValidation: require48kVideo,
  buildManifestError,
  navigation: null,
  responses: [],
  events: [],
  samples: [],
  conclusion: 'incomplete'
};
const log = (kind, message) => {
  report.events.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 1200) });
};
const save = () => fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
(async () => {
  const watchdog = setTimeout(() => { log('watchdog', 'Global 90-second limit reached'); report.conclusion = 'timeout'; save(); process.exit(2); }, 90000);
  watchdog.unref();
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-dev-shm-usage'],
      ignoreDefaultArgs: ['--no-sandbox'],
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
    });
    browser.on('disconnected', () => { log('browser', 'Chromium disconnected'); save(); });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('crash', () => log('page', 'Chromium page crashed'));
    page.on('close', () => log('page', 'Page closed'));
    page.on('console', m => log('console-' + m.type(), m.text()));
    page.on('pageerror', e => log('pageerror', e.message));
    page.on('requestfailed', r => log('requestfailed', r.url() + ' ' + (r.failure()?.errorText || '')));
    const responseTasks = [];
    page.on('response', r => {
      if (/fuse\.(js|wasm|data)(\?|$)/.test(r.url())) {
        responseTasks.push((async () => {
          const asset = { url: r.url(), name: path.basename(new URL(r.url()).pathname), status: r.status() };
          try {
            asset.sha256 = crypto.createHash('sha256').update(await r.body()).digest('hex');
          } catch (error) {
            asset.bodyError = error.message;
          }
          report.responses.push(asset);
        })());
      }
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
      if (require48kVideo) {
        try {
          sample.video = await Promise.race([
            page.evaluate(() => {
              const canvas = document.querySelector('#canvas');
              const context = canvas?.getContext('2d');
              const stats = window.Module?.fuseScreenStats;
              if (!canvas || !context || !stats) return null;
              const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
              let hash = 2166136261;
              for (let i = 0; i < pixels.length; i++) hash = Math.imul(hash ^ pixels[i], 16777619) >>> 0;
              return { ...stats, canvasWidth: canvas.width, canvasHeight: canvas.height, canvasHash: hash.toString(16).padStart(8, '0') };
            }),
            delay(1000).then(() => { throw Error('Video telemetry timed out'); })
          ]);
        } catch (e) { sample.videoError = e.message; }
      }
      report.samples.push(sample);
      save();
      if (page.isClosed()) break;
    }
    await Promise.all(responseTasks);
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
    const errors = report.events.filter(x =>
      x.kind === 'pageerror' || x.kind === 'page' || x.kind === 'console-error');
    report.abortedErrors = report.events.filter(x =>
      /\bAborted\s*\(\s*\)|\bAborted(?:!|:)/i.test(x.message));
    const videoSamples = report.samples.map(sample => sample.video).filter(Boolean);
    if (!require48kVideo) {
      report.emulation = { skipped: true };
    } else if (videoSamples.length > 1) {
      const first = videoSamples[0];
      const last = videoSamples[videoSamples.length - 1];
      report.emulation = {
        samples: videoSamples.length,
        width: last.width,
        height: last.height,
        canvasWidth: last.canvasWidth,
        canvasHeight: last.canvasHeight,
        is48k: last.is48k,
        romBytes: last.romBytes,
        romFnv1a: last.romFnv1a,
        pixelsWritten: last.pixelsWritten,
        nonZeroPixels: last.nonZeroPixels,
        framesAdvanced: last.frames - first.frames,
        totalTstatesAdvanced: last.totalTstates - first.totalTstates,
        pcChanged: first.pc !== last.pc,
        sourcePixelsChanged: new Set(videoSamples.map(sample => sample.pixelHash)).size > 1,
        canvasPixelsChanged: new Set(videoSamples.map(sample => sample.canvasHash)).size > 1
      };
    } else {
      report.emulation = { error: 'Insufficient video telemetry samples' };
    }
    const requiredAssets = ['fuse.js', 'fuse.wasm', 'fuse.data'];
    report.buildAssets = {
      expected: buildManifest?.assets || null,
      actual: Object.fromEntries(report.responses.map(asset => [asset.name, asset.sha256 || null])),
      match: !!buildManifest && requiredAssets.every(name =>
        report.responses.some(asset =>
          asset.name === name && asset.status === 200 &&
          asset.sha256 === buildManifest.assets?.[name]))
    };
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
      require48kVideo && !buildManifest ? 'build-manifest-unavailable' :
      require48kVideo && !report.buildAssets.match ? 'stale-build-assets' :
      errors.length ? 'browser-error' :
      report.abortedErrors.length ? 'fuse-aborted' :
      report.pageState?.error ? 'javascript-unresponsive' :
      !report.pageState?.isolated ? 'cross-origin-isolation-missing' :
      !report.pageState?.started ? 'fuse-not-started' :
      report.samples.length !== sampleCount ? 'incomplete-30-second-sampling' :
      report.mainThread?.error ? 'main-thread-metrics-unavailable' :
      report.mainThread.elapsedSeconds < 29.5 ? 'incomplete-30-second-duration' :
      report.mainThread.taskRatio > maxMainThreadTaskRatio ? 'main-thread-busy' :
      !require48kVideo ? 'browser-responsive-fuse-started-not-emulation-verified' :
      report.emulation?.error ? 'video-telemetry-unavailable' :
      report.emulation.is48k !== true ? 'spectrum-48-machine-not-selected' :
      report.emulation.romBytes !== expected48kRom.bytes || report.emulation.romFnv1a !== expected48kRom.fnv1a ? 'spectrum-48-rom-mismatch' :
      report.emulation.width !== 320 || report.emulation.height !== 240 ||
        report.emulation.canvasWidth !== 320 || report.emulation.canvasHeight !== 240 ? 'unexpected-video-geometry' :
      report.emulation.pixelsWritten <= 0 || report.emulation.nonZeroPixels <= 0 ? 'framebuffer-not-drawn' :
      report.emulation.framesAdvanced < 1400 ||
        report.emulation.totalTstatesAdvanced < 90000000 ||
        !report.emulation.pcChanged ? 'z80-execution-not-verified' :
      !report.emulation.sourcePixelsChanged || !report.emulation.canvasPixelsChanged ? 'spectrum-screen-not-changing' :
      'spectrum-48k-emulation-and-video-verified';
    report.finished = new Date().toISOString();
    save();
    console.log(JSON.stringify({ conclusion: report.conclusion, pageState: report.pageState, mainThread: report.mainThread, buildAssets: report.buildAssets, emulation: report.emulation, responses: report.responses, samples: report.samples, errors, abortedErrors: report.abortedErrors }, null, 2));
    process.exitCode = [
      'browser-responsive-fuse-started-not-emulation-verified',
      'spectrum-48k-emulation-and-video-verified'
    ].includes(report.conclusion) ? 0 : 1;
  } catch (e) {
    log('fatal', e.stack || e.message); report.conclusion = 'test-error'; save(); console.error(e); process.exitCode = 1;
  } finally {
    if (browser?.isConnected()) await Promise.race([browser.close().catch(() => {}), delay(1500)]);
    clearTimeout(watchdog);
    save();
  }
})().catch(e => { log('unhandled', e.stack || e.message); save(); console.error(e); process.exit(1); });
