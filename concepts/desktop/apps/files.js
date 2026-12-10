// files: nautilus on the shared vfs. browse with the sidebar, the path bar (ctrl+l to type one), back and forward;
// grid or list view; select with clicks, ctrl/shift, a drag band or ctrl+a; enter or a double click opens (folders
// here, files through desktop.openPath); f2 renames; delete moves to the trash (~/.local/share/Trash, with the
// freedesktop .trashinfo, so restore knows where it came from); ctrl+c, ctrl+x, ctrl+v; ctrl+shift+n a new folder;
// ctrl+h hidden files; ctrl+f search below the current folder; right click for the menus.
import { Vfs, VfsError, humanSize } from '../../../src/lib/vfs.js';
import { icon, h, esc, gtkRoot, headerbar, button, popoverMenu, localPoint, toast, dialog, when } from '../../../src/lib/gtk/ui.js';
import { laActive } from '../../../src/lib/gtk/libagartha.js';
import { slideSelection } from '../../../src/lib/gtk/slide.js';
import './files.css';

const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
const TEXT = ['md', 'txt', 'js', 'mjs', 'css', 'html', 'json', 'py', 'kdl', 'sh', 'conf', 'toml', 'yml', 'yaml'];
const TRASH = '~/.local/share/Trash';
let clipboard = null; // { op: 'copy'|'cut', paths } shared by every files window

