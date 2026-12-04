import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { signedAngle } from "./Steer.js";

const LEVEL_KERNEL = [[-1, 1], [-0.5, 2], [0, 3], [0.5, 2], [1, 1]];
const LEVEL_WEIGHT = LEVEL_KERNEL.reduce((sum, [, weight]) => sum + weight, 0);
const { clamp, damp, lerp, randFloat } = THREE.MathUtils;
// vitesse de nage le long du chemin (unités/s)
const WHALE_SPEED = 0.42;
// profondeur de nage, plongée et hauteur du saut (× longueur)
const WHALE_SWIM_DEPTH = 0.07;
const WHALE_DIVE_DEPTH = 0.6;
const WHALE_BREACH_PEAK = 0.3;
// rythme : sauts (secondes), durée d'un saut, plongée minimale
const WHALE_BREACH_EVERY = [6, 10];
const WHALE_BREACH_TIME = 2.8;
const WHALE_DIVE_MIN = 1.2;
// ondulation de la queue
const WHALE_WIGGLE = 0.07;
// bord : distance au rivage (× longueur) et angle (cap · normale sortante) qui font plonger
const WHALE_SHORE_NEAR = 0.75;
const WHALE_SHORE_FACING = 0.6;
// bateau devant : plonge dessous sous cette distance (× écart du bateau) et dans ce cône (cos de l'angle)
const WHALE_UNDER_BOAT = 1.3;
const WHALE_UNDER_CONE = 0.7;

