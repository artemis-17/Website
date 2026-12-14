import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attachEIText, eiInk, eiStops, readEIBlocks, readEIText } from '../typewriter-ei.js';

test('E+I keeps the four reference swatches and separates every printable symbol by at least 25 RGB units', () => {
  const chars = Array.from({ length: 94 }, (_, index) => String.fromCharCode(index + 33));
  const colors = chars.map(eiInk);
  for (const reference of ['#740a13', '#e3d3ad', '#f4efe0', '#b0c4d5']) {
    assert.ok(eiStops.includes(reference));
    assert.ok(colors.some(color => color.ink === reference));
  }
  colors.forEach((color, index) => {
    for (const other of colors.slice(index + 1)) {
      assert.ok(Math.hypot(...color.rgb.map((value, channel) => value - other.rgb[channel])) >= 25);
    }
  });
  assert.equal(eiInk('é').character, '�');
});

test('a PNG round trip preserves Unicode, blank lines and meaningful whitespace', async () => {
  const png = await readFile(new URL('../icons8-satellite-48.png', import.meta.url));
  assert.equal(readEIText(png), null);
  const text = '  E+I ✦\n\n café\t１２\n';
  const encoded = new Uint8Array(await (await attachEIText(new Blob([png], { type: 'image/png' }), text)).arrayBuffer());
  assert.equal(readEIText(encoded), text);
  const index = Buffer.from(encoded).indexOf('caf');
  encoded[index] ^= 1;
  assert.equal(readEIText(encoded), null);
});

function picture(lines, { includeEdges = true, shift = [0, 0, 0], inkFor = eiInk } = {}) {
  const width = 380;
  const height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function fill(x, y, w, h, color) {
    const rgb = color.slice(1).match(/../g).map((part, channel) => parseInt(part, 16) + shift[channel]);
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) data.set(rgb, (row * width + col) * 4);
  }
  lines.forEach((line, row) => {
    let x = 6;
    let previous;
    let alternate = false;
    for (const character of line) {
      if (character === ' ') { x += 7; continue; }
      const style = inkFor(character);
      alternate = previous === character && !alternate;
      previous = character;
      const size = character === 'i' || character === '!' ? 4 : 10;
      fill(x, row * 35 + 5, size, 20, style.ink);
      if (includeEdges) fill(x, row * 35 + 25, size, 3, alternate ? style.alternateEdge : style.edge);
      x += size;
    }
  });
  return { data, width, height };
}

test('pixel decoding reads touching and repeated blocks, case, punctuation, spaces and rows', () => {
  const lines = ['E+I 123!', 'coffee iii', 'Aa'];
  assert.equal(readEIBlocks(picture(lines)), lines.join('\n'));
  assert.equal(readEIBlocks(picture(lines, { shift: [7, -4, 4] })), lines.join('\n'));
});

test('the decoder rejects plain color blocks without the E+I edge pattern', () => {
  assert.throws(() => readEIBlocks(picture(['E+I'], { includeEdges: false })), /No E\+I blocks from the current palette/);
});

test('screenshots from the original E+I palette are rejected', () => {
  const original = {
    E: { ink: '#b0ced5', edge: '#b0c4d5' },
    '+': { ink: '#e3c9a3', edge: '#e3d3ad' },
    I: { ink: '#a6c4df', edge: '#b0c4d5' },
    1: { ink: '#f4e5e0', edge: '#f4efe0' },
    2: { ink: '#f4efd6', edge: '#f4efe0' },
    3: { ink: '#f4efea', edge: '#f4efe0' },
    '!': { ink: '#d9d3ad', edge: '#e3d3ad' }
  };
  assert.throws(() => readEIBlocks(picture(['E+I 123!'], { inkFor: character => original[character] })), /No E\+I blocks from the current palette/);
});
