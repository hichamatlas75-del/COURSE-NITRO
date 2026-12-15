/**
 * ASPHALT ROYAL — Tyre smoke + skid marks
 * Smoke: from the real rear-wheel positions while drifting, spinning the wheels or locking up.
 * Skid marks: continuous strips per wheel stored in ONE InstancedMesh ring buffer (1 draw call for all cars).
 */

import * as THREE from 'three';

const _p = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

export class DriftEffects {
  constructor(particleManager, parentGroup, capacity = 900) {
    this.particles = particleManager;
    this.parentGroup = parentGroup;
    this.capacity = capacity;
    this.cursor = 0;
    this.smokeColor = 0xd9dde3;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x050506,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    this.skids = new THREE.InstancedMesh(geo, mat, capacity);
    this.skids.count = 0;
    this.skids.frustumCulled = false;
    this.skids.renderOrder = 1;
    this.skids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (parentGroup) parentGroup.add(this.skids);
    this._state = new WeakMap();
  }

  _wheels(vehicle) {
    let st = this._state.get(vehicle);
    if (!st) {
      const rear = vehicle.rig.wheels.filter((w) => !w.front);
      st = { rear, last: rear.map(() => null), timer: 0 };
      this._state.set(vehicle, st);
    }
    return st;
  }

  update(vehicle, dt) {
    const st = this._wheels(vehicle);
    const grounded = !vehicle.isAirborne;
    const fast = vehicle.speedKmh > 25;
    const sliding = vehicle.isDrifting || (vehicle.tyreSlip || 0) > 0.55;
    const locking = vehicle.isBraking && vehicle.speedKmh > 70 && (vehicle.handbrake || vehicle.brakeInput > 0.8);
    const marking = grounded && fast && (sliding || locking || (vehicle.wheelspin || 0) > 0.15);

    st.timer += dt;
    const puff = grounded && fast && (vehicle.isDrifting || (vehicle.wheelspin || 0) > 0.15) && st.timer > 0.035;
    if (puff) st.timer = 0;

    st.rear.forEach((w, i) => {
      w.steer.getWorldPosition(_p);
      const gy = _p.y - w.radius + 0.02;
      if (puff) {
        const intensity = Math.min(1, Math.abs(vehicle.driftAngle || 0) * 2 + (vehicle.wheelspin || 0));
        this.particles.emit(false, _p.x, gy + 0.25, _p.z,
          (Math.random() - 0.5) * 2.5 - vehicle.velocity.x * 0.15, 1.2 + Math.random() * 1.5, (Math.random() - 0.5) * 2.5 - vehicle.velocity.z * 0.15,
          this.smokeColor, 0.6 + intensity * 0.6, 0.8 + Math.random() * 0.6, 0.16 + intensity * 0.18, 2.4, 1.6, -0.4);
      }
      const last = st.last[i];
      if (!marking) { st.last[i] = null; return; }
      if (!last) { st.last[i] = new THREE.Vector3(_p.x, gy, _p.z); return; }
      const wx = _p.x, wz = _p.z;
      const dx = wx - last.x, dz = wz - last.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) return;
      if (len > 6) { last.set(wx, gy, wz); return; } // teleport / respawn
      _q.setFromEuler(_e.set(0, Math.atan2(dx, dz), 0));
      _m.compose(_p.set((last.x + wx) / 2, (last.y + gy) / 2, (last.z + wz) / 2), _q, _s.set(0.3, 1, len + 0.05));
      this.skids.setMatrixAt(this.cursor, _m);
      this.cursor = (this.cursor + 1) % this.capacity;
      this.skids.count = Math.min(this.capacity, this.skids.count + 1);
      this.skids.instanceMatrix.needsUpdate = true;
      last.set(wx, gy, wz); // next segment starts where this one ends (continuous strip)
    });
  }

  clear() {
    this.skids.count = 0;
    this.cursor = 0;
    this._state = new WeakMap();
  }

  dispose() {
    if (this.parentGroup) this.parentGroup.remove(this.skids);
    this.skids.geometry.dispose();
    this.skids.material.dispose();
  }
}
