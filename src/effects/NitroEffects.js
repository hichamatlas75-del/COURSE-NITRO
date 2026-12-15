/**
 * ASPHALT ROYAL — Nitro particles (the flame cones themselves live on the Vehicle)
 * Ember trail from the real exhaust anchors, coloured per tier (NORMAL orange, PERFECT blue, ULTIMATE magenta),
 * plus a ring shockwave when PERFECT / ULTIMATE fires.
 */

import * as THREE from 'three';

const TIER = {
  NORMAL: { color: 0xff8a1e, core: 0xffd27a, rate: 0.03, size: 0.35 },
  PERFECT: { color: 0x29c6ff, core: 0xc9f3ff, rate: 0.022, size: 0.42 },
  ULTIMATE: { color: 0xff2a8a, core: 0xffc2e4, rate: 0.014, size: 0.52 }
};
const _p = new THREE.Vector3();

export class NitroEffects {
  constructor(particleManager) {
    this.particles = particleManager;
    this._timers = new WeakMap();
  }

  emitShockwave(vehicle) {
    const tier = TIER[vehicle.nitro.activeLevel] || TIER.PERFECT;
    const o = vehicle.position;
    const n = vehicle.nitro.activeLevel === 'ULTIMATE' ? 40 : 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.particles.emit(true, o.x, o.y + 0.5, o.z, Math.cos(a) * 22, 0.8, Math.sin(a) * 22, tier.color, 0.7, 0.45, 0.85, 1.5, 3.2, 0);
    }
  }

  update(vehicle, dt) {
    const level = vehicle.nitro.activeLevel;
    if (level === 'NONE' || !TIER[level]) return;
    const tier = TIER[level];
    let t = (this._timers.get(vehicle) || 0) + dt;
    if (t < tier.rate) { this._timers.set(vehicle, t); return; }
    this._timers.set(vehicle, 0);
    const anchors = vehicle.rig.exhausts.length ? vehicle.rig.exhausts : [new THREE.Vector3(0, 0.4, -vehicle.rig.dims.length / 2)];
    const sy = Math.sin(vehicle.yaw), cy = Math.cos(vehicle.yaw);
    for (const a of anchors) {
      _p.copy(a);
      vehicle.root.localToWorld(_p);
      const back = -10 - Math.random() * 8;
      const vx = vehicle.velocity.x * 0.7 + sy * back + (Math.random() - 0.5) * 2;
      const vz = vehicle.velocity.z * 0.7 + cy * back + (Math.random() - 0.5) * 2;
      this.particles.emit(true, _p.x, _p.y, _p.z, vx, (Math.random() - 0.2) * 1.5, vz,
        Math.random() < 0.3 ? tier.core : tier.color, tier.size * (0.7 + Math.random() * 0.6), 0.22 + Math.random() * 0.18, 0.95, 0.8, 3.5, -1);
    }
  }
}
