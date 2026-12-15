/**
 * ASPHALT ROYAL — Collision, Track Containment & Ramp Launch Manager
 * Resolves vehicle-to-vehicle impacts, barrier guardrails, ramp launches (barrel rolls / flat spins),
 * and nitro pickup collection cleanly with Rapier3D synchronization.
 */

import * as THREE from 'three';

export class CollisionManager {
  constructor() {
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._delta = new THREE.Vector3();
  }

  /**
   * Resolves pairwise car-to-car collisions with realistic bounce, speed exchange,
   * and nitro knockdown bonus.
   */
  resolveVehicleCollisions(vehicles, onCollisionCallback = null) {
    const minDist = 2.65;
    const minDistSq = minDist * minDist;

    for (let i = 0; i < vehicles.length; i++) {
      const a = vehicles[i];
      if (a.eliminated) continue;
      for (let j = i + 1; j < vehicles.length; j++) {
        const b = vehicles[j];
        if (b.eliminated) continue;

        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const dz = b.position.z - a.position.z;
        if (Math.abs(dy) > 2.0) continue;

        const distSq = dx * dx + dz * dz;
        if (distSq > 0.0001 && distSq < minDistSq) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.55;

          // Push vehicles apart cleanly
          a.position.x -= nx * overlap;
          a.position.z -= nz * overlap;
          b.position.x += nx * overlap;
          b.position.z += nz * overlap;

          // Relative velocity along normal
          const rvx = b.velocity.x - a.velocity.x;
          const rvz = b.velocity.z - a.velocity.z;
          const velAlongNormal = rvx * nx + rvz * nz;

          if (velAlongNormal < 0) {
            const impulse = -velAlongNormal * 0.65;
            a.velocity.x -= nx * impulse;
            a.velocity.z -= nz * impulse;
            b.velocity.x += nx * impulse;
            b.velocity.z += nz * impulse;
          } else {
            // Gentle lateral separation
            a.velocity.x -= nx * 3.5;
            a.velocity.z -= nz * 3.5;
            b.velocity.x += nx * 3.5;
            b.velocity.z += nz * 3.5;
          }

          a.syncToPhysicsBody();
          b.syncToPhysicsBody();

          const intensity = Math.min(1, Math.abs(velAlongNormal) / 28 + 0.25);
          if (onCollisionCallback) {
            const midpoint = new THREE.Vector3(
              (a.position.x + b.position.x) * 0.5,
              Math.max(a.position.y, b.position.y) + 0.7,
              (a.position.z + b.position.z) * 0.5
            );
            onCollisionCallback({ a, b, intensity, point: midpoint });
          }
        }
      }
    }
  }

  /**
   * Keeps vehicle safely inside the track's playable road corridor, bounces gently off guardrails,
   * and triggers ramps & nitro canisters.
   */
  resolveTrackInteractions(vehicle, track, dt, callbacks = {}) {
    if (!track || vehicle.eliminated) return;

    const proj = track.projectPoint(vehicle.position);
    vehicle.trackProgress = proj.t;
    vehicle.trackLateralOffset = proj.lateralOffset;

    const halfWidth = (track.roadWidth * 0.5) - 1.35;
    const roadY = proj.point.y;

    // 1. Guardrail wall collision (prevent going out of bounds or getting stuck)
    if (Math.abs(proj.lateralOffset) > halfWidth) {
      const sign = Math.sign(proj.lateralOffset);
      const clampedOffset = sign * halfWidth;

      vehicle.position.x = proj.point.x + proj.right.x * clampedOffset;
      vehicle.position.z = proj.point.z + proj.right.z * clampedOffset;

      // Reflect outward velocity component gently along wall
      const outwardSpeed = vehicle.velocity.x * proj.right.x * sign + vehicle.velocity.z * proj.right.z * sign;
      if (outwardSpeed > 0) {
        vehicle.velocity.x -= proj.right.x * sign * outwardSpeed * 1.35;
        vehicle.velocity.z -= proj.right.z * sign * outwardSpeed * 1.35;
        // Slight friction loss on wall scrape
        vehicle.velocity.multiplyScalar(0.92);

        if (outwardSpeed > 4.5 && callbacks.onWallHit) {
          callbacks.onWallHit({
            vehicle,
            intensity: Math.min(1, outwardSpeed / 25),
            point: vehicle.position.clone()
          });
        }
      }
    }

    // 2. Ramp interaction & airborne stunt launch
    let rampSurfaceY = roadY;
    for (const ramp of track.ramps) {
      const dx = vehicle.position.x - ramp.position.x;
      const dz = vehicle.position.z - ramp.position.z;
      const localForward = dx * ramp.forward.x + dz * ramp.forward.z;
      const localRight = dx * ramp.right.x + dz * ramp.right.z;

      if (Math.abs(localRight) <= ramp.width * 0.55 && Math.abs(localForward) <= ramp.length * 0.55) {
        const rampProgress = THREE.MathUtils.clamp((localForward + ramp.length * 0.5) / ramp.length, 0, 1);
        const h = roadY + rampProgress * ramp.height;
        if (h > rampSurfaceY) rampSurfaceY = h;

        // Launch at top lip of ramp when moving fast enough
        if (rampProgress > 0.78 && vehicle.speedKmh > 95 && vehicle.verticalVelocity < 7.5) {
          const speedBoost = THREE.MathUtils.clamp(vehicle.speedKmh / 240, 0.7, 1.55);
          vehicle.verticalVelocity = (11.5 + ramp.height * 2.1) * speedBoost;
          vehicle.isAirborne = true;

          // Trigger Barrel Roll or Flat Spin stunt based on ramp type or drift state
          if (ramp.type === 'barrel' && !vehicle.activeStunt) {
            vehicle.startStunt('BARREL ROLL', 1);
          } else if (vehicle.isDrifting && !vehicle.activeStunt) {
            vehicle.startStunt('360 FLAT SPIN', 1);
          } else if (!vehicle.activeStunt) {
            vehicle.startStunt('AIRBORNE JUMP', 0);
          }

          if (callbacks.onRampLaunch) {
            callbacks.onRampLaunch({ vehicle, ramp });
          }
        }
      }
    }

    // 3. Vertical elevation / landing resolution
    const groundY = rampSurfaceY + 0.55;
    if (vehicle.position.y <= groundY && vehicle.verticalVelocity <= 0) {
      const wasAirborne = vehicle.isAirborne && vehicle.airTime > 0.35;
      vehicle.position.y = groundY;
      vehicle.verticalVelocity = 0;
      vehicle.isAirborne = false;

      if (wasAirborne && callbacks.onLanding) {
        const result = vehicle.completeStunt();
        if (result) {
          callbacks.onLanding({ vehicle, stunt: result });
        }
      } else {
        vehicle.airTime = 0;
      }
    } else if (vehicle.position.y > groundY + 0.15) {
      vehicle.isAirborne = true;
    }

    // 4. Nitro pickup canisters on track
    for (const pickup of track.nitroPickups) {
      if (pickup.cooldown > 0) continue;
      const distSq =
        (vehicle.position.x - pickup.position.x) ** 2 +
        (vehicle.position.z - pickup.position.z) ** 2;
      if (distSq < 9.0) {
        pickup.cooldown = 8.0;
        if (pickup.mesh) pickup.mesh.visible = false;
        vehicle.nitro.addCharge(pickup.amount || 32);
        if (callbacks.onPickup) {
          callbacks.onPickup({ vehicle, pickup });
        }
      }
    }

    vehicle.syncToPhysicsBody();
  }
}