export default class Whale {
  constructor({ file, mountain, length = 0.6, surfaceAt = null, canSwim = null }) {
    this.mountain = mountain;
    this.surfaceAt = surfaceAt ?? ((x, z) => mountain.heightAt(x, z));
    this.canSwim = canSwim ?? (() => true);
    this.length = length;
    this.route = null;
    this.shoreDive = null;

    this.arcLength = length * 2.6;
    this.depth = length * WHALE_DIVE_DEPTH;
    this.peak = length * WHALE_BREACH_PEAK;
    this.swimLevel = -length * WHALE_SWIM_DEPTH;
    const ratio = (this.depth + this.swimLevel) / (this.depth + this.peak);
    this.breachFrom = Math.asin(clamp(ratio, -1, 1)) / Math.PI;

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.visible = false;
    this.group.add(this.body);

    this.state = "hidden";
    this.timer = 0.5;
    this.progress = 0;
    this.path = null;
    this.u = 0;
    this.position = new THREE.Vector2();
    this.heading = new THREE.Vector2(1, 0);
    this.tangent = new THREE.Vector2();
    this.velocity = 0;
    this.yawRate = 0;
    this.offset = -this.depth;
    this.dive = 0;
    this.phase = 0;
    this.pitch = 0;
    this.prey = null;
    this.mover = null;
    this.preyInfo = { x: 0, z: 0, speed: 0 };
    this.goal = new THREE.Quaternion();
    this.createSplashes();
    this.createSpray();

    new GLTFLoader().load(file, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = length / size.z;
      model.scale.setScalar(scale);
      model.position.copy(center).multiplyScalar(-scale);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
      });
      const pivot = new THREE.Group();
      pivot.rotation.y = Math.PI;
      pivot.add(model);
      this.body.add(pivot);
      this.loaded = true;
    });
  }

  createSplashes() {
    this.splashGeometry = new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2);
    this.splashes = Array.from({ length: 4 }, () => {
      const mesh = new THREE.Mesh(
        this.splashGeometry,
        new THREE.MeshBasicMaterial({ color: "#eef8ff", transparent: true, depthWrite: false }),
      );
      mesh.visible = false;
      mesh.userData.age = 0;
      this.group.add(mesh);
      return mesh;
    });
  }

  createSpray() {
    this.sprayMax = 420;
    this.spray = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: "#f4fbff",
        emissive: "#cfe8ff",
        emissiveIntensity: 0.4,
        roughness: 0.25,
      }),
      this.sprayMax,
    );
    this.spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spray.frustumCulled = false;
    this.spray.count = 0;
    this.group.add(this.spray);
    this.drops = [];
    this.dropsToEmit = 0;
    this.blow = 0;
    this.dropMatrix = new THREE.Matrix4();
    this.blowhole = new THREE.Vector3(0, this.length * 0.14, this.length * 0.32);
  }

  get submerged() {
    return this.state === "swim" && this.offset < -this.depth * 0.5;
  }

  update(delta, water) {
    this.updateSplashes(delta);
    this.updateSpray(delta);
    this.prey = null;
    this.mover = null;
    if (!this.loaded || !this.route?.ok) return;
    if (!water || water.progress === 0) {
      this.hide(0.5);
      return;
    }

    if (this.state === "hidden") {
      this.timer -= delta;
      if (water.active && water.progress >= 1 && this.timer <= 0) this.appear(water.boat);
      if (this.state === "hidden") return;
    }

    if (this.state === "breach") this.updateBreach(delta, water.active);
    else this.updateSwim(delta, water);
    if (this.state === "hidden") return;

    if (this.blow > 0) {
      this.blow -= delta;
      if (water.active) this.emitSpray(delta);
    }

    this.mover = Object.assign(this.preyInfo, {
      x: this.position.x,
      z: this.position.y,
      speed: this.velocity,
    });
    if (this.offset > -this.depth * 0.5 || this.state === "breach") this.prey = this.mover;
  }

  hide(timer) {
    this.state = "hidden";
    this.timer = timer;
    this.body.visible = false;
    this.velocity = 0;
    this.yawRate = 0;
    this.offset = -this.depth;
    this.dive = 0;
  }

  findShoreDives() {
    const { samples, tangents } = this.route;
    const reach = this.length * WHALE_SHORE_NEAR;
    const outward = new THREE.Vector2();
    return samples.map((point, i) => {
      outward.set(0, 0);
      for (let k = 0; k < 16; k++) {
        const angle = (k / 16) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        if (this.canSwim(point.x + dx * reach, point.y + dz * reach)) continue;
        outward.x += dx;
        outward.y += dz;
      }
      if (outward.lengthSq() === 0) return false;
      return tangents[i].dot(outward.normalize()) > WHALE_SHORE_FACING;
    });
  }

  appear(boat) {
    const route = this.route;
    this.shoreDive ??= this.findShoreDives();
    let best = Math.random();
    if (boat) {
      let bestDistance = -1;
      for (let i = 0; i < 40; i++) {
        const u = i / 40;
        const point = route.pointAt(u);
        const distance = Math.hypot(point.x - boat.x, point.y - boat.z);
        if (distance > bestDistance && !this.shoreDive[route.indexAt(u)]) {
          bestDistance = distance;
          best = u;
        }
      }
    }
    this.u = best;
    route.pointAt(this.u, this.position);
    route.tangentAt(this.u, this.heading);
    this.offset = -this.depth;
    this.velocity = WHALE_SPEED * 0.5;
    this.yawRate = 0;
    this.dive = 0;
    this.breachTimer = randFloat(...WHALE_BREACH_EVERY) * 0.5;
    this.blow = 0;
    this.surfaced = false;
    this.state = "swim";
    this.snap = true;
    this.body.visible = true;
  }

  updateSwim(delta, { active, boat, gap = this.length }) {
    const leaving = !active;
    const p = this.position;
    let target = this.swimLevel;

    if (leaving) {
      target = -this.depth * 1.4;
      this.velocity = damp(this.velocity, WHALE_SPEED * 0.4, 2, delta);
    } else {
      this.breachTimer -= delta;
      const distance = boat ? Math.hypot(boat.x - p.x, boat.z - p.y) : Infinity;
      const ahead =
        distance < gap * WHALE_UNDER_BOAT &&
        this.heading.x * (boat.x - p.x) + this.heading.y * (boat.z - p.y) > distance * WHALE_UNDER_CONE;
      if (this.shoreDive[this.route.indexAt(this.u)] || ahead) this.dive = Math.max(this.dive, WHALE_DIVE_MIN);
      if (this.dive > 0) {
        this.dive -= delta;
        target = -this.depth;
        if (this.dive <= 0) this.blow = 0.5;
      }
      this.velocity = damp(this.velocity, WHALE_SPEED, 2, delta);

      const level = this.offset > this.swimLevel - this.length * 0.05;
      if (this.breachTimer <= 0 && this.dive <= 0 && level) {
        if (!this.tryBreach(boat, gap)) this.breachTimer = 1;
        if (this.state === "breach") return;
      }
    }

    this.u = this.route.wrap(this.u + (this.velocity * delta) / this.route.length);
    this.follow(delta);

    const previous = this.offset;
    this.offset = damp(this.offset, target, this.dive > 0 || leaving ? 2.2 : 1.6, delta);
    if (!this.surfaced && this.offset > this.swimLevel - this.length * 0.08) {
      this.surfaced = true;
      this.blow = 0.6;
      this.splash(new THREE.Vector3(p.x, 0, p.y));
    }
    if (leaving && this.offset < -this.depth * 1.25) {
      this.hide(0.5);
      return;
    }
    this.placeSwim(delta, (this.offset - previous) / Math.max(delta, 1e-4));
  }

  follow(delta) {
    this.route.pointAt(this.u, this.position);
    this.route.tangentAt(this.u, this.tangent);
    const turn = signedAngle(this.heading, this.tangent);
    this.yawRate = damp(this.yawRate, turn / Math.max(delta, 1e-4), 6, delta);
    this.heading.copy(this.tangent);
  }

  tryBreach(boat, gap) {
    const t0 = this.breachFrom;
    const route = this.route;
    const span = ((1 - 2 * t0) * this.arcLength) / route.length;
    const point = new THREE.Vector2();
    for (let i = 0; i <= 10; i++) {
      const u = this.u + (span * i) / 10;
      if (this.shoreDive[route.indexAt(u)]) return false;
      route.pointAt(u, point);
      if (boat && Math.hypot(boat.x - point.x, boat.z - point.y) < gap) return false;
    }
    const tip = this.length * 0.4;
    this.path = {
      from: this.u,
      crossings: [
        { at: t0 + 0.02, shift: tip },
        { at: 1 - t0 - 0.06, shift: -tip },
      ],
    };
    this.progress = t0;
    this.speed = 1;
    this.velocity = this.arcLength / WHALE_BREACH_TIME;
    this.state = "breach";
    return true;
  }

  routeAt(t) {
    return this.path.from + ((t - this.breachFrom) * this.arcLength) / this.route.length;
  }

  updateBreach(delta, active) {
    this.speed = damp(this.speed, active ? 1 : 2.5, 3, delta);
    this.progress += (delta / WHALE_BREACH_TIME) * this.speed;
    const end = 1 - this.breachFrom;
    if (this.progress >= end) {
      this.u = this.route.wrap(this.routeAt(end));
      this.follow(delta);
      this.offset = this.swimLevel;
      this.breachTimer = randFloat(...WHALE_BREACH_EVERY);
      this.state = "swim";
      this.snap = true;
      return;
    }

    for (const crossing of this.path.crossings) {
      if (!crossing.done && this.progress >= crossing.at) {
        crossing.done = true;
        const point = this.pointAt(crossing.at);
        const tangent = this.route.tangentAt(this.routeAt(crossing.at));
        point.x += tangent.x * crossing.shift;
        point.z += tangent.y * crossing.shift;
        this.splash(point);
      }
    }
    this.u = this.route.wrap(this.routeAt(this.progress));
    this.follow(delta);
    this.place(this.progress);
    if (active && this.progress > 0.42 && this.progress < 0.62) this.emitSpray(delta);
  }

  emitSpray(delta) {
    const size = this.length;
    this.dropsToEmit += delta * 380;
    this.body.updateMatrix();
    const origin = this.blowhole.clone().applyMatrix4(this.body.matrix);
    while (this.dropsToEmit >= 1 && this.drops.length < this.sprayMax) {
      this.dropsToEmit -= 1;
      const around = Math.random() * Math.PI * 2;
      const tilt = Math.random() ** 1.5 * 0.22;
      const speed = THREE.MathUtils.randFloat(3.0, 4.3) * size;
      const velocity = new THREE.Vector3(
        Math.sin(tilt) * Math.cos(around),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(around),
      ).multiplyScalar(speed);
      const jitter = new THREE.Vector3().randomDirection().multiplyScalar(size * 0.02);
      this.drops.push({
        position: origin.clone().add(jitter),
        velocity,
        age: 0,
        life: THREE.MathUtils.randFloat(1.0, 1.6),
        size: THREE.MathUtils.randFloat(0.018, 0.034) * size,
      });
    }
    if (this.drops.length >= this.sprayMax) this.dropsToEmit = 0;
  }

  updateSpray(delta) {
    const gravity = 5 * this.length;
    const drag = Math.exp(-1.3 * delta);
    let alive = 0;
    for (const drop of this.drops) {
      drop.age += delta;
      drop.velocity.y -= gravity * delta;
      drop.velocity.multiplyScalar(drag);
      drop.position.addScaledVector(drop.velocity, delta);
      const t = drop.age / drop.life;
      const surface = this.surfaceAt(drop.position.x, drop.position.z);
      if (t >= 1 || (drop.velocity.y < 0 && drop.position.y < surface)) continue;

      const fade = t < 0.1 ? t / 0.1 : 1 - ((t - 0.1) / 0.9) ** 2;
      const scale = drop.size * (0.6 + 1.4 * t) * fade;
      this.dropMatrix.makeScale(scale, scale, scale).setPosition(drop.position);
      this.spray.setMatrixAt(alive, this.dropMatrix);
      this.drops[alive++] = drop;
    }
    this.drops.length = alive;
    this.spray.count = alive;
    if (alive > 0) this.spray.instanceMatrix.needsUpdate = true;
  }

  pointAt(t) {
    const u = this.routeAt(t);
    const { x, y: z } = this.route.pointAt(u);
    const offset = -this.depth + (this.depth + this.peak) * Math.sin(Math.PI * t);
    return new THREE.Vector3(x, this.levelAt(x, z, this.route.tangentAt(u)) + offset, z);
  }

  levelAt(x, z, direction) {
    const reach = this.length * 0.5;
    let sum = 0;
    for (const [k, weight] of LEVEL_KERNEL) {
      sum += weight * this.surfaceAt(x + direction.x * reach * k, z + direction.y * reach * k);
    }
    return sum / LEVEL_WEIGHT;
  }

  place(t) {
    const position = this.pointAt(t);
    const ahead = this.pointAt(Math.min(t + 0.03, 1));
    const behind = this.pointAt(Math.max(t - 0.03, 0));
    this.body.position.copy(position);
    const target = position.clone().add(ahead.sub(behind));
    this.body.lookAt(this.group.localToWorld(target));
    this.body.rotateZ(Math.sin(t * Math.PI * 2) * 0.1);
  }

  placeSwim(delta, sinkRate) {
    const { x, y: z } = this.position;
    const h = this.heading;
    const half = this.length * 0.5;
    const level = this.levelAt(x, z, h);
    const slope = (this.surfaceAt(x + h.x * half, z + h.y * half) - this.surfaceAt(x - h.x * half, z - h.y * half)) / this.length;
    const climb = clamp(sinkRate / Math.max(this.velocity, 0.15), -0.8, 0.8);
    this.pitch = damp(this.pitch, Math.atan(slope) * 0.6 + climb * 0.7, 6, delta);
    this.phase += delta * (3 + 6 * (this.velocity / WHALE_SPEED));
    const beat = Math.sin(this.phase);

    this.body.position.set(x, level + this.offset + beat * this.length * 0.01, z);
    const target = new THREE.Vector3(x + h.x, level + this.offset + Math.tan(this.pitch), z + h.y);
    const before = this.body.quaternion.clone();
    this.body.lookAt(this.group.localToWorld(target));
    this.body.rotateY(beat * WHALE_WIGGLE * (0.4 + 0.6 * (this.velocity / WHALE_SPEED)));
    this.body.rotateX(Math.cos(this.phase) * 0.05);
    this.body.rotateZ(clamp(-this.yawRate * 0.12, -0.35, 0.35));
    this.goal.copy(this.body.quaternion);
    if (this.snap) this.snap = false;
    else this.body.quaternion.copy(before).slerp(this.goal, 1 - Math.exp(-10 * delta));
  }

  splash(point) {
    const mesh =
      this.splashes.find((m) => !m.visible) ??
      this.splashes.reduce((a, b) => (a.userData.age > b.userData.age ? a : b));
    const { x, z } = point;
    const e = 0.05;
    const normal = new THREE.Vector3(
      this.surfaceAt(x - e, z) - this.surfaceAt(x + e, z),
      2 * e,
      this.surfaceAt(x, z - e) - this.surfaceAt(x, z + e),
    ).normalize();
    mesh.position.set(x, this.surfaceAt(x, z) + 0.01, z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    mesh.userData.age = 0;
    mesh.visible = true;
  }

  updateSplashes(delta) {
    const lifetime = 1.3;
    for (const mesh of this.splashes) {
      if (!mesh.visible) continue;
      mesh.userData.age += delta;
      const t = mesh.userData.age / lifetime;
      if (t >= 1) {
        mesh.visible = false;
        continue;
      }
      mesh.scale.setScalar(this.length * (0.3 + 0.9 * t));
      mesh.material.opacity = 0.75 * (1 - t) ** 2;
    }
  }

  dispose() {
    this.disposed = true;
    this.spray.dispose();
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => resources.add(material));
    });
    for (const resource of resources) resource.dispose();
    this.group.removeFromParent();
  }
}
