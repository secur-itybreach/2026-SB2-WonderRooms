import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { slabDistance } from "./GroundEffect.js";

// Végétation de la section verte : sapins, feuillus, buissons, touffes d'herbe et fleurs,
// une InstancedMesh par espèce. Chaque plante pousse quand le front d'herbe du sol
// (`ground.growAt`) l'atteint, se balance au vent, s'aplatit sous la dalle du parking et se
// couche autour d'elle au moment de l'impact. Les plantes suivent le sol écrasé.
// `group` est à ajouter dans `mountain.group` (mêmes coordonnées locales).

// height : hauteur en unités de la scène ; spacing : distance minimale entre deux arbres ;
// minUp : composante verticale minimale de la normale du sol (refuse les pentes raides) ;
// delay : retard (en croissance, 0 à 1) après l'arrivée de l'herbe ; grow : durée de pousse ;
// sway : amplitude du balancement au vent, en radians.
const SPECIES = [
  { shape: "pine", count: 90, height: [0.2, 0.34], spacing: 0.11, minUp: 0.8, delay: [0.1, 0.24], grow: 0.22, sway: 0.03, shadow: true },
  { shape: "tree", count: 55, height: [0.16, 0.26], spacing: 0.12, minUp: 0.8, delay: [0.12, 0.26], grow: 0.22, sway: 0.035, shadow: true },
  { shape: "bush", count: 110, height: [0.05, 0.09], spacing: 0.05, minUp: 0.7, delay: [0.05, 0.16], grow: 0.16, sway: 0.03, shadow: true },
  { shape: "grass", count: 1000, height: [0.045, 0.08], spacing: 0, minUp: 0.6, delay: [0, 0.08], grow: 0.12, sway: 0.09, shadow: false },
  {
    shape: "flower",
    count: 260,
    height: [0.04, 0.06],
    spacing: 0,
    minUp: 0.65,
    delay: [0.08, 0.2],
    grow: 0.14,
    sway: 0.08,
    shadow: false,
    colors: ["#ffd84d", "#ffffff", "#ff8fc8", "#b994ff", "#ff7a59"],
  },
];

const WIND = new THREE.Vector2(0.8, 0.6);
const BLAST_RADIUS = 0.5; // les plantes à moins de cette distance de la dalle se couchent
// Teinte (multipliée aux couleurs des sommets) d'une plante écrasée : vert → brun sec.
const CRUSHED_TINT = new THREE.Color().setRGB(3, 0.75, 0.4);

