/**
 * ASPHALT ROYAL — Premium arcade vehicle dynamics (fixed 120 Hz step, no THREE dependency → unit-testable).
 *
 * Model
 *  - Sprung chassis with 3 DOF (heave / pitch / roll) on 4 raycast spring-dampers (Rapier static colliders).
 *    Tyre loads come from the springs, so weight transfer, squat, dive and body roll are emergent.
 *  - Planar bicycle model with slip angles and a Pacejka-like lateral curve (peak ≈ 8°, falls off after),
 *    friction circle per axle (power oversteer on RWD), traction-limited drive, ABS-style brake limit.
 *  - Engine: torque curve, 7 automatic gears with shift cut, rev limiter, engine braking.
 *  - Arcade layer: speed-dependent steering lock, drift assist (holds a target body-slip from the stick),
 *    stability assist, slope gravity, ramp launches emerging from geometry (bump-stop velocity transfer),
 *    scripted stunt rotations that always land (barrel roll / flat spin), self-righting in the air.
 *  - Nitro tiers multiply both the drive force and the top speed (real speed change, not a visual).
 *
 * Conventions: +Z forward, +Y up, +X = car's LEFT. yaw > 0 turns left, steer +1 = left.
 * pitch > 0 = nose up, roll > 0 = left side up.
 */

