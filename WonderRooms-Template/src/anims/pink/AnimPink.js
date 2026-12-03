import * as THREE from "three";
import CakeCap from "./CakeCap.js";
import CakeInside from "./CakeInside.js";
import Candle from "./Candle.js";
import Icing from "./Icing.js";
import Knife from "./Knife.js";
import Spatula, { PLATE_THICKNESS } from "./Spatula.js";
import Sprinkles from "./Sprinkles.js";
import { createCakeSideMaterial } from "./CakeSideMaterial.js";
import TerrainWall from "../shared/TerrainWall.js";
import { Timeline, bounces, bump, easeInCubic, easeInOutCubic, easeInOutSine, easeInQuad, easeOutBack, easeOutCubic, easeOutQuad, segment } from "../shared/Motion.js";

const TABLE_GAP = -0.089;
const TOP_SAMPLES = 64;
const CAP_STEPS = 160;
const TOP_BAND = 0.06;
const SPRINKLE_CLEARANCE = 0.03;

const DURATION_IN = 12.6;
const DURATION_OUT = 7.5;
const ICING_START = 0;
const ICING_END = 2.4 / DURATION_IN;
const SPRINKLES_START = 2 / DURATION_IN;
const SPRINKLES_END = 4.2 / DURATION_IN;
const CANDLE_START = 3.7 / DURATION_IN;
const CANDLE_END = 5.4 / DURATION_IN;
const CUTS_START = 5.1 / DURATION_IN;
const CUTS_END = 7.9 / DURATION_IN;
const HCUT_START = CUTS_END;
const HCUT_END = 9.5 / DURATION_IN;
const INSERT_START = HCUT_END;
const INSERT_END = 10.4 / DURATION_IN;
const LIFT_START = INSERT_END;
const LIFT_END = 11.5 / DURATION_IN;
const CARRY_START = 11.1 / DURATION_IN;
const HOLD_START = 11.95 / DURATION_IN;
const KNIFE_RESPONSE = 20;
const HCUT_PITCH = 0;
const HCUT_OFFSET = 0.001;
const KNIFE_SIZE = 0.52;
const SPRINKLE_COUNT = 120;
const SPRINKLE_FALL = 0.45;
const LIFT_HEIGHT = 0.45;
const CARRY_LEAN = 0.09;
const LIFT_LEAN = 0.07;
const HOVER = 0.018;
const HOVER_SPEED = 1.9;

const { clamp, damp, lerp } = THREE.MathUtils;

function boxCorners({ min, max }) {
  return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) =>
    [min.z, max.z].map((z) => new THREE.Vector3(x, y, z))));
}

