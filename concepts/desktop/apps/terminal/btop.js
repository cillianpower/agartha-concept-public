// btop in the terminal: the desktop's own windows as processes (closing one from here closes the window), with
// believable system processes, cpu cores and memory around them. the numbers are made up and move; the processes that
// are windows are real. keys: ↑/↓ (or j) select · k kills the selected window · q, esc or ctrl+c quits.
import { escapeHtml } from '../../../../src/lib/shell/ansi.js';

const CORES = 14; // mac16,7: an m4 pro with 10 performance and 4 efficiency cores
const MEM_GIB = 48;
const SUP = ['¹', '²', '³', '⁴'];

const APP_PROC = {
  terminal: ['ghostty', '/usr/bin/ghostty'],
  browser: ['zen', '/opt/zen/zen --name zen'],
  files: ['nautilus', '/usr/bin/nautilus --gapplication-service'],
  settings: ['gnome-control-center', '/usr/bin/gnome-control-center'],
  editor: ['gnome-text-editor', '/usr/bin/gnome-text-editor --gapplication-service'],
  widgets: ['gtk4-widget-factory', '/usr/bin/gtk4-widget-factory'],
  viewer: ['loupe', '/usr/bin/loupe'],
};
const SYSTEM = [
  [1, 'systemd', '/usr/lib/systemd/systemd --switched-root --system', 1, 'root', 18, 0.0],
  [612, 'dbus-broker', 'dbus-broker --log 4 --controller 9 --machine-id', 1, 'dbus', 6, 0.0],
  [904, 'NetworkManager', '/usr/sbin/NetworkManager --no-daemon', 4, 'root', 21, 0.1],
  [1288, 'niri', '/usr/bin/niri --session', 9, 'user', 212, 3.1],
  [1302, 'pipewire', '/usr/bin/pipewire', 3, 'user', 24, 0.4],
  [1304, 'wireplumber', '/usr/bin/wireplumber', 6, 'user', 38, 0.1],
  [1341, 'agartha-shell', '/usr/bin/agartha-shell (dux fork)', 22, 'user', 318, 2.4],
  [1377, 'xdg-desktop-por', '/usr/libexec/xdg-desktop-portal', 6, 'user', 29, 0.0],
  [1392, 'xdg-desktop-por', '/usr/libexec/xdg-desktop-portal-gnome', 7, 'user', 41, 0.0],
  [1460, 'tuned-ppd', '/usr/bin/python3 /usr/sbin/tuned-ppd', 3, 'root', 33, 0.0],
  [2210, 'bash', '/bin/bash', 1, 'user', 5, 0.0],
];

export class Btop {
  constructor({ el, desktop, charSize, setTitle, exit }) {
    this.el = el;
    this.desktop = desktop;
    this.charSize = charSize;
    this.exit = exit;
    this.sel = 0;
    this.note = '';
    this.cores = Array.from({ length: CORES }, (_, i) => (i < 10 ? 6 : 14) + Math.random() * 12);
    this.history = Array.from({ length: 400 }, (_, i) => 10 + 8 * Math.sin(i / 9) + Math.random() * 10);
    this.down = Array.from({ length: 400 }, () => Math.random() * 30);
    this.mem = { used: 14.2, cached: 9.6 };
    this.started = Date.now();
    el.classList.add('btop-on');
    // a fieldset's legend sits in its border, as btop's titles sit in its box lines
    const box = (name, n, right = '') => `<fieldset class="tb-box ${name}"><legend><i>${SUP[n]}</i>${name}</legend>${right ? `<span class="tb-r">${right}</span>` : ''}<div class="tb-in"></div></fieldset>`;
    el.innerHTML = `<div class="tb">${box('cpu', 0, '<span class="tb-clock"></span>')}${box('mem', 1)}${box('net', 2, 'wlan0')}${box('proc', 3, 'cpu lazy')}</div>`;
    this.boxes = Object.fromEntries([...el.querySelectorAll('.tb-box')].map((b) => [b.classList[1], b.querySelector('.tb-in')]));
    this.clock = el.querySelector('.tb-clock');
    setTitle('btop');
    this.timer = setInterval(() => { this.tick(); this.render(); }, 1000);
  }

  tick() {
    const wins = this.desktop.windows().length;
    this.cores = this.cores.map((v, i) => {
      const base = (i < 10 ? 5 : 12) + wins * 1.2;
      return Math.max(1, Math.min(100, v + (base - v) * 0.3 + (Math.random() - 0.45) * 14 + (Math.random() < 0.04 ? 40 : 0)));
    });
    this.history.push(this.cpu());
    this.history.shift();
    this.down.push(Math.max(0, this.down.at(-1) * 0.6 + Math.random() * 25 + (Math.random() < 0.1 ? 60 : 0)));
    this.down.shift();
    this.mem.used = Math.max(10, Math.min(30, this.mem.used + (Math.random() - 0.5) * 0.2));
  }
  cpu() {
    return this.cores.reduce((s, v) => s + v, 0) / CORES;
  }

