# agartha concept — notes for agents

a web model of [agartha](https://github.com/cillianpower/agartha)'s desktop (fedora, niri, and the dux shell fork), built to
iterate on the macbook in a browser instead of through nested niri sessions in a vm. the owner, 2026-12-03: "i am
probably best off doing a series of refinable web-based UI mockups that I review iteratively on this VM's host macbook
and then "port" these design decisions to agartha's fedora base for realworld testing/dogfooding." the two reasons, in
their words: "we can more flexibly test scaling, sizes, and proportions, allowing for simulated multi monitor testing
as well as mobile testing, along with lots of animations powered by webgpu tech", and "LLMs are trained most and have
the best tooling for web based dev rather than qml or vulkan UI dev".

this repo runs **on the mac** (2026-12-03: "on the mac … it may in future move to my dedicated desktop but for now it
should run on the mac"). `HANDOVER.md` says where the work stands; this file says how to work.

## rules

0. **one artefact: the desktop.** `concepts/desktop/` is agartha's desktop, modelled whole (the owner, 2026-12-09:
   "we just want to model our DE"). a round changes the desktop. when an idea needs a page of its own to judge, sketch
   it in `concepts/<name>/`, then merge what was liked into the desktop and delete the sketch in the same round, with
   anything unported listed in `HANDOVER.md`. a comparison switch on the desktop goes when its question is answered.
   the explorations before 2026-12-09 (taste canvases, blend, small glass, intermediate 1 and the rest) are in the
   `explorations-2026-12-09` tag, and their verdicts in agartha's spec.
1. **agartha decides, this repo explores.** agartha's `spec/` holds the decisions, in the owner's words, dated. a
   verdict reached here is written into agartha's spec (agartha's own rules: lowercase prose, plain sentences, the
   owner quoted), then ported. nothing here is a decision until it is there.
2. **start from agartha's real numbers.** `tokens/` is generated from an agartha checkout by `npm run tokens`
   (`tools/sync-tokens.mjs`); never edit it by hand, and never re-guess a value it has (the notch, the corners, the
   springs, the blur). the 16-inch's geometry was measured to the pixel.
