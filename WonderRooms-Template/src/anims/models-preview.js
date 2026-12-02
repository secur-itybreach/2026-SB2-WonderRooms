import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import GUI from "three/addons/libs/lil-gui.module.min.js";
import Ufo from "./red/Ufo.js";
import BlackHole from "./black/BlackHole.js";
import Knife from "./pink/Knife.js";
import Cherry from "./pink/Cherry.js";
import Monster from "./orange/Monster.js";
import TerrainWall from "./shared/TerrainWall.js";
import TerrainShards from "./black/TerrainShards.js";
import { createCakeSideMaterial } from "./pink/CakeSideMaterial.js";
import Spatula from "./pink/Spatula.js";
import Sprinkles from "./pink/Sprinkles.js";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20232a);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(1.5, 8, 18);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, -2.5);
controls.update();

scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(5, 10, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12 });
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 18),
  new THREE.MeshStandardMaterial({ color: 0x5a5f6a, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.z = -2.5;
ground.receiveShadow = true;
scene.add(ground);

const lookMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.06, 12, 8),
  new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff }),
);
scene.add(lookMarker);

const state = {
  animate: true,
  ufo: { beam: 1, beamLength: 1.4, lights: 0 },
  blackHole: { size: 1, spin: 0 },
  monster: { reveal: 1, spread: 0, lookX: 0, lookZ: 3, wobble: 0 },
  shards: { count: 24, seed: 1, resolution: 6, explode: 0, showTerrain: false },
  spatula: { width: 1.6, length: 2.2 },
  sprinkles: { count: 160, seed: 1 },
};

const SHARD_BOUNDS = { xMin: -9, xMax: -5, zMin: -6.25, zMax: -3.75 };
const CAKE_BOUNDS = { xMin: -3.5, xMax: 0.5, zMin: -6.5, zMax: -4 };

function shardHeightAt(x, z) {
  return 0.7 + 0.35 * Math.sin(x * 1.3) * Math.cos(z * 1.7) + 0.6 * Math.exp(-((x + 7) ** 2 + (z + 5) ** 2));
}

function cakeHeightAt(x, z) {
  return 1.2 + 0.12 * Math.sin(x * 2.1) + 0.08 * Math.cos(z * 2.6);
}

