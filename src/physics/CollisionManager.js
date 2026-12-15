/**
 * ASPHALT ROYAL — Car-to-car contacts, barrier corridor, pickups, recovery.
 * Ground, ramps, bridges and landings are handled by the suspension raycasts against Rapier colliders
 * (VehicleController); this module handles the lateral world: barriers (exact corridor of the built
 * barriers), car-vs-car impulses with mass ratio and spin, nitro pickups, and off-track recovery.
 */

import * as THREE from 'three';

const CONTACT_SKIN = 0.035;
const RESTITUTION = 0.22;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function axesFor(v) {
  const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
  return [{ x: sy, z: cy }, { x: cy, z: -sy }];
}

function projectedRadius(v, axis, axes) {
  const halfL = (v.dims?.length || 4.7) * 0.5;
  const halfW = (v.dims?.width || 2.0) * 0.5;
  return halfL * Math.abs(axes[0].x * axis.x + axes[0].z * axis.z)
    + halfW * Math.abs(axes[1].x * axis.x + axes[1].z * axis.z);
}

function supportPoint(v, direction, axes) {
  const halfL = (v.dims?.length || 4.7) * 0.5;
  const halfW = (v.dims?.width || 2.0) * 0.5;
  const along = (direction.x * axes[0].x + direction.z * axes[0].z) >= 0 ? halfL : -halfL;
  const across = (direction.x * axes[1].x + direction.z * axes[1].z) >= 0 ? halfW : -halfW;
  return {
    x: v.position.x + axes[0].x * along + axes[1].x * across,
    z: v.position.z + axes[0].z * along + axes[1].z * across
  };
}

function yawInertia(v) {
  const m = v.stats.mass;
  const l = v.dims?.length || 4.7;
  const w = v.dims?.width || 2.0;
  return Math.max(1, m * (l * l + w * w) / 12);
}

function crossY(rx, rz, ix, iz) { return rz * ix - rx * iz; }

export class CollisionManager {
  constructor() {
    this._pts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  }

  resolveVehicleCollisions(vehicles, onCollisionCallback = null) {
    for (let i = 0; i < vehicles.length; i++) {
      const a = vehicles[i];
      if (a.eliminated) continue;
      for (let j = i + 1; j < vehicles.length; j++) {
        const b = vehicles[j];
        if (b.eliminated || Math.abs(b.position.y - a.position.y) > 2.2) continue;

        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const broad = ((a.dims?.length || 4.7) + (b.dims?.length || 4.7)) * 0.5 + 0.5;
        if (dx * dx + dz * dz > broad * broad) continue;

        // 2D oriented-box SAT: test both local axes from both vehicles.
        const axesA = axesFor(a), axesB = axesFor(b);
        let minOverlap = Infinity, nx = 0, nz = 0, separated = false;
        for (const axis of [...axesA, ...axesB]) {
          const distance = Math.abs(dx * axis.x + dz * axis.z);
          const overlap = projectedRadius(a, axis, axesA) + projectedRadius(b, axis, axesB) - distance;
          if (overlap <= CONTACT_SKIN) { separated = true; break; }
          if (overlap < minOverlap) {
            minOverlap = overlap;
            const sign = dx * axis.x + dz * axis.z >= 0 ? 1 : -1;
            nx = axis.x * sign;
            nz = axis.z * sign;
          }
        }
        if (separated || !Number.isFinite(minOverlap)) continue;

        const ma = a.stats.mass, mb = b.stats.mass;
        const invA = 1 / ma, invB = 1 / mb;
        const totalInv = invA + invB;
        const correction = Math.max(0, minOverlap - CONTACT_SKIN) * 0.72;
        a.position.x -= nx * correction * (invA / totalInv);
        a.position.z -= nz * correction * (invA / totalInv);
        b.position.x += nx * correction * (invB / totalInv);
        b.position.z += nz * correction * (invB / totalInv);

        const pa = supportPoint(a, { x: nx, z: nz }, axesA);
        const pb = supportPoint(b, { x: -nx, z: -nz }, axesB);
        const cx = (pa.x + pb.x) * 0.5;
        const cz = (pa.z + pb.z) * 0.5;
        const rax = cx - a.position.x, raz = cz - a.position.z;
        const rbx = cx - b.position.x, rbz = cz - b.position.z;
        const vaX = a.velocity.x + (a.yawRate || 0) * raz;
        const vaZ = a.velocity.z - (a.yawRate || 0) * rax;
        const vbX = b.velocity.x + (b.yawRate || 0) * rbz;
        const vbZ = b.velocity.z - (b.yawRate || 0) * rbx;
        const rvX = vbX - vaX, rvZ = vbZ - vaZ;
        const normalSpeed = rvX * nx + rvZ * nz;

        let normalImpulse = 0;
        if (normalSpeed < 0) {
          const e = Math.abs(normalSpeed) > 8 ? RESTITUTION : 0.08;
          const raN = crossY(rax, raz, nx, nz);
          const rbN = crossY(rbx, rbz, nx, nz);
          const denom = totalInv + (raN * raN) / yawInertia(a) + (rbN * rbN) / yawInertia(b);
          normalImpulse = -(1 + e) * normalSpeed / denom;
          const ix = nx * normalImpulse, iz = nz * normalImpulse;
          a.velocity.x -= ix * invA; a.velocity.z -= iz * invA;
          b.velocity.x += ix * invB; b.velocity.z += iz * invB;
          a.yawRate = (a.yawRate || 0) - crossY(rax, raz, ix, iz) / yawInertia(a);
          b.yawRate = (b.yawRate || 0) + crossY(rbx, rbz, ix, iz) / yawInertia(b);

          // Coulomb-limited tangential impulse adds believable side-swipe friction.
          const tx = -nz, tz = nx;
          const tangentSpeed = rvX * tx + rvZ * tz;
          const jtMax = normalImpulse * 0.42;
          const jt = clamp(-tangentSpeed / totalInv, -jtMax, jtMax);
          a.velocity.x -= tx * jt * invA; a.velocity.z -= tz * jt * invA;
          b.velocity.x += tx * jt * invB; b.velocity.z += tz * jt * invB;
        }

        const intensity = Math.min(1, Math.abs(normalSpeed) / 22 + minOverlap * 0.08);
        if (onCollisionCallback && Math.abs(normalSpeed) > 1.5) {
          onCollisionCallback({ a, b, intensity, point: new THREE.Vector3(cx, Math.max(a.position.y, b.position.y) + 0.65, cz) });
        }
      }
    }
  }

