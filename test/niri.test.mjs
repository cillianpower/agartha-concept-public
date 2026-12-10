// the niri layout model (src/lib/niri.js): what it must do, as niri does it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Niri } from '../src/lib/niri.js';

// the 16-inch's logical screen, with the bar's 32 px strip and the desktop's gap of 12.
const make = (opts = {}) => new Niri({ width: 1728, height: 1117, top: 32, gap: 12, ...opts });

test('a new window takes a half-width column, right of the focused one, and is focused', () => {
  const n = make();
  const a = n.openWindow({ app: 'a' });
  const b = n.openWindow({ app: 'b' });
  assert.equal(n.ws.columns.length, 2);
  assert.equal(n.focusedId(), b);
  assert.equal(n.ws.active, 1);
  assert.equal(n.rects()[0].id, a);
});

test('columns sit with gaps between them and at the edges (the strip starts at the gap)', () => {
  const n = make();
  n.openWindow({}); n.openWindow({});
  const [c0, c1] = n.rects();
  assert.equal(c0.x, 12 - n.ws.view);
  assert.equal(c1.x, c0.x + c0.w + 12);
  assert.equal(c0.w, Math.round((1728 - 12) * 0.5 - 12), "niri's rule: (output − gap) × proportion − gap");
  assert.equal(12 + c0.w + 12 + c1.w + 12, 1728, 'two halves fill the output, a gap at each side and between');
});

test('tiles stack in a column, sharing its height, with gaps', () => {
  const n = make();
  n.openWindow({}); n.openWindow({});
  n.moveColumn(0); // no-op at the edge
  n.ws.columns[1].tiles.push({ id: 99, app: 'c', title: 'c', weight: 1 });
  const [top, bottom] = n.rects().filter((r) => r.col === 1);
  assert.equal(top.y, 32 + 12);
  assert.equal(bottom.y, top.y + top.h + 12);
  assert.equal(bottom.y + bottom.h, 1117 - 12);
});

test('the view moves the least it can: aligned to the nearest edge, never centred', () => {
  const n = make({ presets: [0.5] });
  for (let i = 0; i < 4; i++) n.openWindow({});
  // four half-width columns: each is 852 wide; the screen holds two
  assert.equal(n.ws.active, 3);
  const last = n.rects().find((r) => r.col === 3);
  assert.equal(last.x + last.w, 1728 - 12, 'the focused column aligns to the right edge');
  n.focusColumn(-1);
  const prev = n.rects().find((r) => r.col === 2);
  assert.equal(prev.x, 12, 'an off-screen column to the left aligns to the left edge');
});

test('focusing a column already on screen does not move the view', () => {
  const n = make({ defaultProportion: 0.4 }); // two 0.4 columns fit the screen together
  n.openWindow({}); n.openWindow({});
  const v = n.ws.view;
  n.focusColumn(-1);
  assert.equal(n.ws.view, v);
});

test('cycling a column\'s preset width goes to the next preset above it, then wraps', () => {
  const n = make();
  n.openWindow({});
  n.cyclePreset(); assert.equal(n.ws.columns[0].proportion, 0.66667);
  n.cyclePreset(); assert.equal(n.ws.columns[0].proportion, 0.33333, 'wraps to the smallest');
  n.cyclePreset(); assert.equal(n.ws.columns[0].proportion, 0.5, 'then the next one up from 0.33');
});

test('move-column swaps the focused column with its neighbour and keeps focus on it', () => {
  const n = make();
  const a = n.openWindow({ app: 'a' });
  const b = n.openWindow({ app: 'b' });
  n.moveColumn(-1);
  assert.equal(n.ws.columns[0].tiles[0].id, b);
  assert.equal(n.focusedId(), b);
  assert.equal(n.ws.columns[1].tiles[0].id, a);
});

test('closing the last tile of a column removes the column and focus moves to its neighbour', () => {
  const n = make();
  n.openWindow({}); const b = n.openWindow({}); n.openWindow({});
  n.focusColumn(-1); // column 1 (b)
  n.closeWindow();
  assert.equal(n.ws.columns.length, 2);
  assert.ok(n.ws.columns.every((c) => c.tiles.every((t) => t.id !== b)));
  assert.ok(n.focusedId() !== null);
});

