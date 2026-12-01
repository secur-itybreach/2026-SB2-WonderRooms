import * as THREE from "three";
import WaterEffect from "./WaterEffect.js";
import Whale from "./Whale.js";

// Animation du bouton bleu : un tsunami arrive de l'extérieur et recouvre la section d'eau
// animée, puis une baleine y saute en soufflant. Quand l'effet s'arrête, l'eau se retire
// par où elle est venue. Tout ce qui est propre au bleu est dans ce dossier.
// Même forme que AnimColor (voir src/anims/AnimColor.js).
export default class AnimBlue {
  constructor({ mountain, sectionId, theme }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.waterEffects = [];
    this.disposed = false;

    this.whale = new Whale({ file: "whale.glb", mountain, sectionId });
    mountain.group.add(this.whale.group);

    // Les matériaux de la section n'existent qu'une fois la montagne chargée et découpée.
    mountain.ready.then(() => {
      if (this.disposed) return;
      const options = { ...this.waveSetup(), background: theme.background };
      this.waterEffects = mountain
        .getSectionMaterials(sectionId)
        .map((material) => new WaterEffect(material, options));
      this.setActive(this.active);
    });
  }

  setActive(active) {
    this.active = active;
    for (const effect of this.waterEffects) effect.active = active;
  }

  update(delta) {
    for (const effect of this.waterEffects) effect.update(delta);
    // La baleine ne saute que quand le tsunami a fini de recouvrir la section.
    const water = this.waterEffects.length
      ? {
          active: this.active,
          progress: Math.min(...this.waterEffects.map((effect) => effect.progress)),
        }
      : null;
    this.whale.update(delta, water);
  }

  // Le tsunami arrive par le côté extérieur de la section et avance vers le centre du
  // terrain. Renvoie les limites de la section (en coordonnées monde) et ce sens.
  waveSetup() {
    const local = this.mountain.getSectionBounds(this.sectionId);
    const terrain = this.mountain.getTerrainBounds();
    const origin = this.mountain.group.getWorldPosition(new THREE.Vector3());
    const center = new THREE.Vector2((local.xMin + local.xMax) / 2, (local.zMin + local.zMax) / 2);
    const terrainCenter = new THREE.Vector2(
      (terrain.xMin + terrain.xMax) / 2,
      (terrain.zMin + terrain.zMax) / 2,
    );
    const direction = terrainCenter.sub(center);
    if (direction.lengthSq() < 1e-6) direction.set(-1, 0);
    return {
      direction: direction.normalize(),
      bounds: {
        xMin: local.xMin + origin.x,
        xMax: local.xMax + origin.x,
        zMin: local.zMin + origin.z,
        zMax: local.zMax + origin.z,
      },
    };
  }

  dispose() {
    this.disposed = true;
    this.whale.dispose();
    // Les matériaux d'eau appartiennent à la montagne, qui les libère elle-même.
  }
}
