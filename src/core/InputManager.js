/**
 * ASPHALT ROYAL — Unified Keyboard, Touch & Phone Tilt-Sensor (Gyroscope) Input Manager
 * Supports:
 * - PC Keyboard (WASD / Arrows / Space / Shift / R / Esc / C)
 * - Mobile Auto-Gas (accelerates automatically unless braking)
 * - Mobile Phone Orientation Sensor (DeviceOrientationEvent) for left/right steering
 *   with automatic landscape/portrait axis mapping, iOS 13+ permission handling, deadzone & smoothing.
 */

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.touchState = {
      accelerate: false,
      brake: false,
      left: false,
      right: false,
      nitro: false,
      drift: false
    };

    // Mobile driving options
    this.autoGas = false;
    this.tiltEnabled = false;
    this.tiltSensitivity = 1.0;
    this.tiltSteer = 0; // Smoothed -1 (right) to +1 (left)
    this.tiltRawDeg = 0;
    this.tiltZeroOffset = 0;
    this.tiltActive = false;
    this.tiltPermissionState = 'unknown'; // unknown | granted | denied | unsupported

    this._prevNitro = false;
    this._callbacks = {
      pause: [],
      restart: [],
      camera: []
    };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);
    this._onDeviceOrientation = this._handleDeviceOrientation.bind(this);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }
  }

  on(action, fn) {
    if (this._callbacks[action]) {
      this._callbacks[action].push(fn);
    }
  }

  _emit(action) {
    if (!this._callbacks[action]) return;
    for (const fn of this._callbacks[action]) fn();
  }

  configureMobile({ autoGas, tiltEnabled, tiltSensitivity }) {
    if (autoGas !== undefined) this.autoGas = Boolean(autoGas);
    if (tiltSensitivity !== undefined) {
      this.tiltSensitivity = Math.max(0.5, Math.min(2.0, Number(tiltSensitivity) || 1.0));
    }
    if (tiltEnabled !== undefined) {
      this.tiltEnabled = Boolean(tiltEnabled);
      if (this.tiltEnabled) {
        this._attachOrientationListener();
      } else {
        this._detachOrientationListener();
        this.tiltSteer = 0;
      }
    }
  }

  /**
   * Must be invoked inside a user gesture (click/tap) on iOS 13+ Safari to unlock DeviceOrientationEvent.
   */
  async requestTiltPermission() {
    if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
      this.tiltPermissionState = 'unsupported';
      return false;
    }

    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        const res = await window.DeviceOrientationEvent.requestPermission();
        this.tiltPermissionState = res === 'granted' ? 'granted' : 'denied';
        if (res === 'granted') {
          this._attachOrientationListener();
          return true;
        }
        return false;
      }
      // Android Chrome / Firefox grant DeviceOrientation without explicit prompt
      this.tiltPermissionState = 'granted';
      this._attachOrientationListener();
      return true;
    } catch {
      this.tiltPermissionState = 'denied';
      return false;
    }
  }

  calibrateTilt() {
    this.tiltZeroOffset = this.tiltRawDeg;
  }

  _attachOrientationListener() {
    if (typeof window === 'undefined' || this._orientationAttached) return;
    if (typeof window.DeviceOrientationEvent === 'undefined') {
      this.tiltPermissionState = 'unsupported';
      return;
    }
    window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
    this._orientationAttached = true;
  }

  _detachOrientationListener() {
    if (typeof window === 'undefined' || !this._orientationAttached) return;
    window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
    this._orientationAttached = false;
    this.tiltActive = false;
  }

  _getScreenAngle() {
    if (typeof window === 'undefined') return 0;
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    if (typeof window.orientation === 'number') {
      return window.orientation;
    }
    return window.innerWidth > window.innerHeight ? 90 : 0;
  }

  /**
   * Maps physical phone tilt (beta/gamma) into smooth -1 (right) to +1 (left) steering,
   * automatically adapting to Landscape-Left (90°), Landscape-Right (270°/-90°), and Portrait (0°).
   */
  _handleDeviceOrientation(event) {
    if (!this.tiltEnabled) return;
    if (event.beta === null && event.gamma === null) return;

    const angle = ((this._getScreenAngle() % 360) + 360) % 360;
    let tiltDeg = 0;

    if (angle === 90) {
      // Landscape (top of phone on the left): tilting left gives negative beta, right gives positive beta
      tiltDeg = event.beta ?? 0;
    } else if (angle === 270) {
      // Landscape reversed (top of phone on the right): invert beta
      tiltDeg = -(event.beta ?? 0);
    } else if (angle === 180) {
      // Upside-down portrait
      tiltDeg = -(event.gamma ?? 0);
    } else {
      // Standard portrait: tilting left gives negative gamma, right gives positive gamma
      tiltDeg = event.gamma ?? 0;
    }

    this.tiltRawDeg = tiltDeg;
    this.tiltActive = true;

    const adjusted = tiltDeg - this.tiltZeroOffset;
    const deadzone = 3.0; // degrees of deadzone for straight-line stability
    const maxTilt = 26.0 / this.tiltSensitivity;

    let normalized = 0;
    if (Math.abs(adjusted) > deadzone) {
      const sign = Math.sign(adjusted);
      const effective = (Math.abs(adjusted) - deadzone) / Math.max(8, maxTilt - deadzone);
      // In VehicleController: steer > 0 turns LEFT, steer < 0 turns RIGHT
      normalized = -sign * Math.min(1, effective);
    }

    // Smooth low-pass filter so sensor noise doesn't jitter the wheels
    this.tiltSteer = this.tiltSteer * 0.65 + normalized * 0.35;
  }

  _handleKeyDown(e) {
    const code = e.code;
    const key = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      if (document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
      }
    }

    const dedupeId = code || key;
    if (!this.keys.has(dedupeId)) {
      if (code === 'Escape' || key === 'Escape') {
        e.preventDefault();
        this._emit('pause');
      }
      if (code === 'KeyR' || key === 'r' || key === 'R') this._emit('restart');
      if (code === 'KeyC' || key === 'c' || key === 'C') this._emit('camera');
    }
    if (code) this.keys.add(code);
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  _handleBlur() {
    this.keys.clear();
    this.resetTouch();
  }

  setTouchInput(action, active) {
    if (action in this.touchState) {
      this.touchState[action] = Boolean(active);
    }
  }

  resetTouch() {
    for (const key of Object.keys(this.touchState)) {
      this.touchState[key] = false;
    }
  }

  getDriveInput() {
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchState.brake;
    const manualAccel =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchState.accelerate;
    // Auto-gas accelerates automatically unless braking!
    const accelerate = manualAccel || (this.autoGas && !brake);

    const left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchState.left;
    const right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchState.right;
    const nitro =
      this.keys.has('Space') || this.touchState.nitro;
    const drift =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchState.drift;

    const nitroJustPressed = nitro && !this._prevNitro;
    this._prevNitro = nitro;

    let steer = 0;
    if (left) steer += 1;
    if (right) steer -= 1;

    // If no manual steering key/button is held and tilt sensor is active, use phone tilt!
    if (steer === 0 && this.tiltEnabled && Math.abs(this.tiltSteer) > 0.01) {
      steer = this.tiltSteer;
    }

    return {
      throttle: accelerate ? 1 : 0,
      brake: brake ? 1 : 0,
      steer,
      nitro,
      nitroJustPressed,
      drift
    };
  }

  dispose() {
    this._detachOrientationListener();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
    }
  }
}
