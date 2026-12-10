// a model of niri's layout: scrollable columns on vertical workspaces, as niri (the agartha fork) lays them out.
//
// what it follows from niri's docs and config (dotfiles/hosts/desktop/niri/config.kdl, 2026-12-03):
// - a workspace is a strip of columns; a column is one or more tiles stacked vertically (weights set their heights).
// - a viewport over the strip shows one run of columns. focusing a column off screen moves the view the least it can
//   (center-focused-column "never"): an off-screen column to the left aligns to the left edge, to the right to the right.
// - new windows open in a new column right of the focused one, at the default width (proportion 0.5).
// - switch-preset-column-width cycles through the preset proportions; move-column reorders columns; close removes a
//   tile and its column when that empties.
// - workspaces are vertical: one above or below the other.
//
// - consume and expel, moving a window within its column, maximise (full width), fullscreen, centring, floating
//   windows (one list per workspace, drawn above the columns), tabbed columns (one tile shows), moving a column to
//   another workspace, and the drags (a column's width from its edge, a column's place from a mod+drag).
//
// a column's width is (output − gap) × proportion − gap, niri's own rule (layout/scrolling.rs), so two halves fit the
// output exactly with a gap at each side and between.
// fullscreen leaves fullscreenTop free above the window (mac-mode.md: fullscreen below the notch, the notch grown
// across the bar), 0 on a screen without one.
//
// the model is pure: it knows rectangles, not drawing. src/lib/niri.js's users (concepts/niri-layout) animate them.

export const DEFAULT_PRESETS = [0.33333, 0.5, 0.66667];

export class Niri {
  constructor({
    width,
    height,
    top = 0, // the bar's exclusive zone (the notch strip on the 16-inch: 32)
    gap = 12, // niri's gaps: the config says 6, the desktop's dms override says 12, which the desktop runs
    presets = DEFAULT_PRESETS,
    defaultProportion = 0.5,
    workspaceCount = 3,
    fullscreenTop = 0,
  }) {
    Object.assign(this, { width, height, top, gap, presets, defaultProportion, fullscreenTop, nextId: 1 });
    this.workspaces = Array.from({ length: workspaceCount }, () => ({ columns: [], active: 0, view: 0, floating: [], onFloating: false }));
    this.current = 0;
  }

  get ws() {
    return this.workspaces[this.current];
  }

  // the area the windows may use: inside the gaps, below the bar.
  get area() {
    return { x: this.gap, y: this.top + this.gap, w: this.width - 2 * this.gap, h: this.height - this.top - 2 * this.gap };
  }

  columnWidth(col) {
    if (col.tiles[col.tile]?.fullscreen) return this.width - 2 * this.gap; // its gaps are given back below
    return Math.round((this.width - this.gap) * col.proportion - this.gap);
  }

  // column i's left edge on the strip (before the view offset), and its width.
  columnSpan(ws, i) {
    let x = this.gap;
    for (let j = 0; j < i; j++) x += this.columnWidth(ws.columns[j]) + this.gap;
    return { x, w: this.columnWidth(ws.columns[i]) };
  }

  stripWidth(ws = this.ws) {
    return ws.columns.reduce((s, c) => s + this.columnWidth(c) + this.gap, this.gap);
  }

  // open a window in a new column right of the focused one (or as the first column), and focus it.
  openWindow({ app = 'window', title = app } = {}) {
    const ws = this.ws;
    const tile = { id: this.nextId++, app, title, weight: 1 };
    const at = ws.columns.length ? ws.active + 1 : 0;
    ws.columns.splice(at, 0, newColumn(tile, this.defaultProportion));
    ws.active = at;
    ws.onFloating = false;
    this.ensureVisible();
    return tile.id;
  }

  focusColumn(delta) {
    const ws = this.ws;
    if (!ws.columns.length) return;
    ws.onFloating = false;
    ws.active = clamp(ws.active + delta, 0, ws.columns.length - 1);
    this.ensureVisible();
  }

