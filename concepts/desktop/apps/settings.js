// settings: gnome's control centre, drawn on adwaita.css. pages: wi-fi, bluetooth, displays (the 16-inch's measured
// numbers from tokens/hardware), sound, appearance (the wallpaper, and the gtk style: libagartha or adwaita, the
// same switch as the controls column), about (from /etc/os-release in the vfs).
// the networks and devices are made up for the mockup; the state is kept in localStorage.
import { icon, h, esc, gtkRoot, headerbar, button, switchHtml, radioHtml, scaleHtml, wireControls, popoverMenu, toast, dialog } from '../../../src/lib/gtk/ui.js';
import { OVERRIDES, readToolkit } from '../../../src/lib/gtk/libagartha.js';
import mbp from '../../../tokens/hardware/macbook-pro-16.json';
import { agarthaWalls, testWalls, wallUrl } from '../walls/index.js';
import './settings.css';

const wallButtons = (names, cur) => `<div class="walls">${names.map((n) => `<button data-wall="${n}" aria-pressed="${cur === n}" aria-label="${n}" title="${n.replace(/-/g, ' ')}" style="background-image:url(${wallUrl(n)})"></button>`).join('')}</div>`;

const KEY = 'agartha-settings-v1';
const DEFAULTS = {
  wifi: true, network: 'hearth', bluetooth: true, paired: { 'mx master 3s': true, 'airpods pro': false, 'keychron q1': true },
  volume: 62, input: 48, overamp: false, alerts: true, nightLight: false, scale: 2, refresh: 120, wallpaper: null,
};
const NETWORKS = [
  { name: 'hearth', bars: 4, secure: true }, { name: 'hearth-5g', bars: 3, secure: true }, { name: 'eduroam', bars: 2, secure: true },
  { name: 'cafe guest', bars: 2, secure: false }, { name: 'DIRECT-printer', bars: 1, secure: true },
];
const DEVICES = [
  { name: 'mx master 3s', kind: 'mouse', battery: 80 }, { name: 'airpods pro', kind: 'speaker', battery: 55 }, { name: 'keychron q1', kind: 'keyboard', battery: null },
];

const PAGES = [
  { id: 'wifi', label: 'Wi-Fi', ic: 'wifi' },
  { id: 'bluetooth', label: 'Bluetooth', ic: 'bt' },
  'sep',
  { id: 'displays', label: 'Displays', ic: 'display' },
  { id: 'sound', label: 'Sound', ic: 'speaker' },
  { id: 'appearance', label: 'Appearance', ic: 'palette' },
  'sep',
  { id: 'about', label: 'About', ic: 'info' },
];

