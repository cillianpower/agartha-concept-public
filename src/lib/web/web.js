// the browser's internal web: every url the browser can show, rendered to html. pure: strings in, html out, the
// filesystem passed in (src/lib/vfs.js). no network; the one live source (wikipedia) is fetched by the browser itself
// (src/lib/web/wikipedia.js) and only marked here.
//
//   load(url, { vfs })  → { url, title, site, html } | { url, live: 'wikipedia', title, wiki }
//   parseInput(text)    → the url a typed address or search means
//   search(q, { vfs })  → [{ url, title, snippet }]
//
// the sites (all .local, so nothing here imitates a real site's address):
//   about:newtab · search.local · encyclopedia.local · code.local · niri-docs.local · news.local · docs.local · file://
import { markdown, escapeHtml, textOf } from './markdown.js';
import { ARTICLES, article, articleTitle } from './encyclopedia.js';
import { NIRI_DOCS, NEWS, GTK_CSS_GUIDE } from './pages.js';

export const HOME_URL = 'about:newtab';
export const REPO = { owner: 'user', name: 'agartha-concept', path: '/home/user/Development/agartha-concept' };
// where the repo is in this home folder: the mock home's, or the mac's own (the same place under the real home)
export const repoPath = (vfs) => `${vfs?.home ?? '/home/user'}/Development/${REPO.name}`;

// the pinned sites (the sidebar's tiles and the new tab page)
export const PINS = [
  { url: 'https://search.local/', name: 'search', letter: 's' },
  { url: 'https://encyclopedia.local/', name: 'encyclopedia', letter: 'e' },
  { url: `https://code.local/${REPO.owner}/${REPO.name}`, name: 'code', letter: 'c' },
  { url: 'https://niri-docs.local/', name: 'niri docs', letter: 'n' },
  { url: 'https://news.local/', name: 'news', letter: 'p' },
  { url: 'https://docs.local/gtk-css', name: 'gtk css', letter: 'g' },
];

