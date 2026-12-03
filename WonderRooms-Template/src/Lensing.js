import * as THREE from "three";

export const MAX_LENSES = 4;

export const lenses = new Set();

export function createLens() {
  const lens = {
    position: new THREE.Vector3(),
    radius: 0,
    strength: 1,
    reach: 4,
    swirl: 0,
  };
  lenses.add(lens);
  return lens;
}

export function removeLens(lens) {
  lenses.delete(lens);
}
