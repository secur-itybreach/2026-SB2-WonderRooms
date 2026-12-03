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

// --- DANSE : chaque OVNI se déplace, puis scanne, et ainsi de suite ---
// avec MOVE_TIME = SCAN_TIME, l'un scanne pendant que l'autre bouge (chacun son tour)
const MOVE_TIME = 2.5; // secondes pour changer de zone
const SCAN_TIME = 2.5; // secondes de scan à un endroit
// l'OVNI suit son trajet avec de l'inertie (comme accroché à un ressort souple)
const FOLLOW_FREQUENCY = 0.9; // plus haut = suit plus vite / plus bas = plus mou, plus flottant
const FOLLOW_DAMPING = 0.7; // 1 = s'arrête net sur la cible, plus bas = dépasse un peu et revient
const PATH_LIFT = 0.45; // marge au-dessus du relief pendant le trajet (en taille d'OVNI)
const DRIFT = 0.06; // l'OVNI dérive un peu pendant le scan (en unités du projet)
const SWAY = 0.25; // l'OVNI tourne un peu sur lui-même en flottant
const MIN_GAP = 1.8; // écart minimum entre les deux OVNIs à l'écran (en largeur d'OVNI)
const SEPARATION = 120; // force qui les écarte quand ils se chevauchent
const UFO_WIDTH = 0.6; // largeur du modèle (même valeur que MODEL_DIAMETER dans Ufo.js)
const EDGE_MARGIN = 0.3; // distance minimum entre le centre de l'OVNI et le bord de la zone rouge (en taille d'OVNI)
const TARGET_INSET = 0.18; // marge au bord de la section (part de sa taille) pour choisir les points
const TARGET_CANDIDATES = 32; // nombre de points essayés pour trouver un endroit encore libre
const RECENT_COUNT = 6; // nombre de derniers endroits scannés à éviter
const ARC = 0.3; // courbe du trajet (part de la distance) : les deux OVNIs tournent en sens inverse
// hauteur pendant le scan, au-dessus du sol (en taille d'OVNI) : tirée au hasard entre les deux
const SCAN_HEIGHT_MIN = 0.35; // tout près du sol → petite tache
const SCAN_HEIGHT_MAX = 0.95; // plus haut → grande tache
const GROUND_SAMPLE_RADIUS = 0.3; // regarde le sol autour du point pour ne pas rentrer dans une pente
const ALTITUDE_STEP = 0.3; // le 2e OVNI vole un peu plus haut pour ne pas cogner le 1er
const CLEARANCE = 0.8;
const DESCENT_RATIO = 1.1;
const BOB_HEIGHT = 0.08;
const BOB_SPEED = 2.5;
const LIGHT_SPEED = 9;
const BANK = 0.11;
const BANK_LIMIT = 0.4;
const BANK_RESPONSE = 3;

// --- OVNI / RAYON ---
const UFO_SIZE_RATIO = 0.35;
const BEAM_EMISSIVE_INTENSITY = 0.7;
const BEAM_RADIUS = 0.35;
const EMITTER_OFFSET = 0.08;
const MIN_BEAM_LENGTH = 0.001;
const HEIGHT_SAMPLE_STEP = 0.02;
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

