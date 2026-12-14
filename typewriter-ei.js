import { eiColors } from './typewriter-ei-colors.js';

export const eiName = 'E+I';
const reference = ['#740a13', '#e3d3ad', '#f4efe0', '#b0c4d5'];
const markers = ['#4c1823', '#9d6535', '#c5b589', '#3c5d73'];
export const eiStops = ['#740a13', '#ae493d', '#ce8953', '#c79d6a', '#e3d3ad', '#f4efe0', '#74876b', '#87a49c', '#b0c4d5', '#506f9b', '#956b80', '#b68fa4'];

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const pngKeyword = encoder.encode('ChromaticTypewriter-E+I-v1');
const pngTextType = 0x69545874; // iTXt
const pngEndType = 0x49454e44; // IEND
const maxPayload = 4_000_000;
const unknown = '�';
const toRGB = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16));
const rgbKey = (r, g, b) => (r << 16) | (g << 8) | b;
const distance = (a, b) => a.reduce((total, channel, index) => total + (channel - b[index]) ** 2, 0);

const alphabets = [
  [...'abcdefghijklmnopqrstuvwxyz'],
  Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33)).filter(character => !/[a-z0-9]/i.test(character)),
  [...'0123456789', unknown],
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
];

function makeLegacyInks(characters, group) {
  const base = toRGB(reference[group]);
  // Keep the original codebook for screenshots of E+I artwork made before
  // the palette was broadened.
  const axes = base.map(channel => {
    const start = channel < 10 ? channel : channel > 235 ? channel - 30 : channel - 10;
    return [start, start + 10, start + 20, start + 30];
  });
  const shades = axes[0].flatMap(r => axes[1].flatMap(g => axes[2].map(b => [r, g, b])));
  shades.sort((a, b) => distance(a, base) - distance(b, base));
  return characters.map((character, index) => ({ character, group, rgb: shades[index + 1] }));
}

const legacyInks = alphabets.flatMap(makeLegacyInks);
const anchors = reference.map(toRGB);
const inks = eiColors.map((ink, index) => {
  const rgb = toRGB(ink);
  const group = anchors.reduce((nearest, anchor, candidate) => distance(anchor, rgb) < distance(anchors[nearest], rgb) ? candidate : nearest, 0);
  return { character: index === eiColors.length - 1 ? unknown : String.fromCharCode(33 + index), group, rgb, ink, edge: markers[group] };
});
const byCharacter = new Map(inks.map(ink => [ink.character, ink]));
export const eiInk = character => byCharacter.get(character) ?? byCharacter.get(unknown);

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function* pngChunks(bytes) {
  if (!pngSignature.every((byte, index) => bytes[index] === byte)) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let start = 8; start + 12 <= bytes.length;) {
    const length = view.getUint32(start);
    const end = start + 12 + length;
    if (end > bytes.length) return;
    const type = view.getUint32(start + 4);
    yield { start, type, data: bytes.subarray(start + 8, end - 4), crc: view.getUint32(end - 4) };
    if (type === pngEndType) return;
    start = end;
  }
}

export async function attachEIText(blob, text) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const end = [...pngChunks(bytes)].find(chunk => chunk.type === pngEndType);
  const payload = encoder.encode(JSON.stringify(text));
  if (!end) throw new Error('The E+I PNG could not be created.');
  if (payload.length > maxPayload) throw new Error('This draft is too long to embed in an E+I PNG. Shorten the text and try again.');
  const headerLength = pngKeyword.length + 5;
  const data = new Uint8Array(headerLength + payload.length + 12);
  const view = new DataView(data.buffer);
  view.setUint32(0, headerLength + payload.length);
  view.setUint32(4, pngTextType);
  data.set(pngKeyword, 8);
  data.set(payload, 8 + headerLength);
  view.setUint32(data.length - 4, crc32(data.subarray(4, data.length - 4)));
  return new Blob([bytes.subarray(0, end.start), data, bytes.subarray(end.start)], { type: 'image/png' });
}

export function readEIText(bytes) {
  const headerLength = pngKeyword.length + 5;
  for (const chunk of pngChunks(bytes)) {
    if (chunk.type !== pngTextType || chunk.data.length > maxPayload + headerLength) continue;
    if (!pngKeyword.every((byte, index) => chunk.data[index] === byte)) continue;
    if (chunk.data.subarray(pngKeyword.length, headerLength).some(Boolean) || chunk.data.length < headerLength) continue;
    if (crc32(bytes.subarray(chunk.start + 4, chunk.start + 8 + chunk.data.length)) !== chunk.crc) continue;
    try {
      const text = JSON.parse(decoder.decode(chunk.data.subarray(headerLength)));
      if (typeof text === 'string') return text;
    } catch { /* A damaged text chunk can still be read from its color blocks. */ }
  }
  return null;
}

