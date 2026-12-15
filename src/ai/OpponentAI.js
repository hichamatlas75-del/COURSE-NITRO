/**
 * ASPHALT ROYAL — AI driver
 * Drives with exactly the same VehicleController as the player (no scripted motion):
 *  - racing line: chosen lane + inside bias at corners (apex), lateral avoidance of cars ahead
 *  - pure-pursuit steering (look-ahead grows with speed) converted to the car's real steering lock
 *  - speed planning: scans the curvature ahead, v_allow(d) = sqrt(v_corner² + 2·a_brake·d), brakes early
 *  - nitro on straights (nothing tight within ~250 m), drift on tight high-speed corners
 *  - recovers when stuck or facing the wrong way; mild rubber-banding by difficulty
 */

import { AI_DIFFICULTIES } from '../config.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;

export class OpponentAI {
  constructor(vehicle, difficulty = 'NORMAL', lanePreference = 0) {
    this.vehicle = vehicle;
    this.difficulty = AI_DIFFICULTIES[difficulty] || AI_DIFFICULTIES.NORMAL;
    this.baseLane = lanePreference;
    this.lane = lanePreference;
    this.laneTarget = lanePreference;
    this.laneTimer = 3 + Math.random() * 4;
    this.nitroCooldown = 2 + Math.random() * 3;
    this.stuckTimer = 0;
    this.wrongWayTimer = 0;
    this.debug = { target: 0, kAhead: 0 };
  }

  /** Same speed-sensitive lock as VehicleController (rad per unit steer input). */
  _steerLock(u) {
    const handling = this.vehicle.stats.handling / 100;
    const base = lerp(0.5, 0.075, clamp(Math.abs(u) / 70, 0, 1)) * (0.85 + handling * 0.3);
    return this.vehicle.isDrifting ? base * 1.6 : base;
  }

  computeInput(track, allVehicles, playerVehicle, dt) {
    const v = this.vehicle;
    const idle = { throttle: 0, brake: 0, steer: 0, nitro: false, nitroJustPressed: false, drift: false };
    if (!track || v.eliminated) return idle;
    if (v.finished) return { ...idle, brake: 0.3 };

    const S = track.samples, N = S.length;
    const ds = track.length / N;
    const proj = track.projectPoint(v.position, v);
    const i0 = proj.index;
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const u = v.velocity.x * sy + v.velocity.z * cy;
    const skill = this.difficulty.cornerSkill;

    // ---- lane changes (overtaking variety)
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 4 + Math.random() * 5;
      this.laneTarget = clamp(this.baseLane + (Math.random() - 0.5) * 6, -track.roadHalf + 2.5, track.roadHalf - 2.5);
    }

    // ---- avoidance: a car ahead in our lane pushes our target lane sideways
    let avoid = 0;
    for (const o of allVehicles) {
      if (o === v || o.eliminated) continue;
      const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z;
      const fwd = dx * sy + dz * cy;
      if (fwd < 0 || fwd > 18 + Math.max(0, u) * 0.6) continue;
      const lat = dx * cy - dz * sy; // + = to our left
      if (Math.abs(lat) > 3.4) continue;
      const closing = u - (o.velocity.x * sy + o.velocity.z * cy);
      if (closing < -1) continue;
      avoid += (lat >= 0 ? -1 : 1) * (3.6 - Math.abs(lat)) * 1.4;
    }
    this.lane = lerp(this.lane, this.laneTarget, Math.min(1, dt * 0.8));

