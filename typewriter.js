import { colorFor, groups, paletteStops } from './typewriter-palettes.js';
import { attachEIText, decodeEIImage, eiInk, eiName, eiStops } from './typewriter-ei.js?v=3';

const defaults = {
  text: 'Color is a form of handwriting.\n\n  Each letter leaves a trace.\n  Each space lets it breathe.',
  palette: 'Cloud', custom: {}, view: 'colors', size: 30, tracking: 0, leading: 10,
  margin: 38, align: 'left', background: '#fffdf6', scale: '2', crop: 'page', transparent: false
};
const storageKey = 'chromatic-typewriter-v1';
const paper = document.getElementById('paper');
const editor = document.getElementById('composition');
const mirror = document.getElementById('mirror');
const artwork = document.getElementById('artwork');
const count = document.getElementById('character-count');
const legend = document.getElementById('legend-groups');
const customCharacter = document.getElementById('custom-character');
const customColor = document.getElementById('custom-color');
const exportButton = document.getElementById('export');
const exportStatus = document.getElementById('export-status');
const paletteControl = document.getElementById('palette');
const decodeButton = document.getElementById('ei-decode');
const decodePanel = document.getElementById('ei-decode-panel');
const imageInput = document.getElementById('ei-image');
const decodedText = document.getElementById('ei-result');
const decodeStatus = document.getElementById('ei-decoder-status');
const copyButton = document.getElementById('ei-copy');
const settings = [...document.querySelectorAll('[data-setting]')];
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const state = { ...defaults };
const hex = /^#[\da-f]{6}$/i;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
  for (const key of Object.keys(defaults)) {
    if (typeof saved[key] === typeof defaults[key] && saved[key] !== null) state[key] = saved[key];
  }
  state.custom = Object.fromEntries(Object.entries(state.custom).filter(([, value]) => typeof value === 'string' && hex.test(value)));
} catch {
  // A blocked storage area must not prevent composing or exporting.
}
if (!['colors', 'text'].includes(state.view)) state.view = defaults.view;
if (state.palette === eiName) state.palette = defaults.palette;
let publicPalette = state.palette;
let publicView = state.view;
let decodeOpen = false;
let decodeRequest = 0;

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ ...state, palette: publicPalette, view: publicView })); } catch { /* Private browsing or full storage. */ }
}

function setControl(control) {
  const key = control.dataset.setting;
  if (control.type === 'checkbox') {
    control.checked = state[key];
  } else {
    control.value = state[key];
    if (!control.value) control.value = defaults[key];
    state[key] = control.type === 'range' ? control.valueAsNumber : control.value;
  }
  if (control.type === 'range') document.querySelector(`output[for="${control.id}"]`).value = `${state[key]} px`;
}

const ink = character => state.palette === eiName ? eiInk(character).ink : colorFor(character, state.palette, state.custom);
const selectedCharacter = () => [...segmenter.segment(customCharacter.value.trim())][0]?.segment.normalize('NFC');

function refreshPalette() {
  const custom = state.palette === 'Custom';
  document.getElementById('custom-ink').hidden = !custom;
  customColor.disabled = !selectedCharacter();
  if (selectedCharacter()) customColor.value = ink(selectedCharacter());
  const colors = state.palette === eiName ? eiStops : custom ? [...'aemrx!?490'].map(ink) : paletteStops(state.palette);
  document.getElementById('palette-strip').replaceChildren(...colors.map(color => {
    const sample = document.createElement('span');
    sample.style.backgroundColor = color;
    return sample;
  }));
  const legendGroups = state.palette === eiName ? { ...groups, Uppercase: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] } : groups;
  legend.replaceChildren(...Object.entries(legendGroups).map(([name, characters]) => {
    const group = document.createElement('section');
    group.className = 'legend-group';
    const heading = document.createElement('h3');
    heading.textContent = name;
    const list = document.createElement('ul');
    list.className = 'legend-key';
    for (const character of characters) {
      const item = document.createElement('li');
      const chip = document.createElement(custom ? 'button' : 'span');
      chip.className = 'legend-chip';
      chip.title = `${character} · ${ink(character)}`;
      if (custom) {
        chip.type = 'button';
        chip.dataset.character = character;
        chip.setAttribute('aria-label', `Edit color for ${character}`);
        chip.setAttribute('aria-pressed', String(character === selectedCharacter()));
      }
      const color = document.createElement('span');
      color.style.backgroundColor = ink(character);
      color.setAttribute('aria-hidden', 'true');
      chip.append(color, character);
      item.append(chip);
      list.append(item);
    }
    group.append(heading, list);
    return group;
  }));
}