  focusFirstColumn() {
    this.focusColumn(-Infinity);
  }

  focusLastColumn() {
    this.focusColumn(Infinity);
  }

  // up/down within the focused column.
  focusWindow(delta) {
    const col = this.ws.columns[this.ws.active];
    if (!col) return;
    col.tile = clamp(col.tile + delta, 0, col.tiles.length - 1);
  }

  moveColumn(delta) {
    const ws = this.ws;
    const to = ws.active + delta;
    if (!ws.columns.length || to < 0 || to >= ws.columns.length) return;
    [ws.columns[ws.active], ws.columns[to]] = [ws.columns[to], ws.columns[ws.active]];
    ws.active = to;
    this.ensureVisible();
  }

  // cycle the focused column through the preset widths: forwards from the next one above its current width, or back
  // (switch-preset-column-width-back) from the next one below.
  cyclePreset(dir = 1) {
    const col = this.ws.columns[this.ws.active];
    if (!col) return;
    const sorted = this.presets;
    const next = dir > 0
      ? sorted.find((p) => p > col.proportion + 1e-3) ?? sorted[0]
      : [...sorted].reverse().find((p) => p < col.proportion - 1e-3) ?? sorted.at(-1);
    col.proportion = next;
    col.before = null;
    this.ensureVisible();
  }

  // move the focused window up or down within its column
  moveWindow(delta) {
    const col = this.ws.columns[this.ws.active];
    if (!col || this.ws.onFloating) return;
    const to = col.tile + delta;
    if (to < 0 || to >= col.tiles.length) return;
    [col.tiles[col.tile], col.tiles[to]] = [col.tiles[to], col.tiles[col.tile]];
    col.tile = to;
  }

  // niri's consume-or-expel-window-left/right: a window sharing its column is expelled into a new column on that side;
  // a window alone in its column is consumed into the neighbouring column on that side (at its bottom).
  consumeOrExpel(dir) {
    const ws = this.ws;
    const col = ws.columns[ws.active];
    if (!col || ws.onFloating) return;
    if (col.tiles.length > 1) {
      const [tile] = col.tiles.splice(col.tile, 1);
      col.tile = clamp(col.tile, 0, col.tiles.length - 1);
      const at = dir < 0 ? ws.active : ws.active + 1;
      ws.columns.splice(at, 0, newColumn(tile, col.proportion));
      ws.active = at;
    } else {
      const to = ws.active + dir;
      if (to < 0 || to >= ws.columns.length) return;
      const target = ws.columns[to];
      target.tiles.push(col.tiles[0]);
      target.tile = target.tiles.length - 1;
      ws.columns.splice(ws.active, 1);
      ws.active = dir < 0 ? to : to - 1;
    }
    this.ensureVisible();
  }

  // consume-window-into-column: the first window of the column to the right joins the bottom of the focused column
  consumeIntoColumn() {
    const ws = this.ws;
    const col = ws.columns[ws.active];
    const right = ws.columns[ws.active + 1];
    if (!col || !right || ws.onFloating) return;
    col.tiles.push(right.tiles.shift());
    if (!right.tiles.length) ws.columns.splice(ws.active + 1, 1);
    else right.tile = clamp(right.tile - 1, 0, right.tiles.length - 1);
    this.ensureVisible();
  }

  // expel-window-from-column: the focused window leaves into its own column, to the right
  expelFromColumn() {
    const ws = this.ws;
    const col = ws.columns[ws.active];
    if (!col || col.tiles.length < 2 || ws.onFloating) return;
    const [tile] = col.tiles.splice(col.tile, 1);
    col.tile = clamp(col.tile, 0, col.tiles.length - 1);
    ws.columns.splice(ws.active + 1, 0, newColumn(tile, col.proportion));
    ws.active += 1;
    this.ensureVisible();
  }

