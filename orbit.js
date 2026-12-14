import { createDynamics, chiefOrbit, presetStates, norm, sub, TURN } from './orbit-physics.js';
import { chiefColor, deputyColors, deputyName, drawScene, drawHistory, freshCamera, sizeCanvas } from './orbit-drawing.js';

const element = id => document.getElementById(id);
const canvas = element('orbit-canvas');
const timeline = element('timeline');
const play = element('play');
const form = element('initial-form');
const preset = element('preset');
const model = element('model');
const deputyFields = element('initial-deputies');
const defaults = { altitude: 500, eccentricity: 0, anomaly: 0, duration: 1, count: 3, preset: 'formation', model: 'compare' };
const formationFields = ['radial-amplitude', 'cross-amplitude', 'first-phase', 'phase-spacing'];
const limits = { position: 30, velocity: 75 };
const camera = freshCamera();
const active = { configuration: defaults, initials: [], dynamics: null, curves: [], extent: 1, end: 1, time: 0 };
let running = false;
let lastFrame = 0;
let frame = 0;
let dirtyInitials = false;

function formConfiguration() {
  return { altitude: element('altitude').valueAsNumber, eccentricity: element('eccentricity').valueAsNumber,
    anomaly: element('anomaly').valueAsNumber, duration: Number(element('duration').value), count: Number(element('deputy-count').value) };
}

function formation() {
  const [radial, normal, start, spacing] = formationFields.map(id => element(id).valueAsNumber);
  return { radial, normal, start, spacing };
}

function setFormationReadouts() {
  formationFields.forEach((id, index) => {
    document.querySelector(`output[for="${id}"]`).value = `${element(id).value}${index < 2 ? ' km' : '°'}`;
  });
}

function presetInitials(config, name = config.preset) {
  return presetStates(name, config.count, TURN / chiefOrbit(config).period, formation());
}

function displayInitials(initials) {
  deputyFields.replaceChildren(...initials.map((state, index) => {
    const group = document.createElement('fieldset');
    const name = document.createElement('legend');
    name.textContent = `Deputy ${deputyName(index)}`;
    group.append(name);
    const components = [...state.position, ...state.velocity.map(value => value * 1000)];
    components.forEach((value, component) => {
      const label = document.createElement('label');
      const axis = ['R', 'T', 'N'][component % 3];
      const limit = component < 3 ? limits.position : limits.velocity;
      label.textContent = component < 3 ? `${axis} (km)` : `V${axis} (m/s)`;
      const input = document.createElement('input');
      input.type = 'number';
      input.min = -limit;
      input.max = limit;
      input.step = 'any';
      input.required = true;
      input.value = Number(value.toFixed(6));
      label.append(input);
      group.append(label);
    });
    return group;
  }));
}

function readInitials() {
  return [...deputyFields.querySelectorAll('fieldset')].map(group => {
    const values = [...group.querySelectorAll('input')].map(input => input.valueAsNumber);
    return { position: values.slice(0, 3), velocity: values.slice(3).map(value => value / 1000) };
  });
}

function syncForm(config, initials) {
  for (const [id, name] of [['altitude', 'altitude'], ['eccentricity', 'eccentricity'], ['anomaly', 'anomaly'], ['duration', 'duration'], ['deputy-count', 'count']]) {
    element(id).value = config[name];
  }
  displayInitials(initials);
  dirtyInitials = false;
}

function stop() {
  running = false;
  lastFrame = 0;
  play.textContent = 'Play';
  play.setAttribute('aria-pressed', 'false');
}

function setError(message) {
  const target = element('orbit-error');
  target.hidden = !message;
  target.textContent = message ? `${message} The last valid simulation is still shown.` : '';
}

function apply(config, initials) {
  let dynamics;
  try {
    dynamics = createDynamics(config, initials, config.model);
  } catch (error) {
    setError(error.message);
    return false;
  }
  const end = dynamics.period * config.duration;
  const intervals = 180 * config.duration;
  let extent = 2;
  const curves = dynamics.models.map(type => {
    const lines = initials.map(() => []);
    for (let point = 0; point <= intervals; point++) {
      dynamics.at(end * point / intervals, type).forEach((state, index) => {
        lines[index].push(state.position);
        extent = Math.max(extent, norm(state.position));
      });
    }
    return lines;
  });
  Object.assign(active, { configuration: config, initials, dynamics, curves, extent, end, time: 0 });
  timeline.max = end;
  model.value = config.model;
  for (const option of model.options) option.disabled = config.eccentricity !== 0 && option.value !== 'two-body';
  preset.value = config.preset;
  element('formation-controls').hidden = config.preset !== 'formation';
  element('period').textContent = `Chief period ${(dynamics.period / 60).toFixed(2)} min`;
  stop();
  setError('');
  refreshLegend();
  requestFrame();
  return true;
}

