import * as THREE from "three";
import FloorTexture from "./FloorTexture.js";

export default class Floor {
  constructor({ color, maxAnisotropy }) {
    const size = 9.4;
    const thickness = 0.26;
    const cornerRadius = 0.65;
    const bevel = 0.035;

    const half = size / 2 - bevel;
    const r = cornerRadius - bevel;
    const shape = new THREE.Shape()
      .moveTo(-half + r, -half)
      .lineTo(half - r, -half)
      .absarc(half - r, -half + r, r, -Math.PI / 2, 0, false)
      .lineTo(half, half - r)
      .absarc(half - r, half - r, r, 0, Math.PI / 2, false)
      .lineTo(-half + r, half)
      .absarc(-half + r, half - r, r, Math.PI / 2, Math.PI, false)
      .lineTo(-half, -half + r)
      .absarc(-half + r, -half + r, r, Math.PI, Math.PI * 1.5, false);

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 24,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    geometry.translate(0, -geometry.boundingBox.max.y, 0);

    const texture = new FloorTexture(
      maxAnisotropy,
      0.5,
      0.5,
    );
    const material = new THREE.MeshStandardMaterial({
      color,
      map: texture,
      bumpMap: texture,
      bumpScale: 0.025,
      roughness: 0.95,
      metalness: 0,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    this.size = size;
    this.thickness = thickness;
  }

  dispose() {
    const { mesh } = this;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.map.dispose();
    mesh.material.dispose();
  }
}
