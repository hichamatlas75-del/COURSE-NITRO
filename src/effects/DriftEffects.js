/**
 * ASPHALT ROYAL — Drift Tire Smoke & Skid Mark Effects
 */

import * as THREE from 'three';

export class DriftEffects {
  constructor(particleManager, parentGroup) {
    this.particles = particleManager;
    this.parentGroup = parentGroup;
    this._smokeTimer = 0;
    this.skidMarks = [];
    this.maxSkids = 90;
    this.skidGeo = new THREE.PlaneGeometry(0.38, 1.35);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0c10,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
  }

  update(vehicle, dt) {
    if (!vehicle.isDrifting || vehicle.isAirborne || vehicle.speedKmh < 55) return;

    this._smokeTimer += dt;
    if (this._smokeTimer < 0.045) return;
    this._smokeTimer = 0;

    const forward = vehicle.getForwardVector();
    const right = vehicle.getRightVector();

    for (const side of [-0.95, 0.95]) {
      const wheelPos = vehicle.position
        .clone()
        .addScaledVector(forward, -1.4)
        .addScaledVector(right, side);

      // Tire smoke puff
      this.particles.spawn({
        position: new THREE.Vector3(wheelPos.x, wheelPos.y + 0.15, wheelPos.z),
        velocity: new THREE.Vector3((Math.random() - 0.5) * 3, 1.8 + Math.random() * 1.5, (Math.random() - 0.5) * 3),
        color: 0xcbd5e1,
        size: 1.15,
        life: 0.48,
        additive: false
      });

      // Skid mark decal on asphalt
      if (this.parentGroup) {
        const mark = new THREE.Mesh(this.skidGeo, this.skidMat);
        mark.position.set(wheelPos.x, Math.max(0.06, wheelPos.y - 0.48), wheelPos.z);
        mark.rotation.y = vehicle.yaw;
        this.parentGroup.add(mark);
        this.skidMarks.push(mark);
        if (this.skidMarks.length > this.maxSkids) {
          const old = this.skidMarks.shift();
          this.parentGroup.remove(old);
        }
      }
    }
  }

  clear() {
    for (const mark of this.skidMarks) {
      if (this.parentGroup) this.parentGroup.remove(mark);
    }
    this.skidMarks = [];
  }
}
