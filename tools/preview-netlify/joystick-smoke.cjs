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
    // Experimental-only test: Kempston remains disabled in the user interface.
    await page.locator('#zx-joystick-type option[value="KEMPSTON"]').evaluate(option => { option.disabled = false; });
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
    await page.locator('#zx-pause').click();
    const pausedFrame = await page.evaluate(() => Module.fuse48ScreenStats.frames);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => Module.fuse48ScreenStats.frames), pausedFrame,
      'PAUSA did not pause emulation');
    await page.locator('#zx-pause').click();
    await page.waitForFunction(frame => Module.fuse48ScreenStats.frames > frame, pausedFrame);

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

    const keyboardKeys = {
      JUMP: [0, 0x02], ACT1: [0, 0x04],
      ACT2: [0, 0x08]
    };
    for (const [action, [row, mask]] of Object.entries(keyboardKeys)) {
      const button = page.locator(`[data-action="${action}"]`);
      await button.scrollIntoViewIfNeeded();
      const position = await button.boundingBox();
      assert(position, `${action}: missing action button`);
      await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
      await page.mouse.down();
      const pressed = await page.evaluate(index => Module._fuse_browser_keyboard_row(index), row);
      assert.equal(pressed & mask, 0, `${action}: Spectrum key was not pressed`);
      await page.mouse.up();
      const released = await page.evaluate(index => Module._fuse_browser_keyboard_row(index), row);
      assert.equal(released & mask, mask, `${action}: Spectrum key was not released`);
    }
    const diamond = await page.evaluate(() => {
      const center = name => {
        const rect = document.querySelector(`[data-action="${name}"]`).getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      };
      return { jump: center('JUMP'), left: center('ACT1'), right: center('ACT2'), fire: center('FIRE') };
    });
    assert(diamond.jump.y < diamond.left.y && diamond.jump.y < diamond.right.y &&
      diamond.fire.y > diamond.left.y && diamond.fire.y > diamond.right.y &&
      diamond.left.x < diamond.right.x, 'action buttons are not in the approved diamond layout');

    await page.locator('[data-action-map="FIRE"]').selectOption('JOY-F');
    await page.locator('[data-action-map="ACT1"]').selectOption('KEY-a');
    assert.equal(await page.evaluate(() => {
      const key = `zx-ospectrum-controls:${document.getElementById('model').selectedIndex}:default`;
      return JSON.parse(localStorage.getItem(key)).ACT1;
    }), 'KEY-a', 'game-specific action mapping was not saved');
    await page.locator('[data-action-map="ACT1"]').selectOption('JOY-L');
    await page.evaluate(() => document.getElementById('canvas').focus());
    async function actionPointer(action, type, id) {
      await page.locator(`[data-action="${action}"]`).dispatchEvent(type, {
        pointerId: id, pointerType: 'touch', bubbles: true
      });
    }
    await actionPointer('JUMP', 'pointerdown', 51);
    await actionPointer('ACT1', 'pointerdown', 52);
    await waitForPort(2, 'action button mapped to Kempston');
    const jumpRow = await page.evaluate(() => Module._fuse_browser_keyboard_row(0));
    assert.equal(jumpRow & 0x02, 0, 'JUMP keyboard mapping was not held with joystick input');
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowUp');
    await waitForPort(10, 'physical arrows and touch direction simultaneous');
    await actionPointer('FIRE', 'pointerdown', 53);
    await waitForPort(26, 'simultaneous movement and FIRE');
    await page.keyboard.up('ArrowLeft');
    await waitForPort(26, 'one physical direction released while touch and FIRE remain held');
    await page.keyboard.up('ArrowUp');
    await waitForPort(18, 'one physical direction and FIRE remain held');
    await actionPointer('ACT1', 'pointerup', 52);
    await waitForPort(16, 'touch direction released, FIRE remains held');
    await actionPointer('JUMP', 'pointerup', 51);
    assert.equal(await page.evaluate(() => Module._fuse_browser_keyboard_row(0)) & 0x02,
      0x02, 'JUMP keyboard mapping was not released');
    await actionPointer('FIRE', 'pointerup', 53);
    await waitForPort(0, 'all action and physical inputs released');
    await page.locator('[data-action-map="JUMP"]').selectOption('KEY-w');
    await page.locator('#zx-reset-actions').click();
    assert.equal(await page.locator('[data-action-map="JUMP"]').inputValue(), 'KEY-z',
      'restoring default mappings failed');

    async function checkPhysicalArrow(mode, row, mask, label) {
      await page.locator('#zx-joystick-type').selectOption(mode);
      await page.evaluate(() => document.getElementById('canvas').focus());
      await page.keyboard.down('ArrowLeft');
      assert.equal(await page.evaluate(index =>
        Module._fuse_browser_keyboard_row(index), row) & mask, 0,
      `${label}: physical arrow was not mapped to the selected joystick`);
      await page.keyboard.up('ArrowLeft');
      assert.equal(await page.evaluate(index =>
        Module._fuse_browser_keyboard_row(index), row) & mask, mask,
      `${label}: physical arrow release failed`);
    }
    await checkPhysicalArrow('CURSOR', 3, 0x10, 'Cursor');
    await checkPhysicalArrow('SINCLAIR1', 4, 0x10, 'Sinclair 1');
    await checkPhysicalArrow('SINCLAIR2', 3, 0x01, 'Sinclair 2');
    await page.locator('#zx-joystick-type').selectOption('KEMPSTON');
    await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById('canvas').focus(); });
    await page.keyboard.down('ArrowDown');
    await waitForPort(4, 'physical down arrow');
    assert.equal(await page.evaluate(() => window.scrollY), 0,
      'physical arrow key caused browser scrolling during gameplay');
    await page.keyboard.up('ArrowDown');
    await waitForPort(0, 'physical down arrow released');

    const specialKeys = [
      ['SPACE', 7, 0x01],
      ['ENTER', 6, 0x01],
      ['ESC', 0, 0x01]
    ];
    for (const [key, row, mask] of specialKeys) {
      const button = page.locator(`.zx-control-deck [data-key="${key}"]`);
      await button.scrollIntoViewIfNeeded();
      const position = await button.boundingBox();
      await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
      await page.mouse.down();
      assert.equal(await page.evaluate(index =>
        Module._fuse_browser_keyboard_row(index), row) & mask, 0,
      `${key}: special key press failed`);
      await page.mouse.up();
      assert.equal(await page.evaluate(index =>
        Module._fuse_browser_keyboard_row(index), row) & mask, mask,
      `${key}: special key release failed`);
      if (key === 'ESC') {
        assert.equal(await page.evaluate(() => Module._fuse_browser_keyboard_row(7)) & 0x01,
          0x01, 'ESC did not release SPACE together with CAPS SHIFT');
      }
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

    if (model === '48') {
      page.on('dialog', async dialog => {
        if (dialog.type() === 'confirm' &&
            dialog.message().includes('Hay un programa en ejecución')) await dialog.dismiss();
        else await dialog.accept();
      });
      await page.locator('#zx-joystick-type').selectOption('KEMPSTON');
      const releaseOnSwitch = page.locator('[data-joystick-direction="L"]');
      const switchBox = await releaseOnSwitch.boundingBox();
      await page.mouse.move(switchBox.x + switchBox.width / 2, switchBox.y + switchBox.height / 2);
      await page.mouse.down();
      await waitForPort(2, 'before model switch');
      await page.locator('#model').selectOption({ index: 3 });
      await page.mouse.up();
      const rom128 = Buffer.alloc(32768);
      rom128.set([0xf3, 0x01, 0xfe, 0xf7, 0xed, 0x78, 0x32, 0x00, 0x90,
        0x01, 0xfe, 0xef, 0xed, 0x78, 0x32, 0x01, 0x90,
        0x01, 0x1f, 0x00, 0xed, 0x78, 0x32, 0x02, 0x90, 0xc3, 0x01, 0x00]);
      await page.locator('#rom').setInputFiles({
        name: 'synthetic-128.rom', mimeType: 'application/octet-stream', buffer: rom128
      });
      await page.waitForFunction(() =>
        document.querySelector('#canvas').getAttribute('aria-label')?.includes('128K') &&
        window.Module?.fuse48ScreenStats?.is48k === false
      );
      await page.locator('#zx-joystick-type').selectOption('KEMPSTON');
      await waitForPort(0, 'Kempston after 48K to 128K switch');
      const up = page.locator('[data-joystick-direction="U"]');
      const upBox = await up.boundingBox();
      await page.mouse.move(upBox.x + upBox.width / 2, upBox.y + upBox.height / 2);
      await page.mouse.down();
      await waitForPort(8, 'before 128K to 48K switch');
      await page.locator('#model').selectOption({ index: 2 });
      await page.mouse.up();
      await page.waitForFunction(() =>
        document.querySelector('#canvas').getAttribute('aria-label')?.includes('48K') &&
        window.Module?.fuse48ScreenStats?.is48k === true
      );
      await waitForPort(0, 'Kempston after 128K to 48K switch');
    }
    assert.deepEqual(errors, []);
    console.log(`${model}K: matrix controls, configurable actions, host arrows, actual Kempston port/release lifecycle${model === '48' ? ', and 48K/128K switching' : ''} passed.`);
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
