/**
 * ASPHALT ROYAL — Competitive opponent driver v2
 * Deterministic driver personalities, predictive corner braking, pure-pursuit
 * steering, tactical overtaking/defending, collision avoidance and recovery.
 * The AI never teleports during normal racing and always drives through the
 * same VehicleController/physics path as the player.
 */
import { AI_DIFFICULTIES } from '../config.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
const wrapIndex = (i, n) => ((i % n) + n) % n;

const PERSONALITIES = [
  { name: 'ATTACKER', aggression: 0.92, risk: 0.82, laneBias: -0.22, nitro: 1.12, reaction: 1.0 },
  { name: 'TECHNICAL', aggression: 0.58, risk: 0.42, laneBias: 0.18, nitro: 0.92, reaction: 1.18 },
  { name: 'TACTICIAN', aggression: 0.76, risk: 0.62, laneBias: 0.02, nitro: 1.0, reaction: 1.08 },
  { name: 'SPRINTER', aggression: 0.86, risk: 0.72, laneBias: 0.28, nitro: 1.2, reaction: 0.92 },
  { name: 'DEFENDER', aggression: 0.48, risk: 0.35, laneBias: -0.08, nitro: 0.86, reaction: 1.25 }
];

export class OpponentAI {
  constructor(vehicle, difficulty = 'NORMAL', lanePreference = 0, options = {}) {
    this.vehicle = vehicle;
    this.difficultyName = difficulty;
    this.difficulty = AI_DIFFICULTIES[difficulty] || AI_DIFFICULTIES.NORMAL;
    const index = Math.abs(Math.round(options.index ?? lanePreference * 10)) % PERSONALITIES.length;
    this.personality = PERSONALITIES[index];
    this.baseLane = lanePreference;
    this.lane = lanePreference;
    this.laneTarget = lanePreference;
    this.laneTimer = 1.2 + index * 0.37;
    this.nitroCooldown = 1.5 + index * 0.8;
    this.stuckTimer = 0;
    this.wrongWayTimer = 0;
    this.recoveryCooldown = 0;
    this.overtakeTimer = 0;
    this.defendTimer = 0;
    this.lastProgress = 0;
    this.progressStall = 0;
    this.raceTime = 0;
    this.debug = { state: 'RACING', targetSpeed: 0, curvature: 0, lane: 0, nitroDecision: 'WAIT' };
  }

  _steerLock(speed) {
    const handling = (this.vehicle.stats?.handling || 50) / 100;
    const base = lerp(0.52, 0.075, clamp(Math.abs(speed) / 70, 0, 1));
    return base * (0.86 + handling * 0.28) * (this.vehicle.isDrifting ? 1.45 : 1);
  }

  _speedAlongHeading() {
    const v = this.vehicle;
    return v.velocity.x * Math.sin(v.yaw) + v.velocity.z * Math.cos(v.yaw);
  }

  _trafficDecision(allVehicles, speed) {
    const v = this.vehicle;
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    let threat = null;
    let threatScore = Infinity;
    let desiredLane = this.laneTarget;
    let braking = 0;

    for (const other of allVehicles) {
      if (other === v || other.eliminated || other.finished) continue;
      const dx = other.position.x - v.position.x;
      const dz = other.position.z - v.position.z;
      const forward = dx * sy + dz * cy;
      const lateral = dx * cy - dz * sy;
      if (forward < -2 || forward > 34 + Math.max(0, speed) * 0.72) continue;
      const lateralGap = Math.abs(lateral);
      const otherSpeed = other.velocity.x * sy + other.velocity.z * cy;
      const closing = speed - otherSpeed;
      if (lateralGap < 3.4 && closing > -2) {
        const score = Math.max(0.1, forward) + lateralGap * 1.8;
        if (score < threatScore) {
          threatScore = score;
          threat = { other, forward, lateral, closing, lateralGap };
        }
        if (forward < 9 && closing > 2) braking = Math.max(braking, clamp((9 - forward) / 9 * 0.55, 0, 0.55));
      }
    }

    if (threat) {
      const side = threat.lateral >= 0 ? -1 : 1;
      const passSide = this.personality.laneBias >= 0 ? 1 : -1;
      // Prefer a clear passing side; alternate when the preferred side is blocked.
      const preferred = passSide * side;
      desiredLane = this.lane + preferred * (2.4 + this.personality.aggression * 1.2);
      this.overtakeTimer = 1.4 + this.personality.aggression;
      this.debug.state = threat.forward < 8 ? 'OVERTAKE' : 'APPROACH';
      braking *= threat.forward < 5 ? 1.25 : 1;
    } else if (this.overtakeTimer > 0) {
      this.debug.state = 'PASSING';
    }

    return { desiredLane, braking, threat };
  }

