import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, search } from '../concepts/desktop/shell/launcher.js';
import { Vfs } from '../src/lib/vfs.js';

test('the calculator does arithmetic and nothing else', () => {
  assert.equal(calculate('2+2'), 4);
  assert.equal(calculate('1728 / 2'), 864);
  assert.equal(calculate('-(3 + 4) * 2 ^ 2'), -28);
  assert.equal(calculate('0.1 + 0.2'), 0.3);
  assert.equal(calculate('10 % 4'), 2);
  assert.equal(calculate('42'), null); // a number alone isn't a sum
  assert.equal(calculate('alert(1)'), null);
  assert.equal(calculate('2 +'), null);
  assert.equal(calculate('1/0'), null);
});

test('search ranks apps by prefix, then finds files, then offers the web', () => {
  const apps = [
    { id: 'terminal', label: 'Ghostty', about: 'a terminal emulator', launchable: true },
    { id: 'files', label: 'Files', about: 'access and organise files', launchable: true },
  ];
  const vfs = Vfs.fromFiles({ '/home/user/Documents/files-list.txt': 'x' });
  const r = search('fil', { apps, vfs, appFor: () => 'editor' });
  assert.deepEqual(r.map((x) => x.kind), ['app', 'file', 'web']);
  assert.equal(r[0].app, 'files');
  assert.equal(r[1].sub, '~/Documents/files-list.txt');
  assert.equal(search('3*3', { apps, vfs, appFor: () => null })[0].value, 9);
});
