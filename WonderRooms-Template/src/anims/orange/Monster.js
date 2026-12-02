import * as THREE from "three";

function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

const BODY_RADIUS = 0.72;
const BODY_SQUASH = 0.85;
const TENTACLE_SEGMENTS = 28;
const TENTACLE_SIDES = 7;
const TENTACLE_RADIUS = 0.11;

const CURLED = [
  [0.45, 0.25, 0],
  [0.8, 0.12, 0],
  [1.0, 0.28, 0.06],
  [0.9, 0.5, 0.12],
  [0.7, 0.45, 0.08],
];
const FLAT = [
  [0.45, 0.1, 0],
  [1.0, 0.08, 0.1],
  [1.6, 0.06, -0.12],
  [2.1, 0.04, 0.08],
  [2.55, 0.025, 0],
];

function bodyNoise(x, y, z) {
  return (
    0.06 * Math.sin(3.1 * x + 1.7) * Math.sin(2.3 * y + 0.4) * Math.sin(2.9 * z + 2.1) +
    0.03 * Math.sin(7 * x + 5 * y) * Math.cos(6 * z - 3 * y)
  );
}

function taperedTube(curve) {
  const tube = new THREE.TubeGeometry(curve, TENTACLE_SEGMENTS, TENTACLE_RADIUS, TENTACLE_SIDES, false);
  const position = tube.attributes.position;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  for (let ring = 0; ring <= TENTACLE_SEGMENTS; ring++) {
    const u = ring / TENTACLE_SEGMENTS;
    curve.getPointAt(u, center);
    const taper = 1 - 0.85 * u;
    for (let side = 0; side <= TENTACLE_SIDES; side++) {
      const index = ring * (TENTACLE_SIDES + 1) + side;
      vertex.fromBufferAttribute(position, index).sub(center).multiplyScalar(taper).add(center);
      position.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
  }
  return tube;
}

export default class Monster {
  constructor({ tentacleCount = 6 } = {}) {
    this.group = new THREE.Group();
    this.group.name = "Monster";
    this.root = new THREE.Group();
    this.group.add(this.root);

    const skin = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.55 });
    const tentacleSkin = new THREE.MeshStandardMaterial({ color: 0xe8600f, roughness: 0.6 });

    const bodyGeometry = new THREE.SphereGeometry(1, 40, 28);
    this.bodyBase = bodyGeometry.attributes.position.array.slice();
    this.body = new THREE.Mesh(bodyGeometry, skin);
    this.body.scale.set(1, BODY_SQUASH, 1);
    this.body.position.y = BODY_RADIUS * BODY_SQUASH;
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.add(this.body);

    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
    this.eyes = [
      [-0.26, 0.12, 0.17],
      [0.26, 0.12, 0.17],
      [0, 0.38, 0.13],
    ].map(([x, y, radius]) => {
      const z = Math.sqrt(Math.max(BODY_RADIUS ** 2 - x ** 2 - (y / BODY_SQUASH) ** 2, 0)) - radius * 0.35;
      const pivot = new THREE.Group();
      pivot.rotation.order = "YXZ";
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), white);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.48, 14, 10), black);
      pupil.position.z = radius * 0.68;
      pivot.add(eyeball, pupil);
      return { pivot, base: new THREE.Vector3(x, y + BODY_RADIUS * BODY_SQUASH, z) };
    });

    this.tentacles = [];
    for (let index = 0; index < tentacleCount; index++) {
      const angle = (index / tentacleCount) * Math.PI * 2 + Math.PI / tentacleCount;
      const reach = 0.9 + 0.2 * ((index * 7) % 3) / 2;
      const flip = index % 2 ? 1 : -1;
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), tentacleSkin);
      this.tentacles.push({ mesh, angle, reach, flip });
    }

    const meshes = [this.body, ...this.eyes.flatMap(({ pivot }) => pivot.children), ...this.tentacles.map(({ mesh }) => mesh)];
    for (const mesh of meshes) mesh.castShadow = true;
    this.root.add(this.bodyPivot, ...this.eyes.map(({ pivot }) => pivot), ...this.tentacles.map(({ mesh }) => mesh));

    this.spread = 0;
    this.setWobble(0);
    this.setSpread(0);
    this.setReveal(1);
    this.lookAt(0, 4);
  }

  setReveal(t) {
    const amount = THREE.MathUtils.clamp(t, 0, 1);
    const width = 0.6 + 0.4 * amount;
    this.root.scale.set(width, Math.max(amount, 0.0001), width);
    this.root.visible = amount > 0.0001;
  }

  setBlink(t) {
    const open = 1 - 0.9 * THREE.MathUtils.clamp(t, 0, 1);
    for (const { pivot } of this.eyes) pivot.scale.set(1, open, 1);
  }

  setSpread(t, { stagger = 0, overshoot = 0 } = {}) {
    this.spread = THREE.MathUtils.clamp(t, 0, 1);
    const count = this.tentacles.length;
    const span = 1 - stagger * (count - 1);
    const tentacleSpread = (index) => {
      const local = THREE.MathUtils.clamp((this.spread - stagger * index) / span, 0, 1);
      if (overshoot <= 0) return local;
      return 1 + (overshoot + 1) * (local - 1) ** 3 + overshoot * (local - 1) ** 2;
    };
    const wide = 1 + 0.55 * this.spread;
    const tall = 1 - 0.72 * this.spread;
    this.bodyPivot.scale.set(wide, tall, wide);

    for (const { pivot, base } of this.eyes) {
      pivot.position.set(base.x * wide, base.y * tall + 0.12 * this.spread, base.z * wide);
    }

    const points = [];
    for (const [index, { mesh, angle, reach, flip }] of this.tentacles.entries()) {
      const spread = tentacleSpread(index);
      const out = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const side = new THREE.Vector3(out.z, 0, -out.x);
      points.length = 0;
      CURLED.forEach(([curledRadius, curledY, curledSide], index) => {
        const [flatRadius, flatY, flatSide] = FLAT[index];
        const radius = THREE.MathUtils.lerp(curledRadius, flatRadius * reach, spread);
        const y = Math.max(THREE.MathUtils.lerp(curledY, flatY, spread), 0.02);
        const offset = THREE.MathUtils.lerp(curledSide, flatSide, spread) * flip;
        points.push(out.clone().multiplyScalar(radius).addScaledVector(side, offset).setY(y));
      });
      const tube = taperedTube(new THREE.CatmullRomCurve3(points));
      const geometry = mesh.geometry;
      if (!geometry.index) {
        geometry.setIndex(tube.index.clone());
        for (const name of ["position", "normal", "uv"]) geometry.setAttribute(name, tube.attributes[name].clone());
      } else {
        geometry.attributes.position.array.set(tube.attributes.position.array);
        geometry.attributes.normal.array.set(tube.attributes.normal.array);
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.normal.needsUpdate = true;
      }
      geometry.computeBoundingSphere();
      tube.dispose();
    }
  }

  lookAt(x, z) {
    const direction = new THREE.Vector3();
    for (const { pivot } of this.eyes) {
      direction.set(x, 0, z).sub(pivot.position);
      const horizontal = Math.hypot(direction.x, direction.z);
      pivot.rotation.y = THREE.MathUtils.clamp(Math.atan2(direction.x, direction.z), -1.1, 1.1);
      pivot.rotation.x = THREE.MathUtils.clamp(Math.atan2(-direction.y, horizontal), -0.8, 0.8);
    }
  }

  setWobble(time) {
    const position = this.body.geometry.attributes.position;
    const base = this.bodyBase;
    for (let index = 0; index < position.count; index++) {
      const x = base[index * 3];
      const y = base[index * 3 + 1];
      const z = base[index * 3 + 2];
      const jiggle = 0.035 * Math.sin(time * 3.2 + y * 5 + x * 3) + 0.02 * Math.sin(time * 5.1 + z * 6);
      const radius = BODY_RADIUS + bodyNoise(x, y, z) + jiggle * (0.6 + 0.4 * y);
      position.setXYZ(index, x * radius, y * radius, z * radius);
    }
    position.needsUpdate = true;
    this.body.geometry.computeVertexNormals();
    this.tentacles.forEach(({ mesh }, index) => {
      mesh.rotation.y = 0.07 * Math.sin(time * 1.7 + index * 1.9);
      mesh.position.y = 0.015 * Math.sin(time * 2.3 + index * 2.7);
    });
  }

  dispose() {
    this.group.removeFromParent();
    disposeObject(this.group);
  }
}
