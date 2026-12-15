/**
 * ASPHALT ROYAL — Procedural Web Audio Engine
 * Zero external audio asset failures; works 100% offline in PWA mode.
 * Synthesizes dynamic engine RPM, nitro afterburner, drift tire screech, collisions, jumps & UI SFX.
 */

export class AudioManager {
  constructor(settings = {}) {
    this.ctx = null;
    this.masterGain = null;
    this.engineGain = null;
    this.sfxGain = null;

    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.driftGain = null;
    this.nitroGain = null;
    this.nitroFilter = null;

    this.running = false;
    this.muted = false;

    this.masterVolume = settings.masterVolume ?? 0.75;
    this.engineVolume = settings.engineVolume ?? 0.7;
    this.sfxVolume = settings.sfxVolume ?? 0.85;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return false;

    try {
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this._setupContinuousLoops();
      return true;
    } catch (err) {
      console.warn('[AudioManager] Web Audio initialization skipped:', err);
      return false;
    }
  }

  _createNoiseBuffer(seconds = 2) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _setupContinuousLoops() {
    // Dual oscillator supercar engine
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 340;
    this.engineFilter.Q.value = 3.2;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 65;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 130;

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.45;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Shared noise buffer for drift screech & nitro jet
    const noiseBuffer = this._createNoiseBuffer(2);

    // Drift screech loop
    const driftNoise = this.ctx.createBufferSource();
    driftNoise.buffer = noiseBuffer;
    driftNoise.loop = true;

    const driftBandpass = this.ctx.createBiquadFilter();
    driftBandpass.type = 'bandpass';
    driftBandpass.frequency.value = 1450;
    driftBandpass.Q.value = 5.5;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;

    driftNoise.connect(driftBandpass);
    driftBandpass.connect(this.driftGain);
    this.driftGain.connect(this.sfxGain);
    driftNoise.start();

    // Nitro afterburner loop
    const nitroNoise = this.ctx.createBufferSource();
    nitroNoise.buffer = noiseBuffer;
    nitroNoise.loop = true;

    this.nitroFilter = this.ctx.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 520;
    this.nitroFilter.Q.value = 1.2;

    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0;

    nitroNoise.connect(this.nitroFilter);
    this.nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.sfxGain);
    nitroNoise.start();
  }

  setVolumes({ masterVolume, engineVolume, sfxVolume }) {
    if (masterVolume !== undefined) this.masterVolume = masterVolume;
    if (engineVolume !== undefined) this.engineVolume = engineVolume;
    if (sfxVolume !== undefined) this.sfxVolume = sfxVolume;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.04);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
    }
  }

  startEngine() {
    this.init();
    this.running = true;
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.16, this.ctx.currentTime, 0.12);
    }
  }

  stopEngine() {
    this.running = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    if (this.driftGain) this.driftGain.gain.setTargetAtTime(0, now, 0.06);
    if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
  }

  updateVehicleAudio({ speedKmh = 0, maxSpeedKmh = 350, throttle = 0, isDrifting = false, nitroState = 'NONE' }) {
    if (!this.ctx || !this.running) return;
    const now = this.ctx.currentTime;
    const speedRatio = Math.min(1.25, Math.max(0, speedKmh / Math.max(120, maxSpeedKmh)));

    // Simulate 6-speed gear cadence
    const gearFloat = speedRatio * 5.2;
    const gearRpm = (gearFloat % 1) * 0.55 + speedRatio * 0.45;
    const baseFreq = 58 + gearRpm * 165 + (nitroState !== 'NONE' ? 42 : 0);

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(280 + gearRpm * 1300 + throttle * 400, now, 0.05);
    this.engineGain.gain.setTargetAtTime(
      this.engineVolume * (0.11 + throttle * 0.08 + speedRatio * 0.06),
      now,
      0.06
    );

    // Drift tire screech
    const targetDrift = isDrifting && speedKmh > 45 ? Math.min(0.22, (speedKmh / 240) * 0.22) : 0;
    this.driftGain.gain.setTargetAtTime(targetDrift, now, 0.05);

    // Nitro roar
    let targetNitro = 0;
    let nitroFreq = 500;
    if (nitroState === 'NORMAL') {
      targetNitro = 0.22;
      nitroFreq = 550;
    } else if (nitroState === 'PERFECT') {
      targetNitro = 0.30;
      nitroFreq = 780;
    } else if (nitroState === 'ULTIMATE') {
      targetNitro = 0.40;
      nitroFreq = 1050;
    }
    this.nitroGain.gain.setTargetAtTime(targetNitro, now, 0.05);
    this.nitroFilter.frequency.setTargetAtTime(nitroFreq, now, 0.06);
  }

  playNitroTrigger(level = 'NORMAL') {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = level === 'ULTIMATE' ? 'sawtooth' : 'triangle';

    const startFreq = level === 'ULTIMATE' ? 180 : level === 'PERFECT' ? 260 : 210;
    const endFreq = level === 'ULTIMATE' ? 980 : level === 'PERFECT' ? 760 : 520;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.28);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  playCollision(intensity = 0.6) {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.15, intensity));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);

    gain.gain.setValueAtTime(0.28 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playJump() {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.25);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playCountdownBeep(go = false) {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.38 : 0.16));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (go ? 0.4 : 0.18));
  }

  playClick() {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.05);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playRaceResult(victory = true) {
    if (!this.init() || !this.ctx) return;
    const notes = victory ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13, 261.63];
    const now = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}
