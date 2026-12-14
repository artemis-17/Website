import { colorFor } from './typewriter-palettes.js';
import { createDynamics, chiefOrbit, presetStates, TURN, norm } from './orbit-physics.js';
import { drawScene, freshCamera, sizeCanvas } from './orbit-drawing.js';

const type = document.getElementById('ink-preview');
const orbit = document.getElementById('orbit-preview');
const chief = { altitude: 500, eccentricity: 0, anomaly: 0 };
const model = createDynamics(chief, presetStates('formation', 3, TURN / chiefOrbit(chief).period), 'hcw');
const paths = Array.from({ length: 3 }, () => []);
for (let i = 0; i <= 150; i++) model.at(model.period * i / 150).forEach((state, index) => paths[index].push(state.position));
const extent = Math.max(...paths.flat().map(norm));

function printSpecimen() {
  const frame = sizeCanvas(type);
  if (!frame) return;
  const { context, width, height } = frame;
  const step = width / 31;
  context.fillStyle = '#efece0';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#fbf9ef';
  context.fillRect(width * .12, height * .145, width * .76, height * .71);
  context.font = `${step * 1.05}px Georgia, serif`;
  ['Color is a form of', 'handwriting.', '', 'Each letter leaves a trace.'].forEach((line, row) => {
    let cursor = width * .227;
    for (const character of line) {
      const advance = context.measureText(character).width;
      if (character !== ' ') {
        context.fillStyle = colorFor(character, 'Sunset', {});
        context.fillRect(cursor, height * .305 + row * step * 1.45, advance + .2, step * .84);
      }
      cursor += advance;
    }
  });
}

function plotSpecimen() {
  const frame = sizeCanvas(orbit);
  if (!frame) return;
  const camera = { ...freshCamera(), yaw: -1.13, pitch: .69, zoom: 1.08 };
  drawScene(frame.context, frame.width, frame.height, { camera, extent, curves: [paths],
    snapshots: [model.at(model.period * .28)], timeRatio: .28, options: { orbits: true, trails: true, axes: true, scale: false } });
}

new ResizeObserver(printSpecimen).observe(type);
new ResizeObserver(plotSpecimen).observe(orbit);
