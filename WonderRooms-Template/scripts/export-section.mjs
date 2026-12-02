// Exporte une section de la montagne en GLB autonome (pour Blender).
//
//   node scripts/export-section.mjs [section] [sortie.glb]
//   ex. node scripts/export-section.mjs orange exports/mountain-orange.glb
//
// La découpe est exacte : les triangles à cheval sur une limite sont coupés au plan, et les faces
// coupées sont refermées (matériau « MountainSides ») pour obtenir un volume fermé.
// Le résultat reste dans le repère d'origine du fichier (mètres) : importé dans Blender à côté
// de moutain-test.glb, il se superpose exactement à la montagne complète.

import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Mêmes valeurs que MountainModel (width, rotation par défaut) et Stations.sectionBounds().
const SOURCE = "public/moutain-test.glb";
const WIDTH = 8.6;
const ROTATION = -Math.PI / 2;
const ROWS = [
  { zMin: -Infinity, zMax: -2 },
  { zMin: -2, zMax: 0.5 },
  { zMin: 0.5, zMax: Infinity },
];
const SECTIONS = {
  orange: { side: -1, row: 0 },
  red: { side: -1, row: 1 },
  green: { side: -1, row: 2 },
  black: { side: 1, row: 0 },
  blue: { side: 1, row: 1 },
  pink: { side: 1, row: 2 },
};
const SIDES_MATERIAL = "MountainSides";
const ON_PLANE = 1e-7;

const id = process.argv[2] ?? "orange";
const output = process.argv[3] ?? `exports/mountain-${id}.glb`;
if (!SECTIONS[id]) throw new Error(`Section inconnue « ${id} » (${Object.keys(SECTIONS).join(", ")})`);
const { side, row } = SECTIONS[id];
const bounds = { xMin: side < 0 ? -Infinity : 0, xMax: side < 0 ? 0 : Infinity, ...ROWS[row] };

const file = fs.readFileSync(SOURCE);
const gltf = await new Promise((resolve, reject) =>
  new GLTFLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "", resolve, reject),
);

// Même placement que MountainModel, pour exprimer les limites dans le repère du fichier.
const model = gltf.scene;
model.rotation.y = ROTATION;
model.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(model);
const size = box.getSize(new THREE.Vector3());
const center = box.getCenter(new THREE.Vector3());
const scale = WIDTH / Math.max(size.x, size.z);
model.scale.setScalar(scale);
model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
model.updateMatrixWorld(true);

const meshes = [];
model.traverse((child) => child.isMesh && meshes.push(child));
const attributes = meshes[0].geometry.attributes;
for (const mesh of meshes) {
  if (mesh.geometry.attributes.position !== attributes.position) throw new Error("Primitives sans sommets partagés");
}
const toWorld = meshes[0].matrixWorld.clone();
const toModel = toWorld.clone().invert();

// Plans de coupe (repère monde de l'app) : on garde dot(normal, p) <= constant.
const planes = [];
if (Number.isFinite(bounds.xMax)) planes.push({ normal: new THREE.Vector3(1, 0, 0), constant: bounds.xMax });
if (Number.isFinite(bounds.xMin)) planes.push({ normal: new THREE.Vector3(-1, 0, 0), constant: -bounds.xMin });
if (Number.isFinite(bounds.zMax)) planes.push({ normal: new THREE.Vector3(0, 0, 1), constant: bounds.zMax });
if (Number.isFinite(bounds.zMin)) planes.push({ normal: new THREE.Vector3(0, 0, -1), constant: -bounds.zMin });

// Sommets : tableaux extensibles, les sommets d'origine d'abord.
const vertices = { position: [], normal: [], uv: [], world: [] };
const p = new THREE.Vector3();
for (let i = 0; i < attributes.position.count; i++) addVertex(
  [attributes.position.getX(i), attributes.position.getY(i), attributes.position.getZ(i)],
  [attributes.normal.getX(i), attributes.normal.getY(i), attributes.normal.getZ(i)],
  [attributes.uv.getX(i), attributes.uv.getY(i)],
);

function addVertex(position, normal, uv) {
  vertices.position.push(position);
  vertices.normal.push(normal);
  vertices.uv.push(uv);
  vertices.world.push(p.fromArray(position).applyMatrix4(toWorld).toArray());
  return vertices.position.length - 1;
}

// Triangles regroupés par matériau.
const materials = meshes.map((mesh) => mesh.material);
let triangles = [];
meshes.forEach((mesh, m) => {
  const index = mesh.geometry.index.array;
  for (let t = 0; t < index.length; t += 3) triangles.push({ m, v: [index[t], index[t + 1], index[t + 2]] });
});
const totalBefore = triangles.length;
const sidesIndex = Math.max(0, materials.findIndex((material) => material.name === SIDES_MATERIAL));

