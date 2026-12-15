/**
 * ASPHALT ROYAL — 3-Tier Nitro System (NORMAL / PERFECT / ULTIMATE)
 * - NORMAL: Press Nitro when charge >= 15%.
 * - PERFECT: Tap Nitro again while the Perfect Zone timing window is active after Normal Nitro starts!
 * - ULTIMATE: Activate when gauge is at 100% (or double-tap at >= 92%) for maximum shockwave boost!
 */

export class NitroSystem {
  constructor(capacity = 100) {
    this.capacity = capacity;
    this.charge = capacity * 0.45; // Start with 45% nitro for immediate action
    this.activeLevel = 'NONE'; // NONE | NORMAL | PERFECT | ULTIMATE
    this.perfectWindowTimer = 0;
    this.perfectWindowActive = false;
    this.perfectWindowUsed = false;
    this.justTriggeredLevel = null;
  }

  getNormalized() {
    return Math.max(0, Math.min(1, this.charge / this.capacity));
  }

  addCharge(amount) {
    this.charge = Math.min(this.capacity, this.charge + Math.max(0, amount));
  }

  reset(initialRatio = 0.45) {
    this.charge = this.capacity * initialRatio;
    this.activeLevel = 'NONE';
    this.perfectWindowTimer = 0;
    this.perfectWindowActive = false;
    this.perfectWindowUsed = false;
    this.justTriggeredLevel = null;
  }

  /**
   * Updates nitro state each frame.
   * Returns { activeLevel, speedMultiplier, accelMultiplier, triggered }
   */
  update(dt, { pressed, justPressed }) {
    this.justTriggeredLevel = null;

    // Trigger transitions on press
    if (justPressed) {
      if (this.activeLevel === 'NONE') {
        if (this.getNormalized() >= 0.96) {
          this.activeLevel = 'ULTIMATE';
          this.perfectWindowActive = false;
          this.justTriggeredLevel = 'ULTIMATE';
        } else if (this.getNormalized() >= 0.14) {
          this.activeLevel = 'NORMAL';
          this.perfectWindowTimer = 0.95; // Opens perfect timing window briefly
          this.perfectWindowActive = true;
          this.perfectWindowUsed = false;
          this.justTriggeredLevel = 'NORMAL';
        }
      } else if (this.activeLevel === 'NORMAL' && this.perfectWindowActive && !this.perfectWindowUsed) {
        // Player nailed the Perfect Nitro timing zone!
        this.activeLevel = 'PERFECT';
        this.perfectWindowActive = false;
        this.perfectWindowUsed = true;
        this.justTriggeredLevel = 'PERFECT';
      }
    }

    // Update Perfect Nitro timing window
    if (this.activeLevel === 'NORMAL' && this.perfectWindowActive) {
      this.perfectWindowTimer -= dt;
      if (this.perfectWindowTimer <= 0) {
        this.perfectWindowActive = false;
      }
    }

    // Drain nitro while active
    if (this.activeLevel !== 'NONE') {
      const drainRates = {
        NORMAL: 22,
        PERFECT: 28,
        ULTIMATE: 34
      };
      // Normal nitro can be released early; Perfect & Ultimate stay locked on until depleted for dramatic punch
      if (this.activeLevel === 'NORMAL' && !pressed && !this.perfectWindowActive) {
        this.activeLevel = 'NONE';
      } else {
        this.charge = Math.max(0, this.charge - drainRates[this.activeLevel] * dt);
        if (this.charge <= 0.5) {
          this.charge = 0;
          this.activeLevel = 'NONE';
          this.perfectWindowActive = false;
        }
      }
    }

    const multipliers = {
      NONE: { speed: 1.0, accel: 1.0 },
      NORMAL: { speed: 1.18, accel: 1.45 },
      PERFECT: { speed: 1.30, accel: 1.75 },
      ULTIMATE: { speed: 1.44, accel: 2.25 }
    };

    const mult = multipliers[this.activeLevel];
    return {
      activeLevel: this.activeLevel,
      speedMultiplier: mult.speed,
      accelMultiplier: mult.accel,
      triggered: this.justTriggeredLevel,
      perfectWindowActive: this.perfectWindowActive
    };
  }
}
