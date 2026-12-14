export const MU = 398600.4418; // km³/s²
export const EARTH_RADIUS = 6378.137; // equatorial reference sphere, km
export const TURN = 2 * Math.PI;
export const norm = ([x, y, z]) => Math.hypot(x, y, z);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const scale = (a, k) => a.map(x => x * k);
export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
const unit = vector => scale(vector, 1 / norm(vector));

// State order is [R, T, N] in km and the rotating frame derivatives in km/s.
export function hill(initial, n, t) {
  const [x, y, z] = initial.position;
  const [u, v, w] = initial.velocity;
  const nt = n * t;
  const s = Math.sin(nt);
  const c = Math.cos(nt);
  const d = 2 * Math.sin(nt / 2) ** 2;
  return {
    position: [x + 3 * d * x + (s * u + 2 * d * v) / n,
      y + 6 * (s - nt) * x + (-2 * d * u + (4 * s - 3 * nt) * v) / n,
      c * z + s * w / n],
    velocity: [3 * n * s * x + c * u + 2 * s * v,
      -6 * n * d * x - 2 * s * u + (1 - 4 * d) * v,
      -n * s * z + c * w]
  };
}

export function chiefOrbit({ altitude, eccentricity: e, anomaly }) {
  const a = (EARTH_RADIUS + altitude) / (1 - e);
  const p = a * (1 - e * e);
  const f = anomaly * Math.PI / 180;
  const radius = p / (1 + e * Math.cos(f));
  return {
    position: [radius * Math.cos(f), radius * Math.sin(f), 0],
    velocity: scale([-Math.sin(f), e + Math.cos(f), 0], Math.sqrt(MU / p)),
    period: TURN * Math.sqrt(a ** 3 / MU)
  };
}

function frame(chief) {
  const h = cross(chief.position, chief.velocity);
  const radial = unit(chief.position);
  const normal = unit(h);
  const axes = [radial, cross(normal, radial), normal];
  return { axes, omega: scale(normal, norm(h) / norm(chief.position) ** 2) };
}

export function toInertial(chief, relative) {
  const { axes, omega } = frame(chief);
  const inertial = local => axes.reduce((sum, axis, i) => add(sum, scale(axis, local[i])), [0, 0, 0]);
  const offset = inertial(relative.position);
  return {
    position: add(chief.position, offset),
    velocity: add(chief.velocity, add(inertial(relative.velocity), cross(omega, offset)))
  };
}

export function toRelative(chief, deputy) {
  const { axes, omega } = frame(chief);
  const offset = sub(deputy.position, chief.position);
  const derivative = sub(sub(deputy.velocity, chief.velocity), cross(omega, offset));
  return { position: axes.map(axis => dot(offset, axis)), velocity: axes.map(axis => dot(derivative, axis)) };
}

// Exact elliptic two-body propagation. Cache the orbital plane and epoch
// anomaly once, then solve Kepler's equation at each requested time.
export function ellipticOrbit(initial) {
  const { position: r, velocity: v } = initial;
  const h = cross(r, v);
  const radius = norm(r);
  const eccentricityVector = sub(scale(cross(v, h), 1 / MU), scale(r, 1 / radius));
  const e = norm(eccentricityVector);
  const a = 1 / (2 / radius - dot(v, v) / MU);
  if (!(a > 0) || !(e < 1)) throw new Error('Enter an initial state that yields a bound Earth orbit.');
  const circular = e < 1e-12;
  const p = circular ? unit(r) : unit(eccentricityVector);
  const q = cross(unit(h), p);
  const beta = Math.sqrt(1 - e * e);
  const n = Math.sqrt(MU / a ** 3);
  const E0 = circular ? 0 : Math.atan2(dot(r, q) / beta, dot(r, p) + a * e);
  const M0 = E0 - e * Math.sin(E0);
  return {
    perigee: a * (1 - e),
    at(t) {
      const M = (M0 + n * t) % TURN;
      let E = M;
      for (let step = 0; step < 24; step++) {
        const correction = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        E -= correction;
        if (Math.abs(correction) < 1e-13) break;
      }
      const cos = Math.cos(E);
      const sin = Math.sin(E);
      const speed = a * n / (1 - e * cos);
      return { position: add(scale(p, a * (cos - e)), scale(q, a * beta * sin)),
        velocity: add(scale(p, -speed * sin), scale(q, speed * beta * cos)) };
    }
  };
}

export function presetStates(name, count, n, formation = {}) {
  const { radial = 8, normal = 5, start = 30, spacing = 360 / count } = formation;
  return Array.from({ length: count }, (_, index) => {
    const phase = (start + index * spacing) * Math.PI / 180;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    if (name === 'train') return { position: [0, 5 + 6 * index, 0], velocity: [0, 0, 0] };
    if (name === 'cross') return { position: [0, 5 + index * 3, 10 * s], velocity: [0, 0, 10 * n * c] };
    if (name === 'drift') return { position: [3 + index * 2, 4 + index * 3, 2 * s], velocity: [0, 0, 2 * n * c] };
    return { position: [radial * c, -2 * radial * s, normal * s], velocity: [-radial * n * s, -2 * radial * n * c, normal * n * c] };
  });
}

export function createDynamics(parameters, initials, model) {
  const chief = chiefOrbit(parameters);
  if (model !== 'two-body' && parameters.eccentricity !== 0) throw new Error('HCW and model comparison require a circular chief.');
  const n = TURN / chief.period;
  const chiefKepler = model === 'hcw' ? null : ellipticOrbit(chief);
  const deputies = chiefKepler ? initials.map((state, index) => {
    const orbit = ellipticOrbit(toInertial(chief, state));
    if (orbit.perigee <= EARTH_RADIUS) throw new Error(`Deputy ${String.fromCharCode(65 + index)} has an osculating orbit that intersects Earth. Adjust its initial state or the chief altitude.`);
    return orbit;
  }) : [];
  return {
    period: chief.period,
    models: model === 'compare' ? ['two-body', 'hcw'] : [model],
    at(t, type = model === 'compare' ? 'two-body' : model) {
      if (type === 'hcw') return initials.map(initial => hill(initial, n, t));
      const currentChief = chiefKepler.at(t);
      return deputies.map(deputy => toRelative(currentChief, deputy.at(t)));
    }
  };
}
