import * as THREE from "three";
import { patchSlime } from "./SlimeShading.js";

// Idle "slime" bob, applied on top of the last frame of the clip. Lengths are in Blender units.
const BOB_SPEED = 3.4;
const BOB_STRETCH = 0.07;
const BOB_LAG = 1.5;
const GRIP = 0.22;
const SWAY = 0.08;
const RIPPLE = 0.03;

const { clamp, smoothstep } = THREE.MathUtils;
const _triangle = new THREE.Triangle();
const _point = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _bary = new THREE.Vector3();

/**
 * The monster body from monster-body.glb. Shape keys and the clip driving them are evaluated on the
 * CPU so the idle bob can be layered on top and the eyes can stick to the deformed surface.
 * Positions are kept in the GLB's world space (Blender units); the caller places `mesh`.
 */
export default class SlimeBody {
  /** `start`: clip time (s) of the pose the body takes over from (`rest`). */
  constructor({ gltf, uniforms, start = 0 }) {
    gltf.scene.updateMatrixWorld(true);
    let source = null;
    gltf.scene.traverse((object) => {
      if (!source && object.isMesh && object.geometry.morphAttributes.position) source = object;
    });
    if (!source) throw new Error("monster-body.glb: no mesh with shape keys in the default scene");
    const track = gltf.animations
      .flatMap((clip) => clip.tracks)
      .find((candidate) => candidate.name === `${source.name}.morphTargetInfluences`);
    if (!track) throw new Error(`monster-body.glb: no shape key animation for ${source.name}`);

    this.interpolant = track.createInterpolant();
    this.duration = track.times[track.times.length - 1];

    const { geometry, matrixWorld } = source;
    const linear = new THREE.Matrix3().setFromMatrix4(matrixWorld);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrixWorld);
    const vector = new THREE.Vector3();
    const bake = (attribute, transform) => {
      const array = new Float32Array(attribute.count * 3);
      for (let index = 0; index < attribute.count; index++) {
        transform(vector.fromBufferAttribute(attribute, index)).toArray(array, index * 3);
      }
      return array;
    };
    this.base = bake(geometry.attributes.position, (v) => v.applyMatrix4(matrixWorld));
    this.baseNormal = bake(geometry.attributes.normal, (v) => v.applyMatrix3(normalMatrix));
    this.deltas = geometry.morphAttributes.position.map((attribute) => bake(attribute, (v) => v.applyMatrix3(linear)));
    this.normalDeltas = (geometry.morphAttributes.normal ?? []).map((attribute) =>
      bake(attribute, (v) => v.applyMatrix3(normalMatrix)));

