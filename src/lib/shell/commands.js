// the shell's commands. each is ({ argv, stdin, out, err, tty, sh, vfs, host, signal }) → exit status (or a promise of
// one). they work on the shared filesystem and read like coreutils: the same messages, the same exit codes, colour
// only when the output goes to the terminal (tty), as --color=auto does. pure, apart from what the host does.
import { c, sgr, visibleLength, strip } from './ansi.js';

// ---- helpers ----
// split short flags (-la), long flags (--all) and arguments; `--` ends the flags. valued: flags that take a value.
function opts(args, valued = '') {
  const flags = new Set();
  const values = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    if (a.startsWith('--') && a.length > 2) { flags.add(a.slice(2)); continue; }
    if (a.startsWith('-') && a.length > 1 && !/^-\d/.test(a)) {
      for (let j = 1; j < a.length; j++) {
        const f = a[j];
        if (valued.includes(f)) { values[f] = a.slice(j + 1) || args[++i]; break; }
        flags.add(f);
      }
      continue;
    }
    rest.push(a);
  }
  return { flags, values, rest };
}
const msg = (e) => e.message.replace(/^.*?: /, ''); // a vfs error's reason, without its path
const lines = (text) => {
  if (!text) return [];
  const ls = text.split('\n');
  if (ls.at(-1) === '') ls.pop();
  return ls;
};
const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
  });
// read the inputs a filter command works on: its file arguments, or stdin
function inputs({ rest, stdin, vfs, sh, err, name }) {
  if (!rest.length || (rest.length === 1 && rest[0] === '-')) return [{ name: '-', text: stdin ?? '' }];
  const out = [];
  for (const f of rest) {
    if (f === '-') { out.push({ name: '-', text: stdin ?? '' }); continue; }
    try {
      const n = vfs.node(f, sh.cwd);
      if (n?.type === 'file' && n.content == null) { out.push({ name: f, text: binary(f) }); continue; }
      out.push({ name: f, text: vfs.read(f, sh.cwd) });
    } catch (e) {
      err(`${name}: ${f}: ${msg(e)}\n`);
      out.push({ name: f, error: true });
    }
  }
  return out;
}
// what a picture or an iso looks like to cat: a few bytes of noise, as on a real terminal
const binary = (f) => (/\.(jpe?g)$/i.test(f) ? 'ÿØÿà\u0000\u0010JFIF\u0000\u0001\u0001\u0000\u0000\u0001\n' : '\u0000\u0000\u0000\u0000\u0001CD001\u0001\u0000LINUX\n');

// ls's colours (fedora's LS_COLORS, in the palette): directories bold blue, pictures bold magenta, archives bold red
function lsColour(e, name) {
  if (e.type === 'dir') return `${sgr(1, 34)}${name}${sgr(0)}`;
  if (/\.(jpe?g|png|gif|webp|svg)$/i.test(e.name)) return `${sgr(1, 35)}${name}${sgr(0)}`;
  if (/\.(iso|zip|tar|gz|xz|zst|7z)$/i.test(e.name)) return `${sgr(1, 31)}${name}${sgr(0)}`;
  if (/\.(sh|py)$/i.test(e.name)) return `${sgr(1, 32)}${name}${sgr(0)}`;
  return name;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad2 = (n) => String(n).padStart(2, '0');
function lsDate(ms) {
  const d = new Date(ms);
  const recent = Date.now() - ms < 182 * 86400e3;
  return `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${recent ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ` ${d.getFullYear()}`}`;
}
function humanLs(n) {
  if (n < 1024) return String(n);
  const units = ['K', 'M', 'G', 'T'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  return v < 10 ? `${(Math.ceil(v * 10) / 10).toFixed(1)}${units[u]}` : `${Math.ceil(v)}${units[u]}`;
}
// lay names out in columns, down then across, as ls does on a terminal
export function columns(names, width) {
  if (!names.length) return '';
  const lens = names.map(visibleLength);
  for (let cols = Math.min(names.length, Math.floor(width / 3) || 1); cols >= 1; cols--) {
    const rows = Math.ceil(names.length / cols);
    const widths = [];
    for (let col = 0; col < cols; col++) {
      let w = 0;
      for (let r = 0; r < rows; r++) { const i = col * rows + r; if (i < names.length) w = Math.max(w, lens[i]); }
      widths.push(w);
    }
    const total = widths.reduce((s, w) => s + w, 0) + 2 * (cols - 1);
    if (total <= width || cols === 1) {
      let s = '';
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let col = 0; col < cols; col++) {
          const i = col * rows + r;
          if (i >= names.length) continue;
          const last = col === cols - 1 || (col + 1) * rows + r >= names.length;
          row.push(last ? names[i] : names[i] + ' '.repeat(widths[col] - lens[i] + 2));
        }
        s += row.join('') + '\n';
      }
      return s;
    }
  }
  return names.join('\n') + '\n';
}