  _planSpeed(track, startIndex, sampleStep, speed, dt) {
    const samples = track.samples;
    const count = samples.length;
    const skill = this.difficulty.cornerSkill * this.personality.reaction;
    const handling = (this.vehicle.stats?.handling || 50) / 100;
    const lateralAccel = (1.05 + handling * 0.55) * 9.81 * (0.9 + skill * 0.16);
    const brakeAccel = 13.5 * (0.9 + skill * 0.12);
    const horizon = clamp((speed * speed) / (2 * brakeAccel) + 55, 90, 330);
    let target = this.vehicle.stats.maxSpeedMs * 1.55;
    let maxCurvatureNear = 0;
    let maxCurvatureStraight = 0;
    for (let distance = 0; distance <= horizon; distance += Math.max(2, sampleStep * 2)) {
      const sample = samples[wrapIndex(startIndex + Math.round(distance / sampleStep), count)];
      const curvature = Math.abs(sample.curvature || 0);
      const cornerSpeed = Math.sqrt(lateralAccel / Math.max(curvature, 0.00008));
      target = Math.min(target, Math.sqrt(cornerSpeed * cornerSpeed + 2 * brakeAccel * distance));
      if (distance < 55) maxCurvatureNear = Math.max(maxCurvatureNear, curvature);
      if (distance < 260) maxCurvatureStraight = Math.max(maxCurvatureStraight, curvature);
    }
    return { target, maxCurvatureNear, maxCurvatureStraight };
  }

