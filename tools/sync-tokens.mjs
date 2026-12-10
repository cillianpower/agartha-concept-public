#!/usr/bin/env node
// copies agartha's decided numbers into tokens/, so the concepts start from what the desktop really uses.
//
//   AGARTHA_REPO=~/Projects/personal/agartha/agartha node tools/sync-tokens.mjs
//
// agartha is the source of truth (its spec/ decides, its config/ is what's installed). this never writes to it. the
// output is committed, so the concepts run without an agartha checkout; re-run it when agartha's config moves.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';

const here = resolve(new URL('..', import.meta.url).pathname);
const candidates = process.env.AGARTHA_REPO
  ? [process.env.AGARTHA_REPO.replace(/^~/, homedir())]
  : [join(here, '..', 'agartha'), join(here, '..', 'agartha', 'agartha')];
const repo = candidates.map((c) => resolve(c)).find((c) => existsSync(join(c, 'spec/motion.md')));
if (!repo) {
  console.error(`no agartha checkout at ${candidates.join(' or ')}. set AGARTHA_REPO to one (git clone https://github.com/cillianpower/agartha).`);
  process.exit(1);
}
const read = (p) => readFileSync(join(repo, p), 'utf8');

let commit = 'unknown';
try {
  commit = execFileSync('git', ['-C', repo, 'log', '-1', '--format=%h %cs %s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {}

// the shell's settings: the committed live ones, not dux's defaults (the defaults' island spring is 560/37; agartha's is
// 1500/77.5).
const settings = JSON.parse(read('config/shell/settings.json'));
const find = (obj, key) => {
  if (obj && typeof obj === 'object') {
    if (key in obj) return obj[key];
    for (const v of Object.values(obj)) {
      const hit = find(v, key);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
};

// niri's springs: `name { spring damping-ratio=… stiffness=… … }` in config/niri/motion.kdl.
const motion = read('config/niri/motion.kdl');
const niriSprings = {};
for (const m of motion.matchAll(/^\s*([a-z-]+)\s*\{\s*\n?\s*spring\s+damping-ratio=([\d.]+)\s+stiffness=(\d+)\s+epsilon=([\d.]+)/gm)) {
  niriSprings[m[1]] = { dampingRatio: +m[2], stiffness: +m[3], epsilon: +m[4] };
}

// niri's blur: `blur { passes 3; offset 2.0; … }` in config/niri/blur.kdl.
const blurLine = read('config/niri/blur.kdl').match(/^blur\s*\{([^}]*)\}/m)?.[1] ?? '';
const blur = Object.fromEntries(
  blurLine.split(';').map((s) => s.trim().split(/\s+/)).filter((p) => p.length === 2).map(([k, v]) => [k, +v]),
);

const macRadius = +(read('config/niri/mac.kdl').match(/corner-radius\s+(\d+)/)?.[1] ?? NaN);

// niri's layout: base.kdl's gaps and focus ring, focus.kdl's ring width and inactive shadow. the shell's own overrides
// (niriLayoutGapsOverride, fixedRadius, niriLayoutBorderSize) win when it writes dms/layout.kdl, so both are kept.
const base = read('config/niri/base.kdl');
const focus = read('config/niri/focus.kdl');
const kdlBlock = (src, name) => src.match(new RegExp(`(?:^|\\{)\\s*${name}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
const kdlVal = (block, key) => block.match(new RegExp(`(?:^|[{;])\\s*${key}\\s+("?)([^";\\n]+)\\1`, 'm'))?.[2]?.trim();
const ring = kdlBlock(base, 'focus-ring');
const niriLayout = {
  _what: 'config/niri/base.kdl and focus.kdl; the shell overrides gaps and radius when it writes dms/layout.kdl',
  gapsBase: +base.match(/^\s*gaps\s+(\d+)/m)[1],
  gaps: find(settings, 'niriLayoutGapsOverride'),
  focusRing: {
    width: +(kdlVal(kdlBlock(focus, 'focus-ring'), 'width') ?? kdlVal(ring, 'width')),
    activeColor: kdlVal(ring, 'active-color'),
    inactiveColor: kdlVal(ring, 'inactive-color'),
    maxOpacity: +kdlVal(ring, 'max-opacity') / 100,
  },
  shadow: { inactiveColor: kdlVal(kdlBlock(focus, 'shadow'), 'inactive-color'), drawAboveOtherWindows: true },
  borderSize: find(settings, 'niriLayoutBorderSize'),
};

// the shell (agartha-shell, dms's fork): what draws the bar, the island, the control centre and the dash.
const bar = settings.barConfigs?.[0] ?? {};
const island = bar.rightWidgets?.find((w) => w.id === 'island') ?? {};
const shell = {
  _what: "config/shell/settings.json: the shell's committed settings, as installed",
  fontFamily: find(settings, 'fontFamily'),
  monoFontFamily: find(settings, 'monoFontFamily'),
  fontWeight: find(settings, 'fontWeight'),
  fontScale: find(settings, 'fontScale'),
  barSize: find(settings, 'frameBarSize'),
  barInsetPadding: find(settings, 'frameBarInsetPadding'),
  barSpacing: bar.spacing,
  barInnerPadding: bar.innerPadding,
  widgetPadding: bar.widgetPadding,
  popupTransparency: find(settings, 'popupTransparency'),
  floatingWindowTransparency: find(settings, 'floatingWindowTransparency'),
  radius: find(settings, 'fixedRadius'),
  clockFormat: find(settings, 'clockFormat'),
  clockSeconds: settings.dashOptions?.clock?.seconds ?? false,
  workspaces: bar.leftWidgets?.find((w) => w.id === 'workspaceSwitcher') ?? null,
  focusedWindow: bar.centerWidgets?.find((w) => w.id === 'focusedWindow') ?? null,
  island: {
    home: (island.islandHomeLayout ?? []).filter((w) => w.enabled).map((w) => w.id),
    clockDisplay: island.islandHomeClockDisplay,
    statusContent: island.islandHomeStatusContent,
    routes: Object.fromEntries(Object.entries(island).filter(([k]) => k.startsWith('islandRoute')).map(([k, v]) => [k.slice(11, 12).toLowerCase() + k.slice(12), v])),
    notificationCenterNarrow: island.islandNotificationCenterNarrow,
  },
  controlCenter: (settings.controlCenterWidgets ?? []).filter((w) => w.enabled).map(({ id, w, small }) => ({ id, w, ...(small ? { small } : {}) })),
  dashCards: settings.dashCards ?? [],
  wallpaper: read('config/shell/session.json.in').match(/"wallpaperPath":\s*"[^"]*\/([^"/]+)\.jpe?g"/)?.[1] ?? null,
};

// ghostty: config/ghostty/config and the theme it names (themes/Agartha-Dark).
const ghosttyConf = read('config/ghostty/config');
const gv = (src, key) => [...src.matchAll(new RegExp(`^${key}\\s*=\\s*(.+)$`, 'gm'))].map((m) => m[1].trim());
const themeName = (gv(ghosttyConf, 'theme')[0] ?? 'Agartha-Dark').replace(/^dark:|,.*$/g, '').replace(/.*dark:/, '');
const themeFile = existsSync(join(repo, 'config/ghostty/themes', themeName)) ? themeName : 'Agartha-Dark';
const theme = read(join('config/ghostty/themes', themeFile));
const ghostty = {
  _what: `config/ghostty/config and themes/${themeFile}`,
  fontFamily: gv(ghosttyConf, 'font-family')[0],
  fontSize: +gv(ghosttyConf, 'font-size')[0],
  backgroundOpacity: +gv(ghosttyConf, 'background-opacity')[0],
  cursorStyle: gv(ghosttyConf, 'cursor-style')[0],
  background: gv(theme, 'background')[0],
  foreground: gv(theme, 'foreground')[0],
  cursor: gv(theme, 'cursor-color')[0],
  selection: gv(theme, 'selection-background')[0],
  palette: gv(theme, 'palette').map((p) => p.split('=')[1]),
};

// gtk: the colours config/gtk/4.0/gtk.css defines for dark mode (the @media block), as css colours.
const gtkCss = read('config/gtk/4.0/gtk.css');
const gtkDark = gtkCss.match(/prefers-color-scheme:\s*dark\)\s*\{([^}]*)\}/)?.[1] ?? '';
const gtk = {
  _what: 'config/gtk/4.0/gtk.css, the dark block: translucent everywhere, graded by surface',
  ...Object.fromEntries([...gtkDark.matchAll(/@define-color\s+(\w+)\s+([^;]+);/g)].map((m) => [m[1], m[2].trim()])),
};

const tokens = {
  _source: `agartha ${commit}`,
  _note: 'generated by tools/sync-tokens.mjs from an agartha checkout. do not edit by hand; change agartha and re-sync.',
  motion: {
    _spec: 'agartha spec/motion.md: critically damped springs, no overshoot. surfaces 1500 (settled in 238ms), small state changes 4000 (about 145ms).',
    surface: { stiffness: 1500, damping: 2 * Math.sqrt(1500), mass: 1 },
    small: { stiffness: 4000, damping: 2 * Math.sqrt(4000), mass: 1 },
    island: {
      stiffness: find(settings, 'islandSpringStiffness'),
      damping: find(settings, 'islandSpringDamping'),
      mass: find(settings, 'islandSpringMass'),
    },
    curveFallback: { _what: 'where the shell still uses fixed durations', cubicBezier: [0.3, 0.55, 0.05, 1], durationMs: find(settings, 'animationDuration') },
    niri: niriSprings,
  },
  radius: {
    _spec: 'agartha spec/mac-mode.md: windows take the notch corner radius (10 logical on the 16-inch); the glass is 20 logical.',
    windowMac: macRadius,
    windowDefault: find(settings, 'fixedRadius'),
  },
  blur: { _what: "agartha's niri fork (branch agartha/blur-tone), config/niri/blur.kdl. compositor-side: the shell cannot blur other windows.", ...blur },
  type: { family: find(settings, 'fontFamily'), scale: find(settings, 'fontScale') },
  popupTransparency: find(settings, 'popupTransparency'),
  niri: niriLayout,
  shell,
  ghostty,
  gtk,
};

mkdirSync(join(here, 'tokens/hardware'), { recursive: true });
// agartha's own font files (assets/fonts: fragment mono, ofl), so a phone without them draws the same mono. inter
// display isn't in agartha's assets (fedora's rsms-inter-fonts); the pages use the installed one.
const fontDir = join(repo, 'assets/fonts');
if (existsSync(fontDir)) {
  for (const fam of readdirSync(fontDir)) {
    mkdirSync(join(here, 'tokens/fonts', fam), { recursive: true });
    for (const f of readdirSync(join(fontDir, fam))) writeFileSync(join(here, 'tokens/fonts', fam, f), readFileSync(join(fontDir, fam, f)));
  }
}
writeFileSync(join(here, 'tokens/agartha.json'), JSON.stringify(tokens, null, 2) + '\n');
for (const f of readdirSync(join(repo, 'config/hardware')).filter((f) => f.endsWith('.json'))) {
  writeFileSync(join(here, 'tokens/hardware', f), read(join('config/hardware', f)));
}
// agartha's wallpapers (assets/wallpapers), downsized to the 16-inch's panel width (3456 px) so the pages load quickly.
// sips is macos's; elsewhere the wallpapers are skipped and the committed copies stay.
const wallDir = join(repo, 'assets/wallpapers');
if (existsSync(wallDir)) {
  mkdirSync(join(here, 'tokens/wallpapers'), { recursive: true });
  const walls = readdirSync(wallDir).filter((f) => /\.jpe?g$/i.test(f));
  try {
    for (const f of walls) {
      execFileSync('sips', ['-Z', '3456', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', join(wallDir, f), '--out', join(here, 'tokens/wallpapers', f)], { stdio: 'ignore' });
    }
    writeFileSync(join(here, 'tokens/wallpapers/index.json'), JSON.stringify(walls.map((f) => f.replace(/\.jpe?g$/i, '')), null, 2) + '\n');
  } catch {
    console.warn('wallpapers skipped (no sips): the committed copies stay');
  }
}
console.log(`tokens synced from ${repo} (${commit})`);
