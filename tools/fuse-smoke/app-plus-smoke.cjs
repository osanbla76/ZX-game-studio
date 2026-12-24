'use strict';

const assert = require('assert').strict;
const { chromium } = require('playwright');

const url = process.env.FUSE_SMOKE_URL;
if (!url) throw new Error('FUSE_SMOKE_URL is required');

function testRom(mode, marker) {
  const routine = [];
  for (let bank = 0; bank < 4; bank++) {
    routine.push(
      0x01, 0xfd, 0x7f, 0x3e, 6 | ((bank & 1) << 4), 0xed, 0x79,
      0x01, 0xfd, 0x1f, 0x3e, (bank & 2) << 1, 0xed, 0x79,
      0x3a, 0x00, 0x20, 0x32, bank, 0x90
    );
  }
  routine.push(
    0x3e, marker, 0x32, 0x04, 0x90,
    0x21, 0x00, 0x90, 0x11, 0x00, 0xd0, 0x01, 0x05, 0x00, 0xed, 0xb0,
    0x01, 0xfd, 0x1f, 0x3e, 1 | (mode << 1), 0xed, 0x79, 0x18, 0xfe
  );
  const rom = Buffer.alloc(65536);
  rom.set([
    0xf3, 0x21, 0x00, 0x01, 0x11, 0x00, 0x80,
    0x01, routine.length, 0x00, 0xed, 0xb0,
    0x01, 0xfd, 0x7f, 0x3e, 0x06, 0xed, 0x79,
    0x21, 0x00, 0x01, 0x11, 0x00, 0xc0,
    0x01, routine.length, 0x00, 0xed, 0xb0, 0xc3, 0x00, 0x80
  ]);
  rom.set(routine, 0x100);
  for (let bank = 0; bank < 4; bank++) rom[bank * 16384 + 0x2000] = 0x40 + bank;
  return rom;
}

function testDsk() {
  const tracks = 40;
  const trackSize = 256 + 9 * 512;
  const disk = Buffer.alloc(256 + tracks * trackSize);
  disk.write('MV - CPCEMU Disk-File\r\nDisk-Info\r\n', 0, 'ascii');
  disk[0x30] = tracks;
  disk[0x31] = 1;
  disk.writeUInt16LE(trackSize, 0x32);
  for (let cylinder = 0; cylinder < tracks; cylinder++) {
    const track = disk.subarray(256 + cylinder * trackSize, 256 + (cylinder + 1) * trackSize);
    track.write('Track-Info\r\n', 0, 'ascii');
    track[0x10] = cylinder;
    track[0x12] = 2;
    track[0x13] = 2;
    track[0x14] = 2;
    track[0x15] = 9;
    track[0x16] = 0x52;
    track[0x17] = 0xe5;
    for (let sector = 0; sector < 9; sector++) {
      const info = 0x18 + sector * 8;
      track[info] = cylinder;
      track[info + 2] = sector + 1;
      track[info + 3] = 2;
    }
    track.fill(0xe5, 256);
  }
  return disk;
}

async function waitForPaging(page, mode, marker) {
  const expected = [[0, 1, 2, 3], [4, 5, 6, 7], [4, 5, 6, 3], [4, 7, 6, 3]][mode];
  await page.waitForFunction(({ expected, marker }) => {
    ZXMemory.pause();
    try {
      return ZXMemory.read(0x9004) === marker &&
        expected.every((bank, i) => ZXMemory.mappedRamBank(i * 0x4000) === bank);
    } finally { ZXMemory.resume(); }
  }, { expected, marker }, { timeout: 30000, polling: 100 });
  const result = await page.evaluate(() => {
    ZXMemory.pause();
    try { return [0, 1, 2, 3].map(i => ZXMemory.read(0x9000 + i)); }
    finally { ZXMemory.resume(); }
  });
  assert.deepEqual(result, [0x40, 0x41, 0x42, 0x43], '7FFD/1FFD select all four ROMs');
}

