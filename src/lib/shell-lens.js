// the shell's lens: shell surfaces are glass while they are summoned and flat blur while idle. the owner, 2026-12-08:
// "shell surfaces should be glassy when summoned, but flat blur when idle. there should be a smooth animation between
// these two." (spec/visual.md). the blur stays where it was (.shell-glass, the xray of the wallpaper, niri's blur); this
// draws over it, inside the shell's outline, only the rim of a surface that is moving: the sharp wallpaper bent inward
// at its edge, a little colour split, a rim lit from the top left. 2026-12-10, the owner: "make the glass more
// consistently highlighted particularly on the lock screen. blur should turn into 3d glass/aqua/whatever when hovered
// over, particularly the shell": a surface that is out keeps a hairline of the same light at rest, a surface under the
// pointer is glass, and the pointer is a second light on it. how glassy each part is comes in from the desktop,
// one amount per surface, each on the surface spring.
//
// the outline is the shell's own path (src/lib/shell-shape.js), not a union of rounded rects as in taste/intermediate-1:
// it is drawn into a mask, blurred, and the blur's slope is the distance to the edge and its direction the normal. the
// screen's sides count as inside: the shell is a frame whose sides lie past the screen's (the owner, 2026-12-10: "the top
// bar should be treated as the visible part of a frame rather than a wide short window"), so its only edge is the inner
// one, and a surface flares into the screen's side without a rim there. (for a few hours that day the screen's sides
// were edges, and the bar read as a wide short window.)
//
// port: a niri shader, as the shell's blur is. niri's xray blur shows only the wallpaper under the shell, so bending the
// wallpaper (not the windows) is what niri could draw. webgl2 and glsl es 3.0 (docs/porting.md).
//
//   const lens = shellLens(screenEl, { W, H, before: glassEl.nextSibling })
//   lens.setGround(canvas)                     what is under the glass, at the screen's size: the sharp wallpaper,
//                                              toned as niri's blur is, with the windows on it (updateGround as they move)
//   lens.paint({ path, parts: [{ x, y, w, h, amount, present }], fade, tint: [r, g, b, a], pointer: { x, y } })
//   lens.canvas                                clip it as the shell is clipped

