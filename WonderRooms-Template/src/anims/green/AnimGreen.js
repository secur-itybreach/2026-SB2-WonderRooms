import * as THREE from "three";
import DustBurst from "./DustBurst.js";
import FallingParking from "./FallingParking.js";
import GroundEffect from "./GroundEffect.js";
import Vegetation from "./Vegetation.js";

// Animation du bouton vert : l'herbe gagne la section, puis arbres, buissons et fleurs
// poussent. Une fois la végétation en place, une dalle de parking tombe du ciel, écrase les
// plantes et enfonce le relief de la montagne ; poussière et débris volent autour. Quand
// l'effet s'arrête, la dalle repart, le terrain rebondit et la végétation se fane.
// Tout ce qui est propre au vert est dans ce dossier.
// Même forme que AnimColor (voir src/anims/AnimColor.js).

const GROW_DURATION = 6; // secondes pour que toute la végétation pousse
const DROP_DELAY = 1.2; // attente entre la fin de la pousse et la chute de la dalle
const WITHER_DELAY = 1; // attente avant que la végétation se fane (la dalle repart d'abord)
const WITHER_DURATION = 3;
const PARKING_WIDTH = 1.4;
const CRUSH_DEPTH = 0.45; // de combien la dalle s'enfonce dans le relief
const CRUSH_MARGIN = 0.45; // espace entre la dalle et les bords de la section (cuvette)
const DROP_BACK = 0.6; // la dalle vise ce décalage vers l'arrière de la section (vers -z)

