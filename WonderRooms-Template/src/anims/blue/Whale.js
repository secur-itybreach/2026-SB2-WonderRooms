import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const LEVEL_KERNEL = [[-1, 1], [-0.5, 2], [0, 3], [0.5, 2], [1, 1]];
const LEVEL_WEIGHT = LEVEL_KERNEL.reduce((sum, [, weight]) => sum + weight, 0);

export default class Whale {
  constructor({
    file,
    mountain,
    sectionId,
    length = 0.6,
    arcDuration = 4,
    pause = [1.5, 3.5],
    peak = 0,
    surfaceAt = null,
    canSwim = null,
  }) {
    this.mountain = mountain;
    this.surfaceAt = surfaceAt ?? ((x, z) => mountain.heightAt(x, z));
    this.canSwim = canSwim;
    this.sectionId = sectionId;
    this.length = length;
    this.arcDuration = arcDuration;
    this.pause = pause;

    this.arcLength = length * 2.6;
    this.depth = length * 0.6;
    this.peak = length * peak;

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.visible = false;
    this.group.add(this.body);

    this.state = "waiting";
    this.timer = 0.5;
    this.speed = 1;
    this.progress = 0;
    this.path = null;
    this.paths = null;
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
        child.receiveShadow = true;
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
    this.dropMatrix = new THREE.Matrix4();
    this.blowhole = new THREE.Vector3(0, this.length * 0.14, this.length * 0.32);
  }

  get surfacing() {
    return this.state === "arc" ? this.body.position : null;
  }

  update(delta, water) {
    this.updateSplashes(delta);
    this.updateSpray(delta);
    if (!this.loaded) return;
    if (!water) return;

    if (this.state === "waiting") {
      this.timer -= delta;
      if (water.active && water.progress >= 1 && this.timer <= 0) this.startArc();
      return;
    }

    this.speed = THREE.MathUtils.damp(this.speed, water.active ? 1 : 2.5, 3, delta);
    this.progress += (delta / this.arcDuration) * this.speed;
    if (this.progress >= 1) {
      this.body.visible = false;
      this.state = "waiting";
      this.timer = THREE.MathUtils.randFloat(...this.pause);
      return;
    }

    for (const crossing of this.path.crossings) {
      if (!crossing.done && this.progress >= crossing.at) {
        crossing.done = true;
        const point = this.pointAt(crossing.at);
        point.x += this.path.direction.x * crossing.shift;
        point.z += this.path.direction.y * crossing.shift;
        this.splash(point);
      }
    }
    this.place(this.progress);
    if (water.active && this.progress > 0.42 && this.progress < 0.62) this.emitSpray(delta);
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

  startArc() {
    this.paths ??= this.findPaths();
    if (this.paths.length === 0) {
      this.timer = 2;
      return;
    }
    const { center, direction } = this.paths[Math.floor(Math.random() * this.paths.length)];
    const sign = Math.random() < 0.5 ? 1 : -1;
    const ratio = (this.depth - this.length * 0.2) / (this.depth + this.peak);
    const enter = Math.asin(THREE.MathUtils.clamp(ratio, -1, 1)) / Math.PI;
    const tip = this.length * 0.4;
    this.path = {
      center,
      direction: direction.clone().multiplyScalar(sign),
      crossings: [
        { at: enter, shift: tip },
        { at: 1 - enter, shift: -tip },
      ],
    };
    this.progress = 0;
    this.speed = 1;
    this.state = "arc";
    this.body.visible = true;
    this.place(0);
  }

  pointAt(t) {
    const { center, direction } = this.path;
    const along = (t - 0.5) * this.arcLength;
    const x = center.x + direction.x * along;
    const z = center.y + direction.y * along;
    const offset = -this.depth + (this.depth + this.peak) * Math.sin(Math.PI * t);
    return new THREE.Vector3(x, this.levelAt(x, z) + offset, z);
  }

  levelAt(x, z) {
    const { direction } = this.path;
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

  findPaths() {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    if (!bounds) return [];
    const half = this.arcLength / 2;
    const margin = this.length * 0.5;
    const step = this.length * 0.25;
    const candidates = [];

    for (let x = bounds.xMin + margin; x <= bounds.xMax - margin; x += step) {
      for (let z = bounds.zMin + margin; z <= bounds.zMax - margin; z += step) {
        let best = null;
        for (let k = 0; k < 8; k++) {
          const angle = (k / 8) * Math.PI;
          const direction = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
          const endX = Math.abs(direction.x) * half + this.length * 0.5;
          const endZ = Math.abs(direction.y) * half + this.length * 0.5;
          if (x - endX < bounds.xMin || x + endX > bounds.xMax) continue;
          if (z - endZ < bounds.zMin || z + endZ > bounds.zMax) continue;
          let min = Infinity;
          let max = -Infinity;
          let swimmable = true;
          for (let i = 0; i <= 8; i++) {
            const along = (i / 8 - 0.5) * this.arcLength;
            const px = x + direction.x * along;
            const pz = z + direction.y * along;
            if (this.canSwim && !this.canSwim(px, pz)) swimmable = false;
            const h = this.mountain.heightAt(px, pz);
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
          if (!swimmable) continue;
          if (!best || max - min < best.variation) {
            best = { center: new THREE.Vector2(x, z), direction, variation: max - min };
          }
        }
        if (best) candidates.push(best);
      }
    }

    candidates.sort((a, b) => a.variation - b.variation);
    const flat = candidates.filter((c) => c.variation < this.length * 0.2);
    return candidates.slice(0, THREE.MathUtils.clamp(flat.length, 8, 20));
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
