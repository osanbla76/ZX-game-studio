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
  try {
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390], [568, 320]]) {
      const context = await browser.newContext({
        viewport: { width, height }, hasTouch: true, serviceWorkers: 'block'
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(url, { waitUntil: 'load' });
        const geometry = async section => {
          await page.locator(`[data-nav="${section}"]`).click();
          return page.evaluate(section => {
            const selectors = ['.navigation', '.layout', section === 'play' ? '.bezel' : '#zx-program-workspace',
              section === 'play' ? '.pad' : '.zx-mobile-basic-keyboard'];
            return selectors.map(selector => {
              const element = document.querySelector(selector);
              const rect = element.getBoundingClientRect();
              return [getComputedStyle(element).display, rect.x, rect.y, rect.width, rect.height];
            });
          }, section);
        };
        const before = {};
        for (const section of ['play', 'code']) before[section] = await geometry(section);
        const root = page.locator('#zx-t19');
        const openSchematics = async () => {
          if (width < 1000) await page.locator('.zx-mobile-secondary-panel > summary').click();
          await page.locator('[data-nav="schematics"]').click();
        };
        await geometry('play');
        await openSchematics();
        assert.ok(await root.isVisible(), `${width}x${height}: schematics opens from play`);
        await geometry('code');
        await openSchematics();
        await root.locator('.t19-topic').first().waitFor();
        assert.ok(await root.isVisible(), `${width}x${height}: schematics visible`);
        assert.equal(await page.locator('.zx-mobile-secondary-panel').getAttribute('open'), null);
        assert.equal(await page.locator('[data-nav="schematics"]').getAttribute('aria-current'), 'page');
        assert.equal(await page.locator('#zx-t19-heading').evaluate(node => document.activeElement === node), true);
        assert.match(await page.locator('#zx-t19-heading').innerText(), /ESQUEMÁTICOS/);
        assert.equal(await page.locator('.numbers').isVisible(), false);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        const bounds = await root.evaluate(element => {
          const rect = element.getBoundingClientRect();
          return { width: rect.width, viewport: innerWidth };
        });
        assert.ok(bounds.width >= bounds.viewport * (width < height ? 0.9 : 0.7),
          `${width}x${height}: schematics uses the available shell width`);
        assert.equal(await root.locator('.t19-topic').count(), 8);

        for (const topic of ['architecture', 'memory', 'video', 'audio', 'electronics', 'peripherals', 'schemes', 'compare']) {
          await root.locator(`[data-topic="${topic}"]`).click();
          assert.equal(await root.locator(`[data-topic="${topic}"]`).getAttribute('aria-current'), 'page');
          assert.ok((await root.locator('[data-t19="title"]').innerText()).length > 0);
        }
        await root.locator('[data-topic="architecture"]').click();
        await root.locator('.t19-block').first().click();
        assert.equal(await root.locator('.t19-block').first().getAttribute('aria-pressed'), 'true');
        assert.match(await root.locator('.t19-note').innerText(), /Ejecuta instrucciones/);
        await root.locator('[data-topic="memory"]').click();
        for (const model of ['48K', '128K', '+2A', '+3']) {
          await root.locator('[data-t19="model"]').selectOption(model);
          assert.equal(await root.locator('[data-t19="model-tag"]').innerText(), model);
          assert.equal(await root.locator('.t19-memory button').count(), 4);
          await root.locator('.t19-memory button').last().click();
          assert.match(await root.locator('.t19-note').innerText(), /C000–FFFF/);
          for (const topic of ['architecture', 'video', 'audio', 'electronics', 'peripherals', 'schemes', 'compare']) {
            await root.locator(`[data-topic="${topic}"]`).click();
            assert.equal(await root.locator('[data-t19="model-tag"]').innerText(), model);
            assert.ok(await root.locator('.t19-interactive').innerText());
          }
          await root.locator('[data-topic="memory"]').click();
        }
        await root.locator('[data-t19="search"]').fill('Kempston');
        assert.equal(await root.locator('[data-topic="peripherals"]').isVisible(), true);
        await root.locator('[data-t19="search"]').fill('sin coincidencia xyz');
        assert.match(await root.locator('[data-t19="status"]').innerText(), /Sin coincidencias/);
        await root.locator('[data-t19="reset"]').click();
        assert.equal(await root.locator('[data-t19="model"]').inputValue(), '48K');
        assert.equal(await root.locator('.t19-topic:visible').count(), 8);
        await root.locator('.t19-references summary').click();
        assert.ok(await root.locator('.t19-reference a[target="_blank"][rel="noopener noreferrer"]').count() > 0);
        await root.locator('[data-topic="schemes"]').click();
        assert.ok(await root.locator('.t19-card a[target="_blank"][rel="noopener noreferrer"]').count() > 0);
        if (process.env.SCREENSHOT_DIR) {
          await root.locator('[data-topic="architecture"]').click();
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, `schematics-${width}x${height}.png`), fullPage: true });
        }
        for (const section of ['play', 'code']) {
          assert.deepEqual(await geometry(section), before[section], `${width}x${height}: ${section} geometry preserved`);
        }
        await page.goBack();
        assert.ok(await root.isVisible(), `${width}x${height}: history returns to schematics`);
        await page.goForward();
        assert.equal(await root.isVisible(), false, `${width}x${height}: history leaves schematics`);
        assert.deepEqual(errors, [], `${width}x${height}: no JavaScript errors`);
        console.log(`PASS ${width}x${height}: navigation, categories, models, diagrams, search, references and regression`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