const VS = `#version 300 es
in vec2 a; out vec2 p; uniform vec2 S;
void main() { p = (a * .5 + .5) * S; p.y = S.y - p.y; gl_Position = vec4(a, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 p; out vec4 o;
uniform sampler2D ground, mask, gmask, body;
uniform vec2 S;      // the screen, logical px
uniform float M;     // the mask's margin, logical px
uniform float lens, chroma, hair, shade, dome, W2, white, even;
uniform vec4 tint;
uniform vec2 L;      // where the light comes from
uniform vec3 P;      // the pointer (logical px) and whether it is on the screen
float m(vec2 q) { return texture(mask, (q + M) / (S + 2. * M)).r; }
float b(vec2 q) { return texture(body, (q + M) / (S + 2. * M)).r; }
void main() {
  float c = m(p);
  if (c < .5) discard;                     // outside the shell (the clip does this too)
  float e = 1. - smoothstep(.5, .97, c);   // 1 at the edge, 0 a band's width in
  vec2 gm = texture(gmask, (p + M) / (S + 2. * M)).rg;
  float q = gm.r;                          // how glassy: summoned, or under the pointer
  float pr = gm.g;                         // how far out: every surface that is out keeps its lit edge
  if (q < .002 && pr < .002) discard;
  float w = e * q;
  vec2 g = vec2(m(p + vec2(1.5, 0.)) - m(p - vec2(1.5, 0.)), m(p + vec2(0., 1.5)) - m(p - vec2(0., 1.5)));
  vec2 n = length(g) > 1e-5 ? -normalize(g) : vec2(0.);   // outward
  // the rim pulls the ground from outside, as a lens's edge does. the dome takes the liquid glass reference's profile
  // instead (taste/intermediate-1's AGL, which the owner liked: "love this depth effect"): from inside, falling off as
  // (1 − depth)^2.2 across a narrow band, a little more under the pointer
  vec2 tp0 = P.xy - p;
  float near0 = P.z * exp(-dot(tp0, tp0) / (2. * 160. * 160.));
  // the pointer's share is very slight (the owner: "make the mouse following distortion much more light, very very subtle")
  vec2 off = dome > 0. ? -n * lens * pow(e, 2.2) * (1. + .06 * near0) : n * lens * e * e;
  vec2 uv = p / S;
  vec3 col = vec3(texture(ground, uv + (off * (1. + chroma)) / S).r,
                  texture(ground, uv + off / S).g,
                  texture(ground, uv + (off * (1. - chroma)) / S).b);
  col = mix(col, tint.rgb, tint.a);
  // even: the same light on every side (the dome, since "make this more consistent": its bottoms were lit and its tops
  // in shade, so two windows stacked showed two different edges where they met)
  float lit = even > .5 ? .5 : clamp(dot(n, -normalize(L)) * .5 + .5, 0., 1.);
  // the pointer is a second light: the rim nearest it, and the glass under it, catch it
  vec2 tp = P.xy - p;
  float spot = P.z * exp(-dot(tp, tp) / (2. * 160. * 160.));
  float face = spot * clamp(dot(n, normalize(tp + 1e-4)) * .5 + .5, 0., 1.);
  col *= 1. - shade * e * (1. - lit);      // the bevel's far side in shade: the edge reads as a rounded thickness
  float rim = pow(e, 6.);
  col += white * rim * (.16 + .62 * lit + .7 * face);
  float lift = white * (.05 + .08 * spot) * q; // the whole surface a touch lighter while it is glass, more under the pointer
  // at rest, a hairline: the same light on every surface that is out, about a pixel wide, so the material reads the
  // same whether or not it is moving
  float hl = pow(e, 18.) * pr * hair * (.12 + .38 * lit + .5 * face) * (1. - w);
  o = vec4(col * w + vec3(lift) * (1. - w) + vec3(hl), w + lift * (1. - w) + hl); // premultiplied: idle, nothing is drawn
  // the dome (2026-12-10, the owner's favourite of the looks): the whole surface as a raised pillow, its slope from a
  // wide blur of the outline. "a lot of the stuff done with white might instead be done with glass distortion", then
  // "this glass distortion is much too extreme. look at the liquid glass reference again": the bending is the
  // reference's, in the rim's band above (18 across 16); the pillow is only shade, on the slopes turned from the light
  if (dome > 0. && q > .002) {
    // the slope, over a wide step and both diagonals: the wide mask is 8-bit, and a narrow step shows its stairs
    float d = 6.;
    vec2 g2 = vec2(b(p + vec2(d, 0.)) - b(p - vec2(d, 0.)), b(p + vec2(0., d)) - b(p - vec2(0., d)));
    g2 += .5 * vec2(b(p + vec2(d)) - b(p - vec2(d)) + b(p + vec2(d, -d)) - b(p - vec2(d, -d)),
                    b(p + vec2(d)) - b(p - vec2(d)) - b(p + vec2(d, -d)) + b(p - vec2(d, -d)));
    g2 /= 4. * d;
    float slope = smoothstep(.04, .3, length(g2) * W2); // 0 on the top of the pillow, 1 down its sides
    vec3 N = normalize(vec3(-g2 * W2, 1.));            // the slope falls outward
    vec3 Lf = even > .5 ? vec3(0., 0., 1.) : normalize(vec3(normalize(L) * -.75, .9)); // the light, raised off the screen (even: from the front)
    float diff = clamp(dot(N, Lf), 0., 1.);
    float dk = dome * q * shade * slope * clamp(even > .5 ? (1. - diff) * 2. : 1. - diff * 1.2, 0., 1.);
    o = vec4(o.rgb * (1. - dk), o.a * (1. - dk) + dk);  // premultiplied: a layer of shade
  }
}`;

// the glass: the dome (the owner, 2026-12-10, of the four looks tried side by side, rim, bevel, dome and liquid: "dome
// style glass is my favourite"; agartha's spec/visual.md). the liquid glass reference's bend at the rim, 18 across 16,
// a little colour split; the surface a pillow (its slope a blur of the outline, body wide) in shade on the slopes away
// from the light, the same on every side (even); white: how much white light is laid over, little, since the light is
// in the bending; edge: the crisp line below; ring: its colour as glass
export const GLASS = { band: 16, lens: 18, chroma: 0.06, shade: 0.3, dome: 1, body: 48, L: [0, -1], edge: 1, white: 0.15, even: 1, ring: [222, 222, 222, 0.55] };

// the edge: one crisp line on every surface that is out, as niri draws a window's focus ring (agartha's 0.5 logical,
// #cccccc at 40%), so the shell's edge and a window's are the same line; brighter and whiter as the surface turns to
// glass. a 2d stroke of the outline, inside it, at the screen's resolution: the lens's masks are half size and blurred,
// and a line drawn from them came out as a soft band, wider on one side than the other
const RING = { width: 0.5, rest: [204, 204, 204, 0.4], glass: [255, 255, 255, 0.9] };

