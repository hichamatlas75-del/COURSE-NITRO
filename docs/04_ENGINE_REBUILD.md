# ASPHALT ROYAL — Engine runtime reinforcement (v2.0.3)

## Scope

This delivery strengthens the browser game runtime and simulation scheduling. It does **not** claim to replace Three.js or Rapier with a different commercial game engine, and it does not claim AAA visual quality. The existing Three.js renderer, Rapier query/collision world and custom arcade vehicle dynamics remain in place.

## Changes

### 1. Deterministic runtime scheduler

Added `src/core/EngineRuntime.js`:

- Fixed simulation step: 1/60 second.
- Rendering remains driven by `requestAnimationFrame`.
- Frame delta is clamped to 200 ms.
- At most five simulation catch-up steps are executed per display frame.
- Excess accumulated time is discarded and counted to avoid a spiral of death.
- Simulation is suspended while the document is hidden or WebGL context is lost.
- Runtime telemetry exposes FPS, frame time, simulation step count and dropped time.

### 2. Game integration

`src/core/Game.js` now delegates simulation timing to `EngineRuntime`. Race and garage updates receive a stable fixed delta instead of an arbitrary display-frame delta. Input is sampled on simulation ticks so edge-triggered Nitro actions remain deterministic.

The browser debug handle `window.__ASPHALT_ROYAL__` now exposes `getDiagnostics()` with runtime, renderer, physics and race-state diagnostics.

### 3. WebGL lifecycle

The game runtime pauses when the renderer reports context loss and resumes after the context-restored event. This prevents the simulation from continuing to consume time while the GPU context is unavailable.

### 4. PWA cache

- App version advanced to `2.0.3`.
- Service-worker cache advanced to `asphalt-royal-v2.0.3`.
- `EngineRuntime.js` added to the core offline asset list.

## Validation performed

Command: `node tests/run-unit-tests.mjs`

Result: **9 passed, 0 failed**.

The suite includes a new deterministic runtime test covering fixed-step updates, bounded catch-up, dropped-time accounting and pause behavior.

Syntax checks passed for:

- `src/core/Game.js`
- `src/core/EngineRuntime.js`
- `src/vehicles/VehicleController.js`
- `src/racing/RaceManager.js`

## Known limitations

- This is a runtime and simulation-scheduling reinforcement, not a full rewrite of the rendering engine.
- No browser-based visual/performance benchmark was run in this environment.
- No claim is made about measured FPS on the user's PC or phone.
- Existing vehicle dynamics and track geometry remain subject to further handling and visual QA.
