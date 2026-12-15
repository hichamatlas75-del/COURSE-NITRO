/**
 * ASPHALT ROYAL — Procedural Web Audio Engine
 * Zero external audio asset failures; works 100% offline in PWA mode.
 * Synthesizes dynamic engine RPM, nitro afterburner, drift tire screech, collisions, jumps & UI SFX.
 */

import { isMobileDevice } from '../config.js';

export class AudioManager {
  constructor(settings = {}) {
    // phone speakers cannot reproduce the engine's low firing frequencies: louder and brighter there
    this.mobile = isMobileDevice();
    this.engineBoost = this.mobile ? 2.4 : 1.5;
    this.filterFloor = this.mobile ? 900 : 520;
    this.ctx = null;
    this.masterGain = null;
    this.engineGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicVolume = settings.musicVolume ?? 0.22;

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
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.ratio.value = 8;
      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.masterGain);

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
    const ctx = this.ctx;
    const noiseBuffer = this._createNoiseBuffer(2);
    const noise = () => { const n = ctx.createBufferSource(); n.buffer = noiseBuffer; n.loop = true; n.start(); return n; };

    // ---- Engine: firing-frequency oscillator with a rich custom harmonic spectrum + sub octave + intake noise,
    // soft-clipped for grit and low-passed by throttle/RPM (on-load bark vs off-load burble)
    const harm = [0, 1, 0.62, 0.48, 0.33, 0.28, 0.16, 0.14, 0.09, 0.07, 0.05, 0.04];
    const real = new Float32Array(harm.length), imag = new Float32Array(harm.map((a, i) => (i % 2 ? a : a * 0.8)));
    const wave = ctx.createPeriodicWave(real, imag);
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.setPeriodicWave(wave);
    this.engineOsc1.frequency.value = 60;
    this.engineOsc2 = ctx.createOscillator(); // sub octave (crank rumble)
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 30;
    this.engineOsc3 = ctx.createOscillator(); // slightly detuned layer (cylinder-to-cylinder roughness)
    this.engineOsc3.setPeriodicWave(wave);
    this.engineOsc3.frequency.value = 60.7;
    const g1 = ctx.createGain(); g1.gain.value = 0.55;
    const g2 = ctx.createGain(); g2.gain.value = this.mobile ? 0.18 : 0.5; // sub octave is inaudible on a phone
    const g3 = ctx.createGain(); g3.gain.value = 0.3;
    this.engineShaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
    this.engineShaper.curve = curve;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 600;
    this.engineFilter.Q.value = 1.6;
    this.engineOsc1.connect(g1); this.engineOsc2.connect(g2); this.engineOsc3.connect(g3);
    g1.connect(this.engineShaper); g2.connect(this.engineShaper); g3.connect(this.engineShaper);
    this.engineShaper.connect(this.engineFilter);
    // presence: lift the upper harmonics (the part small speakers can play)
    this.enginePresence = ctx.createBiquadFilter();
    this.enginePresence.type = 'highshelf';
    this.enginePresence.frequency.value = 350;
    this.enginePresence.gain.value = this.mobile ? 14 : 4;
    this.engineFilter.connect(this.enginePresence);
    this.enginePresence.connect(this.engineGain);
    // intake / induction noise follows RPM
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.frequency.value = 800;
    this.intakeFilter.Q.value = 0.9;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    noise().connect(this.intakeFilter);
    this.intakeFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.engineGain);
    // turbo whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 2400;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineGain);
    [this.engineOsc1, this.engineOsc2, this.engineOsc3, this.turboOsc].forEach((o) => o.start());

    // ---- Tyres: squeal (band-passed noise with slow wobble)
    const squealBp = ctx.createBiquadFilter();
    squealBp.type = 'bandpass';
    squealBp.frequency.value = 1350;
    squealBp.Q.value = 7;
    this.squealFilter = squealBp;
    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;
    noise().connect(squealBp);
    squealBp.connect(this.driftGain);
    this.driftGain.connect(this.sfxGain);

    // ---- Wind / road rumble
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise().connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);

    // ---- Brake hiss
    this.brakeFilter = ctx.createBiquadFilter();
    this.brakeFilter.type = 'highpass';
    this.brakeFilter.frequency.value = 2500;
    this.brakeGain = ctx.createGain();
    this.brakeGain.gain.value = 0;
    noise().connect(this.brakeFilter);
    this.brakeFilter.connect(this.brakeGain);
    this.brakeGain.connect(this.sfxGain);

    // ---- Nitro jet
    this.nitroFilter = ctx.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 520;
    this.nitroFilter.Q.value = 1.2;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    noise().connect(this.nitroFilter);
    this.nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.sfxGain);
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
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.musicVolume, now, 0.25);
  }

  /** Original, lightweight synth soundtrack. No external files; works offline in the PWA. */
  startMusic() {
    if (!this.ctx || !this.musicGain || this.musicTimer) return;
    const ctx = this.ctx;
    this.musicGain.gain.setTargetAtTime(this.musicVolume, ctx.currentTime, 0.8);
    const scale = [0, 3, 7, 10, 7, 3, 5, 10, 12, 10, 7, 3, 2, 5, 9, 5];
    const root = 55; // A1 foundation, notes form a minor cinematic racing motif
    const playStep = () => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.musicGain) return;
      const now = ctx.currentTime;
      const semitone = scale[this.musicStep % scale.length];
      this.musicStep++;
      const freq = root * Math.pow(2, semitone / 12);
      const osc = ctx.createOscillator();
      const tone = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 2, now);
      filter.type = 'lowpass'; filter.frequency.value = 1250;
      tone.gain.setValueAtTime(0.0001, now);
      tone.gain.exponentialRampToValueAtTime(0.11, now + 0.035);
      tone.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(filter); filter.connect(tone); tone.connect(this.musicGain);
      osc.start(now); osc.stop(now + 0.45);
      // Soft bass pulse every four beats adds momentum without masking engine/SFX.
      if (this.musicStep % 4 === 1) {
        const bass = ctx.createOscillator(); const bg = ctx.createGain();
        bass.type = 'sine'; bass.frequency.value = root / 2;
        bg.gain.setValueAtTime(0.0001, now); bg.gain.exponentialRampToValueAtTime(0.13, now + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
        bass.connect(bg); bg.connect(this.musicGain); bass.start(now); bass.stop(now + 0.34);
      }
    };
    playStep();
    this.musicTimer = setInterval(playStep, 360);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  startEngine() {
    this.init();
    this.running = true;
    this.startMusic();
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.14 * this.engineBoost, this.ctx.currentTime, 0.12);
    }
  }

  stopEngine() {
    this.running = false;
    this.stopMusic();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const g of [this.engineGain, this.driftGain, this.nitroGain, this.windGain, this.brakeGain]) if (g) g.gain.setTargetAtTime(0, now, 0.08);
  }

  /**
   * Driven by the real drivetrain: rpm (idle..8200), gear, throttle, tyre slip, braking, airborne.
   * Firing frequency of a V8: rpm / 60 × 4 pulses per revolution.
   */
  updateVehicleAudio({ speedKmh = 0, throttle = 0, isDrifting = false, nitroState = 'NONE', rpm = 900, gear = 0, tyreSlip = 0, isAirborne = false, isBraking = false }) {
    if (!this.ctx || !this.running) return;
    const now = this.ctx.currentTime;
    const r = Math.min(1, Math.max(0, (rpm - 900) / 7300));
    const fire = (rpm / 60) * 4;
    const load = Math.max(throttle, nitroState !== 'NONE' ? 1 : 0);
    if (this._ducked > now) return this._updateNonEngine(now, speedKmh, isDrifting, tyreSlip, isAirborne, isBraking, nitroState);
    this.engineOsc1.frequency.setTargetAtTime(fire, now, 0.025);
    this.engineOsc3.frequency.setTargetAtTime(fire * 1.012, now, 0.025);
    this.engineOsc2.frequency.setTargetAtTime(fire / 2, now, 0.025);
    this.engineFilter.frequency.setTargetAtTime(this.filterFloor + r * 2600 * (0.45 + load * 0.55), now, 0.04);
    this.engineGain.gain.setTargetAtTime(this.engineVolume * this.engineBoost * (0.1 + load * 0.1 + r * 0.06), now, 0.05);
    this.intakeFilter.frequency.setTargetAtTime(500 + r * 2200, now, 0.05);
    this.intakeGain.gain.setTargetAtTime(load * (0.05 + r * 0.12), now, 0.05);
    this.turboOsc.frequency.setTargetAtTime(1800 + r * 2600, now, 0.15);
    this.turboGain.gain.setTargetAtTime(load * r * 0.012, now, 0.25);
    this._updateNonEngine(now, speedKmh, isDrifting, tyreSlip, isAirborne, isBraking, nitroState);
  }

  _updateNonEngine(now, speedKmh, isDrifting, tyreSlip, isAirborne, isBraking, nitroState) {
    const v = Math.min(1, speedKmh / 320);
    const slip = isAirborne ? 0 : Math.max(isDrifting ? 0.75 : 0, tyreSlip);
    const squeal = speedKmh > 30 && slip > 0.3 ? Math.min(0.2, (slip - 0.3) * 0.32) : 0;
    this.driftGain.gain.setTargetAtTime(squeal, now, 0.06);
    this.squealFilter.frequency.setTargetAtTime(1150 + Math.sin(now * 7) * 120 + slip * 300, now, 0.05);
    this.windFilter.frequency.setTargetAtTime(250 + v * 1400, now, 0.2);
    this.windGain.gain.setTargetAtTime(v * v * (isAirborne ? 0.16 : 0.1), now, 0.2);
    this.brakeGain.gain.setTargetAtTime(isBraking && speedKmh > 40 && !isAirborne ? 0.03 * v + 0.01 : 0, now, 0.05);
    const nitro = { NORMAL: [0.2, 550], PERFECT: [0.27, 780], ULTIMATE: [0.36, 1050] }[nitroState] || [0, 500];
    this.nitroGain.gain.setTargetAtTime(nitro[0], now, 0.05);
    this.nitroFilter.frequency.setTargetAtTime(nitro[1], now, 0.06);
  }

  /** Gear change: torque cut (engine dip) and, on upshifts at load, an exhaust crackle. */
  playShift(dir = 'up', throttle = 1) {
    if (!this.ctx || !this.running) return;
    const now = this.ctx.currentTime;
    this._ducked = now + 0.09;
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.05, now, 0.015);
    this.engineGain.gain.setTargetAtTime(this.engineVolume * 0.2 * this.engineBoost, now + 0.1, 0.04);
    if (dir === 'up' && throttle > 0.5) this._crackle(now + 0.02, 3);
    if (dir === 'down') this._crackle(now, 2);
  }

  _crackle(t0, pops) {
    for (let i = 0; i < pops; i++) {
      const t = t0 + i * (0.035 + Math.random() * 0.03);
      const src = this.ctx.createBufferSource();
      src.buffer = this._popBuffer || (this._popBuffer = this._createNoiseBuffer(0.05));
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 300 + Math.random() * 500;
      bp.Q.value = 1.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(bp); bp.connect(g); g.connect(this.sfxGain);
      src.start(t); src.stop(t + 0.05);
    }
  }

  /** Suspension thump + body rattle on landing. */
  playLanding(impact = 0.5) {
    if (!this.init() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const k = Math.min(1, Math.max(0.2, impact));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.25);
    g.gain.setValueAtTime(0.5 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(now); osc.stop(now + 0.32);
    const src = this.ctx.createBufferSource();
    src.buffer = this._popBuffer || (this._popBuffer = this._createNoiseBuffer(0.05));
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.25 * k, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(lp); lp.connect(ng); ng.connect(this.sfxGain);
    src.start(now); src.stop(now + 0.13);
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
    const k = Math.min(1, Math.max(0.15, intensity));
    const src = this.ctx.createBufferSource();
    src.buffer = this._createNoiseBuffer(0.3);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, now);
    lp.frequency.exponentialRampToValueAtTime(300, now + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45 * k, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(lp); lp.connect(g); g.connect(this.sfxGain);
    src.start(now); src.stop(now + 0.3);
    for (const f of [612, 1377]) { // inharmonic panel ring
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f * (0.9 + Math.random() * 0.2);
      og.gain.setValueAtTime(0.06 * k, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      o.connect(og); og.connect(this.sfxGain);
      o.start(now); o.stop(now + 0.36);
    }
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
