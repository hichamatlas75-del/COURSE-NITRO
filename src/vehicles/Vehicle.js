/**
 * ASPHALT ROYAL — Sculpted 3D Supercar Entity
 * Builds distinct aerodynamic supercar geometry per bodyStyle (gt, aero, stealth, muscle-hyper, hyper)
 * using ExtrudeGeometry + metallic clearcoat PBR materials, rotating wheels, LED lights,
 * carbon aero wings, brake lights, and dynamic nitro afterburner cones.
 */

import * as THREE from 'three';
import { computeEffectiveStats } from './VehicleStats.js';
import { NitroSystem } from './NitroSystem.js';

export class Vehicle {
  constructor({ id, name, carConfig, customization = {}, isPlayer = false, physicsWorld = null }) {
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

    // Transform & motion state
    this.position = new THREE.Vector3(0, 0.55, 0);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.verticalVelocity = 0;
    this.yaw = 0;
    this.speedMs = 0;
    this.speedKmh = 0;
    this.steerAngle = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.driftScoreCurrent = 0;
    this.driftDistance = 0;
    this.totalStuntScore = 0;
    this.isAirborne = false;
    this.airTime = 0;
    this.isBraking = false;

    // Stunt animation state (barrel roll / 360 flat spin)
    this.activeStunt = null;
    this.stuntRoll = 0;
    this.stuntSpin = 0;
    this.suspensionBounce = 0;

    // Race progress state
    this.trackProgress = 0;
    this.trackLateralOffset = 0;
    this.lap = 1;
    this.nextCheckpoint = 0;
    this.totalProgress = 0;
    this.finished = false;
    this.finishTimeMs = null;
    this.eliminated = false;

    // 3D Hierarchy
    this.root = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.root.add(this.chassisGroup);

    this.wheels = [];
    this.frontWheelPivots = [];
    this.flameMeshes = [];
    this.brakeLightMat = null;
    this.bodyMaterial = null;
    this.accentMaterial = null;
    this.nitroLight = null;

    this._buildSupercarMesh();

    // Optional Rapier3D physics body
    this.physicsBody = null;
    if (physicsWorld && physicsWorld.ready) {
      const created = physicsWorld.createVehicleBody({
        x: this.position.x,
        y: this.position.y,
        z: this.position.z,
        yaw: this.yaw,
        mass: this.stats.mass
      });
      if (created) {
        this.physicsBody = created.body;
      }
    }
  }

