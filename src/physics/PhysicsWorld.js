/**
 * ASPHALT ROYAL — Rapier3D Physics World Wrapper
 * Loads @dimforge/rapier3d-compat (vendored with inline WASM for GitHub Pages + offline PWA)
 * and manages dynamic vehicle bodies, static barrier colliders, and fixed-timestep stepping.
 */

import RAPIER from '../../vendor/rapier/rapier.mjs';
import { PHYSICS_CONFIG } from '../config.js';

export class PhysicsWorld {
  constructor() {
    this.RAPIER = null;
    this.world = null;
    this.ready = false;
    this.accumulator = 0;
    this.staticColliders = [];
  }

  async init() {
    if (this.ready && this.world) return true;
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.resetWorld();
    this.ready = true;
    return true;
  }

  resetWorld() {
    if (this.world) {
      try {
        this.world.free();
      } catch {
        // ignore double free
      }
    }
    this.staticColliders = [];
    this.world = new this.RAPIER.World({ x: 0, y: PHYSICS_CONFIG.gravity, z: 0 });

    // Large ground plane collider so dynamic bodies always have solid support
    const groundDesc = this.RAPIER.ColliderDesc.cuboid(2500, 1.0, 2500)
      .setTranslation(0, -1.0, 0)
      .setFriction(0.05)
      .setRestitution(0.05);
    this.staticColliders.push(this.world.createCollider(groundDesc));
  }

  createVehicleBody({ x = 0, y = 0.8, z = 0, yaw = 0, mass = 1350 }) {
    if (!this.world) return null;
    const rbDesc = this.RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.25)
      .setAngularDamping(4.0)
      .lockRotations(); // Rotation managed smoothly by arcade VehicleController so cars never flip & get stuck

    const body = this.world.createRigidBody(rbDesc);

    const colliderDesc = this.RAPIER.ColliderDesc.cuboid(1.05, 0.55, 2.35)
      .setDensity(mass / 10.8)
      .setFriction(0.02)
      .setRestitution(0.35);

    const collider = this.world.createCollider(colliderDesc, body);
    return { body, collider, yaw };
  }

  addStaticBox({ x, y, z, hx, hy, hz, yaw = 0, restitution = 0.4 }) {
    if (!this.world) return null;
    const halfYaw = yaw * 0.5;
    const colDesc = this.RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) })
      .setRestitution(restitution)
      .setFriction(0.1);
    const col = this.world.createCollider(colDesc);
    this.staticColliders.push(col);
    return col;
  }

  step(dt) {
    if (!this.world) return;
    const clamped = Math.min(dt, 0.05);
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= PHYSICS_CONFIG.fixedTimeStep && steps < PHYSICS_CONFIG.maxSubSteps) {
      this.world.step();
      this.accumulator -= PHYSICS_CONFIG.fixedTimeStep;
      steps++;
    }
  }

  dispose() {
    if (this.world) {
      try {
        this.world.free();
      } catch {
        // ignore
      }
      this.world = null;
    }
    this.ready = false;
  }
}
