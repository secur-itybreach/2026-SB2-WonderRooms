import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import SectionSlime from "./SectionSlime.js";
import SlimeBody from "./SlimeBody.js";
import SlimeEyes from "./SlimeEyes.js";
import { createSlimeUniforms } from "./SlimeShading.js";
import { Timeline, bump, easeInOutSine, segment, smootherstep } from "../shared/Motion.js";

const BODY_FILE = "monster-body.glb";
const EYE_FILE = "monster-eye.glb";
// The monster was modelled in Blender on top of the section exported by scripts/export-section.mjs,
// scaled down 1000× (1 Blender unit = 1000 units of the mountain GLB).
const BLENDER_SCALE = 1000;

// Phases of the in-animation, in seconds. The out-animation plays them backwards, `outSpeed`× faster.
const TIMING = {
  color: 1.8, // the section fades to the orange slime colour and turns see-through
  overlap: 1.6, // the melt starts this long before the colour has finished
  morph: 2.55, // the section melts into the body's pose at CLIP_START, then the body takes over
  grow: 2.74, // monster-body.glb clip from CLIP_START to its end (2.74 s = speed animated in Blender)
  settle: 0.8, // after the growth, until the idle bob and eye rolls are at full strength
  outSpeed: 1.35,
};
// The clip barely moves during its first second (only "Smooth.001"): the section melts straight into
// the clip's pose at this time (seconds) and the growth starts from there, so there is no pause.
const CLIP_START = 0.8;
// Speed of the melt when it hands over to the growth (0 = eases to a stop, 1 = average speed).
const MELT_END_SPEED = 0.8;
const BULGE = 0.03;

// Slime transparency where the skin faces the camera (0 = invisible, 1 = opaque).
// null = use the alpha of the material in monster-body.glb.
const SLIME_ALPHA = 0.95;
// How much the skin turns opaque towards its silhouette (0 = same transparency everywhere).
const SLIME_EDGE = 1;

// Eyes from the Blender scene: start inside the block, end under the skin of the grown monster
// (Blender units), radius, and when they rise during the clip (seconds).
const EYES = [
  { start: [-3.425, 0.843, 0.809], end: [-3.425, 3.707, 0.284], radius: 0.255, rise: [1.375, 2.417] },
  { start: [-3.425, 1.244, 1.564], end: [-3.425, 4.356, 1.564], radius: 0.255, rise: [1.6, 2.65] },
  { start: [-3.405, 1.151, 1.564], end: [-3.829, 1.994, 1.564], radius: 0.255, rise: [1.475, 2.5] },
  { start: [-2.423, 0.912, 2.191], end: [-2.423, 2.929, 2.191], radius: 0.255, rise: [1.725, 2.75] },
  { start: [-3.42, 0.646, 1.564], end: [-3.794, 3.29, 1.564], radius: 0.14, rise: [1.55, 2.6] },
  { start: [-3.599, 0.586, 2.379], end: [-3.599, 2.46, 2.379], radius: 0.14, rise: [1.825, 2.85] },
  { start: [-3.599, 0.527, 0.442], end: [-3.599, 1.989, 0.442], radius: 0.14, rise: [1.675, 2.7] },
];
// In Blender the eyes surface on the side facing away from the room camera: turn their end points
// around the monster's vertical axis so they surface towards the viewer. Each eye keeps its Blender
// depth under the skin, and still starts from its Blender point inside the block.
const EYE_TURN = Math.PI;
// Pushes every eye a bit further out of the skin than in Blender (fraction of its radius).
const EYE_LIFT = 0.35;

export default class AnimOrange {
  constructor({ mountain, sectionId, camera }) {
    this.active = false;
    this.disposed = false;
    this.camera = camera;
    this.phase = phases();
    this.timeline = new Timeline({ durationIn: this.phase.total, durationOut: this.phase.total / TIMING.outSpeed });
    this.time = 0;
    this.uniforms = createSlimeUniforms();
    this.viewer = new THREE.Vector3();

    const loader = new GLTFLoader();
    Promise.all([mountain.ready, loader.loadAsync(BODY_FILE), loader.loadAsync(EYE_FILE)])
      .then(([, bodyGltf, eyeGltf]) => {
        if (!this.disposed) this.build(mountain, sectionId, bodyGltf, eyeGltf);
      });
  }

