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
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  try {
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('.zx-mobile-secondary-panel > summary').waitFor({ state: 'attached' });
    await page.locator('.zx-mobile-basic-keyboard').waitFor({ state: 'attached' });
    const desktopGeometry = {};
    for (const section of ['play', 'code']) {
      await page.locator(`[data-nav="${section}"]`).click();
      desktopGeometry[section] = await page.evaluate(section => {
        const selectors = ['.mast', '.navigation', '.layout', '.right',
          section === 'play' ? '.bezel' : '#zx-program-workspace',
          section === 'play' ? '#crtMode' : '#zx066-tools'];
        return selectors.map(selector => {
          const element = document.querySelector(selector);
          if (!element) return [null];
          const rect = element.getBoundingClientRect();
          return [getComputedStyle(element).display, rect.x, rect.y, rect.width, rect.height];
        });
      }, section);
    }
    for (const [width, height] of [[320, 568], [390, 844], [400, 967], [844, 390], [967, 400], [568, 320]]) {
      await page.setViewportSize({ width, height });
      if (width === 320 && height === 568) {
        const mutationCounts = await page.evaluate(async () => {
          let count = 0;
          const observer = new MutationObserver(records => { count += records.length; });
          observer.observe(document.querySelector('.zx-mobile-secondary-panel'), {
            childList: true, subtree: true
          });
          const unrelated = document.createElement('span');
          document.body.append(unrelated);
          await new Promise(resolve => setTimeout(resolve, 200));
          const settled = count;
          await new Promise(resolve => setTimeout(resolve, 200));
          observer.disconnect();
          unrelated.remove();
          return [settled, count];
        });
        assert.equal(mutationCounts[1], mutationCounts[0],
          'mobile panel relocation settles after unrelated DOM mutations');
      }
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
            documentHeight: document.documentElement.scrollHeight,
            header: box('.zx-mobile-header'),
            reset: box('.zx-mobile-header #reset'),
            nav: box('.navigation'),
            screen: box(section === 'play' ? '.bezel' : '#zx-program-workspace'),
            controls: box(section === 'play' ? '.pad' : '.zx-mobile-basic-keyboard'),
            other: box(section === 'play' ? '.diamond' : '#zx066-tools')
          };
        }, section);
        assert.equal(layout.overflow, false, `${width}x${height} ${section}: horizontal overflow`);
        for (const name of ['header', 'reset', 'nav', 'screen', 'controls', 'other']) {
          const rect = layout[name];
          assert.ok(rect.visible && rect.width > 0 && rect.height > 0, `${width}x${height} ${section}: ${name} visible`);
          assert.ok(rect.x >= -1 && rect.right <= width + 1, `${width}x${height} ${section}: ${name} fits width`);
          assert.ok(rect.y >= -1 &&
            rect.bottom <= Math.max(height + 1, layout.documentHeight),
          `${width}x${height} ${section}: ${name} is not clipped vertically`);
        }
        assert.ok(layout.reset.y >= layout.header.y - 1 &&
          layout.reset.bottom <= layout.header.bottom + 1 &&
          layout.reset.bottom <= layout.screen.y + 1,
        `${width}x${height} ${section}: RESET stays within its header and clear of content`);
        if (section === 'code') {
          if (width > height) {
            assert.ok(layout.other.bottom <= layout.controls.y + 1 &&
              Math.abs(layout.other.x - layout.controls.x) <= 1,
            `${width}x${height}: BASIC toolbar is directly above the keyboard`);
            assert.ok(layout.screen.x - layout.nav.right >= 12 &&
              layout.screen.y <= layout.other.y + 1,
            `${width}x${height}: editor is separated from navigation and aligned with the toolbar`);
            const programFits = await page.evaluate(() => {
              const shell = document.querySelector('.shell').getBoundingClientRect();
              const editor = document.querySelector('#zx-program-workspace').getBoundingClientRect();
              const keyboard = document.querySelector('.zx-mobile-basic-keyboard').getBoundingClientRect();
              const buttons = [...document.querySelectorAll('#zx066-tools button')];
              return {
                editorBottom: editor.bottom, keyboardBottom: keyboard.bottom,
                shellBottom: shell.bottom,
                buttons: buttons.length,
                labelsFit: buttons.every(button => button.scrollWidth <= button.clientWidth + 1)
              };
            });
            assert.ok(programFits.editorBottom <= programFits.shellBottom - 1 &&
              programFits.keyboardBottom <= programFits.shellBottom - 1,
            `${width}x${height}: editor and keyboard fit inside the shell`);
            assert.equal(programFits.buttons, 7, `${width}x${height}: all BASIC tools remain available`);
            assert.ok(programFits.labelsFit, `${width}x${height}: BASIC tool labels fit`);
            if (width === 568 && height === 320) {
              const menu = page.locator('.zx-mobile-basic-tools-menu');
              assert.equal(await menu.count(), 1);
              for (const action of ['save', 'load', 'run']) {
                assert.ok(await page.locator(`#zx066-tools [data-zx066="${action}"]`).isVisible());
              }
              assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
                '568x320: compact BASIC layout does not scroll the page');
              const bandFits = await page.locator('#zx066-band').evaluate(band => {
                const text = document.createRange();
                text.selectNodeContents(band);
                const stripeWidth = parseFloat(getComputedStyle(band, '::after').width);
                return text.getBoundingClientRect().right <= band.getBoundingClientRect().right - stripeWidth;
              });
              assert.ok(bandFits, '568x320: BASIC label does not overlap the Spectrum stripe');
              await menu.locator('summary').click();
              for (const action of ['export', 'escape', 'back', 'crt']) {
                assert.ok(await menu.locator(`[data-zx066="${action}"]`).isVisible(),
                  `568x320: ${action} is accessible in the tools menu`);
              }
              await page.keyboard.press('Escape');
              assert.equal(await menu.getAttribute('open'), null);
            }
          } else {
            assert.ok(layout.other.y >= layout.nav.bottom,
              `${width}x${height}: portrait toolbar follows navigation`);
          }
        }
        if (section === 'play') {
          const playMetrics = await page.evaluate(() => {
            const screen = document.querySelector('.screen').getBoundingClientRect();
            const start = document.getElementById('startEmulator').getBoundingClientRect();
            const rect = element => {
              const { x, y, right, bottom, width, height } = element.getBoundingClientRect();
              return { x, y, right, bottom, width, height };
            };
            const directionButtons = ['ARRIBA', 'IZQUIERDA', 'DERECHA', 'ABAJO']
              .map(key => document.querySelector(`.mobile-controls .pad button[data-key="${key}"]`))
              .filter(Boolean);
            const directions = directionButtons.map(rect);
            const actions = [...document.querySelectorAll('.mobile-controls .diamond button')].map(rect);
            const actionStyles = [...document.querySelectorAll('.mobile-controls .diamond button')].map(button => ({
              name: button.className,
              background: getComputedStyle(button).backgroundImage,
              borderRadius: getComputedStyle(button).borderRadius
            }));
            const dpadVisual = document.querySelector('.mobile-controls .pad .zx-mobile-dpad-visual');
            const bezel = rect(document.querySelector('.bezel'));
            const numbers = rect(document.querySelector('.numbers'));
            return {
              promptFits: start.top >= screen.top && start.bottom <= screen.bottom,
              crtRatio: document.querySelector('.crt').getBoundingClientRect().width /
                document.querySelector('.crt').getBoundingClientRect().height,
              directions,
              actions,
              bezel,
              numbers,
              actionStyles,
              dpadShape: dpadVisual &&
                dpadVisual.querySelectorAll('path.zx-dpad-body').length === 1 &&
                dpadVisual.querySelectorAll('path.zx-dpad-arrow').length === 4 &&
                getComputedStyle(dpadVisual).display !== 'none' &&
                getComputedStyle(dpadVisual).pointerEvents === 'none',
              directionTouchAction: directionButtons.length === 4 &&
                directionButtons.every(button => getComputedStyle(button).touchAction === 'none'),
              arrowTargets: directionButtons.map((button, index) => {
                const direction = ['up', 'left', 'right', 'down'][index];
                const arrow = dpadVisual.querySelector(`.zx-dpad-arrow[data-direction="${direction}"]`);
                const rect = arrow.getBoundingClientRect();
                return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button;
              }),
              directionLabels: directionButtons.map(button => button.getAttribute('aria-label')),
              navLabels: [...document.querySelectorAll('.navigation .nav-btn')]
                .filter(button => getComputedStyle(button).display !== 'none')
                .map(button => button.getAttribute('aria-label'))
            };
          });
          assert.ok(playMetrics.promptFits, `${width}x${height}: ROM startup controls fit the CRT`);
          assert.ok(Math.abs(playMetrics.crtRatio - 4 / 3) < 0.02,
            `${width}x${height}: CRT retains 4:3 aspect ratio`);
          if (width > height) {
            assert.ok(playMetrics.numbers.y >= playMetrics.bezel.bottom - 1,
              `${width}x${height}: 0-5 keys sit beneath the CRT`);
            assert.ok(Math.abs(
              playMetrics.numbers.x + playMetrics.numbers.width / 2 -
                playMetrics.bezel.x - playMetrics.bezel.width / 2
            ) < 8, `${width}x${height}: 0-5 keys are centered under the CRT`);
          }
          assert.ok(playMetrics.dpadShape, `${width}x${height}: one continuous D-pad body is rendered`);
          assert.ok(playMetrics.directionTouchAction,
            `${width}x${height}: separate directions retain touch-only hit areas`);
          assert.equal(playMetrics.actionStyles.length, 4,
            `${width}x${height}: arcade action diamond retains four buttons`);
          assert.ok(playMetrics.actionStyles.every(style =>
            style.background.includes('linear-gradient') && style.borderRadius === '50%'),
          `${width}x${height}: action buttons use raised circular arcade styling`);
          assert.ok(playMetrics.arrowTargets.every(Boolean),
            `${width}x${height}: each arrow is aligned with its directional touch region`);
          if (width > height) {
            assert.ok(layout.controls.x > layout.nav.right && layout.controls.right < layout.screen.x,
              `${width}x${height}: D-pad is separated from navigation and CRT`);
            if (width === 967 && height === 400) {
              assert.ok(layout.controls.x - layout.nav.right >= 40 &&
                layout.controls.x - layout.nav.right <= 50,
              `${width}x${height}: D-pad is positioned farther from navigation`);
              assert.ok(Math.abs(layout.controls.width - 183.9) < 1,
                `${width}x${height}: D-pad retains its original size`);
            }
            const numberRowMidpoint = await page.evaluate(() => {
              const bezel = document.querySelector('.bezel').getBoundingClientRect();
              const numbers = document.querySelector('.numbers').getBoundingClientRect();
              const shell = document.querySelector('.shell');
              const shellRect = shell.getBoundingClientRect();
              const shellStyle = getComputedStyle(shell);
              const bottom = shellRect.bottom -
                parseFloat(shellStyle.paddingBottom || '0') -
                parseFloat(shellStyle.borderBottomWidth || '0');
              const center = numbers.top + numbers.height / 2;
              const desired = bezel.bottom + (bottom - bezel.bottom) / 2;
              return { center, desired };
            });
            assert.ok(Math.abs(numberRowMidpoint.center - numberRowMidpoint.desired) <= 2,
              `${width}x${height}: 0-5 row is centered in the CRT-to-shell gap`);
          }
          assert.deepEqual(playMetrics.directionLabels, ['Arriba', 'Izquierda', 'Derecha', 'Abajo']);
          assert.deepEqual(playMetrics.navLabels.slice(0, 3), ['JUGAR', 'PROGRAMAR', 'BIBLIOTECA']);
          const constrainedLandscape = width > height && height < 350;
          const minDirection = constrainedLandscape ? 28 : width >= 800 ? 48 : 40;
          assert.ok(playMetrics.directions.every(button =>
            button.width >= minDirection && button.height >= minDirection),
          `${width}x${height}: directions meet touch-target size`);
          const minAction = constrainedLandscape ? 44 : width >= 800 ? 52 : 44;
          assert.ok(playMetrics.actions.every(button =>
            button.width >= minAction && button.height >= minAction),
          `${width}x${height}: action targets meet touch size`);
          for (let first = 0; first < playMetrics.directions.length; first++) {
            for (let second = first + 1; second < playMetrics.directions.length; second++) {
              const a = playMetrics.directions[first], b = playMetrics.directions[second];
              assert.ok(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y,
                `${width}x${height}: directional hit areas do not overlap`);
            }
          }
        }
        if (width > height) {
          assert.ok(layout.nav.right <= layout.screen.x + 1, `${width}x${height} ${section}: navigation at left`);
          assert.ok(layout.screen.right <= (section === 'play' ? layout.other.x : layout.controls.x) + 1,
            `${width}x${height} ${section}: right controls do not overlap display`);
        } else {
          assert.ok(layout.nav.y < (section === 'play' ? layout.controls.y : layout.screen.y),
            `${width}x${height} ${section}: navigation precedes controls`);
        }
        if (process.env.SCREENSHOT_DIR &&
            ((width === 390 && height === 844) || (width === 844 && height === 390) ||
             (width === 400 && height === 967) || (width === 967 && height === 400))) {
          if (section === 'code') {
            await page.locator('#zx-basic-code').fill('10 PRINT "HOLA"\n20 GO TO 10');
          }
          await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR,
            `${section === 'play' ? 'jugar' : 'programar'}-${width}x${height}.png`) });
        }
      }
    }

    for (const [width, height] of [[390, 844], [400, 967], [844, 390], [967, 400]]) {
      await page.setViewportSize({ width, height });
      await page.locator('[data-nav="play"]').click();
      await page.locator('.zx-mobile-secondary-panel > summary').click();
      const panelMetrics = await page.locator('.zx-mobile-secondary-panel').evaluate(panel => {
        const rect = element => {
          const r = element.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom,
            width: r.width, height: r.height };
        };
        const cards = ['#load', '#full', '.zx049-speed', '#crtMode'].map(selector => {
          const button = panel.querySelector(selector);
          const caption = button.querySelector('.zx050-caption, .zx049-label');
          return {
            ...rect(button),
            captionWidth: caption.getBoundingClientRect().width,
            captionScrollWidth: caption.scrollWidth,
            captionHeight: caption.getBoundingClientRect().height,
            captionLineHeight: parseFloat(getComputedStyle(caption).lineHeight)
          };
        });
        return {
          panel: rect(panel),
          scrollWidth: panel.scrollWidth,
          clientWidth: panel.clientWidth,
          cards,
          quick: rect(panel.querySelector('.zx-mobile-quick-section')),
          files: rect(panel.querySelector('.zx-mobile-files-section'))
        };
      });
      assert.ok(panelMetrics.panel.left >= 0 && panelMetrics.panel.top >= 0 &&
        panelMetrics.panel.right <= width && panelMetrics.panel.bottom <= height &&
        panelMetrics.scrollWidth <= panelMetrics.clientWidth + 1,
      `${width}x${height}: MORE panel fits without horizontal clipping`);
      for (const card of panelMetrics.cards) {
        assert.ok(card.width >= 44 && card.height >= 44 &&
          Math.abs(card.width - panelMetrics.cards[0].width) < 1 &&
          Math.abs(card.height - panelMetrics.cards[0].height) < 1,
        `${width}x${height}: quick-action cards have equal touch-friendly sizes`);
        assert.ok(card.captionScrollWidth <= card.captionWidth + 1 &&
          card.captionHeight <= card.captionLineHeight + 1,
        `${width}x${height}: quick-action labels fit on one line`);
      }
      if (width > height) {
        assert.ok(panelMetrics.quick.right <= panelMetrics.files.left &&
          Math.abs(panelMetrics.quick.top - panelMetrics.files.top) < 1,
        `${width}x${height}: MORE sections use two columns`);
      }
      for (const selector of ['#game', '#zx-zip-file', '#zx-zip-selection', '#tapeMode',
        '.zx-mobile-more-nav [data-nav="help"]', '.zx-action-shelf button']) {
        await page.locator(selector).first().scrollIntoViewIfNeeded();
        assert.ok(await page.locator(selector).first().isVisible(),
          `${width}x${height}: ${selector} remains accessible`);
      }
      const sticky = await page.locator('.zx-mobile-secondary-panel').evaluate(panel => {
        const summary = panel.querySelector('summary').getBoundingClientRect();
        const bounds = panel.getBoundingClientRect();
        return { top: summary.top, panelTop: bounds.top, bottom: summary.bottom };
      });
      assert.ok(Math.abs(sticky.top - sticky.panelTop) <= 2 && sticky.bottom <= height,
        `${width}x${height}: MORE close control remains visible while scrolling`);
      if (process.env.SCREENSHOT_DIR) {
        await page.locator('.zx-mobile-secondary-panel').evaluate(panel => { panel.scrollTop = 0; });
        await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, `more-${width}x${height}.png`) });
      }
      await page.locator('.zx-mobile-secondary-panel > summary').click();
      assert.equal(await page.locator('.zx-mobile-secondary-panel').getAttribute('open'), null);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-nav="code"]').click();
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
    await page.locator('.zx-mobile-secondary-panel > summary').click();
    assert.equal(await page.locator('.zx-mobile-secondary-panel .zx-mobile-summary-title').innerText(), 'MÁS CONTROLES');
    assert.ok(await page.locator('.zx-mobile-control-section').count() >= 4,
      'MORE panel uses named control-center sections');
    await page.locator('.zx-mobile-secondary-panel[open] .zx-action-shelf button').first().waitFor();
    assert.ok(await page.locator('.zx-mobile-secondary-panel[open] button').count() >= 4);
    assert.ok(await page.locator('.zx-mobile-secondary-panel[open] #tapeMode').isVisible());
    assert.ok(await page.locator('.zx-mobile-secondary-panel[open] .zx-action-shelf button').count() >= 4);
    assert.ok(await page.locator('.zx-mobile-more-nav [data-nav]').count() >= 4);
    const speed = page.locator('.zx-mobile-secondary-panel .zx049-speed');
    const tapeBefore = await page.locator('#tapeMode').inputValue();
    await speed.click();
    assert.notEqual(await page.locator('#tapeMode').inputValue(), tapeBefore,
      'quick tape-speed button operates the existing selector');
    await speed.click();
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('.zx-mobile-secondary-panel #load').click();
    assert.equal(await (await chooserPromise).element().getAttribute('id'), 'game',
      'quick load opens the existing native game picker');
    const crtBefore = await page.locator('#crt').getAttribute('class');
    await page.locator('.zx-mobile-secondary-panel #crtMode').click();
    assert.notEqual(await page.locator('#crt').getAttribute('class'), crtBefore,
      'CRT quick action retains its handler');
    const panelFits = await page.locator('.zx-mobile-secondary-panel[open]').evaluate(panel => {
      const rect = panel.getBoundingClientRect();
      return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
    });
    assert.ok(panelFits, 'expanded secondary controls remain inside the viewport');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.zx-mobile-secondary-panel').getAttribute('open'), null,
      'Escape closes the disclosure panel');
    await page.locator('[data-nav="code"]').click();
    await page.locator('.zx-mobile-secondary-panel > summary').click();
    assert.ok(await page.locator('.zx-mobile-secondary-panel[open] #crtMode').isVisible(),
      'secondary CRT controls remain accessible while editing');
    await page.keyboard.press('Escape');
    await page.locator('[data-nav="play"]').click();

    const reset = page.locator('.zx-mobile-header #reset');
    assert.equal(await reset.count(), 1, 'existing reset action remains in the mobile header');
    if (await reset.isEnabled()) {
      const resetDialog = page.waitForEvent('dialog');
      const resetClick = reset.click();
      const dialog = await resetDialog;
      assert.equal(dialog.type(), 'confirm');
      await dialog.dismiss();
      await resetClick;
    }

    const engineReady = await page.waitForFunction(() =>
      typeof window.Module?._fuse_browser_key_press === 'function', null, { timeout: 3000 })
      .then(() => true, () => false);
    if (engineReady) {
      const rom = Buffer.alloc(16384);
      rom.set([0x18, 0xfe]);
      await page.locator('#rom').setInputFiles({
        name: 'synthetic.rom', mimeType: 'application/octet-stream', buffer: rom
      });
      await page.locator('#startEmulator').click();
      await page.waitForFunction(() =>
        document.getElementById('screenPrompt').classList.contains('hidden'));
      await page.evaluate(() => {
        window.__zxKeyEvents = [];
        for (const [method, kind] of [
          ['_fuse_browser_key_press', 'down'], ['_fuse_browser_key_release', 'up']
        ]) {
          const original = Module[method];
          Module[method] = code => {
            window.__zxKeyEvents.push([kind, code]);
            return original(code);
          };
        }
      });
      await page.evaluate(() => {
        for (const [selector, pointerId] of [
          ['.mobile-controls .pad button[data-key="ARRIBA"]', 11],
          ['.mobile-controls .diamond .jump[data-key]', 12]
        ]) {
          document.querySelector(selector).dispatchEvent(new PointerEvent('pointerdown', {
            bubbles: true, pointerId, pointerType: 'touch'
          }));
        }
      });
      const simultaneousKeys = await page.evaluate(() => window.__zxKeyEvents.slice());
      await page.evaluate(() => document.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 11, pointerType: 'touch' })));
      const releasedDirection = await page.evaluate(() => window.__zxKeyEvents.slice());
      await page.evaluate(() => document.dispatchEvent(
        new PointerEvent('pointercancel', { bubbles: true, pointerId: 12, pointerType: 'touch' })));
      const releasedAction = await page.evaluate(() => window.__zxKeyEvents.slice());
      assert.ok(simultaneousKeys.some(([kind]) => kind === 'down'));
      assert.ok(releasedDirection.some(([kind]) => kind === 'up'));
      assert.ok(releasedAction.filter(([kind]) => kind === 'up').length >
        releasedDirection.filter(([kind]) => kind === 'up').length);
    } else {
      console.log('Fuse input-matrix test skipped: local preview runtime is unavailable.');
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await page.locator('.zx-mobile-header').isVisible(), false);
    assert.equal(await page.locator('.zx-mobile-basic-keyboard').isVisible(), false);
    assert.equal(await page.locator('.zx-mobile-dpad-visual').isVisible(), false);
    assert.equal(await page.locator('.navigation').evaluate(e => getComputedStyle(e).flexDirection), 'column');
    for (const section of ['play', 'code']) {
      await page.locator(`[data-nav="${section}"]`).click();
      const currentGeometry = await page.evaluate(section => {
        const selectors = ['.mast', '.navigation', '.layout', '.right',
          section === 'play' ? '.bezel' : '#zx-program-workspace',
          section === 'play' ? '#crtMode' : '#zx066-tools'];
        return selectors.map(selector => {
          const element = document.querySelector(selector);
          if (!element) return [null];
          const rect = element.getBoundingClientRect();
          return [getComputedStyle(element).display, rect.x, rect.y, rect.width, rect.height];
        });
      }, section);
      assert.deepEqual(currentGeometry, desktopGeometry[section],
        `desktop ${section} layout is restored after mobile breakpoints`);
    }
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
    const integrationErrors = errors.filter(error =>
      error.includes('original-shell-integration.js') || error.includes('mobile-responsive.css'));
    assert.deepEqual(integrationErrors, []);
    if (errors.length) console.log(`Pre-existing application page errors: ${errors.join(' | ')}`);
    console.log('Mobile layout, navigation, disclosure, BASIC editing and desktop guard passed.');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
