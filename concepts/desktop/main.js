// the desktop: the one artefact the mockups are built on (the owner, 2026-12-03). on the 16-inch's notch strip:
// - agartha's shell as one surface (src/lib/shell-shape.js): the bar, the control centre flush with the right edge and
//   filleted into it, the launcher grown out of the notch. shared wallpaper blur; the shadow and focus ring
//   only while the shell has focus.
// - niri's layout (src/lib/niri.js) on niri's springs, with the overview. windows sample the same blurred wallpaper.
//   the apps are drawn as the desktop configures them (ghostty, zen, nautilus).
// - beside the screen: the keys and gestures as buttons (hidden in the host, where the real ones are).
// - from the apps concept (2026-12-08): libagartha's reactive aqua (bare, compact header bars, focus with depth, the
//   sliding selection), no window buttons, ghostty's tabs (apps/terminal/tabs.js).
// - from intermediate 1 (2026-12-08): shell surfaces are glass while summoned and flat blur while idle
//   (src/lib/shell-lens.js); glass is otherwise touch (the pointer's plate); a dock out of the bottom edge, an option and
//   off; inter, variable, as the face (libagartha's inter-variable, to confirm in the type lab).
// - round 1, liveable (2026-12-09): on the mac's own page the local bridge (bridge/server.mjs, src/lib/bridge.js) gives
//   the terminal a real pty, files and the editor the home folder, the bar and the control centre the mac's state, and
//   the browser real web. ?fresh, ?mock, captures and anything not on this machine run on the mocks, as before.
//   the note hotkey (mod+n) drops a note pinned to the moment into the round's file, and a usage log is kept beside it
//   (src/lib/usage.js). the comparison switches were culled to their defaults; the edge tabs are parked.
// stand-ins, not decisions: the apps' contents, the stats' values, the glyphs, the control centre's width (360), the
// launcher's width (520), and the blur's radius (niri's dual kawase isn't a gaussian).
import tokens from '../../tokens/agartha.json';
import { wallNames, wallPalettes, wallUrl, isTestWall } from './walls/index.js';
import { Spring, drive, critical } from '../../src/lib/spring.js';
import { mount, setHousing, drawCorners, FLARE, SCREENS as STAGE_SCREENS } from '../../src/lib/stage.js';
import { reviewPanel } from '../../src/lib/review.js';
import { hosted } from '../../src/lib/host.js';
import { Niri } from '../../src/lib/niri.js';
import { shellPath } from '../../src/lib/shell-shape.js';
import { createPanel } from './shell/panel.js';
import { AGARTHA_CC_W } from './shell/agartha.js';
import { MODES, keyFor, compactHtml, expandedHtml, cheatHtml } from './shell/modes.js';
import { search as launcherSearch } from './shell/launcher.js';
import { APPS, appFor } from './apps/index.js';
import { load as loadHome, persist as persistHome, reset as resetHome } from './home.js';
import { Vfs } from '../../src/lib/vfs.js';
import { applyToolkit, DEFAULT as TOOLKIT } from '../../src/lib/gtk/libagartha.js';
import { refreshSlides } from '../../src/lib/gtk/slide.js';
import './shell/aqua.css';
import { pointerPlate } from '../../src/lib/pointer/plate.js';
import { shellLens } from '../../src/lib/shell-lens.js';
import { brailleDither } from '../../src/lib/braille-dither.js';
import { connectBridge } from '../../src/lib/bridge.js';
import { BridgeVfs } from '../../src/lib/bridge-vfs.js';
import { usageLog } from '../../src/lib/usage.js';

const installedWallpaper = wallNames.includes(tokens.shell.wallpaper) ? tokens.shell.wallpaper : wallNames[0];

const params = new URLSearchParams(location.search);
const state = params.get('state'); // ?state=cc|launcher|overview opens one on load, for captures
let trueSize = params.has('true');
let slow = params.has('slow') && params.get('slow') !== '0';
const CC_W = 360; // the panel's width before it first opens; agartha's own is AGARTHA_CC_W
const LAUNCH_W = 520; // stand-in: the island's notification width (agartha visual.md, the notification centre)
const WORKSPACES = 3;

// the geometry is the agartha config as installed on the mac: radius 10 (config/niri/mac.kdl, the notch's corner) and
// gap 8 (the shell's niriLayoutGapsOverride). the installed shell has one fixed radius for everything (settings
// fixedRadius 10, read 2026-12-07), so panels take the window radius too. open: gap 8 against the glass's 20 isn't
// concentric (docs/sizes.md).
const AGARTHA_GEO = { r: tokens.radius.windowMac, gap: tokens.niri.gaps };
// corners (the owner, 2026-12-10): "i think flyouts should still use the notches exterior corner radii", and "the
// notch's outer corner radii should dominate in mac mode": every corner the shell draws is the notch's (10, its measured
// bottom corner): the flyouts', the island's, and the frame's inner corners where the bar turns down into the screen's
// sides. a screen with square corners (a monitor) is given the 16-inch's top corners, drawn by the shell
// (SCREEN_CORNER, after the screen is mounted), a proposal.
const geo = () => ({ r: AGARTHA_GEO.r, gap: AGARTHA_GEO.gap, pr: NOTCH_CORNER, pad: AGARTHA_GEO.r });

// niri's blur (tokens: passes 3, offset 2, saturation 1.3, brightness 0.7, contrast 0.8). dual kawase isn't a gaussian:
// the radius here is a stand-in, judged against agartha's own blur screenshots; judge the amount on niri.
const B = tokens.blur;
const SIGMA = 18;
const TONE_DARK = `saturate(${B.saturation}) brightness(${B.brightness}) contrast(${B.contrast})`;
// light mode's blur: agartha's tone is dark mode's ("light mode blur comes later", spec/shell.md); this lifts the
// white point instead of lowering it, a stand-in
const TONE_LIGHT = `saturate(${B.saturation}) brightness(1.08) contrast(${B.contrast})`;
let TONE = TONE_DARK;

// ?do=<action>&t=<seconds>: capture mode. the page settles at rest, performs one action, steps the springs exactly t
// seconds (120 Hz), draws that frame and stops.
const manual = params.has('t');
// the local bridge: this machine's own page, and not a capture (tools/cdp-frames.mjs sets agarthaCapture), unless
// ?real asks for it. ?fresh and ?mock keep the mock home and shell.
const capturing = !!globalThis.agarthaCapture && !params.has('real');
const mocked = params.has('fresh') || params.has('mock') || manual || capturing;
const bridge = mocked ? null : await connectBridge();
const usage = usageLog({ concept: 'desktop', off: manual || capturing });
let still = true; // the first layout snaps; after that, everything moves on springs

const host = document.getElementById('stage');
// ?screen=: the 16-inch (the default) or a display without a notch (the owner, 2026-12-08: "we should consider what to
// do on non-macbook displays that do not have notches also"), where the island is drawn by the shell (see the notch)
const SCREENS = ['macbook-pro-16', 'monitor-4k', 'framework-13'];
const SCREEN = SCREENS.includes(params.get('screen')) ? params.get('screen') : 'macbook-pro-16';
const [{ screen: mac, el }] = mount(host, [SCREEN], { trueSize, reserve: hosted ? {} : { left: 220 } });
el.toggleAttribute('data-notchless', !mac.notch);
// a square-cornered screen gets the 16-inch's corners, drawn at its top as the bezel draws them on the mac: the shell's
// frame rounds the screen, so the surfaces in it have a corner to be concentric with. a proposal, not a decision
const FRAME_CORNER = STAGE_SCREENS['macbook-pro-16'].cornerRadius;
const SCREEN_CORNER = mac.cornerRadius || FRAME_CORNER;
const NOTCH_CORNER = mac.notch?.radius ?? STAGE_SCREENS['macbook-pro-16'].notch.radius;
if (!mac.cornerRadius && !hosted) drawCorners(el, FRAME_CORNER);
el.dataset.island = 'glass'; // without a notch the island is glass in the bar (the black one was culled, 2026-12-09)
// the shell's look: libagartha's reactive aqua (shell/aqua.css, scoped by this attribute)
el.dataset.look = 'aqua';
// the pointer's plate (src/lib/pointer/plate.js)
el.dataset.pointer = 'plate';
pointerPlate(el);
// use the installed Ghostty material as the shared baseline for the shell and browser chrome.
el.style.setProperty('--installed-tint', tokens.ghostty.background);
el.style.setProperty('--material-opacity', tokens.ghostty.backgroundOpacity);
const W = mac.width;
const H = mac.height;
// the bar: the notch's strip on the mac; elsewhere the shell's bar with its insets (barSize 24 + 4 above and below: 32)
const BAR = mac.notch?.height ?? tokens.shell.barSize + 2 * tokens.shell.barInsetPadding;
el.style.setProperty('--screen-w', `${W}px`);
el.style.setProperty('--screen-h', `${H}px`);
el.style.setProperty('--bar-h', `${BAR}px`);

// the notch: the flare is stage.js's FLARE (4, after the owner, 2026-12-03: "concave top corners too big"), the
// bottom corner the measured 10. a head-on photo would still settle both.
const notchState = { flare: FLARE, radius: mac.notch?.radius ?? tokens.radius.windowMac };
setHousing(el, notchState);
el.style.setProperty('--notch-radius', `${notchState.radius}px`);
const NOTCH_W = mac.notch?.width ?? 0;

// fullscreen sits below the notch strip (mac-mode.md: "apps that fullscreen … fullscreen below the notch")
const niri = new Niri({ width: W, height: H, top: BAR, gap: geo().gap, workspaceCount: WORKSPACES, fullscreenTop: NOTCH_W ? BAR : 0 });

function applyGeometry() {
  const g = geo();
  for (const [k, v] of Object.entries({ '--r': g.r, '--pr': g.pr, '--pad': g.pad })) el.style.setProperty(k, `${v}px`);
  niri.gap = g.gap;
}
// niri's focus ring and shadows, from agartha's config (tokens.niri): a 0.5 ring at 40%, the shadow full or faint
const RING = tokens.niri.focusRing;
const SHADOW_FULL = 0x77 / 255; // niri's default shadow colour, #0007
const SHADOW_FAINT = parseInt(tokens.niri.shadow.inactiveColor.slice(7, 9), 16) / 255; // #00000028
el.style.setProperty('--ring-w', `${RING.width}px`);
el.style.setProperty('--installed-ring', RING.activeColor);
el.style.setProperty('--blur', `${SIGMA}px`);
el.style.setProperty('--tone', TONE);
el.style.setProperty('--notch-w', `${NOTCH_W}px`);
applyGeometry();

// ---- glyphs: stand-ins drawn here (agartha's are its own font; never copy sf symbols) ----
const G = {
  speaker: '<path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" fill="currentColor"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  sun: '<circle cx="8" cy="8" r="2.8" fill="currentColor"/><g stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/></g>',
  wifi: '<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M6.2 11a2.6 2.6 0 0 1 3.6 0"/></g><circle cx="8" cy="13" r="1" fill="currentColor"/>',
  bt: '<path d="M4.5 4.8l7 6.2-3.5 3V2l3.5 3-7 6.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>',
  out: '<rect x="4" y="1.5" width="8" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="4.6" r=".9" fill="currentColor"/>',
  mic: '<rect x="5.8" y="1.5" width="4.4" height="8" rx="2.2" fill="currentColor"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  moon: '<path d="M13 9.8A5.5 5.5 0 0 1 6.2 3a5.5 5.5 0 1 0 6.8 6.8z" fill="currentColor"/>',
  contrast: '<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor"/>',
  chev: '<path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  sliders: '<g fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="5" cy="5.5" r="2.4"/><circle cx="11" cy="10.5" r="2.4"/><path d="M7.4 5.5h6M2 10.5h6.6" stroke-linecap="round"/></g>',
  search: '<circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.4 10.4l3.6 3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  back: '<path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  bellLine: '<path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1.2 1.2H2.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.6 14a1.5 1.5 0 0 0 2.8 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  bell: '<path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1.2 1.2H2.8z" fill="currentColor"/><path d="M6.6 14a1.5 1.5 0 0 0 2.8 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  lock: '<rect x="3.2" y="7" width="9.6" height="7.2" rx="1.6" fill="currentColor"/><path d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  check: '<path d="M3.5 8.3l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  headphones: '<path d="M2.8 10V8a5.2 5.2 0 0 1 10.4 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="2" y="9" width="3.2" height="5" rx="1.2" fill="currentColor"/><rect x="10.8" y="9" width="3.2" height="5" rx="1.2" fill="currentColor"/>',
  keyboard: '<rect x="1.5" y="4" width="13" height="8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M4 6.8h1M7.5 6.8h1M11 6.8h1M5 9.4h6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  mouse: '<rect x="4.2" y="1.8" width="7.6" height="12.4" rx="3.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4v2.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  monitor: '<rect x="1.5" y="2.5" width="13" height="8.5" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 14h5M8 11v3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  file: '<path d="M4 1.8h5l3 3v9.4H4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M9 1.8v3h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  more: '<g fill="currentColor"><circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/></g>',
  battery: '<rect x="1.5" y="4.5" width="11.5" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="3" y="6" width="6.5" height="4" rx=".8" fill="currentColor"/><path d="M14.3 6.8v2.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  play: '<path d="M5 3.2v9.6l7.6-4.8z" fill="currentColor"/>',
  pause: '<rect x="4" y="3" width="2.8" height="10" rx=".8" fill="currentColor"/><rect x="9.2" y="3" width="2.8" height="10" rx=".8" fill="currentColor"/>',
  previousTrack: '<path d="M4 3v10M12 3.5 6 8l6 4.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  nextTrack: '<path d="M12 3v10M4 3.5 10 8l-6 4.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  inbox: '<path d="M2 9.5l1.8-6h8.4l1.8 6V13H2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M2 9.5h3.2l.8 1.6h4l.8-1.6H14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  wifiOff: '<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M6.2 11a2.6 2.6 0 0 1 3.6 0"/><path d="M2.5 2.5l11 11"/></g>',
  btOff: '<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 4.8l7 6.2-3.5 3V2l3.5 3-7 6.2"/><path d="M2.5 2.5l11 11"/></g>',
  user: '<circle cx="8" cy="5.6" r="2.9" fill="currentColor"/><path d="M2.6 14a5.4 5.4 0 0 1 10.8 0z" fill="currentColor"/>',
  window: '<rect x="1.8" y="3" width="12.4" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.8 6h12.4" stroke="currentColor" stroke-width="1.3"/>',
  clock: '<circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.6V8l2.3 1.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  minus: '<circle cx="8" cy="8" r="6" fill="currentColor"/><path d="M5 8h6" stroke="#000" stroke-opacity=".75" stroke-width="1.6" stroke-linecap="round"/>',
  awake: '<g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M2 5V2.8h2.2M11.8 2.8H14V5M14 11v2.2h-2.2M4.2 13.2H2V11"/></g><circle cx="8" cy="8" r="2.2" fill="currentColor"/>',
  cog: '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.6v2M8 12.4v2M1.6 8h2M12.4 8h2M3.5 3.5l1.4 1.4M11.1 11.1l1.4 1.4M3.5 12.5l1.4-1.4M11.1 4.9l1.4-1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="8" r="4.3" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  moon: '<path d="M12.6 10.2A5.4 5.4 0 0 1 5.8 3.4a5.4 5.4 0 1 0 6.8 6.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  restart: '<path d="M12.8 8a4.8 4.8 0 1 1-1.7-3.7M11.6 1.8v3h-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  power: '<path d="M8 2v5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4.6 4.4a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  pencil: '<path d="M3 13l.6-2.6 7.4-7.4 2 2-7.4 7.4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  trophy: '<path d="M4.8 2.5h6.4v3.6a3.2 3.2 0 0 1-6.4 0z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M4.8 3.6H2.6a2.2 2.2 0 0 0 2.4 2.6M11.2 3.6h2.2a2.2 2.2 0 0 1-2.4 2.6M8 9.3v2.6M5.4 13.5h5.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  history: '<path d="M3 8a5 5 0 1 0 1.5-3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M2.6 2.6v2.4H5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 5.4V8l1.8 1.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  cpu: '<rect x="4" y="4" width="8" height="8" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="6.3" y="6.3" width="3.4" height="3.4" rx=".6" fill="currentColor"/><path d="M6 2v2M10 2v2M6 12v2M10 12v2M2 6h2M2 10h2M12 6h2M12 10h2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  down: '<path d="M8 2.5v8M4.6 7.4L8 10.8l3.4-3.4M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  disk: '<rect x="2" y="8" width="12" height="5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 8l1.6-4.2h6.8L13 8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  memory: '<rect x="2.5" y="3" width="11" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5 6h2v4H5zM9 6h2v4H9z" fill="currentColor"/>',
  temp: '<path d="M6.5 9.2V3a1.5 1.5 0 0 1 3 0v6.2a2.8 2.8 0 1 1-3 0z" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  folder: '<path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3l1.4 1.6h5.2A1.2 1.2 0 0 1 14 5.8v6A1.2 1.2 0 0 1 12.8 13H3.2A1.2 1.2 0 0 1 2 11.8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  prompt: '<path d="M3 4.5l3.5 3.5L3 11.5M8 12h5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  globe: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  image: '<rect x="2" y="3" width="12" height="10" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 12l3.6-4 2.6 2.8 1.6-1.6L13.4 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><circle cx="10.6" cy="6" r="1.1" fill="currentColor"/>',
  grid: '<g fill="currentColor"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></g>',
};
const glyph = (name, cls = 'glyph') => `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true">${G[name]}</svg>`;

