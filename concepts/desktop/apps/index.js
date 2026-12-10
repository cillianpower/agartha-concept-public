// the desktop's apps. every other .js file in this folder is an app, registered by its default export:
//
//   export default {
//     id: 'files',                 // unique; the launcher, desktop.open() and the url (?apps=files,terminal) use it
//     label: 'Files',              // the launcher's name and the bar's focused-app label
//     about: 'access and organise files',   // the launcher's second line
//     keywords: ['nautilus'],      // more words the launcher matches (optional)
//     opens: ['dir', 'md', 'txt'], // what desktop.openPath() routes here: 'dir', 'image', or file extensions (optional)
//     launchable: true,            // listed in the launcher (default true)
//     toolkit: 'gtk',              // 'gtk' (adwaita / libagartha), 'terminal' (ghostty) or 'web' (zen)
//     create(ctx) { … return instance },
//   }
//
// ctx, given once per window:
//   ctx.el        the window's content element, sized to the window (the window's radius clips it). draw into it.
//                 the window is blurred behind (niri), so a transparent background shows the blur.
//   ctx.args      what the window was opened with: { path }, { url }, { file }, { argv }… or {}
//   ctx.vfs       the shared filesystem (src/lib/vfs.js). listen with ctx.vfs.on(fn) to follow other apps' changes.
//   ctx.win       this window: { id, setTitle(text), close(), isFocused() }
//   ctx.desktop   the desktop: { open(appId, args), openPath(path, cwd), notify({ title, body, app }), apps(),
//                 windows() → [{ id, app, title, workspace, focused }], workspaces() → { current, count },
//                 focusWindow(id), closeWindow(id), toolkit() → the libagartha state for gtk apps }
//
// the instance it returns:
//   { focus(), blur?(), destroy?() }
//   focus() is called whenever the desktop gives the window focus (a click, a key, opening it): put dom focus where
//   typing should go (the terminal's input, the editor's text, the url bar). blur() when it loses focus.
//
// keys: the desktop takes only its chords (mod+…, see main.js) in the capture phase, and escape while one of its own
// surfaces is open. every other key reaches the app through the dom, at whatever element has focus. mod is ⌘ on the
// mac host and ⌥ in a browser, so an app must not bind option+letter itself.
//
// apps draw their own decorations (niri has none: client-side, as gtk and zen do; ghostty has window-decoration off).
const modules = import.meta.glob(['./*.js', '!./index.js'], { eager: true, import: 'default' });

export const APPS = Object.fromEntries(
  Object.values(modules)
    .filter((a) => a && a.id && typeof a.create === 'function')
    .map((a) => [a.id, { launchable: true, keywords: [], opens: [], ...a }]),
);

// which app opens a path: a directory, a picture, or a file by its extension; text falls back to the editor
const IMAGES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
export function appFor(stat) {
  const ext = stat.name.includes('.') ? stat.name.split('.').pop().toLowerCase() : '';
  const want = stat.type === 'dir' ? 'dir' : IMAGES.includes(ext) ? 'image' : ext;
  const hit = Object.values(APPS).find((a) => a.opens.includes(want));
  if (hit) return hit.id;
  if (stat.type === 'dir') return null;
  return Object.values(APPS).find((a) => a.opens.includes('text'))?.id ?? null;
}
