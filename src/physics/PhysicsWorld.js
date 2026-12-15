/**
 * ASPHALT ROYAL — Rapier3D Collision World
 * Rapier is used as the single source of truth for drivable geometry: the road surface, shoulders,
 * stunt ramps, bridges and tunnel floors are registered as static trimesh / convex colliders, and every
 * wheel of every car probes them with ray casts (suspension). Vehicle dynamics (tyres, engine, mass transfer)
 * run in VehicleController on top of these contacts, so there is no second, competing rigid-body simulation.
 */

import RAPIER from '../../vendor/rapier/rapier.mjs';
import { PHYSICS_CONFIG } from '../config.js';

export const SURFACE = { ROAD: 1, KERB: 2, RAMP: 3, OFFROAD: 4, BARREL: 5 };

export class PhysicsWorld {
  constructor() {
    this.RAPIER = null;
    this.world = null;
    this.ready = false;
    this.surfaceByHandle = new Map();
    this._dirty = false;
    this._ray = null;
    this.raycastsThisFrame = 0;
    this.hasStaticGeometry = false;
    this._hit = { dist: 0, y: 0, nx: 0, ny: 1, nz: 0, surface: 1 };
  }

  async init() {
    if (this.ready && this.world) return true;
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.resetWorld();
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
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
    this.surfaceByHandle.clear();
    this.hasStaticGeometry = false;
    this.world = new this.RAPIER.World({ x: 0, y: PHYSICS_CONFIG.gravity, z: 0 });
    // Safety floor far below everything so a probe never falls forever
    this.addBox({ x: 0, y: -60, z: 0, hx: 5000, hy: 1, hz: 5000, surface: SURFACE.OFFROAD });
  }

  /** Registers a static triangle mesh (BufferGeometry positions in world space). */
  addTrimesh(positions, indices, surface = SURFACE.ROAD) {
    if (!this.world) return null;
    const verts = positions instanceof Float32Array ? positions : new Float32Array(positions);
    const idx = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
    const col = this.world.createCollider(this.RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(1.0));
    this.surfaceByHandle.set(col.handle, surface);
    this._dirty = true;
    this.hasStaticGeometry = true;
    return col;
  }

  /** Registers every mesh of a THREE object (world matrices applied) as one static trimesh. */
  addObjectTrimesh(object3D, surface = SURFACE.ROAD) {
    object3D.updateMatrixWorld(true);
    const pos = [];
    const idx = [];
    object3D.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry;
      const p = g.attributes.position;
      const base = pos.length / 3;
      const v = { x: 0, y: 0, z: 0 };
      const e = o.matrixWorld.elements;
      for (let i = 0; i < p.count; i++) {
        v.x = p.getX(i); v.y = p.getY(i); v.z = p.getZ(i);
        pos.push(
          e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12],
          e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13],
          e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14]
        );
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
      else for (let i = 0; i < p.count; i++) idx.push(base + i);
    });
    if (idx.length === 0) return null;
    return this.addTrimesh(pos, idx, surface);
  }

  addBox({ x, y, z, hx, hy, hz, yaw = 0, surface = SURFACE.OFFROAD }) {
    if (!this.world) return null;
    const h = yaw * 0.5;
    const desc = this.RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) });
    const col = this.world.createCollider(desc);
    this.surfaceByHandle.set(col.handle, surface);
    this._dirty = true;
    return col;
  }

  /** Must run once after colliders are added so the broad-phase knows about them. */
  commit() {
    if (this.world && this._dirty) {
      this.world.step();
      this._dirty = false;
    }
  }

  /**
   * Casts a ray straight down from (x, y, z). Returns { y, nx, ny, nz, surface, dist } or null.
   */
  raycastDown(x, y, z, maxDist) {
    if (!this.world) return null;
    if (this._dirty) this.commit();
    this.raycastsThisFrame++;
    const r = this._ray;
    r.origin.x = x; r.origin.y = y; r.origin.z = z;
    r.dir.x = 0; r.dir.y = -1; r.dir.z = 0;
    const hit = this.world.castRayAndGetNormal(r, maxDist, true);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    // Shared result object (hot path: 4 rays × 120 Hz × every car) — copy if you need to keep it
    const out = this._hit;
    out.dist = toi;
    out.y = y - toi;
    out.nx = hit.normal.x;
    out.ny = hit.normal.y;
    out.nz = hit.normal.z;
    out.surface = this.surfaceByHandle.get(hit.collider.handle) || SURFACE.ROAD;
    if (hit.free) hit.free();
    return out;
  }

  // Legacy API kept for compatibility: vehicles are no longer Rapier rigid bodies.
  createVehicleBody() {
    return null;
  }

  step() {
    if (this._dirty) this.commit();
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
