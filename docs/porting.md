# porting: what carries from a web mockup to agartha

agartha's stack is niri (the agartha fork, `~/Projects/niri` on the desktop) and the dux shell fork in quickshell/qml
(`DankMaterialShell`, branch `agartha-2.0`). a mockup is only useful if what it shows can be built there. this is the
map, checked against both codebases on 2026-12-03.

| in the mockup | in agartha | carries? |
| --- | --- | --- |
| `src/lib/spring.js` | the shell's `Common/RectSpringMotion.qml` (and `SpringMotion.qml`), driven by `FrameAnimation` | exactly: same integrator, same stiffness/damping/mass. type the tuned numbers into the shell's settings |
| a spring's stiffness for a window | niri's `spring damping-ratio=1.0 stiffness=… epsilon=…` (`config/niri/motion.kdl`) | the stiffness does. see the gap below |
| a fixed-duration css transition | dms's `Theme` durations and bezier curves (`animationDuration` 238, `cubic-bezier(0.3, 0.55, 0.05, 1)`) | yes, but the spec wants springs; use one only where the shell still has a duration |
| glsl in webgl2 (`#version 300 es`) | qt `ShaderEffect`: `#version 450` glsl compiled to `.qsb` with `qsb` (`quickshell/Shaders/frag/` → `Shaders/qsb/`); niri's `custom-shader` for window open/close/resize | yes, by hand but close: uniforms move into qt's `std140` block (`qt_Matrix`, `qt_Opacity` first), `texture()` stays, `gl_FragColor`/outs get qt's layout qualifiers. niri's are fragments with its own `niri_*` inputs |
| wgsl / webgpu compute | nothing | no. fine for a flourish that stays in the mockup; never for something meant to ship |
| css `backdrop-filter: blur()` | niri's blur (`config/niri/blur.kdl`: passes 3, offset 2, saturation 1.3, brightness 0.7, contrast 0.8, noise 0.015), the wallpaper blurred once and shared ("xray"), true blur only over other windows | partly. the shell can blur only pixels it owns (qt's `MultiEffect`); what's behind it, other windows included, is blurred by niri as a background effect on the shell's layer surface. so a blur must sit on a whole surface the shell owns, not on an arbitrary element |
| the shell's lens (`src/lib/shell-lens.js`: the rim bent while a surface is summoned, glsl over the blur) | a niri shader on the shell's layer surface, beside its blur: the outline as a distance field, the wallpaper sampled through the rim | partly. niri has no shader hook for a layer surface's background today; the blur is its own pass. the math is plain glsl es 3.0 and ports as is; where it runs is the question |
| css masks and gradients over a blur ("black fading to blur") | a qml rectangle/gradient over niri's blur, or a shader | yes, but the notch round found "two blacks" (the island's rectangle and the frame shader) that only happen to meet: design it as one surface |
| an element that grows freely | a layer-shell surface. resizing a wayland surface every frame is costly, so shells usually animate content inside a surface already sized for the largest state and change its input region instead (not re-checked for every dms surface: read the one in question) | yes, if the mockup imagines the same |
| moving or opening windows | niri owns layout; the shell can't place windows | only as niri config or a niri patch |
| fonts and text rendering | qt's text stack at the desktop's scale (1.5 on the framework, 2 on the mac); agartha's text lab settled weights on it | **no.** browsers render text differently. judge layout and size here; judge weight, spacing and crispness in agartha's qt labs (they run on macos too: `experiments/typography-lab/run-mac.sh`) |
| agartha's symbols | its own fonts from `glyphs/` | use stand-ins here; never copy sf symbols or other references (agartha rule 8) |

## the spring gap (2026-12-03)

the spec says stiffness 1500 is "settled in 238ms". that is niri's spring, solved in closed form: within 0.1% of its
target at 238ms. the shell steps its springs with semi-implicit euler, which lags: at 120 fps it is within 0.1% at about
275ms. `spring.js` copies the shell, so it lags the same way, and `test/spring.test.mjs` pins both numbers. so a
mockup's surface moves like the shell's island, slightly slower than niri's windows. worth raising with the owner if a
concept puts a window and a shell surface side by side.

## the vm's limits

the try agartha vm has opengl es 3.0 through virgl and no vulkan. judge a shader's look in the mockup, its cost on
real hardware (the framework now, bare-metal apple silicon later).