function selectCharacter() {
  const character = selectedCharacter();
  customColor.disabled = !character;
  if (character) customColor.value = ink(character);
  legend.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.character === character));
  });
}

customCharacter.addEventListener('input', selectCharacter);
customCharacter.addEventListener('change', () => { customCharacter.value = selectedCharacter() ?? ''; });
legend.addEventListener('click', event => {
  const chip = event.target.closest('[data-character]');
  if (!chip) return;
  customCharacter.value = chip.dataset.character;
  selectCharacter();
  customColor.focus();
});
customColor.addEventListener('input', () => {
  const character = selectedCharacter();
  if (!character) return;
  state.custom[character] = customColor.value;
  refreshPalette();
  update();
});

function paperInk() {
  const channels = state.background.slice(1).match(/../g).map(pair => {
    const value = parseInt(pair, 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  return luminance > .179 ? '#000000' : '#ffffff';
}

function refreshPaper() {
  const hasDecoder = state.palette === eiName;
  if (!hasDecoder) decodeOpen = false;
  decodeButton.hidden = !hasDecoder;
  decodeButton.setAttribute('aria-pressed', String(decodeOpen));
  decodePanel.hidden = !decodeOpen;
  paper.hidden = decodeOpen;
  document.querySelector('.paper-caption').hidden = decodeOpen;
  document.querySelector('.paper-actions').hidden = decodeOpen;
  if (decodeOpen) exportStatus.textContent = '';
  const variables = {
    sheet: state.background, 'paper-ink': paperInk(), alignment: state.align,
    size: `${state.size}px`, tracking: `${state.tracking}px`,
    line: `${state.size + state.leading + 5}px`, margin: `min(${state.margin}px, 22%)`
  };
  for (const [key, value] of Object.entries(variables)) paper.style.setProperty(`--${key}`, value);
  editor.classList.toggle('color-view', state.view === 'colors');
  artwork.hidden = state.view === 'text';
  document.querySelectorAll('[data-view]').forEach(button => {
    button.setAttribute('aria-pressed', String(!decodeOpen && button.dataset.view === state.view));
  });
}

let layoutCache;
function measure() {
  const width = paper.clientWidth;
  const key = [width, state.size, state.tracking, state.leading, state.margin, state.align, state.text];
  if (layoutCache?.key.every((value, index) => value === key[index])) return layoutCache;
  // The mirror wraps with the same native text layout as the textarea. The end
  // marker preserves the height of a final empty line without adding an advance.
  const text = document.createTextNode(state.text + (state.text.endsWith('\n') || !state.text ? '\u200b' : ''));
  mirror.dir = getComputedStyle(editor).direction;
  mirror.replaceChildren(text);
  const origin = mirror.getBoundingClientRect();
  const metrics = getComputedStyle(mirror);
  const margin = parseFloat(metrics.paddingLeft);
  const range = document.createRange();
  const marks = [];
  let characters = 0;
  for (const { segment, index } of segmenter.segment(state.text)) {
    characters++;
    if (/^\s+$/u.test(segment)) continue;
    range.setStart(text, index);
    range.setEnd(text, index + segment.length);
    const box = range.getBoundingClientRect();
    if (box.width <= 0) continue;
    const blockHeight = Math.round(state.size * .83);
    marks.push({ character: segment, x: box.left - origin.left, y: box.top - origin.top + (box.height - blockHeight) / 2,
      width: Math.max(1, box.width - state.tracking), height: blockHeight, middle: box.top - origin.top + box.height / 2 });
  }
  layoutCache = { key, width, height: paper.clientHeight, margin, family: metrics.fontFamily, marks, characters };
  return layoutCache;
}

function draw(context, layout, mode) {
  const colors = new Map();
  let previousCharacter;
  let alternateEdge = false;
  if (mode === 'text') {
    context.font = `${state.size}px ${layout.family}`;
    context.fontKerning = 'none';
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    context.fillStyle = paperInk();
  }
  for (const mark of layout.marks) {
    if (mode === 'text') {
      context.fillText(mark.character, mark.x, mark.middle);
    } else if (state.palette === eiName) {
      const color = eiInk(mark.character);
      const edgeHeight = Math.min(mark.height * .25, Math.max(2, mark.height * .12));
      const width = mark.width + (state.tracking === 0 ? .2 : 0);
      alternateEdge = mark.character === previousCharacter && !alternateEdge;
      previousCharacter = mark.character;
      context.fillStyle = color.ink;
      context.fillRect(mark.x, mark.y, width, mark.height);
      context.fillStyle = alternateEdge ? color.alternateEdge : color.edge;
      context.fillRect(mark.x, mark.y + mark.height - edgeHeight, width, edgeHeight);
    } else {
      if (!colors.has(mark.character)) colors.set(mark.character, ink(mark.character));
      context.fillStyle = colors.get(mark.character);
      context.fillRect(mark.x, mark.y, mark.width + (state.tracking === 0 ? .2 : 0), mark.height);
    }
  }
}

function render() {
  if (decodeOpen) return;
  const layout = measure();
  count.value = `${layout.characters} ${layout.characters === 1 ? 'character' : 'characters'}`;
  if (state.view === 'text' || !layout.width) return;
  const dpr = Math.min(devicePixelRatio || 1, 2, 8192 / Math.max(layout.width, layout.height), Math.sqrt(12000000 / (layout.width * layout.height)));
  artwork.width = Math.max(1, Math.round(layout.width * dpr));
  artwork.height = Math.max(1, Math.round(layout.height * dpr));
  const context = artwork.getContext('2d');
  context.scale(artwork.width / layout.width, artwork.height / layout.height);
  draw(context, layout, 'colors');
}

let frame;
let saveTimer;
function requestRender() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(render);
}
function update() {
  requestRender();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = undefined; save(); }, 180);
}

