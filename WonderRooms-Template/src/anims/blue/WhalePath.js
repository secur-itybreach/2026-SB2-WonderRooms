import * as THREE from "three";

const { lerp, randFloat, randFloatSpread } = THREE.MathUtils;
const ZERO = new THREE.Vector2();
// nombre de branches de la boucle et d'échantillons
const PATH_SPOKES = 8;
const PATH_SAMPLES = 200;
// rayon aléatoire de chaque branche (part de la place libre)
const PATH_WANDER = [0.5, 1];
// marge au rivage et longueur minimale de la boucle (× longueur de la baleine)
const PATH_MARGIN = 0.55;
const PATH_MIN_LENGTH = 4;

export default class WhalePath {
  constructor({ water, length }) {
    const margin = length * PATH_MARGIN;
    const minLength = length * PATH_MIN_LENGTH;
    this.water = water;
    this.samples = [];
    this.tangents = [];
    this.length = 0;
    for (const share of [1, 0.75, 0.5]) {
      if (this.build(margin * share, minLength)) break;
    }
    this.ok = this.samples.length > 0;
  }

  wet(x, z, margin) {
    if (!this.water.inPool(x, z)) return false;
    for (let k = 0; k < 8; k++) {
      const angle = (k / 8) * Math.PI * 2;
      if (!this.water.inPool(x + Math.cos(angle) * margin, z + Math.sin(angle) * margin)) return false;
    }
    return true;
  }

  build(margin, minLength) {
    const { xMin, xMax, zMin, zMax } = this.water.bounds;
    const wet = [];
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; j <= 24; j++) {
        const point = new THREE.Vector2(lerp(xMin, xMax, i / 24), lerp(zMin, zMax, j / 24));
        if (this.wet(point.x, point.y, margin)) wet.push(point);
      }
    }
    if (wet.length === 0) return false;
    const mean = wet.reduce((sum, point) => sum.add(point), new THREE.Vector2()).divideScalar(wet.length);
    const middle = wet.reduce((a, b) => (a.distanceTo(mean) < b.distanceTo(mean) ? a : b));

    const step = (Math.PI * 2) / PATH_SPOKES;
    const spokes = Array.from({ length: PATH_SPOKES }, (_, k) => {
      const direction = new THREE.Vector2(1, 0).rotateAround(ZERO, k * step + randFloatSpread(step * 0.5));
      let r = 0;
      while (r < 10 && this.wet(middle.x + direction.x * (r + 0.02), middle.y + direction.y * (r + 0.02), margin)) r += 0.02;
      return { direction, r };
    });

    for (const shrink of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const points = spokes.map(({ direction, r }) => {
          const point = middle.clone().addScaledVector(direction, r * shrink * randFloat(...PATH_WANDER));
          return new THREE.Vector3(point.x, 0, point.y);
        });
        const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
        const spaced = curve.getSpacedPoints(PATH_SAMPLES);
        if (!spaced.every((point) => this.wet(point.x, point.z, margin))) continue;
        const length = curve.getLength();
        if (length < minLength) continue;
        this.length = length;
        this.samples = spaced.slice(0, PATH_SAMPLES).map((point) => new THREE.Vector2(point.x, point.z));
        this.tangents = this.samples.map((point, i) => {
          const next = this.samples[(i + 1) % PATH_SAMPLES];
          const previous = this.samples[(i + PATH_SAMPLES - 1) % PATH_SAMPLES];
          return next.clone().sub(previous).normalize();
        });
        this.middle = this.samples.reduce((sum, point) => sum.add(point), new THREE.Vector2()).divideScalar(PATH_SAMPLES);
        return true;
      }
    }
    return false;
  }

  wrap(u) {
    return ((u % 1) + 1) % 1;
  }

  pointAt(u, out = new THREE.Vector2()) {
    const f = this.wrap(u) * PATH_SAMPLES;
    const i = Math.floor(f) % PATH_SAMPLES;
    return out.lerpVectors(this.samples[i], this.samples[(i + 1) % PATH_SAMPLES], f - Math.floor(f));
  }

  tangentAt(u, out = new THREE.Vector2()) {
    const f = this.wrap(u) * PATH_SAMPLES;
    const i = Math.floor(f) % PATH_SAMPLES;
    return out.lerpVectors(this.tangents[i], this.tangents[(i + 1) % PATH_SAMPLES], f - Math.floor(f)).normalize();
  }

  indexAt(u) {
    return Math.floor(this.wrap(u) * PATH_SAMPLES) % PATH_SAMPLES;
  }

  closest(x, z, from = null, span = 0.15) {
    let best = 0;
    let bestDistance = Infinity;
    const steps = from === null ? PATH_SAMPLES : Math.ceil(span * PATH_SAMPLES);
    for (let i = 0; i <= steps; i++) {
      const u = from === null ? i / PATH_SAMPLES : from - span / 2 + (span * i) / steps;
      const point = this.pointAt(u);
      const distance = (point.x - x) ** 2 + (point.y - z) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = u;
      }
    }
    return this.wrap(best);
  }

  distanceTo(x, z) {
    let best = Infinity;
    for (const point of this.samples) best = Math.min(best, Math.hypot(point.x - x, point.y - z));
    return best;
  }
}
