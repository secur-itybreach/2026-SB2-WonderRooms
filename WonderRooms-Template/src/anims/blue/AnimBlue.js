import * as THREE from "three";
import { Timeline, segment, smootherstep } from "../shared/Motion.js";
import WaterEffect from "./WaterEffect.js";
import Whale from "./Whale.js";
import Boat from "./Boat.js";
import Buoys from "./Buoys.js";
import WhalePath from "./WhalePath.js";

const DURATION_IN = 3;
const DURATION_OUT = 3.4;
const SINK_SHARE = 0.35;
const WET_BAND = 0.02;

const { damp, clamp, lerp } = THREE.MathUtils;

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
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });

    this.whale = new Whale({
      file: "whale.glb",
      mountain,
      surfaceAt: (x, z) => this.surfaceAt(x, z),
      canSwim: (x, z) => this.water?.inPool(x, z) ?? false,
      splash: (x, z, size) => this.water?.splash(x, z, size),
    });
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
    });
    this.waveTop = this.water.peakTop;
    this.sink = 0;
    this.route = new WhalePath({ water: this.water, length: this.whale.length });
    this.whale.route = this.route;
    this.buoys = new Buoys({ water: this.water, route: this.route, clearance: this.whale.length * 0.5 });
    this.mountain.group.add(this.buoys.group);
    this.boat = new Boat({ water: this.water });
    this.boat.route = this.route;
    this.boat.obstacles = this.buoys.obstacles;
    this.mountain.group.add(this.boat.group);

    this.ready = true;
    this.warmFrames = 2;
    this.water.engage(true);
  }

  surfaceAt(x, z) {
    return this.water ? this.water.surfaceAt(x, z) : this.mountain.heightAt(x, z) ?? 0;
  }

  update(delta) {
    this.time += delta;
    if (this.ready) this.updateWater(delta);
    const progress = this.timeline.value;
    const boat = this.ready ? this.boat.chaser : null;
    this.whale.update(delta, this.ready ? { active: this.active, progress, boat, gap: this.boat.gap } : null);
    if (this.ready) {
      this.boat.update(delta, {
        progress,
        filling: this.active && !this.draining,
        sink: this.sink,
        whale: this.whale.prey,
        lead: this.whale.mover,
      });
      this.buoys.update(delta, { progress, sink: this.sink, movers: [this.whale.mover, this.boat.chaser] });
    }
  }

  updateWater(delta) {
    this.timeline.update(this.active, delta);
    const progress = this.timeline.value;
    const { water } = this;
    if (!this.active && progress > 0 && !this.draining) {
      this.draining = true;
      this.drainFrom = progress;
    }
    if (this.draining && (progress === 0 || (this.active && progress >= this.drainFrom))) this.draining = false;
    const drain = this.draining ? clamp(progress / this.drainFrom, 0, 1) : 1;
    this.sink = 1 - segment(drain, 1 - SINK_SHARE, 1);
    if (!this.draining) this.front = water.frontAt(progress);
    const level = water.levelAt(segment(drain, 0, 1 - SINK_SHARE));
    if (progress === 0) this.waveTop = water.peakTop;
    const crest = this.draining ? level : this.active ? water.topAt(this.front) : water.fillLevel;
    this.waveTop = damp(this.waveTop, crest, this.draining ? 8 : 6, delta);

    const u = water.uniforms;
    u.uTime.value = this.time;
    u.uFront.value = this.front;
    u.uFill.value = level;
    u.uWet.value = lerp(level + WET_BAND, water.wetTop, smootherstep(segment(drain, 1 - SINK_SHARE, 1)));
    u.uWaveTop.value = this.waveTop;
    u.uCrestFoam.value = smootherstep(segment((this.waveTop - water.fillLevel) / (water.peakTop - water.fillLevel), 0.03, 0.2));
    water.updateSplashes(delta);
    if (this.warmFrames > 0) {
      this.warmFrames--;
      return;
    }
    water.engage(progress > 0);
  }

  dispose() {
    this.disposed = true;
    this.whale.dispose();
    this.boat?.dispose();
    this.buoys?.dispose();
    this.water?.dispose();
  }
}
