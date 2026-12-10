# handover

where agartha concept stands. every round, newest first, is in [docs/history.md](docs/history.md); the decisions are
in agartha's `spec/`.

## 2026-12-10: the spec is written; porting waits; a public proof of concept

the owner: "light mode however looks good and i am ready to have you begin writing the spec so we can begin on work in
the actual agartha desktop environment." so the day's verdicts are in agartha's spec, quoting the owner (agartha,
branch `mac-mode`, commit "spec: the concept's verdicts of 2026-12-10", local, not pushed):

- `spec/visual.md`: the dome glass, bending what is beneath it; blur turning to glass under the pointer, the whole
  frame at once; every blurred material glass while focused, a window's the bend alone; light mode from the
  wallpaper, liked, with its stand-ins listed as what is left to make. open: the clock's page.
- `spec/shell.md`: the shell is a frame and the bar the part that shows, one line along its inner edge (its open
  "frame" item closed); the bottom corners tried and cut. open: the lock screen.
- `spec/mac-mode.md`: every corner the notch's 10; the black fading every way; the notch growing down only for
  moments, the padlock in the ear; now playing as a live activity; the bar kept, white, over a fullscreen app. open:
  drawn corners on screens without rounded glass.
- `spec/motion.md`: levels move on the spring.

agartha's `HANDOVER.md` has a proposed order for porting, the owner's to change: light mode, then the frame's edge and
corners, then the notch (the shell's `mac-notch-island` branch), then glass last ("glass not until the very end due to
cache issues", 2026-10-19). **porting waits:** "dont work on porting just yet due to us not having a monitor. just
work on cleaning repo to publish as a poc, and writing a spec file for the agartha repo." the spec file is agartha's
`spec/desktop.md`, the whole desktop as this repo defines it.

**the public proof of concept.** a fresh public repo from one commit, this repo's history staying private (the owner
chose it, and agartha's five wallpapers only). `tools/export-public.sh <dir>` makes the copy from HEAD, without the
dotfiles wallpapers, `.claude/` and the internal round log. "draft readme with me first before making public": the
readme is drafted with the owner, and nothing is created on github until they say.

the same day the repo was cleaned up: the glass switch went (the dome was liked; rim, bevel and liquid are in git's
history), the parked edge tabs went (hold-to-reveal stays as key hints), and this file became the state of play, its
log moved to docs/history.md.

## the desktop, as it is

the shell is a frame whose bar is the part that shows, in the dome glass: frosted at rest with one line along its
inner edge, glass when summoned or under the pointer, bending the windows and the wallpaper beneath. the focused window
is glass too. the notch grows for moments (levels on the spring, now playing as a live activity, the padlock) and its
black fades every way. the clock opens a month over the notifications. the lock screen is the xmb's clock and column
over the wallpaper as a braille dither. light mode follows the wallpaper; six light test wallpapers from the dotfiles
are in `concepts/desktop/walls/` (`tools/test-wallpapers.py`), apart from agartha's five. on the mac's own page it is
live (the bridge: a real shell, the home folder, real web, the mac's state); everywhere else it runs on the mocks.

## open

- **to judge in use:** the lock screen and the clock's page (both asked for, not judged); whether the notch's flare
  of 4 reads at rest on the mac.
- **the light-mode stand-ins** (labelled where they are): palettes taken from matugen's dark scheme to light tones,
  the light blur's tone, the material at 50%, libadwaita's light colours from memory, the terminal's light colours.
  matugen on the mac would replace the first.
- **screens without rounded glass:** the drawn 20 corners at the top, a proposal.
- **the mac host is not to be armed** until its way out has been tried with the owner's own keys (the owner's mac
  swaps command and globe; escape held now only disarms; `pkill -TERM -f MacOS/agartha-host` and
  `sh host/mac/gestures.sh on` get out). docs/mac-window.md.
- **settled, for the record:** the shell's live blur (windows showing through it) is what agartha's spec already has,
  real blur for the shell (shell.md, 2026-10-18 and 2026-10-19), so it needs no confirmation; the scheme following the
  wallpaper is the spec's direction ("matugen picks light or dark from the wallpaper's brightness").
- **from before 2026-12-09, still unanswered:** gap 8 against radius 10, which isn't concentric with the glass's 20
  (`docs/sizes.md`); the pointer's plate in gtk apps; libagartha's open switches (`context-actions`, `aqua-lists`,
  `sliding-selection`, `small-glass`, `light-type`, `inter-variable`).
- **the direction's later rounds** (spec/visual.md, "direction, being tried"): the unit from the type; ios 7's
  styling; fewer things at rest; the xmb's sounds as stand-ins; then scaling (framework 13, the 16-inch, 4k at 1.5)
  and shaders (niri's open, close and resize in glsl, glass in motion, the shell's morphs).

## picking up

`npm run dev`, open http://localhost:5173 (on the mac this is the live desktop: the bridge's line in vite's output
says so). `mod+n` drops a note on the moment; the review panel (bottom right, `h` hides it) takes notes for the round
and "send feedback to claude" writes `concepts/desktop/submitted.json`. between rounds read `submitted.json`,
`round/notes.md` and `round/usage.jsonl`.

- **states**, for captures: `?state=` cc, dash, notifications, launcher, overview, fullscreen, fullscreen-hold, hold, volume, brightness, media, media-compact, lock, lock-media, system, dock, close, swipe. `?do=<action>&t=<s>` steps one action's springs
  to a frame. `?slow=1` a fifth of the speed.
- **the rest**: `?apps=` and `?apps2=` (the first windows on workspaces 1 and 2), `?file=`, `?ws=`, `?wall=` (agartha's five, or the light test ones), `?scheme=light|dark`,
  `?screen=macbook-pro-16|monitor-4k|framework-13`, `?dock=1`, `?media=1`, `?true` (true size), `?mock` (the mock home
  and shell), `?fresh` (the same, new), `?real` (the bridge, in a capture).
- **the controls column** holds the keys as buttons, the note button, and what isn't a comparison: the dock, the screen,
  the wallpaper, slow motion. it says whether the page is live or on the mocks.

## left to port, from the explorations

found worth keeping in a sketch and not yet in the desktop. each names where it lives in the tag.

- **pills sized from the window's text**: "i think it should match characters in the relevant window"; 1.54 × the text,
  padding 0.62 of the height (intermediate 1, round 4). the bar's items keep 5 px corners now, though "aqua style
  small pills are ok".
- **the files header's blurred band**: "we need blurred segment at the titlebar section" (intermediate 1, round 3).
- **tabs in title bars**, the 22 segmented lens in a 28 bar (intermediate 1, round 3).
- **denser menus**, rows of 19, and notification icons at cap height (intermediate 1, round 3).
- **glass while a selection moves**: a selection is a lens while it slides, then flat (`concepts/small-glass`, round 2,
  "+ glass in motion"); libagartha's small-glass hides the sliding plate instead.
- **the xmb's sounds**: small system sounds on moving through the control centre, "its item and sounds" kept on the
  mega canvas (`concepts/blend`).
- **braille as decoration**: "this sort of decoration is what i want to use this for", as a live cover and an empty
  state (`taste/intermediate-1`). btop's braille graphs are already in the terminal.
