import * as THREE from "three";

const { clamp, damp } = THREE.MathUtils;

export const segment = (t, start, end) => clamp((t - start) / (end - start), 0, 1);
export const easeInQuad = (t) => t * t;
export const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
export const easeInCubic = (t) => t * t * t;
export const easeOutCubic = (t) => 1 - (1 - t) ** 3;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
export const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const easeOutBack = (t, overshoot = 1.70158) => 1 + (overshoot + 1) * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
export const easeInBack = (t, overshoot = 1.70158) => (overshoot + 1) * t ** 3 - overshoot * t * t;
export const bump = (t) => Math.sin(Math.PI * clamp(t, 0, 1));

export function bounces(t, count = 2, decay = 0.38, settle = 0.35) {
  const total = 1 + 2 * decay * (1 - decay ** count) / (1 - decay) + settle;
  const cursor = clamp(t, 0, 1) * total;
  let height = 0;
  let jiggle = 0;
  let start = 1;
  let width = 2 * decay;
  if (cursor < 1) height = 1 - cursor * cursor;
  for (let index = 0; index <= count; index++) {
    const since = cursor - start;
    if (since >= 0) jiggle += decay ** index * Math.exp(-since * 9) * Math.sin(since * 30);
    if (index < count && since >= 0 && since < width) {
      const local = (since - width / 2) / (width / 2);
      height = decay ** (2 * index + 2) * (1 - local * local);
    }
    start += width;
    width *= decay;
  }
  return { height, jiggle: jiggle * (1 - smootherstep(segment(cursor, total - settle * 0.5, total))) };
}

export class Timeline {
  constructor({ durationIn, durationOut = durationIn, response = 7 }) {
    this.durationIn = durationIn;
    this.durationOut = durationOut;
    this.response = response;
    this.value = 0;
    this.velocity = 0;
  }

  settled(active) {
    return this.velocity === 0 && this.value === (active ? 1 : 0);
  }

  hold(delta) {
    if (this.velocity === 0) return false;
    this.velocity = damp(this.velocity, 0, this.response, delta);
    if (Math.abs(this.velocity) < 1e-4) this.velocity = 0;
    this.value = clamp(this.value + this.velocity * delta, 0, 1);
    return true;
  }

  update(active, delta) {
    if (this.settled(active)) return false;
    const target = active ? 1 / this.durationIn : -1 / this.durationOut;
    this.velocity = damp(this.velocity, target, this.response, delta);
    this.value = clamp(this.value + this.velocity * delta, 0, 1);
    if ((this.value === 1 && this.velocity > 0) || (this.value === 0 && this.velocity < 0)) this.velocity = 0;
    return true;
  }
}