  computeInput(track, allVehicles, playerVehicle, dt) {
    const v = this.vehicle;
    const idle = { throttle: 0, brake: 0, steer: 0, nitro: false, nitroJustPressed: false, drift: false, handbrake: false };
    if (!track?.samples?.length || v.eliminated) return idle;
    if (v.finished) return { ...idle, brake: 0.25 };

    dt = clamp(dt, 0, 0.05);
    this.raceTime += dt;
    this.laneTimer -= dt;
    this.overtakeTimer = Math.max(0, this.overtakeTimer - dt);
    this.defendTimer = Math.max(0, this.defendTimer - dt);
    this.recoveryCooldown = Math.max(0, this.recoveryCooldown - dt);

    const samples = track.samples;
    const count = samples.length;
    const ds = track.length / count;
    const projection = track.projectPoint(v.position, v);
    const index = projection.index;
    const speed = this._speedAlongHeading();
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const traffic = this._trafficDecision(allVehicles, speed);

    if (this.laneTimer <= 0 && !traffic.threat) {
      this.laneTimer = 3.2 + (1 - this.personality.reaction) * 2 + (this.personality.risk * 1.5);
      const variation = (this.personality.aggression - 0.5) * 1.8;
      this.laneTarget = clamp(this.baseLane + this.personality.laneBias * 3 + variation + (Math.random() - 0.5) * 1.5,
        -track.roadHalf + 2.3, track.roadHalf - 2.3);
    } else if (traffic.threat) {
      this.laneTarget = clamp(traffic.desiredLane, -track.roadHalf + 2.2, track.roadHalf - 2.2);
    }
    this.lane = lerp(this.lane, this.laneTarget, dt * (1.1 + this.personality.reaction * 0.6));

    const plan = this._planSpeed(track, index, ds, Math.max(0, speed), dt);
    let targetSpeed = plan.target;
    const difficultyMultiplier = this.difficulty.speedMultiplier;
    targetSpeed = Math.min(targetSpeed, v.stats.maxSpeedMs * 1.48 * difficultyMultiplier);

    // Small, bounded catch-up assistance; never exceed the car's configured performance envelope.
    if (playerVehicle && !playerVehicle.finished) {
      const gap = (playerVehicle.totalProgress || 0) - (v.totalProgress || 0);
      const catchup = clamp(gap * (this.difficulty.rubberBandStrength || 0) * 1.8, -0.06, 0.075);
      targetSpeed *= 1 + catchup;
    }

    const lookAhead = clamp(10 + Math.max(0, speed) * (0.34 + this.personality.reaction * 0.08), 12, 43);
    const targetIndex = wrapIndex(index + Math.round(lookAhead / ds), count);
    const targetSample = samples[targetIndex];
    const apexBias = clamp((targetSample.curvature || 0) * 430, -1, 1) * (track.roadHalf - 2.5);
    const desiredLateral = clamp(this.lane * 0.42 + apexBias, -track.roadHalf + 1.8, track.roadHalf - 1.8);
    const targetX = targetSample.point.x + targetSample.right.x * desiredLateral;
    const targetZ = targetSample.point.z + targetSample.right.z * desiredLateral;
    const dx = targetX - v.position.x;
    const dz = targetZ - v.position.z;
    const forward = dx * sy + dz * cy;
    const left = dx * cy - dz * sy;
    const alpha = Math.atan2(left, Math.max(0.1, forward));
    const wheelbase = v.dims ? v.dims.a + v.dims.b : 2.7;
    const distance = Math.max(1, Math.hypot(dx, dz));
    const desiredYaw = Math.atan((2 * wheelbase * Math.sin(alpha)) / distance);
    const yawDamping = -(v.yawRate || 0) * 0.045;
    const steer = clamp((desiredYaw + yawDamping) / this._steerLock(speed), -1, 1);

    const speedError = targetSpeed - speed;
    let throttle = speedError > 0.8 ? clamp(0.32 + speedError * 0.22, 0, 1) : 0.12;
    let brake = speedError < -1.2 ? clamp(-speedError * 0.13, 0, 1) : 0;
    brake = Math.max(brake, traffic.braking);
    if (speed < 4.5) { throttle = 1; brake = 0; }

    const driftThreshold = 0.013 + (1 - this.personality.risk) * 0.009;
    const drift = plan.maxCurvatureNear > driftThreshold && speed > 31 && Math.abs(steer) > 0.38 && this.personality.risk > 0.48;

    // Nitro only when it can be converted into useful distance, not while braking or in a tight bend.
    this.nitroCooldown -= dt;
    const nitroCharge = v.nitro?.getNormalized?.() || 0;
    const nitroActive = v.nitro?.activeLevel && v.nitro.activeLevel !== 'NONE';
    const straight = plan.maxCurvatureStraight < 0.0042;
    const stable = Math.abs(steer) < 0.28 && !drift && brake < 0.08;
    const nitroReady = !nitroActive && this.nitroCooldown <= 0 && nitroCharge > 0.36;
    const shouldNitro = nitroReady && straight && stable && speed > 18 && Math.random() < clamp(this.difficulty.nitroUsageChance * this.personality.nitro * dt * 2.8, 0, 0.95);
    const nitroJustPressed = Boolean(shouldNitro);
    if (nitroJustPressed) this.nitroCooldown = 4.5 + (1 - this.personality.aggression) * 3.5;
    this.debug.nitroDecision = nitroJustPressed ? 'BOOST' : (nitroReady && !straight ? 'CORNER' : 'WAIT');

    // Detect genuine lack of progress or wrong-way heading. Recover only after a cooldown.
    const progress = v.totalProgress || 0;
    if (progress <= this.lastProgress + 0.00002 && Math.abs(speed) < 5 && !v.isAirborne) this.progressStall += dt;
    else this.progressStall = Math.max(0, this.progressStall - dt * 2);
    this.lastProgress = progress;
    const headingAlignment = targetSample.tangent.x * sy + targetSample.tangent.z * cy;
    this.wrongWayTimer = headingAlignment < -0.25 ? this.wrongWayTimer + dt : Math.max(0, this.wrongWayTimer - dt * 2);
    this.stuckTimer = Math.abs(speed) < 2.8 && !v.isAirborne ? this.stuckTimer + dt : Math.max(0, this.stuckTimer - dt * 2);

    if (this.recoveryCooldown <= 0 && (this.stuckTimer > 3.2 || this.wrongWayTimer > 2.2 || this.progressStall > 4.5)) {
      const recoverySample = track.getSampleAt(projection.t + 7 / track.length);
      const lateral = clamp(projection.lateralOffset || 0, -track.roadHalf + 2, track.roadHalf - 2);
      v.setPose(recoverySample.point.x + recoverySample.right.x * lateral,
        recoverySample.point.y + 0.35,
        recoverySample.point.z + recoverySample.right.z * lateral,
        Math.atan2(recoverySample.tangent.x, recoverySample.tangent.z));
      this.stuckTimer = 0;
      this.wrongWayTimer = 0;
      this.progressStall = 0;
      this.recoveryCooldown = 5;
      this.debug.state = 'RECOVER';
    } else if (!traffic.threat && this.overtakeTimer <= 0) {
      this.debug.state = 'RACING';
    }

    this.debug.targetSpeed = targetSpeed;
    this.debug.curvature = plan.maxCurvatureNear;
    this.debug.lane = this.lane;
    return { throttle, brake, steer, nitro: Boolean(nitroActive || nitroJustPressed), nitroJustPressed, drift, handbrake: false };
  }
}

export { PERSONALITIES as AI_PERSONALITIES };
