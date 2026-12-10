// text editor: gnome text editor on the shared vfs, with its defaults as fedora 45 ships them (seen in the try agartha
// vm, 2026-12-03): no line numbers, no status line, lines wrapped, the system monospace at 11 pt; the header is "Open"
// with its recent-files chevron, new tab, the name over its folder, document info (language, position, indentation),
// the menu and close. the window's title is "name (folder)". tabs (ctrl+t new, ctrl+w close, ctrl+pgup/pgdn), ctrl+s saves
// (ctrl+shift+s save as), ctrl+o opens a path, ctrl+f finds, tab indents two spaces. an unsaved tab shows a dot; a file
// another app changes reloads if this tab has no unsaved edits.
import { Vfs, VfsError } from '../../../src/lib/vfs.js';
import { icon, h, esc, gtkRoot, headerbar, button, popoverMenu, toast, dialog } from '../../../src/lib/gtk/ui.js';
import { highlight, languageOf, sourceviewCss } from '../../../src/lib/gtk/sourceview.js';
import './editor.css';
document.head.append(Object.assign(document.createElement('style'), { textContent: sourceviewCss }));

const LANG = { md: 'Markdown', txt: 'Plain Text', js: 'JavaScript', mjs: 'JavaScript', css: 'CSS', html: 'HTML', json: 'JSON', py: 'Python', kdl: 'KDL',
  sh: 'Shell', conf: 'Config', toml: 'TOML', yml: 'YAML', yaml: 'YAML' };