// ---- the screen's layers, bottom to top ----
el.insertAdjacentHTML('afterbegin', '<div class="wall"></div><div class="backdrop"></div>');
const wallEl = el.querySelector('.wall');
const backdropEl = el.querySelector('.backdrop');
const layers = Array.from({ length: WORKSPACES }, (_, i) => {
  const d = document.createElement('div');
  d.className = 'layer';
  d.dataset.ws = i;
  d.innerHTML = '<div class="ws-card"></div>';
  el.append(d);
  return d;
});
const SVGNS = 'http://www.w3.org/2000/svg';
el.insertAdjacentHTML(
  'beforeend',
  `<div class="shell-glass"><div class="shell-sample"></div></div>
   <div class="shell-black"><div></div></div>
   <svg class="shell-fx" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
     <defs>
       <filter id="shell-shadow" filterUnits="userSpaceOnUse" x="-60" y="-60" width="${W + 120}" height="${H + 120}"><feGaussianBlur stdDeviation="15"/></filter>
       <mask id="shell-outside" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
         <rect width="${W}" height="${H}" fill="#fff"/><path data-p fill="#000"/>
       </mask>
     </defs>
     <g mask="url(#shell-outside)" data-fx>
       <path data-p transform="translate(0 5)" fill="#000" fill-opacity="0.47" stroke="#000" stroke-opacity="0.47" stroke-width="10" filter="url(#shell-shadow)"/>
       <path data-p fill="none" stroke="#cccccc" stroke-opacity="0.4" stroke-width="2"/>
     </g>
   </svg>
   <div class="notch-grow"></div>
   <div class="bar">
     <div class="side left">
       <div class="ag-pills ag" data-ag-pills>${Array.from({ length: WORKSPACES }, (_, i) => `<button data-i="${i}" aria-label="workspace ${i + 1}"><i></i></button>`).join('')}</div>
       <span class="item" data-title></span>
     </div>
     <div class="notch-gap"></div>
     <div class="side right">
       <span class="ag ag-privacy" data-privacy hidden title="the microphone is in use">${glyph('mic')}</span>
       <button class="item ag" data-page="notifications" data-ag-bell hidden aria-expanded="false" aria-label="notifications">${glyph('bellLine')}<span class="count" data-count></span></button>
       <button class="ag ag-toast" data-ag-toast tabindex="-1"><span class="ag-toast-ic">${glyph('bellLine')}</span><span data-ag-toast-text></span></button>
       <button class="item ag ag-status" data-page="controls" aria-expanded="false" aria-label="control centre"><span data-ag-status></span></button>
       <button class="item ag ag-clock" data-page="calendar" aria-expanded="false"><span data-ag-time></span><span class="sep">•</span><span class="dim" data-ag-date></span></button>
     </div>
   </div>
   <div class="ears">
     <div class="np-art" data-art aria-hidden="true"></div>
     <div class="np-wave" aria-hidden="true">${'<i></i>'.repeat(5)}</div>
     <div class="ear l"></div>
     <div class="ear r"><i class="rec"></i>
       <svg class="padlock" viewBox="0 0 16 16" role="img" aria-label="locked"><path class="shackle" d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="3.2" y="7" width="9.6" height="7.2" rx="1.6" fill="currentColor"/></svg></div>
     <div class="notch-face">
       <div class="face-level" role="img"><span data-level-icon></span><div class="level"><i></i></div><span data-level-value aria-hidden="true"></span></div>
       <div class="face-media"><span class="np-text"><b data-media-track></b><s data-media-artist></s></span>
         <div class="media-transport" role="group" aria-label="media controls">
           <button type="button" data-transport="previous" aria-label="previous track">${glyph('previousTrack')}</button>
           <button type="button" data-transport="toggle" aria-label="pause">${glyph('pause')}</button>
           <button type="button" data-transport="next" aria-label="next track">${glyph('nextTrack')}</button>
         </div></div>
     </div>
   </div>
   <div class="notch-flare l"></div><div class="notch-flare r"></div>
   <div class="notch-hit" data-notch-hit></div>
   <div class="hint" data-hint></div>
   <div class="capture" data-capture hidden><div class="sel"></div><p></p></div>
   <div class="flash"></div>
   <div class="lock" data-lock hidden>
     <div class="lock-glass" data-lock-glass></div>
     <div class="lock-clock" data-lock-clock><span class="lock-date"></span><span class="lock-time"></span></div>
     <div class="lock-player" data-lock-player>
       <div class="lp-cover braille" data-lp-cover aria-hidden="true"></div>
       <div class="lp-row"><div class="lp-art" data-art aria-hidden="true"></div><div class="lp-text"><b data-lp-title></b><s data-lp-artist></s></div></div>
       <div class="lp-transport" role="group" aria-label="media controls">
         <button type="button" data-transport="previous" aria-label="previous track">${glyph('previousTrack')}</button>
         <button type="button" data-transport="toggle" aria-label="pause">${glyph('pause')}</button>
         <button type="button" data-transport="next" aria-label="next track">${glyph('nextTrack')}</button>
       </div>
     </div>
     <div class="lock-col" data-lock-col>
       <div class="lock-it" data-it="user"><span class="ico">${glyph('user')}</span><span class="txt"><b data-lock-user>user</b><s>enter your password</s>
         <input type="password" placeholder="password" aria-label="password" data-takes-keys /></span></div>
       <div class="lock-it" data-it="media"><span class="ico"><i class="it-art" data-art></i></span><span class="txt"><b>now playing</b><s>← → the track · enter plays or pauses</s></span></div>
       <div class="lock-it" data-it="sleep"><span class="ico">${glyph('moon')}</span><span class="txt"><b>sleep</b><s>the screen goes dark until a key</s></span></div>
       <div class="lock-it" data-it="restart"><span class="ico">${glyph('restart')}</span><span class="txt"><b>restart</b><s>a stand-in: nothing restarts here</s></span></div>
       <div class="lock-it" data-it="off"><span class="ico">${glyph('power')}</span><span class="txt"><b>shut down</b><s>a stand-in: nothing shuts down here</s></span></div>
     </div>
     <p>a mockup: any password unlocks · ↑ ↓ moves through the column · the wallpaper as a braille dither stands in for a screensaver</p>
     <div class="lock-sleep" data-lock-sleep></div>
   </div>
   <div class="cc" data-cc-panel style="width:${CC_W}px"><div class="inner"></div></div>
   <div class="launcher"><div class="inner" style="width:${LAUNCH_W}px">
     <div class="search">${glyph('search', 'glyph for-search')}${glyph('pencil', 'glyph for-note')}<input type="text" placeholder="search" data-search aria-label="search" /></div>
     <div class="apps results" data-apps></div>
   </div></div>`,
);
const glassEl = el.querySelector('.shell-glass');
const blackEl = el.querySelector('.shell-black');
const blackRamp = blackEl.firstElementChild;
const fxEl = el.querySelector('[data-fx]');
const fxPaths = [...el.querySelectorAll('.shell-fx [data-p]')];
// glass while summoned, flat blur while idle: drawn over the blur, under the notch's black (src/lib/shell-lens.js)
const lens = shellLens(el, { W, H, before: blackEl });
// a window's glass. first on the terminal (the owner, 2026-12-10: "can we demonstrate the blur-to-glass motion on the
// terminal where it is much bigger?", "I don't see the blur gaining glass distortion when selected"), then on every
// window: "we should make glass distortion on focus a default feature of any blurred material in the DE across all
// apps that use blur, which is all of them". the focused window is glass, the others blur, on the surface spring.
// a window's lens sits between its blur (.xray) and its app, so whatever the app draws stays above the glass and the
// glass shows where the app lets the blur through; it works in the screen's coordinates as the shell's does, placed
// inside the window at the window's offset. made when the window is focused, let go once it is blur again, so only
// the focused window and one easing out have one. its edge line is niri's focus ring, so the lens draws none.
let groundCanvas = null;

// ---- what is under the shell's glass (the owner, 2026-12-10: "remember the glass distortion is not only an overlay
// and it affects how the shapes of the things beneath it shine through"). the rim bent the wallpaper alone, so over a
// window it pasted bent trees onto the page: an overlay. the reference bent "the wallpaper and the window edge behind
// its rim" (taste/intermediate-1, which drew its window into the ground it bent). so the ground is a stand-in of the
// scene: the wallpaper, and every window on it as niri draws it (its shadow, its frosted wallpaper, its surface,
// whatever it marks [data-opaque]), redrawn when a window moves. shapes, not text: the page can't draw a page's
// content into webgl. on the desktop the compositor bends its own frame, with everything in it ----
const sceneCanvas = document.createElement('canvas');
sceneCanvas.width = W;
sceneCanvas.height = H;
const sceneCtx = sceneCanvas.getContext('2d');
let xrayCanvas = null;
let sceneKey = '';
function paintScene(wins) {
  if (!groundCanvas) return;
  const key = wins.map((w) => [w.x, w.y, w.w, w.h, w.r, w.a, w.s, w.xa].map((v) => v.toFixed(1)).join(',')).join(';');
  if (key === sceneKey) return;
  sceneKey = key;
  const c = sceneCtx;
  c.drawImage(groundCanvas, 0, 0);
  const box = el.getBoundingClientRect();
  const k = box.width / W || 1;
  for (const w of wins) {
    c.save();
    c.globalAlpha = w.a;
    c.beginPath();
    c.roundRect(w.x, w.y, w.w, w.h, w.r);
    // niri's shadow: softness 30, offset 0 5
    c.shadowColor = `rgb(0 0 0 / ${w.s})`;
    c.shadowBlur = 30;
    c.shadowOffsetY = 5;
    c.fillStyle = '#000';
    c.fill();
    c.shadowColor = 'transparent';
    c.clip();
    if (xrayCanvas && w.xa > 0) { c.globalAlpha = w.a * w.xa; c.drawImage(xrayCanvas, 0, 0); c.globalAlpha = w.a; }
    const app = w.el.querySelector('.app');
    if (app) { c.fillStyle = getComputedStyle(app).backgroundColor; c.fillRect(w.x, w.y, w.w, w.h); }
    for (const o of w.el.querySelectorAll('[data-opaque]')) {
      const r = o.getBoundingClientRect();
      if (!r.width) continue;
      c.fillStyle = getComputedStyle(o).backgroundColor;
      c.fillRect((r.left - box.left) / k, (r.top - box.top) / k, r.width / k, r.height / k);
    }
    c.restore();
  }
  lens.updateGround(sceneCanvas);
}
function windowGlass(t) {
  if (t.glass) return t.glass;
  // a window's glass is the bend alone, and a narrow one: no shade (the owner, 2026-12-10: "im pretty much only not a
  // fan of the vignetting/thick bar on focused windows"). the shade on the pillow's slopes read as a vignette across a
  // window's width, and the shell's 16 px band as a thick frame inside it
  const wl = shellLens(t.el, { W, H, before: t.el.querySelector('.app'), frame: false, tune: { shade: 0, band: 8, lens: 8, white: 0 } });
  if (groundCanvas) wl.setGround(groundCanvas);
  const spring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
  springs.push(spring);
  return (t.glass = { lens: wl, spring });
}
let paintedShellPath = '';
const barEl = el.querySelector('.bar');
const notchGrowEl = el.querySelector('.notch-grow');
// the bar and its panels: agartha's config as installed (tokens.shell, checked against the try agartha vm), in
// reactive aqua (shell/aqua.css)
const pad2 = (n) => String(n).padStart(2, '0');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const midTrunc = (t, n) => (t.length <= n ? t : `${t.slice(0, Math.ceil(n / 2) - 1)}…${t.slice(t.length - Math.floor(n / 2))}`);
const ccEl = el.querySelector('[data-cc-panel]');
const ccInner = ccEl.querySelector('.inner');
const launcherEl = el.querySelector('.launcher');
const searchEl = el.querySelector('[data-search]');
const appsEl = el.querySelector('[data-apps]');
const earsEl = el.querySelector('.ears');
const earSides = [...earsEl.querySelectorAll('.ear')];
const notchFlares = [...el.querySelectorAll('.notch-flare')];
const levelIcon = earsEl.querySelector('[data-level-icon]');
const levelFeedback = earsEl.querySelector('.face-level');
const faceEl = earsEl.querySelector('.notch-face');
const shackleEl = earsEl.querySelector('.shackle');
const levelFill = levelFeedback.querySelector('i');
const levelValue = levelFeedback.querySelector('[data-level-value]');
const mediaTrack = earsEl.querySelector('[data-media-track]');
const mediaArtist = earsEl.querySelector('[data-media-artist]');
const npArt = earsEl.querySelector('.np-art');
const npWave = earsEl.querySelector('.np-wave');
const hintEl = el.querySelector('[data-hint]');
const captureEl = el.querySelector('[data-capture]');
const flashEl = el.querySelector('.flash');
const lockEl = el.querySelector('[data-lock]');
// the lock's ground and glass: the wallpaper as a braille dither (src/lib/braille-dither.js), and the clock and the
// player as the shell's material over it, blurred, with the same lens (its own, since the lock is above the shell's)
const lockGlassEl = lockEl.querySelector('[data-lock-glass]');
const dither = brailleDither(lockEl, { W, H, before: lockGlassEl });
const lockLens = shellLens(lockEl, { W, H, before: lockGlassEl.nextSibling });

// the same output-sized xray sample is used by windows and the shell.
let xrayUrl = '';
let wallpaperRequest = 0;
// how light a wallpaper is: its mean luma, 0 to 255, from a small copy. light from 140: agartha's five are 19 to 126,
// the light test ones 150 and up (tools/test-wallpapers.py)
const LIGHT_WALL = 140;
function wallLuma(img) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 20;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 32, 20);
  const d = x.getImageData(0, 0, 32, 20).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return sum / (d.length / 4);
}
let wallLumaNow = null;
async function setWallpaper(name) {
  const request = ++wallpaperRequest;
  const wallpaper = wallNames.includes(name) ? name : installedWallpaper;
  const url = wallUrl(wallpaper);
  wallSelect.value = wallpaper;
  const night = sys.toggles.nightMode ? 'sepia(0.25) saturate(1.1)' : '';
  const img = new Image();
  img.src = url;
  await img.decode();
  if (request !== wallpaperRequest) return;
  wallLumaNow = wallLuma(img);
  const m = SIGMA * 3; // a margin, so the blur's edges don't pull in transparency
  const pad = document.createElement('canvas');
  pad.width = W + 2 * m;
  pad.height = H + 2 * m;
  const p = pad.getContext('2d');
  const scale = Math.max(W / img.width, H / img.height);
  const cw = img.width * scale;
  const ch = img.height * scale;
  p.save();
  p.beginPath();
  p.rect(m, m, W, H);
  p.clip();
  p.drawImage(img, (W - cw) / 2 + m, (H - ch) / 2 + m, cw, ch);
  p.restore();
  // extend the edge pixels so the blur cannot pull in a different crop or transparent pixels.
  p.drawImage(pad, m, m, 1, H, 0, m, m, H);
  p.drawImage(pad, m + W - 1, m, 1, H, m + W, m, m, H);
  p.drawImage(pad, 0, m, pad.width, 1, 0, 0, pad.width, m);
  p.drawImage(pad, 0, m + H - 1, pad.width, 1, 0, m + H, pad.width, m);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const o = out.getContext('2d');
  const canvasFilter = 'filter' in o;
  if (canvasFilter) o.filter = `blur(${SIGMA}px) ${TONE} ${night}`.trim();
  o.drawImage(pad, -m, -m);
  const ground = document.createElement('canvas');
  ground.width = W;
  ground.height = H;
  const gx = ground.getContext('2d');
  gx.filter = `${TONE} ${night}`.trim();
  gx.drawImage(pad, -m, -m);
  groundCanvas = ground;
  xrayCanvas = out;
  sceneKey = '';
  kick();
  for (const t of tiles.values()) t.glass?.lens.setGround(ground);
  dither.setSource(ground);
  const blob = await new Promise((res) => out.toBlob(res));
  if (request !== wallpaperRequest || !blob) return;
  const palette = wallPalettes[wallpaper] ?? wallPalettes[installedWallpaper];
  for (const [role, color] of Object.entries(palette)) {
    el.style.setProperty(`--wall-${role.replaceAll('_', '-')}`, color);
  }
  wallEl.style.backgroundImage = `url(${url})`;
  wallEl.style.filter = night;
  if (!canvasFilter) el.style.setProperty('--xray-filter', `var(--desktop-blur) ${night}`.trim());
  if (xrayUrl) URL.revokeObjectURL(xrayUrl);
  xrayUrl = URL.createObjectURL(blob);
  el.style.setProperty('--xray-image', `url(${xrayUrl})`);
}

// ---- springs ----
const spring = (name) => critical(tokens.motion.niri[name].stiffness);
const wsSpring = new Spring({ value: [0], ...spring('workspace-switch') });
const overviewSpring = new Spring({ value: [0], ...spring('overview-open-close'), minimum: [0] });
const ccSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
// the launcher grows out of the notch: the island's spring (mac-mode: what grows from the notch rides the island's)
const launchSpring = new Spring({ value: [0], ...tokens.motion.island, minimum: [0] });
const focusSpring = new Spring({ value: [0], ...spring('focus-ring'), minimum: [0] }); // the shell's ring and shadow
// fullscreen backdrop and window use the compositor's window-movement timing.
const fsSpring = new Spring({ value: [0], ...spring('window-movement'), positionEpsilon: 0.00002, velocityEpsilon: 0.00002 });
// the notch grows for a reason and evenly (the owner, 2026-12-08: "the notch should never extend more left than right";
// "the notch can extend down if that is the most efficient use of space, like for media controls or brightness/volume
// indication"; "the notch should show locking and unlocking"). one width, centred on the housing, and a depth below
// the strip: a level or the media controls take one 30 row under the housing, at a width that holds the row; the lock
// takes the row for its padlock; recording only widens it, a dot either side of the camera. on a display without a
// notch the island is the shell's: it grows from nothing at the bar's centre to the same shapes, and is gone at rest.
// [total width, depth below the strip], on the island's spring
// without a notch the bar's centre is free, so the row sits in the bar and nothing grows down.
const FACE_ROW = 30;
const faceDepth = () => (NOTCH_W ? FACE_ROW : 0);
// the notch grows down only for a moment (the owner, 2026-12-10: "the notch should only grow downwards for moments at a
// time"): a level while it changes, the media row when a track starts or changes, is played or paused, or while the
// pointer is on the notch. what stays (music playing, the lock, recording) stays in the strip, an ear either side.
const EAR = 30; // an ear's width beside the housing, for what stays in the strip
// music playing is a live activity: the notch wider, the album art in the left ear and a waveform in the right (the owner,
// 2026-12-10: "a live activity style now playing where the notch gets wider to accomodate album art and waveform")
const MEDIA_EAR = 42;
const MEDIA_DEPTH = 60;
const NOTCH_SHAPES = {
  level: () => [Math.max(NOTCH_W, 220), faceDepth()],
  // the live activity, opened: the art grown out of the left ear into the row, the title and artist, the transport
  media: () => [Math.max(NOTCH_W, 380), NOTCH_W ? MEDIA_DEPTH : 0],
  'media-compact': () => [NOTCH_W ? NOTCH_W + 2 * MEDIA_EAR : 2 * MEDIA_EAR, 0],
  lock: () => [NOTCH_W ? NOTCH_W + 2 * EAR : 34, 0],
  recording: () => [NOTCH_W ? NOTCH_W + 2 * 22 : 34, 0],
};
const earSpring = new Spring({ value: [NOTCH_W, 0], ...tokens.motion.island, minimum: [0, 0] });
const shackleSpring = new Spring({ value: [0], ...tokens.motion.small, minimum: [0] }); // 0 shut, 1 open
const hintSpring = new Spring({ value: [NOTCH_W, 0], ...tokens.motion.island, minimum: [0, 0] });
const toastSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
const lockSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
// the level's fill and its glyph ride a spring from the old value to the new (they jumped before: the owner, 2026-12-10,
// "why do brightness and volume not have animations?")
const levelSpring = new Spring({ value: [60], ...tokens.motion.surface, minimum: [0] });
// the lock's column: the focus glides down it on the small spring, as the xmb's does
const lockFocusSpring = new Spring({ value: [0], ...tokens.motion.small, minimum: [0] });
const sleepSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
const lockGlassSpring = new Spring({ value: [0, 0], ...tokens.motion.surface, minimum: [0, 0] }); // the clock, the player
// agartha's workspaceSwitcher: pills, compact (tokens.shell.workspaces). the vm's current pill is 20 × 10, radius 3;
// the others' width is a stand-in (the vm had one workspace)
const AG_PILL = { current: 20, other: 10 };
const agPillSpring = new Spring({ value: Array(WORKSPACES).fill(AG_PILL.other), ...tokens.motion.surface });
const agPillEls = [...el.querySelectorAll('[data-ag-pills] button')];
const springs = [agPillSpring, wsSpring, overviewSpring, ccSpring, launchSpring, focusSpring, fsSpring, earSpring, shackleSpring, hintSpring, toastSpring, lockSpring, levelSpring, lockFocusSpring, sleepSpring, lockGlassSpring];
const tiles = new Map(); // id → { el, xray, ring, spring, ringSpring, closing, ws }
const driver = drive(springs, paint, { timeScale: () => (slow ? 0.2 : 1) });
const kick = () => { if (!manual) driver.kick(); };

let ccOpen = false;
let launcherOpen = false;
let overviewOpen = false;
let mode = null; // the open mode's name, 'cheat' for the cheat sheet, or null
const shellFocused = () => ccOpen || launcherOpen || !!mode;