export default {
  id: 'files',
  label: 'Files',
  about: 'access and organise files',
  keywords: ['nautilus', 'folder', 'explorer', 'finder'],
  opens: ['dir'],
  toolkit: 'gtk',
  create(ctx) {
    const { vfs, win, desktop } = ctx;
    const root = gtkRoot(ctx.el, 'files');
    const trashFiles = vfs.normalize(`${TRASH}/files`);
    const trashInfo = vfs.normalize(`${TRASH}/info`);
    // nautilus's virtual places (recent:///, starred:///, network:///); the trash is a real folder here
    const RECENT = 'recent:///';
    const STARRED = 'starred:///';
    const NETWORK = 'network:///';
    const VIRTUAL = { [RECENT]: { label: 'Recent', ic: 'clock', empty: 'No Recent Files' }, [STARRED]: { label: 'Starred', ic: 'star', empty: 'No Starred Files', hint: 'Use the Add to Starred menu item to keep track of files' }, [NETWORK]: { label: 'Network', ic: 'drive', empty: 'No Network Locations' } };
    const virtual = (p) => p in VIRTUAL;
    const fixed = (p) => virtual(p) || p === trashFiles; // places nothing can be made in
    const start = ctx.args.path && vfs.exists(ctx.args.path) ? vfs.normalize(ctx.args.path) : vfs.home;

    const state = { cwd: start, back: [], forward: [], view: localStorage.getItem('files-view') || 'grid', hidden: false, sel: new Set(), anchor: null,
      query: null, editing: false, renaming: null };

    // nautilus 51's sidebar as the vm has it (no bookmarks): Home, Recent, Starred, Network, Trash
    const places = () => [
      { path: vfs.home, label: 'Home', ic: 'home' },
      ...[RECENT, STARRED, NETWORK].map((path) => ({ path, ...VIRTUAL[path] })),
      { path: trashFiles, label: 'Trash', ic: 'trash' },
    ];

    // nautilus 51's layout (seen in the try agartha vm, fedora 45, 2026-12-03). wide: the sidebar's header is search,
    // "Files" and the main menu; the content's header is back and forward, a wide path bar with the folder menu (⋮)
    // inside it, search, the view as a split button, close. narrow (under 600): the sidebar folds away behind a toggle
    // and back, forward and the view move to a bottom bar. the selection's status floats over the corner, as a pill.
    const nav = `<span class="g-linked">${button('', { ic: 'back', cls: 'flat', attrs: 'data-act="back" aria-label="back"' })}${button('', { ic: 'forward', cls: 'flat', attrs: 'data-act="forward" aria-label="forward"' })}</span>`;
    const viewSplit = `<span class="g-linked split">${button('', { ic: 'grid', cls: 'flat', attrs: 'data-act="view" aria-label="view"' })}${button('', { ic: 'down', cls: 'flat', attrs: 'data-act="viewmenu" aria-label="view options"' })}</span>`;
    root.innerHTML = `<div class="g-split">
      <aside class="g-sidebar-pane">${headerbar({ title: 'Files', close: false,
          start: button('', { ic: 'search', cls: 'flat', attrs: 'data-act="search" aria-label="search everywhere"' }),
          end: button('', { ic: 'menu', cls: 'flat', attrs: 'data-act="appmenu" aria-label="main menu"' }) })}
        <nav class="g-nav" data-places></nav></aside>
      <section class="g-content-pane">
        ${headerbar({
          start: `${button('', { ic: 'sidebar', cls: 'flat only-narrow', attrs: 'data-act="sidebar" aria-label="toggle sidebar"' })}<span class="only-wide">${nav}</span>`,
          end: `${button('', { ic: 'search', cls: 'flat', attrs: 'data-act="search" aria-label="search"' })}<span class="only-wide">${viewSplit}</span>`,
        })}
        <div class="view g-view" tabindex="0" data-takes-keys><div class="g-scroll" data-scroll></div><div class="status-pill" data-footer></div></div>
        <div class="bottombar only-narrow">${nav}<span class="spacer"></span>${viewSplit}</div>
      </section></div>`;
    const hb = root.querySelector('.g-content-pane .g-headerbar');
    hb.querySelector('[data-title]').replaceWith(h('<div class="pathbar" data-path></div>'));
    new ResizeObserver(([e]) => {
      const narrow = e.contentRect.width < 600;
      if (narrow !== root.classList.contains('narrow')) { root.classList.toggle('narrow', narrow); root.classList.remove('sidebar-open'); }
    }).observe(root);
    const $ = (s) => root.querySelector(s);
    const view = $('.view');
    const scroll = $('[data-scroll]');
    // libagartha's sliding selection: the places and the view (in the grid, two plates: the icon's and the name's pill)
    slideSelection($('[data-places]'));
    slideSelection(scroll, { target: (r) => (r.closest('.grid') ? [r.querySelector('.thumb'), r.querySelector('.name')] : r) });

    // ---- the listing ----
    function entries() {
      if (state.query != null) {
        const q = state.query.toLowerCase();
        if (!q) return [];
        return vfs.walk(virtual(state.cwd) ? vfs.home : state.cwd, undefined, { hidden: state.hidden }).filter((e) => e.name.toLowerCase().includes(q)).slice(0, 400);
      }
      // recent: the newest files under home, newest first
      if (state.cwd === RECENT) return vfs.walk(vfs.home, undefined, { hidden: false }).filter((e) => e.type === 'file' && !e.path.startsWith(trashFiles)).sort((a, b) => b.mtime - a.mtime).slice(0, 30);
      if (virtual(state.cwd)) return [];
      try { return vfs.list(state.cwd, undefined, { hidden: state.hidden }); } catch { return []; }
    }
    const kindOf = (e) => (e.type === 'dir' ? 'folder' : IMAGES.includes(Vfs.ext(e.name)) ? 'image' : TEXT.includes(Vfs.ext(e.name)) ? 'text' : 'file');
    const glyph = (e, small) => (kindOf(e) === 'image' && e.url ? `<img src="${esc(e.url)}" alt="" loading="lazy" draggable="false">` : icon(kindOf(e), small ? '' : 'big'));
    const sizeOf = (e) => (e.type === 'dir' ? `${e.size} item${e.size === 1 ? '' : 's'}` : humanSize(e.size));
    const titleFor = (p) => (p === vfs.home ? 'Home' : p === trashFiles ? 'Trash' : virtual(p) ? VIRTUAL[p].label : p === '/' ? 'Computer' : Vfs.basename(p));

    let list = [];
    function render() {
      list = entries();
      const cut = clipboard?.op === 'cut' ? new Set(clipboard.paths) : null;
      const cls = (e) => `item ${e.type} ${e.hidden ? 'hidden' : ''} ${cut?.has(e.path) ? 'cut' : ''}`;
      const sel = (e) => `aria-selected="${state.sel.has(e.path)}"`;
      if (!list.length) {
        const inTrash = state.cwd === trashFiles;
        const v = VIRTUAL[state.cwd];
        scroll.innerHTML = `<div class="g-status">${icon(state.query != null ? 'search' : inTrash ? 'trash' : v ? v.ic : 'folder')}
          <div class="title-2">${state.query != null ? (state.query ? 'No Results Found' : 'Search Everywhere Below') : inTrash ? 'Trash is Empty' : v ? v.empty : 'Folder is Empty'}</div>
          ${state.query != null ? `<div class="dim">${state.query ? 'Try a different search' : `in ${esc(virtual(state.cwd) ? 'Home' : vfs.pretty(state.cwd))}`}</div>` : v?.hint ? `<div class="dim">${v.hint}</div>` : ''}</div>`;
        scroll.style.display = 'flex';
      } else if (state.view === 'grid') {
        scroll.style.display = '';
        scroll.innerHTML = `<div class="grid">${list.map((e, i) => `<div class="${cls(e)}" data-i="${i}" ${sel(e)} title="${esc(state.query != null ? vfs.pretty(e.path) : e.name)}">
          <div class="thumb">${glyph(e)}</div><div class="name">${esc(e.name)}</div></div>`).join('')}</div>`;
      } else {
        scroll.style.display = '';
        scroll.innerHTML = `<div class="listview"><div class="head"><span>Name</span><span>Size</span><span>Modified</span></div>
          ${list.map((e, i) => `<div class="${cls(e)}" data-i="${i}" ${sel(e)}><div class="name">${glyph(e, true)}<span>${esc(state.query != null ? vfs.pretty(e.path) : e.name)}</span></div>
          <div class="size">${sizeOf(e)}</div><div class="date">${when(e.mtime)}</div></div>`).join('')}</div>`;
      }
      renderFooter();
    }
    function renderFooter() {
      const n = [...state.sel].length;
      const bytes = list.filter((e) => state.sel.has(e.path) && e.type === 'file').reduce((a, e) => a + e.size, 0);
      $('[data-footer]').innerHTML = n
        ? `<span>${n === 1 ? `“${esc(Vfs.basename([...state.sel][0]))}” selected` : `${n} items selected`}${bytes ? ` (${humanSize(bytes)})` : ''}</span>`
        : state.cwd === trashFiles && list.length ? button('Empty Trash…', { cls: 'flat destructive', attrs: 'data-act="empty"' }) : '';
      $('[data-footer]').querySelectorAll('.g-button').forEach((b) => (b.style.minHeight = '24px'));
    }
    function paintSel() {
      scroll.querySelectorAll('.item').forEach((el) => el.setAttribute('aria-selected', String(state.sel.has(list[+el.dataset.i].path))));
      renderFooter();
    }
    function renderPath() {
      const path = $('[data-path]');
      if (state.query != null) {
        path.innerHTML = `<label class="g-entry">${icon('search')}<input data-q placeholder="Search ${esc(titleFor(state.cwd))}" value="${esc(state.query)}" spellcheck="false"></label>`;
        return;
      }
      if (state.editing) {
        path.innerHTML = `<label class="g-entry"><input data-loc value="${esc(vfs.pretty(state.cwd))}" spellcheck="false"></label>`;
        const inp = path.querySelector('input');
        inp.focus();
        inp.select();
        return;
      }
      // crumbs from / or from home (shown as Home)
      const inHome = state.cwd === vfs.home || state.cwd.startsWith(vfs.home + '/');
      const base = inHome ? vfs.home : '/';
      const rest = state.cwd.slice(base.length).split('/').filter(Boolean);
      const crumbs = [{ path: base, label: inHome ? 'Home' : '/', ic: inHome ? 'home' : 'drive' }];
      rest.forEach((p, i) => crumbs.push({ path: `${base === '/' ? '' : base}/${rest.slice(0, i + 1).join('/')}`, label: p }));
      if (state.cwd === trashFiles) crumbs.splice(0, crumbs.length, { path: trashFiles, label: 'Trash', ic: 'trash' });
      if (virtual(state.cwd)) crumbs.splice(0, crumbs.length, { path: state.cwd, label: VIRTUAL[state.cwd].label, ic: VIRTUAL[state.cwd].ic });
      path.innerHTML = `<div class="crumbs">${crumbs.map((c, i) => `${i ? '<span class="slash">/</span>' : ''}<button class="crumb ${i === crumbs.length - 1 ? 'current' : ''}" data-crumb="${esc(c.path)}">${c.ic ? icon(c.ic) : ''}${c.ic && i === 0 && crumbs.length > 1 ? '' : `<span>${esc(c.label)}</span>`}</button>`).join('')}<span class="fill"></span>${button('', { ic: 'more', cls: 'flat', attrs: 'data-act="menu" aria-label="folder menu"' })}</div>`;
    }
    function renderPlaces() {
      $('[data-places]').innerHTML = places().map((p) => (p === 'sep' ? '<div class="g-sep"></div>'
        : `<div class="g-navrow" data-place="${esc(p.path)}" aria-selected="${state.query == null && state.cwd === p.path}">${icon(p.ic)}<span>${esc(p.label)}</span>${p.path === trashFiles && vfs.exists(trashFiles) && vfs.list(trashFiles, undefined, { hidden: true }).length ? `<span class="count">${vfs.list(trashFiles, undefined, { hidden: true }).length}</span>` : ''}</div>`)).join('');
    }
    function renderButtons() {
      for (const b of root.querySelectorAll('[data-act="back"]')) b.disabled = !state.back.length;
      for (const b of root.querySelectorAll('[data-act="forward"]')) b.disabled = !state.forward.length;
      for (const b of root.querySelectorAll('[data-act="view"]')) b.innerHTML = icon(state.view === 'grid' ? 'list' : 'grid');
      for (const b of root.querySelectorAll('[data-act="search"]')) b.setAttribute('aria-pressed', String(state.query != null));
    }
    function all() {
      renderPlaces(); renderPath(); renderButtons(); render();
      win.setTitle(state.query != null ? `Search in ${titleFor(state.cwd)}` : titleFor(state.cwd));
    }

    // ---- navigation ----
    function go(path, { push = true, again = false } = {}) {
      const abs = virtual(path) ? path : vfs.normalize(path);
      let st;
      try { st = virtual(path) ? { type: 'dir' } : vfs.stat(abs); } catch {
        if (abs === trashFiles) st = { type: 'dir' };
        // the real home folder: a typed path may not have been looked at yet
        else if (vfs.real && !again) return void vfs.ensure(abs).then(() => go(path, { push, again: true }));
        else return toast(root, `“${vfs.pretty(abs)}” does not exist`); }
      if (st.type !== 'dir') return desktop.openPath(abs);
      if (push && abs !== state.cwd) { state.back.push(state.cwd); state.forward = []; }
      state.cwd = abs; state.sel.clear(); state.anchor = null; state.query = null; state.editing = false;
      all();
      scroll.scrollTop = 0;
      view.focus();
    }
    const goBack = () => { if (!state.back.length) return; state.forward.push(state.cwd); go(state.back.pop(), { push: false }); };
    const goForward = () => { if (!state.forward.length) return; state.back.push(state.cwd); go(state.forward.pop(), { push: false }); };
    const up = () => { if (state.cwd !== '/' && !virtual(state.cwd)) go(Vfs.dirname(state.cwd)); };
    function open(e) {
      if (e.type === 'dir') go(e.path);
      else if (state.cwd === trashFiles) toast(root, 'Restore it first to open it', { action: 'Restore', onAction: () => restore([e.path]) });
      else desktop.openPath(e.path);
    }

    // ---- operations ----
    const selected = () => list.filter((e) => state.sel.has(e.path));
    const unique = (dir, name) => {
      if (!vfs.exists(`${dir}/${name}`)) return name;
      const dot = name.lastIndexOf('.');
      const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      for (let i = 2; ; i++) if (!vfs.exists(`${dir}/${stem} (${i})${ext}`)) return `${stem} (${i})${ext}`;
    };
    function attempt(fn) {
      try { return fn(); } catch (err) { toast(root, err instanceof VfsError ? err.message : String(err)); }
    }
    function trash(paths) {
      if (!paths.length) return;
      if (state.cwd === trashFiles) return deleteForever(paths);
      attempt(() => {
        vfs.mkdir(trashFiles, undefined, { parents: true });
        vfs.mkdir(trashInfo, undefined, { parents: true });
        const moved = paths.map((p) => {
          const name = unique(trashFiles, Vfs.basename(p));
          vfs.write(`${trashInfo}/${name}.trashinfo`, `[Trash Info]\nPath=${p}\nDeletionDate=${new Date().toISOString().slice(0, 19)}\n`);
          vfs.mv(p, `${trashFiles}/${name}`);
          return `${trashFiles}/${name}`;
        });
        state.sel.clear();
        toast(root, paths.length === 1 ? `“${Vfs.basename(paths[0])}” moved to trash` : `${paths.length} items moved to trash`, { action: 'Undo', onAction: () => restore(moved) });
      });
    }
    function restore(paths) {
      attempt(() => {
        for (const p of paths) {
          const info = `${trashInfo}/${Vfs.basename(p)}.trashinfo`;
          const orig = vfs.exists(info) ? (vfs.read(info).match(/^Path=(.*)$/m)?.[1] ?? null) : null;
          const dest = orig ?? `${vfs.home}/${Vfs.basename(p)}`;
          vfs.mkdir(Vfs.dirname(dest), undefined, { parents: true });
          vfs.mv(p, `${Vfs.dirname(dest)}/${unique(Vfs.dirname(dest), Vfs.basename(dest))}`);
          if (vfs.exists(info)) vfs.rm(info);
        }
        state.sel.clear();
      });
    }
    function deleteForever(paths) {
      dialog(root, {
        heading: paths.length === 1 ? `Permanently delete “${Vfs.basename(paths[0])}”?` : `Permanently delete ${paths.length} items?`,
        body: 'Permanently deleted items can not be restored.',
        actions: [{ label: 'Cancel' }, { label: 'Delete', style: 'destructive', action: () => attempt(() => {
          for (const p of paths) {
            vfs.rm(p, undefined, { recursive: true });
            const info = `${trashInfo}/${Vfs.basename(p)}.trashinfo`;
            if (p.startsWith(trashFiles + '/') && vfs.exists(info)) vfs.rm(info);
          }
          state.sel.clear();
        }) }],
      });
    }
    function emptyTrash() {
      if (!vfs.exists(trashFiles)) return;
      dialog(root, {
        heading: 'Empty Trash?', body: 'All items in the Trash will be permanently deleted.',
        actions: [{ label: 'Cancel' }, { label: 'Empty Trash', style: 'destructive', action: () => attempt(() => {
          for (const e of vfs.list(trashFiles, undefined, { hidden: true })) vfs.rm(e.path, undefined, { recursive: true });
          if (vfs.exists(trashInfo)) for (const e of vfs.list(trashInfo, undefined, { hidden: true })) vfs.rm(e.path);
        }) }],
      });
    }
    function newFolder() {
      if (state.query != null || virtual(state.cwd)) return;
      const name = unique(state.cwd, 'New Folder');
      attempt(() => {
        vfs.mkdir(`${state.cwd}/${name}`);
        state.sel = new Set([`${state.cwd}/${name}`]);
        render();
        startRename(`${state.cwd}/${name}`);
      });
    }
    function newDocument() {
      if (state.query != null || virtual(state.cwd)) return;
      const name = unique(state.cwd, 'Untitled Document.txt');
      attempt(() => { vfs.write(`${state.cwd}/${name}`, ''); state.sel = new Set([`${state.cwd}/${name}`]); render(); startRename(`${state.cwd}/${name}`); });
    }
    function copy(op) {
      const paths = [...state.sel];
      if (!paths.length) return;
      clipboard = { op, paths };
      render();
      toast(root, `${paths.length === 1 ? `“${Vfs.basename(paths[0])}”` : `${paths.length} items`} ready to ${op === 'cut' ? 'move' : 'copy'}`);
    }
    function paste() {
      if (!clipboard || state.query != null || fixed(state.cwd)) return;
      attempt(() => {
        const made = [];
        for (const p of clipboard.paths) {
          if (!vfs.exists(p)) continue;
          if (clipboard.op === 'cut') {
            if (Vfs.dirname(p) === state.cwd) continue;
            made.push(vfs.mv(p, `${state.cwd}/${unique(state.cwd, Vfs.basename(p))}`));
          } else made.push(vfs.cp(p, `${state.cwd}/${unique(state.cwd, Vfs.basename(p))}`));
        }
        if (clipboard.op === 'cut') clipboard = null;
        state.sel = new Set(made);
        render();
      });
    }

    // inline rename, as nautilus does it on the item; the stem selected, not the extension
    function startRename(path) {
      const i = list.findIndex((e) => e.path === path);
      const item = scroll.querySelector(`.item[data-i="${i}"]`);
      if (!item) return;
      state.renaming = path;
      const label = state.view === 'grid' ? item.querySelector('.name') : item.querySelector('.name span');
      const name = Vfs.basename(path);
      const inp = h(`<input class="rename" value="${esc(name)}" spellcheck="false">`);
      label.replaceWith(inp);
      inp.focus();
      const dot = list[i].type === 'file' ? name.lastIndexOf('.') : -1;
      inp.setSelectionRange(0, dot > 0 ? dot : name.length);
      let done = false;
      const finish = (commit) => {
        if (done) return;
        done = true;
        state.renaming = null;
        const next = inp.value.trim();
        if (commit && next && next !== name) {
          if (next.includes('/')) toast(root, 'File names cannot contain “/”');
          else if (vfs.exists(`${Vfs.dirname(path)}/${next}`)) toast(root, `“${next}” already exists`);
          else attempt(() => { const dst = vfs.mv(path, `${Vfs.dirname(path)}/${next}`); state.sel = new Set([dst]); });
        }
        render();
        view.focus();
      };
      inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
      inp.onblur = () => finish(true);
      inp.onpointerdown = (e) => e.stopPropagation();
    }

    function properties(e) {
      const extra = `<div class="g-list" style="text-align:left;margin-top:12px">
        <div class="g-row"><div class="text"><span class="subtitle">Location</span><span>${esc(vfs.pretty(Vfs.dirname(e.path)))}</span></div></div>
        <div class="g-row"><div class="text"><span class="subtitle">${e.type === 'dir' ? 'Contents' : 'Size'}</span><span>${sizeOf(e)}</span></div></div>
        <div class="g-row"><div class="text"><span class="subtitle">Modified</span><span>${new Date(e.mtime).toLocaleString('en-GB')}</span></div></div></div>`;
      dialog(root, { heading: e.name, extra, actions: [{ label: 'Close' }] });
    }

    // ---- menus ----
    function itemMenu(at) {
      const sel = selected();
      const one = sel.length === 1 ? sel[0] : null;
      const inTrash = state.cwd === trashFiles;
      popoverMenu(root, at, inTrash ? [
        { label: 'Restore From Trash', icon: 'undo', action: () => restore(sel.map((e) => e.path)) },
        { label: 'Delete From Trash…', destructive: true, action: () => deleteForever(sel.map((e) => e.path)) },
      ] : [
        { label: 'Open', accel: 'Enter', action: () => sel.forEach(open) },
        ...(one && one.type === 'dir' ? [{ label: 'Open in New Window', action: () => desktop.open('files', { path: one.path }) },
          { label: 'Open in Terminal', action: () => desktop.open('terminal', { cwd: one.path }) }] : []),
        ...(one && one.type === 'file' ? [{ label: 'Open With Text Editor', action: () => desktop.open('editor', { path: one.path }) }] : []),
        'sep',
        { label: 'Cut', accel: 'Ctrl+X', action: () => copy('cut') },
        { label: 'Copy', accel: 'Ctrl+C', action: () => copy('copy') },
        { label: 'Rename…', accel: 'F2', disabled: !one, action: () => startRename(one.path) },
        'sep',
        { label: 'Move to Trash', accel: 'Delete', icon: 'trash', destructive: true, action: () => trash(sel.map((e) => e.path)) },
        'sep',
        { label: 'Properties', disabled: !one, action: () => properties(one) },
      ]);
    }
    function folderMenu(at) {
      const inTrash = state.cwd === trashFiles;
      popoverMenu(root, at, [
        ...(inTrash ? [{ label: 'Empty Trash…', destructive: true, action: emptyTrash }] : virtual(state.cwd) ? [] : [
          { label: 'New Folder…', accel: 'Shift+Ctrl+N', icon: 'newfolder', action: newFolder },
          { label: 'New Document', icon: 'text', action: newDocument },
          { label: 'Paste', accel: 'Ctrl+V', disabled: !clipboard, action: paste },
          'sep',
          { label: 'Open in Terminal', action: () => desktop.open('terminal', { cwd: state.cwd }) },
        ]),
        { label: 'Select All', accel: 'Ctrl+A', action: () => { state.sel = new Set(list.map((e) => e.path)); paintSel(); } },
        'sep',
        { label: state.hidden ? 'Hide Hidden Files' : 'Show Hidden Files', accel: 'Ctrl+H', action: toggleHidden },
        { label: state.view === 'grid' ? 'List View' : 'Grid View', action: toggleView },
        // libagartha's context-actions: the primary menu's own items, here instead of behind ☰ in the header bar
        ...(laActive(root, 'context-actions') ? ['sep', ...appItems()] : []),
      ]);
    }
    const appItems = () => [
      { label: 'New Window', accel: 'Ctrl+N', action: () => desktop.open('files', { path: state.cwd }) },
      { label: 'Keyboard Shortcuts', action: shortcuts },
      { label: 'About Files', action: () => dialog(root, { heading: 'Files', body: 'nautilus, drawn in the concept on adwaita.css and libagartha. the files are the desktop’s shared vfs.' }) },
    ];
    const toggleHidden = () => { state.hidden = !state.hidden; state.sel.clear(); render(); };
    const toggleView = () => { state.view = state.view === 'grid' ? 'list' : 'grid'; localStorage.setItem('files-view', state.view); renderButtons(); render(); };
    const toggleSearch = (on = state.query == null) => {
      state.query = on ? '' : null; state.editing = false; state.sel.clear();
      all();
      if (on) $('[data-q]').focus(); else view.focus();
    };

    // ---- events ----
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act], [data-close], [data-crumb], [data-place]');
      if (!b) return;
      if (b.dataset.close != null) return win.close();
      if (b.dataset.crumb) return go(b.dataset.crumb);
      if (b.dataset.place) return go(b.dataset.place);
      ({
        back: goBack, forward: goForward, view: toggleView, search: () => toggleSearch(), empty: emptyTrash,
        sidebar: () => root.classList.toggle(root.classList.contains('narrow') ? 'sidebar-open' : 'no-sidebar'),
        viewmenu: () => popoverMenu(root, b, [
          { label: 'Grid', action: () => state.view !== 'grid' && toggleView() },
          { label: 'List', action: () => state.view !== 'list' && toggleView() },
          'sep',
          { label: state.hidden ? 'Hide Hidden Files' : 'Show Hidden Files', accel: 'Ctrl+H', action: toggleHidden },
        ]),
        menu: () => folderMenu(b),
        appmenu: () => popoverMenu(root, b, [
          { label: 'New Window', accel: 'Ctrl+N', action: () => desktop.open('files', { path: state.cwd }) },
          { label: state.hidden ? 'Hide Hidden Files' : 'Show Hidden Files', accel: 'Ctrl+H', action: toggleHidden },
          'sep',
          { label: 'Keyboard Shortcuts', action: shortcuts },
          { label: 'About Files', action: () => dialog(root, { heading: 'Files', body: 'nautilus, drawn in the concept on adwaita.css and libagartha. the files are the desktop’s shared vfs.' }) },
        ]),
      })[b.dataset.act]?.();
    });
    $('[data-path]').addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { state.query = e.target.value; state.sel.clear(); render(); } });
    $('[data-path]').addEventListener('keydown', (e) => {
      if (e.target.matches('[data-loc]')) {
        e.stopPropagation();
        if (e.key === 'Enter') go(e.target.value.trim() || '~');
        if (e.key === 'Escape') { state.editing = false; renderPath(); view.focus(); }
      } else if (e.target.matches('[data-q]')) {
        if (e.key === 'Escape') { e.stopPropagation(); toggleSearch(false); }
        if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); if (list.length) { state.sel = new Set([list[0].path]); state.anchor = 0; paintSel(); view.focus(); } }
      }
    });
    $('[data-path]').addEventListener('focusout', (e) => {
      if (e.target.matches('[data-loc]') && state.editing) setTimeout(() => { if (state.editing) { state.editing = false; renderPath(); } });
    });
    $('[data-path]').addEventListener('dblclick', (e) => { if (!e.target.closest('.crumb') && state.query == null) { state.editing = true; renderPath(); } });

    // selection: click, ctrl/shift click, a band from empty space
    const itemAt = (t) => t.closest?.('.item');
    scroll.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      view.focus();
      const it = itemAt(e.target);
      if (it) {
        const i = +it.dataset.i;
        const p = list[i].path;
        if (e.shiftKey && state.anchor != null) {
          const [a, b] = [Math.min(state.anchor, i), Math.max(state.anchor, i)];
          if (!e.ctrlKey) state.sel.clear();
          for (let k = a; k <= b; k++) state.sel.add(list[k].path);
        } else if (e.ctrlKey) { state.sel.has(p) ? state.sel.delete(p) : state.sel.add(p); state.anchor = i; }
        else { if (!state.sel.has(p)) state.sel = new Set([p]); state.anchor = i; }
        paintSel();
        return;
      }
      if (!e.ctrlKey && !e.shiftKey) state.sel.clear();
      const base = new Set(state.sel);
      const o = localPoint(view, e);
      const band = h('<div class="band"></div>');
      let moved = false;
      const move = (ev) => {
        const p = localPoint(view, ev);
        if (!moved && Math.hypot(p.x - o.x, p.y - o.y) < 4) return;
        if (!moved) { view.append(band); moved = true; }
        const [x1, y1, x2, y2] = [Math.min(o.x, p.x), Math.min(o.y, p.y), Math.max(o.x, p.x), Math.max(o.y, p.y)];
        Object.assign(band.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
        const vr = view.getBoundingClientRect();
        const k = vr.width / view.offsetWidth || 1;
        state.sel = new Set(base);
        scroll.querySelectorAll('.item').forEach((el) => {
          const r = el.getBoundingClientRect();
          const [l, t, rr, bb] = [(r.left - vr.left) / k, (r.top - vr.top) / k, (r.right - vr.left) / k, (r.bottom - vr.top) / k];
          if (l < x2 && rr > x1 && t < y2 && bb > y1) state.sel.add(list[+el.dataset.i].path);
        });
        paintSel();
      };
      const upFn = () => { band.remove(); removeEventListener('pointermove', move); removeEventListener('pointerup', upFn); if (!moved) paintSel(); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', upFn);
    });
    scroll.addEventListener('dblclick', (e) => { const it = itemAt(e.target); if (it && !state.renaming) open(list[+it.dataset.i]); });
    root.addEventListener('contextmenu', (e) => {
      if (e.target.closest('input, .g-headerbar, .g-popover, .g-dim')) return;
      e.preventDefault();
      const it = itemAt(e.target);
      const at = localPoint(root, e);
      if (it && scroll.contains(it)) {
        const p = list[+it.dataset.i].path;
        if (!state.sel.has(p)) { state.sel = new Set([p]); state.anchor = +it.dataset.i; paintSel(); }
        itemMenu(at);
      } else if (scroll.contains(e.target) || e.target === view) { state.sel.clear(); paintSel(); folderMenu(at); }
    });

    // keys, on the view (the desktop's mod chords never reach here)
    function cols() {
      if (state.view !== 'grid') return 1;
      const items = scroll.querySelectorAll('.item');
      if (items.length < 2) return 1;
      const top = items[0].offsetTop;
      let n = 0;
      for (const el of items) { if (el.offsetTop !== top) break; n++; }
      return n;
    }
    function moveSel(d, extend) {
      if (!list.length) return;
      const cur = state.anchor ?? -1;
      const i = Math.max(0, Math.min(list.length - 1, cur < 0 ? 0 : cur + d));
      if (!extend) state.sel = new Set();
      state.sel.add(list[i].path);
      state.anchor = i;
      paintSel();
      scroll.querySelector(`.item[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    root.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea') || root.querySelector('.g-dim')) return;
      const k = e.key.toLowerCase();
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
      let used = true;
      if (ctrl && e.shiftKey && k === 'n') newFolder();
      else if (ctrl && k === 'n') desktop.open('files', { path: state.cwd });
      else if (ctrl && k === 'l') { if (state.query != null) state.query = null; state.editing = true; renderPath(); }
      else if (ctrl && k === 'f') toggleSearch(true);
      else if (ctrl && k === 'h') toggleHidden();
      else if (ctrl && k === 'a') { state.sel = new Set(list.map((x) => x.path)); paintSel(); }
      else if (ctrl && k === 'c') copy('copy');
      else if (ctrl && k === 'x') copy('cut');
      else if (ctrl && k === 'v') paste();
      else if (ctrl && k === '1') { if (state.view !== 'list') toggleView(); }
      else if (ctrl && k === '2') { if (state.view !== 'grid') toggleView(); }
      else if (e.key === 'F2') { const s = selected(); if (s.length === 1) startRename(s[0].path); }
      else if (e.key === 'Delete' || (ctrl && e.key === 'Backspace')) trash(selected().map((x) => x.path));
      else if (e.key === 'Enter') selected().forEach(open);
      else if (e.key === 'Backspace') goBack();
      else if (ctrl && e.key === 'ArrowUp') up();
      else if (e.key === 'ArrowRight') moveSel(state.view === 'grid' ? 1 : 0, e.shiftKey);
      else if (e.key === 'ArrowLeft') moveSel(state.view === 'grid' ? -1 : 0, e.shiftKey);
      else if (e.key === 'ArrowDown') moveSel(cols(), e.shiftKey);
      else if (e.key === 'ArrowUp') moveSel(-cols(), e.shiftKey);
      else if (e.key === 'Escape' && state.query != null) toggleSearch(false);
      else if (e.key === 'Escape') { state.sel.clear(); paintSel(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\S/.test(e.key)) { toggleSearch(true); $('[data-q]').value = e.key; state.query = e.key; render(); }
      else used = false;
      if (used) { e.preventDefault(); e.stopPropagation(); }
    });
    function shortcuts() {
      const rows = [['Ctrl+L', 'Type a location'], ['Ctrl+F', 'Search'], ['Ctrl+H', 'Show hidden files'], ['Shift+Ctrl+N', 'New folder'], ['F2', 'Rename'],
        ['Delete', 'Move to trash'], ['Ctrl+C / X / V', 'Copy, cut, paste'], ['Backspace', 'Back'], ['Ctrl+↑', 'Parent folder'], ['Ctrl+1 / 2', 'List, grid']];
      dialog(root, { heading: 'Keyboard Shortcuts', sheet: true, extra: `<div class="g-list" style="margin-top:12px">${rows.map(([k, v]) => `<div class="g-row"><div class="text">${v}</div><span class="suffix monospace">${k}</span></div>`).join('')}</div>` });
    }

    // follow every other app's changes: rerender when the folder shown (or one below it, when searching) changes
    let queued = false;
    const off = vfs.on(({ path, from }) => {
      const touches = (p) => p && (state.cwd === RECENT || Vfs.dirname(p) === state.cwd || p === state.cwd || (state.query != null && p.startsWith(state.cwd)) || p.startsWith(trashFiles));
      if (!touches(path) && !touches(from)) return;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (state.renaming) return;
        if (!fixed(state.cwd) && !vfs.exists(state.cwd)) { go(vfs.home, { push: false }); return; }
        for (const p of [...state.sel]) if (!vfs.exists(p)) state.sel.delete(p);
        renderPlaces(); render();
      });
    });

    all();
    return {
      focus() { if (!root.contains(document.activeElement) || document.activeElement === root) view.focus({ preventScroll: true }); },
      destroy() { off(); },
    };
  },
};