async function main() {
  const noSandbox = process.env.FUSE_SMOKE_NO_SANDBOX === '1';
  if (noSandbox && (process.env.GITHUB_ACTIONS !== 'true' || new URL(url).hostname !== '127.0.0.1'))
    throw new Error('Sandbox override requires an isolated GitHub Actions runner');
  const browser = await chromium.launch({
    headless: true,
    chromiumSandbox: !noSandbox,
    ...(noSandbox ? {} : { ignoreDefaultArgs: ['--no-sandbox'] })
  });
  try {
    for (const [model, label] of [['plus2a', 'ZX Spectrum +2A'], ['plus3', 'ZX Spectrum +3']]) {
      for (let mode = 0; mode < 4; mode++) {
        const context = await browser.newContext({ serviceWorkers: 'block' });
        await context.route('**/*', route =>
          route.request().url().startsWith(`${url}/`) ? route.continue() : route.abort());
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
          await page.goto(`${url}/index.html`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => !document.querySelector('#model').options[0].disabled);
          await page.locator('#model').selectOption({ label });
          const marker = 0xa0 + (model === 'plus3' ? 4 : 0) + mode;
          if (mode === 0) {
            await page.locator('#rom').setInputFiles({ name: 'short.rom', buffer: Buffer.alloc(32768) });
            await page.waitForFunction(() => document.querySelector('#romStatus').textContent.includes('65536'));
            assert.equal(await page.locator('#startEmulator').isDisabled(), true);
          }
          await page.locator('#rom').setInputFiles({ name: 'synthetic.rom', buffer: testRom(mode, marker) });
          await page.waitForFunction(() => !document.querySelector('#startEmulator').disabled);
          await page.locator('#startEmulator').click();
          await waitForPaging(page, mode, marker);
          assert.equal(await page.locator('.zx-keyboard-stage').getAttribute('data-model'),
            model === 'plus2a' ? '+2A' : '+3');
          if (model === 'plus3') {
            assert.equal((await page.locator('#game').getAttribute('accept')).includes('.dsk'), false);
            await page.locator('#game').setInputFiles({ name: 'plus3.dsk', mimeType: 'application/octet-stream', buffer: testDsk() });
            assert.match(await page.locator('#fileStatus').textContent(), /DSK está deshabilitada/);
            assert.equal(await page.evaluate(() => Module.FS.analyzePath('/disks/browser.dsk').exists), false);
            const result = await page.evaluate(bytes => {
              const pointer = Module._malloc(bytes.length);
              if (!pointer) throw new Error('Unable to allocate disk buffer');
              try {
                Module.HEAPU8.set(bytes, pointer);
                return Module._fuse_browser_load_buffer(pointer, bytes.length, 5, 0);
              } finally { Module._free(pointer); }
            }, Array.from(testDsk()));
            assert.equal(result, 0, 'experimental DSK bridge accepts the synthetic disk');
            assert.equal(await page.evaluate(() => Module.FS.analyzePath('/disks/browser.dsk').exists), true);
          }
          if (model === 'plus3' && mode === 3) {
            let dialogs = 0;
            page.on('dialog', dialog => ++dialogs === 1 ? dialog.dismiss() : dialog.accept());
            await page.locator('#model').selectOption({ label: 'ZX Spectrum +2A' });
            await page.locator('#rom').setInputFiles({ name: 'other.rom', buffer: testRom(0, 0xb0) });
            await waitForPaging(page, 0, 0xb0);
            assert.deepEqual(await page.evaluate(() => Module.zxRomPaths),
              ['/roms/plus2a-0.rom', '/roms/plus2a-1.rom', '/roms/plus2a-2.rom', '/roms/plus2a-3.rom']);
            assert.equal(dialogs, 2, 'model switch confirms discarding the running state');
          }
          assert.deepEqual(errors, []);
        } finally { await context.close(); }
      }
      console.log(`${label}: ROM startup, four ROM pages and four all-RAM mappings passed.`);
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
