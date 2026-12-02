import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import SectionSlime from "./SectionSlime.js";
import SlimeBody from "./SlimeBody.js";
import SlimeEyes from "./SlimeEyes.js";
import { createSlimeUniforms } from "./SlimeShading.js";
import { Timeline, bump, easeInOutCubic, easeInOutSine, segment, smootherstep } from "../shared/Motion.js";

const BODY_FILE = "monster-body.glb";
const EYE_FILE = "monster-eye.glb";
// The monster was modelled in Blender on top of the section exported by scripts/export-section.mjs,
// scaled down 1000× (1 Blender unit = 1000 units of the mountain GLB).
const BLENDER_SCALE = 1000;

// Timeline (0 → 1 in, played backwards out):
// slime spreads over the section from its peak [0, TINT_END], the section melts into the first
// frame of monster-body.glb [MELT_START, SWAP], the body takes over and plays its clip
// [SWAP, GROW_END] while turning translucent [SWAP, CLEAR_END], then idles (bob + eyes) from IDLE_START.
const DURATION_IN = 6.2;
const DURATION_OUT = 4.6;
const TINT_END = 0.18;
const MELT_START = 0.1;
const SWAP = 0.3;
const CLEAR_END = 0.38;
const GROW_END = 0.87;
const IDLE_START = 0.8;
const BULGE = 0.03;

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
    this.timeline = new Timeline({ durationIn: DURATION_IN, durationOut: DURATION_OUT });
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
    this.body = new SlimeBody({ gltf: bodyGltf, uniforms });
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
    const moving = this.timeline.update(this.active, delta);
    if (!moving && this.timeline.value === 0) return;
    const progress = this.timeline.value;
    this.time += delta;
    const { uniforms } = this;
    uniforms.slimeTime.value = this.time;

    const tint = easeInOutSine(segment(progress, 0, TINT_END));
    uniforms.slimeFront.value = THREE.MathUtils.lerp(-0.15, 1.25, tint);
    const melt = easeInOutCubic(segment(progress, MELT_START, SWAP));
    uniforms.slimeMorph.value = melt;
    uniforms.slimeBulge.value = BULGE * bump(melt);
    const grown = progress >= SWAP;
    this.section.show(progress === 0 ? "original" : grown ? "none" : "slime");
    this.section.setWalls(melt > 0);
    this.root.visible = grown;
    if (!grown) return;

    const clipTime = segment(progress, SWAP, GROW_END) * this.body.duration;
    const idle = smootherstep(segment(progress, IDLE_START, 1));
    uniforms.slimeClear.value = easeInOutSine(segment(progress, SWAP, CLEAR_END));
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
