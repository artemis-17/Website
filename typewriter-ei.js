import { groups } from './typewriter-palettes.js';
import { eiColors, eiStops } from './typewriter-ei-colors.js?v=2';

export const eiName = 'E+I';
export { eiStops };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const pngPrefix = encoder.encode('ChromaticTypewriter-E+I-');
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
const paletteSignature = crc32(encoder.encode(inks.map(({ character, ink }) => character + ink).join(',')));
const pngKeyword = encoder.encode(`ChromaticTypewriter-E+I-${paletteSignature.toString(16)}`);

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

let nearbyColors;

function colorLookup() {
  if (nearbyColors) return nearbyColors;
  const radius = 22;
  const bucketKey = (r, g, b) => ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
  const buckets = Array.from({ length: 4096 }, () => []);
  inks.forEach(({ rgb }, index) => {
    const bounds = rgb.map(value => [Math.max(0, value - radius) >> 4, Math.min(255, value + radius) >> 4]);
    for (let r = bounds[0][0]; r <= bounds[0][1]; r++) {
      for (let g = bounds[1][0]; g <= bounds[1][1]; g++) {
        for (let b = bounds[2][0]; b <= bounds[2][1]; b++) buckets[(r << 8) | (g << 4) | b].push(index);
      }
    }
  });
  const cache = new Map();
  nearbyColors = (r, g, b) => {
    const key = rgbKey(r, g, b);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    let best = radius ** 2 + 1;
    let code = 0;
    for (const index of buckets[bucketKey(r, g, b)]) {
      const [ir, ig, ib] = inks[index].rgb;
      const difference = (r - ir) ** 2 + (g - ig) ** 2 + (b - ib) ** 2;
      if (difference < best) {
        best = difference;
        code = best * 128 + index + 1;
      }
    }
    if (cache.size < 65536) cache.set(key, code);
    return code;
  };
  return nearbyColors;
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function paperColor(data, width, height) {
  const samples = new Map();
  for (let i = 0; i < 20; i++) {
    const x = Math.round((width - 1) * i / 19);
    const y = Math.round((height - 1) * i / 19);
    for (const pixel of [x, (height - 1) * width + x, y * width, y * width + width - 1]) {
      const p = pixel * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const key = data[p + 3] >= 190 ? rgbKey(r >> 3, g >> 3, b >> 3) : -1;
      const sample = samples.get(key) ?? [0, 0, 0, 0];
      sample[0]++;
      sample[1] += r;
      sample[2] += g;
      sample[3] += b;
      samples.set(key, sample);
    }
  }
  const [key, [count, r, g, b]] = [...samples].sort((a, b) => b[1][0] - a[1][0])[0];
  if (key < 0 || count < 22) return null;
  const rgb = [r / count, g / count, b / count];
  const closest = Math.min(...inks.map(ink => distance(ink.rgb, rgb)).filter(value => value > 1));
  return { rgb, radius: Math.min(112, closest * .26) };
}

function sampleColumns(pixels, width, band) {
  const samples = new Set();
  for (let i = 0; i < 9; i++) {
    const y = band.first + Math.min(band.height - 1, Math.floor(band.height * (.18 + .08 * i)));
    samples.add(y * width);
  }
  const columns = new Uint8Array(width);
  const confidence = new Uint8Array(width);
  const votes = new Uint8Array(inks.length + 1);
  for (let x = 0; x < width; x++) {
    votes.fill(0);
    let best = 0;
    for (const offset of samples) {
      const code = pixels[offset + x];
      if (code && ++votes[code] > votes[best]) best = code;
    }
    if (votes[best] >= Math.max(2, Math.ceil(samples.size * .42))) {
      columns[x] = best;
      confidence[x] = votes[best];
    }
  }

  // A weak one-pixel interruption between two copies of the same shade
  // is usually a compression artifact, rather than another character.
  for (let x = 1; x + 1 < width; x++) {
    if (columns[x - 1] && columns[x - 1] === columns[x + 1] && confidence[x] < samples.size * .68) {
      columns[x] = columns[x - 1];
    }
  }
  return columns;
}

function readLines({ data, width, height }, widthOf) {
  const paper = paperColor(data, width, height);
  const lookup = colorLookup();
  const pixels = new Uint8Array(width * height);
  const activity = new Uint32Array(height);
  let foreground = 0;
  let matched = 0;
  let exact = 0;
  const paperDistances = paper && inks.map(ink => distance(ink.rgb, paper.rgb));
  for (let y = 0; y < height; y++) {
    const offset = y * width;
    for (let x = 0; x < width; x++) {
      const p = (offset + x) * 4;
      if (data[p + 3] < 185) continue;
      const r = data[p], g = data[p + 1], b = data[p + 2];
        let fromPaper = Infinity;
        if (paper) {
        const [pr, pg, pb] = paper.rgb;
          fromPaper = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
          if (fromPaper <= paper.radius) continue;
      }
        foreground++;
        const color = lookup(r, g, b);
      if (!color) continue;
        const code = color & 127;
        const difference = color >> 7;
        // Near-white ink needs stronger evidence when it is close to the
        // paper color. This excludes halos around JPEG block boundaries.
        if (paperDistances && paperDistances[code - 1] < 950
            && (difference > Math.max(8, paperDistances[code - 1] * .16) || fromPaper < difference * 1.8)) continue;
        if (!difference) exact++;
        pixels[offset + x] = code | (difference > 100 ? 128 : 0);
        matched++;
    }
  }
  // Require meaningful coverage so isolated color matches in a different
  // palette or a photograph do not produce a misleading partial decode.
  if (matched < foreground * .4) return [];
  const crisp = exact >= matched * .56;
  for (let index = 0; index < pixels.length; index++) {
    pixels[index] = crisp && (pixels[index] & 128) ? 0 : pixels[index] & 127;
  }
  // Use vertically consistent ink for line detection, so a few outlier
  // pixels cannot join separate text rows into one band.
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let stable = 0;
    for (let x = 0; x < width; x++) {
      const code = pixels[row + x];
      if (code && (pixels[row + x - width] === code || pixels[row + x + width] === code)) stable++;
    }
    activity[y] = stable;
  }

  const bands = [];
  let first = -1;
  for (let y = 0; y <= height; y++) {
    if (activity[y] >= 2 || (y > 0 && activity[y - 1] >= 2 && activity[y + 1] >= 2)) {
      if (first < 0) first = y;
      continue;
    }
    if (first >= 0 && y - first >= 3) bands.push({ first, height: y - first });
    first = -1;
  }
  return bands.map(band => {
    const columns = sampleColumns(pixels, width, band);
    const runs = [];
    let code = 0;
    let start = 0;
    for (let x = 0; x <= width; x++) {
      const next = columns[x] ?? 0;
      if (next === code) continue;
      if (code) {
        const character = inks[code - 1].character;
        const minimum = Math.min(3, Math.max(1, band.height * widthOf(character) * .24));
        if (x - start >= minimum) runs.push({ start, end: x, character });
      }
      code = next;
      start = x;
    }
    return { ...band, crisp, runs: runs.filter((run, i) => {
      const lower = widthOf(run.character);
      const upper = widthOf(run.character.toUpperCase());
      const nominal = band.height / .83 * Math.min(lower, upper);
      if (run.end - run.start >= nominal * .55) return true;
      const before = runs[i - 1];
      const after = runs[i + 1];
      const a = before && run.start - before.end <= 1 ? eiInk(before.character).rgb : paper?.rgb;
      const b = after && after.start - run.end <= 1 ? eiInk(after.character).rgb : paper?.rgb;
      if (!a || !b) return true;
      const c = eiInk(run.character).rgb;
      const vector = a.map((value, channel) => b[channel] - value);
      const length = vector.reduce((sum, value) => sum + value ** 2, 0);
      if (!length) return true;
      const t = vector.reduce((sum, value, channel) => sum + value * (c[channel] - a[channel]), 0) / length;
      return t <= 0 || t >= 1 || distance(c, a.map((value, channel) => value + t * vector[channel])) > 650;
    }) };
  }).filter(line => line.runs.length).filter((line, _, lines) => {
    const hasInk = line.runs.some(run => !paper || distance(paper.rgb, eiInk(run.character).rgb) >= 950);
    // A stray row of almost-paper colors is usually a compression halo.
    // Keep it only when it has the height of a real line of ink.
    if (hasInk) return true;
    const strong = lines.filter(other => other.runs.some(run => !paper || distance(paper.rgb, eiInk(run.character).rgb) >= 950));
    if (!strong.length) return true;
    return line.height >= median(strong.map(other => other.height)) * .72;
  });
}