    // ---- curvature scan ahead → target speed + apex bias + straight detection
    const aLat = (1.25 + (v.stats.handling / 100) * 0.45) * 9.81 * 1.55 * (0.82 + skill * 0.2);
    const aBrake = 15 * (0.85 + skill * 0.15);
    const horizon = Math.max(80, (u * u) / (2 * aBrake) + 40);
    let vTarget = v.stats.maxSpeedMs * 1.6;
    let kNear = 0, kMaxStraight = 0;
    for (let d = 0; d < Math.min(horizon, track.length * 0.45); d += ds * 2) {
      const k = Math.abs(S[(i0 + Math.round(d / ds)) % N].curvature);
      const vc = Math.sqrt(aLat / Math.max(k, 1e-4));
      vTarget = Math.min(vTarget, Math.sqrt(vc * vc + 2 * aBrake * d));
      if (d < 260) kMaxStraight = Math.max(kMaxStraight, k);
      if (d > 10 && d < 45) kNear = Math.abs(k) > Math.abs(kNear) ? S[(i0 + Math.round(d / ds)) % N].curvature : kNear;
    }
    // rubber-banding
    let speedFactor = this.difficulty.speedMultiplier;
    if (playerVehicle && !playerVehicle.finished) {
      const diff = (playerVehicle.totalProgress || 0) - (v.totalProgress || 0);
      speedFactor += clamp(diff * this.difficulty.rubberBandStrength * 3, -0.12, 0.14);
    }
    vTarget = Math.min(vTarget, v.stats.maxSpeedMs * ((v._nitro && v._nitro.speedMultiplier) || 1) * speedFactor);

    // ---- racing line target point (pure pursuit)
    const Ld = 9 + Math.max(0, u) * 0.42;
    const it = (i0 + Math.round(Ld / ds)) % N;
    const st = S[it];
    const apex = clamp(st.curvature * 520, -1, 1) * (track.roadHalf - 2.6);
    const lateral = clamp(this.lane * 0.5 + apex + avoid, -track.roadHalf + 1.6, track.roadHalf - 1.6);
    const tx = st.point.x + st.right.x * lateral, tz = st.point.z + st.right.z * lateral;
    const dx = tx - v.position.x, dz = tz - v.position.z;
    const fwd = dx * sy + dz * cy, left = dx * cy - dz * sy;
    const alpha = Math.atan2(left, fwd);
    const wheelBase = v.dims ? v.dims.a + v.dims.b : 2.7;
    const delta = Math.atan((2 * wheelBase * Math.sin(alpha)) / Math.hypot(dx, dz));
    // damp yaw-rate overshoot
    const yawDamp = -(v.yawRate || 0) * 0.04;
    let steer = clamp((delta + yawDamp) / this._steerLock(u), -1, 1);

    // ---- longitudinal control
    let throttle = 0, brake = 0;
    const err = vTarget - u;
    if (err > 0) throttle = clamp(0.35 + err * 0.25, 0, 1);
    else if (err < -1.5) brake = clamp(-err * 0.12, 0, 1);
    else throttle = 0.15;
    if (u < 4) throttle = 1;

    // ---- drift through tight fast corners
    const drift = skill > 0.8 && Math.abs(kNear) > 0.016 && u > 36 && Math.abs(steer) > 0.35;

    // ---- nitro on straights
    this.nitroCooldown -= dt;
    let nitroJustPressed = false;
    const nitroActive = v.nitro.activeLevel !== 'NONE';
    if (!nitroActive && this.nitroCooldown <= 0 && kMaxStraight < 0.0045 && v.nitro.getNormalized() > 0.4 && Math.abs(alpha) < 0.15) {
      if (Math.random() < this.difficulty.nitroUsageChance) {
        nitroJustPressed = true;
        this.nitroCooldown = 5 + Math.random() * 4;
      } else this.nitroCooldown = 2;
    }

    // ---- recovery: stuck or wrong way
    const head = proj.tangent.x * sy + proj.tangent.z * cy;
    this.wrongWayTimer = head < -0.2 ? this.wrongWayTimer + dt : 0;
    this.stuckTimer = Math.abs(u) < 3 && !v.isAirborne ? this.stuckTimer + dt : 0;
    if (this.stuckTimer > 2.5 || this.wrongWayTimer > 2.0) {
      // reverse briefly first if just nose-in against a wall, else respawn on the line
      const s = track.getSampleAt(proj.t + 4 / track.length);
      const lat = clamp(proj.lateralOffset, -track.roadHalf + 2, track.roadHalf - 2);
      v.setPose(s.point.x + s.right.x * lat, s.point.y + 0.3, s.point.z + s.right.z * lat, Math.atan2(s.tangent.x, s.tangent.z));
      this.stuckTimer = 0;
      this.wrongWayTimer = 0;
    }

    this.debug.target = vTarget;
    return { throttle, brake, steer, nitro: nitroActive || nitroJustPressed, nitroJustPressed, drift, handbrake: false };
  }
}
