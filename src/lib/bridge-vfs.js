// the mac's home folder behind the vfs's interface (src/lib/vfs.js), so files, the editor, the viewer and the launcher
// work on real files without knowing. the vfs is synchronous and the bridge is not, so this is a cache of what has
// been looked at: a folder lists what is cached and fetches itself (a 'change' follows, and the apps redraw, as they
// do for each other's changes); a file's text arrives the same way. `await vfs.ensure(path)` loads a path and the
// folders above it first, for anything that must not act on an empty answer (opening a file, a typed path).
//
// writes change the cache at once and go to the bridge in order. a write the bridge refuses is reported (onError) and
// the folder is read again, so the cache never keeps something the disk doesn't have.
import { Vfs, VfsError } from './vfs.js';

const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif'];
const SKIP_WALK = new Set(['node_modules', 'Library']);

export class BridgeVfs extends Vfs {
  constructor(bridge) {
    super({ type: 'dir', children: {}, mtime: Date.now() }, { home: bridge.info.home, user: bridge.info.user, host: bridge.info.host });
    this.bridge = bridge;
    this.real = true; // the apps' stand-ins (a screenshot that is the wallpaper) stay out of a real folder
    this.loading = new Map(); // path → promise
    this.queue = Promise.resolve();
    this.onError = null;
    bridge.on('fs', ({ dir }) => { if (this.node(dir)?.loaded) this.loadDir(dir, true); });
  }

  // ---- loading ----
  loadDir(abs, again = false) {
    const key = `d:${abs}`;
    if (this.loading.has(key)) return this.loading.get(key);
    const p = this.queue.then(() => this.bridge.call('fs.list', { path: abs })).then(({ entries }) => {
      const n = this.node(abs);
      if (!n || n.type !== 'dir') return;
      const next = {};
      for (const e of entries) {
        const old = n.children[e.name];
        const path = `${abs === '/' ? '' : abs}/${e.name}`;
        if (old && old.type === e.type) {
          next[e.name] = old;
          const stale = e.type === 'file' && old.loaded && Math.abs((old.diskMtime ?? 0) - e.mtime) > 1;
          old.mtime = e.mtime;
          if (e.type === 'file' && !old.loaded) old.size = e.size;
          if (stale) this.loadFile(path, true);
        } else if (e.type === 'dir') next[e.name] = { type: 'dir', children: {}, mtime: e.mtime };
        else next[e.name] = { type: 'file', content: null, size: e.size, mtime: e.mtime, url: IMAGES.includes(Vfs.ext(e.name)) ? this.bridge.fileUrl(path) : undefined };
      }
      n.children = next;
      n.loaded = true;
      this.emit('change', abs);
    }).catch((err) => {
      const n = this.node(abs);
      if (n?.type === 'dir' && !again) { n.loaded = true; n.error = err.code ?? err.message; this.emit('change', abs); }
    }).finally(() => this.loading.delete(key));
    this.loading.set(key, p);
    return p;
  }
  loadFile(abs, again = false) {
    const key = `f:${abs}`;
    if (this.loading.has(key)) return this.loading.get(key);
    const p = this.queue.then(() => this.bridge.call('fs.read', { path: abs })).then((r) => {
      const n = this.node(abs);
      if (!n || n.type !== 'file') return;
      n.content = r.content ?? '';
      n.unreadable = r.content == null ? r.why : undefined;
      n.size = r.size;
      n.mtime = n.diskMtime = r.mtime;
      n.loaded = true;
      this.emit('change', abs);
    }).catch(() => {
      const n = this.node(abs);
      if (n?.type === 'file' && !again) { n.loaded = true; n.unreadable = 'unreadable'; n.content = ''; this.emit('change', abs); }
    }).finally(() => this.loading.delete(key));
    this.loading.set(key, p);
    return p;
  }
  // load a path: the folders above it, then its listing or its text. resolves whether it exists.
  async ensure(path, cwd) {
    const abs = this.normalize(path, cwd);
    const parts = abs.split('/').filter(Boolean);
    let dir = '/';
    for (const part of parts) {
      const n = this.node(dir);
      if (!n || n.type !== 'dir') return false;
      if (!n.loaded) await this.loadDir(dir);
      dir = `${dir === '/' ? '' : dir}/${part}`;
    }
    const n = this.node(abs);
    if (!n) return false;
    if (n.type === 'dir') { if (!n.loaded) await this.loadDir(abs); } else if (!n.loaded && !n.url) await this.loadFile(abs);
    return true;
  }

