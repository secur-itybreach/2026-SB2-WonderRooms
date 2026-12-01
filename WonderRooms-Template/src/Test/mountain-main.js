import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import GUI from "three/addons/libs/lil-gui.module.min.js";
import Mountain from "./Mountain.js";
import DemHeightSource from "./terrain/DemHeightSource.js";
import ProceduralHeightSource from "./terrain/ProceduralHeightSource.js";
import cropHeightField from "./terrain/cropHeightField.js";

const TILES = {
  cervinBig: {
    label: "Cervin 12×7 km (2 m)",
    file: "cervin_12x7km_2m_2056.tif",
    url: new URL("./Data/cervin_12x7km_2m_2056.tif", import.meta.url).href,
  },
  cervin: {
    label: "Cervin 6×6 km (2 m)",
    file: "cervin_6km_2m_2056.tif",
    url: new URL("./Data/cervin_6km_2m_2056.tif", import.meta.url).href,
  },
  alti2614: {
    label: "swissALTI3D 2614-1091 1 km (0.5 m)",
    file: "swissalti3d_2024_2614-1091_0.5_2056_5728.tif",
    url: new URL("./Data/swissalti3d_2024_2614-1091_0.5_2056_5728.tif", import.meta.url).href,
  },
};
const demSource = new DemHeightSource();
const proceduralSource = new ProceduralHeightSource();
const sourceSelection = { source: "swisstopo", tile: "cervinBig", dataResolution: 1000 };
let requestId = 0;
let isPreviewTerrain = true;
const sourceParams = {
  seed: 1,
  resolution: 257,
  cellSize: 20,
  octaves: 5,
  lacunarity: 2,
  gain: 0.5,
  ridged: 0.5,
  peakHeight: 1800,
  falloff: 0.85,
};
const meshParams = {
  segments: 256, heightScale: 1, wireframe: false, flatShading: false, solid: true, baseDepth: 200,
};
let fullHeightField = generateHeightField();
let fullSegments = meshParams.segments;
const cropParams = {
  centerX: 0,
  centerZ: 0,
  sizeX: fullHeightField.widthMeters,
  sizeZ: fullHeightField.depthMeters,
  square: false,
  cropped: false,
};
const mountain = new Mountain({
  heightField: fullHeightField,
  segmentsX: meshParams.segments,
  segmentsZ: meshParams.segments,
  heightScale: meshParams.heightScale,
  wireframe: meshParams.wireframe,
  flatShading: meshParams.flatShading,
  base: { depth: meshParams.baseDepth },
});

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdddddd);
scene.add(mountain.group);

const perspectiveCamera = new THREE.PerspectiveCamera(45, 1, 5, 60000);
// Same view as the app (src/App.js): orthographic, from (12, 13.5, 12). The app turns the
// model (`rotation` in App.createMountain), so the sandbox turns the camera the other way to
// show the same face. "Rotation" uses the same value as the app (default -180°).
const orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 100);
const APP_CAMERA_DIRECTION = new THREE.Vector3(12, 13.5, 12).normalize();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
let orthoDistance = 1;
// App framing: half-height 7.6 for a mountain 8.6 units wide.
const APP_HALF_HEIGHT_RATIO = 7.6 / 8.6;
const cameraParams = { camera: "perspective", rotation: -180 };
let camera = perspectiveCamera;

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.01;

const boxGeometry = new THREE.BoxGeometry();
const cropFaces = new THREE.Mesh(boxGeometry, new THREE.MeshBasicMaterial({
  color: 0x00e5ff,
  transparent: true,
  opacity: 0.08,
  depthWrite: false,
}));
const cropEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(boxGeometry),
  new THREE.LineBasicMaterial({ color: 0x00e5ff }),
);
const cropBox = new THREE.Group();
cropBox.add(cropFaces, cropEdges);
scene.add(cropBox);

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode("translate");
transformControls.showY = false;
transformControls.attach(cropBox);
transformControls.addEventListener("dragging-changed", setCropDragging);
transformControls.addEventListener("objectChange", moveCropBox);
const transformHelper = transformControls.getHelper();
scene.add(transformHelper);

scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.4));
const sunlight = new THREE.DirectionalLight(0xffffff, 2);
sunlight.position.set(-4500, 2400, 3000);
scene.add(sunlight);

let grid;
let gridSize;
let displayedDem;
let framedTile;
let framedWidth;
let framedDepth;
const info = {
  width: 0,
  depth: 0,
  minElevation: 0,
  maxElevation: 0,
  vertexCount: 0,
  cropSize: "—",
  originE: "—",
  originN: "—",
};

const gui = new GUI({ title: "Mountain" });
gui.add(sourceSelection, "source", ["procedural", "swisstopo"])
  .name("Source").onChange(setSource);
const sourceFolder = gui.addFolder("Procedural");
const seedController = sourceFolder.add(sourceParams, "seed").min(0).step(1)
  .onFinishChange(setSeed);
sourceFolder.add(sourceParams, "resolution", 65, 1025, 1)
  .name("Data resolution").onFinishChange(setResolution);
sourceFolder.add(sourceParams, "cellSize", 5, 40, 1).name("Cell size (m)").onFinishChange(setCellSize);
sourceFolder.add(sourceParams, "octaves", 1, 16, 1).onFinishChange(setOctaves);
sourceFolder.add(sourceParams, "lacunarity", 1, 4, 0.01).onFinishChange(setLacunarity);
sourceFolder.add(sourceParams, "gain", 0, 1, 0.01).onFinishChange(setGain);
sourceFolder.add(sourceParams, "ridged", 0, 1, 0.01).onFinishChange(setRidged);
sourceFolder.add(sourceParams, "peakHeight", 0, 5000, 1).onFinishChange(setPeakHeight);
sourceFolder.add(sourceParams, "falloff", 0, 1, 0.01).onFinishChange(setFalloff);
sourceFolder.add({ randomizeSeed }, "randomizeSeed").name("Randomize seed");

const demFolder = gui.addFolder("swisstopo");
const tileOptions = Object.fromEntries(Object.entries(TILES).map(([key, tile]) => [tile.label, key]));
demFolder.add(sourceSelection, "tile", tileOptions).name("Tile").onChange(setTile);
demFolder.add(sourceSelection, "dataResolution", [250, 500, 1000, 1500, 3000])
  .name("Data resolution").onChange(setDataResolution);

const meshFolder = gui.addFolder("Mesh");
const segmentsController = meshFolder.add(meshParams, "segments", 16, 1024, 1).onChange(setSegments);
meshFolder.add(meshParams, "heightScale", 0.5, 5, 0.01).onChange(setHeightScale);
meshFolder.add(meshParams, "wireframe").onChange(setWireframe);
meshFolder.add(meshParams, "flatShading").onChange(setFlatShading);
meshFolder.add(meshParams, "solid").name("Solid").onChange(setBase);
meshFolder.add(meshParams, "baseDepth", 1, 1000, 1).name("Base depth (m)").onChange(setBase);

const cropFolder = gui.addFolder("Crop");
const centerXController = cropFolder.add(cropParams, "centerX").name("Center X (m)").step(0.1).onChange(updateCropBox);
const centerZController = cropFolder.add(cropParams, "centerZ").name("Center Z (m)").step(0.1).onChange(updateCropBox);
const sizeXController = cropFolder.add(cropParams, "sizeX").name("Size X (m)").step(0.1).onChange(updateCropBox);
const sizeZController = cropFolder.add(cropParams, "sizeZ").name("Size Z (m)").step(0.1).onChange(updateCropBox);
const squareController = cropFolder.add(cropParams, "square").onChange(updateCropBox);
cropFolder.add({ applyCrop }, "applyCrop").name("Apply crop");
cropFolder.add({ editCrop }, "editCrop").name("Edit crop / Show full");
cropFolder.add({ resetCrop }, "resetCrop").name("Reset to full tile");

