import * as THREE from "three";
import Ufo from "./Ufo.js";
import {
  Timeline,
  bump,
  easeInOutSine,
  easeOutBack,
  easeOutCubic,
  segment,
} from "../shared/Motion.js";

// --- ARRIVÉE / DÉPART ---
const UFO_COUNT = 2;
const DURATION_IN = 5;
const DURATION_OUT = 3.6;
const ARRIVAL_END = 0.36;
const ARRIVAL_STAGGER = 0.06;
const BEAM_START = 0.32; // moment (0 → 1) où les rayons ont le droit de s'allumer
const BEAM_END = 0.5;

// --- CHORÉGRAPHIE : toujours la même, en boucle ---
// chaque OVNI suit une courbe douce qui passe par tous les points : il ralentit pour scanner,
// sans jamais s'arrêter net, puis réaccélère vers le point suivant
// u = position en x dans la zone rouge (0 → 1), v = position en z (0 → 1)
// h = hauteur du scan au-dessus du relief (en taille d'OVNI) : petit = petite tache, grand = grande tache
// 5 points (nombre impair) : avec le décalage de 3 et le demi-temps d'écart entre les deux OVNIs,
// ils sont toujours à 2,5 points l'un de l'autre, donc chacun de l'autre côté de la boucle
const CHOREOGRAPHY = [
  { u: 0.15, v: 0.2, h: 0.55 },
  { u: 0.75, v: 0.1, h: 0.8 },
  { u: 0.9, v: 0.6, h: 0.5 },
  { u: 0.5, v: 0.92, h: 0.75 },
  { u: 0.1, v: 0.7, h: 0.65 },
];
// le 2e OVNI suit la même boucle, mais en partant de ce nombre de points plus loin
// (si tu changes le nombre de points : garde un nombre impair N et mets (N + 1) / 2 ici)
const SECOND_UFO_OFFSET = 3;
// avec MOVE_TIME = SCAN_TIME, l'un scanne pendant que l'autre bouge (chacun son tour)
const MOVE_TIME = 2.5; // secondes pour aller d'un point au suivant
const SCAN_TIME = 2.5; // secondes de scan à un point
const PATH_LIFT = 0.45; // marge au-dessus du relief pendant le trajet (en taille d'OVNI)
const CRUISE = 0.1; // vitesse gardée pendant le scan (0 = arrêt complet, plus haut = glisse plus)
const DRIFT = 0.04; // l'OVNI dérive un peu sur place (en unités du projet)
const SWAY = 0.25; // l'OVNI tourne un peu sur lui-même en flottant
const UFO_WIDTH = 0.6; // largeur du modèle (même valeur que MODEL_DIAMETER dans Ufo.js)
const EDGE_MARGIN = 0.3; // distance minimum entre le centre de l'OVNI et le bord de la zone rouge (en taille d'OVNI)
const TARGET_INSET = 0.18; // marge au bord de la section (part de sa taille) : u/v = 0 et 1 correspondent à cette marge
// sécurité anti-collision : on regarde le relief sous tout le disque, pas seulement sous son centre
const CLEARANCE_RADIUS = 0.6; // rayon de la zone vérifiée (en largeur d'OVNI : 0.5 = juste le bord du disque)
const MIN_CLEARANCE = 0.3; // l'OVNI ne descend jamais plus près du relief que ça (en taille d'OVNI)
const ALTITUDE_STEP = 0.3; // le 2e OVNI passe un peu plus haut pendant ses trajets
// distance minimum souhaitée entre deux OVNIs (en taille d'OVNI) : en dessous, ils s'écartent doucement
// (ils ne descendent jamais sous 75 % de cette valeur) ; plus haut = plus espacés
const SEPARATION = 1.2;
const DESCENT_RATIO = 1.1;
const BOB_HEIGHT = 0.08; // flottement de haut en bas (en taille d'OVNI)
const BOB_SPEED = 1.8;
const LIGHT_SPEED = 9;
const BANK = 0.09; // l'OVNI penche dans le sens où il avance
const BANK_ACCEL = 0.05; // ... et encore plus quand il accélère / freine (penche en arrière pour freiner)
const BANK_LIMIT = 0.35;
const BANK_RESPONSE = 2.5; // plus bas = penche plus lentement, plus mou