  // ---- reading: the cache, fetching what it lacks ----
  list(path, cwd, opts) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (n?.type === 'dir' && !n.loaded) this.loadDir(abs);
    return super.list(abs, undefined, opts);
  }
  stat(path, cwd) {
    const st = super.stat(path, cwd);
    const n = this.node(st.path);
    if (n.type === 'file' && n.content == null) st.size = n.size ?? 0;
    st.pending = n.type === 'dir' ? !n.loaded : false;
    return st;
  }
  read(path, cwd) {
    const abs = this.normalize(path, cwd);
    const n = this.node(abs);
    if (n?.type === 'file' && !n.loaded && !n.url) this.loadFile(abs);
    return super.read(abs);
  }
  // only what has been looked at, and never the folders that are thousands deep: this is the launcher's file search
  walk(path = '/', cwd, { hidden = false, limit = 4000 } = {}) {
    const out = [];
    const go = (abs) => {
      const n = this.node(abs);
      if (!n?.loaded || out.length >= limit) return;
      for (const e of super.list(abs, undefined, { hidden })) {
        out.push(e);
        if (e.type === 'dir' && !SKIP_WALK.has(e.name)) go(e.path);
      }
    };
    go(this.normalize(path, cwd));
    return out;
  }

  // ---- writing: the cache now, the disk in order ----
  send(op, args, touched) {
    this.queue = this.queue.then(() => this.bridge.call(op, args)).then(() => {}, (err) => {
      this.onError?.(err, op, args);
      for (const p of touched) { const d = Vfs.dirname(p); if (this.node(d)?.type === 'dir') this.loadDir(d, true); }
    });
  }
  write(path, content, cwd) {
    const abs = this.normalize(path, cwd);
    const old = this.node(abs);
    // a file whose text was never read (not loaded yet, binary, or too big) must not be replaced by what the editor
    // was shown in its place
    if (old?.type === 'file' && (old.unreadable || (!old.loaded && (old.size ?? 0) > 0))) throw new VfsError(old.unreadable ? `can't be edited here (${old.unreadable})` : 'not loaded yet', abs);
    super.write(abs, content);
    const n = this.node(abs);
    n.loaded = true;
    n.diskMtime = Date.now();
    this.send('fs.write', { path: abs, content: String(content) }, [abs]);
  }
  link() { /* a file whose bytes live at a url is a stand-in: not written into a real folder */ }
  touch(path, cwd) {
    const abs = this.normalize(path, cwd);
    if (this.node(abs)) { this.node(abs).mtime = Date.now(); this.emit('change', abs); this.send('fs.touch', { path: abs }, [abs]); }
    else this.write(abs, '');
  }
  mkdir(path, cwd, { parents = false } = {}) {
    const abs = this.normalize(path, cwd);
    if (parents && this.node(abs)?.type === 'dir') return;
    super.mkdir(abs, undefined, { parents });
    this.send('fs.mkdir', { path: abs, parents }, [abs]);
  }
  rm(path, cwd, opts = {}) {
    const abs = this.normalize(path, cwd);
    // the disk decides whether a folder is empty: the cache may not have looked inside
    super.rm(abs, undefined, { ...opts, recursive: true });
    this.send('fs.rm', { path: abs }, [abs]);
  }
  mv(from, to, cwd) {
    const src = this.normalize(from, cwd);
    const dst = super.mv(src, to, cwd);
    this.send('fs.mv', { from: src, to: dst }, [src, dst]);
    return dst;
  }
  cp(from, to, cwd) {
    const src = this.normalize(from, cwd);
    const dst = super.cp(src, to, cwd);
    this.send('fs.cp', { from: src, to: dst }, [dst]);
    return dst;
  }
  toJSON() { return null; } // never persisted: the disk is the copy
}
