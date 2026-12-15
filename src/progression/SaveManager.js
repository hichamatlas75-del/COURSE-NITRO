/**
 * ASPHALT ROYAL — LocalStorage Progression & Save Manager
 * Versioned, fault-tolerant persistence for credits, XP, cars, upgrades, records & settings.
 */

import { SAVE_STORAGE_KEY, getDefaultQuality, isMobileDevice } from '../config.js';

export const SAVE_SCHEMA_VERSION = 1;

export function createDefaultSave() {
  const mobile = isMobileDevice();
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: Date.now(),
    profile: {
      driverName: 'ROYAL RACER',
      credits: 5000,
      xp: 0,
      level: 1,
      racesCompleted: 0,
      racesWon: 0,
      totalStuntScore: 0,
      totalDriftMeters: 0
    },
    selectedCarId: 'falcon-gt',
    selectedTrackId: 'tokyo-night',
    selectedMode: 'QUICK_RACE',
    selectedDifficulty: 'NORMAL',
    unlockedCars: ['falcon-gt'],
    unlockedTracks: ['tokyo-night', 'dubai-highway', 'nevada-desert'],
    carCustomizations: {
      'falcon-gt': { color: '#e62429', engineLevel: 1, nitroLevel: 1, handlingLevel: 1 }
    },
    completedCareerEvents: [],
    bestTimes: {}, // { [trackId]: { bestRaceMs, bestLapMs } }
    settings: {
      quality: getDefaultQuality(),
      gfxV2: true,
      masterVolume: 0.75,
      engineVolume: 0.7,
      sfxVolume: 0.85,
      musicVolume: 0.22,
      showMinimap: true,
      cameraMode: 'CHASE', // CHASE | DYNAMIC | HOOD
      touchSteering: 'BUTTONS', // BUTTONS (on-screen left/right) | TILT (phone sensor)
      steerChosen: false,
      autoGas: mobile,
      tiltSensitivity: 1.0
    }
  };
}

export class SaveManager {
  constructor(storage = null) {
    this.storage = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    this.data = this.load();
  }

  load() {
    const fallback = createDefaultSave();
    if (!this.storage) return fallback;
    try {
      const raw = this.storage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return this.migrate(parsed, fallback);
    } catch (err) {
      console.warn('[SaveManager] Corrupted or inaccessible save data, resetting to defaults:', err);
      return fallback;
    }
  }

  migrate(parsed, fallback) {
    if (!parsed || typeof parsed !== 'object') return fallback;
    const merged = {
      ...fallback,
      ...parsed,
      schemaVersion: SAVE_SCHEMA_VERSION,
      profile: { ...fallback.profile, ...(parsed.profile || {}) },
      settings: {
        ...fallback.settings,
        ...(parsed.settings || {}),
        // v2 graphics engine: previous saves move to hardware auto-detection once
        quality: parsed.settings && parsed.settings.gfxV2 ? parsed.settings.quality : 'AUTO',
        // on-screen buttons became the default: older saves (TILT stored as the old default) move to it once,
        // unless the player picked a steering mode themselves
        touchSteering: parsed.settings && parsed.settings.steerChosen ? parsed.settings.touchSteering : 'BUTTONS',
        gfxV2: true
      },
      carCustomizations: {
        ...fallback.carCustomizations,
        ...(parsed.carCustomizations || {})
      },
      bestTimes: { ...(parsed.bestTimes || {}) },
      unlockedCars: Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length > 0
        ? Array.from(new Set(['falcon-gt', ...parsed.unlockedCars]))
        : fallback.unlockedCars,
      unlockedTracks: Array.isArray(parsed.unlockedTracks) && parsed.unlockedTracks.length > 0
        ? Array.from(new Set(['tokyo-night', ...parsed.unlockedTracks]))
        : fallback.unlockedTracks,
      completedCareerEvents: Array.isArray(parsed.completedCareerEvents)
        ? parsed.completedCareerEvents
        : []
    };
    return merged;
  }

