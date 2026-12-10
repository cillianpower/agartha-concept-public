// simulated screens at their real logical size.
//
// a screen is drawn as a box exactly its logical width and height in css px, then scaled to fit the window. on the
// macbook (where one css px is one logical px at the default "looks like 1728x1117"), "true size" in a full-screen
// browser shows the 16-inch's screen 1:1. several screens side by side stand in for a desk with a monitor; a phone-sized
// one for the small views.
import mbp16 from '../../tokens/hardware/macbook-pro-16.json';
import { hosted } from './host.js';

// panel px → logical px at the panel's scale. the notch and corners come from the measured file, never re-guessed.
function fromHardware(hw, scale) {
  return {
    id: 'macbook-pro-16',
    label: 'macbook pro 16″',
    width: hw.panel.width / scale,
    height: hw.panel.height / scale,
    scale,
    refreshHz: hw.panel.refresh_hz,
    notch: {
      width: hw.notch.width / scale,
      height: hw.notch.height / scale,
      radius: hw.notch.bottom_corner.radius / scale,
    },
    cornerRadius: hw.top_corners.radius / scale,
  };
}

export const SCREENS = {
  'macbook-pro-16': fromHardware(mbp16, 2),
  // the framework's panel and the external monitor are not measured yet: placeholders until agartha's
  // config/hardware has files for them. agartha's desktop runs the framework at scale 1.5.
  'framework-13': { id: 'framework-13', label: 'framework 13 (unmeasured)', width: 2256 / 1.5, height: 1504 / 1.5, scale: 1.5, cornerRadius: 0 },
  'monitor-4k': { id: 'monitor-4k', label: '27″ 4k at 1.5 (unmeasured)', width: 3840 / 1.5, height: 2160 / 1.5, scale: 1.5, cornerRadius: 0 },
  phone: { id: 'phone', label: 'phone (generic, 390×844)', width: 390, height: 844, scale: 3, cornerRadius: 47 },
};

// inter display, the shell's and gtk's face, from src/fonts (the vm's own files): the mac doesn't have it installed, and
// without these every "Inter Display" rule fell back to the system face (found 2026-12-07).
const INTER = [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold']].map(([w, n]) =>
  `@font-face { font-family: "Inter Display"; font-weight: ${w}; font-display: block;
  src: local("Inter Display ${n}"), local("InterDisplay-${n}"),
  url("${new URL(`../fonts/inter-display/InterDisplay-${n}.ttf`, import.meta.url)}") format("truetype"); }`).join('\n');

// inter, variable, with its optical-size axis (the owner, 2026-12-08, taste/intermediate-1: "I like inter, variable,
// better"). the latin subset from fontsource, OFL; libagartha's inter-variable switch sets it as the face.
const INTER_VAR = `@font-face { font-family: "Inter Var"; font-style: normal; font-weight: 100 900; font-display: block;
  src: url("${new URL('../fonts/inter-variable/Inter-opsz.woff2', import.meta.url)}") format("woff2-variations"); }`;

const css = `
${INTER}
${INTER_VAR}
.stage { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; gap: 40px;
  background: #111; overflow: hidden; }
.stage[data-true-size] { align-items: flex-start; justify-content: flex-start; gap: 0; }
.screen-wrap { position: relative; flex: none; }
.screen { position: absolute; top: 0; left: 0; transform-origin: 0 0; overflow: hidden; background: #000;
  font-family: var(--ui-font, "Inter Display", Inter, system-ui, sans-serif); color: #f5f5f8; }
.screen-label { position: absolute; top: -22px; left: 0; font: 12px system-ui; color: #888; white-space: nowrap; }
.stage[data-true-size] .screen-label { display: none; }
.housing { position: absolute; top: 0; left: 50%; transform: translateX(-50%); background: #000; z-index: 1000; pointer-events: none; }
/* the concave flare where the notch meets the bezel: a black fillet, drawn beside the housing. not in the measured file (see notes) */
.glass-corner { position: absolute; top: 0; width: var(--c); height: var(--c); z-index: 1000; pointer-events: none; }
.glass-corner.l { left: 0; background: radial-gradient(circle var(--c) at 100% 100%, transparent calc(var(--c) - 0.5px), #000 var(--c)); }
.glass-corner.r { right: 0; background: radial-gradient(circle var(--c) at 0 100%, transparent calc(var(--c) - 0.5px), #000 var(--c)); }
.flare { position: absolute; top: 0; width: var(--f); height: var(--f); pointer-events: none; }
.flare.l { left: calc(var(--f) * -1); background: radial-gradient(circle var(--f) at 0 100%, transparent calc(var(--f) - 0.5px), #000 var(--f)); }
.flare.r { right: calc(var(--f) * -1); background: radial-gradient(circle var(--f) at 100% 100%, transparent calc(var(--f) - 0.5px), #000 var(--f)); }
`;

