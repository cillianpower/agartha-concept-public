// zen, as the desktop runs it (dotfiles/hosts/desktop/zen-config): the chrome is transparent (userChrome.css drops
// zen's tint, so only niri's blur shows), a vertical sidebar holds the address, the pinned sites and the tabs, and the
// page is an opaque card inset by zen's separation (8) with zen's corner (8, approximate).
//
// the web it browses is internal (src/lib/web/web.js): a start page, a search engine over every page and the home
// folder, an encyclopedia, the repo on a code host (from the shared filesystem), niri's docs, a news site, a long
// docs page, and file:// views. one live source: an en.wikipedia.org/wiki/… address is fetched from wikipedia when
// it's navigated to, and labelled as live.
//
// real web (2026-12-09, round 1): on the mac's own page, with the local bridge, any other http(s) address loads the
// real site in a frame through the bridge's proxy (bridge/web.mjs says why a proxy and not the host's webview, and
// what it costs: no logging in, some sites break). the frame tells the browser where it is and hands back the keys
// and swipes that are the desktop's and the browser's. the internal sites stay as the fallback, and are all there is
// without the bridge.
//
// keys (option is the desktop's mod in a browser, so none here use it): ctrl+t new tab, ctrl+w close tab, ctrl+tab
// and ctrl+page down / up switch tabs, ctrl+1…9 pick one, ctrl+l the address, ctrl+[ and ctrl+] back and forward,
// ctrl+r reload, ctrl+f find in page. ctrl/middle-click opens a link in a new tab; the mouse's back and forward
// buttons work. chrome itself takes ctrl+tab in a browser window, so ctrl+page down is the dependable one there.
import './browser.css';
import { load, parseInput, displayUrl, HOME_URL, PINS, repoPath } from '../../../src/lib/web/web.js';
import { fetchWikipedia, livePage } from '../../../src/lib/web/wikipedia.js';
import { escapeHtml } from '../../../src/lib/web/markdown.js';

const ICON = { live: '•', search: 's', encyclopedia: 'e', code: 'c', 'niri-docs': 'n', news: 'p', docs: 'g', wikipedia: 'w', file: 'f', 'file-md': 'f', 'file-text': 'f', image: 'f', newtab: '+', blank: '+', error: '!' };
const START = ['https://encyclopedia.local/wiki/Niri', 'https://code.local/user/agartha-concept', 'https://news.local/'];

const svg = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const GLYPH = {
  back: svg('M10 3.5L5.5 8l4.5 4.5'),
  forward: svg('M6 3.5l4.5 4.5L6 12.5'),
  reload: svg('M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3v2.5H10'),
  close: svg('M4.5 4.5l7 7M11.5 4.5l-7 7'),
  plus: svg('M8 3.5v9M3.5 8h9'),
  up: svg('M3.5 10l4.5-4.5 4.5 4.5'),
  down: svg('M3.5 6l4.5 4.5 4.5-4.5'),
};

export default {
  id: 'browser',
  label: 'Zen Browser',
  about: 'browse the web',
  keywords: ['zen', 'web', 'firefox', 'internet'],
  opens: ['html', 'htm'],
  toolkit: 'web',
  create(ctx) {
    return new Browser(ctx);
  },
};

let nextTab = 1;

