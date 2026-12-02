import * as THREE from "three";

const DEFAULT_COLORS = [0xff3b6b, 0xffd23f, 0x3bceac, 0x4d8bff, 0xb36bff, 0xff8a3d];

export default class Sprinkles {
  constructor({ count = 160, colors = DEFAULT_COLORS } = {}) {
    this.count = count;
    const geometry = new THREE.CapsuleGeometry(0.018, 0.07, 3, 8);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.4 });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.name = "Sprinkles";
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;

    const color = new THREE.Color();
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let index = 0; index < count; index++) {
      this.mesh.setMatrixAt(index, hidden);
      this.mesh.setColorAt(index, color.set(colors[index % colors.length]));
    }
    this.mesh.instanceColor.needsUpdate = true;

    this.matrix = new THREE.Matrix4();
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.euler = new THREE.Euler(0, 0, 0, "YXZ");
    this.scale = new THREE.Vector3();
  }

  setInstance(index, { x = 0, y = 0, z = 0, yaw = 0, pitch = 0, scale = 1 } = {}) {
    if (index < 0 || index >= this.count) return;
    this.position.set(x, y, z);
    this.quaternion.setFromEuler(this.euler.set(pitch, yaw, 0, "YXZ"));
    this.scale.setScalar(scale);
    this.mesh.setMatrixAt(index, this.matrix.compose(this.position, this.quaternion, this.scale));
  }

  commit() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.boundingSphere = null;
    this.mesh.boundingBox = null;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