// ---- the commands ----
export const COMMANDS = {
  ls({ argv, out, err, tty, sh, vfs, host }) {
    const { flags, rest } = opts(argv.slice(1));
    const all = flags.has('a') || flags.has('all');
    const almost = flags.has('A');
    const long = flags.has('l');
    const human = flags.has('h');
    const one = flags.has('1') || !tty;
    const colour = (e, n) => (tty && sh.env.DISABLE_LS_COLORS !== 'true' ? lsColour(e, n) : n);
    const targets = rest.length ? rest : ['.'];
    let status = 0;
    const files = [];
    const dirs = [];
    for (const t of targets) {
      try {
        const st = vfs.stat(t, sh.cwd);
        (st.type === 'dir' ? dirs : files).push({ ...st, shown: t });
      } catch {
        err(`ls: cannot access '${t}': No such file or directory\n`);
        status = 2;
      }
    }
    const render = (entries, withTotal) => {
      if (long) {
        const rows = entries.map((e) => {
          const size = e.type === 'dir' ? 4096 : e.size;
          return { e, perms: e.type === 'dir' ? 'drwxr-xr-x.' : '-rw-r--r--.', links: e.type === 'dir' ? String(2 + (e.subdirs ?? 0)) : '1', size: human ? humanLs(size) : String(size), date: lsDate(e.mtime) };
        });
        const lw = Math.max(1, ...rows.map((r) => r.links.length));
        const sw = Math.max(1, ...rows.map((r) => r.size.length));
        let s = '';
        if (withTotal) {
          const blocks = entries.reduce((sum, e) => sum + (e.type === 'dir' ? 4 : Math.ceil(e.size / 4096) * 4), 0);
          s += `total ${human ? humanLs(blocks * 1024) : blocks}\n`;
        }
        for (const r of rows) s += `${r.perms} ${r.links.padStart(lw)} ${vfs.user} ${vfs.user} ${r.size.padStart(sw)} ${r.date} ${colour(r.e, r.e.label ?? r.e.name)}\n`;
        return s;
      }
      const names = entries.map((e) => colour(e, e.label ?? e.name));
      return one ? names.map((n) => n + '\n').join('') : columns(names, host.cols?.() ?? 80);
    };
    if (files.length) out(render(files.map((f) => ({ ...f, label: f.shown })), false));
    dirs.forEach((d, i) => {
      if (files.length || dirs.length > 1) out(`${files.length || i ? '\n' : ''}${d.shown}:\n`);
      // ls sorts by name alone (directories aren't grouped), ignoring case and leading dots, as en_GB collation does
      let entries = vfs.list(d.path, undefined, { hidden: all || almost }).sort((x, y) => x.name.replace(/^\.+/, '').localeCompare(y.name.replace(/^\.+/, ''), 'en', { sensitivity: 'base' }));
      entries = entries.map((e) => (e.type === 'dir' ? { ...e, subdirs: vfs.list(e.path, undefined, { hidden: true }).filter((x) => x.type === 'dir').length } : e));
      if (all) {
        const self = vfs.stat(d.path);
        entries = [{ ...self, name: '.', subdirs: entries.filter((x) => x.type === 'dir').length }, { ...vfs.stat(d.path === '/' ? '/' : d.path.replace(/\/[^/]*$/, '') || '/'), name: '..' }, ...entries];
      }
      out(render(entries, long));
    });
    return status;
  },

  cd({ argv, err, sh }) {
    if (argv.length > 2) { err('bash: cd: too many arguments\n'); return 1; }
    try {
      sh.cd(argv[1] ?? '~');
      if (argv[1] === '-') return 0;
    } catch (e) {
      err(`bash: cd: ${e.message}\n`);
      return 1;
    }
    return 0;
  },
  pwd({ out, sh }) { out(sh.cwd + '\n'); return 0; },

  cat({ argv, stdin, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    let status = 0;
    let n = 0;
    for (const f of inputs({ rest, stdin, vfs, sh, err, name: 'cat' })) {
      if (f.error) { status = 1; continue; }
      if (flags.has('n')) out(lines(f.text).map((l) => `${String(++n).padStart(6)}\t${l}\n`).join(''));
      else out(f.text);
    }
    return status;
  },
  tac({ argv, stdin, out, err, sh, vfs }) {
    let status = 0;
    for (const f of inputs({ rest: argv.slice(1), stdin, vfs, sh, err, name: 'tac' })) {
      if (f.error) { status = 1; continue; }
      out(lines(f.text).reverse().map((l) => l + '\n').join(''));
    }
    return status;
  },
  head(io) { return headTail(io, 'head'); },
  tail(io) { return headTail(io, 'tail'); },

  wc({ argv, stdin, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    const pick = ['l', 'w', 'c'].filter((f) => flags.has(f) || flags.has(f === 'c' ? 'bytes' : f === 'l' ? 'lines' : 'words'));
    const show = pick.length ? pick : ['l', 'w', 'c'];
    const rows = [];
    let status = 0;
    const total = { l: 0, w: 0, c: 0 };
    for (const f of inputs({ rest, stdin, vfs, sh, err, name: 'wc' })) {
      if (f.error) { status = 1; continue; }
      const counts = { l: (f.text.match(/\n/g) ?? []).length, w: f.text.split(/\s+/).filter(Boolean).length, c: new TextEncoder().encode(f.text).length };
      for (const k of show) total[k] += counts[k];
      rows.push({ counts, name: f.name === '-' ? '' : f.name });
    }
    if (rows.length > 1) rows.push({ counts: total, name: 'total' });
    const width = rest.length ? Math.max(...rows.flatMap((r) => show.map((k) => String(r.counts[k]).length))) : show.length === 1 ? 0 : 7;
    for (const r of rows) out(show.map((k) => String(r.counts[k]).padStart(width)).join(' ') + (r.name ? ` ${r.name}` : '') + '\n');
    return status;
  },

  grep({ argv, stdin, out, err, tty, sh, vfs }) {
    const { flags, values, rest } = opts(argv.slice(1), 'em');
    const pattern = values.e ?? rest.shift();
    if (pattern === undefined) { err("Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n"); return 2; }
    const recursive = flags.has('r') || flags.has('R');
    const ignore = flags.has('i');
    const invert = flags.has('v');
    const fixed = flags.has('F');
    let source = fixed ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern.replace(/\\([|(){}+?])/g, '$1');
    if (flags.has('w')) source = `\\b(?:${source})\\b`;
    let re;
    try { re = new RegExp(source, ignore ? 'gi' : 'g'); } catch { re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignore ? 'gi' : 'g'); }
    // the files: arguments, walked if recursive; none means stdin, or the cwd when recursive
    const targets = [];
    let status = 1;
    let errored = false;
    const sources = rest.length ? rest : recursive ? ['.'] : [];
    const implicit = !rest.length && recursive;
    for (const t of sources) {
      const n = vfs.node(t, sh.cwd);
      if (!n) { err(`grep: ${t}: No such file or directory\n`); errored = true; continue; }
      if (n.type === 'dir') {
        if (!recursive) { err(`grep: ${t}: Is a directory\n`); continue; }
        const base = vfs.normalize(t, sh.cwd);
        for (const e of vfs.walk(base)) {
          if (e.type !== 'file' || e.url || vfs.node(e.path).content == null) continue;
          const rel = e.path.slice(base.length + 1);
          targets.push({ name: implicit ? rel : `${t.replace(/\/$/, '')}/${rel}`, text: vfs.read(e.path) });
        }
      } else if (n.content == null) {
        targets.push({ name: t, binary: true });
      } else targets.push({ name: t, text: vfs.read(t, sh.cwd) });
    }
    if (!sources.length) targets.push({ name: '(standard input)', text: stdin ?? '' });
    const many = flags.has('H') || (targets.length > 1 || recursive) && !flags.has('h');
    for (const f of targets) {
      if (f.binary) {
        if (re.test(binary(f.name)) !== invert) { out(`grep: ${f.name}: binary file matches\n`); status = 0; }
        continue;
      }
      let count = 0;
      const shown = [];
      lines(f.text).forEach((line, i) => {
        re.lastIndex = 0;
        const hit = re.test(line);
        if (hit === invert) return;
        count++;
        if (flags.has('c') || flags.has('l') || flags.has('q')) return;
        re.lastIndex = 0;
        const body = tty && !invert ? line.replace(re, (m) => `${sgr(1, 31)}${m}${sgr(0)}`) : line;
        const name = many ? (tty ? `${sgr(35)}${f.name}${sgr(0)}${sgr(36)}:${sgr(0)}` : `${f.name}:`) : '';
        const num = flags.has('n') ? (tty ? `${sgr(32)}${i + 1}${sgr(0)}${sgr(36)}:${sgr(0)}` : `${i + 1}:`) : '';
        shown.push(`${name}${num}${body}\n`);
      });
      if (count) status = 0;
      if (flags.has('q')) continue;
      if (flags.has('l')) { if (count) out(tty ? `${sgr(35)}${f.name}${sgr(0)}\n` : `${f.name}\n`); continue; }
      if (flags.has('c')) { out(`${many ? `${f.name}:` : ''}${count}\n`); continue; }
      out(shown.join(''));
    }
    return errored && status ? 2 : status;
  },

  find({ argv, out, err, sh, vfs }) {
    const args = argv.slice(1);
    const paths = [];
    while (args.length && !args[0].startsWith('-')) paths.push(args.shift());
    if (!paths.length) paths.push('.');
    let name = null;
    let type = null;
    let maxdepth = Infinity;
    let ci = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-name' || a === '-iname') { name = args[++i]; ci = a === '-iname'; }
      else if (a === '-type') type = args[++i];
      else if (a === '-maxdepth') maxdepth = +args[++i];
      else if (a === '-print') continue;
      else { err(`find: unknown predicate \`${a}'\n`); return 1; }
    }
    const re = name ? new RegExp(globSource(name), ci ? 'i' : '') : null;
    let status = 0;
    for (const p of paths) {
      const abs = vfs.normalize(p, sh.cwd);
      const n = vfs.node(abs);
      if (!n) { err(`find: '${p}': No such file or directory\n`); status = 1; continue; }
      const matches = (e, nm) => (!re || re.test(nm)) && (!type || (type === 'd' ? e.type === 'dir' : e.type === 'file'));
      const show = (rel) => (rel ? `${p.replace(/\/$/, '')}/${rel}` : p);
      if (matches({ type: n.type }, p === '.' ? '.' : abs.split('/').pop())) out(show('') + '\n');
      const go = (dir, rel, depth) => {
        if (depth > maxdepth) return;
        for (const e of vfs.list(dir, undefined, { hidden: true })) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (matches(e, e.name)) out(show(r) + '\n');
          if (e.type === 'dir') go(e.path, r, depth + 1);
        }
      };
      if (n.type === 'dir') go(abs, '', 1);
    }
    return status;
  },

  tree({ argv, out, err, tty, sh, vfs }) {
    const { flags, values, rest } = opts(argv.slice(1), 'L');
    const max = values.L ? +values.L : Infinity;
    const root = rest[0] ?? '.';
    const abs = vfs.normalize(root, sh.cwd);
    if (vfs.node(abs)?.type !== 'dir') { err(`${root} [error opening dir]\n\n0 directories, 0 files\n`); return 2; }
    let dirs = 0;
    let files = 0;
    let s = (tty ? `${sgr(1, 34)}${root}${sgr(0)}` : root) + '\n';
    const go = (dir, prefix, depth) => {
      if (depth > max) return;
      let entries = vfs.list(dir, undefined, { hidden: flags.has('a') });
      if (flags.has('d')) entries = entries.filter((e) => e.type === 'dir');
      entries.forEach((e, i) => {
        const last = i === entries.length - 1;
        s += `${prefix}${last ? '└── ' : '├── '}${tty ? lsColour(e, e.name) : e.name}\n`;
        if (e.type === 'dir') { dirs++; go(e.path, prefix + (last ? '    ' : '│   '), depth + 1); }
        else files++;
      });
    };
    go(abs, '', 1);
    out(`${s}\n${dirs} director${dirs === 1 ? 'y' : 'ies'}${flags.has('d') ? '' : `, ${files} file${files === 1 ? '' : 's'}`}\n`);
    return 0;
  },

  touch({ argv, err, sh, vfs }) {
    let status = 0;
    for (const f of opts(argv.slice(1)).rest) {
      try { vfs.touch(f, sh.cwd); } catch (e) { err(`touch: cannot touch '${f}': ${msg(e)}\n`); status = 1; }
    }
    return status;
  },
  mkdir({ argv, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    if (!rest.length) { err("mkdir: missing operand\nTry 'mkdir --help' for more information.\n"); return 1; }
    let status = 0;
    for (const d of rest) {
      try {
        vfs.mkdir(d, sh.cwd, { parents: flags.has('p') });
        if (flags.has('v')) out(`mkdir: created directory '${d}'\n`);
      } catch (e) { err(`mkdir: cannot create directory '${d}': ${msg(e)}\n`); status = 1; }
    }
    return status;
  },
  rm({ argv, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    const force = flags.has('f');
    const recursive = flags.has('r') || flags.has('R') || flags.has('recursive');
    if (!rest.length && !force) { err("rm: missing operand\nTry 'rm --help' for more information.\n"); return 1; }
    let status = 0;
    for (const f of rest) {
      const n = vfs.node(f, sh.cwd);
      if (!n) { if (!force) { err(`rm: cannot remove '${f}': No such file or directory\n`); status = 1; } continue; }
      if (n.type === 'dir' && !recursive) { err(`rm: cannot remove '${f}': Is a directory\n`); status = 1; continue; }
      if (vfs.normalize(f, sh.cwd) === '/') { err("rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe\n"); status = 1; continue; }
      vfs.rm(f, sh.cwd, { recursive: true });
    }
    return status;
  },
  rmdir({ argv, err, sh, vfs }) {
    let status = 0;
    for (const d of opts(argv.slice(1)).rest) {
      const n = vfs.node(d, sh.cwd);
      if (!n) { err(`rmdir: failed to remove '${d}': No such file or directory\n`); status = 1; continue; }
      if (n.type !== 'dir') { err(`rmdir: failed to remove '${d}': Not a directory\n`); status = 1; continue; }
      if (Object.keys(n.children).length) { err(`rmdir: failed to remove '${d}': Directory not empty\n`); status = 1; continue; }
      vfs.rm(d, sh.cwd);
    }
    return status;
  },
  mv({ argv, err, sh, vfs }) { return moveCopy({ argv, err, sh, vfs }, 'mv'); },
  cp({ argv, err, sh, vfs }) { return moveCopy({ argv, err, sh, vfs }, 'cp'); },
  tee({ argv, stdin, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    let status = 0;
    for (const f of rest) {
      try { flags.has('a') ? vfs.append(f, stdin ?? '', sh.cwd) : vfs.write(f, stdin ?? '', sh.cwd); } catch (e) { err(`tee: ${f}: ${msg(e)}\n`); status = 1; }
    }
    out(stdin ?? '');
    return status;
  },

  echo({ argv, out }) {
    let args = argv.slice(1);
    let newline = true;
    let escapes = false;
    while (args.length && /^-[neE]+$/.test(args[0])) {
      if (args[0].includes('n')) newline = false;
      if (args[0].includes('e')) escapes = true;
      if (args[0].includes('E')) escapes = false;
      args = args.slice(1);
    }
    let s = args.join(' ');
    if (escapes) s = unescape(s);
    out(s + (newline ? '\n' : ''));
    return 0;
  },
  printf({ argv, out, err }) {
    const [fmt, ...args] = argv.slice(1);
    if (fmt === undefined) { err('printf: usage: printf format [arguments]\n'); return 2; }
    const f = unescape(fmt);
    let i = 0;
    let s = '';
    do {
      s += f.replace(/%(-?\d*)(?:\.(\d+))?([sdifxc%])/g, (m, w, prec, k) => {
        if (k === '%') return '%';
        let v = args[i++] ?? '';
        if (k === 'd' || k === 'i') v = String(Math.trunc(Number(v) || 0));
        else if (k === 'f') v = (Number(v) || 0).toFixed(prec ? +prec : 6);
        else if (k === 'x') v = (Math.trunc(Number(v) || 0)).toString(16);
        else if (k === 'c') v = v[0] ?? '';
        else if (prec) v = v.slice(0, +prec);
        const width = Math.abs(parseInt(w || '0', 10));
        return w.startsWith('-') ? v.padEnd(width) : v.padStart(width);
      });
    } while (i < args.length && /%[sdifxc]/.test(f));
    out(s);
    return 0;
  },

  clear({ host }) { host.clear?.(); return 0; },
  reset({ host }) { host.clear?.(); return 0; },
  history({ argv, out, sh }) {
    if (argv[1] === '-c') { sh.history.length = 0; return 0; }
    const n = argv[1] ? +argv[1] : sh.history.length;
    const start = Math.max(0, sh.history.length - n);
    out(sh.history.slice(start).map((h, i) => `${String(start + i + 1).padStart(5)}  ${h}\n`).join(''));
    return 0;
  },
  env({ out, sh }) {
    out(Object.entries({ ...sh.env, PWD: sh.cwd }).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}\n`).join(''));
    return 0;
  },
  printenv({ argv, out, sh }) {
    if (argv[1]) { const v = argv[1] === 'PWD' ? sh.cwd : sh.env[argv[1]]; if (v === undefined) return 1; out(v + '\n'); return 0; }
    return COMMANDS.env({ out, sh });
  },
  export({ argv, out, sh }) {
    if (argv.length === 1) {
      out(Object.entries(sh.env).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `declare -x ${k}="${v}"\n`).join(''));
      return 0;
    }
    for (const a of argv.slice(1)) {
      const eq = a.indexOf('=');
      if (eq > 0) sh.env[a.slice(0, eq)] = a.slice(eq + 1);
      else if (!(a in sh.env)) sh.env[a] = '';
    }
    return 0;
  },
  unset({ argv, sh }) { for (const a of argv.slice(1)) delete sh.env[a]; return 0; },
  alias({ argv, out, err, sh }) {
    if (argv.length === 1) {
      out(Object.entries(sh.aliases).sort().map(([k, v]) => `alias ${k}='${v}'\n`).join(''));
      return 0;
    }
    let status = 0;
    for (const a of argv.slice(1)) {
      const eq = a.indexOf('=');
      if (eq > 0) sh.aliases[a.slice(0, eq)] = a.slice(eq + 1);
      else if (sh.aliases[a]) out(`alias ${a}='${sh.aliases[a]}'\n`);
      else { err(`bash: alias: ${a}: not found\n`); status = 1; }
    }
    return status;
  },
  unalias({ argv, err, sh }) {
    let status = 0;
    for (const a of argv.slice(1)) { if (a in sh.aliases) delete sh.aliases[a]; else { err(`bash: unalias: ${a}: not found\n`); status = 1; } }
    return status;
  },
  which({ argv, out, err, sh }) {
    let status = 0;
    for (const a of argv.slice(1)) {
      if (sh.aliases[a]) { out(`alias ${a}='${sh.aliases[a]}'\n`); continue; }
      if (COMMANDS[a] && !BUILTIN_ONLY.has(a)) out(`/usr/bin/${a}\n`);
      else { err(`which: no ${a} in (${sh.env.PATH})\n`); status = 1; }
    }
    return status;
  },
  type({ argv, out, err, sh }) {
    let status = 0;
    for (const a of argv.slice(1)) {
      if (sh.aliases[a]) out(`${a} is aliased to \`${sh.aliases[a]}'\n`);
      else if (BUILTINS.has(a)) out(`${a} is a shell builtin\n`);
      else if (COMMANDS[a]) out(`${a} is /usr/bin/${a}\n`);
      else { err(`bash: type: ${a}: not found\n`); status = 1; }
    }
    return status;
  },

  date({ argv, out }) {
    const d = new Date();
    const tz = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? 'UTC';
    const fmt = argv.find((a) => a.startsWith('+'));
    if (fmt) {
      const map = { Y: d.getFullYear(), m: pad2(d.getMonth() + 1), d: pad2(d.getDate()), e: String(d.getDate()).padStart(2), H: pad2(d.getHours()), M: pad2(d.getMinutes()), S: pad2(d.getSeconds()), a: DAYS[d.getDay()], b: MONTHS[d.getMonth()], Z: tz, s: Math.floor(d / 1000), F: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, T: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`, '%': '%', n: '\n' };
      out(fmt.slice(1).replace(/%(.)/g, (m, k) => map[k] ?? m) + '\n');
    } else {
      out(`${DAYS[d.getDay()]} ${String(d.getDate()).padStart(2)} ${MONTHS[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${tz} ${d.getFullYear()}\n`);
    }
    return 0;
  },
  whoami({ out, vfs }) { out(vfs.user + '\n'); return 0; },
  hostname({ out, vfs }) { out(vfs.host + '\n'); return 0; },
  uname({ argv, out, vfs }) {
    const f = opts(argv.slice(1)).flags;
    const parts = { s: 'Linux', n: vfs.host, r: '6.17.0-400.asahi.fc43.aarch64+16k', v: '#1 SMP PREEMPT_DYNAMIC', m: 'aarch64', o: 'GNU/Linux' };
    const order = f.has('a') ? ['s', 'n', 'r', 'v', 'm', 'm', 'm', 'o'] : ['s', 'n', 'r', 'v', 'm', 'o'].filter((k) => f.has(k));
    out((order.length ? order.map((k) => parts[k]) : [parts.s]).join(' ') + '\n');
    return 0;
  },
  uptime({ out, sh }) {
    const d = new Date();
    const mins = 145 + Math.floor((Date.now() - sh.started) / 60000); // the concept's machine has been up 2h25m
    out(` ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} up ${Math.floor(mins / 60)}:${pad2(mins % 60)},  1 user,  load average: 0.42, 0.37, 0.31\n`);
    return 0;
  },
  man({ argv, out, err }) {
    const page = MAN[argv[1]];
    if (!argv[1]) { err('What manual page do you want?\nFor example, try \'man man\'.\n'); return 1; }
    if (!page) { err(`No manual entry for ${argv[1]}\n`); return 16; }
    out(page);
    return 0;
  },
  help({ out }) {
    out(`${c.bold('agartha concept: the terminal')}
a ghostty-style terminal on the desktop's shared files. what you change here shows in files, and the other way.

${c.bold('commands')}
${columns(Object.keys(COMMANDS).sort(), 96)}
${c.bold('keys')}  tab completes · ↑/↓ history · ctrl+a/e/u/k/w edit · ctrl+c interrupts (copies with a selection) ·
      ctrl+l clears · ctrl+d exits · ctrl+v pastes
`);
    return 0;
  },
  true() { return 0; },
  false() { return 1; },
  ':'() { return 0; },
  async sleep({ argv, err, signal }) {
    const s = parseFloat(argv[1]);
    if (Number.isNaN(s)) { err("sleep: missing operand\nTry 'sleep --help' for more information.\n"); return 1; }
    await sleep(s * 1000, signal);
    return 0;
  },
  seq({ argv, out, err }) {
    const n = argv.slice(1).map(Number);
    if (!n.length || n.some(Number.isNaN)) { err("seq: missing operand\nTry 'seq --help' for more information.\n"); return 1; }
    const [first, step, last] = n.length === 1 ? [1, 1, n[0]] : n.length === 2 ? [n[0], 1, n[1]] : n;
    let s = '';
    for (let i = first, k = 0; step > 0 ? i <= last : i >= last; i += step, k++) { s += i + '\n'; if (k > 100000) break; }
    out(s);
    return 0;
  },
  sort({ argv, stdin, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    let ls = [];
    let status = 0;
    for (const f of inputs({ rest, stdin, vfs, sh, err, name: 'sort' })) { if (f.error) status = 2; else ls.push(...lines(f.text)); }
    ls.sort(flags.has('n') ? (a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b) : flags.has('f') ? (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }) : (a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (flags.has('r')) ls.reverse();
    if (flags.has('u')) ls = ls.filter((l, i) => l !== ls[i - 1]);
    out(ls.map((l) => l + '\n').join(''));
    return status;
  },
  uniq({ argv, stdin, out, err, sh, vfs }) {
    const { flags, rest } = opts(argv.slice(1));
    const [f] = inputs({ rest: rest.slice(0, 1), stdin, vfs, sh, err, name: 'uniq' });
    if (f.error) return 1;
    const groups = [];
    for (const l of lines(f.text)) {
      if (groups.length && groups.at(-1).l === l) groups.at(-1).n++;
      else groups.push({ l, n: 1 });
    }
    out(groups.filter((g) => (flags.has('d') ? g.n > 1 : flags.has('u') ? g.n === 1 : true)).map((g) => (flags.has('c') ? `${String(g.n).padStart(7)} ${g.l}\n` : `${g.l}\n`)).join(''));
    return 0;
  },
  nl({ argv, stdin, out, err, sh, vfs }) {
    let n = 0;
    let status = 0;
    for (const f of inputs({ rest: argv.slice(1), stdin, vfs, sh, err, name: 'nl' })) {
      if (f.error) { status = 1; continue; }
      out(lines(f.text).map((l) => (l.trim() ? `${String(++n).padStart(6)}\t${l}\n` : '       \n')).join(''));
    }
    return status;
  },
  basename({ argv, out }) { if (!argv[1]) return 1; let b = argv[1].replace(/\/+$/, '').split('/').pop(); if (argv[2] && b.endsWith(argv[2])) b = b.slice(0, -argv[2].length); out(b + '\n'); return 0; },
  dirname({ argv, out }) { if (!argv[1]) return 1; const p = argv[1].replace(/\/+$/, ''); const i = p.lastIndexOf('/'); out((i < 0 ? '.' : i === 0 ? '/' : p.slice(0, i)) + '\n'); return 0; },

  fastfetch({ out, sh, vfs, host }) {
    const wins = host.windows?.() ?? [];
    const mins = 145 + Math.floor((Date.now() - sh.started) / 60000);
    const logo = [
      '        ▄▄████████▄▄        ',
      '     ▄██████▀▀▀▀██████▄     ',
      '   ▄████▀          ▀████▄   ',
      '  ████▀    ▄████▄    ▀████  ',
      ' ████     ████████     ████ ',
      ' ████     ████████     ████ ',
      '  ████▄    ▀████▀    ▄████  ',
      '   ▀████▄          ▄████▀   ',
      '     ▀██████▄▄▄▄██████▀     ',
      '        ▀▀████████▀▀        ',
    ];
    const label = (k, v) => `${sgr(1, 37)}${k}${sgr(0)}: ${v}`;
    const info = [
      `${sgr(1, 37)}${vfs.user}${sgr(0)}@${sgr(1, 37)}${vfs.host}${sgr(0)}`,
      '-'.repeat(vfs.user.length + vfs.host.length + 1),
      label('OS', 'agartha (concept), fedora 43 base, aarch64'),
      label('Host', 'MacBook Pro (16-inch, 2024), Mac16,7'),
      label('Kernel', 'linux 6.17.0-400.asahi'),
      label('Uptime', `${Math.floor(mins / 60)} hours, ${mins % 60} mins`),
      label('Shell', 'bash 5.3'),
      label('Display', '3456x2234 @ 120 Hz, scale 2 (1728x1117 logical), notch 184x32'),
      label('WM', 'niri (agartha fork, wayland)'),
      label('DE', 'agartha shell (a dux shell fork)'),
      label('Theme', 'libagartha [gtk3/4]'),
      label('Terminal', 'ghostty 1.2, jetbrains mono 10'),
      label('Windows', `${wins.length} open, ${host.workspaces?.().count ?? 3} workspaces`),
      '',
      [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `${sgr(40 + n)}   `).join('') + sgr(0),
      [8, 9, 10, 11, 12, 13, 14, 15].map((n) => `${sgr(100 + n - 8)}   `).join('') + sgr(0),
    ];
    let s = '';
    for (let i = 0; i < Math.max(logo.length, info.length); i++) s += `${sgr(37)}${logo[i] ?? ' '.repeat(28)}${sgr(0)}  ${info[i] ?? ''}\n`;
    out(s);
    return 0;
  },

  open(io) { return openCmd(io, 'open'); },
  'xdg-open'(io) { return openCmd(io, 'xdg-open'); },
  'notify-send'({ argv, err, host }) {
    const { values, rest } = opts(argv.slice(1), 'aiut');
    if (!rest.length) { err('No summary specified.\n'); return 1; }
    host.notify?.({ title: rest[0], body: rest.slice(1).join(' '), app: values.a ?? 'notify-send' });
    return 0;
  },
  niri({ argv, out, err, host }) {
    const args = argv.slice(1).filter((a) => a !== '--json');
    const json = argv.includes('--json');
    if (args[0] !== 'msg' || !args[1]) { err('Usage: niri msg <windows|workspaces|focused-window|outputs|version>\n'); return 2; }
    const wins = host.windows?.() ?? [];
    const ws = host.workspaces?.() ?? { current: 0, count: 3 };
    const appId = (a) => ({ terminal: 'com.mitchellh.ghostty', browser: 'zen', files: 'org.gnome.Nautilus', settings: 'org.gnome.Settings', editor: 'org.gnome.TextEditor', viewer: 'org.gnome.Loupe' })[a] ?? a;
    const win = (w) => `Window ID ${w.id}:${w.focused ? ' (focused)' : ''}\n  Title: "${w.title}"\n  App ID: "${appId(w.app)}"\n  Is floating: no\n  Workspace ID: ${w.workspace + 1}\n`;
    switch (args[1]) {
      case 'windows':
        out(json ? JSON.stringify(wins.map((w) => ({ id: w.id, title: w.title, app_id: appId(w.app), workspace_id: w.workspace + 1, is_focused: w.focused }))) + '\n' : wins.map(win).join('\n'));
        return 0;
      case 'focused-window': {
        const f = wins.find((w) => w.focused);
        out(f ? win(f) : 'No window is focused.\n');
        return 0;
      }
      case 'workspaces':
        out(`Output "eDP-1":\n${Array.from({ length: ws.count }, (_, i) => `${i === ws.current ? ' * ' : '   '}${i + 1}\n`).join('')}`);
        return 0;
      case 'outputs':
        out('Output "Apple Computer Inc Built-in Retina Display" (eDP-1)\n  Current mode: 3456x2234 @ 120.000 Hz (preferred)\n  Variable refresh rate: not supported\n  Physical size: 345x223 mm\n  Logical position: 0, 0\n  Logical size: 1728x1117\n  Scale: 2\n  Transform: normal\n');
        return 0;
      case 'version':
        out('Compositor version: 25.11 (agartha fork)\nCLI version: 25.11 (agartha fork)\n');
        return 0;
      default:
        err(`error: unrecognized subcommand '${args[1]}'\n`);
        return 2;
    }
  },
  exit({ argv, sh, host }) { host.exit?.(argv[1] ? +argv[1] : sh.status); return argv[1] ? +argv[1] : 0; },
  logout({ host }) { host.exit?.(0); return 0; },

  // git: a believable stub for the concept repo (not a real git). the log is the repo's real commits as of this round.
  git({ argv, out, err, sh, vfs }) {
    const repo = `${vfs.home}/Development/agartha-concept`;
    if (!(sh.cwd === repo || sh.cwd.startsWith(repo + '/'))) { err('fatal: not a git repository (or any of the parent directories): .git\n'); return 128; }
    const sub = argv[1];
    const log = [
      ['18df7cc', 'handover: agartha\'s mac-mode is pushed', 'Wed Dec 3 15:02:11 2026 +0000'],
      ['50131ce', 'agartha concept: scaffold, tokens, the shell\'s spring, review loop, notch island', 'Wed Dec 3 11:47:39 2026 +0000'],
    ];
    if (sub === 'status') {
      out(`On branch main\nYour branch is up to date with 'origin/main'.\n\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n${['HANDOVER.md', 'index.html', 'src/lib/stage.js', 'tools/sync-tokens.mjs'].map((f) => `\t${c.red(`modified:   ${f}`)}\n`).join('')}\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n${['concepts/desktop/', 'src/lib/shell/', 'src/lib/vfs.js', 'tokens/wallpapers/'].map((f) => `\t${c.red(f)}\n`).join('')}\nno changes added to commit (use "git add" and/or "git commit -a")\n`);
      return 0;
    }
    if (sub === 'log') {
      const n = argv.includes('-n') ? +argv[argv.indexOf('-n') + 1] : argv.find((a) => /^-\d+$/.test(a)) ? -argv.find((a) => /^-\d+$/.test(a)) : log.length;
      const pick = log.slice(0, n);
      if (argv.includes('--oneline')) out(pick.map(([h, s], i) => `${c.yellow(h)} ${i === 0 ? `${c.yellow('(')}${sgr(1, 36)}HEAD -> ${sgr(1, 32)}main${sgr(0)}${c.yellow(', ')}${sgr(1, 31)}origin/main${sgr(0)}${c.yellow(')')} ` : ''}${s}\n`).join(''));
      else out(pick.map(([h, s, d]) => `${c.yellow(`commit ${h}${'0'.repeat(33)}`)}\nAuthor: ${vfs.user} <${vfs.user}@${vfs.host}>\nDate:   ${d}\n\n    ${s}\n`).join('\n'));
      return 0;
    }
    if (sub === 'branch') { out(`* ${c.green('main')}\n`); return 0; }
    if (sub === 'diff') { out(c.dim('(a stub: the concept\'s git has no diffs)\n')); return 0; }
    if (!sub || sub === '--help') { out('usage: git [--version] <command> [<args>]\n\nthis is a stub: status, log, branch and diff answer.\n'); return sub ? 0 : 1; }
    err(`git: '${sub}' is not a git command. See 'git --help'.\n`);
    return 1;
  },

  // full-screen programs: the terminal runs them (host.tui)
  btop(io) { return tui(io, 'btop'); },
  top(io) { return tui(io, 'btop'); },
  nvim(io) { return tui(io, 'nvim'); },
  vim(io) { return tui(io, 'nvim'); },
  vi(io) { return tui(io, 'nvim'); },
};
COMMANDS.neofetch = COMMANDS.fastfetch;
COMMANDS['.'] = COMMANDS.true;

const BUILTINS = new Set(['cd', 'export', 'unset', 'alias', 'unalias', 'history', 'exit', 'logout', 'type', 'echo', 'printf', 'pwd', 'true', 'false', ':', 'help', '.']);
const BUILTIN_ONLY = new Set(['cd', 'export', 'unset', 'alias', 'unalias', 'history', 'exit', 'logout', 'type', 'help', ':', '.']);

function tui({ argv, err, host }, name) {
  if (!host.tui) { err(`${argv[0]}: needs a terminal\n`); return 1; }
  return host.tui(name, argv);
}

function openCmd({ argv, err, sh, vfs, host }, name) {
  const targets = argv.slice(1);
  if (!targets.length) { err(`${name}: missing argument\n`); return 1; }
  let status = 0;
  for (const t of targets) {
    if (/^(https?:\/\/|www\.)/.test(t)) { host.open?.('browser', { url: t }); continue; }
    if (!vfs.exists(t, sh.cwd)) { err(`${name}: file '${t}' does not exist\n`); status = 2; continue; }
    const id = host.openPath?.(t, sh.cwd);
    if (id == null) { err(`${name}: no application knows how to open '${t}'\n`); status = 3; }
  }
  return status;
}

function headTail({ argv, stdin, out, err, sh, vfs }, name) {
  const args = argv.slice(1).map((a) => (/^-\d+$/.test(a) ? `-n${a.slice(1)}` : a));
  const { values, rest } = opts(args, 'n');
  const n = values.n !== undefined ? parseInt(values.n, 10) : 10;
  const ins = inputs({ rest, stdin, vfs, sh, err, name });
  let status = 0;
  ins.forEach((f, i) => {
    if (f.error) { status = 1; return; }
    if (ins.length > 1) out(`${i ? '\n' : ''}==> ${f.name} <==\n`);
    const ls = lines(f.text);
    const pick = name === 'head' ? ls.slice(0, n) : ls.slice(Math.max(0, ls.length - n));
    out(pick.map((l) => l + '\n').join(''));
  });
  return status;
}

function moveCopy({ argv, err, sh, vfs }, name) {
  const { flags, rest } = opts(argv.slice(1));
  if (rest.length < 2) { err(`${name}: missing ${rest.length ? `destination file operand after '${rest[0]}'` : 'file operand'}\nTry '${name} --help' for more information.\n`); return 1; }
  const dest = rest.pop();
  const destIsDir = vfs.node(dest, sh.cwd)?.type === 'dir';
  if (rest.length > 1 && !destIsDir) { err(`${name}: target '${dest}' is not a directory\n`); return 1; }
  let status = 0;
  for (const src of rest) {
    const n = vfs.node(src, sh.cwd);
    if (!n) { err(`${name}: cannot stat '${src}': No such file or directory\n`); status = 1; continue; }
    if (name === 'cp' && n.type === 'dir' && !(flags.has('r') || flags.has('R') || flags.has('a'))) { err(`cp: -r not specified; omitting directory '${src}'\n`); status = 1; continue; }
    try {
      if (name === 'mv') vfs.mv(src, dest, sh.cwd);
      else vfs.cp(src, dest, sh.cwd);
    } catch (e) {
      err(e.code === 'EINVAL' ? `${name}: cannot ${name === 'mv' ? 'move' : 'copy'} '${src}' to a subdirectory of itself, '${dest}'\n` : `${name}: cannot ${name === 'mv' ? 'move' : 'create'} '${src}': ${msg(e)}\n`);
      status = 1;
    }
  }
  return status;
}

function unescape(s) {
  return s.replace(/\\(n|t|\\|e|a|r|0|")/g, (m, k) => ({ n: '\n', t: '\t', '\\': '\\', e: '\x1b', a: '', r: '\r', 0: '', '"': '"' })[k]);
}
function globSource(pat) {
  return '^' + pat.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
}

const MAN = {
  ls: 'LS(1)                         User Commands                        LS(1)\n\nNAME\n       ls - list directory contents\n\nSYNOPSIS\n       ls [OPTION]... [FILE]...\n\n       -a  do not ignore entries starting with .\n       -A  do not list implied . and ..\n       -h  with -l, print sizes like 1K 234M 2G\n       -l  use a long listing format\n       -1  list one file per line\n',
  cd: 'cd: cd [dir]\n    Change the shell working directory. cd with no argument goes home; cd - goes back.\n',
  grep: 'GREP(1)                       User Commands                      GREP(1)\n\nNAME\n       grep - print lines that match patterns\n\nSYNOPSIS\n       grep [OPTION...] PATTERNS [FILE...]\n\n       -i  ignore case     -n  line numbers     -r  recursive\n       -v  invert          -c  count            -l  files with matches\n       -w  whole words     -F  fixed strings    -H/-h  with/without names\n',
  niri: 'NIRI(1)\n\nNAME\n       niri - a scrollable-tiling wayland compositor (here: agartha\'s fork)\n\n       niri msg windows | workspaces | focused-window | outputs | version\n',
  ghostty: 'GHOSTTY(1)\n\nNAME\n       ghostty - a fast, native terminal emulator\n\n       the desktop\'s config: ~/.config/ghostty/config (background-opacity 0.2, no decorations)\n',
  btop: 'BTOP(1)\n\nNAME\n       btop - resource monitor\n\n       ↑/↓ select a process · k closes the selected window · q quits\n',
  nvim: 'NVIM(1)\n\nNAME\n       nvim - edit text\n\n       here: a small vim. hjkl w b 0 $ gg G x dd o O i a A u, :w :q :wq :q!\n',
  man: 'MAN(1)\n\nNAME\n       man - an interface to the system reference manuals\n',
};
MAN.vim = MAN.nvim;
MAN.vi = MAN.nvim;

export { opts, strip };
