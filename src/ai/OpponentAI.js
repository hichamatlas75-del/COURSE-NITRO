/**
 * ASPHALT ROYAL — Autonomous AI Racing Opponent Controller
 * Follows the 3D circuit spline, anticipates corners, brakes for tight turns, uses Nitro strategically,
 * avoids other vehicles, and recovers automatically if pushed off-line or slowed down.
 */

import * as THREE from 'three';
import { AI_DIFFICULTIES } from '../config.js';

export class OpponentAI {
  constructor(vehicle, difficulty = 'NORMAL', lanePreference = 0) {
    this.vehicle = vehicle;
    this.difficulty = AI_DIFFICULTIES[difficulty] || AI_DIFFICULTIES.NORMAL;
    this.lanePreference = lanePreference; // -6 to +6 meters lateral racing line
    this.laneTimer = 2 + Math.random() * 4;
    this.nitroCooldown = 3 + Math.random() * 4;
    this.stuckTimer = 0;
  }

  computeInput(track, allVehicles, playerVehicle, dt) {
    if (!track || this.vehicle.eliminated || this.vehicle.finished) {
      return { throttle: 0, brake: 1, steer: 0, nitro: false, nitroJustPressed: false, drift: false };
    }

    // Periodically shift racing line for dynamic overtaking
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 3.5 + Math.random() * 4.5;
      this.lanePreference = (Math.random() - 0.5) * 12;
    }

    // Look ahead along spline (further ahead at higher speeds)
    const lookAheadT = 0.024 + THREE.MathUtils.clamp(this.vehicle.speedMs / 2400, 0, 0.032);
    const currentT = this.vehicle.trackProgress || 0;
    const targetSample = track.getSampleAt(currentT + lookAheadT);
    const farSample = track.getSampleAt(currentT + lookAheadT * 2.2);

    // Avoid nearby vehicles ahead
    let avoidanceOffset = 0;
    for (const other of allVehicles) {
      if (other === this.vehicle || other.eliminated) continue;
      const dx = other.position.x - this.vehicle.position.x;
      const dz = other.position.z - this.vehicle.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 14 && dist > 0.1) {
        const forward = this.vehicle.getForwardVector();
        const right = this.vehicle.getRightVector();
        const fwdDot = dx * forward.x + dz * forward.z;
        const rightDot = dx * right.x + dz * right.z;
        if (fwdDot > 0 && Math.abs(rightDot) < 4.5) {
          avoidanceOffset += rightDot >= 0 ? -5.5 : 5.5;
        }
      }
    }

    const desiredLateral = THREE.MathUtils.clamp(
      this.lanePreference + avoidanceOffset,
      -(track.roadWidth * 0.36),
      track.roadWidth * 0.36
    );

    const targetPos = targetSample.point.clone().addScaledVector(targetSample.right, desiredLateral);

    // Angle to target
    const toTargetX = targetPos.x - this.vehicle.position.x;
    const toTargetZ = targetPos.z - this.vehicle.position.z;
    const desiredYaw = Math.atan2(toTargetX, toTargetZ);

    let yawError = desiredYaw - this.vehicle.yaw;
    while (yawError > Math.PI) yawError -= Math.PI * 2;
    while (yawError < -Math.PI) yawError += Math.PI * 2;

    const steer = THREE.MathUtils.clamp(yawError * (2.2 * this.difficulty.cornerSkill), -1, 1);

    // Corner curvature detection for smart braking & drifting
    const cornerDot = targetSample.tangent.dot(farSample.tangent);
    const isSharpCorner = cornerDot < 0.88;

    // Gentle rubber-banding relative to player so races stay exciting
    let speedFactor = this.difficulty.speedMultiplier;
    if (playerVehicle && !playerVehicle.finished) {
      const progressDiff = playerVehicle.totalProgress - this.vehicle.totalProgress;
      speedFactor += THREE.MathUtils.clamp(progressDiff * this.difficulty.rubberBandStrength, -0.14, 0.16);
    }

    const targetSpeedMs = this.vehicle.stats.maxSpeedMs * speedFactor;
    let throttle = this.vehicle.speedMs < targetSpeedMs ? 1 : 0.25;
    let brake = 0;
    let drift = false;

    if (isSharpCorner && this.vehicle.speedKmh > 175) {
      throttle = 0.65;
      drift = Math.abs(steer) > 0.45;
      if (cornerDot < 0.76) brake = 0.45;
    }

    // Strategic Nitro usage on straights
    this.nitroCooldown -= dt;
    let nitro = this.vehicle.nitro.activeLevel !== 'NONE';
    let nitroJustPressed = false;
    if (
      !isSharpCorner &&
      Math.abs(yawError) < 0.22 &&
      this.nitroCooldown <= 0 &&
      this.vehicle.nitro.getNormalized() > 0.42
    ) {
      if (Math.random() < this.difficulty.nitroUsageChance) {
        nitro = true;
        nitroJustPressed = true;
        this.nitroCooldown = 4.5 + Math.random() * 4;
      } else {
        this.nitroCooldown = 2.0;
      }
    }

    // Recovery if somehow slowed/stuck near a wall
    if (this.vehicle.speedKmh < 18) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 2.4) {
        const s = track.getSampleAt(currentT + 0.01);
        this.vehicle.setPose(s.point.x, s.point.y + 0.6, s.point.z, Math.atan2(s.tangent.x, s.tangent.z));
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    return { throttle, brake, steer, nitro, nitroJustPressed, drift };
  }
}