export default class Vegetation {
  constructor({ mountain, ground, bounds, margin = 0.08 }) {
    this.mountain = mountain;
    this.ground = ground;
    this.time = 0;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.85,
    });

    // Les arbres de toutes les espèces se partagent l'espace (pas de troncs collés).
    this.placed = [];
    this.species = SPECIES.map((def) => {
      const plants = this.place(def, bounds, margin);
      const mesh = new THREE.InstancedMesh(createShape(def.shape), this.material, Math.max(plants.length, 1));
      mesh.count = plants.length;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = def.shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // les instances bougent : pas de boîte englobante fixe
      const color = new THREE.Color();
      const { randFloat } = THREE.MathUtils;
      plants.forEach((plant, i) => {
        // La couleur d'instance multiplie celle des sommets : légères variations de teinte
        // d'une plante à l'autre (plus jaune, plus bleutée…), ou couleur de la fleur.
        if (def.colors) color.set(def.colors[Math.floor(Math.random() * def.colors.length)]);
        else color.setRGB(randFloat(0.85, 1.05), randFloat(0.9, 1.05), randFloat(0.8, 1));
        plant.color = color.clone();
        mesh.setColorAt(i, color);
      });
      this.group.add(mesh);
      return { def, mesh, plants };
    });

    this.matrix = new THREE.Matrix4();
    this.color = new THREE.Color();
    this.tint = new THREE.Color();
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.yaw = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
    this.axis = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }

  // Tire des positions au hasard dans la section, sur les pentes assez douces.
  place(def, bounds, margin) {
    const plants = [];
    const e = 0.03;
    for (let attempt = 0; attempt < def.count * 40 && plants.length < def.count; attempt++) {
      const x = THREE.MathUtils.randFloat(bounds.xMin + margin, bounds.xMax - margin);
      const z = THREE.MathUtils.randFloat(bounds.zMin + margin, bounds.zMax - margin);
      const y = this.mountain.heightAt(x, z);
      const nx = this.mountain.heightAt(x - e, z) - this.mountain.heightAt(x + e, z);
      const nz = this.mountain.heightAt(x, z - e) - this.mountain.heightAt(x, z + e);
      const up = (2 * e) / Math.hypot(nx, 2 * e, nz);
      if (up < def.minUp) continue;
      if (def.spacing > 0) {
        const tooClose = this.placed.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.spacing, def.spacing));
        if (tooClose) continue;
        this.placed.push({ x, z, spacing: def.spacing });
      }
      const height = THREE.MathUtils.randFloat(...def.height);
      plants.push({
        x,
        z,
        y,
        height,
        width: height * THREE.MathUtils.randFloat(0.85, 1.15),
        radius: height * 0.25, // demi-largeur approximative de la couronne
        yaw: Math.random() * Math.PI * 2,
        rest: new THREE.Vector2(THREE.MathUtils.randFloatSpread(0.12), THREE.MathUtils.randFloatSpread(0.12)),
        start: this.ground.growAt(x, z) + THREE.MathUtils.randFloat(...def.delay),
        phase: Math.random() * Math.PI * 2,
        squash: 1, // 1 = debout, ~0 = aplatie par la dalle
        bend: 0, // inclinaison due au souffle de l'impact, en radians
        bendTarget: 0,
        bendDir: new THREE.Vector2(),
      });
    }
    return plants;
  }

  // Au moment de l'impact : les plantes autour de la dalle se couchent vers l'extérieur.
  blast(slab) {
    for (const { plants } of this.species) {
      for (const plant of plants) {
        const d = slabDistance(slab, plant.x, plant.z);
        if (d <= plant.radius || d >= BLAST_RADIUS) continue;
        plant.bendTarget = Math.max(plant.bendTarget, 1.1 * (1 - d / BLAST_RADIUS) ** 1.5);
        // Direction : depuis le point le plus proche du bord de la dalle vers la plante.
        const dx = plant.x - slab.x;
        const dz = plant.z - slab.z;
        const lx = slab.cos * dx - slab.sin * dz;
        const lz = slab.sin * dx + slab.cos * dz;
        const ox = lx - THREE.MathUtils.clamp(lx, -slab.halfX, slab.halfX);
        const oz = lz - THREE.MathUtils.clamp(lz, -slab.halfZ, slab.halfZ);
        // Retour dans le repère local de la montagne (rotation de la dalle autour de Y).
        plant.bendDir.set(slab.cos * ox + slab.sin * oz, -slab.sin * ox + slab.cos * oz).normalize();
      }
    }
  }

  // `growth` : croissance de 0 à 1 ; `slab` : dalle présente ({ x, z, cos, sin, halfX, halfZ,
  // bottom }) ou `null` ; `recover` : les plantes écrasées se redressent.
  update(delta, growth, slab, recover) {
    this.time += delta;
    this.group.visible = growth > 0;
    if (growth <= 0) {
      // Tout a disparu : les plantes repoussent intactes la prochaine fois.
      if (!this.reset) for (const { plants } of this.species) plants.forEach(resetPlant);
      this.reset = true;
      return;
    }
    this.reset = false;

    for (const { def, mesh, plants } of this.species) {
      let colorsChanged = false;
      plants.forEach((plant, i) => {
        const g = THREE.MathUtils.clamp((growth - plant.start) / def.grow, 0, 1);
        const size = easeOutBack(g);
        if (size <= 0.001) {
          mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
          return;
        }
        const base = this.ground.heightAt(plant.x, plant.z) ?? plant.y;

        // Sous la dalle : la plante est aplatie à mesure que la dalle descend.
        if (slab && slabDistance(slab, plant.x, plant.z) < plant.radius) {
          const top = plant.height * size;
          plant.squash = Math.min(plant.squash, Math.max((slab.bottom - base) / top, 0.04));
        } else if (recover) {
          plant.squash = Math.min(1, plant.squash + delta * 0.6);
          plant.bendTarget = 0;
        }
        // Coup de fouet rapide à l'impact, retour lent.
        const rate = plant.bendTarget > plant.bend ? 14 : 2;
        plant.bend = THREE.MathUtils.damp(plant.bend, plant.bendTarget, rate, delta);

        // Inclinaison : penché au repos + vent en rafales + souffle de l'impact.
        const gust = 0.6 + 0.4 * Math.sin(this.time * 0.37 + plant.x * 1.3);
        const wind = Math.sin(this.time * 2.1 + plant.phase) * def.sway * gust * plant.squash;
        const leanX = plant.rest.x + WIND.x * wind + plant.bendDir.x * plant.bend;
        const leanZ = plant.rest.y + WIND.y * wind + plant.bendDir.y * plant.bend;
        const angle = Math.hypot(leanX, leanZ);
        // Axe horizontal perpendiculaire à la direction de l'inclinaison.
        this.quaternion.setFromAxisAngle(this.axis.set(leanZ, 0, -leanX).normalize(), angle);
        if (angle < 1e-5) this.quaternion.identity();
        this.quaternion.multiply(this.yaw.setFromAxisAngle(this.up, plant.yaw));

        // Une plante écrasée brunit (et reverdit en se redressant).
        if (plant.squash < 1 || plant.crushed) {
          this.tint.setRGB(1, 1, 1).lerp(CRUSHED_TINT, (1 - plant.squash) * 0.8);
          mesh.setColorAt(i, this.color.copy(plant.color).multiply(this.tint));
          plant.crushed = plant.squash < 1;
          colorsChanged = true;
        }

        // Une plante aplatie s'étale un peu.
        const spread = 1 + (1 - plant.squash) * 0.35;
        this.scale.set(plant.width * size * spread, plant.height * size * plant.squash, plant.width * size * spread);
        // Base légèrement enfoncée : la carte des hauteurs suit le haut du relief.
        this.position.set(plant.x, base - plant.height * 0.06, plant.z);
        mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (colorsChanged) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.species) {
      mesh.geometry.dispose();
      mesh.dispose(); // libère les matrices et couleurs d'instances
    }
    this.material.dispose();
    this.group.removeFromParent();
  }
}

function resetPlant(plant) {
  plant.squash = 1;
  plant.bend = 0;
  plant.bendTarget = 0;
}

// Croissance avec un léger dépassement (la plante « jaillit » puis se pose).
function easeOutBack(t) {
  const c = 1.7;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

// Formes low-poly de hauteur 1, base à y = 0, couleurs par sommet.
function createShape(shape) {
  const parts = [];
  const add = (geometry, color, x = 0, y = 0, z = 0) => {
    geometry.translate(x, y, z);
    parts.push(paint(geometry, color));
  };

  if (shape === "pine") {
    add(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5), "#6b4a32", 0, 0.15);
    add(new THREE.ConeGeometry(0.34, 0.45, 7), "#2e6b3c", 0, 0.38);
    add(new THREE.ConeGeometry(0.27, 0.38, 7), "#347a43", 0, 0.6);
    add(new THREE.ConeGeometry(0.19, 0.32, 7), "#3c8a4b", 0, 0.82);
  } else if (shape === "tree") {
    add(new THREE.CylinderGeometry(0.05, 0.07, 0.45, 5), "#6e4b30", 0, 0.225);
    add(new THREE.IcosahedronGeometry(0.3, 0), "#4f9e46", 0, 0.66);
    add(new THREE.IcosahedronGeometry(0.22, 0), "#5aab4c", 0.16, 0.52, 0.05);
    add(new THREE.IcosahedronGeometry(0.2, 0), "#468f3f", -0.13, 0.56, -0.09);
  } else if (shape === "bush") {
    add(new THREE.IcosahedronGeometry(0.5, 0), "#5d9c4a", 0, 0.5);
    add(new THREE.IcosahedronGeometry(0.36, 0), "#6aab52", 0.38, 0.32, 0.1);
    add(new THREE.IcosahedronGeometry(0.33, 0), "#548f43", -0.32, 0.33, -0.15);
  } else if (shape === "grass") {
    for (let i = 0; i < 5; i++) {
      const blade = new THREE.ConeGeometry(0.07, 1, 3).translate(0, 0.5, 0);
      blade.scale(1, THREE.MathUtils.randFloat(0.65, 1), 1);
      blade.rotateZ(THREE.MathUtils.randFloatSpread(0.7));
      blade.rotateY((i / 5) * Math.PI * 2);
      add(blade, i % 2 ? "#7cb84f" : "#8fc95c", THREE.MathUtils.randFloatSpread(0.12), 0, THREE.MathUtils.randFloatSpread(0.12));
    }
  } else if (shape === "flower") {
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 3), "#5c9a40", 0, 0.4);
    add(new THREE.IcosahedronGeometry(0.2, 0), "#ffffff", 0, 0.85);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return geometry;
}

// Géométrie non indexée avec un attribut de couleur uni (pour fusionner les morceaux).
function paint(geometry, color) {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  const c = new THREE.Color(color);
  const colors = new Float32Array(result.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
  result.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return result;
}