// ---- the right-hand panel: one panel, three pages (shell/panel.js). the bar's bell, clock and sliders each open
// their page and stay lit while it shows ----
let cpu = 12;
let temp = 48;
const sys = {
  levels: { volume: 60, brightness: 70, mic: 80 },
  toggles: { wifi: true, bluetooth: true, nightMode: false, darkMode: true, dnd: false, keepAwake: false },
  battery: 82,
  get cpu() { return Math.round(cpu); },
  get uptime() { const m = realUptime != null ? Math.round(realUptime / 60) : Math.round((Date.now() - BOOT) / 60000); return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`; },
  windowCount: () => allTiles().length,
  networks: [{ name: 'home', connected: true, secure: true }, { name: 'home-5g', secure: true }, { name: 'cafe guest', secure: false }, { name: 'neighbours', secure: true }],
  devices: [{ name: 'airpods', kind: 'headphones', connected: true, battery: 80 }, { name: 'keychron k3', kind: 'keyboard', connected: false }, { name: 'mx master', kind: 'mouse', connected: true, battery: 45 }],
  outputs: [{ id: 'speakers', name: 'MacBook Pro speakers', sub: 'built in', kind: 'out' }, { id: 'airpods', name: 'airpods', sub: 'bluetooth', kind: 'headphones' }, { id: 'benq', name: 'BenQ PD2725U', sub: 'hdmi', kind: 'monitor' }],
  output: 'speakers',
  inputs: [{ id: 'mic', name: 'MacBook Pro microphone', sub: 'built in' }, { id: 'airpods', name: 'airpods', sub: 'bluetooth' }],
  input: 'mic',
  micLevel: 22,
  appVolumes: { Ghostty: 100, Browser: 80 },
  displayMode: 'default',
  pictureMode: 'standard',
  notifications: [],
  history: [], // agartha's island keeps every notification for its history view, cleared only from there
  events: (() => { const d = new Date(); const at = (dd, time, title) => ({ y: d.getFullYear(), m: d.getMonth(), d: dd, time, title }); return [at(d.getDate(), '10:00', 'review the desktop mockup'), at(d.getDate(), '15:30', 'port a verdict to the spec'), at(Math.min(28, d.getDate() + 2), '09:00', 'dentist')]; })(),
};
const BOOT = Date.now() - 3 * 60000;
let realUptime = null;
const panel = createPanel(ccInner, {
  glyph, state: sys,
  widgets: tokens.shell.controlCenter,
  onResize: () => { if (ccOpen) { ccHeight = measure(ccEl); kick(); } },
  onChange(what, v) {
    if (what === 'lock') return lock();
    if (what === 'settings') { setCC(false); return openApp('settings'); }
    if (what === 'overview') { setCC(false); return setOverview(true); }
    if (what === 'power') { setCC(false); return quitDesktop(); }
    if (what === 'nightMode') setWallpaper(wallSelect.value);
    if (what === 'darkMode') setScheme(sys.toggles.darkMode ? 'dark' : 'light');
    if (what === 'volume' || what === 'brightness') osd(what, v);
    if (what === 'volume') sendVolume();
    if (what === 'notifications') updateBadge();
    updateBar();
  },
});
let ccHeight = 0;

// ---- the mac's state, from the bridge (bridge/sys.mjs): battery, wi-fi, bluetooth, volume, now playing, load and
// uptime replace the stand-ins. read only, but for the volume (the slider and the keys set the mac's) and the player's
// transport. brightness, the other toggles and the notifications stay the desktop's own: macos gives no way to them.
let volumeSentAt = 0;
let volumeTimer = 0;
function sendVolume() {
  if (!bridge) return;
  volumeSentAt = performance.now();
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => bridge.call('sys.volume', { value: sys.levels.volume }).catch(() => {}), 80);
}
let systemSeen = '';
let panelHeld = false;
function applySystem(st) {
  if (!st) return;
  if (st.battery) { sys.battery = st.battery.percent; sys.charging = st.battery.charging; }
  // the mac's volume, unless the slider or a key here set it a moment ago and the reading is the old one
  if (st.volume?.output != null && performance.now() - volumeSentAt > 4000) sys.levels.volume = st.volume.output;
  if (st.volume?.input != null) sys.levels.mic = st.volume.input;
  if (st.wifi) { sys.toggles.wifi = st.wifi.on; sys.networks = st.wifi.on ? [{ name: st.wifi.name ?? 'wi-fi', connected: st.wifi.connected, secure: true }] : []; }
  if (st.bluetooth) { sys.toggles.bluetooth = st.bluetooth.on; sys.devices = st.bluetooth.devices; }
  if (st.cpu != null) cpu = st.cpu;
  realUptime = st.uptime ?? realUptime;
  setRealMedia(st.media);
  const seen = JSON.stringify([sys.battery, sys.levels.volume, sys.levels.mic, sys.toggles.wifi, sys.networks, sys.toggles.bluetooth, sys.devices]);
  if (seen === systemSeen) return;
  systemSeen = seen;
  if (ccOpen && !panelHeld) { panel.refresh(); ccHeight = measure(ccEl); kick(); }
  updateBar();
}
ccEl.addEventListener('pointerdown', () => { panelHeld = true; }, true);
addEventListener('pointerup', () => { panelHeld = false; }, true);
// the panel's width: agartha's control centre (380) and dash (820) differ, so the width rides the surface spring too
const panelWidth = () => AGARTHA_CC_W; // every page is narrow: the clock's page is no longer the dash (2026-12-10)
const ccWSpring = new Spring({ value: [CC_W], ...tokens.motion.surface });
springs.push(ccWSpring);
function syncPanelWidth(snap = false) {
  const w = panelWidth();
  ccInner.style.width = `${w}px`;
  if (snap || !ccOpen) ccWSpring.snapTo([w]);
  else ccWSpring.retarget([w]);
}
const measure = (node) => node.firstElementChild.offsetHeight; // layout height: the stage's scale doesn't change it

// ---- the launcher: apps, files, sums, a web search (shell/launcher.js) ----
let launchSel = 0;
let results = [];
const KIND = { app: 'grid', file: 'file', calc: 'check', web: 'search' };
function renderLauncher() {
  results = noteFor ? [] : launcherSearch(searchEl.value, { apps: Object.values(APPS), vfs, appFor });
  launchSel = Math.min(launchSel, Math.max(0, results.length - 1));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  appsEl.innerHTML = results.slice(0, 8).map((r, i) => `<button data-i="${i}" data-kind="${r.kind}" ${i === launchSel ? 'data-sel' : ''}>${glyph(KIND[r.kind])}<span class="txt"><span>${esc(r.label)}</span><small>${esc(r.sub)}</small></span></button>`).join('');
  if (launcherOpen) { launchHeight = measure(launcherEl); kick(); }
}
let launchHeight = 0;
function setLauncher(open) {
  if (open === launcherOpen) return;
  launcherOpen = open;
  usage.log('surface', noteFor ? 'note' : 'launcher', open ? 'open' : 'close');
  if (!open && noteFor) dropNote(); // closed without enter: the note is let go, and its screenshot with it
  retargetEars();
  if (open) {
    launcherEl.dataset.kind = noteFor ? 'note' : 'search';
    searchEl.placeholder = noteFor ? 'a note on this moment · enter keeps it, esc lets it go' : 'search';
    endHold();
    setCC(false);
    setMode(null);
    searchEl.value = '';
    launchSel = 0;
    renderLauncher();
    launchHeight = measure(launcherEl);
    launcherEl.style.visibility = 'visible'; // a hidden field can't take focus, and the frame that shows it comes later
    searchEl.focus({ preventScroll: true });
  } else searchEl.blur();
  launchSpring.retarget([open ? 1 : 0]);
  focusChanged();
}
function runResult(r) {
  if (!r) return;
  setLauncher(false);
  if (overviewOpen) setOverview(false);
  if (r.kind === 'app') openApp(r.app);
  else if (r.kind === 'file') desktop.openPath(r.path);
  else if (r.kind === 'calc') { navigator.clipboard?.writeText(String(r.value)).catch(() => {}); desktop.notify({ title: `copied ${r.value}`, app: 'launcher' }); }
  else if (r.kind === 'web') openApp('browser', { url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(r.value)}`, query: r.value });
}
searchEl.addEventListener('input', () => { launchSel = 0; renderLauncher(); });
searchEl.addEventListener('keydown', (e) => {
  const n = Math.min(results.length, 8);
  if (e.key === 'ArrowDown') { launchSel = Math.min(launchSel + 1, n - 1); renderLauncher(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { launchSel = Math.max(launchSel - 1, 0); renderLauncher(); e.preventDefault(); }
  else if (e.key === 'Enter') { if (noteFor) keepNote(searchEl.value); else runResult(results[launchSel]); }
  else if (e.key === 'Escape') setLauncher(false);
  e.stopPropagation();
});
appsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) runResult(results[+b.dataset.i]); });

// ---- the note hotkey (mod+n; round 1, 2026-12-09): a note pinned to the moment, without leaving the desktop. the
// chord records the state and asks the dev server for a screenshot of the mac's screen before anything is drawn, then
// the notch grows the launcher's field for the words. enter writes the note into the round's file
// (concepts/desktop/round/notes.md, beside usage.jsonl); esc lets it go. ----
let noteFor = null; // { moment, shot } while a note is being written
function moment() {
  const focused = allTiles().find((x) => x.id === niri.focusedId());
  return {
    url: location.search, host: hosted, bridge: !!bridge, screen: SCREEN, wallpaper: wallSelect.value, workspace: niri.current + 1,
    focused: focused ? { app: focused.app, title: focused.title } : null,
    windows: desktop.windows().map((w) => ({ app: w.app, title: w.title, workspace: w.workspace + 1 })),
    layout: niri.rects().map((r) => ({ id: r.id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), floating: !!r.floating, fullscreen: !!r.fullscreen })),
    shell: { panel: ccOpen ? panel.page : null, launcher: launcherOpen, overview: overviewOpen, mode, holding, locked, media, dock: dockOpen, notifications: sys.notifications.length },
    system: { volume: sys.levels.volume, brightness: sys.levels.brightness, battery: sys.battery, wifi: sys.toggles.wifi, dnd: sys.toggles.dnd },
    recent: usage.recent(15),
  };
}
let noteAsked = false;
async function startNote() {
  if (locked || noteFor || noteAsked) return;
  noteAsked = true;
  const at = new Date().toISOString();
  const m = moment();
  const wait = (ms) => new Promise((r) => setTimeout(() => r({ shot: null, why: 'the screenshot took too long' }), ms));
  // captures don't photograph the mac
  const taken = capturing ? { shot: null, why: 'a capture' }
    : await Promise.race([fetch('/__round/desktop/shot', { method: 'POST' }).then((r) => r.json()).catch(() => ({ shot: null, why: 'no dev server' })), wait(2500)]);
  noteAsked = false;
  if (launcherOpen) setLauncher(false);
  noteFor = { at, moment: m, shot: taken.shot ?? null, why: taken.why };
  setLauncher(true);
}
function dropNote() {
  const n = noteFor;
  noteFor = null;
  if (n?.shot) fetch('/__round/desktop/discard', { method: 'POST', body: JSON.stringify({ shot: n.shot }) }).catch(() => {});
}
async function keepNote(text) {
  const n = noteFor;
  if (!n) return;
  noteFor = null; // kept: closing the field must not discard it
  setLauncher(false);
  const state = n.shot ? n.moment : { ...n.moment, noScreenshot: n.why };
  const ok = await fetch('/__round/desktop/note', { method: 'POST', body: JSON.stringify({ text, state, shot: n.shot, at: n.at }) }).then((r) => r.ok, () => false);
  usage.log('note', ok ? 'kept' : 'failed', { words: text.trim().split(/\s+/).filter(Boolean).length, shot: !!n.shot });
  desktop.notify({ title: ok ? 'note kept' : 'the note was not saved', body: ok ? `in the round's file${n.shot ? ', with the screen' : ''}` : 'is the dev server running?', app: 'review', force: true });
}

// open the panel at a page (or a control's depth), close it, or (the same page again) toggle it
function setCC(open, page = 'controls', depth = null) {
  if (open && ccOpen && page === panel.page && !depth) open = false;
  if (open) {
    endHold();
    setLauncher(false);
    setMode(null);
    panel.show(page, depth);
    syncPanelWidth(!ccOpen);
    if (page === 'notifications') hideToast();
  }
  const was = ccOpen;
  ccOpen = open;
  if (open || was) usage.log('surface', `panel:${panel.page}`, open ? 'open' : 'close');
  if (open) ccHeight = measure(ccEl);
  if (open !== was) ccSpring.retarget([open ? 1 : 0]);
  el.querySelectorAll('.bar [data-page]').forEach((b) => b.setAttribute('aria-expanded', String(ccOpen && b.dataset.page === panel.page)));
  focusChanged();
}

// ---- modes and hints (shell/modes.js): the line out of the notch at once, the list after a pause ----
// the hint's width is its content's (it was a fixed 880, and the system mode's line ran past it: "text cut off"): the
// wider half either side of the housing, or the list if that is wider, measured each time the hint changes
const HINT_MIN = 360;
let HINT_W = 880;
function fitHint() {
  hintEl.classList.add('measure');
  const halves = [...hintEl.querySelectorAll('.mode-line .half')].map((h) => h.offsetWidth);
  const list = hintEl.querySelector('.mode-list')?.offsetWidth ?? 0;
  hintEl.classList.remove('measure');
  HINT_W = Math.min(W - 2 * geo().pad, Math.max(HINT_MIN, NOTCH_W + 2 * Math.max(0, ...halves), list));
  hintEl.style.width = `${HINT_W}px`;
}
let hintTimer = 0;
let hintExpanded = false;
function setMode(m) {
  if (m) endHold();
  clearTimeout(hintTimer);
  if (m === mode) return;
  usage.log('surface', `mode:${m ?? mode}`, m ? 'open' : 'close');
  mode = m;
  retargetEars();
  hintExpanded = m === 'cheat';
  if (m) { setLauncher(false); if (ccOpen) setCC(false); }
  renderHint();
  if (m && m !== 'cheat') hintTimer = setTimeout(() => { hintExpanded = true; renderHint(); }, 500);
  focusChanged();
}
function renderHint() {
  if (!mode) { hintSpring.retarget([NOTCH_W, 0]); return kick(); }
  hintEl.innerHTML = mode === 'cheat'
    ? cheatHtml(CHORDS, chordLabel, MOD, NOTCH_W)
    : hintExpanded ? expandedHtml(mode, NOTCH_W) : compactHtml(mode, NOTCH_W);
  fitHint();
  const listH = hintEl.querySelector('.mode-list')?.offsetHeight ?? 0;
  hintSpring.retarget([HINT_W, listH ? listH + geo().pad : 0]);
  kick();
}
// ---- hold-to-reveal, as key hints (2026-12-03; folded into key hints 2026-12-09): holding the modifier alone puts a
// key on every window and lays the base keys out of the notch. the strip's edge tabs that came with it (a tab out of
// each side naming the columns past it) were parked on 2026-12-09 and removed on 2026-12-10; they are in git's history
// before that. ----
const HOLD_MS = 380; // the modifier held alone this long, with no other key, opens the overlay
const holdSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
springs.push(holdSpring);

// ---- glass while summoned (the owner, 2026-12-08: "shell surfaces should be glassy when summoned, but flat blur when
// idle. there should be a smooth animation between these two."). a surface turns to glass whenever it is sent
// somewhere (opened, closed, resized, a page changed) and eases back to flat blur GLASS_HOLD after, on the surface
// spring. the hold is the canvas's 0.7 s: the surface spring is still in 0.2, so it rests as glass for half a second,
// long enough to read as the material arriving. leaving as glass is the concept's reading, not the owner's words. ----
const GLASS_HOLD = 700;
// 2026-12-10, the owner: "blur should turn into 3d glass/aqua/whatever when hovered over, particularly the shell", and
// on whether the bar takes part, "yes, the entire bar/frame should": the pointer anywhere on the shell makes the whole
// frame glass, the bar and every surface out of it, for as long as it is there; the pointer lights it
// (src/lib/shell-lens.js). at rest every surface that is out keeps a hairline of the same light.
const SURFACES = ['right', 'centre', 'dock', 'bar'];
const glassSpring = new Spring({ value: SURFACES.map(() => 0), ...tokens.motion.surface, minimum: SURFACES.map(() => 0) });
springs.push(glassSpring);
const glassTimers = [];
const glassKeys = [];
const glassHeld = SURFACES.map(() => false);
const glassHover = SURFACES.map(() => false);
let glassParts = []; // where each surface was last painted, for the pointer
let glassPointer = null;
function setGlass(i, v) { const t = [...glassSpring.target]; t[i] = v; glassSpring.retarget(t); }
const syncGlass = (i) => setGlass(i, glassHeld[i] || glassHover[i] ? 1 : 0);
function summonGlass(i) {
  glassHeld[i] = true;
  syncGlass(i);
  clearTimeout(glassTimers[i]);
  glassTimers[i] = setTimeout(() => { glassHeld[i] = false; syncGlass(i); kick(); }, GLASS_HOLD * (slow ? 5 : 1));
}
// the pointer on the shell: the frame is one surface, so anywhere on it is all of it; where, for the light
function hoverGlass(p) {
  const on = (q) => q.h > 1 && p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h;
  const at = !!p && !locked && !el.hasAttribute('data-fs') && glassParts.some(on); // fullscreen: a glow, never glass
  let changed = false;
  SURFACES.forEach((_, i) => { if (glassHover[i] !== at) { glassHover[i] = at; syncGlass(i); changed = true; } });
  const lit = glassParts.some((q) => q.amount > 0.002 || q.present > 0.002);
  glassPointer = p;
  if (changed || lit || [...tiles.values()].some((t) => t.glass && t.glass.spring.value[0] > 0.002)) kick();
}
function dropWindowGlass(t) {
  springs.splice(springs.indexOf(t.glass.spring), 1);
  t.glass.lens.destroy();
  t.glass = null;
}


// ---- the dock: an option, off (the owner, 2026-12-08: "surfaces can come from any side, i just personally do not like
// a dock. it is sensible to be an option though"). a shelf grown out of the bottom edge while the pointer is at it,
// flared into the edge; the launchable apps, a glow under the running ones (intermediate 1's dock). ----
const DOCK_ICON = 36, DOCK_GAP = 8, DOCK_PAD = 8, DOCK_H = DOCK_ICON + 2 * DOCK_PAD + 8;
let dockOn = params.has('dock') ? params.get('dock') !== '0' : localStorage.getItem('agartha-dock') === 'on';
let dockOpen = false;
let dockTimer = 0;
const dockSpring = new Spring({ value: [0], ...tokens.motion.surface, minimum: [0] });
springs.push(dockSpring);
const DOCK_GLYPH = { files: 'folder', terminal: 'prompt', browser: 'globe', editor: 'pencil', viewer: 'image', settings: 'cog', widgets: 'grid' };
const dockApps = () => Object.values(APPS).filter((a) => a.launchable);
const dockEl = document.createElement('div');
dockEl.className = 'dock';
dockEl.innerHTML = `<div class="dock-inner">${dockApps().map((a) => `<button data-app="${a.id}" aria-label="${a.label}" title="${a.label}">${glyph(DOCK_GLYPH[a.id] ?? 'window')}</button>`).join('')}</div>`;
ccEl.after(dockEl);
const DOCK_W = dockApps().length * (DOCK_ICON + DOCK_GAP) - DOCK_GAP + 2 * DOCK_PAD;
function setDock(open) {
  clearTimeout(dockTimer);
  if (open && (!dockOn || locked || overviewOpen || fsSpring.target[0] === 1)) open = false;
  if (open === dockOpen) return;
  dockOpen = open;
  if (open) {
    const running = new Set(allTiles().map((t) => t.app));
    for (const b of dockEl.querySelectorAll('[data-app]')) b.toggleAttribute('data-running', running.has(b.dataset.app));
  }
  dockSpring.retarget([open ? 1 : 0]);
  kick();
}
// where each surface is being sent: a change is a summons
const glassSent = () => [
  [ccSpring.target[0], toastSpring.target[0], ccWSpring.target[0], ccOpen ? panel.page : ''],
  [launchSpring.target[0], ...hintSpring.target],
  [dockSpring.target[0]],
].map((k) => k.join(','));
glassKeys.push(...glassSent());
dockEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-app]');
  if (!b) return;
  e.stopPropagation();
  const w = allTiles().find((t) => t.app === b.dataset.app);
  if (w) { niri.focusId(w.id); reconcile(); } else openApp(b.dataset.app);
  setDock(false);
});
const holdLayer = document.createElement('div');
holdLayer.className = 'hold-layer';
ccEl.after(holdLayer);
let holding = false;
let holdTimer = 0;

