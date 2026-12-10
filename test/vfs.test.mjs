import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vfs, VfsError } from '../src/lib/vfs.js';

const seed = () => Vfs.fromFiles({
  '/home/user/Documents/notes.md': '# notes\n',
  '/home/user/Documents/todo.txt': 'a\nb\n',
  '/home/user/Pictures/sea.jpg': { url: '/x.jpg', size: 1000 },
  '/home/user/.config/': null,
  '/tmp/': null,
});

test('paths resolve against a cwd and ~', () => {
  const fs = seed();
  assert.equal(fs.normalize('~/Documents/../Pictures'), '/home/user/Pictures');
  assert.equal(fs.normalize('notes.md', '/home/user/Documents'), '/home/user/Documents/notes.md');
  assert.equal(fs.normalize('../../..', '/home/user'), '/');
  assert.equal(fs.pretty('/home/user/Documents'), '~/Documents');
});

test('list puts directories first and hides dotfiles unless asked', () => {
  const fs = seed();
  assert.deepEqual(fs.list('~').map((e) => e.name), ['Documents', 'Pictures']);
  assert.deepEqual(fs.list('~', undefined, { hidden: true }).map((e) => e.name), ['.config', 'Documents', 'Pictures']);
});

test('write, read, append, and the change events', () => {
  const fs = seed();
  const events = [];
  fs.on((e) => events.push(`${e.type} ${e.path}`));
  fs.write('~/Documents/new.txt', 'hi');
  fs.append('~/Documents/new.txt', ' there');
  assert.equal(fs.read('~/Documents/new.txt'), 'hi there');
  assert.deepEqual(events, ['create /home/user/Documents/new.txt', 'change /home/user/Documents/new.txt']);
});

test('errors carry posix codes', () => {
  const fs = seed();
  assert.throws(() => fs.read('~/nope'), (e) => e instanceof VfsError && e.code === 'ENOENT');
  assert.throws(() => fs.read('~/Documents'), (e) => e.code === 'EISDIR');
  assert.throws(() => fs.rm('~/Documents'), (e) => e.code === 'ENOTEMPTY');
  assert.throws(() => fs.mkdir('~/a/b'), (e) => e.code === 'ENOENT');
});

test('mkdir -p, mv into a directory, cp, rm -r', () => {
  const fs = seed();
  fs.mkdir('~/a/b', undefined, { parents: true });
  assert.equal(fs.mv('~/Documents/todo.txt', '~/a/b'), '/home/user/a/b/todo.txt');
  assert.equal(fs.cp('~/a', '~/c'), '/home/user/c');
  assert.equal(fs.read('~/c/b/todo.txt'), 'a\nb\n');
  fs.rm('~/a', undefined, { recursive: true });
  assert.ok(!fs.exists('~/a'));
  assert.ok(fs.exists('~/c/b/todo.txt'));
  assert.throws(() => fs.mv('~/c', '~/c/b'), (e) => e.code === 'EINVAL');
});

test('url files keep their url and size; the tree round-trips through json', () => {
  const fs = seed();
  assert.equal(fs.stat('~/Pictures/sea.jpg').url, '/x.jpg');
  assert.equal(fs.stat('~/Pictures/sea.jpg').size, 1000);
  const back = Vfs.fromJSON(JSON.parse(JSON.stringify(fs)));
  assert.equal(back.read('~/Documents/notes.md'), '# notes\n');
  assert.equal(back.walk('~').length, fs.walk('~').length);
});
