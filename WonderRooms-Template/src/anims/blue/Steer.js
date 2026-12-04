import * as THREE from "three";

const ZERO = new THREE.Vector2();
const PROBES = 12;
const probe = new THREE.Vector2();
const closest = new THREE.Vector2();

export const signedAngle = (from, to) => Math.atan2(from.x * to.y - from.y * to.x, from.dot(to));

export function shoreForce(position, reach, ok, out) {
  for (let k = 0; k < PROBES; k++) {
    const angle = (k / PROBES) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    for (const share of [0.5, 1]) {
      probe.set(position.x + dx * reach * share, position.y + dz * reach * share);
      if (!ok(probe)) {
        out.x -= dx * (1.5 - share);
        out.y -= dz * (1.5 - share);
        break;
      }
    }
  }
  return out;
}

export function obstacleForce(position, heading, obstacles, radius, lookAhead, out) {
  for (const obstacle of obstacles) {
    const rx = obstacle.x - position.x;
    const rz = obstacle.z - position.y;
    const reach = obstacle.radius + radius;
    const distance = Math.hypot(rx, rz);
    if (distance < reach * 1.6) {
      const push = 1 - distance / (reach * 1.6);
      out.x -= (rx / (distance || 1)) * push * 2;
      out.y -= (rz / (distance || 1)) * push * 2;
    }
    const along = rx * heading.x + rz * heading.y;
    if (along <= 0 || along > lookAhead + reach) continue;
    const lateral = heading.x * rz - heading.y * rx;
    if (Math.abs(lateral) > reach * 1.3) continue;
    const weight = (1 - along / (lookAhead + reach)) * 2.5;
    const side = lateral >= 0 ? -1 : 1;
    out.x += -heading.y * side * weight;
    out.y += heading.x * side * weight;
  }
  return out;
}

export function pushOut(position, heading, halfLength, radius, obstacles) {
  let moved = false;
  for (const obstacle of obstacles) {
    const rx = obstacle.x - position.x;
    const rz = obstacle.z - position.y;
    const along = THREE.MathUtils.clamp(rx * heading.x + rz * heading.y, -halfLength, halfLength);
    closest.set(position.x + heading.x * along, position.y + heading.y * along);
    let nx = closest.x - obstacle.x;
    let nz = closest.y - obstacle.z;
    const distance = Math.hypot(nx, nz);
    const reach = obstacle.radius + radius;
    if (distance >= reach) continue;
    if (distance < 1e-6) {
      nx = -heading.y;
      nz = heading.x;
    } else {
      nx /= distance;
      nz /= distance;
    }
    position.x += nx * (reach - distance);
    position.y += nz * (reach - distance);
    moved = true;
  }
  return moved;
}

export function freeHeading(position, heading, step, ok) {
  for (let k = 1; k <= 12; k++) {
    for (const sign of [1, -1]) {
      const candidate = heading.clone().rotateAround(ZERO, sign * k * (Math.PI / 12));
      probe.copy(position).addScaledVector(candidate, step);
      if (ok(probe)) return candidate;
    }
  }
  return null;
}
