# full screen behind the notch, with every key

open question for the mac session (the owner, 2026-12-03: "i presume there is no easy way for a web view to catch all
system keys and render behind the notch like this VM does but that is for the agent on the mac to figure out").

## why it matters

a browser in full screen on the 16-inch is put below the housing: macos keeps the strip beside the notch for the menu
bar and paints it black. so the island, the ears and the menu bar around the notch can't be judged where they'll
live, and command, command-tab, command-space and the like go to macos instead of the mockup.

## what's known

the try agartha app already does both, for qemu's window
([cillianpower/try-agartha](https://github.com/cillianpower/try-agartha), private):

- **the strip:** `docs/camera-notch.md` and `macos/patches/qemu-cocoa-notch.patch`. appkit asks its full-screen
  controller whether to reserve the strip for the menu bar; the patch makes the answer no on a screen with a housing,
  through one private method, `-[_NSFullScreenContentController reservesSpaceForMenuBarInFullScreen]`, looked up at
  start and checked against its signature. a frame the app sets itself only lasts until the next space switch. while
  it covers the strip and has the keyboard, the window sits at `NSStatusWindowLevel`, just above the black strip, and
  steps back down for alerts, menus and other apps.
- **the keys:** `docs/mac-keyboard.md` and `macos/patches/qemu-cocoa-host-keys.patch`, `qemu-cocoa-full-grab-reenable.patch`.
  an hid-level `CGEventTap` (needs the accessibility permission) takes every key while the window is key, including
  command-tab; a release shortcut (control-option-g) gives macos the keyboard back; macos disables a tap on timeout or
  user input, and the owner of the tap must re-enable it. volume and brightness always stay with macos.

## built: host/mac (2026-12-03)

the owner, 2026-12-03: "that was good! surprising." and then: "no point in drawing behind the notch only to have the web
thing in a frame. we should only do that for fullscreen mac mode and system testing with most testing simply done in a
browser window."

so there are two modes, and they don't mix:

- **browser (the default):** the stage, framed, with the notch drawn as a housing. every concept's day-to-day testing.
  `?host=1` on a url gives the full-bleed look in a browser, for checking a screenshot, but it is not the host.
- **host (`host/mac`, fullscreen mac mode):** `Agartha Host.app` is a borderless window the size of the notched screen,
  at `NSScreenSaverWindowLevel` (1000) when armed (it was status bar, 25, above the menu bar's 24, until omniwm's
  workspace bar, at popup level 101, drew over it: 2026-12-10), hosting a `WKWebView` on the dev server. the
  page sees `window.agarthaHost` (set at document start) and draws full-bleed with no frame, label, housing or review
  panel (`src/lib/host.js`, `src/lib/stage.js` `mountFullBleed`). keys and gestures macos would act on are taken by a
  HID `CGEventTap` and forwarded as `agartha-host` events; `host.js` re-dispatches keys as `keydown`/`keyup`, so a
  concept's key handling works in both modes.
- arming: `--armed` at launch, or hold control, option, command and shift for two seconds (the same chord disarms;
  fn counts as command, for the owner's swapped keys), or `pkill -USR1 -f MacOS/agartha-host` from a terminal.
  armed: `presentationOptions` hide the dock and menu bar and turn off process switching and force quit.
  not blocked: ctrl-cmd-q (lock) and volume/brightness, which the tap doesn't see.

build and run:

```sh
sh host/mac/build.sh                                   # → host/mac/build/Agartha Host.app (ad-hoc signed)
host/mac/build/"Agartha Host.app"/Contents/MacOS/agartha-host --armed    # from a terminal, logs on stderr
```

tested on 2026-12-03 from a terminal (`--trace` logs each forwarded event; off by default):

- **arm and disarm by the chord:** works. the four modifiers held for 2.5s toggled the host both ways.
- **keys reach the page:** works. with the host armed, a key posted to the HID tap (`host/mac/test-input/key.swift`)
  arrived as a `keyDown`/`keyUp` with its characters, and the notch page opened its panel state (`4`). the page
  reacted, so the forwarding path is end to end.
- **the strip and menu bar:** the armed window covers the notch strip and the menu bar area in the screenshot, with no
  macos menu bar items visible. the page's own mock bar is what shows there.
- **log noise:** appkit logged "unrecognized type is 30" for every gesture event it couldn't convert. fixed: only
  key, modifier, scroll and swipe events are converted now.

not yet checked:

- **gestures:** pinch (magnify) is not forwarded yet (its value comes from appkit, which can't convert those events).
  two-finger scroll and swipes are forwarded.
- **a fresh launch from finder** of `Agartha Host.app` with its own permissions; the tests ran the binary from a
  terminal, which may own the permissions.
- **key text:** `osascript` keystrokes bypass the hid tap, so they don't test the tap; use `host/mac/test-input/`.

the input permissions are tied to the signature, so each rebuild may ask again.

## the earlier plan (for reference)

a small swift app (or a fork of try agartha's launcher) holding a `WKWebView` that loads the dev server, using the
same two pieces: the full-screen hook for the strip and an event tap that forwards keys into the page (for example
through `evaluateJavaScript` or a `WKScriptMessageHandler` bridge, as synthetic `KeyboardEvent`s with the mac's
modifiers mapped the way the vm maps them: command as super). safari's webkit has webgpu on current macos, so the
webview keeps it. electron or tauri could do the same, but would need the same private hook for the strip.

before building it: a plain chrome or safari window in full screen, with the menu bar set to auto-hide, is enough for
everything except the strip and system keys. build the wrapper when a concept needs them.

the owner's keyboard: globe and command are swapped in macos, and in the vm both command keys never arrived (agartha
vm notes, 2026-12-01). check which physical key the tap actually sees before mapping it.
