import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import GUI from "three/addons/libs/lil-gui.module.min.js";
import Mountain from "./Mountain.js";
import DemHeightSource from "./terrain/DemHeightSource.js";
import ProceduralHeightSource from "./terrain/ProceduralHeightSource.js";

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
const meshParams = { segments: 256, heightScale: 1, wireframe: false, flatShading: false };
const mountain = new Mountain({
  heightField: generateHeightField(),
  segmentsX: meshParams.segments,
  segmentsZ: meshParams.segments,
  heightScale: meshParams.heightScale,
  wireframe: meshParams.wireframe,
  flatShading: meshParams.flatShading,
});

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdddddd);
scene.add(mountain.group);

const camera = new THREE.PerspectiveCamera(45, 1, 5, 60000);

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.01;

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

const infoFolder = gui.addFolder("Info");
infoFolder.add(info, "width").name("Width (m)").disable().listen();
infoFolder.add(info, "depth").name("Depth (m)").disable().listen();
infoFolder.add(info, "minElevation").name("Min elevation (m)").decimals(2).disable().listen();
infoFolder.add(info, "maxElevation").name("Max elevation (m)").decimals(2).disable().listen();
infoFolder.add(info, "originE").name("LV95 origin E").disable().listen();
infoFolder.add(info, "originN").name("LV95 origin N").disable().listen();
infoFolder.add(info, "vertexCount").name("Vertex count").disable().listen();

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

    const segments = Math.min(heightField.cols - 1, 1024);
    if (segments < mountain.segmentsX) {
      mountain.setResolution(segments, segments);
      mountain.setHeightField(heightField);
    } else {
      mountain.setHeightField(heightField);
      if (segments !== mountain.segmentsX) mountain.setResolution(segments, segments);
    }
    displayedDem = { tile, dataResolution };
    meshParams.segments = segments;
    segmentsController.updateDisplay();
    syncView();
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
  mountain.setHeightField(generateHeightField());
  displayedDem = undefined;
  syncView();
}

function randomizeSeed() {
  sourceParams.seed = Math.floor(Math.random() * 0x100000000);
  seedController.updateDisplay();
  regenerate();
}

function setSegments(segments) {
  mountain.setResolution(segments, segments);
  syncView();
}

function setHeightScale(heightScale) {
  mountain.setHeightScale(heightScale);
}

function setWireframe(wireframe) {
  mountain.setWireframe(wireframe);
}

function setFlatShading(flatShading) {
  mountain.setFlatShading(flatShading);
}

function syncView() {
  info.width = mountain.widthMeters;
  info.depth = mountain.depthMeters;
  info.minElevation = mountain.minElevation;
  info.maxElevation = mountain.maxElevation;
  info.vertexCount = mountain.mesh.geometry.getAttribute("position").count;

  const geo = mountain.heightField.geo;
  info.originE = geo ? String(Math.round(geo.originX)) : "—";
  info.originN = geo ? String(Math.round(geo.originY)) : "—";

  const size = Math.max(info.width, info.depth);
  if (gridSize !== size) {
    disposeGrid();
    gridSize = size;
    grid = new THREE.GridHelper(gridSize, 16, 0x888888, 0xaaaaaa);
    grid.position.y = -1;
    scene.add(grid);
  }

  const tile = displayedDem?.tile;
  if (framedTile !== tile || framedWidth !== info.width || framedDepth !== info.depth) {
    framedTile = tile;
    framedWidth = info.width;
    framedDepth = info.depth;
    reframeCamera(size);
  }
}

function reframeCamera(size) {
  const relief = (mountain.maxElevation - mountain.minElevation) * mountain.heightScale;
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
  controls.target.set(0, relief / 2, 0);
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
  const filename = displayedDem
    ? `mountain-${displayedDem.tile}-${displayedDem.dataResolution}.glb`
    : `mountain-seed${sourceParams.seed}.glb`;

  try {
    const blob = await mountain.exportGLB();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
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
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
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
  controls.dispose();
  gui.destroy();
  mountain.dispose();
  disposeGrid();
  renderer.dispose();
  renderer.domElement.remove();
}

resize();
syncView();
setSource();
window.addEventListener("resize", resize);
renderer.setAnimationLoop(render);

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(dispose);
}
