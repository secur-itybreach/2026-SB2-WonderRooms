import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function clampSegments(segments) {
  return Math.min(1024, Math.max(1, Math.trunc(segments) || 1));
}

export default class Mountain {
  #top;

  constructor({
    heightField,
    segmentsX = 256,
    segmentsZ = 256,
    heightScale = 1,
    baseAtZero = true,
    flatShading = false,
    wireframe = false,
    base = null,
  }) {
    if (!heightField) {
      throw new TypeError("Mountain requires a heightField");
    }

    this.heightField = heightField;
    this.segmentsX = clampSegments(segmentsX);
    this.segmentsZ = clampSegments(segmentsZ);
    this.heightScale = heightScale;
    this.baseAtZero = baseAtZero;
    this.base = base && { depth: Math.max(1, base.depth) };
    this.materials = [
      new THREE.MeshStandardMaterial({ name: "MountainTop", color: "#808080", flatShading, wireframe }),
      new THREE.MeshStandardMaterial({ name: "MountainSides", color: "#6b6258", flatShading, wireframe }),
      new THREE.MeshStandardMaterial({ name: "MountainBottom", color: "#4a4a4a", flatShading, wireframe }),
    ];

    this.group = new THREE.Group();
    this.mesh = new THREE.Mesh(
      this.#createGeometry(),
      this.base ? this.materials : this.materials[0],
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

  get bottomY() {
    if (!this.base) return undefined;
    const minY = this.baseAtZero ? 0 : this.minElevation * this.heightScale;
    return minY - this.base.depth;
  }

  setBase(base) {
    if (!this.base && !base) return;
    const wasSolid = Boolean(this.base);
    this.base = base && { depth: Math.max(1, base.depth) };
    if (wasSolid && base) {
      this.#updateBase();
      return;
    }

    this.mesh.material = base ? this.materials : this.materials[0];
    this.#rebuildGeometry();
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
    const geometry = this.mesh.geometry;
    if (!this.base) {
      this.#displace(geometry);
      geometry.computeBoundingSphere();
      return;
    }
    this.#displace(this.#top);
    const topCount = this.#top.attributes.position.count;
    geometry.attributes.normal.addUpdateRange(0, 3 * topCount);
    geometry.attributes.normal.needsUpdate = true;
    this.#updateBase(true);
  }

  setWireframe(wireframe) {
    for (const material of this.materials) material.wireframe = wireframe;
  }

  setFlatShading(flatShading) {
    for (const material of this.materials) {
      material.flatShading = flatShading;
      material.needsUpdate = true;
    }
  }

  getHeightAt(x, z) {
    const u = this.widthMeters === 0 ? 0 : x / this.widthMeters + 0.5;
    const v = this.depthMeters === 0 ? 0 : z / this.depthMeters + 0.5;
    return this.#sampleHeight(u, v);
  }

  async exportGLB() {
    const geometry = this.mesh.geometry.clone();
    const materials = this.materials.slice(0, this.base ? 3 : 1).map((source) => {
      const material = source.clone();
      material.wireframe = false;
      return material;
    });
    const mesh = new THREE.Mesh(geometry, this.base ? materials : materials[0]);
    mesh.name = this.mesh.name;

    try {
      const buffer = await new GLTFExporter().parseAsync(mesh, { binary: true });
      return new Blob([buffer], { type: "model/gltf-binary" });
    } finally {
      geometry.dispose();
      for (const material of materials) material.dispose();
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.#top?.dispose();
    this.#top = undefined;
    for (const material of this.materials) material.dispose();
  }

  #createGeometry() {
    const geometry = new THREE.PlaneGeometry(
      this.widthMeters, this.depthMeters, this.segmentsX, this.segmentsZ,
    ).rotateX(-Math.PI / 2);
    this.#displace(geometry);
    if (!this.base) {
      geometry.computeBoundingSphere();
      return geometry;
    }

    this.#top = geometry;
    const parts = [geometry, ...this.#createBaseGeometry()];
    const solid = mergeGeometries(parts, true);
    for (const part of parts.slice(1)) part.dispose();

    // The top uses views into the merged attributes and only its own indices.
    for (const name of ["position", "normal"]) {
      const count = geometry.attributes[name].array.length;
      geometry.setAttribute(name, new THREE.BufferAttribute(
        solid.attributes[name].array.subarray(0, count), 3,
      ));
    }
    geometry.setIndex(new THREE.BufferAttribute(
      solid.index.array.subarray(0, geometry.index.count), 1,
    ));
    geometry.deleteAttribute("uv");
    this.#updateSolidBounds(solid);
    return solid;
  }

  #edges() {
    const stride = this.segmentsX + 1;
    const southwest = this.segmentsZ * stride;
    const southeast = southwest + this.segmentsX;
    return [
      { start: 0, step: 1, segments: this.segmentsX, nx: 0, nz: -1 },
      { start: this.segmentsX, step: stride, segments: this.segmentsZ, nx: 1, nz: 0 },
      { start: southeast, step: -1, segments: this.segmentsX, nx: 0, nz: 1 },
      { start: southwest, step: -stride, segments: this.segmentsZ, nx: -1, nz: 0 },
    ];
  }

  #createBaseGeometry() {
    const { position, uv } = this.#top.attributes;
    const bottomY = this.bottomY;
    const relief = this.#top.boundingBox.max.y - bottomY;
    const perimeter = 2 * (this.widthMeters + this.depthMeters);
    const wallPositions = [];
    const wallNormals = [];
    const wallUVs = [];
    const wallIndices = [];
    const bottomPositions = [0, bottomY, 0];
    const bottomUVs = [0.5, 0.5];
    let distance = 0;

    for (const { start, step, segments, nx, nz } of this.#edges()) {
      const x = position.getX(start);
      const z = position.getZ(start);
      const length = nx === 0 ? this.widthMeters : this.depthMeters;

      for (let i = 0; i <= segments; i++) {
        const index = start + i * step;
        const topX = position.getX(index);
        const topY = position.getY(index);
        const topZ = position.getZ(index);
        const offset = i === segments ? length : Math.hypot(topX - x, topZ - z);
        const u = (distance + offset) / perimeter;
        const vertex = wallPositions.length / 3;

        wallPositions.push(topX, bottomY, topZ, topX, topY, topZ);
        wallNormals.push(nx, 0, nz, nx, 0, nz);
        wallUVs.push(u, 0, u, (topY - bottomY) / relief);

        // The next wall supplies the shared corner to the bottom fan.
        if (i < segments) {
          wallIndices.push(vertex, vertex + 1, vertex + 3, vertex, vertex + 3, vertex + 2);
          bottomPositions.push(topX, bottomY, topZ);
          bottomUVs.push(uv.getX(index), uv.getY(index));
        }
      }

      distance += length;
    }

    const bottomCount = bottomPositions.length / 3;
    const bottomNormals = [];
    const bottomIndices = [];
    for (let i = 0; i < bottomCount; i++) bottomNormals.push(0, -1, 0);
    for (let i = 1; i < bottomCount; i++) {
      bottomIndices.push(0, i, i + 1 < bottomCount ? i + 1 : 1);
    }

    return [
      this.#indexedGeometry(wallPositions, wallNormals, wallUVs, wallIndices),
      this.#indexedGeometry(bottomPositions, bottomNormals, bottomUVs, bottomIndices),
    ];
  }

  #indexedGeometry(positions, normals, uvs, indices) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
  }