    this.index = geometry.index.array;
    this.geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(this.base.slice(), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(this.baseNormal.slice(), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", this.position);
    this.geometry.setAttribute("normal", this.normal);
    if (geometry.attributes.uv) this.geometry.setAttribute("uv", geometry.attributes.uv.clone());
    this.geometry.setIndex(geometry.index.clone());

    // Colour and opacity come from the Blender material; the rest is the shared slime look.
    const blender = [source.material].flat()[0];
    uniforms.slimeColor.value.copy(blender.color);
    uniforms.slimeCenterAlpha.value = blender.opacity;
    const material = patchSlime(
      new THREE.MeshStandardMaterial({ color: blender.color, transparent: true }),
      uniforms,
      { translucent: true },
    );
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.name = "MonsterBody";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    // Depth pre-pass: only the outer skin of the translucent body gets blended, not its inner folds.
    this.skin = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }));
    this.skin.name = "MonsterBodyDepth";
    this.skin.frustumCulled = false;
    this.skin.renderOrder = 1;
    this.mesh.add(this.skin);

    this.setPose(this.duration);
    const box = new THREE.Box3().setFromBufferAttribute(this.position);
    this.peak = {
      ground: box.min.y,
      height: box.max.y - box.min.y,
      center: box.getCenter(new THREE.Vector3()),
      position: this.position.array.slice(),
    };
    this.start = clamp(start, 0, this.duration);
    this.setPose(this.start);
    this.rest = { position: this.position.array.slice(), normal: this.normal.array.slice() };
  }

  /** Clip time in seconds (0 = block, `duration` = full monster), plus idle bob amount (0..1). */
  setPose(time, bob = 0, clock = 0) {
    const weights = this.interpolant.evaluate(clamp(time, 0, this.duration));
    const position = this.position.array;
    const normal = this.normal.array;
    position.set(this.base);
    normal.set(this.baseNormal);
    this.deltas.forEach((delta, target) => {
      const weight = weights[target];
      if (weight === 0) return;
      const normalDelta = this.normalDeltas[target];
      for (let index = 0; index < position.length; index++) {
        position[index] += weight * delta[index];
        if (normalDelta) normal[index] += weight * normalDelta[index];
      }
    });
    normalize(normal);
    if (bob > 0 && this.peak) {
      this.bob(bob, clock);
      normalize(normal);
    }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  bob(amount, clock) {
    const position = this.position.array;
    const normal = this.normal.array;
    const { ground, height, center } = this.peak;
    const swayX = amount * SWAY * Math.sin(clock * 1.3);
    const swayZ = amount * SWAY * Math.sin(clock * 1.05 + 1.7);
    for (let index = 0; index < position.length; index += 3) {
      const x = position[index];
      const y = position[index + 1];
      const z = position[index + 2];
      const h = clamp((y - ground) / height, 0, 1);
      const grip = smoothstep(h, 0, GRIP);
      const stretch = amount * BOB_STRETCH * Math.sin(clock * BOB_SPEED - h * BOB_LAG);
      const side = 1 - 0.5 * stretch * grip;
      const ripple = amount * RIPPLE * grip * 0.5 * (
        Math.sin(x * 5.1 + y * 3.7 + clock * 2.9) + Math.sin(z * 4.3 - y * 5.3 - clock * 2.3)
      );
      const sway = h * h;
      position[index] = center.x + (x - center.x) * side + swayX * sway + normal[index] * ripple;
      position[index + 1] = ground + (y - ground) * (1 + stretch) + normal[index + 1] * ripple;
      position[index + 2] = center.z + (z - center.z) * side + swayZ * sway + normal[index + 2] * ripple;
      normal[index] /= side;
      normal[index + 1] /= 1 + stretch;
      normal[index + 2] /= side;
    }
  }

  /** Closest point of the full-grown monster to `point`, as a surface anchor plus signed depth. */
  anchor(point) {
    const position = this.peak.position;
    const index = this.index;
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let best = null;
    for (let face = 0; face < index.length; face += 3) {
      corners.forEach((corner, k) => corner.fromArray(position, index[face + k] * 3));
      _triangle.set(...corners);
      _triangle.closestPointToPoint(point, _closest);
      const distance = _closest.distanceToSquared(point);
      if (best && distance >= best.distance) continue;
      _triangle.getBarycoord(_closest, _bary);
      const outside = _point.subVectors(point, _closest).dot(_triangle.getNormal(new THREE.Vector3())) >= 0;
      best = {
        distance,
        vertices: [index[face], index[face + 1], index[face + 2]],
        weights: _bary.toArray(),
        depth: Math.sqrt(distance) * (outside ? 1 : -1),
      };
    }
    return best;
  }

  /** Current position and normal of an anchor returned by `anchor()`. */
  surface({ vertices, weights }, position, normal) {
    position.set(0, 0, 0);
    normal.set(0, 0, 0);
    const positions = this.position.array;
    const normals = this.normal.array;
    vertices.forEach((vertex, k) => {
      position.x += positions[vertex * 3] * weights[k];
      position.y += positions[vertex * 3 + 1] * weights[k];
      position.z += positions[vertex * 3 + 2] * weights[k];
      normal.x += normals[vertex * 3] * weights[k];
      normal.y += normals[vertex * 3 + 1] * weights[k];
      normal.z += normals[vertex * 3 + 2] * weights[k];
    });
    normal.normalize();
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.mesh.material.dispose();
    this.skin.material.dispose();
  }
}

function normalize(array) {
  for (let index = 0; index < array.length; index += 3) {
    const length = Math.hypot(array[index], array[index + 1], array[index + 2]) || 1;
    array[index] /= length;
    array[index + 1] /= length;
    array[index + 2] /= length;
  }
}
