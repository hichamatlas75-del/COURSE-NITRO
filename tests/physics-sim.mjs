/**
 * Headless physics checks for VehicleController (no browser, no THREE).
 * Run: node tests/physics-sim.mjs   → prints metrics and exits 1 on a failed expectation.
 */
import { VehicleController, createPhysicsState, STEP } from '../src/vehicles/VehicleController.js';
import { NitroSystem } from '../src/vehicles/NitroSystem.js';
import { computeEffectiveStats } from '../src/vehicles/VehicleStats.js';
import { readFileSync } from 'node:fs';

const cars = JSON.parse(readFileSync(new URL('../data/cars.json', import.meta.url))).cars;
const failures = [];
const expect = (cond, msg) => { if (!cond) failures.push(msg); console.log(`  [${cond ? 'OK' : 'FAIL'}] ${msg}`); };

function makeCar(cfg) {
  const v = {
    carConfig: cfg,
    stats: computeEffectiveStats(cfg, {}),
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0, steerAngle: 0, driftAngle: 0, isDrifting: false, driftScoreCurrent: 0, driftDistance: 0,
    totalStuntScore: 0, speedMs: 0, speedKmh: 0,
    completeStunt() { const s = this.activeStunt; this.activeStunt = null; return s ? { label: s.type, points: 500 } : null; }
  };
  v.nitro = new NitroSystem(v.stats.nitroCapacity);
  const R = 0.36;
  const dims = { length: 4.7, width: 2.0, height: 1.2, wheelBase: 2.75, track: 1.66, wheelRadius: R, frontAxleZ: 1.42, rearAxleZ: -1.33 };
  const wheels = [];
  for (const front of [true, false]) for (const side of [1, -1]) {
    wheels.push({ front, side, radius: R, rest: { x: side * 0.83, y: R, z: front ? dims.frontAxleZ : dims.rearAxleZ } });
  }
  createPhysicsState(v, dims, wheels);
  return v;
}

const flat = (x, y, z, max) => { const d = y; return d >= -0.5 && d <= max ? { dist: d, y: 0, nx: 0, ny: 1, nz: 0, surface: 1 } : null; };

function run(v, ctrl, input, seconds, each) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    const inp = typeof input === 'function' ? input(i * STEP, v) : input;
    const ev = ctrl.update(v, inp, STEP);
    if (each) each(i * STEP, v, ev);
  }
}

const ctrl = new VehicleController();
ctrl.setEnvironment({ groundFn: flat });