const infoFolder = gui.addFolder("Info");
infoFolder.add(info, "width").name("Width (m)").disable().listen();
infoFolder.add(info, "depth").name("Depth (m)").disable().listen();
infoFolder.add(info, "cropSize").name("Crop size (m)").disable().listen();
infoFolder.add(info, "minElevation").name("Min elevation (m)").decimals(2).disable().listen();
infoFolder.add(info, "maxElevation").name("Max elevation (m)").decimals(2).disable().listen();
infoFolder.add(info, "originE").name("LV95 origin E").disable().listen();
infoFolder.add(info, "originN").name("LV95 origin N").disable().listen();
infoFolder.add(info, "vertexCount").name("Vertex count").disable().listen();

gui.add(cameraParams, "camera", { Perspective: "perspective", "Orthographic (app view)": "orthographic" })
  .name("Camera").onChange(setCamera);
const rotationController = gui.add(cameraParams, "rotation", -180, 180, 1)
  .name("Rotation (°)").onChange(setRotation).hide();

gui.addFolder("Export").add({ downloadGLB }, "downloadGLB").name("Download GLB");

function generateHeightField() {
  const { resolution, ...params } = sourceParams;
  return proceduralSource.generate({ ...params, cols: resolution, rows: resolution });
}

function setSource() {
  const isDem = sourceSelection.source === "swisstopo";
  sourceFolder.show(!isDem);
  demFolder.show(isDem);

  if (isDem) {
    loadDem();
  } else {
    requestId++;
    isPreviewTerrain = false;
    infoFolder.title("Info");
    regenerate();
  }
}

function setTile() {
  loadDem();
}

function setDataResolution() {
  loadDem();
}

async function loadDem() {
  const id = ++requestId;
  const { tile, dataResolution } = sourceSelection;
  infoFolder.title("Info (loading…)");

  try {
    const heightField = await demSource.load(TILES[tile].url, { maxSize: dataResolution });
    if (id !== requestId) return;

    // The first DEM replaces the procedural preview if its crop is still untouched.
    if (isPreviewTerrain && !cropParams.cropped && !cropParams.square
      && cropParams.sizeX === fullHeightField.widthMeters
      && cropParams.sizeZ === fullHeightField.depthMeters) {
      cropParams.sizeX = heightField.widthMeters;
      cropParams.sizeZ = heightField.depthMeters;
    }
    displayedDem = { tile, dataResolution };
    setFullHeightField(heightField, Math.min(heightField.cols - 1, 1024));
    isPreviewTerrain = false;
  } catch (error) {
    if (id === requestId) console.error("Mountain DEM load failed", error);
  } finally {
    if (id === requestId) infoFolder.title("Info");
  }
}

function setSeed() {
  regenerate();
}

function setResolution() {
  regenerate();
}

function setCellSize() {
  regenerate();
}

function setOctaves() {
  regenerate();
}

function setLacunarity() {
  regenerate();
}

function setGain() {
  regenerate();
}

function setRidged() {
  regenerate();
}

function setPeakHeight() {
  regenerate();
}

function setFalloff() {
  regenerate();
}

function regenerate() {
  displayedDem = undefined;
  setFullHeightField(generateHeightField(), fullSegments);
}

function randomizeSeed() {
  sourceParams.seed = Math.floor(Math.random() * 0x100000000);
  seedController.updateDisplay();
  regenerate();
}

function setSegments(segments) {
  mountain.setResolution(segments, segments);
  if (!cropParams.cropped) fullSegments = segments;
  syncView();
}

function setHeightScale(heightScale) {
  mountain.setHeightScale(heightScale);
  updateCropBox();
}