// ---- addresses ----
export function parseInput(text) {
  const t = text.trim();
  if (!t) return HOME_URL;
  if (/^(about|file):/i.test(t)) return t.replace(/^file:\/*/i, 'file:///');
  if (/^https?:\/\//i.test(t)) return t;
  if (t.startsWith('/') || t.startsWith('~/')) return `file://${t.startsWith('~') ? '/home/user' + t.slice(1) : t}`;
  // a host: no spaces, a dot (or localhost), optionally a path
  if (!/\s/.test(t) && (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(t) || /^localhost(:\d+)?(\/|$)/.test(t))) return `https://${t}`;
  return `https://search.local/?q=${encodeURIComponent(t)}`;
}
// what the url bar shows while it isn't being edited
export const displayUrl = (url) => url.replace(/^https:\/\//, '').replace(/\/$/, '');

function parse(url) {
  try { return new URL(url); } catch { return null; }
}

// ---- the pages ----
export function load(url, { vfs } = {}) {
  const u = parse(url);
  if (!u) return errorPage(url, 'that address isn\'t valid');
  if (u.protocol === 'about:') {
    if (u.pathname === 'newtab' || u.pathname === 'home') return newTab();
    if (u.pathname === 'blank') return { url, title: 'new tab', site: 'blank', html: '' };
    return errorPage(url, 'there is no such about: page');
  }
  if (u.protocol === 'file:') return fileView(decodeURIComponent(u.pathname), url, vfs);
  if (u.hostname === 'en.wikipedia.org' && u.pathname.startsWith('/wiki/')) {
    const wiki = decodeURIComponent(u.pathname.slice(6));
    return { url, live: 'wikipedia', wiki, title: `${wiki.replace(/_/g, ' ')} — wikipedia` };
  }
  const site = SITES[u.hostname];
  if (!site) return offline(url, u.hostname);
  return site(u, url, vfs) ?? notFound(url, u);
}

const SITES = {
  'search.local': (u, url, vfs) => {
    const q = u.searchParams.get('q');
    if (!q) return { url, title: 'search', site: 'search', html: searchHome() };
    return { url, title: `${q} — search`, site: 'search', html: searchResults(q, search(q, { vfs })) };
  },
  'encyclopedia.local': (u, url) => {
    if (u.pathname === '/' || u.pathname === '') return { url, title: 'encyclopedia', site: 'encyclopedia', html: encyclopediaHome() };
    if (!u.pathname.startsWith('/wiki/')) return null;
    const a = article(u.pathname.slice(6));
    if (!a) return { url, title: 'no such article — encyclopedia', site: 'encyclopedia', html: encyclopediaMissing(decodeURIComponent(u.pathname.slice(6))) };
    return { url, title: `${articleTitle(a.key)} — encyclopedia`, site: 'encyclopedia', html: encyclopediaArticle(a) };
  },
  'niri-docs.local': (u, url) => {
    const page = NIRI_DOCS[u.pathname.replace(/\/$/, '') || '/'];
    if (!page) return null;
    return { url, title: page.title, site: 'niri-docs', html: niriDocs(u.pathname, page) };
  },
  'news.local': (u, url) => {
    if (u.pathname === '/' || u.pathname === '') return { url, title: 'the patch notes', site: 'news', html: newsHome() };
    const story = NEWS.find((n) => u.pathname === `/${n.slug}`);
    if (!story) return null;
    return { url, title: `${story.title} — the patch notes`, site: 'news', html: newsStory(story) };
  },
  'docs.local': (u, url) => {
    if (u.pathname === '/' || u.pathname === '') return { url, title: 'docs', site: 'docs', html: docsHome() };
    if (u.pathname !== '/gtk-css') return null;
    return { url, title: GTK_CSS_GUIDE.title, site: 'docs', html: docsPage(GTK_CSS_GUIDE) };
  },
  'code.local': (u, url, vfs) => codeHost(u, url, vfs),
};

// ---- about:newtab ----
function newTab() {
  return {
    url: HOME_URL, title: 'new tab', site: 'newtab',
    html: `<div class="nt">
  <form class="nt-search" data-search-form action="https://search.local/"><input name="q" placeholder="search, or type an address" autocomplete="off" data-takes-keys></form>
  <div class="nt-pins">${PINS.map((p) => `<a href="${p.url}"><i>${p.letter}</i><span>${p.name}</span></a>`).join('')}</div>
</div>`,
  };
}

// ---- search.local ----
const searchForm = (q = '') => `<form class="se-form" data-search-form action="https://search.local/"><input name="q" value="${escapeHtml(q)}" placeholder="search the web" autocomplete="off" data-takes-keys><button>search</button></form>`;
function searchHome() {
  return `<div class="se-home"><h1>search</h1>${searchForm()}<p class="se-note">searches every page of this browser's web, and the files in your home folder.</p></div>`;
}
function searchResults(q, hits) {
  return `<div class="se"><div class="se-top"><a class="se-logo" href="https://search.local/">search</a>${searchForm(q)}</div>
<p class="se-count">${hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : 'nothing found'} for “${escapeHtml(q)}”</p>
${hits.map((h) => `<div class="se-hit"><div class="se-url">${escapeHtml(displayUrl(h.url))}</div><a href="${escapeHtml(h.url)}">${escapeHtml(h.title)}</a><p>${h.snippet}</p></div>`).join('')}
${hits.length ? '' : `<p>try a shorter search, or one of: ${['niri', 'wayland', 'libadwaita', 'notch', 'key bindings'].map((s) => `<a href="https://search.local/?q=${encodeURIComponent(s)}">${s}</a>`).join(', ')}.</p>`}
<p class="se-live">or look it up <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(q.trim().replace(/\s+/g, '_'))}">live on wikipedia</a>.</p></div>`;
}

// every internal page as { url, title, text }, for the index
export function staticPages() {
  const out = [];
  const add = (url) => {
    const p = load(url);
    if (p.html) out.push({ url, title: p.title, text: textOf(p.html) });
  };
  for (const key of Object.keys(ARTICLES)) add(`https://encyclopedia.local/wiki/${key}`);
  for (const path of Object.keys(NIRI_DOCS)) add(`https://niri-docs.local${path}`);
  for (const n of NEWS) add(`https://news.local/${n.slug}`);
  add('https://docs.local/gtk-css');
  add('https://encyclopedia.local/');
  add('https://news.local/');
  return out;
}
let INDEX = null;

export function search(q, { vfs } = {}) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  INDEX ??= staticPages();
  const docs = [...INDEX];
  // the home folder's files: names always, text content when it's small enough to read
  if (vfs) {
    try {
      for (const e of vfs.walk(vfs.home)) {
        let text = e.name;
        if (e.type === 'file' && !e.url && e.size < 200_000) { try { text += ' ' + vfs.read(e.path); } catch {} }
        docs.push({ url: `file://${e.path}`, title: vfs.pretty(e.path), text, file: true });
      }
    } catch {}
  }
  const scored = [];
  for (const d of docs) {
    const title = d.title.toLowerCase();
    const text = d.text.toLowerCase();
    let score = 0;
    let all = true;
    for (const t of terms) {
      const inTitle = title.includes(t);
      const count = text.split(t).length - 1;
      if (!inTitle && !count) { all = false; break; }
      score += (inTitle ? 10 : 0) + Math.min(count, 20);
    }
    if (!all) continue;
    // the page whose name is the search itself comes first (the article on niri, before every page that mentions it)
    if (title.split(/ — | · /)[0].trim() === terms.join(' ')) score += 100;
    if (d.file) score *= 0.5; // pages before files
    scored.push({ d, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 30).map(({ d }) => ({ url: d.url, title: d.title, snippet: snippet(d.text, terms) }));
}
function snippet(text, terms) {
  const lower = text.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => { const i = lower.indexOf(t); return i < 0 ? Infinity : i; })));
  const start = Math.max(0, (Number.isFinite(at) ? at : 0) - 60);
  let s = (start ? '…' : '') + text.slice(start, start + 200) + (text.length > start + 200 ? '…' : '');
  s = escapeHtml(s);
  for (const t of terms) s = s.replace(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<b>$1</b>');
  return s;
}

// ---- encyclopedia.local ----
const encLink = (h) => (h.startsWith('/') ? `https://encyclopedia.local${h}` : h);
const encHeader = `<header class="enc-head"><a href="https://encyclopedia.local/">encyclopedia</a><form data-search-form action="https://search.local/"><input name="q" placeholder="search" data-takes-keys></form></header>`;
function encyclopediaHome() {
  const list = Object.keys(ARTICLES).sort((a, b) => articleTitle(a).localeCompare(articleTitle(b)));
  return `<div class="enc">${encHeader}<h1>encyclopedia</h1><p>articles on the software and hardware this desktop is built from. ${list.length} articles, written for the mockup; each links its live counterpart on wikipedia.</p>
<ul class="enc-list">${list.map((k) => `<li><a href="https://encyclopedia.local/wiki/${k}">${articleTitle(k)}</a> — ${escapeHtml(ARTICLES[k].summary)}</li>`).join('')}</ul></div>`;
}
function encyclopediaArticle(a) {
  const info = a.info?.length ? `<table class="enc-info"><caption>${articleTitle(a.key)}</caption>${a.info.map(([k, v]) => `<tr><th>${k}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</table>` : '';
  return `<div class="enc">${encHeader}<article><h1>${articleTitle(a.key)}</h1><p class="enc-from">from the encyclopedia · <a href="https://en.wikipedia.org/wiki/${a.wiki}">read the live article on wikipedia</a></p>
${info}${markdown(a.body, { link: encLink })}</article></div>`;
}
function encyclopediaMissing(title) {
  return `<div class="enc">${encHeader}<h1>${escapeHtml(title.replace(/_/g, ' '))}</h1><p>the encyclopedia has no article with this title. <a href="https://search.local/?q=${encodeURIComponent(title.replace(/_/g, ' '))}">search for it</a>, or read <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(title)}">the live article on wikipedia</a>.</p></div>`;
}

// ---- niri-docs.local ----
function niriDocs(path, page) {
  const nav = Object.entries(NIRI_DOCS).map(([p, pg]) => `<a href="https://niri-docs.local${p}" ${p === (path.replace(/\/$/, '') || '/') ? 'data-on' : ''}>${escapeHtml(pg.title.replace(' · niri docs', ''))}</a>`).join('');
  return `<div class="nd"><nav class="nd-nav"><b>niri</b>${nav}</nav><main class="nd-main">${markdown(page.body, { link: (h) => (h.startsWith('/') ? `https://niri-docs.local${h}` : h) })}</main></div>`;
}

// ---- news.local ----
const newsHead = `<header class="nw-head"><a href="https://news.local/">the patch notes</a><span>open source, desktops and the people who build them</span></header>`;
const newsFoot = '<footer class="nw-foot">a stand-in news site: the articles are written for the mockup.</footer>';
function newsHome() {
  const [lead, ...rest] = NEWS;
  return `<div class="nw">${newsHead}<a class="nw-lead" href="https://news.local/${lead.slug}"><h1>${lead.title}</h1><p>${lead.standfirst}</p><time>${lead.date}</time></a>
<div class="nw-grid">${rest.map((n) => `<a href="https://news.local/${n.slug}"><h2>${n.title}</h2><p>${n.standfirst}</p><time>${n.date}</time></a>`).join('')}</div>${newsFoot}</div>`;
}
function newsStory(n) {
  return `<div class="nw">${newsHead}<article class="nw-story"><time>${n.date}</time><h1>${n.title}</h1><p class="nw-stand">${n.standfirst}</p>${markdown(n.body)}</article>
<div class="nw-more"><h3>more</h3>${NEWS.filter((x) => x !== n).map((x) => `<a href="https://news.local/${x.slug}">${x.title}</a>`).join('')}</div>${newsFoot}</div>`;
}

// ---- docs.local ----
function docsHome() {
  return `<div class="dc"><main class="dc-main"><h1>docs</h1><ul><li><a href="https://docs.local/gtk-css">${GTK_CSS_GUIDE.title}</a></li></ul></main></div>`;
}
function docsPage(page) {
  return `<div class="dc"><main class="dc-main">${markdown(page.body)}</main></div>`;
}

// ---- code.local: the agartha-concept repo, from the filesystem ----
function codeHost(u, url, vfs) {
  const repo = repoPath(vfs);
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length) return { url, title: 'code', site: 'code', html: `<div class="ch"><div class="ch-main"><h1>code</h1><p><a href="https://code.local/${REPO.owner}/${REPO.name}">${REPO.owner} / ${REPO.name}</a></p></div></div>` };
  if (parts[0] !== REPO.owner) return null;
  if (parts.length === 1) return { url, title: `${REPO.owner} · code`, site: 'code', html: `<div class="ch"><header class="ch-head"><a href="https://code.local/">code</a><span>/</span><b>${REPO.owner}</b></header><div class="ch-main"><h2>repositories</h2><table class="ch-files"><tr><td><a href="https://code.local/${REPO.owner}/${REPO.name}">${REPO.name}</a></td><td>private</td><td>web mockups of agartha's ui</td></tr></table></div></div>` };
  if (parts[1] !== REPO.name) return null;
  if (!vfs || !vfs.exists(repo)) return { url, title: 'repository not found', site: 'code', html: '<div class="ch"><div class="ch-main"><h1>repository not found</h1><p>the repo lives in ~/Development/agartha-concept, which isn\'t there.</p></div></div>' };
  const [, , kind = 'tree', ...rest] = parts;
  const rel = rest.join('/');
  const abs = rel ? `${repo}/${rel}` : repo;
  if (!vfs.exists(abs)) return null;
  const st = vfs.stat(abs);
  const base = `https://code.local/${REPO.owner}/${REPO.name}`;
  const crumbs = [`<a href="${base}">${REPO.name}</a>`, ...rest.map((p, i) => (i === rest.length - 1 ? `<b>${escapeHtml(p)}</b>` : `<a href="${base}/tree/${rest.slice(0, i + 1).map(encodeURIComponent).join('/')}">${escapeHtml(p)}</a>`))].join(' / ');
  const head = `<header class="ch-head"><a href="https://code.local/">code</a><span>/</span><a href="https://code.local/${REPO.owner}">${REPO.owner}</a><span>/</span><a href="${base}"><b>${REPO.name}</b></a><em>private</em></header>`;
  const linkFrom = (dir) => (h) => {
    if (/^[a-z]+:/i.test(h) || h.startsWith('#')) return h;
    const target = vfs.normalize(h.split('#')[0], dir);
    if (!target.startsWith(repo)) return `file://${target}`;
    const r = target.slice(repo.length + 1);
    return vfs.exists(target) && vfs.stat(target).type === 'dir' ? `${base}/tree/${r}` : `${base}/blob/${r}`;
  };
  if (st.type === 'dir' && kind !== 'blob') {
    const entries = vfs.list(abs);
    const readme = ['README.md', 'AGENTS.md', 'readme.md'].map((n) => `${abs}/${n}`).find((p) => vfs.exists(p));
    const rows = entries.map((e) => `<tr><td><span class="ch-ico">${e.type === 'dir' ? '▸' : '·'}</span><a href="${base}/${e.type === 'dir' ? 'tree' : 'blob'}/${(rel ? rel + '/' : '') + encodeURIComponent(e.name)}">${escapeHtml(e.name)}</a></td><td>${e.type === 'dir' ? `${e.size} items` : sizeText(e.size)}</td><td>${ago(e.mtime)}</td></tr>`).join('');
    return {
      url, title: `${rel || REPO.name} · ${REPO.owner}/${REPO.name}`, site: 'code',
      html: `<div class="ch">${head}<div class="ch-main"><div class="ch-bar"><span class="ch-branch">main</span><span class="ch-crumbs">${crumbs}</span></div>
<table class="ch-files">${rel ? `<tr><td><a href="${base}/tree/${rest.slice(0, -1).join('/')}">..</a></td><td></td><td></td></tr>` : ''}${rows}</table>
${readme ? `<section class="ch-readme"><h4>${escapeHtml(readme.split('/').pop())}</h4><div class="md">${markdown(vfs.read(readme), { link: linkFrom(abs) })}</div></section>` : ''}</div></div>`,
    };
  }
  if (st.type === 'dir') return null;
  const text = st.url ? null : vfs.read(abs);
  const isMd = /\.md$/i.test(abs) && !u.searchParams.has('plain');
  const lines = text?.split('\n') ?? [];
  const body = st.url
    ? `<div class="ch-img"><img src="${escapeHtml(st.url)}" alt=""></div>`
    : isMd
      ? `<div class="md ch-md">${markdown(text, { link: linkFrom(vfs.normalize('..', abs)) })}</div>`
      : `<pre class="ch-code">${lines.map((l, i) => `<span class="ln">${i + 1}</span>${escapeHtml(l) || ' '}`).join('\n')}</pre>`;
  return {
    url, title: `${rest.at(-1)} · ${REPO.owner}/${REPO.name}`, site: 'code',
    html: `<div class="ch">${head}<div class="ch-main"><div class="ch-bar"><span class="ch-branch">main</span><span class="ch-crumbs">${crumbs}</span></div>
<div class="ch-file"><div class="ch-file-head"><span>${text != null ? `${lines.length} lines · ` : ''}${sizeText(st.size)}</span>${/\.md$/i.test(abs) ? `<span><a href="${base}/blob/${rel}" ${isMd ? 'data-on' : ''}>preview</a> <a href="${base}/blob/${rel}?plain=1" ${isMd ? '' : 'data-on'}>code</a></span>` : ''}</div>${body}</div></div></div>`,
  };
}

// ---- file:// ----
function fileView(path, url, vfs) {
  if (!vfs) return errorPage(url, 'no filesystem');
  const abs = vfs.normalize(path || '/', '/');
  if (!vfs.exists(abs)) return errorPage(url, `${abs} doesn't exist`, 'file not found');
  const st = vfs.stat(abs);
  if (st.type === 'dir') {
    const up = abs === '/' ? '' : `<tr><td><a href="file://${vfs.normalize('..', abs)}">..</a></td><td></td><td></td></tr>`;
    const rows = vfs.list(abs, undefined, { hidden: true }).map((e) => `<tr><td><a href="file://${e.path}">${escapeHtml(e.name)}${e.type === 'dir' ? '/' : ''}</a></td><td>${e.type === 'dir' ? '' : sizeText(e.size)}</td><td>${new Date(e.mtime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>`).join('');
    return { url: `file://${abs}`, title: `index of ${abs}`, site: 'file', html: `<div class="fv"><h1>index of ${escapeHtml(abs)}</h1><table>${up}${rows}</table></div>` };
  }
  if (st.url) return { url: `file://${abs}`, title: st.name, site: 'image', html: `<div class="fv-img"><img src="${escapeHtml(st.url)}" alt="${escapeHtml(st.name)}"></div>` };
  const text = vfs.read(abs);
  if (st.size > 0 && text === '') return { url: `file://${abs}`, title: st.name, site: 'file', html: `<div class="fv"><h1>${escapeHtml(st.name)}</h1><p>this file (${sizeText(st.size)}) can't be shown here.</p></div>` };
  if (/\.md$/i.test(abs)) return { url: `file://${abs}`, title: st.name, site: 'file-md', html: `<div class="fv md">${markdown(text, { link: (h) => (/^[a-z]+:/i.test(h) || h.startsWith('#') ? h : `file://${vfs.normalize(h, vfs.normalize('..', abs))}`) })}</div>` };
  return { url: `file://${abs}`, title: st.name, site: 'file-text', html: `<pre class="fv-text">${escapeHtml(text)}</pre>` };
}

// ---- errors ----
function offline(url, host) {
  return {
    url, title: 'site not found', site: 'error',
    html: `<div class="err"><h1>hmm. we can't find that site.</h1><p>this browser's web is internal: it doesn't reach <b>${escapeHtml(host)}</b>. the sites it has:</p>
<ul>${PINS.map((p) => `<li><a href="${p.url}">${escapeHtml(displayUrl(p.url))}</a> — ${p.name}</li>`).join('')}<li><a href="https://en.wikipedia.org/wiki/Niri_(Wayland_compositor)">en.wikipedia.org/wiki/…</a> — live from wikipedia</li></ul>
<p><a href="https://search.local/?q=${encodeURIComponent(host)}">search for “${escapeHtml(host)}”</a></p></div>`,
  };
}
function notFound(url, u) {
  return { url, title: 'page not found', site: 'error', html: `<div class="err"><h1>404</h1><p>${escapeHtml(u.hostname)} has no page at <code>${escapeHtml(u.pathname)}</code>.</p><p><a href="https://${u.hostname}/">go to ${escapeHtml(u.hostname)}</a></p></div>` };
}
export function errorPage(url, message, title = 'problem loading page') {
  return { url, title, site: 'error', html: `<div class="err"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></div>` };
}

export function sizeText(bytes) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1e6) return `${(bytes / 1e3).toFixed(1)} kB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} minutes ago`;
  if (s < 129600) return `${Math.round(s / 3600)} hours ago`;
  return `${Math.round(s / 86400)} days ago`;
}
