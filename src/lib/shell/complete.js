// tab completion, as bash does it: a command name in command position, otherwise a path on the filesystem.
// complete(sh, line, cursor) → { start, end, matches: [{ text, display, dir }], common }
//   start..end is the word being completed; common is the longest prefix every match shares (what one tab inserts).
import { COMMANDS } from './commands.js';

export function complete(sh, line, cursor = line.length) {
  const before = line.slice(0, cursor);
  // the word under the cursor: back to the last unescaped space or operator
  let start = before.length;
  while (start > 0 && !/[\s;|&<>]/.test(before[start - 1])) start--;
  const word = before.slice(start);
  const head = before.slice(0, start);
  const commandPosition = /(^|[;|&]|&&|\|\|)\s*$/.test(head);

  let matches;
  if (commandPosition && !word.includes('/')) {
    const names = new Set([...Object.keys(COMMANDS), ...Object.keys(sh.aliases), 'cd', 'export', 'history']);
    matches = [...names].filter((n) => n.startsWith(word) && n !== '.' && n !== ':').sort().map((n) => ({ text: n, display: n, dir: false }));
  } else {
    // a path: the directory part stays as typed, the last part is matched
    const unq = word.replace(/\\(.)/g, '$1');
    const slash = unq.lastIndexOf('/');
    const dirPart = slash >= 0 ? unq.slice(0, slash + 1) : '';
    const prefix = unq.slice(slash + 1);
    const dirAbs = sh.vfs.normalize(dirPart || '.', sh.cwd);
    let entries = [];
    try { entries = sh.vfs.list(dirAbs, undefined, { hidden: prefix.startsWith('.') }); } catch {}
    // cd only wants directories
    const dirsOnly = /^\s*(cd|rmdir|pushd)\s+$/.test(head);
    matches = entries
      .filter((e) => e.name.startsWith(prefix) && (!dirsOnly || e.type === 'dir'))
      .map((e) => ({ text: escape(dirPart + e.name) + (e.type === 'dir' ? '/' : ''), display: e.name + (e.type === 'dir' ? '/' : ''), dir: e.type === 'dir' }));
  }
  return { start, end: cursor, word, matches, common: commonPrefix(matches.map((m) => m.text)) };
}

const escape = (s) => s.replace(/([\s'"\\$&;|<>()*?])/g, '\\$1');

function commonPrefix(list) {
  if (!list.length) return '';
  let p = list[0];
  for (const s of list) while (!s.startsWith(p)) p = p.slice(0, -1);
  return p;
}
