import * as THREE from "three";
import DustBurst from "./DustBurst.js";
import FallingParking from "./FallingParking.js";
import GroundEffect from "./GroundEffect.js";
import Vegetation from "./Vegetation.js";
import Pollen from "./Pollen.js";
import { Timeline } from "../shared/Motion.js";

const GROW_DURATION = 6;
const WITHER_DELAY = 1;
const WITHER_DURATION = 3;
const CRUSH_DEPTH = 0.45; // de combien un objet peut s'enfoncer dans une pente
const SITE_CRUSH_DEPTH = 2; // le Flowmart et le parking s'enfoncent jusqu'en bas de la pente : ils ne flottent jamais
const CRUSH_MARGIN = 0.45;

// --- TAILLES ---
// le Flowmart prend presque toute la longueur du bord de la section (1 = tout le bord)
const FLOWMART_LENGTH = 0.88;
const EDGE_MARGIN = 0.2; // marge entre le Flowmart / le parking et les bords de la section
// le parking remplit la place devant le Flowmart, avec plusieurs parkings côte à côte
const PARKING_GAP = 0.1; // espace entre le Flowmart et le parking
const CAR_SIZE = 0.23; // longueur d'une voiture, en fraction de la largeur d'un parking

// --- VOITURES ---
// bleu, rouge, gris, blanc, jaune, violet, bleu clair, null = vert d'origine (les couleurs se répètent)
const CAR_COLORS = ["#2f6fd6", "#d63a3a", "#8c9196", "#f2f2ee", "#f2c230", "#8a4fc9", "#7cc4ee", null];
const CAR_FILL = 0.9; // part des places occupées : 1 = parking plein, 0.5 = la moitié
const CAR_BODY_MATERIAL = "voiture_verte"; // nom du matériau de la carrosserie dans car.glb

// --- ORDRE DE CHUTE ---
const FLOWMART_DELAY = 1.2; // après la fin de la pousse, le Flowmart tombe
const PARKING_DELAY = 0.8; // puis le parking, une fois le Flowmart posé
const CAR_DELAY = 0.6; // puis la première voiture, une fois le parking posé
const CAR_STAGGER = 0.25; // puis une voiture toutes les 0.25 s
const CAR_DROP_HEIGHT = 11; // hauteur de départ des voitures (assez haut pour partir hors de l'image)
const CAR_GRAVITY = 10; // gravité plus faible que le Flowmart (30) : elles arrivent en douceur
const CAR_BOUNCE = 0; // rebond à l'arrivée : 0 = aucun, 0.15 = petit rebond, 0.3 = gros rebond
const CAR_DUST = 0; // poussière d'une voiture : 0 = aucune, 0.2 = 20 % de celle du Flowmart
const DEATH_DURATION = 6; // après l'impact du Flowmart, la végétation qui reste brunit (3 s) puis disparaît (3 s)

// --- PLACEMENT ---
const FLOWMART_YAW = Math.PI / 2; // rotation du Flowmart : façade tournée vers le centre de la section
const FLOWMART_MODEL_YAW = Math.PI; // tourne le modèle pour que sa façade regarde la caméra

// --- MATÉRIAUX DU FLOWMART (remplacent ceux du fichier .glb) ---
const FLOWMART_GLASS = { color: "#a9bac6", emissive: "#2b3741", roughness: 0.55 }; // baies vitrées mates gris-bleu (emissive = un peu de reflet du ciel)
const FLOWMART_FRAMES = { color: "#5b6168", roughness: 0.7 }; // cadres des vitres gris foncé

function styleFlowmart(model) {
  model.traverse((child) => {
    if (!child.isMesh) return;
    const name = child.material.name;
    if (name === "vitre") {
      child.material = new THREE.MeshStandardMaterial({ name, metalness: 0, ...FLOWMART_GLASS });
    } else if (name === "cadran_vitre") {
      child.material = new THREE.MeshStandardMaterial({ name, metalness: 0, ...FLOWMART_FRAMES });
    }
  });
}

function paintCar(color) {
  return (model) => {
    if (!color) return;
    model.traverse((child) => {
      if (child.isMesh && child.material.name === CAR_BODY_MATERIAL) {
        child.material = child.material.clone();
        child.material.color.set(color);
      }
    });
  };
}

// milieu des places entre les lignes blanches d'un parking, en fraction de sa demi-largeur
const LANES = [-0.59, -0.2, 0.18, 0.57];
const LANE_DEPTH = 0.41; // distance d'une place à la ligne jaune, en fraction de la demi-profondeur