  save() {
    this.data.updatedAt = Date.now();
    if (!this.storage) return false;
    try {
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch (err) {
      console.warn('[SaveManager] Failed to persist save data:', err);
      return false;
    }
  }

  reset() {
    this.data = createDefaultSave();
    this.save();
    return this.data;
  }

  getCredits() {
    return this.data.profile.credits;
  }

  addCredits(amount) {
    this.data.profile.credits = Math.max(0, Math.round(this.data.profile.credits + amount));
    this.save();
    return this.data.profile.credits;
  }

  spendCredits(amount) {
    if (amount < 0 || this.data.profile.credits < amount) return false;
    this.data.profile.credits -= Math.round(amount);
    this.save();
    return true;
  }

  addXP(amount) {
    this.data.profile.xp += Math.max(0, Math.round(amount));
    const newLevel = Math.floor(1 + Math.sqrt(this.data.profile.xp / 250));
    const leveledUp = newLevel > this.data.profile.level;
    this.data.profile.level = newLevel;
    this.save();
    return { xp: this.data.profile.xp, level: newLevel, leveledUp };
  }

  isCarUnlocked(carId) {
    return this.data.unlockedCars.includes(carId);
  }

  unlockCar(carId, price, defaultColor = '#e62429') {
    if (this.isCarUnlocked(carId)) return { ok: true, alreadyOwned: true };
    if (!this.spendCredits(price)) return { ok: false, reason: 'INSUFFICIENT_CREDITS' };
    this.data.unlockedCars.push(carId);
    if (!this.data.carCustomizations[carId]) {
      this.data.carCustomizations[carId] = {
        color: defaultColor,
        engineLevel: 1,
        nitroLevel: 1,
        handlingLevel: 1
      };
    }
    this.save();
    return { ok: true, alreadyOwned: false };
  }

  getCarCustomization(carId, defaultColor = '#e62429') {
    if (!this.data.carCustomizations[carId]) {
      this.data.carCustomizations[carId] = {
        color: defaultColor,
        engineLevel: 1,
        nitroLevel: 1,
        handlingLevel: 1
      };
    }
    return this.data.carCustomizations[carId];
  }

  setCarColor(carId, hexColor) {
    const custom = this.getCarCustomization(carId, hexColor);
    custom.color = hexColor;
    this.save();
    return custom;
  }

  upgradeCarStat(carId, statKey, cost, maxLevel = 5) {
    const fieldMap = {
      engine: 'engineLevel',
      nitro: 'nitroLevel',
      handling: 'handlingLevel'
    };
    const field = fieldMap[statKey];
    if (!field) return { ok: false, reason: 'INVALID_STAT' };
    const custom = this.getCarCustomization(carId);
    if (custom[field] >= maxLevel) return { ok: false, reason: 'MAX_LEVEL' };
    if (!this.spendCredits(cost)) return { ok: false, reason: 'INSUFFICIENT_CREDITS' };
    custom[field] += 1;
    this.save();
    return { ok: true, newLevel: custom[field] };
  }

  selectCar(carId) {
    if (!this.isCarUnlocked(carId)) return false;
    this.data.selectedCarId = carId;
    this.save();
    return true;
  }

  recordRaceResult({ trackId, rank, totalRacers, raceTimeMs, bestLapMs, stuntScore, careerEventId }) {
    this.data.profile.racesCompleted += 1;
    if (rank === 1) this.data.profile.racesWon += 1;
    this.data.profile.totalStuntScore += Math.round(stuntScore || 0);

    const isNewRecord = this.updateBestTime(trackId, raceTimeMs, bestLapMs);

    if (careerEventId && rank === 1 && !this.data.completedCareerEvents.includes(careerEventId)) {
      this.data.completedCareerEvents.push(careerEventId);
    }

    // Compute rewards
    const rankFactor = totalRacers > 1 ? Math.max(0.35, 1.15 - (rank - 1) * 0.25) : 0.85;
    const earnedCredits = Math.round(1400 * rankFactor + (stuntScore || 0) * 0.35 + (isNewRecord ? 500 : 0));
    const earnedXp = Math.round(250 * rankFactor + (stuntScore || 0) * 0.1 + (rank === 1 ? 150 : 0));

    this.addCredits(earnedCredits);
    const xpResult = this.addXP(earnedXp);

    return {
      earnedCredits,
      earnedXp,
      isNewRecord,
      level: xpResult.level,
      leveledUp: xpResult.leveledUp
    };
  }

  updateBestTime(trackId, raceTimeMs, bestLapMs) {
    if (!trackId || !raceTimeMs) return false;
    const prev = this.data.bestTimes[trackId] || { bestRaceMs: null, bestLapMs: null };
    let isNewRecord = false;
    if (!prev.bestRaceMs || raceTimeMs < prev.bestRaceMs) {
      prev.bestRaceMs = Math.round(raceTimeMs);
      isNewRecord = true;
    }
    if (bestLapMs && (!prev.bestLapMs || bestLapMs < prev.bestLapMs)) {
      prev.bestLapMs = Math.round(bestLapMs);
    }
    this.data.bestTimes[trackId] = prev;
    this.save();
    return isNewRecord;
  }

  updateSettings(partial) {
    this.data.settings = { ...this.data.settings, ...partial };
    this.save();
    return this.data.settings;
  }
}
