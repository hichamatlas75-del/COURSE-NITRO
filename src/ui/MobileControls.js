/**
 * ASPHALT ROYAL — Mobile Fullscreen & Tilt-Steering Touch Controls
 * - In TILT + AUTO-GAS mode (default on mobile): clean Asphalt 8 layout with NO gas or steer arrows —
 *   phone tilt steers left/right automatically, car accelerates automatically,
 *   left thumb = BRAKE / DRIFT, right thumb = NITRO!
 * - Also supports fallback BUTTONS mode if selected in Settings.
 */

import { isMobileDevice } from '../config.js';

export class MobileControls {
  constructor(rootEl, inputManager, { onRequestFullscreen } = {}) {
    this.rootEl = rootEl;
    this.inputManager = inputManager;
    this.onRequestFullscreen = onRequestFullscreen || null;
    this.forceVisible = false;
    this.steeringMode = 'TILT'; // TILT | BUTTONS
    this.autoGas = true;
    this._buildDom();
  }

  configure({ steeringMode, autoGas }) {
    if (steeringMode) this.steeringMode = steeringMode;
    if (autoGas !== undefined) this.autoGas = Boolean(autoGas);
    this._buildDom();
  }

  _buildDom() {
    const isTilt = this.steeringMode === 'TILT';
    const needsIosPrompt =
      isTilt &&
      typeof window !== 'undefined' &&
      typeof window.DeviceOrientationEvent !== 'undefined' &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function' &&
      this.inputManager.tiltPermissionState !== 'granted';

    this.rootEl.innerHTML = `
      <div class="touch-controls ${isTilt ? 'mode-tilt' : 'mode-buttons'}">
        ${isTilt ? `
          <div class="tilt-status-bar">
            <span class="tilt-pill">📱 INCLINEZ POUR TOURNER • GAZ AUTO</span>
            ${needsIosPrompt ? `<button class="tilt-enable-btn" id="btn-enable-tilt">ACTIVER CAPTEUR</button>` : ''}
            <button class="tilt-cal-btn" id="btn-cal-tilt" title="Recalibrer l'inclinaison">⌖</button>
          </div>
        ` : ''}

        <div class="touch-left-pad">
          ${!isTilt ? `
            <button class="touch-btn touch-steer" data-touch="left" aria-label="Tourner à gauche">◀</button>
            <button class="touch-btn touch-steer" data-touch="right" aria-label="Tourner à droite">▶</button>
          ` : `
            <button class="touch-btn touch-brake touch-large" data-touch="brake" aria-label="Freiner">FREIN</button>
            <button class="touch-btn touch-drift touch-large" data-touch="drift" aria-label="Drift">DRIFT</button>
          `}
        </div>

        <div class="touch-right-pad">
          ${!isTilt ? `
            <div class="touch-action-row">
              <button class="touch-btn touch-brake" data-touch="brake" aria-label="Freiner">FREIN</button>
              <button class="touch-btn touch-drift" data-touch="drift" aria-label="Drift">DRIFT</button>
            </div>
            <div class="touch-pedal-row">
              ${!this.autoGas ? `<button class="touch-btn touch-gas" data-touch="accelerate" aria-label="Accélérer">GAZ</button>` : ''}
              <button class="touch-btn touch-nitro touch-nitro-xl" data-touch="nitro" aria-label="Nitro">NITRO</button>
            </div>
          ` : `
            <button class="touch-btn touch-nitro touch-nitro-xl" data-touch="nitro" aria-label="Nitro">NITRO</button>
          `}
        </div>
      </div>
    `;

    this.rootEl.querySelectorAll('[data-touch]').forEach((btn) => {
      const action = btn.getAttribute('data-touch');
      const down = (e) => {
        e.preventDefault();
        // keep the press while the thumb drifts a little off the button
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        btn.classList.add('pressed');
        this.inputManager.setTouchInput(action, true);
      };
      const up = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.inputManager.setTouchInput(action, false);
      };

      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    });

    const enableBtn = this.rootEl.querySelector('#btn-enable-tilt');
    if (enableBtn) {
      enableBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        await this.inputManager.requestTiltPermission();
        if (this.onRequestFullscreen) this.onRequestFullscreen();
        this._buildDom();
      });
    }

    const calBtn = this.rootEl.querySelector('#btn-cal-tilt');
    if (calBtn) {
      calBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.inputManager.calibrateTilt();
      });
    }
  }

  show() {
    if (isMobileDevice() || this.forceVisible) {
      this._buildDom();
      this.rootEl.classList.remove('hidden');
    } else {
      this.rootEl.classList.add('hidden');
    }
  }

  hide() {
    this.inputManager.resetTouch();
    this.rootEl.classList.add('hidden');
  }
}