function setWireframe(wireframe) {
  mountain.setWireframe(wireframe);
}

function setFlatShading(flatShading) {
  mountain.setFlatShading(flatShading);
}

function setBase() {
  mountain.setBase(meshParams.solid ? { depth: meshParams.baseDepth } : null);
  updateCropBox();
  syncView();
}

function setFullHeightField(heightField, segments) {
  fullHeightField = heightField;
  fullSegments = segments;
  const { widthMeters, depthMeters, cellSize } = heightField;
  centerXController.min(-widthMeters / 2).max(widthMeters / 2);
  centerZController.min(-depthMeters / 2).max(depthMeters / 2);
  sizeXController.min(Math.min(10 * cellSize, widthMeters)).max(widthMeters);
  sizeZController.min(Math.min(10 * cellSize, depthMeters)).max(depthMeters);
  editCrop();
}

function setTerrain(heightField, segmentsX, segmentsZ) {
  const resolutionChanged = segmentsX !== mountain.segmentsX || segmentsZ !== mountain.segmentsZ;
  const reducesResolution = Math.max(segmentsX, segmentsZ)
    < Math.max(mountain.segmentsX, mountain.segmentsZ);
  if (resolutionChanged && reducesResolution) mountain.setResolution(segmentsX, segmentsZ);
  mountain.setHeightField(heightField);
  if (resolutionChanged && !reducesResolution) mountain.setResolution(segmentsX, segmentsZ);
  updateCropBox();
  meshParams.segments = segmentsX;
  segmentsController.updateDisplay();
  syncView();
}

function setCropDragging(event) {
  controls.enabled = !event.value;
}

function moveCropBox() {
  cropParams.centerX = Math.round(cropBox.position.x * 10) / 10;
  cropParams.centerZ = Math.round(cropBox.position.z * 10) / 10;
  updateCropBox();
}

function updateCropBox() {
  const { widthMeters, depthMeters, cellSize, min, max } = fullHeightField;
  const clamp = THREE.MathUtils.clamp;
  const maxSizeX = cropParams.square ? Math.min(widthMeters, depthMeters) : widthMeters;
  cropParams.sizeX = clamp(cropParams.sizeX, Math.min(10 * cellSize, maxSizeX), maxSizeX);
  cropParams.sizeZ = cropParams.square
    ? cropParams.sizeX
    : clamp(cropParams.sizeZ, Math.min(10 * cellSize, depthMeters), depthMeters);
  const limitX = (widthMeters - cropParams.sizeX) / 2;
  const limitZ = (depthMeters - cropParams.sizeZ) / 2;
  cropParams.centerX = clamp(cropParams.centerX, -limitX, limitX);
  cropParams.centerZ = clamp(cropParams.centerZ, -limitZ, limitZ);

  const bottom = mountain.bottomY ?? 0;
  const height = (max - min) * mountain.heightScale + 2 * cellSize - bottom;
  cropBox.position.set(cropParams.centerX, bottom + height / 2, cropParams.centerZ);
  cropBox.scale.set(cropParams.sizeX, height, cropParams.sizeZ);
  cropBox.visible = !cropParams.cropped;
  transformControls.enabled = cropBox.visible;
  transformHelper.visible = cropBox.visible;

  centerXController.updateDisplay();
  centerZController.updateDisplay();
  sizeXController.updateDisplay();
  sizeZController.disable(cropParams.square).updateDisplay();
  squareController.updateDisplay();
  if (!cropParams.cropped) setCropSize(cropParams.sizeX, cropParams.sizeZ);
}

function applyCrop() {
  const { centerX, centerZ, sizeX, sizeZ } = cropParams;
  const heightField = cropHeightField(fullHeightField, {
    minX: centerX - sizeX / 2,
    maxX: centerX + sizeX / 2,
    minZ: centerZ - sizeZ / 2,
    maxZ: centerZ + sizeZ / 2,
  });
  cropParams.cropped = true;
  updateCropBox();
  framedWidth = undefined;
  const segmentsX = Math.min(heightField.cols - 1, 1024);
  const segmentsZ = Math.min(heightField.rows - 1, 1024);
  setTerrain(heightField, segmentsX, segmentsZ);
  setCropSize(heightField.widthMeters, heightField.depthMeters);
}