  procs() {
    const wins = this.desktop.windows();
    const list = SYSTEM.map(([pid, name, cmd, threads, user, mem, cpu]) => ({ pid, name, cmd, threads, user, mem, cpu: Math.max(0, cpu + (Math.random() - 0.5) * cpu) }));
    for (const w of wins) {
      const [name, cmd] = APP_PROC[w.app] ?? [w.app, `/usr/bin/${w.app}`];
      const heavy = w.app === 'browser' ? 6 : w.app === 'terminal' ? 1 : 2;
      list.push({ pid: 3000 + w.id * 17, name, cmd: `${cmd}  (${w.title})`, threads: heavy * 4 + 3, user: 'user', mem: heavy * 96 + (w.id % 7) * 11, cpu: Math.random() * heavy * (w.focused ? 2 : 0.6), win: w });
    }
    list.push({ pid: 4242, name: 'btop', cmd: 'btop', threads: 2, user: 'user', mem: 9, cpu: 0.6 + Math.random() });
    return list.sort((a, b) => b.cpu - a.cpu || a.pid - b.pid);
  }

  dims(inner) {
    const { w, h } = this.charSize();
    return { cols: Math.max(10, Math.floor(inner.clientWidth / w)), rows: Math.max(1, Math.floor(inner.clientHeight / h)) };
  }
  // braille, ■ and arrows come from fallback fonts of other widths; each is held to one cell
  set(el, html) {
    el.innerHTML = html.replace(/[\u2190-\u21ff\u25a0-\u25ff\u2800-\u28ff]/g, (ch) => `<i class="c">${ch}</i>`);
  }

  render() {
    const d = new Date();
    this.clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    this.renderCpu();
    this.renderMem();
    this.renderNet();
    this.renderProc();
  }

  renderCpu() {
    const el = this.boxes.cpu;
    const { cols, rows } = this.dims(el);
    const twoCols = cols > 110;
    const coreW = 24;
    const panel = twoCols ? coreW * 2 + 1 : coreW;
    const graphW = Math.max(8, cols - panel - 2);
    const graph = braille(this.history, graphW, rows, 100);
    const perCol = twoCols ? Math.ceil(CORES / 2) : CORES;
    const lines = [];
    const head = `${'M4 Pro'.padEnd(coreW - 8)}${(3.6 + Math.random() * 0.9).toFixed(1)} GHz`;
    for (let r = 0; r < rows; r++) {
      let right = '';
      if (r === 0) right = `<span class="hd">${escapeHtml(head.padEnd(panel))}</span>`;
      else {
        const parts = [];
        for (let c = 0; c < (twoCols ? 2 : 1); c++) {
          const i = c * perCol + (r - 1);
          if (r - 1 < perCol && i < CORES) parts.push(coreLine(i, this.cores[i], coreW));
          else parts.push(' '.repeat(coreW));
        }
        if (r === rows - 1 && rows - 1 <= perCol) parts[parts.length - 1] = `<span class="f5">${`Load avg: 0.${42 + (r % 3)} 0.37 0.31`.slice(0, coreW).padEnd(coreW)}</span>`;
        right = parts.join(' ');
      }
      lines.push(`${graph[r]}  ${right}`);
    }
    this.set(el, `<div class="tb-graph">${lines.join('\n')}</div>`);
    // the total over the graph's top-left, as btop prints it
    el.insertAdjacentHTML('afterbegin', `<span style="position:absolute;left:0;top:0;background:rgba(19,19,21,.6)">CPU ${meter(this.cpu(), 10)} ${String(Math.round(this.cpu())).padStart(3)}%</span>`);
  }

  renderMem() {
    const el = this.boxes.mem;
    const { cols, rows } = this.dims(el);
    const used = this.mem.used;
    const cached = this.mem.cached;
    const free = MEM_GIB - used - cached;
    const avail = MEM_GIB - used;
    const rowsOut = [`<span class="hd">Total:</span>${`${MEM_GIB.toFixed(1)} GiB`.padStart(cols - 6)}`];
    const item = (label, gib) => {
      const pct = (gib / MEM_GIB) * 100;
      return [`${label}${`${gib.toFixed(1)} GiB`.padStart(cols - label.length)}`, `${meter(pct, cols - 6)} ${String(Math.round(pct)).padStart(3)}%`];
    };
    for (const [l, g] of [['Used:', used], ['Available:', avail], ['Cached:', cached], ['Free:', free]]) rowsOut.push(...item(l, g));
    this.set(el, rowsOut.slice(0, rows).join('\n'));
  }

  renderNet() {
    const el = this.boxes.net;
    const { cols, rows } = this.dims(el);
    const now = this.down.at(-1);
    const graph = braille(this.down, cols, Math.max(1, rows - 2), 120);
    this.set(el, [`<span class="f2">▼</span> ${(now / 10).toFixed(1)} MiB/s${'Download'.padStart(cols - 14)}`, `<span class="f1">▲</span> ${(20 + Math.random() * 90).toFixed(0)} KiB/s${'Upload'.padStart(cols - 14)}`, ...graph].slice(0, rows).join('\n'));
  }