// --- OVNI / RAYON ---
const UFO_SIZE_RATIO = 0.35;
const BEAM_EMISSIVE_INTENSITY = 0.7;
const BEAM_RADIUS = 0.35;
const EMITTER_OFFSET = 0.08;
const MIN_BEAM_LENGTH = 0.001;
const RING_COUNT = 2;
const RING_SPEED = 0.9;
const RING_LIFT = 0.012;

// --- LIGNES SUR LA MONTAGNE : un cercle de lignes apparaît sous chaque scan puis disparaît ---
const SPOT_COUNT = 4; // nombre de cercles en même temps (un par OVNI + ceux qui s'effacent)
const SPOT_SIZE = 1.8; // taille du cercle par rapport à la tache du rayon au sol
const SPOT_FADE_START = 0.7; // moment du scan (0 → 1) où le cercle commence à s'effacer
const SPOT_FADE_OUT = 0.4; // secondes pour finir de s'effacer une fois le rayon parti
const SPOT_FEATHER = 0.1; // bord flou du cercle
const FRONT_WIDTH = 0.03; // épaisseur du trait lumineux au bord du cercle qui grandit
const CONTOUR_SPACING = 0.18;
const CONTOUR_HALF_WIDTH = 0.065;
const CONTOUR_GLOW_WIDTH = 0.14;

const { clamp, damp, lerp } = THREE.MathUtils;
const CYCLE = MOVE_TIME + SCAN_TIME;
const pathPosition = new THREE.Vector3();

export default class AnimRed {
  constructor({ mountain, sectionId, camera }) {
    this.mountain = mountain;
    this.camera = camera;
    this.active = false;
    this.disposed = false;
    this.timeline = new Timeline({
      durationIn: DURATION_IN,
      durationOut: DURATION_OUT,
    });
    this.time = 0;
    this.danceTime = 0;
    this.ufos = [];
    this.rings = [];
    this.spots = [];
    this.restoreMaterials = [];
    this.origin = new THREE.Vector3();
    this.scan = {
      redScanStrength: { value: 0 },
      redScanTime: { value: 0 },
      redScanSpots: {
        value: Array.from({ length: SPOT_COUNT }, () => new THREE.Vector4()),
      },
      redScanFronts: { value: new Array(SPOT_COUNT).fill(0) },
    };

    mountain.ready.then(() => {
      if (this.disposed) return;
      const bounds = mountain.getSectionBounds(sectionId);
      const terrain = mountain.getTerrainBounds();
      if (!bounds || !terrain) return;
      const width = bounds.xMax - bounds.xMin;
      const depth = bounds.zMax - bounds.zMin;
      if (width <= 0 || depth <= 0) return;

      this.centerX = (bounds.xMin + bounds.xMax) / 2;
      this.centerZ = (bounds.zMin + bounds.zMax) / 2;
      this.bounds = bounds;
      this.area = {
        xMin: bounds.xMin + width * TARGET_INSET,
        xMax: bounds.xMax - width * TARGET_INSET,
        zMin: bounds.zMin + depth * TARGET_INSET,
        zMax: bounds.zMax - depth * TARGET_INSET,
      };
      this.ufoScale = Math.min(width, depth) * UFO_SIZE_RATIO;
      this.entryOffset = [
        { distance: this.centerX - terrain.xMin, x: -1, z: 0 },
        { distance: terrain.xMax - this.centerX, x: 1, z: 0 },
        { distance: this.centerZ - terrain.zMin, x: 0, z: -1 },
        { distance: terrain.zMax - this.centerZ, x: 0, z: 1 },
      ].sort((a, b) => a.distance - b.distance)[0];
      this.entryDistance =
        this.entryOffset.distance + Math.max(width, depth) / 2 + this.ufoScale;

      mountain.group.getWorldPosition(this.origin);
      for (const material of new Set(mountain.getSectionMaterials(sectionId))) {
        this.restoreMaterials.push(applyContours(material, this.scan));
      }

      this.ringGeometry = new THREE.RingGeometry(0.9, 1, 48, 1).rotateX(
        -Math.PI / 2,
      );
      this.ringBase = this.ringGeometry.attributes.position.array.slice();
      for (let index = 0; index < UFO_COUNT; index++) {
        const ufo = new Ufo({ beamColor: 0xffcfcf });
        ufo.beamMaterial.blending = THREE.NormalBlending;
        ufo.beamMaterial.emissiveIntensity = BEAM_EMISSIVE_INTENSITY;
        ufo.beamMaterial.toneMapped = false;
        ufo.group.scale.setScalar(this.ufoScale);
        ufo.group.visible = false;
        mountain.group.add(ufo.group);
        this.ufos.push({
          ufo,
          bank: new THREE.Vector2(),
          previous: new THREE.Vector3(),
          placed: false,
          points: [],
          pathLift: 0,
          velocity: new THREE.Vector2(),
          base: new THREE.Vector2(), // position sur la chorégraphie, avant l'écartement
          hasBase: false,
          step: 0,
          spot: null,
        });

        for (let ring = 0; ring < RING_COUNT; ring++) {
          const geometry = this.ringGeometry.clone();
          const material = new THREE.MeshBasicMaterial({
            color: 0xff7d7d,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            toneMapped: false,
          });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.visible = false;
          mesh.renderOrder = 2;
          mountain.group.add(mesh);
          this.rings.push({ mesh, owner: index, offset: ring / RING_COUNT });
        }
      }
      this.waypoints = CHOREOGRAPHY.map(({ u, v, h }) => {
        const x = lerp(this.area.xMin, this.area.xMax, u);
        const z = lerp(this.area.zMin, this.area.zMax, v);
        return { x, z, height: this.groundUnder(x, z) + h * this.ufoScale };
      });
      this.resetDance();
    });
  }

