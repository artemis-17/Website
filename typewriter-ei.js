import { groups } from './typewriter-palettes.js';
import { eiColors, eiStops } from './typewriter-ei-colors.js';

export const eiName = 'E+I';
export { eiStops };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const pngPrefix = encoder.encode('ChromaticTypewriter-E+I-');
const pngKeyword = encoder.encode('ChromaticTypewriter-E+I-v3');
const pngTextType = 0x69545874; // iTXt
const pngEndType = 0x49454e44; // IEND
const maxPayload = 4_000_000;
const unknown = '�';
const toRGB = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16));
const rgbKey = (r, g, b) => (r << 16) | (g << 8) | b;
const distance = (a, b) => a.reduce((total, channel, index) => total + (channel - b[index]) ** 2, 0);
const inks = Object.entries(groups).flatMap(([group, chars]) => chars.map((character, index) => {
  const ink = eiColors[group][index];
  return { character, ink, rgb: toRGB(ink) };
}));
inks.push({ character: unknown, ink: '#27232a', rgb: [39, 35, 42] });

const byCharacter = new Map(inks.map(ink => [ink.character, ink]));
export const eiInk = character => byCharacter.get(character.normalize('NFC').toLowerCase()) ?? byCharacter.get(unknown);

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

function colorLookup() {
  const table = new Map();
  const radius = 12;
  inks.forEach(({ rgb: [r, g, b] }, index) => {
    for (let dr = -radius; dr <= radius; dr++) for (let dg = -radius; dg <= radius; dg++) for (let db = -radius; db <= radius; db++) {
      const difference = dr * dr + dg * dg + db * db;
      if (difference > radius * radius) continue;
      if (r + dr < 0 || r + dr > 255 || g + dg < 0 || g + dg > 255 || b + db < 0 || b + db > 255) continue;
      const key = rgbKey(r + dr, g + dg, b + db);
      const score = difference * 128 + index + 1;
      if (score < (table.get(key) ?? Infinity)) table.set(key, score);
    }
  });
  return table;
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function paperColor(data, width, height) {
  const counts = new Map();
  for (let i = 0; i < 12; i++) {
    const x = Math.round((width - 1) * i / 11);
    const y = Math.round((height - 1) * i / 11);
    for (const pixel of [x, (height - 1) * width + x, y * width, y * width + width - 1]) {
      const p = pixel * 4;
      const key = data[p + 3] >= 210 ? rgbKey(data[p], data[p + 1], data[p + 2]) : -1;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const [key, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (key < 0 || count < 16) return null;
  const rgb = [key >> 16, (key >> 8) & 255, key & 255];
  const closest = Math.min(...inks.map(ink => distance(ink.rgb, rgb)).filter(value => value > 0));
  return { rgb, radius: Math.min(30, closest * .22) };
}

function readLines({ data, width, height }) {
  const paper = paperColor(data, width, height);
  const lookup = colorLookup();
  const pixels = new Uint8Array(width * height);
  const bands = [];
  let first = -1;
  for (let y = 0; y <= height; y++) {
    let count = 0;
    if (y < height) {
      const offset = y * width;
      for (let x = 0; x < width; x++) {
        const p = (offset + x) * 4;
        if (data[p + 3] < 210) continue;
        const r = data[p], g = data[p + 1], b = data[p + 2];
        if (paper) {
          const [pr, pg, pb] = paper.rgb;
          if ((r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2 <= paper.radius) continue;
        }
        const color = lookup.get(rgbKey(r, g, b)) ?? 0;
        if (!color) continue;
        pixels[offset + x] = color & 127;
        count++;
      }
    }
    if (count >= 2) {
      if (first < 0) first = y;
      continue;
    }
    if (first >= 0 && y - first >= 4) bands.push({ first, height: y - first });
    first = -1;
  }
  return bands.map(band => {
    const center = Math.floor(band.first + band.height / 2);
    const step = Math.max(1, Math.floor(band.height / 6));
    const runs = [];
    let prior = 0;
    let start = 0;
    for (let x = 0; x <= width; x++) {
      const a = pixels[(center - step) * width + x];
      const b = pixels[center * width + x];
      const c = pixels[(center + step) * width + x];
      const code = x === width ? 0 : a === b || a === c ? a : b === c ? b : 0;
      if (code === prior) continue;
      if (prior && x - start >= 2) runs.push({ start, end: x, character: inks[prior - 1].character });
      prior = code;
      start = x;
    }
    return { ...band, runs };
  }).filter(line => line.runs.length);
}

export function readEIBlocks(image, widthOf) {
  const lines = readLines(image);
  if (!lines.length) throw new Error('No E+I blocks from the current palette found. Try a new E+I PNG or a sharp, straight-on crop of its blocks.');

  const height = median(lines.map(line => line.height));
  const em = height / .83;
  const gaps = lines.flatMap(({ runs }) => runs.slice(1).map((run, i) => run.start - runs[i].end)).sort((a, b) => a - b);
  const gutter = Math.min(gaps[Math.floor(gaps.length * .2)] ?? 0, em * .24);
  const widths = lines.flatMap(({ runs }) => runs.map(run => (run.end - run.start + gutter) / (em * widthOf(run.character))))
    .filter(ratio => ratio >= .82 && ratio <= 1.18);
  const correction = median(widths) ?? 1;
  const spaceWidth = Math.max(2, em * widthOf(' ') * correction + gutter);
  const lineGaps = lines.slice(1).map((line, index) => line.first - lines[index].first);
  const lineHeight = lineGaps.reduce((min, gap) => Math.min(min, gap), height * 2.05);

  return lines.map(({ runs }, rowIndex) => {
    const lead = rowIndex ? '\n'.repeat(Math.min(20, Math.max(1, Math.round(lineGaps[rowIndex - 1] / lineHeight)))) : '';
    return lead + runs.map((run, index) => {
      const gap = index ? run.start - runs[index - 1].end - gutter : 0;
      const spaces = gap >= spaceWidth * .54 ? Math.min(40, Math.max(1, Math.round(gap / spaceWidth))) : 0;
      // Touching instances of one shade are one run. The run's width can be
      // compared with either case without assigning a separate uppercase ink.
      const candidates = [run.character, run.character.toUpperCase()].map((character, form) => {
        const unit = Math.max(1, em * widthOf(character) * correction - gutter);
        const fit = (run.end - run.start) / unit;
        const count = Math.min(320, Math.max(1, Math.round(fit)));
        return { count, error: Math.abs(fit - count) + form * .065 };
      });
      const count = candidates[0].error <= candidates[1].error ? candidates[0].count : candidates[1].count;
      return ' '.repeat(spaces) + run.character.repeat(count);
    }).join('');
  }).join('');
}

export async function decodeEIImage(file) {
  if (file.size > 24_000_000) throw new Error('Choose an image under 24 MB.');
  if (!['image/png', 'image/jpeg', 'image/webp', ''].includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const exact = readEIText(bytes);
  if (exact !== null) return { text: exact, exact: true };
  for (const chunk of pngChunks(bytes)) {
    if (chunk.type === pngTextType && pngPrefix.every((byte, i) => chunk.data[i] === byte)
      && !pngKeyword.every((byte, i) => chunk.data[i] === byte)) {
      throw new Error('This PNG uses an earlier E+I palette. Export your text again with the current palette.');
    }
  }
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
    context.font = "100px Georgia, 'Times New Roman', serif";
    const widths = new Map();
    const widthOf = character => {
      if (!widths.has(character)) widths.set(character, context.measureText(character).width / 100);
      return widths.get(character);
    };
    return { text: readEIBlocks(context.getImageData(0, 0, canvas.width, canvas.height), widthOf), exact: false };
  } finally {
    image.close();
  }
}
