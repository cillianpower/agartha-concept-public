// image viewer: loupe for pictures in the vfs (url files: the wallpapers, the screenshot). fit to the window; scroll or
// ctrl+scroll and +/- zoom about the pointer, 0 or 1 back to fit or 100%, drag to pan; left and right step through
// the pictures in the same folder; r rotates. drawn as loupe 49 is in the try agartha vm (2026-12-03): fullscreen at the
// header's start, the file's name, then crop, properties, the menu and close; an opaque #222226 canvas; previous and
// next as one pill at the bottom left and zoom with its chevron at the bottom right, shown while the pointer moves.
import { Vfs } from '../../../src/lib/vfs.js';
import { icon, esc, gtkRoot, headerbar, button, popoverMenu, toast, dialog, localPoint } from '../../../src/lib/gtk/ui.js';
import './viewer.css';

const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];

export default {
  id: 'viewer',
  label: 'Image Viewer',
  about: 'view pictures',
  keywords: ['loupe', 'eog', 'photos', 'pictures', 'preview'],
  opens: ['image'],
  toolkit: 'gtk',
  launchable: true,
  create(ctx) {
    const { vfs, win, desktop } = ctx;
    const root = gtkRoot(ctx.el, 'viewer');

    root.innerHTML = `${headerbar({
      start: button('', { ic: 'fullscreen', cls: 'flat', attrs: 'data-act="fullscreen" aria-label="fullscreen"' }),
      end: `${button('', { ic: 'crop', cls: 'flat', attrs: 'data-act="crop" aria-label="edit image"' })}${button('', { ic: 'info', cls: 'flat', attrs: 'data-act="info" aria-label="properties"' })}${button('', { ic: 'menu', cls: 'flat', attrs: 'data-act="menu" aria-label="main menu"' })}`,
    })}
    <div class="canvas" data-content="media" tabindex="0" data-takes-keys><img alt="" draggable="false">
      <div class="osd left">${button('', { ic: 'back', attrs: 'data-act="prev" aria-label="previous"' })}${button('', { ic: 'forward', attrs: 'data-act="next" aria-label="next"' })}</div>
      <div class="osd">${button('', { ic: 'zoomin', attrs: 'data-act="in" aria-label="zoom in"' })}${button('', { ic: 'down', cls: 'chev', attrs: 'data-act="zoommenu" aria-label="zoom options"' })}<span class="zoomv" data-zoomv hidden></span></div></div>`;
    const canvas = root.querySelector('.canvas');
    const img = canvas.querySelector('img');
    let hideControls;
    const fullscreen = () => Boolean(root.closest('.tile[data-fullscreen]'));
    function revealControls() {
      root.dataset.revealControls = '';
      clearTimeout(hideControls);
      hideControls = setTimeout(() => { delete root.dataset.revealControls; }, 2000);
    }
    function toggleFullscreen() {
      win.toggleFullscreen?.();
      canvas.focus({ preventScroll: true });
      if (fullscreen()) revealControls();
    }

    let path = null;
    let view = { scale: 1, fit: true, x: 0, y: 0, rot: 0 };
    const siblings = () => {
      try { return vfs.list(Vfs.dirname(path)).filter((e) => e.type === 'file' && IMAGES.includes(Vfs.ext(e.name))).map((e) => e.path); } catch { return [path]; }
    };

    function fitScale() {
      const rotated = view.rot % 180 !== 0;
      const [w, h] = rotated ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
      if (!w || !h) return 1;
      return Math.min(canvas.clientWidth / w, canvas.clientHeight / h, 1);
    }
    function paint() {
      if (view.fit) { view.scale = fitScale(); view.x = 0; view.y = 0; }
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      img.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.rot}deg) scale(${view.scale}) translate(${-w / 2}px, ${-h / 2}px)`;
      canvas.classList.toggle('zoomed', !view.fit && view.scale > fitScale());
      root.querySelector('[data-zoomv]').textContent = `${Math.round(view.scale * 100)}%`;
      const sib = siblings();
      const i = sib.indexOf(path);
      root.querySelector('[data-act="prev"]').disabled = i <= 0;
      root.querySelector('[data-act="next"]').disabled = i < 0 || i >= sib.length - 1;
    }
    // zoom about a point in the canvas (canvas-local, from its centre)
    function zoomTo(scale, at = { x: 0, y: 0 }) {
      const s = Math.max(fitScale() * 0.5, Math.min(scale, 8));
      const k = s / view.scale;
      view.x = at.x - (at.x - view.x) * k;
      view.y = at.y - (at.y - view.y) * k;
      view.scale = s;
      view.fit = false;
      paint();
    }
    const centre = (e) => { const p = localPoint(canvas, e); return { x: p.x - canvas.clientWidth / 2, y: p.y - canvas.clientHeight / 2 }; };

    function load(p) {
      let st;
      try { st = vfs.stat(p); } catch { return showMissing(p); }
      path = st.path;
      view = { scale: 1, fit: true, x: 0, y: 0, rot: 0 };
      img.src = st.url ?? `data:image/svg+xml;utf8,${encodeURIComponent(vfs.read(st.path))}`;
      img.decode().then(paint, () => toast(root, 'Could not load the image'));
      root.querySelector('[data-title]').innerHTML = `${esc(st.name)}`;
      win.setTitle(st.name);
    }
    function showMissing(p) {
      path = p;
      img.removeAttribute('src');
      root.querySelector('[data-title]').textContent = 'Image Viewer';
      if (!canvas.querySelector('.g-status')) canvas.insertAdjacentHTML('beforeend', `<div class="g-status" style="position:absolute;inset:0;color:#fff">${icon('image')}<div class="title-2">${p ? 'Image Not Found' : 'View Images'}</div><div class="dim">${p ? esc(vfs.pretty(p)) : 'open a picture from files'}</div>${button('Open Pictures', { cls: 'pill suggested', attrs: 'data-act="pictures"' })}</div>`);
    }
    const step = (d) => { const sib = siblings(); const i = sib.indexOf(path) + d; if (i >= 0 && i < sib.length) load(sib[i]); };

    function properties() {
      const st = vfs.stat(path);
      dialog(root, { heading: st.name, sheet: true, extra: `<div class="g-list" style="text-align:left;margin-top:12px">
        <div class="g-row"><div class="text"><span class="subtitle">Dimensions</span><span>${img.naturalWidth} × ${img.naturalHeight}</span></div></div>
        <div class="g-row"><div class="text"><span class="subtitle">Location</span><span>${esc(vfs.pretty(Vfs.dirname(path)))}</span></div></div>
        <div class="g-row"><div class="text"><span class="subtitle">Modified</span><span>${new Date(st.mtime).toLocaleString('en-GB')}</span></div></div></div>` });
    }

    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act], [data-close]');
      if (!t) return;
      if (t.dataset.close != null) return win.close();
      ({
        prev: () => step(-1), next: () => step(1), rotate: () => { view.rot = (view.rot + 90) % 360; paint(); },
        in: () => zoomTo(view.scale * 1.25), out: () => zoomTo(view.scale / 1.25), info: properties,
        files: () => desktop.open('files', { path: path ? Vfs.dirname(path) : '~/Pictures' }),
        fullscreen: toggleFullscreen,
        // loupe's editor crops and rotates; here, rotate (r) is what it does
        crop: () => popoverMenu(root, t, [
          { label: 'Rotate Clockwise', accel: 'R', action: () => { view.rot = (view.rot + 90) % 360; paint(); } },
          { label: 'Rotate Counter-Clockwise', action: () => { view.rot = (view.rot + 270) % 360; paint(); } },
        ]),
        zoommenu: () => popoverMenu(root, t, [
          { label: `${Math.round(view.scale * 100)}%`, disabled: true },
          'sep',
          { label: 'Zoom Out', accel: '−', action: () => zoomTo(view.scale / 1.25) },
          { label: 'Best Fit', accel: '0', action: () => { view.fit = true; paint(); } },
          { label: 'Original Size', accel: '1', action: () => zoomTo(1) },
        ]),
        pictures: () => desktop.open('files', { path: '~/Pictures/Wallpapers' }),
        menu: () => popoverMenu(root, t, [
          { label: 'Show in Files', action: () => desktop.open('files', { path: Vfs.dirname(path) }) },
          { label: 'Set as Background', action: () => { const n = Vfs.basename(path).replace(/\.\w+$/, ''); if (desktop.setWallpaper) desktop.setWallpaper(n); else toast(root, 'the desktop has no setWallpaper yet'); } },
          'sep',
          { label: 'Best Fit', accel: '0', action: () => { view.fit = true; paint(); } },
          { label: 'Original Size', accel: '1', action: () => zoomTo(1) },
          'sep',
          { label: 'About Image Viewer', action: () => dialog(root, { heading: 'Image Viewer', body: 'loupe, drawn in the concept on adwaita.css and libagartha.' }) },
        ]),
      })[t.dataset.act]?.();
    });
    root.addEventListener('pointermove', () => { if (fullscreen()) revealControls(); });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(view.scale * Math.exp(-e.deltaY * 0.0025), centre(e)); }, { passive: false });
    canvas.addEventListener('dblclick', (e) => { if (e.target.closest('.g-button')) return; if (view.fit) zoomTo(1, centre(e)); else { view.fit = true; paint(); } });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.g-button') || view.fit) return;
      canvas.focus();
      const o = localPoint(canvas, e);
      const start = { x: view.x, y: view.y };
      canvas.classList.add('drag');
      canvas.setPointerCapture(e.pointerId);
      canvas.onpointermove = (ev) => { const p = localPoint(canvas, ev); view.x = start.x + p.x - o.x; view.y = start.y + p.y - o.y; paint(); };
      canvas.onpointerup = () => { canvas.onpointermove = null; canvas.classList.remove('drag'); };
    });
    canvas.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && fullscreen()) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      const used = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), '+': () => zoomTo(view.scale * 1.25), '=': () => zoomTo(view.scale * 1.25), '-': () => zoomTo(view.scale / 1.25),
        0: () => { view.fit = true; paint(); }, 1: () => zoomTo(1), r: () => { view.rot = (view.rot + 90) % 360; paint(); } }[e.key];
      if (used) { used(); e.preventDefault(); e.stopPropagation(); }
    });
    const ro = new ResizeObserver(() => paint());
    ro.observe(canvas);
    const off = vfs.on(({ type, path: p, from }) => {
      if (type === 'move' && from === path) { path = p; root.querySelector('[data-title]').textContent = Vfs.basename(p); win.setTitle(Vfs.basename(p)); }
    });

    const p = ctx.args.path ?? ctx.args.file;
    if (p) load(vfs.normalize(p)); else showMissing(null);
    return {
      focus() { canvas.focus({ preventScroll: true }); },
      destroy() { clearTimeout(hideControls); ro.disconnect(); off(); },
    };
  },
};