// the chord that reaches column `col` from the focused one: one arrow per column, the ends by home and end
function columnKey(col) {
  const active = niri.ws.active;
  const last = niri.ws.columns.length - 1;
  const d = col - active;
  if (!d) return '';
  if (col === 0 && d < -1) return `${MOD} home`;
  if (col === last && d > 1) return `${MOD} end`;
  if (Math.abs(d) > 3) return '';
  return `${MOD} ${(d < 0 ? '←' : '→').repeat(Math.abs(d))}`;
}
// called from reconcile: the view moved, so the held keys move with the windows
function viewChanged() {
  if (holding) syncHold();
}

// hold-to-reveal: the base keys out of the notch, a key on every window
function renderHold() {
  holdLayer.innerHTML = '';
  const ws = niri.ws;
  const focusId = niri.focusedId();
  for (const r of niri.rects()) {
    if (r.hidden || r.x + r.w <= 0 || r.x >= W) continue;
    let keys;
    if (r.id === focusId) keys = [[`${MOD} Q`, 'close'], [`${MOD} F`, 'maximise'], [`${MOD} = −`, 'width'], [`${MOD} V`, r.floating ? 'tile' : 'float']];
    else if (r.floating) keys = ws.onFloating ? [] : [[`⇧${MOD} V`, 'floating']];
    else if (r.col === ws.active && !ws.onFloating) {
      const d = r.tile - ws.columns[r.col].tile;
      keys = Math.abs(d) <= 3 ? [[`${MOD} ${(d < 0 ? '↑' : '↓').repeat(Math.abs(d))}`, '']] : [];
    } else keys = columnKey(r.col) ? [[columnKey(r.col), '']] : [];
    if (!keys.length) continue;
    const b = document.createElement('div');
    b.className = `hold-badge${r.id === focusId ? ' focused' : ''}`;
    b.innerHTML = keys.map(([k, w]) => `<span><kbd>${esc(k)}</kbd>${w ? esc(w) : ''}</span>`).join('');
    b.style.setProperty('--badge-x', `${r.x + r.w / 2}px`);
    b.style.setProperty('--badge-y', `${r.y + r.h / 2}px`);
    holdLayer.append(b);
  }
  const half = (items) => items.map(([k, w]) => `<span><kbd>${esc(k)}</kbd>${esc(w)}</span>`).join('');
  hintEl.innerHTML = `<div class="mode-line"><div class="half l"><b>${MOD}</b>${half([[`${MOD} ← →`, 'columns'], [`${MOD} ↑ ↓`, 'windows'], [`${MOD} U I`, 'workspaces']])}</div><div style="width:${NOTCH_W}px;flex:none"></div><div class="half r">${half([['⌃ space', 'launcher'], [`${MOD} O`, 'overview'], [`⇧${MOD} /`, 'every key']])}</div></div>`;
  fitHint();
}
function startHold() {
  if (holding || mode || locked || launcherOpen || ccOpen || overviewOpen) return;
  holding = true;
  usage.log('surface', 'hold', 'open');
  syncHold();
  retargetEars();
}
function syncHold() {
  const fullscreen = fsSpring.target[0] === 1;
  if (!fullscreen) renderHold();
  hintSpring.retarget([fullscreen ? NOTCH_W : HINT_W, 0]);
  holdSpring.retarget([fullscreen ? 0 : 1]);
}
function endHold() {
  clearTimeout(holdTimer);
  if (!holding) return;
  holding = false;
  retargetEars();
  holdSpring.retarget([0]);
  if (!mode) hintSpring.retarget([NOTCH_W, 0]);
}
const MOD_KEY = () => (hosted ? 'Meta' : 'Alt');
addEventListener('keydown', (e) => {
  if (e.key === MOD_KEY() && !e.repeat && !e.ctrlKey && !e.shiftKey) { clearTimeout(holdTimer); holdTimer = setTimeout(startHold, HOLD_MS); }
  else if (!holding) clearTimeout(holdTimer); // a chord on the way: no overlay
}, true);
addEventListener('keyup', (e) => { if (e.key === MOD_KEY()) endHold(); }, true);
addEventListener('blur', endHold);

// a key while a mode is open: its action, or escape, or (for a one-shot mode) any other key leaves
function modeKey(e) {
  if (mode === 'cheat') { if (e.key === 'Escape' || chordFor(e)) setMode(null); return e.key === 'Escape'; }
  if (e.key === 'Escape') { setMode(null); return true; }
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return true;
  const k = keyFor(mode, e);
  const m = mode;
  usage.log('mode-key', `${m}:${e.key}`, k ? undefined : 'no such key');
  if (!MODES[m].sticky) setMode(null);
  if (k) {
    k.run(modeApi, e);
    if (MODES[m].sticky) { clearTimeout(hintTimer); if (!hintExpanded) hintTimer = setTimeout(() => { hintExpanded = true; renderHint(); }, 500); }
  }
  return true;
}
const modeApi = {
  current: () => niri.current,
  switchWorkspace: (d) => switchWorkspace(d),
  moveColumnToWorkspace: (d) => moveColumnToWorkspace(d),
  renameWorkspace() {
    const name = prompt('workspace name', wsNames[niri.current] ?? '');
    if (name !== null) { wsNames[niri.current] = name.trim(); updateBar(); }
  },
  lock: () => lock(),
  toggle(id) { sys.toggles[id] = !sys.toggles[id]; desktop.notify({ title: `do not disturb ${sys.toggles.dnd ? 'on' : 'off'}`, app: 'system', force: true }); panel.refresh(); },
  nextOutput() {
    const i = sys.outputs.findIndex((o) => o.id === sys.output);
    sys.output = sys.outputs[(i + 1) % sys.outputs.length].id;
    osd('volume', sys.levels.volume);
    panel.refresh();
  },
  openPanelDepth: (d) => setCC(true, 'controls', d),
  quit: () => quitDesktop(),
  nextWallpaper() {
    const sel = wallSelect; // not by [data-wall]: settings' background buttons carry it too
    sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
    sel.dispatchEvent(new Event('change'));
  },
  notify: (n) => desktop.notify(n),
  screenshot: (kind) => capture(kind),
  toggleRecording() {
    recording = !recording;
    retargetEars();
    desktop.notify({ title: recording ? 'recording the screen' : 'recording saved', body: recording ? 'the red dot in the notch stops it (or capture mode, r)' : '~/Videos/recording.mp4 (a stand-in: nothing was recorded)', app: 'capture' });
    if (!recording && !vfs.real) { try { vfs.mkdir('~/Videos', undefined, { parents: true }); vfs.write('~/Videos/recording.mp4', ''); } catch {} }
  },
  pickColour: () => capture('colour'),
};
const wsNames = [];

// the preview's media transport changes a simulated queue.
const TRACKS = [['above sea', 'tidal'], ['metal wave', 'the harbour'], ['pine hill', 'fieldwork']];
let osdKind = null;
let osdTimer = 0;
let media = false;
let playing = false;
let track = 0;
let recording = false;
let realMedia = null; // { app, title, artist, playing } from the bridge: Music or Spotify on the mac
// the media row is out for a moment (mediaPeek) or while the pointer is on the notch (notchHover); otherwise music that
// plays sits in the strip, its cover in the left ear and a meter in the right, and music that is paused leaves it
let mediaPeek = false;
let mediaPeekTimer = 0;
let notchHover = false;
const PEEK_MS = 3000;
function peekMedia(ms = PEEK_MS) {
  if (!media) return;
  mediaPeek = true;
  clearTimeout(mediaPeekTimer);
  mediaPeekTimer = setTimeout(() => { mediaPeek = false; retargetEars(); }, ms);
  retargetEars();
}
const trackTitle = () => (realMedia ? realMedia.title ?? '' : TRACKS[track][0]);
const trackArtist = () => (realMedia ? [realMedia.artist, realMedia.app?.toLowerCase()].filter(Boolean).join(' · ') : `${TRACKS[track][1]} · the demo queue`);
function setRealMedia(m) {
  if (!m && !realMedia) return;
  const changed = JSON.stringify(m ?? null) !== JSON.stringify(realMedia);
  realMedia = m ?? null;
  if (!changed) return;
  media = !!m;
  if (m) playing = m.playing;
  paintTransport();
  if (media) peekMedia(); else retargetEars();
  syncControls();
}
function transport(action) {
  if (!media) return;
  if (action === 'toggle') playing = !playing;
  else if (!realMedia) track = (track + (action === 'previous' ? -1 : 1) + TRACKS.length) % TRACKS.length;
  if (realMedia) bridge?.call('sys.media', { action }).catch(() => {});
  usage.log('media', action);
  paintTransport();
  if (!locked) peekMedia();
}
const lockPlayer = el.querySelector('[data-lock-player]');
function paintTransport() {
  mediaTrack.textContent = trackTitle();
  paintArtist();
  loadArt();
  for (const b of el.querySelectorAll('[data-transport=toggle]')) {
    b.innerHTML = glyph(playing ? 'pause' : 'play');
    b.setAttribute('aria-label', playing ? 'pause' : 'play');
  }
  lockPlayer.querySelector('[data-lp-title]').textContent = trackTitle();
  lockPlayer.querySelector('[data-lp-artist]').textContent = trackArtist();
  lockPlayer.toggleAttribute('data-paused', !playing);
  paintBraille(true);
}
function toggleMedia() {
  if (realMedia) return; // the mac's player is showing: the demo queue stays out of its way
  media = !media;
  if (media) {
    playing = true;
    paintTransport();
    peekMedia();
  } else retargetEars();
  syncLockColumn();
}
for (const root of [earsEl, lockPlayer]) root.addEventListener('click', (e) => {
  const action = e.target.closest('[data-transport]')?.dataset.transport;
  if (action) transport(action);
});
// the pointer on the notch brings the media row out, and it folds a moment after the pointer leaves
const notchHit = el.querySelector('[data-notch-hit]');
let notchLeaveTimer = 0;
for (const zone of [notchHit, earsEl]) {
  zone.addEventListener('pointerenter', () => { clearTimeout(notchLeaveTimer); if (!notchHover) { notchHover = true; retargetEars(); } });
  zone.addEventListener('pointerleave', () => {
    clearTimeout(notchLeaveTimer);
    notchLeaveTimer = setTimeout(() => { notchHover = false; retargetEars(); }, 500);
  });
}

// braille, as decoration that says something (the owner, taste/intermediate-1: "this sort of decoration is what i want
// to use this for"): the cover is the track's, a field seeded by its title that drifts while it plays and stops when it
// is paused; the meter is level bars, moving while it plays and flat when it is not. stand-ins for the art and the
// output's level, which the mac's players don't give.
const BRAILLE_BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]]; // [row][column] → the dot's bit
const seedOf = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
// sx, sy: dots of the field per dot drawn, so a small cover is the large one seen from further away
function brailleField(seed, cols, rows, t, sx = 1, sy = 1) {
  const a = 0.22 + seed * 0.2, b = 0.3 + seed * 0.25, c = seed * 6.28;
  let out = '';
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      let bits = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
        const x = (k * 2 + dx) * sx, y = (r * 4 + dy) * sy;
        const v = Math.sin(x * a + t * 0.9 + c) + Math.sin(y * b - t * 0.6 + c * 2) + Math.sin((x + y) * 0.15 + t * 0.4);
        if (v > 0.35) bits |= BRAILLE_BITS[dy][dx];
      }
      out += String.fromCharCode(0x2800 + bits);
    }
    if (r < rows - 1) out += '\n';
  }
  return out;
}
const lpCover = lockPlayer.querySelector('[data-lp-cover]');
let brailleT = 0;
function paintBraille(force = false) {
  if (!media) return;
  if (playing) brailleT += 0.12;
  if (!playing && !force) return;
  if (locked || force) lpCover.textContent = brailleField(seedOf(trackTitle()), 30, 5, brailleT);
}
setInterval(() => { if (media && playing && locked && !document.hidden && !manual) paintBraille(); }, 125);

// the album art: the mac's player's own through the bridge (bridge/sys.mjs, asked once a track), or a stand-in drawn
// from the title (two muted hues and a soft light), labelled as one in the row's artist line. its average colour, kept
// light enough to read on black, tints the waveform, as a live activity's does.
const artCache = new Map(); // track → { url, tint, standIn }
const trackKey = () => `${trackTitle()}\n${trackArtist()}`;
let artKey = null;
function standInArt(seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const x = c.getContext('2d');
  const h1 = Math.round(seed * 360), h2 = (h1 + 40 + Math.round(seed * 90)) % 360;
  const g = x.createLinearGradient(0, 0, 96, 96);
  g.addColorStop(0, `hsl(${h1} 42% 64%)`);
  g.addColorStop(1, `hsl(${h2} 38% 26%)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 96, 96);
  const r = x.createRadialGradient(30 + seed * 40, 28 + seed * 30, 0, 30 + seed * 40, 28 + seed * 30, 52);
  r.addColorStop(0, `hsl(${(h1 + 180) % 360} 45% 78% / 0.55)`);
  r.addColorStop(1, 'transparent');
  x.fillStyle = r;
  x.fillRect(0, 0, 96, 96);
  return c.toDataURL('image/png');
}
async function tintOf(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  [r, g, b] = [r, g, b].map((v) => v / (d.length / 4) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  const hue = max === min ? 0 : max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  return `hsl(${Math.round(hue * 60)} ${Math.round(Math.min(sat, 0.7) * 100)}% ${Math.round(Math.max(0.68, Math.min(l, 0.8)) * 100)}%)`;
}
// the row's second line: the artist, and on the mac's own player, whether the art is a stand-in (the demo queue is all one)
function paintArtist() {
  const a = artCache.get(trackKey());
  mediaArtist.textContent = [realMedia ? realMedia.artist : TRACKS[track][1], realMedia && a?.standIn ? 'stand-in art' : ''].filter(Boolean).join(' · ');
}
async function loadArt() {
  if (!media) return;
  const key = trackKey();
  if (key === artKey) return;
  artKey = key;
  let a = artCache.get(key);
  if (!a) {
    let url = null;
    if (realMedia && bridge) url = (await bridge.call('sys.art').catch(() => null))?.url ?? null;
    const standIn = !url;
    url ??= standInArt(seedOf(key));
    const tint = await tintOf(url).catch(() => 'var(--shell-ink)');
    a = { url, tint, standIn };
    artCache.set(key, a);
  }
  if (artKey !== key) return; // the track changed while this one's art came
  for (const e of el.querySelectorAll('[data-art]')) e.style.backgroundImage = `url("${a.url}")`;
  el.style.setProperty('--np-tint', a.tint);
  paintArtist();
}

// the waveform: five bars on their own spring (the surface spring), sent to new heights a few times a second while the
// music plays and down to dots when it stops. a stand-in for the output's level, which the mac doesn't give.
const waveBars = [...earsEl.querySelectorAll('.np-wave i')];
const waveSpring = new Spring({ value: waveBars.map(() => 0), ...tokens.motion.surface, minimum: waveBars.map(() => 0) });
const waveDriver = drive([waveSpring], () => waveBars.forEach((b, i) => (b.style.height = `${3 + 12 * clamp01(waveSpring.value[i])}px`)), { timeScale: () => (slow ? 0.2 : 1) });
setInterval(() => {
  const showing = media && /^media/.test(earsEl.dataset.activity ?? '') && earSpring.value[0] > NOTCH_W + 1;
  if (!showing || document.hidden || manual) return;
  waveSpring.retarget(waveBars.map((_, i) => (playing ? (0.3 + 0.7 * Math.random()) * (i === 0 || i === waveBars.length - 1 ? 0.6 : 1) : 0)));
  waveDriver.kick();
}, 170);

// the level: a spring from the old value to the new carries the fill, the figure and the glyph (the speaker's waves
// come in as it rises, the sun's rays lengthen)
const LEVEL_GLYPHS = {
  speaker: '<path d="M1.8 6h2.4l3.4-3v10l-3.4-3H1.8z" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path data-w="0" d="M9.6 6.3a2.4 2.4 0 0 1 0 3.4"/><path data-w="1" d="M11.2 4.9a4.4 4.4 0 0 1 0 6.2"/><path data-w="2" d="M12.8 3.5a6.4 6.4 0 0 1 0 9"/><path data-x d="M10 6l3.6 4M13.6 6 10 10"/></g>',
  sun: '<circle data-core cx="8" cy="8" r="2.8" fill="currentColor"/><g data-rays stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></g>',
};
let levelGlyph = null;
function setLevelGlyph(name) {
  if (levelGlyph === name) return;
  levelGlyph = name;
  levelIcon.innerHTML = name === 'headphones' ? glyph('headphones') : `<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true">${LEVEL_GLYPHS[name]}</svg>`;
}
function paintLevel() {
  const v = Math.max(0, Math.min(100, levelSpring.value[0]));
  levelFill.style.width = `${v}%`;
  levelValue.textContent = `${Math.round(v)}%`;
  if (levelGlyph === 'speaker') {
    levelIcon.querySelectorAll('[data-w]').forEach((w) => (w.style.opacity = String(clamp01((v - w.dataset.w * 33 + 2) / 18))));
    levelIcon.querySelector('[data-x]').style.opacity = String(clamp01(1 - v / 3));
  } else if (levelGlyph === 'sun') {
    const k = v / 100;
    levelIcon.querySelector('[data-core]').setAttribute('r', (2.2 + 0.9 * k).toFixed(2));
    const inner = 3.9 + 0.6 * k, outer = inner + 0.6 + 2 * k;
    levelIcon.querySelector('[data-rays]').innerHTML = Array.from({ length: 8 }, (_, i) => {
      const an = (i * Math.PI) / 4, cx = Math.cos(an), sy = Math.sin(an);
      return `<path d="M${(8 + cx * inner).toFixed(2)} ${(8 + sy * inner).toFixed(2)}L${(8 + cx * outer).toFixed(2)} ${(8 + sy * outer).toFixed(2)}"/>`;
    }).join('');
  }
}
function osd(kind, v, from) {
  const level = v ?? sys.levels[kind];
  // a fresh level grows from where it was; one already showing carries on from where its spring is
  if (osdKind !== kind) levelSpring.snapTo([from ?? level]);
  osdKind = kind;
  levelSpring.retarget([level]);
  const out = sys.outputs.find((o) => o.id === sys.output);
  setLevelGlyph(kind === 'volume' ? (out?.kind === 'headphones' ? 'headphones' : 'speaker') : 'sun');
  levelFeedback.setAttribute('aria-label', `${kind} ${level}%`);
  paintLevel();
  clearTimeout(osdTimer);
  osdTimer = setTimeout(() => { osdKind = null; retargetEars(); }, 1500);
  retargetEars();
}
// the lock in the notch: the padlock in the right ear while the lock screen is up, the shackle lifting for a moment
// after the password, then the notch folds back
let notchLock = null;
let notchLockTimer = 0;
function retargetEars() {
  const mediaActivity = !media ? null : mediaPeek || notchHover ? 'media' : playing ? 'media-compact' : null;
  const activity = notchLock ? 'lock' : osdKind ? 'level' : holding || mode || launcherOpen ? null : mediaActivity ?? (recording ? 'recording' : null);
  // keep the outgoing face for the duration of its collapse.
  if (activity) earsEl.dataset.activity = activity;
  earsEl.inert = !(activity === 'media' || activity === 'media-compact');
  earSpring.retarget(NOTCH_SHAPES[activity]?.() ?? [NOTCH_W, 0]);
  shackleSpring.retarget([notchLock === 'opening' ? 1 : 0]);
  notchHit.toggleAttribute('data-on', media && !locked);
  kick();
}
function stepLevel(kind, d) {
  const from = sys.levels[kind];
  sys.levels[kind] = Math.max(0, Math.min(100, from + d));
  osd(kind, undefined, from);
  if (kind === 'volume') sendVolume();
  if (ccOpen) panel.refresh();
  updateBar();
}

// ---- toasts: gone after a while or on a click ----
let toastTimer = 0;
let toastOn = false;
// agartha's island (the vm, 2026-12-03) has no toast card: the notification replaces the island's items, inline in the
// bar, as "app · title" after a bell in a small dark disc, centred where the items were, for about 3 s
const agToastEl = el.querySelector('[data-ag-toast]');
function showToastImpl(n) {
  if (ccOpen && (panel.page === 'notifications' || panel.page === 'calendar')) return panel.refresh();
  agToastEl.querySelector('[data-ag-toast-text]').textContent = n.app ? `${n.app} · ${n.title}` : n.title;
  toastOn = true;
  toastSpring.retarget([1]);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3000);
  kick();
}
function hideToast() {
  if (!toastOn) return;
  toastOn = false;
  toastSpring.retarget([0]);
  kick();
}
agToastEl.addEventListener('click', (e) => { e.stopPropagation(); hideToast(); setCC(true, 'notifications'); });
function updateBadge() {
  for (const c of el.querySelectorAll('[data-count]')) c.textContent = sys.notifications.length ? String(sys.notifications.length) : '';
  const bell = el.querySelector('[data-ag-bell]');
  if (bell) bell.hidden = !sys.notifications.length; // agartha's island: the bell only while there are notifications
}

