// the gtk apps' shared pieces: the stylesheets, glyphs, and builders for the widgets adwaita.css styles (headerbar,
// switch, scale, popover menus, dialogs, toasts). an app imports what it needs and draws into ctx.el.
// glyphs are drawn here, simple strokes on a 16 grid: never adwaita's icon artwork or sf symbols.
import './adwaita.css';
import './libagartha.css';
import { ensureToolkit } from './libagartha.js';
import tokens from '../../../tokens/agartha.json';

const P = {
  close: 'M4 4l8 8M12 4l-8 8',
  back: 'M10 3.5L5.5 8l4.5 4.5',
  forward: 'M6 3.5L10.5 8 6 12.5',
  up: 'M3.5 10L8 5.5l4.5 4.5',
  chevron: 'M6 3.5L10.5 8 6 12.5',
  down: 'M3.5 6L8 10.5 12.5 6',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10.3 10.3L13.5 13.5',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  grid: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
  list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01',
  folder: 'M1.5 4.5v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3h-4a1 1 0 0 0-1 1z',
  file: 'M4 1.5h5l3.5 3.5v9a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5v-12A.5.5 0 0 1 4 1.5zM9 1.5V5h3.5',
  text: 'M4 1.5h5l3.5 3.5v9a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5v-12A.5.5 0 0 1 4 1.5zM6 8h4.5M6 10.5h4.5',
  image: 'M2 3h12v10H2zM2 11l3.5-3.5 3 3 2-2L14 12M10.5 6h.01',
  home: 'M2.5 7.5L8 3l5.5 4.5M4 6.5V13h3v-3.5h2V13h3V6.5',
  star: 'M8 2l1.8 3.8 4.1.5-3 2.8.8 4.1L8 11.2 4.3 13.2l.8-4.1-3-2.8 4.1-.5z',
  clock: 'M8 2a6 6 0 1 0 0 12A6 6 0 1 0 8 2M8 4.5V8l2.5 1.5',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  check: 'M3 8.5l3 3 7-7',
  wifi: 'M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M6.2 11a2.6 2.6 0 0 1 3.6 0M8 13h.01',
  bt: 'M4.5 4.8l7 6.2-3.5 3V2l3.5 3-7 6.2',
  display: 'M1.5 2.5h13v8.5h-13zM5.5 14h5M8 11v3',
  speaker: 'M2.5 6h2.5l3.5-3v10L5 10H2.5zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4',
  palette: 'M8 1.5a6.5 6.5 0 1 0 0 13c1 0 1.3-.8.9-1.5-.6-1 0-2 1.1-2h1.5a3 3 0 0 0 3-3C14.5 4.5 11.6 1.5 8 1.5M5 6.5h.01M8 4.5h.01M11 6.5h.01',
  info: 'M8 1.5a6.5 6.5 0 1 0 0 13A6.5 6.5 0 1 0 8 1.5M8 7v4.5M8 4.8h.01',
  save: 'M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 11.5v2h11v-2',
  open: 'M2.5 13.5h11M8 10V2M4.5 5.5L8 2l3.5 3.5',
  zoomin: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10.3 10.3L13.5 13.5M5 7h4M7 5v4',
  zoomout: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10.3 10.3L13.5 13.5M5 7h4',
  rotate: 'M3 8a5 5 0 1 0 1.5-3.5M3 2.5v2.5h2.5',
  edit: 'M10.5 2.5l3 3-8 8H2.5v-3z',
  crop: 'M4.5 1.5v10h10M1.5 4.5h10v10',
  fullscreen: 'M3 3h10v10H3z',
  bell: 'M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3',
  user: 'M8 2a3 3 0 1 0 0 6A3 3 0 1 0 8 2M2.5 14a5.5 5.5 0 0 1 11 0',
  power: 'M8 1.5V8M4.5 3.8a5.5 5.5 0 1 0 7 0',
  newfolder: 'M1.5 4.5v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3h-4a1 1 0 0 0-1 1zM8 7.5v4M6 9.5h4',
  sidebar: 'M2 3h12v10H2zM6 3v10',
  drive: 'M2 9.5h12v3.5H2zM3.5 9.5L5 3h6l1.5 6.5M11.5 11.25h.01',
  network: 'M8 2a6 6 0 1 0 0 12A6 6 0 1 0 8 2M2 8h12M8 2c-2 2-2 10 0 12M8 2c2 2 2 10 0 12',
  keyboard: 'M1.5 4h13v8h-13zM4 6.5h.01M6.5 6.5h.01M9 6.5h.01M11.5 6.5h.01M4.5 9.5h7',
  mouse: 'M8 1.5a4 4 0 0 0-4 4v5a4 4 0 0 0 8 0v-5a4 4 0 0 0-4-4M8 1.5V6',
  lock: 'M4 7.5h8v6.5H4zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5',
  undo: 'M5.5 3.5L2.5 6.5l3 3M2.5 6.5H10a3.5 3.5 0 0 1 0 7H7',
  copy: 'M5.5 5.5h8v8h-8zM2.5 10.5v-8h8',
  rename: 'M2.5 12.5h11M4 10l6.5-6.5 2 2L6 12H4z',
  external: 'M9.5 2.5h4v4M13.5 2.5L8 8M11.5 9.5v4h-9v-9h4',
};
export function icon(name, cls = '') {
  return `<svg class="g-icon ${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="${P[name] ?? P.file}"/></svg>`;
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// the app's root: class gtk-app on ctx.el, the toolkit ensured on the screen, a positioning context for popovers
export function gtkRoot(el, cls = '') {
  el.classList.add('gtk-app', ...cls.split(' ').filter(Boolean));
  el.style.position = 'absolute';
  ensureToolkit(el);
  return el;
}

// a headerbar: start and end are html strings; the close button is always last (client-side decorations)
export function headerbar({ start = '', title = '', subtitle = '', end = '', cls = '', close = true } = {}) {
  return `<header class="g-headerbar ${cls}"><div class="start">${start}</div>
    <div class="g-title" data-title>${esc(title)}${subtitle ? `<span class="caption dim" data-subtitle>${esc(subtitle)}</span>` : ''}</div>
    <div class="end">${end}${close ? `<button class="g-button flat circular g-close" data-close aria-label="close">${icon('close')}</button>` : ''}</div></header>`;
}
export function button(label, { cls = '', attrs = '', ic = '' } = {}) {
  const content = ic ? icon(ic) + (label ? `<span>${esc(label)}</span>` : '') : esc(label);
  return `<button class="g-button ${ic && !label ? 'image' : ''} ${cls}" ${attrs}>${content}</button>`;
}
export const switchHtml = (on, attrs = '') => `<button class="g-switch" role="switch" aria-checked="${!!on}" ${attrs}></button>`;
export const checkHtml = (on, attrs = '') => `<button class="g-check" role="checkbox" aria-checked="${!!on}" ${attrs}></button>`;
export const radioHtml = (on, attrs = '') => `<button class="g-radio" role="radio" aria-checked="${!!on}" ${attrs}></button>`;
export const scaleHtml = (v, attrs = '') =>
  `<div class="g-scale" role="slider" aria-valuenow="${v}" ${attrs}><div class="trough"><div class="highlight" style="width:${v}%"></div><div class="thumb" style="left:${v}%"></div></div></div>`;

// wire the generic behaviour of switches, checks and scales inside a root (radios by name: data-group)
export function wireControls(root, onChange = () => {}) {
  root.addEventListener('click', (e) => {
    const sw = e.target.closest('.g-switch, .g-check');
    if (sw && root.contains(sw)) {
      const on = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(on));
      onChange(sw, on);
      return;
    }
    const r = e.target.closest('.g-radio');
    if (r && root.contains(r)) {
      root.querySelectorAll(`.g-radio[data-group="${r.dataset.group}"]`).forEach((x) => x.setAttribute('aria-checked', String(x === r)));
      onChange(r, true);
    }
  });
  root.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.g-scale');
    if (!s || !root.contains(s)) return;
    const trough = s.querySelector('.trough');
    const set = (ev) => {
      const r = trough.getBoundingClientRect();
      const v = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * 100);
      s.setAttribute('aria-valuenow', v);
      s.querySelector('.highlight').style.width = `${v}%`;
      s.querySelector('.thumb').style.left = `${v}%`;
      onChange(s, v);
    };
    set(e);
    s.setPointerCapture(e.pointerId);
    s.onpointermove = set;
    s.onpointerup = () => (s.onpointermove = null);
  });
}

