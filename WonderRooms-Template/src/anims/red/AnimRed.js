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

// --- CHORÉGRAPHIE : chaque OVNI invente sa propre suite de trajets, au hasard ---
// après chaque scan, il choisit un nouveau point sur une grille de la zone rouge :
// petit trajet : l'OVNI glisse doucement jusqu'au point, il ralentit pour scanner sans s'arrêter net
// long trajet : l'OVNI "zappe" (élan, fonce en ligne droite avec une traînée, freine fort), puis scanne
// un point n'est choisi que si tout le trajet reste loin (vu depuis la caméra) du trajet de l'autre OVNI :
// ils ne passent jamais l'un devant l'autre à l'écran
const SPOT_GRID = 5; // grille de 5 × 5 points possibles (de TARGET_INSET jusqu'à l'autre bord)
const SCAN_HEIGHT_MIN = 0.5; // hauteur du scan au-dessus du relief (en taille d'OVNI), choisie au hasard
const SCAN_HEIGHT_MAX = 0.8; // petit = petite tache, grand = grande tache
const ZAP_CHANCE = 0.65; // chance que le trajet suivant soit un zap (sinon un petit trajet)
const MIN_APART = 2.2; // distance minimum entre les trajets des deux OVNIs à l'écran (en largeur d'OVNI)
const FAR_PREFERENCE = 2; // plus haut = choisit plus souvent les points loin de l'autre OVNI
const ENTRY_HOLD = 2.5; // secondes avant le tout premier scan (comme avant : l'arrivée ne change pas)
const ENTRY_STAGGER = 1.2; // le 2e OVNI commence son 1er scan un peu plus tard
const MOVE_TIME = 1.6; // secondes pour un petit trajet
const SCAN_TIME_MIN = 2.5; // durée d'un scan, au hasard entre les deux (secondes)
const SCAN_TIME_MAX = 4.2;
const RETRY_TIME = 0.6; // aucun point libre : l'OVNI flotte sur place et réessaie après ce temps
// --- ZAP : long trajet presque instantané ---
const ZAP_DISTANCE = 0.4; // au-dessus de cette distance (part de la diagonale de la zone rouge), l'OVNI zappe
const ZAP_WINDUP = 0.14; // secondes d'élan (petit plongeon, écrasé, penche en arrière, lumières plus fortes)
const ZAP_DASH = 0.12; // secondes pour traverser
const ZAP_BRAKE = 0.36; // secondes de freinage : dépasse un peu, revient, se pose
const ZAP_OVERSHOOT = 0.1; // dépassement au freinage (en taille d'OVNI)
const ZAP_DIP = 0.1; // plongeon pendant l'élan (en taille d'OVNI)
const ZAP_SQUASH = 0.14; // écrasement pendant l'élan (0 = aucun)
const ZAP_LEAN_BACK = 0.16; // penche en arrière pendant l'élan
const ZAP_LEAN = 0.22; // penche en avant pendant le zap
const ZAP_KICK = 0.2; // penche en arrière d'un coup au freinage
const ZAP_BANK_RESPONSE = 16; // plus haut = penche plus vite pendant un zap
const ZAP_SHRINK = 0.7; // taille de l'OVNI pendant le zap (1 = ne rétrécit pas)
const ZAP_STRETCH = 1.9; // étirement dans le sens du zap (1 = pas étiré)
const ZAP_TIME = ZAP_WINDUP + ZAP_DASH + ZAP_BRAKE;
// --- TRAÎNÉE LUMINEUSE derrière l'OVNI pendant un zap ---
const STREAK_COLOR = [1.0, 0.1, 0.05]; // rouge, vert, bleu de 0 à 1
const STREAK_INTENSITY = 1.6; // plus haut = plus lumineux
const STREAK_OPACITY = 0.5;
const STREAK_RADIUS = 0.1; // épaisseur côté OVNI (en taille d'OVNI)
const STREAK_TAIL = 0.2; // épaisseur au bout de la traînée (part de STREAK_RADIUS)
const STREAK_FOLLOW = 18; // vitesse à laquelle la queue rattrape l'OVNI (plus bas = traînée plus longue)
const STREAK_MAX = 1.0; // longueur maximale (en taille d'OVNI)
const STREAK_FADE = 0.2; // secondes pour disparaître après le freinage
const PATH_LIFT = 0.45; // marge au-dessus du relief pendant le trajet (en taille d'OVNI)
const CRUISE = 0.1; // vitesse gardée pendant le scan après un petit trajet (0 = arrêt complet, plus haut = glisse plus)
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
const BEAM_COLOR = 0xff2414; // rouge saturé (avant : 0xffcfcf, rose pâle)
const BEAM_EMISSIVE_INTENSITY = 1.6; // plus haut que 1 = plus lumineux (pas de tone mapping sur le rayon)
const BEAM_OPACITY = 0.65;
const RING_COLOR = [1.0, 0.08, 0.04]; // anneaux au sol : rouge, vert, bleu de 0 à 1
const RING_INTENSITY = 2.2;
const RING_OPACITY = 0.7;
const BEAM_RADIUS = 0.35;
const BEAM_WIDTH = 0.6;
const EMITTER_OFFSET = 0.08;
const MIN_BEAM_LENGTH = 0.001;
const RING_COUNT = 2;
const RING_SPEED = 0.9;
const RING_LIFT = 0.012;
const SWEEP_REACH = 1.5;
const SWEEP_TILT = THREE.MathUtils.degToRad(65);
const SWEEP_START = 0.2;
const SWEEP_END = 0.85;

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
const SCAN_LINE_COLOR = [1.0, 0.04, 0.02]; // couleur des lignes (rouge, vert, bleu de 0 à 1)
const SCAN_LINE_INTENSITY = 1.8; // plus haut que 1 = lignes plus lumineuses
const SCAN_HALO = 0.45; // lueur autour des lignes (avant : 0.25)
const SCAN_FRONT_COLOR = [1.0, 0.22, 0.12]; // trait du bord qui grandit
const SCAN_FRONT_INTENSITY = 2.4;