  setActive(active) {
    this.active = active;
  }

  // nouveau départ : on efface les cercles et chaque OVNI reprend au début de la boucle
  resetDance() {
    this.danceTime = 0;
    this.spots.length = 0;
    this.ufos.forEach((entry, index) => {
      this.setStep(entry, index, 0);
      entry.spot = null;
      entry.placed = false;
      entry.hasBase = false;
    });
  }

  // point n° "step" de la boucle pour cet OVNI
  waypoint(index, step) {
    const count = this.waypoints.length;
    const k = (((step + index * SECOND_UFO_OFFSET) % count) + count) % count;
    return this.waypoints[k];
  }

  // étape n° "step" : morceau de courbe du point précédent vers le point "step" (étape 0 = déjà sur place)
  setStep(entry, index, step) {
    entry.step = step;
    entry.points =
      step === 0
        ? Array(4).fill(this.waypoint(index, 0))
        : [-2, -1, 0, 1].map((shift) => this.waypoint(index, step + shift));
    entry.pathLift = this.pathLift(entry, index);
  }

  // position sur la courbe à l'avancement "travel" (0 → 1) ; y = hauteur de base, sans la bosse
  pathPoint(entry, travel, out) {
    const [a, b, c, d] = entry.points;
    return out.set(
      catmullRom(a.x, b.x, c.x, d.x, travel),
      catmullRom(a.height, b.height, c.height, d.height, travel),
      catmullRom(a.z, b.z, c.z, d.z, travel),
    );
  }

  // de combien la courbe doit monter au milieu du trajet pour passer au-dessus du relief
  pathLift(entry, index) {
    const [, from, to] = entry.points;
    if (from === to) return 0;
    const margin = (PATH_LIFT + index * ALTITUDE_STEP) * this.ufoScale;
    const point = new THREE.Vector3();
    let lift = margin * 0.5; // toujours une petite bosse, même entre deux points bas
    for (let sample = 1; sample < 24; sample++) {
      const travel = sample / 24;
      this.pathPoint(entry, travel, point);
      const ground = this.groundUnder(point.x, point.z);
      const shape = Math.max(liftShape(travel), 0.05);
      lift = Math.max(lift, (ground - point.y) / shape + margin);
    }
    return lift;
  }

