// libagartha's sliding selection (2026-12-08, the owner: "let's add animations for changing list selection items like
// the tab bar or the left hand or middle list panes in the file explorer"). one lit plate per list carries the
// selection and moves between rows on the small spring, instead of one row's fill going out as another's comes on.
//
// how it works: watch a stable root (the nav, the tab strip, the view's scroller) for aria-selected changes, including
// re-renders that replace the rows. with one row selected, the plate springs to it (x, y, w, h) and the row's own fill
// is switched off (data-slid); the plate copies that fill, read off the row just before, so it looks as each app
// already draws it, focused or not. with none or several selected, the plate fades out and the rows draw their own
// fills. css shows the plate only under libagartha's sliding-selection, so the toggle is pure css.
//
// port: a gtk widget can't slide its rows' backgrounds, so this is libagartha code, not css: a selection-follower
// drawn under gtklistview / gtkstackswitcher / adwtabbar rows (a snapshot child behind them), driven by
// adw_spring_animation with the shell's small spring. listed as such in docs/porting.md terms: a concept that needs
// code, not a theme.
import { Spring } from '../spring.js';
import tokens from '../../../tokens/agartha.json';

const all = new Set();

/** follow the selection under root. target(row) gives the element the plate covers (default: the row itself), or a list
 * of them for a selection drawn in several shapes (the grid's icon plate and name pill): one plate each, sliding together */
export function slideSelection(root, { target = (r) => r } = {}) {
  const s = { root, target, lanes: [], raf: 0, last: 0 };
  const obs = new MutationObserver(() => update(s));
  obs.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
  all.add(s);
  update(s);
  return { refresh: () => update(s, true), destroy: () => { obs.disconnect(); all.delete(s); s.lanes.forEach((l) => l.plate.remove()); cancelAnimationFrame(s.raf); } };
}

/** re-read the fills (after a window's focus changes, say) */
export function refreshSlides() { for (const s of all) update(s, true); }

function rectIn(el, parent) {
  let x = 0, y = 0;
  for (let e = el; e && e !== parent; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; if (!parent.contains(e.offsetParent)) break; }
  return [x, y, el.offsetWidth, el.offsetHeight];
}

function lane(s, i) {
  if (!s.lanes[i]) {
    const plate = document.createElement('div');
    plate.className = 'la-slide';
    plate.setAttribute('aria-hidden', 'true');
    plate.style.display = 'none'; // shown by libagartha.css only while sliding-selection is on
    s.lanes[i] = { plate, parent: null, slid: null, spring: null };
  }
  return s.lanes[i];
}

function update(s, restyle = false) {
  const rows = [...s.root.querySelectorAll('[aria-selected="true"]')];
  const t = rows.length === 1 ? s.target(rows[0]) : null;
  const shapes = (t ? (Array.isArray(t) ? t : [t]) : []).filter((x) => x?.isConnected);
  for (let i = 0; i < Math.max(shapes.length, s.lanes.length); i++) {
    const L = lane(s, i), one = shapes[i];
    if (one) {
      const parent = one.offsetParent && s.root.contains(one.offsetParent) ? one.offsetParent : s.root;
      if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
      parent.style.isolation = 'isolate';
      // a new list under the same root (a re-render) keeps the plate where it was, so it slides; a different kind of
      // list (grid to list view) starts it in place
      const continues = L.spring && L.parent && (L.parent === parent || L.parent.className === parent.className);
      if (L.plate.parentNode !== parent) parent.prepend(L.plate);
      L.parent = parent;
      if (L.slid !== one || restyle) {
        L.slid?.removeAttribute('data-slid');
        one.removeAttribute('data-slid');
        const cs = getComputedStyle(one);
        Object.assign(L.plate.style, { backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage, boxShadow: cs.boxShadow,
          borderRadius: cs.borderRadius });
        one.setAttribute('data-slid', '');
        L.slid = one;
      }
      const r = rectIn(one, parent);
      if (!continues) L.spring = new Spring({ value: [...r, 0], ...tokens.motion.small });
      L.spring.retarget([...r, 1]);
    } else {
      L.slid?.removeAttribute('data-slid');
      L.slid = null;
      if (L.spring) { const v = L.spring.target; L.spring.retarget([v[0], v[1], v[2], v[3], 0]); }
    }
  }
  if (s.lanes.some((l) => l.spring) && !s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame((t) => frame(s, t)); }
}

function frame(s, now) {
  const dt = Math.min(0.05, (now - s.last) / 1000); s.last = now;
  let moving = false;
  for (const L of s.lanes) {
    if (!L.spring) continue;
    L.spring.advance(dt / (globalThis.__laSlowmo || 1)); // a concept's ?slowmo, to look at the motion frame by frame
    const [x, y, w, h, o] = L.spring.value;
    Object.assign(L.plate.style, { transform: `translate(${x}px, ${y}px)`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px`,
      opacity: String(Math.max(0, Math.min(1, o))) });
    moving ||= L.spring.running;
  }
  s.raf = moving ? requestAnimationFrame((t) => frame(s, t)) : 0;
}