for (const plane of planes) {
  const distances = new Map();
  const distance = (v) => {
    if (!distances.has(v)) {
      const d = p.fromArray(vertices.world[v]).dot(plane.normal) - plane.constant;
      distances.set(v, Math.abs(d) < ON_PLANE ? 0 : d);
    }
    return distances.get(v);
  };
  const cuts = new Map();
  const cut = (a, b) => {
    // Ordre canonique par position : deux arêtes de même géométrie donnent le même point.
    const [s, e] = compare(vertices.position[a], vertices.position[b]) <= 0 ? [a, b] : [b, a];
    const key = `${s}_${e}`;
    if (!cuts.has(key)) {
      const t = distance(s) / (distance(s) - distance(e));
      const v = addVertex(
        lerp(vertices.position[s], vertices.position[e], t),
        normalize(lerp(vertices.normal[s], vertices.normal[e], t)),
        lerp(vertices.uv[s], vertices.uv[e], t),
      );
      distances.set(v, 0);
      cuts.set(key, v);
    }
    return cuts.get(key);
  };

  const kept = [];
  const segments = [];
  for (const triangle of triangles) {
    const d = triangle.v.map(distance);
    if (d.every((x) => x <= 0)) {
      kept.push(triangle);
      for (let i = 0; i < 3; i++) {
        if (d[i] === 0 && d[(i + 1) % 3] === 0) segments.push([triangle.v[i], triangle.v[(i + 1) % 3]]);
      }
      continue;
    }
    if (d.every((x) => x >= 0)) continue;

    // Sutherland–Hodgman sur un triangle.
    const polygon = [];
    for (let i = 0; i < 3; i++) {
      const a = triangle.v[i];
      const b = triangle.v[(i + 1) % 3];
      const da = d[i];
      const db = d[(i + 1) % 3];
      if (da <= 0) polygon.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) polygon.push(cut(a, b));
    }
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      if (distance(a) === 0 && distance(b) === 0 && a !== b) segments.push([a, b]);
    }
    for (let i = 1; i < polygon.length - 1; i++) kept.push({ m: triangle.m, v: [polygon[0], polygon[i], polygon[i + 1]] });
  }

  triangles = kept.concat(capTriangles(segments, plane));
}

function capTriangles(segments, plane) {
  // Soude les points de coupe par position, annule les arêtes présentes dans les deux sens.
  const weld = new Map();
  const canonical = (v) => {
    const key = vertices.world[v].map((x) => x.toFixed(7)).join(",");
    if (!weld.has(key)) weld.set(key, v);
    return weld.get(key);
  };
  const edges = new Map();
  for (const [a, b] of segments) {
    const s = canonical(a);
    const e = canonical(b);
    if (s === e) continue;
    const reverse = `${e}>${s}`;
    if (edges.has(reverse)) edges.delete(reverse);
    else edges.set(`${s}>${e}`, [s, e]);
  }
  const next = new Map();
  for (const [s, e] of edges.values()) {
    if (next.has(s)) throw new Error("Contour de coupe ambigu (maillage non manifold ?)");
    next.set(s, e);
  }

  const loops = [];
  const visited = new Set();
  for (const start of next.keys()) {
    if (visited.has(start)) continue;
    const loop = [];
    let v = start;
    while (v !== undefined && !visited.has(v)) {
      visited.add(v);
      loop.push(v);
      v = next.get(v);
    }
    if (v !== start) throw new Error("Contour de coupe ouvert : le maillage n'est pas fermé");
    loops.push(loop);
  }

  // Repère 2D du plan : u horizontal, y vertical.
  const n = plane.normal;
  const u = new THREE.Vector3(0, 1, 0).cross(n);
  const to2D = (v) => {
    p.fromArray(vertices.world[v]);
    return new THREE.Vector2(p.dot(u), p.y);
  };
  const shapes = loops.map((loop) => ({ loop, points: loop.map(to2D) }));
  for (const shape of shapes) shape.area = THREE.ShapeUtils.area(shape.points);
  shapes.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const outers = [];
  for (const shape of shapes) {
    const parent = outers.find((outer) => contains(outer.points, shape.points[0]));
    if (parent && outers.every((outer) => outer === parent || !contains(outer.points, shape.points[0]))) parent.holes.push(shape);
    else outers.push({ ...shape, holes: [] });
  }

  // Normale vers l'extérieur du volume = normale du plan, dans le repère du fichier.
  const normal = n.clone().transformDirection(toModel).toArray();
  const triangles = [];
  for (const outer of outers) {
    const loop = [...outer.loop, ...outer.holes.flatMap((hole) => hole.loop)];
    const capVertices = loop.map((v) => {
      p.fromArray(vertices.world[v]);
      return addVertex(vertices.position[v], normal, [p.dot(u) / WIDTH, p.y / WIDTH]);
    });
    const faces = THREE.ShapeUtils.triangulateShape(outer.points, outer.holes.map((hole) => hole.points));
    for (const face of faces) {
      const v = face.map((i) => capVertices[i]);
      if (facing(v) < 0) v.reverse();
      triangles.push({ m: sidesIndex, v });
    }
  }
  console.log(`  coupe ${n.toArray().join(",")} : ${loops.length} contour(s), ${triangles.length} triangles de fermeture`);
  return triangles;

  function facing([a, b, c]) {
    const [pa, pb, pc] = [a, b, c].map((v) => new THREE.Vector3().fromArray(vertices.world[v]));
    return pb.sub(pa).cross(pc.sub(pa)).dot(n);
  }
}