export default class AnimGreen {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.disposed = false;
    this.growth = 0;
    this.timeline = new Timeline({ durationIn: GROW_DURATION, durationOut: WITHER_DURATION, response: 3 });
    this.inactiveTime = 0;
    this.dead = 0;

    // chaque objet qui tombe : crush = index de la zone de sol qu'il enfonce (null = n'enfonce pas)
    this.drops = [];
    this.cars = [];

    mountain.ready.then(async () => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      this.ground = new GroundEffect({ mountain, sectionId });
      this.vegetation = new Vegetation({ mountain, ground: this.ground, bounds });
      this.dust = new DustBurst({ heightAt: (x, z) => this.ground.heightAt(x, z) });
      this.pollen = new Pollen({ heightAt: (x, z) => this.ground.heightAt(x, z), bounds });
      mountain.group.add(this.vegetation.group, this.dust.group, this.pollen.mesh);

      // 1. le Flowmart : sa taille dépend de la longueur du bord
      const length = (bounds.zMax - bounds.zMin) * FLOWMART_LENGTH;
      this.flowmart = this.createDrop({
        file: new URL("./asset/flowmart.glb", import.meta.url).href,
        width: length,
        modelYaw: FLOWMART_MODEL_YAW,
        onLoad: styleFlowmart,
        crush: 0,
      });
      this.drops.push(this.flowmart);
      await this.flowmart.faller.ready;
      if (this.disposed) return;

      // 2. le parking : remplit tout l'espace entre le Flowmart et l'autre bord
      const depth = bounds.xMax - bounds.xMin - 2 * EDGE_MARGIN - this.flowmart.faller.halfZ * 2 - PARKING_GAP;
      const tiles = Math.max(1, Math.round(length / depth));
      this.parking = this.createDrop({ file: "parking.glb", fit: { x: length, z: depth }, tiles, crush: 1 });
      this.drops.push(this.parking);
      await this.parking.faller.ready;
      if (this.disposed) return;

      // 3. les voitures : à la taille d'une place
      const tileWidth = (this.parking.faller.halfX * 2) / tiles;
      const spotCount = tiles * LANES.length * 2;
      this.carCount = Math.max(1, Math.round(spotCount * CAR_FILL));
      for (let index = 0; index < this.carCount; index++) {
        const color = CAR_COLORS[index % CAR_COLORS.length];
        const car = this.createDrop({
          file: new URL("./asset/car.glb", import.meta.url).href,
          width: tileWidth * CAR_SIZE,
          dropHeight: CAR_DROP_HEIGHT,
          gravity: CAR_GRAVITY,
          bounce: CAR_BOUNCE,
          onLoad: paintCar(color),
          crush: null,
        });
        this.cars.push(car);
        this.drops.push(car);
      }
    });
  }

  createDrop({ crush, ...options }) {
    const faller = new FallingParking(options);
    this.mountain.group.add(faller.group);
    return { faller, crush, slab: null, wait: 0, crushBottom: 0, recoverTime: null };
  }

  setActive(active) {
    this.active = active;
    if (!active) for (const drop of this.drops) drop.faller.lift();
  }

  update(delta) {
    if (!this.ground) return;

    if (this.active) {
      this.inactiveTime = 0;
      this.timeline.update(true, delta);
    } else {
      this.inactiveTime += delta;
      if (this.inactiveTime > WITHER_DELAY) this.timeline.update(false, delta);
      else this.timeline.hold(delta);
    }
    this.growth = this.timeline.value;

    const allIdle = this.drops.every((drop) => drop.faller.state === "idle");
    const complete = this.flowmart && this.parking && this.cars.length === this.carCount;
    if (complete) {
      // 1. le Flowmart, quand la végétation a fini de pousser
      this.tryDrop(this.flowmart, delta, FLOWMART_DELAY, this.growth >= 1 && allIdle, () => this.flowmartSpot());
      // 2. le parking, devant le Flowmart posé
      const shopLanded = this.flowmart.faller.state === "landed";
      this.tryDrop(this.parking, delta, PARKING_DELAY, shopLanded, () => this.parkingSpot());
      // 3. les voitures, une par une, sur le parking posé
      const lotLanded = this.parking.faller.state === "landed";
      if (lotLanded && this.cars.every((car) => car.faller.state === "idle")) this.freeSpots = this.parkingSpots();
      this.cars.forEach((car, index) => {
        this.tryDrop(car, delta, CAR_DELAY + index * CAR_STAGGER, lotLanded, () => this.carSpot(car));
      });
    }

    const slabs = [];
    for (const drop of this.drops) {
      const { faller } = drop;
      const wasRising = faller.state === "rising";
      const event = faller.update(delta);
      if (event === "impact") {
        const amount = drop.crush === null ? CAR_DUST : 1;
        if (amount > 0) this.dust.burst(drop.slab, drop.slab.level, this.dead > 0.3, amount);
        if (drop.crush !== null) this.vegetation.blast(drop.slab);
      }
      if (faller.state === "rising" && !wasRising) drop.recoverTime = 0;
      if (drop.crush === null) continue;
      this.updateCrush(drop, delta);
      if (faller.present) slabs.push({ ...drop.slab, bottom: faller.bottom });
    }

    // la végétation meurt une fois le Flowmart posé, et reste morte jusqu'à ce que tout soit fané
    const built = this.flowmart?.faller.state === "pressing" || this.flowmart?.faller.state === "landed";
    if (built) this.dead = Math.min(this.dead + delta / DEATH_DURATION, 1);
    else if (this.active || this.growth <= 0) this.dead = 0; // réactivée, ou tout a fané : la végétation repart vivante

    this.ground.setGrowth(this.growth);
    this.ground.setDead(Math.min(this.dead * 2, 1)); // l'herbe du sol sèche pendant la première moitié
    this.vegetation.update(delta, this.growth, slabs, this.active && allIdle, this.dead);
    this.dust.update(delta);
    this.pollen.update(delta, this.growth * (1 - this.dead));
  }

  // fait tomber un objet quand la condition est vraie depuis "delay" secondes
  tryDrop(drop, delta, delay, ready, findSpot) {
    const { faller } = drop;
    if (!this.active || !ready || faller.state !== "idle" || !faller.loaded) {
      drop.wait = 0;
      return;
    }
    drop.wait += delta;
    if (drop.wait < delay) return;
    drop.wait = 0;
    drop.slab = findSpot();
    drop.recoverTime = null;
    faller.drop(drop.slab);
  }

  updateCrush(drop, delta) {
    if (!drop.slab) return;
    let strength = 1;
    if (drop.faller.present) {
      drop.crushBottom = drop.faller.bottom;
    } else if (drop.recoverTime !== null) {
      drop.recoverTime += delta;
      const t = drop.recoverTime;
      strength = t > 2.2 ? 0 : Math.exp(-3.2 * t) * Math.cos(7 * t);
    } else {
      strength = 0;
    }
    this.ground.setCrush(drop.crush, drop.slab, drop.crushBottom, strength);
  }

  // sur le bord supérieur de la section, côté des boutons (x le plus petit)
  flowmartSpot() {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    const target = { x: bounds.xMin, z: (bounds.zMin + bounds.zMax) / 2 };
    const shop = this.findSpot(this.flowmart.faller, FLOWMART_YAW, target, [], EDGE_MARGIN);

    // le Flowmart et le parking sont posés au même niveau : le plus bas des deux zones,
    // pour qu'aucun ne flotte et qu'il n'y ait pas de marche entre les deux
    const lot = this.planParking(shop);
    const level = Math.min(this.measureSpot(this.flowmart.faller, shop.x, shop.z, shop.yaw, SITE_CRUSH_DEPTH).level, lot.level);
    shop.level = level;
    lot.level = level;
    this.plannedParking = lot;
    return shop;
  }

  // juste devant le Flowmart, dans le même alignement (calculé en même temps que le Flowmart)
  parkingSpot() {
    return this.plannedParking;
  }

  planParking(shop) {
    const { halfZ } = this.parking.faller;
    const distance = shop.halfZ + PARKING_GAP + halfZ;
    const x = shop.x + shop.sin * distance;
    const z = shop.z + shop.cos * distance;
    return { x, z, yaw: shop.yaw, cos: shop.cos, sin: shop.sin, ...this.measureSpot(this.parking.faller, x, z, shop.yaw, SITE_CRUSH_DEPTH) };
  }

  // toutes les places du parking, mélangées (4 de chaque côté de la ligne jaune, par parking)
  parkingSpots() {
    const { halfX, halfZ, tiles } = this.parking.faller;
    const tileHalf = halfX / tiles;
    const spots = [];
    for (let tile = 0; tile < tiles; tile++) {
      const center = -halfX + tileHalf * (2 * tile + 1);
      for (const lane of LANES) {
        for (const side of [-1, 1]) spots.push({ lx: center + lane * tileHalf, lz: side * LANE_DEPTH * halfZ });
      }
    }
    return spots.sort(() => Math.random() - 0.5);
  }

  // garée dans une place libre du parking
  carSpot(drop) {
    const lot = this.parking.slab;
    const car = drop.faller;
    const { lx, lz } = this.freeSpots.pop() ?? { lx: 0, lz: 0 };
    const yaw = lot.yaw + (Math.random() < 0.5 ? 0 : Math.PI);
    const top = this.parking.faller.bottom + this.parking.faller.height;
    return {
      x: lot.x + lot.cos * lx + lot.sin * lz,
      z: lot.z - lot.sin * lx + lot.cos * lz,
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      halfX: car.halfX,
      halfZ: car.halfZ,
      contact: top,
      level: top,
    };
  }

  // cherche une zone assez plate pour l'objet, la plus proche de "target",
  // sans chevaucher les objets de "avoid"
  findSpot(faller, yaw, target, avoid, margin = CRUSH_MARGIN) {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    const { halfX, halfZ } = faller;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const extentX = Math.abs(cos) * halfX + Math.abs(sin) * halfZ + margin;
    const extentZ = Math.abs(sin) * halfX + Math.abs(cos) * halfZ + margin;
    const centerX = (bounds.xMin + bounds.xMax) / 2;
    const centerZ = (bounds.zMin + bounds.zMax) / 2;
    const range = (min, max, center) => (min < max ? [min, max] : [center, center]);
    const [xMin, xMax] = range(bounds.xMin + extentX, bounds.xMax - extentX, centerX);
    const [zMin, zMax] = range(bounds.zMin + extentZ, bounds.zMax - extentZ, centerZ);
    const size = Math.hypot(bounds.xMax - bounds.xMin, bounds.zMax - bounds.zMin);

    const candidates = [];
    const step = 0.1;
    for (let x = xMin; x <= xMax + 1e-6; x += step) {
      for (let z = zMin; z <= zMax + 1e-6; z += step) {
        // chevauchement de deux rectangles tournés (vu depuis l'autre objet)
        const overlaps = avoid.some((other) => {
          const dx = x - other.x;
          const dz = z - other.z;
          const lx = Math.abs(other.cos * dx - other.sin * dz);
          const lz = Math.abs(other.sin * dx + other.cos * dz);
          const turn = yaw - other.yaw;
          const ex = Math.abs(Math.cos(turn)) * halfX + Math.abs(Math.sin(turn)) * halfZ;
          const ez = Math.abs(Math.sin(turn)) * halfX + Math.abs(Math.cos(turn)) * halfZ;
          return lx < other.halfX + ex - 1e-3 && lz < other.halfZ + ez - 1e-3;
        });
        if (overlaps) continue;
        const { contact, level, support } = this.measureSpot(faller, x, z, yaw);
        const offTarget = Math.hypot(x - target.x, z - target.z) / size;
        candidates.push({ x, z, contact, level, score: (1 - support) + offTarget * 3 });
      }
    }
    if (candidates.length === 0) {
      const y = this.mountain.heightAt(centerX, centerZ) ?? 0;
      candidates.push({ x: centerX, z: centerZ, contact: y, level: y, score: 0 });
    }

    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    return { x: best.x, z: best.z, yaw, cos, sin, halfX, halfZ, contact: best.contact, level: best.level };
  }

  // hauteur du sol sous l'objet : contact = point le plus haut, level = où il s'enfonce
  measureSpot(faller, x, z, yaw, depth = CRUSH_DEPTH) {
    const { halfX, halfZ } = faller;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const heights = [];
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        const lx = (i / 4 - 1) * halfX;
        const lz = (j / 4 - 1) * halfZ;
        heights.push(this.mountain.heightAt(x + cos * lx + sin * lz, z - sin * lx + cos * lz) ?? 0);
      }
    }
    const contact = Math.max(...heights);
    // niveau bas "typique" (10 % des points sont plus bas) : ignore les creux isolés, comme le bord du terrain
    const lowest = [...heights].sort((p, q) => p - q)[Math.floor(heights.length * 0.1)];
    const level = Math.max(lowest, contact - depth);
    const support = heights.filter((h) => h >= level - 0.02).length / heights.length;
    return { halfX, halfZ, contact, level, support };
  }

  dispose() {
    this.disposed = true;
    for (const drop of this.drops) drop.faller.dispose();
    this.vegetation?.dispose();
    this.dust?.dispose();
    this.pollen?.dispose();
    this.ground?.dispose();
  }
}