for (const cfg of [cars[0], cars[3], cars[5]]) {
  console.log(`\n== ${cfg.name} (${cfg.stats.topSpeed} km/h, ${cfg.model.drivetrain}) ==`);
  // Settle
  let v = makeCar(cfg);
  v.position.y = 0.05;
  run(v, ctrl, { throttle: 0, brake: 0, steer: 0 }, 1.5);
  const s0 = v.wheelState.map((w) => w.s.toFixed(3)).join(' ');
  console.log(`  rest: y=${v.position.y.toFixed(3)} pitch=${v.pitch.toFixed(4)} s=[${s0}]`);
  expect(Math.abs(v.position.y) < 0.05 && Math.abs(v.pitch) < 0.03, 'settles level on its springs');

  // 0-100 and top speed
  let t100 = null, t200 = null, maxPitch = 0, gears = new Set();
  run(v, ctrl, { throttle: 1, brake: 0, steer: 0 }, 40, (t, car) => {
    if (t100 === null && car.speedKmh >= 100) t100 = t;
    if (t200 === null && car.speedKmh >= 200) t200 = t;
    maxPitch = Math.max(maxPitch, car.pitch);
    gears.add(car.gear);
  });
  const top = v.speedKmh;
  console.log(`  0-100: ${t100?.toFixed(2)} s   0-200: ${t200?.toFixed(2)} s   top: ${top} km/h   squat pitch: ${(maxPitch * 57.3).toFixed(2)}°   gears used: ${[...gears].length}`);
  expect(t100 > 1.8 && t100 < 4.5, '0-100 km/h between 1.8 and 4.5 s');
  expect(Math.abs(top - v.stats.topSpeedKmh) < v.stats.topSpeedKmh * 0.06, `top speed near rated ${v.stats.topSpeedKmh}`);
  expect(gears.size === 7, 'uses 7 gears');

  // Nitro tiers raise the speed
  const peaks = {};
  for (const tier of ['NORMAL', 'ULTIMATE']) {
    const vv = v;
    vv.nitro.charge = vv.nitro.capacity * (tier === "NORMAL" ? 0.9 : 1);
    let pressed = true;
    let peak = 0;
    run(vv, ctrl, (t) => {
      const jp = pressed; pressed = false;
      return { throttle: 1, nitro: tier === 'NORMAL', nitroJustPressed: jp && tier === 'NORMAL' || (tier === 'ULTIMATE' && t < STEP * 1.5) };
    }, 2.6, (t, car) => { peak = Math.max(peak, car.speedKmh); });
    console.log(`  nitro ${tier}: peak ${peak} km/h (base ${top})`);
    peaks[tier] = peak;
    expect(peak > top * (tier === 'NORMAL' ? 1.06 : 1.12), `nitro ${tier} gives a real speed gain`);
    run(vv, ctrl, { throttle: 1 }, 10);
  }
  expect(peaks.ULTIMATE > peaks.NORMAL + 8, 'ULTIMATE nitro is clearly stronger than NORMAL');

  // Braking 200 → 0
  v = makeCar(cfg); v.velocity.z = 200 / 3.6; v.position.y = 0;
  run(v, ctrl, { throttle: 0, brake: 0, steer: 0 }, 1);
  let dist = 0, minPitch = 0; const z0 = v.position.z;
  let tStop = null;
  run(v, ctrl, { throttle: 0, brake: 1, steer: 0 }, 8, (t, car) => { minPitch = Math.min(minPitch, car.pitch); if (tStop === null && car.velocity.z < 0.5) { tStop = t; dist = car.position.z - z0; } });
  console.log(`  brake ~190→0: ${dist.toFixed(1)} m in ${tStop?.toFixed(2)} s, dive ${(minPitch * 57.3).toFixed(2)}°`);
  expect(dist > 40 && dist < 140, 'braking distance plausible (40-140 m)');
  expect(minPitch < -0.005, 'nose dives under braking');

  // Cornering at 120 km/h, half lock
  v = makeCar(cfg); v.velocity.z = 120 / 3.6;
  let rollMax = 0;
  run(v, ctrl, { throttle: 0.55, steer: 0.5 }, 4, (t, car) => { rollMax = Math.max(rollMax, car.roll); });
  const rad = v.speedMs / Math.max(1e-3, Math.abs(v.yawRate));
  console.log(`  corner: speed ${v.speedKmh} km/h radius ${rad.toFixed(1)} m  lat g ${(v.speedMs * v.yawRate / 9.81).toFixed(2)}  body slip ${(v.driftAngle * 57.3).toFixed(1)}°  roll ${(rollMax * 57.3).toFixed(2)}°`);
  expect(v.yawRate > 0.1, 'steer left turns left');
  expect(rollMax > 0.005 && rollMax < 0.12, 'body rolls outward a few degrees');
  expect(!v.isDrifting, 'no spin-out in a normal corner');

  // Drift: handbrake + steer at 140 km/h
  v = makeCar(cfg); v.velocity.z = 140 / 3.6;
  let maxSlip = 0, drifted = 0, ev2 = null;
  run(v, ctrl, (t) => ({ throttle: 0.8, steer: t < 3 ? 0.9 : 0, drift: t < 0.4 }), 5, (t, car, ev) => {
    maxSlip = Math.max(maxSlip, Math.abs(car.driftAngle));
    if (car.isDrifting) drifted += STEP;
    if (ev.driftCompleted) ev2 = ev.driftCompleted;
  });
  console.log(`  drift: max slip ${(maxSlip * 57.3).toFixed(1)}°, drifting ${drifted.toFixed(2)} s, end speed ${v.speedKmh} km/h, ${JSON.stringify(ev2)}`);
  expect(maxSlip > 0.2 && maxSlip < 1.0, 'handbrake drift reaches 12-57° slip');
  expect(drifted > 0.6, 'drift is held for a while');
  expect(Math.abs(v.driftAngle) < 0.2, 'recovers after steering is released');
  expect(ev2 && ev2.score > 120, 'drift is scored');
}

