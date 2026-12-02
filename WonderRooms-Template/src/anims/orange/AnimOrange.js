import * as THREE from "three";
import Monster from "./Monster.js";
import { Timeline, bump, easeInOutCubic, easeInOutSine, easeOutBack, segment } from "../shared/Motion.js";

const DURATION_IN = 5.5;
const DURATION_OUT = 4.2;
const REVEAL_END = 0.14;
const SETTLE_END = 0.24;
const SLIDE_START = 0.2;
const SLIDE_END = 0.62;
const CROUCH_LEAD = 0.04;
const HOP_COUNT = 3;
const HOP_HEIGHT = 0.32;
const CROUCH = 0.2;
const CROUCH_WIDTH = 0.2;
const LEAN = 0.2;
const SPREAD_STAGGER = 0.07;
const SPREAD_OVERSHOOT = 1.4;
const TINT_START = 0.68;
const HIDDEN_MARGIN_RATIO = 0.28;
const WIDTH_RATIO = 0.2;
const HEIGHT_RATIO = 0.36;
const TINT_STRENGTH = 0.82;
const BLINK_PERIOD = 3.4;
const BLINK_LENGTH = 0.16;

const { lerp } = THREE.MathUtils;

export default class AnimOrange {
  constructor({ mountain, sectionId, camera }) {
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });
    this.spread = 0;
    this.tintAmount = 0;
    this.time = 0;
    this.tint = new THREE.Color();

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      if (!bounds || !terrain) return;

      const size = Math.min(bounds.xMax - bounds.xMin, bounds.zMax - bounds.zMin);
      if (size <= 0) return;
      this.mountain = mountain;
      this.size = size;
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
      this.hops = planHops(mountain, this.hidden, this.center, size);

      this.monster = new Monster();
      this.monster.group.position.copy(this.hidden);
      this.monster.group.rotation.order = "YXZ";
      this.monster.group.rotation.y = Math.atan2(-away.x, -away.z);
      this.baseScale = new THREE.Vector3(size * WIDTH_RATIO, size * HEIGHT_RATIO, size * WIDTH_RATIO);
      this.monster.group.scale.copy(this.baseScale);
      this.monster.lookAt(0, 1);
      this.monster.setReveal(0);
      this.tint.copy(this.monster.body.material.color);
      this.materials = mountain.getSectionMaterials(sectionId).map((material) => ({
        material,
        original: material.color.clone(),
      }));
      mountain.group.add(this.monster.group);
    });
  }

  setActive(active) {
    this.active = active;
  }

  update(delta) {
    if (!this.monster) return;
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    const progress = this.timeline.value;
    this.time += delta;

    const { monster } = this;
    const group = monster.group;
    const reveal = segment(progress, 0, REVEAL_END);
    monster.setReveal(Math.min(easeOutBack(reveal, 1.2), 1));
    const settle = segment(progress, REVEAL_END * 0.6, SETTLE_END);
    const wobble = Math.sin(settle * Math.PI * 3) * (1 - settle) * 0.22 * Math.min(reveal * 3, 1);

    const travel = segment(progress, SLIDE_START, SLIDE_END) * HOP_COUNT;
    const hop = Math.min(Math.floor(travel), HOP_COUNT - 1);
    const air = travel - hop;
    const along = (hop + easeInOutSine(air)) / HOP_COUNT;
    let crouch = Math.max(0, 1 - Math.min(air, 1 - air) / CROUCH_WIDTH);
    if (progress < SLIDE_START) crouch = easeInOutSine(segment(progress, SLIDE_START - CROUCH_LEAD, SLIDE_START));
    if (progress > SLIDE_END) crouch = 1 - easeInOutSine(segment(progress, SLIDE_END, SLIDE_END + CROUCH_LEAD));
    const airborne = progress > SLIDE_START && progress < SLIDE_END ? bump(air) : 0;

    const position = group.position;
    const { ground, clearance } = this.hops;
    position.lerpVectors(this.hidden, this.center, along);
    position.y = lerp(ground[hop], ground[hop + 1], easeInOutSine(air)) + airborne * (HOP_HEIGHT * this.size + clearance[hop]);
    const breathe = 0.025 * Math.sin(this.time * 2.2);
    const stretch = wobble - CROUCH * crouch + 0.12 * airborne + breathe;
    group.scale.set(
      this.baseScale.x * (1 - stretch * 0.5),
      this.baseScale.y * (1 + stretch),
      this.baseScale.z * (1 - stretch * 0.5),
    );
    group.rotation.x = airborne > 0 ? LEAN * 0.5 * (Math.sin(Math.PI * 2 * air) + airborne) : 0;

    const spread = segment(progress, SLIDE_END - 0.02, 1);
    if (spread !== this.spread) {
      this.spread = spread;
      monster.setSpread(spread, { stagger: SPREAD_STAGGER, overshoot: SPREAD_OVERSHOOT });
    }
    const tintAmount = easeInOutCubic(segment(progress, TINT_START, 1));
    if (tintAmount !== this.tintAmount) {
      this.tintAmount = tintAmount;
      for (const { material, original } of this.materials) {
        material.color.copy(original).lerp(this.tint, tintAmount * TINT_STRENGTH);
      }
    }

    const gaze = 1 - easeInOutSine(segment(progress, SLIDE_START - 0.05, SLIDE_START + 0.05))
      + easeInOutSine(segment(progress, SLIDE_END, SLIDE_END + 0.1));
    monster.lookAt(Math.sin(this.time * 0.9) * 0.9 * Math.min(gaze, 1), lerp(1.4, 1, spread));
    monster.setBlink(bump(segment(this.time % BLINK_PERIOD, 0, BLINK_LENGTH)));
    if (reveal > 0) monster.setWobble(this.time);
  }

  dispose() {
    this.disposed = true;
    if (!this.monster) return;
    for (const { material, original } of this.materials) material.color.copy(original);
    this.monster.dispose();
    this.monster = null;
  }
}

function planHops(mountain, from, to, size) {
  const point = new THREE.Vector3();
  const ground = [];
  for (let hop = 0; hop <= HOP_COUNT; hop++) {
    point.lerpVectors(from, to, hop / HOP_COUNT);
    ground.push(mountain.heightAt(point.x, point.z));
  }
  const clearance = [];
  for (let hop = 0; hop < HOP_COUNT; hop++) {
    let needed = 0;
    for (let sample = 1; sample < 16; sample++) {
      const air = sample / 16;
      point.lerpVectors(from, to, (hop + easeInOutSine(air)) / HOP_COUNT);
      const line = lerp(ground[hop], ground[hop + 1], easeInOutSine(air));
      const arc = bump(air);
      needed = Math.max(needed, (mountain.heightAt(point.x, point.z) - line) / Math.max(arc, 0.05) - HOP_HEIGHT * size);
    }
    clearance.push(needed + size * 0.04);
  }
  return { ground, clearance };
}

function distanceToEdge(origin, direction, min, max) {
  if (direction === 0) return Infinity;
  return ((direction > 0 ? max : min) - origin) / direction;
}