  // maximize-column: the full width, and back to the width it had
  maximizeColumn() {
    const col = this.ws.columns[this.ws.active];
    if (!col) return;
    if (col.proportion >= 0.999 && col.before) { col.proportion = col.before; col.before = null; }
    else { col.before = col.proportion; col.proportion = 1; }
    this.ensureVisible();
  }

  // fullscreen-window: the window covers the output below fullscreenTop; its column takes the whole width
  toggleFullscreen() {
    const tile = this.focusedTile();
    if (!tile) return;
    const ws = this.ws;
    if (!tile.fullscreen && ws.onFloating) {
      // a floating window fullscreens from the strip, and goes back to the floating layer, where it was, on the way out
      // (niri 25.05: "unfullscreening a window that was floating puts it back to floating")
      const f = ws.floating[ws.floating.length - 1];
      this.toggleFloating();
      tile.floatRestore = { x: f.x, y: f.y, w: f.w, h: f.h };
      tile.fullscreen = true;
    } else if (tile.fullscreen && tile.floatRestore) {
      const r = tile.floatRestore;
      delete tile.floatRestore;
      tile.fullscreen = false;
      this.toggleFloating();
      Object.assign(ws.floating[ws.floating.length - 1], r);
    } else tile.fullscreen = !tile.fullscreen;
    this.ensureVisible();
  }

  // center-column: the view centres the focused column (the one place it does, since it's asked for)
  centerColumn() {
    const ws = this.ws;
    if (!ws.columns.length) return;
    const { x, w } = this.columnSpan(ws, ws.active);
    ws.view = clamp(x + w / 2 - this.width / 2, 0, Math.max(0, this.stripWidth(ws) - this.width));
  }

  // toggle-window-floating: the window leaves its column for the floating layer (centred, at 60% of the work area),
  // or returns as a new column right of the focused one
  toggleFloating() {
    const ws = this.ws;
    if (ws.onFloating) {
      const f = ws.floating.pop();
      if (!f) return;
      ws.onFloating = false;
      const at = ws.columns.length ? ws.active + 1 : 0;
      ws.columns.splice(at, 0, newColumn(f.tile, this.defaultProportion));
      ws.active = at;
    } else {
      const col = ws.columns[ws.active];
      if (!col) return;
      const [tile] = col.tiles.splice(col.tile, 1);
      tile.fullscreen = false;
      if (!col.tiles.length) ws.columns.splice(ws.active, 1);
      else col.tile = clamp(col.tile, 0, col.tiles.length - 1);
      ws.active = clamp(ws.active, 0, Math.max(0, ws.columns.length - 1));
      const a = this.area;
      const w = Math.round(a.w * 0.6);
      const h = Math.round(a.h * 0.6);
      ws.floating.push({ tile, x: Math.round(a.x + (a.w - w) / 2), y: Math.round(a.y + (a.h - h) / 2), w, h });
      ws.onFloating = true;
    }
    this.ensureVisible();
  }

  // switch-focus-between-floating-and-tiling
  toggleFloatingFocus() {
    const ws = this.ws;
    if (ws.onFloating) ws.onFloating = false;
    else if (ws.floating.length) ws.onFloating = true;
  }

  // a floating window moved or resized by the pointer
  setFloatingRect(id, rect) {
    for (const ws of this.workspaces) {
      const f = ws.floating.find((x) => x.tile.id === id);
      if (f) Object.assign(f, rect);
    }
  }

  // toggle-column-tabbed-display: the column shows one window at a time, full height, with tabs
  toggleTabbed() {
    const col = this.ws.columns[this.ws.active];
    if (col && !this.ws.onFloating) col.tabbed = !col.tabbed;
  }

