'use strict';

const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const baseURL = process.env.FUSE_SMOKE_URL;
const romPath = process.env.ZX128_ROM_PATH;
const manifestPath = process.env.FUSE_BUILD_MANIFEST;
if (!baseURL || !romPath || !manifestPath) throw new Error('Missing 128K smoke configuration');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const output = 'fuse-smoke-results';
fs.mkdirSync(output, { recursive: true });
const report = { checks: {}, errors: [], assets: {}, conclusion: 'incomplete' };
const check = (name, value) => {
  report.checks[name] = !!value;
  if (!value) throw new Error(`Failed check: ${name}`);
};

function bankingSnapshot() {
  const header = Buffer.alloc(30 + 2 + 54);
  header[8] = 0xfe;
  header[9] = 0xff;
  header.writeUInt16LE(54, 30);
  header.writeUInt16LE(0x8000, 32);
  header[34] = 4;
  const pages = Array.from({ length: 8 }, () => Buffer.alloc(16384));
  // Select banks 3 and 4 through 7FFD, store distinct bytes, read them back,
  // then render a white pixel and stop in a loop.
  pages[2].set([
    0xf3, 0x01, 0xfd, 0x7f,
    0x3e, 0x03, 0xed, 0x79, 0x3e, 0x33, 0x32, 0x00, 0xc0,
    0x3e, 0x04, 0xed, 0x79, 0x3e, 0x44, 0x32, 0x00, 0xc0,
    0x3e, 0x03, 0xed, 0x79, 0x3a, 0x00, 0xc0, 0x32, 0x00, 0x90,
    0x3e, 0x04, 0xed, 0x79, 0x3a, 0x00, 0xc0, 0x32, 0x01, 0x90,
    0x3e, 0x47, 0x32, 0x00, 0x58, 0x3e, 0xff, 0x32, 0x00, 0x40,
    0x18, 0xfe
  ]);
  return Buffer.concat([header, ...pages.flatMap((page, bank) =>
    [Buffer.from([0xff, 0xff, bank + 3]), page])]);
}

function testTape(border, marker) {
  const block = payload => {
    const bytes = Buffer.from(payload);
    const size = Buffer.alloc(2);
    size.writeUInt16LE(bytes.length + 1);
    return Buffer.concat([size, bytes, Buffer.from([bytes.reduce((a, b) => a ^ b, 0)])]);
  };
  // Original BASIC: POKE a marker into fixed RAM, then change the border.
  const val = text => [0xb0, 0x22, ...Buffer.from(text), 0x22];
  const body = [0xf4, ...val('36870'), 0x2c, ...val(String(marker)), 0x3a,
    0xe7, ...val(String(border)), 0x0d];
  const program = [0, 10, body.length, 0, ...body];
  return Buffer.concat([
    block([0, 0, ...Buffer.from('SMOKE128  '), program.length, 0, 10, 0, program.length, 0]),
    block([0xff, ...program])
  ]);
}

function testTzx(border, marker) {
  const tap = testTape(border, marker);
  const blocks = [];
  for (let offset = 0; offset < tap.length;) {
    const length = tap.readUInt16LE(offset);
    const prefix = Buffer.alloc(5);
    prefix[0] = 0x10;
    prefix.writeUInt16LE(1000, 1);
    prefix.writeUInt16LE(length, 3);
    blocks.push(prefix, tap.subarray(offset + 2, offset + 2 + length));
    offset += length + 2;
  }
  return Buffer.concat([Buffer.from('ZXTape!\x1a\x01\x14', 'binary'), ...blocks]);
}

async function waitForMarker(page, marker) {
  await page.waitForFunction(value => {
    ZXMemory.pause();
    try { return ZXMemory.read(36870) === value; }
    finally { ZXMemory.resume(); }
  }, marker, { timeout: 60000, polling: 200 });
}

