// Regression tests supplied for the local POK parser and memory controller.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const pok = require(path.resolve(process.cwd(), 'tools/preview-netlify/pokes.js'));
function memory() {
  const bytes = new Uint8Array(65536); bytes[32768] = 10;
  return { model: '48', generation: 1, paused: false, bytes,
    pause() { this.paused = true; }, resume() { this.paused = false; },
    read(a) { return bytes[a]; }, write(a, v) { bytes[a] = v; },
    mappedRamBank(a) { return a < 16384 ? null : 0; } };
}
function run(name, fn) {
  try { fn(); console.log('PASS', name); }
  catch (error) { console.error('FAIL', name, '-', error.message); process.exitCode = 1; }
}
run('baseline apply and restore', () => {
  const m = memory(), c = pok.createMemoryController(m);
  assert.equal(c.apply('one', [{ address: 32768, value: 20, original: null }], ['48']), 1);
  assert.equal(m.read(32768), 20);
  assert.deepEqual(c.restore('one'), { restored: 1, skipped: 0 });
  assert.equal(m.read(32768), 10);
});
run('duplicate address within one cheat restores original value', () => {
  const m = memory(), c = pok.createMemoryController(m);
  c.apply('duplicate', [
    { address: 32768, value: 20, original: null },
    { address: 32768, value: 30, original: null }
  ], ['48']);
  assert.equal(m.read(32768), 30);
  c.restore('duplicate');
  assert.equal(m.read(32768), 10, 'duplicate-address restoration must return to pre-cheat value');
});
run('overlapping cheats do not leave stale memory after disable', () => {
  const m = memory(), c = pok.createMemoryController(m);
  c.apply('first', [{ address: 32768, value: 20, original: null }], ['48']);
  c.apply('second', [{ address: 32768, value: 30, original: null }], ['48']);
  c.restore('first');
  c.restore('second');
  assert.equal(m.read(32768), 10, 'overlapping cheats must not leave intermediate value');
});
run('overlapping cheats restore correctly in reverse order', () => {
  const m = memory(), c = pok.createMemoryController(m);
  c.apply('first', [{ address: 32768, value: 20, original: null }], ['48']);
  c.apply('second', [{ address: 32768, value: 30, original: null }], ['48']);
  c.restore('second');
  assert.equal(m.read(32768), 20);
  c.restore('first');
  assert.equal(m.read(32768), 10);
});
run('failed write rolls back and resumes emulator', () => {
  const m = memory(), originalWrite = m.write.bind(m); let calls = 0;
  m.write = (address, value) => {
    if (++calls === 2) throw Error('synthetic write failure');
    originalWrite(address, value);
  };
  const c = pok.createMemoryController(m);
  assert.throws(() => c.apply('partial', [
    { address: 32768, value: 20, original: null },
    { address: 32769, value: 30, original: null }
  ], ['48']), /synthetic write failure/);
  assert.equal(m.read(32768), 10);
  assert.equal(m.paused, false);
});
run('ROM writes are rejected without side effects', () => {
  const m = memory(), c = pok.createMemoryController(m);
  assert.throws(() => c.apply('rom', [{ address: 100, value: 2, original: null }], ['48']), /ROM/);
  assert.equal(m.paused, false);
});
run('generation change prevents unsafe restoration', () => {
  const m = memory(), c = pok.createMemoryController(m);
  c.apply('one', [{ address: 32768, value: 20, original: null }], ['48']);
  m.generation++;
  assert.equal(c.restore('one').restored, 0);
});
run('missing POK terminator is rejected', () => {
  assert.throws(() => pok.parse('NTest\nM 32768,20\nY\n'), /terminador Z/);
});