function inferRepeats(width, lower, upper) {
  const shortest = Math.min(lower, upper);
  const longest = Math.max(lower, upper);
  const min = Math.max(1, Math.min(320, Math.floor(width / longest)));
  const max = Math.max(min, Math.min(320, Math.ceil(width / shortest)));
  let best = { count: 1, error: Infinity };
  for (let count = min; count <= max; count++) {
    const delta = upper - lower;
    const capitals = Math.abs(delta) < .15 ? 0 : Math.min(count, Math.max(0, Math.round((width - count * lower) / delta)));
      const error = Math.abs(width - count * lower - capitals * delta) / longest + .18 * capitals / count + .023 * (count - min);
    if (error < best.error) best = { count, error };
  }
  return best;
}

function estimateEm(lines, widthOf, initial, tracking) {
  // Pick a scale that fits the measured widths across the image. The small
  // prior keeps an image containing just one block from forcing a new scale.
  const runs = lines.flatMap(line => line.runs);
  if (lines[0].crisp) {
    const single = runs.map(run => (run.end - run.start + tracking) / widthOf(run.character))
      .filter(value => value >= initial * .82 && value <= initial * 1.18);
    return median(single) ?? initial;
  }
  let best = { value: initial, score: Infinity };
  for (let step = -8; step <= 8; step++) {
    const em = initial * (1 + step * .02);
    let score = Math.abs(step) * .012;
    for (const run of runs) {
      const lower = Math.max(1, em * widthOf(run.character) - tracking);
      const upper = Math.max(1, em * widthOf(run.character.toUpperCase()) - tracking);
      const fit = inferRepeats(run.end - run.start, lower, upper);
      score += Math.min(.45, fit.error) / runs.length;
    }
    if (score < best.score) best = { value: em, score };
  }
  return best.value;
}

