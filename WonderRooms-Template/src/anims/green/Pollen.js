import * as THREE from "three";

const COLORS = [0xfff3b0, 0xffffff, 0xffd84d, 0xd8ffb0];

export default class Pollen {
  constructor({ heightAt, bounds, count = 70, margin = 0.15 }) {
    this.heightAt = heightAt;
    this.time = 0;
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      count,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const color = new THREE.Color();
    const { randFloat } = THREE.MathUtils;
    this.motes = Array.from({ length: count }, (_, index) => {
      this.mesh.setColorAt(index, color.set(COLORS[index % COLORS.length]));
      return {
        x: randFloat(bounds.xMin + margin, bounds.xMax - margin),
        z: randFloat(bounds.zMin + margin, bounds.zMax - margin),
        start: randFloat(0.35, 0.85),
        float: randFloat(0.06, 0.22),
        drift: randFloat(0.04, 0.1),
        speed: randFloat(0.4, 0.9),
        phase: randFloat(0, Math.PI * 2),
        size: randFloat(0.013, 0.022),
      };
    });
    this.mesh.instanceColor.needsUpdate = true;
    this.matrix = new THREE.Matrix4();
  }

  update(delta, growth) {
    this.time += delta;
    this.mesh.visible = growth > 0.35;
    if (!this.mesh.visible) return;
    const { time } = this;
    this.motes.forEach((mote, index) => {
      const appear = THREE.MathUtils.smoothstep(growth, mote.start, mote.start + 0.15);
      const angle = time * mote.speed + mote.phase;
      const x = mote.x + Math.cos(angle) * mote.drift;
      const z = mote.z + Math.sin(angle * 0.8) * mote.drift;
      const y = this.heightAt(x, z) + mote.float + 0.04 * Math.sin(angle * 1.7);
      const twinkle = 0.7 + 0.3 * Math.sin(time * 3.1 + mote.phase * 2);
      const scale = mote.size * appear * twinkle;
      this.mesh.setMatrixAt(index, this.matrix.makeScale(scale, scale, scale).setPosition(x, y, z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
