'use strict';

const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const baseURL = process.env.FUSE_SMOKE_URL;
const romPath = process.env.ZX48_ROM_PATH;
const manifestPath = process.env.FUSE_BUILD_MANIFEST;
if (!baseURL || !romPath || !manifestPath) throw new Error('Missing smoke test configuration');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const output = 'fuse-smoke-results';
fs.mkdirSync(output, { recursive: true });
const report = { checks: {}, errors: [], assets: {}, conclusion: 'incomplete' };
const save = () => fs.writeFileSync(path.join(output, 'app-report.json'), JSON.stringify(report, null, 2));
const check = (name, value) => {
  report.checks[name] = !!value;
  if (!value) throw new Error(`Failed check: ${name}`);
};
async function waitForFileLoad(page, name) {
  const result = await page.waitForFunction(filename => {
    const text = document.querySelector('#fileStatus').textContent;
    if (text === `Cargado en Fuse: ${filename}` ||
        text.startsWith(`No se pudo cargar ${filename}:`)) return text;
    return false;
  }, name);
  const status = await result.jsonValue();
  await result.dispose();
  if (status !== `Cargado en Fuse: ${name}`) throw new Error(status);
}

function tapBlock(payload) {
  const checksum = payload.reduce((result, byte) => result ^ byte, 0);
  const block = Buffer.concat([Buffer.from(payload), Buffer.from([checksum])]);
  const length = Buffer.alloc(2);
  length.writeUInt16LE(block.length);
  return Buffer.concat([length, block]);
}

function basicTap(border, marker = false) {
  // Original program, started on load. The optional POKEs mark the bitmap.
  const val = text => [0xb0, 0x22, ...Buffer.from(text), 0x22];
  const body = marker ? [
    0xf4, ...val('22529'), 0x2c, ...val('71'), 0x3a,
    0xf4, ...val('16385'), 0x2c, ...val('255'), 0x3a,
    0xe7, ...val(String(border)), 0x0d
  ] : [0xe7, ...val(String(border)), 0x0d];
  const program = [0, 10, body.length, 0, ...body];
  const header = [0, 0, ...Buffer.from('SMOKETEST '), program.length, 0, 10, 0, program.length, 0];
  return Buffer.concat([tapBlock(header), tapBlock([0xff, ...program])]);
}

function basicTzx(border, marker = false) {
  const tap = basicTap(border, marker);
  const blocks = [];
  for (let offset = 0; offset < tap.length;) {
    const length = tap.readUInt16LE(offset);
    const data = tap.subarray(offset + 2, offset + length + 2);
    const prefix = Buffer.alloc(5);
    prefix[0] = 0x10;
    prefix.writeUInt16LE(1000, 1);
    prefix.writeUInt16LE(data.length, 3);
    blocks.push(prefix, data);
    offset += length + 2;
  }
  return Buffer.concat([Buffer.from('ZXTape!\x1a\x01\x14', 'binary'), ...blocks]);
}

async function waitForBorder(page, name, rgb, marker = false) {
  report.checks[name] = false;
  try {
    await page.waitForFunction(({ expected, marker }) => {
      const ctx = document.querySelector('#canvas').getContext('2d');
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
      return expected.every((value, i) => pixel(160, 10)[i] === value) &&
        (!marker || (pixel(40, 24).every(value => value === 255) &&
          pixel(40, 25).every(value => value === 0)));
    }, { expected: rgb, marker }, { timeout: 75000 });
  } catch (error) {
    throw new Error(`${name}: tape program did not produce its expected border`, { cause: error });
  }
  const completed = Date.now();
  check(name, true);
  await page.locator('#canvas').screenshot({ path: path.join(output, `${name}.png`) });
  return completed;
}