const { clamp, damp, lerp } = THREE.MathUtils;
const pathPosition = new THREE.Vector3();
const streakDirection = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const beamDirection = new THREE.Vector3();
const beamTilt = new THREE.Quaternion();
const stretchMatrix = new THREE.Matrix4();
const moveMatrix = new THREE.Matrix4();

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
      this.peak = this.findPeak(bounds);
      this.footprint = BEAM_RADIUS * BEAM_WIDTH * this.ufoScale;
      this.zapDistance =
        ZAP_DISTANCE *
        Math.hypot(this.area.xMax - this.area.xMin, this.area.zMax - this.area.zMin);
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
      this.streakGeometry = streakGeometry();
      for (let index = 0; index < UFO_COUNT; index++) {
        const ufo = new Ufo({ beamColor: BEAM_COLOR, beamOpacity: BEAM_OPACITY });
        ufo.beamMaterial.blending = THREE.NormalBlending;
        ufo.beamMaterial.emissiveIntensity = BEAM_EMISSIVE_INTENSITY;
        ufo.beamMaterial.toneMapped = false;
        ufo.group.scale.setScalar(this.ufoScale);
        ufo.group.visible = false;
        mountain.group.add(ufo.group);
        const streak = new THREE.Mesh(
          this.streakGeometry,
          new THREE.MeshBasicMaterial({
            color: new THREE.Color()
              .setRGB(...STREAK_COLOR)
              .multiplyScalar(STREAK_INTENSITY),
            vertexColors: true,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
        );
        streak.visible = false;
        streak.renderOrder = 2;
        mountain.group.add(streak);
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
          sweep: null,
          hit: new THREE.Vector2(),
          zap: false, // l'étape en cours est un zap
          idle: false, // l'étape en cours est une attente sans scan
          moveTime: ENTRY_HOLD,
          stepStart: 0,
          stepLength: 0,
          streak,
          streakTail: new THREE.Vector3(),
          streakLevel: 0,
        });

        for (let ring = 0; ring < RING_COUNT; ring++) {
          const geometry = this.ringGeometry.clone();
          const material = new THREE.MeshBasicMaterial({
            color: new THREE.Color()
              .setRGB(...RING_COLOR)
              .multiplyScalar(RING_INTENSITY),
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
      this.grid = [];
      for (let row = 0; row < SPOT_GRID; row++) {
        for (let column = 0; column < SPOT_GRID; column++) {
          const x = lerp(this.area.xMin, this.area.xMax, column / (SPOT_GRID - 1));
          const z = lerp(this.area.zMin, this.area.zMax, row / (SPOT_GRID - 1));
          this.grid.push({ x, z, ground: this.groundUnder(x, z) });
        }
      }
      this.resetDance();
    });
  }

  setActive(active) {
    this.active = active;
  }

  // nouveau départ : on efface les cercles, les OVNIs commencent chacun d'un côté de la montagne (à l'écran)
  resetDance() {
    this.danceTime = 0;
    this.spots.length = 0;
    this.camera?.updateMatrixWorld();
    const sides = [...this.grid].sort((a, b) => this.screen(a).x - this.screen(b).x);
    this.ufos.forEach((entry, index) => {
      const start = this.waypoint(index === 0 ? sides[0] : sides[sides.length - 1]);
      entry.from = start;
      entry.to = start;
      this.setMove(entry, index, start, ENTRY_HOLD + index * ENTRY_STAGGER);
      entry.stepStart = 0;
      entry.spot = null;
      entry.sweep = null;
      entry.placed = false;
      entry.hasBase = false;
      entry.streakLevel = 0;
      entry.streak.visible = false;
      entry.ufo.group.matrixAutoUpdate = true;
    });
  }

  // point de scan : un point de la grille, à une hauteur au hasard
  waypoint(cell) {
    const h = lerp(SCAN_HEIGHT_MIN, SCAN_HEIGHT_MAX, Math.random());
    return { cell, x: cell.x, z: cell.z, height: cell.ground + h * this.ufoScale };
  }

  // position à l'écran (caméra orthographique : droite / haut de la caméra, en unités du projet)
  screen(point, out = new THREE.Vector2()) {
    const { elements } = this.camera?.matrixWorld ?? new THREE.Matrix4();
    const x = point.x + this.origin.x;
    const y = (point.height ?? point.ground) + this.origin.y;
    const z = point.z + this.origin.z;
    return out.set(
      x * elements[0] + y * elements[1] + z * elements[2],
      x * elements[4] + y * elements[5] + z * elements[6],
    );
  }

  // long trajet ? (distance à plat entre deux points)
  isZap(from, to) {
    return Math.hypot(to.x - from.x, to.z - from.z) > this.zapDistance;
  }

  // nouvelle étape : trajet de "from" (là où il est) vers "to", puis scan pendant une durée au hasard
  setMove(entry, index, to, moveTime) {
    const from = entry.to;
    entry.from = from;
    entry.to = to;
    entry.idle = false;
    entry.zap = from !== to && this.isZap(from, to);
    entry.points = [from, from, to, to];
    entry.moveTime = moveTime ?? (entry.zap ? ZAP_TIME : MOVE_TIME);
    entry.stepLength =
      entry.moveTime + lerp(SCAN_TIME_MIN, SCAN_TIME_MAX, Math.random());
    entry.pathLift = this.pathLift(entry, index);
  }

  // choisit le prochain point au hasard, loin (à l'écran) du trajet de l'autre OVNI
  planNext(entry, index) {
    const from = entry.to;
    const others = this.ufos.filter((other) => other !== entry);
    const minApart = MIN_APART * UFO_WIDTH * this.ufoScale;
    const start = this.screen(from);
    const options = [];
    for (const cell of this.grid) {
      if (cell === from.cell) continue;
      const to = this.waypoint(cell);
      const end = this.screen(to);
      let apart = Infinity;
      for (const other of others) {
        apart = Math.min(
          apart,
          segmentDistance(start, end, this.screen(other.from), this.screen(other.to)),
        );
      }
      if (apart >= minApart) options.push({ to, weight: apart ** FAR_PREFERENCE });
    }
    const wantZap = Math.random() < ZAP_CHANCE;
    const preferred = options.filter(({ to }) => this.isZap(from, to) === wantZap);
    const pool = preferred.length > 0 ? preferred : options;
    if (pool.length === 0) {
      // rien de libre : flotte sur place sans scanner, puis réessaie
      entry.from = from;
      entry.idle = true;
      entry.zap = false;
      entry.points = [from, from, from, from];
      entry.moveTime = RETRY_TIME;
      entry.stepLength = RETRY_TIME;
      entry.pathLift = 0;
      return;
    }
    let pick = Math.random() * pool.reduce((sum, { weight }) => sum + weight, 0);
    const choice = pool.find(({ weight }) => (pick -= weight) <= 0) ?? pool[pool.length - 1];
    this.setMove(entry, index, choice.to);
  }

  // position sur la courbe à l'avancement "travel" (0 → 1) ; y = hauteur de base, sans la bosse
  // (zap : ligne droite, "travel" peut dépasser 1 au freinage)
  pathPoint(entry, travel, out) {
    const [a, b, c, d] = entry.points;
    if (entry.zap) {
      return out.set(
        lerp(b.x, c.x, travel),
        lerp(b.height, c.height, clamp(travel, 0, 1)),
        lerp(b.z, c.z, travel),
      );
    }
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
    for (let sample = 1; sample < 32; sample++) {
      const travel = sample / 32;
      this.pathPoint(entry, travel, point);
      const ground = this.groundUnder(point.x, point.z);
      const shape = Math.max(liftShape(travel), 0.05);
      lift = Math.max(lift, (ground - point.y) / shape + margin);
    }
    return lift;
  }

  findPeak({ xMin, xMax, zMin, zMax }) {
    const peak = { x: (xMin + xMax) / 2, z: (zMin + zMax) / 2, y: -Infinity };
    for (let i = 0; i <= 48; i++) {
      for (let j = 0; j <= 48; j++) {
        const x = lerp(xMin, xMax, i / 48);
        const z = lerp(zMin, zMax, j / 48);
        const y = this.mountain.heightAt(x, z) ?? -Infinity;
        if (y > peak.y) Object.assign(peak, { x, z, y });
      }
    }
    return peak;
  }

  planSweep(x, y, z) {
    const dx = this.peak.x - x;
    const dz = this.peak.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-4) return { x: 0, z: 0, reach: 0 };
    const ux = dx / distance;
    const uz = dz / distance;
    const limit = Math.min(distance, SWEEP_REACH * this.ufoScale);
    const emitter = y - EMITTER_OFFSET * this.ufoScale;
    const slope = Math.tan(SWEEP_TILT);
    let reach = 0;
    for (let step = 1; step <= 24; step++) {
      const along = (limit * step) / 24;
      const drop = emitter - (this.mountain.heightAt(x + ux * along, z + uz * along) ?? 0);
      if (along > drop * slope) break;
      reach = along;
    }
    return { x: ux, z: uz, reach };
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
      let local = this.danceTime - entry.stepStart;
      while (local >= entry.stepLength) {
        entry.stepStart += entry.stepLength;
        local = this.danceTime - entry.stepStart;
        this.planNext(entry, index);
        if (entry.spot) entry.spot.owned = false; // le cercle finit de s'effacer tout seul
        entry.spot = null;
        entry.sweep = null;
      }
      const { stepLength } = entry;
      const move = clamp(local / entry.moveTime, 0, 1);
      const scanT = segment(local, entry.moveTime, stepLength);
      const scanning = !entry.idle && local >= entry.moveTime;

      // trajet : on avance sur la courbe, vite entre deux points, très lentement pendant le scan
      // (zap : élan sur place, traversée en ligne droite, freinage avec un petit dépassement)
      const zap = entry.zap ? this.zapState(entry, local) : null;
      const travel = zap
        ? zap.travel
        : (1 - CRUISE) * easeInOutSine(move) + CRUISE * (local / stepLength);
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
      const height =
        point.y +
        liftShape(clamp(travel, 0, 1)) * entry.pathLift -
        (zap ? zap.dip * ZAP_DIP * this.ufoScale : 0);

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
      if (zap) {
        group.scale.y *= 1 - zap.dip * ZAP_SQUASH;
        group.scale.x *= 1 + zap.dip * ZAP_SQUASH * 0.5;
        group.scale.z *= 1 + zap.dip * ZAP_SQUASH * 0.5;
      }
      // penche dans le sens de la marche, et plus fort quand il accélère ou freine
      const { velocity } = entry;
      if (entry.placed && delta > 0) {
        const vx = (x - previous.x) / delta;
        const vz = (z - previous.z) / delta;
        const ax = clamp((vx - velocity.x) / Math.max(delta, 1 / 60), -20, 20);
        const az = clamp((vz - velocity.y) / Math.max(delta, 1 / 60), -20, 20);
        velocity.set(vx, vz);
        // pendant un zap : penche selon l'élan / la traversée / le freinage, pas selon la vitesse
        const [, from, to] = entry.points;
        const zapLength = Math.hypot(to.x - from.x, to.z - from.z) || 1;
        const targetX = zap?.active
          ? ((to.z - from.z) / zapLength) * zap.lean
          : vz * BANK + az * BANK_ACCEL;
        const targetY = zap?.active
          ? (-(to.x - from.x) / zapLength) * zap.lean
          : -vx * BANK - ax * BANK_ACCEL;
        const response = zap?.active ? ZAP_BANK_RESPONSE : BANK_RESPONSE;
        bank.x = damp(
          bank.x,
          clamp(targetX, -BANK_LIMIT, BANK_LIMIT),
          response,
          delta,
        );
        bank.y = damp(
          bank.y,
          clamp(targetY, -BANK_LIMIT, BANK_LIMIT),
          response,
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

      this.stretch(entry, zap);
      this.updateStreak(entry, zap?.dashing ?? false, delta);

      // --- rayon : s'allume doucement (petit vacillement), scanne, puis s'éteint ---
      const switchOn = segment(scanT, 0, 0.25);
      const flicker =
        1 - 0.25 * Math.sin(switchOn * Math.PI) * Math.sin(this.time * 25) ** 2;
      const switchOff = 1 - easeInOutSine(segment(scanT, 0.8, 1));
      const beam = scanning
        ? easeInOutSine(switchOn) * flicker * switchOff * beamsAllowed
        : 0;
      ufo.setBeam(beam);
      ufo.setGlow(descent * (0.35 + 0.65 * Math.max(beam, zap?.flare ?? 0)));
      ufo.setLights(lightPhase + phase);
      entry.beam = beam;
      if (scanning && !entry.sweep) entry.sweep = this.planSweep(x, y, z);
      const reach = entry.sweep
        ? entry.sweep.reach * easeInOutSine(segment(scanT, SWEEP_START, SWEEP_END))
        : 0;
      const { hit } = entry;
      hit.set(x + (entry.sweep?.x ?? 0) * reach, z + (entry.sweep?.z ?? 0) * reach);
      entry.ground = this.mountain.heightAt(hit.x, hit.y);
      beamDirection.set(
        hit.x - x,
        entry.ground - (y - EMITTER_OFFSET * this.ufoScale),
        hit.y - z,
      );
      entry.beamLength = Math.max(MIN_BEAM_LENGTH, beamDirection.length() / this.ufoScale);
      ufo.beam.quaternion
        .copy(group.quaternion)
        .invert()
        .multiply(beamTilt.setFromUnitVectors(DOWN, beamDirection.normalize()));
      if (beam > 0) ufo.setBeamLength(entry.beamLength, BEAM_WIDTH);

      // --- cercle de lignes qui grandit sous le rayon ---
      if (scanning && beam > 0.05 && !entry.spot)
        entry.spot = this.addSpot(hit.x, hit.y);
      if (entry.spot) {
        entry.spot.x = hit.x;
        entry.spot.z = hit.y;
        const grow = easeOutCubic(segment(scanT, 0.05, 0.6));
        entry.spot.radius = this.footprint * SPOT_SIZE * grow;
        entry.spot.front = scanning ? bump(grow) * beam : 0;
        // le vert s'efface quand le scan se termine
        entry.spot.strength =
          1 - easeInOutSine(segment(scanT, SPOT_FADE_START, 1));
      }
    });

    this.updateSpots(delta);
    this.updateRings();
  }

  // où en est le zap à l'instant "local" de l'étape
  zapState(entry, local) {
    const [, from, to] = entry.points;
    const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const overshoot = (ZAP_OVERSHOOT * this.ufoScale) / length;
    const windup = segment(local, 0, ZAP_WINDUP);
    const dash = segment(local, ZAP_WINDUP, ZAP_WINDUP + ZAP_DASH);
    const brake = segment(local, ZAP_WINDUP + ZAP_DASH, ZAP_TIME);
    let travel = 0;
    let lean = -ZAP_LEAN_BACK * easeOutCubic(windup);
    if (local >= ZAP_TIME) {
      travel = 1;
      lean = 0;
    } else if (brake > 0) {
      // dépasse le point, revient un peu en arrière, se pose
      travel = 1 + overshoot * (1 - brake) ** 2 * Math.cos(1.5 * Math.PI * brake);
      lean = -ZAP_KICK * bump(brake) * (1 - brake);
    } else if (dash > 0) {
      // accélère jusqu'au bout : le plus rapide juste avant de freiner
      travel = (1 + overshoot) * (dash - Math.sin(Math.PI * dash) / Math.PI);
      lean = ZAP_LEAN;
    }
    return {
      active: local < ZAP_TIME,
      // rétrécit pendant l'élan, s'étire pendant la traversée, reprend sa forme au freinage
      shrink: local < ZAP_TIME ? easeOutCubic(windup) * (1 - easeOutCubic(brake)) : 0,
      stretch: dash > 0 ? (1 - brake) ** 3 : 0,
      dashing: dash > 0 && brake === 0,
      travel,
      lean,
      dip: bump(windup) * (dash > 0 ? 0 : 1),
      flare: local < ZAP_TIME ? Math.max(windup * (1 - brake), 0) : 0,
    };
  }

  // zap : l'OVNI rétrécit et s'étire dans le sens du trajet (étirement dans l'espace de la montagne,
  // pas dans celui de l'OVNI qui tourne et penche)
  stretch(entry, zap) {
    const group = entry.ufo.group;
    if (!zap || (zap.shrink === 0 && zap.stretch === 0)) {
      group.matrixAutoUpdate = true;
      return;
    }
    const [, from, to] = entry.points;
    const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const dx = (to.x - from.x) / length;
    const dz = (to.z - from.z) / length;
    const size = 1 - zap.shrink * (1 - ZAP_SHRINK);
    const along = size * (1 + zap.stretch * (ZAP_STRETCH - 1)) - size;
    stretchMatrix.set(
      size + along * dx * dx, 0, along * dx * dz, 0,
      0, size, 0, 0,
      along * dx * dz, 0, size + along * dz * dz, 0,
      0, 0, 0, 1,
    );
    const { x, y, z } = group.position;
    stretchMatrix.premultiply(moveMatrix.makeTranslation(x, y, z));
    stretchMatrix.multiply(moveMatrix.makeTranslation(-x, -y, -z));
    group.matrixAutoUpdate = false;
    group.updateMatrix();
    group.matrix.premultiply(stretchMatrix);
  }

  // traînée : la queue suit l'OVNI avec du retard, elle s'allonge quand il fonce
  updateStreak(entry, dashing, delta) {
    const { streak, streakTail: tail, ufo } = entry;
    const head = ufo.group.position;
    if (dashing) entry.streakLevel = 1;
    else entry.streakLevel = Math.max(entry.streakLevel - delta / STREAK_FADE, 0);
    if (entry.streakLevel === 0 || !ufo.group.visible) {
      tail.copy(head);
      streak.visible = false;
      return;
    }
    tail.lerp(head, 1 - Math.exp(-STREAK_FOLLOW * delta));
    streakDirection.subVectors(head, tail);
    let length = streakDirection.length();
    const maxLength = STREAK_MAX * this.ufoScale;
    if (length > maxLength) {
      tail.addScaledVector(streakDirection, 1 - maxLength / length);
      length = maxLength;
    }
    streak.visible = length > 1e-4;
    if (!streak.visible) return;
    streakDirection.divideScalar(length);
    streak.quaternion.setFromUnitVectors(UP, streakDirection);
    streak.position.addVectors(head, tail).multiplyScalar(0.5);
    const radius = STREAK_RADIUS * this.ufoScale;
    streak.scale.set(radius, length, radius);
    streak.material.opacity = STREAK_OPACITY * entry.streakLevel;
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
      const radius = this.footprint * lerp(0.25, 1.05, easeOutCubic(cycle));
      const { x, y: z } = entry.hit;
      mesh.position.set(x, 0, z);
      mesh.scale.set(radius, 1, radius);
      mesh.material.opacity = RING_OPACITY * entry.beam * bump(cycle) * (1 - cycle);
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
    for (const { ufo, streak } of this.ufos) {
      ufo.dispose();
      streak.removeFromParent();
      streak.material.dispose();
    }
    this.streakGeometry?.dispose();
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

// plus petite distance entre deux segments à l'écran (0 s'ils se croisent)
function segmentDistance(a, b, c, d) {
  const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

function pointSegmentDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

// couleur JS [r, g, b] × intensité → vec3 GLSL
function glslColor(rgb, intensity) {
  return `vec3(${rgb.map((value) => (value * intensity).toFixed(3)).join(", ")})`;
}

// traînée du zap : cône ouvert le long de y (-0.5 = queue, 0.5 = côté OVNI), plus clair côté OVNI
function streakGeometry() {
  const geometry = new THREE.CylinderGeometry(1, STREAK_TAIL, 1, 16, 6, true);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index++) {
    const light = (position.getY(index) + 0.5) ** 1.5;
    colors.set([light, light, light], index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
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
         vec3 glow = ${glslColor(SCAN_LINE_COLOR, SCAN_LINE_INTENSITY)}; // couleur des lignes (voir SCAN_LINE_COLOR)
         float halo = 1.0 - smoothstep(0.0, ${CONTOUR_GLOW_WIDTH}, distanceToLine);
         float pulse = 0.8 + 0.2 * sin(floor(level + 0.5) * 1.3 - redScanTime * 3.0);
         float scanAmount = reveal * redScanStrength * upward;
         front *= redScanStrength * upward;
         outgoingLight = mix(outgoingLight, glow * pulse, line * scanAmount);
         outgoingLight += glow * halo * scanAmount * ${SCAN_HALO.toFixed(3)} * pulse;
         outgoingLight = mix(outgoingLight, ${glslColor(SCAN_FRONT_COLOR, SCAN_FRONT_INTENSITY)}, front * 0.8);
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
