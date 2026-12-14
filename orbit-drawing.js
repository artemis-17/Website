import { cross, dot, add, scale, norm } from './orbit-physics.js';

export const deputyColors = ['#ffb77e', '#75e1d1', '#b2b4ff', '#eaa0cf'];
export const chiefColor = '#e5eeff';
export const deputyName = index => String.fromCharCode(65 + index);
export const freshCamera = () => ({ yaw: -.87, pitch: .68, zoom: 1, view: 'oblique', projection: 'orthographic' });

function basis(camera) {
  if (camera.view === 'rt') return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (camera.view === 'rn') return [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
  if (camera.view === 'tn') return [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
  const { yaw, pitch } = camera;
  const depth = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)];
  const horizontal = [-Math.sin(yaw), Math.cos(yaw), 0];
  return [horizontal, cross(depth, horizontal), depth];
}

function stroke(context, points) {
  context.beginPath();
  points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
  context.stroke();
}

export function sizeCanvas(canvas, height) {
  const box = canvas.getBoundingClientRect();
  const width = box.width;
  const h = height ?? box.height;
  if (!width || !h) return null;
  const ratio = Math.min(2, devicePixelRatio || 1);
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(h * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d');
  context.setTransform(pixelWidth / width, 0, 0, pixelHeight / h, 0, 0);
  return { context, width, height: h };
}

function axis(context, project, vector, extent, label, width, height) {
  const tip = project(scale(vector, extent));
  const origin = project([0, 0, 0]);
  if (Math.hypot(tip[0] - origin[0], tip[1] - origin[1]) < 7) return;
  context.strokeStyle = '#607392';
  context.lineWidth = 1;
  context.setLineDash([2, 4]);
  stroke(context, [project(scale(vector, -extent * .42)), origin]);
  context.setLineDash([]);
  stroke(context, [origin, tip]);
  for (let i = 1; i < 5; i++) {
    const point = project(scale(vector, extent * i / 5));
    context.beginPath();
    context.arc(point[0], point[1], 1.35, 0, Math.PI * 2);
    context.fillStyle = '#6e83a4';
    context.fill();
  }
  if (tip[0] > 8 && tip[0] < width - 13 && tip[1] > 14 && tip[1] < height - 14) {
    context.fillStyle = '#c0d1ed';
    context.fillText(label, tip[0] + 5, tip[1] - 5);
  }
}

function arrow(context, from, to, color) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 4) return;
  context.strokeStyle = color;
  context.lineWidth = 1.15;
  stroke(context, [from, to]);
  const wing = direction => [to[0] - 5 * Math.cos(angle + direction * .55), to[1] - 5 * Math.sin(angle + direction * .55)];
  stroke(context, [wing(1), to, wing(-1)]);
}

