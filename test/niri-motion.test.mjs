// the niri concept's motion, pinned at the spring level: the springs it uses (tokens/agartha.json, niri's own numbers)
// must settle in the time niri's do, never overshoot, and approach monotonically. frames are stepped at 120 Hz, as
// the shell's FrameAnimation would run them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import tokens from '../tokens/agartha.json' with { type: 'json' };
import { Spring, critical } from '../src/lib/spring.js';

const spring = (name) => critical(tokens.motion.niri[name].stiffness);

// steps until settled (or 3 s), returns { ms, values: [[...]] } sampled every frame
function run(s, maxMs = 3000) {
  const samples = [];
  let ms = 0;
  while (s.running && ms < maxMs) {
    s.advance(1 / 120);
    ms += 1000 / 120;
    samples.push([...s.value]);
  }
  return { ms, samples };
}

test('niri springs are critically damped: no overshoot on any window or workspace channel', () => {
  for (const name of ['window-movement', 'workspace-switch', 'focus-ring', 'horizontal-view-movement']) {
    const s = new Spring({ value: [0], ...spring(name) });
    s.retarget([100]);
    const { samples } = run(s);
    assert.ok(samples.every(([v]) => v <= 100 + 1e-9), `${name} overshoots`);
    assert.ok(samples.every((v, i) => i === 0 || v[0] >= samples[i - 1][0] - 1e-9), `${name} is not monotonic`);
  }
});

// time to get within 0.1% of the distance travelled (the spec's measure: "settled in 238ms" is that, for 1500)
function timeTo(s, from, to, frac = 0.001, maxMs = 3000, channel = 0) {
  const dist = Math.abs(to - from);
  let ms = 0;
  while (ms < maxMs) {
    if (Math.abs(s.value[channel] - to) <= frac * dist) return ms;
    s.advance(1 / 120);
    ms += 1000 / 120;
  }
  return Infinity;
}

test('a window moving to a new column is within 0.1% of its place in about 240ms, and fully settled within half a second', () => {
  const s = new Spring({ value: [12], ...spring('window-movement'), minimum: [-Infinity] });
  s.retarget([876]);
  const within = timeTo(s, 12, 876);
  assert.ok(within < 300, `within 0.1% at ${within.toFixed(0)}ms`);
  const { ms } = run(s);
  assert.ok(ms < 600, `fully settled at ${(within + ms).toFixed(0)}ms`);
});

test('a window that opens grows from 60% and fades in: its size is within 0.1% in about 240ms', () => {
  const s = new Spring({ value: [0, 0, 511, 637, 0], ...spring('window-movement'), minimum: [-Infinity, -Infinity, 1, 1, 0] });
  s.retarget([12, 44, 852, 1061, 1]);
  const within = timeTo(s, 511, 852, 0.001, 3000, 2);
  assert.ok(within < 300, `size within 0.1% at ${within.toFixed(0)}ms`);
  const { ms } = run(s);
  assert.ok(ms < 600, `fully settled at ${(within + ms).toFixed(0)}ms`);
  assert.ok(Math.abs(s.value[4] - 1) < 0.02, 'opacity ends at full');
});

test('the focus ring (4000) is faster than the window: within 0.1% in about 0.15 seconds', () => {
  const s = new Spring({ value: [0], ...spring('focus-ring'), minimum: [0] });
  s.retarget([1]);
  const within = timeTo(s, 0, 1);
  assert.ok(within < 200, `ring at ${within.toFixed(0)}ms`);
});

test('a retarget mid-move keeps the current velocity: the window carries on, it does not restart from rest', () => {
  const s = new Spring({ value: [0], ...spring('window-movement') });
  s.retarget([100]);
  for (let i = 0; i < 12; i++) s.advance(1 / 120);
  const x = s.value[0];
  const v = s.velocity[0];
  assert.ok(v > 0, 'it is moving');
  s.retarget([300]);
  assert.equal(s.value[0], x, 'the retarget itself does not move it');
  assert.equal(s.velocity[0], v, 'nor change its velocity');
});