async function authenticTape(page, format, border, rgb, expectedLoads) {
  const name = `authentic.${format}`;
  const buffer = format === 'tap' ? basicTap(border, true) : basicTzx(border, true);
  const start = Date.now();
  await page.locator('#game').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await waitForFileLoad(page, name);
  await page.waitForFunction(expected => window.Module.fuse48ScreenStats.loadedFiles >= expected, expectedLoads);
  check(`${format}AuthenticSettings`, await page.evaluate(() => (Module._fuse_browser_tape_state() & 7) === 0));
  await page.waitForFunction(() => {
    const ctx = document.querySelector('#canvas').getContext('2d');
    const top = ctx.getImageData(40, 24, 1, 1).data;
    const bottom = ctx.getImageData(40, 25, 1, 1).data;
    return !([0, 1, 2].every(i => top[i] === 255 && bottom[i] === 0));
  }, null, { timeout: 30000 });
  const firstFrame = await page.evaluate(() => Module.fuse48ScreenStats.frames);
  await page.waitForFunction(() => (Module._fuse_browser_tape_state() & 8) !== 0, null, { timeout: 30000 });
  check(`${format}AuthenticPlayback`, true);
  await page.waitForFunction(() => document.querySelector('#tapeStatus').textContent.includes('reproduciendo'));
  await page.waitForFunction(expected => {
    const ctx = document.querySelector('#canvas').getContext('2d');
    const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    return expected.every((value, i) => pixel(160, 10)[i] === value) &&
      pixel(40, 24).every(value => value === 255) &&
      pixel(40, 25).every(value => value === 0);
  }, rgb, { timeout: 75000 });
  const frames = await page.evaluate(() => Module.fuse48ScreenStats.frames) - firstFrame;
  const elapsedMs = Date.now() - start;
  report[`${format}AuthenticTiming`] = { elapsedMs, emulatedMs: frames * 20 };
  check(`${format}AuthenticProgramOutput`, frames >= 250 && elapsedMs >= 5000 &&
    frames * 20 <= elapsedMs * 1.5 && elapsedMs <= frames * 30 + 2000);
  await page.locator('#canvas').screenshot({ path: path.join(output, `${format}AuthenticProgramOutput.png`) });
}

function testSnapshot() {
  const snapshot = Buffer.alloc(27 + 49152);
  snapshot[19] = 4;
  snapshot[23] = 0xfc;
  snapshot[24] = 0xff;
  snapshot[25] = 1;
  // Resume at 0x8000; execute a loop writing to the Spectrum bitmap.
  snapshot.set([0x3e, 0x47, 0x32, 0x00, 0x58, 0x3e, 0xff, 0x32, 0x00, 0x40,
    0xc3, 0x05, 0x80], 27 + 0x4000);
  snapshot.set([0x00, 0x80], 27 + 0xbffc);
  return snapshot;
}

function testZ80Snapshot() {
  const snapshot = Buffer.alloc(30 + 49152);
  snapshot[6] = 0x00;
  snapshot[7] = 0x80;
  snapshot[8] = 0xfc;
  snapshot[9] = 0xff;
  snapshot[12] = 0x02;
  snapshot.set([0x3e, 0x47, 0x32, 0x00, 0x58, 0x3e, 0xff, 0x32, 0x00, 0x40,
    0xc3, 0x05, 0x80], 30 + 0x4000);
  return snapshot;
}