  // move-column-to-workspace-down/up: the column goes, and focus follows it (niri's default)
  moveColumnToWorkspace(delta) {
    const from = this.ws;
    const to = clamp(this.current + delta, 0, this.workspaces.length - 1);
    if (to === this.current || !from.columns.length || from.onFloating) return;
    const [col] = from.columns.splice(from.active, 1);
    from.active = clamp(from.active, 0, Math.max(0, from.columns.length - 1));
    const dest = this.workspaces[to];
    const at = dest.columns.length ? dest.active + 1 : 0;
    dest.columns.splice(at, 0, col);
    dest.active = at;
    dest.onFloating = false;
    this.current = to;
    this.ensureVisible();
  }

  // a column's width set from a drag of its right edge, in px
  setColumnWidth(px, index = this.ws.active) {
    const col = this.ws.columns[index];
    if (!col) return;
    col.proportion = clamp((px + this.gap) / (this.width - this.gap), 0.1, 1);
    col.before = null;
    this.ensureVisible();
  }

  // a column moved to another place in the strip (a mod+drag)
  moveColumnTo(index) {
    const ws = this.ws;
    const to = clamp(index, 0, ws.columns.length - 1);
    if (!ws.columns.length || to === ws.active) return;
    const [col] = ws.columns.splice(ws.active, 1);
    ws.columns.splice(to, 0, col);
    ws.active = to;
    this.ensureVisible();
  }

  focusedTile() {
    const ws = this.ws;
    if (ws.onFloating) return ws.floating.at(-1)?.tile ?? null;
    const col = ws.columns[ws.active];
    return col?.tiles[col.tile] ?? null;
  }

  closeWindow() {
    const ws = this.ws;
    if (ws.onFloating) {
      const f = ws.floating.pop();
      if (!ws.floating.length) ws.onFloating = false;
      return f?.tile ?? null;
    }
    const col = ws.columns[ws.active];
    if (!col) return null;
    const [gone] = col.tiles.splice(col.tile, 1);
    if (!col.tiles.length) ws.columns.splice(ws.active, 1);
    else col.tile = clamp(col.tile, 0, col.tiles.length - 1);
    ws.active = clamp(ws.active, 0, Math.max(0, ws.columns.length - 1));
    this.ensureVisible();
    return gone;
  }

  focusWorkspace(delta) {
    this.current = clamp(this.current + delta, 0, this.workspaces.length - 1);
  }

  // niri's move-workspace-down and -up: the current workspace trades places with its neighbour, and focus goes with it
  moveWorkspace(delta) {
    const to = clamp(this.current + delta, 0, this.workspaces.length - 1);
    if (to === this.current) return false;
    const w = this.workspaces;
    [w[this.current], w[to]] = [w[to], w[this.current]];
    this.current = to;
    return true;
  }

  // the view moves the least it can to keep the focused column on screen, aligned to the nearest edge (never centred).
  ensureVisible() {
    const ws = this.ws;
    if (!ws.columns.length) return;
    const { x, w } = this.columnSpan(ws, ws.active);
    const visibleW = this.width;
    if (this.focusedTile()?.fullscreen && !ws.onFloating) { ws.view = x - this.gap; return; }
    if (x - ws.view < this.gap) ws.view = x - this.gap;
    else if (x + w - ws.view > visibleW - this.gap) ws.view = x + w - (visibleW - this.gap);
    ws.view = clamp(ws.view, 0, Math.max(0, this.stripWidth(ws) - visibleW));
  }

