// a spring that moves exactly like the shell's.
//
// a line-for-line port of dux shell's Common/RectSpringMotion.qml (agartha fork, branch agartha-2.0 at 1d7b582bb):
// the same semi-implicit euler step, the same substep rule, the same settle test and the same snap to target. a value
// tuned here (stiffness, damping, mass) is the value to type into the shell's settings, unchanged.
//
// the one generalisation: RectSpringMotion springs exactly four numbers (x, y, width, height). this springs any number
// of them. the shell clamps width and height to at least 1; pass `minimum` per channel to do the same.

export class Spring {
  constructor({
    value = [0],
    stiffness = 1500,
    damping = 2 * Math.sqrt(1500), // critically damped at mass 1: 77.46, which the shell's settings round to 77.5
    mass = 1,
    positionEpsilon = 0.035,
    velocityEpsilon = 0.035,
    maximumFrameTime = 1 / 30,
    integrationStep = 1 / 240,
    minimum = null, // per-channel floor, e.g. [-Infinity, -Infinity, 1, 1] for a rect
    reducedMotion = false,
  } = {}) {
    this.value = [...value];
    this.target = [...value];
    this.velocity = value.map(() => 0);
    Object.assign(this, { stiffness, damping, mass, positionEpsilon, velocityEpsilon, maximumFrameTime, integrationStep, minimum, reducedMotion });
    this.running = false;
  }

  get timeConstantMs() {
    return (2000 * this.mass) / Math.max(1, this.damping);
  }

  snapTo(target, initialVelocity) {
    this.target = [...target];
    this.velocity = initialVelocity ? [...initialVelocity] : target.map(() => 0);
    this.value = [...target];
    this.running = false;
  }

  retarget(target) {
    if (this.reducedMotion) return this.snapTo(target);
    this.target = [...target];
    if (this.isSettled(this.value, this.velocity)) return this.snapTo(target);
    this.running = true;
  }

  isSettled(value, velocity) {
    for (let i = 0; i < value.length; i++) {
      if (Math.abs(this.target[i] - value[i]) > this.positionEpsilon) return false;
      if (Math.abs(velocity[i]) > this.velocityEpsilon) return false;
    }
    return true;
  }

  // dt in seconds, as qml's FrameAnimation.frameTime.
  advance(rawFrameTime) {
    if (!this.running || this.reducedMotion) return;
    const frameTime = Math.min(Math.max(rawFrameTime, 0), this.maximumFrameTime);
    if (frameTime <= 0) return;

    const inverseMass = 1 / Math.max(0.001, this.mass);
    const stableStep = 1 / Math.max(1, this.damping * inverseMass, Math.sqrt(this.stiffness * inverseMass));
    const steps = Math.max(1, Math.ceil(frameTime / Math.min(this.integrationStep, stableStep)));
    const step = frameTime / steps;
    const x = [...this.value];
    const v = [...this.velocity];

    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < x.length; i++) {
        v[i] += (this.stiffness * (this.target[i] - x[i]) - this.damping * v[i]) * inverseMass * step;
        x[i] += v[i] * step;
      }
    }

    if (this.minimum) {
      for (let i = 0; i < x.length; i++) {
        const floor = this.minimum[i] ?? -Infinity;
        if (x[i] < floor) v[i] = 0; // the shell zeroes the velocity of a clamped width or height
        x[i] = Math.max(floor, x[i]);
      }
    }

    if (this.isSettled(x, v)) return this.snapTo(this.target);
    this.velocity = v;
    this.value = x;
  }
}

// drives springs from requestAnimationFrame, the way qml's FrameAnimation drives RectSpringMotion. `onFrame` runs after
// every step with the springs' values; the loop stops itself when every spring has settled.
// `timeScale` (a number or a function returning one) slows everything down, like the motion lab's "slow ×5".
export function drive(springs, onFrame, { timeScale = 1 } = {}) {
  let last = null;
  let handle = 0;
  const tick = (now) => {
    const k = typeof timeScale === 'function' ? timeScale() : timeScale;
    const dt = (last === null ? 1 / 120 : (now - last) / 1000) * k;
    last = now;
    for (const s of springs) s.advance(dt);
    onFrame(springs.map((s) => s.value));
    if (springs.some((s) => s.running)) handle = requestAnimationFrame(tick);
    else { last = null; handle = 0; }
  };
  return {
    kick() { if (!handle) handle = requestAnimationFrame(tick); },
    stop() { cancelAnimationFrame(handle); handle = 0; last = null; },
  };
}

// a critically damped spring for a given stiffness (mass 1): the damping agartha always uses (spec/motion.md, no overshoot).
export const critical = (stiffness, mass = 1) => ({ stiffness, damping: 2 * Math.sqrt(stiffness * mass), mass });
