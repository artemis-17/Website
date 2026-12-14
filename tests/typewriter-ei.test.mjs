import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attachEIText, eiInk, eiStops, readEIBlocks, readEIText } from '../typewriter-ei.js';

test('printable ASCII has distinct E+I shades and the four reference swatches are reserved', () => {
  const chars = Array.from({ length: 94 }, (_, index) => String.fromCharCode(index + 33));
  const shades = chars.map(char => eiInk(char).ink);
  assert.equal(new Set(shades).size, chars.length);
  assert.ok(eiStops.every(base => !shades.includes(base)));
  assert.equal(eiInk('Q').edge, eiStops[3]);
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

function picture(lines, includeEdges = true) {
  const width = 380;
  const height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function fill(x, y, w, h, color) {
    const rgb = color.slice(1).match(/../g).map(part => parseInt(part, 16));
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) data.set(rgb, (row * width + col) * 4);
  }
  lines.forEach((line, row) => {
    let x = 6;
    for (const character of line) {
      if (character === ' ') { x += 7; continue; }
      const style = eiInk(character);
      const size = character === 'i' || character === '!' ? 4 : 10;
      fill(x, row * 35 + 5, size, 20, style.ink);
      if (includeEdges) fill(x, row * 35 + 25, size, 3, style.edge);
      x += size + 2;
    }
  });
  return { data, width, height };
}

test('pixel decoding reads repeated blocks, case, punctuation, spaces and rows', () => {
  const lines = ['E+I 123!', 'coffee ii', 'Aa'];
  assert.equal(readEIBlocks(picture(lines)), lines.join('\n'));
});

test('the decoder rejects plain color blocks without the E+I edge pattern', () => {
  assert.throws(() => readEIBlocks(picture(['E+I'], false)), /No E\+I blocks found/);
});
