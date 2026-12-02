import fs from "node:fs";

const source = new URL("../src/3D_Models/Table.glb", import.meta.url);
const target = new URL("../src/3D_Models/Table-baked.glb", import.meta.url);
const file = fs.readFileSync(source);
const jsonEnd = 20 + file.readUInt32LE(12);
if (file.toString("ascii", 0, 4) !== "glTF" || file.readUInt32LE(4) !== 2 ||
    file.toString("ascii", 16, 20) !== "JSON" || file.toString("ascii", jsonEnd + 4, jsonEnd + 7) !== "BIN") {
  throw new Error("Expected a GLB 2.0 file with JSON and BIN chunks");
}

const binStart = jsonEnd + 8;
const binEnd = binStart + file.readUInt32LE(jsonEnd);
if (binEnd > file.length) {
  throw new Error(`Table.glb is truncated: expected ${binEnd} bytes, found ${file.length}. Re-export it from Blender.`);
}

const input = JSON.parse(file.toString("utf8", 20, jsonEnd));
const bin = file.subarray(binStart, binEnd);
const root = input.nodes.findIndex(({ name }) => name === "Table.001");
if (root < 0) throw new Error("Table.001 is missing from the Blender export");

const output = {
  asset: input.asset,
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [],
  meshes: [],
  materials: [],
  accessors: [],
  bufferViews: [],
  buffers: [],
};

const remapped = new Map();
const chunks = [];
let byteOffset = 0;

function copyIndex(collection, index, transform) {
  if (!remapped.has(collection)) remapped.set(collection, new Map());
  const indices = remapped.get(collection);
  if (indices.has(index)) return indices.get(index);
  const nextIndex = output[collection].length;
  indices.set(index, nextIndex);
  output[collection].push(null);
  output[collection][nextIndex] = transform(input[collection][index]);
  return nextIndex;
}

function copyView(index) {
  return copyIndex("bufferViews", index, (view) => {
    if (view.buffer !== 0 || view.extensions) throw new Error("Expected an uncompressed GLB buffer view");
    const start = view.byteOffset ?? 0;
    const end = start + view.byteLength;
    if (end > bin.length) throw new Error(`Table.glb buffer view ${index} exceeds the BIN chunk`);
    const bytes = bin.subarray(start, end);
    const padded = pad(bytes);
    const result = { ...view, byteOffset };
    chunks.push(padded);
    byteOffset += padded.length;
    return result;
  });
}

function copyAccessor(index) {
  return copyIndex("accessors", index, (source) => {
    const accessor = structuredClone(source);
    if (accessor.bufferView !== undefined) accessor.bufferView = copyView(accessor.bufferView);
    if (accessor.sparse) {
      for (const part of [accessor.sparse.indices, accessor.sparse.values]) {
        part.bufferView = copyView(part.bufferView);
      }
    }
    return accessor;
  });
}

function stripTextures(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stripTextures);
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !key.endsWith("Texture"))
    .map(([key, entry]) => [key, stripTextures(entry)]));
}

function copyAttributes(attributes) {
  return Object.fromEntries(Object.entries(attributes).map(([name, index]) => [name, copyAccessor(index)]));
}

function copyMesh(index) {
  return copyIndex("meshes", index, (source) => {
    const mesh = structuredClone(source);
    for (const primitive of mesh.primitives) {
      primitive.attributes = copyAttributes(primitive.attributes);
      if (primitive.indices !== undefined) primitive.indices = copyAccessor(primitive.indices);
      if (primitive.targets) primitive.targets = primitive.targets.map(copyAttributes);
      if (primitive.material !== undefined) {
        primitive.material = copyIndex("materials", primitive.material, stripTextures);
      }
    }
    return mesh;
  });
}

function copyNode(index) {
  return copyIndex("nodes", index, (source) => {
    const node = { ...source };
    if (node.children) node.children = node.children.map(copyNode);
    if (node.mesh !== undefined) node.mesh = copyMesh(node.mesh);
    return node;
  });
}

function pad(bytes, fill = 0) {
  return Buffer.concat([bytes, Buffer.alloc((4 - bytes.length % 4) % 4, fill)]);
}

function chunkHeader(length, type) {
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32LE(length, 0);
  bytes.writeUInt32LE(type, 4);
  return bytes;
}

copyNode(root);
output.buffers.push({ byteLength: byteOffset });
const jsonChunk = pad(Buffer.from(JSON.stringify(output)), 0x20);
const binChunk = Buffer.concat(chunks);
const header = Buffer.alloc(12);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonChunk.length + binChunk.length, 8);
const result = Buffer.concat([
  header,
  chunkHeader(jsonChunk.length, 0x4e4f534a),
  jsonChunk,
  chunkHeader(binChunk.length, 0x004e4942),
  binChunk,
]);
fs.writeFileSync(target, result);
console.log(`Table-baked.glb (${result.length} bytes)`);