function refreshLegend() {
  const labels = ['Chief', ...active.initials.map((_, index) => `Deputy ${deputyName(index)}`)];
  const items = labels.map((text, index) => {
    const item = document.createElement('span');
    const marker = document.createElement('i');
    marker.style.setProperty('--marker', deputyColors[index - 1] ?? chiefColor);
    marker.classList.toggle('chief-marker', index === 0);
    item.append(marker, text);
    return item;
  });
  if (active.dynamics.models.length > 1) {
    const types = document.createElement('span');
    types.className = 'model-legend';
    types.innerHTML = '<i></i> Two-body <i class="dashed"></i> HCW';
    items.push(types);
  }
  element('orbit-legend').replaceChildren(...items);
  const rows = active.initials.map((_, index) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = deputyName(index);
    heading.style.color = deputyColors[index];
    row.append(heading, ...Array.from({ length: 3 }, () => document.createElement('td')));
    return row;
  });
  element('state-rows').replaceChildren(...rows);
  element('state-model').textContent = active.configuration.model === 'hcw' ? 'Hill–Clohessy–Wiltshire state' : 'Nonlinear two-body state';
}

function separation(states) {
  let minimum = Infinity;
  let pair = '';
  states.forEach((first, index) => {
    for (let other = index + 1; other < states.length; other++) {
      const distance = norm(sub(first.position, states[other].position));
      if (distance < minimum) {
        minimum = distance;
        pair = `${deputyName(index)}–${deputyName(other)}`;
      }
    }
  });
  return pair ? `Closest deputies ${pair} · ${minimum.toFixed(2)} km` : '';
}

function sceneState() {
  return { camera, extent: active.extent, curves: active.curves, timeRatio: active.time / active.end,
    snapshots: active.dynamics.models.map(type => active.dynamics.at(active.time, type)),
    options: { orbits: element('show-orbits').checked, trails: element('show-trails').checked,
      axes: element('show-axes').checked, vectors: element('show-vectors').checked } };
}

function render() {
  if (!active.dynamics) return;
  const scene = sceneState();
  const screen = sizeCanvas(canvas);
  if (screen) drawScene(screen.context, screen.width, screen.height, scene);
  if (element('range-history').open) {
    const history = sizeCanvas(element('history-canvas'));
    if (history) drawHistory(history.context, history.width, history.height, scene.curves[0], scene.timeRatio);
  }
  timeline.value = active.time;
  timeline.setAttribute('aria-valuetext', `${(active.time / 60).toFixed(2)} minutes`);
  element('clock').value = `${(active.time / 60).toFixed(2)} / ${(active.end / 60).toFixed(2)} min`;
  const [primary, comparison] = scene.snapshots;
  element('separation').textContent = separation(primary);
  const difference = comparison && Math.max(...primary.map((state, index) => norm(sub(state.position, comparison[index].position))));
  element('model-difference').textContent = comparison ? `Largest model offset ${(difference * 1000).toFixed(1)} m` : '';
  const tuple = vector => vector.map(value => Math.abs(value) < .005 ? '0.00' : value.toFixed(2)).join(' / ');
  primary.forEach((state, index) => {
    const cells = element('state-rows').children[index].cells;
    cells[1].textContent = tuple(state.position);
    cells[2].textContent = tuple(state.velocity.map(value => value * 1000));
    cells[3].textContent = norm(state.position).toFixed(2);
  });
}

function tick(now) {
  frame = 0;
  if (running) {
    if (lastFrame) active.time = Math.min(active.end, active.time + (now - lastFrame) / 1000 * active.dynamics.period / 20 * Number(element('speed').value));
    lastFrame = now;
    if (active.time >= active.end) stop();
  }
  render();
  if (running) requestFrame();
}

function requestFrame() {
  if (!frame) frame = requestAnimationFrame(tick);
}

play.addEventListener('click', () => {
  if (running) {
    stop();
  } else {
    if (active.time >= active.end) active.time = 0;
    running = true;
    play.textContent = 'Pause';
    play.setAttribute('aria-pressed', 'true');
  }
  requestFrame();
});
element('restart').addEventListener('click', () => { active.time = 0; lastFrame = 0; requestFrame(); });
timeline.addEventListener('input', () => { stop(); active.time = timeline.valueAsNumber; requestFrame(); });
document.addEventListener('visibilitychange', () => { lastFrame = 0; });

preset.addEventListener('change', () => {
  const configuration = { ...active.configuration, preset: preset.value };
  const initials = preset.value === 'custom' ? active.initials : presetInitials(configuration);
  if (apply(configuration, initials)) syncForm(configuration, initials);
  else preset.value = active.configuration.preset;
  if (configuration.preset === 'custom') element('initial-controls').open = true;
});
model.addEventListener('change', () => {
  if (!apply({ ...active.configuration, model: model.value }, active.initials)) model.value = active.configuration.model;
});

