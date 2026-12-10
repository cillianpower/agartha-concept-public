// the encyclopedia: articles on the software and hardware the desktop is about, written for the mockup. neutral, and
// as accurate as a stand-in can be; where a date or number is uncertain the article says less rather than guess. each
// links the live article on wikipedia (fetched only when followed: src/lib/web/wikipedia.js).
//
// an article: { title, wiki (the live article's title), summary (the search snippet), info ([label, value] rows), body (markdown) }

export const ARTICLES = {
  Niri: {
    wiki: 'Niri_(Wayland_compositor)',
    summary: 'a scrollable-tiling wayland compositor written in rust.',
    info: [['type', 'wayland compositor'], ['written in', 'rust'], ['built on', 'smithay'], ['licence', 'gpl-3.0'], ['config', 'kdl, reloaded live']],
    body: `**niri** is a scrollable-tiling [Wayland](/wiki/Wayland) compositor for Linux, written in Rust on the
Smithay library. Windows are arranged in columns on a strip that extends to the right without limit; opening a new
window adds a column instead of shrinking the windows already open. Its author describes the design as following one
idea above others: the focused window should never move or resize because of what other windows do.

## layout

Each monitor has its own strip of columns. A column holds one or more windows stacked vertically, and can be shown
as tabs. The view scrolls along the strip to keep the focused column visible; by default it moves the least it can,
and it can be set to centre the focused column instead. Column widths come from a list of presets, cycled with a key,
or from a fixed proportion of the screen.

Workspaces are dynamic and arranged vertically, one strip above another, per monitor. There is always one empty
workspace at the bottom, so a new task always has somewhere to go. Moving a column to another workspace, or a
workspace to another monitor, keeps the strip's order.

## the overview

A zoomed-out view of every workspace, opened with a key, a hot corner or a touchpad gesture. Windows can be dragged
between workspaces in it, and typing or clicking picks one. It was added in 2025.

## configuration

niri reads one file, \`~/.config/niri/config.kdl\`, in the [KDL](/wiki/KDL) document language, and applies changes as
soon as the file is saved. Key bindings, outputs, input devices, the layout's gaps and widths, window rules and
animations are all configured there. Animations are springs or easing curves, each set per action (opening a window,
switching workspace, moving the view).

## features

- touchpad gestures: three fingers move the view or switch workspace, four open the overview
- screencasting through the GNOME portal, with windows that can be blocked out of captures
- X11 applications through xwayland-satellite, which niri starts on demand
- background effects in later versions: blur behind windows and layer surfaces, with an "xray" mode that blurs only
  the wallpaper

## reception

niri is often compared with PaperWM, the GNOME Shell extension that popularised [scrollable tiling](/wiki/Scrollable_tiling),
and with [tiling window managers](/wiki/Tiling_window_manager) such as sway. Desktop shells built for it include
several on [Quickshell](/wiki/Quickshell), among them [DankMaterialShell](/wiki/DankMaterialShell).`,
  },

  Wayland: {
    wiki: 'Wayland_(protocol)',
    summary: 'a display server protocol for linux and other unix-like systems, the successor to x11.',
    info: [['type', 'display server protocol'], ['started', '2008'], ['reference library', 'libwayland (c)'], ['reference compositor', 'weston'], ['licence', 'mit']],
    body: `**Wayland** is a communication protocol between a display server, called a *compositor*, and its clients,
the applications. It was started in 2008 by Kristian Høgsberg as a simpler replacement for the X Window System (X11),
and is now the default display protocol on most Linux desktops.

## design

Under X11 the server drew windows, a separate window manager placed them and a compositor combined them. A Wayland
compositor does all three. Clients draw their own windows into buffers, in shared memory or on the GPU, and hand
them to the compositor, which combines them into the image on screen. Input goes from the compositor to the window it
chooses, which closes off the ways X11 clients could read each other's keystrokes or contents.

The core protocol is small. Most of what a desktop needs is in extensions, described in XML and collected in the
wayland-protocols repository: \`xdg-shell\` for ordinary windows, \`layer-shell\` (from wlroots) for panels and wallpapers,
and others for fractional scaling, screen capture and input methods.

## compositors

Desktop environments ship their own compositors: GNOME's Mutter and KDE's KWin. wlroots is a library that many
independent compositors build on, sway among them; Smithay plays a similar part for compositors written in Rust, such
as [niri](/wiki/Niri). Weston is the reference compositor.

## x11 applications

Xwayland is an X server that runs as a Wayland client, so older X11 applications keep working. Some compositors run
it on demand, or through a separate helper such as xwayland-satellite.

## adoption

[Fedora](/wiki/Fedora_Linux) made a Wayland session of GNOME its default in 2016. KDE Plasma 6 defaults to Wayland.
Toolkits such as [GTK](/wiki/GTK) and Qt support it natively.`,
  },

  GTK: {
    wiki: 'GTK',
    summary: 'a free widget toolkit for graphical interfaces, the basis of gnome.',
    info: [['type', 'widget toolkit'], ['first release', '1998'], ['current major', 'gtk 4 (2020)'], ['written in', 'c, on gobject'], ['licence', 'lgpl-2.1 or later']],
    body: `**GTK** (formerly the GIMP Toolkit) is a free, cross-platform widget toolkit for building graphical user
interfaces. It began as the toolkit for the GIMP image editor in the late 1990s and became the foundation of the
GNOME desktop.

## history

- **GTK 1** (1998): written for GIMP, then adopted by GNOME.
- **GTK 2** (2002): Pango for text, themes and accessibility.
- **GTK 3** (2011): drawing through Cairo, and styling with a CSS-like language.
- **GTK 4** (2020): a scene graph (GSK) drawn on the GPU, event controllers instead of per-widget signals, and list
  widgets that scale to large models.

## architecture

GTK is written in C on GObject, an object system that makes it usable from many languages: Python, Rust, JavaScript
(GJS), Vala and others, through introspection. Widgets form a tree; each has a CSS node name and style classes, which
the stylesheet matches. GTK 4 renders that tree into render nodes that a GL or Vulkan renderer draws.

## styling

Appearance is set by CSS. GTK supports a subset of web CSS: colours, backgrounds, borders, corner radii, shadows,
padding, margins, minimum sizes, fonts, transitions and animations, but not web layout such as flexbox. A user
stylesheet in \`~/.config/gtk-4.0/gtk.css\` is applied over the theme. On GNOME the default look comes from
[libadwaita](/wiki/Libadwaita).

## platforms

GTK runs on Linux and other Unix-like systems (on [Wayland](/wiki/Wayland) and X11), Windows and macOS.`,
  },

  Libadwaita: {
    wiki: 'Libadwaita',
    summary: "the library that implements gnome's human interface guidelines on top of gtk 4.",
    info: [['type', 'library'], ['first stable', '1.0 (end of 2021)'], ['built on', 'gtk 4'], ['predecessor', 'libhandy'], ['licence', 'lgpl-2.1 or later']],
    body: `**libadwaita** is a library that implements the GNOME Human Interface Guidelines on top of [GTK](/wiki/GTK) 4.
It replaced libhandy, which did the same for GTK 3, and holds the Adwaita stylesheet, which moved out of GTK itself.

## widgets

libadwaita adds the building blocks GNOME applications share: header bars, split views that collapse on narrow
windows, navigation views with a back button, preference pages and groups, rows that open sub-pages or hold a switch,
toasts, banners, dialogs that sit over their parent window (and become bottom sheets on small screens), and an about
dialog.

## style

Adwaita is flat and mostly neutral, with one accent colour. Content sits on cards and boxed lists with rounded corners;
header bars and sidebars take slightly different tones from the content. A dark style is built in and follows the
system preference. Since 1.6 (2024) the accent colour can follow the system's choice, and colours are exposed to
stylesheets as named colours and CSS variables.

## theming

libadwaita does not support themes in the sense GTK 3 did: applications are designed and tested against Adwaita. It
does allow recolouring through those named colours, and a user stylesheet can change more, at the risk of breaking
applications that assume Adwaita's look. Projects that restyle GNOME applications usually do it additively, on top of
Adwaita, for that reason.`,
  },

  MacBook_Pro: {
    title: 'MacBook Pro',
    wiki: 'MacBook_Pro_(Apple_silicon)',
    summary: "apple's professional laptops with apple silicon, in 14- and 16-inch sizes, with a notch in the display.",
    info: [['maker', 'apple'], ['introduced', 'october 2021 (apple silicon, 14 and 16 inch)'], ['16-inch panel', '3456 × 2234, up to 120 hz'], ['camera', 'in a notch at the top of the display']],
    body: `The **MacBook Pro** is Apple's line of professional laptops. In October 2021 Apple introduced 14- and 16-inch
models with its own processors (Apple silicon), a redesign that brought back ports such as HDMI and an SD card slot,
and a display that extends around the camera.

## display

Both sizes use mini-LED backlit panels with high peak brightness and refresh rates up to 120 Hz. The 16-inch panel is
3456 × 2234 pixels; at the default scaling its interface is 1728 × 1117 points. The camera sits in a cut-out at the top
centre, the *notch*, and the corners at the top of the panel are rounded. macOS keeps the menu bar in the strip either
side of the notch, so a window's full height begins below it; full-screen apps can leave the strip black.

## processors

The first models used the M1 Pro and M1 Max. Later generations moved to M2, M3 and M4 chips, with the same chassis.

## other operating systems

Apple silicon Macs boot only macOS out of the box, but allow other operating systems to be installed. [Asahi Linux](/wiki/Asahi_Linux)
develops the drivers that make Linux usable on them; support for newer chip generations lags behind the earliest ones.`,
  },

  Fedora_Linux: {
    title: 'Fedora Linux',
    wiki: 'Fedora_Linux',
    summary: 'a community linux distribution sponsored by red hat, released about every six months.',
    info: [['developer', 'the fedora project'], ['first release', '2003 (fedora core 1)'], ['package format', 'rpm, with dnf'], ['default desktop', 'gnome (workstation)']],
    body: `**Fedora Linux** is a Linux distribution developed by the community Fedora Project and sponsored by Red Hat.
It is known for adopting new technology early: it was among the first to default to [Wayland](/wiki/Wayland), PipeWire
for audio and Btrfs for its desktop editions.

## releases

A new version arrives about every six months and is supported for about thirteen months. Packages are RPMs, managed
with dnf. Fedora sits upstream of CentOS Stream, and through it of Red Hat Enterprise Linux.

## editions

Workstation uses GNOME. Other desktops are offered as spins (KDE Plasma has edition status), and atomic desktops
such as Silverblue ship an image-based system with applications from Flatpak. Fedora Asahi Remix is the flagship
distribution for [Apple silicon Macs](/wiki/Asahi_Linux).`,
  },

  Scrollable_tiling: {
    title: 'Scrollable tiling',
    wiki: 'Tiling_window_manager',
    summary: 'a way of arranging windows on a strip that scrolls past the screen, so new windows never shrink old ones.',
    info: [['also called', 'scrolling tiling, paper-like tiling'], ['examples', 'paperwm, niri, karousel']],
    body: `**Scrollable tiling** arranges windows side by side on a strip that is wider than the screen. The screen is a
view onto part of the strip, and moving focus scrolls the view. Unlike classic [tiling](/wiki/Tiling_window_manager),
opening a window adds to the strip instead of dividing the space the existing windows had, so every window keeps the
size it was given.

## history

PaperWM, an extension for GNOME Shell begun in 2017, popularised the idea, after the way sheets of paper lie on a desk.
[niri](/wiki/Niri) made it the basis of a standalone [Wayland](/wiki/Wayland) compositor. Others followed for KDE (Karousel)
and as plugins or forks for other compositors.

## trade-offs

The model suits laptops and wide monitors alike: a column's width is a fraction of the screen, not of what is left.
Windows off screen are out of sight, so these designs lean on an overview, on focus that follows the keyboard, and on
the view moving as little as possible.`,
  },

  Tiling_window_manager: {
    title: 'Tiling window manager',
    wiki: 'Tiling_window_manager',
    summary: 'a window manager that arranges windows so they do not overlap.',
    info: [['examples', 'dwm, xmonad, i3, sway, hyprland, bspwm']],
    body: `A **tiling window manager** arranges windows so they do not overlap, dividing the screen between them, as
opposed to a *stacking* (floating) window manager where windows are moved and resized freely and may cover each other.

## kinds

- **dynamic** managers lay windows out by rules, such as one large *master* window with the rest stacked beside it
  (dwm, xmonad, awesome).
- **manual** managers let the user split containers horizontally or vertically (i3, sway, herbstluftwm).
- **binary space partitioning** splits the focused area in two for each new window (bspwm).
- **[scrollable](/wiki/Scrollable_tiling)** managers put windows on a strip wider than the screen ([niri](/wiki/Niri), PaperWM).

## history

Early graphical systems in the 1980s, such as Xerox's Cedar and the Andrew project, tiled windows. On X11, dwm (2006),
xmonad and awesome (2007) and i3 (2009) brought tiling to a wide audience of keyboard-centred users. On
[Wayland](/wiki/Wayland), sway reimplemented i3, and Hyprland added animation and visual effects.`,
  },

  Quickshell: {
    wiki: 'Main_Page',
    summary: 'a toolkit for building desktop shells (bars, panels, widgets) in qml.',
    info: [['type', 'shell toolkit'], ['language', 'qml on qt quick'], ['used by', 'dankmaterialshell, caelestia, noctalia']],
    body: `**Quickshell** is a toolkit for building desktop shells (bars, panels, notifications, lock screens and
widgets) with Qt Quick and QML. It runs on [Wayland](/wiki/Wayland), where it places its windows with layer-shell, and
on X11.

## how it works

A shell is a directory of QML files that Quickshell loads and reloads as they change, so a shell can be edited while
it runs. Quickshell provides services a shell needs: the compositor's workspaces and windows (with integrations for
Hyprland and i3/sway, and others through their IPC), system tray, notifications, audio through PipeWire, MPRIS media
players, and a lock screen protocol.

## shells

Several complete shells are built on it and distributed on their own, among them [DankMaterialShell](/wiki/DankMaterialShell),
caelestia and noctalia, which target compositors such as [niri](/wiki/Niri) and Hyprland.

There is no article on wikipedia for Quickshell; the live link goes to wikipedia's main page.`,
  },

  DankMaterialShell: {
    wiki: 'Main_Page',
    summary: 'a desktop shell for wayland compositors built on quickshell, later renamed dux shell.',
    info: [['type', 'desktop shell'], ['built on', 'quickshell'], ['compositors', 'niri, hyprland and others'], ['later name', 'dux shell (from 2.0)']],
    body: `**DankMaterialShell** (DMS) is a desktop shell for [Wayland](/wiki/Wayland) compositors, built on
[Quickshell](/wiki/Quickshell). It provides a top bar, a control centre, a launcher ("spotlight"), notifications,
an on-screen display for volume and brightness, a lock screen and a settings application, styled after Google's
Material 3 design. With its 2.0 release the project renamed itself **dux shell**.

## features

- a bar with workspaces, the focused window, a tray and system status, configurable from its settings app
- a control centre with quick settings and audio, network and Bluetooth pages
- an island that grows out of the bar for notifications and on-screen displays
- wallpaper-based colour themes through matugen
- plugins for the launcher and the bar

It supports [niri](/wiki/Niri), Hyprland and other compositors. The agartha desktop shell is a fork of it.

There is no article on wikipedia for it; the live link goes to wikipedia's main page.`,
  },

  KDL: {
    wiki: 'Main_Page',
    summary: 'a document language with a node-based syntax, used for niri\'s configuration.',
    info: [['type', 'document language'], ['file extension', '.kdl'], ['used by', 'niri, zellij']],
    body: `**KDL** (the "cuddly document language") is a document language for configuration and data, built from
*nodes*. Each node has a name, then arguments and properties, and may hold child nodes in braces:

\`\`\`
layout {
    gaps 12
    default-column-width { proportion 0.5; }
}
binds {
    Mod+T { spawn "ghostty"; }
}
\`\`\`

Comments start with \`//\`, and \`/-\` comments out a whole node, which makes it easy to switch a block of
configuration off. [niri](/wiki/Niri) and the terminal multiplexer zellij use KDL for their configuration.

There is no article on wikipedia for it; the live link goes to wikipedia's main page.`,
  },

  Asahi_Linux: {
    title: 'Asahi Linux',
    wiki: 'Asahi_Linux',
    summary: 'the project porting linux to apple silicon macs.',
    info: [['started', '2021'], ['flagship distribution', 'fedora asahi remix'], ['gpu drivers', 'opengl and vulkan, conformant']],
    body: `**Asahi Linux** is a project to port Linux to Macs with Apple silicon. It was started in 2021 and works
by reverse-engineering the hardware, writing drivers that are sent upstream into the Linux kernel and Mesa.

## progress

The earliest chips (M1 and M2) are the best supported: display, keyboard and trackpad, Wi-Fi, audio with its own
speaker safety daemon, and a GPU driver that passed conformance for OpenGL and Vulkan. Newer generations take longer,
since each brings new hardware to document.

## distribution

Since 2023 the project's flagship is the Fedora Asahi Remix, built with the [Fedora](/wiki/Fedora_Linux) project. On a
[MacBook Pro](/wiki/MacBook_Pro) the notch is hidden by default: the panel is run below it, and an option shows the full
panel with the strip around the notch.`,
  },
};

// the article for a url path's title (case and spaces forgiven), or null
export function article(title) {
  const key = decodeURIComponent(title).replace(/ /g, '_');
  if (ARTICLES[key]) return { key, ...ARTICLES[key] };
  const lower = key.toLowerCase();
  const hit = Object.keys(ARTICLES).find((k) => k.toLowerCase() === lower || (ARTICLES[k].title ?? k).toLowerCase().replace(/ /g, '_') === lower);
  return hit ? { key: hit, ...ARTICLES[hit] } : null;
}
export const articleTitle = (key) => ARTICLES[key]?.title ?? key.replace(/_/g, ' ');
