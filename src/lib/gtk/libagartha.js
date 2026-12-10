// libagartha in the concept: the list of what it changes from libadwaita, and why.
// agartha design/components/libagartha.md: "libagartha must always extend upon and modify libadwaita in an additive
// and traceable manner". so every change is one entry here and one block in libagartha.css under the same id, and each
// can be turned off to see adwaita's rule again.
//
// state: { mode: 'libagartha' | 'adwaita', off: [ids] }, written to the screen element as data-gtk and data-la-off
// (applyToolkit). adwaita is the base libagartha extends.
// the stylesheets are imported by ui.js (the apps' helpers), so this module stays importable from node for the tests.

// status: decided (in agartha's spec), open (built to try in agartha, not decided), or extension (a spec rule written
// for the shell, carried into apps here: needs the owner's say).
export const OVERRIDES = [
  {
    id: 'translucent-chrome', label: 'translucent chrome; content opaque only for media', status: 'decided',
    source: 'spec/charter.md, translucency; the owner, 2026-12-03',
    quote: 'app content should be conditionally opaque. web pages certainly, docs with images certainy. raw txt files, IDE, file browsing, no.',
    what: "headerbars, tab bars and sidebars take the shell's tint (0.6) over niri's blur. text and lists (the editor, files, settings) are translucent too, darker; a view that shows media (pictures, web pages, documents with images: data-content=\"media\") stays opaque",
  },
  {
    id: 'monochrome', label: 'monochrome, no accent', status: 'decided',
    source: 'spec/visual.md, 2026-10-25',
    quote: 'anywhere that absolutely needs a colour and cannot be adequately communicated with monochrome. these places are few and far between',
    what: "adwaita's blue accent becomes white: the primary button, switches, selection and focus",
  },
  {
    id: 'levels', label: 'three text levels', status: 'decided',
    source: 'spec/visual.md, 2026-10-25',
    quote: 'some things are grey and some are white and i am not sure why or what it signifies',
    what: "primary, secondary (60%) and tertiary (35%), the shell's own levels, in place of adwaita's one dim (55%)",
  },
  {
    id: 'type', label: '13 body, 11 secondary, inter display', status: 'decided',
    source: 'spec/shell.md, 2026-10-18; the face from agartha config/shell (fontFamily)',
    quote: "sizes follow macos's built-in text styles (13px body, 11px secondary)",
    what: 'adwaita sans 11 pt (14.67 px) becomes inter display 13 px; captions 11 px; headings 600',
  },
  {
    id: 'flat-buttons', label: 'plain buttons, one fill', status: 'decided',
    source: 'spec/visual.md, components, 2026-10-25',
    quote: 'buttons are plain text and rows. a fill is for the one primary action, not every button. no hero cards.',
    what: "buttons lose adwaita's 10% fill and bold weight; entries are outlined; cards lose their shadow",
  },
  {
    id: 'hover-bounds', label: 'hover shows bounds', status: 'decided',
    source: 'spec/visual.md, 2026-10-28',
    quote: 'it seems like button shapes are not apparent when hovered over. this makes layout discoverable and sensible',
    what: "a plain highlight on hover, also over lit controls; no transition (\"no ripple or squish\")",
  },
  {
    id: 'flat-toggles', label: 'small flat toggles', status: 'decided',
    source: 'spec/visual.md, components, 2026-10-25',
    quote: 'toggles are small and flat: no icon in the thumb, and the track carries the state.',
    what: 'switches 32 × 18 with no shadow, the track white when on; checks and radios 16',
  },
  {
    id: 'thin-sliders', label: 'thin sliders', status: 'decided',
    source: 'spec/visual.md, components, 2026-10-25',
    quote: 'sliders are thin: a thin track with a small thumb, or a filled bar with none.',
    what: "scales get a 4 px track and a 12 px round thumb, in place of adwaita's 6 and 24 × 18; progress 4",
  },
  {
    id: 'radii', label: "niri's radius and its multiples", status: 'decided',
    source: 'spec/visual.md, shape, 2026-10-25; spec/mac-mode.md, 2026-12-01',
    quote: 'niri corner radii should follow notch corner radii',
    what: "buttons, rows, cards and menu items take the window radius (the desktop's unit); popovers 1.5 ×, dialogs 2 ×, concentric with their padding. adwaita: 9, 12, 15",
  },
  {
    id: 'compact', label: 'sized for a pointer', status: 'extension',
    source: 'spec/shell.md, 2026-10-18 (said of the shell)',
    quote: 'it seems like dms is substantially touch friendly, but agartha should not be.',
    what: 'headerbar 38, buttons and entries 28, rows 40, sidebar rows 30. the spec says it of the shell; carried into apps here to judge',
  },
  {
    id: 'bare-headerbar', label: 'no title or buttons in the header bar', status: 'decided',
    source: 'spec/shell.md, 2026-12-08',
    quote: "even if the header bar has to stay, we don't want the window or app title there, and we don't want window controls there.",
    what: "the header bar keeps the app's own controls only: no title (the bar names the focused window) and no close button. window buttons grow from the window's corner on hover (the concept draws them, as niri would: spec/shell.md, 2026-12-08). port: gsettings button-layout ':' and libadwaita's show-title",
  },
  {
    id: 'aqua-compact', label: 'aqua-compact: 32 bars, 22 controls', status: 'decided',
    source: 'spec/shell.md, 2026-12-08; docs/systems.md',
    quote: 'the header bar if possible should also be made shorter and more compact, as part of our quest to make gtk more aqua-y',
    what: "header and bottom bars 32, buttons, entries, menu items and single-line rows 22 (inter's 16 line + 6), two-line rows 36, corners 5. supersedes 'compact' (38 / 28). tried on nautilus 51 in the vm: css alone does it (tools/vm/nautilus)",
  },
  {
    id: 'context-actions', label: "the app menu's actions in the context menu", status: 'open',
    source: 'the owner, 2026-12-08',
    quote: "couldn't most of this stuff go into an app's context menu? for gtk4 apps isn't that where it already lives.",
    what: "the primary menu (☰) leaves the header bar; its items join the context menu on the app's background, under the view's own. port: the app's GMenuModel, merged by libagartha",
  },
  {
    id: 'focus-depth', label: 'focus has depth: glass, gradient and glow on the focused', status: 'decided',
    source: 'the owner, 2026-12-08',
    quote: 'glass, gradient, and glow should be strongest on the actively selected screen, window, and element within that window. it is okay and even desirable if things not in focus are a little dimmer, flatter, and desaturated.',
    what: "the focused window's chrome carries the gel (a lit top edge and a gradient) and its selection glows; windows out of focus go flatter, dimmer and less saturated",
  },
  {
    id: 'aqua-lists', label: "aqua's lists: stripes and hairline heads", status: 'open',
    source: 'taste/os-x-mavericks; spec/visual.md, the material (2026-12-08)',
    quote: 'our implementation of glass should be much more like a dynamic and responsive and reactive version of aqua',
    what: "list views as mavericks drew them: 22 rows on alternating faint stripes, column heads 22 with hairline dividers and quiet 11 px labels, the selection running the row's width. port: gtk css on columnview (row:nth-child) and its header",
  },
  {
    id: 'sliding-selection', label: 'the selection slides between rows', status: 'open',
    source: 'agartha-concept, apps (2026-12-08)',
    quote: "let's add animations for changing list selection items like the tab bar or the left hand or middle list panes in the file explorer",
    what: 'one lit plate per list carries a single selection and moves to the next row on the small spring (sidebar, list and grid views, tab bars). with several selected the rows draw their own fills. port: libagartha code, a selection-follower under gtk list and tab widgets driven by adw_spring_animation, not css (src/lib/gtk/slide.js)',
  },
  {
    id: 'blurred-menus', label: 'blurred menus', status: 'open',
    source: 'spec/visual.md, open, 2026-10-28',
    quote: "why don't we try to make right click context menus blurred rather than opaque",
    what: "popovers and context menus at 0.6 over a real blur with niri's tone, as dms's are",
  },
  {
    id: 'small-glass', label: 'small glass: glass for touch, glow for state', status: 'decided',
    source: 'spec/visual.md, 2026-12-08 ("glass is touch"); concepts/small-glass, rounds 3 and 4',
    quote: "glass + aqua-style gradients cannot coexist. … maybe glass should be mutually exclusive vs glow. … buttons unselected maybe don't need outlines. i am not a fan of outlines. maybe just a colour difference is ok.",
    what: "the pointer's plate is the glass (a fill and a hairline lit on its top and bottom edges, no additive light); idle buttons a shade apart with no outline; a selection has no box, its text glows (the xmb's halo at 13 px), dimmer out of focus; the focused header bar loses the gel gradient; the sliding selection's plate steps aside. port: gtk css, the plate in qt quick and libagartha code",
  },
  {
    id: 'light-type', label: 'light type: 300, down to where it stops being legible', status: 'decided',
    source: 'spec/typography.md, 2026-12-08',
    quote: 'thin and light is desirable until text is too small to be legible',
    what: "apps' text and buttons at 300, the bar, control centre and launcher too; headings keep their weights; text at 11 px keeps 400 (the floor is a stand-in until the qt type lab measures it); the lock's clock, at 96, goes to 200. weight and crispness are judged in agartha's qt type labs (docs/porting.md)",
  },
  {
    id: 'inter-variable', label: 'inter, variable, as the face', status: 'open',
    source: 'spec/typography.md, 2026-12-08 (to confirm in the type lab); taste/intermediate-1, round 3',
    quote: 'I like inter, variable, better',
    what: "inter with its optical-size axis (the latin subset, src/fonts/inter-variable) in place of inter display, for the shell and the apps; inter display stays as the fallback. agartha ships inter display today (config/shell fontFamily), so this is a font change to port",
  },
  {
    id: 'muted-alerts', label: 'muted alert colour', status: 'decided',
    source: 'spec/visual.md, 2026-10-25',
    quote: "alerts take the wallpaper's own hue, muted, over red and orange bent toward the wallpaper",
    what: "destructive red muted. a stand-in colour: agartha takes it from the wallpaper's palette",
  },
];