function editCrop() {
  if (cropParams.cropped) framedWidth = undefined;
  cropParams.cropped = false;
  updateCropBox();
  if (mountain.heightField !== fullHeightField) setTerrain(fullHeightField, fullSegments, fullSegments);
}

function resetCrop() {
  if (fullHeightField.widthMeters !== fullHeightField.depthMeters) cropParams.square = false;
  Object.assign(cropParams, {
    centerX: 0,
    centerZ: 0,
    sizeX: fullHeightField.widthMeters,
    sizeZ: fullHeightField.depthMeters,
  });
  editCrop();
}

function formatMeters(value) {
  return String(Number(value.toFixed(2)));
}

function setCropSize(width, depth) {
  info.cropSize = formatMeters(width) + " × " + formatMeters(depth);
}

function syncView() {
  info.width = mountain.widthMeters;
  info.depth = mountain.depthMeters;
  info.minElevation = mountain.minElevation;
  info.maxElevation = mountain.maxElevation;
  info.vertexCount = mountain.mesh.geometry.getAttribute("position").count;

  const geo = mountain.heightField.geo;
  info.originE = geo ? formatMeters(geo.originX) : "—";
  info.originN = geo ? formatMeters(geo.originY) : "—";

  const size = Math.max(info.width, info.depth);
  if (gridSize !== size) {
    disposeGrid();
    gridSize = size;
    grid = new THREE.GridHelper(gridSize, 16, 0x888888, 0xaaaaaa);
    scene.add(grid);
  }
  grid.position.y = (mountain.bottomY ?? 0) - 1;

  const tile = displayedDem?.tile;
  if (framedTile !== tile || framedWidth !== info.width || framedDepth !== info.depth) {
    framedTile = tile;
    framedWidth = info.width;
    framedDepth = info.depth;
    reframeCamera(size);
  }
}

function setCamera() {
  const isOrtho = cameraParams.camera === "orthographic";
  camera = isOrtho ? orthographicCamera : perspectiveCamera;
  controls.object = camera;
  transformControls.camera = camera;
  // Like the app: zoom only in the orthographic view.
  controls.enableRotate = !isOrtho;
  controls.enablePan = !isOrtho;
  controls.minZoom = 0.6;
  controls.maxZoom = 3;
  rotationController.show(isOrtho);
  reframeCamera(Math.max(mountain.widthMeters, mountain.depthMeters));
}

function setRotation() {
  placeOrthographicCamera();
  updateOrthographicFrustum();
  controls.update();
}

// Same as turning the model by `rotation` in the app: the camera turns the other way around it.
function placeOrthographicCamera() {
  const angle = -THREE.MathUtils.degToRad(cameraParams.rotation);
  orthographicCamera.position.copy(APP_CAMERA_DIRECTION).applyAxisAngle(Y_AXIS, angle)
    .multiplyScalar(orthoDistance).add(controls.target);
  orthographicCamera.lookAt(controls.target);
}

function updateOrthographicFrustum() {
  // Like the app, fit the turned footprint: its bounding box grows between multiples of 90°.
  const angle = THREE.MathUtils.degToRad(cameraParams.rotation);
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const { widthMeters: w, depthMeters: d } = mountain;
  const orthoHalfHeight = Math.max(w * cos + d * sin, w * sin + d * cos) * APP_HALF_HEIGHT_RATIO;
  const aspect = window.innerWidth / window.innerHeight;
  const halfHeight = orthoHalfHeight / Math.min(aspect, 1);
  orthographicCamera.left = -halfHeight * aspect;
  orthographicCamera.right = halfHeight * aspect;
  orthographicCamera.top = halfHeight;
  orthographicCamera.bottom = -halfHeight;
  orthographicCamera.updateProjectionMatrix();
}

