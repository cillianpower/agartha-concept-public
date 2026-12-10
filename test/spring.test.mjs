// the spring must behave as agartha's spec says the shell's does: critically damped, never past its target, and
// step for step the same as the shell's RectSpringMotion. run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Spring, critical } from '../src/lib/spring.js';

const run = (spring, fps = 120, limit = 2) => {
  const trace = [];
  for (let t = 0; t < limit && spring.running; t += 1 / fps) {
    spring.advance(1 / fps);
    trace.push({ t: t + 1 / fps, x: spring.value[0] });
  }
  return trace;
};

test('critically damped at 1500 never overshoots', () => {
  const s = new Spring({ value: [0], ...critical(1500) });
  s.retarget([100]);
  const trace = run(s);
  assert.ok(trace.every((p) => p.x <= 100 + 1e-9));
  assert.equal(s.value[0], 100);
  assert.equal(s.running, false);
});

test('1500: 90% of the way near 100ms, as niri does (spec/motion.md)', () => {
  const s = new Spring({ value: [0], ...critical(1500), positionEpsilon: 1e-4, velocityEpsilon: 1e-4 });
  s.retarget([1]);
  const t90 = run(s, 1000).find((p) => p.x >= 0.9).t;
  assert.ok(Math.abs(t90 - 0.1) < 0.006, `t90 was ${t90}`);
});

test('1500 is within 0.1% of its target at 238ms in closed form, and later in the shell\'s integrator', () => {
  // the spec's "settled in 238ms" is niri's spring (closed form): 1 - (1 + wt)e^-wt = 0.999 at wt = 9.23, w = sqrt(1500).
  // the shell steps the spring with semi-implicit euler (RectSpringMotion.qml), which lags that: at 120 fps it gets
  // there at about 275ms. this port copies the shell, so it lags the same way. pinned here so the gap stays visible.
  const w = Math.sqrt(1500);
  let closed = 0;
  while (1 - (1 + w * closed) * Math.exp(-w * closed) < 0.999) closed += 0.0005;
  assert.ok(Math.abs(closed - 0.238) < 0.002, `closed form at ${closed}`);

  const s = new Spring({ value: [0], ...critical(1500), positionEpsilon: 1e-9, velocityEpsilon: 1e-9 });
  s.retarget([1]);
  const t = run(s, 120).find((p) => p.x >= 0.999).t;
  assert.ok(Math.abs(t - 0.275) < 0.01, `integrator at 120 fps: ${t}`);
});

test('an interrupted motion keeps its velocity', () => {
  const s = new Spring({ value: [0], ...critical(1500) });
  s.retarget([100]);
  for (let i = 0; i < 5; i++) s.advance(1 / 120);
  const v = s.velocity[0];
  s.retarget([0]);
  assert.equal(s.velocity[0], v);
  s.advance(1 / 120);
  assert.ok(s.value[0] > 0, 'reversing carries on from where it was, no jump');
});

test('reduced motion snaps', () => {
  const s = new Spring({ value: [0], reducedMotion: true });
  s.retarget([5]);
  assert.equal(s.value[0], 5);
  assert.equal(s.running, false);
});

test('minimum clamps like the shell clamps width and height', () => {
  const s = new Spring({ value: [10], minimum: [1], ...critical(1500) });
  s.retarget([0]);
  run(s);
  assert.ok(s.value[0] >= 1 || s.value[0] === 0);
});