  build(mountain, sectionId, bodyGltf, eyeGltf) {
    const { uniforms } = this;
    this.root = new THREE.Group();
    this.root.name = "OrangeMonster";
    this.root.matrixAutoUpdate = false;
    this.root.matrix.copy(mountain.sourceMatrix).scale(new THREE.Vector3().setScalar(BLENDER_SCALE));
    this.root.visible = false;
    this.body = new SlimeBody({ gltf: bodyGltf, uniforms, start: CLIP_START });
    if (SLIME_ALPHA !== null) uniforms.slimeCenterAlpha.value = SLIME_ALPHA;
    uniforms.slimeEdge.value = SLIME_EDGE;
    this.eyes = new SlimeEyes({ gltf: eyeGltf, body: this.body, placements: this.eyePlacements() });
    this.root.add(this.body.mesh, this.eyes.group);
    mountain.group.add(this.root);
    this.root.updateMatrixWorld(true);
    this.toBody = this.root.matrixWorld.clone().invert();

    const toMountain = this.root.matrix;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(toMountain);
    const position = this.body.rest.position.slice();
    const normal = this.body.rest.normal.slice();
    const vector = new THREE.Vector3();
    for (let index = 0; index < position.length; index += 3) {
      vector.fromArray(position, index).applyMatrix4(toMountain).toArray(position, index);
      vector.fromArray(normal, index).applyMatrix3(normalMatrix).normalize().toArray(normal, index);
    }
    this.section = new SectionSlime({
      mountain,
      sectionId,
      surface: { position, normal, index: this.body.index },
      uniforms,
    });
  }

  eyePlacements() {
    const turn = new THREE.Matrix4().makeRotationY(EYE_TURN);
    const { center } = this.body.peak;
    return EYES.map((eye) => {
      const end = new THREE.Vector3(...eye.end);
      return {
        ...eye,
        start: new THREE.Vector3(...eye.start),
        end: end.clone().sub(center).applyMatrix4(turn).add(center),
        depth: this.body.anchor(end).depth + eye.radius * EYE_LIFT,
      };
    });
  }

  setActive(active) {
    this.active = active;
  }

  update(delta) {
    if (!this.section) return;
    const { phase } = this;
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    const progress = this.timeline.value;
    const seconds = progress * phase.total;
    this.time += delta;
    const { uniforms } = this;
    uniforms.slimeTime.value = this.time;

    const tint = easeInOutSine(segment(seconds, 0, phase.color));
    uniforms.slimeTint.value = tint;
    uniforms.slimeClear.value = tint;
    const melt = easeIntoGrowth(segment(seconds, phase.meltStart, phase.swap));
    uniforms.slimeMorph.value = melt;
    uniforms.slimeBulge.value = BULGE * bump(melt);
    const grown = seconds >= phase.swap;
    this.section.show(progress === 0 ? "original" : grown ? "none" : "slime");
    this.section.setWalls(melt > 0);
    // The eyes already wait inside the section while it turns see-through; the body takes over at the swap.
    this.root.visible = progress > 0;
    this.body.mesh.visible = grown;

    const clipTime = THREE.MathUtils.lerp(this.body.start, this.body.duration, segment(seconds, phase.swap, phase.growEnd));
    const idle = smootherstep(segment(seconds, phase.idleStart, phase.total));
    this.body.setPose(clipTime, idle, this.time);
    this.camera.getWorldDirection(this.viewer).negate().transformDirection(this.toBody);
    this.eyes.update({ time: clipTime, idle, delta, viewer: this.viewer });
  }

  dispose() {
    this.disposed = true;
    if (!this.section) return;
    this.section.dispose();
    this.body.dispose();
    this.eyes.dispose();
    this.root.removeFromParent();
    this.section = null;
  }
}

/** Start/end of each phase in seconds, from TIMING. */
function phases() {
  const { color, overlap, morph, grow, settle } = TIMING;
  const meltStart = Math.max(0, color - overlap);
  // The body only takes over once the colour change is complete, so both look the same.
  const swap = Math.max(meltStart + morph, color);
  const growEnd = swap + grow;
  const total = growEnd + settle;
  return { color, meltStart, swap, growEnd, idleStart: Math.max(swap, growEnd - settle / 2), total };
}

/** Starts gently like an ease-in-out, but still moves at MELT_END_SPEED when it ends. */
function easeIntoGrowth(t) {
  return (MELT_END_SPEED - 2) * t ** 3 + (3 - MELT_END_SPEED) * t ** 2;
}
