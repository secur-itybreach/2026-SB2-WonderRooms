import * as THREE from "three";
import Monster from "./Monster.js";

const DURATION = 5.5;
const REVEAL_END = 0.24;
const SLIDE_END = 0.65;
const HIDDEN_MARGIN_RATIO = 0.28;
const WIDTH_RATIO = 0.2;
const HEIGHT_RATIO = 0.36;
const TINT_STRENGTH = 0.82;

const { clamp, smoothstep } = THREE.MathUtils;

export default class AnimOrange {
  constructor({ mountain, sectionId, camera }) {
    this.active = false;
    this.disposed = false;
    this.progress = 0;
    this.spread = 0;
    this.elapsed = 0;
    this.tint = new THREE.Color();

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      if (!bounds || !terrain) return;

      const size = Math.min(bounds.xMax - bounds.xMin, bounds.zMax - bounds.zMin);
      if (size <= 0) return;
      this.mountain = mountain;
      this.center = new THREE.Vector3(
        (bounds.xMin + bounds.xMax) / 2, 0, (bounds.zMin + bounds.zMax) / 2,
      );
      const viewpoint = mountain.group.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
      const away = this.center.clone().sub(viewpoint).setY(0);
      if (away.lengthSq() === 0) away.copy(camera.up).setY(0);
      away.normalize();
      const edgeDistance = Math.min(
        distanceToEdge(this.center.x, away.x, terrain.xMin, terrain.xMax),
        distanceToEdge(this.center.z, away.z, terrain.zMin, terrain.zMax),
      );
      this.hidden = this.center.clone().addScaledVector(away, edgeDistance + size * HIDDEN_MARGIN_RATIO);
      this.hidden.y = mountain.heightAt(this.hidden.x, this.hidden.z);

      this.monster = new Monster();
      this.monster.group.position.copy(this.hidden);
      this.monster.group.rotation.y = Math.atan2(-away.x, -away.z);
      this.monster.group.scale.set(size * WIDTH_RATIO, size * HEIGHT_RATIO, size * WIDTH_RATIO);
      this.monster.lookAt(0, 1);
      this.monster.setReveal(0);
      this.tint.copy(this.monster.body.material.color);
      this.materials = mountain.getSectionMaterials(sectionId).map((material) => ({
        material,
        original: material.color.clone(),
      }));
      mountain.group.add(this.monster.group);
      this.lastUpdate = performance.now();
    });
  }

  setActive(active) {
    if (this.active === active) return;
    this.active = active;
    this.lastUpdate = performance.now();
  }

  update(delta) {
    const now = performance.now();
    if (!this.monster) return;
    const timelineDelta = Math.max(delta, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    if (!this.active && this.progress === 0) return;

    const direction = this.active ? 1 : -1;
    this.progress = clamp(this.progress + direction * timelineDelta / DURATION, 0, 1);
    const reveal = smoothstep(this.progress, 0, REVEAL_END);
    const slide = smoothstep(this.progress, REVEAL_END, SLIDE_END);
    const spread = smoothstep(this.progress, SLIDE_END, 1);

    const { monster } = this;
    const position = monster.group.position;
    if (slide === 1) position.copy(this.center);
    else position.lerpVectors(this.hidden, this.center, slide);
    position.y = this.mountain.heightAt(position.x, position.z);
    monster.setReveal(reveal);
    if (spread !== this.spread) {
      this.spread = spread;
      monster.setSpread(spread);
      monster.lookAt(0, 1);
      for (const { material, original } of this.materials) {
        material.color.copy(original).lerp(this.tint, spread * TINT_STRENGTH);
      }
    }
    if (reveal > 0) {
      this.elapsed += delta;
      monster.setWobble(this.elapsed);
    }
  }

  dispose() {
    this.disposed = true;
    if (!this.monster) return;
    for (const { material, original } of this.materials) material.color.copy(original);
    this.monster.dispose();
    this.monster = null;
  }
}

function distanceToEdge(origin, direction, min, max) {
  if (direction === 0) return Infinity;
  return ((direction > 0 ? max : min) - origin) / direction;
}
