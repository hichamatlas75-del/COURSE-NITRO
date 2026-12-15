/**
 * ASPHALT ROYAL — Dynamic Camera Manager
 * Handles Menu cinematic orbit, interactive 360° Garage orbit + zoom,
 * and dynamic arcade Chase / Hood racing cameras with Nitro FOV & impact shake.
 */

import * as THREE from 'three';

export class CameraManager {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.mode = 'MENU_ORBIT'; // MENU_ORBIT | GARAGE_ORBIT | RACE_CHASE | RACE_HOOD

    // Orbit parameters for menu & garage
    this.orbitTarget = new THREE.Vector3(0, 0.75, 0);
    this.orbitAngle = 0.65;
    this.orbitPitch = 0.24;
    this.orbitDistance = 7.4;
    this.targetOrbitDistance = 7.4;

    // Interactive garage drag state
    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._pinchDist = 0;

    // Race chase camera state
    this.currentPos = new THREE.Vector3(0, 4, -10);
    this.currentLookAt = new THREE.Vector3(0, 1, 0);
    this.shakeIntensity = 0;
    this.currentFov = 62;

    this._bindGarageControls();
  }

  setMode(mode, target = null) {
    this.mode = mode;
    if (target) this.orbitTarget.copy(target);
    if (mode === 'GARAGE_ORBIT') {
      this.orbitPitch = 0.22;
      this.targetOrbitDistance = 6.6;
      this.currentFov = 50;
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    } else if (mode === 'MENU_ORBIT') {
      this.orbitPitch = 0.2;
      this.targetOrbitDistance = 7.2;
      this.currentFov = 52;
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    } else if (mode === 'RACE_CHASE' || mode === 'RACE_HOOD') {
      this.currentFov = 64;
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    }
  }

  snapToVehicle(vehicle) {
    if (!vehicle) return;
    this._camYaw = vehicle.yaw;
    this._camYawVel = 0;
    this._baseY = vehicle.position.y;
    this._baseYVel = 0;
    this._dist = 6.4;
    this._height = 2.15;
    this._roll = 0;
    this.update(0, vehicle);
  }

  addShake(amount = 0.4) {
    this.shakeIntensity = Math.min(1.2, this.shakeIntensity + amount);
  }

  zoom(delta) {
    this.targetOrbitDistance = THREE.MathUtils.clamp(this.targetOrbitDistance + delta, 4.2, 11.5);
  }

  update(dt, vehicle = null) {
    const clampedDt = Math.min(dt, 0.05);

    if (this.mode === 'MENU_ORBIT') {
      this.orbitAngle += clampedDt * 0.28;
      this.orbitDistance = THREE.MathUtils.lerp(this.orbitDistance, this.targetOrbitDistance, clampedDt * 5);
      this._applyOrbit();
      return;
    }

    if (this.mode === 'GARAGE_ORBIT') {
      if (!this._dragging) {
        this.orbitAngle += clampedDt * 0.14;
      }
      this.orbitDistance = THREE.MathUtils.lerp(this.orbitDistance, this.targetOrbitDistance, clampedDt * 7);
      this._applyOrbit();
      return;
    }

    if (!vehicle) return;
    this._updateRace(clampedDt, vehicle);
  }

  /**
   * Race cameras. The chase offset is smoothed in the car's frame (no positional lag at 400 km/h),
   * the heading follows a blend of car yaw and velocity (drifts show the car's flank), the vertical base is
   * a damped spring (absorbs kerbs and landings), plus speed/nitro FOV, nitro pull-back, jump framing,
   * yaw-rate camera roll and smooth noise-based shake.
   */
  _updateRace(dt, v) {
    if (this._camYaw === undefined) this.snapToVehicle(v);
    const t = (this._time = (this._time || 0) + dt);
    const speedRatio = THREE.MathUtils.clamp(v.speedKmh / 360, 0, 1.4);
    const nitro = v.nitro ? v.nitro.activeLevel : 'NONE';
    const nitroK = nitro === 'ULTIMATE' ? 1 : nitro === 'PERFECT' ? 0.65 : nitro === 'NORMAL' ? 0.4 : 0;

    // FOV
    const targetFov = 60 + speedRatio * 13 + nitroK * 17;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-dt * (nitroK > 0 ? 7 : 3.5)));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.03) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.mode === 'RACE_HOOD') {
      v.root.updateMatrixWorld();
      const eye = this._tmpA || (this._tmpA = new THREE.Vector3());
      const look = this._tmpB || (this._tmpB = new THREE.Vector3());
      // bonnet cam: ahead of the windscreen, so the 3D dashboard (static gauges) never fills the screen
      eye.set(0, v.rig.dims.height * 0.92, v.rig.dims.length * 0.3).applyMatrix4(v.root.matrixWorld);
      look.set(0, v.rig.dims.height * 0.7, 30).applyMatrix4(v.root.matrixWorld);
      this.camera.position.copy(eye);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(look);
      this._applyShake(dt, t, 0.5);
      return;
    }

    // Heading: car yaw + part of the body slip (velocity direction)
    const slip = THREE.MathUtils.clamp(v.driftAngle || 0, -0.9, 0.9);
    let targetYaw = v.yaw + (v.speedMs > 3 ? slip * 0.6 : 0);
    let dy = targetYaw - this._camYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    // critically damped angular spring
    const w = v.isAirborne ? 3 : 7.5;
    this._camYawVel += (dy * w * w - this._camYawVel * 2 * w) * dt;
    this._camYaw += this._camYawVel * dt;

    // Distance / height (nitro pull-back, jump framing)
    const air = v.isAirborne && v.airTime > 0.15;
    const targetDist = 6.1 + speedRatio * 1.5 + nitroK * 1.7 + (air ? 2.2 : 0);
    const targetHeight = 2.05 + speedRatio * 0.35 + (air ? 1.6 : 0);
    this._dist += (targetDist - this._dist) * (1 - Math.exp(-dt * 3));
    this._height += (targetHeight - this._height) * (1 - Math.exp(-dt * 3));

    // Vertical base: damped spring (camera does not copy every bump)
    const wy = air ? 2.5 : 9;
    this._baseYVel += ((v.position.y - this._baseY) * wy * wy - this._baseYVel * 2 * wy * 0.85) * dt;
    this._baseY += this._baseYVel * dt;
    if (Math.abs(v.position.y - this._baseY) > 12) { this._baseY = v.position.y; this._baseYVel = 0; }

    const fx = Math.sin(this._camYaw), fz = Math.cos(this._camYaw);
    this.camera.position.set(
      v.position.x - fx * this._dist,
      this._baseY + this._height,
      v.position.z - fz * this._dist
    );
    const ahead = 4 + speedRatio * 7;
    this.currentLookAt.set(
      v.position.x + fx * ahead,
      (air ? v.position.y : this._baseY) + 0.95,
      v.position.z + fz * ahead
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentLookAt);

    // Roll into turns
    const targetRoll = THREE.MathUtils.clamp(-(v.yawRate || 0) * 0.045, -0.07, 0.07);
    this._roll += (targetRoll - this._roll) * (1 - Math.exp(-dt * 4));
    this.camera.rotateZ(this._roll);

    if (nitro === 'ULTIMATE') this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
    else if (v.speedKmh > 260) this.shakeIntensity = Math.max(this.shakeIntensity, 0.04 * (v.speedKmh - 260) / 100);
    this._applyShake(dt, t, 1);
  }

  _applyShake(dt, t, scale) {
    if (this.shakeIntensity <= 0.002) return;
    const k = this.shakeIntensity * scale;
    // smooth pseudo-noise (sum of incommensurate sines) instead of white noise → reads as camera shake, not jitter
    const nx = Math.sin(t * 37.1) * 0.6 + Math.sin(t * 61.7 + 1.3) * 0.4;
    const ny = Math.sin(t * 43.3 + 2.1) * 0.6 + Math.sin(t * 71.9 + 0.7) * 0.4;
    this.camera.position.x += nx * k * 0.16;
    this.camera.position.y += ny * k * 0.12;
    this.camera.rotateZ(Math.sin(t * 29.3) * k * 0.012);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
  }

  _applyOrbit() {
    const cosP = Math.cos(this.orbitPitch);
    const x = this.orbitTarget.x + Math.sin(this.orbitAngle) * cosP * this.orbitDistance;
    const y = this.orbitTarget.y + Math.sin(this.orbitPitch) * this.orbitDistance;
    const z = this.orbitTarget.z + Math.cos(this.orbitAngle) * cosP * this.orbitDistance;
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.orbitTarget);
  }

  _bindGarageControls() {
    if (!this.domElement) return;

    this._onPointerDown = (e) => {
      if (this.mode !== 'GARAGE_ORBIT') return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    };
    this._onPointerMove = (e) => {
      if (!this._dragging || this.mode !== 'GARAGE_ORBIT') return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.orbitAngle -= dx * 0.008;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.05, 0.72);
    };
    this._onPointerUp = () => {
      this._dragging = false;
    };
    this._onWheel = (e) => {
      if (this.mode !== 'GARAGE_ORBIT') return;
      this.zoom(Math.sign(e.deltaY) * 0.55);
    };

    this.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.domElement.addEventListener('wheel', this._onWheel, { passive: true });
  }

  dispose() {
    if (!this.domElement) return;
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
  }
}