// frame: whether the screen's sides count as inside (the shell, a frame past them); a window is not a frame, and false
// gives it an edge all round. tune: values laid over the glass (a window's is quieter than the shell's)
export function shellLens(root, { W, H, before = null, M = 48, scale = 0.5, frame = true, tune = null }) {
  const look = { ...GLASS, ...tune };
  const band = look.band;
  const edge = document.createElement('canvas');
  edge.className = 'shell-edge';
  edge.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  canvas.className = 'shell-lens';
  canvas.setAttribute('aria-hidden', 'true');
  root.insertBefore(canvas, before);
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, pointerEvents: 'none' });
  root.insertBefore(edge, canvas.nextSibling);
  edge.width = canvas.width;
  edge.height = canvas.height;
  Object.assign(edge.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, pointerEvents: 'none' });
  const ex = edge.getContext('2d');
  // parts: { x, y, w, h, amount, present, clip: [x, y, w, h], or a list of them, where its edge may be drawn }
  const drawEdge = (path, parts, fade) => {
    ex.setTransform(1, 0, 0, 1, 0, 0);
    ex.clearRect(0, 0, edge.width, edge.height);
    if (!look.edge) return;
    ex.setTransform(dpr, 0, 0, dpr, 0, 0);
    const outline = new Path2D(path);
    ex.save();
    ex.clip(outline);
    ex.beginPath();
    ex.rect(RING.width, RING.width, W - 2 * RING.width, H - 2 * RING.width); // not along the screen's sides: the frame goes on past them
    ex.clip();
    ex.lineWidth = 2 * RING.width; // centred on the outline: the half inside it shows
    for (const p of parts) {
      const g = Math.min(1, p.amount * fade);
      const r = Math.min(1, (p.present ?? 0) * fade);
      const a = Math.max(g, r);
      if (a < 0.003 || !p.clip) continue;
      const glass = look.ring ?? RING.glass;
      const c = RING.rest.map((v, i) => v + (glass[i] - v) * g);
      ex.save();
      ex.beginPath();
      for (const r of Array.isArray(p.clip[0]) ? p.clip : [p.clip]) ex.rect(...r);
      ex.clip();
      ex.strokeStyle = `rgb(${c[0]} ${c[1]} ${c[2]} / ${c[3] * a})`;
      ex.stroke(outline);
      ex.restore();
    }
    ex.restore();
  };
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return { canvas, edge, setGround() {}, paint() {}, destroy() { canvas.remove(); edge.remove(); }, ok: false };

  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['ground', 'mask', 'gmask', 'body', 'S', 'M', 'lens', 'chroma', 'hair', 'shade', 'dome', 'W2', 'white', 'even', 'tint', 'L', 'P'].map((k) => [k, gl.getUniformLocation(prog, k)]));
  const tex = (unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const T = { ground: tex(0), mask: tex(1), gmask: tex(2), body: tex(3) };
  // the ground mirrors past the screen's sides: a bend near a side reaches beyond it, and a clamped edge smeared there
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, T.ground);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  gl.uniform1i(U.ground, 0);
  gl.uniform1i(U.mask, 1);
  gl.uniform1i(U.gmask, 2);
  gl.uniform1i(U.body, 3);
  gl.uniform2f(U.S, W, H);
  gl.uniform1f(U.M, M);
  gl.uniform2f(U.L, -0.6, -0.8);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  // the masks: the shell's outline and the glass amounts, at half the screen's resolution, with a margin past the
  // screen that counts as inside. blurred by the browser's canvas filter, then uploaded
  const mw = Math.round((W + 2 * M) * scale), mh = Math.round((H + 2 * M) * scale);
  const mk = () => { const c = document.createElement('canvas'); c.width = mw; c.height = mh; return c; };
  const sharp = mk(), soft = mk(), gsharp = mk(), gsoft = mk(), wide = mk();
  const sx = sharp.getContext('2d'), fx = soft.getContext('2d'), gx = gsharp.getContext('2d'), gfx = gsoft.getContext('2d'), wx = wide.getContext('2d');
  const upload = (unit, t, src) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  let hasGround = false;
  let lastMask = '';
  let lastGlass = '';
  let shown = null;

  const show = (on) => { if (on !== shown) { shown = on; canvas.style.visibility = edge.style.visibility = on ? 'visible' : 'hidden'; } };
  show(false);

  return {
    canvas,
    edge,
    ok: true,
    setGround(src) { upload(0, T.ground, src); hasGround = true; lastMask = ''; },
    // the same, every frame something under the glass moves (the scene: the wallpaper with the windows on it)
    updateGround(src) { upload(0, T.ground, src); hasGround = true; },
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); edge.remove(); },
    /** path: the shell's outline (svg path, logical px); parts: where each surface is, how glassy (amount) and how far
     *  out (present, for the resting hairline), 0 to 1; fade: all of it (0 while the wallpaper is gone in full screen);
     *  tint: the shell's material over the blur; pointer: { x, y } on the screen, or null;
     *  body: the dome's slope width, if not the look's (a big surface has a wider slope);
     *  edge: false leaves the edge line to someone else (a window's is niri's focus ring) */
    paint({ path, parts, fade = 1, tint = [0, 0, 0, 0], hair = 1, pointer = null, body = look.body, edge: drawLine = true }) {
      const live = parts.filter((p) => Math.max(p.amount, p.present ?? 0) * fade > 0.002 && p.w > 0.5 && p.h > 0.5);
      if (!hasGround || !live.length) { show(false); return; }
      drawEdge(path, drawLine ? live : [], fade);
      if (`${path}|${body}` !== lastMask) {
        lastMask = `${path}|${body}`;
        sx.setTransform(1, 0, 0, 1, 0, 0);
        sx.fillStyle = '#000'; // opaque: a blur of white on transparent keeps its red at 255 and fades only alpha
        sx.fillRect(0, 0, mw, mh);
        sx.fillStyle = '#fff';
        sx.setTransform(scale, 0, 0, scale, M * scale, M * scale);
        // the screen's frame is inside: the shell's frame goes on past it, so no rim where a surface meets the screen's side
        if (frame) { sx.fillRect(-M, -M, W + 2 * M, M); sx.fillRect(-M, H, W + 2 * M, M); sx.fillRect(-M, 0, M, H); sx.fillRect(W, 0, M, H); }
        sx.fill(new Path2D(path));
        fx.clearRect(0, 0, mw, mh);
        fx.filter = `blur(${(band / 2.2) * scale}px)`;
        fx.drawImage(sharp, 0, 0);
        fx.filter = 'none';
        upload(1, T.mask, soft);
        if (look.dome > 0) {
          wx.clearRect(0, 0, mw, mh);
          wx.filter = `blur(${(body / 2.2) * scale}px)`;
          wx.drawImage(sharp, 0, 0);
          wx.filter = 'none';
          upload(3, T.body, wide);
        }
      }
      const gkey = live.map((p) => [p.x, p.y, p.w, p.h, p.amount * fade, (p.present ?? 0) * fade].map((v) => v.toFixed(2)).join(',')).join(';');
      if (gkey !== lastGlass) {
        lastGlass = gkey;
        gx.setTransform(1, 0, 0, 1, 0, 0);
        gx.fillStyle = '#000';
        gx.fillRect(0, 0, mw, mh);
        gx.setTransform(scale, 0, 0, scale, M * scale, M * scale);
        gx.globalCompositeOperation = 'lighten';
        for (const p of live) {
          const a = Math.min(1, p.amount * fade);
          const pr = Math.min(1, (p.present ?? 0) * fade);
          gx.fillStyle = `rgb(${Math.round(a * 255)},${Math.round(pr * 255)},0)`;
          gx.fillRect(p.x - band, p.y - band, p.w + 2 * band, p.h + 2 * band); // its rim and the fillets around it
        }
        gx.globalCompositeOperation = 'source-over';
        gfx.clearRect(0, 0, mw, mh);
        gfx.filter = `blur(${band * scale}px)`;
        gfx.drawImage(gsharp, 0, 0);
        gfx.filter = 'none';
        upload(2, T.gmask, gsoft);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(U.lens, look.lens);
      gl.uniform1f(U.chroma, look.chroma);
      gl.uniform1f(U.shade, look.shade);
      gl.uniform1f(U.dome, look.dome);
      gl.uniform1f(U.white, look.white ?? 1);
      gl.uniform1f(U.even, look.even ?? 0);
      gl.uniform1f(U.W2, body);
      gl.uniform1f(U.hair, look.edge ? 0 : hair); // the crisp edge replaces the shader's hairline
      gl.uniform2f(U.L, ...look.L);
      gl.uniform3f(U.P, pointer?.x ?? -1e4, pointer?.y ?? -1e4, pointer ? 1 : 0);
      gl.uniform4f(U.tint, ...tint);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      show(true);
    },
  };
}
