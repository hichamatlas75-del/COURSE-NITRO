/**
 * ASPHALT ROYAL — Lap & Best Lap Timing Manager
 */

export class LapManager {
  constructor(totalLaps = 3) {
    this.totalLaps = Math.max(1, totalLaps);
    this.lapData = new Map();
  }

  registerVehicle(vehicle) {
    this.lapData.set(vehicle.id, {
      currentLap: 1,
      lapStartMs: 0,
      bestLapMs: null,
      finished: false,
      finishTimeMs: null
    });
    vehicle.lap = 1;
    vehicle.finished = false;
    vehicle.finishTimeMs = null;
  }

  onLapCrossed(vehicle, raceElapsedMs) {
    const data = this.lapData.get(vehicle.id);
    if (!data || data.finished) return { finished: false, lapTimeMs: 0 };

    const lapTimeMs = raceElapsedMs - data.lapStartMs;
    if (!data.bestLapMs || lapTimeMs < data.bestLapMs) {
      data.bestLapMs = lapTimeMs;
    }
    data.lapStartMs = raceElapsedMs;

    if (data.currentLap >= this.totalLaps) {
      data.finished = true;
      data.finishTimeMs = raceElapsedMs;
      vehicle.finished = true;
      vehicle.finishTimeMs = raceElapsedMs;
      return { finished: true, lapTimeMs, bestLapMs: data.bestLapMs };
    }

    data.currentLap += 1;
    vehicle.lap = data.currentLap;
    return { finished: false, lapTimeMs, currentLap: data.currentLap, bestLapMs: data.bestLapMs };
  }

  getBestLapMs(vehicleId) {
    return this.lapData.get(vehicleId)?.bestLapMs || null;
  }
}
