// ghostty, as agartha configures it (config/ghostty/config and themes/Agartha-Dark, synced to tokens.ghostty): shared
// desktop material, no decorations, fragment mono at 8 pt (ghostty on linux takes 96 dpi: 10.67 logical
// px), the theme's palette, a bar cursor, ctrl+c copies when there's a selection.
// it runs a bash-like shell (src/lib/shell) on the desktop's shared files, so what you do here shows in files and the
// other way. full-screen programs (btop, nvim) draw over the scrollback, as on an alternate screen.
//
// keys: the desktop takes its mod chords first (option in a browser, cmd on the mac host) and ctrl+space; this app binds
// neither. everything else arrives here through dom focus on a hidden textarea marked data-takes-keys.
import './terminal/terminal.css';
import { popoverMenu, localPoint, gtkRoot } from '../../../src/lib/gtk/ui.js';
import tokens from '../../../tokens/agartha.json';

const GHOSTTY = tokens.ghostty;
const FONT_PX = +(GHOSTTY.fontSize * 96 / 72).toFixed(2);
import { Shell } from '../../../src/lib/shell/shell.js';
import { complete } from '../../../src/lib/shell/complete.js';
import { AnsiHtml, escapeHtml, strip } from '../../../src/lib/shell/ansi.js';
import { columns } from '../../../src/lib/shell/commands.js';
import { Btop } from './terminal/btop.js';
import { Nvim } from './terminal/nvim.js';
import { tabbed } from './terminal/tabs.js';
import { PtyTerminal } from './terminal/pty.js';

const HISTORY_KEY = 'agartha-terminal-history';
const SCROLLBACK = 4000; // lines kept, roughly (ghostty's default is a byte limit; this is the concept's)

function loadHistory() {
  try { return JSON.parse(sessionStorage.getItem(HISTORY_KEY)) ?? []; } catch { return []; }
}
function saveHistory(h) {
  try { sessionStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(-500))); } catch {}
}

export default {
  id: 'terminal',
  label: 'Ghostty',
  about: 'a terminal emulator',
  keywords: ['shell', 'console', 'command line', 'bash', 'cli'],
  toolkit: 'terminal',
  opens: ['text'],
  create(ctx) {
    // tabs (terminal/tabs.js), each a terminal: the owner's shell on a real pty when the local bridge is there
    // (terminal/pty.js), the mock shell below otherwise (?fresh, ?mock, captures, a phone)
    const real = !!ctx.desktop.bridge?.info.pty;
    return tabbed(ctx, (c) => (real ? new PtyTerminal(c) : new Terminal(c)));
  },
};

