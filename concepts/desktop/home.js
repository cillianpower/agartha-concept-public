// the desktop's home directory: what files, the terminal, the editor and the launcher start with. mostly real: this
// repo's own files (read at build time, so `cat HANDOVER.md` is the real handover) and agartha's wallpapers as
// pictures. the rest is a stand-in home. edits persist in the browser (localStorage) until "reset files".
import { Vfs } from '../../src/lib/vfs.js';

const repo = import.meta.glob(
  ['../../*.md', '../../docs/*.md', '../../src/lib/*.js', '../../test/*.mjs', '../../tools/*.{mjs,py}', '../../concepts/*/*.{js,css,html}', '../../package.json', '../../vite.config.js'],
  { eager: true, query: '?raw', import: 'default' },
);
const walls = import.meta.glob('../../tokens/wallpapers/*.jpg', { eager: true, query: '?url', import: 'default' });

const HOME = '/home/user';
const DEV = `${HOME}/Development/agartha-concept`;

export function seed() {
  const files = {
    [`${HOME}/Desktop/`]: null,
    [`${HOME}/Documents/notes.md`]: `# notes

- the shell is one surface: the bar and what grows from it
- try the overview with four fingers up
- libagartha: what changes from adwaita, and why
`,
    [`${HOME}/Documents/todo.txt`]: `tidy the downloads folder
read the niri wiki on gestures
write up the notch round
`,
    [`${HOME}/Documents/Recipes/bread.md`]: `# bread

500 g flour, 350 g water, 10 g salt, 7 g yeast. knead, rest an hour, shape, rest, bake at 230 for 35 minutes.
`,
    [`${HOME}/Downloads/fedora-workstation-43.iso`]: { size: 2_300_000_000 },
    [`${HOME}/Downloads/invoice-2026-11.pdf`]: { size: 84_000 },
    [`${HOME}/Downloads/screenshot.png`]: { url: walls['../../tokens/wallpapers/metal-wave.jpg'], size: 412_000 },
    [`${HOME}/Music/`]: null,
    [`${HOME}/Videos/`]: null,
    // agartha's config/ghostty/config, its head (the inverted keybinds below it are left out)
    [`${HOME}/.config/ghostty/config`]: `cursor-style = bar
background-opacity = 0.2
background-opacity-cells = true
window-decoration = false
font-size = 8
font-family = Fragment Mono
window-theme = system
theme = light:Agartha-Light,dark:Agartha-Dark
`,
    [`${HOME}/.bashrc`]: `export EDITOR=nvim\nalias ll='ls -l'\n`,
    // agartha's config/zsh/zshrc, the lines that show: the prompt, plain ls, and ll (the rest is oh my zsh's plugins)
    [`${HOME}/.zshrc`]: `# .zshrc — agartha's zsh / Oh My Zsh setup\nZSH_THEME=""\nPROMPT='%n@%m:%~%# '\nDISABLE_LS_COLORS="true"\nexport EDITOR=nvim\nalias ll='ls -lh'\n`,
    '/tmp/': null,
    '/etc/os-release': 'NAME="agartha"\nVERSION="0 (concept)"\nID=agartha\nID_LIKE=fedora\nPRETTY_NAME="agartha (concept)"\n',
  };
  for (const [path, url] of Object.entries(walls)) {
    files[`${HOME}/Pictures/Wallpapers/${path.split('/').pop()}`] = { url, size: 1_500_000 };
  }
  for (const [path, text] of Object.entries(repo)) {
    files[`${DEV}/${path.replace('../../', '')}`] = text;
  }
  return Vfs.fromFiles(files, { home: HOME, user: 'user', host: 'agartha' });
}

const KEY = 'agartha-desktop-vfs-v1';
export function load() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const vfs = Vfs.fromJSON(JSON.parse(saved));
      // homes saved before agartha's zsh came in get its .zshrc, once; nothing else is touched
      if (!vfs.exists(`${HOME}/.zshrc`)) vfs.write(`${HOME}/.zshrc`, seed().read(`${HOME}/.zshrc`));
      return vfs;
    }
  } catch {}
  return seed();
}
export function persist(vfs) {
  let timer = 0;
  vfs.on(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(vfs)); } catch {}
    }, 300);
  });
}
export function reset() {
  localStorage.removeItem(KEY);
}
