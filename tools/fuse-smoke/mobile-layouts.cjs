'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const url = process.env.FUSE_SMOKE_URL;
if (!url) throw new Error('FUSE_SMOKE_URL is required');

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  try {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.Module?._fuse_browser_keyboard_row === 'function');

    for (const [width, height] of [[320, 568], [390, 844], [400, 967], [844, 390], [967, 400], [568, 320]]) {
      await page.setViewportSize({ width, height });
      for (const section of ['play', 'code']) {
        await page.locator(`[data-nav="${section}"]`).click();
        const layout = await page.evaluate(section => {
          const box = selector => {
            const element = document.querySelector(selector);
            const rect = element.getBoundingClientRect();
            return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
              width: rect.width, height: rect.height, visible: getComputedStyle(element).display !== 'none' };
          };
          return {
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            nav: box('.navigation'),
            screen: box(section === 'play' ? '.bezel' : '#zx-program-workspace'),
            controls: box(section === 'play' ? '.pad' : '.zx-mobile-basic-keyboard'),
            other: box(section === 'play' ? '.diamond' : '#zx066-tools')
          };
        }, section);
        assert.equal(layout.overflow, false, `${width}x${height} ${section}: horizontal overflow`);
        for (const name of ['nav', 'screen', 'controls', 'other']) {
          const rect = layout[name];
          assert.ok(rect.visible && rect.width > 0 && rect.height > 0, `${width}x${height} ${section}: ${name} visible`);
          assert.ok(rect.x >= -1 && rect.right <= width + 1, `${width}x${height} ${section}: ${name} fits width`);
          assert.ok(rect.y >= -1 && rect.bottom <= height + 1, `${width}x${height} ${section}: ${name} fits height`);
        }
        if (section === 'play') {
          const promptFits = await page.evaluate(() => {
            const screen = document.querySelector('.screen').getBoundingClientRect();
            const start = document.getElementById('startEmulator').getBoundingClientRect();
            return start.top >= screen.top && start.bottom <= screen.bottom;
          });
          assert.ok(promptFits, `${width}x${height}: ROM startup controls fit the CRT`);
        }
        if (width > height) {
          assert.ok(layout.nav.right <= layout.screen.x + 1, `${width}x${height} ${section}: navigation at left`);
          assert.ok(layout.screen.right <= (section === 'play' ? layout.other.x : layout.controls.x) + 1,
            `${width}x${height} ${section}: right controls do not overlap display`);
        } else {
          assert.ok(layout.nav.y < (section === 'play' ? layout.controls.y : layout.screen.y),
            `${width}x${height} ${section}: navigation precedes controls`);
        }
        if (process.env.SCREENSHOT_DIR && ([390, 844, 400, 967].includes(width))) {
          if (section === 'code') {
            await page.locator('#zx-basic-code').fill('10 PRINT "HOLA"\n20 GO TO 10');
          }
          await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR,
            `${section === 'play' ? 'jugar' : 'programar'}-${width}x${height}.png`) });
        }
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#zx-basic-code').fill('10 PRINT "HELLO"');
    await page.locator('#zx-basic-code').evaluate(editor => editor.setSelectionRange(10, 15));
    await page.locator('[data-basic-key="H"]').click();
    assert.equal(await page.locator('#zx-basic-code').inputValue(), '10 PRINT "H"');
    await page.locator('[data-basic-key="SYMBOL SHIFT"]').click();
    await page.locator('[data-basic-key="P"]').click();
    assert.equal(await page.locator('#zx-basic-code').inputValue(), '10 PRINT "H""');
    await page.locator('[data-basic-key="DELETE"]').click();
    assert.equal(await page.locator('#zx-basic-code').inputValue(), '10 PRINT "H"');
    const selection = await page.locator('#zx-basic-code').evaluate(editor => ({
      selectable: getComputedStyle(editor).userSelect,
      touchAction: getComputedStyle(editor).touchAction,
      readOnly: editor.readOnly
    }));
    assert.deepEqual(selection, { selectable: 'text', touchAction: 'auto', readOnly: false });

    await page.locator('#zx-basic-code').fill('COPY HERE');
    await page.locator('#zx-basic-code').focus();
    await page.locator('#zx-basic-code').evaluate(editor => editor.setSelectionRange(0, 4));
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+x');
    assert.equal(await page.locator('#zx-basic-code').inputValue(), ' HERE');
    await page.keyboard.press('Control+v');
    assert.equal(await page.locator('#zx-basic-code').inputValue(), 'COPY HERE');

    await page.locator('[data-nav="library"]').click();
    assert.equal(await page.locator('#library').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await page.locator('[data-nav="play"]').click();
    await page.locator('.zx-mobile-header select').selectOption({ index: 3 });
    assert.equal(await page.locator('#model').evaluate(select => select.selectedIndex), 3);
    await page.locator('.zx-mobile-header select').selectOption({ index: 2 });
    assert.equal(await page.locator('#model').evaluate(select => select.selectedIndex), 2);
    const resetDialog = page.waitForEvent('dialog');
    const resetClick = page.locator('.zx-mobile-header button').click();
    const dialog = await resetDialog;
    assert.equal(dialog.type(), 'confirm');
    await dialog.dismiss();
    await resetClick;
    const crtBefore = await page.locator('#crtMode').innerText();
    await page.locator('#crtMode').click();
    assert.notEqual(await page.locator('#crtMode').innerText(), crtBefore);
    const rom = Buffer.alloc(16384);
    rom.set([0x18, 0xfe]);
    await page.locator('#rom').setInputFiles({
      name: 'synthetic.rom', mimeType: 'application/octet-stream', buffer: rom
    });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => document.getElementById('screenPrompt').classList.contains('hidden'));
    await page.evaluate(() => { Element.prototype.setPointerCapture = function () {}; });
    const before = await page.evaluate(() => Module._fuse_browser_keyboard_row(3));
    await page.evaluate(() => {
      for (const [key, id] of [['1', 11], ['2', 12]]) {
        document.querySelector(`.numbers [data-key="${key}"]`).dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, pointerId: id, pointerType: 'touch' }));
      }
    });
    const both = await page.evaluate(() => Module._fuse_browser_keyboard_row(3));
    await page.evaluate(() => document.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, pointerId: 11, pointerType: 'touch' })));
    const one = await page.evaluate(() => Module._fuse_browser_keyboard_row(3));
    await page.evaluate(() => document.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerId: 12, pointerType: 'touch' })));
    const released = await page.evaluate(() => Module._fuse_browser_keyboard_row(3));
    assert.notEqual(both, before, 'simultaneous touches press keys');
    assert.notEqual(one, both, 'releasing one touch changes the matrix');
    assert.notEqual(one, before, 'the other touch remains pressed');
    assert.equal(released, before, 'pointer cancellation releases the remaining key');

    await page.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await page.locator('.zx-mobile-header').isVisible(), false);
    assert.equal(await page.locator('.zx-mobile-basic-keyboard').isVisible(), false);
    assert.equal(await page.locator('.navigation').evaluate(e => getComputedStyle(e).flexDirection), 'column');
    if (process.env.BASELINE_URL) {
      const desktop = await browser.newContext({
        viewport: { width: 1440, height: 900 }, serviceWorkers: 'block'
      });
      const baseline = await desktop.newPage();
      const current = await desktop.newPage();
      await Promise.all([
        baseline.goto(process.env.BASELINE_URL, { waitUntil: 'load' }),
        current.goto(url, { waitUntil: 'load' })
      ]);
      for (const section of ['play', 'code']) {
        await baseline.locator(`[data-nav="${section}"]`).click();
        await current.locator(`[data-nav="${section}"]`).click();
        const measure = page => page.evaluate(section => {
          const selectors = ['.mast', '.navigation', '.layout', '.right',
            section === 'play' ? '.bezel' : '#zx-program-workspace',
            section === 'play' ? '#crtMode' : '#zx066-tools'];
          return selectors.map(selector => {
            const element = document.querySelector(selector);
            const rect = element.getBoundingClientRect();
            return [getComputedStyle(element).display, rect.x, rect.y, rect.width, rect.height];
          });
        }, section);
        assert.deepEqual(await measure(current), await measure(baseline), `desktop ${section} matches M1 geometry`);
      }
      await desktop.close();
    }
    assert.deepEqual(errors, []);
    console.log('Mobile layouts, BASIC editing, multitouch and desktop guard passed.');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