  renderProc() {
    const el = this.boxes.proc;
    const { cols, rows } = this.dims(el);
    const procs = (this.list = this.procs());
    this.sel = Math.min(this.sel, procs.length - 1);
    const cmdW = Math.max(0, cols - 7 - 16 - 8 - 9 - 7 - 6 - 1);
    const row = (p) => `${String(p.pid).padStart(6)} ${p.name.slice(0, 15).padEnd(16)}${cmdW > 6 ? p.cmd.slice(0, cmdW - 1).padEnd(cmdW) : ''}${String(p.threads).padStart(7)} ${p.user.padEnd(8)}${String(p.mem).padStart(5)}M ${p.cpu.toFixed(1).padStart(5)}`;
    const header = `<span class="hd">${escapeHtml(`${'Pid:'.padStart(6)} ${'Program:'.padEnd(16)}${cmdW > 6 ? 'Command:'.padEnd(cmdW) : ''}${'Threads:'.padStart(7)} ${'User:'.padEnd(8)}${'MemB'.padStart(6)} ${'Cpu%'.padStart(5)}`)}</span>`;
    const body = rows - 2;
    const start = Math.max(0, Math.min(this.sel - Math.floor(body / 2), procs.length - body));
    const shown = procs.slice(start, start + body).map((p, i) => {
      const text = escapeHtml(row(p));
      const cls = start + i === this.sel ? 'sel' : p.win ? 'f4' : '';
      return cls ? `<span class="${cls}">${text}</span>` : text;
    });
    while (shown.length < body) shown.push('');
    const foot = this.note ? `<span class="f3">${escapeHtml(this.note.slice(0, cols))}</span>` : `<span class="f5">${escapeHtml(`↑↓ select  k kill window  q quit   ${this.sel + 1}/${procs.length}`.slice(0, cols))}</span>`;
    this.set(el, [header, ...shown, foot].join('\n'));
  }

  key(e) {
    const k = e.key;
    if (k === 'q' || k === 'Escape' || (e.ctrlKey && k.toLowerCase() === 'c')) { this.exit(0); return; }
    if (k === 'ArrowDown' || k === 'j') this.sel = Math.min((this.list?.length ?? 1) - 1, this.sel + 1);
    else if (k === 'ArrowUp') this.sel = Math.max(0, this.sel - 1);
    else if (k === 'Home' || k === 'g') this.sel = 0;
    else if (k === 'End' || k === 'G') this.sel = (this.list?.length ?? 1) - 1;
    else if (k === 'k' || k === 'Delete') {
      const p = this.list?.[this.sel];
      if (p?.win) { this.desktop.closeWindow(p.win.id); this.note = `sent SIGTERM to ${p.pid} (${p.name}): its window closes`; }
      else if (p) this.note = `${p.name} (${p.pid}) isn't a window; the concept only stops windows`;
      clearTimeout(this.noteTimer);
      this.noteTimer = setTimeout(() => { this.note = ''; this.renderProc(); }, 3000);
    } else return false;
    this.renderProc();
  }

  destroy() {
    clearInterval(this.timer);
    clearTimeout(this.noteTimer);
  }
}

// a meter of ■, coloured along its length as btop's default theme does (green, then yellow, then red)
function meter(pct, width) {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * width);
  let s = '';
  for (let i = 0; i < width; i++) {
    const at = i / width;
    const cls = i >= filled ? 'f5' : at < 0.5 ? 'f2' : at < 0.8 ? 'f3' : 'f1';
    s += `<span class="${cls}">■</span>`;
  }
  return `<span class="m">${s}</span>`;
}
function coreLine(i, v, w) {
  const label = `C${i}`.padEnd(4);
  const pct = `${String(Math.round(v)).padStart(3)}%`;
  return `${label}${meter(v, w - label.length - pct.length - 1)} ${pct}`;
}

// a braille graph of the newest samples: two samples per character, four dots per row, coloured by height
function braille(samples, width, rows, max) {
  const n = width * 2;
  const data = samples.slice(-n);
  while (data.length < n) data.unshift(0);
  const levels = data.map((v) => Math.round((Math.max(0, Math.min(max, v)) / max) * rows * 4));
  const LEFT = [0x40, 0x04, 0x02, 0x01]; // dots 7, 3, 2, 1: bottom to top
  const RIGHT = [0x80, 0x20, 0x10, 0x08]; // dots 8, 6, 5, 4
  const out = [];
  for (let r = rows - 1; r >= 0; r--) {
    // r counts rows from the bottom; out is top first
    const frac = (r + 0.5) / rows;
    const cls = frac < 0.5 ? 'f2' : frac < 0.8 ? 'f3' : 'f1';
    let line = '';
    for (let c = 0; c < width; c++) {
      const a = Math.max(0, Math.min(4, levels[c * 2] - r * 4));
      const b = Math.max(0, Math.min(4, levels[c * 2 + 1] - r * 4));
      let code = 0x2800;
      for (let k = 0; k < a; k++) code |= LEFT[k];
      for (let k = 0; k < b; k++) code |= RIGHT[k];
      line += String.fromCharCode(code);
    }
    out.unshift(`<span class="${cls}">${line}</span>`);
  }
  return out.reverse();
}
