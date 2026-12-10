import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shellPath } from '../src/lib/shell-shape.js';

const nums = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);

test('at rest the shell is the bar alone', () => {
  assert.equal(shellPath({ width: 1728, bar: 32 }), 'M 0 0 H 1728 V 32 H 0 Z');
});

test('the right panel is flush with the right edge and filleted into the screen side', () => {
  const d = shellPath({ width: 1728, bar: 32, right: { width: 360, height: 400, radius: 20 } });
  // the right edge runs past the panel's foot by the fillet's radius
  assert.match(d, /H 1728 V 452 A 20 20 0 0 0 1708 432/);
  // and the panel joins the bar with a concave fillet at its left edge
  assert.match(d, /V 52 A 20 20 0 0 0 1348 32/);
  assert.ok(Math.max(...nums(d)) <= 1728);
});

test("a short panel's corners shrink with it, so it grows as a sliver", () => {
  const d = shellPath({ width: 1728, bar: 32, right: { width: 360, height: 6, radius: 20 } });
  assert.match(d, /A 3 3 /);
  assert.doesNotMatch(d, /A 20 20/);
});

test('the centre panel hangs from the bar between its edges', () => {
  const d = shellPath({ width: 1728, bar: 32, centre: { x: 604, width: 520, height: 300, radius: 16 } });
  assert.match(d, /H 1140 A 16 16 0 0 0 1124 48 V 316/);
  assert.match(d, /V 48 A 16 16 0 0 0 588 32 H 0 Z$/);
});

test('edge tabs: tethered to a side, concave into it, mirrored for the right', () => {
  const left = shellPath({ width: 1000, bar: 32, edges: [{ side: 'left', top: 400, width: 200, height: 100, radius: 20 }] });
  assert.match(left, /M 0 380 A 20 20 0 0 0 20 400 H 180 A 20 20 0 0 1 200 420 V 480 A 20 20 0 0 1 180 500 H 20 A 20 20 0 0 0 0 520 Z$/);
  const right = shellPath({ width: 1000, bar: 32, edges: [{ side: 'right', top: 400, width: 200, height: 100, radius: 20 }] });
  assert.match(right, /M 1000 380 A 20 20 0 0 1 980 400 H 820 A 20 20 0 0 0 800 420 V 480 A 20 20 0 0 0 820 500 H 980 A 20 20 0 0 1 1000 520 Z$/);
  // a closed tab draws nothing
  assert.equal(shellPath({ width: 1000, bar: 32, edges: [{ side: 'left', top: 400, width: 0, height: 100, radius: 20 }] }), 'M 0 0 H 1000 V 32 H 0 Z');
});

test('a shelf grows out of the bottom edge, filleted into it either side', () => {
  const d = shellPath({ width: 1000, bar: 32, edges: [{ side: 'bottom', x: 400, bottom: 700, width: 200, height: 60, radius: 14 }] });
  assert.match(d, /M 386 700 A 14 14 0 0 0 400 686 V 654 A 14 14 0 0 1 414 640 H 586 A 14 14 0 0 1 600 654 V 686 A 14 14 0 0 0 614 700 Z/);
  assert.equal(shellPath({ width: 1000, bar: 32, edges: [{ side: 'bottom', x: 400, bottom: 700, width: 200, height: 0, radius: 14 }] }), 'M 0 0 H 1000 V 32 H 0 Z');
});

test('the frame: the bar turns down into the screen\'s sides at its inner corners', () => {
  assert.equal(shellPath({ width: 1000, bar: 32, frame: 10 }), 'M 0 0 H 1000 V 42 A 10 10 0 0 0 990 32 H 10 A 10 10 0 0 0 0 42 Z');
  // a panel flush with the right side takes that corner: only the left one is the frame's
  const d = shellPath({ width: 1000, bar: 32, frame: 10, right: { width: 300, height: 200, radius: 10 } });
  assert.ok(!d.includes('990 32') && d.endsWith('H 10 A 10 10 0 0 0 0 42 Z'));
});
