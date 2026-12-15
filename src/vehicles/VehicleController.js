/**
 * ASPHALT ROYAL — Arcade Supercar Driving Controller
 * Handles progressive acceleration, braking, inertia, grip, controlled drifting (filling nitro),
 * 3-tier Nitro boost, airborne gravity & stunts (barrel rolls / 360 flat spins).
 */

import * as THREE from 'three';
import { PHYSICS_CONFIG } from '../config.js';

export class VehicleController {
  /**
   * Updates vehicle physics & arcade handling for a single frame.
   * Returns events object { nitroTriggered, driftCompleted, stuntTick } for audio/HUD/FX.
   */
  update(vehicle, input, dt) {
    const clampedDt = Math.min(dt, 0.05);
    const events = {
      nitroTriggered: null,
      driftCompleted: null
    };

    if (vehicle.eliminated) {
      vehicle.velocity.multiplyScalar(0.92);
      vehicle.speedMs = Math.hypot(vehicle.velocity.x, vehicle.velocity.z);
      vehicle.speedKmh = vehicle.speedMs * 3.6;
      vehicle.syncVisuals(clampedDt);
      return events;
    }

    const stats = vehicle.stats;
    const throttle = input.throttle || 0;
    const brake = input.brake || 0;
    const steerInput = THREE.MathUtils.clamp(input.steer || 0, -1, 1);
    const wantsDrift = Boolean(input.drift);

    // 1. Update 3-tier Nitro System
    const nitroResult = vehicle.nitro.update(clampedDt, {
      pressed: Boolean(input.nitro),
      justPressed: Boolean(input.nitroJustPressed)
    });
    if (nitroResult.triggered) {
      events.nitroTriggered = nitroResult.triggered;
    }

    // 2. Smooth steering response
    vehicle.steerAngle = THREE.MathUtils.lerp(vehicle.steerAngle, steerInput, Math.min(1, clampedDt * 11));
    vehicle.isBraking = brake > 0.1;

    // 3. Forward & lateral decomposition
    const forward = vehicle.getForwardVector();
    const right = vehicle.getRightVector();
    let forwardSpeed = vehicle.velocity.x * forward.x + vehicle.velocity.z * forward.z;
    let lateralSpeed = vehicle.velocity.x * right.x + vehicle.velocity.z * right.z;

    // 4. Drift engagement & nitro charging
    const canDrift = !vehicle.isAirborne && wantsDrift && forwardSpeed > 18 && Math.abs(steerInput) > 0.15;
    if (canDrift) {
      vehicle.isDrifting = true;
      const targetDrift = steerInput * 0.42;
      vehicle.driftAngle = THREE.MathUtils.lerp(vehicle.driftAngle, targetDrift, clampedDt * 6.5);
      const driftStepMeters = forwardSpeed * clampedDt;
      vehicle.driftDistance += driftStepMeters;
      vehicle.driftScoreCurrent += driftStepMeters * 14;
      vehicle.nitro.addCharge(clampedDt * 24); // Drifting charges Nitro fast!
    } else {
      if (vehicle.isDrifting && vehicle.driftScoreCurrent >= 120) {
        const score = Math.round(vehicle.driftScoreCurrent);
        vehicle.totalStuntScore += score;
        events.driftCompleted = {
          score,
          meters: Math.round(vehicle.driftDistance)
        };
      }
      vehicle.isDrifting = false;
      vehicle.driftScoreCurrent = 0;
      vehicle.driftDistance = 0;
      vehicle.driftAngle = THREE.MathUtils.lerp(vehicle.driftAngle, 0, clampedDt * 7.5);
    }

    // 5. Steering yaw rotation (speed-sensitive arcade turn rate)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 14, 0, 1);
    const reverseSign = forwardSpeed >= -0.5 ? 1 : -1;
    const driftTurnBonus = vehicle.isDrifting ? 1.38 : 1.0;
    const airControlFactor = vehicle.isAirborne ? 0.32 : 1.0;
    const turnAmount =
      vehicle.steerAngle *
      stats.turnRate *
      speedFactor *
      driftTurnBonus *
      airControlFactor *
      reverseSign *
      clampedDt;

    vehicle.yaw += turnAmount;

    // 6. Acceleration, Nitro Boost & Braking
    const maxSpeed = stats.maxSpeedMs * nitroResult.speedMultiplier;
    const accel = stats.accelForce * nitroResult.accelMultiplier;

    if (!vehicle.isAirborne) {
      if (throttle > 0) {
        // Progressive acceleration curve (strong low-end punch, smooth top-end taper)
        const ratio = THREE.MathUtils.clamp(forwardSpeed / maxSpeed, 0, 1);
        const curve = 1.0 - 0.55 * ratio * ratio;
        forwardSpeed += throttle * accel * curve * clampedDt;
      }

      // Passive nitro boost even if player releases throttle slightly
      if (nitroResult.activeLevel !== 'NONE') {
        forwardSpeed += accel * 0.45 * clampedDt;
      }

      if (brake > 0) {
        if (forwardSpeed > 2) {
          forwardSpeed -= brake * stats.brakeForce * clampedDt;
        } else {
          // Reverse gear
          forwardSpeed = Math.max(-22, forwardSpeed - brake * 18 * clampedDt);
        }
      }

      // Natural aerodynamic drag & rolling resistance
      if (throttle <= 0 && nitroResult.activeLevel === 'NONE') {
        forwardSpeed *= Math.pow(0.72, clampedDt);
      }

      // Slight speed scrub while drifting
      if (vehicle.isDrifting) {
        forwardSpeed *= Math.pow(0.92, clampedDt);
      }

      forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -22, maxSpeed);

      // Lateral grip (drifting allows controlled slide; normal driving snaps cleanly)
      const grip = vehicle.isDrifting ? 2.6 : 9.5;
      lateralSpeed = THREE.MathUtils.lerp(lateralSpeed, 0, Math.min(1, clampedDt * grip));
      if (vehicle.isDrifting) {
        lateralSpeed += -steerInput * forwardSpeed * 0.14 * clampedDt;
      }
    } else {
      // Airborne gravity & stunt animation
      vehicle.airTime += clampedDt;
      vehicle.verticalVelocity += PHYSICS_CONFIG.gravity * clampedDt;

      if (vehicle.activeStunt) {
        vehicle.activeStunt.elapsed += clampedDt;
        if (vehicle.activeStunt.type === 'BARREL ROLL') {
          vehicle.stuntRoll += clampedDt * Math.PI * 2.5;
        } else if (vehicle.activeStunt.type === '360 FLAT SPIN') {
          vehicle.stuntSpin += clampedDt * Math.PI * 2.4;
        }
      }
    }

    // Recompute world velocity from new heading
    const newForward = vehicle.getForwardVector();
    const newRight = vehicle.getRightVector();
    vehicle.velocity.x = newForward.x * forwardSpeed + newRight.x * lateralSpeed;
    vehicle.velocity.z = newForward.z * forwardSpeed + newRight.z * lateralSpeed;

    // Integrate position
    vehicle.position.x += vehicle.velocity.x * clampedDt;
    vehicle.position.z += vehicle.velocity.z * clampedDt;
    vehicle.position.y += vehicle.verticalVelocity * clampedDt;

    vehicle.speedMs = Math.hypot(vehicle.velocity.x, vehicle.velocity.z);
    vehicle.speedKmh = Math.round(vehicle.speedMs * 3.6);

    // Passive small nitro drip at very high speed
    if (vehicle.speedKmh > 230 && nitroResult.activeLevel === 'NONE') {
      vehicle.nitro.addCharge(clampedDt * 3.2);
    }

    vehicle.syncVisuals(clampedDt);
    return events;
  }
}
