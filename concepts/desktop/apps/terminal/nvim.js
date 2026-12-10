// a small nvim in the terminal: enough modal editing to change a file on the shared filesystem and see it in files or
// with cat. not a vim: no plugins, no splits, no wrap. keys:
//   normal: h j k l (and arrows), w b e, 0 ^ $, gg G, counts (3j, 2dd), x X, dd yy p P, D C J, r<char>, o O i a A I,
//           u and ctrl+r, ctrl+d/ctrl+u half pages, ZZ ZQ, :
//   insert: type, enter, backspace, delete, arrows, tab (two spaces), esc
//   command: :w [file]  :q  :q!  :wq  :x  :e!  :<line>
import { escapeHtml } from '../../../../src/lib/shell/ansi.js';

export class Nvim {
  constructor({ el, argv, sh, vfs, charSize, setTitle, exit }) {
    this.el = el;
    this.sh = sh;
    this.vfs = vfs;
    this.charSize = charSize;
    this.setTitleCb = setTitle;
    this.exit = exit;
    this.mode = 'normal';
    this.r = 0;
    this.c = 0;
    this.want = 0; // the column j and k try to keep
    this.top = 0;
    this.pending = '';
    this.count = '';
    this.cmd = '';
    this.message = null;
    this.undo = [];
    this.redo = [];
    this.reg = null;
    this.modified = false;
    this.open(argv.slice(1).find((a) => !a.startsWith('-') && !a.startsWith('+')));
    el.innerHTML = `<div class="nv"><div class="nv-lines"></div><div class="nv-status"></div><div class="nv-cmd"></div></div>`;
    this.root = el.firstChild;
    this.linesEl = el.querySelector('.nv-lines');
    this.statusEl = el.querySelector('.nv-status');
    this.cmdEl = el.querySelector('.nv-cmd');
  }

