import * as THREE from "three";
import { Timeline, segment, easeOutQuad, smootherstep } from "../shared/Motion.js";
import WaterEffect from "./WaterEffect.js";
import Whale from "./Whale.js";

const WAVE_HEIGHT = 0.45;

export default class AnimBlue {
  constructor({ mountain, sectionId, color = "#3a86e8" }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.color = color;
    this.active = false;
    this.disposed = false;
    this.ready = false;
    this.time = 0;
    this.warmFrames = 0;
    this.timeline = new Timeline({ durationIn: 3, durationOut: 2.4 });
    this.waveHeight = WAVE_HEIGHT;

    this.whale = new Whale({ file: "whale.glb", mountain, sectionId, surfaceAt: (x, z) => this.surfaceAt(x, z) });
    mountain.group.add(this.whale.group);

    mountain.ready.then(() => {
      if (!this.disposed) this.build();
    });
  }

  setActive(active) {
    this.active = active;
  }

  build() {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    const terrain = this.mountain.getTerrainBounds();
    if (!bounds || !terrain || bounds.xMin >= bounds.xMax || bounds.zMin >= bounds.zMax) return;

    const center = new THREE.Vector2((bounds.xMin + bounds.xMax) / 2, (bounds.zMin + bounds.zMax) / 2);
    const direction = new THREE.Vector2((terrain.xMin + terrain.xMax) / 2, (terrain.zMin + terrain.zMax) / 2).sub(center);
    if (direction.lengthSq() < 1e-6) direction.set(-1, 0);
    direction.normalize();

    this.water = new WaterEffect({
      mountain: this.mountain,
      sectionId: this.sectionId,
      direction,
      color: this.color,
      waveHeight: WAVE_HEIGHT,
    });

    this.ready = true;
    this.warmFrames = 2;
    this.water.engage(true);
  }

  surfaceAt(x, z) {
    return this.water ? this.water.surfaceAt(x, z) : this.mountain.heightAt(x, z) ?? 0;
  }

  update(delta) {
    this.time += delta;
    this.whale.update(delta, this.ready ? { active: this.active, progress: this.timeline.value } : null);
    if (!this.ready) return;

    this.timeline.update(this.active, delta);
    const progress = this.timeline.value;
    this.waveHeight = THREE.MathUtils.damp(this.waveHeight, this.active ? WAVE_HEIGHT : WAVE_HEIGHT * 0.35, 4, delta);

    const u = this.water.uniforms;
    u.uTime.value = this.time;
    u.uFront.value = this.water.frontAt(easeOutQuad(progress));
    u.uWaveHeight.value = this.waveHeight;
    u.uCrestFoam.value = smootherstep(segment(this.waveHeight / WAVE_HEIGHT, 0.4, 0.9));

    if (this.warmFrames > 0) {
      this.warmFrames--;
      return;
    }
    this.water.engage(progress > 0);
  }

  dispose() {
    this.disposed = true;
    this.whale.dispose();
    this.water?.dispose();
  }
}
