// the right-hand panel: one panel with pages (spec/shell.md, 2026-10-18: "summon control center and change page to
// notification centre, calendar, settings, etc"). the bar's face stays as the page indicator: each group (the bell,
// the sliders, the clock) opens its page, the open page's group stays lit, ctrl+left and ctrl+right walk the pages,
// escape goes up one layer (a control's depth, then the grid, then closed).
//
// the control centre goes as deep as the thing it controls (shell.md, 2026-10-19): a row's chevron opens its depth in
// place of the grid ("no overlays in the control centre": the list replaces the other items). flat rows and tiles,
// monochrome, state in the glyph (visual.md, components).
//
// this module draws the pages into a container; main.js owns the panel's shape, its spring and the bar.

import { agarthaControls, agarthaDay, agarthaNotes } from './agartha.js';

export const PAGES = ['notifications', 'controls', 'calendar'];

// the 16-inch's scaled modes, as macos offers them (logical sizes at 2x; the default is the measured panel's half)
const DISPLAY_MODES = [
  { id: 'larger', label: 'larger text', size: '1312 × 848' },
  { id: '1496', label: '', size: '1496 × 967' },
  { id: 'default', label: 'default', size: '1728 × 1117' },
  { id: '2056', label: 'more space', size: '2056 × 1329' },
];