export default class AnimPink {
  constructor({ mountain, sectionId, camera, table }) {
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });
    this.progress = 0;
    this.time = 0;
    this.knifeVisibility = 0;
    this.knifeResume = null;
    this.spatulaBounds = new THREE.Box3();
    this.meshBounds = new THREE.Box3();
    this.meshToMountain = new THREE.Matrix4();
    this.mountainInverse = new THREE.Matrix4();
    this.tilt = new THREE.Quaternion();
    this.spatulaYaw = new THREE.Quaternion();
    this.pivot = new THREE.Vector3();
    this.offset = new THREE.Vector3();
    this.relative = new THREE.Vector3();
    this.walls = [];
    this.insides = [];
    this.worldDelta = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.projectedCorner = new THREE.Vector3();

    Promise.all([mountain.ready, table?.ready, Knife.load(), Spatula.load(), CakeInside.load()]).then(() => {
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
      this.bounds = bounds;
      this.heightAt = mountain.heightAt.bind(mountain);
      this.size = Math.min(width, depth);
      this.center = new THREE.Vector3((xMin + xMax) / 2, 0, (zMin + zMax) / 2);
      section.updateWorldMatrix(true, false);
      this.originalPosition = section.position.clone();
      this.originalQuaternion = section.quaternion.clone();
      this.inverseWorld = section.matrixWorld.clone().invert();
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
      this.cakeInside = new CakeInside(mountain.sourceMatrix);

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
      this.horizontalCutLength = bladeLength;
      this.horizontalCutWidth = bladeWidth;
      this.horizontalCutYaw = Math.atan2(this.outward.x, this.outward.z);
      this.horizontalCutOutside = bladeLength / 2 + this.size * 0.16;
      const handleWidth = this.knife.handleWidth * this.size * KNIFE_SIZE;
      this.spatula = new Spatula({ bladeWidth: bladeWidth * 0.96, bladeLength, handleWidth });
      this.spatula.group.position.copy(this.center);
      this.spatula.group.rotation.y = Math.atan2(-this.outward.x, -this.outward.z);
      this.spatulaYaw.copy(this.spatula.group.quaternion);
      this.tiltAxis = new THREE.Vector3(this.outward.z, 0, -this.outward.x).normalize();
      this.spatula.group.visible = false;
      mountain.group.add(this.knife.group, this.spatula.group);

      const blade = new THREE.Box3().setFromObject(this.spatula.blade).applyMatrix4(parentInverse);
      const tableBox = table && new THREE.Box3().setFromObject(table.group);
      this.tableTop = tableBox && !tableBox.isEmpty() ? mountain.group.worldToLocal(tableBox.max).y : 0;
      let sectionTop = 0;
      for (let row = 0; row < TOP_SAMPLES; row++) {
        for (let column = 0; column < TOP_SAMPLES; column++) {
          const x = lerp(xMin, xMax, column / (TOP_SAMPLES - 1));
          const z = lerp(zMin, zMax, row / (TOP_SAMPLES - 1));
          sectionTop = Math.max(sectionTop, this.heightAt(x, z));
        }
      }
      const bladeThickness = PLATE_THICKNESS;
      this.cutY = this.tableTop + TABLE_GAP + bladeThickness;
      this.spatulaRestY = this.cutY - bladeThickness;
      this.spatula.group.position.y = this.spatulaRestY;
      blade.translate(new THREE.Vector3(0, this.spatulaRestY, 0));
      this.icing = new Icing({ sectionTop, bounds, heightAt: this.heightAt });
      this.setupCut(sectionId, parentInverse);

      this.sprinkles = new Sprinkles({ count: SPRINKLE_COUNT });
      this.sprinkles.mesh.visible = false;
      const scale = this.size * 0.46;
      const sprinkleSpot = () => {
        for (let attempt = 0; attempt < 24; attempt++) {
          const x = lerp(xMin, xMax, lerp(0.02, 0.98, Math.random()));
          const z = lerp(zMin, zMax, lerp(0.02, 0.98, Math.random()));
          if (this.heightAt(x, z) > this.cutY + SPRINKLE_CLEARANCE) return [x, z];
        }
        return [this.center.x, this.center.z];
      };
      this.sprinklePositions = Array.from({ length: SPRINKLE_COUNT }, () => {
        const [x, z] = sprinkleSpot();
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
      box.min.set(xMin, this.cutY, zMin);
      box.max.y = Math.max(box.max.y, this.cutY);
      box.max.x = xMax;
      box.max.z = zMax;
      this.sliceCorners = [box, blade].flatMap(boxCorners);
      this.spatulaMeshes = [];
      this.spatula.group.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.computeBoundingBox();
        this.spatulaMeshes.push(object);
      });
      this.spatulaCorners = boxCorners(this.measureSpatula());
      this.pivotY = (box.min.y + box.max.y) / 2;
      section.add(this.sprinkles.mesh);
    });
  }

  toSectionLocal(x, y, z) {
    return this.section.worldToLocal(this.mountain.group.localToWorld(new THREE.Vector3(x, y, z)));
  }

  setActive(active) {
    const knife = this.knife?.group;
    if (active && !this.active && knife?.visible) {
      this.knifeResume = { position: knife.position.clone(), quaternion: knife.quaternion.clone(), weight: 1 };
    }
    this.active = active;
  }

  update(delta) {
    if (!this.section) return;
    this.candle.update(delta);
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    this.time += delta;
    if (!moving) {
      this.moveSlice();
      return;
    }

    this.progress = this.timeline.value;
    this.decorate();
    this.moveKnife(delta);
    if (this.progress > LIFT_START && !this.cap) this.addCut();
    if (this.progress <= INSERT_START) this.removeCut();
    this.moveSlice();
  }

  decorate() {
    const { uniforms } = this.icing;
    uniforms.uIcing.value = easeOutQuad(segment(this.progress, ICING_START, ICING_END));
    const rain = segment(this.progress, SPRINKLES_START, SPRINKLES_END);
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

  moveKnife(delta) {
    const knife = this.knife.group;
    const vertical = this.progress > CUTS_START && this.progress < CUTS_END && this.cuts.length > 0;
    const horizontal = this.progress > HCUT_START && this.progress < HCUT_END;

    if (!this.active) {
      if (!knife.visible) return;
      const visibility = damp(this.knifeVisibility, 0, KNIFE_RESPONSE, delta);
      knife.scale.multiplyScalar(visibility / this.knifeVisibility);
      this.knifeVisibility = visibility;
      knife.visible = visibility > 0.01;
      return;
    }

    knife.visible = vertical || horizontal;
    if (!knife.visible) {
      this.knifeVisibility = 0;
      this.knifeResume = null;
      return;
    }

    this.knifeVisibility = damp(this.knifeVisibility, 1, KNIFE_RESPONSE, delta);
    if (vertical) this.moveVerticalKnife(knife);
    else this.moveHorizontalKnife(knife);
    if (this.knifeResume) {
      const resume = this.knifeResume;
      resume.weight = damp(resume.weight, 0, KNIFE_RESPONSE, delta);
      knife.position.lerp(resume.position, resume.weight);
      knife.quaternion.slerp(resume.quaternion, resume.weight);
      if (resume.weight <= 0.01) this.knifeResume = null;
    }
    knife.scale.multiplyScalar(this.knifeVisibility);
  }

  moveVerticalKnife(knife) {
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
    knife.rotation.set(0, yaw, 0);
    if (previous && time < 0.16) {
      knife.position.lerpVectors(previous.end, start, arrival);
      const previousYaw = Math.atan2(previous.start.z - previous.end.z, previous.end.x - previous.start.x);
      const turn = Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw));
      knife.rotation.y = previousYaw + arrival * turn;
    }
    knife.position.y = lerp(this.knifeTop + this.size * 0.1 * windup, this.cutY, depth)
      + this.size * 0.012 * Math.abs(Math.sin(time * Math.PI * 16)) * sawing;
    knife.rotation.z = -(0.32 * sawing + 0.18 * windup - 0.12 * withdraw * (1 - withdraw) * 4);
  }

  moveHorizontalKnife(knife) {
    const time = segment(this.progress, HCUT_START, HCUT_END);
    const advance = easeInOutSine(segment(time, 0, 0.41));
    const retreat = easeInOutSine(segment(time, 0.63, 1));
    const sweep = easeInOutSine(segment(time, 0.19, 0.8));
    const sawing = advance * (1 - retreat);
    const wobble = Math.sin(time * Math.PI * 16) * sawing;
    const depth = lerp(this.horizontalCutOutside, -this.horizontalCutLength / 2, sawing) + this.size * 0.035 * wobble;
    knife.position.copy(this.center)
      .addScaledVector(this.outward, depth)
      .addScaledVector(this.tiltAxis, this.horizontalCutWidth * (0.5 - sweep));
    knife.position.y = this.cutY - PLATE_THICKNESS / 2 + HCUT_OFFSET;
    knife.rotation.set(-Math.PI / 2 + HCUT_PITCH, this.horizontalCutYaw + Math.PI + 0.1 * wobble, -knife.children[0].rotation.z);
    const appear = easeOutCubic(segment(time, 0, 0.13));
    const vanish = easeInCubic(segment(time, 0.86, 1));
    knife.scale.copy(this.knifeScale).multiplyScalar(appear * (1 - vanish));
  }

  setupCut(sectionId, parentInverse) {
    const { mountain } = this;
    const topPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.cutY)
      .applyMatrix4(mountain.group.matrixWorld);
    const bottomPlane = topPlane.clone().negate();
    const restByMaterial = new Map();
    this.materialOverrides = [];
    this.staticBottom = new THREE.Group();
    this.staticBottom.visible = false;
    this.staticMaterials = [];
    for (const source of mountain.getSectionMeshes(sectionId)) {
      source.updateWorldMatrix(true, false);
      const rest = new THREE.Matrix4().multiplyMatrices(parentInverse, source.matrixWorld);
      const original = source.material;
      const sourceMaterials = [original].flat();
      const movingMaterials = sourceMaterials.map((material) => {
        const previousRest = restByMaterial.get(material);
        if (previousRest?.equals(rest)) return material;
        const moving = previousRest ? material.clone() : material;
        restByMaterial.set(moving, rest);
        return moving;
      });
      if (movingMaterials.some((material, index) => material !== sourceMaterials[index])) {
        source.material = Array.isArray(original) ? movingMaterials : movingMaterials[0];
        this.materialOverrides.push({ source, original, clones: movingMaterials.filter(
          (material, index) => material !== sourceMaterials[index],
        ) });
      }
      const materials = sourceMaterials.map((material) => {
        const clone = material.clone();
        clone.clippingPlanes = [...(material.clippingPlanes ?? []), bottomPlane];
        clone.clipShadows = true;
        this.staticMaterials.push(clone);
        return clone;
      });
      const mesh = new THREE.Mesh(source.geometry, Array.isArray(original) ? materials : materials[0]);
      mesh.applyMatrix4(rest);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.staticBottom.add(mesh);
    }
    this.clipSets = [...restByMaterial].map(([material, rest]) => {
      this.icing.patch(material, rest);
      const original = material.clippingPlanes;
      const cut = [...(original ?? []), topPlane];
      return { material, original, cut, moving: cut.map((plane) => plane.clone()) };
    });
    mountain.group.add(this.staticBottom);
  }

  addCut() {
    this.staticBottom.visible = true;
    this.cap = new CakeCap(this.bounds, this.heightAt, this.cutY, CAP_STEPS);
    const cutTop = this.cakeInside.bottom(this.bounds, this.cutY);
    this.mountain.group.add(cutTop, this.cap.underside);
    this.section.attach(this.cap.underside);
    this.insides.push(cutTop);
    for (const { material, cut } of this.clipSets) material.clippingPlanes = cut;

    this.wallMaterial = createCakeSideMaterial();
    for (const { from, to, normal, neighbourId } of this.cuts) {
      const wall = new TerrainWall({
        heightAt: this.heightAt,
        from,
        to,
        normal,
        samples: CAP_STEPS,
        bottom: this.cutY,
        topBand: TOP_BAND,
        material: this.wallMaterial,
      });
      this.mountain.group.add(wall.mesh);
      this.section.attach(wall.mesh);
      this.walls.push(wall);

      const neighbour = this.mountain.getSectionGroup(neighbourId);
      if (!neighbour) continue;
      const side = this.cakeInside.side(from, to);
      this.mountain.group.add(side);
      neighbour.attach(side);
      this.insides.push(side);
    }
  }

  removeCut() {
    if (!this.cap) return;
    this.staticBottom.visible = false;
    for (const { material, original } of this.clipSets) material.clippingPlanes = original;
    this.cap.dispose();
    this.cap = null;
    for (const wall of this.walls) wall.dispose();
    for (const mesh of this.insides) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.insides = [];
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

  measureSpatula() {
    this.spatula.group.updateWorldMatrix(true, true);
    this.mountainInverse.copy(this.mountain.group.matrixWorld).invert();
    this.spatulaBounds.makeEmpty();
    for (const mesh of this.spatulaMeshes) {
      this.meshToMountain.multiplyMatrices(this.mountainInverse, mesh.matrixWorld);
      this.meshBounds.copy(mesh.geometry.boundingBox).applyMatrix4(this.meshToMountain);
      this.spatulaBounds.union(this.meshBounds);
    }
    return this.spatulaBounds;
  }

  moveSlice() {
    const { camera, projectedCorner } = this;
    camera.updateWorldMatrix(true, false);
    const world = this.mountain.group.matrixWorld;
    const offset = this.outward.clone().applyMatrix4(world).project(camera)
      .sub(projectedCorner.setFromMatrixPosition(world).project(camera));
    const raise = segment(this.progress, LIFT_START, LIFT_END);
    const carryWindow = segment(this.progress, CARRY_START, 1);
    const hold = easeInOutSine(segment(this.progress, HOLD_START, 1));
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
    spatula.position.y = this.spatulaRestY + lift;
    spatula.position.sub(this.pivot).applyQuaternion(this.tilt).add(this.pivot);
    spatula.quaternion.multiplyQuaternions(this.tilt, this.spatulaYaw);

    const clearance = spatula.visible ? Math.max(0, this.tableTop + TABLE_GAP - this.measureSpatula().min.y) : 0;
    spatula.position.y += clearance;
    this.offset.y += clearance;

    const { section } = this;
    if (raise === 0 && carryWindow === 0) {
      section.position.copy(this.originalPosition);
      section.quaternion.copy(this.originalQuaternion);
      section.updateWorldMatrix(true, false);
      if (this.cap) {
        for (const { material, cut } of this.clipSets) material.clippingPlanes = cut;
      }
      return;
    }
    this.relative.set(this.center.x, this.pivotY, this.center.z);
    section.position.copy(this.originalPosition).add(this.offset).add(this.relative)
      .sub(this.relative.applyQuaternion(this.tilt));
    section.quaternion.multiplyQuaternions(this.tilt, this.originalQuaternion);
    section.updateWorldMatrix(true, false);
    this.worldDelta.multiplyMatrices(section.matrixWorld, this.inverseWorld);
    this.normalMatrix.getNormalMatrix(this.worldDelta);
    for (const { material, cut, moving } of this.clipSets) {
      moving.forEach((plane, index) => plane.copy(cut[index]).applyMatrix4(this.worldDelta, this.normalMatrix));
      material.clippingPlanes = moving;
    }
  }

  dispose() {
    this.disposed = true;
    if (!this.section) return;
    this.progress = 0;
    this.timeline.value = 0;
    this.moveSlice();
    this.removeCut();
    this.cakeInside.dispose();
    this.icing.dispose();
    for (const { source, original, clones } of this.materialOverrides) {
      source.material = original;
      for (const clone of clones) clone.dispose();
    }
    this.materialOverrides.length = 0;
    this.staticBottom.removeFromParent();
    for (const material of this.staticMaterials) material.dispose();
    this.knife.dispose();
    this.spatula.dispose();
    this.candle.dispose();
    this.sprinkles.dispose();
    this.section = null;
  }
}
