# nautilus

the first gtk4 app for libagartha, worked out in the try agartha vm and not in a browser: gtk's css is the port, so the
trial is the real thing. nautilus 51.1, gtk 4.24.2, libadwaita 1.10.0 (fedora 45), as installed in the vm.

## 2026-12-08: the header bar, kept but compact

the owner: "even if the header bar has to stay, we don't want the window or app title there, and we don't want window
controls there. the header bar if possible should also be made shorter and more compact, as part of our quest to make
gtk more aqua-y" (agartha `spec/shell.md`).

[2026-12-08-compact.png](2026-12-08-compact.png): agartha as installed (left), with [compact.css](compact.css) (right).

| | installed | compact | how |
| --- | --- | --- | --- |
| header bar | 46 | 32 | css |
| its controls (sidebar, path bar, search) | 34 | 22 | css |
| bottom bar (back, forward, views) | 46 | 32 | css |
| title | none: nautilus puts its path bar there | the same | nothing to do |
| window buttons | close (`button-layout` `appmenu:close`) | none | a setting: `gtk-decoration-layout` `:` |

sizes from [docs/systems.md](../../docs/systems.md): a control is inter's 16 line plus 6, so 22, and a bar is a
control plus 5 on each side, so 32. 32 is also the mac's strip beside the notch.

what it took, measured with the accessibility tree ([a11y-tree.py](../a11y-tree.py)) and outlines, not guessed:

- libadwaita's own stylesheet sets the sizes (extracted from the library with `gresource`): `headerbar` 47 (46 in a
  window), its box padded `6px 7px 7px`, buttons `min-height: 24px` plus `5px` padding, so 34. libadwaita already has
  smaller bars of its own (40 with `.collapse-spacing`, 36 and 30 for plain title bars), so short bars are not foreign
  to it.
- shrinking the buttons alone does nothing: nautilus stacks a hidden location entry and search entry with its path bar,
  and an entry is 34, so the stack stays 34. the entries have to come down too.
- nautilus's own layout puts 5px around its path bar and search (set in its ui files, not its css), so the bar adds no
  vertical padding of its own; the sidebar toggle, which has none, gets 5px margins instead. this is app-specific: the
  next app will need its own reading.
- the window buttons are a setting, not css. on wayland gtk takes them from gnome's `button-layout` through the
  settings portal; the trial runs without portals to read a private `settings.ini` instead
  ([vm-trial.sh](../vm-trial.sh)). shipping it means setting `button-layout` to `:` (one gsettings key for every gtk
  app), which agartha has not done.

not yet looked at: the sidebar, the list and grid views, the path bar's look, popovers and context menus, the search
bar, dialogs. hover over the 22px buttons and the compact bars on a narrow window (the path bar collapsing) are not
checked.
