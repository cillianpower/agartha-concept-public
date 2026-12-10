import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vfs } from '../src/lib/vfs.js';
import { Shell } from '../src/lib/shell/shell.js';
import { parse, tokenize } from '../src/lib/shell/parse.js';
import { complete } from '../src/lib/shell/complete.js';
import { strip, AnsiHtml } from '../src/lib/shell/ansi.js';
import { columns } from '../src/lib/shell/commands.js';

const home = () => Vfs.fromFiles({
  '/home/user/Documents/notes.md': '# notes\nthe shell is one surface\nthe notch grows\n',
  '/home/user/Documents/todo.txt': 'b\na\nc\na\n',
  '/home/user/Pictures/sea.jpg': { url: '/sea.jpg', size: 2048 },
  '/home/user/Development/agartha-concept/README.md': 'hello\n',
  '/home/user/.bashrc': "export EDITOR=nvim\nalias ll='ls -l'\n",
  '/tmp/': null,
});
async function sh(fs = home(), host = {}) {
  const s = new Shell({ vfs: fs, host });
  await s.ready;
  return s;
}
const run = async (s, line) => {
  const r = await s.capture(line);
  return { out: strip(r.out), err: strip(r.err), status: r.status };
};

test('the parser splits lists, pipelines, quotes and redirects', () => {
  const list = parse('echo "a b" c\\ d > out.txt && cat out.txt | wc -l; ls');
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((x) => x.then), ['&&', ';', null]);
  assert.equal(list[1].pipeline.length, 2);
  assert.equal(list[0].pipeline[0].redirs[0].op, '>');
  assert.throws(() => parse('echo "unterminated'), /matching/);
  assert.throws(() => parse('| ls'), /syntax error/);
  assert.equal(tokenize("echo '' x").length, 3);
});

test('expansion: variables, ~, $?, and globs on the filesystem', async () => {
  const s = await sh();
  assert.equal((await run(s, 'echo $HOME ~ "$USER"')).out, '/home/user /home/user user\n');
  await run(s, 'false');
  assert.equal((await run(s, 'echo $?')).out, '1\n');
  assert.equal((await run(s, 'cd Documents; echo *.md *.nothing')).out, 'notes.md *.nothing\n');
  assert.equal((await run(s, "echo '$HOME' \\$HOME")).out, '$HOME $HOME\n');
  await run(s, 'x="one two"; export y=3');
  assert.equal((await run(s, 'echo $x $y')).out, 'one two 3\n');
});

test('cd, pwd, cd -, and the errors bash prints', async () => {
  const s = await sh();
  await run(s, 'cd Documents');
  assert.equal((await run(s, 'pwd')).out, '/home/user/Documents\n');
  await run(s, 'cd -');
  assert.equal(s.cwd, '/home/user');
  const r = await run(s, 'cd nowhere');
  assert.equal(r.err, 'bash: cd: nowhere: No such file or directory\n');
  assert.equal(r.status, 1);
  assert.equal((await run(s, 'frobnicate')).status, 127);
});

test('files: mkdir -p, redirects, cat, mv, cp -r, rm -r, and their messages', async () => {
  const fs = home();
  const s = await sh(fs);
  await run(s, 'mkdir -p work/a && echo hello > work/a/f.txt && echo again >> work/a/f.txt');
  assert.equal(fs.read('~/work/a/f.txt'), 'hello\nagain\n');
  assert.equal((await run(s, 'cat work/a/f.txt')).out, 'hello\nagain\n');
  assert.match((await run(s, 'cp work copy')).err, /-r not specified; omitting directory 'work'/);
  await run(s, 'cp -r work copy && mv copy/a/f.txt copy/g.txt');
  assert.ok(fs.exists('~/copy/g.txt'));
  assert.match((await run(s, 'rm work')).err, /cannot remove 'work': Is a directory/);
  await run(s, 'rm -r work');
  assert.ok(!fs.exists('~/work'));
  assert.equal((await run(s, 'ls nope')).err, "ls: cannot access 'nope': No such file or directory\n");
  assert.equal((await run(s, 'cat < Documents/todo.txt | sort | uniq -c')).out, '      2 a\n      1 b\n      1 c\n');
});