// ---- the lock screen (system mode l, the panel's lock tile, super+alt+l on the host) ----
// rethought around the xmb (the owner, 2026-12-10: "should use the xmb clock at the very least, perhaps with a cool media
// player UI"; earlier, "maybe the ps3 clock can go here"). the clock is the xmb's box, grown out of the right edge and
// flared into it; under it, while something plays, the player, its cover a braille field; on the left a column in the
// xmb's manner, the focused item lit with its description open, the focus gliding on the small spring. the password
// field is the user's item's; typing from anywhere in the column goes back to it.
let locked = false;
const lockInput = lockEl.querySelector('input');
const lockClock = lockEl.querySelector('[data-lock-clock]');
const lockItems = [...lockEl.querySelectorAll('.lock-it')];
let lockFocus = 0; // an index into the items shown
let lockAsleep = false;
const shownLockItems = () => lockItems.filter((it) => it.dataset.it !== 'media' || media);
function syncLockColumn() {
  lockEl.querySelector('[data-it=media]').hidden = !media;
  lockPlayer.hidden = !media;
  lockFocus = Math.min(lockFocus, shownLockItems().length - 1);
  lockFocusSpring.retarget([lockFocus]);
  kick();
}
function lock() {
  if (locked) return;
  endHold();
  locked = true;
  usage.log('surface', 'lock', 'open');
  setCC(false); setLauncher(false); setMode(null);
  lockEl.hidden = false;
  lockFocus = 0;
  lockFocusSpring.snapTo([0]);
  syncLockColumn();
  tickLock();
  paintTransport();
  lockSpring.retarget([1]);
  clearTimeout(notchLockTimer);
  clearTimeout(mediaPeekTimer);
  mediaPeek = false;
  notchLock = 'locked';
  retargetEars();
  setTimeout(() => lockInput.focus({ preventScroll: true }), 50);
  kick();
}
function unlock() {
  locked = false; lockInput.value = ''; lockInput.blur(); lockSpring.retarget([0]);
  setSleep(false);
  // the notch shows the unlock: the shackle lifts, then the notch folds back
  notchLock = 'opening';
  retargetEars();
  clearTimeout(notchLockTimer);
  notchLockTimer = setTimeout(() => { notchLock = null; retargetEars(); }, 900);
  kick(); syncAppFocus();
}
function tickLock() {
  const d = new Date();
  lockEl.querySelector('.lock-time').textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  // the xmb's clock reads day/month before the time; the weekday short and secondary, as the bar's
  lockEl.querySelector('.lock-date').textContent = `${d.toLocaleDateString('en-GB', { weekday: 'short' }).toLowerCase()} ${d.getDate()}/${d.getMonth() + 1}`;
  lockEl.querySelector('[data-lock-user]').textContent = sys.user ?? 'user';
}
function setSleep(on) {
  // waking comes back to the password
  if (lockAsleep && !on) { lockFocus = 0; lockFocusSpring.retarget([0]); }
  lockAsleep = on;
  sleepSpring.retarget([on ? 1 : 0]);
  kick();
}
function lockMove(d) {
  lockFocus = Math.max(0, Math.min(shownLockItems().length - 1, lockFocus + d));
  lockFocusSpring.retarget([lockFocus]);
  kick();
}
lockInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (lockAsleep) { e.preventDefault(); return setSleep(false); }
  const it = shownLockItems()[lockFocus]?.dataset.it;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); return lockMove(e.key === 'ArrowUp' ? -1 : 1); }
  if (it === 'user') { if (e.key === 'Enter') unlock(); return; }
  // off the user's item: arrows and enter belong to the item, anything typed goes back to the password
  if (it === 'media' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return transport(e.key === 'ArrowLeft' ? 'previous' : 'next'); }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (it === 'media') transport('toggle');
    else if (it === 'sleep') setSleep(true);
    return;
  }
  if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) { lockFocus = 0; lockFocusSpring.retarget([0]); kick(); }
});
lockEl.addEventListener('pointerdown', (e) => {
  if (lockAsleep) { e.preventDefault(); return setSleep(false); }
  const it = e.target.closest('.lock-it');
  if (it) { lockFocus = shownLockItems().indexOf(it); lockFocusSpring.retarget([lockFocus]); kick(); }
  if (!e.target.closest('button')) setTimeout(() => lockInput.focus({ preventScroll: true }), 0);
});
function paintLock(kp) {
  lockEl.style.opacity = String(kp);
  if (kp < 0.001 && !locked) { lockEl.hidden = true; return; }
  // the clock slides out of the right edge, the player after it; the column rises a little into place
  lockClockX = (1 - kp) * (lockClock.offsetWidth + 2 * LOCK_FLARE);
  lockPlayerX = (1 - clamp01(kp * 1.15 - 0.15)) * (lockPlayer.offsetWidth + 2 * LOCK_FLARE);
  lockClock.style.transform = `translateX(${lockClockX}px)`;
  lockPlayer.style.transform = `translateX(${lockPlayerX}px)`;
  const col = lockEl.querySelector('[data-lock-col]');
  col.style.transform = `translateY(${(1 - kp) * 16}px)`;
  const f = lockFocusSpring.value[0];
  let y = 0;
  shownLockItems().forEach((it, i) => {
    const lit = clamp01(1 - Math.abs(i - f));
    it.style.top = `${y}px`;
    it.style.opacity = String(0.5 + 0.5 * lit);
    it.style.setProperty('--lit', lit.toFixed(3));
    const desc = it.querySelector('.txt > s');
    desc.style.opacity = String(clamp01(lit * 2 - 1));
    const extra = it.dataset.it === 'user' ? LOCK_DESC + LOCK_FIELD : LOCK_DESC;
    y += LOCK_ROW + extra * lit;
  });
  lockPlayer.style.setProperty('--lit', String(clamp01(1 - Math.abs(f - shownLockItems().findIndex((it) => it.dataset.it === 'media')))));
  const sl = clamp01(sleepSpring.value[0]);
  const sleepEl = lockEl.querySelector('[data-lock-sleep]');
  sleepEl.style.opacity = String(sl);
  sleepEl.style.visibility = sl > 0.001 ? 'visible' : 'hidden';
  // the glass follows the clock and the player out of the right edge: one outline, flared into the edge
  const tabs = [[lockClock, lockClockX], [lockPlayer, lockPlayerX]].map(([e, x]) => (e.hidden ? null
    : { side: 'right', top: e.offsetTop, height: e.offsetHeight, width: Math.max(0, e.offsetWidth - x), radius: NOTCH_CORNER }));
  const path = shellPath({ width: W, bar: 0, edges: tabs.filter(Boolean) });
  if (path !== lockPath) {
    lockPath = path;
    lockGlassEl.style.clipPath = lockLens.canvas.style.clipPath = `path('${path}')`;
  }
  const gv = lockGlassSpring.value;
  lockParts = tabs.map((t, i) => (t ? { x: W - t.width, y: t.top, w: t.width, h: t.height, amount: gv[i], present: clamp01(t.width / 24), clip: [W - t.width, t.top - t.radius, t.width, t.height + 2 * t.radius] } : { x: 0, y: 0, w: 0, h: 0, amount: 0, present: 0 }));
  lockLens.paint({ path, parts: lockParts, tint: shellTint(), pointer: lockPointer });
  if (!ditherFrame && sl < 0.999) ditherFrame = requestAnimationFrame(ditherTick);
}
let lockPath = '';
let lockParts = [];
let lockPointer = null;
let lockClockX = 0;
let lockPlayerX = 0;
// the dither runs on the clock while the lock shows and is awake; the lens bends a copy of it, taken a few times a
// second (the swell is slow enough that the copy keeps up)
let ditherFrame = 0;
let ditherCopied = 0;
function ditherTick(now) {
  ditherFrame = 0;
  if (lockEl.hidden || sleepSpring.value[0] > 0.999) return;
  if (!dither.paint(now / 1000)) return;
  if (now - ditherCopied > 250) {
    ditherCopied = now;
    lockLens.setGround(dither.canvas); // in the same frame as the draw, while its buffer still holds it
    lockLens.paint({ path: lockPath, parts: lockParts, tint: shellTint(), pointer: lockPointer });
  }
  ditherFrame = requestAnimationFrame(ditherTick);
}
// the pointer on the clock or the player: glass while it is there, lit from it
lockEl.addEventListener('pointermove', (e) => {
  const p = toLogical(e);
  lockPointer = p;
  const hit = lockParts.findIndex((q) => q.h > 1 && p.x >= q.x && p.y >= q.y && p.y <= q.y + q.h);
  const t = [0, 1].map((i) => (i === hit ? 1 : 0));
  if (t.some((v, i) => v !== lockGlassSpring.target[i])) lockGlassSpring.retarget(t);
  kick();
});
lockEl.addEventListener('pointerleave', () => { lockPointer = null; lockGlassSpring.retarget([0, 0]); kick(); });
const LOCK_ROW = 40;
const LOCK_DESC = 16;
const LOCK_FIELD = 40;
const LOCK_FLARE = 10; // the notch's corner: the clock and the player flare into the right edge as the panels do