3. **only mock what can be ported.** read [docs/porting.md](docs/porting.md) before anything that moves, blurs or
   shades. in short: motion goes through `src/lib/spring.js` (a step-for-step copy of the shell's spring); shaders are
   GLSL in webgl2, not wgsl; blur stands in for niri's compositor blur and is labelled as such; type decisions stay in
   agartha's qt labs. a concept may break a rule on purpose, but says so on the page.
4. **the design rules still hold.** from agartha's spec: critically damped springs, no overshoot, nothing snaps
   (`spec/motion.md`); "all information conveys something. if the notch grows it is for a reason", no embellishment
   (`spec/shell.md`, `spec/mac-mode.md`); hover reveals button bounds (agartha AGENTS.md rule 13). the owner may relax
   one for a concept; ask before assuming.
5. **the review loop is the labs' loop.** the desktop carries a review panel (`src/lib/review.js`): variants tagged
   out → liked → neutral (`verdicts.json`), notes (`notes.json`), and "send feedback to claude" (`submitted.json`,
   git-ignored). watch `concepts/desktop/submitted.json` between rounds so the next round starts without a message.
   since 2026-12-09 the owner lives in the desktop: `mod+n` drops a note pinned to the moment, and a usage log is kept
   beside it (`concepts/desktop/round/`: `notes.md`, `shots/`, `usage.jsonl`, git-ignored). read both before a round.
6. **look before handing over.** open the page, screenshot it, and look at the png. the desktop takes `?state=` style
   url parameters (`HANDOVER.md` lists them) so each state can be captured without key presses. a build that passes is not a page that works.
7. **voice.** agartha's: lowercase prose, plain sentences, dated findings, the owner's words quoted.
8. **the bridge types into the mac.** `bridge/` gives the mac's own page a real pty, the home folder, the mac's state
   and real web. it stays on 127.0.0.1, behind a token only the dev server's loopback page is given; its guards are in
   `bridge/guard.mjs` and pinned by `test/bridge.test.mjs`. never widen one (a listen address, an origin, the write
   scope, the proxy's private-address check) without the owner asking. captures run on the mocks; `?real` asks for
   the bridge, and then a screenshot holds the owner's own files and screen: keep it out of the repo.
9. **the host never traps.** the full-screen mac host (`host/mac`) takes the keys and hides macos while armed. don't
   arm it, or simulate arming it, on the owner's screen without asking; its way out has to be tried with the owner's
   own keys first. if it traps: `pkill -TERM -f MacOS/agartha-host`, then `sh host/mac/gestures.sh on`.
10. **commit identity.** commit as the owner, with their configured git identity, as in agartha, and no ai
   co-author trailers. this repo is private; the public proof of concept is a copy made by `tools/export-public.sh`,
   published only when the owner says.

## the kit

| what | how |
| --- | --- |
| run | `npm install`, then `npm run dev` → http://localhost:5173. `server.host` is on, so a phone on the same wi-fi can open the network url vite prints |
| tests | `npm test` (node's own runner: the spring, niri's model and motion, the shell's outline, the terminal's shell, the vfs, the web, libagartha, the bridge's guards) |
| the bridge | starts with `npm run dev` (vite prints its line); `AGARTHA_BRIDGE=0 npm run dev` without it. `src/lib/bridge.js` is the page's end, `src/lib/bridge-vfs.js` the real home folder behind the vfs's interface |
| tokens | `AGARTHA_REPO=<agartha checkout> npm run tokens`; defaults to `../agartha` or `../agartha/agartha` |
| test wallpapers | `python3 tools/test-wallpapers.py`: light wallpapers from the owner's dotfiles into `concepts/desktop/walls/`, with stand-in palettes. not agartha's; never put them in `tokens/` |
| a sketch | `concepts/<name>/index.html` + `main.js`; vite picks it up (restart the dev server). merge it into the desktop and delete it within the round |
| screens | `src/lib/stage.js`: `mount(el, ['macbook-pro-16', 'monitor-4k', 'phone'], { trueSize })`. screens are drawn at their logical size; on the 16-inch at its default resolution one css px is one logical px, so "true size" in full screen is 1:1 |
| springs | `src/lib/spring.js`: `new Spring({ value, ...tokens.motion.island })`, `retarget`, `drive([springs], onFrame, { timeScale })` |
| review | `src/lib/review.js`: `reviewPanel({ concept, variants, onSelect, extra })`; `variants: []` for notes only |
| screenshot | `node tools/cdp-frames.mjs "<url>?state=…" <outprefix> <ms,ms,…> [js] [js-at-ms]`: real-time frames from playwright's chrome for testing (there is no google chrome on this mac), with the page's errors printed. `PRINT=<expr>` prints a value from the page. captures run on the mocks; add `?real` for the bridge |

## where things are

- `concepts/desktop/` the desktop: `main.js` (the screen, niri, the bar, the notch, the panels, the keys), `shell/` (the
  control centre and dash, the launcher, the modes, aqua.css), `apps/` (terminal, browser, files, editor, settings,
  viewer, widgets), `walls/` (the wallpapers you can pick: agartha's and the light test ones), `home.js` (the vfs's
  seed)
- `src/lib/` the pieces under it: `stage.js` (screens), `spring.js`, `niri.js` (the layout model), `shell-shape.js`
  and `shell-lens.js` (the shell's outline and its glass), `gtk/` (adwaita.css and libagartha), `pointer/`,
  `shell/` (the mock terminal's shell), `web/`, `vfs.js`, `host.js`, `review.js`, `usage.js`, `bridge.js`, `bridge-vfs.js`
- `bridge/` the local bridge: `server.mjs` (the socket, the pty), `files.mjs`, `sys.mjs` (the mac's state), `web.mjs`
  (the proxy), `guard.mjs`
- `tokens/` agartha's numbers, generated · `test/` · `host/mac` the full-screen mac host
- `tools/` the token and palette syncs, `cdp-frames.mjs`, `check-niri-gestures.py`, `vm/` (gtk css trials in the try
  agartha vm)
- `docs/porting.md` web → qml/niri · `docs/mac-window.md` full screen behind the notch · `docs/sizes.md` agartha's
  sizes · `docs/history.md` every round before 2026-12-09
- `HANDOVER.md` the state of play