export const MODES = [
  { id: 'libagartha', label: 'libagartha' },
  { id: 'adwaita', label: 'adwaita' },
];

// v3 (2026-12-08): libagartha's reactive aqua became the desktop's default, as the apps concept's liked variant has it
// (every override on but 'compact', the touch-sized extension). v2: agartha's installed css (2026-12-03)
export const DEFAULT = { mode: 'libagartha', off: ['compact'] };

export function normalize(state = {}) {
  const ids = new Set(OVERRIDES.map((o) => o.id));
  const mode = MODES.some((m) => m.id === state.mode) ? state.mode : DEFAULT.mode;
  const off = [...new Set((state.off ?? []).filter((id) => ids.has(id)))];
  return { mode, off };
}

export function applyToolkit(rootEl, state) {
  const s = normalize(state);
  rootEl.dataset.gtk = s.mode;
  rootEl.dataset.laOff = s.off.join(' ');
  return s;
}

export function readToolkit(rootEl) {
  return normalize({ mode: rootEl?.dataset.gtk, off: (rootEl?.dataset.laOff ?? '').split(' ').filter(Boolean) });
}

// the switches were culled on 2026-12-09 (round 1): the desktop runs DEFAULT, and nothing saves or changes it. the
// overrides stay listed and switchable in the css (data-la-off), since each must stay traceable to its spec line.
export function loadToolkit() {
  return { ...DEFAULT, off: [...DEFAULT.off] };
}

// an app calls this with its own element: if nothing has set the toolkit on the screen yet, libagartha is applied.
export function ensureToolkit(el) {
  const screen = el.closest('.screen') ?? document.querySelector('.screen');
  if (screen && !screen.dataset.gtk) applyToolkit(screen, loadToolkit());
  return screen;
}

// is an override in effect for an element's screen? (libagartha mode and not switched off)
export function laActive(el, id) {
  const s = readToolkit(el?.closest?.('[data-gtk]') ?? el);
  return s.mode === 'libagartha' && !s.off.includes(id);
}

