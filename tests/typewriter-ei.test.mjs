import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attachEIText, eiInk, readEIBlocks, readEIText } from '../typewriter-ei.js';
import { groups } from '../typewriter-palettes.js';

test('E+I uses the default symbol set and shares colors between cases', () => {
  const chars = Object.values(groups).flat();
  const colors = chars.map(eiInk);
  assert.equal(new Set(colors.map(color => color.ink)).size, 68);
  for (const reference of ['#000000', '#ffffff', '#484b8e', '#9aff97', '#f66756', '#fbccd0']) {
    assert.ok(colors.some(color => color.ink === reference));
  }
  for (const lower of [...'abcdefghijklmnopqrstuvwxyz']) assert.equal(eiInk(lower.toUpperCase()), eiInk(lower));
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

const glyphWidth = character => ({ ' ': .25, 'i': .22, 'I': .36, '!': .28, 'E': .68, 'A': .7 })[character] ?? .5;

function picture(lines, { shift = [0, 0, 0], inkFor = eiInk } = {}) {
  const width = 380;
  const height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function fill(x, y, w, h, color) {
    const rgb = color.slice(1).match(/../g).map((part, channel) => parseInt(part, 16) + shift[channel]);
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) data.set(rgb, (row * width + col) * 4);
  }
  fill(0, 0, width, height, '#fffdf6');
  lines.forEach((line, row) => {
    let x = 6;
    for (const character of line) {
      const size = Math.round(24 * glyphWidth(character));
      if (character === ' ') { x += size; continue; }
      const style = inkFor(character);
      fill(x, row * 35 + 5, size, 20, style.ink);
      x += size;
    }
  });
  return { data, width, height };
}

test('pixel decoding reads solid touching blocks, infers repetitions from width and folds case', () => {
  const lines = ['E+I 123!', 'coffee iii', 'Aa ~'];
  assert.equal(readEIBlocks(picture(lines), glyphWidth), lines.join('\n').toLowerCase());
  assert.equal(readEIBlocks(picture(['coffee iii'], { shift: [-4, 2, 2] }), glyphWidth), 'coffee iii');
  assert.equal(readEIBlocks(picture(['iii']), glyphWidth), 'iii');
});

test('the decoder rejects images without current E+I ink', () => {
  assert.throws(() => readEIBlocks(picture(['abc'], { inkFor: () => ({ ink: '#fc00ff' }) }), glyphWidth), /No E\+I blocks from the current palette/);
});

test('screenshots from the original E+I palette are rejected', () => {
  // The old lowercase letters were near the same burgundy anchor.
  assert.throws(() => readEIBlocks(picture(['coffee'], { inkFor: () => ({ ink: '#740a13' }) }), glyphWidth), /No E\+I blocks from the current palette/);
});
