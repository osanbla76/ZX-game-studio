'use strict';

const assert = require('assert').strict;
const { chromium } = require('playwright');

const url = process.env.FUSE_SMOKE_URL;
if (!url) throw new Error('FUSE_SMOKE_URL is required');
const modes = {
  CURSOR: { L: [3, 0x10], R: [4, 0x04], U: [4, 0x08], D: [4, 0x10], F: [4, 0x01] },
  SINCLAIR1: { L: [4, 0x10], R: [4, 0x08], U: [4, 0x02], D: [4, 0x04], F: [4, 0x01] },
  SINCLAIR2: { L: [3, 0x01], R: [3, 0x02], U: [3, 0x08], D: [3, 0x04], F: [3, 0x10] }
};

async function exerciseModel(browser, model) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    serviceWorkers: 'block'
  });
  await context.route('**/*', route =>
    route.request().url().startsWith(`${url}/`) ? route.continue() : route.abort());
  const page = await context.newPage();
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${url}/index.html`, { waitUntil: 'networkidle' });
    if (model === '128') await page.locator('#model').selectOption({ index: 3 });
    const rom = Buffer.alloc(model === '128' ? 32768 : 16384);
    // Sample both ULA digit rows and Kempston port 0x1f into RAM.
    rom.set([0xf3, 0x01, 0xfe, 0xf7, 0xed, 0x78, 0x32, 0x00, 0x90,
      0x01, 0xfe, 0xef, 0xed, 0x78, 0x32, 0x01, 0x90,
      0x01, 0x1f, 0x00, 0xed, 0x78, 0x32, 0x02, 0x90, 0xc3, 0x01, 0x00]);
    await page.locator('#rom').setInputFiles({
      name: 'synthetic.rom', mimeType: 'application/octet-stream', buffer: rom
    });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => window.Module?.fuse48ScreenStats?.frames > 4);
    await page.locator('#mode').selectOption('joystick');

    async function waitForPort(expected, label) {
      let actual = -1;
      for (let attempt = 0; attempt < 50; attempt++) {
        await page.waitForTimeout(20);
        actual = await page.evaluate(() => {
          if (Module._fuse_browser_pause(1)) throw new Error('Could not pause Fuse');
          try { return Module._fuse_browser_memory_read(0x9002) & 0x1f; }
          finally {
            if (Module._fuse_browser_pause(0)) throw new Error('Could not resume Fuse');
          }
        });
        if (actual === expected) return;
      }
      assert.equal(actual, expected, `${model}K ${label}: wrong Z80 port value`);
    }

    for (const [mode, bindings] of Object.entries(modes)) {
      await page.locator('#zx-joystick-type').selectOption(mode);
      for (const direction of ['L', 'R', 'U', 'D', 'UL', 'UR', 'DL', 'DR', 'F']) {
        const button = page.locator(`[data-joystick-direction="${direction}"]`);
        await button.scrollIntoViewIfNeeded();
        const box = await button.boundingBox();
        assert(box, `${mode}/${direction}: missing button`);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        const down = await page.evaluate(() => Array.from(
          { length: 8 }, (_, row) => Module._fuse_browser_keyboard_row(row)
        ));
        for (const component of direction) {
          const [row, mask] = bindings[component];
          assert.equal(down[row] & mask, 0, `${mode}/${direction}: key not pressed`);
        }
        await page.mouse.up();
        const up = await page.evaluate(() => Array.from(
          { length: 8 }, (_, row) => Module._fuse_browser_keyboard_row(row)
        ));
        for (const component of direction) {
          const [row, mask] = bindings[component];
          assert.equal(up[row] & mask, mask, `${mode}/${direction}: key not released`);
        }
      }
    }

    await page.locator('#zx-joystick-type').selectOption('CURSOR');
    const upLeft = page.locator('[data-joystick-direction="UL"]');
    await upLeft.scrollIntoViewIfNeeded();
    const box = await upLeft.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    const sampled = await page.evaluate(() => {
      ZXMemory.pause();
      try { return [ZXMemory.read(0x9000), ZXMemory.read(0x9001)]; }
      finally { ZXMemory.resume(); }
    });
    assert.equal(sampled[0] & 0x10, 0, 'Z80 did not read Cursor left');
    assert.equal(sampled[1] & 0x08, 0, 'Z80 did not read Cursor up');
    await page.mouse.up();
    assert.deepEqual(errors, []);
    await page.locator('#zx-joystick-type').selectOption('KEYBOARD');
    await upLeft.scrollIntoViewIfNeeded();
    const legacyBox = await upLeft.boundingBox();
    await page.mouse.move(legacyBox.x + legacyBox.width / 2, legacyBox.y + legacyBox.height / 2);
    await page.mouse.down();
    const legacy = await page.evaluate(() => [0, 3, 4].map(
      row => Module._fuse_browser_keyboard_row(row)
    ));
    assert.equal(legacy[0] & 0x01, 0, 'Legacy cursor mode lost CAPS SHIFT');
    assert.equal(legacy[1] & 0x10, 0, 'Legacy cursor mode lost left');
    assert.equal(legacy[2] & 0x08, 0, 'Legacy cursor mode lost up');
    await page.mouse.up();
    assert.deepEqual(errors, []);

    await page.locator('#zx-joystick-type').selectOption('KEMPSTON');
    await waitForPort(0, 'Kempston idle');
    const masks = { L: 2, R: 1, U: 8, D: 4, F: 16 };
    for (const direction of ['L', 'R', 'U', 'D', 'UL', 'UR', 'DL', 'DR', 'F']) {
      const button = page.locator(`[data-joystick-direction="${direction}"]`);
      await button.scrollIntoViewIfNeeded();
      const position = await button.boundingBox();
      assert(position, `Kempston/${direction}: missing button`);
      await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
      await page.mouse.down();
      const expected = [...direction].reduce((value, part) => value | masks[part], 0);
      await waitForPort(expected, `Kempston/${direction} pressed`);
      await page.mouse.up();
      await waitForPort(0, `Kempston/${direction} released`);
    }

    const left = page.locator('[data-joystick-direction="L"]');
    await left.scrollIntoViewIfNeeded();
    const position = await left.boundingBox();
    await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
    await page.mouse.down();
    await waitForPort(2, 'before mode change');
    await page.locator('#zx-joystick-type').selectOption('CURSOR');
    await waitForPort(0, 'mode change releases Kempston');
    await page.mouse.up();
    await page.locator('#zx-joystick-type').selectOption('KEMPSTON');
    await page.mouse.down();
    await waitForPort(2, 'before blur');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await waitForPort(0, 'blur releases Kempston');
    await page.mouse.up();

    async function pointer(direction, type, id) {
      await page.locator(`[data-joystick-direction="${direction}"]`).dispatchEvent(type, {
        pointerId: id, pointerType: 'touch', bubbles: true
      });
    }
    await pointer('L', 'pointerdown', 41);
    await pointer('UL', 'pointerdown', 42);
    await waitForPort(10, 'overlapping touch presses');
    await pointer('L', 'pointerup', 41);
    await waitForPort(10, 'shared direction remains pressed');
    await pointer('UL', 'pointercancel', 42);
    await waitForPort(0, 'pointer cancellation releases Kempston');
    assert.deepEqual(errors, []);
    console.log(`${model}K: Cursor/Sinclair matrix and Kempston Z80 port directions, diagonals, fire and releases passed.`);
  } finally {
    await context.close();
  }
}

async function main() {
  const noSandbox = process.env.FUSE_SMOKE_NO_SANDBOX === '1';
  if (noSandbox && (process.env.GITHUB_ACTIONS !== 'true' ||
      new URL(url).hostname !== '127.0.0.1')) {
    throw new Error('Disabling the sandbox is restricted to the isolated GitHub Actions smoke test');
  }
  const browser = await chromium.launch({
    headless: true,
    chromiumSandbox: !noSandbox,
    ...(noSandbox ? {} : { ignoreDefaultArgs: ['--no-sandbox'] }),
    ...(process.env.FUSE_CHROMIUM_PATH ? { executablePath: process.env.FUSE_CHROMIUM_PATH } : {})
  });
  try {
    for (const model of ['48', '128']) await exerciseModel(browser, model);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
