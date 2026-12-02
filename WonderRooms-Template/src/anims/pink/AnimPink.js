import * as THREE from "three";
import Candle from "./Candle.js";
import Knife from "./Knife.js";
import Spatula from "./Spatula.js";
import Sprinkles from "./Sprinkles.js";
import { createCakeSideMaterial } from "./CakeSideMaterial.js";
import TerrainWall from "../shared/TerrainWall.js";
import { Timeline, bounces, bump, easeInCubic, easeInOutCubic, easeInOutSine, easeInQuad, easeOutBack, easeOutCubic, segment } from "../shared/Motion.js";

const DURATION_IN = 9;
const DURATION_OUT = 6;
const SPRINKLES_END = 0.22;
const CANDLE_START = 0.17;
const CANDLE_END = 0.36;
const KNIFE_SIZE = 0.52; // taille du couteau (par rapport à la part de gâteau)
const SPATULA_Y = -0.021; // hauteur du dessous de la spatule : entre la table (≈ -0.024) et le dessous du gâteau (0)
const CUTS_START = 0.33;
const CUTS_END = 0.65;
const INSERT_START = 0.61;
const INSERT_END = 0.76;
const LIFT_START = 0.73;
const LIFT_END = 0.85;
const CARRY_START = 0.82;
const SPRINKLE_COUNT = 120;
const SPRINKLE_FALL = 0.45;
const LIFT_HEIGHT = 0.45;
const CARRY_LEAN = 0.09;
const LIFT_LEAN = 0.07;
const HOVER = 0.018;
const HOVER_SPEED = 1.9;

const { clamp, lerp } = THREE.MathUtils;

function boxCorners({ min, max }) {
  return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) =>
    [min.z, max.z].map((z) => new THREE.Vector3(x, y, z))));
}