// ---- capture: a region drag, the window, the screen, a colour. the file is a stand-in (the wallpaper), labelled ----
let captureKind = null;
function capture(kind) {
  if (kind === 'window' || kind === 'screen') return saveShot(kind);
  captureKind = kind;
  captureEl.hidden = false;
  captureEl.dataset.kind = kind;
  captureEl.querySelector('p').textContent = kind === 'colour' ? 'click to pick a colour · esc cancels' : 'drag a region · esc cancels';
  captureEl.querySelector('.sel').style.cssText = 'display:none';
}
function endCapture() { captureKind = null; captureEl.hidden = true; }
let capStart = null;
captureEl.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  const p = toLogical(e);
  if (captureKind === 'colour') { pickAt(p); return endCapture(); }
  capStart = p;
  captureEl.setPointerCapture(e.pointerId);
});
captureEl.addEventListener('pointermove', (e) => {
  if (!capStart) return;
  const p = toLogical(e);
  const r = { x: Math.min(p.x, capStart.x), y: Math.min(p.y, capStart.y), w: Math.abs(p.x - capStart.x), h: Math.abs(p.y - capStart.y) };
  captureEl.querySelector('.sel').style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  captureEl.querySelector('p').textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`;
});
captureEl.addEventListener('pointerup', (e) => {
  if (!capStart) return;
  const p = toLogical(e);
  const w = Math.round(Math.abs(p.x - capStart.x));
  const h = Math.round(Math.abs(p.y - capStart.y));
  capStart = null;
  endCapture();
  if (w > 4 && h > 4) saveShot('region', `${w}×${h}`);
});
function saveShot(kind, size = kind === 'window' ? 'the focused window' : `${W}×${H}`) {
  flashEl.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' });
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.');
  const path = `~/Pictures/Screenshots/Screenshot ${stamp}.png`;
  if (vfs.real) return desktop.notify({ title: 'screenshot', body: `${size} · a stand-in: nothing is written into the real home folder`, app: 'capture' });
  try { vfs.mkdir('~/Pictures/Screenshots', undefined, { parents: true }); } catch {}
  vfs.link(path, wallpaperUrl(), 0);
  desktop.notify({ title: 'screenshot saved', body: `${size} · ${vfs.pretty(vfs.normalize(path))} (a stand-in: the file shows the wallpaper)`, app: 'capture' });
}
function pickAt(p) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const k = Math.max(W / img.width, H / img.height);
    ctx.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
    const [r, g, b] = ctx.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data;
    const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
    navigator.clipboard?.writeText(hex).catch(() => {});
    desktop.notify({ title: `picked ${hex}`, body: 'copied (a stand-in: picked from the wallpaper, not the windows)', app: 'capture' });
  };
  img.src = wallpaperUrl();
}

// the shell taking focus takes the ring from the window (one focus, outlined the same way: shell.md, 2026-10-22)
function focusChanged() {
  focusSpring.retarget([shellFocused() ? 1 : 0]);
  syncAppFocus();
  for (const t of tiles.values()) t.ringSpring.retarget([t.el.dataset.focused === 'true' && !shellFocused() ? 1 : 0]);
  refreshSlides(); // the sliding selection re-reads its fill: lit in the focused window, flat in the rest (focus-depth)
  kick();
}

// ---- the overview: niri's zoomed-out view of the workspaces (zoom 0.5, niri's default) ----
const ZOOM = 0.5;
const WS_GAP = 0.12 * H; // the space between workspaces in the overview, in unzoomed px (a stand-in)
function setOverview(open) {
  if (open === overviewOpen) return;
  overviewOpen = open;
  usage.log('surface', 'overview', open ? 'open' : 'close');
  if (open) { endHold(); setCC(false); setLauncher(false); }
  overviewSpring.retarget([open ? 1 : 0]);
  syncAppFocus();
  kick();
}

// ---- tiles ----
function createTile(id, app, title) {
  const div = document.createElement('div');
  div.className = 'tile';
  div.dataset.id = id;
  div.dataset.app = app;
  div.dataset.toolkit = APPS[app]?.toolkit ?? '';
  div.innerHTML = `<div class="xray"></div><div class="app"></div><div class="ring"></div>`;
  const t = {
    el: div,
    ring: div.querySelector('.ring'),
    spring: new Spring({ value: [0, 0, 1, 1, 0, 0], ...spring('window-movement'), minimum: [-Infinity, -Infinity, 1, 1, 0] }),
    ringSpring: new Spring({ value: [0], ...spring('focus-ring'), minimum: [0] }),
    closing: false,
    ws: 0,
  };
  tiles.set(id, t);
  // the app draws into the window's content element (apps/index.js has the contract)
  const spec = APPS[app];
  const win = {
    id,
    setTitle: (text) => { const m = modelTile(id); if (m) m.title = text; if (niri.focusedId() === id) updateBar(); },
    close: () => closeWindow(id),
    // an app's own fullscreen button (loupe's): niri's fullscreen for this window
    toggleFullscreen: () => { niri.focusId(id); niri.toggleFullscreen(); reconcile(); },
    isFocused: () => niri.focusedId() === id && !shellFocused(),
  };
  try {
    t.inst = spec?.create({ el: div.querySelector('.app'), args: windowArgs.get(id) ?? {}, vfs, desktop, win }) ?? {};
  } catch (err) {
    console.error(err);
    div.querySelector('.app').textContent = `${app}: ${err.message}`;
    t.inst = {};
  }
  springs.push(t.spring, t.ringSpring);
  return t;
}
const allTiles = () => niri.workspaces.flatMap((w) => [...w.columns.flatMap((c) => c.tiles), ...w.floating.map((f) => f.tile)]);
const modelTile = (id) => allTiles().find((x) => x.id === id);

// bring the drawn tiles in line with the model: new tiles open from their centre, closed tiles fade out.
let liveSwipe = false;
let swipeVelocity = 0;
function reconcile() {
  const seen = new Set();
  let coversWallpaper = false;
  niri.workspaces.forEach((ws, wi) => {
    for (const r of niri.rects(wi)) {
      seen.add(r.id);
      if (wi === niri.current && r.fullscreen && Math.abs(r.x) < 0.01) coversWallpaper = true;
      let t = tiles.get(r.id);
      const model = allTiles().find((x) => x.id === r.id);
      if (!t) {
        t = createTile(r.id, model?.app ?? 'terminal', model?.title);
        // niri's open: the window starts at 60% of its size, centred on its place, and fades in as it grows
        t.spring.snapTo([r.x + r.w * 0.2, r.y + r.h * 0.2, r.w * 0.6, r.h * 0.6, 0, 0]);
      }
      if (t.el.parentNode !== layers[wi]) layers[wi].append(t.el);
      t.ws = wi;
      t.closing = false;
      // floating windows stack above the columns. the unused tabs fade out in place.
      t.el.toggleAttribute('data-floating', !!r.floating);
      t.el.toggleAttribute('data-fullscreen', !!r.fullscreen);
      t.el.toggleAttribute('data-hidden', !!r.hidden);
      t.el.style.zIndex = r.floating ? String(10 + r.tile) : r.fullscreen ? '5' : '';
      t.tabs = r.tabs && !r.hidden ? r.tabs : null;
      const to = [r.x, r.y, r.w, r.h, r.hidden ? 0 : 1, r.fullscreen ? 1 : 0];
      const ring = r.focused && !shellFocused() ? 1 : 0;
      if (dragging?.id === r.id) { /* the pointer has it */ }
      else if (still || liveSwipe || resizing) {
        // a swipe moves the windows with the fingers: the springs are snapped, and carry the finger's velocity
        t.spring.snapTo(to, liveSwipe ? [swipeVelocity, 0, 0, 0, 0, 0] : undefined);
        t.ringSpring.snapTo([ring]);
      } else { t.spring.retarget(to); t.ringSpring.retarget([ring]); }
      t.el.dataset.focused = String(r.focused);
    }
  });
  for (const [id, t] of tiles) {
    if (seen.has(id) || t.closing) continue;
    t.closing = true;
    // niri's close: the window shrinks a little and fades out, then is removed
    const [x, y, w, h, , fullscreen] = t.spring.value;
    t.spring.retarget([x + w * 0.05, y + h * 0.05, w * 0.9, h * 0.9, 0, fullscreen]);
    t.ringSpring.retarget([0]);
  }
  if (still) fsSpring.snapTo([Number(coversWallpaper)]);
  else fsSpring.retarget([Number(coversWallpaper)]);
  viewChanged();
  updateBar();
  kick();
}

function wallpaperUrl() { return wallUrl(document.querySelector('select[data-wall]')?.value) ?? wallUrl(wallNames[0]); }
function updateBar() {
  const model = allTiles().find((x) => x.id === niri.focusedId());
  // agartha's focusedWindow (compact, no icon): the window's title, truncated in the middle; on the mac it sits left,
  // since the centre is the housing
  barEl.querySelector('[data-title]').textContent = model ? midTrunc(model.title || '', 64) : '';
  agPillEls.forEach((b, i) => {
    b.setAttribute('aria-current', String(i === niri.current));
    b.title = wsNames[i] || `workspace ${i + 1}`;
  });
  agPillSpring.retarget(niri.workspaces.map((_, i) => (i === niri.current ? AG_PILL.current : AG_PILL.other)));
  // the island's status, "notable" content (islandHomeStatusContent): the network and bluetooth glyphs, struck through
  // and dimmed when off; the bell only while there are notifications
  el.querySelector('[data-ag-status]').innerHTML = `${glyph(sys.toggles.wifi ? 'wifi' : 'wifiOff', `glyph${sys.toggles.wifi ? '' : ' off'}`)}${glyph(sys.toggles.bluetooth ? 'bt' : 'btOff', `glyph${sys.toggles.bluetooth ? '' : ' off'}`)}`;
  updateBadge();
  syncAppFocus();
}

// ---- paint: one frame from the springs ----
const clamp01 = (x) => Math.max(0, Math.min(1, x));
let tintRead = { at: -1e9, v: [0, 0, 0, 0] };
function shellTint() {
  const now = performance.now();
  if (now - tintRead.at < 1000) return tintRead.v;
  // any css colour (the computed one is oklab) to srgb, through a 1 px canvas
  const cx = (shellTint.cx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }));
  cx.clearRect(0, 0, 1, 1);
  cx.fillStyle = getComputedStyle(glassEl, '::after').backgroundColor;
  cx.fillRect(0, 0, 1, 1);
  const [rr, gg, bb, a] = cx.getImageData(0, 0, 1, 1).data;
  tintRead = { at: now, v: [rr / 255, gg / 255, bb / 255, a / 255] };
  return tintRead.v;
}
// a rounded rect as an svg path, in screen px
function roundRectPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  const f = (n) => Math.round(n * 100) / 100;
  return `M ${f(x + r)} ${f(y)} H ${f(x + w - r)} A ${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)} V ${f(y + h - r)} `
    + `A ${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)} H ${f(x + r)} A ${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)} `
    + `V ${f(y + r)} A ${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)} Z`;
}
function paintWindowGlass(t, id, sx, sy, sw, sh, z, fullscreen) {
  const want = !locked && !overviewOpen && !t.closing && id === niri.focusedId() && !shellFocused() ? 1 : 0;
  if (!t.glass && !want) return;
  if (t.glass && !want && !t.glass.spring.running && t.glass.spring.value[0] < 0.002) return dropWindowGlass(t);
  const { lens: winLens, spring } = windowGlass(t);
  if (spring.target[0] !== want) { spring.retarget([want]); kick(); }
  // the lens's canvas is the screen's size: inside the window it sits at the window's offset, scaled with the overview
  Object.assign(winLens.canvas.style, { left: `${-sx / z}px`, top: `${-sy / z}px`, width: `${W / z}px`, height: `${H / z}px` });
  Object.assign(winLens.edge.style, { left: `${-sx / z}px`, top: `${-sy / z}px`, width: `${W / z}px`, height: `${H / z}px` });
  const amount = clamp01(spring.value[0]) * (1 - fullscreen);
  const path = roundRectPath(sx, sy, sw, sh, geo().r * z * (1 - fullscreen));
  // the pillow's shade grows with the window (the bending does not: it is the reference's 18 across 16 at every size)
  const body = Math.round(Math.max(48, Math.min(120, Math.min(sw, sh) * 0.12)) / 4) * 4;
  winLens.paint({ path, parts: [{ x: sx, y: sy, w: sw, h: sh, amount, present: 0 }], pointer: glassPointer, body, edge: false });
}
function paint() {
  const o = overviewSpring.value[0];
  const z = 1 - (1 - ZOOM) * o;
  const cy = BAR + (H - BAR) / 2; // the overview zooms about the work area's centre
  const v = wsSpring.value[0] / H; // the current workspace, fractional while it slides
  const pitch = H + WS_GAP * o;
  // a layer maps its own (x, y) to the screen as: (W/2·(1−z) + x·z, cy·(1−z) + (ly + y)·z)
  const lx = (W / 2) * (1 - z);
  layers.forEach((l, i) => {
    const ly = (i - v) * pitch;
    l.style.transform = `translate(${lx}px, ${cy * (1 - z) + ly * z}px) scale(${z})`;
    l.firstElementChild.style.opacity = String(o);
    l._y = cy * (1 - z) + ly * z;
  });
  backdropEl.style.opacity = String(o);
  agPillEls.forEach((b, i) => (b.style.width = `${agPillSpring.value[i]}px`));

  const sceneWins = [];
  for (const [id, t] of tiles) {
    const [x, y, w, h, a, fullscreen] = t.spring.value;
    Object.assign(t.el.style, { transform: `translate(${x}px, ${y}px)`, width: `${w}px`, height: `${h}px`, opacity: String(clamp01(a)) });
    // xray: the shared blurred wallpaper, placed where this window is on the screen (it doesn't move with the window)
    const sx = lx + x * z;
    const sy = (layers[t.ws]?._y ?? 0) + y * z;
    t.el.style.setProperty('--xray-size', `${W / z}px ${H / z}px`);
    t.el.style.setProperty('--xray-position', `${-sx / z}px ${-sy / z}px`);
    t.el.style.setProperty('--tile-fullscreen', clamp01(fullscreen));
    paintWindowGlass(t, id, sx, sy, w * z, h * z, z, clamp01(fullscreen));
    if (a > 0.01 && sx < W && sy < H && sx + w * z > 0 && sy + h * z > 0) {
      const fa = clamp01(t.ringSpring.value[0]);
      sceneWins.push({ el: t.el, x: sx, y: sy, w: w * z, h: h * z, r: geo().r * z * (1 - clamp01(fullscreen)), a: clamp01(a), xa: 1 - clamp01(fullscreen),
        s: SHADOW_FAINT + (SHADOW_FULL - SHADOW_FAINT) * fa, z: +t.el.style.zIndex || 0 });
    }
    // focus is the ring and the shadow (agartha config/niri/focus.kdl): the focused window casts niri's full shadow
    // (#0007), the others the faint one (#00000028), both riding the focus-ring spring, as the ring does
    const f = clamp01(t.ringSpring.value[0]);
    t.ring.style.opacity = String(f * RING.maxOpacity * (1 - o) * (1 - clamp01(fullscreen)));
    t.el.style.setProperty('--shadow-a', String(SHADOW_FAINT + (SHADOW_FULL - SHADOW_FAINT) * f));
    // niri's tab indicator: a thin bar in the gap left of a tabbed column, one segment per tab, the current one lit
    if (t.tabs) {
      if (!t.tabEl) { t.tabEl = document.createElement('div'); t.tabEl.className = 'tab-indicator'; }
      if (t.tabEl.parentNode !== t.el.parentNode) t.el.parentNode.append(t.tabEl);
      t.tabEl.innerHTML = Array.from({ length: t.tabs.count }, (_, i) => `<i ${i === t.tabs.index ? 'data-on' : ''}></i>`).join('');
      Object.assign(t.tabEl.style, { transform: `translate(${x - 7}px, ${y}px)`, height: `${h}px`, opacity: String(clamp01(a)) });
    } else if (t.tabEl) { t.tabEl.remove(); t.tabEl = null; }
    if (t.closing && a < 0.01 && !t.spring.running) {
      try { t.inst?.destroy?.(); } catch (err) { console.error(err); }
      t.tabEl?.remove();
      t.el.remove();
      tiles.delete(id);
      springs.splice(springs.indexOf(t.spring), 1);
      springs.splice(springs.indexOf(t.ringSpring), 1);
      if (t.glass) dropWindowGlass(t);
    }
  }

  paintScene(sceneWins.sort((p, q) => p.z - q.z));

  // fullscreen below the notch: the notch grows across the bar (mac-mode.md), the bar's contents fade under it
  const fs = clamp01(fsSpring.value[0]) * (1 - o);
  const kp = clamp01(lockSpring.value[0]);
  el.style.setProperty('--fullscreen', fs);
  el.style.setProperty('--desktop-wallpaper-presence', 1 - fs * (1 - kp));
  notchGrowEl.style.width = `${NOTCH_W + (W - NOTCH_W) * fs}px`;
  notchGrowEl.style.visibility = fs > 0 ? 'visible' : 'hidden';
  // the bar stays while a window is fullscreen (the owner, 2026-12-10: "the buttons in the top bar part of the shell's
  // frame should not go away but be displayed as white over black. they should glow when hovered over but not go
  // glassy"): white on the notch grown across the strip; the glass is already faded out by fs (lens.paint's fade).
  // it had faded out, with a glance (the time, the battery) shown only while the modifier was held
  el.toggleAttribute('data-fs', fs > 0.5);
  barEl.toggleAttribute('data-no-plate', fs > 0.5); // the pointer doesn't take a button's bounds there: the button glows
  const [earW, earDown] = earSpring.value;
  const activity = earsEl.dataset.activity;
  const shape = NOTCH_SHAPES[activity]?.();
  const earsVisible = earW > NOTCH_W + 0.5 || earDown > 0.5;
  // how far the notch has reached its shape, by whichever of width and depth it grows in
  const ep = shape ? clamp01(Math.min(shape[0] > NOTCH_W ? (earW - NOTCH_W) / (shape[0] - NOTCH_W) : 1, shape[1] ? earDown / shape[1] : 1)) : 0;
  const activityOverFullscreen = fs > 0 && earsVisible && (activity === 'level' || activity === 'media');
  earsEl.toggleAttribute('data-over-fullscreen', activityOverFullscreen);

  // the shell's outline: the bar, the control centre (right) and the launcher (centre, out of the notch)
  const g = geo();
  const cp = ccSpring.value[0];
  const lp = launchSpring.value[0];
  const tp = toastSpring.value[0];
  const right = { width: ccOpen || cp > 0.001 ? ccWSpring.value[0] : CC_W, height: cp * ccHeight, radius: g.pr };
  const [hw, hh] = hintSpring.value;
  const lw = Math.max(NOTCH_W + (LAUNCH_W - NOTCH_W) * lp, hw);
  const centre = { x: (W - lw) / 2, width: lw, height: Math.max(lp * launchHeight, hh), radius: g.pr };
  // the shell's frost is live: what is beneath it shows through, windows too, as the rim now bends them (it sampled the
  // wallpaper alone, niri's x-ray, but for fullscreen: docs/history.md, "blur, tint and fullscreen trial"; relaxed on
  // 2026-12-10 so the frost and the rim agree)
  glassEl.toggleAttribute('data-live-blur', true);
  const hp = clamp01((hw - NOTCH_W) / (HINT_W - NOTCH_W));
  const dp = clamp01(dockSpring.value[0]) * (1 - fs);
  const dock = { side: 'bottom', x: (W - DOCK_W) / 2, bottom: H, width: DOCK_W, height: DOCK_H * dp, radius: g.pr };
  Object.assign(dockEl.style, { left: `${dock.x}px`, width: `${DOCK_W}px`, top: `${H - dock.height}px`, height: `${dock.height}px`, visibility: dp > 0.001 ? 'visible' : 'hidden' });
  dockEl.firstElementChild.style.opacity = String(clamp01((dp - 0.3) / 0.7));
  const d = shellPath({ width: W, bar: BAR, right, centre, edges: [dock], frame: g.pr });
  if (d !== paintedShellPath) {
    paintedShellPath = d;
    const clip = `path('${d}')`;
    glassEl.style.clipPath = clip;
    blackEl.style.clipPath = clip;
    lens.canvas.style.clipPath = clip;
    for (const p of fxPaths) p.setAttribute('d', d);
  }
  // niri's shadow and focus ring around the shell, only while the shell has focus (frameShadowOnFocus). drawn always,
  // they laid a line under the bar and a shadow cut off across every window's top (the owner, 2026-12-10: "what is with
  // the lines at the top of each window in niri?")
  const fxA = clamp01(focusSpring.value[0]);
  fxEl.style.opacity = String(fxA);
  fxEl.style.visibility = fxA > 0.001 ? 'visible' : 'hidden';
  // which surfaces were just sent somewhere: each becomes glass, and flat blur once it is still
  glassSent().forEach((k, i) => { if (glassKeys[i] !== k) summonGlass(i); glassKeys[i] = k; });
  const gv = glassSpring.value;
  // present: how far out each surface is, for the edge it keeps at rest. the bar is the frame's visible part, and its
  // foot the frame's inner edge, so it keeps the same edge as the surfaces out of it: one line along the whole frame
  const out = (h) => clamp01(h / 24);
  // clip: where each surface's edge line is drawn: its own sides and fillets, never the bar's foot beside it
  const R = g.pr;
  const below = (x, w, h) => [x - R, BAR, w + 2 * R, h + R];
  const parts = [
    { x: W - right.width, y: BAR, w: right.width, h: right.height, amount: gv[0], present: out(right.height), clip: below(W - right.width, right.width, right.height) },
    { x: centre.x, y: BAR, w: lw, h: centre.height, amount: gv[1], present: out(centre.height), clip: below(centre.x, lw, centre.height) },
    { x: dock.x, y: H - dock.height, w: dock.width, h: dock.height, amount: gv[2], present: out(dock.height), clip: [dock.x - R, H - dock.height, dock.width + 2 * R, dock.height] },
    // the bar's foot, and the frame's inner corners where it turns down into the screen's sides
    { x: 0, y: 0, w: W, h: BAR, amount: gv[3], present: 1, clip: [[0, 0, W, BAR], [0, BAR, R, R], [W - R, BAR, R, R]] },
  ];
  glassParts = parts;
  lens.paint({ path: d, parts, fade: 1 - fs, tint: shellTint(), pointer: glassPointer });
  // the notch grown: black from the housing, fading into the blur every way, sideways along the strip as well as down
  // (the owner, 2026-12-10: "the notch blur should go all ways and it should never form a harsh line"). it was black
  // across the launcher's whole width down to the bar's foot, then a ramp: a hard line at the foot and at both sides.
  // an ellipse from the housing's middle, solid over the housing, falling off as (1 − t)² to nothing at its rim
  const fall = Math.max(24, Math.min(90, centre.height * 0.5));
  const rx = lw / 2;
  const ry = BAR + fall;
  const core = Math.min(0.9, Math.hypot(NOTCH_W / 2 / rx, BAR * 0.75 / ry));
  const stops = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => `rgb(0 0 0 / ${((1 - t) ** 2).toFixed(3)}) ${((core + (1 - core) * t) * 100).toFixed(1)}%`);
  Object.assign(blackRamp.style, {
    left: `${centre.x}px`, width: `${lw}px`, height: `${BAR + centre.height}px`,
    background: `radial-gradient(${rx}px ${ry}px at 50% 0, #000 0, ${stops.join(', ')})`,
    // no notch, nothing to grow black from; in light mode it reads as a dark smudge on the light glass, so it is
    // fainter there (the housing stays black: it is hardware)
    opacity: String(NOTCH_W ? clamp01(Math.max(lp, hp) * 4) * (el.dataset.scheme === 'light' ? 0.35 : 1) : 0),
  });
  // the hint rides the centre's growth: the line in the strip (black), the list below in the blur
  const hintOpacity = (mode ? clamp01((hp - 0.4) / 0.6) : clamp01(hp * 2 - 1)) * (1 - ep);
  Object.assign(hintEl.style, { left: `${(W - HINT_W) / 2}px`, opacity: String(hintOpacity), visibility: hp > 0.01 ? 'visible' : 'hidden',
    clipPath: `inset(0 ${(HINT_W - lw) / 2}px calc(100% - ${BAR + hh}px) ${(HINT_W - lw) / 2}px)` });
  const hp2 = clamp01(holdSpring.value[0]) * (1 - fs);
  holdLayer.style.opacity = String(hp2);
  holdLayer.style.visibility = hp2 > 0.001 ? 'visible' : 'hidden';
  // agartha's inline toast: the island's items and the toast cross-fade on the same spring
  barEl.querySelector('.side.right').style.setProperty('--toast', !ccOpen ? tp.toFixed(3) : '0');
  agToastEl.style.visibility = tp > 0.01 && !ccOpen ? 'visible' : 'hidden';
  // the notch: one width centred on the housing, and a depth below the strip
  // its corner is the notch's at every size (the owner, 2026-12-10: "the dynamic island also takes the window corner
  // radii and not the notch radii"): it grew with the depth, to 30 with a row below, and read as a window's corner
  const earR = Math.min(notchState.radius, (BAR + earDown) / 2, earW / 2);
  Object.assign(earsEl.style, { left: `${(W - earW) / 2}px`, width: `${earW}px`, height: `${BAR + earDown}px`, visibility: earsVisible ? 'visible' : 'hidden',
    borderRadius: `0 0 ${earR}px ${earR}px` });
  // the grown notch flares into the bezel as the housing does (the owner, 2026-12-10: "where is the concave top
  // corners?"): the housing's 4, in proportion to the notch's corner (which no longer grows)
  const flare = NOTCH_W && earsVisible ? Math.min(notchState.radius, FLARE * (earR / notchState.radius)) : 0;
  // the live activity: the art moves from the left ear (20, in the strip) into the opened row (44, below it) as the notch
  // deepens, the waveform stays in the right ear; both fade in as the notch widens to hold them
  if (/^media/.test(activity ?? '')) {
    const xp = NOTCH_W ? clamp01(earDown / MEDIA_DEPTH) : 0;
    const size = 20 + 24 * xp;
    Object.assign(npArt.style, { left: `${9 + 5 * xp}px`, top: `${6 + (BAR + 8 - 6) * xp}px`, width: `${size}px`, height: `${size}px`, borderRadius: `${5 + 5 * xp}px` });
    const shown = String(clamp01((earW - NOTCH_W - 16) / (2 * MEDIA_EAR - 16)));
    npArt.style.opacity = shown;
    npWave.style.opacity = shown;
  }
  notchFlares.forEach((f, i) => {
    f.style.setProperty('--f', `${flare}px`);
    f.style.visibility = flare ? 'visible' : 'hidden';
    f.style.left = `${i ? (W + earW) / 2 - 1 : (W - earW) / 2 - flare}px`;
  });
  Object.assign(notchHit.style, { left: `${(W - Math.max(earW, NOTCH_W)) / 2}px`, width: `${Math.max(earW, NOTCH_W)}px`, height: `${BAR + earDown}px` });
  earSides.forEach((side) => {
    side.style.width = `${Math.max(0, (earW - NOTCH_W) / 2)}px`;
    side.style.opacity = String(clamp01((ep - 0.4) / 0.6));
  });
  faceEl.style.opacity = String(clamp01((ep - 0.45) / 0.55));
  const sh = clamp01(shackleSpring.value[0]);
  shackleEl.style.transform = `translateY(${-sh * 1.6}px) rotate(${sh * 22}deg)`; // it swings open on its right leg
  // the lock screen fades over everything
  paintLock(kp);
  if (activity === 'level') paintLevel();
  // the contents ride inside their panels, clipped to how far each has grown
  ccEl.style.height = `${right.height}px`;
  ccEl.style.width = `${right.width}px`;
  ccEl.firstElementChild.style.opacity = String(clamp01((cp - 0.25) / 0.75));
  ccEl.style.visibility = cp > 0.001 ? 'visible' : 'hidden';
  // the clip follows the shape's width as well as its height; the contents keep their full width, centred, so the
  // growing shape uncovers them rather than squeezing them
  Object.assign(launcherEl.style, { left: `${centre.x}px`, width: `${lw}px`, height: `${centre.height}px`, visibility: lp > 0.001 ? 'visible' : 'hidden' });
  Object.assign(launcherEl.firstElementChild.style, { opacity: String(clamp01((lp - 0.3) / 0.7)), transform: `translateX(${(lw - LAUNCH_W) / 2}px)` });
}

