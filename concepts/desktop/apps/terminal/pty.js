// ghostty on a real pty (2026-12-09, round 1): the owner's shell on the mac, through the local bridge
// (bridge/server.mjs), drawn by xterm.js with ghostty's look from the tokens (fragment mono at 8 pt, the theme's
// palette, a bar cursor, the shared desktop material behind). the mock shell (terminal.js) stays for ?fresh, ?mock,
// captures and anywhere without the bridge.
//
// keys, as agartha's ghostty config binds them (config/ghostty/config inverts the usual pairs): ctrl+c copies when there
// is a selection and interrupts when there isn't; ctrl+v pastes; ctrl+a selects all; ctrl+n a new window; ctrl+q
// closes; ctrl+t and ctrl+w are the tabs' (tabs.js); ctrl+shift+ a letter sends that letter's control code. the binds
// for things the concept doesn't have (splits, the palette, search, the inspector) are left to the shell.
// the desktop's chords (option in a browser, command in the host) never reach here.
//
// not ghostty's: selection is exact at true size only (xterm measures in css px, the stage may scale the screen).
import { Terminal as Xterm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import tokens from '../../../../tokens/agartha.json';
import { hosted } from '../../../../src/lib/host.js';

const GHOSTTY = tokens.ghostty;
const FONT_PX = +(GHOSTTY.fontSize * 96 / 72).toFixed(2);
const P = GHOSTTY.palette;
const THEME = {
  background: 'rgba(0,0,0,0)', foreground: GHOSTTY.foreground, cursor: GHOSTTY.cursor, cursorAccent: GHOSTTY.background,
  selectionBackground: GHOSTTY.selection, selectionForeground: GHOSTTY.foreground,
  black: P[0], red: P[1], green: P[2], yellow: P[3], blue: P[4], magenta: P[5], cyan: P[6], white: P[7],
  brightBlack: P[8], brightRed: P[9], brightGreen: P[10], brightYellow: P[11], brightBlue: P[12], brightMagenta: P[13], brightCyan: P[14], brightWhite: P[15],
};
// light mode (the desktop's, main.js setScheme): ghostty's agartha theme is dark only; dark ink and deeper colours on
// the light glass, a stand-in until agartha has a light terminal theme
const LIGHT = { ...THEME, foreground: '#1d1d20', cursor: '#1d1d20', cursorAccent: '#ffffff', selectionBackground: '#c9d3e6', selectionForeground: '#1d1d20',
  black: '#1d1d20', red: '#c01c28', green: '#26803a', yellow: '#9c6c00', white: '#5e5c64', brightBlack: '#5e5c64', brightRed: '#c01c28', brightGreen: '#26803a', brightYellow: '#9c6c00', brightWhite: '#1d1d20',
  blue: '#1d1d20', magenta: '#5e5c64', cyan: '#1d1d20', brightBlue: '#1d1d20', brightMagenta: '#1d1d20', brightCyan: '#1d1d20' };
const themeNow = () => (document.querySelector('.screen')?.dataset.scheme === 'light' ? LIGHT : THEME);
const quote = (s) => (/^[\w@%+=:,./~-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

// a key event as the bytes a terminal sends, for keys that arrive without the browser's own handling (the mac host
// forwards them as untrusted events while armed, and xterm reads fields those don't carry)
export function encodeKey(e, appCursor = false) {
  const k = e.key;
  if (e.ctrlKey && k.length === 1) {
    const c = k.toUpperCase().charCodeAt(0);
    if (c >= 64 && c <= 95) return String.fromCharCode(c & 31);
    if (k === ' ') return '\x00';
    if (k === '?') return '\x7f';
  }
  const csi = appCursor ? '\x1bO' : '\x1b[';
  const named = { Enter: '\r', Backspace: '\x7f', Tab: e.shiftKey ? '\x1b[Z' : '\t', Escape: '\x1b', ArrowUp: `${csi}A`, ArrowDown: `${csi}B`, ArrowRight: `${csi}C`, ArrowLeft: `${csi}D`,
    Home: '\x1b[H', End: '\x1b[F', PageUp: '\x1b[5~', PageDown: '\x1b[6~', Delete: '\x1b[3~' }[k];
  if (named) return named;
  if (k.length === 1) return (e.altKey ? '\x1b' : '') + k;
  return '';
}

export class PtyTerminal {
  constructor({ el, args, vfs, win, desktop }) {
    this.el = el;
    this.win = win;
    this.desktop = desktop;
    this.bridge = desktop.bridge;
    this.id = null;
    this.closed = false;
    el.classList.add('term', 'term-pty');
    el.dataset.takesKeys = '';
    this.term = new Xterm({
      fontFamily: `"${GHOSTTY.fontFamily}", ui-monospace, Menlo, monospace`, fontSize: FONT_PX, lineHeight: 1.15,
      cursorStyle: GHOSTTY.cursorStyle === 'bar' ? 'bar' : 'block', cursorBlink: true, cursorWidth: 1,
      allowTransparency: true, theme: themeNow(), scrollback: 10000, macOptionIsMeta: hosted, allowProposedApi: false,
    });
    this.fit = new FitAddon();
    this.term.loadAddon(this.fit);
    this.onScheme = () => { this.term.options.theme = themeNow(); };
    addEventListener('agartha-scheme', this.onScheme);
    this.term.attachCustomKeyEventHandler((e) => this.key(e));
    this.term.onData((d) => this.send(d));
    this.term.onTitleChange((t) => { if (t) win.setTitle(t); });
    this.offData = this.bridge.on('pty', (m) => { if (m.id === this.id) this.term.write(m.data); });
    this.offExit = this.bridge.on('pty-exit', (m) => { if (m.id === this.id && !this.closed) { this.id = null; win.close(); } });
    this.offClose = this.bridge.on('close', () => this.term.write('\r\n\x1b[2m[the bridge closed: the dev server stopped. reload once it is back]\x1b[0m\r\n'));
    win.setTitle(`${this.bridge.info.user}@${this.bridge.info.host}`);

    // where it starts, and what it runs: a folder, a file (in $EDITOR), or a command line (args.argv)
    let cwd = args?.cwd ?? null;
    let line = args?.argv?.length ? args.argv.map(quote).join(' ') : null;
    const path = args?.path ?? args?.file;
    if (path) {
      const abs = vfs.normalize(path);
      if (vfs.node(abs)?.type === 'dir') cwd = abs;
      else { cwd = abs.replace(/\/[^/]*$/, '') || '/'; line = `\${EDITOR:-vi} ${quote(abs)}`; }
    }
    this.start(cwd ? vfs.normalize(cwd) : null, line);
  }

  async start(cwd, line) {
    // the cell is measured from the font, so the font has to be there first
    try { await document.fonts.load(`${FONT_PX}px "${GHOSTTY.fontFamily}"`); } catch {}
    if (this.closed) return;
    this.term.open(this.el);
    this.term.textarea?.setAttribute('data-takes-keys', '');
    this.sizeNow();
    try {
      const r = await this.bridge.call('pty.open', { cols: this.term.cols, rows: this.term.rows, cwd });
      if (this.closed) return this.bridge.send('pty.close', { id: r.pty });
      this.id = r.pty;
    } catch (err) {
      this.term.write(`\x1b[31mno shell: ${err.message}\x1b[0m\r\n`);
      return;
    }
    if (line) {
      // typed once the shell has drawn its first prompt
      const off = this.bridge.on('pty', (m) => { if (m.id === this.id) { off(); setTimeout(() => this.send(`${line}\r`), 150); } });
    }
    this.resize = new ResizeObserver(() => { clearTimeout(this.sizeTimer); this.sizeTimer = setTimeout(() => this.sizeNow(), 60); });
    this.resize.observe(this.el);
    if (this.win.isFocused?.()) this.focus();
  }
  sizeNow() {
    if (this.closed || !this.el.clientWidth || !this.el.clientHeight) return;
    const before = `${this.term.cols}x${this.term.rows}`;
    try { this.fit.fit(); } catch { return; }
    if (this.id != null && before !== `${this.term.cols}x${this.term.rows}`) this.bridge.send('pty.resize', { id: this.id, cols: this.term.cols, rows: this.term.rows });
  }
  send(data) { if (this.id != null && data) this.bridge.send('pty.write', { id: this.id, data }); }

  // false: xterm leaves the event alone
  key(e) {
    const desktops = hosted ? e.metaKey : e.altKey; // the desktop's modifier: its chords were taken before this
    if (desktops || e.metaKey || (e.ctrlKey && e.code === 'Space')) return false;
    const ctrl = e.ctrlKey && !e.altKey;
    const k = e.key.toLowerCase();
    if (ctrl && k.length === 1 && /[a-z]/.test(k)) {
      const down = e.type === 'keydown';
      if (e.shiftKey) { if (down) { this.send(String.fromCharCode(k.charCodeAt(0) & 31)); e.preventDefault(); } return false; }
      if (k === 'c' && this.term.hasSelection()) { if (down) { navigator.clipboard?.writeText(this.term.getSelection()).catch(() => {}); this.term.clearSelection(); } return false; }
      if (k === 'v') { if (down) { navigator.clipboard?.readText().then((t) => this.term.paste(t)).catch(() => {}); e.preventDefault(); } return false; }
      if (k === 'a') { if (down) { this.term.selectAll(); e.preventDefault(); } return false; }
      if (k === 'n') { if (down) { this.desktop.open('terminal'); e.preventDefault(); } return false; }
      if (k === 'q') { if (down) { e.preventDefault(); this.win.close(); } return false; }
    }
    if (!e.isTrusted) {
      if (e.type === 'keydown') this.send(encodeKey(e, this.term.modes.applicationCursorKeysMode));
      e.preventDefault(); // handled: the host must not also type it into xterm's field
      return false;
    }
    return true;
  }

  // ---- the contract ----
  focus() { this.term.focus(); }
  blur() { this.term.blur(); }
  destroy() {
    this.closed = true;
    clearTimeout(this.sizeTimer);
    this.resize?.disconnect();
    this.offData(); this.offExit(); this.offClose();
    if (this.id != null) this.bridge.send('pty.close', { id: this.id });
    removeEventListener('agartha-scheme', this.onScheme);
    this.term.dispose();
  }
}
