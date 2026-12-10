// the mac's files, for the files app and the editor. reading goes anywhere the owner can read (as nautilus does);
// writing stays inside the home folder. deleting is two steps, as in nautilus: files moves a thing into its trash
// (~/.local/share/Trash, made in the mac's home), and only what is already in that trash is ever removed for good.
// anything else asked to be removed goes to the mac's own trash (~/.Trash) instead.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inside } from './guard.mjs';

export const HOME = fs.realpathSync(os.homedir());
const TRASH = path.join(HOME, '.local/share/Trash');
const MAC_TRASH = path.join(HOME, '.Trash');
const MAX_TEXT = 2_000_000; // a text file larger than this isn't sent
const MAX_ENTRIES = 5000;
export const IMAGE_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };

const fail = (code, p) => Object.assign(new Error(`${p}: ${code}`), { code });
function absolute(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p) || p.includes('\0')) throw fail('EINVAL', String(p));
  return path.normalize(p);
}
// the real path of the nearest thing that exists, with the rest appended: where a write would really land
async function landing(p) {
  let dir = p;
  const rest = [];
  for (;;) {
    try { return path.join(await fsp.realpath(dir), ...rest); } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      rest.unshift(path.basename(dir));
      const up = path.dirname(dir);
      if (up === dir) throw e;
      dir = up;
    }
  }
}
// a path that may be written: inside the home folder once symlinks are followed, and not the home folder itself
export async function writable(p) {
  const abs = absolute(p);
  const real = await landing(abs);
  if (!inside(HOME, real) || real === HOME) throw fail('EACCES', abs);
  return abs;
}

export async function list(p) {
  const dir = absolute(p);
  const names = (await fsp.readdir(dir, { withFileTypes: true })).slice(0, MAX_ENTRIES);
  const entries = await Promise.all(names.map(async (d) => {
    try {
      const st = await fsp.stat(path.join(dir, d.name)); // follows links, as files shows them
      return { name: d.name, type: st.isDirectory() ? 'dir' : 'file', size: st.size, mtime: st.mtimeMs, link: d.isSymbolicLink() };
    } catch { return null; } // a broken link, or something that vanished
  }));
  return { path: dir, entries: entries.filter(Boolean) };
}

export async function stat(p) {
  const abs = absolute(p);
  const st = await fsp.stat(abs);
  return { path: abs, type: st.isDirectory() ? 'dir' : 'file', size: st.size, mtime: st.mtimeMs };
}

export async function read(p) {
  const abs = absolute(p);
  const st = await fsp.stat(abs);
  if (st.isDirectory()) throw fail('EISDIR', abs);
  if (st.size > MAX_TEXT) return { path: abs, size: st.size, mtime: st.mtimeMs, content: null, why: 'too big' };
  const buf = await fsp.readFile(abs);
  if (buf.subarray(0, 8000).includes(0)) return { path: abs, size: st.size, mtime: st.mtimeMs, content: null, why: 'binary' };
  return { path: abs, size: st.size, mtime: st.mtimeMs, content: buf.toString('utf8') };
}

export async function write(p, content) {
  const abs = await writable(p);
  await fsp.writeFile(abs, String(content ?? ''));
  return stat(abs);
}
export async function mkdir(p, parents = false) {
  const abs = await writable(p);
  await fsp.mkdir(abs, { recursive: !!parents });
  return { path: abs };
}
export async function move(from, to) {
  const src = await writable(from);
  const dst = await writable(to);
  if (fs.existsSync(dst)) throw fail('EEXIST', dst);
  await fsp.rename(src, dst);
  return { path: dst };
}
export async function copy(from, to) {
  const src = absolute(from);
  const dst = await writable(to);
  if (fs.existsSync(dst)) throw fail('EEXIST', dst);
  await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false });
  return { path: dst };
}
export async function touch(p) {
  const abs = await writable(p);
  const now = new Date();
  try { await fsp.utimes(abs, now, now); } catch { await fsp.writeFile(abs, '', { flag: 'a' }); }
  return { path: abs };
}
export async function remove(p) {
  const abs = await writable(p);
  const real = await fsp.realpath(path.dirname(abs)).then((d) => path.join(d, path.basename(abs)));
  if (inside(TRASH, real) && real !== TRASH) {
    await fsp.rm(real, { recursive: true, force: true });
    return { path: abs, removed: true };
  }
  // not in files' trash: it goes to the mac's, under a name that is free there
  await fsp.mkdir(MAC_TRASH, { recursive: true });
  let dst = path.join(MAC_TRASH, path.basename(abs));
  for (let i = 2; fs.existsSync(dst); i++) dst = path.join(MAC_TRASH, `${path.basename(abs)} ${i}`);
  await fsp.rename(real, dst);
  return { path: abs, trashed: dst };
}

// a folder that was listed is watched, so what the terminal does shows in files. the most recent few only.
export function watcher(onChange, limit = 48) {
  const watching = new Map(); // dir → FSWatcher, oldest first
  const timers = new Map();
  return {
    watch(dir) {
      if (watching.has(dir)) { const w = watching.get(dir); watching.delete(dir); watching.set(dir, w); return; }
      try {
        const w = fs.watch(dir, { persistent: false }, () => {
          clearTimeout(timers.get(dir));
          timers.set(dir, setTimeout(() => onChange(dir), 200));
        });
        w.on('error', () => { watching.delete(dir); });
        watching.set(dir, w);
      } catch { return; }
      while (watching.size > limit) { const [old, w] = watching.entries().next().value; w.close(); watching.delete(old); }
    },
    close() { for (const w of watching.values()) w.close(); watching.clear(); timers.forEach(clearTimeout); },
  };
}