test('focus moves up and down inside a stacked column', () => {
  const n = make();
  n.openWindow({}); const second = n.openWindow({});
  n.moveColumn(-1);
  n.ws.columns[0].tiles.push({ id: 50, app: 'x', title: 'x', weight: 1 });
  n.ws.columns[0].tile = 0;
  n.focusWindow(1);
  assert.equal(n.focusedId(), 50, 'down moves focus to the tile below in the column');
  n.focusWindow(1);
  assert.equal(n.focusedId(), 50, 'and stops at the bottom');
  assert.notEqual(second, undefined);
});

test('workspaces are independent: each keeps its own columns and view', () => {
  const n = make();
  n.openWindow({ app: 'one' });
  n.focusWorkspace(1);
  assert.equal(n.ws.columns.length, 0);
  n.openWindow({ app: 'two' });
  n.focusWorkspace(-1);
  assert.equal(n.rects().length, 1);
  assert.equal(n.rects()[0].focused, true);
});

test('an empty workspace has no rectangles and no focus', () => {
  const n = make();
  assert.deepEqual(n.rects(), []);
  assert.equal(n.focusedId(), null);
});

test('a click focuses a tile by id, switching workspace and moving the view as a key would', () => {
  const n = make({ defaultProportion: 0.4 });
  const a = n.openWindow({ app: 'a' });
  n.openWindow({}); n.openWindow({});
  n.focusWorkspace(1);
  n.openWindow({ app: 'other' });
  n.focusId(a);
  assert.equal(n.current, 0);
  assert.equal(n.focusedId(), a);
  assert.equal(n.rects().find((r) => r.id === a).focused, true);
});

test('a view swipe follows the input, then settles on the column nearest where it is heading', () => {
  const n = make({ defaultProportion: 0.4 });
  for (let i = 0; i < 4; i++) n.openWindow({});
  n.focusColumn(-Infinity);
  n.moveView(300); // the fingers move the view 300 px
  assert.equal(n.ws.view, 300);
  // released with no momentum: the nearest column edge
  n.endView(0);
  const edges = [0, 1, 2, 3].map((i) => n.columnSpan(n.ws, i).x - 12);
  assert.ok(edges.includes(n.ws.view) || n.ws.view === Math.max(0, n.stripWidth() - 1728));
});

test('a flick carries the view past the nearest column in the direction of the swipe', () => {
  const n = make({ defaultProportion: 0.4 });
  for (let i = 0; i < 4; i++) n.openWindow({});
  n.focusColumn(-Infinity);
  n.moveView(100);
  const before = n.ws.view;
  n.endView(4000); // a hard flick to the right: the projection is 1000 px further
  assert.ok(n.ws.view > before + 400, `moved to ${n.ws.view}`);
});

test('the view cannot be dragged past the strip ends, and the gesture ends on a column', () => {
  const n = make({ defaultProportion: 0.4 });
  for (let i = 0; i < 4; i++) n.openWindow({});
  n.focusColumn(-Infinity);
  n.moveView(-5000);
  assert.equal(n.ws.view, 0);
  n.moveView(1e6);
  assert.equal(n.ws.view, Math.max(0, n.stripWidth() - 1728));
  n.endView(0);
  assert.ok(n.ws.active >= 0 && n.ws.active < 4);
});

test('move-workspace: the current workspace trades places with its neighbour', () => {
  const n = new Niri({ width: 1000, height: 600, workspaceCount: 3 });
  const a = n.openWindow({ app: 'a' });
  const first = n.workspaces[0];
  assert.equal(n.moveWorkspace(1), true);
  assert.equal(n.current, 1);
  assert.equal(n.workspaces[1], first);
  assert.equal(n.focusedId(), a);
  assert.equal(n.moveWorkspace(-5), true);
  assert.equal(n.current, 0);
  assert.equal(n.moveWorkspace(-1), false);
});