function colorLookup(codebook, edges, radius) {
  const table = new Map();
  const colors = [...codebook, ...edges.map(hex => ({ rgb: toRGB(hex) }))];
  colors.forEach((entry, index) => {
    const [r, g, b] = entry.rgb;
    for (let dr = -radius; dr <= radius; dr++) for (let dg = -radius; dg <= radius; dg++) for (let db = -radius; db <= radius; db++) {
      if (dr * dr + dg * dg + db * db > radius * radius) continue;
      if (r + dr < 0 || r + dr > 255 || g + dg < 0 || g + dg > 255 || b + db < 0 || b + db > 255) continue;
      table.set(rgbKey(r + dr, g + dg, b + db), index + 1);
    }
  });
  return table;
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function readBlocks({ data, width, height }, codebook, edges, radius) {
  const lookup = colorLookup(codebook, edges, radius);
  const stride = width * 4;
  const colorAt = pixel => data[pixel + 3] >= 205 ? lookup.get(rgbKey(data[pixel], data[pixel + 1], data[pixel + 2])) ?? 0 : 0;
  const rows = [];
  let row;
  for (let y = 1; y < height; y++) {
    let found = false;
    for (let x = 0; x < width; x++) {
      const pixel = y * stride + x * 4;
      const marker = colorAt(pixel) - codebook.length - 1;
      if (marker < 0 || colorAt(pixel - stride) > codebook.length) continue;
      // The upper edge may occupy a blended pixel in a saved screenshot.
      const first = colorAt(pixel - stride);
      const second = y >= 2 && !first ? colorAt(pixel - 2 * stride) : 0;
      const match = first || second || (y >= 3 ? colorAt(pixel - 3 * stride) : 0);
      if (match < 1 || match > codebook.length || codebook[match - 1].group !== marker) continue;
      if (y < 4 || ![2, 3, 4].some(step => colorAt(pixel - step * stride) === match)) continue;
      if (!found && (!row || y - row.last > 2)) {
        row = { first: y, last: y, codes: new Uint8Array(width) };
        rows.push(row);
      }
      row.codes[x] = match;
      row.last = y;
      found = true;
    }
  }

  const heights = [];
  const lines = rows.map(({ first, codes }) => {
    const blocks = [];
    let start = 0;
    for (let x = 1; x <= codes.length; x++) {
      if (codes[x] === codes[start]) continue;
      const code = codes[start];
      if (code) {
        const middle = Math.floor((start + x - 1) / 2);
        let pixels = 0;
        for (let y = first - 1; y >= 0; y--) {
          if (colorAt(y * stride + middle * 4) === code) pixels++;
          else if (pixels || first - y > 4) break;
        }
        if (pixels >= 3) {
          heights.push(pixels);
          blocks.push({ start, end: x, character: codebook[code - 1].character });
        }
      }
      start = x;
    }
    return { y: first, blocks };
  }).filter(line => line.blocks.length);
  if (!lines.length) return null;

  const bodyHeight = median(heights);
  const spaceWidth = Math.max(2, bodyHeight * .36);
  const gaps = lines.flatMap(({ blocks }) => blocks.slice(1).map((block, index) => block.start - blocks[index].end));
  const gutter = gaps.length ? gaps.reduce((min, value) => Math.min(min, value), spaceWidth / 2) : 0;
  const lineGaps = lines.slice(1).map((line, index) => line.y - lines[index].y);
  const lineHeight = lineGaps.reduce((min, gap) => Math.min(min, gap), bodyHeight * 2.1);
  return lines.map(({ blocks }, rowIndex) => {
    const lead = rowIndex ? '\n'.repeat(Math.min(20, Math.max(1, Math.round(lineGaps[rowIndex - 1] / lineHeight)))) : '';
    return lead + blocks.map((block, index) => {
      const gap = index ? block.start - blocks[index - 1].end - gutter : 0;
      const spaces = gap >= spaceWidth * .55 ? Math.min(40, Math.max(1, Math.round(gap / spaceWidth))) : 0;
      return ' '.repeat(spaces) + block.character;
    }).join('');
  }).join('');
}

export function readEIBlocks(image) {
  const text = readBlocks(image, inks, markers, 11) ?? readBlocks(image, legacyInks, reference, 4);
  if (text === null) throw new Error('No E+I blocks found. Try an E+I PNG or a sharp, straight-on crop of its blocks.');
  return text;
}

export async function decodeEIImage(file) {
  if (file.size > 24_000_000) throw new Error('Choose an image under 24 MB.');
  if (!['image/png', 'image/jpeg', 'image/webp', ''].includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
  const exact = readEIText(new Uint8Array(await file.arrayBuffer()));
  if (exact !== null) return { text: exact, exact: true };
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('That image could not be opened. Try a PNG, JPEG, or WebP file.');
  }
  try {
    const scale = Math.min(1, 8192 / Math.max(image.width, image.height), Math.sqrt(12_000_000 / (image.width * image.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { text: readEIBlocks(context.getImageData(0, 0, canvas.width, canvas.height)), exact: false };
  } finally {
    image.close();
  }
}
