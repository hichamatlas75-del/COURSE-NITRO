/**
 * ASPHALT ROYAL — Vehicle entity
 * Visual: a CarRig from CarFactory (real GLB model or premium procedural body) with steer → spin wheel pivots.
 * State: everything VehicleController integrates (chassis heave/pitch/roll, tyre slip, gearbox, drift, air).
 * Visual extras: per-wheel suspension travel, wheel spin from angular speed, front steering, brake lights,
 * instanced nitro / afterfire flames at the real exhaust positions (one draw call per car, no point lights).
 */

import * as THREE from 'three';
import { computeEffectiveStats } from './VehicleStats.js';
import { NitroSystem } from './NitroSystem.js';
import { carFactory } from './CarFactory.js';
import { createPhysicsState, resetDynamics } from './VehicleController.js';

const FLAME_COLORS = {
  NORMAL: new THREE.Color(1.0, 0.42, 0.08),
  PERFECT: new THREE.Color(0.18, 0.62, 1.0),
  ULTIMATE: new THREE.Color(0.95, 0.12, 0.55),
  POP: new THREE.Color(1.0, 0.5, 0.12)
};
const FLAME_LENGTH = { NORMAL: 0.95, PERFECT: 1.35, ULTIMATE: 1.9, POP: 0.45 };

let flameGeometry = null;
function getFlameGeometry() {
  if (flameGeometry) return flameGeometry;
  // Open cone along -Z, base at origin, tip at z = -1 (scaled in the shader)
  flameGeometry = new THREE.ConeGeometry(1, 1, 14, 3, true);
  flameGeometry.translate(0, -0.5, 0);
  flameGeometry.rotateX(-Math.PI / 2);
  flameGeometry.userData.shared = true;
  return flameGeometry;
}

function makeFlameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(1, 0.4, 0.1) },
      uStrength: { value: 0 },
      uLength: { value: 1 },
      uWidth: { value: 0.11 },
      uTime: { value: 0 }
    },
    vertexShader: /* glsl */ `
      uniform float uLength; uniform float uWidth; uniform float uTime;
      varying float vT; varying float vFacing;
      void main() {
        vec3 p = position;
        vT = clamp(-p.z, 0.0, 1.0);
        float wob = 1.0 + 0.18 * sin(uTime * 47.0 + vT * 11.0) + 0.1 * sin(uTime * 83.0 - vT * 23.0);
        p.xy *= uWidth * wob;
        p.z *= uLength * (0.9 + 0.1 * sin(uTime * 61.0));
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength;
      varying float vT; varying float vFacing;
      void main() {
        vec3 core = vec3(1.0, 0.95, 0.9);
        vec3 col = mix(core * 2.2, uColor * 2.6, smoothstep(0.0, 0.35, vT));
        float a = pow(1.0 - vT, 1.6) * pow(vFacing, 0.6) * uStrength;
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

export class Vehicle {
  constructor({ id, name, carConfig, customization = {}, isPlayer = false, detail = 'lod' }) {
    this.id = id || carConfig.id;
    this.name = name || carConfig.name;
    this.carConfig = carConfig;
    this.customization = {
      color: customization.color || carConfig.defaultColor || '#e62429',
      engineLevel: customization.engineLevel || 1,
      nitroLevel: customization.nitroLevel || 1,
      handlingLevel: customization.handlingLevel || 1
    };
    this.isPlayer = isPlayer;
    this.stats = computeEffectiveStats(carConfig, this.customization);
    this.nitro = new NitroSystem(this.stats.nitroCapacity);

    // Motion state (integrated by VehicleController)
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.speedMs = 0;
    this.speedKmh = 0;
    this.steerAngle = 0;
    this.steerRad = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.driftScoreCurrent = 0;
    this.driftDistance = 0;
    this.totalStuntScore = 0;
    this.isBraking = false;
    this.absActive = false;
    this.tractionControlActive = false;
    this.throttle = 0;

    // Race progress state
    this.trackProgress = 0;
    this.trackLateralOffset = 0;
    this.lap = 1;
    this.nextCheckpoint = 0;
    this.totalProgress = 0;
    this.finished = false;
    this.finishTimeMs = null;
    this.eliminated = false;

    // Visual rig
    this.rig = carFactory.create(carConfig, {
      paint: this.customization.color,
      accent: carConfig.accentColor,
      detail
    });
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.root.add(this.rig.root);
    this.root.userData.vehicleId = this.id;

    createPhysicsState(this, this.rig.dims, this.rig.wheels);

    // Instanced exhaust flames (one draw call)
    const anchors = this.rig.exhausts.length ? this.rig.exhausts : [new THREE.Vector3(0, 0.4, -this.rig.dims.length / 2)];
    this.flameMaterial = makeFlameMaterial();
    this.flames = new THREE.InstancedMesh(getFlameGeometry(), this.flameMaterial, anchors.length);
    const m4 = new THREE.Matrix4();
    anchors.forEach((a, i) => this.flames.setMatrixAt(i, m4.makeTranslation(a.x, a.y, a.z - 0.02)));
    this.flames.frustumCulled = false;
    this.flames.visible = false;
    this.flames.renderOrder = 3;
    this.rig.root.add(this.flames);
    this._popTimer = 0;
    this._flameStrength = 0;

    // Visual-only chassis response: spring bounce and damped collision reaction.
    this._visual = { bounce: 0, bounceVelocity: 0, impactPitch: 0, impactRoll: 0, pitchVelocity: 0, rollVelocity: 0, impactTimer: 0, damage: 0, damageFlash: 0 };
    this._bodyBaseY = this.rig.body?.position.y || 0;
    this._bodyBaseRotX = this.rig.body?.rotation.x || 0;
    this._bodyBaseRotZ = this.rig.body?.rotation.z || 0;
  }

  get dimsInfo() {
    return this.rig.dims;
  }

  // Compatibility with older callers
  get verticalVelocity() {
    return this.velocity.y;
  }

  setPaintColor(hexColor) {
    this.customization.color = hexColor;
    for (const m of this.rig.paintMaterials) m.color.set(hexColor);
  }

  refreshStats(customization) {
    this.customization = { ...this.customization, ...customization };
    this.stats = computeEffectiveStats(this.carConfig, this.customization);
    this.nitro.capacity = this.stats.nitroCapacity;
    if (customization.color) this.setPaintColor(customization.color);
  }

  /** y = road surface height under the car (the car settles on its springs). */
  setPose(x, y, z, yaw) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.velocity.set(0, 0, 0);
    this.speedMs = 0;
    this.speedKmh = 0;
    this.steerAngle = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    resetDynamics(this);
    this.syncVisuals(0);
  }

  getForwardVector() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /** Note: historically named "right"; points to the car's +X side (its left in car space). */
  getRightVector() {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  syncToPhysicsBody() {}

  completeStunt() {
    const airBonus = Math.round(this.airTime * 350);
    let label = 'AIRBORNE';
    let points = airBonus;
    if (this.activeStunt) {
      label = this.activeStunt.type;
      if (label === 'BARREL ROLL') points += 650;
      else if (label === '360 FLAT SPIN') points += 550;
      else points += 250;
    }
    this.activeStunt = null;
    this.airTime = 0;
    if (points < 120) return null;
    this.totalStuntScore += points;
    this.nitro.addCharge(Math.min(45, points * 0.045));
    return { label, points };
  }

  /** Trigger a damped visual chassis reaction after a physical impact. */
  triggerImpact(point, intensity = 0.5) {
    const dx = (point?.x ?? this.position.x) - this.position.x;
    const dz = (point?.z ?? this.position.z) - this.position.z;
    const localX = dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw);
    const strength = THREE.MathUtils.clamp(intensity, 0, 1);
    this._visual.impactRoll += THREE.MathUtils.clamp(-Math.sign(localX || 1) * strength * 0.22, -0.28, 0.28);
    this._visual.impactPitch += THREE.MathUtils.clamp(strength * 0.16, 0, 0.2);
    this._visual.bounceVelocity += strength * 1.8;
    this._visual.impactTimer = Math.max(this._visual.impactTimer, 0.16 + strength * 0.2);
    // Progressive cosmetic wear: stronger impacts darken the paint slightly and keep the damage visible.
    this._visual.damage = THREE.MathUtils.clamp(this._visual.damage + strength * 0.12, 0, 0.72);
    this._visual.damageFlash = Math.max(this._visual.damageFlash, strength);
  }

  syncVisuals(dt) {
    this.root.position.copy(this.position);
    this.root.rotation.set(-(this.pitch || 0), this.yaw, this.roll || 0);

    // Chassis reacts to suspension compression, acceleration and impacts independently
    // from the physics pose, giving the body a subtle sprung-mass feel.
    const vis = this._visual;
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    const avgTravel = this.wheelState?.length
      ? this.wheelState.reduce((sum, wheel) => sum + (this.susp.sStatic - wheel.s), 0) / this.wheelState.length
      : 0;
    const speedFactor = Math.min(1, Math.abs(this.speedMs || 0) / 55);
    const targetBounce = THREE.MathUtils.clamp(avgTravel * 0.12, -0.035, 0.055);
    vis.bounceVelocity += (targetBounce - vis.bounce) * safeDt * 34;
    vis.bounceVelocity *= Math.exp(-safeDt * 8.5);
    vis.bounce += vis.bounceVelocity * safeDt;
    vis.impactTimer = Math.max(0, vis.impactTimer - safeDt);
    vis.damageFlash = Math.max(0, vis.damageFlash - safeDt * 3.8);
    const impactDamping = Math.exp(-safeDt * 9);
    vis.pitchVelocity += (-vis.impactPitch * 42) * safeDt;
    vis.rollVelocity += (-vis.impactRoll * 42) * safeDt;
    vis.pitchVelocity *= impactDamping; vis.rollVelocity *= impactDamping;
    vis.impactPitch += vis.pitchVelocity * safeDt;
    vis.impactRoll += vis.rollVelocity * safeDt;
    if (this.rig.body) {
      this.rig.body.position.y = this._bodyBaseY + vis.bounce;
      this.rig.body.rotation.x = this._bodyBaseRotX + vis.impactPitch + (this.isBraking ? 0.012 * speedFactor : -this.throttle * 0.008 * speedFactor);
      this.rig.body.rotation.z = this._bodyBaseRotZ + vis.impactRoll - (this.steerAngle || 0) * speedFactor * 0.012;
    }

    // Progressive paint scuff tint + brief impact flash (cosmetic only; no gameplay stat changes).
    if (!this._paintBaseColors) this._paintBaseColors = this.rig.paintMaterials.map((m) => m.color.clone());
    this.rig.paintMaterials.forEach((m, i) => {
      if (this._paintBaseColors[i]) {
        const worn = this._paintBaseColors[i].clone().lerp(new THREE.Color(0x343434), vis.damage * 0.42);
        if (vis.damageFlash > 0.02) worn.lerp(new THREE.Color(0xff6a32), vis.damageFlash * 0.16);
        m.color.copy(worn);
      }
    });

    // Wheels: suspension travel, steering, spin
    const S = this.susp;
    const ws = this.wheelState;
    for (let i = 0; i < this.rig.wheels.length; i++) {
      const w = this.rig.wheels[i];
      const st = ws[i];
      w.steer.position.y = w.rest.y + (S.sStatic - st.s);
      if (w.front) w.steer.rotation.y = this.steerRad || 0;
      w.spin.rotation.x = (w.spin.rotation.x + st.omega * dt) % (Math.PI * 2);
    }

    // Brake lights
    const brakeGlow = this.isBraking || this.handbrake ? 4.5 : 1.3;
    for (const m of this.rig.brakeMaterials) m.emissiveIntensity = brakeGlow;

    // Nitro flames / upshift afterfire pops
    if (this.lastShift === 'up' && this.throttle > 0.6) {
      this._popTimer = 0.09;
      this.lastShift = null;
    } else if (this.lastShift) this.lastShift = null;
    this._popTimer = Math.max(0, this._popTimer - dt);

    const level = this.nitro.activeLevel;
    const u = this.flameMaterial.uniforms;
    u.uTime.value += dt;
    let target = 0;
    let key = level;
    if (level !== 'NONE') target = 1;
    else if (this._popTimer > 0) { target = 0.8; key = 'POP'; }
    this._flameStrength += (target - this._flameStrength) * Math.min(1, dt * (target > this._flameStrength ? 30 : 9));
    this.flames.visible = this._flameStrength > 0.02;
    if (this.flames.visible && FLAME_COLORS[key]) {
      u.uColor.value.lerp(FLAME_COLORS[key], Math.min(1, dt * 12));
      u.uLength.value += (FLAME_LENGTH[key] - u.uLength.value) * Math.min(1, dt * 10);
      u.uWidth.value = key === 'ULTIMATE' ? 0.15 : key === 'POP' ? 0.08 : 0.11;
      u.uStrength.value = this._flameStrength * (0.85 + Math.random() * 0.3);
    }
  }

  dispose() {
    carFactory.disposeRig(this.rig);
    this.flameMaterial.dispose();
    this.flames.dispose();
  }
}
