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
    const forward = vehicle.getForwardVector();
    const pos = vehicle.position;
    this.currentPos.set(
      pos.x - forward.x * 9.5,
      pos.y + 3.6,
      pos.z - forward.z * 9.5
    );
    this.currentLookAt.set(
      pos.x + forward.x * 8,
      pos.y + 1.1,
      pos.z + forward.z * 8
    );
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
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

    const forward = vehicle.getForwardVector();
    const right = vehicle.getRightVector();
    const pos = vehicle.position;
    const speedRatio = THREE.MathUtils.clamp(vehicle.speedKmh / 360, 0, 1.3);
    const nitroState = vehicle.nitro ? vehicle.nitro.activeLevel : 'NONE';

    // Dynamic FOV boost for visceral Asphalt-style speed sensation
    let targetFov = 62 + speedRatio * 14;
    if (nitroState === 'NORMAL') targetFov += 7;
    else if (nitroState === 'PERFECT') targetFov += 12;
    else if (nitroState === 'ULTIMATE') targetFov += 18;

    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, clampedDt * 6);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.mode === 'RACE_HOOD') {
      this.camera.position.set(
        pos.x + forward.x * 0.7,
        pos.y + 1.38,
        pos.z + forward.z * 0.7
      );
      this.camera.lookAt(
        pos.x + forward.x * 30,
        pos.y + 1.1,
        pos.z + forward.z * 30
      );
      return;
    }

    // Dynamic arcade chase camera
    const backDist = 8.4 + speedRatio * 1.4 + (nitroState === 'ULTIMATE' ? 1.5 : 0);
    const height = 3.15 + (vehicle.isAirborne ? 1.1 : 0);
    const driftOffset = (vehicle.driftAngle || 0) * -2.2;

    const desiredPos = new THREE.Vector3(
      pos.x - forward.x * backDist + right.x * driftOffset,
      pos.y + height,
      pos.z - forward.z * backDist + right.z * driftOffset
    );

    const desiredLook = new THREE.Vector3(
      pos.x + forward.x * 11,
      pos.y + 1.25,
      pos.z + forward.z * 11
    );

    const smoothPos = 1 - Math.exp(-clampedDt * 9.5);
    const smoothLook = 1 - Math.exp(-clampedDt * 12.5);
    this.currentPos.lerp(desiredPos, smoothPos);
    this.currentLookAt.lerp(desiredLook, smoothLook);

    // Subtle vibration at ultimate nitro or collision
    if (nitroState === 'ULTIMATE') {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    }

    let sx = 0, sy = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
      sy = (Math.random() - 0.5) * this.shakeIntensity * 0.35;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - clampedDt * 2.4);
    }

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLookAt);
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