class Terminal {
  constructor({ el, args, vfs, win, desktop }) {
    this.el = el;
    this.vfs = vfs;
    this.win = win;
    this.desktop = desktop;
    el.classList.add('term');
    el.style.fontFamily = `"${GHOSTTY.fontFamily}", ui-monospace, Menlo, monospace`;
    el.style.fontSize = `${FONT_PX}px`;
    el.tabIndex = -1;
    el.dataset.takesKeys = '';
    el.innerHTML = `
      <div class="term-scroll"><div class="term-out"></div><div class="term-line"></div></div>
      <div class="term-screen" hidden></div>
      <textarea class="term-keys" data-takes-keys autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="terminal input"></textarea>
      <span class="term-measure" aria-hidden="true">${'M'.repeat(100)}</span>`;
    this.scrollEl = el.querySelector('.term-scroll');
    this.outEl = el.querySelector('.term-out');
    this.lineEl = el.querySelector('.term-line');
    this.screenEl = el.querySelector('.term-screen');
    this.keys = el.querySelector('.term-keys');
    this.measureEl = el.querySelector('.term-measure');

    this.ansi = new AnsiHtml();
    this.buf = '';
    this.cur = 0;
    this.histIndex = null; // null: editing the draft
    this.draft = '';
    this.running = null; // { abort } while a command runs
    this.tui = null;
    this.atLineStart = true;
    this.lastTab = null;
    this.closed = false;

    const history = loadHistory();
    this.sh = new Shell({ vfs, history, host: this.host() });

    el.addEventListener('keydown', (e) => this.onKey(e));
    this.keys.addEventListener('paste', (e) => {
      e.preventDefault();
      this.paste(e.clipboardData.getData('text/plain'));
    });
    // a click without a drag puts the keys back; a drag leaves the selection for copying
    el.addEventListener('mouseup', () => {
      const sel = getSelection();
      if (sel && !sel.isCollapsed && el.contains(sel.anchorNode)) el.focus({ preventScroll: true });
      else this.focus();
    });
    this.keys.addEventListener('blur', () => el.classList.remove('focused'));
    this.keys.addEventListener('focus', () => el.classList.add('focused'));
    // ghostty's context menu (gtk: a popover menu), its sections as ghostty 1.x has them on linux, flattened. the
    // concept runs no splits, tabs or inspector, so those are shown and inert. the popover is gtk's, so it takes
    // libagartha like any gtk app's: a gtk layer over the terminal carries it.
    this.menus = document.createElement('div');
    this.menus.className = 'term-menus';
    el.append(this.menus);
    gtkRoot(this.menus);
    Object.assign(this.menus.style, { inset: '0', pointerEvents: 'none', background: 'none' });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const sel = getSelection();
      const has = !!(sel && !sel.isCollapsed && el.contains(sel.anchorNode));
      const inert = { disabled: true };
      popoverMenu(this.menus, localPoint(this.menus, e), [
        { label: 'Copy', accel: 'Ctrl+C', disabled: !has, action: () => navigator.clipboard?.writeText(sel.toString()) },
        { label: 'Paste', accel: 'Ctrl+V', action: async () => { try { this.paste(await navigator.clipboard.readText()); } catch {} } },
        'sep',
        { label: 'Clear', action: () => this.clear() },
        { label: 'Reset', action: () => this.clear() },
        'sep',
        { label: 'Split Right', accel: 'Ctrl+O', ...inert },
        { label: 'Split Down', accel: 'Ctrl+E', ...inert },
        'sep',
        { label: 'New Tab', accel: 'Ctrl+T', ...(this.win.newTab ? { action: () => this.win.newTab() } : inert) },
        ...(this.win.closeTab ? [{ label: 'Close Tab', accel: 'Ctrl+W', action: () => this.win.closeTab() }] : []),
        { label: 'New Window', accel: 'Ctrl+N', action: () => this.desktop.open('terminal') },
        'sep',
        { label: 'Open Configuration', ...inert },
        { label: 'Reload Configuration', accel: 'Ctrl+Shift+,', ...inert },
        { label: 'Terminal Inspector', accel: 'Ctrl+I', ...inert },
      ]);
      for (const p of this.menus.querySelectorAll('.g-popover')) p.style.pointerEvents = 'auto';
    });
    this.resize = new ResizeObserver(() => this.tui?.render());
    this.resize.observe(el);

    this.start(args);
  }

  host() {
    return {
      clear: () => this.clear(),
      cols: () => this.size().cols,
      rows: () => this.size().rows,
      tui: (name, argv) => this.runTui(name, argv),
      open: (app, args) => this.desktop.open(app, args),
      openPath: (path, cwd) => this.desktop.openPath(path, cwd),
      notify: (n) => this.desktop.notify(n),
      windows: () => this.desktop.windows(),
      workspaces: () => this.desktop.workspaces(),
      exit: () => { this.closing = true; },
    };
  }

  async start(args) {
    await this.sh.ready;
    // opened on a file or a folder (from files, or `open` here): cd there, and a text file opens in nvim
    const path = args?.path ?? args?.file;
    let line = null;
    if (path) {
      const st = this.vfs.node(path);
      if (st?.type === 'dir') this.sh.cd(path);
      else if (st) {
        const dir = path.replace(/\/[^/]*$/, '') || '/';
        this.sh.cd(dir);
        line = `nvim ${quote(path.slice(dir.length + (dir === '/' ? 0 : 1)))}`;
      }
    }
    if (args?.argv?.length) line = args.argv.map(quote).join(' ');
    if (line) await this.execute(line, { echo: true, history: false });
    this.showPrompt();
  }

  // ---- geometry ----
  // in layout px (the stage may scale the screen, so not getBoundingClientRect)
  charSize() {
    const lh = parseFloat(getComputedStyle(this.el).lineHeight) || 17;
    return { w: this.measureEl.offsetWidth / 100 || 7.8, h: lh };
  }
  size() {
    const { w, h } = this.charSize();
    const cs = getComputedStyle(this.scrollEl);
    const width = this.scrollEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const height = this.el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    return { cols: Math.max(20, Math.floor(width / w)), rows: Math.max(5, Math.floor(height / h)) };
  }

  // ---- output ----
  write(text) {
    if (!text) return;
    text = String(text).replace(/\r\n/g, '\n');
    this.outEl.insertAdjacentHTML('beforeend', blocks(this.ansi.toHtml(text)));
    this.atLineStart = strip(text).endsWith('\n') || (this.atLineStart && strip(text) === '');
    this.trim();
    this.stick();
  }
  writeHtml(html, endsLine = true) {
    this.outEl.insertAdjacentHTML('beforeend', html);
    this.atLineStart = endsLine;
    this.stick();
  }
  trim() {
    // drop the oldest output once the scrollback is long; a span may span lines, so this is by node, roughly
    if (this.outEl.childNodes.length < SCROLLBACK * 2) return;
    while (this.outEl.childNodes.length > SCROLLBACK) this.outEl.firstChild.remove();
  }
  stick() {
    this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
  }
  clear() {
    this.outEl.textContent = '';
    this.atLineStart = true;
  }

  // ---- the prompt and the line editor ----
  promptHtml() {
    const { cwd, branch, user, host, zsh } = this.sh.prompt();
    // agartha's zsh prompt (config/zsh/zshrc, PROMPT='%n@%m:%~%# '): plain, user@host:cwd% ; without a .zshrc, the
    // dotfiles' prompt: the cwd in green, the branch dim, then ❯
    if (zsh) return escapeHtml(zsh.replace(/%n/g, user).replace(/%m/g, host).replace(/%~/g, cwd).replace(/%#/g, '%')) ;
    const fail = this.sh.status !== 0 ? ' fail' : '';
    return `<span class="f2">${escapeHtml(cwd)}</span>${branch ? ` <span class="f8">${escapeHtml(branch)}</span>` : ''} <span class="pr${fail}">❯</span> `;
  }
  showPrompt() {
    if (this.closed) return;
    if (!this.atLineStart) this.writeHtml('<span class="term-eol">⏎</span>\n'); // output without a final newline
    this.buf = '';
    this.cur = 0;
    this.histIndex = null;
    this.lineEl.hidden = false;
    this.renderLine();
    this.setTitle();
  }
  renderLine() {
    const before = escapeHtml(this.buf.slice(0, this.cur));
    const at = this.buf[this.cur];
    const after = escapeHtml(this.buf.slice(this.cur + 1));
    const cursor = `<span class="term-cur">${at ? escapeHtml(at) : ' '}</span>`;
    this.lineEl.innerHTML = this.promptHtml() + before + cursor + after;
    // a key restarts the blink, as ghostty does
    this.lineEl.classList.remove('typing');
    void this.lineEl.offsetWidth;
    this.lineEl.classList.add('typing');
    this.stick();
  }
  setTitle(running) {
    // oh my zsh titles the window user@host:cwd (the vm's bar shows "user@agartha:~")
    const p = this.sh.prompt();
    this.win.setTitle(running ?? (p.zsh ? `${p.user}@${p.host}:${p.cwd}` : p.cwd));
  }
  insert(text) {
    this.buf = this.buf.slice(0, this.cur) + text + this.buf.slice(this.cur);
    this.cur += text.length;
    this.renderLine();
  }
  paste(text) {
    if (this.tui) { this.tui.paste?.(text); return; }
    if (this.running) return;
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    // a multi-line paste runs each full line, as bash does; the last part stays on the line
    const last = lines.pop();
    if (!lines.length) { this.insert(last); return; }
    (async () => {
      for (const l of lines) {
        this.insert(l);
        await this.submit();
        if (this.closed || this.tui) return;
      }
      this.insert(last);
    })();
  }

  onKey(e) {
    if (this.closed) return;
    // the desktop's chords and the launcher aren't ours (they're taken before this in the capture phase anyway)
    if (e.altKey || (e.ctrlKey && e.code === 'Space')) return;
    if (document.activeElement !== this.keys && !e.metaKey && !(e.ctrlKey && e.key === 'c')) this.keys.focus({ preventScroll: true });
    if (this.tui) {
      if (e.metaKey) return; // cmd+c / cmd+v work as the browser does them
      if (e.ctrlKey && e.key.toLowerCase() === 'v') { this.readClipboard(); e.preventDefault(); return; }
      if (this.tui.key(e) !== false) e.preventDefault();
      return;
    }
    const k = e.key;
    const ctrl = e.ctrlKey && !e.metaKey;
    // ctrl+c: copy when something is selected (the dotfiles' ctrl+c = copy, mixed), else interrupt. ctrl+shift+c always
    // interrupts (the dotfiles send \x03 on it).
    if (ctrl && k.toLowerCase() === 'c') {
      e.preventDefault();
      const sel = getSelection();
      if (!e.shiftKey && sel && !sel.isCollapsed && this.el.contains(sel.anchorNode)) {
        navigator.clipboard?.writeText(sel.toString()).catch(() => document.execCommand('copy'));
        sel.removeAllRanges();
        this.keys.focus({ preventScroll: true });
        return;
      }
      this.keys.focus({ preventScroll: true });
      this.interrupt();
      return;
    }
    if (ctrl && k.toLowerCase() === 'v') { e.preventDefault(); this.readClipboard(); return; }
    if (e.metaKey) return; // cmd+v pastes through the paste event, cmd+c copies the selection
    if (this.running) {
      // type-ahead isn't kept; the keys a running command needs are ctrl+c (above) and ctrl+d
      if (ctrl && k === 'd') e.preventDefault();
      if (!e.ctrlKey && k.length === 1) e.preventDefault();
      return;
    }
    if (k !== 'Tab') this.lastTab = null;
    if (ctrl) {
      const key = k.toLowerCase();
      const acts = {
        a: () => (this.cur = 0),
        e: () => (this.cur = this.buf.length),
        b: () => (this.cur = Math.max(0, this.cur - 1)),
        f: () => (this.cur = Math.min(this.buf.length, this.cur + 1)),
        u: () => { this.buf = this.buf.slice(this.cur); this.cur = 0; },
        k: () => { this.buf = this.buf.slice(0, this.cur); },
        w: () => {
          const head = this.buf.slice(0, this.cur).replace(/\S+\s*$|\s+$/, '');
          this.buf = head + this.buf.slice(this.cur);
          this.cur = head.length;
        },
        h: () => this.backspace(),
        l: () => this.clear(),
        p: () => this.historyStep(-1),
        n: () => this.historyStep(1),
        d: () => {
          if (this.buf) this.buf = this.buf.slice(0, this.cur) + this.buf.slice(this.cur + 1);
          else { this.commitLine(); this.writeHtml('exit\n'); this.exit(); }
        },
      };
      if (acts[key]) { e.preventDefault(); acts[key](); if (!this.closed) this.renderLine(); }
      return;
    }
    switch (k) {
      case 'Enter': e.preventDefault(); this.submit(); return;
      case 'Backspace': e.preventDefault(); this.backspace(); break;
      case 'Delete': e.preventDefault(); this.buf = this.buf.slice(0, this.cur) + this.buf.slice(this.cur + 1); break;
      case 'ArrowLeft': e.preventDefault(); this.cur = Math.max(0, this.cur - 1); break;
      case 'ArrowRight': e.preventDefault(); this.cur = Math.min(this.buf.length, this.cur + 1); break;
      case 'Home': e.preventDefault(); this.cur = 0; break;
      case 'End': e.preventDefault(); this.cur = this.buf.length; break;
      case 'ArrowUp': e.preventDefault(); this.historyStep(-1); break;
      case 'ArrowDown': e.preventDefault(); this.historyStep(1); break;
      case 'Tab': e.preventDefault(); this.tab(); return;
      case 'Escape': return;
      case 'PageUp': e.preventDefault(); this.scrollEl.scrollTop -= this.scrollEl.clientHeight * 0.9; return;
      case 'PageDown': e.preventDefault(); this.scrollEl.scrollTop += this.scrollEl.clientHeight * 0.9; return;
      default:
        if (k.length === 1) { e.preventDefault(); this.insert(k); }
        return;
    }
    this.renderLine();
  }
  backspace() {
    if (!this.cur) return;
    this.buf = this.buf.slice(0, this.cur - 1) + this.buf.slice(this.cur);
    this.cur--;
  }
  historyStep(dir) {
    const h = this.sh.history;
    if (!h.length) return;
    if (this.histIndex === null) {
      if (dir > 0) return;
      this.draft = this.buf;
      this.histIndex = h.length;
    }
    const next = this.histIndex + dir;
    if (next < 0) return;
    if (next >= h.length) { this.histIndex = null; this.buf = this.draft; }
    else { this.histIndex = next; this.buf = h[next]; }
    this.cur = this.buf.length;
  }
  async readClipboard() {
    try { this.paste(await navigator.clipboard.readText()); } catch {}
  }

  // tab: one press inserts what every match shares; a second press with nothing new lists the matches
  tab() {
    const r = complete(this.sh, this.buf, this.cur);
    if (!r.matches.length) { this.bell(); return; }
    const typed = this.buf.slice(r.start, r.end);
    if (r.matches.length === 1) {
      const m = r.matches[0];
      const text = m.text + (m.dir ? '' : ' ');
      this.buf = this.buf.slice(0, r.start) + text + this.buf.slice(r.end);
      this.cur = r.start + text.length;
      this.lastTab = null;
      this.renderLine();
      return;
    }
    if (r.common.length > typed.length) {
      this.buf = this.buf.slice(0, r.start) + r.common + this.buf.slice(r.end);
      this.cur = r.start + r.common.length;
      this.lastTab = null;
      this.renderLine();
      return;
    }
    if (this.lastTab === this.buf) {
      // list them under the line, then the prompt again with the line as it was
      this.commitLine();
      const names = r.matches.map((m) => (m.dir ? `\x1b[1;34m${m.display}\x1b[0m` : m.display));
      this.write(columns(names, this.size().cols));
      this.renderLine();
      this.lastTab = null;
    } else {
      this.lastTab = this.buf;
      this.bell();
    }
  }
  bell() {
    // ghostty's visual bell is off in the dotfiles; a faint flash of the line stands in for the audible one
    this.lineEl.classList.remove('bell');
    void this.lineEl.offsetWidth;
    this.lineEl.classList.add('bell');
  }

  // the line as typed goes into the scrollback, without the cursor
  commitLine(suffix = '') {
    this.writeHtml(`${this.promptHtml()}${escapeHtml(this.buf)}${suffix}\n`);
  }

  interrupt() {
    if (this.running) {
      this.running.abort();
      return;
    }
    this.commitLine('<span class="f5">^C</span>');
    this.sh.status = 130;
    this.showPrompt();
  }

  async submit() {
    const line = this.buf;
    this.commitLine();
    this.lineEl.hidden = true;
    await this.execute(line);
    if (this.closed) return;
    if (this.closing) { this.exit(); return; }
    this.showPrompt();
  }

  async execute(line, { echo = false, history = true } = {}) {
    if (echo) { this.buf = line; this.commitLine(); this.buf = ''; }
    if (!line.trim()) return;
    const controller = new AbortController();
    this.running = { abort: () => { controller.abort(); this.write('\x1b[0m^C\n'); } };
    this.lineEl.hidden = true;
    this.setTitle(line.trim().split(/\s+/)[0]);
    try {
      await this.sh.run(line, { out: (t) => this.write(t), err: (t) => this.write(t), signal: controller.signal, tty: true }, { history });
    } catch (e) {
      this.write(`bash: ${e.message}\n`);
      this.sh.status = 1;
    }
    this.ansi.reset();
    this.running = null;
    saveHistory(this.sh.history);
  }

  // ---- full-screen programs ----
  runTui(name, argv) {
    return new Promise((resolve) => {
      const done = (status = 0) => {
        this.tui?.destroy?.();
        this.tui = null;
        this.screenEl.hidden = true;
        this.screenEl.innerHTML = '';
        this.screenEl.className = 'term-screen';
        this.scrollEl.hidden = false;
        this.stick();
        resolve(status);
      };
      const Program = name === 'btop' ? Btop : Nvim;
      this.scrollEl.hidden = true;
      this.screenEl.hidden = false;
      this.tui = new Program({
        el: this.screenEl,
        argv,
        sh: this.sh,
        vfs: this.vfs,
        desktop: this.desktop,
        charSize: () => this.charSize(),
        setTitle: (t) => this.setTitle(t),
        exit: done,
      });
      this.tui.render();
    });
  }

  exit() {
    this.closed = true;
    this.resize.disconnect();
    this.win.close();
  }

  // ---- the contract ----
  focus() {
    this.keys.focus({ preventScroll: true });
  }
  blur() {
    this.keys.blur();
  }
  destroy() {
    this.closed = true;
    this.running?.abort?.();
    this.tui?.destroy?.();
    this.resize.disconnect();
    saveHistory(this.sh.history);
  }
}

// block elements (▀ ▄ █ …) fill the whole cell, line gap included, as ghostty draws them itself rather than from the font
const blocks = (html) => html.replace(/[\u2580-\u259f]+/g, (run) => `<span class="term-blk">${run}</span>`);

// a word quoted for the shell, if it needs it
const quote = (s) => (/^[\w@%+=:,./~-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);