test('ls: columns on a terminal, one per line in a pipe, -l and -a', async () => {
  const s = await sh();
  assert.equal((await run(s, 'ls')).out, 'Development\nDocuments\nPictures\n');
  const long = (await run(s, 'ls -l Documents')).out.split('\n');
  assert.match(long[0], /^total \d+$/);
  assert.match(long[1], /^-rw-r--r--\. 1 user user\s+\d+ \w{3} [ \d]\d \d\d:\d\d notes\.md$/);
  assert.match((await run(s, 'ls -a')).out, /^\.\n\.\.\n\.bashrc\n/);
  assert.equal(columns(['a', 'bb', 'ccc', 'd'], 80), 'a  bb  ccc  d\n');
  assert.equal(columns(['aaaa', 'bbbb', 'cccc'], 10), 'aaaa  cccc\nbbbb\n');
});

test('grep -rn, wc, head, find, tree', async () => {
  const s = await sh();
  assert.equal((await run(s, 'grep -rn notch Documents')).out, 'Documents/notes.md:3:the notch grows\n');
  assert.equal((await run(s, 'grep -i SHELL Documents/notes.md')).out, 'the shell is one surface\n');
  assert.equal((await run(s, 'grep zzz Documents/notes.md')).status, 1);
  assert.equal((await run(s, 'cat Documents/todo.txt | wc -l')).out, '4\n');
  assert.equal((await run(s, 'head -n 2 Documents/todo.txt')).out, 'b\na\n');
  assert.equal((await run(s, 'find . -name "*.md"')).out, './Development/agartha-concept/README.md\n./Documents/notes.md\n');
  assert.match((await run(s, 'tree Documents')).out, /├── notes\.md\n└── todo\.txt\n\n0 directories, 2 files/);
});

test('aliases from ~/.bashrc, && and ||, and the host hooks', async () => {
  const opened = [];
  const notes = [];
  const s = await sh(home(), { openPath: (p) => (opened.push(p), 1), notify: (n) => notes.push(n), windows: () => [{ id: 3, app: 'browser', title: 'niri', workspace: 0, focused: true }], workspaces: () => ({ current: 0, count: 3 }) });
  assert.equal(s.aliases.ll, 'ls -l');
  assert.equal(s.env.EDITOR, 'nvim');
  assert.equal((await run(s, 'false && echo no || echo yes')).out, 'yes\n');
  await run(s, 'open Pictures/sea.jpg; notify-send "built" "it works"');
  assert.deepEqual(opened, ['Pictures/sea.jpg']);
  assert.deepEqual(notes[0], { title: 'built', body: 'it works', app: 'notify-send' });
  assert.match((await run(s, 'niri msg focused-window')).out, /Window ID 3: \(focused\)\n  Title: "niri"\n  App ID: "zen"/);
});

test('completion: commands, paths, and the common prefix', async () => {
  const s = await sh();
  assert.deepEqual(complete(s, 'ech').matches.map((m) => m.text), ['echo']);
  const docs = complete(s, 'cat Do');
  assert.deepEqual(docs.matches.map((m) => m.text), ['Documents/']);
  const two = complete(s, 'cat Documents/');
  assert.deepEqual(two.matches.map((m) => m.display), ['notes.md', 'todo.txt']);
  assert.equal(two.common, 'Documents/');
  assert.deepEqual(complete(s, 'cd D').matches.map((m) => m.text), ['Development/', 'Documents/']);
  assert.equal(complete(s, 'cd D').common, 'D');
});

test('ansi colour becomes spans, carried across chunks', () => {
  const a = new AnsiHtml();
  assert.equal(a.toHtml('\x1b[1;34mdir'), '<span class="f4 bd">dir</span>');
  assert.equal(a.toHtml(' still\x1b[0m <x>'), '<span class="f4 bd"> still</span> &lt;x&gt;');
});
