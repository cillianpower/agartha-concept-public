// the wallpaper as a braille dither: the lock screen's ground, standing in for a screensaver. the owner, 2026-12-10:
// "perhaps the lock screen should use some of the screensavers or wallpaper. maybe do some kind of braille dither for
// now?". the screen is cut into braille cells (two dots across, four down, the dots closer within a cell than across
// cells, as braille is set), each dot lit by the wallpaper under it against an ordered threshold, in the wallpaper's own
// colour. a slow swell passes over it, so the dots come and go as a screensaver's would; each dot fades in and out
// across a narrow band of the threshold rather than flipping, so nothing snaps.
//
// port: a fragment shader on the lock surface (glsl es 3.0, as the shell's lens is). its time is the clock's, not a
// spring: it is ambient, not a response.
//
//   const dither = brailleDither(parent, { W, H, before })
//   dither.setSource(canvas)     the wallpaper, toned, at the screen's size
//   dither.paint(seconds)        draws a frame; returns false until there is a source

const VS = `#version 300 es
in vec2 a; out vec2 p; uniform vec2 S;
void main() { p = (a * .5 + .5) * S; p.y = S.y - p.y; gl_Position = vec4(a, 0., 1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 p; out vec4 o;
uniform sampler2D src;
uniform vec2 S;     // the screen, logical px
uniform float t;    // seconds
const vec2 CELL = vec2(8., 16.);
// an ordered threshold over the cell's eight dots, spread so that any level lights them evenly
const float B[8] = float[8](0., 4., 6., 2., 1., 5., 7., 3.);
void main() {
  vec2 cp = floor(p / CELL);
  vec2 lp = p - cp * CELL;
  float cx = lp.x < 4. ? 0. : 1.;
  float cy = clamp(floor((lp.y - .75) / 3.5), 0., 3.);
  vec2 dc = vec2(2.5 + 3. * cx, 2.5 + 3.5 * cy);   // the dot's centre within its cell
  vec2 dp = cp * CELL + dc;                        // and on the screen
  // the wallpaper drifts a little, as a screensaver's pan does
  vec2 uv = (dp - .5 * S) / (S * 1.04) + .5 + .012 * vec2(sin(t * .021), cos(t * .017));
  vec3 c = texture(src, uv).rgb;
  float l = dot(c, vec3(.2126, .7152, .0722));
  // the swell: two slow waves across each other
  float wave = sin(dp.x * .0045 - dp.y * .003 + t * .32) * sin(dp.y * .0052 + dp.x * .0011 - t * .21);
  float v = pow(smoothstep(.05, .62, l), 1.6) + .13 * wave - .02; // the darks empty, the lights full
  float th = (B[int(cy) * 2 + int(cx)] + .5) / 8.;
  float on = smoothstep(th - .05, th + .05, v);
  float dot_ = 1. - smoothstep(.85, 1.3, length(lp - dc));
  vec3 ink = mix(c * 1.7 + .06, vec3(.92), .3) * (.55 + .45 * smoothstep(.05, .5, l));
  vec3 ground = c * .1;
  o = vec4(mix(ground, ink, dot_ * on), 1.);
}`;

export function brailleDither(root, { W, H, before = null }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'braille-dither';
  canvas.setAttribute('aria-hidden', 'true');
  root.insertBefore(canvas, before);
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', width: `${W}px`, height: `${H}px`, pointerEvents: 'none' });
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return { canvas, ok: false, setSource() {}, paint: () => false };
  const sh = (type, text) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['src', 'S', 't'].map((k) => [k, gl.getUniformLocation(prog, k)]));
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(U.src, 0);
  gl.uniform2f(U.S, W, H);
  let has = false;
  return {
    canvas,
    ok: true,
    setSource(src) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      has = true;
    },
    paint(seconds) {
      if (!has) return false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(U.t, seconds);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
  };
}
