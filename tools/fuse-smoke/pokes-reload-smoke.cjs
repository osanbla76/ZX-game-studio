'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const baseUrl = process.env.FUSE_SMOKE_URL;
if (!baseUrl) throw new Error('FUSE_SMOKE_URL is required');

async function startWithLocalRom(page) {
  await page.waitForFunction(() => {
    const button = document.getElementById('startEmulator');
    return button && !button.disabled;
  });
  assert.match(await page.locator('#romStatus').textContent(), /ROM 48K lista/);
  await page.locator('#startEmulator').click();
  await page.waitForFunction(() =>
    document.getElementById('screenPrompt').classList.contains('hidden'));
  assert.equal(await page.evaluate(() => ZXMemory.model), '48');
}

async function writeAndRead(page, value) {
  return page.evaluate(value => {
    ZXMemory.pause();
    try {
      ZXMemory.write(0x9000, value);
      return ZXMemory.read(0x9000);
    } finally { ZXMemory.resume(); }
  }, value);
}

async function waitForStoredRom(page) {
  await page.waitForFunction(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('zx-ospectrum-local-library', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = database.transaction('roms').objectStore('roms').get('48');
        request.onsuccess = () => resolve(request.result?.data?.byteLength === 16384);
        request.onerror = () => reject(request.error);
      });
    } finally { database.close(); }
  });
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
  });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    await page.goto(`${baseUrl}/index.html`);
    await page.locator('#model').selectOption({ index: 2 });
    const rom = Buffer.alloc(16384);
    rom.set([0xc3, 0, 0]);
    await page.locator('#rom').setInputFiles({
      name: 'reload-test.rom', mimeType: 'application/octet-stream', buffer: rom
    });
    await startWithLocalRom(page);
    assert.equal(await writeAndRead(page, 0x31), 0x31);
    await waitForStoredRom(page);

    await page.reload();
    await startWithLocalRom(page);
    assert.equal(await writeAndRead(page, 0x72), 0x72);
    console.log('Fuse initializes after reload, restores the local synthetic ROM, and accepts actual RAM writes.');
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
