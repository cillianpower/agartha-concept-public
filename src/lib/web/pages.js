// the internal web's other written pages: niri's docs (configuration, and the desktop's real key bindings), a news
// site, and a long docs page on gtk css. markdown, rendered by src/lib/web/markdown.js. links are site-relative
// (/wiki/…) or full https:// urls to other internal sites.

// ---- niri's docs: niri-docs.local ----
export const NIRI_DOCS = {
  '/': {
    title: 'niri docs',
    body: `# niri docs

documentation for niri, the scrollable-tiling wayland compositor (an internal copy for the mockup).

- [getting started](/getting-started)
- [configuration: overview](/configuration)
- [key bindings](/key-bindings) — the bindings this desktop uses
- [layout](/layout)

see also the encyclopedia's [article on niri](https://encyclopedia.local/wiki/Niri).`,
  },
  '/getting-started': {
    title: 'getting started · niri docs',
    body: `# getting started

niri runs as its own session: pick it at the login screen, or start \`niri-session\` from a tty. on first start it
writes a default configuration to \`~/.config/niri/config.kdl\`, which is commented throughout and is the best
reference for what can be set.

## the first keys

| key | does |
| --- | --- |
| \`Mod+T\` | opens a terminal |
| \`Mod+Q\` | closes the focused window |
| \`Mod+H\` / \`Mod+L\` | focus the column to the left or right |
| \`Mod+O\` | the overview |
| \`Mod+Shift+/\` | shows the important bindings |

\`Mod\` is the super key in a tty session, and alt when niri runs nested in another compositor.

next: [configuration](/configuration), then [key bindings](/key-bindings).`,
  },
  '/configuration': {
    title: 'configuration: overview · niri docs',
    body: `# configuration: overview

niri is configured in one file, \`~/.config/niri/config.kdl\`, written in [kdl](https://encyclopedia.local/wiki/KDL). niri
watches it and applies changes the moment it is saved; if the new file has an error, niri keeps the old configuration
and shows a notification with the line at fault. \`niri validate\` checks a file without applying it.

## sections

| section | what it sets |
| --- | --- |
| \`input\` | keyboards (layout, repeat), touchpads (tap, natural scroll, acceleration), mice, focus-follows-mouse |
| \`output "name"\` | each monitor's mode, scale, position, transform and variable refresh rate |
| \`layout\` | gaps, struts, preset and default column widths, the focus ring, borders and shadows |
| \`binds\` | key, mouse and touchpad bindings, see [key bindings](/key-bindings) |
| \`window-rule\` | per-window settings matched by app id or title: opening width, floating, corner radius, opacity, blur |
| \`layer-rule\` | the same for layer-shell surfaces such as panels and wallpapers |
| \`animations\` | each animation's spring or easing curve, or \`off\` |
| \`spawn-at-startup\` | programs to start with the session |
| \`environment\` | variables for programs niri starts |

## an example

\`\`\`
input {
    keyboard { xkb { layout "gb"; }; }
    touchpad { tap; natural-scroll; }
}

layout {
    gaps 12
    center-focused-column "never"
    preset-column-widths {
        proportion 0.33333
        proportion 0.5
        proportion 0.66667
    }
    default-column-width { proportion 0.5; }
    focus-ring { width 1; active-color "#cccccc"; }
}

window-rule {
    geometry-corner-radius 10
    clip-to-geometry true
}

spawn-at-startup "ghostty"
\`\`\`

## animations

each animation is a spring (\`damping-ratio\`, \`stiffness\`, \`epsilon\`) or a curve with a duration. a damping ratio of
1.0 is critically damped: the motion settles as fast as it can without overshooting.

\`\`\`
animations {
    window-movement { spring damping-ratio=1.0 stiffness=1500 epsilon=0.0001; }
    workspace-switch { spring damping-ratio=1.0 stiffness=1500 epsilon=0.0001; }
}
\`\`\``,
  },
  '/key-bindings': {
    title: 'key bindings · niri docs',
    body: `# key bindings

bindings live in the \`binds\` section. each is a key combination and one action:

\`\`\`
binds {
    Mod+T { spawn "ghostty"; }
    Mod+Q repeat=false { close-window; }
}
\`\`\`

the table below is this desktop's configuration (\`hosts/desktop/niri/config.kdl\`). in the mockup, \`Mod\` is ⌘ on the
mac host and ⌥ in a browser.

## windows and columns

| binding | action |
| --- | --- |
| \`Mod+T\` | spawn ghostty |
| \`Mod+Q\` | close-window |
| \`Mod+Left\` / \`Mod+H\` | focus-column-left |
| \`Mod+Right\` / \`Mod+L\` | focus-column-right |
| \`Mod+Up\` / \`Mod+K\` | focus-window-up |
| \`Mod+Down\` / \`Mod+J\` | focus-window-down |
| \`Mod+Ctrl+Left\` / \`Mod+Ctrl+H\` | move-column-left |
| \`Mod+Ctrl+Right\` / \`Mod+Ctrl+L\` | move-column-right |
| \`Mod+Ctrl+Up\` / \`Mod+Ctrl+K\` | move-window-up |
| \`Mod+Ctrl+Down\` / \`Mod+Ctrl+J\` | move-window-down |
| \`Mod+Home\` / \`Mod+End\` | focus-column-first / focus-column-last |
| \`Mod+BracketLeft\` / \`Mod+BracketRight\` | consume-or-expel-window-left / right |
| \`Mod+Comma\` | consume-window-into-column |
| \`Mod+Period\` | expel-window-from-column |
| \`Mod+Equal\` / \`Mod+Minus\` | switch-preset-column-width (forward / back) |
| \`Mod+F\` | maximize-column |
| \`Mod+Shift+F\` | fullscreen-window |
| \`Mod+M\` | maximize-window-to-edges |
| \`Mod+C\` | center-column |
| \`Mod+V\` | toggle-window-floating |
| \`Mod+Shift+V\` | switch-focus-between-floating-and-tiling |
| \`Mod+W\` | toggle-column-tabbed-display |

## workspaces

| binding | action |
| --- | --- |
| \`Mod+U\` / \`Mod+Page_Down\` | focus-workspace-down |
| \`Mod+I\` / \`Mod+Page_Up\` | focus-workspace-up |
| \`Mod+Ctrl+U\` / \`Mod+Ctrl+I\` | move-column-to-workspace-down / up |
| \`Mod+Shift+U\` / \`Mod+Shift+I\` | move-workspace-down / up |
| \`Mod+1\` … \`Mod+9\` | focus-workspace 1 … 9 |
| \`Mod+Ctrl+1\` … \`Mod+Ctrl+9\` | move-column-to-workspace 1 … 9 |
| \`Mod+WheelScrollDown\` / \`Up\` | focus-workspace-down / up (150 ms cooldown) |

## the session

| binding | action |
| --- | --- |
| \`Ctrl+Space\` | the launcher (dms spotlight) |
| \`Mod+O\` | toggle-overview |
| \`Super+Alt+L\` | lock the screen |
| \`Mod+Shift+/\` | show-hotkey-overlay |
| \`Print\` / \`Ctrl+Print\` / \`Alt+Print\` | screenshot / of the screen / of the window |
| \`Mod+Escape\` | toggle-keyboard-shortcuts-inhibit |
| \`Mod+Shift+E\` | quit |`,
  },
  '/layout': {
    title: 'layout · niri docs',
    body: `# layout

windows sit in **columns** on a horizontal strip, one strip per workspace. a column holds one window or several stacked
vertically; \`Mod+Comma\` pulls the next column's window into the focused one, and \`Mod+Period\` pushes the focused
window out into a column of its own.

## widths

\`preset-column-widths\` is the list \`Mod+Equal\` cycles through. \`default-column-width\` is what a new window gets;
an empty \`{}\` lets the window choose. widths are proportions of the output minus the gaps, or fixed pixel sizes.

## the view

\`center-focused-column\` decides how the view follows focus: \`"never"\` moves it the least distance that brings the
focused column fully on screen, \`"always"\` centres it, and \`"on-overflow"\` centres it only when it would not fit
beside the previous one.

## floating windows

a floating window sits above the strip and stays where it is put. \`Mod+V\` moves a window between the floating layer
and the strip; dialogs open floating by default.

## tabs

\`Mod+W\` shows a column's windows as tabs: one at a time, at the column's full height, with a tab indicator beside it.`,
  },
};