  #updateBase(topChanged = false) {
    const geometry = this.mesh.geometry;
    const { position, uv } = geometry.attributes;
    const topCount = this.#top.attributes.position.count;
    const bottomY = this.bottomY;
    const relief = this.#top.boundingBox.max.y - bottomY;
    let vertex = topCount;

    for (const { start, step, segments } of this.#edges()) {
      for (let i = 0; i <= segments; i++) {
        position.setY(vertex++, bottomY);
        if (topChanged) position.setY(vertex, position.getY(start + i * step));
        uv.setY(vertex, (position.getY(vertex) - bottomY) / relief);
        vertex++;
      }
    }

    for (let i = vertex; i < position.count; i++) position.setY(i, bottomY);
    const positionStart = topChanged ? 0 : 3 * topCount;
    position.addUpdateRange(positionStart, position.array.length - positionStart);
    position.needsUpdate = true;
    uv.addUpdateRange(2 * topCount, 2 * (vertex - topCount));
    uv.needsUpdate = true;
    this.#updateSolidBounds(geometry);
  }

  #updateSolidBounds(geometry) {
    geometry.boundingBox ??= new THREE.Box3();
    geometry.boundingSphere ??= new THREE.Sphere();
    geometry.boundingBox.copy(this.#top.boundingBox);
    geometry.boundingBox.min.y = Math.min(geometry.boundingBox.min.y, Math.fround(this.bottomY));
    geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
  }

  #rebuildGeometry() {
    this.#top?.dispose();
    this.#top = undefined;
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
  }
}