// a popover menu inside root, at a point (root-local px) or under an anchor element. items: { label, accel, icon,
// action, destructive, disabled } or 'sep'. closes on a click outside, escape, or after an item. returns close().
let openMenuClose = null;
export function popoverMenu(root, at, items, { cls = '' } = {}) {
  openMenuClose?.();
  const pop = h(`<div class="g-popover menu ${cls}" role="menu"></div>`);
  items.forEach((it, i) => {
    if (it === 'sep') return pop.append(h('<div class="g-menusep"></div>'));
    const row = h(`<div class="g-menuitem ${it.destructive ? 'destructive' : ''}" role="menuitem" data-i="${i}" ${it.disabled ? 'aria-disabled="true"' : ''}>
      ${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span>${it.accel ? `<span class="accel">${esc(it.accel)}</span>` : ''}</div>`);
    row.onclick = (e) => { e.stopPropagation(); if (it.disabled) return; close(); it.action?.(); };
    pop.append(row);
  });
  root.append(pop);
  const rr = root.getBoundingClientRect();
  const scale = rr.width / root.offsetWidth || 1; // the stage scales the screen: work in the root's own px
  let x;
  let y;
  if (at instanceof Element) {
    const a = at.getBoundingClientRect();
    x = (a.left - rr.left) / scale;
    y = (a.bottom - rr.top) / scale + 4;
    if (at.closest('.end')) x = (a.right - rr.left) / scale - pop.offsetWidth;
  } else ({ x, y } = at);
  x = Math.max(6, Math.min(x, root.offsetWidth - pop.offsetWidth - 6));
  if (y + pop.offsetHeight > root.offsetHeight - 6) y = Math.max(6, y - pop.offsetHeight - (at instanceof Element ? at.offsetHeight + 8 : 0));
  Object.assign(pop.style, { left: `${x}px`, top: `${y}px` });
  const outside = (e) => { if (!pop.contains(e.target)) close(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', key, true); });
  function close() {
    pop.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', key, true);
    if (openMenuClose === close) openMenuClose = null;
  }
  openMenuClose = close;
  return close;
}

// a point inside root from a mouse event (root-local px, the stage's scale undone)
export function localPoint(root, e) {
  const rr = root.getBoundingClientRect();
  const scale = rr.width / root.offsetWidth || 1;
  return { x: (e.clientX - rr.left) / scale, y: (e.clientY - rr.top) / scale };
}

// an adwaita toast at the bottom of root
export function toast(root, text, { action, onAction, ms = 3500 } = {}) {
  let host = root.querySelector(':scope > .g-toasts');
  if (!host) { host = h('<div class="g-toasts"></div>'); root.append(host); }
  host.replaceChildren();
  const t = h(`<div class="g-toast"><span>${esc(text)}</span>${action ? `<button class="g-button flat">${esc(action)}</button>` : ''}
    <button class="g-button flat circular image" aria-label="dismiss">${icon('close')}</button></div>`);
  const done = () => t.remove();
  t.querySelectorAll('.g-button').forEach((b, i) => (b.onclick = () => { if (action && i === 0) onAction?.(); done(); }));
  host.append(t);
  setTimeout(done, ms);
}

// an adwaita alert dialog over root. actions: [{ label, style: 'suggested'|'destructive'|'', action }]
export function dialog(root, { heading, body = '', actions = [{ label: 'Close' }], extra = '', sheet = false }) {
  const dim = h(`<div class="g-dim"><div class="g-dialog ${sheet ? 'sheet' : ''}" role="dialog">
    <div class="body"><div class="title-2">${esc(heading)}</div>${body ? `<div class="dim">${esc(body)}</div>` : ''}${extra}</div>
    <div class="actions">${actions.map((a, i) => `<button class="g-button ${a.style ?? ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div></div>`);
  const close = () => { dim.remove(); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  dim.querySelectorAll('.actions .g-button').forEach((b) => (b.onclick = () => { const a = actions[+b.dataset.i]; close(); a.action?.(dim); }));
  dim.addEventListener('pointerdown', (e) => { if (e.target === dim) close(); });
  root.append(dim);
  document.addEventListener('keydown', key, true);
  (dim.querySelector('.g-button.suggested') ?? dim.querySelector('.g-button'))?.focus();
  return { el: dim, close };
}

// relative time as nautilus shows it
export function when(ms) {
  const d = new Date(ms);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
