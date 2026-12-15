/**
 * ASPHALT ROYAL — Car-to-car contacts, barrier corridor, pickups, recovery.
 * Ground, ramps, bridges and landings are handled by the suspension raycasts against Rapier colliders
 * (VehicleController); this module handles the lateral world: barriers (exact corridor of the built
 * barriers), car-vs-car impulses with mass ratio and spin, nitro pickups, and off-track recovery.
 */

import * as THREE from 'three';

const CIRCLE_R = 1.02; // two circles per car (front / rear), approximates a 4.7 × 2.0 m footprint
const CIRCLE_OFF = 1.25;

export class CollisionManager {
  constructor() {
    this._pts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  }

  resolveVehicleCollisions(vehicles, onCollisionCallback = null) {
    const ca = this._pts[0], cb = this._pts[1];
    for (let i = 0; i < vehicles.length; i++) {
      const a = vehicles[i];
      if (a.eliminated) continue;
      for (let j = i + 1; j < vehicles.length; j++) {
        const b = vehicles[j];
        if (b.eliminated) continue;
        const dxc = b.position.x - a.position.x;
        const dzc = b.position.z - a.position.z;
        if (dxc * dxc + dzc * dzc > 36 || Math.abs(b.position.y - a.position.y) > 2) continue;

        // closest pair among the 2×2 circles
        let best = null;
        for (const sa of [-1, 1]) {
          ca.set(a.position.x + Math.sin(a.yaw) * CIRCLE_OFF * sa, 0, a.position.z + Math.cos(a.yaw) * CIRCLE_OFF * sa);
          for (const sb of [-1, 1]) {
            cb.set(b.position.x + Math.sin(b.yaw) * CIRCLE_OFF * sb, 0, b.position.z + Math.cos(b.yaw) * CIRCLE_OFF * sb);
            const dx = cb.x - ca.x, dz = cb.z - ca.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < 4 * CIRCLE_R * CIRCLE_R && (!best || d2 < best.d2)) best = { d2, dx, dz, sa, sb, px: (ca.x + cb.x) / 2, pz: (ca.z + cb.z) / 2 };
          }
        }
        if (!best) continue;

        const dist = Math.max(1e-3, Math.sqrt(best.d2));
        const nx = best.dx / dist, nz = best.dz / dist;
        const ma = a.stats.mass, mb = b.stats.mass;
        const wa = mb / (ma + mb), wb = ma / (ma + mb);
        const overlap = 2 * CIRCLE_R - dist;
        a.position.x -= nx * overlap * wa; a.position.z -= nz * overlap * wa;
        b.position.x += nx * overlap * wb; b.position.z += nz * overlap * wb;

        const rv = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz;
        if (rv < 0) {
          const e = 0.35;
          const jImp = (-(1 + e) * rv) / (1 / ma + 1 / mb);
          a.velocity.x -= (nx * jImp) / ma; a.velocity.z -= (nz * jImp) / ma;
          b.velocity.x += (nx * jImp) / mb; b.velocity.z += (nz * jImp) / mb;
          // off-centre hits induce yaw (side-swipes / PIT)
          const armA = best.sa * CIRCLE_OFF, armB = best.sb * CIRCLE_OFF;
          const crossA = Math.sin(a.yaw) * nz - Math.cos(a.yaw) * nx;
          const crossB = Math.sin(b.yaw) * nz - Math.cos(b.yaw) * nx;
          a.yawRate = (a.yawRate || 0) + (armA * crossA * jImp) / (ma * 3.2);
          b.yawRate = (b.yawRate || 0) - (armB * crossB * jImp) / (mb * 3.2);
          const intensity = Math.min(1, Math.abs(rv) / 20 + 0.15);
          if (onCollisionCallback && Math.abs(rv) > 1.5) {
            onCollisionCallback({ a, b, intensity, point: new THREE.Vector3(best.px, Math.max(a.position.y, b.position.y) + 0.7, best.pz) });
          }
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
