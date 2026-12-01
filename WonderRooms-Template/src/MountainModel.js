import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// La montagne est chargée une fois puis découpée en sections : chaque section reçoit
// seulement les triangles qui touchent sa zone (les sommets restent partagés), donc chaque
// triangle n'est dessiné qu'une fois au lieu de six. Les plans de clipping rognent ensuite
// la rangée de triangles à cheval sur une frontière pour garder des bords bien droits.
// Chaque section a ses propres matériaux et peut donc changer d'aspect indépendamment
// (c'est ce que font les animations des boutons, dans src/anims/).
// Nécessite `renderer.localClippingEnabled = true`.
export default class MountainModel {
  // `rotation` : rotation du modèle autour de l'axe vertical, en radians (négatif = sens
  // horaire vu du dessus). Appliquée avant le découpage : les sections restent fixes.
  constructor({ file, width = 5.6, x = 0, z = 0, rotation = 0, sections = [] }) {
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.disposed = false;
    // Promesse résolue quand le modèle est chargé et découpé (sections et matériaux prêts).
    this.ready = new Promise((resolve) => (this.resolveReady = resolve));

    // `sections` : [{ id, xMin, xMax, zMin, zMax }] en coordonnées locales du groupe.
    // Une limite absente (ou ±Infinity) laisse ce côté ouvert.
    this.sections = new Map(
      sections.map((bounds) => [bounds.id, { bounds, model: null, materials: [], color: null }]),
    );

    new GLTFLoader().load(file, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
      model.rotation.y = rotation;

      // Le modèle est en mètres (6 × 6 km) : on le ramène à `width` unités de large,
      // centré sur la dalle et posé à y = 0, en gardant les proportions réelles.
      // La boîte englobante tient compte de la rotation.
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = width / Math.max(size.x, size.z);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      // Le modèle n'a pas de parent : matrixWorld = passage des meshes au repère du groupe.
      model.updateMatrixWorld(true);
      this.group.updateMatrixWorld(true);

      const meshes = [];
      model.traverse((child) => {
        if (child.isMesh) meshes.push(child);
      });
      // Carte des hauteurs du terrain, pour poser des objets dessus (`heightAt`).
      this.heightGrid = buildHeightGrid(meshes, 192);

      if (this.sections.size === 0) {
        this.group.add(model);
        this.resolveReady();
        return;
      }

      const sectionList = [...this.sections.values()];
      // Pour chaque mesh : une géométrie par section (même ordre que `sectionList`).
      const pieces = meshes.map((mesh) =>
        splitGeometry(mesh.geometry, mesh.matrixWorld, sectionList.map((section) => section.bounds)),
      );
      sectionList.forEach((section, i) => {
        this.createSection(section, meshes.map((mesh, m) => ({ mesh, geometry: pieces[m][i] })));
      });
      this.resolveReady();
    });
  }

  createSection(section, pieces) {
    const group = new THREE.Group();
    const planes = this.createClippingPlanes(section.bounds);

    for (const { mesh, geometry } of pieces) {
      if (!geometry) continue; // aucun triangle de ce mesh dans la section
      const materials = [mesh.material].flat().map((material) => {
        const copy = material.clone();
        copy.clippingPlanes = planes;
        copy.clipShadows = true;
        copy.userData.baseColor = copy.color.clone();
        section.materials.push(copy);
        return copy;
      });
      const piece = new THREE.Mesh(geometry, Array.isArray(mesh.material) ? materials : materials[0]);
      piece.applyMatrix4(mesh.matrixWorld);
      piece.castShadow = true;
      piece.receiveShadow = true;
      group.add(piece);
    }

    section.model = group;
    this.group.add(group);
    this.applyColor(section);
  }

  createClippingPlanes({ xMin, xMax, zMin, zMax }) {
    // Les plans de clipping sont en coordonnées monde : on décale par la position du groupe.
    // Three.js garde les points où normal · p + constante ≥ 0.
    const origin = this.group.getWorldPosition(new THREE.Vector3());
    const planes = [];
    const add = (nx, nz, constant) => {
      if (Number.isFinite(constant)) planes.push(new THREE.Plane(new THREE.Vector3(nx, 0, nz), constant));
    };
    add(1, 0, -((xMin ?? -Infinity) + origin.x)); // x ≥ xMin
    add(-1, 0, (xMax ?? Infinity) + origin.x); // x ≤ xMax
    add(0, 1, -((zMin ?? -Infinity) + origin.z)); // z ≥ zMin
    add(0, -1, (zMax ?? Infinity) + origin.z); // z ≤ zMax
    return planes;
  }

  // Hauteur du terrain en (x, z), coordonnées locales du groupe ; `null` avant le chargement.
  heightAt(x, z) {
    const grid = this.heightGrid;
    if (!grid) return null;
    const { n, heights } = grid;
    // Interpolation bilinéaire entre les centres des cellules.
    const fx = THREE.MathUtils.clamp((x - grid.xMin) / grid.cellX - 0.5, 0, n - 1);
    const fz = THREE.MathUtils.clamp((z - grid.zMin) / grid.cellZ - 0.5, 0, n - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(x0 + 1, n - 1);
    const z1 = Math.min(z0 + 1, n - 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const top = THREE.MathUtils.lerp(heights[z0 * n + x0], heights[z0 * n + x1], tx);
    const bottom = THREE.MathUtils.lerp(heights[z1 * n + x0], heights[z1 * n + x1], tx);
    return THREE.MathUtils.lerp(top, bottom, tz);
  }

  // Limites d'une section ramenées aux bords du terrain ; `null` avant le chargement.
  getSectionBounds(id) {
    const section = this.sections.get(id);
    const terrain = this.heightGrid?.bounds;
    if (!section || !terrain) return null;
    const { xMin, xMax, zMin, zMax } = section.bounds;
    return {
      xMin: Math.max(xMin ?? -Infinity, terrain.xMin),
      xMax: Math.min(xMax ?? Infinity, terrain.xMax),
      zMin: Math.max(zMin ?? -Infinity, terrain.zMin),
      zMax: Math.min(zMax ?? Infinity, terrain.zMax),
    };
  }

  // Limites du terrain entier (coordonnées locales du groupe) ; `null` avant le chargement.
  getTerrainBounds() {
    return this.heightGrid?.bounds ?? null;
  }

  // Matériaux d'une section (un par mesh), pour en changer l'aspect ; vides avant `ready`.
  getSectionMaterials(id) {
    return this.sections.get(id)?.materials ?? [];
  }

  // Meshes d'une section (pour leur donner un matériau d'ombre, par ex.) ; vide avant `ready`.
  getSectionMeshes(id) {
    const meshes = [];
    this.sections.get(id)?.model?.traverse((child) => {
      if (child.isMesh) meshes.push(child);
    });
    return meshes;
  }

  // Couleur d'une section ; `null` rend la couleur d'origine du modèle (gris).
  setSectionColor(id, color) {
    const section = this.sections.get(id);
    if (!section) return;
    section.color = color;
    this.applyColor(section);
  }

  applyColor(section) {
    for (const material of section.materials) {
      if (section.color) material.color.set(section.color);
      else material.color.copy(material.userData.baseColor);
    }
  }

  dispose() {
    this.disposed = true;
    // Un Set évite de libérer deux fois une ressource partagée entre sections.
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => resources.add(material));
    });
    for (const resource of resources) resource.dispose();
    this.group.removeFromParent();
  }
}

