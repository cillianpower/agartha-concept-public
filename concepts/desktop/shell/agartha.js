// the right panel as agartha's config draws it (config/shell/settings.json, synced to tokens.shell): the control centre
// from controlCenterWidgets, routed into the island (islandRouteControlCenter: "island"), checked against the try
// agartha vm (2026-12-03 screenshots: the control centre at 380 logical). the config's dash (dashCards, about 820 wide)
// was redesigned away on 2026-12-10: the clock opens agarthaDay, below.
//
// the control centre is narrow (islandNotificationCenterNarrow): an 8-column grid where a widget spans min(w, 8), so
// the config's 16-wide sliders and 8-wide rows are full width, the 4-wide toggles half, and the small buttons 2, 2, 2
// and 1. pure: strings out; panel.js owns the clicks and the sliders (data-tile, data-depth, data-slider).

export const AGARTHA_CC_W = 380; // measured in the vm (dms's narrow control centre)

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function agarthaControls(state, glyph, widgets) {
  const span = (w) => Math.min(w, 8);
  const cell = (w, inner, cls = '', attrs = '') => `<div class="ag-cell ${cls}" style="grid-column: span ${span(w.w)}" ${attrs}>${inner}</div>`;
  const icon = (g, on = false) => `<span class="ag-ico${on ? ' on' : ''}">${glyph(g)}</span>`;
  const slider = (w, id, g, depthId) => cell(w, `${icon(g)}<div class="slider ag" data-slider="${id}"><div class="track"></div>
      <div class="fill" style="width:${state.levels[id]}%"></div><div class="thumb" style="left:${state.levels[id]}%"></div></div>
      <span class="val mono" data-unit="%">${state.levels[id]}%</span><button class="chev" data-depth="${depthId}" aria-label="more">${glyph('chev')}</button>`, 'ag-slider');
  // a row: the glyph in its box (lit when the thing is on or connected), the name, and a second line when there is one
  const row = (w, id, name, sub, g, on, { depthId = null, active = false } = {}) => cell(w,
    `${icon(g, on && !active)}<span class="txt"><span>${esc(name)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span>${depthId ? `<button class="chev" data-depth="${depthId}" aria-label="more">${glyph('chev')}</button>` : ''}`,
    `ag-row${active ? ' active' : ''}${sub ? ' two' : ''}`, `data-tile="${id}"`);
  const connected = state.networks.find((n) => n.connected);
  const btOn = state.devices.filter((d) => d.connected);
  const out = [];
  for (const w of widgets) {
    switch (w.id) {
      case 'user':
        out.push(cell({ w: 16 }, `<span class="ag-avatar">${glyph('user')}</span><span class="txt"><span class="name">${state.user ?? 'user'} @ ${state.host ?? 'agartha'}</span>
          <span class="sub">${glyph('window', 'glyph tiny')} niri &nbsp;${glyph('clock', 'glyph tiny')} up ${state.uptime ?? '3m'}</span></span>`, 'ag-user'));
        break;
      case 'brightnessSlider': out.push(slider(w, 'brightness', 'sun', 'display')); break;
      case 'volumeSlider': out.push(slider(w, 'volume', 'out', 'output')); break;
      case 'inputVolumeSlider': out.push(slider(w, 'mic', 'mic', 'input')); break;
      case 'wifi':
        out.push(row(w, 'wifi', state.toggles.wifi ? connected?.name ?? 'Wi-Fi' : 'Wi-Fi', state.toggles.wifi ? (connected ? '' : 'not connected') : 'Off', 'wifi', state.toggles.wifi && !!connected, { depthId: 'wifi' }));
        break;
      case 'bluetooth':
        out.push(row(w, 'bluetooth', 'Bluetooth', state.toggles.bluetooth ? btOn.map((d) => d.name).join(', ') : 'Off', 'bt', state.toggles.bluetooth && btOn.length > 0, { depthId: 'bluetooth' }));
        break;
      // the four toggles: a lit one is filled white (the vm: dark mode on), with no second line; an unlit one says Off
      case 'darkMode': out.push(row(w, 'darkMode', 'Dark mode', '', 'contrast', false, { active: state.toggles.darkMode })); break;
      case 'nightMode': out.push(row(w, 'nightMode', 'Night mode', '', 'moon', false, { active: state.toggles.nightMode })); break;
      case 'doNotDisturb': out.push(row(w, 'dnd', 'Do not disturb', state.toggles.dnd ? '' : 'Off', 'minus', false, { active: state.toggles.dnd })); break;
      case 'idleInhibitor': out.push(row(w, 'keepAwake', 'Keep Awake', state.toggles.keepAwake ? '' : 'Off', 'awake', false, { active: state.toggles.keepAwake })); break;
      case 'battery': out.push(row(w, 'battery', `${state.battery ?? 82}%`, '', 'battery', false)); break;
      case 'runningApps': {
        const n = state.windowCount?.() ?? 0;
        out.push(cell(w, `<span class="txt"><span>${n} window${n === 1 ? '' : 's'}</span></span>${glyph('chev')}`, 'ag-row ag-apps', 'data-tile="overview"'));
        break;
      }
      case 'settings': out.push(cell(w, glyph('cog'), 'ag-small', 'data-tile="settings" title="settings"')); break;
      case 'lock': out.push(cell(w, glyph('lock'), 'ag-small', 'data-tile="lock" title="lock"')); break;
      case 'power': out.push(cell(w, glyph('power'), 'ag-small alert', 'data-tile="power" title="power"')); break;
      case 'edit': out.push(cell(w, glyph('pencil'), 'ag-small', 'title="edit the control centre (not in the mockup)"')); break;
      default: break;
    }
  }
  return `<div class="ag-grid">${out.join('')}</div>`;
}