export default {
  id: 'settings',
  label: 'Settings',
  about: 'wi-fi, displays, sound, appearance',
  keywords: ['control centre', 'preferences', 'wallpaper', 'display', 'bluetooth', 'wifi', 'about'],
  toolkit: 'gtk',
  create(ctx) {
    const { win, desktop, vfs } = ctx;
    const root = gtkRoot(ctx.el, 'settings');
    let s;
    try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { s = { ...DEFAULTS }; }
    const save = () => localStorage.setItem(KEY, JSON.stringify(s));
    let page = PAGES.some((p) => p !== 'sep' && p.id === ctx.args.page) ? ctx.args.page : 'wifi';
    let filter = '';

    root.innerHTML = `<div class="g-split">
      <aside class="g-sidebar-pane">${headerbar({ title: 'Settings', close: false, end: button('', { ic: 'menu', cls: 'flat', attrs: 'data-act="menu" aria-label="main menu"' }) })}
        <div class="search"><label class="g-entry">${icon('search')}<input data-filter placeholder="Search" spellcheck="false"></label></div>
        <nav class="g-nav" data-nav></nav></aside>
      <section class="g-content-pane">${headerbar({ title: '' })}<div class="page" data-page tabindex="-1"></div></section></div>`;
    const $ = (q) => root.querySelector(q);
    const pageEl = $('[data-page]');

    function nav() {
      const f = filter.toLowerCase();
      $('[data-nav]').innerHTML = PAGES.filter((p) => p === 'sep' ? !f : p.label.toLowerCase().includes(f) || p.id.includes(f))
        .map((p) => (p === 'sep' ? '<div class="g-sep"></div>' : `<div class="g-navrow" data-go="${p.id}" aria-selected="${p.id === page}">${icon(p.ic)}<span>${p.label}</span></div>`)).join('');
    }
    const row = (title, { sub = '', suffix = '', lead = '', cls = '', attrs = '' } = {}) =>
      `<div class="g-row ${cls}" ${attrs}>${lead ? icon(lead, 'lead') : ''}<div class="text"><span>${title}</span>${sub ? `<span class="subtitle">${sub}</span>` : ''}</div>${suffix ? `<div class="suffix">${suffix}</div>` : ''}</div>`;
    const group = (title, body, { desc = '', suffix = '' } = {}) =>
      `<div class="g-group">${title || suffix ? `<div class="head" style="flex-direction:row;align-items:end"><div style="flex:1;display:flex;flex-direction:column;gap:3px">${title ? `<span class="heading">${title}</span>` : ''}${desc ? `<span class="caption">${desc}</span>` : ''}</div>${suffix}</div>` : ''}${body}</div>`;
    const signal = (n) => `<span class="signal">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}" style="height:${i * 3}px"></i>`).join('')}</span>`;

    const draw = {
      wifi: () => `${group('', `<div class="g-list">${row('Wi-Fi', { suffix: switchHtml(s.wifi, 'data-key="wifi"') })}</div>`)}
        ${s.wifi ? group('Visible Networks', `<div class="g-list">${NETWORKS.map((n) => row(esc(n.name), {
          cls: 'activatable', attrs: `data-net="${esc(n.name)}"`, lead: 'wifi',
          sub: n.name === s.network ? '<span class="connected">Connected</span>' : n.secure ? '' : 'Open network',
          suffix: `${n.secure ? icon('lock') : ''}${signal(n.bars)}${n.name === s.network ? icon('check') : ''}`,
        })).join('')}</div>`, { suffix: button('', { ic: 'rotate', cls: 'flat', attrs: 'data-act="rescan" aria-label="rescan"' }) })
        : `<div class="g-status" style="padding-top:60px">${icon('wifi')}<div class="title-2">Wi-Fi is Off</div><div class="dim">Turn on Wi-Fi to connect to a network</div></div>`}`,
      bluetooth: () => `${group('', `<div class="g-list">${row('Bluetooth', { sub: s.bluetooth ? `Visible as “${esc(vfs.host)}”` : '', suffix: switchHtml(s.bluetooth, 'data-key="bluetooth"') })}</div>`)}
        ${s.bluetooth ? group('Devices', `<div class="g-list">${DEVICES.map((d) => row(esc(d.name), {
          lead: d.kind, cls: 'activatable', attrs: `data-dev="${esc(d.name)}"`,
          sub: s.paired[d.name] ? `Connected${d.battery != null ? ` · ${d.battery}%` : ''}` : 'Disconnected',
          suffix: icon('chevron', 'row-chevron'),
        })).join('')}</div>`) : ''}`,
      displays: () => {
        const p = mbp.panel;
        const lw = p.width / s.scale;
        const lh = p.height / s.scale;
        const k = 150 / p.width;
        return `<div class="arrange"><div class="mon sel" style="width:${p.width * k}px;height:${p.height * k}px"><span class="notch" style="width:${mbp.notch.width * k}px;height:${mbp.notch.height * k}px"></span>1</div></div>
        ${group('Built-in Display', `<div class="g-list">
          ${row('Resolution', { sub: 'the panel’s native mode, notch strip shown', suffix: `<span class="value">${p.width} × ${p.height}</span>` })}
          ${row('Scale', { sub: `${lw} × ${lh} logical`, suffix: `<span class="g-linked">${[1, 1.5, 2].map((v) => button(`${v * 100}%`, { cls: s.scale === v ? 'checked' : '', attrs: `data-scale="${v}" aria-pressed="${s.scale === v}"` })).join('')}</span>` })}
          ${row('Refresh Rate', { suffix: `<span class="g-linked">${[60, p.refresh_hz].map((v) => button(`${v} Hz`, { attrs: `data-refresh="${v}" aria-pressed="${s.refresh === v}"` })).join('')}</span>` })}
          ${row('Night Light', { sub: 'warmer colours after sunset', suffix: switchHtml(s.nightLight, 'data-key="nightLight"') })}</div>`,
          { desc: esc(mbp.name) })}
        ${group('Notch', `<div class="g-list">
          ${row('Size', { sub: 'measured to the pixel', suffix: `<span class="value">${mbp.notch.width} × ${mbp.notch.height}</span>` })}
          ${row('Bottom Corners', { suffix: `<span class="value">${mbp.notch.bottom_corner.radius} px ${mbp.notch.bottom_corner.shape}</span>` })}
          ${row('Glass Corners', { suffix: `<span class="value">${mbp.top_corners.radius} px ${mbp.top_corners.shape}</span>` })}</div>`,
          { desc: `panel pixels, from tokens/hardware (${esc(mbp.measured.split(',')[0])})` })}`;
      },
      sound: () => `${group('Output', `<div class="g-list">
          ${row('Output Device', { suffix: button('MacBook Pro Speakers', { cls: 'g-dropdown', attrs: 'data-act="output"' }) })}
          ${row('Volume', { lead: 'speaker', suffix: `${scaleHtml(s.volume, 'data-key="volume"')}<span class="value" data-v="volume" style="width:36px;text-align:right">${s.volume}%</span>` })}
          ${row('Over-Amplification', { sub: 'volume above 100% may distort', suffix: switchHtml(s.overamp, 'data-key="overamp"') })}</div>`)}
        ${group('Input', `<div class="g-list">
          ${row('Input Device', { suffix: button('MacBook Pro Microphone', { cls: 'g-dropdown', attrs: 'data-act="input"' }) })}
          ${row('Volume', { suffix: `${scaleHtml(s.input, 'data-key="input"')}<span class="value" data-v="input" style="width:36px;text-align:right">${s.input}%</span>` })}</div>`)}
        ${group('Sounds', `<div class="g-list">${row('Alert Sounds', { suffix: switchHtml(s.alerts, 'data-key="alerts"') })}</div>`)}`,
      appearance: () => {
        const tk = readToolkit(root.closest('.screen') ?? root);
        const cur = s.wallpaper ?? desktop.wallpaper?.() ?? null;
        // what libagartha changes from adwaita, each with its spec line. read only: the switches were culled on
        // 2026-12-09, and round 2's identity pass answers the ones marked open
        return `${group('libagartha', `<div class="g-list">${OVERRIDES.filter((o) => !tk.off.includes(o.id)).map((o) => row(esc(o.label), {
          sub: `${esc(o.source)}${o.status === 'decided' ? '' : ` · ${o.status}`}`,
        })).join('')}</div>`, { desc: 'how gtk apps are drawn: adwaita, with these changes' })}
        ${group('Background', wallButtons(agarthaWalls, cur), { desc: 'agartha’s wallpapers' })}
        ${testWalls.length ? group('Light, to test', wallButtons(testWalls, cur), { desc: 'from the dotfiles, for light mode; not agartha’s' }) : ''}`;
      },
      about: () => {
        let os = {};
        try { os = Object.fromEntries(vfs.read('/etc/os-release').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')])); } catch {}
        const name = os.PRETTY_NAME ?? os.NAME ?? 'agartha';
        return `<div class="about-hero"><div class="mark">${icon('display')}</div><div class="title-1">${esc(os.NAME ?? 'agartha')}</div><div class="dim">${esc(os.VERSION ?? '')}</div></div>
        ${group('', `<div class="g-list">
          ${row('Device Name', { suffix: `<span class="value">${esc(vfs.host)}</span>${icon('chevron', 'row-chevron')}`, cls: 'activatable', attrs: 'data-act="rename"' })}
          ${row('Operating System', { suffix: `<span class="value">${esc(name)}</span>` })}
          ${row('Hardware Model', { suffix: `<span class="value">${esc(mbp.name)}</span>` })}
          ${row('Display', { suffix: `<span class="value">${mbp.panel.width} × ${mbp.panel.height}, ${mbp.panel.refresh_hz} Hz</span>` })}
          ${os.HOME_URL ? row('Website', { suffix: `<span class="value">${esc(os.HOME_URL)}</span>${icon('external')}`, cls: 'activatable', attrs: `data-url="${esc(os.HOME_URL)}"` }) : ''}
          </div>`)}
        ${group('', `<div class="g-list">${row('System Details', { sub: 'every line of /etc/os-release', suffix: icon('chevron', 'row-chevron'), cls: 'activatable', attrs: 'data-act="details"' })}</div>`)}`;
      },
    };

    function show(id) {
      page = id;
      nav();
      const p = PAGES.find((x) => x.id === id);
      root.querySelector('.g-content-pane [data-title]').textContent = p.label;
      pageEl.innerHTML = `<div class="g-clamp">${draw[id]()}</div>`;
      win.setTitle(`${p.label}`);
    }

    wireControls(pageEl, (el, v) => {
      const key = el.dataset.key;
      if (!key) return;
      s[key] = v;
      save();
      if (el.classList.contains('g-scale')) { const out = pageEl.querySelector(`[data-v="${key}"]`); if (out) out.textContent = `${v}%`; return; }
      if (key === 'wifi' || key === 'bluetooth') show(page);
    });

    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-go], [data-close], [data-act], [data-net], [data-dev], [data-scale], [data-refresh], [data-mode], [data-wall], [data-url]');
      if (!t) return;
      const d = t.dataset;
      if (d.close != null) return win.close();
      if (d.go) return show(d.go);
      if (d.net) {
        const n = NETWORKS.find((x) => x.name === d.net);
        if (n.name === s.network) return;
        if (!n.secure) { s.network = n.name; save(); show(page); return; }
        dialog(root, {
          heading: `Connect to “${n.name}”`, body: 'Passwords or encryption keys are required to access this network.',
          extra: '<label class="g-entry" style="margin-top:12px"><input type="password" placeholder="Password" data-pass></label>',
          actions: [{ label: 'Cancel' }, { label: 'Connect', style: 'suggested', action: () => { s.network = n.name; save(); show(page); toast(root, `Connected to ${n.name}`); } }],
        });
        setTimeout(() => root.querySelector('[data-pass]')?.focus());
        return;
      }
      if (d.dev) {
        s.paired[d.dev] = !s.paired[d.dev]; save(); show(page);
        toast(root, `${d.dev} ${s.paired[d.dev] ? 'connected' : 'disconnected'}`);
        return;
      }
      if (d.scale) { s.scale = +d.scale; save(); show(page); return; }
      if (d.refresh) { s.refresh = +d.refresh; save(); show(page); return; }
      if (d.wall) {
        s.wallpaper = d.wall; save();
        if (desktop.setWallpaper) desktop.setWallpaper(d.wall);
        else toast(root, 'the desktop has no setWallpaper yet');
        show(page);
        return;
      }
      if (d.url) return desktop.open('browser', { url: d.url });
      ({
        menu: () => popoverMenu(root, t, [{ label: 'About Settings', action: () => dialog(root, { heading: 'Settings', body: 'gnome’s control centre, drawn in the concept on adwaita.css and libagartha.' }) }]),
        rescan: () => toast(root, 'Scanning for networks…', { ms: 1500 }),
        output: () => popoverMenu(root, t, [{ label: 'MacBook Pro Speakers', icon: 'check' }, { label: 'AirPods Pro', disabled: !s.paired['airpods pro'] }]),
        input: () => popoverMenu(root, t, [{ label: 'MacBook Pro Microphone', icon: 'check' }]),
        rename: () => dialog(root, { heading: 'Rename Device', body: 'The device name is used to identify this device when it is viewed over the network, or when pairing Bluetooth devices.',
          extra: `<label class="g-entry" style="margin-top:12px"><input value="${esc(vfs.host)}" data-host></label>`,
          actions: [{ label: 'Cancel' }, { label: 'Rename', style: 'suggested', action: (dim) => { vfs.host = dim.querySelector('[data-host]').value.trim() || vfs.host; show(page); } }] }),
        details: () => { let txt = ''; try { txt = vfs.read('/etc/os-release'); } catch {} dialog(root, { heading: 'System Details', sheet: true, extra: `<pre class="monospace caption" style="text-align:left;white-space:pre-wrap;margin:12px 0 0;user-select:text">${esc(txt)}</pre>` }); },
      })[d.act]?.();
    });
    $('[data-filter]').addEventListener('input', (e) => {
      filter = e.target.value;
      nav();
      const first = root.querySelector('[data-go]');
      if (first && filter) show(first.dataset.go);
    });
    $('[data-filter]').addEventListener('keydown', (e) => { if (e.key === 'Escape' && filter) { e.stopPropagation(); e.target.value = ''; filter = ''; nav(); } });

    show(page);
    return {
      focus() { if (!root.contains(document.activeElement)) pageEl.focus({ preventScroll: true }); },
      destroy() {},
    };
  },
};