// Répartit les triangles d'une géométrie entre les sections. Un triangle va dans chaque
// section que sa boîte englobante (en x/z, repère du groupe) touche : ceux à cheval sur une
// frontière vont des deux côtés, et le clipping les rogne. Les attributs (positions,
// normales, UV) sont partagés ; seul l'index change. Renvoie une géométrie par section,
// ou `null` si la section ne contient aucun triangle de ce mesh.
function splitGeometry(geometry, matrix, boundsList) {
  // Géométrie multi-matériaux : on garde l'entière (le clipping suffit à la découper).
  if (geometry.groups.length > 0) return boundsList.map(() => geometry);
  if (boundsList.length > 32) throw new Error("splitGeometry : 32 sections maximum");

  const position = geometry.attributes.position;
  const vertexCount = position.count;
  const index = geometry.index ? geometry.index.array : null;
  const triangleCount = (index ? index.length : vertexCount) / 3;

  // Coordonnées x/z de chaque sommet dans le repère du groupe.
  const e = matrix.elements;
  const xs = new Float32Array(vertexCount);
  const zs = new Float32Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    const x = position.getX(v);
    const y = position.getY(v);
    const z = position.getZ(v);
    xs[v] = e[0] * x + e[4] * y + e[8] * z + e[12];
    zs[v] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }

  const bounds = boundsList.map(({ xMin, xMax, zMin, zMax }) => ({
    xMin: xMin ?? -Infinity,
    xMax: xMax ?? Infinity,
    zMin: zMin ?? -Infinity,
    zMax: zMax ?? Infinity,
  }));

  // 1er passage : sections touchées par chaque triangle (un bit par section).
  const membership = new Uint32Array(triangleCount);
  const counts = new Array(bounds.length).fill(0);
  for (let t = 0; t < triangleCount; t++) {
    const a = index ? index[t * 3] : t * 3;
    const b = index ? index[t * 3 + 1] : t * 3 + 1;
    const c = index ? index[t * 3 + 2] : t * 3 + 2;
    const minX = Math.min(xs[a], xs[b], xs[c]);
    const maxX = Math.max(xs[a], xs[b], xs[c]);
    const minZ = Math.min(zs[a], zs[b], zs[c]);
    const maxZ = Math.max(zs[a], zs[b], zs[c]);
    let mask = 0;
    for (let s = 0; s < bounds.length; s++) {
      const box = bounds[s];
      if (maxX >= box.xMin && minX <= box.xMax && maxZ >= box.zMin && minZ <= box.zMax) {
        mask |= 1 << s;
        counts[s]++;
      }
    }
    membership[t] = mask;
  }

  // 2e passage : index de chaque section.
  const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
  const indices = counts.map((count) => new IndexArray(count * 3));
  const offsets = new Array(bounds.length).fill(0);
  for (let t = 0; t < triangleCount; t++) {
    const mask = membership[t];
    if (mask === 0) continue;
    for (let s = 0; s < bounds.length; s++) {
      if (!(mask & (1 << s))) continue;
      const target = indices[s];
      const o = offsets[s];
      target[o] = index ? index[t * 3] : t * 3;
      target[o + 1] = index ? index[t * 3 + 1] : t * 3 + 1;
      target[o + 2] = index ? index[t * 3 + 2] : t * 3 + 2;
      offsets[s] = o + 3;
    }
  }

  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return indices.map((array) => {
    if (array.length === 0) return null;
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      piece.setAttribute(name, attribute); // même attribut : envoyé une seule fois au GPU
    }
    piece.setIndex(new THREE.BufferAttribute(array, 1));
    piece.boundingSphere = geometry.boundingSphere.clone();
    return piece;
  });
}

// Grille n × n des hauteurs max du terrain (repère du groupe), pour `heightAt`.
// Le max par cellule ignore les bords verticaux du modèle et suit le dessus du relief.
function buildHeightGrid(meshes, n) {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  const cellX = (box.max.x - box.min.x) / n;
  const cellZ = (box.max.z - box.min.z) / n;
  const heights = new Float32Array(n * n).fill(-Infinity);
  const vertex = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const ix = Math.min(Math.floor((vertex.x - box.min.x) / cellX), n - 1);
      const iz = Math.min(Math.floor((vertex.z - box.min.z) / cellZ), n - 1);
      const k = iz * n + ix;
      if (vertex.y > heights[k]) heights[k] = vertex.y;
    }
  }
  for (let k = 0; k < heights.length; k++) {
    if (heights[k] === -Infinity) heights[k] = box.min.y;
  }
  return {
    n,
    heights,
    cellX,
    cellZ,
    xMin: box.min.x,
    zMin: box.min.z,
    bounds: { xMin: box.min.x, xMax: box.max.x, zMin: box.min.z, zMax: box.max.z },
  };
}
