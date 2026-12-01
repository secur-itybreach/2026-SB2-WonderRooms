import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Baleine qui fait des sauts en arc dans la section d'eau de la montagne : elle part sous
// la surface, remonte en suivant un arc (le dos et une partie du corps sortent de l'eau),
// puis replonge, en soufflant un jet d'eau au sommet de l'arc. Elle ne nage que quand
// l'eau recouvre entièrement la section.
// `group` est à ajouter dans `mountain.group` (mêmes coordonnées locales).
export default class Whale {
  constructor({
    file,
    mountain,
    sectionId,
    length = 0.6, // longueur de la baleine, en unités de la scène
    arcDuration = 4, // durée d'un saut, en secondes
    pause = [1.5, 3.5], // attente sous l'eau entre deux sauts (min, max), en secondes
    peak = 0, // hauteur du centre au sommet de l'arc, en longueurs (0 = moitié hors de l'eau)
  }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.length = length;
    this.arcDuration = arcDuration;
    this.pause = pause;

    // Forme de l'arc, en multiples de la longueur : distance parcourue, profondeur de départ
    // et d'arrivée sous la surface, hauteur du centre au-dessus de la surface au sommet.
    this.arcLength = length * 2.6;
    this.depth = length * 0.6;
    this.peak = length * peak;

    this.group = new THREE.Group();
    this.body = new THREE.Group(); // orienté le long de l'arc (sa face +Z = la tête)
    this.body.visible = false;
    this.group.add(this.body);

    this.state = "waiting";
    this.timer = 0.5;
    this.progress = 0; // avancement sur l'arc, de 0 à 1
    this.path = null;
    this.paths = null; // trajets possibles, calculés au premier saut
    this.createSplashes();
    this.createSpray();

    new GLTFLoader().load(file, (gltf) => {
      if (this.disposed) return;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = length / size.z; // dans le fichier, la baleine est allongée sur Z
      model.scale.setScalar(scale);
      model.position.copy(center).multiplyScalar(-scale);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
      });
      // Dans le fichier la tête pointe vers -Z ; lookAt vise avec +Z : demi-tour.
      const pivot = new THREE.Group();
      pivot.rotation.y = Math.PI;
      pivot.add(model);
      this.body.add(pivot);
      this.loaded = true;
    });
  }

  createSplashes() {
    // Anneaux d'écume qui s'élargissent là où la baleine traverse la surface.
    this.splashGeometry = new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2);
    this.splashes = Array.from({ length: 4 }, () => {
      const mesh = new THREE.Mesh(
        this.splashGeometry,
        new THREE.MeshBasicMaterial({ color: "#eef8ff", transparent: true, depthWrite: false }),
      );
      mesh.visible = false;
      mesh.userData.age = 0;
      this.group.add(mesh);
      return mesh;
    });
  }

  createSpray() {
    // Gouttes du souffle : petites sphères instanciées, simulées sur le CPU.
    this.sprayMax = 420;
    this.spray = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: "#f4fbff",
        emissive: "#cfe8ff",
        emissiveIntensity: 0.4,
        roughness: 0.25,
      }),
      this.sprayMax,
    );
    this.spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spray.frustumCulled = false; // les gouttes bougent : pas de boîte englobante fixe
    this.spray.count = 0;
    this.group.add(this.spray);
    this.drops = [];
    this.dropsToEmit = 0;
    this.dropMatrix = new THREE.Matrix4();
    // Évent sur le dessus de la tête, dans le repère du corps (+Z = tête, +Y = dos).
    this.blowhole = new THREE.Vector3(0, this.length * 0.14, this.length * 0.32);
  }

  // `water` : état de l'eau de la section, { active, progress } (progress = 1 quand l'eau
  // recouvre tout), ou `null` tant qu'elle n'est pas prête.
  update(delta, water) {
    this.updateSplashes(delta);
    this.updateSpray(delta);
    if (!this.loaded) return;
    if (!water) return;

    if (this.state === "waiting") {
      this.timer -= delta;
      if (water.active && water.progress >= 1 && this.timer <= 0) this.startArc();
      return;
    }

    // Si l'eau est coupée pendant un saut, la baleine replonge plus vite.
    this.progress += (delta / this.arcDuration) * (water.active ? 1 : 2.5);
    if (this.progress >= 1) {
      this.body.visible = false;
      this.state = "waiting";
      this.timer = THREE.MathUtils.randFloat(...this.pause);
      return;
    }

    for (const crossing of this.path.crossings) {
      if (!crossing.done && this.progress >= crossing.at) {
        crossing.done = true;
        const point = this.pointAt(crossing.at);
        point.x += this.path.direction.x * crossing.shift;
        point.z += this.path.direction.y * crossing.shift;
        this.splash(point);
      }
    }
    this.place(this.progress);
    // Souffle autour du sommet de l'arc, quand le dos est hors de l'eau.
    if (water.active && this.progress > 0.42 && this.progress < 0.62) this.emitSpray(delta);
  }

  emitSpray(delta) {
    const size = this.length;
    this.dropsToEmit += delta * 380; // gouttes par seconde
    this.body.updateMatrix();
    const origin = this.blowhole.clone().applyMatrix4(this.body.matrix);
    while (this.dropsToEmit >= 1 && this.drops.length < this.sprayMax) {
      this.dropsToEmit -= 1;
      // Cône étroit vers le haut (~13°), plus serré au centre : une colonne qui s'évase.
      const around = Math.random() * Math.PI * 2;
      const tilt = Math.random() ** 1.5 * 0.22;
      const speed = THREE.MathUtils.randFloat(3.0, 4.3) * size;
      const velocity = new THREE.Vector3(
        Math.sin(tilt) * Math.cos(around),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(around),
      ).multiplyScalar(speed);
      const jitter = new THREE.Vector3().randomDirection().multiplyScalar(size * 0.02);
      this.drops.push({
        position: origin.clone().add(jitter),
        velocity,
        age: 0,
        life: THREE.MathUtils.randFloat(1.0, 1.6),
        size: THREE.MathUtils.randFloat(0.018, 0.034) * size,
      });
    }
    if (this.drops.length >= this.sprayMax) this.dropsToEmit = 0;
  }

  updateSpray(delta) {
    const gravity = 5 * this.length;
    const drag = Math.exp(-1.3 * delta); // freinage de l'air
    let alive = 0;
    for (const drop of this.drops) {
      drop.age += delta;
      drop.velocity.y -= gravity * delta;
      drop.velocity.multiplyScalar(drag);
      drop.position.addScaledVector(drop.velocity, delta);
      const t = drop.age / drop.life;
      // Une goutte disparaît à la fin de sa vie ou quand elle retombe dans l'eau.
      const surface = this.mountain.heightAt(drop.position.x, drop.position.z);
      if (t >= 1 || (drop.velocity.y < 0 && drop.position.y < surface)) continue;

      // Fines gouttes au départ qui s'étalent en brume en montant, puis s'évaporent.
      const fade = t < 0.1 ? t / 0.1 : 1 - ((t - 0.1) / 0.9) ** 2;
      const scale = drop.size * (0.6 + 1.4 * t) * fade;
      this.dropMatrix.makeScale(scale, scale, scale).setPosition(drop.position);
      this.spray.setMatrixAt(alive, this.dropMatrix);
      this.drops[alive++] = drop;
    }
    this.drops.length = alive;
    this.spray.count = alive;
    if (alive > 0) this.spray.instanceMatrix.needsUpdate = true;
  }

  startArc() {
    this.paths ??= this.findPaths();
    if (this.paths.length === 0) {
      this.timer = 2;
      return;
    }
    const { center, direction } = this.paths[Math.floor(Math.random() * this.paths.length)];
    const sign = Math.random() < 0.5 ? 1 : -1; // dans un sens ou dans l'autre
    // Éclaboussures quand la tête perce la surface (montée) et quand la queue disparaît
    // (descente) : moments où le centre est à ~0,2 longueur sous la surface.
    const ratio = (this.depth - this.length * 0.2) / (this.depth + this.peak);
    const enter = Math.asin(THREE.MathUtils.clamp(ratio, -1, 1)) / Math.PI;
    const tip = this.length * 0.4; // décalage du centre vers la tête / la queue
    this.path = {
      center,
      direction: direction.clone().multiplyScalar(sign),
      crossings: [
        { at: enter, shift: tip },
        { at: 1 - enter, shift: -tip },
      ],
    };
    this.progress = 0;
    this.state = "arc";
    this.body.visible = true;
    this.place(0);
  }

  // Position sur l'arc : suit la surface du terrain, plus un arc sous/au-dessus de l'eau.
  pointAt(t) {
    const { center, direction } = this.path;
    const along = (t - 0.5) * this.arcLength;
    const x = center.x + direction.x * along;
    const z = center.y + direction.y * along;
    const offset = -this.depth + (this.depth + this.peak) * Math.sin(Math.PI * t);
    return new THREE.Vector3(x, this.mountain.heightAt(x, z) + offset, z);
  }

  place(t) {
    const position = this.pointAt(t);
    const ahead = this.pointAt(Math.min(t + 0.01, 1));
    const behind = this.pointAt(Math.max(t - 0.01, 0));
    this.body.position.copy(position);
    // Le nez suit la tangente de l'arc (monte, puis redescend).
    const target = position.clone().add(ahead.sub(behind));
    this.body.lookAt(this.group.localToWorld(target));
    this.body.rotateZ(Math.sin(t * Math.PI * 2) * 0.1); // léger roulis
  }

  // Cherche dans la section les endroits les plus plats où l'arc tient entièrement,
  // avec la direction (parmi 8) où le terrain varie le moins le long du trajet.
  findPaths() {
    const bounds = this.mountain.getSectionBounds(this.sectionId);
    if (!bounds) return [];
    const half = this.arcLength / 2;
    // Marge minimale (demi-longueur) ; la place pour l'arc est vérifiée par direction.
    const margin = this.length * 0.5;
    const step = this.length * 0.25;
    const candidates = [];

    for (let x = bounds.xMin + margin; x <= bounds.xMax - margin; x += step) {
      for (let z = bounds.zMin + margin; z <= bounds.zMax - margin; z += step) {
        let best = null;
        for (let k = 0; k < 8; k++) {
          const angle = (k / 8) * Math.PI;
          const direction = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
          // Le trajet doit rester dans la section sur toute sa longueur.
          const endX = Math.abs(direction.x) * half + this.length * 0.5;
          const endZ = Math.abs(direction.y) * half + this.length * 0.5;
          if (x - endX < bounds.xMin || x + endX > bounds.xMax) continue;
          if (z - endZ < bounds.zMin || z + endZ > bounds.zMax) continue;
          let min = Infinity;
          let max = -Infinity;
          for (let i = 0; i <= 8; i++) {
            const along = (i / 8 - 0.5) * this.arcLength;
            const h = this.mountain.heightAt(x + direction.x * along, z + direction.y * along);
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
          if (!best || max - min < best.variation) {
            best = { center: new THREE.Vector2(x, z), direction, variation: max - min };
          }
        }
        if (best) candidates.push(best);
      }
    }

    // Les plus plats d'abord ; au moins 8 endroits pour que la baleine change de place.
    candidates.sort((a, b) => a.variation - b.variation);
    const flat = candidates.filter((c) => c.variation < this.length * 0.2);
    return candidates.slice(0, THREE.MathUtils.clamp(flat.length, 8, 20));
  }

  splash(point) {
    const mesh =
      this.splashes.find((m) => !m.visible) ??
      this.splashes.reduce((a, b) => (a.userData.age > b.userData.age ? a : b));
    const { x, z } = point;
    // Anneau posé sur la surface et incliné selon la pente du terrain.
    const e = 0.05;
    const normal = new THREE.Vector3(
      this.mountain.heightAt(x - e, z) - this.mountain.heightAt(x + e, z),
      2 * e,
      this.mountain.heightAt(x, z - e) - this.mountain.heightAt(x, z + e),
    ).normalize();
    mesh.position.set(x, this.mountain.heightAt(x, z) + 0.01, z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    mesh.userData.age = 0;
    mesh.visible = true;
  }

  updateSplashes(delta) {
    const lifetime = 1.3;
    for (const mesh of this.splashes) {
      if (!mesh.visible) continue;
      mesh.userData.age += delta;
      const t = mesh.userData.age / lifetime;
      if (t >= 1) {
        mesh.visible = false;
        continue;
      }
      mesh.scale.setScalar(this.length * (0.3 + 0.9 * t));
      mesh.material.opacity = 0.75 * (1 - t) ** 2;
    }
  }

  dispose() {
    this.disposed = true;
    this.spray.dispose(); // libère les matrices d'instances
    const resources = new Set();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      resources.add(child.geometry);
      [child.material].flat().forEach((material) => resources.add(material));
    });
    for (const resource of resources) resource.dispose();
    this.group.removeFromParent();
  }
}
