/**
 * ASPHALT ROYAL — Unified Keyboard & Touch Input Manager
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
    this._prevNitro = false;
    this._callbacks = {
      pause: [],
      restart: [],
      camera: []
    };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);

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

  _handleKeyDown(e) {
    const code = e.code;
    const key = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      // Avoid scrolling page when driving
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
    const accelerate =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchState.accelerate;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchState.brake;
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
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
    }
  }
}