export default {
  id: 'editor',
  label: 'Text Editor',
  about: 'view and edit text files',
  keywords: ['gedit', 'gnome text editor', 'notepad', 'code'],
  opens: ['text', ...Object.keys(LANG)],
  toolkit: 'gtk',
  create(ctx) {
    const { vfs, win, desktop } = ctx;
    const root = gtkRoot(ctx.el, 'editor');
    root.classList.add('wrap'); // org.gnome.TextEditor wrap-text, true by default
    let untitled = 0;
    const tabs = [];
    let cur = null;

    root.innerHTML = `${headerbar({
      start: `<button class="g-button flat open" data-act="open"><span>Open</span>${icon('down')}</button>${button('', { ic: 'plus', cls: 'flat', attrs: 'data-act="new" aria-label="new tab"' })}`,
      end: `${button('', { ic: 'info', cls: 'flat', attrs: 'data-act="info" aria-label="document properties"' })}${button('', { ic: 'menu', cls: 'flat', attrs: 'data-act="menu" aria-label="main menu"' })}`,
    })}
    <div class="g-tabbar" data-tabs></div>
    <div class="body g-view"><div class="gutter" data-gutter></div><div class="page"><pre class="hl" data-hl aria-hidden="true"></pre><textarea data-text spellcheck="false" data-takes-keys autocomplete="off"></textarea></div></div>
    <div class="status" data-status></div>`;
    const $ = (q) => root.querySelector(q);
    const ta = $('[data-text]');
    const gutter = $('[data-gutter]');
    const hl = $('[data-hl]');
    // the page's colours: the editor's style scheme (src/lib/gtk/sourceview.js), drawn behind a transparent textarea
    function renderHighlight() {
      const lang = languageOf(cur?.path);
      root.toggleAttribute('data-syntax', !!lang);
      hl.innerHTML = highlight(ta.value, lang) + '\n ';
      hl.scrollTop = ta.scrollTop;
      hl.scrollLeft = ta.scrollLeft;
    }

    const nameOf = (t) => (t.path ? Vfs.basename(t.path) : `Untitled Document ${t.n}`);
    const dirty = (t) => t.text !== t.saved;

    function add({ path = null, text = '' } = {}) {
      if (path) {
        const abs = vfs.normalize(path);
        const open = tabs.find((t) => t.path === abs);
        if (open) return select(open);
        try { text = vfs.read(abs); } catch (err) { toast(root, err.message); return; }
        path = abs;
      }
      // a fresh, empty untitled tab is replaced by the file opened into it
      if (path && cur && !cur.path && !cur.text && tabs.length === 1) tabs.splice(0, 1);
      const t = { path, text, saved: path ? text : '', n: path ? 0 : ++untitled, scroll: 0, sel: [0, 0] };
      tabs.push(t);
      select(t);
      return t;
    }
    function select(t) {
      if (cur) { cur.scroll = ta.scrollTop; cur.sel = [ta.selectionStart, ta.selectionEnd]; }
      cur = t;
      ta.value = t.text;
      ta.setSelectionRange(...t.sel);
      ta.scrollTop = t.scroll;
      renderTabs(); renderGutter(); renderStatus(); renderTitle(); renderHighlight();
    }
    function close(t) {
      const really = () => {
        const i = tabs.indexOf(t);
        tabs.splice(i, 1);
        if (!tabs.length) return win.close();
        if (cur === t) { cur = null; select(tabs[Math.min(i, tabs.length - 1)]); } else renderTabs();
      };
      if (!dirty(t)) return really();
      dialog(root, {
        heading: 'Save Changes?', body: `“${nameOf(t)}” contains unsaved changes. Changes which are not saved will be permanently lost.`,
        actions: [{ label: 'Cancel' }, { label: 'Discard', style: 'destructive', action: really }, { label: 'Save', style: 'suggested', action: () => save(t, really) }],
      });
    }
    function save(t = cur, then) {
      if (!t.path) return saveAs(t, then);
      try {
        vfs.write(t.path, t.text);
        t.saved = t.text;
        renderTabs(); renderTitle();
        then?.();
      } catch (err) { toast(root, err instanceof VfsError ? err.message : String(err)); }
    }
    function saveAs(t = cur, then) {
      const suggest = t.path ?? `~/Documents/${nameOf(t)}.txt`;
      pathDialog('Save As', suggest, 'Save', async (p) => {
        const abs = vfs.normalize(p);
        await vfs.ensure(Vfs.dirname(abs)); // on the real home: know what is there before offering to replace it
        const doit = () => { t.path = abs; save(t, then); renderStatus(); };
        if (vfs.exists(abs) && abs !== t.path) {
          dialog(root, { heading: `Replace “${Vfs.basename(abs)}”?`, body: 'A file with this name already exists.', actions: [{ label: 'Cancel' }, { label: 'Replace', style: 'destructive', action: doit }] });
        } else doit();
      });
    }
    function pathDialog(heading, value, verb, fn) {
      const d = dialog(root, {
        heading, extra: `<label class="g-entry" style="margin-top:12px"><input data-p value="${esc(vfs.pretty(value))}" spellcheck="false"></label>`,
        actions: [{ label: 'Cancel' }, { label: verb, style: 'suggested', action: (dim) => fn(dim.querySelector('[data-p]').value.trim()) }],
      });
      const inp = d.el.querySelector('[data-p]');
      inp.focus();
      const slash = inp.value.lastIndexOf('/');
      const dot = inp.value.lastIndexOf('.');
      inp.setSelectionRange(slash + 1, dot > slash ? dot : inp.value.length);
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') d.el.querySelector('.g-button.suggested').click(); if (e.key === 'Escape') d.close(); });
    }
    function openDialog() {
      pathDialog('Open File', cur?.path ? Vfs.dirname(cur.path) + '/' : '~/', 'Open', async (p) => {
        const abs = vfs.normalize(p);
        await vfs.ensure(abs); // on the real home: fetch it before deciding it doesn't exist
        if (!vfs.exists(abs)) return dialog(root, { heading: 'Open a new file?', body: `“${vfs.pretty(abs)}” does not exist yet.`, actions: [{ label: 'Cancel' }, { label: 'Create', style: 'suggested', action: () => { try { vfs.write(abs, ''); add({ path: abs }); } catch (err) { toast(root, err.message); } } }] });
        if (vfs.stat(abs).type === 'dir') return toast(root, `${vfs.pretty(abs)} is a folder`);
        add({ path: abs });
      });
    }

    function renderTabs() {
      const bar = $('[data-tabs]');
      bar.classList.toggle('single', tabs.length < 2);
      bar.innerHTML = tabs.map((t, i) => `<div class="g-tab ${dirty(t) ? 'dirty' : ''}" data-tab="${i}" aria-selected="${t === cur}" title="${esc(t.path ? vfs.pretty(t.path) : nameOf(t))}">
        <span class="label">${esc(nameOf(t))}</span><span class="dot"></span>${button('', { ic: 'close', attrs: `data-x="${i}" aria-label="close tab"` })}</div>`).join('');
    }
    function renderTitle() {
      root.querySelector('[data-title]').innerHTML = `${dirty(cur) ? '• ' : ''}${esc(nameOf(cur))}<span class="caption dim">${esc(cur.path ? vfs.pretty(Vfs.dirname(cur.path)) : 'Draft')}</span>`;
      win.setTitle(`${dirty(cur) ? '• ' : ''}${nameOf(cur)}${cur.path ? ` (${vfs.pretty(Vfs.dirname(cur.path))})` : ''}`);
    }
    function lineCol() {
      const before = ta.value.slice(0, ta.selectionStart);
      const line = before.split('\n').length;
      return [line, ta.selectionStart - before.lastIndexOf('\n')];
    }
    function renderGutter() {
      const n = ta.value.split('\n').length;
      const [line] = lineCol();
      let out = '';
      for (let i = 1; i <= n; i++) out += i === line ? `<span class="cur">${i}</span>\n` : `${i}\n`;
      gutter.innerHTML = out;
      gutter.scrollTop = ta.scrollTop;
    }
    function renderStatus() {
      const [l, c] = lineCol();
      const ext = cur.path ? Vfs.ext(cur.path) : 'txt';
      $('[data-status]').innerHTML = `<span>${LANG[ext] ?? 'Plain Text'}</span><span class="grow"></span><span>Spaces: 2</span><span>Ln ${l}, Col ${c}</span>`;
    }

    // find (ctrl+f): highlights by selection, enter for the next, shift+enter the previous
    function find() {
      let bar = root.querySelector('.find');
      if (!bar) {
        bar = h(`<div class="find"><label class="g-entry">${icon('search')}<input placeholder="Find" spellcheck="false"></label><span class="count"></span>
          ${button('', { ic: 'up', cls: 'flat', attrs: 'data-f="-1" aria-label="previous"' })}${button('', { ic: 'down', cls: 'flat', attrs: 'data-f="1" aria-label="next"' })}</div>`);
        root.querySelector('.body').append(bar);
        const inp = bar.querySelector('input');
        const step = (d) => {
          const q = inp.value;
          if (!q) return (bar.querySelector('.count').textContent = '');
          const hay = ta.value.toLowerCase();
          const ql = q.toLowerCase();
          const hits = [];
          for (let i = hay.indexOf(ql); i >= 0; i = hay.indexOf(ql, i + 1)) hits.push(i);
          if (!hits.length) return (bar.querySelector('.count').textContent = 'no results');
          const from = d < 0 ? ta.selectionStart - 1 : d > 0 ? ta.selectionStart + 1 : ta.selectionStart;
          let k = d < 0 ? hits.findLastIndex((x) => x <= from) : hits.findIndex((x) => x >= from);
          if (k < 0) k = d < 0 ? hits.length - 1 : 0;
          ta.setSelectionRange(hits[k], hits[k] + q.length);
          const line = ta.value.slice(0, hits[k]).split('\n').length;
          ta.scrollTop = Math.max(0, (line - 5) * 21); // the line pitch, 21 (measured on the vm 2026-12-07)
          bar.querySelector('.count').textContent = `${k + 1} of ${hits.length}`;
          renderGutter(); renderStatus();
        };
        inp.addEventListener('input', () => step(0));
        inp.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
          if (e.key === 'Escape') { bar.remove(); ta.focus(); }
        });
        bar.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) step(+b.dataset.f); });
      }
      const inp = bar.querySelector('input');
      const s = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      if (s && !s.includes('\n')) inp.value = s;
      inp.focus();
      inp.select();
    }

    ta.addEventListener('input', () => {
      const was = dirty(cur);
      cur.text = ta.value;
      renderGutter(); renderStatus(); renderHighlight();
      if (was !== dirty(cur)) { renderTabs(); renderTitle(); }
    });
    ta.addEventListener('scroll', () => { gutter.scrollTop = hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; });
    ['click', 'keyup', 'select'].forEach((ev) => ta.addEventListener(ev, () => { renderGutter(); renderStatus(); }));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const [a, b] = [ta.selectionStart, ta.selectionEnd];
        if (a === b && !e.shiftKey) { ta.setRangeText('  ', a, b, 'end'); }
        else {
          // indent or outdent every line the selection touches
          const start = ta.value.lastIndexOf('\n', a - 1) + 1;
          const block = ta.value.slice(start, b);
          const next = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
          ta.setRangeText(next, start, b, 'select');
        }
        ta.dispatchEvent(new Event('input'));
      }
    });
    root.addEventListener('keydown', (e) => {
      if (root.querySelector('.g-dim')) return;
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
      if (!ctrl) return;
      const k = e.key.toLowerCase();
      let used = true;
      if (k === 's' && e.shiftKey) saveAs();
      else if (k === 's') save();
      else if (k === 'o') openDialog();
      else if (k === 't' || k === 'n') { add(); ta.focus(); }
      else if (k === 'w') close(cur);
      else if (k === 'f') find();
      else if (e.key === 'PageDown') select(tabs[(tabs.indexOf(cur) + 1) % tabs.length]);
      else if (e.key === 'PageUp') select(tabs[(tabs.indexOf(cur) - 1 + tabs.length) % tabs.length]);
      else used = false;
      if (used) { e.preventDefault(); e.stopPropagation(); }
    });
    root.addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]');
      if (x) { e.stopPropagation(); return close(tabs[+x.dataset.x]); }
      const t = e.target.closest('[data-tab], [data-act], [data-close]');
      if (!t) return;
      if (t.dataset.close != null) {
        const unsaved = tabs.filter(dirty);
        if (!unsaved.length) return win.close();
        return dialog(root, { heading: 'Save Changes?', body: `${unsaved.length === 1 ? `“${nameOf(unsaved[0])}” has` : `${unsaved.length} documents have`} unsaved changes.`,
          actions: [{ label: 'Cancel' }, { label: 'Discard All', style: 'destructive', action: () => win.close() }] });
      }
      if (t.dataset.tab != null) { select(tabs[+t.dataset.tab]); ta.focus(); return; }
      ({
        open: openDialog, new: () => { add(); ta.focus(); }, find,
        info: () => {
          const [l, c] = lineCol();
          const ext = cur.path ? Vfs.ext(cur.path) : 'txt';
          popoverMenu(root, t, [
            { label: LANG[ext] ?? 'Plain Text', disabled: true },
            { label: `Ln ${l}, Col ${c}`, disabled: true },
            { label: 'Spaces: 2', disabled: true },
          ], { cls: 'info' });
        },
        menu: () => popoverMenu(root, t, [
          { label: 'Save', accel: 'Ctrl+S', action: () => save() },
          { label: 'Save As…', accel: 'Shift+Ctrl+S', action: () => saveAs() },
          { label: 'Show in Files', disabled: !cur.path, action: () => desktop.open('files', { path: Vfs.dirname(cur.path) }) },
          'sep',
          { label: root.classList.contains('wrap') ? 'Don’t Wrap Lines' : 'Wrap Lines', action: () => root.classList.toggle('wrap') },
          { label: root.classList.contains('lines') ? 'Hide Line Numbers' : 'Show Line Numbers', action: () => root.classList.toggle('lines') },
          { label: 'Find', accel: 'Ctrl+F', action: find },
          'sep',
          { label: 'About Text Editor', action: () => dialog(root, { heading: 'Text Editor', body: 'gnome text editor, drawn in the concept on adwaita.css and libagartha. files save to the desktop’s shared vfs.' }) },
        ]),
      })[t.dataset.act]?.();
    });

    // follow other apps: a file renamed or moved keeps its tab; one changed reloads if it has no unsaved edits
    const off = vfs.on(({ type, path, from }) => {
      for (const t of tabs) {
        if (type === 'move' && from && t.path && (t.path === from || t.path.startsWith(from + '/'))) t.path = path + t.path.slice(from.length);
        else if (type === 'change' && t.path === path && !dirty(t)) {
          try { const txt = vfs.read(path); if (txt !== t.text) { t.text = t.saved = txt; if (t === cur) { const p = ta.selectionStart; ta.value = txt; ta.setSelectionRange(p, p); renderHighlight(); } } } catch {}
        } else if (type === 'delete' && t.path && t.path === path) t.saved = null; // shows as unsaved: the file is gone
      }
      if (cur) { renderTabs(); renderTitle(); renderGutter(); renderStatus(); }
    });

    const path = ctx.args.path ?? ctx.args.file;
    if (path) add({ path });
    if (!tabs.length) add();
    return {
      focus() { if (!root.querySelector('.g-dim, .find:focus-within') && document.activeElement !== ta) ta.focus({ preventScroll: true }); },
      destroy() { off(); },
    };
  },
};
