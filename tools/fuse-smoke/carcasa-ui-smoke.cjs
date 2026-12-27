'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const baseUrl = process.env.FUSE_SMOKE_URL;
if (!baseUrl) throw new Error('FUSE_SMOKE_URL is required');

function testRom(marker) {
  const rom = Buffer.alloc(65536, 0xff);
  rom.set([0x3e, marker, 0x32, 0x04, 0x90, 0x18, 0xfe]);
  return rom;
}

function tapBlock(payload) {
  const checksum = payload.reduce((result, byte) => result ^ byte, 0);
  const block = Buffer.concat([Buffer.from(payload), Buffer.from([checksum])]);
  const length = Buffer.alloc(2);
  length.writeUInt16LE(block.length);
  return Buffer.concat([length, block]);
}

function basicTap() {
  const body = [0xe7, 0xb0, 0x22, ...Buffer.from('2'), 0x22, 0x0d];
  const program = [0, 10, body.length, 0, ...body];
  const header = [
    0, 0, ...Buffer.from('CARCASA '), program.length, 0, 10, 0, program.length, 0
  ];
  return Buffer.concat([tapBlock(header), tapBlock([0xff, ...program])]);
}

function zipOne(name, data) {
  const payload = data;
  const filename = Buffer.from(name);
  const checksum = crc32(data);
  const local = Buffer.alloc(30 + filename.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x800, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28);
  filename.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + payload.length, 16);
  return Buffer.concat([local, payload, central, end]);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const expectedDialogs = [
    { type: 'confirm', message: '¿Cambiar a Spectrum +3? El estado sin guardar se perderá; las ROM locales se conservarán.', accepted: true },
    { type: 'confirm', message: '¿Reiniciar Spectrum +3? Se perderá el estado sin guardar; la ROM local se conservará.', accepted: true }
  ];
  const expectedDialogMessages = new Set(expectedDialogs.map(dialog => dialog.message));
  const dialogs = [];
  const dialogHandler = async dialog => {
    const accepted = dialog.type() === 'confirm' && expectedDialogMessages.has(dialog.message());
    dialogs.push({ type: dialog.type(), message: dialog.message(), accepted });
    if (accepted) await dialog.accept();
    else await dialog.dismiss();
  };
  page.on('dialog', dialogHandler);
  await context.route('**/*', route =>
    route.request().url().startsWith(`${baseUrl}/`) ? route.continue() : route.abort());

  try {
    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#zx-reset').waitFor();
    await page.waitForFunction(() => {
      const module = window.Module;
      return typeof module?._fuse_browser_select_machine === 'function' &&
        !document.getElementById('model').options[0].disabled &&
        !document.getElementById('model').options[1].disabled;
    });

    for (const [width, height] of [
      [320, 568], [375, 667], [390, 844], [430, 932],
      [844, 390], [932, 430], [1440, 900]
    ]) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const screen = document.querySelector('#play .screen').getBoundingClientRect();
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          ratio: screen.width / screen.height,
          screenWidth: screen.width
        };
      });
      assert.ok(layout.scrollWidth <= layout.clientWidth, `${width}x${height}: horizontal overflow`);
      assert.ok(Math.abs(layout.ratio - 4 / 3) < 0.04, `${width}x${height}: CRT is not 4:3`);
      assert.ok(layout.screenWidth > 0, `${width}x${height}: CRT is visible`);
    }

    await page.locator('#zx-crt-mode').click();
    assert.equal(await page.locator('#play .screen').getAttribute('class')
      .then(value => value.includes('zx-crt-authentic')), true, 'CRT modes cycle from SOFT to AUTHENTIC');
    await page.locator('#zx-crt-mode').click();
    await page.locator('#zx-crt-mode').click();
    assert.equal(await page.locator('#play .screen').getAttribute('class')
      .then(value => value.includes('zx-crt-soft')), true, 'SOFT CRT mode is the default');
    for (const [index, model] of [[0, '+2A'], [1, '+3'], [2, '48K'], [3, '128K']]) {
      await page.locator('#model').selectOption({ index });
      const image = page.locator('.zx-machine-image');
      assert.equal(await image.getAttribute('alt'), `Teclado original Spectrum ${model}`);
      await page.waitForFunction(() => {
        const image = document.querySelector('.zx-machine-image');
        return image.complete && image.naturalWidth > 0;
      });
    }
    assert.equal(await page.locator('.zx-drive, #zx-medium-toggle').count(), 0,
      'model panel has no cassette or disk indicator');
    await page.locator('#model').selectOption({ index: 2 });

    await page.locator('[data-section="basic"]').click();
    await page.locator('#zx-basic-crt-mode').waitFor();
    assert.equal(await page.locator('#play').isHidden(), true, 'PROGRAMAR does not overlap JUGAR');
    for (const action of ['save', 'load', 'export', 'run', 'escape', 'back']) {
      const icon = page.locator(`[data-basic-action="${action}"] img`);
      await icon.waitFor({ state: 'visible' });
      await page.waitForFunction(name => {
        const image = document.querySelector(`[data-basic-action="${name}"] img`);
        return image.complete && image.naturalWidth > 0;
      }, action);
    }
    for (const mode of ['authentic', 'off', 'soft']) {
      await page.locator('#zx-basic-crt-mode').click();
      assert.equal(await page.locator('.zx-basic-workspace').evaluate(
        (element, expected) => element.classList.contains(`zx-crt-${expected}`), mode), true);
    }
    for (const [width, height] of [[375, 667], [844, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth), true,
      `${width}x${height}: PROGRAMAR horizontal overflow`);
      if (width === 844) {
        await page.locator('[data-basic-action="back"]').click();
        await page.locator('#zx-program-landscape').click();
        assert.equal(await page.locator('#basic').isVisible(), true,
          'PROGRAMAR remains accessible in landscape');
      }
    }
    await page.locator('#code').fill('10 PRINT "UI TEST"\n20 STOP');
    await page.locator('[data-basic-action="save"]').click();
    await page.locator('#code').fill('10 STOP');
    await page.locator('[data-basic-action="load"]').click();
    assert.equal(await page.locator('#code').inputValue(), '10 PRINT "UI TEST"\n20 STOP');
    await page.locator('[data-basic-action="back"]').click();
    await page.locator('[data-section="basic"]').click();
    assert.equal(await page.locator('#code').inputValue(), '10 PRINT "UI TEST"\n20 STOP',
      'source is preserved when switching views');
    await page.locator('[data-basic-action="escape"]').click();
    assert.equal(await page.locator('#basic').isHidden(), true);

    await page.evaluate(() => {
      const play = document.getElementById('play');
      Object.defineProperty(play, 'requestFullscreen', { configurable: true, value: undefined });
    });
    await page.locator('#full').click();
    await page.waitForFunction(() => document.getElementById('play').classList.contains('zx-fullscreen-fallback'));
    await page.locator('#full').click();
    assert.equal(await page.locator('#play').evaluate(element =>
      element.classList.contains('zx-fullscreen-fallback')), false, 'fullscreen fallback exits cleanly');

    await page.locator('#model').selectOption({ index: 0 });
    const plus2aRom = testRom(0xa2);
    await page.locator('#rom').setInputFiles({
      name: 'synthetic-plus2a.rom', mimeType: 'application/octet-stream', buffer: plus2aRom
    });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => document.getElementById('screenPrompt').classList.contains('hidden'));
    await page.waitForFunction(marker => {
      ZXMemory.pause();
      try { return ZXMemory.read(0x9004) === marker; }
      finally { ZXMemory.resume(); }
    }, 0xa2, { timeout: 30000, polling: 100 });

    await page.locator('#model').selectOption({ index: 1 });
    await page.locator('#zx-rom-switch-file').waitFor({ state: 'visible' });
    const plus3Rom = testRom(0xa3);
    await page.locator('#zx-rom-switch-file').setInputFiles({
      name: 'synthetic-plus3.rom', mimeType: 'application/octet-stream', buffer: plus3Rom
    });
    await page.waitForFunction(() =>
      document.querySelector('#model').selectedIndex === 1 &&
      document.getElementById('zx-keyboard-model').value === '+3' &&
      Module.zxRomPaths.length === 4);
    const storedPlus3Size = await page.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('zx-ospectrum-local-library', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await new Promise((resolve, reject) => {
        const request = database.transaction('roms').objectStore('roms').get('plus3');
        request.onsuccess = () => resolve(request.result?.data.byteLength);
        request.onerror = () => reject(request.error);
      });
    });
    assert.equal(storedPlus3Size, 65536, 'switched model ROM remains in local storage');
    await page.waitForFunction(() => {
      ZXMemory.pause();
      try { return ZXMemory.read(0x9004) === 0xa3; }
      finally { ZXMemory.resume(); }
    }, null, { timeout: 30000, polling: 100 });

    await page.evaluate(() => {
      ZXMemory.pause();
      try { ZXMemory.write(0x9004, 0); }
      finally { ZXMemory.resume(); }
    });
    await page.locator('#zx-reset').click();
    await page.waitForFunction(() => {
      ZXMemory.pause();
      try { return ZXMemory.read(0x9004) === 0xa3; }
      finally { ZXMemory.resume(); }
    }, null, { timeout: 30000, polling: 100 });
    assert.equal(await page.locator('#model').inputValue(), 'ZX Spectrum +3');

    await page.evaluate(() => {
      Element.prototype.setPointerCapture = function setPointerCapture() {};
    });
    const rowBefore = await page.evaluate(() => Module._fuse_browser_keyboard_row(4));
    await page.evaluate(() => {
      const press = (selector, pointerId) => {
        const target = document.querySelector(selector);
        target.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, pointerId, pointerType: 'touch', isPrimary: pointerId === 11
        }));
      };
      press('#joystickPanel .pad [data-joystick-direction="L"]', 11);
      press('.zx-action-button[data-action="FIRE"]', 12);
    });
    const rowDuringMultiTouch = await page.evaluate(() => Module._fuse_browser_keyboard_row(4));
    assert.notEqual(rowDuringMultiTouch, rowBefore, 'two touch inputs press the Spectrum matrix together');
    await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 11, pointerType: 'touch'
    })));
    const rowAfterOneRelease = await page.evaluate(() => Module._fuse_browser_keyboard_row(4));
    assert.notEqual(rowAfterOneRelease, rowBefore, 'releasing one pointer leaves the other key held');
    await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 12, pointerType: 'touch'
    })));
    assert.equal(await page.evaluate(() => Module._fuse_browser_keyboard_row(4)), rowBefore,
      'all matrix keys release after the final pointer ends');

    const archive = zipOne('games/carcasa.tap', basicTap());
    await page.locator('#zx-zip-file').setInputFiles({
      name: 'carcasa-game.zip', mimeType: 'application/zip', buffer: archive
    });
    await page.waitForFunction(() => !document.getElementById('zx-zip-controls').hidden);
    assert.match(await page.locator('#zx-zip-status').textContent(), /Se encontró/);
    await page.locator('#zx-zip-load').click();
    await page.waitForFunction(() =>
      document.getElementById('fileStatus').textContent === 'Cargado en Fuse: carcasa.tap',
    null, { timeout: 15000 });
    assert.match(await page.locator('#zx-zip-status').textContent(), /Cargando desde ZIP/);
    assert.equal(await page.locator('.zx-drive, #zx-medium-toggle').count(), 0,
      'ZIP loading does not restore a cassette or disk indicator');
    assert.deepEqual(errors, [], 'no browser runtime errors');
    assert.deepEqual(dialogs, expectedDialogs, 'only expected switch/RESET confirmations are accepted');
    console.log('Carcasa responsive layouts, CRT, model media, safe model switch/reset, multitouch and ZIP TAP loading passed.');
  } finally {
    page.off('dialog', dialogHandler);
    await context.close();
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
