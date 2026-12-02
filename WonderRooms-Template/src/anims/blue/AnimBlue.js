import * as THREE from "three";
import WaterEffect from "./WaterEffect.js";
import Whale from "./Whale.js";

export default class AnimBlue {
  constructor({ mountain, sectionId, theme }) {
    this.mountain = mountain;
    this.sectionId = sectionId;
    this.active = false;
    this.waterEffects = [];
    this.disposed = false;

    this.whale = new Whale({ file: "whale.glb", mountain, sectionId });
    mountain.group.add(this.whale.group);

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
    const water = this.waterEffects.length
      ? {
          active: this.active,
          progress: Math.min(...this.waterEffects.map((effect) => effect.progress)),
        }
      : null;
    this.whale.update(delta, water);
  }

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
  }
}
