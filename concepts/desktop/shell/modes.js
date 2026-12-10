// modes: families of rarer actions (spec/interaction.md). a chord enters one, and the mode's name and keys take the
// bar's centre at once; a pause (about 0.5 s with no key) grows the fuller list down from there. on the mac the
// centre is the housing, so both grow out of the notch, as the launcher does. modes for repeated actions stay open
// until escape; command-like modes do one thing and return. escape, or a click outside, always leaves.
//
// the letters are the spec's proposals (open there): workspace super+tab, system super+s, capture super+x. the base
// cheat sheet is super+shift+/ (also open there), listing the chords themselves.

export const MODES = {
  workspace: {
    name: 'workspace',
    enter: { code: 'Tab' },
    sticky: true,
    keys: [
      { keys: ['j', '↓'], codes: ['KeyJ', 'ArrowDown'], what: 'next workspace', short: 'next', run: (a) => a.switchWorkspace(1) },
      { keys: ['k', '↑'], codes: ['KeyK', 'ArrowUp'], what: 'previous workspace', short: 'previous', run: (a) => a.switchWorkspace(-1) },
      { keys: ['1–3'], codes: ['Digit1', 'Digit2', 'Digit3'], what: 'go to workspace', short: 'go to', run: (a, e) => a.switchWorkspace(+e.code.slice(5) - 1 - a.current()) },
      { keys: ['⇧j', '⇧↓'], codes: ['KeyJ', 'ArrowDown'], shift: true, what: 'send the column down', short: 'send ↓', run: (a) => a.moveColumnToWorkspace(1) },
      { keys: ['⇧k', '⇧↑'], codes: ['KeyK', 'ArrowUp'], shift: true, what: 'send the column up', short: 'send ↑', run: (a) => a.moveColumnToWorkspace(-1) },
      { keys: ['r'], codes: ['KeyR'], what: 'rename this workspace', short: 'rename', run: (a) => a.renameWorkspace() },
    ],
  },
  system: {
    name: 'system',
    enter: { code: 'KeyS' },
    sticky: false,
    keys: [
      { keys: ['l'], codes: ['KeyL'], what: 'lock', short: 'lock', run: (a) => a.lock() },
      { keys: ['n'], codes: ['KeyN'], what: 'do not disturb', short: 'quiet', run: (a) => a.toggle('dnd') },
      { keys: ['a'], codes: ['KeyA'], what: 'next audio output', short: 'output', run: (a) => a.nextOutput() },
      { keys: ['d'], codes: ['KeyD'], what: 'displays', short: 'displays', run: (a) => a.openPanelDepth('display') },
      { keys: ['w'], codes: ['KeyW'], what: 'next wallpaper', short: 'wallpaper', run: (a) => a.nextWallpaper() },
      { keys: ['p'], codes: ['KeyP'], what: 'power off (the mac host quits)', short: 'power', run: (a) => a.quit() },
    ],
  },
  capture: {
    name: 'capture',
    enter: { code: 'KeyX' },
    sticky: false,
    keys: [
      { keys: ['s'], codes: ['KeyS'], what: 'screenshot a region', short: 'region', run: (a) => a.screenshot('region') },
      { keys: ['w'], codes: ['KeyW'], what: 'screenshot the window', short: 'window', run: (a) => a.screenshot('window') },
      { keys: ['f'], codes: ['KeyF'], what: 'screenshot the screen', short: 'screen', run: (a) => a.screenshot('screen') },
      { keys: ['r'], codes: ['KeyR'], what: 'record the screen', short: 'record', run: (a) => a.toggleRecording() },
      { keys: ['c'], codes: ['KeyC'], what: 'pick a colour', short: 'colour', run: (a) => a.pickColour() },
    ],
  },
};

export const keyFor = (mode, e) =>
  MODES[mode].keys.find((k) => k.codes.includes(e.code) && !!k.shift === e.shiftKey && !e.ctrlKey);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// the line straight away, in the strip either side of the housing: the mode's name and its first keys left of it,
// the rest right of it (notchW 0 on a screen without one)
export function compactHtml(mode, notchW = 0) {
  const m = MODES[mode];
  const items = m.keys.map((k) => `<span><kbd>${k.keys[0]}</kbd>${esc(k.short)}</span>`);
  items.push(`<span><kbd>esc</kbd>${m.sticky ? 'done' : 'cancel'}</span>`);
  const half = Math.ceil(items.length / 2);
  return splitLine(`<b>${m.name}</b>${items.slice(0, half - 1).join('')}`, items.slice(half - 1).join(''), notchW);
}
const splitLine = (left, right, notchW) =>
  `<div class="mode-line"><div class="half l">${left}</div><div style="width:${notchW}px;flex:none"></div><div class="half r">${right}</div></div>`;

// the list after a pause: every key with its description. the strip keeps only the mode's name and how to leave, so
// the keys are said once (the owner, 2026-12-10, of the system mode: "lots of unpolished areas like text cut off"; the
// line and the list had said every key twice)
export function expandedHtml(mode, notchW = 0) {
  const m = MODES[mode];
  return `${splitLine(`<b>${m.name}</b><span class="what">${m.sticky ? 'stays until esc' : 'one key, then it closes'}</span>`, '<span><kbd>esc</kbd>' + (m.sticky ? 'done' : 'cancel') + '</span>', notchW)}
    <div class="mode-list">${m.keys.map((k) => `<div class="mode-row"><span class="ks">${k.keys.map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${esc(k.what)}</span></div>`).join('')}</div>`;
}

// the base cheat sheet: the chords (the modes' among them), in two columns
export function cheatHtml(chords, label, mod, notchW = 0) {
  const rows = chords.filter((c) => c[4]).map((c) => `<div class="mode-row"><span class="ks"><kbd>${label(c)}</kbd></span><span>${esc(c[4])}</span></div>`);
  return `${splitLine('<b>keys</b><span>always available</span>', '<span><kbd>esc</kbd>close</span>', notchW)}
    <div class="mode-list cols">${rows.join('')}<div class="mode-row"><span class="ks"><kbd>ctrl space</kbd></span><span>launcher</span></div></div>`;
}
