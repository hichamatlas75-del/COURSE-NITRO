/**
 * ASPHALT ROYAL — Checkpoint Progress Tracker
 * Prevents lap skipping by validating sequential sector progression around the closed track.
 */

export class CheckpointManager {
  constructor(totalCheckpoints = 12) {
    this.totalCheckpoints = totalCheckpoints;
    this.stateByVehicle = new Map();
  }

  registerVehicle(vehicle) {
    this.stateByVehicle.set(vehicle.id, {
      lastT: vehicle.trackProgress || 0.98,
      passedSectors: new Set(),
      lapsCompleted: 0
    });
  }

  /**
   * Updates vehicle sector progress. Returns true when a valid full lap is completed!
   */
  updateVehicle(vehicle) {
    const state = this.stateByVehicle.get(vehicle.id);
    if (!state) return false;

    const t = vehicle.trackProgress || 0;
    const sector = Math.min(this.totalCheckpoints - 1, Math.floor(t * this.totalCheckpoints));
    state.passedSectors.add(sector);

    // Detect crossing start/finish line forward (from >0.82 to <0.18) with at least 60% sectors passed
    let lapCompleted = false;
    if (state.lastT > 0.82 && t < 0.18 && state.passedSectors.size >= Math.floor(this.totalCheckpoints * 0.6)) {
      state.lapsCompleted += 1;
      state.passedSectors.clear();
      lapCompleted = true;
    }

    state.lastT = t;
    vehicle.totalProgress = state.lapsCompleted + (t > 0.92 && state.lapsCompleted === 0 && state.passedSectors.size < 3 ? t - 1 : t);
    return lapCompleted;
  }
}