(async () => {
  let browser, page;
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
    const responses = [];
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
    page.on('response', response => {
      const name = path.basename(new URL(response.url()).pathname);
      if (!['fuse.js', 'fuse.wasm', 'fuse.data'].includes(name)) return;
      responses.push((async () => {
        report.assets[name] = { url: response.url(), status: response.status(),
          sha256: crypto.createHash('sha256').update(await response.body()).digest('hex') };
      })());
    });
    check('appPage', (await page.goto(`${baseURL}/index.html`, { waitUntil: 'domcontentloaded' })).status() === 200);
    await page.locator('#model').selectOption({ label: 'ZX Spectrum 128K' });
    await page.locator('#rom').setInputFiles(romPath);
    await page.waitForFunction(() => !document.querySelector('#startEmulator').disabled, null, { timeout: 30000 });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => window.Module?.fuse48ScreenStats?.frames > 5, null, { timeout: 30000 });
    await Promise.all(responses);
    check('freshRomFreeAssets', manifest.romEmbedded === false &&
      ['fuse.js', 'fuse.wasm', 'fuse.data'].every(name =>
        report.assets[name]?.url === `${baseURL}/fuse-test/runtime/${name}` &&
        report.assets[name].status === 200 && report.assets[name].sha256 === manifest.assets[name]));
    const first = await page.evaluate(() => Module.fuse48ScreenStats);
    await page.waitForTimeout(1000);
    const second = await page.evaluate(() => Module.fuse48ScreenStats);
    check('rom128AndCpu', !second.is48k && second.romBytes === 32768 &&
      second.frames > first.frames && second.totalTstates > first.totalTstates && second.pixelWrites > 0);

    await page.locator('#canvas').click({ position: { x: 1, y: 1 } });
    const row = () => page.evaluate(() => Module._fuse_browser_keyboard_row(2));
    const baseline = await row();
    await page.keyboard.down('q');
    const pressed = await row();
    await page.keyboard.up('q');
    check('physicalKeyboardMatrix', pressed !== baseline && await row() === baseline);
    await page.locator('#mode').selectOption('keyboard');
    const virtualKey = page.locator('#keyboard [data-key="Q"]');
    await virtualKey.scrollIntoViewIfNeeded();
    const keyBox = await virtualKey.boundingBox();
    await page.mouse.move(keyBox.x + keyBox.width / 2, keyBox.y + keyBox.height / 2);
    await page.mouse.down();
    const virtualPressed = await row();
    await page.mouse.up();
    check('virtualKeyboardMatrix', virtualPressed !== baseline && await row() === baseline);
    await page.locator('#mode').selectOption('joystick');
    const capsRow = () => page.evaluate(() => Module._fuse_browser_keyboard_row(0));
    const sevenRow = () => page.evaluate(() => Module._fuse_browser_keyboard_row(4));
    const capsBaseline = await capsRow();
    const sevenBaseline = await sevenRow();
    const joy = page.locator('[data-key="ARRIBA"]');
    await joy.scrollIntoViewIfNeeded();
    const joyBox = await joy.boundingBox();
    await page.mouse.move(joyBox.x + joyBox.width / 2, joyBox.y + joyBox.height / 2);
    await page.mouse.down();
    const capsPressed = await capsRow();
    const sevenPressed = await sevenRow();
    await page.mouse.up();
    check('joystickMatrix', capsPressed !== capsBaseline && sevenPressed !== sevenBaseline &&
      await capsRow() === capsBaseline && await sevenRow() === sevenBaseline);

    await page.locator('#game').setInputFiles({ name: 'banking.z80', mimeType: 'application/octet-stream', buffer: bankingSnapshot() });
    await page.waitForFunction(() => document.querySelector('#fileStatus').textContent === 'Cargado en Fuse: banking.z80', null, { timeout: 30000 });
    await page.waitForFunction(() => {
      ZXMemory.pause();
      try { return ZXMemory.read(0x9000) === 0x33 && ZXMemory.read(0x9001) === 0x44; }
      finally { ZXMemory.resume(); }
    }, null, { timeout: 30000, polling: 200 });
    await page.waitForFunction(() => {
      const rgba = document.querySelector('#canvas').getContext('2d').getImageData(32, 24, 1, 1).data;
      return rgba[0] === 255 && rgba[1] === 255 && rgba[2] === 255;
    }, null, { timeout: 30000 });
    check('snapshotProgramOutput', true);
    const result = await page.evaluate(() => {
      ZXMemory.pause();
      const values = [ZXMemory.read(0x9000), ZXMemory.read(0x9001), ZXMemory.read(0xc000)];
      const banks = [ZXMemory.mappedRamBank(0), ZXMemory.mappedRamBank(0x4000),
        ZXMemory.mappedRamBank(0x8000), ZXMemory.mappedRamBank(0xc000)];
      const original = ZXMemory.read(0xc001);
      ZXMemory.write(0xc001, 0xa5);
      const written = ZXMemory.read(0xc001);
      ZXMemory.write(0xc001, original);
      let romRejected = false, rangeRejected = false;
      try { ZXMemory.write(0, 1); } catch { romRejected = true; }
      try { ZXMemory.read(0x10000); } catch { rangeRejected = true; }
      return { values, banks, written, romRejected, rangeRejected, frames: Module.fuse48ScreenStats.frames };
    });
    check('bankSwitching', JSON.stringify(result.values) === JSON.stringify([0x33, 0x44, 0x44]) &&
      JSON.stringify(result.banks) === JSON.stringify([null, 5, 2, 4]));
    check('memorySafety', result.written === 0xa5 && result.romRejected && result.rangeRejected);
    await page.waitForTimeout(500);
    check('pause', await page.evaluate(frame => Module.fuse48ScreenStats.frames === frame, result.frames));
    await page.evaluate(() => ZXMemory.resume());
    await page.waitForFunction(frame => Module.fuse48ScreenStats.frames > frame, result.frames, { timeout: 10000 });
    check('resume', await page.evaluate(() => {
      try { ZXMemory.read(0x4000); return false; } catch { return true; }
    }));

    await page.locator('#tapeMode').selectOption('fast');
    await page.locator('#game').setInputFiles({ name: '128.tap', mimeType: 'application/octet-stream', buffer: testTape(6, 99) });
    await page.waitForFunction(() => document.querySelector('#fileStatus').textContent === 'Cargado en Fuse: 128.tap', null, { timeout: 30000 });
    await waitForMarker(page, 99);
    await page.waitForFunction(() => {
      const rgba = document.querySelector('#canvas').getContext('2d').getImageData(160, 10, 1, 1).data;
      return rgba[0] === 192 && rgba[1] === 192 && rgba[2] === 0;
    }, null, { timeout: 60000 });
    check('tapProgramOutput', true);
    await page.locator('#game').setInputFiles({ name: '128.tzx', mimeType: 'application/octet-stream', buffer: testTzx(4, 100) });
    await page.waitForFunction(() => document.querySelector('#fileStatus').textContent === 'Cargado en Fuse: 128.tzx', null, { timeout: 30000 });
    await waitForMarker(page, 100);
    await page.waitForFunction(() => {
      const rgba = document.querySelector('#canvas').getContext('2d').getImageData(160, 10, 1, 1).data;
      return rgba[0] === 0 && rgba[1] === 192 && rgba[2] === 0;
    }, null, { timeout: 60000 });
    check('tzxProgramOutput', true);
    await page.screenshot({ path: path.join(output, 'app-128-screenshot.png') });

    check('machineSwitchRequiresPause',
      await page.evaluate(() => Module._fuse_browser_select_machine(2)) === 2);
    for (const [model, name, marker] of [[2, 'plus2a', 0x2a], [3, 'plus3', 0x3a]]) {
      const state = await page.evaluate(({ model, name, marker }) => {
        ZXMemory.pause();
        for (let bank = 0; bank < 4; bank++) {
          const rom = new Uint8Array(16384);
          rom.set([0xc3, 0x00, 0x00]);
          rom[0x2000] = marker + bank;
          Module.FS.writeFile(`/roms/${name}-${bank}.rom`, rom);
        }
        const status = Module._fuse_browser_select_machine(model);
        const romByte = ZXMemory.read(0x2000);
        const banks = [0, 0x4000, 0x8000, 0xc000].map(address => ZXMemory.mappedRamBank(address));
        ZXMemory.resume();
        window.previousMachineStats = Module.fuse48ScreenStats;
        return { status, romByte, banks };
      }, { model, name, marker });
      check(`${name}Selection`, state.status === 0 && state.romByte === marker &&
        JSON.stringify(state.banks) === JSON.stringify([null, 5, 2, 0]));
      await page.waitForFunction(() => Module.fuse48ScreenStats !== window.previousMachineStats, null, { timeout: 10000 });
      const frame = await page.evaluate(() => Module.fuse48ScreenStats.frames);
      await page.waitForFunction(previous => Module.fuse48ScreenStats.frames > previous, frame, { timeout: 10000 });
    }

    check('noPageErrors', report.errors.length === 0);
    report.conclusion = 'passed';
  } catch (error) {
    report.errors.push(error.stack || String(error));
    report.conclusion = 'failed';
    process.exitCode = 1;
  } finally {
    if (page && report.conclusion !== 'passed') {
      try { await page.screenshot({ path: path.join(output, 'app-128-failure.png'), timeout: 5000 }); }
      catch (error) { report.errors.push(`Screenshot capture failed: ${error.message}`); }
    }
    if (browser) await browser.close();
    fs.writeFileSync(path.join(output, 'app-128-report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