export function drawScene(context, width, height, scene) {
  const { camera, extent, curves, snapshots, timeRatio, options } = scene;
  const [horizontal, vertical, depth] = basis(camera);
  const fit = Math.min(width * .85, height * (camera.view === 'oblique' ? 1.15 : .86)) * camera.zoom / (2 * extent);
  const project = point => {
    const z = dot(point, depth);
    const lens = camera.projection === 'perspective' ? (3.2 * extent) / (3.2 * extent - z) : 1;
    return [width * .5 + dot(point, horizontal) * fit * lens,
      height * .51 - dot(point, vertical) * fit * lens, z];
  };
  const field = '#101a2d';
  context.fillStyle = field;
  context.fillRect(0, 0, width, height);
  // A fixed star field stays still while the chief-centered frame turns.
  context.fillStyle = '#acbfdc';
  for (let i = 1; i <= 38; i++) {
    const x = width * ((i * 137.508) % 100) / 100;
    const y = height * ((i * i * 17.73) % 100) / 100;
    context.globalAlpha = i % 7 === 0 ? .36 : .19;
    const size = i % 7 === 0 ? 1.65 : 1;
    context.fillRect(x, y, size, size);
  }
  context.globalAlpha = 1;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.font = '11px Consolas, monospace';
  context.textBaseline = 'alphabetic';
  if (options.axes) {
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((vector, index) => {
      axis(context, project, vector, extent * .9, 'RTN'[index], width, height);
    });
  }
  for (const [modelIndex, paths] of curves.entries()) {
    for (const [deputy, path] of paths.entries()) {
      context.strokeStyle = deputyColors[deputy];
      if (options.orbits) {
        context.globalAlpha = modelIndex ? .65 : .53;
        context.setLineDash(modelIndex ? [5, 5] : []);
        context.lineWidth = 1.15;
        stroke(context, path.map(project));
      }
      if (options.trails && modelIndex === 0 && timeRatio > 0) {
        const end = Math.ceil((path.length - 1) * timeRatio);
        const start = Math.max(0, end - Math.max(8, Math.round((path.length - 1) / 9)));
        const recent = [...path.slice(start, end), snapshots[0][deputy].position];
        context.globalAlpha = .89;
        context.setLineDash([]);
        context.lineWidth = 2;
        stroke(context, recent.map(project));
      }
    }
  }
  context.setLineDash([]);
  context.globalAlpha = 1;
  const center = project([0, 0, 0]);
  const markers = snapshots.flatMap((states, model) => states.map((state, index) => ({ state, model, index, point: project(state.position) })));
  markers.push({ point: center, model: 0, index: -1 });
  markers.sort((a, b) => a.point[2] - b.point[2]);
  for (const { point, index, model, state } of markers) {
    const [x, y] = point;
    const color = deputyColors[index] ?? chiefColor;
    context.strokeStyle = color;
    context.fillStyle = model ? field : color;
    context.lineWidth = 1.3;
    context.beginPath();
    if (index < 0) {
      context.moveTo(x, y - 5);
      context.lineTo(x + 5, y);
      context.lineTo(x, y + 5);
      context.lineTo(x - 5, y);
      context.closePath();
    } else {
      context.arc(x, y, model ? 3 : 4, 0, Math.PI * 2);
    }
    context.fill();
    context.stroke();
    if (options.vectors && !model && state) arrow(context, point, project(add(state.position, scale(state.velocity, 300))), color);
    if (!model) {
      context.fillStyle = color;
      context.fillText(index < 0 ? 'Chief' : deputyName(index), x + 8, y - 7);
    }
  }
  if (options.scale !== false) {
    context.fillStyle = '#c0d1ed';
    context.fillText('CHIEF-CENTERED RTN', 16, 23);
    if (camera.projection === 'orthographic') {
      const target = Math.max(.01, Math.min(width * .19, 72) / fit);
      const power = 10 ** Math.floor(Math.log10(target));
      const step = [1, 2, 5].filter(candidate => candidate <= target / power).at(-1) * power;
      const x = width - 17;
      context.strokeStyle = '#c0d1ed';
      context.lineWidth = 1;
      stroke(context, [[x - step * fit, height - 23], [x, height - 23]]);
      context.textAlign = 'right';
      context.fillText(`${Number(step.toPrecision(2))} km`, x, height - 29);
      context.textAlign = 'start';
    }
  }
}

export function drawHistory(context, width, height, tracks, ratio) {
  const left = 48;
  const top = 14;
  const plotWidth = Math.max(1, width - left - 12);
  const plotHeight = height - top - 22;
  const distances = tracks.map(path => path.map(norm));
  const maximum = Math.max(1, ...distances.flat());
  const ceiling = Math.ceil(maximum / 5) * 5;
  const bottom = top + plotHeight;
  context.clearRect(0, 0, width, height);
  context.font = '11px Consolas, monospace';
  context.fillStyle = '#b2c1dd';
  context.fillText(`${ceiling} km`, 1, top + 3);
  context.fillText('0 km', 1, bottom + 4);
  context.strokeStyle = '#607392';
  context.lineWidth = 1;
  stroke(context, [[left, top], [left, bottom], [left + plotWidth, bottom]]);
  distances.forEach((values, index) => {
    context.strokeStyle = deputyColors[index];
    stroke(context, values.map((value, point) => [left + point / (values.length - 1) * plotWidth, bottom - value / ceiling * plotHeight]));
  });
  const marker = left + ratio * plotWidth;
  context.strokeStyle = '#91aacd';
  context.setLineDash([3, 3]);
  stroke(context, [[marker, top], [marker, bottom]]);
  context.setLineDash([]);
  context.fillText('time', left, height - 5);
}