// Ramp: 18° wedge, 14 m long, at 180 km/h → launch + landing
console.log('\n== Ramp launch ==');
{
  const L = 14, H = 14 * Math.tan(18 / 57.3), z0 = 40;
  const ramp = (x, y, z, max) => {
    let gy = 0, nz = 0, ny = 1, surf = 1;
    if (z > z0 && z < z0 + L && Math.abs(x) < 4) { gy = ((z - z0) / L) * H; const a = Math.atan(H / L); ny = Math.cos(a); nz = -Math.sin(a); surf = 3; }
    const d = y - gy;
    return d >= -1.5 && d <= max ? { dist: d, y: gy, nx: 0, ny, nz, surface: surf } : null;
  };
  const c2 = new VehicleController(); c2.setEnvironment({ groundFn: ramp });
  const v = makeCar(cars[0]); v.velocity.z = 180 / 3.6;
  let launched = null, landed = null, maxY = 0, minRoll = 0;
  run(v, c2, { throttle: 1 }, 5, (t, car, ev) => {
    if (ev.launched) launched = { ...ev.launched, t };
    if (ev.landed) landed = { ...ev.landed, t };
    maxY = Math.max(maxY, car.position.y);
  });
  console.log(`  ramp ${H.toFixed(2)} m high: launched=${JSON.stringify(launched)} landed t=${landed?.t?.toFixed(2)} apex=${maxY.toFixed(1)} m, end pitch ${(v.pitch * 57.3).toFixed(1)}°, speed ${v.speedKmh}`);
  expect(launched && maxY > H + 1.5, 'ramp geometry launches the car');
  expect(landed && Math.abs(v.pitch) < 0.1 && Math.abs(v.roll) < 0.1, 'lands upright');
}

// Barrel-roll ramp (surface 5) → full rotation, upright landing
console.log('\n== Barrel roll ramp ==');
{
  const L = 14, H = 14 * Math.tan(20 / 57.3), z0 = 40;
  const ramp = (x, y, z, max) => {
    let gy = 0, nz = 0, ny = 1, surf = 1;
    if (z > z0 && z < z0 + L && Math.abs(x) < 4) { gy = ((z - z0) / L) * H; const a = Math.atan(H / L); ny = Math.cos(a); nz = -Math.sin(a); surf = 5; }
    const d = y - gy;
    return d >= -1.5 && d <= max ? { dist: d, y: gy, nx: 0, ny, nz, surface: surf } : null;
  };
  const c3 = new VehicleController(); c3.setEnvironment({ groundFn: ramp });
  const v = makeCar(cars[1]); v.velocity.z = 200 / 3.6;
  let launched = null, landed = null, maxRoll = 0;
  run(v, c3, { throttle: 1 }, 5, (t, car, ev) => {
    if (ev.launched) launched = ev.launched;
    if (ev.landed) landed = ev.landed;
    maxRoll = Math.max(maxRoll, Math.abs(car.roll));
  });
  console.log(`  launched=${launched?.type} landed=${JSON.stringify(landed?.stunt)} max |roll| during flight ${(maxRoll * 57.3).toFixed(0)}° end roll ${(v.roll * 57.3).toFixed(1)}°`);
  expect(launched?.type === 'BARREL ROLL' && landed?.stunt?.label === 'BARREL ROLL', 'barrel ramp triggers and completes a barrel roll');
  expect(Math.abs(v.roll) < 0.1, 'lands on its wheels after the roll');
}

console.log(`\n${failures.length ? 'FAILED: ' + failures.length : 'ALL PHYSICS CHECKS PASSED'}`);
process.exit(failures.length ? 1 : 0);
