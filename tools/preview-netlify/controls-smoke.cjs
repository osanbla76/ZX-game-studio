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

async function exercise(browser, model) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', route =>
    route.request().url().startsWith(`${url}/`) ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(`${url}/index.html`, { waitUntil: 'networkidle' });
    const kempston = page.locator('#zx-joystick-type option[value="KEMPSTON"]');
    assert.equal(await kempston.evaluate(option => option.disabled), true,
      'Kempston option must be disabled');
    const keyboardModel = page.locator('#zx-keyboard-model');
    const keyboardMode = page.locator('#zx-keyboard-mode');
    assert.equal(await keyboardMode.inputValue(), 'original', 'original keyboard is the default');
    await keyboardMode.selectOption('standard');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await keyboardMode.inputValue(), 'standard', 'keyboard preference survives reload');
    assert.equal(await page.locator('.zx-keyboard-stage').getAttribute('data-mode'), 'standard');
    await keyboardMode.selectOption('original');
    assert.deepEqual(await keyboardModel.locator('option').evaluateAll(options =>
      options.map(option => option.value)), ['48', '128', '+2A', '+3']);
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.zx-nav-item img, .zx-keyboard-art')].every(image =>
        image.complete && image.naturalWidth > 0));
    assert.equal(await page.locator('.zx-nav-item').count(), 7, 'approved navigation icons');
    assert.equal(await page.locator('[data-action="JUMP"]').isVisible(), true,
      'action buttons remain visible on desktop');
    for (const layout of ['48', '128', '+2A', '+3']) {
      await keyboardModel.selectOption(layout);
      assert.equal(await page.locator('.zx-keyboard-stage').getAttribute('data-model'), layout);
      assert.equal(await page.locator('.zx-keyboard-stage .zx-vkey').count() >= 40, true,
        `${layout} keyboard has individual touch areas`);
      await page.waitForFunction(() => {
        const image = document.querySelector('.zx-keyboard-art');
        return image.complete && image.naturalWidth > 0;
      });
      if (layout === '+3') {
        assert.equal(await page.locator('.zx-keyboard-art').getAttribute('alt'),
          'Referencia visual del ZX Spectrum +3 (referencia visual)');
      }
      if (layout.startsWith('+')) {
        assert.match(await page.locator('.zx-keyboard-note').textContent(), /solo se muestra la referencia/);
      }
    }
    await keyboardModel.selectOption(model === 128 ? '128' : '48');
    await page.locator('#mode').selectOption('joystick');
    const selector = page.locator('#zx-joystick-type');
    await selector.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    assert.equal(await selector.inputValue(), 'KEYBOARD', 'keyboard navigation must skip Kempston');
    if (model === 128) await page.locator('#model').selectOption({ index: 3 });
    assert.equal(await keyboardModel.inputValue(), String(model), 'keyboard follows the selected emulated model');
    const rom = Buffer.alloc(model === 128 ? 32768 : 16384);
    // Continuously read the two ULA digit rows into RAM.
    rom.set([0xf3, 0x01, 0xfe, 0xf7, 0xed, 0x78, 0x32, 0x00, 0x90,
      0x01, 0xfe, 0xef, 0xed, 0x78, 0x32, 0x01, 0x90, 0xc3, 0x01, 0x00]);
    await page.locator('#rom').setInputFiles({ name: 'synthetic.rom', mimeType: 'application/octet-stream', buffer: rom });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => window.Module?.fuse48ScreenStats?.frames > 4);
    const row = index => page.evaluate(i => Module._fuse_browser_keyboard_row(i), index);
    const pointer = (selector, type, id) => page.locator(selector).dispatchEvent(type, {
      pointerId: id, pointerType: 'touch', bubbles: true
    });

    await page.locator('.zx-keyboard-toggle').click();
    assert.equal(await keyboardModel.isVisible(), true, 'keyboard toggle opens the layout selector');
    await pointer('.zx-keyboard-stage [data-key="1"]', 'pointerdown', 60);
    assert.equal((await row(3)) & 0x01, 0, `${model}K virtual key 1 pressed`);
    await pointer('.zx-keyboard-stage [data-key="1"]', 'pointerup', 60);
    assert.equal((await row(3)) & 0x01, 0x01, `${model}K virtual key 1 released`);
    await keyboardModel.selectOption('48');
    await pointer('.zx-keyboard-stage [title="CAPS SHIFT"]', 'pointerdown', 64);
    await pointer('.zx-keyboard-stage [title="SYMBOL SHIFT"]', 'pointerdown', 65);
    await pointer('.zx-keyboard-stage [title="A"]', 'pointerdown', 66);
    assert.equal((await row(0)) & 0x01, 0, 'original CAPS SHIFT held');
    assert.equal((await row(7)) & 0x02, 0, 'original SYMBOL SHIFT held');
    assert.equal((await row(1)) & 0x01, 0, 'original A held simultaneously');
    await pointer('.zx-keyboard-stage [title="A"]', 'pointerup', 66);
    await pointer('.zx-keyboard-stage [title="SYMBOL SHIFT"]', 'pointerup', 65);
    await pointer('.zx-keyboard-stage [title="CAPS SHIFT"]', 'pointerup', 64);
    assert.equal((await row(0)) & 0x01, 0x01, 'original CAPS SHIFT released');
    assert.equal((await row(7)) & 0x02, 0x02, 'original SYMBOL SHIFT released');
    assert.equal((await row(1)) & 0x01, 0x01, 'original A released');
    await keyboardModel.selectOption('+2A');
    await pointer('.zx-keyboard-stage [title="EDIT"]', 'pointerdown', 61);
    assert.equal((await row(0)) & 0x01, 0, 'modifier chord CAPS SHIFT pressed');
    assert.equal((await row(3)) & 0x01, 0, 'modifier chord 1 pressed');
    assert.equal((await row(7)) & 0x01, 0x01, 'EDIT does not send BREAK');
    await pointer('.zx-keyboard-stage [title="EDIT"]', 'pointerup', 61);
    assert.equal((await row(0)) & 0x01, 0x01, 'modifier chord CAPS SHIFT released');
    assert.equal((await row(3)) & 0x01, 0x01, 'modifier chord 1 released');
    for (const layout of ['128', '+2A', '+3']) {
      await keyboardModel.selectOption(layout);
      await pointer('.zx-keyboard-stage [title="ESC"]', 'pointerdown', 62);
      assert.equal((await row(0)) & 0x01, 0, `${layout} ESC holds CAPS SHIFT`);
      assert.equal((await row(7)) & 0x01, 0, `${layout} ESC holds SPACE (BREAK)`);
      assert.equal((await row(3)) & 0x01, 0x01, `${layout} ESC does not send EDIT`);
      await pointer('.zx-keyboard-stage [title="ESC"]', 'pointerup', 62);
      assert.equal((await row(0)) & 0x01, 0x01, `${layout} ESC releases CAPS SHIFT`);
      assert.equal((await row(7)) & 0x01, 0x01, `${layout} ESC releases SPACE`);
    }
    await keyboardModel.selectOption(String(model));
    await keyboardMode.selectOption('standard');
    const standardKey = label => `.zx-keyboard-stage [title="${label}"]`;
    await pointer(standardKey('CAPS SHIFT'), 'pointerdown', 70);
    await pointer(standardKey('SYMBOL SHIFT'), 'pointerdown', 71);
    await pointer(standardKey('A'), 'pointerdown', 72);
    assert.equal((await row(0)) & 0x01, 0, 'standard CAPS SHIFT held');
    assert.equal((await row(7)) & 0x02, 0, 'standard SYMBOL SHIFT held');
    assert.equal((await row(1)) & 0x01, 0, 'standard A held simultaneously');
    await pointer(standardKey('A'), 'pointerup', 72);
    await pointer(standardKey('SYMBOL SHIFT'), 'pointerup', 71);
    await pointer(standardKey('CAPS SHIFT'), 'pointerup', 70);
    assert.equal((await row(0)) & 0x01, 0x01, 'standard CAPS SHIFT released');
    assert.equal((await row(7)) & 0x02, 0x02, 'standard SYMBOL SHIFT released');
    assert.equal((await row(1)) & 0x01, 0x01, 'standard A released');
    await pointer(standardKey('ENTER'), 'pointerdown', 74);
    assert.equal((await row(6)) & 0x01, 0, 'standard ENTER pressed');
    await pointer(standardKey('ENTER'), 'pointerup', 74);
    assert.equal((await row(6)) & 0x01, 0x01, 'standard ENTER released');
    await pointer(standardKey('EDIT'), 'pointerdown', 75);
    assert.equal((await row(0)) & 0x01, 0, 'standard EDIT holds CAPS SHIFT');
    assert.equal((await row(3)) & 0x01, 0, 'standard EDIT holds 1');
    await pointer(standardKey('EDIT'), 'pointerup', 75);
    assert.equal((await row(0)) & 0x01, 0x01, 'standard EDIT releases CAPS SHIFT');
    assert.equal((await row(3)) & 0x01, 0x01, 'standard EDIT releases 1');
    await keyboardModel.selectOption('+3');
    assert.equal(await keyboardMode.inputValue(), 'standard', 'mode remains selected across layouts');
    assert.match(await page.locator('.zx-keyboard-note').textContent(), /no cambia el modelo emulado/);
    await keyboardModel.selectOption(String(model));
    await pointer(standardKey('BREAK'), 'pointerdown', 73);
    assert.equal((await row(0)) & 0x01, 0, 'standard BREAK holds CAPS SHIFT');
    assert.equal((await row(7)) & 0x01, 0, 'standard BREAK holds SPACE');
    await keyboardMode.selectOption('original');
    assert.equal((await row(0)) & 0x01, 0x01, 'switching modes releases CAPS SHIFT');
    assert.equal((await row(7)) & 0x01, 0x01, 'switching modes releases SPACE');
    await page.locator('.zx-keyboard-toggle').click();

    await page.locator('#zx-pause').click();
    const paused = await page.evaluate(() => Module.fuse48ScreenStats.frames);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => Module.fuse48ScreenStats.frames), paused, 'pause');
    await page.locator('#zx-pause').click();
    await page.waitForFunction(frame => Module.fuse48ScreenStats.frames > frame, paused);

    for (const [mode, keys] of Object.entries(modes)) {
      await page.locator('#zx-joystick-type').selectOption(mode);
      for (const direction of ['L', 'R', 'U', 'D', 'UL', 'UR', 'DL', 'DR', 'F']) {
        const target = `[data-joystick-direction="${direction}"]`;
        await pointer(target, 'pointerdown', 41);
        for (const part of direction) {
          const [index, mask] = keys[part];
          assert.equal((await row(index)) & mask, 0, `${mode}/${direction} pressed`);
        }
        await pointer(target, 'pointerup', 41);
        for (const part of direction) {
          const [index, mask] = keys[part];
          assert.equal((await row(index)) & mask, mask, `${mode}/${direction} released`);
        }
      }
      await page.evaluate(() => document.getElementById('canvas').focus());
      for (const [key, direction] of [['ArrowLeft', 'L'], ['ArrowRight', 'R'], ['ArrowUp', 'U'], ['ArrowDown', 'D']]) {
        const [index, mask] = keys[direction];
        await page.keyboard.down(key);
        assert.equal((await row(index)) & mask, 0, `${mode}/${key} pressed`);
        await page.keyboard.up(key);
        assert.equal((await row(index)) & mask, mask, `${mode}/${key} released`);
      }
    }

    await page.locator('#zx-joystick-type').selectOption('CURSOR');
    await pointer('[data-joystick-direction="UL"]', 'pointerdown', 54);
    assert.equal((await row(3)) & 0x10, 0, 'diagonal left pressed');
    assert.equal((await row(4)) & 0x08, 0, 'diagonal up pressed');
    assert.notEqual(await page.locator('[data-joystick-direction="UL"]').evaluate(
      button => getComputedStyle(button).backgroundImage), 'none', 'pressed arrow remains visible');
    await pointer('[data-joystick-direction="UL"]', 'pointercancel', 54);
    assert.equal((await row(3)) & 0x10, 0x10, 'diagonal left released on cancel');
    assert.equal((await row(4)) & 0x08, 0x08, 'diagonal up released on cancel');
    for (const [name, index, mask] of [['JUMP', 0, 2], ['ACT1', 0, 4], ['ACT2', 0, 8], ['FIRE', 4, 1]]) {
      await pointer(`[data-action="${name}"]`, 'pointerdown', 42);
      assert.equal((await row(index)) & mask, 0, `${name} pressed`);
      await pointer(`[data-action="${name}"]`, 'pointerup', 42);
      assert.equal((await row(index)) & mask, mask, `${name} released`);
    }
    await page.locator('[data-action-map="ACT1"]').selectOption('JOY-L');
    await page.locator('[data-action-map="JUMP"]').selectOption('KEY-a');
    await page.evaluate(() => document.getElementById('canvas').focus());
    await pointer('[data-action="ACT1"]', 'pointerdown', 51);
    await pointer('[data-action="FIRE"]', 'pointerdown', 52);
    await pointer('[data-action="JUMP"]', 'pointerdown', 53);
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowUp');
    assert.equal((await row(3)) & 0x10, 0, 'left held');
    assert.equal((await row(4)) & 0x09, 0, 'up and fire held');
    assert.equal((await row(1)) & 0x01, 0, 'mapped action held');
    await page.keyboard.up('ArrowLeft');
    assert.equal((await row(3)) & 0x10, 0, 'shared left remains held');
    await pointer('[data-action="ACT1"]', 'pointerup', 51);
    assert.equal((await row(3)) & 0x10, 0x10, 'shared left released');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal((await row(4)) & 0x09, 0x09, 'blur releases movement and fire');
    assert.equal((await row(1)) & 0x01, 0x01, 'blur releases mapped action');
    await page.keyboard.up('ArrowUp');
    await pointer('[data-action="FIRE"]', 'pointerup', 52);
    await pointer('[data-action="JUMP"]', 'pointerup', 53);
    assert.equal(await page.locator('[data-action-map="JUMP"]').inputValue(), 'KEY-a');
    await page.locator('#zx-reset-actions').click();
    assert.equal(await page.locator('[data-action-map="JUMP"]').inputValue(), 'KEY-z');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator('#mode').selectOption('joystick');
    await page.waitForFunction(() => document.getElementById('play').classList.contains('zx-show-touch-joystick'));
    const mobile = await page.evaluate(() => {
      const pad = document.querySelector('#joystickPanel .pad').getBoundingClientRect();
      const screen = document.querySelector('#play .screen').getBoundingClientRect();
      const actions = document.querySelector('.zx-action-pad').getBoundingClientRect();
      return {
        width: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        pad: pad.width,
        fire: document.querySelector('[data-action="FIRE"]').getBoundingClientRect().width,
        positioned: pad.right <= screen.left && screen.right <= actions.left,
        targets: [...document.querySelectorAll('.pad [data-joystick-direction]')].map(button => {
          const rect = button.getBoundingClientRect();
          return {
            width: rect.width,
            height: rect.height,
            unobstructed: document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button
          };
        })
      };
    });
    assert.equal(mobile.scrollWidth <= mobile.width, true, 'mobile layout must not overflow horizontally');
    assert.equal(mobile.pad > 0 && mobile.fire >= 40, true, 'mobile joystick and action targets are visible');
    assert.equal(mobile.positioned, true, 'mobile joystick and action pad flank the screen');
    assert.equal(mobile.targets.length, 8, 'eight directional targets');
    assert.equal(mobile.targets.every(target =>
      target.width >= 48 && target.height >= 48 && target.unobstructed), true,
    'mobile directional targets are at least 48px and unobstructed');
    await page.locator('.zx-keyboard-toggle').click();
    await keyboardMode.selectOption('standard');
    await page.locator('.zx-keyboard-zoom button[aria-label="Reducir zoom del teclado"]').click();
    const minKeySize = await page.locator('.zx-keyboard-stage .zx-vkey').evaluateAll(buttons =>
      Math.min(...buttons.map(button => {
        const rect = button.getBoundingClientRect();
        return Math.min(rect.width, rect.height);
      })));
    assert.equal(minKeySize >= 44, true, 'standard iPhone touch targets are at least 44px');
    assert.deepEqual(errors, []);
    console.log(`${model}K: Cursor/Sinclair, arrows, actions, simultaneous input and release passed.`);
  } finally {
    await context.close();
  }
}

async function main() {
  const noSandbox = process.env.FUSE_SMOKE_NO_SANDBOX === '1';
  if (noSandbox && (process.env.GITHUB_ACTIONS !== 'true' || new URL(url).hostname !== '127.0.0.1')) {
    throw new Error('Sandbox override is restricted to the isolated GitHub Actions smoke test');
  }
  const browser = await chromium.launch({
    headless: true,
    chromiumSandbox: !noSandbox,
    ...(noSandbox ? {} : { ignoreDefaultArgs: ['--no-sandbox'] }),
    ...(process.env.FUSE_CHROMIUM_PATH ? { executablePath: process.env.FUSE_CHROMIUM_PATH } : {})
  });
  try {
    for (const model of [48, 128]) await exercise(browser, model);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