function surfaceMesh(heightAt, bounds, material) {
  const width = bounds.xMax - bounds.xMin;
  const depth = bounds.zMax - bounds.zMin;
  const geometry = new THREE.PlaneGeometry(width, depth, 48, 32);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((bounds.xMin + bounds.xMax) / 2, 0, (bounds.zMin + bounds.zMax) / 2);
  const position = geometry.attributes.position;
  for (let index = 0; index < position.count; index++) {
    position.setY(index, heightAt(position.getX(index), position.getZ(index)));
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

let extras = null;

function buildShards() {
  if (!extras) return;
  extras.shards?.dispose();
  extras.shards = new TerrainShards({
    heightAt: shardHeightAt,
    bounds: SHARD_BOUNDS,
    count: state.shards.count,
    seed: state.shards.seed,
    resolution: state.shards.resolution,
    material: extras.rockMaterial,
  });
  scene.add(extras.shards.group);
  applyShards();
}

function applyShards() {
  if (!extras) return;
  const center = new THREE.Vector3((SHARD_BOUNDS.xMin + SHARD_BOUNDS.xMax) / 2, 0, (SHARD_BOUNDS.zMin + SHARD_BOUNDS.zMax) / 2);
  for (const shard of extras.shards.shards) {
    const rest = shard.userData.restPosition;
    const away = new THREE.Vector3(rest.x - center.x, 0, rest.z - center.z);
    shard.position.copy(rest).addScaledVector(away, state.shards.explode);
    shard.position.y += state.shards.explode * 0.6;
  }
  extras.shards.group.visible = !state.shards.showTerrain;
  extras.shardTerrain.visible = state.shards.showTerrain;
}

function scatterSprinkles() {
  if (!extras) return;
  let seed = state.sprinkles.seed * 9301 + 49297;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const { sprinkles } = extras;
  for (let index = 0; index < sprinkles.count; index++) {
    const x = CAKE_BOUNDS.xMin + 0.15 + random() * (CAKE_BOUNDS.xMax - CAKE_BOUNDS.xMin - 0.3);
    const z = CAKE_BOUNDS.zMin + 0.15 + random() * (CAKE_BOUNDS.zMax - CAKE_BOUNDS.zMin - 0.3);
    sprinkles.setInstance(index, {
      x,
      y: cakeHeightAt(x, z) + 0.02,
      z,
      yaw: random() * Math.PI * 2,
      pitch: Math.PI / 2,
      scale: 0.8 + random() * 0.5,
    });
  }
  sprinkles.commit();
}

function buildExtras() {
  if (extras) return;
  const { xMin, xMax, zMin, zMax } = CAKE_BOUNDS;
  const cakeSide = createCakeSideMaterial();
  const icing = new THREE.MeshStandardMaterial({ color: 0xff8fc2, roughness: 0.45 });
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x7a7f6c, roughness: 0.95 });
  extras = {
    cakeSide,
    icing,
    rockMaterial,
    walls: [
      new TerrainWall({ heightAt: cakeHeightAt, from: { x: xMin, z: zMax }, to: { x: xMax, z: zMax }, normal: { x: 0, z: 1 }, topBand: 0.14, material: cakeSide }),
      new TerrainWall({ heightAt: cakeHeightAt, from: { x: xMax, z: zMax }, to: { x: xMax, z: zMin }, normal: { x: 1, z: 0 }, topBand: 0.14, material: cakeSide }),
      new TerrainWall({ heightAt: cakeHeightAt, from: { x: xMin, z: zMin }, to: { x: xMin, z: zMax }, normal: { x: -1, z: 0 }, topBand: 0.14, material: cakeSide }),
      new TerrainWall({ heightAt: cakeHeightAt, from: { x: xMax, z: zMin }, to: { x: xMin, z: zMin }, normal: { x: 0, z: -1 }, topBand: 0.14, material: cakeSide }),
    ],
    cakeTop: surfaceMesh(cakeHeightAt, CAKE_BOUNDS, icing),
    shardTerrain: surfaceMesh(shardHeightAt, SHARD_BOUNDS, rockMaterial),
    spatula: new Spatula({ bladeWidth: state.spatula.width, bladeLength: state.spatula.length }),
    sprinkles: new Sprinkles({ count: state.sprinkles.count }),
    shards: null,
  };
  extras.spatula.group.position.set(3, 0.01, -5.2);
  extras.spatula.group.rotation.y = -0.4;
  for (const wall of extras.walls) scene.add(wall.mesh);
  scene.add(extras.cakeTop, extras.shardTerrain, extras.spatula.group, extras.sprinkles.mesh);
  buildShards();
  scatterSprinkles();
  applyExtras();
}

function destroyExtras() {
  if (!extras) return;
  for (const wall of extras.walls) wall.dispose();
  extras.shards.dispose();
  extras.spatula.dispose();
  extras.sprinkles.dispose();
  for (const mesh of [extras.cakeTop, extras.shardTerrain]) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  extras.cakeSide[0].userData.dispose();
  extras.icing.dispose();
  extras.rockMaterial.dispose();
  extras = null;
}

function applyExtras() {
  if (!extras) return;
  extras.spatula.setSize(state.spatula.width, state.spatula.length);
  applyShards();
}

const MONSTER_X = 5.5;
let models = null;

function build() {
  buildExtras();
  if (models) return;
  models = {
    ufo: new Ufo(),
    blackHole: new BlackHole(),
    knife: new Knife(),
    cherry: new Cherry(),
    monster: new Monster(),
  };
  models.ufo.group.position.set(-9, 1.6, 0);
  models.blackHole.group.position.set(-6, 1, 0);
  models.knife.group.position.set(-3, 0.1, 0);
  models.cherry.group.position.set(-0.8, 0, 0);
  models.monster.group.position.set(MONSTER_X, 0, 0);
  for (const model of Object.values(models)) scene.add(model.group);
  apply();
}