const { clamp, damp, lerp, randFloat } = THREE.MathUtils;
const CYCLE = MOVE_TIME + SCAN_TIME;
const offset = new THREE.Vector3();
const screenA = new THREE.Vector3();
const screenB = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const cameraUp = new THREE.Vector3();
const pushVector = new THREE.Vector3();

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
    this.recent = [];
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
      this.altitude = sectionPeak(mountain, bounds) + CLEARANCE;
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
        const ufo = new Ufo({ beamColor: 0xcf0000 });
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
          from: new THREE.Vector2(),
          to: new THREE.Vector2(),
          fromHeight: 0,
          toHeight: 0,
          pathLift: 0,
          target: new THREE.Vector3(),
          body: new THREE.Vector3(),
          velocity: new THREE.Vector3(),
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
      this.resetDance();
    });
  }

  setActive(active) {
    this.active = active;
  }

  // nouveau départ : on efface les cercles et on choisit les premiers points
  resetDance() {
    this.danceTime = 0;
    this.spots.length = 0;
    this.recent.length = 0;
    for (const entry of this.ufos) {
      entry.step = 0;
      entry.spot = null;
      entry.placed = false;
    }
    // le 1er OVNI scanne tout de suite là où il arrive,
    // le 2e arrive ailleurs puis file jusqu'à son premier point pendant ce temps
    const [first, second] = this.ufos;
    this.retarget(first);
    first.from.copy(first.to);
    first.fromHeight = first.toHeight;
    if (second) {
      this.retarget(second);
      second.from.copy(second.to);
      second.fromHeight = second.toHeight;
      this.retarget(second);
    }
    this.ufos.forEach((entry, index) => {
      entry.pathLift = this.pathLift(entry, index);
    });
  }

  // de combien l'arc doit monter pour passer au-dessus du relief entre les deux points
  pathLift(entry, index) {
    const side = index % 2 === 0 ? 1 : -1;
    const margin = (PATH_LIFT + index * ALTITUDE_STEP) * this.ufoScale;
    const dx = entry.to.x - entry.from.x;
    const dz = entry.to.y - entry.from.y;
    let lift = margin * 0.5; // toujours un petit arc, même entre deux points bas
    for (let sample = 1; sample < 12; sample++) {
      const move = sample / 12;
      const travel = easeInOutSine(move);
      const curve = Math.sin(Math.PI * travel) * ARC * side;
      const ground = this.mountain.heightAt(
        entry.from.x + dx * travel - dz * curve,
        entry.from.y + dz * travel + dx * curve,
      );
      const base = lerp(entry.fromHeight, entry.toHeight, travel);
      lift = Math.max(
        lift,
        (ground + margin - base) / Math.sin(Math.PI * move) ** 0.7,
      );
    }
    return lift;
  }

  // hauteur de scan au hasard, au-dessus du sol le plus haut autour du point
  scanHeight(point) {
    let ground = this.mountain.heightAt(point.x, point.y);
    for (let index = 0; index < 8; index++) {
      const angle = (index / 8) * Math.PI * 2;
      ground = Math.max(
        ground,
        this.mountain.heightAt(
          point.x + Math.cos(angle) * GROUND_SAMPLE_RADIUS,
          point.y + Math.sin(angle) * GROUND_SAMPLE_RADIUS,
        ),
      );
    }
    return ground + randFloat(SCAN_HEIGHT_MIN, SCAN_HEIGHT_MAX) * this.ufoScale;
  }

  // choisit un point loin des autres OVNIs et des derniers endroits scannés
  // garde l'OVNI au-dessus de la zone rouge (freine contre le bord au lieu de sortir)
  keepInside(body, velocity) {
    const { xMin, xMax, zMin, zMax } = this.bounds;
    const margin = EDGE_MARGIN * this.ufoScale;
    const x = clamp(body.x, xMin + margin, xMax - margin);
    const z = clamp(body.z, zMin + margin, zMax - margin);
    if (x !== body.x) velocity.x = 0;
    if (z !== body.z) velocity.z = 0;
    body.x = x;
    body.z = z;
  }

  // écart minimum entre les deux OVNIs à l'écran (unités du projet, vue de la caméra)
  screenGap() {
    return MIN_GAP * UFO_WIDTH * this.ufoScale;
  }

  // position vue par la caméra (x = gauche/droite, y = haut/bas à l'écran)
  toScreen(x, y, z, out) {
    out.set(x + this.origin.x, y + this.origin.y, z + this.origin.z);
    if (this.camera) out.applyMatrix4(this.camera.matrixWorldInverse);
    else out.set(out.x, out.z, 0);
    return out;
  }

  screenDistance(ax, ay, az, bx, by, bz) {
    this.toScreen(ax, ay, az, screenA);
    this.toScreen(bx, by, bz, screenB);
    return Math.hypot(screenA.x - screenB.x, screenA.y - screenB.y);
  }

  // poussée (dans l'espace 3D) qui écarte "body" de "other" à l'écran, ou null s'ils ne se touchent pas
  screenPush(body, other) {
    const gap = this.screenGap();
    this.toScreen(body.x, body.y, body.z, screenA);
    this.toScreen(other.x, other.y, other.z, screenB);
    let sx = screenA.x - screenB.x;
    let sy = screenA.y - screenB.y;
    const distance = Math.hypot(sx, sy);
    if (distance >= gap) return null;
    if (distance < 1e-4) {
      sx = 1;
      sy = 0;
    } else {
      sx /= distance;
      sy /= distance;
    }
    // reconvertit la direction écran en direction 3D (axes droite / haut de la caméra)
    const strength = 1 - distance / gap;
    if (this.camera) {
      cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
      cameraUp.setFromMatrixColumn(this.camera.matrixWorld, 1);
    } else {
      cameraRight.set(1, 0, 0);
      cameraUp.set(0, 0, 1);
    }
    return pushVector
      .copy(cameraRight)
      .multiplyScalar(sx)
      .addScaledVector(cameraUp, sy)
      .multiplyScalar(strength);
  }

  // choisit le prochain point de scan et sa hauteur
  retarget(entry) {
    const next = this.pickTarget(entry);
    entry.to.copy(next.point);
    entry.toHeight = next.height;
  }

  pickTarget(entry) {
    const avoid = [entry.to, ...this.recent];
    for (const other of this.ufos) {
      if (other !== entry) avoid.push(other.to, other.from);
    }
    const { xMin, xMax, zMin, zMax } = this.area;
    let best = null;
    let bestScore = -Infinity;
    for (let tries = 0; tries < TARGET_CANDIDATES; tries++) {
      const x = randFloat(xMin, xMax);
      const z = randFloat(zMin, zMax);
      let nearest = Infinity;
      for (const point of avoid) {
        nearest = Math.min(nearest, Math.hypot(point.x - x, point.y - z));
      }
      // évite les endroits où il serait devant / derrière l'autre OVNI vu par la caméra
      const height = this.scanHeight(new THREE.Vector2(x, z));
      // ... ni en passant devant / derrière lui pendant le trajet
      let hidden = false;
      for (const other of this.ufos) {
        if (other === entry) continue;
        for (let sample = 0; sample <= 8 && !hidden; sample++) {
          const travel = sample / 8;
          const px = lerp(entry.to.x, x, travel);
          const pz = lerp(entry.to.y, z, travel);
          const py = lerp(entry.toHeight, height, travel);
          hidden =
            this.screenDistance(
              px,
              py,
              pz,
              other.to.x,
              other.toHeight,
              other.to.y,
            ) <
            this.screenGap() * (sample === 8 ? 1.4 : 1.1);
        }
      }
      const score = nearest * randFloat(0.75, 1) * (hidden ? 0.01 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = { point: new THREE.Vector2(x, z), height }; // (pas "vector.height" : c'est un alias de y dans Three.js)
      }
    }
    return best;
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
    this.recent.push(new THREE.Vector2(x, z));
    if (this.recent.length > RECENT_COUNT) this.recent.shift();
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
      const side = index % 2 === 0 ? 1 : -1;

      // --- où en est cet OVNI dans sa danse ---
      const clock = this.danceTime - index * (CYCLE / 2);
      const step = Math.max(Math.floor(clock / CYCLE), 0);
      while (entry.step < step) {
        entry.step++;
        entry.from.copy(entry.to);
        entry.fromHeight = entry.toHeight;
        this.retarget(entry);
        entry.pathLift = this.pathLift(entry, index);
        if (entry.spot) entry.spot.owned = false; // le cercle finit de s'effacer tout seul
        entry.spot = null;
      }
      const local = clock - step * CYCLE;
      const move = clock < 0 ? 0 : clamp(local / MOVE_TIME, 0, 1);
      const scanT = clock < 0 ? 0 : segment(local, MOVE_TIME, CYCLE);
      const scanning = clock >= 0 && local >= MOVE_TIME;

      // trajet visé : un arc doux d'un point à l'autre, qui monte juste assez pour passer le relief
      const travel = easeInOutSine(move);
      const dx = entry.to.x - entry.from.x;
      const dz = entry.to.y - entry.from.y;
      const curve = Math.sin(Math.PI * travel) * ARC * side;
      const drift = this.time * 0.6 + phase * 2;
      const target = entry.target.set(
        entry.from.x + dx * travel - dz * curve + Math.sin(drift) * DRIFT,
        lerp(entry.fromHeight, entry.toHeight, travel) +
          Math.sin(Math.PI * move) ** 0.7 * entry.pathLift,
        entry.from.y + dz * travel + dx * curve + Math.cos(drift * 1.3) * DRIFT,
      );

      // l'OVNI suit ce trajet avec de l'inertie
      const { body, velocity } = entry;
      if (!entry.placed) {
        body.copy(target);
        velocity.set(0, 0, 0);
      } else {
        const omega = Math.PI * 2 * FOLLOW_FREQUENCY;
        const dt = Math.min(delta, 1 / 30);
        velocity.addScaledVector(
          offset.subVectors(body, target),
          -omega * omega * dt,
        );
        velocity.multiplyScalar(
          Math.max(1 - 2 * FOLLOW_DAMPING * omega * dt, 0),
        );
        // s'écarte de l'autre OVNI s'ils se chevauchent à l'écran (celui qui scanne bouge peu)
        const other = this.ufos[(index + 1) % this.ufos.length];
        if (other !== entry && other.placed) {
          const push = this.screenPush(body, other.body);
          if (push)
            velocity.addScaledVector(
              push,
              SEPARATION * dt * (scanning ? 0.15 : 1),
            );
        }
        body.addScaledVector(velocity, dt);
        this.keepInside(body, velocity);
      }
      let x = body.x;
      let z = body.z;
      // jamais dans la montagne
      const height = Math.max(
        body.y,
        this.mountain.heightAt(x, z) + SCAN_HEIGHT_MIN * 0.8 * this.ufoScale,
      );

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
      const hover =
        Math.sin(this.time * BOB_SPEED + phase) *
        BOB_HEIGHT *
        this.ufoScale *
        descent;
      const y = height + (1 - descent) * this.ufoScale * DESCENT_RATIO + hover;

      const group = ufo.group;
      group.visible = progress > 0 && arrival > 0;
      group.position.set(x, y, z);
      group.scale.setScalar(
        this.ufoScale *
          Math.max(easeOutBack(segment(arrival, 0, 0.3), 2.2), 0.001),
      );
      if (entry.placed && delta > 0) {
        const vx = (x - previous.x) / delta;
        const vz = (z - previous.z) / delta;
        bank.x = damp(
          bank.x,
          clamp(vz * BANK, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
        bank.y = damp(
          bank.y,
          clamp(-vx * BANK, -BANK_LIMIT, BANK_LIMIT),
          BANK_RESPONSE,
          delta,
        );
      }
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

function sectionPeak(mountain, { xMin, xMax, zMin, zMax }) {
  const columns = Math.ceil((xMax - xMin) / HEIGHT_SAMPLE_STEP);
  const rows = Math.ceil((zMax - zMin) / HEIGHT_SAMPLE_STEP);
  let peak = -Infinity;
  for (let row = 0; row <= rows; row++) {
    const z = lerp(zMin, zMax, row / rows);
    for (let column = 0; column <= columns; column++) {
      const x = lerp(xMin, xMax, column / columns);
      peak = Math.max(peak, mountain.heightAt(x, z));
    }
  }
  return peak;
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