  // relief le plus haut sous tout le disque de l'OVNI (centre + deux cercles autour)
  groundUnder(x, z) {
    const radius = CLEARANCE_RADIUS * UFO_WIDTH * this.ufoScale;
    let ground = this.mountain.heightAt(x, z) ?? 0;
    for (const ring of [0.5, 1]) {
      for (let index = 0; index < 12; index++) {
        const angle = (index / 12) * Math.PI * 2;
        ground = Math.max(
          ground,
          this.mountain.heightAt(
            x + Math.cos(angle) * radius * ring,
            z + Math.sin(angle) * radius * ring,
          ) ?? 0,
        );
      }
    }
    return ground;
  }

  // nouveau cercle de lignes (remplace le plus effacé s'il n'y a plus de place)
  addSpot(x, z) {
    const spot = {
      x,
      z,
      radius: 0,
      maxRadius: 0,
      front: 0,
      strength: 1,
      owned: true,
    };
    if (this.spots.length < SPOT_COUNT) this.spots.push(spot);
    else {
      const faintest = this.spots.reduce((a, b) =>
        b.strength < a.strength ? b : a,
      );
      this.spots[this.spots.indexOf(faintest)] = spot;
    }
    return spot;
  }

  update(delta) {
    if (this.ufos.length === 0) return;
    const { timeline } = this;
    if (this.active && timeline.value === 0) this.resetDance();
    const moving = timeline.update(this.active, delta);
    if (!moving && timeline.value === 0) return;
    const progress = timeline.value;

    this.time += delta;
    this.danceTime += delta;
    this.camera?.updateMatrixWorld();
    const beamsAllowed = easeOutCubic(segment(progress, BEAM_START, BEAM_END));
    this.scan.redScanStrength.value = easeInOutSine(
      segment(progress, BEAM_START, BEAM_END),
    );
    this.scan.redScanTime.value = this.time;

    const { x: entryX, z: entryZ } = this.entryOffset;
    const lightPhase = this.time * LIGHT_SPEED;

    this.ufos.forEach((entry, index) => {
      const { ufo, bank, previous } = entry;
      const phase = (index * Math.PI * 2) / UFO_COUNT;

      // --- où en est cet OVNI dans sa chorégraphie ---
      const clock = this.danceTime - index * (CYCLE / 2);
      const step = Math.max(Math.floor(clock / CYCLE), 0);
      while (entry.step < step) {
        this.setStep(entry, index, entry.step + 1);
        if (entry.spot) entry.spot.owned = false; // le cercle finit de s'effacer tout seul
        entry.spot = null;
      }
      const local = clock - step * CYCLE;
      const move = clock < 0 ? 0 : clamp(local / MOVE_TIME, 0, 1);
      const scanT = clock < 0 ? 0 : segment(local, MOVE_TIME, CYCLE);
      const scanning = clock >= 0 && local >= MOVE_TIME;

      // trajet : on avance sur la courbe, vite entre deux points, très lentement pendant le scan
      const travel =
        clock < 0
          ? 0
          : (1 - CRUISE) * easeInOutSine(move) + CRUISE * (local / CYCLE);
      const point = this.pathPoint(entry, travel, pathPosition);
      const drift = this.time * 0.6 + phase * 2;
      const margin = EDGE_MARGIN * this.ufoScale;
      const { xMin, xMax, zMin, zMax } = this.bounds;
      let x = clamp(point.x + Math.sin(drift) * DRIFT, xMin + margin, xMax - margin);
      let z = clamp(point.z + Math.cos(drift * 1.3) * DRIFT, zMin + margin, zMax - margin);
      // --- écartement : si un autre OVNI est trop proche, chacun s'éloigne de la moitié ---
      entry.base.set(x, z);
      entry.hasBase = true;
      const minDistance = SEPARATION * this.ufoScale;
      for (const other of this.ufos) {
        if (other === entry || !other.hasBase) continue;
        let dx = x - other.base.x;
        let dz = z - other.base.y;
        let distance = Math.hypot(dx, dz);
        if (distance >= minDistance) continue;
        if (distance < 1e-5) {
          // pile au même endroit : on choisit une direction fixe selon l'OVNI
          dx = index === 0 ? 1 : -1;
          dz = 0;
          distance = 1;
        }
        // poussée douce : nulle à minDistance, maximale quand ils se touchent
        const overlap = 1 - Math.hypot(x - other.base.x, z - other.base.y) / minDistance;
        const push = 0.5 * minDistance * overlap * overlap;
        x = clamp(x + (dx / distance) * push, xMin + margin, xMax - margin);
        z = clamp(z + (dz / distance) * push, zMin + margin, zMax - margin);
      }
      const height = point.y + liftShape(travel) * entry.pathLift;

      // --- arrivée depuis le bord de la montagne ---
      const start = index * ARRIVAL_STAGGER;
      const arrival = segment(
        progress,
        start,
        ARRIVAL_END - (UFO_COUNT - 1 - index) * 0.02 + start * 0.3,
      );
      const approach = easeOutBack(arrival, 0.9);
      const descent = easeOutCubic(arrival);
      const away = (1 - approach) * this.entryDistance;
      x += entryX * away;
      z += entryZ * away;
      // flottement irrégulier : deux vagues qui ne tombent jamais pareil
      const hover =
        ((Math.sin(this.time * BOB_SPEED + phase) +
          0.45 * Math.sin(this.time * BOB_SPEED * 1.73 + phase * 3)) /
          1.45) *
        BOB_HEIGHT *
        this.ufoScale *
        descent;
      // jamais dans la montagne : on vérifie sous tout le disque, à la position finale
      const y = Math.max(
        height + (1 - descent) * this.ufoScale * DESCENT_RATIO + hover,
        this.groundUnder(x, z) + MIN_CLEARANCE * this.ufoScale,
      );

      const group = ufo.group;
      group.visible = progress > 0 && arrival > 0;
      group.position.set(x, y, z);
      group.scale.setScalar(
        this.ufoScale *
          Math.max(easeOutBack(segment(arrival, 0, 0.3), 2.2), 0.001),
      );
      // penche dans le sens de la marche, et plus fort quand il accélère ou freine
      const { velocity } = entry;
      if (entry.placed && delta > 0) {
        const vx = (x - previous.x) / delta;
        const vz = (z - previous.z) / delta;
        const ax = clamp((vx - velocity.x) / Math.max(delta, 1 / 60), -20, 20);
        const az = clamp((vz - velocity.y) / Math.max(delta, 1 / 60), -20, 20);
        velocity.set(vx, vz);
        bank.x = damp(
          bank.x,
          clamp(vz * BANK + az * BANK_ACCEL, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
        bank.y = damp(
          bank.y,
          clamp(-vx * BANK - ax * BANK_ACCEL, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
      } else velocity.set(0, 0);
      previous.set(x, y, z);
      entry.placed = group.visible;
      if (!group.visible) bank.set(0, 0);
      const sway = Math.sin(this.time * 0.5 + phase) * SWAY;
      group.rotation.set(
        bank.x + Math.sin(this.time * 1.7 + phase) * 0.03,
        sway,
        bank.y + Math.cos(this.time * 1.3 + phase) * 0.03,
      );

      // --- rayon : s'allume doucement (petit vacillement), scanne, puis s'éteint ---
      const switchOn = segment(scanT, 0, 0.25);
      const flicker =
        1 - 0.25 * Math.sin(switchOn * Math.PI) * Math.sin(this.time * 25) ** 2;
      const switchOff = 1 - easeInOutSine(segment(scanT, 0.8, 1));
      const beam = scanning
        ? easeInOutSine(switchOn) * flicker * switchOff * beamsAllowed
        : 0;
      ufo.setBeam(beam);
      ufo.setGlow(descent * (0.35 + 0.65 * beam));
      ufo.setLights(lightPhase + phase);
      ufo.beam.quaternion.copy(group.quaternion).invert();
      entry.beam = beam;
      entry.ground = this.mountain.heightAt(x, z);
      entry.beamLength = Math.max(
        MIN_BEAM_LENGTH,
        (y - entry.ground) / this.ufoScale - EMITTER_OFFSET,
      );
      if (beam > 0) {
        ufo.setBeamLength(entry.beamLength);
        const breathe = 1 + 0.07 * Math.sin(this.time * 6.5 + phase);
        ufo.beam.scale.x *= breathe;
        ufo.beam.scale.z *= breathe;
      }

      // --- cercle de lignes qui grandit sous le rayon ---
      if (scanning && beam > 0.05 && !entry.spot)
        entry.spot = this.addSpot(x, z);
      if (entry.spot) {
        const grow = easeOutCubic(segment(scanT, 0.05, 0.6));
        const footprint = BEAM_RADIUS * entry.beamLength * this.ufoScale;
        entry.spot.maxRadius = Math.max(
          entry.spot.maxRadius,
          footprint * SPOT_SIZE,
        );
        entry.spot.radius = entry.spot.maxRadius * grow;
        entry.spot.front = scanning ? bump(grow) * beam : 0;
        // le vert s'efface quand le scan se termine
        entry.spot.strength =
          1 - easeInOutSine(segment(scanT, SPOT_FADE_START, 1));
      }
    });

    this.updateSpots(delta);
    this.updateRings();
  }

  updateSpots(delta) {
    const { redScanSpots, redScanFronts } = this.scan;
    for (const spot of this.spots) {
      if (spot.owned) continue;
      spot.strength = Math.max(spot.strength - delta / SPOT_FADE_OUT, 0);
      spot.front = 0;
    }
    this.spots = this.spots.filter((spot) => spot.owned || spot.strength > 0);
    for (let index = 0; index < SPOT_COUNT; index++) {
      const spot = this.spots[index];
      if (!spot) {
        redScanSpots.value[index].set(0, 0, 0, 0);
        redScanFronts.value[index] = 0;
        continue;
      }
      redScanSpots.value[index].set(
        spot.x + this.origin.x,
        spot.z + this.origin.z,
        spot.radius,
        spot.strength,
      );
      redScanFronts.value[index] = spot.front * spot.strength;
    }
  }

  updateRings() {
    const base = this.ringBase;
    for (const { mesh, owner, offset } of this.rings) {
      const entry = this.ufos[owner];
      mesh.visible = entry.beam > 0.01 && entry.ufo.group.visible;
      if (!mesh.visible) continue;
      const cycle = (this.time * RING_SPEED + offset + owner * 0.31) % 1;
      const footprint = BEAM_RADIUS * entry.beamLength * this.ufoScale;
      const radius = footprint * lerp(0.25, 1.05, easeOutCubic(cycle));
      const { x, z } = entry.ufo.group.position;
      mesh.position.set(x, 0, z);
      mesh.scale.set(radius, 1, radius);
      mesh.material.opacity = 0.5 * entry.beam * bump(cycle) * (1 - cycle);
      const position = mesh.geometry.attributes.position;
      for (let index = 0; index < position.count; index++) {
        const px = base[index * 3];
        const pz = base[index * 3 + 2];
        position.setY(
          index,
          this.mountain.heightAt(x + px * radius, z + pz * radius) + RING_LIFT,
        );
      }
      position.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }
  }

  dispose() {
    this.disposed = true;
    for (const { ufo } of this.ufos) ufo.dispose();
    for (const { mesh } of this.rings) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.ringGeometry?.dispose();
    for (const restore of this.restoreMaterials) restore();
    this.ufos.length = 0;
    this.rings.length = 0;
    this.spots.length = 0;
    this.restoreMaterials.length = 0;
  }
}

// courbe douce qui passe par b et c (a et d servent à garder la même direction avant et après)
function catmullRom(a, b, c, d, t) {
  return (
    0.5 *
    (2 * b +
      (c - a) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (3 * b - a - 3 * c + d) * t * t * t)
  );
}

// bosse de hauteur pendant le trajet : 0 aux points, 1 au milieu, sans à-coup au départ ni à l'arrivée
function liftShape(travel) {
  return Math.sin(Math.PI * travel) ** 2;
}

function applyContours(material, uniforms) {
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey();
  const compileDescriptor = Object.getOwnPropertyDescriptor(
    material,
    "onBeforeCompile",
  );
  const cacheKeyDescriptor = Object.getOwnPropertyDescriptor(
    material,
    "customProgramCacheKey",
  );

  material.onBeforeCompile = function (shader, renderer) {
    previousCompile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec3 redScanPosition;
      ${shader.vertexShader.replace(
        "#include <project_vertex>",
        `redScanPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #include <project_vertex>`,
      )}
    `;
    shader.fragmentShader = `
      varying vec3 redScanPosition;
      uniform float redScanStrength;
      uniform float redScanTime;
      uniform vec4 redScanSpots[${SPOT_COUNT}]; // x, z, rayon, force
      uniform float redScanFronts[${SPOT_COUNT}];
      ${shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 redFaceNormal = normalize(cross(dFdx(redScanPosition), dFdy(redScanPosition)));
         float upward = smoothstep(0.08, 0.2, abs(redFaceNormal.y));
         float reveal = 0.0;
         float front = 0.0;
         for (int i = 0; i < ${SPOT_COUNT}; i++) {
           vec4 spot = redScanSpots[i];
           if (spot.w <= 0.0 || spot.z <= 0.0) continue;
           float spotDistance = length(redScanPosition.xz - spot.xy);
           reveal = max(reveal, spot.w * (1.0 - smoothstep(spot.z - ${SPOT_FEATHER}, spot.z, spotDistance)));
           front = max(front, redScanFronts[i] * exp(-pow((spotDistance - spot.z) / ${FRONT_WIDTH}, 2.0)));
         }
         float level = redScanPosition.y / ${CONTOUR_SPACING};
         float distanceToLine = abs(fract(level + 0.5) - 0.5);
         float edge = min(fwidth(level), ${CONTOUR_HALF_WIDTH});
         float line = 1.0 - smoothstep(${CONTOUR_HALF_WIDTH}, ${CONTOUR_HALF_WIDTH} + edge + 0.001, distanceToLine);
         vec3 glow = vec3(1.0, 0.06, 0.06); // couleur des lignes (rouge, vert, bleu de 0 à 1)
         float halo = 1.0 - smoothstep(0.0, ${CONTOUR_GLOW_WIDTH}, distanceToLine);
         float pulse = 0.8 + 0.2 * sin(floor(level + 0.5) * 1.3 - redScanTime * 3.0);
         float scanAmount = reveal * redScanStrength * upward;
         front *= redScanStrength * upward;
         outgoingLight = mix(outgoingLight, glow * pulse, line * scanAmount);
         outgoingLight += glow * halo * scanAmount * 0.25 * pulse;
         outgoingLight = mix(outgoingLight, vec3(1.0, 0.75, 0.75), front * 0.8);
         #include <opaque_fragment>`,
      )}
    `;
  };
  material.customProgramCacheKey = () =>
    `${previousCacheKey}|red-topographic-scan-spots`;
  material.needsUpdate = true;

  return () => {
    if (compileDescriptor)
      Object.defineProperty(material, "onBeforeCompile", compileDescriptor);
    else delete material.onBeforeCompile;
    if (cacheKeyDescriptor)
      Object.defineProperty(
        material,
        "customProgramCacheKey",
        cacheKeyDescriptor,
      );
    else delete material.customProgramCacheKey;
    material.needsUpdate = true;
  };
}