(async () => {
  let browser;
  let page;
  try {
    const noSandbox = process.env.FUSE_SMOKE_NO_SANDBOX === '1';
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-dev-shm-usage'],
      chromiumSandbox: !noSandbox,
      ...(noSandbox ? {} : { ignoreDefaultArgs: ['--no-sandbox'] })
    });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', route =>
      route.request().url().startsWith(`${baseURL}/`) ? route.continue() : route.abort());
    page = await context.newPage();
    const responseTasks = [];
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') report.errors.push(message.text());
    });
    page.on('response', response => {
      const name = path.basename(new URL(response.url()).pathname);
      if (!['fuse.js', 'fuse.wasm', 'fuse.data'].includes(name)) return;
      responseTasks.push((async () => {
        report.assets[name] = {
          url: response.url(),
          status: response.status(),
          sha256: crypto.createHash('sha256').update(await response.body()).digest('hex')
        };
      })());
    });
    const response = await page.goto(`${baseURL}/index.html`, { waitUntil: 'domcontentloaded' });
    check('appPage', response.status() === 200);
    await page.locator('#rom').setInputFiles(romPath);
    await page.waitForFunction(() => !document.querySelector('#startEmulator').disabled, null, { timeout: 30000 });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => window.Module?.fuse48ScreenStats?.frames > 5, null, { timeout: 30000 });
    await Promise.all(responseTasks);
    check('freshRomFreeAssets', manifest.romEmbedded === false &&
      ['fuse.js', 'fuse.wasm', 'fuse.data'].every(name =>
        report.assets[name]?.url === `${baseURL}/fuse-test/runtime/${name}` &&
        report.assets[name].status === 200 && report.assets[name].sha256 === manifest.assets[name]));
    check('heapExport', await page.evaluate(() => window.Module.HEAPU8 instanceof Uint8Array));
    const sampleCanvas = () => page.evaluate(() => {
      const { data } = document.querySelector('#canvas').getContext('2d').getImageData(0, 0, 320, 240);
      let hash = 2166136261;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4) {
        hash = Math.imul(hash ^ data[i], 16777619) >>> 0;
        hash = Math.imul(hash ^ data[i + 1], 16777619) >>> 0;
        hash = Math.imul(hash ^ data[i + 2], 16777619) >>> 0;
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
      return { hash: hash.toString(16), colors: colors.size };
    });
    const first = await page.evaluate(() => window.Module.fuse48ScreenStats);
    const firstCanvas = await sampleCanvas();
    await page.waitForTimeout(3000);
    const second = await page.evaluate(() => window.Module.fuse48ScreenStats);
    const secondCanvas = await sampleCanvas();
    check('romAndCpu', second.is48k && second.romBytes === 16384 &&
      second.frames > first.frames && second.totalTstates > first.totalTstates);
    check('canvas', second.width === 320 && second.height === 240 && second.pixelWrites > 0 &&
      await page.locator('#canvas').isVisible() && firstCanvas.colors > 1 &&
      secondCanvas.colors > 1 && firstCanvas.hash !== secondCanvas.hash);
    check('memoryApi48k', await page.evaluate(() => {
      ZXMemory.pause();
      try {
        return ZXMemory.mappedRamBank(0) === null &&
          ZXMemory.mappedRamBank(0x4000) === 5 &&
          ZXMemory.mappedRamBank(0x8000) === 2 &&
          ZXMemory.mappedRamBank(0xc000) === 0;
      } finally {
        ZXMemory.resume();
      }
    }));

    await page.locator('#canvas').click({ position: { x: 1, y: 1 } });
    const row = () => page.evaluate(() => window.Module._fuse_browser_keyboard_row(2));
    const baseline = await row();
    await page.keyboard.down('q');
    const pressed = await row();
    await page.keyboard.up('q');
    check('physicalKeyboardMatrix', pressed !== baseline && await row() === baseline);

    await page.locator('#mode').selectOption('keyboard');
    const virtualKey = page.locator('#keyboard [data-key="Q"]');
    await virtualKey.scrollIntoViewIfNeeded();
    const box = await virtualKey.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const virtualPressed = await row();
    await page.mouse.up();
    check('virtualKeyboardMatrix', virtualPressed !== baseline && await row() === baseline);

    await page.locator('#mode').selectOption('joystick');
    const capsRow = () => page.evaluate(() => window.Module._fuse_browser_keyboard_row(0));
    const sevenRow = () => page.evaluate(() => window.Module._fuse_browser_keyboard_row(4));
    const capsBaseline = await capsRow();
    const sevenBaseline = await sevenRow();
    await page.locator('[data-key="ARRIBA"]').scrollIntoViewIfNeeded();
    const joy = await page.locator('[data-key="ARRIBA"]').boundingBox();
    await page.mouse.move(joy.x + joy.width / 2, joy.y + joy.height / 2);
    await page.mouse.down();
    const joyPressed = await capsRow();
    const sevenPressed = await sevenRow();
    await page.mouse.up();
    check('joystickMatrix', joyPressed !== capsBaseline && sevenPressed !== sevenBaseline &&
      await capsRow() === capsBaseline && await sevenRow() === sevenBaseline);

    const borderBeforeTape = await page.evaluate(() =>
      Array.from(document.querySelector('#canvas').getContext('2d').getImageData(160, 10, 1, 1).data.slice(0, 3)));
    check('tapBorderInitiallyDifferent', borderBeforeTape.join(',') !== '192,0,0');
    check('fastTapeDefault', await page.locator('#tapeMode').inputValue() === 'fast');
    const fastTapStart = Date.now();
    await page.locator('#game').setInputFiles({ name: 'smoke.tap', mimeType: 'application/octet-stream', buffer: basicTap(2, true) });
    await waitForFileLoad(page, 'smoke.tap');
    await page.waitForFunction(() => window.Module.fuse48ScreenStats.loadedFiles >= 1);
    check('tapAccepted', (await page.evaluate(() => window.Module.fuse48ScreenStats.loadedFiles)) >= 1);
    check('fastTapeSettings', await page.evaluate(() => (Module._fuse_browser_tape_state() & 7) === 7));
    report.fastTapElapsedMs = await waitForBorder(page, 'tapProgramOutput', [192, 0, 0], true) - fastTapStart;
    const fastTzxStart = Date.now();
    await page.locator('#game').setInputFiles({ name: 'smoke.tzx', mimeType: 'application/octet-stream', buffer: basicTzx(4, true) });
    await waitForFileLoad(page, 'smoke.tzx');
    await page.waitForFunction(() => window.Module.fuse48ScreenStats.loadedFiles >= 2);
    check('tzxAccepted', (await page.evaluate(() => window.Module.fuse48ScreenStats.loadedFiles)) >= 2);
    report.fastTzxElapsedMs = await waitForBorder(page, 'tzxProgramOutput', [0, 192, 0], true) - fastTzxStart;
    await page.waitForFunction(() => (Module._fuse_browser_tape_state() & 24) === 0, null, { timeout: 30000 });
    const speedStart = await page.evaluate(() => ({ frames: Module.fuse48ScreenStats.frames, time: performance.now() }));
    await page.waitForTimeout(3000);
    const speedEnd = await page.evaluate(() => ({ frames: Module.fuse48ScreenStats.frames, time: performance.now() }));
    report.normalFramesPerSecond = (speedEnd.frames - speedStart.frames) * 1000 / (speedEnd.time - speedStart.time);
    check('normalSpeedAfterFastLoading', report.normalFramesPerSecond >= 30 && report.normalFramesPerSecond <= 65);
    await page.locator('#game').setInputFiles({ name: 'smoke.sna', mimeType: 'application/octet-stream', buffer: testSnapshot() });
    await waitForFileLoad(page, 'smoke.sna');
    await page.waitForFunction(() => window.Module.fuse48ScreenStats.loadedFiles >= 3);
    const loaded = await page.evaluate(() => window.Module.fuse48ScreenStats);
    check('snaAccepted', loaded.lastLoadResult === 0);
    await page.locator('#game').setInputFiles({ name: 'smoke.z80', mimeType: 'application/octet-stream', buffer: testZ80Snapshot() });
    await waitForFileLoad(page, 'smoke.z80');
    await page.waitForFunction(() => window.Module.fuse48ScreenStats.loadedFiles >= 4);
    check('z80Accepted', (await page.evaluate(() => window.Module.fuse48ScreenStats.lastLoadResult)) === 0);
    await page.waitForFunction(() => {
      const rgba = document.querySelector('#canvas').getContext('2d').getImageData(32, 24, 1, 1).data;
      return rgba[0] === 255 && rgba[1] === 255 && rgba[2] === 255;
    }, null, { timeout: 10000 });
    check('snapshotProgramOutput', true);
    await page.locator('#tapeMode').selectOption('authentic');
    await authenticTape(page, 'tap', 2, [192, 0, 0], 5);
    await authenticTape(page, 'tzx', 4, [0, 192, 0], 6);
    check('fastLoadingFasterThanAuthentic',
      report.fastTapElapsedMs < report.tapAuthenticTiming.elapsedMs &&
      report.fastTzxElapsedMs < report.tzxAuthenticTiming.elapsedMs);
    await page.locator('[data-tab="basic"]').click();
    check('basicEditorPreserved', await page.locator('#code').isVisible());
    await page.locator('[data-tab="play"]').click();
    await page.screenshot({ path: path.join(output, 'app-screenshot.png') });
    check('noPageErrors', report.errors.length === 0);
    report.conclusion = 'passed';
  } catch (error) {
    report.errors.push(error.stack || String(error));
    report.conclusion = 'failed';
    process.exitCode = 1;
  } finally {
    if (page && !fs.existsSync(path.join(output, 'app-screenshot.png'))) {
      try {
        await page.screenshot({ path: path.join(output, 'app-screenshot.png'), timeout: 5000 });
      } catch (error) {
        report.errors.push(`Screenshot capture failed: ${error.message}`);
      }
    }
    if (browser) await browser.close();
    save();
    console.log(JSON.stringify(report, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
