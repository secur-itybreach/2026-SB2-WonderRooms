import * as THREE from "three";
import Cherry from "./Cherry.js";
import Knife from "./Knife.js";
import Spatula from "./Spatula.js";
import Sprinkles from "./Sprinkles.js";
import { createCakeSideMaterial } from "./CakeSideMaterial.js";
import TerrainWall from "../shared/TerrainWall.js";

const DURATION = 9;
const SPRINKLES_END = 0.22;
const CHERRY_START = 0.17;
const CHERRY_END = 0.36;
const CUTS_START = 0.33;
const CUTS_END = 0.65;
const INSERT_START = 0.61;
const INSERT_END = 0.76;
const LIFT_START = 0.73;
const LIFT_END = 0.85;
const CARRY_START = 0.82;
const SPRINKLE_COUNT = 120;

const { clamp, lerp, smoothstep } = THREE.MathUtils;

function boxCorners({ min, max }) {
  return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) =>
    [min.z, max.z].map((z) => new THREE.Vector3(x, y, z))));
}

export default class AnimPink {
  constructor({ mountain, sectionId, camera }) {
    this.active = false;
    this.disposed = false;
    this.progress = 0;
    this.walls = [];
    this.worldDelta = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.projectedCorner = new THREE.Vector3();

    mountain.ready.then(() => {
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
      this.knifeScale = new THREE.Vector3(this.size * 0.22, this.size * 0.52, this.size * 0.22);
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
      this.spatula = new Spatula({ bladeWidth: bladeWidth * 0.96, bladeLength });
      this.spatula.group.position.copy(this.center);
      this.spatula.group.position.y = -0.045;
      this.spatula.group.rotation.y = Math.atan2(-this.outward.x, -this.outward.z);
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
          delay: Math.random() * 0.55,
          scale: scale * lerp(0.8, 1.2, Math.random()),
        };
      });
      this.cherry = new Cherry();
      this.cherry.group.scale.setScalar(this.size * 0.58);
      this.cherry.group.visible = false;
      this.cherryRest = this.toSectionLocal(this.center.x, this.heightAt(this.center.x, this.center.z), this.center.z);
      this.cherry.group.position.copy(this.cherryRest);
      section.add(this.cherry.group);
      const box = new THREE.Box3().setFromObject(section).applyMatrix4(parentInverse);
      box.min.set(xMin, Math.min(box.min.y, 0), zMin);
      box.max.x = xMax;
      box.max.z = zMax;
      const blade = new THREE.Box3().setFromObject(this.spatula.blade).applyMatrix4(parentInverse);
      this.sliceCorners = [box, blade].flatMap(boxCorners);
      this.spatulaCorners = boxCorners(new THREE.Box3().setFromObject(this.spatula.group).applyMatrix4(parentInverse));
      section.add(this.sprinkles.mesh);
    });
  }

  toSectionLocal(x, y, z) {
    return this.section.worldToLocal(this.mountain.group.localToWorld(new THREE.Vector3(x, y, z)));
  }

  setActive(active) {
    if (this.active === active) return;
    this.active = active;
  }

  update(delta, elapsed = delta) {
    if (!this.section || this.progress === Number(this.active)) return;

    this.progress = clamp(this.progress + (this.active ? 1 : -1) * elapsed / DURATION, 0, 1);
    this.decorate();
    this.moveKnife();
    if (this.progress > LIFT_START && !this.wallMaterial) this.addWalls();
    if (this.progress <= LIFT_START) this.removeWalls();
    this.moveSlice();
  }

  decorate() {
    const rain = clamp(this.progress / SPRINKLES_END, 0, 1);
    this.sprinkles.mesh.visible = rain > 0;
    if (rain > 0) {
      this.sprinklePositions.forEach(({ position, delay, yaw, scale }, index) => {
        const fall = smoothstep(rain, delay, 1);
        this.sprinkles.setInstance(index, {
          x: position.x,
          y: position.y + this.size * 0.72 * (1 - fall),
          z: position.z,
          yaw,
          pitch: Math.PI / 2 + Math.PI * (1 - fall),
          scale: scale * smoothstep(fall, 0, 0.1),
        });
      });
      this.sprinkles.commit();
    }

    const drop = clamp((this.progress - CHERRY_START) / (CHERRY_END - CHERRY_START), 0, 1);
    const fall = smoothstep(drop, 0, 0.65);
    const bounce = smoothstep(drop, 0.65, 1);
    const cherry = this.cherry.group;
    cherry.visible = drop > 0;
    cherry.scale.setScalar(this.size * 0.58 * smoothstep(drop, 0, 0.18));
    cherry.position.copy(this.cherryRest);
    cherry.position.y += this.size * (0.63 * (1 - fall) + 0.065 * Math.sin(Math.PI * bounce) ** 2);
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
    const traverse = smoothstep(time, 0.32, 0.76);
    const depth = smoothstep(time, 0.16, 0.32) * (1 - smoothstep(time, 0.76, 0.94));
    const arrival = smoothstep(time, 0, 0.16);
    const scale = smoothstep(sequence, 0, 0.16) * (1 - smoothstep(sequence, this.cuts.length - 0.06, this.cuts.length));
    knife.scale.copy(this.knifeScale).multiplyScalar(scale);
    knife.position.lerpVectors(start, end, traverse);
    const yaw = Math.atan2(start.z - end.z, end.x - start.x);
    knife.rotation.y = yaw;
    if (previous && time < 0.16) {
      knife.position.lerpVectors(previous.end, start, arrival);
      const previousYaw = Math.atan2(previous.start.z - previous.end.z, previous.end.x - previous.start.x);
      const turn = Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw));
      knife.rotation.y = previousYaw + arrival * turn;
    }
    knife.position.y = lerp(this.knifeTop, 0, depth);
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
    const lift = smoothstep(this.progress, LIFT_START, LIFT_END) * this.size * 0.45;
    const carryPhase = smoothstep(this.progress, CARRY_START, 1);
    const carry = carryPhase && carryPhase * this.visibleCarry(this.travel, this.size * 0.45, world, offset);
    const insert = 1 - smoothstep(this.progress, INSERT_START, INSERT_END);
    const spatula = this.spatula.group;
    spatula.visible = this.progress > INSERT_START;
    const approach = spatula.visible && insert * this.offscreenEntry(world, offset);
    spatula.position.copy(this.center).addScaledVector(this.outward, carry + approach);
    spatula.position.y = lift - 0.045;

    const { section } = this;
    section.position.copy(this.originalPosition).addScaledVector(this.outward, carry);
    section.position.y += lift;
    section.updateWorldMatrix(true, false);
    this.worldDelta.multiplyMatrices(section.matrixWorld, this.inverseWorld);
    this.normalMatrix.getNormalMatrix(this.worldDelta);
    for (const { material, original, moving } of this.clipSets) {
      if (lift === 0 && carry === 0) {
        material.clippingPlanes = original;
        continue;
      }
      moving.forEach((plane, index) => plane.copy(original[index]).applyMatrix4(this.worldDelta, this.normalMatrix));
      material.clippingPlanes = moving;
    }
  }

  dispose() {
    this.disposed = true;
    if (!this.section) return;
    this.progress = 0;
    this.moveSlice();
    this.removeWalls();
    this.knife.dispose();
    this.spatula.dispose();
    this.cherry.dispose();
    this.sprinkles.dispose();
    this.section = null;
  }
}