function countRun(width, lower, upper, crisp) {
  if (!crisp) return inferRepeats(width, lower, upper).count;
  const a = width / lower;
  const b = width / upper;
  const lowerCount = Math.min(320, Math.max(1, Math.round(a)));
  const upperCount = Math.min(320, Math.max(1, Math.round(b)));
  return Math.abs(a - lowerCount) <= Math.abs(b - upperCount) + .065 ? lowerCount : upperCount;
}

export function readEIBlocks(image, widthOf) {
  const lines = readLines(image, widthOf);
  if (!lines.length) throw new Error('No E+I blocks from the current palette found. Try a new E+I PNG or a sharp, straight-on crop of its blocks.');

  const height = median(lines.map(line => line.height));
  const crisp = lines[0].crisp;
  const nominalEm = height / .83;
  const gaps = lines.flatMap(({ runs }) => runs.slice(1).map((run, i) => run.start - runs[i].end)).sort((a, b) => a - b);
  const lowGap = gaps[Math.floor(gaps.length * .2)] ?? 0;
  const tracking = Math.min(lowGap, nominalEm * .3);
  const em = estimateEm(lines, widthOf, nominalEm, tracking);
  const spaceWidth = Math.max(2, em * widthOf(' ') + tracking);
  const lineGaps = lines.slice(1).map((line, index) => line.first - lines[index].first);
  const lineHeight = lineGaps.reduce((min, gap) => Math.min(min, gap), height * 2.05);

  return lines.map(({ runs }, rowIndex) => {
    const lead = rowIndex ? '\n'.repeat(Math.min(20, Math.max(1, Math.round(lineGaps[rowIndex - 1] / lineHeight)))) : '';
    return lead + runs.map((run, index) => {
      const gap = index ? run.start - runs[index - 1].end - tracking : 0;
      const spaces = gap >= spaceWidth * (crisp ? .48 : .58) ? Math.min(40, Math.max(1, Math.round(gap / spaceWidth))) : 0;
      const lower = Math.max(1, em * widthOf(run.character) - tracking);
      const upper = Math.max(1, em * widthOf(run.character.toUpperCase()) - tracking);
      const nextGap = index + 1 < runs.length ? runs[index + 1].start - run.end - tracking : 0;
      const blurLimit = Math.min(3, spaceWidth * .38);
      const recovery = crisp ? 0 : [gap, nextGap].reduce((sum, extra) => sum + (extra > 0 && extra <= blurLimit ? extra / 2 : 0), 0);
      const count = countRun(run.end - run.start + recovery, lower, upper, crisp);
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
