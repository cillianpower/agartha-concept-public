// the pointer's plate: what the ipad's cursor does well, kept beside the arrow. the owner, 2026-12-08: "we should also
// consider adopting some of the cool stuff from the ipad's cursor, such as element shape highlighting, good for ui
// discoverability. while maybe we should not replace the point style cursor entirely (as it gets confusing if hovering
// over large buttons), with sufficiently dense ui, the ipad cursor could be really useful" (after
// github.com/SpyC0der77/ipados-cursor-nextjs).
//
// so the arrow stays, and the hover highlight becomes one lit plate per screen that takes the hovered control's shape
// (its bounds and its border-radius, so it is aware of the corner it fills) and moves from control to control instead
// of each control lighting on its own: the control's bounds show before the click (agartha rule 13, hover reveals
// bounds), and the motion says where the pointer's attention went. differences from the ipad's, on purpose:
// - no dot at rest: the arrow is the cursor. the plate grows out of the pointer's position on the first control and
//   folds back into it on leaving
// - agartha's springs (the small one, critically damped): the reference's overshooting curve breaks spec/motion.md
// - large targets (wider than 420 or taller than 40: a full-width list row, a card) keep their own hover and get no
//   plate, the owner's caveat
// - magnetism only for small controls (an icon button), 8% of the pointer's offset from the centre, at most 2 px
// - the light inside the plate follows the pointer (the reference's lighting), additive, so text stays as it is
//
// port: qt quick in the shell (one Rectangle per layer-shell surface following the hovered item's geometry and radius
// on the small spring). in gtk apps it would be libagartha code drawing under the hovered widget, as the sliding
// selection would; a single plate across apps is the compositor's job and is out of scope for niri today.
import { Spring } from '../spring.js';
import tokens from '../../../tokens/agartha.json';
import './plate.css';

export const TARGETS = [
  '.g-button', '.g-navrow', '.g-menuitem', '.crumb', '.tabbar .tab', '.tabbar .newtab', '.files .item', '.g-list .activatable',
  '.bar .item', '.ag-pills button', '.ag-row', '.ag-small', '.ag-round', '.ag-chip', '.ag-month-head .chev', '.ag-row .chev', '.ag-slider .chev',
  '.launcher .apps button', '.media-transport button', '.zb-nav button', '.zb-tab', '.zb-newtab', '.zb-pins button',
  '.wbtns i', '.cc-tile', '.cc-choice', '.dock button', '[data-plate]',
].join(', ');
const MAX_W = 420, MAX_H = 40, SMALL = 40, PULL = 0.08, PULL_MAX = 2;

/** give a screen element its plate. returns { destroy } */
export function pointerPlate(root) {
  const plate = document.createElement('div');
  plate.className = 'pointer-plate';
  plate.setAttribute('aria-hidden', 'true');
  root.append(plate);
  const spring = new Spring({ value: [0, 0, 0, 0, 0], ...tokens.motion.small });
  const pulls = new Map(); // element → its magnetism spring [dx, dy]
  let target = null, ptr = [0, 0], raf = 0, last = 0, radius = '5px';

  const scale = () => root.getBoundingClientRect().width / root.offsetWidth || 1;
  const local = (x, y) => { const r = root.getBoundingClientRect(), k = scale(); return [(x - r.left) / k, (y - r.top) / k]; };
  const rectOf = (el) => { const r = el.getBoundingClientRect(), o = root.getBoundingClientRect(), k = scale(); return [(r.left - o.left) / k, (r.top - o.top) / k, r.width / k, r.height / k]; };

  function pick(el) {
    if (!el || !root.contains(el) || el.closest('[disabled], [aria-disabled=true], .pointer-plate, [data-no-plate]')) return null;
    const [, , w, h] = rectOf(el);
    return w > 0 && h > 0 && w <= MAX_W && h <= MAX_H ? el : null;
  }
  function pullOf(el) {
    if (!pulls.has(el)) pulls.set(el, new Spring({ value: [0, 0], ...tokens.motion.small }));
    return pulls.get(el);
  }
  function aim() {
    if (target) {
      const [x, y, w, h] = rectOf(target);
      const small = w <= SMALL && h <= SMALL;
      const p = pullOf(target);
      const dx = small ? Math.max(-PULL_MAX, Math.min(PULL_MAX, (ptr[0] - (x + w / 2)) * PULL)) : 0;
      const dy = small ? Math.max(-PULL_MAX, Math.min(PULL_MAX, (ptr[1] - (y + h / 2)) * PULL)) : 0;
      p.retarget([dx, dy]);
      // the rect measured includes the pull already applied; take it out so the plate aims at where it is going
      const [ax, ay] = p.value;
      spring.retarget([x - ax + dx, y - ay + dy, w, h, 1]);
    } else {
      const v = spring.target;
      spring.retarget([ptr[0] - 3, ptr[1] - 3, 6, 6, 0]); // fold back into the pointer
      void v;
    }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    spring.advance(dt);
    let moving = spring.running;
    for (const [el, p] of pulls) {
      p.advance(dt);
      el.style.translate = Math.abs(p.value[0]) + Math.abs(p.value[1]) > 0.01 ? `${p.value[0]}px ${p.value[1]}px` : '';
      if (!p.running && el !== target) { el.style.translate = ''; pulls.delete(el); } else moving ||= p.running;
    }
    const [x, y, w, h, o] = spring.value;
    Object.assign(plate.style, { transform: `translate(${x}px, ${y}px)`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px`,
      opacity: String(Math.max(0, Math.min(1, o))), borderRadius: radius,
      '--lx': `${ptr[0] - x}px`, '--ly': `${ptr[1] - y}px` });
    plate.style.setProperty('--lx', `${ptr[0] - x}px`);
    plate.style.setProperty('--ly', `${ptr[1] - y}px`);
    raf = moving ? requestAnimationFrame(frame) : 0;
  }
  function move(e) {
    ptr = local(e.clientX, e.clientY);
    const next = pick(e.target.closest?.(TARGETS));
    if (next !== target) {
      target?.removeAttribute('data-plated');
      if (next) {
        // from nothing, grow out of the pointer
        if (!target && spring.value[4] < 0.05) spring.snapTo([ptr[0] - 3, ptr[1] - 3, 6, 6, 0]);
        radius = getComputedStyle(next).borderRadius || '5px';
        if (radius === '0px') radius = '4px';
        next.setAttribute('data-plated', '');
      }
      target = next;
    }
    aim();
  }
  const leave = () => { target?.removeAttribute('data-plated'); target = null; aim(); };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerleave', leave);
  root.addEventListener('pointerdown', () => { if (target) plate.toggleAttribute('data-press', true); });
  addEventListener('pointerup', () => plate.removeAttribute('data-press'));
  return { destroy() { root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', leave); plate.remove(); cancelAnimationFrame(raf); } };
}
