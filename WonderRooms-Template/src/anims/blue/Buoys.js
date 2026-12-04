import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { easeInQuad, easeOutBack, smootherstep } from "../shared/Motion.js";

const MODEL_URL = new URL("./assets/buoy.glb", import.meta.url).href;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
// nombre de bouées
const BUOY_COUNT = 3;
// hauteur d'une bouée (unités du projet)
const BUOY_HEIGHT = 0.275;
// part de la hauteur sous l'eau si le modèle n'a pas son origine à la ligne de flottaison
const BUOY_WATERLINE = 0.32;
// distance minimale au rivage
const BUOY_SHORE_GAP = 0.3;
// marge en plus entre une bouée et le chemin de la baleine
const BUOY_PATH_GAP = 0.06;
// durée d'apparition / tangage / rotation lente
const BUOY_RISE = 0.7;
const BUOY_TILT_REACH = 0.12;
const BUOY_SWAY = 0.08;
const BUOY_SPIN = 0.12;
// clignotement de la lampe (période en secondes)
const BUOY_BLINK = 2.6;
const UP = new THREE.Vector3(0, 1, 0);

export default class Buoys {
  constructor({ water, route = null, clearance = 0 }) {
    this.water = water;
    this.route = route;
    this.clearance = clearance;
    this.group = new THREE.Group();
    this.time = 0;
    this.height = BUOY_HEIGHT;
    this.radius = BUOY_HEIGHT * 0.25;
    this.candidates = this.findCandidates();
    this.spots = [];
    this.obstacles = [];
    this.items = [];
    this.normal = new THREE.Vector3();
    this.goal = new THREE.Quaternion();
    this.sway = new THREE.Quaternion();
    this.euler = new THREE.Euler();

    new GLTFLoader().load(MODEL_URL, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const ratio = -box.min.y / size.y;
      const waterline = ratio > 0.02 && ratio < 0.9 ? ratio : BUOY_WATERLINE;
      const scale = BUOY_HEIGHT / size.y;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -(box.min.y + waterline * size.y) * scale, -center.z * scale);
      this.radius = (Math.max(size.x, size.z) / 2) * scale;
      this.spots = this.pickSpots();
      for (const { x, y } of this.spots) this.obstacles.push({ x, z: y, radius: this.radius });

      this.items = this.spots.map((spot, i) => {
        const body = new THREE.Group();
        const copy = model.clone(true);
        const lamps = [];
        copy.traverse((child) => {
          if (!child.isMesh) return;
          child.castShadow = true;
          const material = child.material;
          if (/lamp/i.test(material?.name ?? "") || /lamp/i.test(child.name)) {
            child.material = material.clone();
            lamps.push({ material: child.material, base: child.material.emissiveIntensity ?? 1 });
          }
        });
        body.add(copy);
        body.visible = false;
        this.group.add(body);
        return {
          body,
          spot,
          lamps,
          phase: i * 2.1,
          spin: i * 2.4,
          shown: false,
          rise: 1,
          wobble: 0,
        };
      });
      this.loaded = true;
    });
  }

  findCandidates() {
    const { water } = this;
    const { xMin, xMax, zMin, zMax } = water.bounds;
    const wet = (x, z) => water.inPool(x, z, 0.04);
    const candidates = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = lerp(xMin, xMax, i / steps);
        const z = lerp(zMin, zMax, j / steps);
        if (!wet(x, z)) continue;
        let clear = true;
        for (let k = 0; k < 8 && clear; k++) {
          const angle = (k / 8) * Math.PI * 2;
          clear = wet(x + Math.cos(angle) * BUOY_SHORE_GAP, z + Math.sin(angle) * BUOY_SHORE_GAP);
        }
        if (clear) candidates.push(new THREE.Vector2(x, z));
      }
    }
    return candidates;
  }

  pickSpots() {
    const reach = this.radius + this.clearance + BUOY_PATH_GAP;
    const candidates = this.candidates.filter((c) => !this.route?.ok || this.route.distanceTo(c.x, c.y) > reach);
    if (candidates.length === 0) return [];
    const mean = candidates.reduce((sum, point) => sum.add(point), new THREE.Vector2()).divideScalar(candidates.length);
    const spots = [candidates.reduce((a, b) => (a.distanceTo(mean) > b.distanceTo(mean) ? a : b))];
    while (spots.length < BUOY_COUNT) {
      let best = null;
      let bestDistance = 0;
      for (const candidate of candidates) {
        const distance = Math.min(...spots.map((spot) => spot.distanceTo(candidate)));
        if (distance > bestDistance) {
          bestDistance = distance;
          best = candidate;
        }
      }
      if (!best || bestDistance < BUOY_SHORE_GAP) break;
      spots.push(best);
    }
    return spots;
  }

  update(delta, { progress, sink, movers = [] }) {
    this.time += delta;
    if (!this.loaded) return;
    const { water } = this;
    const { origin, uniforms } = water;
    for (const item of this.items) {
      const { x, y: z } = item.spot;
      if (progress === 0) {
        item.shown = false;
        item.rise = 1;
        item.body.visible = false;
        continue;
      }
      if (!item.shown) {
        if (sink > 0 || !water.engaged || water.behind(x + origin.x, z + origin.z) < uniforms.uFace.value) continue;
        item.shown = true;
        item.rise = 1;
        item.snap = true;
      }
      item.body.visible = sink < 1;
      if (!item.body.visible) continue;
      item.rise = Math.max(0, item.rise - delta / BUOY_RISE);

      for (const mover of movers) {
        if (!mover) continue;
        const distance = Math.hypot(mover.x - x, mover.z - z);
        const near = 1 - smoothstep(distance, this.radius * 2, this.radius * 8);
        item.wobble = Math.max(item.wobble, near * clamp(mover.speed * 2, 0, 1));
      }
      item.wobble = damp(item.wobble, 0, 0.8, delta);
      item.spin += delta * BUOY_SPIN;
      this.place(item, delta, sink);

      const pulse = smoothstep(Math.sin((this.time / BUOY_BLINK) * Math.PI * 2 + item.phase), 0.2, 0.9);
      for (const lamp of item.lamps) lamp.material.emissiveIntensity = lamp.base * (0.15 + 0.85 * pulse);
    }
  }

  place(item, delta, sink) {
    const { x, y: z } = item.spot;
    const at = (dx, dz) => this.water.surfaceAt(x + dx, z + dz);
    const r = BUOY_TILT_REACH;
    const level = at(0, 0);
    this.normal.set(at(-r, 0) - at(r, 0), 2 * r, at(0, -r) - at(0, r)).normalize();
    this.goal.setFromUnitVectors(UP, this.normal);

    const t = this.time;
    const sway = BUOY_SWAY * (1 + 1.5 * item.wobble);
    const sinking = smootherstep(clamp(sink, 0, 1));
    this.euler.set(
      sway * Math.sin(t * 1.4 + item.phase) + 0.5 * sinking,
      item.spin,
      sway * Math.sin(t * 1.1 + item.phase * 1.7) + 0.12 * item.wobble * Math.sin(t * 9 + item.phase),
    );
    this.goal.multiply(this.sway.setFromEuler(this.euler));
    if (item.snap) {
      item.body.quaternion.copy(this.goal);
      item.snap = false;
    } else {
      item.body.quaternion.slerp(this.goal, 1 - Math.exp(-5 * delta));
    }

    const bob = 0.012 * Math.sin(t * 2.3 + item.phase);
    const drop = Math.max(easeInQuad(sink) * 1.2, smootherstep(item.rise) * 0.8) * this.height;
    item.body.position.set(x, level + bob - drop, z);
    item.body.scale.setScalar(Math.max(0.001, easeOutBack(1 - item.rise)));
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