  open(file) {
    this.path = file ? this.vfs.normalize(file, this.sh.cwd) : null;
    this.name = file ?? null;
    const n = this.path ? this.vfs.node(this.path) : null;
    if (n?.type === 'dir') {
      this.lines = [`" ${this.vfs.pretty(this.path)}/`, ...this.vfs.list(this.path).map((e) => e.name + (e.type === 'dir' ? '/' : ''))];
      this.readonly = true;
      this.message = { text: `"${file}" is a directory` };
    } else if (n && n.content == null) {
      this.lines = [''];
      this.readonly = true;
      this.message = { text: `"${file}" [binary: a picture or an image, not shown here]` };
    } else if (n) {
      const text = n.content;
      this.lines = text.replace(/\n$/, '').split('\n');
      this.message = { text: `"${file}" ${this.lines.length}L, ${new TextEncoder().encode(text).length}B` };
    } else {
      this.lines = [''];
      this.message = file ? { text: `"${file}" [New]` } : null;
    }
    this.ext = (file ?? '').replace(/^.*\//, '').replace(/^\.bashrc$/, 'x.sh').replace(/^config$/, 'x.sh').replace(/^.*\./, '').toLowerCase();
    this.setTitleCb(`nvim ${file ?? ''}`.trim());
  }

  // ---- geometry ----
  rows() {
    const { h } = this.charSize();
    return Math.max(4, Math.floor(this.root.clientHeight / h));
  }

  // ---- editing helpers ----
  snapshot() {
    this.undo.push({ lines: this.lines.slice(), r: this.r, c: this.c });
    if (this.undo.length > 200) this.undo.shift();
    this.redo = [];
  }
  changed() {
    this.modified = true;
  }
  line(r = this.r) {
    return this.lines[r] ?? '';
  }
  clampC() {
    const max = Math.max(0, this.line().length - (this.mode === 'insert' ? 0 : 1));
    this.c = Math.max(0, Math.min(this.c, max));
  }
  moveTo(r, c = this.want) {
    this.r = Math.max(0, Math.min(this.lines.length - 1, r));
    this.c = c;
    this.clampC();
  }

  // ---- keys ----
  key(e) {
    if (e.metaKey) return false;
    const k = e.key;
    if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta' || k === 'CapsLock') return false;
    if (this.mode === 'insert') this.insertKey(e);
    else if (this.mode === 'cmd') this.cmdKey(e);
    else this.normalKey(e);
    if (this.alive !== false) this.render();
  }

  insertKey(e) {
    const k = e.key;
    const l = this.line();
    if (k === 'Escape' || (e.ctrlKey && k === '[') || (e.ctrlKey && k.toLowerCase() === 'c')) {
      this.mode = 'normal';
      this.c = Math.max(0, this.c - 1);
      this.clampC();
      this.want = this.c;
      return;
    }
    if (k === 'Enter') {
      const indent = /^\s*/.exec(l)[0];
      this.lines.splice(this.r, 1, l.slice(0, this.c), indent + l.slice(this.c));
      this.r++;
      this.c = indent.length;
    } else if (k === 'Backspace') {
      if (this.c > 0) { this.lines[this.r] = l.slice(0, this.c - 1) + l.slice(this.c); this.c--; }
      else if (this.r > 0) {
        const prev = this.line(this.r - 1);
        this.lines.splice(this.r - 1, 2, prev + l);
        this.r--;
        this.c = prev.length;
      } else return;
    } else if (k === 'Delete') {
      if (this.c < l.length) this.lines[this.r] = l.slice(0, this.c) + l.slice(this.c + 1);
      else if (this.r < this.lines.length - 1) this.lines.splice(this.r, 2, l + this.line(this.r + 1));
      else return;
    } else if (k === 'Tab') {
      this.lines[this.r] = l.slice(0, this.c) + '  ' + l.slice(this.c);
      this.c += 2;
    } else if (k === 'ArrowLeft') { this.c = Math.max(0, this.c - 1); return; }
    else if (k === 'ArrowRight') { this.c = Math.min(l.length, this.c + 1); return; }
    else if (k === 'ArrowUp') { this.moveTo(this.r - 1, this.c); return; }
    else if (k === 'ArrowDown') { this.moveTo(this.r + 1, this.c); return; }
    else if (k === 'Home') { this.c = 0; return; }
    else if (k === 'End') { this.c = l.length; return; }
    else if (k.length === 1 && !e.ctrlKey) {
      this.lines[this.r] = l.slice(0, this.c) + k + l.slice(this.c);
      this.c++;
    } else return;
    this.changed();
    this.want = this.c;
  }
  // text pasted in insert mode goes in as typed; in normal mode it's ignored, as without a register
  paste(text) {
    if (this.mode !== 'insert') return;
    for (const ch of text.replace(/\r\n?/g, '\n')) this.insertKey({ key: ch === '\n' ? 'Enter' : ch });
    this.render();
  }

  cmdKey(e) {
    const k = e.key;
    if (k === 'Escape' || (e.ctrlKey && k.toLowerCase() === 'c')) { this.mode = 'normal'; this.cmd = ''; return; }
    if (k === 'Enter') { const c = this.cmd; this.mode = 'normal'; this.cmd = ''; this.ex(c.trim()); return; }
    if (k === 'Backspace') { if (!this.cmd) this.mode = 'normal'; this.cmd = this.cmd.slice(0, -1); return; }
    if (k.length === 1 && !e.ctrlKey) this.cmd += k;
  }

  normalKey(e) {
    const k = e.key;
    const ctrl = e.ctrlKey;
    this.message = this.pending || this.count ? this.message : null;
    if (k === 'Escape') { this.pending = ''; this.count = ''; return; }
    // r<char> replaces the character under the cursor
    if (this.pending === 'r') {
      this.pending = '';
      if (k.length === 1 && this.line().length) {
        this.snapshot();
        const l = this.line();
        this.lines[this.r] = l.slice(0, this.c) + k + l.slice(this.c + 1);
        this.changed();
      }
      return;
    }
    if (/^[1-9]$/.test(k) || (k === '0' && this.count)) { this.count += k; return; }
    const n = Math.max(1, parseInt(this.count || '1', 10));
    const hadCount = !!this.count;
    this.count = '';
    const rows = this.rows() - 2;
    const pend = this.pending;
    this.pending = '';
    if (pend === 'g') { if (k === 'g') this.moveTo(hadCount ? n - 1 : 0, 0); return; }
    if (pend === 'Z') {
      if (k === 'Z') this.ex('x');
      else if (k === 'Q') this.ex('q!');
      return;
    }
    if (pend === 'd' || pend === 'y' || pend === 'c') {
      if (k === pend) {
        const take = this.lines.slice(this.r, this.r + n);
        this.reg = { lines: take, linewise: true };
        if (pend === 'y') { this.message = n > 1 ? { text: `${n} lines yanked` } : null; return; }
        if (this.readonly) return this.ro();
        this.snapshot();
        if (pend === 'c') {
          const indent = /^\s*/.exec(take[0])[0];
          this.lines.splice(this.r, take.length, indent);
          this.c = indent.length;
          this.mode = 'insert';
        } else {
          this.lines.splice(this.r, take.length);
          if (!this.lines.length) this.lines.push('');
          this.moveTo(this.r, 0);
          this.c = /^\s*/.exec(this.line())[0].length;
          if (n > 2) this.message = { text: `${n} fewer lines` };
        }
        this.changed();
        return;
      }
      if (k === 'w' || k === 'e' || k === '$') {
        // dw, cw, d$: to the end of the word (or line), on this line
        const l = this.line();
        let end = this.c;
        if (k === '$') end = l.length;
        else for (let i = 0; i < n; i++) end = wordEnd(l, end, k === 'w' && pend !== 'c');
        if (pend === 'y') { this.reg = { text: l.slice(this.c, end) }; return; }
        if (this.readonly) return this.ro();
        this.snapshot();
        this.reg = { text: l.slice(this.c, end) };
        this.lines[this.r] = l.slice(0, this.c) + l.slice(end);
        if (pend === 'c') this.mode = 'insert';
        this.changed();
        this.clampC();
      }
      return;
    }
    const edit = (fn) => {
      if (this.readonly) return this.ro();
      this.snapshot();
      fn();
      this.changed();
    };
    const l = this.line();
    switch (true) {
      case k === 'h' || k === 'ArrowLeft' || k === 'Backspace': this.c = Math.max(0, this.c - n); this.want = this.c; break;
      case k === 'l' || k === 'ArrowRight' || k === ' ': this.c = Math.min(Math.max(0, l.length - 1), this.c + n); this.want = this.c; break;
      case k === 'j' || k === 'ArrowDown' || (ctrl && k === 'n'): this.moveTo(this.r + n); break;
      case k === 'k' || k === 'ArrowUp' || (ctrl && k === 'p'): this.moveTo(this.r - n); break;
      case ctrl && k === 'd': this.moveTo(this.r + Math.floor(rows / 2)); this.top += Math.floor(rows / 2); break;
      case ctrl && k === 'u': this.moveTo(this.r - Math.floor(rows / 2)); this.top -= Math.floor(rows / 2); break;
      case ctrl && k === 'f' || k === 'PageDown': this.moveTo(this.r + rows); break;
      case ctrl && k === 'b' || k === 'PageUp': this.moveTo(this.r - rows); break;
      case ctrl && k === 'r':
        if (!this.redo.length) { this.message = { text: 'Already at newest change' }; break; }
        this.undo.push({ lines: this.lines.slice(), r: this.r, c: this.c });
        Object.assign(this, this.redo.pop());
        this.changed();
        break;
      case ctrl && k === 'g': this.message = { text: `"${this.name ?? '[No Name]'}"${this.modified ? ' [Modified]' : ''} ${this.lines.length} lines --${Math.round(((this.r + 1) / this.lines.length) * 100)}%--` }; break;
      case ctrl: return false;
      case k === 'w': for (let i = 0; i < n; i++) this.wordForward(); break;
      case k === 'b': for (let i = 0; i < n; i++) this.wordBack(); break;
      case k === 'e': for (let i = 0; i < n; i++) this.c = Math.max(this.c, wordEnd(l, this.c + 1, false) - 1); this.clampC(); this.want = this.c; break;
      case k === '0' || k === 'Home': this.c = 0; this.want = 0; break;
      case k === '^': this.c = /^\s*/.exec(l)[0].length; this.want = this.c; this.clampC(); break;
      case k === '$' || k === 'End': this.c = Math.max(0, l.length - 1); this.want = Infinity; break;
      case k === 'G': this.moveTo(hadCount ? n - 1 : this.lines.length - 1, 0); break;
      case k === 'g' || k === 'd' || k === 'y' || k === 'c' || k === 'Z' || k === 'r': this.pending = k; if (hadCount) this.count = String(n); break;
      case k === 'x': if (l.length) edit(() => { this.reg = { text: l.slice(this.c, this.c + n) }; this.lines[this.r] = l.slice(0, this.c) + l.slice(this.c + n); this.clampC(); }); break;
      case k === 'X': if (this.c) edit(() => { const from = Math.max(0, this.c - n); this.lines[this.r] = l.slice(0, from) + l.slice(this.c); this.c = from; }); break;
      case k === 'D': edit(() => { this.reg = { text: l.slice(this.c) }; this.lines[this.r] = l.slice(0, this.c); this.clampC(); }); break;
      case k === 'C': edit(() => { this.lines[this.r] = l.slice(0, this.c); this.mode = 'insert'; }); break;
      case k === 'J': if (this.r < this.lines.length - 1) edit(() => { const next = this.line(this.r + 1).trimStart(); this.c = l.length; this.lines.splice(this.r, 2, next ? `${l.replace(/\s+$/, '')} ${next}` : l); }); break;
      case k === 'p' || k === 'P':
        if (!this.reg) break;
        edit(() => {
          if (this.reg.linewise) {
            const at = k === 'p' ? this.r + 1 : this.r;
            this.lines.splice(at, 0, ...this.reg.lines);
            this.moveTo(at, 0);
          } else {
            const at = k === 'p' && l.length ? this.c + 1 : this.c;
            this.lines[this.r] = l.slice(0, at) + this.reg.text + l.slice(at);
            this.c = at + this.reg.text.length - 1;
          }
        });
        break;
      case k === 'u':
        if (!this.undo.length) { this.message = { text: 'Already at oldest change' }; break; }
        this.redo.push({ lines: this.lines.slice(), r: this.r, c: this.c });
        Object.assign(this, this.undo.pop());
        this.modified = this.undo.length > 0;
        this.clampC();
        break;
      case k === 'i': if (this.readonly) return this.ro(); this.snapshot(); this.mode = 'insert'; break;
      case k === 'I': if (this.readonly) return this.ro(); this.snapshot(); this.mode = 'insert'; this.c = /^\s*/.exec(l)[0].length; break;
      case k === 'a': if (this.readonly) return this.ro(); this.snapshot(); this.mode = 'insert'; this.c = Math.min(l.length, this.c + 1); break;
      case k === 'A': if (this.readonly) return this.ro(); this.snapshot(); this.mode = 'insert'; this.c = l.length; break;
      case k === 'o' || k === 'O': {
        if (this.readonly) return this.ro();
        this.snapshot();
        const indent = /^\s*/.exec(l)[0];
        const at = k === 'o' ? this.r + 1 : this.r;
        this.lines.splice(at, 0, indent);
        this.r = at;
        this.c = indent.length;
        this.mode = 'insert';
        this.changed();
        break;
      }
      case k === ':': this.mode = 'cmd'; this.cmd = ''; break;
      default: return false;
    }
  }
  ro() {
    this.message = { text: "E21: Cannot make changes, 'modifiable' is off", err: true };
  }
  wordForward() {
    const l = this.line();
    if (this.c >= l.length - 1 && this.r < this.lines.length - 1) {
      this.r++;
      this.c = /^\s*/.exec(this.line())[0].length;
    } else this.c = Math.min(Math.max(0, l.length - 1), wordEnd(l, this.c, true));
    this.want = this.c;
  }
  wordBack() {
    const l = this.line();
    if (this.c === 0 && this.r > 0) { this.r--; this.c = Math.max(0, this.line().length - 1); this.want = this.c; return; }
    let i = this.c - 1;
    while (i > 0 && /\s/.test(l[i])) i--;
    const cls = charClass(l[i]);
    while (i > 0 && charClass(l[i - 1]) === cls && !/\s/.test(l[i - 1])) i--;
    this.c = Math.max(0, i);
    this.want = this.c;
  }

  // ---- ex commands ----
  ex(cmd) {
    if (!cmd) return;
    if (/^\d+$/.test(cmd)) { this.moveTo(+cmd - 1, 0); return; }
    const m = /^(\w+)(!?)\s*(.*)$/.exec(cmd);
    if (!m) { this.message = { text: `E492: Not an editor command: ${cmd}`, err: true }; return; }
    const [, name, bang, arg] = m;
    if (['w', 'write', 'wq', 'x', 'xit', 'exit', 'up', 'update'].includes(name)) {
      if (name === 'x' || name === 'xit' || name === 'exit' || name === 'up' || name === 'update') {
        if (!this.modified && this.path && (name !== 'up' && name !== 'update')) { this.quit(); return; }
        if (!this.modified && (name === 'up' || name === 'update')) return;
      }
      if (!this.write(arg)) return;
      if (name === 'wq' || name === 'x' || name === 'xit' || name === 'exit') this.quit();
      return;
    }
    if (name === 'q' || name === 'quit' || name === 'qa' || name === 'qall') {
      if (this.modified && !bang) { this.message = { text: 'E37: No write since last change (add ! to override)', err: true }; return; }
      this.quit();
      return;
    }
    if (name === 'e' || name === 'edit') {
      if (this.modified && !bang && !arg) { this.message = { text: 'E37: No write since last change (add ! to override)', err: true }; return; }
      this.open(arg || this.name);
      this.r = this.c = this.top = 0;
      this.modified = false;
      this.undo = [];
      return;
    }
    if (name === 'set' || name === 'se' || name === 'syntax' || name === 'noh' || name === 'nohlsearch') return;
    this.message = { text: `E492: Not an editor command: ${cmd}`, err: true };
  }
  write(arg) {
    if (arg) { this.path = this.vfs.normalize(arg, this.sh.cwd); this.name = arg; }
    if (!this.path) { this.message = { text: 'E32: No file name', err: true }; return false; }
    if (this.readonly) { this.message = { text: "E45: 'readonly' option is set (add ! to override)", err: true }; return false; }
    const text = this.lines.join('\n') + '\n';
    try {
      const existed = this.vfs.exists(this.path);
      this.vfs.write(this.path, text);
      this.modified = false;
      this.message = { text: `"${this.name}" ${existed ? '' : '[New] '}${this.lines.length}L, ${new TextEncoder().encode(text).length}B written` };
      this.setTitleCb(`nvim ${this.name}`);
      return true;
    } catch {
      this.message = { text: `"${this.name}" E212: Can't open file for writing`, err: true };
      return false;
    }
  }
  quit() {
    this.alive = false;
    this.exit(0);
  }

  // ---- drawing ----
  render() {
    if (this.alive === false) return;
    const rows = this.rows();
    const textRows = rows - 2;
    const { h } = this.charSize();
    if (this.r < this.top) this.top = this.r;
    if (this.r >= this.top + textRows) this.top = this.r - textRows + 1;
    this.top = Math.max(0, Math.min(this.top, Math.max(0, this.lines.length - textRows)));
    if (this.want === Infinity && this.mode === 'normal') this.c = Math.max(0, this.line().length - 1);
    const numW = Math.max(3, String(this.lines.length).length) + 1;
    const out = [];
    for (let i = 0; i < textRows; i++) {
      const r = this.top + i;
      if (r >= this.lines.length) { out.push('<span class="nv-tilde">~</span>'); continue; }
      const num = `<span class="nv-ln${r === this.r ? ' cur' : ''}">${String(r + 1).padStart(numW - 1)} </span>`;
      out.push(num + this.lineHtml(this.lines[r], r === this.r ? this.c : -1));
    }
    this.linesEl.innerHTML = out.join('\n');
    this.root.className = `nv ${this.mode}`;
    const modeName = { normal: 'NORMAL', insert: 'INSERT', cmd: 'COMMAND' }[this.mode];
    const pos = `${this.r + 1},${this.c + 1}`;
    const pct = this.lines.length <= textRows ? 'All' : this.top === 0 ? 'Top' : this.top + textRows >= this.lines.length ? 'Bot' : `${Math.round((this.top / (this.lines.length - textRows)) * 100)}%`;
    const name = `${escapeHtml(this.name ?? '[No Name]')}${this.modified ? ' [+]' : ''}${this.readonly ? ' [RO]' : ''}`;
    this.statusEl.style.top = `${textRows * h}px`;
    this.statusEl.innerHTML = `<span class="mode">${modeName}</span> ${name}<span style="float:right">${this.pending || ''}${this.count}   ${pos}    ${pct}</span>`;
    this.cmdEl.style.top = `${(textRows + 1) * h}px`;
    this.cmdEl.className = `nv-cmd${this.message?.err && this.mode !== 'cmd' ? ' err' : ''}`;
    if (this.mode === 'cmd') this.cmdEl.innerHTML = `:${escapeHtml(this.cmd)}<span class="nv-cur"> </span>`;
    else if (this.mode === 'insert') this.cmdEl.innerHTML = '<b>-- INSERT --</b>';
    else this.cmdEl.textContent = this.message?.text ?? '';
  }

  // a line with its colours and the cursor
  lineHtml(text, cur) {
    const toks = highlight(text, this.ext);
    let html = '';
    let col = 0;
    for (const t of toks) {
      let s = t.s;
      const wrap = (x) => (t.cls ? `<span class="${t.cls}">${escapeHtml(x)}</span>` : escapeHtml(x));
      if (cur >= col && cur < col + s.length) {
        const i = cur - col;
        html += wrap(s.slice(0, i)) + `<span class="nv-cur">${escapeHtml(s[i])}</span>` + wrap(s.slice(i + 1));
      } else html += wrap(s);
      col += s.length;
    }
    if (cur >= col) html += '<span class="nv-cur"> </span>';
    return html;
  }
}

const charClass = (ch) => (ch === undefined ? -1 : /\s/.test(ch) ? 0 : /\w/.test(ch) ? 1 : 2);
// the column after the word at i (w: also past the spaces that follow)
function wordEnd(l, i, skipSpace) {
  const cls = charClass(l[i]);
  if (cls > 0) while (i < l.length && charClass(l[i]) === cls) i++;
  if (skipSpace || cls === 0) while (i < l.length && /\s/.test(l[i])) i++;
  return Math.min(i, l.length);
}

const KEYWORDS = new Set('import export from default const let var function return if else for while of in new class extends this async await try catch throw switch case break continue typeof null undefined true false'.split(' '));
// a line's colours: headings and lists in markdown, keywords, strings and comments in code
function highlight(text, ext) {
  if (ext === 'md') {
    if (/^#{1,6}\s/.test(text)) return [{ s: text, cls: 'h1' }];
    const toks = [];
    const li = /^(\s*(?:[-*+]|\d+\.)\s)/.exec(text);
    let rest = text;
    if (li) { toks.push({ s: li[1], cls: 'li' }); rest = text.slice(li[1].length); }
    for (const part of rest.split(/(`[^`]*`)/)) if (part) toks.push({ s: part, cls: part.startsWith('`') && part.endsWith('`') && part.length > 1 ? 'code' : '' });
    return toks.length ? toks : [{ s: '', cls: '' }];
  }
  const code = ['js', 'mjs', 'ts', 'json', 'css', 'html', 'sh', 'py', 'toml', 'yaml', 'yml'].includes(ext);
  if (!code) return [{ s: text, cls: '' }];
  const hash = ['sh', 'py', 'toml', 'yaml', 'yml'].includes(ext);
  const toks = [];
  const re = hash ? /(#.*$)|("(?:\\.|[^"])*"|'[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g : /(\/\/.*$|\/\*.*?(?:\*\/|$))|("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) toks.push({ s: text.slice(last, m.index), cls: '' });
    const cls = m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'num' : KEYWORDS.has(m[4]) || (hash && /^(export|alias|if|then|fi|do|done|for|in|echo)$/.test(m[4])) ? 'kw' : '';
    toks.push({ s: m[0], cls });
    last = re.lastIndex;
  }
  if (last < text.length) toks.push({ s: text.slice(last), cls: '' });
  return toks.length ? toks : [{ s: '', cls: '' }];
}