// Vérifications : limites respectées et volume fermé.
const used = [...new Set(triangles.flatMap((triangle) => triangle.v))];
const worldBox = new THREE.Box3();
for (const v of used) worldBox.expandByPoint(p.fromArray(vertices.world[v]));
const edgeCount = new Map();
for (const { v } of triangles) {
  const keys = v.map((i) => vertices.world[i].map((x) => x.toFixed(6)).join(","));
  for (let i = 0; i < 3; i++) {
    const [a, b] = [keys[i], keys[(i + 1) % 3]].sort();
    edgeCount.set(`${a}|${b}`, (edgeCount.get(`${a}|${b}`) ?? 0) + 1);
  }
}
const openEdges = [...edgeCount.values()].filter((count) => count !== 2).length;

writeGlb(output);
console.log(`Section ${id} : ${triangles.length} triangles (sur ${totalBefore}), ${used.length} sommets`);
console.log(`  limites monde x [${worldBox.min.x.toFixed(3)}, ${worldBox.max.x.toFixed(3)}] z [${worldBox.min.z.toFixed(3)}, ${worldBox.max.z.toFixed(3)}]`);
console.log(`  arêtes non partagées par exactement 2 triangles : ${openEdges}`);
console.log(`  → ${output} (${(fs.statSync(output).size / 1e6).toFixed(1)} Mo)`);

function writeGlb(target) {
  const remap = new Map(used.map((v, i) => [v, i]));
  const count = used.length;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  used.forEach((v, i) => {
    position.set(vertices.position[v], i * 3);
    normal.set(vertices.normal[v], i * 3);
    uv.set(vertices.uv[v], i * 2);
  });
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) {
    min[i % 3] = Math.min(min[i % 3], position[i]);
    max[i % 3] = Math.max(max[i % 3], position[i]);
  }

  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let offset = 0;
  const addView = (array, target) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(padded);
    offset += padded.length;
    return bufferViews.length - 1;
  };
  const addAccessor = (accessor) => accessors.push(accessor) - 1;

  const attributesOut = {
    POSITION: addAccessor({ bufferView: addView(position, 34962), componentType: 5126, count, type: "VEC3", min, max }),
    NORMAL: addAccessor({ bufferView: addView(normal, 34962), componentType: 5126, count, type: "VEC3" }),
    TEXCOORD_0: addAccessor({ bufferView: addView(uv, 34962), componentType: 5126, count, type: "VEC2" }),
  };
  const primitives = [];
  materials.forEach((material, m) => {
    const indices = Uint32Array.from(triangles.filter((triangle) => triangle.m === m).flatMap((triangle) => triangle.v.map((v) => remap.get(v))));
    if (indices.length === 0) return;
    const view = addView(indices, 34963);
    primitives.push({
      attributes: attributesOut,
      indices: addAccessor({ bufferView: view, componentType: 5125, count: indices.length, type: "SCALAR" }),
      material: m,
      mode: 4,
    });
  });

  const json = {
    asset: { version: "2.0", generator: "WonderRooms export-section" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: `Mountain_${id}`, mesh: 0 }],
    meshes: [{ name: `Mountain_${id}`, primitives }],
    materials: materials.map((material) => gltf.parser.json.materials.find((source) => source.name === material.name)),
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };

  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
  const binChunk = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunkHeader = (length, type) => {
    const buffer = Buffer.alloc(8);
    buffer.writeUInt32LE(length, 0);
    buffer.writeUInt32LE(type, 4);
    return buffer;
  };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.concat([header, chunkHeader(jsonChunk.length, 0x4e4f534a), jsonChunk, chunkHeader(binChunk.length, 0x004e4942), binChunk]));
}

function lerp(a, b, t) {
  return a.map((x, i) => x + (b[i] - x) * t);
}

function normalize(v) {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function contains(polygon, point) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