// ---- the news: news.local (written for the mockup; the footer says so) ----
export const NEWS = [
  {
    slug: 'six-years-of-gtk-4',
    title: 'Six years of GTK 4',
    date: '2 December 2026',
    standfirst: 'GTK 4 arrived in December 2020. A look at how the toolkit, and the apps built on it, changed since.',
    body: `When GTK 4.0 was released in December 2020, the headline changes were under the surface: a scene graph
drawn on the GPU, event controllers in place of widget signals, and new list widgets meant to scale to very large
models. Six years on, those choices are what most developers talk about.

## the libadwaita effect

The biggest visible change came from outside GTK itself. [libadwaita](https://encyclopedia.local/wiki/Libadwaita)
moved GNOME's style and its shared widgets into a library of their own, and GNOME applications converged on one look:
header bars, boxed lists, split views that collapse on a phone-sized window, toasts instead of dialogs.

That convergence was also the source of the loudest argument of the period. Distributions that had themed GTK 3
applications found that libadwaita applications did not support themes, by design. The compromise since has been
recolouring through named colours and, more recently, CSS variables, while projects that want a different look tend
to restyle on top of Adwaita rather than replace it.

## renderers

GTK 4's renderers were rewritten more than once. The newer GL and Vulkan renderers share most of their code, and
fractional scaling on [Wayland](https://encyclopedia.local/wiki/Wayland) now renders at the true scale rather than
rounding up and down.

## what comes next

Work continues on accessibility, on input methods, and on making the toolkit's CSS closer to the web's where that
helps. Developers interviewed for this piece mostly asked for one thing: fewer breaking changes.`,
  },
  {
    slug: 'scrolling-tiling-goes-mainstream',
    title: 'Scrolling tiling goes mainstream',
    date: '27 November 2026',
    standfirst: 'From a GNOME extension to standalone compositors, the paper-strip idea has found a following.',
    body: `For most of the history of the Linux desktop, tiling meant dividing the screen: open a window, and the
others shrink to make room. [Scrollable tiling](https://encyclopedia.local/wiki/Scrollable_tiling) turns that
around. Windows keep their width, and the screen becomes a view onto a strip that extends beyond it.

The idea is not new. PaperWM brought it to GNOME Shell in 2017. What changed was [niri](https://encyclopedia.local/wiki/Niri),
a compositor built around it from the start, and the shells that grew up with it: bars and control centres written
for a desktop where the windows you are not looking at are off to one side rather than underneath.

## laptops

Users we spoke to said the model suits laptops. A 13- or 14-inch screen fits two columns comfortably; a third waits
to the right, a keystroke away, without squeezing the first two. On a wide monitor the same configuration shows four.

## the overview

Out of sight can mean out of mind. Compositors in this style lean on an overview: zoom out, see every workspace, pick
a window. Touchpad gestures help too, with three fingers to move the view and four to zoom out.`,
  },
  {
    slug: 'the-notch-four-years-on',
    title: 'The notch, four years on',
    date: '19 November 2026',
    standfirst: 'Apple put the camera in a cut-out in 2021. Desktop designers are still deciding what to do with the space around it.',
    body: `When the 14- and 16-inch [MacBook Pro](https://encyclopedia.local/wiki/MacBook_Pro) appeared with a notch
at the top of the display, the reaction was mixed. macOS answered by putting the menu bar either side of it: the
strip the notch sits in is the menu bar, and windows begin below.

Linux on those machines took a cautious route. [Asahi Linux](https://encyclopedia.local/wiki/Asahi_Linux) runs the panel
below the notch by default, leaving a black band that looks like a thick bezel, with an option to use the full panel.

## designing around it

Some designers now treat the notch as a feature. A bar sized to the strip leaves nothing hidden behind the camera;
indicators can grow out of the notch's sides; full-screen applications can leave the strip black so that the notch
disappears into it. Others argue the space is better left alone.

What is clear is that the strip is the screen's most valuable real estate: always visible, never covered by windows,
and right where the eye goes first.`,
  },
];

