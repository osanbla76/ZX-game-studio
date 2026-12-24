'use strict';

const assert = require('assert').strict;
const { deflateRawSync } = require('zlib');
const { chromium } = require('playwright');

const baseUrl = process.env.FUSE_SMOKE_URL;
if (!baseUrl) throw new Error('FUSE_SMOKE_URL is required');

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = Buffer.from(entry.data || []);
    const compressed = entry.compress === false ? data : deflateRawSync(data);
    const method = entry.compress === false ? 0 : 8;
    const flags = entry.encrypted ? 1 : 0x800;
    const checksum = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    localRecords.push(local, compressed);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    name.copy(central, 46);
    centralRecords.push(central);
    localOffset += local.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, end]);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push({ method: request.method(), url: request.url() }));
  await context.route('**/*', route =>
    route.request().url().startsWith(`${baseUrl}/`) ? route.continue() : route.abort());

  try {
    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#zx-local-library').waitFor();
    await page.waitForFunction(() => window.ZXLocalExperience && window.Module);

    assert.equal(await page.evaluate(() => {
      const experience = window.ZXLocalExperience;
      return [
        experience.isAnniversary(new Date(2026, 11, 29)),
        experience.isAnniversary(new Date(2026, 11, 28)),
        experience.isAnniversary(new Date(2026, 11, 30))
      ];
    }).then(values => values.join(',')), 'true,false,false', 'local December 29 date gate');
    assert.equal(await page.locator('#zx-anniversary-start').textContent(), 'Encender mi Spectrum +2A');
    const anniversaryCopy = await page.evaluate(() => ({
      year: new Date().getFullYear(),
      title: document.getElementById('zx-anniversary-title').textContent,
      dates: document.getElementById('zx-anniversary-dates').textContent
    }));
    assert.equal(anniversaryCopy.title,
      `${anniversaryCopy.year - 1989} años de una pasión que continúa.`);
    assert.equal(anniversaryCopy.dates,
      `29 de diciembre de 1989 — 29 de diciembre de ${anniversaryCopy.year}`);
    const anniversaryToday = await page.evaluate(() =>
      window.ZXLocalExperience.isAnniversary(new Date()));
    assert.equal(await page.locator('#zx-anniversary').isVisible(), anniversaryToday,
      'anniversary screen is shown only on the device-local December 29');
    assert.equal(await page.locator('#model').isEnabled(), true,
      'the anniversary screen does not disable emulator access');
    if (anniversaryToday) {
      assert.equal(await page.locator('#zx-anniversary-continue').isVisible(), true,
        'emulator access remains available from the anniversary screen');
    }
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#model option')].slice(0, 2).every(option => !option.disabled),
    null, { timeout: 30000 });

    const manifestResponse = await page.request.get(`${baseUrl}/manifest.webmanifest`);
    assert.equal(manifestResponse.ok(), true, 'PWA manifest is available');
    const manifest = await manifestResponse.json();
    assert.equal(manifest.icons.some(icon =>
      icon.src === 'assets/branding/logo-transparent-192.png'), true, 'transparent 192px icon is referenced');
    assert.equal(manifest.icons.some(icon =>
      icon.src === 'assets/branding/logo-transparent-512.png'), true, 'transparent 512px icon is referenced');
    for (const icon of manifest.icons) {
      assert.equal((await page.request.get(new URL(icon.src, `${baseUrl}/`).href)).ok(), true,
        `${icon.src} exists`);
    }
    assert.match(await page.locator('header h1 img').getAttribute('src'), /logo-transparent\.png$/);
    await page.waitForFunction(() => {
      const logo = document.querySelector('header h1 img');
      return logo.complete && logo.naturalWidth > 0;
    });
    assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'),
      'assets/branding/logo-transparent-180.png');

    const modelSizes = [[0, 65536], [1, 65536], [2, 16384], [3, 32768]];
    for (const [index, size] of modelSizes) {
      await page.locator('#model').selectOption({ index });
      const buffer = Buffer.alloc(size, index + 1);
      await page.locator('#rom').setInputFiles({
        name: `synthetic-${index}.rom`, mimeType: 'application/octet-stream', buffer
      });
      await page.waitForFunction(model => {
        const status = document.getElementById('zx-rom-library-status').textContent;
        return status.includes('guardada') && status.includes(document.getElementById('model').selectedOptions[0].text);
      }, index, { timeout: 10000 });
    }
    const storedLayouts = await page.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('zx-ospectrum-local-library', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await new Promise((resolve, reject) => {
        const request = database.transaction('roms').objectStore('roms').getAll();
        request.onsuccess = () => resolve(request.result.map(record =>
          [record.model, record.data.byteLength]).sort());
        request.onerror = () => reject(request.error);
      });
    });
    assert.deepEqual(storedLayouts, [['128', 32768], ['48', 16384], ['plus2a', 65536], ['plus3', 65536]],
      'all four validated ROM layouts are stored locally');

    await page.locator('#model').selectOption({ index: 2 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#zx-local-library').waitFor();
    await page.waitForFunction(() =>
      document.getElementById('zx-rom-library-status').textContent.includes('restaurada'),
    null, { timeout: 10000 });
    assert.equal(await page.locator('#rom').evaluate(input => input.files[0].size), 16384,
      '48K ROM restores from IndexedDB after reload');
    assert.equal(await page.locator('#rom').evaluate(input => input.files[0].name), '48.rom');

    await page.locator('#rom').setInputFiles({
      name: 'wrong-size.rom', mimeType: 'application/octet-stream', buffer: Buffer.alloc(16383)
    });
    await page.waitForFunction(() =>
      document.getElementById('zx-rom-library-status').textContent.includes('No se guardó'));
    const savedSize = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('zx-ospectrum-local-library', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await new Promise((resolve, reject) => {
        const request = db.transaction('roms').objectStore('roms').get('48');
        request.onsuccess = () => resolve(request.result.data.byteLength);
        request.onerror = () => reject(request.error);
      });
    });
    assert.equal(savedSize, 16384, 'invalid ROM size does not overwrite the valid local ROM');
    await page.locator('#zx-remove-rom').click();
    await page.waitForFunction(async () => {
      const request = indexedDB.open('zx-ospectrum-local-library', 1);
      const database = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await new Promise((resolve, reject) => {
        const get = database.transaction('roms').objectStore('roms').get('48');
        get.onsuccess = () => resolve(get.result === undefined);
        get.onerror = () => reject(get.error);
      });
    }, null, { timeout: 5000 });
    assert.match(await page.locator('#zx-rom-library-status').textContent(), /eliminada/);
    assert.equal(await page.locator('#rom').evaluate(input => input.files.length), 0,
      'removing a ROM clears its current file selection');

    const nestedFiles = [
      { name: 'games/demo.tap', data: [1, 2, 3] },
      { name: 'games/deep/demo.tzx', data: [4, 5, 6] },
      { name: 'snapshots/demo.sna', data: [7, 8, 9] },
      { name: 'snapshots/demo.z80', data: [10, 11, 12] },
      { name: 'snapshots/demo.szx', data: [13, 14, 15] }
    ];
    await page.locator('#zx-zip-file').setInputFiles({
      name: 'games.zip', mimeType: 'application/zip', buffer: makeZip(nestedFiles)
    });
    await page.waitForFunction(() => !document.getElementById('zx-zip-controls').hidden);
    assert.deepEqual(await page.locator('#zx-zip-selection option').allTextContents(),
      nestedFiles.map(entry => entry.name), 'recursive archive entries retain their original paths');
    await page.locator('#zx-zip-selection').selectOption('1');
    await page.locator('#zx-zip-load').click();
    await page.waitForFunction(() =>
      document.getElementById('fileStatus').textContent.includes('Inicia primero'),
    null, { timeout: 5000 });

    const invalidArchives = [
      { label: 'unsafe path', file: makeZip([{ name: '../escape.tap', data: [1] }]), message: /rutas inseguras/ },
      { label: 'encrypted entry', file: makeZip([{ name: 'locked.tap', data: [1], encrypted: true }]), message: /cifrados/ },
      { label: 'expansion bomb', file: makeZip([{ name: 'bomb.tap', data: Buffer.alloc(2 * 1024 * 1024) }]), message: /límites de tamaño/ },
      { label: 'excessive entries', file: makeZip(Array.from({ length: 501 }, (_, i) =>
        ({ name: `entry-${i}.txt`, data: [], compress: false }))), message: /500 entradas/ }
    ];
    for (const item of invalidArchives) {
      await page.locator('#zx-zip-file').setInputFiles({
        name: `${item.label.replaceAll(' ', '-')}.zip`, mimeType: 'application/zip', buffer: item.file
      });
      await page.waitForFunction(() => document.getElementById('zx-zip-status').textContent.startsWith('ZIP rechazado:'));
      assert.match(await page.locator('#zx-zip-status').textContent(), item.message, item.label);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      viewport: document.querySelector('meta[name="viewport"]').content
    }));
    assert.equal(dimensions.scrollWidth <= dimensions.width, true, 'mobile layout does not overflow');
    assert.match(dimensions.viewport, /viewport-fit=cover/, 'iPhone safe-area viewport is configured');
    assert.equal(requests.some(request => request.method !== 'GET'), false, 'local files are never uploaded');
    assert.deepEqual(errors, [], 'no browser runtime errors');
    console.log('Anniversary gate, local four-model ROM storage, ZIP safeguards, transparent icons and mobile layout passed.');

    const restrictedContext = await browser.newContext({ serviceWorkers: 'block' });
    await restrictedContext.addInitScript(() => Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get() { throw new DOMException('Storage blocked', 'SecurityError'); }
    }));
    const restrictedPage = await restrictedContext.newPage();
    await restrictedPage.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await restrictedPage.locator('#zx-local-library').waitFor();
    await restrictedPage.waitForFunction(() =>
      document.getElementById('zx-rom-library-status').textContent.includes('no está disponible'),
    null, { timeout: 5000 });
    assert.equal(await restrictedPage.locator('#rom').isEnabled(), true,
      'manual ROM selection remains available when IndexedDB is blocked');
    await restrictedContext.close();
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
