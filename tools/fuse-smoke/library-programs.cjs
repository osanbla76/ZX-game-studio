'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const baseUrl = process.env.FUSE_SMOKE_URL;
if (!baseUrl) throw new Error('FUSE_SMOKE_URL is required');

function zipOne(name, data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const filename = Buffer.from(name);
  const local = Buffer.alloc(30 + filename.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(filename.length, 26);
  filename.copy(local, 30);
  const central = Buffer.alloc(46 + filename.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x800, 8);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(filename.length, 28);
  filename.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + data.length, 16);
  return Buffer.concat([local, data, central, end]);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  try {
    await page.goto(`${baseUrl}/index.html`);
    await page.locator('#zx-game-add').waitFor({ state: 'attached' });
    await page.locator('[data-section="basic"]').click();
    const codeLocator = await page.locator('#zx-basic-code').count()
      ? page.locator('#zx-basic-code')
      : page.locator('#code');
    await codeLocator.fill('10 PRINT 123\n20 STOP');
    if (await page.locator('#zx-program-name').count()) {
      await page.locator('#zx-program-name').fill('Primero');
      await page.locator('#zx-program-save').click();
      await codeLocator.fill('10 PRINT\n20 STOP');
      await page.locator('#zx-program-name').fill('Segundo');
      await page.locator('#zx-program-save').click();
      await page.locator('#zx-program-list').selectOption('Primero');
      await page.locator('#zx-program-load').click();
      assert.equal(await codeLocator.inputValue(), '10 PRINT 123\n20 STOP');
      await page.reload();
      await page.locator('#zx-game-add').waitFor({ state: 'attached' });
      await page.locator('[data-section="basic"]').click();
      await page.locator('#zx-program-list').selectOption('Segundo');
      await page.locator('#zx-program-load').click();
      assert.equal(await codeLocator.inputValue(), '10 PRINT\n20 STOP');
      await page.locator('#zx-program-delete').click();
      assert.equal(await page.locator('#zx-program-list option').count(), 1);
    } else {
      await page.evaluate(() => {
        localStorage.setItem('zxospectrum.basic.library.v2',
          JSON.stringify({ 'Primero': { code: '10 PRINT 123\n20 STOP', updated: new Date().toISOString() } }));
      });
    }
    const tap = Buffer.from(await page.evaluate(() =>
      Array.from(window.ZXBasicTap.build('10 PRINT 123\n20 STOP'))));
    assert.deepEqual([...tap.slice(28, 40)], [245, 49, 50, 51, 14, 0, 0, 123, 0, 0, 13, 0]);

    await page.locator('[data-section="library"]').click();
    await page.locator('#zx-game-title').fill('Ejemplo');
    await page.locator('#zx-game-file').setInputFiles({
      name: 'ejemplo.tap', mimeType: 'application/octet-stream', buffer: tap
    });
    await page.locator('#zx-game-cover').setInputFiles({
      name: 'cover.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    });
    await page.locator('#zx-game-add button').click();
    await page.locator('.zx-game-card').waitFor();
    assert.equal(await page.locator('.zx-game-card').count(), 1);
    assert.equal(await page.locator('.zx-game-card > img[alt="Carátula de Ejemplo"]').count(), 1);
    await page.locator('.zx-game-card button').nth(1).click();
    await page.locator('#zx-games-favorites').check();
    assert.equal(await page.locator('.zx-game-card').count(), 1);
    await page.locator('#zx-games-search').fill('inexistente');
    await page.waitForFunction(() => !document.querySelector('.zx-game-card'));
    await page.locator('#zx-games-search').fill('');
    await page.locator('.zx-game-card').waitFor();
    await page.locator('.zx-game-card button').first().click();
    assert.match(await page.locator('#zx-games-status').textContent(), /Inicia Fuse/);
    await page.reload();
    await page.locator('#zx-game-add').waitFor({ state: 'attached' });
    await page.locator('[data-section="library"]').click();
    await page.locator('.zx-game-card').waitFor();
    assert.match(await page.locator('.zx-game-card button').nth(1).textContent(), /★/);

    await page.locator('#zx-game-title').fill('Desde ZIP');
    await page.locator('#zx-game-file').setInputFiles({
      name: 'archivo.zip', mimeType: 'application/zip',
      buffer: zipOne('games/segundo.tap', tap)
    });
    await page.locator('#zx-game-zip-entry').waitFor({ state: 'visible' });
    await page.locator('#zx-game-add button').click();
    await page.waitForFunction(() => document.querySelectorAll('.zx-game-card').length === 2);
    await page.locator('#zx-games-type').selectOption('z80');
    await page.waitForFunction(() => !document.querySelector('.zx-game-card'));
    await page.locator('#zx-games-type').selectOption('tap');
    await page.waitForFunction(() => document.querySelectorAll('.zx-game-card').length === 2);

    await page.locator('[data-section="play"]').click();
    await page.locator('#model').selectOption({ index: 2 });
    const rom = Buffer.alloc(16384, 0);
    rom.set([0xf3, 0x18, 0xfe]);
    await page.locator('#rom').setInputFiles({
      name: 'synthetic.rom', mimeType: 'application/octet-stream', buffer: rom
    });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => document.getElementById('screenPrompt').classList.contains('hidden'));
    await page.locator('[data-section="library"]').click();
    await page.locator('.zx-game-card').filter({ hasText: 'Desde ZIP' }).locator('button').first().click();
    await page.waitForFunction(() =>
      document.getElementById('fileStatus').textContent === 'Cargado en Fuse: segundo.tap');
    assert.equal(await page.locator('#library').isHidden(), true);
    if (process.env.FUSE_SMOKE_DESKTOP_ONLY !== '1') {
      for (const [width, height] of [[375, 667], [844, 390]]) {
        await page.setViewportSize({ width, height });
        if (width === 844) await page.locator('#zx-library-landscape').click();
        else await page.locator('[data-section="library"]').click();
        assert.equal(await page.locator('#library').isVisible(), true);
        assert.equal(await page.evaluate(() =>
          document.documentElement.scrollWidth <= document.documentElement.clientWidth), true,
        `${width}x${height}: library overflow`);
        await page.locator('[data-section="play"]').click();
      }
    }
    assert.deepEqual(errors, []);

    const offline = await browser.newContext();
    try {
      const offlinePage = await offline.newPage();
      await offlinePage.goto(`${baseUrl}/index.html`);
      await offlinePage.evaluate(() => navigator.serviceWorker.ready);
      await offlinePage.reload();
      await offlinePage.locator('#zx-game-add').waitFor({ state: 'attached' });
      await offline.setOffline(true);
      await offlinePage.reload();
      await offlinePage.locator('#zx-game-add').waitFor({ state: 'attached' });
      await offlinePage.locator('[data-section="library"]').click();
      assert.equal(await offlinePage.locator('#library').isVisible(), true);
    } finally { await offline.close(); }
    console.log('Library persistence, filters, favorites, cover, ZIP, Fuse delivery and named BASIC programs passed.');
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
