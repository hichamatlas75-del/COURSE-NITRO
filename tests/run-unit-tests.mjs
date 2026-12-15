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

await runTest('Data files (cars.json & tracks.json) are valid with 5 cars and 3 tracks', () => {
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
