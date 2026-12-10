// the shell: runs parsed lines against the shared filesystem (src/lib/vfs.js). pure: it writes text (with ansi colour)
// through out() and err(), and asks its host for what only the terminal or the desktop can do (clear the screen, run a
// full-screen program, open a file, notify, list windows). the commands are in commands.js.
import { parse, ParseError, rawWord, hasGlob, globToRegex } from './parse.js';
import { COMMANDS } from './commands.js';

export class Shell {
  constructor({ vfs, host = {}, cwd, env = {}, history = [] }) {
    this.vfs = vfs;
    this.host = host;
    this.cwd = cwd ?? vfs.home;
    this.oldpwd = null;
    this.status = 0;
    this.history = history;
    this.aliases = {};
    this.env = {
      HOME: vfs.home,
      USER: vfs.user,
      LOGNAME: vfs.user,
      HOSTNAME: vfs.host,
      SHELL: '/bin/bash',
      TERM: 'xterm-ghostty',
      TERM_PROGRAM: 'ghostty',
      EDITOR: 'nvim',
      LANG: 'en_GB.UTF-8',
      PATH: '/usr/local/bin:/usr/bin:/bin',
      XDG_CURRENT_DESKTOP: 'niri',
      XDG_SESSION_TYPE: 'wayland',
      ...env,
    };
    this.started = Date.now();
    this.ready = this.readRc();
  }

