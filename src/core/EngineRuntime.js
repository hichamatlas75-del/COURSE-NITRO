/**
 * ASPHALT ROYAL — deterministic browser game runtime.
 * Fixed-step simulation, bounded catch-up, visibility/context suspension and frame telemetry.
 * Rendering remains requestAnimationFrame-driven; gameplay never receives an unbounded frame delta.
 */
export class EngineRuntime {
  constructor({ fixedDelta = 1 / 60, maxFrameDelta = 0.20, maxSubSteps = 5 } = {}) {
    this.fixedDelta = fixedDelta;
    this.maxFrameDelta = maxFrameDelta;
    this.maxSubSteps = maxSubSteps;
    this.accumulator = 0;
    this.lastTime = null;
    this.paused = false;
    this.frame = 0;
    this.simulationSteps = 0;
    this.droppedTime = 0;
    this.fps = 0;
    this.frameMs = 0;
    this._fpsElapsed = 0;
    this._fpsFrames = 0;
    this._boundVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) this.resetClock();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this._boundVisibility);
  }

  resetClock(now = null) {
    this.lastTime = Number.isFinite(now) ? now : null;
    this.accumulator = 0;
  }

  setPaused(value) {
    this.paused = Boolean(value);
    this.accumulator = 0;
    this.lastTime = null;
  }

  /** Advance one display frame. update receives a fixed delta; render receives display delta + interpolation alpha. */
  advance(now, update, render) {
    if (this.paused || (typeof document !== 'undefined' && document.hidden)) {
      this.resetClock(now);
      return { steps: 0, alpha: 0, frameDelta: 0 };
    }

    const rawDelta = this.lastTime === null ? this.fixedDelta : Math.max(0, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const frameDelta = Math.min(rawDelta, this.maxFrameDelta);
    if (rawDelta > this.maxFrameDelta) this.droppedTime += rawDelta - this.maxFrameDelta;
    this.accumulator += frameDelta;

    let steps = 0;
    while (this.accumulator >= this.fixedDelta && steps < this.maxSubSteps) {
      update(this.fixedDelta);
      this.accumulator -= this.fixedDelta;
      steps++;
      this.simulationSteps++;
    }
    if (this.accumulator >= this.fixedDelta) {
      // Avoid a spiral of death after a long stall; retain only a fractional step.
      const retained = this.accumulator % this.fixedDelta;
      this.droppedTime += this.accumulator - retained;
      this.accumulator = retained;
    }

    this.frame++;
    this.frameMs = rawDelta * 1000;
    this._fpsElapsed += rawDelta;
    this._fpsFrames++;
    if (this._fpsElapsed >= 0.5) {
      this.fps = this._fpsFrames / this._fpsElapsed;
      this._fpsElapsed = 0;
      this._fpsFrames = 0;
    }
    const alpha = this.accumulator / this.fixedDelta;
    render(Math.min(frameDelta, 1 / 20), alpha);
    return { steps, alpha, frameDelta };
  }

  getStats() {
    return {
      fps: Math.round(this.fps),
      frameMs: Number(this.frameMs.toFixed(2)),
      fixedDeltaMs: Number((this.fixedDelta * 1000).toFixed(2)),
      simulationSteps: this.simulationSteps,
      droppedTimeSeconds: Number(this.droppedTime.toFixed(3)),
      paused: this.paused
    };
  }

  dispose() {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this._boundVisibility);
    this.paused = true;
    this.accumulator = 0;
  }
}