// the clock's page, redesigned (the owner, 2026-12-10: "we should redesign or remove this window", of the dash): the
// dash's six columns at 820 (a second clock beside the bar's, a stand-in weather, the system's stats) gave way to a
// narrow page at the control centre's width: the month, small and light, over the notifications, as a mac's
// notification centre opens from its clock. the bell's own page stays for the notifications alone.
export function agarthaDay(state, glyph, month, view = { mode: 'current', filter: 'all' }) {
  const now = new Date();
  const y = month.getFullYear();
  const m = month.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // monday first
  const start = new Date(y, m, 1 - first);
  const weeks = Math.ceil((first + new Date(y, m + 1, 0).getDate()) / 7);
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const today = d.toDateString() === now.toDateString();
    cells.push(`<span class="${d.getMonth() !== m ? 'out' : ''}${today ? ' today' : ''}">${d.getDate()}</span>`);
  }
  return `<div class="ag-day">
    <div class="ag-month-head"><span>${month.toLocaleString('en-GB', { month: 'long' }).toLowerCase()} <span class="dim">${y}</span></span>
      <span class="nav"><button class="chev" data-month="-1" aria-label="previous month">${glyph('back')}</button><button class="chev" data-month="1" aria-label="next month">${glyph('chev')}</button></span></div>
    <div class="ag-month"><div class="wk">${['m', 't', 'w', 't', 'f', 's', 's'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="days">${cells.join('')}</div></div>
    <div class="ag-notepage">${agarthaNotes(state, glyph, view)}</div></div>`;
}

// the notifications, as the vm's island draws them: the current ones (or "You're all caught up"), or the history with
// its filter chips (All, Last hour, Today, Yesterday, 7 days, each with its count; a chip shows only when it has some,
// All always); cards with the app and time, the title, the
// body and a Dismiss; a footer with the view's toggle, Clear All and do not disturb. used in the dash's card and as the
// bell's own narrow page (islandNotificationCenterNarrow).
const DAY = 86400000;
const FILTERS = [
  ['all', 'All', () => true],
  ['hour', 'Last hour', (n) => n.at >= Date.now() - 3600000],
  ['today', 'Today', (n, t0) => n.at >= t0],
  ['yesterday', 'Yesterday', (n, t0) => n.at >= t0 - DAY && n.at < t0],
  ['week', '7 days', (n, t0) => n.at >= t0 - 6 * DAY],
];
export function agarthaNotes(state, glyph, view = { mode: 'current', filter: 'all' }) {
  const history = view.mode === 'history';
  const t0 = new Date(new Date().toDateString()).getTime();
  const pool = history ? state.history ?? [] : state.notifications;
  const test = FILTERS.find((f) => f[0] === view.filter)?.[2] ?? (() => true);
  const list = history ? pool.filter((n) => test(n, t0)) : pool;
  const chips = history
    ? `<div class="ag-chips">${FILTERS.filter(([id, , f]) => id === 'all' || id === view.filter || pool.some((n) => f(n, t0))).map(([id, label, f]) => `<button class="ag-chip" data-ag-filter="${id}" ${id === view.filter ? 'aria-pressed="true"' : ''}>${id === view.filter ? glyph('check') : ''}${label} (${pool.filter((n) => f(n, t0)).length})</button>`).join('')}</div>`
    : '';
  const cards = list.length
    ? `<div class="ag-notes">${list.map((n) => {
        const i = pool.indexOf(n);
        return `<div class="ag-note"><div class="head">${esc(n.app || 'agartha')} · ${n.at.toTimeString().slice(0, 5)}</div><div class="title">${esc(n.title)}</div>${n.body ? `<div class="body">${esc(n.body)}</div>` : ''}<button class="act" data-ag-dismiss="${history ? 'h' : 'c'}${i}">Dismiss</button></div>`;
      }).join('')}</div>`
    : `<div class="ag-empty">${glyph('trophy', 'glyph big')}<span>${history ? 'Nothing here' : "You're all caught up"}</span></div>`;
  return `${chips}${cards}<div class="ag-note-foot"><button class="ag-round" data-ag-view title="${history ? 'current' : 'history'}">${glyph(history ? 'inbox' : 'history')}</button>
    <button class="ag-clear" data-clear ${pool.length ? '' : 'disabled'}>Clear All</button><button class="ag-round${state.toggles.dnd ? ' on' : ''}" data-tile="dnd" title="do not disturb">${glyph('bell')}</button></div>`;
}
