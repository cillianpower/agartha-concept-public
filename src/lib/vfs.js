// a small in-memory filesystem, shared by the desktop's apps (files, the terminal, the editor, the launcher), so work
// done in one shows in the others. pure: no dom. the desktop persists it (toJSON) and seeds it (concepts/desktop/home.js).
//
// a node is a dir { type: 'dir', children: { name: node }, mtime } or a file { type: 'file', content, url?, mtime }.
// content is text; url is for files whose bytes live elsewhere (pictures: the wallpapers), with content null.
// paths are posix: absolute, or relative to a cwd; '~' is the home directory.

export class VfsError extends Error {
  constructor(code, path) {
    super(`${path}: ${MESSAGES[code] ?? code}`);
    this.code = code;
    this.path = path;
  }
}
const MESSAGES = {
  ENOENT: 'No such file or directory',
  ENOTDIR: 'Not a directory',
  EISDIR: 'Is a directory',
  EEXIST: 'File exists',
  ENOTEMPTY: 'Directory not empty',
  EINVAL: 'Invalid argument',
};

const now = () => Date.now();

export class Vfs {
  constructor(root = { type: 'dir', children: {}, mtime: now() }, { home = '/home/user', user = 'user', host = 'agartha' } = {}) {
    this.root = root;
    this.home = home;
    this.user = user;
    this.host = host;
    this.listeners = new Set();
  }

  // ---- paths ----
  normalize(path, cwd = this.home) {
    if (path === '~' || path.startsWith('~/')) path = this.home + path.slice(1);
    const parts = (path.startsWith('/') ? path : `${cwd}/${path}`).split('/');
    const out = [];
    for (const p of parts) {
      if (!p || p === '.') continue;
      if (p === '..') out.pop();
      else out.push(p);
    }
    return '/' + out.join('/');
  }
  // the home directory written as ~, as a shell prompt shows it
  pretty(path) {
    if (path === this.home) return '~';
    return path.startsWith(this.home + '/') ? '~' + path.slice(this.home.length) : path;
  }
  static dirname(path) {
    const i = path.lastIndexOf('/');
    return i <= 0 ? '/' : path.slice(0, i);
  }
  static basename(path) {
    return path.slice(path.lastIndexOf('/') + 1);
  }
  static ext(path) {
    const b = Vfs.basename(path);
    const i = b.lastIndexOf('.');
    return i > 0 ? b.slice(i + 1).toLowerCase() : '';
  }