function switchWorkspace(delta) {
  const before = niri.current;
  niri.focusWorkspace(delta);
  if (niri.current === before) return;
  wsSpring.retarget([niri.current * H]);
  reconcile();
}

// ---- keys: the chords. niri's binds as agartha ships them (config/niri/base.kdl) with the owner's own on top
// (dotfiles/hosts/desktop/niri/config.kdl: mod+t, h j k l beside the arrows, u i beside page up and down), checked
// against both on 2026-12-10 (the owner: "please try to make my niri shortcuts match agartha and dotfiles"). mod is
// ⌘ on the mac host and ⌥ in a browser (⌘ is the browser's own there). not modelled: the window heights (mod+ctrl+r,
// mod+ctrl+shift+r, mod+shift+minus and equal), mod+m, mod+ctrl+f, mod+ctrl+c, mod+escape and mod+shift+p. they're taken in the capture phase, before the focused app sees
// them; every other key goes to the app (apps/index.js). letters are read by their code, so option doesn't change them.
const MOD = hosted ? '⌘' : '⌥';
const isMod = (e) => (hosted ? e.metaKey : e.altKey);
function focusedTile() { return tiles.get(niri.focusedId()); }
function act(fn) { return () => { fn(); if (launcherOpen) setLauncher(false); if (ccOpen) setCC(false); reconcile(); }; }
// [code, ctrl, shift, action, what (for the cheat sheet)]
const CHORDS = [
  ['KeyT', 0, 0, act(() => openApp('terminal', undefined, false)), 'open a terminal'],
  ['KeyO', 0, 0, () => setOverview(!overviewOpen), 'overview'],
  ['KeyQ', 0, 0, () => closeWindow(niri.focusedId()), 'close window'],
  ['ArrowLeft', 0, 0, act(() => niri.focusColumn(-1)), 'focus column left'],
  ['ArrowRight', 0, 0, act(() => niri.focusColumn(1)), 'focus column right'],
  ['ArrowUp', 0, 0, act(() => niri.focusWindow(-1)), 'focus window up'],
  ['ArrowDown', 0, 0, act(() => niri.focusWindow(1)), 'focus window down'],
  ['KeyH', 0, 0, act(() => niri.focusColumn(-1)), null],
  ['KeyL', 0, 0, act(() => niri.focusColumn(1)), null],
  ['KeyK', 0, 0, act(() => niri.focusWindow(-1)), null],
  ['KeyJ', 0, 0, act(() => niri.focusWindow(1)), null],
  ['ArrowLeft', 1, 0, act(() => niri.moveColumn(-1)), 'move column left'],
  ['ArrowRight', 1, 0, act(() => niri.moveColumn(1)), 'move column right'],
  ['ArrowUp', 1, 0, act(() => niri.moveWindow?.(-1)), 'move window up'],
  ['ArrowDown', 1, 0, act(() => niri.moveWindow?.(1)), 'move window down'],
  ['KeyH', 1, 0, act(() => niri.moveColumn(-1)), null],
  ['KeyL', 1, 0, act(() => niri.moveColumn(1)), null],
  ['KeyK', 1, 0, act(() => niri.moveWindow?.(-1)), null],
  ['KeyJ', 1, 0, act(() => niri.moveWindow?.(1)), null],
  ['Home', 0, 0, act(() => niri.focusFirstColumn()), 'first column'],
  ['End', 0, 0, act(() => niri.focusLastColumn()), 'last column'],
  ['Home', 1, 0, act(() => niri.moveColumnTo(0)), 'move column to first'],
  ['End', 1, 0, act(() => niri.moveColumnTo(niri.ws.columns.length - 1)), 'move column to last'],
  ['KeyU', 0, 0, () => switchWorkspace(1), 'workspace down'],
  ['KeyI', 0, 0, () => switchWorkspace(-1), 'workspace up'],
  ['PageDown', 0, 0, () => switchWorkspace(1), null],
  ['PageUp', 0, 0, () => switchWorkspace(-1), null],
  ['KeyU', 1, 0, () => moveColumnToWorkspace(1), 'move column to workspace down'],
  ['KeyI', 1, 0, () => moveColumnToWorkspace(-1), 'move column to workspace up'],
  ['PageDown', 1, 0, () => moveColumnToWorkspace(1), null],
  ['PageUp', 1, 0, () => moveColumnToWorkspace(-1), null],
  ['KeyU', 0, 1, () => moveWorkspace(1), 'move workspace down'],
  ['KeyI', 0, 1, () => moveWorkspace(-1), 'move workspace up'],
  ['PageDown', 0, 1, () => moveWorkspace(1), null],
  ['PageUp', 0, 1, () => moveWorkspace(-1), null],
  // the monitor binds: one screen here, so they do nothing, as niri does with one monitor (and keep the keys from the app)
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'].flatMap((code, i) => [
    [code, 0, 1, () => {}, i ? null : 'focus monitor (one screen here)'],
    [code, 1, 1, () => {}, i ? null : 'move column to monitor (one screen here)'],
  ]),
  ['BracketLeft', 0, 0, act(() => niri.consumeOrExpel?.(-1)), 'consume or expel left'],
  ['BracketRight', 0, 0, act(() => niri.consumeOrExpel?.(1)), 'consume or expel right'],
  ['Comma', 0, 0, act(() => niri.consumeIntoColumn?.()), 'consume into column'],
  ['Period', 0, 0, act(() => niri.expelFromColumn?.()), 'expel from column'],
  ['Equal', 0, 0, act(() => niri.cyclePreset()), 'next column width'],
  ['Minus', 0, 0, act(() => niri.cyclePreset?.(-1)), 'previous column width'],
  ['KeyF', 0, 0, act(() => niri.maximizeColumn?.()), 'maximise column'],
  ['KeyF', 0, 1, act(() => niri.toggleFullscreen?.()), 'fullscreen'],
  ['KeyC', 0, 0, act(() => niri.centerColumn?.()), 'centre column'],
  ['KeyV', 0, 0, act(() => niri.toggleFloating?.()), 'float or tile'],
  ['KeyW', 0, 0, act(() => niri.toggleTabbed?.()), 'tabbed column'],
  ['KeyV', 0, 1, act(() => niri.toggleFloatingFocus()), 'focus floating or tiling'],
  ['Tab', 0, 0, () => setMode(mode === 'workspace' ? null : 'workspace'), 'workspace mode'],
  ['KeyS', 0, 0, () => setMode(mode === 'system' ? null : 'system'), 'system mode'],
  ['KeyX', 0, 0, () => setMode(mode === 'capture' ? null : 'capture'), 'capture mode'],
  ['Slash', 0, 1, () => setMode(mode === 'cheat' ? null : 'cheat'), 'every key (this sheet)'],
  ['KeyN', 0, 0, () => startNote(), 'a note on this moment (the review)'],
  ['KeyE', 0, 1, () => quitDesktop(), 'quit (the mac host closes)'],
];
// 1 to 9, as niri binds them; past the last workspace, the last
for (let n = 1; n <= 9; n++) {
  CHORDS.push([`Digit${n}`, 0, 0, () => switchWorkspace(Math.min(n, WORKSPACES) - 1 - niri.current), n === 1 ? 'workspace 1…9' : null]);
  CHORDS.push([`Digit${n}`, 1, 0, () => moveColumnToWorkspace(Math.min(n, WORKSPACES) - 1 - niri.current), n === 1 ? 'move column to workspace 1…9' : null]);
}
function chordFor(e) {
  if (!isMod(e)) return null;
  return CHORDS.find(([code, ctrl, shift]) => code === e.code && !!ctrl === e.ctrlKey && !!shift === e.shiftKey) ?? null;
}
function escape() {
  if (captureKind) return endCapture();
  if (mode) return setMode(null);
  if (ccOpen && panel.back()) { ccHeight = measure(ccEl); return kick(); }
  if (ccOpen) return setCC(false);
  if (launcherOpen) return setLauncher(false);
  if (overviewOpen) return setOverview(false);
}
const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
addEventListener('keydown', (e) => {
  // the desktop's own fields (the controls' select, the review's notes) keep their keys; a clicked button gives them back
  if (e.target.closest?.('.review') || e.target.matches?.('.controls input, .controls select, .controls textarea')) return;
  if (e.target.closest?.('.controls')) e.target.blur();
  // locked: the password field has the keys, nothing else does
  if (locked) { if (!e.target.closest?.('.lock')) swallow(e); return; }
  if (captureKind) { swallow(e); if (e.key === 'Escape') endCapture(); return; }
  // super+alt+l (the desktop's lock), on the host, where super is ⌘
  if (hosted && e.metaKey && e.altKey && e.code === 'KeyL') { swallow(e); return lock(); }
  // media keys, where the browser passes them: the osds in the ears
  const media = { AudioVolumeUp: ['volume', 6], AudioVolumeDown: ['volume', -6], F12: ['volume', 6], F11: ['volume', -6], F2: ['brightness', 6], F1: ['brightness', -6] }[e.code === 'F1' || e.code === 'F2' || e.code === 'F11' || e.code === 'F12' ? e.code : e.key];
  if (media && !isMod(e)) { swallow(e); return stepLevel(...media); }
  if (mode && !(mode === 'cheat' && chordFor(e) && e.code !== 'Slash')) { swallow(e); modeKey(e); syncControls(); return; }
  if (mode === 'cheat') setMode(null);
  // the panel's pages: ctrl+left and ctrl+right walk them while it's open
  if (ccOpen && e.ctrlKey && !isMod(e) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    swallow(e);
    panel.walk(e.key === 'ArrowLeft' ? -1 : 1);
    ccHeight = measure(ccEl);
    el.querySelectorAll('.bar [data-page]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.page === panel.page)));
    return kick();
  }
  // the launcher: ctrl+space, in agartha and the dotfiles alike (mod+space is bound in neither)
  if (e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'Space') { e.preventDefault(); e.stopPropagation(); return setLauncher(!launcherOpen); }
  // print: niri's screenshot (a region), ctrl+print the screen, alt+print the window
  if (e.code === 'PrintScreen') { swallow(e); return capture(e.ctrlKey ? 'screen' : e.altKey ? 'window' : 'region'); }
  // ctrl+alt+shift+delete: niri's quit, as agartha binds it
  if (e.ctrlKey && e.altKey && e.shiftKey && (e.code === 'Delete' || e.code === 'Backspace')) { swallow(e); return quitDesktop(); }
  // ctrl+alt+delete: agartha's power menu (dms); the system mode, with its power key, stands in for it
  if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === 'Delete' || e.code === 'Backspace')) { swallow(e); return setMode('system'); }
  const chord = chordFor(e);
  if (chord) {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) usage.log('chord', chordLabel(chord), chord[4] ?? undefined);
    if (!e.repeat || /Arrow|Key[HJKL]/.test(e.code)) chord[3]();
    syncControls();
    return;
  }
  if (e.key === 'Escape' && (launcherOpen || ccOpen || overviewOpen || mode)) {
    e.preventDefault();
    e.stopPropagation();
    escape();
  }
}, { capture: true });

// quit (the owner, 2026-12-10: "add a way to ... quit the app please"): niri's quit binds (agartha's
// ctrl+alt+shift+delete, the dotfiles' mod+shift+e), the panel's power button and the system mode's power key. the mac
// host closes (host/mac: the page's "finish"); a browser can't close its own tab, so it says so
function quitDesktop() {
  const host = globalThis.webkit?.messageHandlers?.agartha;
  if (hosted && host) { usage.log('surface', 'quit', 'host'); return host.postMessage('finish'); }
  desktop.notify({ title: 'quit', body: 'in a browser, close the tab: only the mac host quits', app: 'agartha', force: true });
}
function moveWorkspace(delta) {
  if (!niri.moveWorkspace(delta)) return;
  [wsNames[niri.current], wsNames[niri.current - delta]] = [wsNames[niri.current - delta], wsNames[niri.current]];
  wsSpring.retarget([niri.current * H]);
  reconcile();
  updateBar();
}
function moveColumnToWorkspace(delta) {
  if (!niri.moveColumnToWorkspace) return;
  niri.moveColumnToWorkspace(delta);
  wsSpring.retarget([niri.current * H]);
  reconcile();
}

// ---- the desktop api the apps get (apps/index.js) ----
// the home folder: the mac's own through the bridge, or the mock home (kept in the browser, seeded by home.js)
const vfs = bridge ? new BridgeVfs(bridge) : params.has('fresh') ? (resetHome(), loadHome()) : loadHome();
if (bridge) {
  vfs.onError = (err, op, args) => { usage.log('error', `files: ${op}`, err.code ?? err.message); desktop.notify({ title: 'files: that didn’t happen', body: `${vfs.pretty(args.path ?? args.to ?? '')}: ${err.code === 'EACCES' ? 'only the home folder can be changed' : err.message}`, app: 'files', force: true }); };
  await vfs.ensure(vfs.home);
  sys.user = bridge.info.user;
  sys.host = bridge.info.host.toLowerCase();
  bridge.on('sys', (m) => applySystem(m.state));
  bridge.on('close', () => { usage.log('bridge', 'closed'); desktop.notify({ title: 'the bridge closed', body: 'the dev server stopped: reload once it is back', app: 'agartha', force: true }); });
} else persistHome(vfs);
const windowArgs = new Map();
function openApp(app, args, reconcileNow = true) {
  if (!APPS[app]) return null;
  if (launcherOpen) setLauncher(false);
  if (ccOpen) setCC(false);
  if (overviewOpen) setOverview(false);
  const id = niri.openWindow({ app, title: APPS[app].label });
  usage.log('app', app);
  if (args) windowArgs.set(id, args);
  if (reconcileNow) reconcile();
  return id;
}
function closeWindow(id) {
  if (id == null) return;
  if (niri.focusedId() !== id) niri.focusId(id);
  usage.log('window', 'close', modelTile(id)?.app);
  niri.closeWindow();
  windowArgs.delete(id);
  reconcile();
}
const desktop = {
  bridge, // the local bridge, or null on the mocks (src/lib/bridge.js)
  // the wallpaper (the owner, 2026-12-10: "add a way to change wallpaper"): settings' background and the viewer's
  // "set as background" call these; the choice is kept across reloads (agartha-wallpaper)
  wallpaper: () => wallSelect.value,
  setWallpaper(name) {
    if (!wallNames.includes(name)) return desktop.notify({ title: 'background', body: `${name} is not one of the wallpapers`, app: 'settings', force: true });
    wallSelect.value = name;
    wallSelect.dispatchEvent(new Event('change'));
  },
  quit: () => quitDesktop(),
  // on the real home folder a path is fetched before the app opens on it, so no app starts on an empty answer
  open(app, args) {
    const path = args?.path ?? args?.cwd;
    if (vfs.real && path) { vfs.ensure(path).then(() => openApp(app, args)); return null; }
    return openApp(app, args);
  },
  openPath(path, cwd) {
    const go = () => {
      const st = vfs.stat(path, cwd);
      const app = appFor(st);
      if (!app) return null;
      return openApp(app, { path: st.path });
    };
    if (!vfs.real) return go();
    vfs.ensure(path, cwd).then((there) => { if (there) go(); else desktop.notify({ title: 'no such file', body: vfs.pretty(vfs.normalize(path, cwd)), app: 'files', force: true }); });
    return null;
  },
  // do not disturb keeps the notification in the list and skips the toast (force: the shell's own confirmations)
  notify({ title, body = '', app = '', force = false }) {
    const n = { title, body, app, at: new Date() };
    if (!force) { sys.notifications.unshift(n); sys.history.unshift(n); updateBadge(); }
    if (!sys.toggles.dnd || force) showToastImpl(n);
    else if (ccOpen && (panel.page === 'notifications' || panel.page === 'calendar')) panel.refresh();
    return n;
  },
  apps: () => Object.values(APPS).map(({ id, label, about, toolkit, launchable }) => ({ id, label, about, toolkit, launchable })),
  windows: () => niri.workspaces.flatMap((w, wi) => [...w.columns.flatMap((c) => c.tiles), ...w.floating.map((f) => f.tile)].map((t) => ({ id: t.id, app: t.app, title: t.title, workspace: wi, focused: wi === niri.current && t.id === niri.focusedId() }))),
  workspaces: () => ({ current: niri.current, count: WORKSPACES }),
  focusWindow: (id) => { niri.focusId(id); reconcile(); },
  closeWindow: (id) => closeWindow(id),
  toolkit: () => TOOLKIT,
};
// the gtk apps' style lives on the screen element (data-gtk, data-la-off): libagartha, every override on but the
// touch-sized one. its switches were culled (2026-12-09); round 2's identity pass answers what was open in them.
applyToolkit(el, TOOLKIT);
window.desktop = desktop; // for the console and the checks

// dom focus follows niri's focus: the focused window's app gets focus(), the one that lost it blur()
let appFocused = null;
function syncAppFocus() {
  const id = shellFocused() || overviewOpen ? null : niri.focusedId();
  if (id === appFocused) return;
  const before = tiles.get(appFocused);
  appFocused = id;
  try { before?.inst?.blur?.(); } catch (err) { console.error(err); }
  const now = tiles.get(id);
  if (now?.inst?.focus) requestAnimationFrame(() => { try { now.inst.focus(); } catch (err) { console.error(err); } });
}

// ---- trackpad: a horizontal swipe moves the view while the fingers are down (the windows follow them), and settles on
// release at the column the swipe is heading for, carrying its velocity. the host forwards the scroll as a wheel event;
// in a browser it's the trackpad's own wheel. a gesture ends after 120 ms without input. ----
let swipeSamples = [];
let swipeIdle = 0;
function endSwipe() {
  swipeIdle = 0;
  if (!liveSwipe) return;
  liveSwipe = false;
  const now = performance.now();
  swipeSamples = swipeSamples.filter((s) => now - s.t < 120);
  const dt = swipeSamples.length > 1 ? (swipeSamples.at(-1).t - swipeSamples[0].t) / 1000 : 0;
  const dx = swipeSamples.reduce((s, x) => s + x.dx, 0);
  niri.endView(dt > 0 ? dx / dt : 0);
  usage.log('gesture', 'swipe', dx < 0 ? 'left' : 'right');
  reconcile();
}
// mod and the wheel, as niri binds it: down and up the workspaces (with ctrl, taking the column), left and right the
// columns (with ctrl, moving it; shift turns the wheel's down and up into right and left). one step per 150 ms, the
// binds' cooldown, so a trackpad's stream of small deltas is one step
let modWheelAt = 0;
function modWheel(e) {
  e.preventDefault();
  const now = performance.now();
  if (now - modWheelAt < 150) return;
  const vertical = Math.abs(e.deltaY) >= Math.abs(e.deltaX);
  const d = Math.sign(vertical ? e.deltaY : e.deltaX);
  if (!d) return;
  modWheelAt = now;
  if (vertical && !e.shiftKey) return e.ctrlKey ? moveColumnToWorkspace(d) : switchWorkspace(d);
  act(() => (e.ctrlKey ? niri.moveColumn(d) : niri.focusColumn(d)))();
}
addEventListener('wheel', (e) => {
  if (e.target.closest?.('.controls, .review')) return;
  if (isMod(e) && !locked) return modWheel(e);
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical: the app's (niri passes it on)
  e.preventDefault();
  const now = performance.now();
  liveSwipe = true;
  niri.moveView(e.deltaX);
  swipeSamples.push({ t: now, dx: e.deltaX });
  swipeSamples = swipeSamples.filter((s) => now - s.t < 200);
  const dt = swipeSamples.length > 1 ? (swipeSamples.at(-1).t - swipeSamples[0].t) / 1000 : 0;
  swipeVelocity = dt > 0 ? swipeSamples.reduce((s, x) => s + x.dx, 0) / dt : 0;
  clearTimeout(swipeIdle);
  swipeIdle = setTimeout(endSwipe, 120);
  reconcile();
}, { passive: false });

