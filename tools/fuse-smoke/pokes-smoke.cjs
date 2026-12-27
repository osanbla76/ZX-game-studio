'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const pokes = require('../preview-netlify/pokes.js');

const baseUrl = process.env.FUSE_SMOKE_URL;
if (!baseUrl) throw new Error('FUSE_SMOKE_URL is required');

function assertThrows(action, pattern) {
  assert.throws(action, pattern);
}

function readMemory(page, address) {
  return page.evaluate(address => {
    ZXMemory.pause();
    try { return ZXMemory.read(address); }
    finally { ZXMemory.resume(); }
  }, address);
}

async function refreshLibrary(page, card) {
  await page.locator('#zx-games-search').fill('missing-game');
  await page.getByText('No hay juegos que coincidan con los filtros.', { exact: true }).waitFor();
  await page.locator('#zx-games-search').fill('');
  await card.waitFor();
  await card.locator('.zx-game-cheats').evaluate(details => { details.open = true; });
}

async function waitForCheatEntry(card, index) {
  await card.locator('.zx-cheat-item').nth(index).waitFor({ state: 'attached' });
}

async function main() {
  const parsed = pokes.parse([
    'NInfinite lives',
    'M36864,42,17',
    'M36865,256',
    'Z',
    'NSecond trainer',
    'M36866,255',
    'Z',
    'Y'
  ].join('\r\n'));
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0].pokes, [
    { address: 36864, value: 42, original: 17 },
    { address: 36865, value: 256, original: null }
  ]);
  assert.equal(pokes.validateManual({
    address: '0x9000', value: '255', original: '', model: '48'
  }).address, 36864);
  for (const invalid of [
    'M36864,2',
    'NEmpty\nZ',
    'NName\nM65536,2',
    'NName\nM3,257',
    'NName\nM3,2,256',
    'NName\nM3,2,0,1',
    'NName\nXunsafe',
    'M3,2',
    'NName\nM3,-1',
    'Y\nNignored',
    'NUnterminated\nM3,2',
    'NUnterminated\nM3,2\nY',
    'NUnterminated\nM3,2\nNSecond\nM4,1\nY'
  ]) assertThrows(() => pokes.parse(invalid));
  assertThrows(() => pokes.validateManual({ address: '65536', value: '0', model: '48' }));
  assertThrows(() => pokes.validateManual({ address: '12', value: '256', model: '48' }));
  assertThrows(() => pokes.validateManual({ address: '12', value: '1', model: 'unknown' }));

  let model = '48';
  let generation = 1;
  let paused = false;
  const fakeRam = new Map([[0x9000, 7]]);
  const banks = new Map([[0x9000, 5]]);
  const memory = {
    get model() { return model; },
    get generation() { return generation; },
    get paused() { return paused; },
    pause() { paused = true; },
    resume() { paused = false; },
    mappedRamBank(address) { return banks.get(address) ?? null; },
    read(address) { assert.ok(paused); return fakeRam.get(address) ?? 0; },
    write(address, value) { assert.ok(paused); if (!fakeRam.has(address)) throw new Error('not RAM'); fakeRam.set(address, value); }
  };
  const controller = pokes.createMemoryController(memory);
  assert.equal(controller.apply('restore', [{ address: 0x9000, value: 12 }], ['48']), 1);
  assert.equal(fakeRam.get(0x9000), 12);
  assert.deepEqual(controller.restore('restore'), { restored: 1, skipped: 0 });
  assert.equal(fakeRam.get(0x9000), 7);
  assertThrows(() => controller.apply('mismatch', [{ address: 0x9000, value: 12 }], ['128']));
  assertThrows(() => controller.apply('rom', [{ address: 0x8000, value: 12 }], ['48']));
  assertThrows(() => controller.apply('original', [
    { address: 0x9000, value: 12, original: 9 }
  ], ['48']));
  assert.equal(fakeRam.get(0x9000), 7, 'failed preflight must not partially write');
  controller.apply('bank', [{ address: 0x9000, value: 12 }], ['48']);
  banks.set(0x9000, 6);
  assert.deepEqual(controller.restore('bank'), { restored: 0, skipped: 1 });
  assert.equal(fakeRam.get(0x9000), 12, 'bank change prevents stale restore');
  banks.set(0x9000, 5);
  controller.apply('generation', [{ address: 0x9000, value: 13 }], ['48']);
  generation++;
  assert.equal(controller.isActive('generation'), false);
  assert.equal(controller.restore('generation').skipped, 1);
  assert.equal(fakeRam.get(0x9000), 13, 'generation change prevents stale restore');
  assertThrows(() => controller.apply('unsupported', [{ address: 0x9000, value: 1 }], ['plus3']));
  console.log('POK parsing, bounds, compatibility and mock memory restore-safety passed.');

  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(`${baseUrl}/index.html`);
    await page.locator('#zx-game-add').waitFor({ state: 'attached' });
    const rom = Buffer.alloc(16384);
    rom.set([0xc3, 0, 0]);
    await page.locator('#model').selectOption({ index: 2 });
    await page.locator('#rom').setInputFiles({
      name: 'synthetic-48.rom', mimeType: 'application/octet-stream', buffer: rom
    });
    await page.locator('#startEmulator').click();
    await page.waitForFunction(() => document.getElementById('screenPrompt').classList.contains('hidden'));
    assert.equal(await page.evaluate(() => ZXMemory.model), '48');
    await page.evaluate(() => {
      ZXMemory.pause();
      try { ZXMemory.write(0x9000, 17); }
      finally { ZXMemory.resume(); }
    });

    await page.locator('[data-section="library"]').click();
    await page.locator('#zx-game-add').waitFor();
    await page.locator('#zx-game-title').fill('Test local');
    await page.locator('#zx-game-file').setInputFiles({
      name: 'local.tap', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 0, 0])
    });
    await page.locator('#zx-game-add button').click();
    const card = page.locator('.zx-game-card').filter({ hasText: 'Test local' });
    await card.locator('.zx-game-cheats summary').click();
    await card.locator('.zx-pok-import input[type="file"]').setInputFiles({
      name: 'local.pok', mimeType: 'text/plain',
      buffer: Buffer.from('NInfinite lives\nM36864,42,17\nM36865,256\nZ\nY\n')
    });
    await card.locator('.zx-pok-import fieldset input[value="48"]').check();
    await card.locator('.zx-pok-import button').click();
    await card.getByText('Infinite lives', { exact: true }).waitFor({ state: 'attached' });
    await refreshLibrary(page, card);
    await card.getByText('Infinite lives', { exact: true }).waitFor({ state: 'attached' });
    await card.getByText('Infinite lives', { exact: true }).waitFor();
    const enabled = card.locator('.zx-cheat-item').first().locator('input[type="checkbox"]');
    await card.locator('.zx-cheat-item [data-poke-value="1"]').fill('99');
    await enabled.check();
    assert.equal(await readMemory(page, 0x9000), 42);
    assert.equal(await readMemory(page, 0x9001), 99);
    await page.waitForFunction(() => {
      const inputs = document.querySelectorAll('.zx-game-card .zx-cheat-item input[type="checkbox"]');
      return inputs.length === 1 && !inputs[0].disabled && inputs[0].checked;
    });
    await refreshLibrary(page, card);
    await enabled.uncheck();
    await refreshLibrary(page, card);
    assert.equal(await readMemory(page, 0x9000), 17);
    assert.equal(await readMemory(page, 0x9001), 0);

    const incompatible = card.locator('.zx-pok-import');
    await incompatible.locator('input[type="file"]').setInputFiles({
      name: 'other-model.pok', mimeType: 'text/plain',
      buffer: Buffer.from('N128 only\nM36864,88\nZ\nY\n')
    });
    await incompatible.locator('fieldset input[value="128"]').check();
    await incompatible.locator('button').click();
    await waitForCheatEntry(card, 1);
    await refreshLibrary(page, card);
    const entries = card.locator('.zx-cheat-item');
    await entries.nth(1).getByText('128K').waitFor();
    const secondToggle = entries.nth(1).locator('input[type="checkbox"]');
    await secondToggle.check();
    assert.match(await card.locator('.zx-cheat-status').textContent(), /no está marcado como compatible/);
    assert.equal(await secondToggle.isChecked(), false);
    assert.equal(await readMemory(page, 0x9000), 17);

    await incompatible.locator('input[type="file"]').setInputFiles({
      name: 'manual-ignore.pok', mimeType: 'text/plain',
      buffer: Buffer.from('Nplaceholder\nM1,1\nZ\nY\n')
    });
    await incompatible.locator('fieldset input[value="48"]').check();
    await incompatible.locator('button').click();
    await waitForCheatEntry(card, 2);
    await refreshLibrary(page, card);
    const manual = card.locator('.zx-manual-poke');
    await manual.locator('[name="address"]').fill('65536');
    await manual.locator('[name="value"]').fill('12');
    await manual.locator('[name="model"]').selectOption('48');
    await manual.locator('button').click();
    assert.match(await card.locator('.zx-cheat-status').textContent(), /Dirección debe estar/);
    await manual.locator('[name="address"]').fill('0x9002');
    await manual.locator('[name="value"]').fill('33');
    await manual.locator('[name="original"]').fill('0');
    await manual.locator('button').click();
    await card.getByText('POKE 36866', { exact: true }).waitFor({ state: 'attached' });
    await refreshLibrary(page, card);
    await card.getByText('POKE 36866', { exact: true }).waitFor();
    await page.reload();
    await page.locator('#zx-game-add').waitFor({ state: 'attached' });
    await page.locator('[data-section="library"]').click();
    await page.locator('#zx-game-add').waitFor();
    const persistedCard = page.locator('.zx-game-card').filter({ hasText: 'Test local' });
    await refreshLibrary(page, persistedCard);
    await persistedCard.getByText('Infinite lives', { exact: true }).waitFor({ state: 'attached' });
    await persistedCard.getByText('Infinite lives', { exact: true }).waitFor();
    await persistedCard.getByText('POKE 36866', { exact: true }).waitFor();
    await persistedCard.locator('.zx-cheat-item').first()
      .getByRole('button', { name: 'Eliminar truco' }).click();
    await page.waitForFunction(() =>
      document.querySelectorAll('.zx-game-card .zx-cheat-item').length === 3);
    assert.equal(await persistedCard.locator('.zx-cheat-item').count(), 3,
      'removing an imported cheat persists for that game');
    assert.deepEqual(errors, []);

    await page.locator('[data-section="play"]').click();
    await page.locator('#zx-reset').waitFor();
    await page.evaluate(() => {
      ZXMemory.pause();
      try { ZXMemory.write(0x9004, 17); }
      finally { ZXMemory.resume(); }
      const controller = ZXPok.createMemoryController(ZXMemory);
      controller.apply('reset-safety', [{ address: 0x9004, value: 42 }], ['48']);
      window.__pokesSmokeController = controller;
    });
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#zx-reset').click();
    const resetSafety = await page.evaluate(() => {
      ZXMemory.pause();
      try {
        ZXMemory.write(0x9004, 73);
        const result = window.__pokesSmokeController.restore('reset-safety');
        return { result, value: ZXMemory.read(0x9004) };
      } finally { ZXMemory.resume(); }
    });
    assert.deepEqual(resetSafety, {
      result: {
        restored: 0,
        skipped: 1,
        reason: 'El juego, el modelo o el estado de Fuse cambió; se omitió la restauración segura.'
      },
      value: 73
    }, 'reset blocks stale restoration in the live Fuse adapter');
    console.log('POK import, manual editor, real Fuse RAM writes, safe restoration, reset invalidation and per-game persistence passed.');
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