export default class AnimGreen {
  constructor({ mountain, sectionId }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.disposed = false;
    this.growth = 0; // 0 = rien, 1 = toute la végétation a poussé
    this.waitTime = 0;
    this.inactiveTime = 0;
    this.recoverTime = null; // temps depuis le départ de la dalle (rebond du terrain)
    this.crushBottom = 0;

    this.parking = new FallingParking({ file: "parking.glb", width: PARKING_WIDTH });
    mountain.group.add(this.parking.group);

    // Les matériaux de la section n'existent qu'une fois la montagne chargée et découpée.
    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      this.ground = new GroundEffect({ mountain, sectionId });
      this.vegetation = new Vegetation({ mountain, ground: this.ground, bounds });
      this.dust = new DustBurst({ heightAt: (x, z) => this.ground.heightAt(x, z) });
      mountain.group.add(this.vegetation.group, this.dust.group);
    });
  }

  setActive(active) {
    this.active = active;
    if (!active) this.parking.lift();
  }

  update(delta) {
    if (!this.ground) return;

    // Croissance : la végétation pousse tant que l'effet est actif, et se fane après.
    if (this.active) {
      this.inactiveTime = 0;
      this.growth = Math.min(1, this.growth + delta / GROW_DURATION);
    } else {
      this.inactiveTime += delta;
      if (this.inactiveTime > WITHER_DELAY) this.growth = Math.max(0, this.growth - delta / WITHER_DURATION);
    }

    // La dalle tombe quand tout a poussé.
    const parking = this.parking;
    if (this.active && parking.state === "idle" && parking.loaded && this.growth >= 1) {
      this.waitTime += delta;
      if (this.waitTime >= DROP_DELAY) {
        this.waitTime = 0;
        this.slab = this.findSpot();
        this.recoverTime = null;
        parking.drop(this.slab);
      }
    } else {
      this.waitTime = 0;
    }

    const wasRising = parking.state === "rising";
    const event = parking.update(delta);
    if (event === "impact") {
      this.dust.burst(this.slab, this.slab.level);
      this.vegetation.blast(this.slab);
    }
    if (parking.state === "rising" && !wasRising) this.recoverTime = 0;

    this.updateCrush(delta);
    this.ground.setGrowth(this.growth);
    this.vegetation.update(
      delta,
      this.growth,
      parking.present ? { ...this.slab, bottom: parking.bottom } : null,
      this.active && parking.state === "idle",
    );
    this.dust.update(delta);
  }

  // Tant que la dalle est là, le terrain est plaqué contre son dessous. Quand elle repart,
  // le terrain reprend sa forme en rebondissant (ressort amorti, un peu au-delà au début).
  updateCrush(delta) {
    if (!this.slab) return;
    let strength = 1;
    if (this.parking.present) {
      this.crushBottom = this.parking.bottom;
    } else if (this.recoverTime !== null) {
      this.recoverTime += delta;
      const t = this.recoverTime;
      strength = t > 2.2 ? 0 : Math.exp(-3.2 * t) * Math.cos(7 * t);
    } else {
      strength = 0;
    }
    this.ground.setCrush(this.slab, this.crushBottom, strength);
  }

  // Choisit où tombe la dalle : bien à l'intérieur de la section, de préférence là où elle
  // repose entièrement sur le relief (sans dépasser dans le vide), près d'un point un peu en
  // arrière du centre (DROP_BACK).
  // Renvoie { x, z, yaw, cos, sin, halfX, halfZ, contact, level } en coordonnées locales.
  findSpot() {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    const { halfX, halfZ } = this.parking;
    const yaw = THREE.MathUtils.randFloatSpread(0.5);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Demi-encombrement de la dalle tournée, le long de x et de z.
    const extentX = Math.abs(cos) * halfX + Math.abs(sin) * halfZ + CRUSH_MARGIN;
    const extentZ = Math.abs(sin) * halfX + Math.abs(cos) * halfZ + CRUSH_MARGIN;
    const centerX = (bounds.xMin + bounds.xMax) / 2;
    const centerZ = (bounds.zMin + bounds.zMax) / 2;
    const range = (min, max, center) => (min < max ? [min, max] : [center, center]);
    const [xMin, xMax] = range(bounds.xMin + extentX, bounds.xMax - extentX, centerX);
    const [zMin, zMax] = range(bounds.zMin + extentZ, bounds.zMax - extentZ, centerZ);
    const size = Math.hypot(bounds.xMax - bounds.xMin, bounds.zMax - bounds.zMin);
    const targetZ = centerZ - DROP_BACK;

    const candidates = [];
    const step = 0.1;
    for (let x = xMin; x <= xMax + 1e-6; x += step) {
      for (let z = zMin; z <= zMax + 1e-6; z += step) {
        // Hauteurs du terrain sous la dalle (grille de 9 × 9 points).
        const heights = [];
        for (let i = 0; i <= 8; i++) {
          for (let j = 0; j <= 8; j++) {
            const lx = (i / 4 - 1) * halfX;
            const lz = (j / 4 - 1) * halfZ;
            heights.push(this.mountain.heightAt(x + cos * lx + sin * lz, z - sin * lx + cos * lz));
          }
        }
        const contact = Math.max(...heights);
        const lowest = Math.min(...heights);
        // La dalle s'enfonce de CRUSH_DEPTH, sauf si le terrain le plus bas l'arrête avant.
        const level = Math.max(lowest, contact - CRUSH_DEPTH);
        // Part de la dalle qui porte sur le relief (le reste dépasse dans le vide).
        const support = heights.filter((h) => h >= level - 0.02).length / heights.length;
        const offTarget = Math.hypot(x - centerX, z - targetZ) / size;
        candidates.push({ x, z, contact, level, score: (1 - support) * 2 + offTarget });
      }
    }

    // Parmi les meilleurs endroits, un au hasard (la dalle ne tombe pas toujours au même endroit).
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[Math.floor(Math.random() * Math.min(4, candidates.length))];
    return { x: best.x, z: best.z, yaw, cos, sin, halfX, halfZ, contact: best.contact, level: best.level };
  }

  dispose() {
    this.disposed = true;
    this.parking.dispose();
    this.vegetation?.dispose();
    this.dust?.dispose();
    this.ground?.dispose();
  }
}