function reframeOrthographicCamera(size) {
  const bottom = mountain.bottomY ?? 0;
  const relief = (mountain.maxElevation - mountain.minElevation) * mountain.heightScale - bottom;
  const radius = Math.hypot(mountain.widthMeters, mountain.depthMeters, relief) / 2;
  // The app looks at the bottom of the model (the floor, y = 0).
  controls.target.set(0, bottom, 0);
  orthoDistance = radius * 3;
  placeOrthographicCamera();
  orthographicCamera.near = radius / 100;
  orthographicCamera.far = radius * 6;
  orthographicCamera.zoom = 1;
  updateOrthographicFrustum();
  controls.update();
}

function reframeCamera(size) {
  if (camera === orthographicCamera) {
    reframeOrthographicCamera(size);
    return;
  }
  const bottom = mountain.bottomY ?? 0;
  const relief = (mountain.maxElevation - mountain.minElevation) * mountain.heightScale - bottom;
  const radius = Math.hypot(mountain.widthMeters, mountain.depthMeters, relief) / 2;
  const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * camera.aspect);
  const distance = radius / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov));

  const heightField = mountain.heightField;
  const edgeSamples = 33;
  let west = 0;
  let east = 0;
  let north = 0;
  let south = 0;
  for (let i = 0; i < edgeSamples; i++) {
    const t = i / (edgeSamples - 1);
    west += heightField.sample(0, t);
    east += heightField.sample(1, t);
    north += heightField.sample(t, 0);
    south += heightField.sample(t, 1);
  }
  // Equal sample counts let us compare the sums directly.
  const x = west < east ? -1 : 1;
  const z = north < south ? -1 : 1;
  controls.target.set(0, bottom + relief / 2, 0);
  camera.position.set(x, 0.7, z).setLength(distance).add(controls.target);
  camera.near = size / 1000;
  camera.far = distance + size * 10 + radius;
  camera.updateProjectionMatrix();
  controls.update();
}

function disposeGrid() {
  if (grid) {
    grid.removeFromParent();
    grid.dispose();
  }
}

async function downloadGLB() {
  const base = displayedDem
    ? `mountain-${displayedDem.tile}-${displayedDem.dataResolution}`
    : `mountain-seed${sourceParams.seed}`;
  const suffix = cropParams.cropped
    ? `-crop-${formatMeters(mountain.widthMeters)}x${formatMeters(mountain.depthMeters)}m`
    : "";

  const baseSuffix = meshParams.solid ? `-base${meshParams.baseDepth}m` : "";

  try {
    const blob = await mountain.exportGLB();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = base + suffix + baseSuffix + ".glb";
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    console.error("Mountain GLB export failed", error);
  }
}

function resize() {
  perspectiveCamera.aspect = window.innerWidth / window.innerHeight;
  perspectiveCamera.updateProjectionMatrix();
  updateOrthographicFrustum();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function render() {
  controls.update();
  renderer.render(scene, camera);
}

function dispose() {
  requestId++;
  renderer.setAnimationLoop(null);
  window.removeEventListener("resize", resize);
  transformControls.dispose();
  transformHelper.removeFromParent();
  cropBox.removeFromParent();
  cropFaces.geometry.dispose();
  cropFaces.material.dispose();
  cropEdges.geometry.dispose();
  cropEdges.material.dispose();
  controls.dispose();
  gui.destroy();
  mountain.dispose();
  disposeGrid();
  renderer.dispose();
  renderer.domElement.remove();
}

resize();
setFullHeightField(fullHeightField, fullSegments);
syncView();
setSource();
window.addEventListener("resize", resize);
renderer.setAnimationLoop(render);

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(dispose);
}