export const STEP = 1 / 120;
const MAX_STEPS = 8;
const GEAR_TOP = [0.25, 0.38, 0.51, 0.63, 0.75, 0.875, 1.0]; // fraction of base top speed at redline
const GEAR_PULL = [1.0, 0.86, 0.75, 0.66, 0.58, 0.51, 0.45];
const IDLE_RPM = 900;
const REDLINE = 8200;
const SURFACE_GRIP = { 1: 1.0, 2: 0.96, 3: 1.0, 4: 0.62, 5: 1.0 };
export const SURFACE_BARREL = 5;
const NITRO_THRUST = { NORMAL: 3.5, PERFECT: 5.5, ULTIMATE: 8.5 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const tyreCurve = (alpha) => Math.sin(1.5 * Math.atan(11 * alpha)); // smooth arcade Pacejka approximation

/** Load-sensitive tyre capacity. Tyres gain less grip per extra newton as load rises. */
export function tyreGripCapacity(normalLoad, friction, referenceLoad = 3500) {
  if (!(normalLoad > 0) || !(friction > 0)) return 0;
  const loadFactor = clamp((normalLoad / referenceLoad) ** -0.08, 0.82, 1.08);
  return normalLoad * friction * loadFactor;
}

/** Combined longitudinal/lateral tyre-force limit (friction circle). */
export function frictionCircleLimit(longitudinal, lateral, capacity) {
  if (!(capacity > 0)) return { longitudinal: 0, lateral: 0 };
  const magnitude = Math.hypot(longitudinal, lateral);
  if (magnitude <= capacity) return { longitudinal, lateral };
  const scale = capacity / magnitude;
  return { longitudinal: longitudinal * scale, lateral: lateral * scale };
}

/** Approximate yaw inertia of a rectangular vehicle footprint around its centre of mass. */
export function estimateYawInertia(mass, wheelBase, trackWidth) {
  return Math.max(1, mass * (wheelBase * wheelBase + trackWidth * trackWidth) / 12);
}

/** Builds the physics state for a vehicle from its rig dims + wheel rest positions. */
export function createPhysicsState(vehicle, dims, wheels) {
  const m = vehicle.stats.mass;
  const sag = 0.1;
  const travelUp = 0.12;
  const k = (m * 22) / (4 * sag); // ~2.4 Hz heave
  const cgZ = (dims.frontAxleZ + dims.rearAxleZ) / 2;
  vehicle.susp = { sStatic: travelUp, sFree: travelUp + sag, sMax: travelUp + sag + 0.04, k, c: m * 2.9 };
  vehicle.dims = {
    ...dims,
    cgZ,
    a: dims.frontAxleZ - cgZ,
    b: cgZ - dims.rearAxleZ,
    hcg: 0.44,
    halfWidth: dims.width / 2,
    halfLength: dims.length / 2
  };
  vehicle.wheelState = wheels.map((w) => ({
    x: w.rest.x,
    z: w.rest.z,
    yMount: w.rest.y + travelUp,
    front: w.front,
    side: w.side,
    radius: w.radius,
    s: travelUp,
    sPrev: travelUp,
    contact: false,
    load: 0,
    surface: 1,
    omega: 0,
    spin: 0,
    slip: 0
  }));
  resetDynamics(vehicle);
}

export function resetDynamics(v) {
  v.pitch = 0; v.roll = 0;
  v.yawRate = 0; v.pitchRate = 0; v.rollRate = 0;
  v.gear = 0; v.rpm = IDLE_RPM; v.shiftTimer = 0; v.lastShift = null;
  v.handbrake = false; v.absActive = false; v.tractionControlActive = false; v._driftMode = false; v._driftDir = 0; v.wheelspin = 0; v.tyreSlip = 0;
  v._acc = 0; v._driftHold = 0; v._wasGrounded = true; v._landImpact = 0;
  v.isAirborne = false; v.airTime = 0; v.activeStunt = null;
  if (v.wheelState) for (const w of v.wheelState) { w.s = w.sPrev = v.susp.sStatic; w.contact = false; w.load = 0; w.omega = 0; }
}

// small allocation-free helpers -------------------------------------------------------------
function bodyToWorld(v, lx, ly, lz, out) {
  // R = Ry(yaw) * Rx(-pitch) * Rz(roll)   (three.js Euler order 'YXZ' with x = -pitch)
  const cr = Math.cos(v.roll), sr = Math.sin(v.roll);
  const cp = Math.cos(-v.pitch), sp = Math.sin(-v.pitch);
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
  // Rz
  let x = lx * cr - ly * sr;
  let y = lx * sr + ly * cr;
  let z = lz;
  // Rx
  const y2 = y * cp - z * sp;
  const z2 = y * sp + z * cp;
  y = y2; z = z2;
  // Ry
  out.x = x * cy + z * sy + v.position.x;
  out.y = y + v.position.y;
  out.z = -x * sy + z * cy + v.position.z;
  return out;
}

export class VehicleController {
  constructor() {
    this.physicsWorld = null;
    this.track = null;
    this._p = { x: 0, y: 0, z: 0 };
    this._flatHit = { dist: 0, y: 0, nx: 0, ny: 1, nz: 0, surface: 1 };
  }

  /** physicsWorld: Rapier query world (may be null); track: fallback height source (projectPoint). */
  setEnvironment({ physicsWorld = null, track = null, groundFn = null } = {}) {
    this.physicsWorld = physicsWorld;
    this.track = track;
    this.groundFn = groundFn;
  }

  _ground(x, y, z, maxDist) {
    if (this.groundFn) return this.groundFn(x, y, z, maxDist);
    if (this.physicsWorld && this.physicsWorld.ready) {
      const hit = this.physicsWorld.raycastDown(x, y, z, maxDist);
      if (hit || this.physicsWorld.hasStaticGeometry) return hit;
    }
    if (this.track) {
      const h = this.track.heightAt ? this.track.heightAt(x, z) : this.track.projectPoint({ x, y, z }).point.y;
      const d = y - h;
      if (d < -0.5 || d > maxDist) return null;
      const f = this._flatHit;
      f.dist = d; f.y = h;
      return f;
    }
    return null;
  }

  /**
   * Advances one vehicle by dt (sub-stepped at 120 Hz).
   * Returns { nitroTriggered, driftCompleted, launched, landed, shift }.
   */
  update(vehicle, input, dt) {
    const events = { nitroTriggered: null, driftCompleted: null, launched: null, landed: null, shift: null };
    const frameDt = Math.min(dt, 0.1);

    const nitroResult = vehicle.nitro.update(frameDt, {
      pressed: Boolean(input.nitro) && !vehicle.eliminated,
      justPressed: Boolean(input.nitroJustPressed) && !vehicle.eliminated
    });
    if (nitroResult.triggered) events.nitroTriggered = nitroResult.triggered;
    vehicle._nitro = nitroResult;

    const inp = vehicle.eliminated
      ? { throttle: 0, brake: 0, steer: 0, drift: false }
      : input;

    vehicle._acc = (vehicle._acc || 0) + frameDt;
    let n = Math.floor(vehicle._acc / STEP);
    if (n > MAX_STEPS) { n = MAX_STEPS; vehicle._acc = 0; } else vehicle._acc -= n * STEP;
    for (let i = 0; i < n; i++) this._step(vehicle, inp, nitroResult, STEP, events);

    vehicle.speedMs = Math.hypot(vehicle.velocity.x, vehicle.velocity.z);
    vehicle.speedKmh = Math.round(vehicle.speedMs * 3.6);

    // Drift scoring (per frame)
    if (vehicle.isDrifting) {
      const meters = vehicle.speedMs * frameDt;
      vehicle.driftDistance += meters;
      vehicle.driftScoreCurrent += meters * 14 * (1 + Math.min(1, Math.abs(vehicle.driftAngle)));
      vehicle.nitro.addCharge(frameDt * (14 + 26 * Math.min(1, Math.abs(vehicle.driftAngle) / 0.5)));
    } else if (vehicle.driftScoreCurrent > 0) {
      if (vehicle.driftScoreCurrent >= 120) {
        const score = Math.round(vehicle.driftScoreCurrent);
        vehicle.totalStuntScore += score;
        events.driftCompleted = { score, meters: Math.round(vehicle.driftDistance) };
      }
      vehicle.driftScoreCurrent = 0;
      vehicle.driftDistance = 0;
    }
    // Slipstream-free passive charge at very high speed
    if (vehicle.speedKmh > 230 && nitroResult.activeLevel === 'NONE') vehicle.nitro.addCharge(frameDt * 3.2);

    if (vehicle.syncVisuals) vehicle.syncVisuals(frameDt);
    return events;
  }

  _step(v, input, nitro, h, events) {
    const st = v.stats;
    const m = st.mass;
    const g = 22;
    const D = v.dims;
    const S = v.susp;
    const handling = st.handling / 100;
    const throttleIn = clamp(input.throttle || 0, 0, 1);
    const brakeIn = clamp(input.brake || 0, 0, 1);
    const steerIn = clamp(input.steer || 0, -1, 1);

    // ---------------- suspension (raycasts) ----------------
    let Fz = 0, Ff = 0, Fr = 0, tP = 0, tR = 0;
    let exF = 0, exR = 0, exL = 0, exRt = 0;
    let contacts = 0, nx = 0, ny = 0, nz = 0, gripSum = 0, barrel = false, rampContact = false;
    const p = this._p;
    for (const w of v.wheelState) {
      bodyToWorld(v, w.x, w.yMount, w.z, p);
      const lift = 1.2;
      const hit = this._ground(p.x, p.y + lift, p.z, lift + S.sMax + w.radius);
      let s = S.sMax;
      w.contact = false;
      w.load = 0;
      if (hit) {
        const sRaw = hit.dist - lift - w.radius;
        if (sRaw < S.sMax) {
          w.contact = true;
          s = Math.max(0, sRaw);
          const ex = Math.max(0, -sRaw);
          if (w.front) exF = Math.max(exF, ex); else exR = Math.max(exR, ex);
          if (w.side > 0) exL = Math.max(exL, ex); else exRt = Math.max(exRt, ex);
          const sRate = (s - w.sPrev) / h;
          const F = Math.max(0, S.k * (S.sFree - s) - S.c * sRate);
          w.load = F;
          w.surface = hit.surface || 1;
          Fz += F;
          if (w.front) Ff += F; else Fr += F;
          tP += F * (w.z - D.cgZ);
          tR += F * w.x;
          contacts++;
          nx += hit.nx; ny += hit.ny; nz += hit.nz;
          gripSum += SURFACE_GRIP[w.surface] || 1;
          if (w.surface === SURFACE_BARREL) barrel = true;
          if (w.surface === 3 || w.surface === SURFACE_BARREL) rampContact = true;
        }
      }
      if (!w.contact) s = lerp(w.s, S.sMax, Math.min(1, h * 12));
      w.sPrev = s;
      w.s = s;
    }
    const grounded = contacts > 0;

    // ---------------- planar dynamics ----------------
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    let u = v.velocity.x * sy + v.velocity.z * cy; // forward
    let wl = v.velocity.x * cy - v.velocity.z * sy; // leftward
    let r = v.yawRate;

    const baseVmax = st.maxSpeedMs;
    const vmax = baseVmax * nitro.speedMultiplier;
    const nitroOn = nitro.activeLevel !== 'NONE';

    // Steering: speed-sensitive lock, faster response with handling
    const steerRate = 7 + handling * 5;
    v.steerAngle = lerp(v.steerAngle, steerIn, Math.min(1, h * steerRate));
    const lockBase = lerp(0.5, 0.075, clamp(Math.abs(u) / 70, 0, 1)) * (0.85 + handling * 0.3);
    const lock = v.isDrifting ? lockBase * 1.6 : lockBase;
    const delta = v.steerAngle * lock;
    v.steerRad = delta;

    // Gearbox / engine
    const absU = Math.abs(u);
    if (v.shiftTimer > 0) v.shiftTimer -= h;
    const gearTop = baseVmax * GEAR_TOP[v.gear];
    let rpm = IDLE_RPM + (REDLINE - IDLE_RPM) * clamp(absU / gearTop, 0, 1.04);
    const wantDrive = throttleIn > 0.05 || nitroOn;
    if (v.shiftTimer <= 0) {
      if (v.gear < GEAR_TOP.length - 1 && rpm > REDLINE * 0.97 && wantDrive && u > 0) {
        v.gear++; v.shiftTimer = 0.14; events.shift = 'up'; v.lastShift = 'up';
      } else if (v.gear > 0 && absU < baseVmax * GEAR_TOP[v.gear - 1] * 0.72) {
        v.gear--; v.shiftTimer = 0.1; events.shift = 'down'; v.lastShift = 'down';
      }
    }
    rpm = IDLE_RPM + (REDLINE - IDLE_RPM) * clamp(absU / (baseVmax * GEAR_TOP[v.gear]), 0, 1.04);
    if (!grounded) rpm = lerp(v.rpm, wantDrive ? REDLINE : IDLE_RPM + 1500, Math.min(1, h * 4));
    v.rpm = rpm;
    v.throttle = throttleIn;

    v.isBraking = brakeIn > 0.1 && u > 1;
    const handbrake = Boolean(input.drift) || (brakeIn > 0.5 && Math.abs(steerIn) > 0.6 && u > 28);
    if (handbrake && grounded && u > 16 && Math.abs(steerIn) > 0.2) {
      v._driftHold = 0.3;
      v._driftMode = true;
      v._driftDir = Math.sign(steerIn);
    } else v._driftHold = Math.max(0, v._driftHold - h);
    // Drift mode lasts while the player keeps steering into the slide (Asphalt-style)
    if (v._driftMode && (u < 12 || !grounded && v.airTime > 0.5 || (v._driftHold <= 0 && steerIn * v._driftDir < 0.25))) v._driftMode = false;
    v.handbrake = handbrake;

    if (grounded) {
      const gripAvg = gripSum / contacts;
      const mu = (1.25 + handling * 0.45) * gripAvg;
      // Mild load sensitivity prevents unrealistic grip gains during weight transfer.
      const frontShare = clamp(D.b / D.wheelBase, 0.42, 0.62);
      const rearShareLoad = 1 - frontShare;
      const muF = mu * clamp((Ff / Math.max(1, m * g * frontShare)) ** -0.08, 0.88, 1.06);
      const rearDriftGrip = v._driftHold > 0 ? 0.55 : v._driftMode ? 0.78 : 1.0;
      const muR = mu * rearDriftGrip * clamp((Fr / Math.max(1, m * g * rearShareLoad)) ** -0.08, 0.88, 1.06);
      const uSafe = Math.max(absU, 4);
      const a = D.a, b = D.b;
      const dirSign = u >= -0.5 ? 1 : -1;

      const alphaF = Math.atan2(wl + a * r, uSafe) - delta * dirSign;
      const alphaR = Math.atan2(wl - b * r, uSafe);
      let Fyf = -muF * Ff * tyreCurve(alphaF);
      let Fyr = -muR * Fr * tyreCurve(alphaR);

      // Longitudinal forces
      const torque = 0.74 + 0.26 * Math.sin(Math.PI * clamp((rpm - 1200) / 7400, 0, 1));
      let drive = 0;
      const throttleEff = nitroOn ? Math.max(throttleIn, 0.85) : throttleIn;
      if (u > -1 && throttleEff > 0 && v.shiftTimer <= 0) {
        const limiter = Math.max(0, 1 - Math.pow(Math.max(0, u) / vmax, 2.4));
        drive = m * st.accelForce * 0.36 * nitro.accelMultiplier * GEAR_PULL[v.gear] * torque * throttleEff * limiter;
        // Aero/rolling compensation so the rated top speed (× nitro) is actually reached
        if (u < vmax) drive += m * (0.15 + 0.00021 * u * u) * throttleEff;
        // Nitro thrust: gear-independent push so each tier is felt even in 7th gear
        if (nitroOn) drive += m * (NITRO_THRUST[nitro.activeLevel] || 0) * limiter;
      }
      // Reverse
      if (brakeIn > 0.1 && u <= 1) drive = -m * 7 * brakeIn * (u > -20 ? 1 : 0);

      const awd = v.carConfig?.model?.drivetrain === 'AWD';
      const rearShare = awd ? 0.6 : 1.0;
      const driveR = drive * rearShare;
      const driveF = drive - driveR;
      // Per-axle friction circles: braking and acceleration consume the same tyre grip
      // as cornering. This avoids the old behaviour where a car could brake at full force
      // while retaining 100% lateral grip.
      const capF = tyreGripCapacity(Ff, muF);
      const capR = tyreGripCapacity(Fr, muR);
      const tc = v._driftMode || v._driftHold > 0 ? 1 : 0.78;
      const rawSpin = Math.abs(driveR) > capR * tc ? (Math.abs(driveR) - capR * tc) / (Math.abs(driveR) + 1) : 0;
      v.wheelspin = clamp(rawSpin, 0, 1);

      // Front-biased service brakes; handbrake acts primarily on the rear axle.
      const brakeDemand = v.isBraking ? m * st.brakeForce * brakeIn : 0;
      const handbrakeDemand = v._driftHold > 0 ? m * 2.5 : 0;
      const engineBrake = throttleEff < 0.05 && u > 0.5 ? -m * (0.8 + 0.25 * GEAR_PULL[v.gear] * 3) : 0;
      const drag = -Math.sign(u) * (m * 0.15 + m * 0.00021 * u * u);

      const rawFxF = driveF - brakeDemand * 0.64;
      const rawFxR = driveR - brakeDemand * 0.36 - handbrakeDemand + engineBrake * 0.35 + drag * 0.5;
      const frontCombined = frictionCircleLimit(rawFxF, Fyf, capF);
      const rearCombined = frictionCircleLimit(rawFxR, Fyr, capR);
      const FxF = frontCombined.longitudinal;
      const FxR = rearCombined.longitudinal;
      Fyf = frontCombined.lateral;
      Fyr = rearCombined.lateral;

      // ABS-style modulation: preserve steering authority under hard braking.
      v.absActive = brakeDemand > 0 && Math.abs(rawFxF) + Math.abs(rawFxR) > (capF + capR) * 0.82;
      v.tractionControlActive = rawSpin > 0.025 && !v._driftMode && v._driftHold <= 0;
      const Fx = FxR + FxF * Math.cos(delta) + engineBrake * 0.65 + drag * 0.5;
      const cd = Math.cos(delta), sd = Math.sin(delta);
      let du = (Fx - Fyf * sd) / m + wl * r;
      let dw = (Fyf * cd + Fyr + FxF * sd) / m - u * r;
      const Iz = estimateYawInertia(m, D.wheelBase, D.track) * 1.12;
      let dr = (a * Fyf * cd - b * Fyr) / Iz;

      // Arcade assists ------------------------------------------------
      const beta = Math.atan2(wl, Math.max(Math.abs(u), 1));
      if (v._driftMode) {
        // Drift assist: hold a body-slip set by the stick (left stick → nose further left → β < 0)
        const target = -steerIn * 0.55;
        const betaRate = (beta - (v._betaPrev ?? beta)) / h;
        dr += (beta - target) * 16 + betaRate * 3.5;
        // carry speed through the slide: turn some lateral speed into forward speed
        const conv = wl * Math.min(1, h * 1.4);
        dw -= conv / h;
        du += (Math.abs(conv) * 0.6) / h;
      } else {
        // Stability assist (ESC-like): stronger on RWD
        const awdCar = v.carConfig?.model?.drivetrain === 'AWD';
        dr += beta * (awdCar ? 9 : 13);
        // Yaw-rate ESC: rotation may not exceed what the steering asks for (kinematic reference)
        const rRef = (u * Math.tan(delta)) / D.wheelBase;
        const over = Math.abs(r) - (Math.abs(rRef) * 1.12 + 0.04);
        if (over > 0 && Math.sign(r) === Math.sign(rRef || r)) dr -= Math.sign(r) * over * 9;
        else if (Math.sign(r) !== Math.sign(rRef) && Math.abs(rRef) > 0.02) dr -= r * 4;
        if (Math.abs(beta) > 0.1) { const conv = wl * Math.min(1, h * 2); dw -= conv / h; }
      }
      v._betaPrev = beta;
      dr -= r * 0.4; // light yaw damping

      u += du * h;
      wl += dw * h;
      r += dr * h;

      // Low-speed kinematic blend (no slip-angle singularity near standstill)
      const kb = clamp(absU / 6, 0, 1);
      const rKin = (u * Math.tan(delta)) / D.wheelBase;
      r = lerp(rKin, r, kb);
      wl *= lerp(0.8, 1, kb);
      if (Math.abs(u) < 0.3 && throttleIn < 0.05 && brakeIn < 0.05) u *= 0.9;

      if (u > vmax * 1.02) u = lerp(u, vmax, Math.min(1, h * 2)); // nitro end → smooth return

      v.driftAngle = beta;
      v.isDrifting = v._driftMode && Math.abs(beta) > 0.12 && u > 12;
      v.tyreSlip = clamp(Math.abs(alphaR) * 3 + v.wheelspin, 0, 1);

      // Slope gravity (tangential part)
      const inv = 1 / contacts;
      const gnx = nx * inv, gny = ny * inv, gnz = nz * inv;
      const slx = g * gny * gnx, slz = g * gny * gnz;
      v.velocity.x = sy * u + cy * wl + slx * h;
      v.velocity.z = cy * u - sy * wl + slz * h;

      // Wheel angular speed (visual + audio)
      for (const w of v.wheelState) {
        const target = (w.front ? u : u * (1 + v.wheelspin * 2.5)) / w.radius;
        w.omega = !w.front && v._driftHold > 0 && v.handbrake ? w.omega * 0.85 : target;
      }
    } else {
      // Airborne: keep momentum, light air drag, small air steering
      r += (steerIn * 0.9 - r * 0.6) * h;
      // Arcade air control: steering bends the flight path a little (not during scripted stunts)
      if (!v.activeStunt || v.activeStunt.type !== '360 FLAT SPIN') {
        const ang = r * h * 0.65;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const vx = v.velocity.x, vz = v.velocity.z;
        v.velocity.x = vx * ca + vz * sa;
        v.velocity.z = -vx * sa + vz * ca;
      }
      v.velocity.x *= 1 - 0.02 * h;
      v.velocity.z *= 1 - 0.02 * h;
      v.isDrifting = false;
      v.tyreSlip = 0;
      v.wheelspin = 0;
      for (const w of v.wheelState) w.omega *= 1 - h * 0.4;
    }
    v.yawRate = r;

    // ---------------- vertical + attitude ----------------
    const ax = grounded ? (u - (v._uPrev ?? u)) / h : 0;
    const ayLat = grounded ? u * r : 0;
    v._uPrev = u;
    const Ip = m * (D.wheelBase * D.wheelBase) / 11;
    const Ir = m * (D.track * D.track) / 7;
    const aY = Fz / m - g;
    v.velocity.y += aY * h;
    if (grounded) {
      v.pitchRate += ((tP + m * clamp(ax, -30, 30) * D.hcg * 0.55) / Ip) * h;
      v.rollRate += ((tR + m * clamp(ayLat, -40, 40) * D.hcg * 0.5) / Ir) * h;
    } else {
      this._airAttitude(v, h, input);
    }

    // Bump-stop constraint: geometry pushes the chassis (ramps, kerbs, landings) — this is what launches cars
    if (exF > 0 || exR > 0) {
      const lift = (exF + exR) * 0.5;
      v.position.y += lift;
      const vyGround = Math.min(lift / h, 34);
      if (v.velocity.y < vyGround * 0.95) v.velocity.y = vyGround * 0.95;
      const dp = (exF - exR) / D.wheelBase;
      v.pitch += dp;
      v.pitchRate = Math.max(-6, Math.min(6, v.pitchRate + (dp / h) * 0.6));
    }
    if (exL > 0 || exRt > 0) {
      const dRoll = (exL - exRt) / D.track;
      v.roll += dRoll;
      v.rollRate = clamp(v.rollRate + (dRoll / h) * 0.4, -6, 6);
    }

    v.position.y += v.velocity.y * h;
    v.pitch += v.pitchRate * h;
    v.roll += v.rollRate * h;
    v.yaw += r * h;
    v.position.x += v.velocity.x * h;
    v.position.z += v.velocity.z * h;

    if (grounded && !v.activeStunt) {
      v.pitch = clamp(v.pitch, -0.6, 0.6);
      v.roll = clamp(v.roll, -0.5, 0.5);
    }

    // ---------------- air / landing state machine ----------------
    if (!grounded) {
      v.airTime += h;
      if (v._wasGrounded) {
        // Just left the ground: decide whether this is a real launch
        v._launchVy = v.velocity.y;
        if (v.velocity.y > 5) {
          const tAir = (2 * v.velocity.y) / g;
          let type = tAir > 0.7 ? 'AIRBORNE JUMP' : null;
          if (v._lastBarrel && tAir > 0.8) type = 'BARREL ROLL';
          else if (v.isDriftingAtLaunch && tAir > 0.8) type = '360 FLAT SPIN';
          if (type) {
            v.activeStunt = { type, tAir, done: 0, dir: v.driftAngle > 0 ? -1 : 1 };
            events.launched = { type, tAir };
          }
        }
      }
      v.isAirborne = v.airTime > 0.08;
    } else {
      if (v.isAirborne && v.airTime > 0.35) {
        const st = v.activeStunt;
        if (st && !st.completed && st.done > 0) {
          // Landed before the rotation finished: snap upright, score as a plain jump
          if (st.type === 'BARREL ROLL') { v.roll = 0; v.rollRate = 0; } else v.yaw -= st.done * st.dir;
          st.type = 'AIRBORNE JUMP';
        }
        const result = v.completeStunt ? v.completeStunt() : null;
        events.landed = { impact: Math.min(1, Math.abs(v._lastVy || 0) / 16), stunt: result };
      }
      if (v.airTime > 0) v.airTime = 0;
      v.isAirborne = false;
      v.activeStunt = null;
      v._lastBarrel = barrel;
      v.isDriftingAtLaunch = v.isDrifting && rampContact;
    }
    v._lastVy = v.velocity.y;
    v._wasGrounded = grounded;
    v.grounded = grounded;
  }

  _airAttitude(v, h, input) {
    const st = v.activeStunt;
    if (st && st.type === 'BARREL ROLL') {
      const rate = (Math.PI * 2) / (st.tAir * 0.82);
      const step = Math.min(rate * h, Math.PI * 2 - st.done);
      st.done += step;
      v.roll += step * st.dir;
      v.rollRate = 0;
      if (st.done >= Math.PI * 2 - 1e-4) { v.roll = 0; st.completed = true; }
    } else if (st && st.type === '360 FLAT SPIN') {
      const rate = (Math.PI * 2) / (st.tAir * 0.82);
      const step = Math.min(rate * h, Math.PI * 2 - st.done);
      st.done += step;
      v.yaw += step * st.dir;
      if (st.done >= Math.PI * 2 - 1e-4) st.completed = true;
      // keep heading-relative velocity: velocity is world-space so it is unaffected; yaw returns to start after 2π
    } else {
      v.rollRate += (-v.roll * 7 - v.rollRate * 2.5) * h;
    }
    // Self-righting pitch with a slight nose-down arc, throttle/brake give a touch of air pitch control
    const pitchTarget = clamp(-v.velocity.y * 0.012, -0.25, 0.18) + ((input.throttle || 0) - (input.brake || 0)) * -0.05;
    v.pitchRate += ((pitchTarget - v.pitch) * 5 - v.pitchRate * 2.2) * h;
  }
}
