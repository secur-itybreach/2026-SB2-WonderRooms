import * as THREE from "three";

export default class DustBurst {
  constructor({ heightAt, maxDust = 160, maxDebris = 140 }) {
    this.heightAt = heightAt;
    this.group = new THREE.Group();
    this.dust = createInstances(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: "#d8c3a1", roughness: 1, flatShading: true }),
      maxDust,
    );
    this.debris = createInstances(
      new THREE.TetrahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }),
      maxDebris,
    );
    this.debris.castShadow = true;
    this.group.add(this.dust, this.debris);
    this.puffs = [];
    this.pieces = [];
    this.matrix = new THREE.Matrix4();
    this.scale = new THREE.Vector3();
    this.spin = new THREE.Quaternion();
    this.color = new THREE.Color();
  }

  // dry = true : débris d'herbe morte (brun-jaune) au lieu de verts
  // amount : 1 = poussière normale, 0.2 = petite poussière (ex. pour une voiture)
  burst(slab, y, dry = false, amount = 1) {
    const { randFloat } = THREE.MathUtils;
    const palette = dry
      ? ["#7a6630", "#a88f4a", "#c4a85c", "#6e4b30", "#8a6a45"]
      : ["#3f7d3a", "#5aa04a", "#7cb84f", "#6e4b30", "#8a6a45"];

    const scale = 0.4 + 0.6 * amount; // plus petite poussière = particules plus petites et moins loin
    for (let i = 0; i < Math.round(this.dust.instanceMatrix.count * amount); i++) {
      const edge = edgePoint(slab);
      const speed = randFloat(0.6, 2.2) * scale;
      this.puffs.push({
        position: new THREE.Vector3(edge.x, Math.max(this.heightAt(edge.x, edge.z) ?? y, y) + 0.02, edge.z),
        velocity: new THREE.Vector3(edge.nx * speed, randFloat(0.2, 1.1) * scale, edge.nz * speed),
        age: 0,
        life: randFloat(1.2, 2.4),
        size: randFloat(0.022, 0.055) * scale,
      });
    }

    for (let i = 0; i < Math.round(this.debris.instanceMatrix.count * amount); i++) {
      const edge = edgePoint(slab);
      const speed = randFloat(0.8, 2.6) * scale;
      this.pieces.push({
        position: new THREE.Vector3(edge.x, Math.max(this.heightAt(edge.x, edge.z) ?? y, y) + 0.03, edge.z),
        velocity: new THREE.Vector3(edge.nx * speed, randFloat(1.2, 3.2) * scale, edge.nz * speed),
        quaternion: new THREE.Quaternion().random(),
        axis: new THREE.Vector3().randomDirection(),
        spin: randFloat(6, 16),
        age: 0,
        life: randFloat(2, 3.2),
        size: randFloat(0.012, 0.026) * scale,
        color: palette[Math.floor(Math.random() * palette.length)],
        landed: false,
      });
    }
    this.puffs.splice(0, Math.max(0, this.puffs.length - this.dust.instanceMatrix.count));
    this.pieces.splice(0, Math.max(0, this.pieces.length - this.debris.instanceMatrix.count));
  }

  update(delta) {
    this.updatePuffs(delta);
    this.updatePieces(delta);
  }

  updatePuffs(delta) {
    const drag = Math.exp(-2.8 * delta);
    let alive = 0;
    for (const puff of this.puffs) {
      puff.age += delta;
      const t = puff.age / puff.life;
      if (t >= 1) continue;
      puff.velocity.multiplyScalar(drag);
      puff.velocity.y -= 0.3 * delta;
      puff.position.addScaledVector(puff.velocity, delta);
      const size = puff.size * (0.5 + 1.8 * Math.sqrt(t)) * (1 - THREE.MathUtils.smoothstep(t, 0.55, 1));
      const ground = this.heightAt(puff.position.x, puff.position.z);
      if (ground !== null) puff.position.y = Math.max(puff.position.y, ground + size * 0.4);
      this.matrix.makeScale(size, size * 0.8, size).setPosition(puff.position);
      this.dust.setMatrixAt(alive, this.matrix);
      this.puffs[alive++] = puff;
    }
    this.puffs.length = alive;
    this.dust.count = alive;
    if (alive > 0) this.dust.instanceMatrix.needsUpdate = true;
  }

  updatePieces(delta) {
    const drag = Math.exp(-0.8 * delta);
    let alive = 0;
    for (const piece of this.pieces) {
      piece.age += delta;
      const t = piece.age / piece.life;
      if (t >= 1) continue;
      if (!piece.landed) {
        piece.velocity.y -= 7 * delta;
        piece.velocity.multiplyScalar(drag);
        piece.position.addScaledVector(piece.velocity, delta);
        piece.quaternion.premultiply(this.spin.setFromAxisAngle(piece.axis, piece.spin * delta));
        const ground = this.heightAt(piece.position.x, piece.position.z);
        if (ground !== null && piece.velocity.y < 0 && piece.position.y < ground) {
          piece.position.y = ground;
          piece.landed = true;
        }
      }
      const size = piece.size * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1));
      this.matrix.compose(piece.position, piece.quaternion, this.scale.setScalar(size));
      this.debris.setMatrixAt(alive, this.matrix);
      this.debris.setColorAt(alive, this.color.set(piece.color));
      this.pieces[alive++] = piece;
    }
    this.pieces.length = alive;
    this.debris.count = alive;
    if (alive > 0) {
      this.debris.instanceMatrix.needsUpdate = true;
      this.debris.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const mesh of [this.dust, this.debris]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}

function createInstances(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  return mesh;
}

function edgePoint(slab) {
  const { halfX, halfZ } = slab;
  let u = Math.random() * 2 * (halfX + halfZ);
  let lx;
  let lz;
  let nx = 0;
  let nz = 0;
  const side = Math.random() < 0.5 ? -1 : 1;
  if (u < 2 * halfX) {
    lx = u - halfX;
    lz = side * halfZ;
    nz = side;
  } else {
    u -= 2 * halfX;
    lx = side * halfX;
    lz = u - halfZ;
    nx = side;
  }
  const angle = THREE.MathUtils.randFloatSpread(1.2);
  const fx = nx * Math.cos(angle) - nz * Math.sin(angle);
  const fz = nx * Math.sin(angle) + nz * Math.cos(angle);
  return {
    x: slab.x + slab.cos * lx + slab.sin * lz,
    z: slab.z - slab.sin * lx + slab.cos * lz,
    nx: slab.cos * fx + slab.sin * fz,
    nz: -slab.sin * fx + slab.cos * fz,
  };
}
