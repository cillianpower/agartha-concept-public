// the browser's internal web (src/lib/web): the markdown renderer, addresses, search, the code host and file:// views,
// and a crawl that follows every internal link from the start page and checks nothing leads nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vfs } from '../src/lib/vfs.js';
import { markdown, textOf } from '../src/lib/web/markdown.js';
import { load, parseInput, search, PINS, HOME_URL } from '../src/lib/web/web.js';

const DEV = '/home/user/Development/agartha-concept';
const real = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const seed = () => Vfs.fromFiles({
  '/home/user/Documents/notes.md': '# notes\n\n- try the overview with four fingers up\n',
  '/home/user/Documents/todo.txt': 'read the niri wiki on gestures\n',
  '/home/user/Pictures/Wallpapers/sea.jpg': { url: '/sea.jpg', size: 1000 },
  [`${DEV}/README.md`]: '# agartha concept\n\nsee [the handover](HANDOVER.md) and [porting](docs/porting.md).\n',
  [`${DEV}/HANDOVER.md`]: real('HANDOVER.md'),
  [`${DEV}/AGENTS.md`]: real('AGENTS.md'),
  [`${DEV}/docs/porting.md`]: real('docs/porting.md'),
  [`${DEV}/docs/mac-window.md`]: real('docs/mac-window.md'),
  [`${DEV}/docs/history.md`]: real('docs/history.md'),
  [`${DEV}/docs/sizes.md`]: real('docs/sizes.md'),
  [`${DEV}/src/lib/spring.js`]: real('src/lib/spring.js'),
});

test('markdown: headings, lists, code, tables, links through the rewriter, raw html escaped', () => {
  const html = markdown('# Title\n\n- a\n  - b\n\n```js\nlet x = 1 < 2;\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n[go](x.md) <script>', { link: (h) => `/r/${h}` });
  assert.match(html, /<h1 id="title">Title<\/h1>/);
  assert.match(html, /<ul><li>a<ul><li>b<\/li><\/ul><\/li><\/ul>/);
  assert.match(html, /<pre[^>]*><code[^>]*>let x = 1 &lt; 2;<\/code><\/pre>/);
  assert.match(html, /<table>/);
  assert.match(html, /<a href="\/r\/x.md">go<\/a>/);
  assert.doesNotMatch(html, /<script>/);
  assert.equal(textOf('<p>a &amp; <b>b</b></p>').trim(), 'a & b');
});

test('the address bar: urls, hosts, paths and searches', () => {
  assert.equal(parseInput(''), HOME_URL);
  assert.equal(parseInput('news.local'), 'https://news.local');
  assert.equal(parseInput('https://en.wikipedia.org/wiki/GTK'), 'https://en.wikipedia.org/wiki/GTK');
  assert.equal(parseInput('~/Documents'), 'file:///home/user/Documents');
  assert.equal(parseInput('file:/etc'), 'file:///etc');
  assert.equal(parseInput('scrollable tiling'), 'https://search.local/?q=scrollable%20tiling');
  assert.equal(parseInput('about:blank'), 'about:blank');
});

test('search finds pages and home-folder files, pages first', () => {
  const vfs = seed();
  const hits = search('niri', { vfs });
  assert.ok(hits.length > 5);
  assert.equal(hits[0].url, 'https://encyclopedia.local/wiki/Niri');
  assert.ok(hits.some((h) => h.url === 'file:///home/user/Documents/todo.txt'));
  assert.ok(search('key bindings').some((h) => h.url === 'https://niri-docs.local/key-bindings'));
  assert.deepEqual(search('zzqxnotaword', { vfs }), []);
  assert.match(load('https://search.local/?q=wayland', { vfs }).html, /<b>wayland<\/b>|<b>Wayland<\/b>/i);
});

test('the code host renders the repo from the filesystem, markdown as html', () => {
  const vfs = seed();
  const root = load('https://code.local/user/agartha-concept', { vfs });
  assert.match(root.html, /HANDOVER\.md/);
  assert.match(root.html, /class="ch-readme"/);
  assert.match(root.html, /href="https:\/\/code\.local\/user\/agartha-concept\/blob\/HANDOVER\.md"/);
  const md = load('https://code.local/user/agartha-concept/blob/AGENTS.md', { vfs });
  assert.match(md.html, /<h1[^>]*>agartha concept/);
  const code = load('https://code.local/user/agartha-concept/blob/src/lib/spring.js', { vfs });
  assert.match(code.html, /class="ch-code"/);
  assert.equal(load('https://code.local/user/agartha-concept/blob/nope.md', { vfs }).site, 'error');
});

test('file:// shows directories, text, markdown and pictures', () => {
  const vfs = seed();
  assert.match(load('file:///home/user', { vfs }).html, /Documents\//);
  assert.equal(load('file:///home/user/Documents/todo.txt', { vfs }).site, 'file-text');
  assert.equal(load('file:///home/user/Documents/notes.md', { vfs }).site, 'file-md');
  assert.equal(load('file:///home/user/Pictures/Wallpapers/sea.jpg', { vfs }).site, 'image');
  assert.equal(load('file:///nowhere', { vfs }).site, 'error');
});

test('wikipedia addresses are marked live, unknown hosts get the offline page', () => {
  const p = load('https://en.wikipedia.org/wiki/Niri_(Wayland_compositor)');
  assert.equal(p.live, 'wikipedia');
  assert.equal(p.wiki, 'Niri_(Wayland_compositor)');
  assert.equal(load('https://example.com/').title, 'site not found');
});

test('every internal link from the start page resolves', () => {
  const vfs = seed();
  const seen = new Set();
  const queue = [HOME_URL, ...PINS.map((p) => p.url), 'https://encyclopedia.local/'];
  const broken = [];
  while (queue.length) {
    const url = queue.shift().split('#')[0];
    if (seen.has(url)) continue;
    seen.add(url);
    const page = load(url, { vfs });
    if (page.live) continue;
    if (page.site === 'error') { broken.push(url); continue; }
    for (const [, href] of page.html.matchAll(/href="([^"]+)"/g)) {
      const next = new URL(href.replace(/&amp;/g, '&'), url.startsWith('about:') ? 'https://search.local/' : url).href;
      if (/^https:\/\/en\.wikipedia\.org\//.test(next)) continue;
      if (/\.local\/|^file:|^about:/.test(next) && !seen.has(next.split('#')[0])) queue.push(next);
    }
  }
  assert.deepEqual(broken, []);
  assert.ok(seen.size > 30, `crawled ${seen.size} pages`);
});