function destroy() {
  destroyExtras();
  if (!models) return;
  for (const model of Object.values(models)) model.dispose();
  models = null;
}

function apply() {
  lookMarker.position.set(MONSTER_X + state.monster.lookX, 0.06, state.monster.lookZ);
  if (!models) return;
  const { ufo, blackHole, monster } = models;
  ufo.setBeam(state.ufo.beam);
  ufo.setBeamLength(state.ufo.beamLength);
  ufo.setLights(state.ufo.lights);
  blackHole.setSize(state.blackHole.size);
  blackHole.setSpin(state.blackHole.spin);
  monster.setReveal(state.monster.reveal);
  monster.setSpread(state.monster.spread);
  monster.lookAt(state.monster.lookX, state.monster.lookZ);
  monster.setWobble(state.monster.wobble);
}

const gui = new GUI({ title: "Anim models" });
gui.add(state, "animate").name("animate phases");
gui.add({ build }, "build").name("build all");
gui.add({ destroy }, "destroy").name("dispose all");

const ufoFolder = gui.addFolder("red / Ufo");
ufoFolder.add(state.ufo, "beam", 0, 1, 0.01).onChange(apply);
ufoFolder.add(state.ufo, "beamLength", 0, 3, 0.01).onChange(apply);
ufoFolder.add(state.ufo, "lights", 0, Math.PI * 2, 0.01).onChange(apply).listen();

const blackFolder = gui.addFolder("black / BlackHole");
blackFolder.add(state.blackHole, "size", 0, 1, 0.01).onChange(apply);
blackFolder.add(state.blackHole, "spin", 0, Math.PI * 2, 0.01).onChange(apply).listen();

const monsterFolder = gui.addFolder("orange / Monster");
monsterFolder.add(state.monster, "reveal", 0, 1, 0.01).onChange(apply);
monsterFolder.add(state.monster, "spread", 0, 1, 0.01).onChange(apply);
monsterFolder.add(state.monster, "lookX", -4, 4, 0.01).onChange(apply);
monsterFolder.add(state.monster, "lookZ", -4, 4, 0.01).onChange(apply);
monsterFolder.add(state.monster, "wobble", 0, 20, 0.01).onChange(apply).listen();

const shardsFolder = gui.addFolder("black / TerrainShards");
shardsFolder.add(state.shards, "count", 1, 80, 1).onFinishChange(buildShards);
shardsFolder.add(state.shards, "seed", 1, 100, 1).onFinishChange(buildShards);
shardsFolder.add(state.shards, "resolution", 1, 16, 1).onFinishChange(buildShards);
shardsFolder.add(state.shards, "explode", 0, 1, 0.01).onChange(applyShards);
shardsFolder.add(state.shards, "showTerrain").name("show terrain instead").onChange(applyShards);

const spatulaFolder = gui.addFolder("pink / Spatula");
spatulaFolder.add(state.spatula, "width", 0.2, 4, 0.01).onChange(applyExtras);
spatulaFolder.add(state.spatula, "length", 0.2, 4, 0.01).onChange(applyExtras);

const sprinklesFolder = gui.addFolder("pink / Sprinkles + TerrainWall cake");
sprinklesFolder.add(state.sprinkles, "seed", 1, 100, 1).onChange(scatterSprinkles);

const memory = document.getElementById("memory");
const timer = new THREE.Timer();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

build();

renderer.setAnimationLoop((time) => {
  timer.update(time);
  const delta = timer.getDelta();
  if (state.animate && models) {
    state.ufo.lights = (state.ufo.lights + delta * 4) % (Math.PI * 2);
    state.blackHole.spin = (state.blackHole.spin + delta * 1.5) % (Math.PI * 2);
    state.monster.wobble = (state.monster.wobble + delta) % 20;
    models.ufo.setLights(state.ufo.lights);
    models.blackHole.setSpin(state.blackHole.spin);
    models.monster.setWobble(state.monster.wobble);
  }
  controls.update();
  renderer.render(scene, camera);
  const { geometries, textures } = renderer.info.memory;
  memory.textContent = `geometries ${geometries} · textures ${textures} · models ${models ? "built" : "disposed"}`;
});
