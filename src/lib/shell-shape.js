// the shell as one surface: the bar, and the panels that grow out of it, joined into one outline. agartha's spec:
// "surfaces that open from it join its contour; they don't float as separate rectangles" (spec/bar.md), a panel on the
// right is "flush with the screen's right edge, square there, growing out of that corner" (spec/shell.md), and where
// it meets the screen's side below there is "a fillet into the screen's side" (spec/visual.md, corners, 2026-10-25).
// the launcher grows out of the notch (spec/mac-mode.md), so it hangs from the bar's middle.
//
// one outline means one blur region with no seam, which is what dms's frame draws (its connected_arc shader). the
// porting target is that shader's shape, not css: this returns an svg path in logical px, drawn the same way here as
// a clip for the blur, a mask for the shadow and a stroke for the focus ring.
//
//   shellPath({ width, bar, right: { width, height, radius }, centre: { x, width, height, radius } })
//
// right: the right-hand panel (the control centre), below the bar, flush with the right edge.
// centre: a panel hanging from the bar at x (its left edge) to bar + height (the launcher).
// a panel's corners shrink with it while it is short, so it grows out of the bar as a sliver, never as a notch.

const f2 = (n) => Math.round(n * 100) / 100;

// frame: the radius of the frame's inner corners. the bar is the visible part of a frame around the screen (the owner,
// 2026-12-10: "the top bar should be treated as the visible part of a frame rather than a wide short window"): its
// sides lie past the screen's, so where the bar's foot meets a side it turns down into it, a fillet, as a panel's
// does. 0, the default, meets the sides square.
export function shellPath({ width: W, bar, right, centre, edges = [], frame = 0 }) {
  const d = [`M 0 0`, `H ${f2(W)}`];
  // the right edge, down to the panel's foot, with the fillet into the screen's side
  if (right && right.height > 0.01) {
    const h = right.height;
    const r = Math.min(right.radius, h / 2, right.width / 2);
    const x0 = W - right.width;
    const foot = bar + h;
    d.push(`V ${f2(foot + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 0 ${f2(W - r)} ${f2(foot)}`); // concave: into the screen's side
    d.push(`H ${f2(x0 + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 1 ${f2(x0)} ${f2(foot - r)}`); // convex: the panel's free corner
    d.push(`V ${f2(bar + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 0 ${f2(x0 - r)} ${f2(bar)}`); // concave: into the bar
  } else if (frame > 0) {
    d.push(`V ${f2(bar + frame)}`);
    d.push(`A ${f2(frame)} ${f2(frame)} 0 0 0 ${f2(W - frame)} ${f2(bar)}`); // concave: the frame's inner corner
  } else {
    d.push(`V ${f2(bar)}`);
  }
  // the bar's foot, right to left, with the centre panel hanging from it
  if (centre && centre.height > 0.01) {
    const h = centre.height;
    const r = Math.min(centre.radius, h / 2, centre.width / 2);
    const x0 = centre.x;
    const x1 = centre.x + centre.width;
    const foot = bar + h;
    d.push(`H ${f2(x1 + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 0 ${f2(x1)} ${f2(bar + r)}`);
    d.push(`V ${f2(foot - r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 1 ${f2(x1 - r)} ${f2(foot)}`);
    d.push(`H ${f2(x0 + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 1 ${f2(x0)} ${f2(foot - r)}`);
    d.push(`V ${f2(bar + r)}`);
    d.push(`A ${f2(r)} ${f2(r)} 0 0 0 ${f2(x0 - r)} ${f2(bar)}`);
  }
  if (frame > 0) {
    d.push(`H ${f2(frame)}`);
    d.push(`A ${f2(frame)} ${f2(frame)} 0 0 0 0 ${f2(bar + frame)}`); // concave: the frame's inner corner
    d.push('Z');
  } else {
    d.push(`H 0`, 'Z');
  }
  for (const e of edges) if (e.width > 0.01 && e.height > 0.01) d.push(e.side === 'bottom' ? bottomPath(e) : edgePath(W, e));
  return d.join(' ');
}

// a tab tethered to the screen's left or right side, its top at `top`: concave fillets into the side above and below
// it, convex corners at its free edge. drawn for the left side and mirrored for the right (x → W − x, sweeps flipped).
function edgePath(W, { side, top: t, width: w, height: h, radius }) {
  const r = Math.min(radius, h / 2, w / 2);
  const right = side === 'right';
  const X = (x) => f2(right ? W - x : x);
  const s = (sweep) => (right ? 1 - sweep : sweep);
  return [
    `M ${X(0)} ${f2(t - r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 ${s(0)} ${X(r)} ${f2(t)}`, // concave: out of the side
    `H ${X(w - r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 ${s(1)} ${X(w)} ${f2(t + r)}`, // convex: the free corner
    `V ${f2(t + h - r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 ${s(1)} ${X(w - r)} ${f2(t + h)}`,
    `H ${X(r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 ${s(0)} ${X(0)} ${f2(t + h + r)}`, // concave: back into the side
    'Z',
  ].join(' ');
}

// a shelf grown out of the screen's bottom edge (the dock, an option: the owner, 2026-12-08, "surfaces can come from any
// side, i just personally do not like a dock. it is sensible to be an option though"): from x, `width` wide, `height`
// tall above the edge at `bottom` (the screen's height), concave fillets into the edge either side
function bottomPath({ x: x0, bottom: B, width: w, height: h, radius }) {
  const r = Math.min(radius, h / 2, w / 2);
  const x1 = x0 + w;
  return [
    `M ${f2(x0 - r)} ${f2(B)}`,
    `A ${f2(r)} ${f2(r)} 0 0 0 ${f2(x0)} ${f2(B - r)}`, // concave: out of the edge
    `V ${f2(B - h + r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 1 ${f2(x0 + r)} ${f2(B - h)}`, // convex: the free corners
    `H ${f2(x1 - r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 1 ${f2(x1)} ${f2(B - h + r)}`,
    `V ${f2(B - r)}`,
    `A ${f2(r)} ${f2(r)} 0 0 0 ${f2(x1 + r)} ${f2(B)}`, // concave: back into the edge
    'Z',
  ].join(' ');
}
