/**
 * ASPHALT ROYAL — Responsive Touch Controls for Android, iPhone & Tablets
 */

import { isMobileDevice } from '../config.js';

export class MobileControls {
  constructor(rootEl, inputManager) {
    this.rootEl = rootEl;
    this.inputManager = inputManager;
    this.forceVisible = false;
    this._buildDom();
  }

  _buildDom() {
    this.rootEl.innerHTML = `
      <div class="touch-controls">
        <div class="touch-left-pad">
          <button class="touch-btn touch-steer" data-touch="left" aria-label="Steer Left">◀</button>
          <button class="touch-btn touch-steer" data-touch="right" aria-label="Steer Right">▶</button>
        </div>
        <div class="touch-right-pad">
          <div class="touch-action-row">
            <button class="touch-btn touch-drift" data-touch="drift" aria-label="Drift">DRIFT</button>
            <button class="touch-btn touch-nitro" data-touch="nitro" aria-label="Nitro">NITRO</button>
          </div>
          <div class="touch-pedal-row">
            <button class="touch-btn touch-brake" data-touch="brake" aria-label="Brake">BRAKE</button>
            <button class="touch-btn touch-gas" data-touch="accelerate" aria-label="Accelerate">GAS</button>
          </div>
        </div>
      </div>
    `;

    this.rootEl.querySelectorAll('[data-touch]').forEach((btn) => {
      const action = btn.getAttribute('data-touch');
      const down = (e) => {
        e.preventDefault();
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
  }

  show() {
    if (isMobileDevice() || this.forceVisible) {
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
