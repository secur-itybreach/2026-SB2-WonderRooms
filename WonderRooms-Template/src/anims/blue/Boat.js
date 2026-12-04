import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { easeInQuad, smootherstep } from "../shared/Motion.js";
import { freeHeading, obstacleForce, pushOut, shoreForce, signedAngle } from "./Steer.js";

const MODEL_URL = new URL("./assets/bateau.glb", import.meta.url).href;
const { clamp, damp, randFloat, randFloatSpread, smoothstep } = THREE.MathUtils;
const ZERO = new THREE.Vector2();
const BOAT_SATURATION = 2.37;
const BOAT_BRIGHTNESS = 1.63;
const RIDE_BEHIND = 0.55;
const RIDE_SHORE_GAP = 1.5;
const RIDE_EASE = 1.2;
// taille du bateau (× l'ancienne longueur 0.64)
const BOAT_SIZE = 0.7;
// vitesses (unités/s) : sur le chemin de la baleine (plus lent qu'elle), en balade libre ; accélération
const BOAT_PATH_SPEED = 0.3;
const BOAT_ROAM_SPEED = 0.26;
const BOAT_ACCEL = 1.6;
// écart minimal avec la baleine et visée devant sur le chemin (× longueur)
const BOAT_GAP = 1.15;
const BOAT_LOOK = 1.5;
const BOAT_TRAIL = 2.4;
const BOAT_CHASE_SPEED = 0.6;
const BOAT_CATCH = 0.8;
const hsl = { h: 0, s: 0, l: 0 };

export default class Boat {
  constructor({ water, length = 0.64 * BOAT_SIZE, turnRate = 1.3, draft = 0.08 }) {
    this.water = water;
    this.length = length;
    this.halfWidth = length * 0.2;
    this.gap = length * BOAT_GAP;
    this.trail = length * BOAT_TRAIL;
    this.obstacles = [];
    this.route = null;
    this.routeU = null;
    this.wander = 0;
    this.info = { x: 0, z: 0, speed: 0 };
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
      this.halfWidth = (size.x * scale) / 2;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale - this.height * draft, -center.z * scale);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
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

  get chaser() {
    if (!this.body.visible || this.state === "waiting") return null;
    return Object.assign(this.info, {
      x: this.position.x,
      z: this.position.y,
      speed: this.velocity,
    });
  }

  update(delta, { progress, filling, sink, whale, lead }) {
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

    const shown = this.state === "riding" ? this.updateRide() : this.updateRoam(delta, sink > 0 ? null : whale, lead, sink);
    this.body.visible = shown && sink < 1;
    if (!this.body.visible) return;
    this.rise = Math.max(0, this.rise - delta / 0.6);
    this.place(delta, sink);
  }

  reset() {
    this.state = "waiting";
    this.body.visible = false;
    this.routeU = null;
    this.velocity = 0;
    this.yawRate = 0;
    this.rise = 1;
  }

  launch(progress) {
    this.snap = true;
    this.rise = 1;
    this.velocity = 0;
    this.yawRate = 0;
    this.routeU = null;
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
        if (this.laneBlocked(lane, start, release)) continue;
        this.ride = { lane, start, release };
        this.heading.copy(this.water.dir);
        this.state = "riding";
        return;
      }
    }
    if (this.route?.ok) {
      this.routeU = Math.random();
      this.route.pointAt(this.routeU, this.position);
      this.route.tangentAt(this.routeU, this.heading);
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

  laneBlocked(lane, start, release) {
    return this.obstacles.some((o) => {
      const offset = new THREE.Vector2(o.x, o.z).sub(this.center);
      const along = offset.dot(this.water.dir);
      const across = offset.dot(this.water.side);
      const clear = o.radius + this.halfWidth + this.length * 0.15;
      return Math.abs(across - lane) < clear && along > start - this.length && along < release + this.length * 3;
    });
  }

  pace(route, lead) {
    if (!lead) return BOAT_PATH_SPEED;
    const ahead = route.wrap(lead.u - this.routeU) * route.length;
    if (route.length - ahead < this.trail) return BOAT_PATH_SPEED * 0.3;
    return clamp(lead.speed + (ahead - this.trail) * BOAT_CATCH, 0, BOAT_CHASE_SPEED);
  }

  updateRoam(delta, whale, lead, sink) {
    const position = this.position;
    const desired = new THREE.Vector2();
    const route = this.route?.ok ? this.route : null;
    let top = BOAT_ROAM_SPEED;
    if (route) {
      this.routeU = this.routeU === null ? route.closest(position.x, position.y) : route.closest(position.x, position.y, this.routeU);
      const target = route.pointAt(this.routeU + (this.length * BOAT_LOOK) / route.length);
      desired.copy(target).sub(position).normalize();
      top = this.pace(route, lead);
    } else {
      this.routeU = null;
      this.wander = clamp(this.wander + randFloatSpread(3) * delta, -1, 1);
      desired.copy(this.heading).rotateAround(ZERO, this.wander);
    }
    if (whale) {
      const away = new THREE.Vector2(position.x - whale.x, position.y - whale.z);
      const distance = away.length();
      const front = this.heading.dot(away) < 0;
      if (front && distance < this.gap * 1.5) top *= smoothstep(distance, this.gap, this.gap * 1.5);
    }
    shoreForce(position, this.length, (point) => this.inWater(point), desired.multiplyScalar(1.5));
    obstacleForce(position, this.heading, this.obstacles, this.halfWidth + this.length * 0.1, this.length * 1.3, desired);

    const angle = signedAngle(this.heading, desired);
    const steer = sink > 0 ? 0 : clamp(angle * 1.5, -this.turnRate, this.turnRate);
    this.yawRate = damp(this.yawRate, steer, 3, delta);
    this.heading.rotateAround(ZERO, this.yawRate * delta);

    const cruise = top * (0.4 + 0.6 * Math.max(0, Math.cos(angle)));
    this.velocity = damp(this.velocity, sink > 0 ? 0 : cruise, BOAT_ACCEL, delta);

    const before = position.clone();
    const next = position.clone().addScaledVector(this.heading, this.velocity * delta);
    if (this.afloat(next, this.heading)) position.copy(next);
    else {
      this.velocity *= 0.7;
      const free = freeHeading(position, this.heading, this.length * 0.3, (point) => this.afloat(point, this.heading));
      const away = free ?? (route ? route.middle : this.center).clone().sub(position);
      const turn = signedAngle(this.heading, away);
      this.heading.rotateAround(ZERO, clamp(turn, -1, 1) * Math.min(1, delta * 4));
      this.yawRate = 0;
    }

    pushOut(position, this.heading, Math.max(0, this.length * 0.5 - this.halfWidth), this.halfWidth + this.length * 0.05, this.obstacles);
    if (whale) {
      const away = new THREE.Vector2(position.x - whale.x, position.y - whale.z);
      const gap = away.length();
      if (gap < this.gap && gap > 1e-6) position.addScaledVector(away, (this.gap - gap) / gap);
    }
    if (!this.inWater(position)) position.copy(before);
    return true;
  }

  afloat(point, heading) {
    const reach = this.length * 0.45;
    return this.inWater(point) && this.water.inPool(point.x + heading.x * reach, point.y + heading.y * reach, 0.02);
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