  _buildSupercarMesh() {
    const style = this.carConfig.bodyStyle || 'gt';

    this.bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.customization.color),
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08
    });

    this.accentMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.carConfig.accentColor || '#ff6b00'),
      metalness: 0.5,
      roughness: 0.3,
      emissive: new THREE.Color(this.carConfig.accentColor || '#ff6b00'),
      emissiveIntensity: 0.25
    });

    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.45,
      roughness: 0.45
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1220,
      metalness: 0.2,
      roughness: 0.08,
      transmission: 0.35,
      transparent: true,
      opacity: 0.88,
      clearcoat: 1.0
    });

    // 1. Sculpted side profile extruded for true wedge supercar silhouette (not a cube!)
    const profile = new THREE.Shape();
    const noseHeight = style === 'hyper' ? 0.34 : style === 'stealth' ? 0.38 : 0.42;
    const roofHeight = style === 'hyper' ? 1.02 : style === 'muscle-hyper' ? 1.15 : 1.08;
    profile.moveTo(-2.25, 0.28);
    profile.lineTo(-2.35, 0.56);
    profile.lineTo(-1.85, 0.84);
    profile.lineTo(-0.75, roofHeight);
    profile.lineTo(0.45, roofHeight * 0.96);
    profile.lineTo(1.35, 0.64);
    profile.lineTo(2.25, noseHeight + 0.14);
    profile.lineTo(2.38, noseHeight);
    profile.lineTo(2.28, 0.22);
    profile.lineTo(-2.25, 0.22);
    profile.closePath();

    const bodyWidth = style === 'hyper' ? 1.98 : style === 'muscle-hyper' ? 2.02 : 1.88;
    const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
      depth: bodyWidth,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.11,
      bevelThickness: 0.11
    });
    extrudeGeo.center();
    // Rotate so +Z is forward nose!
    extrudeGeo.rotateY(-Math.PI / 2);

    const mainBody = new THREE.Mesh(extrudeGeo, this.bodyMaterial);
    mainBody.position.y = 0.62;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    this.chassisGroup.add(mainBody);

    // 2. Sculpted front & rear fenders (widebody stance)
    const fenderGeo = new THREE.BoxGeometry(0.32, 0.36, 1.18);
    const fenderPositions = [
      [-bodyWidth * 0.48, 0.54, 1.28],
      [bodyWidth * 0.48, 0.54, 1.28],
      [-bodyWidth * 0.51, 0.58, -1.3],
      [bodyWidth * 0.51, 0.58, -1.3]
    ];
    for (const [fx, fy, fz] of fenderPositions) {
      const fender = new THREE.Mesh(fenderGeo, this.bodyMaterial);
      fender.position.set(fx, fy, fz);
      fender.castShadow = true;
      this.chassisGroup.add(fender);
    }

    // 3. Tinted aerodynamic cockpit canopy
    const canopyGeo = new THREE.BoxGeometry(bodyWidth * 0.72, 0.44, 1.75);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 0.98, -0.1);
    canopy.rotation.x = 0.08;
    this.chassisGroup.add(canopy);

    // 4. Carbon front splitter, side skirts & rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.16, 0.08, 0.55), carbonMat);
    splitter.position.set(0, 0.24, 2.24);
    this.chassisGroup.add(splitter);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.06, 0.22, 0.35), carbonMat);
    diffuser.position.set(0, 0.30, -2.30);
    this.chassisGroup.add(diffuser);

    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 2.3), carbonMat);
      skirt.position.set(side * (bodyWidth * 0.52), 0.24, 0);
      this.chassisGroup.add(skirt);

      // Accent aero stripe along side
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 2.1), this.accentMaterial);
      stripe.position.set(side * (bodyWidth * 0.54), 0.48, -0.05);
      this.chassisGroup.add(stripe);
    }

    // 5. Rear GT Wing (distinct per style)
    const wingY = style === 'hyper' ? 1.24 : style === 'aero' ? 1.20 : 1.12;
    const wingSpan = style === 'hyper' ? bodyWidth + 0.28 : bodyWidth + 0.12;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(wingSpan, 0.06, 0.38), carbonMat);
    wingBlade.position.set(0, wingY, -2.14);
    wingBlade.rotation.x = -0.14;
    wingBlade.castShadow = true;
    this.chassisGroup.add(wingBlade);

    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, wingY - 0.72, 0.22), carbonMat);
      strut.position.set(side * 0.52, (wingY + 0.72) * 0.5, -2.05);
      this.chassisGroup.add(strut);

      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.44), this.accentMaterial);
      endplate.position.set(side * (wingSpan * 0.5), wingY, -2.14);
      this.chassisGroup.add(endplate);
    }

    // 6. LED DRL Headlights
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdff6ff,
      emissiveIntensity: 2.2
    });
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.16), headlightMat);
      lamp.position.set(side * 0.68, 0.52, 2.34);
      lamp.rotation.y = side * -0.22;
      this.chassisGroup.add(lamp);
    }

    // 7. Full-width LED Tail Light Bar (brightens on brake)
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xff1e27,
      emissive: 0xff1118,
      emissiveIntensity: 1.5
    });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.88, 0.10, 0.08), this.brakeLightMat);
    tailBar.position.set(0, 0.68, -2.38);
    this.chassisGroup.add(tailBar);

    // 8. Exhaust tips + Twin Dynamic Nitro Afterburner Cones
    const exhaustMat = new THREE.MeshStandardMaterial({
      color: 0x8b95a5,
      metalness: 0.9,
      roughness: 0.2
    });
    const exhaustOffsets = style === 'hyper' ? [-0.46, -0.18, 0.18, 0.46] : [-0.42, 0.42];
    for (const ex of exhaustOffsets) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 12), exhaustMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.34, -2.42);
      this.chassisGroup.add(pipe);
    }

    const flameGeo = new THREE.ConeGeometry(0.18, 1.85, 10);
    flameGeo.rotateX(-Math.PI / 2);
    flameGeo.translate(0, 0, -0.92);

    for (const ex of [-0.42, 0.42]) {
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xff7a00,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, 0.34, -2.46);
      flame.visible = false;
      this.chassisGroup.add(flame);
      this.flameMeshes.push(flame);
    }

    this.nitroLight = new THREE.PointLight(0xff6b00, 0, 12);
    this.nitroLight.position.set(0, 0.55, -2.9);
    this.chassisGroup.add(this.nitroLight);

    // 9. Four Detailed Wheels with Metallic Rims & Brake Calipers
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.85, metalness: 0.1 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.22, metalness: 0.92 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0xe62429, roughness: 0.3, metalness: 0.5 });

    const wheelSpecs = [
      { x: -bodyWidth * 0.52, y: 0.37, z: 1.38, front: true },
      { x: bodyWidth * 0.52, y: 0.37, z: 1.38, front: true },
      { x: -bodyWidth * 0.54, y: 0.39, z: -1.36, front: false },
      { x: bodyWidth * 0.54, y: 0.39, z: -1.36, front: false }
    ];

    for (const ws of wheelSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(ws.x, ws.y, ws.z);

      const wheelGroup = new THREE.Group();
      const radius = ws.front ? 0.37 : 0.39;
      const width = ws.front ? 0.28 : 0.34;

      const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelGroup.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.02, 10), rimMat);
      rim.rotation.z = Math.PI / 2;
      wheelGroup.add(rim);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, width + 0.04, 8), caliperMat);
      hub.rotation.z = Math.PI / 2;
      wheelGroup.add(hub);

      pivot.add(wheelGroup);
      this.chassisGroup.add(pivot);
      this.wheels.push(wheelGroup);
      if (ws.front) this.frontWheelPivots.push(pivot);
    }
  }

  setPaintColor(hexColor) {
    this.customization.color = hexColor;
    if (this.bodyMaterial) {
      this.bodyMaterial.color.set(hexColor);
    }
  }

  refreshStats(customization) {
    this.customization = { ...this.customization, ...customization };
    this.stats = computeEffectiveStats(this.carConfig, this.customization);
    this.nitro.capacity = this.stats.nitroCapacity;
    if (customization.color) this.setPaintColor(customization.color);
  }

  setPose(x, y, z, yaw) {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.speedMs = 0;
    this.speedKmh = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.isAirborne = false;
    this.airTime = 0;
    this.activeStunt = null;
    this.stuntRoll = 0;
    this.stuntSpin = 0;
    this.syncToPhysicsBody();
    this.syncVisuals(0.016);
  }

  getForwardVector() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  getRightVector() {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  startStunt(type, rotations = 1) {
    this.activeStunt = {
      type,
      targetRotations: rotations,
      elapsed: 0
    };
    this.stuntRoll = 0;
    this.stuntSpin = 0;
  }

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
    this.stuntRoll = 0;
    this.stuntSpin = 0;
    this.airTime = 0;
    this.suspensionBounce = -0.18;

    if (points < 120) return null;

    this.totalStuntScore += points;
    this.nitro.addCharge(Math.min(45, points * 0.045));
    return { label, points };
  }

  syncToPhysicsBody() {
    if (!this.physicsBody) return;
    try {
      this.physicsBody.setTranslation(
        { x: this.position.x, y: this.position.y, z: this.position.z },
        true
      );
      this.physicsBody.setLinvel(
        { x: this.velocity.x, y: this.verticalVelocity, z: this.velocity.z },
        true
      );
    } catch {
      // ignore if physics world reset
    }
  }

  syncVisuals(dt) {
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.yaw + this.driftAngle * 0.35 + this.stuntSpin, 0);

    // Suspension bounce recovery
    this.suspensionBounce = THREE.MathUtils.lerp(this.suspensionBounce, 0, Math.min(1, dt * 10));

    // Pitch on acceleration/brake & airborne nose lift
    const targetPitch = this.isAirborne
      ? THREE.MathUtils.clamp(-this.verticalVelocity * 0.022, -0.28, 0.25)
      : (this.isBraking ? 0.045 : this.nitro.activeLevel !== 'NONE' ? -0.045 : 0);

    // Body roll on steering/drifting + barrel roll stunt
    const targetRoll = this.activeStunt?.type === 'BARREL ROLL'
      ? this.stuntRoll
      : -this.steerAngle * 0.08 - this.driftAngle * 0.14;

    this.chassisGroup.position.y = this.suspensionBounce;
    this.chassisGroup.rotation.x = THREE.MathUtils.lerp(this.chassisGroup.rotation.x, targetPitch, Math.min(1, dt * 8));
    this.chassisGroup.rotation.z = this.activeStunt?.type === 'BARREL ROLL'
      ? targetRoll
      : THREE.MathUtils.lerp(this.chassisGroup.rotation.z, targetRoll, Math.min(1, dt * 9));

    // Wheel rotation & front steering angle
    const wheelSpin = this.speedMs * dt * 2.5;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpin;
    }
    for (const pivot of this.frontWheelPivots) {
      pivot.rotation.y = this.steerAngle * 0.55;
    }

    // Brake light glow
    if (this.brakeLightMat) {
      this.brakeLightMat.emissiveIntensity = this.isBraking ? 4.2 : 1.4;
    }

    // Nitro afterburner flames & glow
    const level = this.nitro.activeLevel;
    const active = level !== 'NONE';
    const flameColors = {
      NORMAL: 0xff7a00,
      PERFECT: 0x00d9ff,
      ULTIMATE: 0xff1e56
    };
    const flameLength = level === 'ULTIMATE' ? 1.85 : level === 'PERFECT' ? 1.45 : 1.05;

    for (const flame of this.flameMeshes) {
      flame.visible = active;
      if (active) {
        flame.material.color.setHex(flameColors[level] || 0xff7a00);
        const flicker = 0.85 + Math.random() * 0.35;
        flame.scale.set(
          level === 'ULTIMATE' ? 1.35 : 1.0,
          level === 'ULTIMATE' ? 1.35 : 1.0,
          flameLength * flicker
        );
      }
    }

    if (this.nitroLight) {
      this.nitroLight.intensity = active ? (level === 'ULTIMATE' ? 6.5 : level === 'PERFECT' ? 4.5 : 3.0) : 0;
      if (active) this.nitroLight.color.setHex(flameColors[level] || 0xff7a00);
    }
  }
}