  // aliases, exports and plain assignments from ~/.zshrc when there is one (agartha's: its PROMPT, ll, and
  // DISABLE_LS_COLORS, which leaves ls uncoloured), else ~/.bashrc (the seed has alias ll='ls -l'). the shell itself
  // stays this bash-like one either way.
  async readRc() {
    let rc = '';
    try { rc = this.vfs.read('~/.zshrc'); this.env.SHELL = '/usr/bin/zsh'; } catch {
      try { rc = this.vfs.read('~/.bashrc'); } catch { return; }
    }
    for (const line of rc.split('\n')) {
      const t = line.trim();
      const set = /^([A-Z_][A-Z0-9_]*)=(?:"([^"]*)"|'([^']*)'|(\S*))$/.exec(t);
      if (set) { this.env[set[1]] = set[2] ?? set[3] ?? set[4]; continue; }
      if (/^(alias|export)\s/.test(t)) await this.capture(t, { history: false });
    }
  }

  prompt() {
    return { cwd: this.vfs.pretty(this.cwd), branch: this.branch(), user: this.vfs.user, host: this.vfs.host, zsh: this.env.PROMPT };
  }
  branch() {
    const repo = `${this.vfs.home}/Development/agartha-concept`;
    return this.cwd === repo || this.cwd.startsWith(repo + '/') ? 'main' : null;
  }

  // ---- expansion ----
  expandWord(parts) {
    let anyQuoted = false;
    // fields: unquoted variables split on whitespace, as bash does
    let fields = [''];
    let globbable = false;
    for (const p of parts) {
      if (p.t === 'tilde') fields[fields.length - 1] += this.vfs.home;
      else if (p.t === 'lit') {
        fields[fields.length - 1] += p.s;
        if (p.q) anyQuoted = true;
        else if (/[*?[]/.test(p.s)) globbable = true;
      } else {
        const v = this.var(p.name);
        if (p.q) { fields[fields.length - 1] += v; anyQuoted = true; }
        else {
          const split = v.split(/\s+/);
          if (v.length && /^\s/.test(v) && fields[fields.length - 1] === '') split.shift();
          fields[fields.length - 1] += split.shift() ?? '';
          for (const s of split) fields.push(s);
        }
      }
    }
    if (!anyQuoted) fields = fields.filter((f) => f !== '');
    if (!globbable || !hasGlob(parts)) return fields;
    return fields.flatMap((f) => {
      const hits = this.glob(f);
      return hits.length ? hits : [f];
    });
  }
  var(name) {
    if (name === '?') return String(this.status);
    if (name === '$') return '4242';
    if (name === '0') return 'bash';
    if (name === '#') return '0';
    if (name === 'PWD') return this.cwd;
    if (name === 'OLDPWD') return this.oldpwd ?? '';
    return this.env[name] ?? '';
  }

  // a glob against the filesystem, component by component; results relative or absolute as the pattern is
  glob(pattern) {
    const abs = pattern.startsWith('/');
    const comps = pattern.split('/').filter((c, i) => c || i === 0);
    let paths = [abs ? '/' : ''];
    for (let i = abs ? 1 : 0; i < comps.length; i++) {
      const comp = comps[i];
      const next = [];
      for (const base of paths) {
        const dir = this.vfs.normalize(base || '.', this.cwd);
        if (!/[*?[]/.test(comp)) {
          const cand = base === '/' ? `/${comp}` : base ? `${base}/${comp}` : comp;
          if (this.vfs.exists(cand, this.cwd)) next.push(cand);
          continue;
        }
        let entries;
        try { entries = this.vfs.list(dir, undefined, { hidden: comp.startsWith('.') }); } catch { continue; }
        const re = globToRegex(comp);
        for (const e of entries) if (re.test(e.name)) next.push(base === '/' ? `/${e.name}` : base ? `${base}/${e.name}` : e.name);
      }
      paths = next;
      if (!paths.length) break;
    }
    return paths.filter(Boolean).sort();
  }

  // ---- running ----
  // run a line. io: { out(text), err(text), signal } → the exit status
  async run(line, io, { history = true } = {}) {
    if (history && line.trim() && this.history.at(-1) !== line) this.history.push(line);
    let list;
    try {
      list = parse(this.applyAliases(line));
    } catch (e) {
      if (e instanceof ParseError) { io.err(`bash: ${e.message}\n`); this.status = 2; return 2; }
      throw e;
    }
    let prev = null;
    for (const { pipeline, then } of list) {
      if (prev === '&&' && this.status !== 0) { prev = then; continue; }
      if (prev === '||' && this.status === 0) { prev = then; continue; }
      if (io.signal?.aborted) break;
      this.status = await this.runPipeline(pipeline, io);
      prev = then;
    }
    return this.status;
  }
  // a line run with no terminal: its output and errors collected (rc files, tests)
  async capture(line, opts) {
    let out = '';
    let err = '';
    const status = await this.run(line, { out: (t) => (out += t), err: (t) => (err += t), tty: false }, opts);
    return { out, err, status };
  }

  applyAliases(line) {
    // the first word of each command, once (as bash does without recursion into the same alias)
    return line.replace(/(^|[;|&]\s*|&&\s*|\|\|\s*)([A-Za-z0-9_.-]+)(?=\s|$)/g, (m, pre, word) => (this.aliases[word] ? pre + this.aliases[word] : m));
  }

  async runPipeline(pipeline, io) {
    let stdin = null;
    let status = 0;
    for (let i = 0; i < pipeline.length; i++) {
      const last = i === pipeline.length - 1;
      let buffer = '';
      const toPipe = !last;
      status = await this.runCommand(pipeline[i], {
        stdin,
        out: toPipe ? (t) => (buffer += t) : io.out,
        err: io.err,
        tty: !toPipe && io.tty !== false,
        signal: io.signal,
      });
      stdin = buffer;
    }
    return status;
  }

  async runCommand(cmd, io) {
    // assignments before the command (x=1 cmd), or alone (x=1)
    let words = cmd.words.slice();
    const assigns = [];
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(rawWord(words[0])) && words[0][0]?.t === 'lit' && !words[0][0].q) {
      const w = words.shift();
      const raw = this.expandWord(w).join(' ');
      const eq = raw.indexOf('=');
      assigns.push([raw.slice(0, eq), raw.slice(eq + 1)]);
    }
    let argv;
    try {
      argv = words.flatMap((w) => this.expandWord(w));
    } catch (e) {
      io.err(`bash: ${e.message}\n`);
      return 1;
    }
    if (!argv.length) {
      for (const [k, v] of assigns) this.env[k] = v;
      return 0;
    }
    const saved = assigns.map(([k]) => [k, this.env[k]]);
    for (const [k, v] of assigns) this.env[k] = v;

    // redirects
    let { stdin, out, err } = io;
    let tty = io.tty;
    const writes = [];
    for (const r of cmd.redirs) {
      if (r.op === '2>&1') { err = (t) => out(t); continue; }
      const target = this.expandWord(r.word).join(' ');
      try {
        if (r.op === '<') {
          stdin = this.vfs.read(target, this.cwd);
        } else {
          const path = this.vfs.normalize(target, this.cwd);
          if (this.vfs.node(path)?.type === 'dir') throw Object.assign(new Error(), { msg: `bash: ${target}: Is a directory` });
          if (!this.vfs.exists(path) && !this.vfs.exists(path.replace(/\/[^/]*$/, '') || '/')) throw Object.assign(new Error(), { msg: `bash: ${target}: No such file or directory` });
          const w = { path, append: r.op === '>>', text: '' };
          writes.push(w);
          if (r.fd === 2) err = (t) => (w.text += t);
          else { out = (t) => (w.text += t); tty = false; }
          // > truncates at once, as bash does, so `cat f > f` empties f
          if (!w.append) this.vfs.write(path, '');
        }
      } catch (e) {
        io.err(e.msg ? `${e.msg}\n` : `bash: ${target}: ${e.message.replace(/^[^:]*: /, '')}\n`);
        for (const [k, v] of saved) v === undefined ? delete this.env[k] : (this.env[k] = v);
        return 1;
      }
    }

    const name = argv[0];
    const fn = COMMANDS[name];
    let status;
    try {
      if (!fn) {
        if (name.includes('/')) {
          const st = this.vfs.node(name, this.cwd);
          err(st ? `bash: ${name}: ${st.type === 'dir' ? 'Is a directory' : 'Permission denied'}\n` : `bash: ${name}: No such file or directory\n`);
          status = st ? 126 : 127;
        } else {
          err(`bash: ${name}: command not found\n`);
          status = 127;
        }
      } else {
        status = await fn({ argv, stdin, out, err, tty, sh: this, vfs: this.vfs, host: this.host, signal: io.signal });
      }
    } catch (e) {
      if (e?.name === 'AbortError') status = 130;
      else { err(`${name}: ${e.message}\n`); status = 1; }
    }
    for (const w of writes) {
      if (w.append) this.vfs.append(w.path, w.text);
      else this.vfs.write(w.path, w.text);
    }
    for (const [k, v] of saved) v === undefined ? delete this.env[k] : (this.env[k] = v);
    return status ?? 0;
  }

  cd(target) {
    const dest = target === '-' ? this.oldpwd ?? this.cwd : target;
    const abs = this.vfs.normalize(dest, this.cwd);
    const n = this.vfs.node(abs);
    if (!n) throw new Error(`${target}: No such file or directory`);
    if (n.type !== 'dir') throw new Error(`${target}: Not a directory`);
    this.oldpwd = this.cwd;
    this.cwd = abs;
    this.env.PWD = abs;
  }
}
