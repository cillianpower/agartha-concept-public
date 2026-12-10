import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Niri } from '../src/lib/niri.js';

const make = (n = 3, opts = {}) => {
  const niri = new Niri({ width: 1728, height: 1117, top: 32, gap: 10, ...opts });
  for (let i = 0; i < n; i++) niri.openWindow({ app: `a${i}` });
  return niri;
};
const shape = (niri) => niri.ws.columns.map((c) => c.tiles.map((t) => t.app).join('+')).join(' | ');

test('consume or expel: alone is consumed into the neighbour, sharing is expelled to that side', () => {
  const niri = make(3); // a0 | a1 | a2, focus on a2
  niri.consumeOrExpel(-1);
  assert.equal(shape(niri), 'a0 | a1+a2');
  assert.equal(niri.focusedTile().app, 'a2');
  niri.consumeOrExpel(1);
  assert.equal(shape(niri), 'a0 | a1 | a2');
  assert.equal(niri.focusedTile().app, 'a2');
});

test('consume into column takes the right column\'s first window; expel sends the focused one right', () => {
  const niri = make(3);
  niri.focusColumn(-Infinity);
  niri.consumeIntoColumn();
  assert.equal(shape(niri), 'a0+a1 | a2');
  niri.focusWindow(1);
  niri.expelFromColumn();
  assert.equal(shape(niri), 'a0 | a1 | a2');
  assert.equal(niri.focusedTile().app, 'a1');
});

test('move window swaps within its column', () => {
  const niri = make(2);
  niri.consumeOrExpel(-1);
  niri.moveWindow(-1);
  assert.equal(shape(niri), 'a1+a0');
  assert.equal(niri.focusedTile().app, 'a1');
});

test('maximise toggles the full width and back; presets cycle both ways', () => {
  const niri = make(1);
  niri.maximizeColumn();
  assert.equal(niri.ws.columns[0].proportion, 1);
  niri.maximizeColumn();
  assert.equal(niri.ws.columns[0].proportion, 0.5);
  niri.cyclePreset(-1);
  assert.ok(Math.abs(niri.ws.columns[0].proportion - 0.33333) < 1e-6);
  niri.cyclePreset(-1);
  assert.ok(Math.abs(niri.ws.columns[0].proportion - 0.66667) < 1e-6);
});

test('fullscreen covers the output below fullscreenTop, with the view at the column', () => {
  const niri = make(3, { fullscreenTop: 32 });
  niri.focusColumn(-1);
  niri.toggleFullscreen();
  const r = niri.rects().find((x) => x.focused);
  assert.deepEqual([r.x, r.y, r.w, r.h, r.fullscreen], [0, 32, 1728, 1085, true]);
  niri.toggleFullscreen();
  assert.ok(!niri.rects().some((x) => x.fullscreen));
});

test('floating: out of the strip, centred, focused on top; and back as a column', () => {
  const niri = make(2);
  const id = niri.focusedId();
  niri.toggleFloating();
  assert.equal(shape(niri), 'a0');
  const f = niri.rects().find((x) => x.floating);
  assert.equal(f.id, id);
  assert.ok(f.focused);
  niri.toggleFloatingFocus();
  assert.equal(niri.focusedTile().app, 'a0');
  niri.focusId(id);
  assert.equal(niri.focusedId(), id);
  niri.toggleFloating();
  assert.equal(shape(niri), 'a0 | a1');
});

test('tabbed: one tile shows at full height, the rest hidden in the same place', () => {
  const niri = make(2);
  niri.consumeOrExpel(-1);
  niri.toggleTabbed();
  const rs = niri.rects();
  assert.equal(rs.filter((r) => !r.hidden).length, 1);
  assert.equal(rs[0].h, rs[1].h);
  assert.deepEqual(rs.find((r) => !r.hidden).tabs, { count: 2, index: 1 });
});

test('move column to workspace takes focus with it', () => {
  const niri = make(2);
  niri.moveColumnToWorkspace(1);
  assert.equal(niri.current, 1);
  assert.equal(shape(niri), 'a1');
  assert.equal(niri.workspaces[0].columns.length, 1);
});

test('the drags: a width in px, a column to a new place', () => {
  const niri = make(3);
  niri.setColumnWidth(849); // (1728 − 10) × 0.5 − 10
  assert.ok(Math.abs(niri.ws.columns[2].proportion - 0.5) < 1e-6);
  niri.moveColumnTo(0);
  assert.equal(shape(niri), 'a2 | a0 | a1');
  assert.equal(niri.ws.active, 0);
});

test('fullscreen from floating: into the strip, and back to the floating layer where it was', () => {
  const niri = make(2, { fullscreenTop: 32 });
  niri.toggleFloating();
  niri.setFloatingRect(niri.focusedId(), { x: 300, y: 200 });
  const before = niri.rects().find((x) => x.floating);
  niri.toggleFullscreen();
  assert.equal(shape(niri), 'a0 | a1');
  assert.ok(niri.rects().find((x) => x.focused).fullscreen);
  niri.toggleFullscreen();
  assert.equal(shape(niri), 'a0');
  const after = niri.rects().find((x) => x.floating);
  assert.deepEqual([after.app, after.x, after.y, after.w, after.h], [before.app, before.x, before.y, before.w, before.h]);
  assert.ok(after.focused);
});
