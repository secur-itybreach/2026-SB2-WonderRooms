import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { easeInQuad, smootherstep } from "../shared/Motion.js";

const MODEL_URL = new URL("./assets/bateau.glb", import.meta.url).href;
const { clamp, damp, randFloat, randFloatSpread, smoothstep } = THREE.MathUtils;
const ZERO = new THREE.Vector2();
const BOAT_SATURATION = 2.37;
const BOAT_BRIGHTNESS = 1.63;
const RIDE_BEHIND = 0.55;
const RIDE_SHORE_GAP = 1.5;
const RIDE_EASE = 1.2;
const hsl = { h: 0, s: 0, l: 0 };

export default class Boat {
  constructor({ water, length = 0.64, speed = 0.14, turnRate = 0.3, draft = 0.08 }) {
    this.water = water;
    this.length = length;
    this.speed = speed;
    this.turnRate = turnRate;
    this.height = length;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.visible = false;
    this.group.add(this.body);

    this.state = "waiting";
    this.time = 0;
    this.rise = 1;
    this.velocity = 0;
    this.yawRate = 0;
    this.pathT = null;
    this.position = new THREE.Vector2();
    this.heading = new THREE.Vector2(1, 0);
    this.goal = new THREE.Quaternion();
    this.tilt = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.basis = new THREE.Matrix4();

    const { xMin, xMax, zMin, zMax } = water.bounds;
    this.center = new THREE.Vector2((xMin + xMax) / 2, (zMin + zMax) / 2);
    const corners = [
      [xMin, zMin],
      [xMax, zMin],
      [xMin, zMax],
      [xMax, zMax],
    ].map(([x, z]) => new THREE.Vector2(x, z).sub(this.center));
    this.halfAlong = Math.max(...corners.map((corner) => corner.dot(water.dir)));
    this.halfAcross = Math.max(...corners.map((corner) => corner.dot(water.side)));

    this.materials = new Map();

    new GLTFLoader().load(MODEL_URL, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = length / size.z;
      this.height = size.y * scale;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale - this.height * draft, -center.z * scale);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        for (const material of [child.material].flat()) {
          if (material.color && !this.materials.has(material)) this.materials.set(material, material.color.clone());
        }
      });
      this.applyColors();
      const pivot = new THREE.Group();
      pivot.rotation.y = Math.PI;
      pivot.add(model);
      this.body.add(pivot);
      this.loaded = true;
    });
  }

  update(delta, { progress, filling, sink, whale }) {
    this.time += delta;
    if (!this.loaded) return;
    if (progress === 0) {
      this.reset();
      return;
    }
    if (this.state === "waiting") {
      if (!filling) return;
      this.launch(progress);
      if (this.state === "waiting") return;
    }

    const shown = this.state === "riding" ? this.updateRide() : this.updateRoam(delta, sink > 0 ? null : whale, sink);
    this.body.visible = shown && sink < 1;
    if (!this.body.visible) return;
    this.rise = Math.max(0, this.rise - delta / 0.6);
    this.place(delta, sink);
  }

  reset() {
    this.state = "waiting";
    this.body.visible = false;
    this.pathT = null;
    this.velocity = 0;
    this.yawRate = 0;
    this.rise = 1;
  }

  launch(progress) {
    this.snap = true;
    this.rise = 1;
    this.velocity = 0;
    this.yawRate = 0;
    this.pathT = null;
    this.path ??= this.buildPath();
    if (progress < 0.5) {
      const reach = Math.max(0, this.halfAcross - this.length);
      for (let attempt = 0; attempt < 40; attempt++) {
        const lane = randFloatSpread(2 * reach);
        let release = this.halfAlong;
        while (release > -this.halfAlong && !this.inWater(this.lanePoint(lane, release))) release -= 0.02;
        release -= this.length * RIDE_SHORE_GAP;
        let start = -this.halfAlong;
        while (start < release && !this.inside(this.lanePoint(lane, start))) start += 0.02;
        if (release - start < this.length * 2) continue;
        this.ride = { lane, start, release };
        this.heading.copy(this.water.dir);
        this.state = "riding";
        return;
      }
    }
    if (this.path) {
      const t = Math.random();
      const point = this.path.getPointAt(t);
      const tangent = this.path.getTangentAt(t);
      this.position.set(point.x, point.z);
      this.heading.set(tangent.x, tangent.z).normalize();
      this.pathT = t;
    } else {
      const spot = this.pickTarget();
      if (!spot) return;
      this.position.copy(spot);
      this.heading.set(1, 0).rotateAround(ZERO, Math.random() * Math.PI * 2);
    }
    this.state = "roaming";
  }

  updateRide() {
    const { lane, start, release } = this.ride;
    const base = this.lanePoint(lane, 0);
    const { origin, uniforms } = this.water;
    const crest = this.water.behind(base.x + origin.x, base.y + origin.z) - uniforms.uFace.value - this.length * RIDE_BEHIND;
    if (crest < start) return false;
    const brake = this.length * RIDE_EASE;
    const over = crest - (release - brake);
    const along = over <= 0 ? crest : release - brake * Math.exp(-over / brake);
    this.position.copy(this.lanePoint(lane, along));
    if (crest > release + this.length * 2) this.state = "roaming";
    return true;
  }

  updateRoam(delta, whale, sink) {
    let target;
    let stop = 0;
    if (whale) {
      target = new THREE.Vector2(whale.x, whale.z);
      stop = this.length * 1.2;
      this.pathT = null;
    } else {
      target = this.pathTarget();
    }
    if (!target) return true;

    const toward = target.clone().sub(this.position);
    const distance = toward.length();
    const angle = Math.atan2(this.heading.x * toward.y - this.heading.y * toward.x, this.heading.dot(toward));
    const steer = sink > 0 ? 0 : clamp(angle * 0.8, -this.turnRate, this.turnRate);
    this.yawRate = damp(this.yawRate, steer, 1.5, delta);
    this.heading.rotateAround(ZERO, this.yawRate * delta);

    const slow = whale ? smoothstep(distance, stop, stop + 0.4) : 1;
    const cruise = this.speed * (whale ? 1.6 : 1) * slow * (0.4 + 0.6 * Math.max(0, Math.cos(angle)));
    this.velocity = damp(this.velocity, sink > 0 ? 0 : cruise, 1.2, delta);
    const next = this.position.clone().addScaledVector(this.heading, this.velocity * delta);
    if (this.inWater(next)) this.position.copy(next);
    else {
      this.velocity *= 0.5;
      const away = this.waterMiddle().clone().sub(this.position);
      const turn = Math.atan2(this.heading.x * away.y - this.heading.y * away.x, this.heading.dot(away));
      this.heading.rotateAround(ZERO, clamp(turn, -1, 1) * Math.min(1, delta * 3));
      this.yawRate = 0;
    }
    return true;
  }

  waterMiddle() {
    if (!this.middle) {
      this.path ??= this.buildPath();
      this.middle = this.path ? new THREE.Vector2() : this.center.clone();
      if (this.path) {
        const point = new THREE.Vector3();
        for (let i = 0; i < 16; i++) {
          this.path.getPointAt(i / 16, point);
          this.middle.x += point.x / 16;
          this.middle.y += point.z / 16;
        }
      }
    }
    return this.middle;
  }

  pathTarget() {
    const { path } = this;
    if (!path) return null;
    const point = new THREE.Vector3();
    const closest = (from, span, steps) => {
      let best = from;
      let bestDistance = Infinity;
      for (let i = 0; i <= steps; i++) {
        const t = (from - span / 2 + (span * i) / steps + 1) % 1;
        path.getPointAt(t, point);
        const distance = (point.x - this.position.x) ** 2 + (point.z - this.position.y) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = t;
        }
      }
      return best;
    };
    this.pathT = this.pathT === null ? closest(0, 1, 120) : closest(this.pathT, 0.1, 20);
    path.getPointAt((this.pathT + (this.length * 1.5) / this.pathLength) % 1, point);
    return new THREE.Vector2(point.x, point.z);
  }

  buildPath() {
    const { xMin, xMax, zMin, zMax } = this.water.bounds;
    const water = [];
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const point = new THREE.Vector2(THREE.MathUtils.lerp(xMin, xMax, i / 20), THREE.MathUtils.lerp(zMin, zMax, j / 20));
        if (this.inWater(point)) water.push(point);
      }
    }
    if (water.length === 0) return null;
    const mean = water.reduce((sum, point) => sum.add(point), new THREE.Vector2()).divideScalar(water.length);
    const middle = water.reduce((a, b) => (a.distanceTo(mean) < b.distanceTo(mean) ? a : b));

    const spokes = 7;
    const reach = Array.from({ length: spokes }, (_, k) => {
      const direction = new THREE.Vector2(1, 0).rotateAround(ZERO, (k / spokes) * Math.PI * 2);
      let r = 0;
      while (r < 10 && this.inWater(middle.clone().addScaledVector(direction, r + 0.02))) r += 0.02;
      return { direction, r };
    });

    for (const shrink of [0.7, 0.55, 0.4, 0.28]) {
      const points = reach.map(({ direction, r }) => {
        const point = middle.clone().addScaledVector(direction, r * shrink * randFloat(0.85, 1));
        return new THREE.Vector3(point.x, 0, point.y);
      });
      const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
      const samples = curve.getSpacedPoints(120);
      if (samples.every((point) => this.inWater(new THREE.Vector2(point.x, point.z)))) {
        this.pathLength = curve.getLength();
        if (this.pathLength > this.length * 2) return curve;
      }
    }
    return null;
  }

  place(delta, sink) {
    const { x, y: z } = this.position;
    const reach = this.length * 0.4;
    const hx = this.heading.x * reach;
    const hz = this.heading.y * reach;
    const sx = -this.heading.y * reach * 0.6;
    const sz = this.heading.x * reach * 0.6;
    const at = (dx, dz) => this.water.surfaceAt(x + dx, z + dz);
    const bow = at(hx, hz);
    const stern = at(-hx, -hz);
    const port = at(sx, sz);
    const starboard = at(-sx, -sz);
    const level = (bow + stern + port + starboard + 2 * at(0, 0)) / 6;

    const forward = new THREE.Vector3(2 * hx, bow - stern, 2 * hz);
    const lateral = new THREE.Vector3(2 * sx, port - starboard, 2 * sz);
    const up = new THREE.Vector3().crossVectors(lateral, forward).normalize();
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(up, forward).normalize();
    up.crossVectors(forward, right);
    this.goal.setFromRotationMatrix(this.basis.makeBasis(right, up, forward));

    const sinking = smootherstep(clamp(sink, 0, 1));
    this.euler.set(-0.55 * sinking + 0.03 * Math.sin(this.time * 1.3), 0, 0.18 * sinking + 0.05 * Math.sin(this.time * 1.7));
    this.goal.multiply(this.tilt.setFromEuler(this.euler));
    if (this.snap) {
      this.body.quaternion.copy(this.goal);
      this.snap = false;
    } else {
      this.body.quaternion.slerp(this.goal, 1 - Math.exp(-6 * delta));
    }

    const drop = Math.max(easeInQuad(sink) * 1.2, smootherstep(this.rise)) * this.height;
    this.body.position.set(x, level - drop, z);
  }

  lanePoint(lane, along) {
    return this.center.clone().addScaledVector(this.water.side, lane).addScaledVector(this.water.dir, along);
  }

  inside(point) {
    const { xMin, xMax, zMin, zMax } = this.water.bounds;
    const inset = this.length * 0.5;
    return point.x > xMin + inset && point.x < xMax - inset && point.y > zMin + inset && point.y < zMax - inset;
  }

  inWater(point) {
    return this.inside(point) && this.water.inPool(point.x, point.y, 0.04);
  }

  pickTarget() {
    const { xMin, xMax, zMin, zMax } = this.water.bounds;
    for (let attempt = 0; attempt < 30; attempt++) {
      const point = new THREE.Vector2(randFloat(xMin, xMax), randFloat(zMin, zMax));
      if (this.inWater(point)) return point;
    }
    return null;
  }

  applyColors() {
    for (const [material, original] of this.materials) {
      original.getHSL(hsl, THREE.SRGBColorSpace);
      material.color.setHSL(
        hsl.h,
        clamp(hsl.s * BOAT_SATURATION, 0, 1),
        clamp(hsl.l * BOAT_BRIGHTNESS, 0, 1),
        THREE.SRGBColorSpace,
      );
    }
  }

  dispose() {
    this.disposed = true;
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => {
        resources.add(material);
        Object.values(material).forEach((value) => value?.isTexture && resources.add(value));
      });
    });
    for (const resource of resources) resource.dispose();
    this.group.removeFromParent();
  }
}