// on the mac host (src/lib/host.js) the window is the screen: one full-bleed element at the window's size, scale 1 (a
// css px is a point there), no frame or label. the drawn housing follows the centre of the window. other screens don't exist
// in that mode: test a desk with the browser stage.
// the notch housing, black, on top of the screen, with the concave flare where it meets the bezel (always there: the owner's
// photos, 2026-12-03). the flare is not in the measured file. it was 8 logical (from the photo); the owner, 2026-12-03:
// "concave top corners too big", so 4 now, a stand-in until a head-on photo. the bottom corner is the measured 10 (the
// owner: "might be ok, maybe a little rounded"); setHousing() tries others without touching the tokens.
export const FLARE = 4;
export function setHousing(el, { flare, radius } = {}) {
  const h = el.querySelector(':scope > .housing');
  if (!h) return;
  if (flare != null) h.style.setProperty('--f', `${flare}px`);
  if (radius != null) h.style.borderRadius = `0 0 ${radius}px ${radius}px`;
}
function drawHousing(el, screen, flare) {
  const h = document.createElement('div');
  h.className = 'housing';
  Object.assign(h.style, {
    width: `${screen.notch.width}px`,
    height: `${screen.notch.height}px`,
    borderRadius: `0 0 ${screen.notch.radius}px ${screen.notch.radius}px`,
  });
  h.style.setProperty('--f', `${flare}px`);
  {
    for (const side of ['l', 'r']) {
      const f = document.createElement('div');
      f.className = `flare ${side}`;
      h.append(f);
    }
  }
  el.append(h);
}

export function drawCorners(el, r) {
  for (const side of ['l', 'r']) {
    const c = document.createElement('div');
    c.className = `glass-corner ${side}`;
    c.style.setProperty('--c', `${r}px`);
    el.append(c);
  }
}

function mountFullBleed(host, id, { flare = FLARE } = {}) {
  host.classList.add('stage');
  host.replaceChildren();
  const screen = { ...SCREENS[id], width: innerWidth, height: innerHeight, scale: 1 };
  const el = document.createElement('div');
  el.className = 'screen';
  el.dataset.screen = id;
  Object.assign(el.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', transform: 'none', borderRadius: '0' });
  host.append(el);
  if (screen.notch) drawHousing(el, screen, flare);
  addEventListener('resize', () => Object.assign(screen, { width: innerWidth, height: innerHeight }));
  return [{ screen, el, wrap: el }];
}

// mount(stage element, ['macbook-pro-16', …], { trueSize }) → [{ screen, el }]: draw your concept into each el, in
// logical px. the notch housing is drawn on top, click-through, as the hardware would hide what's under it.
// reserve: { left, bottom } css px kept free of the screen (for a page's own controls beside it).
export function mount(host, ids, { trueSize = false, showHousing = true, flare = FLARE, reserve = {} } = {}) {
  if (!document.getElementById('stage-css')) {
    const style = document.createElement('style');
    style.id = 'stage-css';
    style.textContent = css;
    document.head.append(style);
  }
  if (hosted) return mountFullBleed(host, ids[0], { flare });
  host.classList.add('stage');
  host.toggleAttribute('data-true-size', trueSize);
  host.style.paddingLeft = `${reserve.left ?? 0}px`;
  host.style.paddingBottom = `${reserve.bottom ?? 0}px`;
  host.replaceChildren();
  const mounted = ids.map((id) => {
    const screen = SCREENS[id];
    const wrap = document.createElement('div');
    wrap.className = 'screen-wrap';
    const el = document.createElement('div');
    el.className = 'screen';
    el.dataset.screen = id;
    Object.assign(el.style, {
      width: `${screen.width}px`,
      height: `${screen.height}px`,
    });
    // the glass's top corners are drawn as black pieces over the screen, not as a rounded clip: chrome clips a
    // backdrop-filter only to its clip-path's bounding box when an ancestor clips with rounded corners (found
    // 2026-12-03), which broke the shell's blur. the bezel covers those corners on the real screen too.
    if (screen.cornerRadius) drawCorners(el, screen.cornerRadius);
    if (screen.notch && showHousing) drawHousing(el, screen, flare);
    const label = document.createElement('div');
    label.className = 'screen-label';
    label.textContent = `${screen.label} · ${screen.width}×${screen.height} logical @${screen.scale}x`;
    wrap.append(label, el);
    host.append(wrap);
    return { screen, el, wrap };
  });

  const fit = () => {
    if (trueSize) {
      for (const m of mounted) {
        m.el.style.transform = 'none';
        Object.assign(m.wrap.style, { width: `${m.screen.width}px`, height: `${m.screen.height}px` });
      }
      return;
    }
    const pad = 80;
    const totalW = mounted.reduce((s, m) => s + m.screen.width, 0) + 40 * (mounted.length - 1);
    const maxH = Math.max(...mounted.map((m) => m.screen.height));
    const k = Math.min((innerWidth - (reserve.left ?? 0) - pad) / totalW, (innerHeight - (reserve.bottom ?? 0) - pad) / maxH, 1);
    for (const m of mounted) {
      m.el.style.transform = `scale(${k})`;
      Object.assign(m.wrap.style, { width: `${m.screen.width * k}px`, height: `${m.screen.height * k}px` });
    }
  };
  fit();
  addEventListener('resize', fit);
  return mounted;
}
