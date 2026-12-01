import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

function clampSegments(segments) {
  return Math.min(1024, Math.max(1, Math.trunc(segments) || 1));
}

export default class Mountain {
  constructor({
    heightField,
    segmentsX = 256,
    segmentsZ = 256,
    heightScale = 1,
    baseAtZero = true,
    flatShading = false,
    wireframe = false,
  }) {
    if (!heightField) {
      throw new TypeError("Mountain requires a heightField");
    }

    this.heightField = heightField;
    this.segmentsX = clampSegments(segmentsX);
    this.segmentsZ = clampSegments(segmentsZ);
    this.heightScale = heightScale;
    this.baseAtZero = baseAtZero;

    this.group = new THREE.Group();
    this.mesh = new THREE.Mesh(
      this.#createGeometry(),
      new THREE.MeshStandardMaterial({ color: "#808080", flatShading, wireframe }),
    );
    this.mesh.name = "Mountain";
    this.group.add(this.mesh);
  }

  get widthMeters() {
    return this.heightField.widthMeters;
  }

  get depthMeters() {
    return this.heightField.depthMeters;
  }

  get minElevation() {
    return this.heightField.min;
  }

  get maxElevation() {
    return this.heightField.max;
  }

  setHeightField(heightField) {
    this.heightField = heightField;
    this.#rebuildGeometry();
  }

  setResolution(segmentsX, segmentsZ) {
    this.segmentsX = clampSegments(segmentsX);
    this.segmentsZ = clampSegments(segmentsZ);
    this.#rebuildGeometry();
  }

  setHeightScale(heightScale) {
    this.heightScale = heightScale;
    this.#displace(this.mesh.geometry);
  }

  setWireframe(wireframe) {
    this.mesh.material.wireframe = wireframe;
  }

  setFlatShading(flatShading) {
    this.mesh.material.flatShading = flatShading;
    this.mesh.material.needsUpdate = true;
  }

  getHeightAt(x, z) {
    const u = this.widthMeters === 0 ? 0 : x / this.widthMeters + 0.5;
    const v = this.depthMeters === 0 ? 0 : z / this.depthMeters + 0.5;
    return this.#sampleHeight(u, v);
  }

  async exportGLB() {
    const geometry = this.mesh.geometry.clone();
    const material = this.mesh.material.clone();
    material.wireframe = false;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = this.mesh.name;

    try {
      const buffer = await new GLTFExporter().parseAsync(mesh, { binary: true });
      return new Blob([buffer], { type: "model/gltf-binary" });
    } finally {
      geometry.dispose();
      material.dispose();
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  #createGeometry() {
    const geometry = new THREE.PlaneGeometry(
      this.widthMeters, this.depthMeters, this.segmentsX, this.segmentsZ,
    ).rotateX(-Math.PI / 2);
    this.#displace(geometry);
    return geometry;
  }

  #rebuildGeometry() {
    const previousGeometry = this.mesh.geometry;
    this.mesh.geometry = this.#createGeometry();
    previousGeometry.dispose();
  }

  #sampleHeight(u, v) {
    const base = this.baseAtZero ? this.minElevation : 0;
    return (this.heightField.sample(u, v) - base) * this.heightScale;
  }

  #displace(geometry) {
    const position = geometry.getAttribute("position");
    let index = 0;
    for (let iz = 0; iz <= this.segmentsZ; iz++) {
      for (let ix = 0; ix <= this.segmentsX; ix++) {
        // Grid row zero is at -Z. PlaneGeometry's UV v runs the other way.
        position.setY(index++, this.#sampleHeight(ix / this.segmentsX, iz / this.segmentsZ));
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
}