  // ---- reading ----
  node(path, cwd) {
    const abs = this.normalize(path, cwd);
    let n = this.root;
    for (const part of abs.split('/').filter(Boolean)) {
      if (n.type !== 'dir') return null;
      n = n.children[part];
      if (!n) return null;
    }
    return n;
  }
  exists(path, cwd) {
    return this.node(path, cwd) !== null;
  }
  // everything is here already; the real folder's vfs (bridge-vfs.js) fetches a path before answering. an app awaits
  // this before it acts on a path it hasn't listed (a typed one, an argument).
  async ensure(path, cwd) {
    return this.exists(path, cwd);
  }
  stat(path, cwd) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (!n) throw new VfsError('ENOENT', abs);
    return { path: abs, name: Vfs.basename(abs) || '/', type: n.type, size: size(n), mtime: n.mtime, url: n.url ?? null, hidden: Vfs.basename(abs).startsWith('.') };
  }
  // a directory's entries, directories first, then by name (case-insensitive), as files and ls show them
  list(path, cwd, { hidden = false } = {}) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (!n) throw new VfsError('ENOENT', abs);
    if (n.type !== 'dir') throw new VfsError('ENOTDIR', abs);
    return Object.keys(n.children)
      .filter((name) => hidden || !name.startsWith('.'))
      .map((name) => this.stat(`${abs === '/' ? '' : abs}/${name}`))
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : a.type === 'dir' ? -1 : 1));
  }
  read(path, cwd) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (!n) throw new VfsError('ENOENT', abs);
    if (n.type === 'dir') throw new VfsError('EISDIR', abs);
    return n.content ?? '';
  }

  // ---- writing ----
  write(path, content, cwd) {
    const abs = this.normalize(path, cwd);
    const parent = this.node(Vfs.dirname(abs));
    if (!parent) throw new VfsError('ENOENT', Vfs.dirname(abs));
    if (parent.type !== 'dir') throw new VfsError('ENOTDIR', Vfs.dirname(abs));
    const name = Vfs.basename(abs);
    const existing = parent.children[name];
    if (existing?.type === 'dir') throw new VfsError('EISDIR', abs);
    parent.children[name] = { type: 'file', content: String(content), mtime: now() };
    parent.mtime = now();
    this.emit(existing ? 'change' : 'create', abs);
  }
  // a file whose bytes live at a url (a picture), as the seed's url files are
  link(path, url, size = 0, cwd) {
    const abs = this.normalize(path, cwd);
    const parent = this.node(Vfs.dirname(abs));
    if (!parent || parent.type !== 'dir') throw new VfsError('ENOENT', Vfs.dirname(abs));
    const existed = !!parent.children[Vfs.basename(abs)];
    parent.children[Vfs.basename(abs)] = { type: 'file', content: null, url, size, mtime: now() };
    parent.mtime = now();
    this.emit(existed ? 'change' : 'create', abs);
  }
  append(path, content, cwd) {
    const abs = this.normalize(path, cwd);
    const prev = this.exists(abs) ? this.read(abs) : '';
    this.write(abs, prev + content);
  }
  touch(path, cwd) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (n) { n.mtime = now(); this.emit('change', abs); }
    else this.write(abs, '');
  }
  mkdir(path, cwd, { parents = false } = {}) {
    const abs = this.normalize(path, cwd);
    let n = this.root;
    const parts = abs.split('/').filter(Boolean);
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      if (n.type !== 'dir') throw new VfsError('ENOTDIR', abs);
      if (!n.children[part]) {
        if (!last && !parents) throw new VfsError('ENOENT', abs);
        n.children[part] = { type: 'dir', children: {}, mtime: now() };
        n.mtime = now();
      } else if (last && !parents) throw new VfsError('EEXIST', abs);
      n = n.children[part];
    });
    this.emit('create', abs);
  }
  rm(path, cwd, { recursive = false } = {}) {
    const abs = this.normalize(path, cwd);
    if (abs === '/') throw new VfsError('EINVAL', abs);
    const parent = this.node(Vfs.dirname(abs));
    const name = Vfs.basename(abs);
    const n = parent?.children?.[name];
    if (!n) throw new VfsError('ENOENT', abs);
    if (n.type === 'dir' && !recursive && Object.keys(n.children).length) throw new VfsError('ENOTEMPTY', abs);
    delete parent.children[name];
    parent.mtime = now();
    this.emit('delete', abs);
  }
  // mv and cp: into a directory if the target is one, else to the target's name
  mv(from, to, cwd) {
    const src = this.normalize(from, cwd);
    let dst = this.normalize(to, cwd);
    const n = this.node(src);
    if (!n) throw new VfsError('ENOENT', src);
    if (this.node(dst)?.type === 'dir') dst = `${dst === '/' ? '' : dst}/${Vfs.basename(src)}`;
    if (dst === src || dst.startsWith(src + '/')) throw new VfsError('EINVAL', dst);
    const parent = this.node(Vfs.dirname(dst));
    if (!parent || parent.type !== 'dir') throw new VfsError('ENOENT', Vfs.dirname(dst));
    delete this.node(Vfs.dirname(src)).children[Vfs.basename(src)];
    parent.children[Vfs.basename(dst)] = n;
    n.mtime = now();
    this.emit('move', dst, src);
    return dst;
  }
  cp(from, to, cwd) {
    const src = this.normalize(from, cwd);
    let dst = this.normalize(to, cwd);
    const n = this.node(src);
    if (!n) throw new VfsError('ENOENT', src);
    if (this.node(dst)?.type === 'dir') dst = `${dst === '/' ? '' : dst}/${Vfs.basename(src)}`;
    const parent = this.node(Vfs.dirname(dst));
    if (!parent || parent.type !== 'dir') throw new VfsError('ENOENT', Vfs.dirname(dst));
    parent.children[Vfs.basename(dst)] = structuredClone(n);
    this.emit('create', dst);
    return dst;
  }

  // every path under a directory (for find, the launcher's file search, and tab completion)
  walk(path = '/', cwd, { hidden = false } = {}) {
    const out = [];
    const go = (abs) => {
      for (const e of this.list(abs, undefined, { hidden })) {
        out.push(e);
        if (e.type === 'dir') go(e.path);
      }
    };
    go(this.normalize(path, cwd));
    return out;
  }

  // ---- change events: { type: create|change|delete|move, path, from? } ----
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(type, path, from) {
    for (const fn of this.listeners) fn({ type, path, from });
  }

  toJSON() {
    return { root: this.root, home: this.home, user: this.user, host: this.host };
  }
  static fromJSON(data) {
    return new Vfs(data.root, data);
  }

  // build a tree from { 'path/to/file': content | { url } }, with directories implied (the seed)
  static fromFiles(files, opts) {
    const fs = new Vfs(undefined, opts);
    for (const [path, value] of Object.entries(files)) {
      const abs = fs.normalize(path, '/');
      if (path.endsWith('/')) { fs.mkdir(abs, undefined, { parents: true }); continue; }
      fs.mkdir(Vfs.dirname(abs), undefined, { parents: true });
      if (value && typeof value === 'object') {
        fs.node(Vfs.dirname(abs)).children[Vfs.basename(abs)] = { type: 'file', content: null, url: value.url, size: value.size ?? 0, mtime: value.mtime ?? now() };
      } else fs.write(abs, value ?? '');
    }
    fs.listeners.clear();
    return fs;
  }
}

function size(n) {
  if (n.type === 'dir') return Object.keys(n.children).length;
  if (n.content == null) return n.size ?? 0;
  return new TextEncoder().encode(n.content).length;
}

// sizes as files shows them
export function humanSize(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ['kB', 'MB', 'GB'];
  let v = bytes;
  let u = -1;
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[u]}`;
}
