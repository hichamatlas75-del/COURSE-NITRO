/**
 * ASPHALT ROYAL — Nitro Visual Effects (Flame Trail + Ultimate Shockwave)
 */

import * as THREE from 'three';

export class NitroEffects {
  constructor(particleManager) {
    this.particles = particleManager;
    this._timer = 0;
  }

  emitShockwave(vehicle) {
    const origin = vehicle.position.clone();
    origin.y += 0.6;
    const color = vehicle.nitro.activeLevel === 'ULTIMATE' ? 0xff1e56 : 0x00d9ff;
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      this.particles.spawn({
        position: origin,
        velocity: new THREE.Vector3(Math.cos(angle) * 16, 1.5, Math.sin(angle) * 16),
        color,
        size: 1.2,
        life: 0.4,
        additive: true
      });
    }
  }

  update(vehicle, dt) {
    const level = vehicle.nitro.activeLevel;
    if (level === 'NONE') return;

    this._timer += dt;
    const interval = level === 'ULTIMATE' ? 0.018 : level === 'PERFECT' ? 0.028 : 0.04;
    if (this._timer < interval) return;
    this._timer = 0;

    const forward = vehicle.getForwardVector();
    const right = vehicle.getRightVector();
    const color = level === 'ULTIMATE' ? 0xff1e56 : level === 'PERFECT' ? 0x00e5ff : 0xff7a00;

    for (const side of [-0.42, 0.42]) {
      const spawnPos = vehicle.position
        .clone()
        .addScaledVector(forward, -2.55)
        .addScaledVector(right, side);
      spawnPos.y += 0.35;

      const vel = forward.clone().multiplyScalar(-12 - Math.random() * 8);
      vel.y += (Math.random() - 0.3) * 2;

      this.particles.spawn({
        position: spawnPos,
        velocity: vel,
        color,
        size: level === 'ULTIMATE' ? 1.35 : 0.9,
        life: 0.28 + Math.random() * 0.14,
        additive: true
      });
    }
  }
}