class Browser {
  constructor({ el, args, vfs, win, desktop }) {
    this.vfs = vfs;
    this.win = win;
    this.desktop = desktop;
    this.bridge = desktop.bridge ?? null;
    el.innerHTML = `<div class="zb">
  <aside class="zb-side">
    <div class="zb-nav">
      <button data-act="back" title="back (ctrl+[)">${GLYPH.back}</button>
      <button data-act="forward" title="forward (ctrl+])">${GLYPH.forward}</button>
      <button data-act="reload" title="reload (ctrl+r)">${GLYPH.reload}</button>
    </div>
    <form class="zb-urlform"><input class="zb-url" spellcheck="false" autocomplete="off" data-takes-keys aria-label="address"></form>
    <div class="zb-live" hidden title="the real site, fetched by the bridge on this mac and shown in a frame. cookies are dropped, so nothing can be logged into, and some sites break.">live · through the local proxy</div>
    <div class="zb-pins">${PINS.map((p) => `<button data-pin="${p.url}" title="${p.name}"><i>${p.letter}</i></button>`).join('')}</div>
    <div class="zb-tabs" role="tablist"></div>
    <button class="zb-newtab" data-act="newtab">${GLYPH.plus}<span>new tab</span></button>
  </aside>
  <section class="zb-card" data-content="media">
    <div class="zb-find" hidden>
      <input data-takes-keys placeholder="find in page" aria-label="find in page"><span class="zb-find-count"></span>
      <button data-act="findPrev" title="previous">${GLYPH.up}</button><button data-act="findNext" title="next">${GLYPH.down}</button><button data-act="findClose" title="close">${GLYPH.close}</button>
    </div>
    <div class="zb-pages" data-opaque></div>
    <div class="zb-status" hidden></div>
  </section>
</div>`;
    this.root = el.firstElementChild;
    this.url = this.root.querySelector('.zb-url');
    this.tabsEl = this.root.querySelector('.zb-tabs');
    this.pagesEl = this.root.querySelector('.zb-pages');
    this.status = this.root.querySelector('.zb-status');
    this.findBar = this.root.querySelector('.zb-find');
    this.findInput = this.findBar.querySelector('input');
    this.liveEl = this.root.querySelector('.zb-live');
    this.tabs = [];
    this.active = null;
    this.bind();

    const first = args.url ?? (args.path ? `file://${args.path}` : null);
    if (first) this.openTab(this.parse(first));
    else {
      for (const u of START) this.openTab(u, { background: true });
      this.select(this.tabs[0]);
    }
    // file:// and the code host show the shared filesystem: follow other apps' changes
    let timer = 0;
    this.off = vfs.on(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const t of this.tabs) if (/^(file:|https:\/\/code\.local)/.test(t.entry.url) && !t.loading) this.render(t, { keepScroll: true });
      }, 150);
    });
  }

  // ---- tabs ----
  openTab(url = HOME_URL, { background = false, after = null } = {}) {
    const page = document.createElement('div');
    page.className = 'zb-page';
    page.tabIndex = -1;
    page.dataset.takesKeys = '';
    page.hidden = true;
    this.pagesEl.append(page);
    const tab = { id: nextTab++, entries: [{ url, scroll: 0 }], index: 0, page, title: '', site: '', loading: false, get entry() { return this.entries[this.index]; } };
    const at = after ? this.tabs.indexOf(after) + 1 : this.tabs.length;
    this.tabs.splice(at, 0, tab);
    this.render(tab);
    if (!background || !this.active) this.select(tab);
    else this.drawTabs();
    return tab;
  }
  select(tab) {
    if (!tab) return;
    if (this.active && this.active !== tab) {
      this.active.entry.scroll = this.active.page.scrollTop;
      this.active.page.hidden = true;
    }
    this.active = tab;
    tab.page.hidden = false;
    tab.page.scrollTop = tab.entry.scroll;
    this.closeFind();
    this.sync();
  }
  closeTab(tab = this.active) {
    const i = this.tabs.indexOf(tab);
    if (i < 0) return;
    this.tabs.splice(i, 1);
    tab.abort?.abort();
    tab.page.remove();
    if (!this.tabs.length) { this.win.close(); return; }
    if (tab === this.active) { this.active = null; this.select(this.tabs[Math.min(i, this.tabs.length - 1)]); }
    else this.drawTabs();
  }
  cycle(delta) {
    const i = this.tabs.indexOf(this.active);
    this.select(this.tabs[(i + delta + this.tabs.length) % this.tabs.length]);
  }

  // ---- navigation ----
  navigate(url, tab = this.active) {
    if (!tab) return this.openTab(url);
    tab.entry.scroll = tab.page.scrollTop;
    const [base, hash] = url.split('#');
    // a link to a place on the same page scrolls there without a new load
    if (hash !== undefined && base === tab.entry.url.split('#')[0] && !tab.frame) {
      tab.entries.splice(tab.index + 1);
      tab.entries.push({ url, scroll: tab.page.scrollTop });
      tab.index++;
      this.scrollToHash(tab, hash);
      this.sync();
      this.focusPage();
      return;
    }
    tab.entries.splice(tab.index + 1);
    tab.entries.push({ url, scroll: 0 });
    tab.index++;
    this.render(tab);
    if (tab === this.active) { this.sync(); this.focusPage(); }
  }
  go(delta, tab = this.active) {
    const to = tab.index + delta;
    if (to < 0 || to >= tab.entries.length) return;
    const from = tab.entry.url.split('#')[0];
    tab.entry.scroll = tab.page.scrollTop;
    tab.index = to;
    // back and forth between places on one page only scrolls
    if (tab.entry.url.split('#')[0] === from && !tab.frame) tab.page.scrollTop = tab.entry.scroll;
    else this.render(tab, { keepScroll: true });
    this.sync();
  }

  // what a typed address means: with the bridge a search is a real one, and ~ is the mac's home
  parse(text) {
    const url = parseInput(text).replace(/^file:\/\/\/home\/user(?=\/|$)/, `file://${this.vfs.home}`);
    const q = this.bridge && url.match(/^https:\/\/search\.local\/\?q=(.*)$/);
    return q ? `https://html.duckduckgo.com/html/?q=${q[1]}` : url;
  }
  // is this address the real web (and is there a bridge to fetch it)?
  live(url) {
    if (!this.bridge) return false;
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) && !u.hostname.endsWith('.local'); } catch { return false; }
  }
  // the real site, in a frame on the bridge's proxy. sandboxed: it can't navigate the desktop away
  showLive(tab, url) {
    tab.loading = true;
    tab.title = displayUrl(url);
    tab.site = 'live';
    tab.page.dataset.site = 'live';
    tab.page.innerHTML = '';
    const f = document.createElement('iframe');
    f.className = 'zb-frame';
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    f.referrerPolicy = 'no-referrer';
    f.addEventListener('load', () => { tab.loading = false; this.drawTabs(); });
    tab.frame = f;
    tab.expect = true; // the first address the frame reports replaces this entry (a redirect), later ones follow it
    f.src = this.bridge.webUrl(url);
    tab.page.append(f);
    if (tab === this.active) this.sync(); else this.drawTabs();
  }
  // a proxied page speaking (the shim in bridge/web.mjs): where it is, and the input that isn't its own
  onFrame(e) {
    const d = e.data;
    if (!d?.agarthaWeb || !this.bridge?.webOrigin(e.origin)) return;
    const tab = this.tabs.find((t) => t.frame?.contentWindow === e.source);
    if (!tab) return;
    if (d.type === 'load' || d.type === 'title' || d.type === 'nav') {
      if (typeof d.url === 'string' && d.url !== tab.entry.url) {
        if (tab.expect) tab.entry.url = d.url;
        else { tab.entries.splice(tab.index + 1); tab.entries.push({ url: d.url, scroll: 0 }); tab.index++; }
      }
      tab.expect = false;
      tab.title = String(d.title || displayUrl(tab.entry.url)).slice(0, 200);
      if (tab === this.active) this.sync(); else this.drawTabs();
    } else if (d.type === 'newtab' && typeof d.url === 'string') {
      const url = this.bridge.realUrl(d.url) ?? d.url;
      if (/^https?:/.test(url)) this.openTab(url, { background: !!d.background, after: tab });
    } else if (d.type === 'pointerdown') {
      if (!this.win.isFocused()) this.desktop.focusWindow(this.win.id);
    } else if (d.type === 'keydown' || d.type === 'keyup') {
      document.body.dispatchEvent(new KeyboardEvent(d.type, { key: String(d.key), code: String(d.code), altKey: !!d.altKey, metaKey: !!d.metaKey, ctrlKey: !!d.ctrlKey, shiftKey: !!d.shiftKey, repeat: !!d.repeat, bubbles: true, cancelable: true }));
    } else if (d.type === 'wheel') {
      dispatchEvent(new WheelEvent('wheel', { deltaX: +d.deltaX || 0, deltaY: +d.deltaY || 0, cancelable: true }));
    }
  }

  render(tab, { keepScroll = false, fetched = false } = {}) {
    const url = tab.entry.url;
    const scroll = keepScroll ? tab.entry.scroll : 0;
    tab.abort?.abort();
    if (this.live(url)) return this.showLive(tab, url);
    tab.frame = null;
    // the real home folder is fetched as it is looked at: a file:// address or a page of the code host first
    if (this.vfs.real && !fetched && /^(file:|https:\/\/code\.local\/)/.test(url)) {
      let path = null;
      try {
        const u = new URL(url);
        path = u.protocol === 'file:' ? decodeURIComponent(u.pathname) : `${repoPath(this.vfs)}/${u.pathname.split('/').filter(Boolean).slice(3).map(decodeURIComponent).join('/')}`.replace(/\/$/, '');
      } catch {}
      if (path) { this.vfs.ensure(path).then(() => { if (tab.entry.url === url) this.render(tab, { keepScroll, fetched: true }); }); return; }
    }
    let page;
    try { page = load(url, { vfs: this.vfs }); } catch (err) { console.error(err); page = { url, title: 'problem loading page', site: 'error', html: `<div class="err"><h1>problem loading page</h1><p>${escapeHtml(err.message)}</p></div>` }; }
    if (page.live === 'wikipedia') {
      tab.loading = true;
      this.show(tab, { url, title: page.title, site: 'wikipedia', html: `<div class="wp"><p class="wp-live">live from wikipedia · loading…</p><h1>${escapeHtml(page.wiki.replace(/_/g, ' '))}</h1></div>` }, 0);
      const abort = new AbortController();
      tab.abort = abort;
      fetchWikipedia(page.wiki, { signal: abort.signal })
        .then((data) => { if (tab.entry.url === url) this.show(tab, livePage(url, data), scroll); })
        .catch((err) => {
          if (err.name === 'AbortError' || tab.entry.url !== url) return;
          this.show(tab, { url, title: 'couldn\'t reach wikipedia', site: 'error', html: `<div class="err"><h1>couldn't load the live page</h1><p>${escapeHtml(err.message || 'the request failed')}. the live pages need a network connection; the rest of this browser's web is internal.</p><p><a href="https://encyclopedia.local/wiki/${encodeURIComponent(page.wiki)}">try the encyclopedia instead</a></p></div>` }, 0);
        })
        .finally(() => { if (tab.abort === abort) { tab.loading = false; tab.abort = null; this.drawTabs(); } });
      return;
    }
    tab.loading = false;
    this.show(tab, page, scroll);
  }
  show(tab, page, scroll) {
    // a page may normalise its own address (file:// paths)
    if (page.url && page.url !== tab.entry.url && !tab.entry.url.includes('#')) tab.entry.url = page.url;
    tab.title = page.title;
    tab.site = page.site;
    tab.page.dataset.site = page.site;
    tab.page.innerHTML = page.html;
    // the start page says which web this is
    if (page.site === 'newtab') tab.page.querySelector('.nt')?.insertAdjacentHTML('beforeend', `<p class="nt-note">${this.bridge
      ? 'real sites load through the bridge’s local proxy, on this mac only: reading works; logging in doesn’t (cookies are dropped), and some sites break. the .local sites above are the fallback.'
      : 'this browser’s web is internal here: there is no bridge on this page (a capture, ?mock, or not the mac itself).'}</p>`);
    const hash = tab.entry.url.split('#')[1];
    requestAnimationFrame(() => {
      if (hash && !scroll) this.scrollToHash(tab, hash);
      else tab.page.scrollTop = scroll;
    });
    if (tab === this.active) this.sync();
    else this.drawTabs();
  }
  scrollToHash(tab, hash) {
    const target = hash && tab.page.querySelector(`#${CSS.escape(decodeURIComponent(hash))}`);
    if (target) tab.page.scrollTop += target.getBoundingClientRect().top - tab.page.getBoundingClientRect().top - 12;
  }

  // ---- drawing the chrome ----
  sync() {
    this.drawTabs();
    const tab = this.active;
    if (!tab) return;
    if (document.activeElement !== this.url) this.url.value = tab.entry.url === HOME_URL ? '' : displayUrl(tab.entry.url);
    this.url.placeholder = 'search, or type an address';
    this.root.querySelector('[data-act="back"]').disabled = tab.index === 0;
    this.root.querySelector('[data-act="forward"]').disabled = tab.index >= tab.entries.length - 1;
    this.liveEl.hidden = !tab.frame;
    this.win.setTitle(tab.title || 'new tab');
  }
  drawTabs() {
    this.tabsEl.innerHTML = this.tabs.map((t) => `<div class="zb-tab" role="tab" data-tab="${t.id}" ${t === this.active ? 'data-on aria-selected="true"' : ''} title="${escapeHtml(t.title)}">
  <i class="${t.loading ? 'zb-spin' : ''}">${ICON[t.site] ?? '·'}</i><span>${escapeHtml(t.title || 'new tab')}</span><button data-close="${t.id}" title="close tab (ctrl+w)">${GLYPH.close}</button></div>`).join('');
  }

  // ---- input ----
  bind() {
    const root = this.root;
    root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act) { e.preventDefault(); this.action(act); return; }
      const close = e.target.closest('[data-close]');
      if (close) { this.closeTab(this.tabs.find((t) => t.id === +close.dataset.close)); return; }
      const tab = e.target.closest('[data-tab]');
      if (tab) { this.select(this.tabs.find((t) => t.id === +tab.dataset.tab)); this.focusPage(); return; }
      const pin = e.target.closest('[data-pin]');
      if (pin) { (e.ctrlKey || e.metaKey) ? this.openTab(pin.dataset.pin, { background: true, after: this.active }) : this.navigate(pin.dataset.pin); return; }
      const a = e.target.closest('.zb-page a[href]');
      if (a) {
        e.preventDefault();
        const url = this.resolve(a.getAttribute('href'));
        if (!url) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey) this.openTab(url, { background: !e.shiftKey, after: this.active });
        else this.navigate(url);
      }
    });
    // middle-click: a new tab in the background (links) or close (tabs)
    root.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const a = e.target.closest('.zb-page a[href]');
      if (a) { e.preventDefault(); const url = this.resolve(a.getAttribute('href')); if (url) this.openTab(url, { background: true, after: this.active }); return; }
      const tab = e.target.closest('[data-tab]');
      if (tab) { e.preventDefault(); this.closeTab(this.tabs.find((t) => t.id === +tab.dataset.tab)); }
    });
    // the chrome's buttons and tabs don't take focus from the page (or the address), so keys keep working after a click
    // on a mac, ctrl-click is a context click and no click follows: treat it on a link as ctrl-click elsewhere
    root.addEventListener('contextmenu', (e) => {
      const a = e.ctrlKey && e.target.closest('.zb-page a[href]');
      if (!a) return;
      e.preventDefault();
      const url = this.resolve(a.getAttribute('href'));
      if (url) this.openTab(url, { background: true, after: this.active });
    });
    root.addEventListener('mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
      if (e.target.closest('.zb-side button, .zb-tab, .zb-find button')) e.preventDefault();
    });
    // the mouse's back and forward buttons
    root.addEventListener('mouseup', (e) => {
      if (e.button === 3) { e.preventDefault(); this.go(-1); }
      if (e.button === 4) { e.preventDefault(); this.go(1); }
    });
    // the status line: where a link goes, while the pointer is over it
    root.addEventListener('mouseover', (e) => {
      const a = e.target.closest('.zb-page a[href]');
      this.status.hidden = !a;
      if (a) this.status.textContent = displayUrl(this.resolve(a.getAttribute('href')) ?? '');
    });
    // forms on pages (the search boxes): navigate, don't submit
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target;
      if (form.classList.contains('zb-urlform')) {
        const url = this.parse(this.url.value);
        this.url.blur();
        this.navigate(url);
        return;
      }
      if (form.matches('[data-search-form]')) {
        const q = new FormData(form).get('q')?.toString().trim();
        if (q) this.navigate(/^\S+\.\S+$|^about:|^file:/.test(q) ? parseInput(q) : `${form.getAttribute('action')}?q=${encodeURIComponent(q)}`);
      }
    });
    this.url.addEventListener('focus', () => {
      if (this.active) this.url.value = this.active.entry.url === HOME_URL ? '' : this.active.entry.url;
      // select now, so keys typed straight after ctrl+l replace it; and again after a click's mouseup, unless typed into
      const v = this.url.value;
      this.url.select();
      requestAnimationFrame(() => { if (this.url.value === v) this.url.select(); });
    });
    this.url.addEventListener('blur', () => this.sync());
    this.url.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); this.url.value = ''; this.url.blur(); this.focusPage(); }
    });
    this.findInput.addEventListener('input', () => this.find(this.findInput.value));
    this.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.stepFind(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') { e.preventDefault(); this.closeFind(); this.focusPage(); }
    });
    // keys reach the browser wherever the dom focus sits inside it, or on the page's body when nothing has it (after a
    // tab closes, say), as long as niri has this window focused
    this.onKey = (e) => {
      if (!this.win.isFocused()) return;
      if (root.contains(e.target) || e.target === document.body || e.target === document.documentElement) this.key(e);
    };
    document.addEventListener('keydown', this.onKey);
    this.onMessage = (e) => this.onFrame(e);
    addEventListener('message', this.onMessage);
  }

  key(e) {
    if (e.altKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey) {
      let done = true;
      if (k === 't') { this.openTab(HOME_URL, { after: this.active }); this.focusUrl(); }
      else if (k === 'w') this.closeTab();
      else if (e.key === 'Tab') this.cycle(e.shiftKey ? -1 : 1);
      else if (e.key === 'PageDown') this.cycle(1);
      else if (e.key === 'PageUp') this.cycle(-1);
      else if (/^[1-9]$/.test(e.key)) this.select(e.key === '9' ? this.tabs.at(-1) : this.tabs[+e.key - 1]);
      else if (k === 'l') this.focusUrl();
      else if (e.key === '[') this.go(-1);
      else if (e.key === ']') this.go(1);
      else if (k === 'r') this.render(this.active, { keepScroll: true });
      else if (k === 'f') this.openFind();
      else done = false;
      if (done) {
        e.preventDefault();
        e.stopPropagation();
        // switching or closing tabs leaves the keys with the page, unless the address has them
        if (/^(w|tab|pagedown|pageup|[1-9])$/.test(k) && document.activeElement !== this.url) this.focusPage();
      }
      return;
    }
    if (e.key === 'F5') { e.preventDefault(); this.render(this.active, { keepScroll: true }); }
    if (e.key === 'F6') { e.preventDefault(); this.focusUrl(); }
    if (e.key === 'Escape' && !this.findBar.hidden) { e.preventDefault(); this.closeFind(); }
  }

  action(act) {
    switch (act) {
      case 'back': return this.go(-1);
      case 'forward': return this.go(1);
      case 'reload': return this.render(this.active, { keepScroll: true });
      case 'newtab': this.openTab(HOME_URL); return this.focusUrl();
      case 'findNext': return this.stepFind(1);
      case 'findPrev': return this.stepFind(-1);
      case 'findClose': this.closeFind(); return this.focusPage();
    }
  }

  // relative links resolve against the page's address; javascript: and the like are dropped
  resolve(href) {
    try {
      const u = new URL(href, this.active.entry.url.startsWith('about:') ? 'https://search.local/' : this.active.entry.url);
      return /^(https?|file|about):$/.test(u.protocol) ? u.href : null;
    } catch { return null; }
  }

  // ---- find in page: marks every match, steps through them ----
  openFind() {
    this.findBar.hidden = false;
    this.findInput.focus();
    this.findInput.select();
    if (this.findInput.value) this.find(this.findInput.value);
  }
  closeFind() {
    this.findBar.hidden = true;
    this.clearMarks();
  }
  clearMarks() {
    for (const m of this.pagesEl.querySelectorAll('mark.zb-hit')) m.replaceWith(document.createTextNode(m.textContent));
    for (const t of this.tabs) t.page.normalize();
    this.hits = [];
  }
  find(q) {
    this.clearMarks();
    const count = this.findBar.querySelector('.zb-find-count');
    if (!q) { count.textContent = ''; return; }
    const page = this.active.page;
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const needle = q.toLowerCase();
    for (const node of nodes) {
      const text = node.textContent;
      const lower = text.toLowerCase();
      let i = lower.indexOf(needle);
      if (i < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (i >= 0) {
        frag.append(text.slice(last, i));
        const m = document.createElement('mark');
        m.className = 'zb-hit';
        m.textContent = text.slice(i, i + q.length);
        frag.append(m);
        this.hits.push(m);
        last = i + q.length;
        i = lower.indexOf(needle, last);
      }
      frag.append(text.slice(last));
      node.replaceWith(frag);
    }
    this.hitIndex = -1;
    this.stepFind(1);
  }
  stepFind(delta) {
    const count = this.findBar.querySelector('.zb-find-count');
    if (!this.hits?.length) { count.textContent = this.findInput.value ? 'no matches' : ''; return; }
    this.hits[this.hitIndex]?.classList.remove('cur');
    this.hitIndex = (this.hitIndex + delta + this.hits.length) % this.hits.length;
    const m = this.hits[this.hitIndex];
    m.classList.add('cur');
    const page = this.active.page;
    page.scrollTop += m.getBoundingClientRect().top - page.getBoundingClientRect().top - page.clientHeight / 2;
    count.textContent = `${this.hitIndex + 1} of ${this.hits.length}`;
  }

  // ---- focus ----
  focusUrl() {
    this.url.focus({ preventScroll: true });
  }
  focusPage() {
    (this.active?.frame ?? this.active?.page)?.focus({ preventScroll: true });
  }
  focus() {
    const site = this.active?.site;
    if (site === 'newtab' || site === 'blank') this.focusUrl();
    else this.focusPage();
  }
  blur() {}
  destroy() {
    this.off?.();
    document.removeEventListener('keydown', this.onKey);
    removeEventListener('message', this.onMessage);
    for (const t of this.tabs) t.abort?.abort();
  }
}