formationFields.forEach(id => element(id).addEventListener('input', () => {
  setFormationReadouts();
  const config = active.configuration;
  const initials = presetInitials(config, 'formation');
  if (apply(config, initials)) syncForm(config, initials);
}));
deputyFields.addEventListener('input', () => { dirtyInitials = true; });
element('deputy-count').addEventListener('change', () => {
  const config = { ...active.configuration, count: Number(element('deputy-count').value) };
  const previous = readInitials();
  const extra = presetInitials(config, config.preset === 'custom' ? 'formation' : config.preset);
  displayInitials(extra.map((initial, index) => (dirtyInitials || config.preset === 'custom') && previous[index] ? previous[index] : initial));
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const config = { ...active.configuration, ...formConfiguration() };
  if (config.eccentricity !== 0) config.model = 'two-body';
  if (dirtyInitials) config.preset = 'custom';
  const initials = config.preset === 'custom' ? readInitials() : presetInitials(config);
  if (apply(config, initials)) syncForm(config, initials);
});

function zoom(factor) {
  camera.zoom = Math.min(4, Math.max(.45, camera.zoom * factor));
  requestFrame();
}

const planeAngles = { rt: [0, Math.PI / 2 - .015], rn: [-Math.PI / 2, 0], tn: [0, 0] };
function turn(dx, dy) {
  if (planeAngles[camera.view]) [camera.yaw, camera.pitch] = planeAngles[camera.view];
  camera.view = 'free';
  element('view').value = 'free';
  camera.yaw += dx;
  camera.pitch = Math.min(1.55, Math.max(-1.55, camera.pitch + dy));
  requestFrame();
}

let drag;
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  drag = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!drag || !event.isPrimary) return;
  turn((drag.x - event.clientX) * .009, (event.clientY - drag.y) * .009);
  drag = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('lostpointercapture', () => { drag = null; });
canvas.addEventListener('keydown', event => {
  const move = { ArrowLeft: [.11, 0], ArrowRight: [-.11, 0], ArrowUp: [0, .11], ArrowDown: [0, -.11] }[event.key];
  if (move) turn(...move);
  else if (['+', '='].includes(event.key)) zoom(1.22);
  else if (event.key === '-') zoom(1 / 1.22);
  else return;
  event.preventDefault();
});
element('view').addEventListener('change', () => {
  const fresh = freshCamera();
  Object.assign(camera, { yaw: fresh.yaw, pitch: fresh.pitch, view: element('view').value });
  requestFrame();
});
element('projection').addEventListener('change', event => { camera.projection = event.target.value; requestFrame(); });
element('zoom-in').addEventListener('click', () => zoom(1.22));
element('zoom-out').addEventListener('click', () => zoom(1 / 1.22));
element('camera-reset').addEventListener('click', () => {
  Object.assign(camera, freshCamera());
  element('view').value = camera.view;
  element('projection').value = camera.projection;
  requestFrame();
});
for (const id of ['show-orbits', 'show-trails', 'show-axes', 'show-vectors']) element(id).addEventListener('change', requestFrame);
element('range-history').addEventListener('toggle', requestFrame);
new ResizeObserver(requestFrame).observe(canvas);

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

element('export-image').addEventListener('click', () => {
  const bounds = canvas.getBoundingClientRect();
  const image = document.createElement('canvas');
  image.width = Math.round(bounds.width * 2);
  image.height = Math.round(bounds.height * 2);
  const context = image.getContext('2d');
  context.scale(image.width / bounds.width, image.height / bounds.height);
  drawScene(context, bounds.width, bounds.height, sceneState());
  image.toBlob(blob => {
    element('orbit-export-status').textContent = blob ? `PNG prepared · ${image.width} × ${image.height} px` : 'The PNG could not be created.';
    if (blob) download(blob, 'relative-orbit.png');
  });
});

element('export-trajectory').addEventListener('click', () => {
  const { configuration: config, dynamics, end } = active;
  const intervals = 180 * config.duration;
  const csv = ['model,deputy,t_s,r_km,t_km,n_km,vr_m_s,vt_m_s,vn_m_s,chief_range_km,chief_perigee_altitude_km,chief_eccentricity,chief_initial_true_anomaly_deg'];
  for (const type of dynamics.models) {
    for (let step = 0; step <= intervals; step++) {
      const time = end * step / intervals;
      dynamics.at(time, type).forEach(({ position, velocity }, index) => {
        csv.push([type, deputyName(index), ...[time, ...position, ...velocity.map(value => value * 1000), norm(position)].map(value => value.toFixed(8)),
          config.altitude, config.eccentricity, config.anomaly].join(','));
      });
    }
  }
  download(new Blob([csv.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'relative-orbit.csv');
  element('orbit-export-status').textContent = `CSV prepared · ${csv.length - 1} state samples`;
});

setFormationReadouts();
const initials = presetInitials(defaults);
apply(defaults, initials);
syncForm(defaults, initials);