  // rectangles of every tile on a workspace, in output px, for the current view.
  // → [{ id, col, tile, x, y, w, h, focused }]
  rects(index = this.current) {
    const ws = this.workspaces[index];
    const area = this.area;
    const out = [];
    ws.columns.forEach((col, ci) => {
      const { x, w } = this.columnSpan(ws, ci);
      const isFocusedCol = index === this.current && ci === ws.active && !ws.onFloating;
      const full = col.tiles[col.tile]?.fullscreen;
      if (full || col.tabbed) {
        // one tile shows: fullscreen over the whole output below fullscreenTop, or the tabbed column's current tab at
        // the column's full height. the others sit in the same place, hidden.
        col.tiles.forEach((t, ti) => {
          const r = full
            ? { x: x - ws.view - this.gap, y: this.fullscreenTop, w: this.width, h: this.height - this.fullscreenTop }
            : { x: x - ws.view, y: area.y, w, h: area.h };
          out.push({ id: t.id, col: ci, tile: ti, ...r, focused: isFocusedCol && ti === col.tile, hidden: ti !== col.tile,
            fullscreen: !!(full && ti === col.tile), tabs: col.tabbed ? { count: col.tiles.length, index: col.tile } : null });
        });
        return;
      }
      const totalWeight = col.tiles.reduce((s, t) => s + t.weight, 0);
      const usable = area.h - (col.tiles.length - 1) * this.gap;
      let y = area.y;
      let left = usable;
      col.tiles.forEach((t, ti) => {
        // the last tile takes the remainder, so the column ends exactly at the gap
        const last = ti === col.tiles.length - 1;
        const h = last ? left : Math.round((usable * t.weight) / totalWeight);
        left -= h;
        out.push({ id: t.id, col: ci, tile: ti, x: x - ws.view, y, w, h, focused: isFocusedCol && ti === col.tile });
        y += h + this.gap;
      });
    });
    // floating windows, above the columns, in stacking order (the last is on top)
    ws.floating.forEach((f, fi) => {
      out.push({ id: f.tile.id, col: -1, tile: fi, x: f.x, y: f.y, w: f.w, h: f.h, floating: true,
        focused: index === this.current && ws.onFloating && fi === ws.floating.length - 1 });
    });
    return out;
  }

  // a continuous view gesture (a trackpad swipe): the view follows the input while it lasts, then settles on release.
  // while the gesture runs the view is set directly (it follows the fingers); on release it goes to the column the
  // release points at: the view's position plus the swipe's momentum, rounded to the nearest column's left edge.
  moveView(dx) {
    const ws = this.ws;
    if (!ws.columns.length) return;
    ws.view = clamp(ws.view + dx, 0, Math.max(0, this.stripWidth(ws) - this.width));
  }

  endView(velocity = 0, projectionSeconds = 0.25) {
    const ws = this.ws;
    if (!ws.columns.length) return;
    const max = Math.max(0, this.stripWidth(ws) - this.width);
    const projected = clamp(ws.view + velocity * projectionSeconds, 0, max);
    // candidates: each column aligned to the left gap, and the strip's end aligned to the right gap
    let best = { view: 0, col: 0, d: Infinity };
    ws.columns.forEach((_, i) => {
      const { x } = this.columnSpan(ws, i);
      const view = clamp(x - this.gap, 0, max);
      const d = Math.abs(view - projected);
      if (d < best.d) best = { view, col: i, d };
    });
    if (Math.abs(max - projected) < best.d) best = { view: max, col: ws.columns.length - 1, d: 0 };
    ws.view = best.view;
    ws.active = best.col;
    return best.view;
  }

  // focus a tile by id, on its workspace (a click): the view follows as it would for a key.
  focusId(id) {
    this.workspaces.forEach((ws, wi) => {
      const fi = ws.floating.findIndex((f) => f.tile.id === id);
      if (fi >= 0) {
        this.current = wi;
        ws.floating.push(...ws.floating.splice(fi, 1)); // raised to the top
        ws.onFloating = true;
        return;
      }
      ws.columns.forEach((col, ci) => {
        const ti = col.tiles.findIndex((t) => t.id === id);
        if (ti < 0) return;
        this.current = wi;
        ws.onFloating = false;
        ws.active = ci;
        col.tile = ti;
        this.ensureVisible();
      });
    });
  }

  focusedId() {
    return this.focusedTile()?.id ?? null;
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const newColumn = (tile, proportion) => ({ tiles: [tile], proportion, preset: null, tile: 0, tabbed: false, before: null });
