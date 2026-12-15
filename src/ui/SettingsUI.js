/**
 * ASPHALT ROYAL — Settings Modal (Graphics LOW/MEDIUM/HIGH, Audio Volumes, Camera, Save Reset)
 */

export class SettingsUI {
  constructor(rootEl, { saveManager, audioManager, callbacks }) {
    this.rootEl = rootEl;
    this.saveManager = saveManager;
    this.audio = audioManager;
    this.callbacks = callbacks;
  }

  show() {
    this.render();
    this.rootEl.classList.remove('hidden');
  }

  hide() {
    this.rootEl.classList.add('hidden');
  }

  render() {
    const s = this.saveManager.data.settings;
    this.rootEl.innerHTML = `
      <div class="modal-overlay">
        <div class="modal-card glass-card settings-card">
          <div class="subpanel-header">
            <h2>SETTINGS</h2>
            <button class="btn-close" data-set-action="close">✕</button>
          </div>

          <div class="settings-group">
            <label>GRAPHICS QUALITY</label>
            <div class="chip-row">
              ${['AUTO', 'LOW', 'MEDIUM', 'HIGH'].map((q) => `
                <button class="chip ${s.quality === q ? 'selected' : ''}" data-quality="${q}">${q}</button>
              `).join('')}
            </div>
          </div>

          <div class="settings-group">
            <label>MASTER VOLUME (${Math.round(s.masterVolume * 100)}%)</label>
            <input type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" id="set-master-vol" />
          </div>

          <div class="settings-group">
            <label>ENGINE VOLUME (${Math.round(s.engineVolume * 100)}%)</label>
            <input type="range" min="0" max="1" step="0.05" value="${s.engineVolume}" id="set-engine-vol" />
          </div>

          <div class="settings-group">
            <label>MUSIC / AMBIANCE (${Math.round((s.musicVolume ?? 0.22) * 100)}%)</label>
            <input type="range" min="0" max="0.6" step="0.02" value="${s.musicVolume ?? 0.22}" id="set-music-vol" />
          </div>

          <div class="settings-group">
            <label>SFX VOLUME (${Math.round(s.sfxVolume * 100)}%)</label>
            <input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" id="set-sfx-vol" />
          </div>

          <div class="settings-group settings-toggle-row">
            <label>SHOW MINIMAP</label>
            <input type="checkbox" id="set-minimap" ${s.showMinimap ? 'checked' : ''} />
          </div>

          <div class="settings-group">
            <label>CAMERA VIEW</label>
            <div class="chip-row">
              <button class="chip ${s.cameraMode !== 'HOOD' ? 'selected' : ''}" data-cam="CHASE">CHASE</button>
              <button class="chip ${s.cameraMode === 'HOOD' ? 'selected' : ''}" data-cam="HOOD">HOOD</button>
            </div>
          </div>

          <div class="settings-group">
            <label>DIRECTION MOBILE (CAPTEUR)</label>
            <div class="chip-row">
              <button class="chip ${s.touchSteering !== 'BUTTONS' ? 'selected' : ''}" data-steer="TILT">CAPTEUR (TILT)</button>
              <button class="chip ${s.touchSteering === 'BUTTONS' ? 'selected' : ''}" data-steer="BUTTONS">BOUTONS</button>
            </div>
          </div>

          <div class="settings-group settings-toggle-row">
            <label>GAZ AUTOMATIQUE (MOBILE)</label>
            <input type="checkbox" id="set-autogas" ${s.autoGas !== false ? 'checked' : ''} />
          </div>

          <div class="settings-group">
            <label>SENSIBILITÉ CAPTEUR (${Math.round((s.tiltSensitivity ?? 1.0) * 100)}%)</label>
            <input type="range" min="0.5" max="1.8" step="0.1" value="${s.tiltSensitivity ?? 1.0}" id="set-tilt-sens" />
          </div>

          <div class="modal-actions">
            <button class="btn-danger" data-set-action="reset-save">RESET PROGRESS</button>
            <button class="cta-start-racing" data-set-action="close">SAVE & CLOSE</button>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    this.rootEl.querySelectorAll('[data-set-action="close"]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.playClick();
        this.hide();
        this.callbacks.onClose();
      });
    });

    this.rootEl.querySelector('[data-set-action="reset-save"]').addEventListener('click', () => {
      this.audio.playClick();
      this.saveManager.reset();
      this.callbacks.onSettingsChanged(this.saveManager.data.settings);
      this.render();
    });

    this.rootEl.querySelectorAll('[data-quality]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.playClick();
        const quality = b.getAttribute('data-quality');
        const updated = this.saveManager.updateSettings({ quality });
        this.callbacks.onSettingsChanged(updated);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-cam]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.playClick();
        const cameraMode = b.getAttribute('data-cam');
        const updated = this.saveManager.updateSettings({ cameraMode });
        this.callbacks.onSettingsChanged(updated);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-steer]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.playClick();
        const touchSteering = b.getAttribute('data-steer');
        const updated = this.saveManager.updateSettings({ touchSteering, steerChosen: true });
        this.callbacks.onSettingsChanged(updated);
        this.render();
      });
    });

    const autoGasEl = this.rootEl.querySelector('#set-autogas');
    autoGasEl.addEventListener('change', () => {
      const updated = this.saveManager.updateSettings({ autoGas: autoGasEl.checked });
      this.callbacks.onSettingsChanged(updated);
    });

    const tiltSensEl = this.rootEl.querySelector('#set-tilt-sens');
    tiltSensEl.addEventListener('input', () => {
      const val = parseFloat(tiltSensEl.value);
      const updated = this.saveManager.updateSettings({ tiltSensitivity: val });
      this.callbacks.onSettingsChanged(updated);
      tiltSensEl.previousElementSibling.textContent = `SENSIBILITÉ CAPTEUR (${Math.round(val * 100)}%)`;
    });

    const bindSlider = (id, key) => {
      const el = this.rootEl.querySelector(id);
      el.addEventListener('input', () => {
        const val = parseFloat(el.value);
        const updated = this.saveManager.updateSettings({ [key]: val });
        this.callbacks.onSettingsChanged(updated);
        el.previousElementSibling.textContent = `${key.replace('Volume', '').toUpperCase()} VOLUME (${Math.round(val * 100)}%)`;
      });
    };
    bindSlider('#set-master-vol', 'masterVolume');
    bindSlider('#set-engine-vol', 'engineVolume');
    bindSlider('#set-sfx-vol', 'sfxVolume');
    bindSlider('#set-music-vol', 'musicVolume');

    const mm = this.rootEl.querySelector('#set-minimap');
    mm.addEventListener('change', () => {
      const updated = this.saveManager.updateSettings({ showMinimap: mm.checked });
      this.callbacks.onSettingsChanged(updated);
    });
  }
}