// the control centre, the notifications and the clock's page are drawn in ./agartha.js (the control centre from the
// config's widgets); this module keeps the pages, the depth pages behind a row's chevron, and the input.
export function createPanel(container, { glyph, state, onResize, onChange, widgets = [] }) {
  let page = 'controls';
  let depth = null; // a control's depth page, or null for the grid
  let noteView = { mode: 'current', filter: 'all' }; // agartha's notifications: current or history, and the filter
  let month = new Date();
  month.setDate(1);

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const row = (inner, attrs = '') => `<div class="cc-row" ${attrs}>${inner}</div>`;
  const chev = (id) => `<button class="chev" data-depth="${id}" aria-label="more">${glyph('chev')}</button>`;
  const slider = (id, g) => row(`${glyph(g)}<div class="slider" data-slider="${id}"><div class="track"></div>
      <div class="fill" style="width:${state.levels[id]}%"></div><div class="thumb" style="left:${state.levels[id]}%"></div></div>
      <span class="val">${state.levels[id]}</span>${chev(id === 'volume' ? 'output' : 'display')}`);
  const back = (title) => `<button class="cc-back" data-back>${glyph('back')}<span>${title}</span></button>`;
  const choice = (group, id, label, on, sub = '', g = null) =>
    `<button class="cc-choice" data-choice="${group}" data-id="${id}" ${on ? 'aria-checked="true"' : ''}>${g ? glyph(g) : ''}<span class="txt"><span>${esc(label)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span>${on ? glyph('check', 'glyph check') : ''}</button>`;

  function controls() {
    if (depth) return depthPage(depth);
    return agarthaControls(state, glyph, widgets);
  }

  function depthPage(id) {
    const s = state;
    switch (id) {
      case 'wifi':
        return `${back('Wi-Fi')}${row(`${glyph('wifi')}<span class="grow">Wi-Fi</span>${toggleSwitch('wifi')}`)}
          <div class="cc-list">${s.toggles.wifi ? s.networks.map((n) => choice('network', n.name, n.name, n.connected, n.connected ? 'connected' : n.secure ? 'secured' : 'open', 'wifi')).join('') : '<div class="cc-empty">wi-fi is off</div>'}</div>`;
      case 'bluetooth':
        return `${back('Bluetooth')}${row(`${glyph('bt')}<span class="grow">Bluetooth</span>${toggleSwitch('bluetooth')}`)}
          <div class="cc-list">${s.toggles.bluetooth ? s.devices.map((d) => choice('device', d.name, d.name, d.connected, d.connected ? `connected${d.battery ? ` · ${d.battery}%` : ''}` : 'not connected', d.kind)).join('') : '<div class="cc-empty">bluetooth is off</div>'}</div>`;
      case 'output':
        return `${back('Sound output')}${slider('volume', 'speaker').replace(/<button class="chev"[^]*?<\/button>/, '')}
          <div class="cc-label">output</div><div class="cc-list">${s.outputs.map((o) => choice('output', o.id, o.name, o.id === s.output, o.sub, o.kind)).join('')}</div>
          <div class="cc-label">apps</div>${Object.entries(s.appVolumes).map(([app, v]) => row(`<span class="app-name">${app}</span><div class="slider" data-slider="app:${app}"><div class="track"></div><div class="fill" style="width:${v}%"></div><div class="thumb" style="left:${v}%"></div></div><span class="val">${v}</span>`)).join('')}`;
      case 'input':
        return `${back('Sound input')}<div class="cc-label">input</div><div class="cc-list">${s.inputs.map((o) => choice('input', o.id, o.name, o.id === s.input, o.sub, 'mic')).join('')}</div>
          <div class="cc-label">level</div>${row(`${glyph('mic')}<div class="meter"><i style="width:${s.micLevel}%"></i></div>`)}`;
      case 'display':
        // the display's own controls under brightness, in order (shell.md: "my benq dms extension … in the control
        // centre itself"): brightness, night light, the scaled modes, then an extension's controls
        return `${back('Display')}${slider('brightness', 'sun').replace(/<button class="chev"[^]*?<\/button>/, '')}
          ${row(`${glyph('moon')}<span class="grow">Night light</span>${toggleSwitch('nightMode')}`)}
          <div class="cc-label">resolution · built-in retina display</div><div class="cc-list">${DISPLAY_MODES.map((m) => choice('mode', m.id, m.size, m.id === s.displayMode, m.label)).join('')}</div>
          <div class="cc-label">picture mode · benq (extension: benq-ddc)</div><div class="cc-list">${['standard', 'sRGB', 'low blue light', 'movie'].map((m) => choice('picture', m, m, m === s.pictureMode)).join('')}</div>`;
      default:
        return back(id);
    }
  }
  const toggleSwitch = (id) => `<button class="switch" role="switch" data-switch="${id}" aria-checked="${!!state.toggles[id]}"><i></i></button>`;

  function notifications() {
    return `<div class="ag-notepage">${agarthaNotes(state, glyph, noteView)}</div>`;
  }

  function calendar() {
    return agarthaDay(state, glyph, month, noteView);
  }

  function render() {
    container.dataset.page = page;
    container.dataset.style = 'agartha';
    container.innerHTML = page === 'controls' ? controls() : page === 'notifications' ? notifications() : calendar();
    onResize?.();
  }

  container.addEventListener('click', (e) => {
    const t = e.target;
    const dep = t.closest('[data-depth]');
    if (dep) { depth = dep.dataset.depth; return render(); }
    if (t.closest('[data-back]')) { depth = null; return render(); }
    const sw = t.closest('[data-switch]');
    if (sw) { flip(sw.dataset.switch); return render(); }
    const tl = t.closest('[data-tile]');
    if (tl) {
      const id = tl.dataset.tile;
      if (id === 'lock' || id === 'settings' || id === 'power' || id === 'overview') return onChange?.(id);
      if (id === 'battery') return;
      if (id in state.toggles) { flip(id); return render(); }
      if (id === 'audioOutput') { depth = 'output'; return render(); }
      if (id === 'audioInput') { depth = 'input'; return render(); }
      return;
    }
    const ch = t.closest('[data-choice]');
    if (ch) {
      const { choice: group, id } = ch.dataset;
      if (group === 'network') state.networks.forEach((n) => (n.connected = n.name === id));
      if (group === 'device') { const d = state.devices.find((x) => x.name === id); d.connected = !d.connected; }
      if (group === 'output') state.output = id;
      if (group === 'input') state.input = id;
      if (group === 'mode') state.displayMode = id;
      if (group === 'picture') state.pictureMode = id;
      onChange?.(group);
      return render();
    }
    if (t.closest('[data-ag-view]')) { noteView = { ...noteView, mode: noteView.mode === 'history' ? 'current' : 'history' }; return render(); }
    const fl = t.closest('[data-ag-filter]');
    if (fl) { noteView = { ...noteView, filter: fl.dataset.agFilter }; return render(); }
    const dm = t.closest('[data-ag-dismiss]');
    if (dm) {
      // dismissing a current one keeps it in the history; dismissing from the history removes it everywhere
      const key = dm.dataset.agDismiss;
      const n = (key[0] === 'h' ? state.history : state.notifications)[+key.slice(1)];
      state.notifications.splice(state.notifications.indexOf(n) >>> 0, state.notifications.includes(n) ? 1 : 0);
      if (key[0] === 'h') state.history.splice(state.history.indexOf(n), 1);
      onChange?.('notifications');
      return render();
    }
    if (t.closest('[data-clear]')) {
      if (noteView.mode === 'history') state.history.length = 0;
      state.notifications.length = 0;
      onChange?.('notifications');
      return render();
    }
    const mo = t.closest('[data-month]');
    if (mo) { month.setMonth(month.getMonth() + +mo.dataset.month); return render(); }
  });
  function flip(id) {
    state.toggles[id] = !state.toggles[id];
    onChange?.(id);
  }

  // sliders: drag along the track
  container.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('[data-slider]');
    if (!s) return;
    const key = s.dataset.slider;
    const set = (ev) => {
      const r = s.getBoundingClientRect();
      const v = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * 100);
      if (key.startsWith('app:')) state.appVolumes[key.slice(4)] = v;
      else state.levels[key] = v;
      s.querySelector('.fill').style.width = `${v}%`;
      s.querySelector('.thumb').style.left = `${v}%`;
      const val = s.parentElement.querySelector('.val');
      if (val) val.textContent = `${v}${val.dataset.unit ?? ''}`;
      onChange?.(key, v);
    };
    set(e);
    s.setPointerCapture(e.pointerId);
    s.onpointermove = set;
    s.onpointerup = () => (s.onpointermove = null);
  });

  return {
    get page() { return page; },
    get depth() { return depth; },
    show(p, d = null) { page = p; depth = d; render(); },
    // escape: up one layer. true while something was left to go up from
    back() { if (depth) { depth = null; render(); return true; } return false; },
    walk(delta) { page = PAGES[(PAGES.indexOf(page) + delta + PAGES.length) % PAGES.length]; depth = null; render(); },
    refresh: render,
  };
}
