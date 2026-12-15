/**
 * ASPHALT ROYAL — Automated Node.js Unit Test Suite
 * Verifies core logic modules, JSON schemas, PWA config, Nitro tiers, SaveManager,
 * VehicleStats, Checkpoints, Laps, Rankings, and Rapier3D physics initialization.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeEffectiveStats, getUpgradeCost } from '../src/vehicles/VehicleStats.js';
import { NitroSystem } from '../src/vehicles/NitroSystem.js';
import { CheckpointManager } from '../src/racing/CheckpointManager.js';
import { LapManager } from '../src/racing/LapManager.js';
import { RankingManager } from '../src/racing/RankingManager.js';
import { SaveManager } from '../src/progression/SaveManager.js';
import { resolvePath } from '../src/config.js';
import RAPIER from '../vendor/rapier/rapier.mjs';
import { EngineRuntime } from '../src/core/EngineRuntime.js';
import { OpponentAI, AI_PERSONALITIES } from '../src/ai/OpponentAI.js';
import { VehicleController, createPhysicsState, tyreGripCapacity, frictionCircleLimit, estimateYawInertia } from '../src/vehicles/VehicleController.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

console.log('\n=== ASPHALT ROYAL — AUTOMATED CLI UNIT TESTS ===\n');

await runTest('Data files (cars.json & tracks.json) are valid with 7 cars and 3 tracks', () => {
  const cars = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/cars.json'), 'utf8'));
  const tracks = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/tracks.json'), 'utf8'));
  assert.equal(cars.cars.length, 7);
  assert.equal(tracks.tracks.length, 3);
  assert.ok(tracks.careerEvents.length >= 5);
});

await runTest('VehicleStats computes upgrades & progressive upgrade costs', () => {
  const cars = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/cars.json'), 'utf8'));
  const baseStats = computeEffectiveStats(cars.cars[0], { engineLevel: 1, nitroLevel: 1, handlingLevel: 1 });
  const maxStats = computeEffectiveStats(cars.cars[0], { engineLevel: 5, nitroLevel: 5, handlingLevel: 5 });
  assert.ok(maxStats.topSpeedKmh > baseStats.topSpeedKmh);
  assert.ok(maxStats.nitroCapacity > baseStats.nitroCapacity);
  assert.ok(getUpgradeCost(cars.cars[0], 'engine', 3) > getUpgradeCost(cars.cars[0], 'engine', 1));
});

await runTest('NitroSystem supports Normal, Perfect timing window & Ultimate tiers', () => {
  const nitro = new NitroSystem(100);
  nitro.charge = 55;
  let r = nitro.update(0.016, { pressed: true, justPressed: true });
  assert.equal(r.activeLevel, 'NORMAL');
  assert.equal(r.perfectWindowActive, true);

  r = nitro.update(0.05, { pressed: true, justPressed: true });
  assert.equal(r.activeLevel, 'PERFECT');
  assert.ok(r.speedMultiplier > 1.25);

  nitro.reset(1.0);
  r = nitro.update(0.016, { pressed: true, justPressed: true });
  assert.equal(r.activeLevel, 'ULTIMATE');
  assert.ok(r.accelMultiplier >= 2.0);
});

await runTest('CheckpointManager, LapManager & RankingManager track race accurately', () => {
  const cp = new CheckpointManager(12);
  const lap = new LapManager(2);
  const rank = new RankingManager();

  const p = { id: 'player', name: 'YOU', isPlayer: true, trackProgress: 0.98, totalProgress: 0, eliminated: false, totalStuntScore: 500 };
  const ai = { id: 'ai-1', name: 'KAIRO', isPlayer: false, trackProgress: 0.97, totalProgress: 0, eliminated: false, totalStuntScore: 100 };

  cp.registerVehicle(p);
  cp.registerVehicle(ai);
  lap.registerVehicle(p);
  lap.registerVehicle(ai);

  for (let i = 0; i < 12; i++) {
    p.trackProgress = i / 12;
    cp.updateVehicle(p);
  }
  p.trackProgress = 0.03;
  assert.equal(cp.updateVehicle(p), true);

  const lapRes = lap.onLapCrossed(p, 29500);
  assert.equal(lapRes.currentLap, 2);
  assert.equal(lapRes.bestLapMs, 29500);

  const standings = rank.computeRankings([ai, p], 'QUICK_RACE');
  assert.equal(standings[0].id, 'player');
});

await runTest('SaveManager persists, migrates, unlocks cars, upgrades & recovers from bad JSON', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };

  const sm = new SaveManager(mockStorage);
  assert.equal(sm.getCredits(), 5000);
  const buyRes = sm.unlockCar('vortex-r', 4500, '#00a8ff');
  assert.equal(buyRes.ok, true);
  assert.equal(sm.getCredits(), 500);

  const smReload = new SaveManager(mockStorage);
  assert.equal(smReload.isCarUnlocked('vortex-r'), true);
  assert.equal(smReload.getCredits(), 500);

  // Corrupted storage recovery
  mockStorage.setItem('asphalt_royal_save_v1', '{broken-json');
  const smRecovered = new SaveManager(mockStorage);
  assert.equal(smRecovered.getCredits(), 5000);
});

await runTest('Rapier3D vendored WASM physics initializes and steps cleanly', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -28, z: 0 });
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.5, 2), rb);
  world.step();
  assert.ok(rb.translation().y < 5);
  world.free();
});

await runTest('Mobile Auto-Gas & Phone Tilt Sensor steering work accurately', async () => {
  const { InputManager } = await import('../src/core/InputManager.js');
  const input = new InputManager();
  input.configureMobile({ autoGas: true, tiltEnabled: true, tiltSensitivity: 1.0 });

  // Auto-gas accelerates without pressing W/gas, and stops when braking
  let state = input.getDriveInput();
  assert.equal(state.throttle, 1);
  input.setTouchInput('brake', true);
  state = input.getDriveInput();
  assert.equal(state.throttle, 0);
  assert.equal(state.brake, 1);
  input.setTouchInput('brake', false);

  // Tilt left (negative gamma in portrait -> positive steer) & tilt right (positive gamma -> negative steer)
  for (let i = 0; i < 10; i++) input._handleDeviceOrientation({ beta: 0, gamma: -18 });
  state = input.getDriveInput();
  assert.ok(state.steer > 0.4, `Expected positive left steer from left tilt, got ${state.steer}`);

  for (let i = 0; i < 15; i++) input._handleDeviceOrientation({ beta: 0, gamma: 18 });
  state = input.getDriveInput();
  assert.ok(state.steer < -0.4, `Expected negative right steer from right tilt, got ${state.steer}`);
  input.dispose();
});

await runTest('EngineRuntime runs deterministic fixed-step simulation and caps catch-up', () => {
  const engine = new EngineRuntime({ fixedDelta: 1 / 60, maxFrameDelta: 0.2, maxSubSteps: 5 });
  let updates = 0;
  let renders = 0;
  engine.advance(0, () => { updates++; }, () => { renders++; });
  engine.advance(1000 / 60, () => { updates++; }, () => { renders++; });
  assert.equal(updates, 2);
  assert.equal(renders, 2);
  engine.advance(5000, () => { updates++; }, () => { renders++; });
  assert.ok(engine.getStats().droppedTimeSeconds > 0);
  assert.ok(updates <= 7, 'catch-up must remain bounded');
  engine.setPaused(true);
  const before = updates;
  engine.advance(5100, () => { updates++; }, () => { renders++; });
  assert.equal(updates, before, 'paused runtime must not simulate');
  engine.dispose();
});

await runTest('Vehicle tyre model enforces load sensitivity and combined-grip friction circle', () => {
  const normal = tyreGripCapacity(3500, 1.2);
  const overloaded = tyreGripCapacity(7000, 1.2);
  assert.ok(normal > 0);
  assert.ok(overloaded < 7000 * 1.2, 'load sensitivity must reduce ideal linear grip');
  const limited = frictionCircleLimit(800, 800, 1000);
  assert.ok(Math.hypot(limited.longitudinal, limited.lateral) <= 1000.0001);
  assert.ok(Math.abs(estimateYawInertia(1300, 2.7, 1.6) - 1066.25) < 1);
});

await runTest('Vehicle dynamics advances on 120 Hz substeps and responds to throttle and steering', () => {
  const fake = {
    stats: { mass: 1300, maxSpeedMs: 58, accelForce: 12, brakeForce: 22, handling: 78 },
    carConfig: { model: { drivetrain: 'AWD' } },
    position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, yaw: 0, steerAngle: 0,
    nitro: new NitroSystem(100), eliminated: false, syncVisuals() {}
  };
  const dims = { length: 4.4, width: 1.8, frontAxleZ: 1.2, rearAxleZ: -1.2, wheelBase: 2.4, track: 1.6 };
  const wheels = [
    { rest: { x: -0.8, y: 0, z: 1.2 }, front: true, side: -1, radius: 0.34 },
    { rest: { x: 0.8, y: 0, z: 1.2 }, front: true, side: 1, radius: 0.34 },
    { rest: { x: -0.8, y: 0, z: -1.2 }, front: false, side: -1, radius: 0.34 },
    { rest: { x: 0.8, y: 0, z: -1.2 }, front: false, side: 1, radius: 0.34 }
  ];
  createPhysicsState(fake, dims, wheels);
  const controller = new VehicleController();
  controller.setEnvironment({ groundFn: () => ({ dist: 1.66, y: 0, nx: 0, ny: 1, nz: 0, surface: 1 }) });
  for (let i = 0; i < 180; i++) controller.update(fake, { throttle: 1, brake: 0, steer: i < 90 ? 0.35 : -0.25, nitro: false, drift: false }, 1 / 60);
  assert.ok(fake.speedKmh > 15, `expected vehicle to accelerate, got ${fake.speedKmh} km/h`);
  assert.ok(Number.isFinite(fake.yaw) && Number.isFinite(fake.velocity.x));
  assert.ok(Math.abs(fake.yaw) > 0.01, 'steering input must change vehicle heading');
});


await runTest('Opponent AI exposes distinct driver personalities and bounded racing controls', () => {
  const samples = Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2;
    const radius = 90;
    return {
      point: { x: Math.cos(a) * radius, y: 0, z: Math.sin(a) * radius },
      right: { x: Math.cos(a), z: Math.sin(a) },
      tangent: { x: -Math.sin(a), z: Math.cos(a) },
      curvature: 1 / radius
    };
  });
  const track = {
    samples, length: Math.PI * 2 * 90, roadHalf: 9,
    projectPoint: () => ({ index: 0, t: 0, lateralOffset: 0 }),
    getSampleAt: () => samples[1]
  };
  const makeVehicle = (id, x = 0, z = 0) => ({
    id, position: { x, y: 0, z }, velocity: { x: 0, y: 0, z: 28 }, yaw: 0,
    yawRate: 0, stats: { handling: 75, maxSpeedMs: 60 }, dims: { a: 1.3, b: 1.4 },
    nitro: { activeLevel: 'NONE', getNormalized: () => 0.8 },
    totalProgress: 0.1, eliminated: false, finished: false, isAirborne: false,
    setPose(px, py, pz, yaw) { this.position = { x: px, y: py, z: pz }; this.yaw = yaw; }
  });
  const aiVehicle = makeVehicle('ai-1');
  const ai = new OpponentAI(aiVehicle, 'HARD', -2, { index: 0 });
  const controls = ai.computeInput(track, [aiVehicle], makeVehicle('player', 100, 100), 1 / 60);
  assert.ok(controls.throttle >= 0 && controls.throttle <= 1);
  assert.ok(controls.brake >= 0 && controls.brake <= 1);
  assert.ok(controls.steer >= -1 && controls.steer <= 1);
  assert.equal(typeof controls.nitroJustPressed, 'boolean');
  assert.equal(AI_PERSONALITIES.length >= 5, true);
  assert.equal(ai.personality.name, 'ATTACKER');
});

await runTest('PWA manifest.json, sw.js & relative paths are valid for GitHub Pages', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url.startsWith('./'));
  assert.ok(manifest.scope.startsWith('./'));
  assert.ok(fs.existsSync(path.join(rootDir, 'sw.js')));
  assert.ok(fs.existsSync(path.join(rootDir, '.nojekyll')));
  assert.equal(resolvePath('/data/cars.json'), './data/cars.json');
});

console.log(`\nResult: ${passed} passed, ${failed} failed.\n`);
process.exit(failed > 0 ? 1 : 0);