for (const control of settings) {
  setControl(control);
  control.addEventListener('input', () => {
    const wasEI = state.palette === eiName;
    state[control.dataset.setting] = control.type === 'checkbox' ? control.checked : control.type === 'range' ? control.valueAsNumber : control.value;
    setControl(control);
    if (control.id === 'palette') {
      if (state.palette !== eiName) {
        publicPalette = state.palette;
        if (wasEI) state.view = publicView;
      }
      refreshPalette();
    }
    refreshPaper();
    update();
  });
}
publicPalette = state.palette;
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
  decodeOpen = false;
  state.view = button.dataset.view;
  if (state.palette !== eiName) publicView = state.view;
  refreshPaper();
  update();
}));
document.getElementById('ei-unlock').addEventListener('click', event => {
  event.currentTarget.hidden = true;
  paletteControl.add(new Option(eiName, eiName));
  paletteControl.value = eiName;
  state.view = 'colors';
  paletteControl.dispatchEvent(new Event('input'));
  paletteControl.focus({ preventScroll: true });
}, { once: true });
decodeButton.addEventListener('click', () => {
  if (state.palette !== eiName) return;
  decodeOpen = true;
  refreshPaper();
  imageInput.focus();
});
imageInput.addEventListener('change', async () => {
  const file = imageInput.files[0];
  if (!file || state.palette !== eiName) return;
  const request = ++decodeRequest;
  decodedText.value = '';
  copyButton.disabled = true;
  decodeStatus.textContent = 'Reading image…';
  try {
    const result = await decodeEIImage(file);
    if (request !== decodeRequest) return;
    decodedText.value = result.text;
    copyButton.disabled = !result.text;
    decodeStatus.textContent = result.exact ? 'Recovered the original text.' : 'Recovered visible blocks. Check spacing and line breaks against the image.';
  } catch (error) {
    if (request === decodeRequest) decodeStatus.textContent = error.message;
  } finally {
    if (request === decodeRequest) imageInput.value = '';
  }
});
copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(decodedText.value);
    decodeStatus.textContent = 'Copied.';
  } catch {
    decodedText.focus();
    decodedText.select();
    decodeStatus.textContent = 'Text selected. Use your device’s copy command.';
  }
});
editor.addEventListener('input', () => { state.text = editor.value; update(); });
document.getElementById('clear-page').addEventListener('click', () => {
  editor.focus();
  editor.select();
  // A native edit makes clearing part of the same undo history as typing.
  if (!document.execCommand('delete') && editor.value) {
    editor.setRangeText('', 0, editor.value.length, 'start');
    editor.dispatchEvent(new Event('input'));
  }
});