// ---- a long docs page: docs.local/gtk-css ----
export const GTK_CSS_GUIDE = {
  title: 'gtk css: a field guide',
  body: `# gtk css: a field guide

how gtk 4 and libadwaita applications are styled, what css they understand, and how to change their look without
breaking them. a long page, meant to be read top to bottom or searched.

- [the model](#the-model)
- [nodes and classes](#nodes-and-classes)
- [properties](#properties)
- [colours](#colours)
- [libadwaita's style classes](#libadwaita-s-style-classes)
- [the user stylesheet](#the-user-stylesheet)
- [the inspector](#the-inspector)
- [states](#states)
- [transitions and animations](#transitions-and-animations)
- [restyling additively](#restyling-additively)
- [what doesn't work](#what-doesn-t-work)

## the model

every widget is a tree of css *nodes*. a button is a \`button\` node with a \`label\` node inside, or an \`image\`, or a
\`box\` holding both. the stylesheet matches nodes the way web css matches elements: by node name, by style class, by
state, and by position in the tree.

gtk applies the theme's stylesheet (adwaita, from libadwaita), then the application's own css, then the user's
stylesheet. later sheets win at equal specificity, so the user's sheet can override almost anything, with the usual
cost: an application designed for adwaita may look wrong when its assumptions change.

## nodes and classes

node names are documented for each widget under "css nodes". some common ones:

| widget | node | notes |
| --- | --- | --- |
| a window | \`window\` | with \`.background\` on normal windows |
| a header bar | \`headerbar\` | holds \`windowhandle\`, the title and the buttons |
| a button | \`button\` | classes such as \`.flat\`, \`.suggested-action\`, \`.destructive-action\`, \`.pill\`, \`.circular\` |
| a text entry | \`entry\` | \`text\` inside, with \`selection\` and \`placeholder\` |
| a switch | \`switch\` | \`slider\` inside, the thumb |
| a scale (slider) | \`scale\` | \`trough\`, \`highlight\` and \`slider\` inside |
| a list | \`list\` / \`listview\` | \`row\` inside; \`.boxed-list\` for adwaita's rounded groups |
| a popover | \`popover\` | \`contents\` and \`arrow\` inside |
| a label | \`label\` | \`.title-1\` … \`.title-4\`, \`.heading\`, \`.caption\`, \`.dim-label\` |

\`GTK_DEBUG=interactive\` opens the inspector, whose css node tab shows the tree for whatever widget is picked. it is
the fastest way to find what to match.

## properties

gtk understands a subset of web css. what it does support behaves as on the web:

- **colour and background**: \`color\`, \`background-color\`, \`background-image\` (gradients and images), \`opacity\`
- **boxes**: \`margin\`, \`padding\`, \`border\` (width, style, colour), \`border-radius\`, \`outline\`, \`min-width\`, \`min-height\`
- **shadows**: \`box-shadow\` (inset too), \`text-shadow\`, \`-gtk-icon-shadow\`
- **text**: \`font-family\`, \`font-size\`, \`font-weight\`, \`font-style\`, \`letter-spacing\`, \`text-decoration\`, \`font-feature-settings\`
- **icons**: \`-gtk-icon-size\`, \`-gtk-icon-style\`, \`-gtk-icon-transform\`, \`-gtk-icon-filter\`
- **motion**: \`transition\`, \`animation\` with \`@keyframes\`
- **filters**: \`filter\` with the usual functions

sizes are in px, pt, em and percentages where they make sense. \`calc()\` is supported.

## colours

colours can be named with \`@define-color\` and used as \`@name\`. libadwaita defines its palette this way and, since
1.6, also as css variables: \`var(--window-bg-color)\`, \`var(--accent-bg-color)\` and so on. helpers mix colours:
\`alpha(@name, 0.5)\`, \`mix(@a, @b, 0.3)\`, \`shade(@name, 1.2)\`.

the important pairs come in background and foreground: window, view, headerbar, sidebar, card, dialog, popover, and
the accent. redefining a pair recolours every widget that uses it, which is why recolouring is the supported way to
change adwaita's look.

## libadwaita's style classes

beyond node names, libadwaita's widgets carry classes that describe their role:

- \`.card\` a raised, rounded surface
- \`.boxed-list\` and \`.boxed-list-separate\` rounded groups of rows
- \`.navigation-sidebar\` the list on the left of a split view
- \`.toolbar\` a row of buttons
- \`.osd\` dark, translucent surfaces over content (video controls)
- \`.numeric\` tabular figures
- \`.monospace\` the monospace font
- \`.accent\`, \`.success\`, \`.warning\`, \`.error\` coloured text

## the user stylesheet

gtk 4 reads \`~/.config/gtk-4.0/gtk.css\` (and gtk 3 \`~/.config/gtk-3.0/gtk.css\`) at start. changes need the
application restarted. a sheet that makes header bars and sidebars translucent, so a compositor's blur shows through:

\`\`\`
window, window.background {
    background-color: alpha(@window_bg_color, 0.2);
}
headerbar {
    background-color: alpha(@headerbar_bg_color, 0.2);
    background-image: none;
}
.navigation-sidebar {
    background-color: transparent;
}
\`\`\`

translucency needs the compositor to blur what is behind the window, or text over a busy wallpaper becomes hard to
read. keeping content areas (views, text, lists) opaque and only the chrome translucent is the safer default.

## the inspector

start an application with \`GTK_DEBUG=interactive\`, or enable the inspector and press ctrl+shift+d. the css tab takes
live css, applied as typed, which makes it the place to try a change before writing it into a stylesheet.

## states

states are pseudo-classes: \`:hover\`, \`:active\`, \`:checked\`, \`:selected\`, \`:focus\`, \`:focus-visible\`, \`:disabled\`,
\`:backdrop\` (the window is not focused), and \`:drop(active)\` for drag targets.

\`:backdrop\` deserves attention: adwaita dims a window's header bar and some text when the window loses focus. a
compositor that already shows focus with a ring may want that dimming gone.

## transitions and animations

\`transition\` animates property changes as on the web. adwaita's own transitions are short (about 200 ms) and use
ease-out curves. libadwaita's widgets also run spring animations in code (swipes, the navigation view's slide), which
css cannot reach.

## restyling additively

the durable way to give gtk applications a different look is to keep adwaita underneath and add to it:

1. **recolour first**: change the named colours and variables. it reaches every widget and survives updates.
2. **then override specific nodes**, each with a reason, in a file of their own. one rule, one decision.
3. **never remove** what adwaita draws for state (focus, selection, disabled): replace it with an equivalent.
4. **test against real applications**: files, settings, text editor and a widget gallery cover most widgets.

every override should be traceable to the decision it implements, so it can be dropped when the decision changes.

## what doesn't work

- web layout: no \`display\`, no flexbox or grid, no \`position\`. layout belongs to the widgets.
- \`width\` and \`height\` as on the web: use \`min-width\` and \`min-height\`.
- selectors on attributes: \`[foo]\` is not supported.
- \`!important\` is not honoured.
- \`backdrop-filter\`: blur behind a window comes from the compositor, not the toolkit.`,
};
