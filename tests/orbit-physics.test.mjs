import test from 'node:test';
import assert from 'node:assert/strict';
import { add, sub, scale, norm, cross, dot, MU, TURN, chiefOrbit, hill, ellipticOrbit, toInertial, toRelative, createDynamics, presetStates } from '../orbit-physics.js';

function near(actual, expected, tolerance) {
  assert.ok(norm(sub(actual, expected)) < tolerance, `${actual} differs from ${expected} by more than ${tolerance}`);
}

// Independent RK4 integration of an arbitrary six-component state derivative.
function integrate(initial, duration, maximumStep, derivative) {
  const count = Math.ceil(duration / maximumStep);
  const dt = duration / count;
  let state = initial;
  for (let index = 0; index < count; index++) {
    const k1 = derivative(state);
    const k2 = derivative(add(state, scale(k1, dt / 2)));
    const k3 = derivative(add(state, scale(k2, dt / 2)));
    const k4 = derivative(add(state, scale(k3, dt)));
    state = add(state, scale(add(add(k1, k4), scale(add(k2, k3), 2)), dt / 6));
  }
  return state;
}

function inertialDerivative(state) {
  const position = state.slice(0, 3);
  return [...state.slice(3), ...scale(position, -MU / norm(position) ** 3)];
}

test('HCW has the expected closed ellipse, phase progression, and period', () => {
  const chief = chiefOrbit({ altitude: 500, eccentricity: 0, anomaly: 0 });
  const n = TURN / chief.period;
  const initial = { position: [8, 0, 0], velocity: [0, -16 * n, 5 * n] };
  const quarter = hill(initial, n, chief.period / 4);
  const full = hill(initial, n, chief.period);
  near(quarter.position, [0, -16, 5], 1e-11);
  near(quarter.velocity, [-8 * n, 0, 0], 1e-13);
  near(full.position, initial.position, 1e-11);
  near(full.velocity, initial.velocity, 1e-13);
});

test('HCW agrees with independently integrated linear dynamics for arbitrary initial conditions', () => {
  const n = .0011;
  const initial = { position: [5, -3, 9], velocity: [.004, .006, -.002] };
  const time = 8321;
  const reference = integrate([...initial.position, ...initial.velocity], time, 1, ([x, , z, vx, vy, vz]) => [vx, vy, vz,
    3 * n * n * x + 2 * n * vy, -2 * n * vx, -n * n * z]);
  const result = hill(initial, n, time);
  near(result.position, reference.slice(0, 3), 1e-7);
  near(result.velocity, reference.slice(3), 1e-10);
});

test('elliptic Kepler solution agrees with inertial RK4 and conserves energy and angular momentum', () => {
  const initial = chiefOrbit({ altitude: 500, eccentricity: .27, anomaly: 117 });
  const time = initial.period * 1.63;
  const reference = integrate([...initial.position, ...initial.velocity], time, 2, inertialDerivative);
  const result = ellipticOrbit(initial).at(time);
  near(result.position, reference.slice(0, 3), 1e-5);
  near(result.velocity, reference.slice(3), 1e-8);
  near(cross(result.position, result.velocity), cross(initial.position, initial.velocity), 1e-7);
  const energy = ({ position, velocity }) => dot(velocity, velocity) / 2 - MU / norm(position);
  assert.ok(Math.abs(energy(result) - energy(initial)) < 1e-10);
});

test('eccentric-chief RTN position and velocity agree with independent inertial integration and finite differences', () => {
  const config = { altitude: 2800, eccentricity: .19, anomaly: 71 };
  const initial = { position: [4, -6, 3], velocity: [.003, -.011, .005] };
  const chief = chiefOrbit(config);
  const deputy = toInertial(chief, initial);
  const back = toRelative(chief, deputy);
  near(back.position, initial.position, 1e-10);
  near(back.velocity, initial.velocity, 1e-12);
  const time = chief.period * .61;
  const propagate = state => {
    const values = integrate([...state.position, ...state.velocity], time, 2, inertialDerivative);
    return { position: values.slice(0, 3), velocity: values.slice(3) };
  };
  const reference = toRelative(propagate(chief), propagate(deputy));
  const model = createDynamics(config, [initial], 'two-body');
  const result = model.at(time)[0];
  near(result.position, reference.position, 1e-6);
  near(result.velocity, reference.velocity, 1e-9);
  const delta = .2;
  const numericalVelocity = scale(sub(model.at(time + delta)[0].position, model.at(time - delta)[0].position), 1 / (2 * delta));
  near(result.velocity, numericalVelocity, 1e-8);
});

test('both comparison models share an initial state and the nonlinear residual scales quadratically', () => {
  const parameters = { altitude: 500, eccentricity: 0, anomaly: 0 };
  const n = TURN / chiefOrbit(parameters).period;
  const [state] = presetStates('formation', 1, n);
  const mismatch = amplitude => {
    const initial = { position: scale(state.position, amplitude), velocity: scale(state.velocity, amplitude) };
    const model = createDynamics(parameters, [initial], 'compare');
    near(model.at(0)[0].position, initial.position, 1e-10);
    near(model.at(0)[0].velocity, initial.velocity, 1e-12);
    return norm(sub(model.at(model.period / 2, 'hcw')[0].position, model.at(model.period / 2)[0].position));
  };
  assert.ok(Math.abs(mismatch(.1) / mismatch(.05) - 4) < .02);
});

test('guards against applying HCW to an eccentric chief or propagating an Earth-intersecting deputy', () => {
  const parameters = { altitude: 160, eccentricity: .1, anomaly: 0 };
  const state = { position: [0, 0, 0], velocity: [0, -.075, 0] };
  assert.throws(() => createDynamics(parameters, [state], 'compare'), /circular/);
  assert.throws(() => createDynamics({ ...parameters, eccentricity: 0 }, [{ ...state, position: [-29, 0, 0] }], 'two-body'), /intersects Earth/);
});
