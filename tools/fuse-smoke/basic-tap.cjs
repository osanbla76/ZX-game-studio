'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const input = { files: null, changes: 0, dispatchEvent(event) {
  assert.equal(event.type, 'change');
  assert.equal(event.bubbles, true);
  this.changes++;
} };
const editor = { value: '10 PRINT "HOLA"\n20 STOP' };
const status = { textContent: '' };
let button;
const run = { insertAdjacentElement(position, element) {
  assert.equal(position, 'afterend');
  button = element;
} };
class TestFile {
  constructor(parts, name) { this.parts = parts; this.name = name; }
}
class TestTransfer {
  constructor() {
    this.files = [];
    this.items = { add: file => this.files.push(file) };
  }
}
const document = {
  getElementById(id) { return ({ game: input, 'zx-basic-code': editor, inputStatus: status })[id] || null; },
  querySelector(selector) { return selector === '[data-zx066="run"]' ? run : null; },
  createElement() { return { addEventListener(type, handler) {
    assert.equal(type, 'click');
    this.click = handler;
  } }; }
};
const context = {
  window: {}, document, Uint8Array, File: TestFile, DataTransfer: TestTransfer,
  Event: class { constructor(type, options) { this.type = type; this.bubbles = options.bubbles; } }
};
vm.runInNewContext(fs.readFileSync('tools/preview-netlify/basic-tap.js', 'utf8'), context);

function inspect(tap, startLine) {
  const blocks = [];
  let offset = 0;
  while (offset < tap.length) {
    const length = tap[offset] | (tap[offset + 1] << 8);
    const block = tap.slice(offset + 2, offset + 2 + length);
    assert.equal(block.length, length);
    assert.equal(block.reduce((checksum, byte) => checksum ^ byte, 0), 0);
    blocks.push(block);
    offset += length + 2;
  }
  assert.equal(offset, tap.length);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].length, 19);
  assert.equal(blocks[0][0], 0);
  assert.equal(blocks[0][1], 0);
  assert.equal(blocks[0][14] | (blocks[0][15] << 8), startLine);
  assert.equal(blocks[1][0], 255);
  assert.deepEqual(Array.from(blocks[1].slice(1, -1)),
    [0, 10, 8, 0, 245, 34, 72, 79, 76, 65, 34, 13, 0, 20, 2, 0, 226, 13]);
}

inspect(context.window.ZXBasicTap.build(editor.value), 32768);
for (const [source, expected] of [
  ['10 PRINT', [0, 10, 2, 0, 245, 13]],
  ['10 PRINT 0', [0, 10, 9, 0, 245, 48, 14, 0, 0, 0, 0, 0, 13]],
  ['10 PRINT 65535', [0, 10, 13, 0, 245, 54, 53, 53, 51, 53, 14, 0, 0, 255, 255, 0, 13]]
]) {
  const tap = context.window.ZXBasicTap.build(source);
  assert.deepEqual(Array.from(tap.slice(24, -1)), expected);
}
assert.throws(() => context.window.ZXBasicTap.build('10 PRINT 65536'));
assert.throws(() => context.window.ZXBasicTap.build('10 PRINT 1+2'));
assert.throws(() => context.window.ZXBasicTap.build('10 INPUT A'));
assert.ok(button);
button.click();
assert.equal(input.changes, 1);
assert.equal(input.files[0].name, 'PROGRAM.tap');
inspect(input.files[0].parts[0], 10);
assert.match(status.textContent, /Comprueba/);
console.log('BASIC TAP tokenization, integrity, autostart and loader bridge passed');