// simulated trackpad: niri's gestures (niri docs, 2026-12-03): three fingers horizontal move the view (two here too, as
// the mac host forwards two-finger scroll); three fingers vertical switch workspace (direction assumed); four fingers
// vertical open and close the overview.
const GESTURE_NOTE = {
  '2:left': 'view: the windows follow the fingers', '2:right': 'view: the windows follow the fingers',
  '3:left': 'view (niri: three fingers move the view)', '3:right': 'view (niri: three fingers move the view)',
  '3:up': 'workspace below (direction assumed)', '3:down': 'workspace above (direction assumed)',
  '4:up': 'overview opens', '4:down': 'overview closes',
};
function sendSwipe(distance, ms = 220) {
  const steps = Math.max(4, Math.round(ms / 16));
  let i = 0;
  const timer = setInterval(() => {
    i++;
    dispatchEvent(new WheelEvent('wheel', { deltaX: distance / steps, deltaY: 0, cancelable: true }));
    if (i >= steps) clearInterval(timer);
  }, ms / steps);
}
const $note = document.getElementById('gnote');
function gesture(fingers, dir) {
  $note.textContent = GESTURE_NOTE[`${fingers}:${dir}`] ?? '';
  if (dir === 'left' || dir === 'right') { if (fingers <= 3) sendSwipe(dir === 'left' ? -600 : 600); return; }
  if (fingers === 3) return switchWorkspace(dir === 'up' ? 1 : -1);
  if (fingers === 4) return setOverview(dir === 'up');
}
window.gesture = gesture; // for the tests and the captures
document.querySelectorAll('.controls [data-g]').forEach((b) => b.addEventListener('click', () => {
  const [fingers, dir] = b.dataset.g.split(':');
  gesture(Number(fingers), dir);
}));

// the buttons beside the screen: each does what its key does. the window chords are listed from the chord table, so
// every chord has a button and the list can't drift from the keys.
document.querySelectorAll('.controls kbd[data-mod]').forEach((k) => (k.textContent = `${MOD}${k.textContent}`));
const KEYNAME = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Equal: '=', Minus: '-', Space: 'space', PageUp: 'pgup', PageDown: 'pgdn' };
const keyName = (code) => KEYNAME[code] ?? code.replace(/^Key|^Digit/, '').toLowerCase();
const chordLabel = ([code, ctrl, shift]) => `${MOD}${ctrl ? '⌃' : ''}${shift ? '⇧' : ''}${keyName(code)}`;
const chordsEl = document.querySelector('[data-chords]');
chordsEl.innerHTML = CHORDS.map((c, i) => (c[4] && !['launcher', 'overview'].includes(c[4]) ? `<button data-chord="${i}">${c[4]} <kbd>${chordLabel(c)}</kbd></button>` : '')).join('');
chordsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-chord]');
  if (!b) return;
  CHORDS[+b.dataset.chord][3]();
  syncControls();
});
function syncControls() {
  const slowButton = document.querySelector('.controls [data-k="slow"]');
  slowButton.setAttribute('aria-pressed', String(slow));
  slowButton.textContent = slow ? 'return to normal speed' : 'slow motion ×5';
  const db = document.querySelector('.controls [data-k="dock"]');
  db.setAttribute('aria-pressed', String(dockOn));
  db.textContent = `dock: ${dockOn ? 'on, from the bottom edge' : 'off (an option)'}`;
  document.querySelector('.controls [data-k="cc"]').setAttribute('aria-pressed', String(ccOpen));
  document.querySelector('.controls [data-k="launcher"]').setAttribute('aria-pressed', String(launcherOpen));
  document.querySelector('.controls [data-k="overview"]').setAttribute('aria-pressed', String(overviewOpen));
  document.querySelector('.controls [data-k="media"]')?.setAttribute('aria-pressed', String(media));
  for (const m of [...Object.keys(MODES), 'cheat']) document.querySelector(`.controls [data-k="${m}"]`)?.setAttribute('aria-pressed', String(mode === m));
}
document.querySelectorAll('.controls [data-k]').forEach((b) => b.addEventListener('click', (e) => {
  e.stopPropagation();
  const k = b.dataset.k;
  usage.log('button', k);
  if (k === 'launcher') setLauncher(!launcherOpen);
  else if (k === 'cc') setCC(!ccOpen);
  else if (k === 'overview') setOverview(!overviewOpen);
  else if (k === 'slow') slow = !slow;
  else if (k === 'dock') { dockOn = !dockOn; localStorage.setItem('agartha-dock', dockOn ? 'on' : 'off'); setDock(dockOn); if (dockOn) dockTimer = setTimeout(() => setDock(false), 1600); }
  else if (k === 'resetFiles') { resetHome(); location.reload(); }
  else if (k === 'volDown') stepLevel('volume', -6);
  else if (k === 'volUp') stepLevel('volume', 6);
  else if (k === 'brightDown') stepLevel('brightness', -6);
  else if (k === 'brightUp') stepLevel('brightness', 6);
  else if (k === 'media') toggleMedia();
  else if (k === 'notify') desktop.notify(SAMPLE_NOTES[noteIx++ % SAMPLE_NOTES.length]);
  else if (k === 'lock') lock();
  else if (k === 'cheat') setMode(mode === 'cheat' ? null : 'cheat');
  else if (k === 'note') startNote();
  else if (k === 'hold') { if (holding) endHold(); else { startHold(); holdTimer = setTimeout(endHold, 4000); } } // the button holds for 4 s
  else if (MODES[k]) setMode(mode === k ? null : k);
  syncControls();
}));
let noteIx = 0;
const SAMPLE_NOTES = [
  { app: 'mail', title: 'the review is in', body: 'three verdicts and a note on the notch' },
  { app: 'calendar', title: 'port a verdict to the spec', body: 'in 15 minutes' },
  { app: 'dnf', title: 'updates installed', body: '14 packages, no restart needed' },
  { app: 'ghostty', title: 'command finished', body: 'npm test: 49 passed' },
];
const wallSelect = document.querySelector('select[data-wall]');
wallSelect.innerHTML = wallNames.map((n) => `<option value="${n}">${n}${isTestWall(n) ? ' (test, light)' : ''}</option>`).join('');

// ---- pointer: a click on a window focuses it (in the overview, it also picks its workspace and closes the overview);
// a click outside the shell's panels closes them, as the shell's own surfaces do. mod+drag moves a window (niri's
// interactive move: a floating one where it's dropped, a tiled column to the place it's dropped at); a column's right
// edge drags its width; a floating window's bottom-right corner drags its size. ----
let dragging = null;
let resizing = null;
const EDGE = 6;
el.addEventListener('pointerleave', () => hoverGlass(null));
function toLogical(e) {
  const r = el.getBoundingClientRect();
  const k = r.width / W;
  return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
}
el.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.bar, .cc, .launcher, .ears')) return;
  if (launcherOpen) setLauncher(false);
  if (ccOpen) setCC(false);
  const tileEl = e.target.closest('.tile');
  if (overviewOpen) {
    const layer = e.target.closest('.layer');
    if (layer) switchWorkspace(+layer.dataset.ws - niri.current);
    if (tileEl) niri.focusId(+tileEl.dataset.id);
    setOverview(false);
    reconcile();
    return;
  }
  if (!tileEl) return;
  const id = +tileEl.dataset.id;
  const t = tiles.get(id);
  niri.focusId(id);
  reconcile();
  if (tileEl.hasAttribute('data-fullscreen')) return;
  const p = toLogical(e);
  const [x, y, w, h] = t.spring.value;
  const floating = tileEl.hasAttribute('data-floating');
  const onEdge = p.x > x + w - EDGE && p.x < x + w + EDGE;
  const onCorner = floating && onEdge && p.y > y + h - 14;
  if (isMod(e) || onEdge) {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (onCorner || (onEdge && !isMod(e))) resizing = { id, floating, start: p, w, h, x, y };
    else dragging = { id, floating, start: p, x, y, w, h };
    el.dataset.dragging = resizing ? 'resize' : 'move';
  }
});
el.addEventListener('pointermove', (e) => {
  const p = toLogical(e);
  hoverGlass(dragging || resizing ? null : p);
  if (resizing) {
    const dx = p.x - resizing.start.x;
    const dy = p.y - resizing.start.y;
    if (resizing.floating) niri.setFloatingRect(resizing.id, { w: Math.max(240, resizing.w + dx), h: Math.max(160, resizing.h + dy) });
    else niri.setColumnWidth(resizing.w + dx);
    reconcile();
    return;
  }
  if (dragging) {
    const t = tiles.get(dragging.id);
    const nx = dragging.x + p.x - dragging.start.x;
    const ny = dragging.y + p.y - dragging.start.y;
    if (t) t.spring.snapTo([nx, ny, dragging.w, dragging.h, 1, t.spring.value[5]]);
    paint();
    return;
  }
  if (dockOn) {
    if (p.y >= H - 3) setDock(true);
    else if (dockOpen && p.y < H - DOCK_H - 24) { clearTimeout(dockTimer); dockTimer = setTimeout(() => setDock(false), 300); }
    else if (dockOpen) clearTimeout(dockTimer);
  }
  // the cursor shows what a drag would do at a column's edge
  const tileEl = e.target.closest?.('.tile');
  let edge = false;
  if (tileEl && !overviewOpen) {
    const [x, , w] = tiles.get(+tileEl.dataset.id)?.spring.value ?? [];
    edge = p.x > x + w - EDGE;
  }
  el.style.cursor = edge ? 'ew-resize' : '';
});
function endDrag(e) {
  if (dragging) {
    const p = toLogical(e);
    const nx = dragging.x + p.x - dragging.start.x;
    const ny = dragging.y + p.y - dragging.start.y;
    if (dragging.floating) niri.setFloatingRect(dragging.id, { x: nx, y: ny });
    else {
      // dropped among the columns: the column goes to the place whose centre is nearest the pointer
      const rs = niri.rects().filter((r) => !r.floating && !r.hidden && r.tile === 0);
      let best = niri.ws.active;
      let d = Infinity;
      rs.forEach((r) => { const dd = Math.abs(r.x + r.w / 2 - p.x); if (dd < d) { d = dd; best = r.col; } });
      niri.moveColumnTo(best);
    }
    dragging = null;
  }
  resizing = null;
  delete el.dataset.dragging;
  reconcile();
}
el.addEventListener('pointerup', endDrag);
el.addEventListener('pointercancel', endDrag);
el.querySelectorAll('.bar [data-page]').forEach((b) => b.addEventListener('click', () => setCC(true, b.dataset.page)));
el.querySelectorAll('[data-ag-pills] button').forEach((b) => (b.onclick = () => switchWorkspace(+b.dataset.i - niri.current)));
barEl.dataset.variant = 'agartha';
el.dataset.shell = 'agartha';
syncPanelWidth(true);
updateBar();

// ---- the opening state: three windows on the first workspace, two on the second ----
const open = (app, args) => { const id = niri.openWindow({ app, title: APPS[app].label }); if (args) windowArgs.set(id, args); };
const firstApps = (params.get('apps') ?? 'terminal,browser,files').split(',').filter((a) => APPS[a]);
// ?file=<path> opens that file in the editor when it starts (?apps=editor&file=~/Development/agartha-concept/src/lib/spring.js)
const fileArg = params.get('file')?.replace(/^~/, vfs.home);
if (fileArg) await vfs.ensure(fileArg);
firstApps.forEach((a) => open(a, a === 'editor' && fileArg ? { path: fileArg } : undefined));
niri.focusWorkspace(1);
// the second workspace's terminal runs btop on the mock shell; a real shell starts plain
(params.get('apps2') ?? 'terminal').split(',').filter((a) => APPS[a]).forEach((a) => open(a, a === 'terminal' && !bridge ? { argv: ['btop'] } : undefined));
niri.focusWorkspace(-1);
niri.focusColumn(-Infinity);
if (params.has('ws')) niri.focusWorkspace(+params.get('ws'));
wsSpring.snapTo([niri.current * H]);
reconcile();
// the wallpaper's colour in the greys: matugen's, muted (the installed and accented comparisons were culled, 2026-12-09)
el.dataset.palette = 'muted';
// light or dark (the control centre's dark mode tile, ?scheme=light, kept as agartha-scheme): the shell and the apps
// take it from the screen's data-scheme (style.css, adwaita.css, terminal.css); the blur's tone and the material's
// opacity change with it (light glass needs more of its surface under dark text: 50%, a stand-in, where dark mode
// has ghostty's 20%), and the real terminal's xterm hears it as an agartha-scheme event
function setScheme(scheme) {
  const light = scheme === 'light';
  el.dataset.scheme = light ? 'light' : 'dark';
  sys.toggles.darkMode = !light;
  TONE = light ? TONE_LIGHT : TONE_DARK;
  el.style.setProperty('--tone', TONE);
  el.style.setProperty('--material-opacity', light ? 0.5 : tokens.ghostty.backgroundOpacity);
  try { localStorage.setItem('agartha-scheme', el.dataset.scheme); } catch {}
  dispatchEvent(new CustomEvent('agartha-scheme', { detail: el.dataset.scheme }));
  tintRead.at = -1e9;
  if (groundCanvas) setWallpaper(wallSelect.value); // the blur's tone is baked into the wallpaper's blurred copy
  panel.refresh?.();
  kick();
}
// picking a wallpaper picks the scheme with it (the owner, 2026-12-10: "those wallpapers do not seem to trigger light
// mode of any sort"): a light wallpaper brings light mode, a dark one dark. the dark mode tile overrides it until the
// next pick. the scheme waits for the picture, so the two change together
wallSelect.onchange = async () => {
  try { localStorage.setItem('agartha-wallpaper', wallSelect.value); } catch {}
  const name = wallSelect.value;
  await setWallpaper(name);
  if (wallSelect.value !== name || wallLumaNow == null) return;
  const scheme = wallLumaNow >= LIGHT_WALL ? 'light' : 'dark';
  if (scheme !== el.dataset.scheme) setScheme(scheme);
};
// the screen: chosen in the url, so a reload keeps it
for (const [attr, key, value] of [['data-screen', 'screen', SCREEN]]) {
  const sel = document.querySelector(`.controls select[${attr}]`);
  if (!sel) continue;
  sel.value = value;
  sel.onchange = () => { const u = new URL(location.href); u.searchParams.set(key, sel.value); location.href = u; };
}
setScheme(params.get('scheme') ?? (() => { try { return localStorage.getItem('agartha-scheme'); } catch { return null; } })() ?? 'dark');
setWallpaper(params.get('wall') ?? (() => { try { return localStorage.getItem('agartha-wallpaper'); } catch { return null; } })() ?? installedWallpaper);
if (params.get('media') === '1') toggleMedia();
const opener = {
  cc: () => setCC(true),
  dash: () => setCC(true, 'calendar'),
  notifications: () => setCC(true, 'notifications'),
  launcher: () => setLauncher(true),
  overview: () => setOverview(true),
  fullscreen: () => { niri.toggleFullscreen(); reconcile(); },
  'fullscreen-hold': () => { niri.toggleFullscreen(); reconcile(); startHold(); },
  hold: () => { niri.focusColumn(1); reconcile(); startHold(); },
  // the notch's states, held for a capture (the osd's timeout cleared)
  volume: () => { osd('volume'); clearTimeout(osdTimer); },
  brightness: () => { osd('brightness'); clearTimeout(osdTimer); },
  // the media row held out (its moment's timeout cleared), and the music in the strip once the moment has passed
  media: () => { toggleMedia(); clearTimeout(mediaPeekTimer); },
  'media-compact': () => { toggleMedia(); clearTimeout(mediaPeekTimer); mediaPeek = false; retargetEars(); },
  lock: () => lock(),
  'lock-media': () => { toggleMedia(); lock(); },
  system: () => setMode('system'),
  dock: () => { dockOn = true; setDock(true); },
};
if (opener[state] && (!manual || state === 'fullscreen')) {
  opener[state]();
  for (const s of springs) if (s.running) s.snapTo(s.target);
}
still = false;
paint();

if (manual) {
  const actions = {
    focusRight: () => niri.focusColumn(1), focusLeft: () => niri.focusColumn(-1), last: () => niri.focusLastColumn(),
    moveRight: () => niri.moveColumn(1), preset: () => niri.cyclePreset(), open: () => open('terminal'),
    close: () => niri.closeWindow(), ws: () => niri.focusWorkspace(1),
    swipe: () => { liveSwipe = true; swipeVelocity = 1200; niri.moveView(400); },
    ...opener,
  };
  actions[params.get('do')]?.();
  if (params.get('do') === 'ws') wsSpring.retarget([niri.current * H]);
  reconcile();
  const secs = +params.get('t');
  for (let t = 0; t < secs - 1e-9; t += 1 / 120) for (const sp of springs) sp.advance(1 / 120);
  paint();
}
syncControls();
// beside the screen: which desktop this is
const liveNote = document.querySelector('.controls [data-live]');
if (liveNote) liveNote.textContent = bridge
  ? 'live: the mac’s shell, home folder, state and web, through the local bridge (this machine only). ?mock or ?fresh for the mock home and shell.'
  : 'on the mocks: the mock home and shell, made-up state, the internal web. the bridge is for the mac’s own page (not a capture, ?mock, ?fresh or the network url).';
usage.log('session', 'start', { url: location.search, host: hosted, bridge: !!bridge, screen: SCREEN, size: [innerWidth, innerHeight] });
if (bridge) applySystem(bridge.info.sys);

// the stand-in stats: a small random walk, so the bar moves at the rate a real one would (the bridge sends the mac's)
setInterval(() => {
  if (bridge) return;
  cpu = Math.max(3, Math.min(88, cpu + (Math.random() - 0.5) * 14));
  temp = Math.max(40, Math.min(79, temp + (Math.random() - 0.5) * 2));
}, 1000);
const agTime = barEl.querySelector('[data-ag-time]');
const agDate = barEl.querySelector('[data-ag-date]');
const tick = () => {
  const d = new Date();
  const hms = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  // agartha's island clock: "both" (time and date), 24h with seconds, the date short and secondary (the vm: 20:57:17 • Thu 3)
  agTime.textContent = hms;
  agDate.textContent = `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`;
  if (locked) tickLock();
};
tick();
setInterval(tick, 250);

// ---- the review: notes for the round and "send feedback to claude" (submitted.json). variants come and go with
// what a round is trying; none are open now.
if (!hosted) reviewPanel({ concept: 'desktop', variants: [] });
