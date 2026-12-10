# agartha-concept

This repo is a web-based series of concepts for my design-forward Linux desktop environment named Agartha.

This repo exists to facilitate rapid design iteration without dealing with the friction of Linux and Quickshell development and potential system instability, allowing more rough ideas to be sketched up before creating incremental versions to be dogfooded.

![Agartha in dark mode on Pine Hill](docs/screenshots/pine-hill-dark.webp)

![Agartha in light mode on Moon Mountain](docs/screenshots/moon-mountain-light.webp)

Agartha is a Linux desktop built on Fedora that tentatively uses niri for its compositor and a custom hard fork of Dux Shell (formerly DankMaterialShell) for its system shell. GUI apps typically use GTK4/libadwaita with custom patches for consistency with the system UI.

Because I have had to work on Agartha from a Mac that cannot boot Linux, I have ended up making a distinct “Mac mode” for Agartha that considers the unique shape and dimensions of current notched MacBook screens when configuring type scale, spacing, corners, etc.

## Design details

**Type and widgets.** The Widget Factory shows the variable Inter type scale alongside libagartha’s buttons, switches, sliders, lists, and menus.

![Light Widget Factory with heading and label samples, buttons, switches, sliders, and a boxed list](docs/screenshots/widget-factory.webp)

**Lock screen.** A light clock face and a compact player sit over a braille rendering of the wallpaper.

![Thin tabular clock numerals and playback controls over a braille-dithered wallpaper](docs/screenshots/lock-screen-type.webp)

**Now playing.** The Mac mode notch expands to show album art, a waveform, and playback controls.

![Expanded Now Playing controls beneath the MacBook notch](docs/screenshots/notch-media.webp)

![Fastfetch and the detailed braille Earth logo in a floating, translucent terminal over Metal Wave](docs/screenshots/fastfetch.webp)

## Installation

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. To open a state directly, use the desktop URL with a parameter, as in [Control Centre](http://localhost:5173/concepts/desktop/?state=cc) or [Lock Screen](http://localhost:5173/concepts/desktop/?state=lock). [HANDOVER.md](HANDOVER.md) lists the available states.

With `npm run dev` on your own machine, a local bridge (`127.0.0.1` only, token-gated) gives the page a real shell and access to your home folder. `AGARTHA_BRIDGE=0 npm run dev` turns it off.

## Status

A proof of concept. Agartha itself is private for now due to instability. Its desktop spec records the design decisions.

The [code is MIT-licensed](LICENSE). Inter and Fragment Mono are under the SIL Open Font License. The wallpapers are from Unsplash.