function exportBounds(layout) {
  if (state.crop === 'page') return { x: 0, y: 0, width: layout.width, height: layout.height };
  if (!layout.marks.length) throw new Error('Type something before exporting a tight crop.');
  const bounds = layout.marks.reduce((box, mark) => ({
    left: Math.min(box.left, mark.x), top: Math.min(box.top, mark.y),
    right: Math.max(box.right, mark.x + mark.width), bottom: Math.max(box.bottom, mark.y + mark.height)
  }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  const padding = layout.margin + (state.view === 'text' ? Math.ceil(state.size * .28) : 1);
  const x = Math.floor(bounds.left - padding);
  const y = Math.floor(bounds.top - padding);
  return { x, y, width: Math.ceil(bounds.right + padding) - x, height: Math.ceil(bounds.bottom + padding) - y };
}

exportButton.addEventListener('click', async () => {
  if (decodeOpen) return;
  exportStatus.textContent = '';
  exportButton.disabled = true;
  try {
    const layout = measure();
    const bounds = exportBounds(layout);
    const scale = Number(state.scale);
    const image = document.createElement('canvas');
    const width = bounds.width * scale;
    const height = bounds.height * scale;
    if (Math.max(width, height) > 16384 || width * height > 32000000) {
      throw new Error('This image is too large. Try a lower resolution or a tighter crop.');
    }
    image.width = width;
    image.height = height;
    const context = image.getContext('2d');
    if (!state.transparent) {
      context.fillStyle = state.background;
      context.fillRect(0, 0, width, height);
    }
    context.scale(scale, scale);
    context.translate(-bounds.x, -bounds.y);
    draw(context, layout, state.view);
    const originalText = state.palette === eiName && state.view === 'colors' ? state.text : null;
    let blob = await new Promise(resolve => image.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The PNG could not be created. Try a lower resolution.');
    if (originalText !== null) blob = await attachEIText(blob, originalText);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chromatic-typewriter-${scale}x.png`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    exportStatus.textContent = `PNG exported · ${width} × ${height} px`;
  } catch (error) {
    exportStatus.textContent = error.message;
  } finally {
    exportButton.disabled = false;
  }
});

window.addEventListener('pagehide', () => { if (saveTimer !== undefined) save(); });
new ResizeObserver(requestRender).observe(paper);
editor.value = state.text;
refreshPaper();
refreshPalette();
render();