  resolveTrackInteractions(vehicle, track, dt, callbacks = {}) {
    if (!track || vehicle.eliminated) return;

    const proj = track.projectPoint(vehicle.position, vehicle);
    vehicle.trackProgress = proj.t;
    vehicle.trackLateralOffset = proj.lateralOffset;

    // Recovery: fell off the world, or stuck upside down
    const upsideDown = Math.abs(vehicle.roll || 0) > 1.6 && !vehicle.isAirborne;
    if (vehicle.position.y < proj.point.y - 25 || upsideDown || proj.distance > (track.recoverDistance || 80)) {
      this._respawn(vehicle, track, proj);
      if (callbacks.onRespawn) callbacks.onRespawn({ vehicle });
      return;
    }

    // Barriers: corridor exactly matching the built barrier faces (minus half the car width)
    const wallHalf = (track.wallHalfWidth || track.roadWidth * 0.5) - (vehicle.dims?.halfWidth || 1.0) - 0.05;
    const nearSurface = vehicle.position.y < proj.point.y + 2.5;
    if (nearSurface && Math.abs(proj.lateralOffset) > wallHalf) {
      const sign = Math.sign(proj.lateralOffset);
      const push = Math.abs(proj.lateralOffset) - wallHalf;
      vehicle.position.x -= proj.right.x * sign * push;
      vehicle.position.z -= proj.right.z * sign * push;
      const outward = (vehicle.velocity.x * proj.right.x + vehicle.velocity.z * proj.right.z) * sign;
      if (outward > 0) {
        const e = 0.25;
        vehicle.velocity.x -= proj.right.x * sign * outward * (1 + e);
        vehicle.velocity.z -= proj.right.z * sign * outward * (1 + e);
        // scrape friction proportional to the impact
        const fr = Math.max(0.82, 1 - outward * 0.012);
        vehicle.velocity.x *= fr;
        vehicle.velocity.z *= fr;
        // yaw reaction: rotate the nose back along the wall
        const wallYaw = Math.atan2(proj.tangent.x, proj.tangent.z);
        let dYaw = Math.atan2(Math.sin(wallYaw - vehicle.yaw), Math.cos(wallYaw - vehicle.yaw));
        if (Math.abs(dYaw) > Math.PI / 2) dYaw = Math.atan2(Math.sin(wallYaw + Math.PI - vehicle.yaw), Math.cos(wallYaw + Math.PI - vehicle.yaw));
        vehicle.yawRate = (vehicle.yawRate || 0) * 0.4 + dYaw * Math.min(4, outward * 0.25);
        if (outward > 3 && callbacks.onWallHit) {
          callbacks.onWallHit({ vehicle, intensity: Math.min(1, outward / 22), point: vehicle.position.clone().addScaledVector(proj.right, sign * 1.0).setY(vehicle.position.y + 0.6) });
        }
      }
    }

    // Nitro pickups
    for (const pickup of track.nitroPickups) {
      if (pickup.cooldown > 0) continue;
      const d2 = (vehicle.position.x - pickup.position.x) ** 2 + (vehicle.position.z - pickup.position.z) ** 2;
      if (d2 < 9.0 && Math.abs(vehicle.position.y + 1 - pickup.position.y) < 3) {
        pickup.cooldown = 8.0;
        if (pickup.mesh) pickup.mesh.visible = false;
        if (pickup.onCollect) pickup.onCollect();
        vehicle.nitro.addCharge(pickup.amount || 32);
        if (callbacks.onPickup) callbacks.onPickup({ vehicle, pickup });
      }
    }
  }

  _respawn(vehicle, track, proj) {
    const s = track.getSampleAt(proj.t);
    const speed = Math.max(25, vehicle.speedMs * 0.5);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const lat = THREE.MathUtils.clamp(proj.lateralOffset, -4, 4);
    vehicle.setPose(s.point.x + s.right.x * lat, s.point.y + 0.4, s.point.z + s.right.z * lat, yaw);
    vehicle.velocity.set(s.tangent.x * speed, 0, s.tangent.z * speed);
  }
}
