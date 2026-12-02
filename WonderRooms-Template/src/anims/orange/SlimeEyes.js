import * as THREE from "three";
import { bump, easeInOutCubic, easeInOutSine, segment } from "../shared/Motion.js";

const POP = 0.35;
const POP_LENGTH = 0.5;
// How far the eyes turn in their sockets (radians) and how much they favour the viewer at rest.
const SOCKET_YAW = 1.1;
const SOCKET_PITCH = 0.8;
const VIEWER_BIAS = 0.75;
// Idle look-around: quick glances around the viewer, sometimes a stare, sometimes a full roll.
const GLANCE_YAW = 0.75;
const GLANCE_PITCH = 0.5;
const ROLL_RADIUS = 0.7;
const ROLL_CHANCE = 0.22;
const STARE_CHANCE = 0.25;
const SACCADE = 16;
const TAU = Math.PI * 2;

const { clamp, damp, lerp } = THREE.MathUtils;
const _surface = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _gaze = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _origin = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);

/**
 * Eyes (monster-eye.glb) that rise from inside the block to the monster's skin while the clip plays,
 * then stay stuck to the skin and look around. Works in the body's space (Blender units).
 */
export default class SlimeEyes {
  constructor({ gltf, body, placements }) {
    let source = null;
    gltf.scene.traverse((object) => {
      if (!source && object.isMesh) source = object;
    });
    if (!source) throw new Error("monster-eye.glb: no mesh in the default scene");
    gltf.scene.updateMatrixWorld(true);
    this.geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
    this.geometry.computeBoundingBox();
    const unit = (this.geometry.boundingBox.max.x - this.geometry.boundingBox.min.x) / 2;
    this.material = source.material;

    this.body = body;
    this.group = new THREE.Group();
    this.group.name = "MonsterEyes";
    this.eyes = placements.map(({ start, end, depth, radius, rise }, index) => {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.name = `MonsterEye${index}`;
      mesh.scale.setScalar(radius / unit);
      mesh.castShadow = true;
      this.group.add(mesh);
      const random = mulberry32(index * 7919 + 17);
      const anchor = body.anchor(end);
      if (depth !== undefined) anchor.depth = depth;
      return {
        mesh,
        radius,
        start: start.clone(),
        anchor,
        rise,
        random,
        look: { yaw: 0, pitch: 0, aimYaw: 0, aimPitch: 0, mode: "glance", timer: random() * 1.5 },
      };
    });
  }

  /**
   * `time`: clip time of the body. `idle`: 0..1 how much the eyes wander.
   * `viewer`: direction towards the camera, in body space.
   */
  update({ time, idle, delta, viewer }) {
    for (const eye of this.eyes) {
      const { mesh, anchor, rise, radius, look } = eye;
      this.body.surface(anchor, _surface, _normal);
      const emerge = easeInOutCubic(segment(time, rise[0], rise[1]));
      const pop = bump(segment(time, rise[1] - POP_LENGTH * 0.4, rise[1] + POP_LENGTH * 0.6));
      _surface.addScaledVector(_normal, anchor.depth + pop * radius * POP);
      mesh.position.lerpVectors(eye.start, _surface, emerge);

      _right.crossVectors(Math.abs(_normal.y) > 0.95 ? SIDE : UP, _normal).normalize();
      _up.crossVectors(_normal, _right);
      const facing = Math.max(viewer.dot(_normal), 0.05);
      const viewerYaw = Math.atan2(viewer.dot(_right), facing);
      const viewerPitch = Math.atan2(viewer.dot(_up), facing);
      this.wander(eye, delta);
      const yaw = clamp(viewerYaw * lerp(VIEWER_BIAS, 1, idle) + look.yaw * idle, -SOCKET_YAW, SOCKET_YAW);
      const pitch = clamp(viewerPitch * lerp(VIEWER_BIAS, 1, idle) + look.pitch * idle, -SOCKET_PITCH, SOCKET_PITCH);
      _gaze.copy(_normal).addScaledVector(_right, Math.tan(yaw)).addScaledVector(_up, Math.tan(pitch)).normalize();
      _matrix.lookAt(_gaze, _origin, _up);
      mesh.quaternion.setFromRotationMatrix(_matrix);
    }
  }

  /** Look offsets around the viewer direction. */
  wander(eye, delta) {
    const { look, random } = eye;
    look.timer -= delta;
    if (look.timer <= 0) {
      if (random() < ROLL_CHANCE) {
        look.mode = "roll";
        look.timer = look.length = 1.1 + random() * 0.6;
        look.offset = random() * TAU;
        look.direction = random() < 0.5 ? -1 : 1;
      } else {
        const stare = random() < STARE_CHANCE;
        look.mode = "glance";
        look.timer = stare ? 1.6 + random() * 1.2 : 0.5 + random() * 1.6;
        look.aimYaw = stare ? 0 : lerp(-GLANCE_YAW, GLANCE_YAW, random());
        look.aimPitch = stare ? 0 : lerp(-GLANCE_PITCH, GLANCE_PITCH, random());
      }
    }

    let speed = SACCADE;
    if (look.mode === "roll") {
      const angle = look.offset + look.direction * easeInOutSine(1 - look.timer / look.length) * TAU;
      look.aimYaw = Math.cos(angle) * ROLL_RADIUS;
      look.aimPitch = Math.sin(angle) * ROLL_RADIUS * 0.8;
      speed = 30;
    }
    look.yaw = damp(look.yaw, look.aimYaw, speed, delta);
    look.pitch = damp(look.pitch, look.aimPitch, speed, delta);
  }

  dispose() {
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
  }
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