export default class AnimPink {
  constructor({ mountain, sectionId, camera }) {
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });
    this.progress = 0;
    this.time = 0;
    this.tilt = new THREE.Quaternion();
    this.spatulaYaw = new THREE.Quaternion();
    this.pivot = new THREE.Vector3();
    this.offset = new THREE.Vector3();
    this.relative = new THREE.Vector3();
    this.walls = [];
    this.worldDelta = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.projectedCorner = new THREE.Vector3();

    // attend la montagne et les modèles du couteau et de la spatule
    Promise.all([mountain.ready, Knife.load(), Spatula.load()]).then(() => {
      if (this.disposed) return;
      const section = mountain.getSectionGroup(sectionId);
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      if (!section || !bounds || !terrain) return;

      const { xMin, xMax, zMin, zMax } = bounds;
      const width = xMax - xMin;
      const depth = zMax - zMin;
      if (width <= 0 || depth <= 0) return;

      this.mountain = mountain;
      this.section = section;
      this.heightAt = mountain.heightAt.bind(mountain);
      this.size = Math.min(width, depth);
      this.center = new THREE.Vector3((xMin + xMax) / 2, 0, (zMin + zMax) / 2);
      section.updateWorldMatrix(true, false);
      this.originalPosition = section.position.clone();
      this.originalQuaternion = section.quaternion.clone();
      this.inverseWorld = section.matrixWorld.clone().invert();
      this.clipSets = mountain.getSectionMaterials(sectionId)
        .filter((material) => material.clippingPlanes?.length)
        .map((material) => ({
          material,
          original: material.clippingPlanes,
          moving: material.clippingPlanes.map((plane) => plane.clone()),
        }));

      const edges = mountain.getSectionEdges(sectionId);
      this.cuts = edges.filter(({ neighbourId }) => neighbourId !== null).map((edge) => ({
        ...edge,
        start: new THREE.Vector3(edge.from.x, 0, edge.from.z),
        end: new THREE.Vector3(edge.to.x, 0, edge.to.z),
      }));
      this.knifeTop = 0;
      for (const { start, end } of this.cuts) {
        for (let i = 0; i <= 64; i++) {
          this.knifeTop = Math.max(this.knifeTop, this.heightAt(lerp(start.x, end.x, i / 64), lerp(start.z, end.z, i / 64)));
        }
      }
      this.knifeTop += this.size * 0.25;
      this.knife = new Knife();
      this.knife.group.rotation.order = "YXZ";
      this.knifeScale = new THREE.Vector3().setScalar(this.size * KNIFE_SIZE);
      this.knife.group.visible = false;

      this.camera = camera;
      camera.updateWorldMatrix(true, false);
      const parentInverse = mountain.group.matrixWorld.clone().invert();
      const left = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).negate().transformDirection(parentInverse);
      const towardCamera = camera.getWorldDirection(new THREE.Vector3()).negate().transformDirection(parentInverse);
      const alignment = ({ normal }, direction) => normal.x * direction.x + normal.z * direction.z;
      const outerEdges = edges.filter(({ neighbourId }) => neighbourId === null);
      const leftEdges = outerEdges.filter((edge) => alignment(edge, left) > 1e-6);
      const direction = leftEdges.length ? left : towardCamera;
      const outer = (leftEdges.length ? leftEdges : outerEdges)
        .sort((a, b) => alignment(b, direction) - alignment(a, direction))[0];
      this.outward = outer
        ? new THREE.Vector3(outer.normal.x, 0, outer.normal.z)
        : new THREE.Vector3(left.x, 0, left.z).normalize();
      const alongX = Math.abs(this.outward.x) > Math.abs(this.outward.z);
      const bladeLength = alongX ? width : depth;
      const bladeWidth = alongX ? depth : width;
      this.travel = bladeLength + this.size * 0.08;
      // manche de la spatule aussi épais que celui du couteau
      const handleWidth = this.knife.handleWidth * this.size * KNIFE_SIZE;
      this.spatula = new Spatula({ bladeWidth: bladeWidth * 0.96, bladeLength, handleWidth });
      this.spatula.group.position.copy(this.center);
      this.spatula.group.position.y = SPATULA_Y;
      this.spatula.group.rotation.y = Math.atan2(-this.outward.x, -this.outward.z);
      this.spatulaYaw.copy(this.spatula.group.quaternion);
      this.tiltAxis = new THREE.Vector3(this.outward.z, 0, -this.outward.x).normalize();
      this.spatula.group.visible = false;
      mountain.group.add(this.knife.group, this.spatula.group);

      this.sprinkles = new Sprinkles({ count: SPRINKLE_COUNT });
      this.sprinkles.mesh.visible = false;
      const scale = this.size * 0.46;
      this.sprinklePositions = Array.from({ length: SPRINKLE_COUNT }, () => {
        const x = lerp(xMin, xMax, lerp(0.02, 0.98, Math.random()));
        const z = lerp(zMin, zMax, lerp(0.02, 0.98, Math.random()));
        return {
          position: this.toSectionLocal(x, this.heightAt(x, z) + 0.018 * scale, z),
          yaw: Math.random() * Math.PI * 2,
          delay: Math.random() * (1 - SPRINKLE_FALL),
          scale: scale * lerp(0.8, 1.2, Math.random()),
          spin: (Math.random() < 0.5 ? -1 : 1) * lerp(1.5, 3, Math.random()),
          hop: lerp(0.02, 0.05, Math.random()),
        };
      });
      this.candle = new Candle();
      this.candle.group.scale.setScalar(this.size * 0.58);
      this.candle.group.visible = false;
      this.candleRest = this.toSectionLocal(this.center.x, this.heightAt(this.center.x, this.center.z), this.center.z);
      this.candle.group.position.copy(this.candleRest);
      section.add(this.candle.group);
      const box = new THREE.Box3().setFromObject(section).applyMatrix4(parentInverse);
      box.min.set(xMin, Math.min(box.min.y, 0), zMin);
      box.max.x = xMax;
      box.max.z = zMax;
      const blade = new THREE.Box3().setFromObject(this.spatula.blade).applyMatrix4(parentInverse);
      this.sliceCorners = [box, blade].flatMap(boxCorners);
      this.spatulaCorners = boxCorners(new THREE.Box3().setFromObject(this.spatula.group).applyMatrix4(parentInverse));
      this.pivotY = (box.min.y + box.max.y) / 2;
      section.add(this.sprinkles.mesh);
    });
  }

  toSectionLocal(x, y, z) {
    return this.section.worldToLocal(this.mountain.group.localToWorld(new THREE.Vector3(x, y, z)));
  }

  setActive(active) {
    this.active = active;
  }

  update(delta) {
    if (!this.section) return;
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    this.time += delta;
    this.candle.update(delta); // la flamme vacille tout le temps
    if (!moving) {
      this.moveSlice();
      return;
    }

    this.progress = this.timeline.value;
    this.decorate();
    this.moveKnife();
    if (this.progress > LIFT_START && !this.wallMaterial) this.addWalls();
    if (this.progress <= LIFT_START) this.removeWalls();
    this.moveSlice();
  }

  decorate() {
    const rain = segment(this.progress, 0, SPRINKLES_END);
    this.sprinkles.mesh.visible = rain > 0;
    if (rain > 0) {
      const height = this.size * 0.72;
      this.sprinklePositions.forEach(({ position, delay, yaw, scale, spin, hop }, index) => {
        const local = segment(rain, delay, delay + SPRINKLE_FALL);
        const fall = segment(local, 0, 0.72);
        const settle = segment(local, 0.72, 1);
        const drop = 1 - easeInQuad(fall);
        const rebound = this.size * hop * bump(settle) * (1 - settle * 0.4);
        this.sprinkles.setInstance(index, {
          x: position.x,
          y: position.y + height * drop + rebound,
          z: position.z,
          yaw: yaw + spin * drop,
          pitch: Math.PI / 2 + Math.PI * 2 * spin * drop * 0.5 + 0.5 * bump(settle) * (1 - settle),
          scale: scale * easeOutCubic(segment(local, 0, 0.12)),
        });
      });
      this.sprinkles.commit();
    }

    const drop = segment(this.progress, CANDLE_START, CANDLE_END);
    const { height, jiggle } = bounces(drop, 2, 0.34);
    const candle = this.candle.group;
    candle.visible = drop > 0;
    const appear = Math.max(easeOutBack(segment(drop, 0, 0.2), 1.3), 0);
    const base = this.size * 0.58 * appear;
    candle.scale.set(base * (1 + 0.16 * jiggle), base * (1 - 0.28 * jiggle), base * (1 + 0.16 * jiggle));
    candle.position.copy(this.candleRest);
    candle.position.y += this.size * 0.63 * height;
    candle.rotation.z = 0.12 * jiggle;
  }

  moveKnife() {
    const knife = this.knife.group;
    knife.visible = this.progress > CUTS_START && this.progress < CUTS_END && this.cuts.length > 0;
    if (!knife.visible) return;

    const sequence = (this.progress - CUTS_START) / (CUTS_END - CUTS_START) * this.cuts.length;
    const index = Math.min(Math.floor(sequence), this.cuts.length - 1);
    const { start, end } = this.cuts[index];
    const previous = this.cuts[index - 1];
    const time = sequence - index;
    const traverse = easeInOutSine(segment(time, 0.32, 0.78));
    const plunge = easeInCubic(segment(time, 0.2, 0.32));
    const withdraw = easeOutCubic(segment(time, 0.78, 0.94));
    const depth = plunge * (1 - withdraw);
    const arrival = easeInOutSine(segment(time, 0, 0.16));
    const windup = bump(segment(time, 0.1, 0.24));
    const sawing = bump(segment(time, 0.32, 0.78));
    const appear = segment(sequence, 0, 0.16);
    const vanish = segment(sequence, this.cuts.length - 0.08, this.cuts.length);
    const scale = Math.max(easeOutBack(appear, 1.6), 0) * (1 - easeInCubic(vanish));
    knife.scale.copy(this.knifeScale).multiplyScalar(scale);
    const yaw = Math.atan2(start.z - end.z, end.x - start.x);
    const edgeLength = start.distanceTo(end);
    const saw = Math.sin(time * Math.PI * 16) * this.size * 0.035 * sawing;
    knife.position.lerpVectors(start, end, clamp(traverse + saw / Math.max(edgeLength, 1e-6), 0, 1));
    knife.rotation.y = yaw;
    if (previous && time < 0.16) {
      knife.position.lerpVectors(previous.end, start, arrival);
      const previousYaw = Math.atan2(previous.start.z - previous.end.z, previous.end.x - previous.start.x);
      const turn = Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw));
      knife.rotation.y = previousYaw + arrival * turn;
    }
    knife.position.y = lerp(this.knifeTop + this.size * 0.1 * windup, 0, depth)
      + this.size * 0.012 * Math.abs(Math.sin(time * Math.PI * 16)) * sawing;
    // négatif = le manche part vers l'avant (sens de la coupe), le tranchant mène
    knife.rotation.z = -(0.32 * sawing + 0.18 * windup - 0.12 * withdraw * (1 - withdraw) * 4);
  }

  addWalls() {
    this.wallMaterial = createCakeSideMaterial();
    for (const { from, to, normal, neighbourId } of this.cuts) {
      const neighbour = this.mountain.getSectionGroup(neighbourId);
      for (const [parent, direction] of [[this.section, normal], [neighbour, { x: -normal.x, z: -normal.z }]]) {
        if (!parent) continue;
        const wall = new TerrainWall({
          heightAt: this.heightAt,
          from,
          to,
          normal: direction,
          topBand: 0.12,
          material: this.wallMaterial,
        });
        this.mountain.group.add(wall.mesh);
        parent.attach(wall.mesh);
        this.walls.push(wall);
      }
    }
  }

  removeWalls() {
    if (!this.wallMaterial) return;
    for (const wall of this.walls) wall.dispose();
    this.wallMaterial[0].userData.dispose();
    this.wallMaterial = null;
    this.walls = [];
  }

  offscreenEntry(world, offset) {
    const axis = Math.abs(offset.x) >= Math.abs(offset.y) ? "x" : "y";
    const edge = Math.sign(offset[axis]) * 1.01;
    let distance = this.travel;
    for (const corner of this.spatulaCorners) {
      const projected = this.projectedCorner.copy(corner).applyMatrix4(world).project(this.camera);
      distance = Math.max(distance, (edge - projected[axis]) / offset[axis]);
    }
    return distance;
  }

  visibleCarry(desired, lift, world, offset) {
    const { camera, projectedCorner } = this;
    let carry = desired;
    for (const corner of this.sliceCorners) {
      projectedCorner.copy(corner);
      projectedCorner.y += lift;
      projectedCorner.applyMatrix4(world).project(camera);
      for (const axis of ["x", "y"]) {
        if (Math.abs(offset[axis]) < 1e-6) continue;
        const edge = Math.sign(offset[axis]) * 0.99;
        carry = Math.min(carry, (edge - projectedCorner[axis]) / offset[axis]);
      }
    }
    return Math.max(0, carry);
  }

  moveSlice() {
    const { camera, projectedCorner } = this;
    camera.updateWorldMatrix(true, false);
    const world = this.mountain.group.matrixWorld;
    const offset = this.outward.clone().applyMatrix4(world).project(camera)
      .sub(projectedCorner.setFromMatrixPosition(world).project(camera));
    const raise = segment(this.progress, LIFT_START, LIFT_END);
    const carryWindow = segment(this.progress, CARRY_START, 1);
    const hold = easeInOutSine(segment(this.progress, 0.94, 1));
    const hover = this.size * HOVER * Math.sin(this.time * HOVER_SPEED) * hold;
    const lift = (easeInOutCubic(raise) + 0.35 * bump(raise) ** 2 * raise) * this.size * LIFT_HEIGHT + hover;
    const carryPhase = easeInOutCubic(carryWindow);
    const carry = carryPhase && carryPhase * this.visibleCarry(this.travel, this.size * LIFT_HEIGHT, world, offset);
    const insert = 1 - easeOutCubic(segment(this.progress, INSERT_START, INSERT_END));
    const angle = LIFT_LEAN * bump(raise) * (1 - raise * 0.3)
      - CARRY_LEAN * Math.sin(Math.PI * 2 * carryWindow) * (1 - hold)
      + 0.025 * Math.sin(this.time * HOVER_SPEED * 0.7) * hold;
    this.tilt.setFromAxisAngle(this.tiltAxis, angle);

    this.offset.copy(this.outward).multiplyScalar(carry);
    this.offset.y = lift;
    this.pivot.set(this.center.x, this.pivotY, this.center.z).add(this.offset);

    const spatula = this.spatula.group;
    spatula.visible = this.progress > INSERT_START;
    const approach = spatula.visible && insert * this.offscreenEntry(world, offset);
    spatula.position.copy(this.center).addScaledVector(this.outward, carry + approach);
    spatula.position.y = lift + SPATULA_Y;
    spatula.position.sub(this.pivot).applyQuaternion(this.tilt).add(this.pivot);
    spatula.quaternion.multiplyQuaternions(this.tilt, this.spatulaYaw);

    const { section } = this;
    if (raise === 0 && carryWindow === 0) {
      section.position.copy(this.originalPosition);
      section.quaternion.copy(this.originalQuaternion);
      section.updateWorldMatrix(true, false);
      for (const { material, original } of this.clipSets) material.clippingPlanes = original;
      return;
    }
    this.relative.set(this.center.x, this.pivotY, this.center.z);
    section.position.copy(this.originalPosition).add(this.offset).add(this.relative)
      .sub(this.relative.applyQuaternion(this.tilt));
    section.quaternion.multiplyQuaternions(this.tilt, this.originalQuaternion);
    section.updateWorldMatrix(true, false);
    this.worldDelta.multiplyMatrices(section.matrixWorld, this.inverseWorld);
    this.normalMatrix.getNormalMatrix(this.worldDelta);
    for (const { material, original, moving } of this.clipSets) {
      moving.forEach((plane, index) => plane.copy(original[index]).applyMatrix4(this.worldDelta, this.normalMatrix));
      material.clippingPlanes = moving;
    }
  }

  dispose() {
    this.disposed = true;
    if (!this.section) return;
    this.progress = 0;
    this.timeline.value = 0;
    this.moveSlice();
    this.removeWalls();
    this.knife.dispose();
    this.spatula.dispose();
    this.candle.dispose();
    this.sprinkles.dispose();
    this.section = null;
  }
}
