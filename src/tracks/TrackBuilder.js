/**
 * ASPHALT ROYAL — Track builder
 * Turns a closed 3D spline + a spec into a complete, drivable circuit:
 *  - arc-length samples (uniform t → checkpoints, AI, progress), local-search projection with segment interpolation
 *  - road slab across the whole barrier corridor (lanes, edge lines, worn wheel tracks, wet puddles), side skirts
 *  - kerbs in corners (computed from curvature), barriers built exactly at the collision corridor
 *  - tunnels (arch shell + light strips), bridges (piers where the road is high above the terrain)
 *  - real stunt-ramp geometry (Rapier colliders: the launch comes from the shape), instanced nitro canisters
 *  - start gantry, grid boxes, terrain heightfield with embankments under the road
 * Every drivable surface is registered in the Rapier world (road, kerbs, ramps, terrain).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE } from '../physics/PhysicsWorld.js';
import { getRoadTextures, getKerbTexture, getConcreteTexture, getSignTexture, getChevronTexture, getTerrainTexture } from './TrackTextures.js';

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Geometry from frames × profile. frames: [{p, out, dist}], profile: [[o, y], ...] (o along `out`). */
export function extrudeProfile(frames, profile, { uScale = 4, closedLoop = false, flip = false } = {}) {
  const pos = [], uv = [], idx = [];
  const P = profile.length;
  const vLen = [0];
  for (let k = 1; k < P; k++) vLen.push(vLen[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  for (const f of frames) {
    for (let k = 0; k < P; k++) {
      const [o, y] = profile[k];
      pos.push(f.p.x + f.out.x * o, f.p.y + y, f.p.z + f.out.z * o);
      uv.push(f.dist / uScale, vLen[k]);
    }
  }
  const F = frames.length;
  const segs = closedLoop ? F : F - 1;
  for (let i = 0; i < segs; i++) {
    const a = i * P, b = ((i + 1) % F) * P;
    for (let k = 0; k < P - 1; k++) {
      if (flip) idx.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
      else idx.push(a + k, b + k, a + k + 1, b + k, b + k + 1, a + k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeInstanced(geometry, material, matrices, { castShadow = false, receiveShadow = false } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, matrices.length));
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.count = matrices.length;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.computeBoundingSphere();
  return mesh;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
export function trs(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) {
  _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, _s.set(sx, sy, sz));
}

export class RaceTrack {
  /**
   * spec: { id, name, points: [[x,y,z],...], roadHalf, shoulder, lanes, roadTone, wet, edgeColor, lineColor,
   *         barrier: 'jersey'|'guardrail'|'expressway', tunnels: [[t0,t1]], bridges: [[t0,t1]], ramps: [...],
   *         pickups, terrain: { colors, height(x,z), scale, roughness }, decorDensity, kerbs: true }
   */
  constructor(spec, { sceneManager, physicsWorld }) {
    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name;
    this.sceneManager = sceneManager;
    this.physicsWorld = physicsWorld && physicsWorld.ready ? physicsWorld : null;
    this.roadHalf = spec.roadHalf;
    this.wallHalfWidth = spec.roadHalf + spec.shoulder;
    this.roadWidth = this.wallHalfWidth * 2; // legacy field (AI lane spread etc.)
    this.recoverDistance = this.wallHalfWidth + 40;
    this.group = new THREE.Group();
    this.group.name = `track:${spec.id}`;
    this.ramps = [];
    this.nitroPickups = [];
    this.checkpoints = [];
    this.decorDensity = spec.decorDensity ?? sceneManager.preset.decorDensity ?? 1;
    this.stats = { colliders: 0, instances: 0 };

    this._buildSamples();
    this._buildRoad();
    if (spec.kerbs !== false) this._buildKerbs();
    this._buildBarriers();
    for (const [t0, t1] of spec.tunnels || []) this._buildTunnel(t0, t1);
    this._buildBridges();
    this._buildRamps();
    this._buildPickups(spec.pickups ?? 10);
    this._buildStart();
    this._buildCheckpoints(12);
    if (spec.terrain) this._buildTerrain();
  }

  // ------------------------------------------------------------------ sampling & queries
  _buildSamples() {
    const pts = this.spec.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.length = this.curve.getLength();
    const N = Math.max(200, Math.round(this.length / (this.spec.sampleSpacing || 2)));
    this.samples = [];
    let dist = 0;
    for (let i = 0; i < N; i++) {
      const t = i / N;
      const point = this.curve.getPointAt(t);
      const tan3 = this.curve.getTangentAt(t);
      const tangent = new THREE.Vector3(tan3.x, 0, tan3.z).normalize();
      const right = new THREE.Vector3().crossVectors(UP, tangent).normalize(); // points to the track's +lateral side
      if (i > 0) dist += point.distanceTo(this.samples[i - 1].point);
      this.samples.push({ i, t, point, tangent, right, slope: tan3.y, dist, curvature: 0, elevated: false, tunnel: false });
    }
    // signed curvature (yaw change per metre), smoothed
    const raw = [];
    for (let i = 0; i < N; i++) {
      const a = this.samples[(i - 3 + N) % N], b = this.samples[(i + 3) % N];
      const ya = Math.atan2(a.tangent.x, a.tangent.z), yb = Math.atan2(b.tangent.x, b.tangent.z);
      let d = yb - ya;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      raw.push(d / ((6 * this.length) / N));
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) s += raw[(i + k + N) % N];
      this.samples[i].curvature = s / 9; // yaw change per metre (signed)
    }
    // Auto-detect elevated sections (bridges) from the natural ground
    const nat = this.spec.terrain?.height;
    const gY = this.spec.groundY ?? -0.5;
    for (const s of this.samples) if (s.point.y - (nat ? nat(s.point.x, s.point.z) : gY) > 3.5) s.elevated = true;
    for (const [t0, t1] of this.spec.bridges || []) this._markRange(t0, t1, 'elevated');
    for (const [t0, t1] of this.spec.tunnels || []) this._markRange(t0, t1, 'tunnel');
  }

  _markRange(t0, t1, key) {
    for (const s of this.samples) if (this._inRange(s.t, t0, t1)) s[key] = true;
  }

  _inRange(t, t0, t1) {
    return t0 <= t1 ? t >= t0 && t <= t1 : t >= t0 || t <= t1;
  }

  getSampleAt(t) {
    const N = this.samples.length;
    const f = (((t % 1) + 1) % 1) * N;
    const i0 = Math.floor(f) % N, i1 = (i0 + 1) % N, k = f - Math.floor(f);
    const a = this.samples[i0], b = this.samples[i1];
    return {
      t: (((t % 1) + 1) % 1),
      point: a.point.clone().lerp(b.point, k),
      tangent: a.tangent.clone().lerp(b.tangent, k).normalize(),
      right: a.right.clone().lerp(b.right, k).normalize(),
      curvature: a.curvature + (b.curvature - a.curvature) * k
    };
  }

  curvatureAt(t) {
    const N = this.samples.length;
    return this.samples[Math.floor((((t % 1) + 1) % 1) * N) % N].curvature;
  }

  /** Projection with a per-object cached index (local search) and segment interpolation. */
  projectPoint(pos, owner = null) {
    const S = this.samples, N = S.length;
    let best = -1, bestD = Infinity;
    const cached = owner && owner._trackIdx !== undefined ? owner._trackIdx : -1;
    const scan = (from, count) => {
      for (let k = 0; k < count; k++) {
        const i = (from + k + N) % N;
        const p = S[i].point;
        const d = (pos.x - p.x) ** 2 + (pos.z - p.z) ** 2 + ((pos.y - p.y) * 0.5) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
    };
    if (cached >= 0) scan(cached - 30, 61);
    if (best < 0 || bestD > 40 * 40) { best = -1; bestD = Infinity; scan(0, N); }
    if (owner) owner._trackIdx = best;
    // refine on the segment towards the closer neighbour
    const a = S[best];
    const nxt = S[(best + 1) % N], prv = S[(best - 1 + N) % N];
    const toward = (pos.x - a.point.x) * a.tangent.x + (pos.z - a.point.z) * a.tangent.z;
    const b = toward >= 0 ? nxt : prv;
    const segX = b.point.x - a.point.x, segZ = b.point.z - a.point.z;
    const segL2 = segX * segX + segZ * segZ || 1;
    let k = ((pos.x - a.point.x) * segX + (pos.z - a.point.z) * segZ) / segL2;
    k = Math.min(1, Math.max(0, k));
    const point = a.point.clone().lerp(b.point, k);
    const tangent = a.tangent.clone().lerp(b.tangent, k).normalize();
    const right = a.right.clone().lerp(b.right, k).normalize();
    const lateralOffset = (pos.x - point.x) * right.x + (pos.z - point.z) * right.z;
    let t = a.t + (toward >= 0 ? k : -k) / N;
    t = ((t % 1) + 1) % 1;
    return { t, point, tangent, right, lateralOffset, distance: Math.hypot(pos.x - point.x, pos.z - point.z), index: best };
  }

  heightAt(x, z) {
    return this.projectPoint({ x, y: 0, z }).point.y;
  }

  getStartGridPose(slot) {
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const back = 14 + row * 9 + (col > 0 ? 4 : 0);
    const s = this.getSampleAt(1 - back / this.length);
    const lateral = col * Math.min(4.2, this.roadHalf * 0.4);
    return {
      x: s.point.x + s.right.x * lateral,
      y: s.point.y + 0.25,
      z: s.point.z + s.right.z * lateral,
      yaw: Math.atan2(s.tangent.x, s.tangent.z)
    };
  }

  getMinimapPoints() {
    if (!this._mini) {
      const step = Math.max(1, Math.floor(this.samples.length / 160));
      this._mini = [];
      for (let i = 0; i < this.samples.length; i += step) this._mini.push({ x: this.samples[i].point.x, z: this.samples[i].point.z });
    }
    return this._mini;
  }

  /** Frames along the track at lateral offset (positive = sample.right side), every `step` samples. */
  frames(offset, { step = 1, yOff = 0, filter = null, closed = true } = {}) {
    const out = [];
    for (let i = 0; i < this.samples.length; i += step) {
      const s = this.samples[i];
      if (filter && !filter(s)) continue;
      const out3 = s.right.clone().multiplyScalar(Math.sign(offset) || 1);
      out.push({ p: s.point.clone().addScaledVector(s.right, offset).add(new THREE.Vector3(0, yOff, 0)), out: out3, dist: s.dist, s });
    }
    if (closed && !filter && out.length) out.push({ ...out[0], dist: this.length });
    return out;
  }

  /** Contiguous runs of samples satisfying a predicate → arrays of frames (for kerbs, tunnels, bridges). */
  runs(pred, offset, opts = {}) {
    const N = this.samples.length;
    const runs = [];
    let start = -1;
    for (let i = 0; i <= N; i++) {
      const ok = i < N && pred(this.samples[i]);
      if (ok && start < 0) start = i;
      if (!ok && start >= 0) { runs.push([start, i - 1]); start = -1; }
    }
    // merge wrap-around run
    if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === N - 1) {
      const last = runs.pop();
      runs[0] = [last[0], runs[0][1] + N];
    }
    return runs.map(([a, b]) => {
      const fr = [];
      for (let i = a; i <= b; i++) {
        const s = this.samples[i % N];
        const out3 = s.right.clone().multiplyScalar(Math.sign(offset) || 1);
        fr.push({ p: s.point.clone().addScaledVector(s.right, offset).add(new THREE.Vector3(0, opts.yOff || 0, 0)), out: out3, dist: s.dist + (i >= N ? this.length : 0), s });
      }
      return fr;
    });
  }

  _addCollider(mesh, surface) {
    if (!this.physicsWorld) return;
    this.physicsWorld.addObjectTrimesh(mesh, surface);
    this.stats.colliders++;
  }

  // ------------------------------------------------------------------ road
  _buildRoad() {
    const sp = this.spec;
    const W = this.wallHalfWidth;
    const tex = getRoadTextures(`${sp.id}-road`, {
      lanes: sp.lanes, roadHalf: sp.roadHalf, wallHalf: W, tone: sp.roadTone || [92, 94, 98],
      wet: !!sp.wet, edge: sp.edgeColor, line: sp.lineColor, centerDouble: sp.centerDouble
    });
    const tile = 16;
    tex.map.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(sp.wet ? 0.18 : 0.4, sp.wet ? 0.18 : 0.4),
      roughness: 1,
      metalness: 0,
      // the Tokyo HDRI holds very bright city lights: even at 0.1 its puddle reflections read as a golden glare
      envMapIntensity: sp.wet ? 0 : 0.45
    });
    // top surface (2 verts across), u across corridor, v along length
    const L = this.frames(-W);
    const R = this.frames(W);
    const pos = [], uv = [], idx = [], nrm = [];
    for (let i = 0; i < L.length; i++) {
      pos.push(L[i].p.x, L[i].p.y, L[i].p.z, R[i].p.x, R[i].p.y, R[i].p.z);
      const v = L[i].dist / tile;
      uv.push(0, v, 1, v);
      nrm.push(0, 1, 0, 0, 1, 0);
      if (i < L.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // keep winding facing up
    const n0 = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0);
    if (n0.y < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
    const road = new THREE.Mesh(g, mat);
    road.receiveShadow = true;
    road.name = 'road';
    this.group.add(road);
    this._addCollider(road, SURFACE.ROAD);
    this.roadMaterial = mat;

    // slab sides + underside (reads as a real deck on bridges)
    const slabMat = new THREE.MeshStandardMaterial({ map: getConcreteTexture('#8d8f92'), roughness: 0.9 });
    const prof = [[0, 0], [0.35, -0.2], [0.35, -1.6], [-W, -1.6]];
    for (const side of [-1, 1]) {
      const fr = this.frames(side * W);
      const geo = extrudeProfile(fr, prof, { uScale: 6, flip: side < 0 });
      const m = new THREE.Mesh(geo, slabMat);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  _buildKerbs() {
    const sp = this.spec;
    const mat = new THREE.MeshStandardMaterial({ map: getKerbTexture(), roughness: 0.55 });
    const thr = sp.kerbCurvature ?? 0.006;
    const geos = [];
    for (const side of [-1, 1]) {
      // kerb on the inside AND outside of corners, outside the edge line
      const runs = this.runs((s) => Math.abs(s.curvature) > thr && !s.tunnel, side * this.roadHalf);
      for (const fr of runs) {
        if (fr.length < 6) continue;
        const prof = [[-0.05, 0.0], [0.1, 0.07], [0.95, 0.07], [1.25, 0.0]];
        const g = extrudeProfile(fr, prof, { uScale: 3, flip: side < 0 });
        // UV: v across → stretch stripes along length: swap so stripes run across
        const uvA = g.attributes.uv;
        for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getY(i) * 0.6, uvA.getX(i) * 0.75);
        geos.push(g);
      }
    }
    if (!geos.length) return;
    const merged = mergeGeometries(geos);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this._addCollider(mesh, SURFACE.KERB);
  }

  // ------------------------------------------------------------------ barriers
  _buildBarriers() {
    const type = this.spec.barrier || 'jersey';
    const W = this.wallHalfWidth;
    const concrete = new THREE.MeshStandardMaterial({ map: getConcreteTexture(this.spec.barrierTint || '#a3a39e'), roughness: 0.85 });
    // brushed, not mirror: a smooth rail turns into a long white streak under bloom at bonnet height
    const steel = new THREE.MeshStandardMaterial({ color: 0xa9b0b8, metalness: 0.7, roughness: 0.62 });
    const reflector = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(this.spec.reflectorColor || '#ffb000'), emissiveIntensity: 0.6 });
    const geosC = [], geosS = [], geosR = [];
    const postM = [];
    for (const side of [-1, 1]) {
      const fr = this.frames(side * W, { filter: (s) => !s.tunnel, closed: false });
      // break the barrier into contiguous runs (tunnels interrupt it)
      const runs = this.runs((s) => !s.tunnel, side * W);
      for (const r of runs) {
        if (r.length < 2) continue;
        if (type === 'jersey' || type === 'expressway') {
          const prof = [[0, 0], [0.02, 0.08], [0.12, 0.32], [0.24, 0.84], [0.3, 0.84], [0.62, 0]];
          geosC.push(extrudeProfile(r, prof, { uScale: 3, flip: side < 0 }));
          geosR.push(extrudeProfile(r, [[0.245, 0.5], [0.255, 0.62]], { uScale: 3, flip: side < 0 }));
          if (type === 'expressway') {
            // steel handrail on top + sound panel rail
            geosS.push(extrudeProfile(r, [[0.26, 0.98], [0.3, 1.02], [0.34, 0.98], [0.3, 0.94], [0.26, 0.98]], { uScale: 3, flip: side < 0 }));
            for (let i = 0; i < r.length; i += 3) {
              const f = r[i];
              postM.push(trs(f.p.x + f.out.x * 0.3, f.p.y + 0.88, f.p.z + f.out.z * 0.3, Math.atan2(f.s.tangent.x, f.s.tangent.z), 1, 1, 1));
            }
          }
        } else {
          // W-beam guardrail on steel posts
          const prof = [[0.0, 0.52], [0.06, 0.58], [0.0, 0.64], [0.06, 0.7], [0.0, 0.76], [0.02, 0.8], [0.09, 0.8], [0.09, 0.5], [0.02, 0.5], [0.0, 0.52]];
          geosS.push(extrudeProfile(r, prof, { uScale: 4, flip: side < 0 }));
          for (let i = 0; i < r.length; i += 2) {
            const f = r[i];
            postM.push(trs(f.p.x + f.out.x * 0.2, f.p.y + 0.4, f.p.z + f.out.z * 0.2, Math.atan2(f.s.tangent.x, f.s.tangent.z), 1, 1, 1));
          }
        }
      }
      void fr;
    }
    const add = (geos, mat, cast) => {
      if (!geos.length) return;
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
    };
    add(geosC, concrete, true);
    add(geosS, steel, false);
    add(geosR, reflector, false);
    if (postM.length) {
      const postGeo = type === 'expressway' ? new THREE.BoxGeometry(0.08, 0.2, 0.08) : new THREE.BoxGeometry(0.15, 0.85, 0.12);
      this.group.add(makeInstanced(postGeo, steel, postM));
      this.stats.instances += postM.length;
    }
  }

  // ------------------------------------------------------------------ tunnels / bridges
  _buildTunnel(t0, t1) {
    const W = this.wallHalfWidth;
    const H = 7.2;
    const prof = [];
    // inner arch, from right wall base over the top to the left wall base (in "right" offset space)
    prof.push([W + 0.4, 0], [W + 0.4, 4.6]);
    for (let k = 1; k < 10; k++) {
      const a = (k / 10) * Math.PI;
      prof.push([Math.cos(a) * (W + 0.4), 4.6 + Math.sin(a) * (H - 4.6)]);
    }
    prof.push([-(W + 0.4), 4.6], [-(W + 0.4), 0]);
    const fr = this.runs((s) => this._inRange(s.t, t0, t1), 0)[0];
    if (!fr) return;
    for (const f of fr) f.out = f.s.right.clone();
    const mat = new THREE.MeshStandardMaterial({ map: getConcreteTexture(this.spec.tunnelTint || '#c9c4b8'), roughness: 0.7, side: THREE.DoubleSide });
    const shell = new THREE.Mesh(extrudeProfile(fr, prof, { uScale: 4 }), mat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    this.group.add(shell);
    // outer skin (so the tunnel reads as a solid structure / hillside from outside)
    const outer = prof.map(([o, y]) => [o * 1.12, y * 1.12 + (y > 0.1 ? 0.6 : 0)]);
    const skin = new THREE.Mesh(extrudeProfile(fr, outer, { uScale: 8, flip: true }), new THREE.MeshStandardMaterial({ color: this.spec.tunnelOuter || 0x3a3d42, roughness: 0.95 }));
    skin.castShadow = true;
    this.group.add(skin);
    // light strips
    const lights = [];
    for (let i = 0; i < fr.length; i += 4) {
      const f = fr[i];
      const yaw = Math.atan2(f.s.tangent.x, f.s.tangent.z);
      for (const side of [-1, 1]) {
        const o = side * (W * 0.55);
        lights.push(trs(f.p.x + f.s.right.x * o, f.p.y + H - 0.55 - Math.abs(o) * 0.12, f.p.z + f.s.right.z * o, yaw, 1, 1, 1));
      }
    }
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(this.spec.tunnelLight || '#ffd9a0'), emissiveIntensity: 3.2 });
    this.group.add(makeInstanced(new THREE.BoxGeometry(0.5, 0.12, 3.2), lampMat, lights));
    // portals
    const portalMat = new THREE.MeshStandardMaterial({ map: getConcreteTexture('#7d7f82'), roughness: 0.9 });
    for (const f of [fr[0], fr[fr.length - 1]]) {
      const yaw = Math.atan2(f.s.tangent.x, f.s.tangent.z);
      const g = new THREE.BoxGeometry((W + 3) * 2, 2.2, 1.6);
      const m = new THREE.Mesh(g, portalMat);
      m.position.set(f.p.x, f.p.y + H + 0.6, f.p.z);
      m.rotation.y = yaw;
      m.castShadow = true;
      this.group.add(m);
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, H + 1.6, 1.8), portalMat);
        col.position.set(f.p.x + f.s.right.x * side * (W + 1.4), f.p.y + (H + 1.6) / 2, f.p.z + f.s.right.z * side * (W + 1.4));
        col.rotation.y = yaw;
        this.group.add(col);
      }
    }
  }

  _buildBridges() {
    const nat = this.spec.terrain?.height;
    const piers = [];
    const mat = new THREE.MeshStandardMaterial({ map: getConcreteTexture('#9c9a95'), roughness: 0.85 });
    for (let i = 0; i < this.samples.length; i += 15) {
      const s = this.samples[i];
      const ground = nat ? nat(s.point.x, s.point.z) : (this.spec.groundY ?? -0.5);
      const h = s.point.y - 1.6 - ground;
      if (!s.elevated || h < 2.5) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      piers.push(trs(s.point.x, ground + h / 2, s.point.z, yaw, 1, h, 1));
    }
    if (!piers.length) return;
    // hammerhead pier: column + cap merged
    const col = new THREE.BoxGeometry(3.2, 1, 2.2);
    this.group.add(makeInstanced(col, mat, piers, { castShadow: true, receiveShadow: true }));
    const caps = piers.map((m) => {
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      m.decompose(p, q, sc);
      return new THREE.Matrix4().compose(p.setY(p.y + sc.y / 2 - 0.5), q, new THREE.Vector3(1, 1, 1));
    });
    this.group.add(makeInstanced(new THREE.BoxGeometry(this.wallHalfWidth * 1.7, 1.0, 2.6), mat, caps, { castShadow: true }));
    this.stats.instances += piers.length * 2;
  }

  // ------------------------------------------------------------------ ramps & pickups
  _buildRamps() {
    for (const r of this.spec.ramps || []) {
      const L = r.length || 16, Wd = r.width || 7, H = r.height || 3;
      const barrel = r.type === 'barrel';
      const st = 6;
      const top = [], left = [], right = [];
      const t0 = r.t - (L / 2) / this.length;
      for (let k = 0; k <= st; k++) {
        const s = this.getSampleAt(t0 + ((k / st) * L) / this.length);
        const c = s.point.clone().addScaledVector(s.right, r.lateral || 0);
        const hk = (k / st) * H;
        const curve = Math.sin((k / st) * Math.PI * 0.5) * 0.15 * H; // slight kicker curve
        const y = c.y + hk * 0.85 + curve;
        top.push([c.clone().addScaledVector(s.right, -Wd / 2).setY(y + 0.02), c.clone().addScaledVector(s.right, Wd / 2).setY(y + 0.02)]);
        left.push(c.clone().addScaledVector(s.right, -Wd / 2).setY(c.y));
        right.push(c.clone().addScaledVector(s.right, Wd / 2).setY(c.y));
      }
      // top surface (drivable) — the collider
      const pos = [], uv = [], idx = [];
      top.forEach(([a, b], k) => {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
        uv.push(0, (k / st) * (L / 7), 1, (k / st) * (L / 7));
        if (k < st) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
      const surfMat = new THREE.MeshStandardMaterial({ map: getChevronTexture(barrel ? '#00c8ff' : '#ff5a00'), roughness: 0.5, metalness: 0.6, emissive: new THREE.Color(barrel ? '#00a0ff' : '#ff4000'), emissiveIntensity: 0.08 });
      const surf = new THREE.Mesh(g, surfMat);
      surf.receiveShadow = true;
      surf.castShadow = true;
      this.group.add(surf);
      this._addCollider(surf, barrel ? SURFACE.BARREL : SURFACE.RAMP);
      // side panels + rear face (steel frame look)
      const sidePos = [];
      const sIdx = [];
      const pushQuadStrip = (bottom, topEdge) => {
        const base = sidePos.length / 3;
        for (let k = 0; k <= st; k++) sidePos.push(bottom[k].x, bottom[k].y, bottom[k].z, topEdge[k].x, topEdge[k].y, topEdge[k].z);
        for (let k = 0; k < st; k++) { const i = base + k * 2; sIdx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
      };
      pushQuadStrip(left, top.map((p) => p[0]));
      pushQuadStrip(right, top.map((p) => p[1]));
      const lb = left[st], rb = right[st], lt = top[st][0], rt = top[st][1];
      const base = sidePos.length / 3;
      sidePos.push(lb.x, lb.y, lb.z, rb.x, rb.y, rb.z, lt.x, lt.y, lt.z, rt.x, rt.y, rt.z);
      sIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
      sg.setIndex(sIdx);
      sg.computeVertexNormals();
      const side = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.7, roughness: 0.45, side: THREE.DoubleSide }));
      side.castShadow = true;
      this.group.add(side);
      const sMid = this.getSampleAt(r.t);
      this.ramps.push({ t: r.t, lateral: r.lateral || 0, length: L, width: Wd, height: H, type: r.type || 'flat', position: sMid.point.clone().addScaledVector(sMid.right, r.lateral || 0), forward: sMid.tangent.clone(), right: sMid.right.clone() });
    }
  }

  _buildPickups(count) {
    const body = new THREE.CylinderGeometry(0.42, 0.42, 1.3, 16);
    const cap1 = new THREE.CylinderGeometry(0.3, 0.42, 0.22, 16).translate(0, 0.76, 0);
    const cap2 = new THREE.CylinderGeometry(0.42, 0.3, 0.22, 16).translate(0, -0.76, 0);
    const ring = new THREE.TorusGeometry(0.47, 0.05, 8, 24).rotateX(Math.PI / 2);
    const geo = mergeGeometries([body.toNonIndexed(), cap1.toNonIndexed(), cap2.toNonIndexed(), ring.toNonIndexed()]);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff7a00, emissive: 0xff5a00, emissiveIntensity: 1.4, metalness: 0.7, roughness: 0.25 });
    const mats = [];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      // skip pickups that would sit on a ramp
      const s = this.getSampleAt(t);
      const lateral = ((i % 3) - 1) * this.roadHalf * 0.45;
      const pos = s.point.clone().addScaledVector(s.right, lateral);
      pos.y += 1.2;
      mats.push(trs(pos.x, pos.y, pos.z));
      this.nitroPickups.push({ position: pos, amount: 32, cooldown: 0, index: i, mesh: null });
    }
    this.pickupMesh = makeInstanced(geo, mat, mats);
    this.pickupMesh.frustumCulled = false;
    this.group.add(this.pickupMesh);
  }

  // ------------------------------------------------------------------ start / checkpoints
  _buildStart() {
    const s = this.getSampleAt(0);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const g = new THREE.Group();
    g.position.copy(s.point);
    g.rotation.y = yaw;
    const W = this.wallHalfWidth;
    // chequered line
    const cc = document.createElement('canvas');
    cc.width = 256; cc.height = 32;
    const cx = cc.getContext('2d');
    for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { cx.fillStyle = (x + y) % 2 ? '#111' : '#eee'; cx.fillRect(x * 8, y * 8, 8, 8); }
    const ct = new THREE.CanvasTexture(cc);
    ct.colorSpace = THREE.SRGBColorSpace;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(this.roadHalf * 2, 2.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
    line.position.y = 0.02;
    line.receiveShadow = true;
    g.add(line);
    // gantry: two truss towers + beam + LED board
    const steel = new THREE.MeshStandardMaterial({ color: 0x1b1e24, metalness: 0.8, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10, 1.2), steel);
      tower.position.set(side * (W + 1.2), 5, 0);
      tower.castShadow = true;
      g.add(tower);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 3.6, 1.0, 1.4), steel);
    beam.position.y = 9.6;
    beam.castShadow = true;
    g.add(beam);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.3, 2.6), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: getSignTexture('ASPHALT ROYAL', { style: 'neon', fg: '#ff3b30', w: 1024, h: 160 }), emissiveIntensity: 1.6 }));
    board.position.set(0, 8.1, -0.75);
    board.rotation.y = Math.PI;
    g.add(board);
    const board2 = board.clone();
    board2.position.z = 0.75;
    board2.rotation.y = 0;
    g.add(board2);
    this.group.add(g);
    // grid boxes
    const boxM = [];
    for (let i = 0; i < 6; i++) {
      const p = this.getStartGridPose(i);
      boxM.push(trs(p.x, p.y - 0.23, p.z, p.yaw));
    }
    const boxGeo = new THREE.PlaneGeometry(2.6, 5.4).rotateX(-Math.PI / 2);
    const edges = new THREE.EdgesGeometry(boxGeo);
    void edges;
    const frame = mergeGeometries([
      new THREE.PlaneGeometry(2.6, 0.18).rotateX(-Math.PI / 2).translate(0, 0, 2.6),
      new THREE.PlaneGeometry(0.14, 1.4).rotateX(-Math.PI / 2).translate(-1.23, 0, 2.0),
      new THREE.PlaneGeometry(0.14, 1.4).rotateX(-Math.PI / 2).translate(1.23, 0, 2.0)
    ]);
    this.group.add(makeInstanced(frame, new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), boxM, { receiveShadow: true }));
  }

  _buildCheckpoints(count) {
    this.checkpoints = [];
    for (let i = 0; i < count; i++) {
      const t = ((i + 1) / count) % 1;
      this.checkpoints.push({ index: i, t, position: this.getSampleAt(t).point });
    }
  }

  // ------------------------------------------------------------------ terrain
  _buildTerrain() {
    const T = this.spec.terrain;
    const box = new THREE.Box3();
    for (const s of this.samples) box.expandByPoint(s.point);
    const margin = T.margin ?? 420;
    box.min.x -= margin; box.min.z -= margin; box.max.x += margin; box.max.z += margin;
    const res = Math.round((T.resolution || 150) * Math.min(1.15, 0.65 + this.decorDensity * 0.5));
    const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
    const nat = T.height || (() => (this.spec.groundY ?? -0.5));
    // coarse spatial hash of samples for distance-to-road
    const cell = 40;
    const grid = new Map();
    this.samples.forEach((s, i) => {
      const k = `${Math.floor(s.point.x / cell)},${Math.floor(s.point.z / cell)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    const nearest = (x, z) => {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      let best = null, bd = Infinity;
      for (let r = 0; r <= 3 && !best; r++) {
        for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const list = grid.get(`${cx + i},${cz + j}`);
          if (!list) continue;
          for (const idx of list) {
            const p = this.samples[idx].point;
            const d = (p.x - x) ** 2 + (p.z - z) ** 2;
            if (d < bd) { bd = d; best = this.samples[idx]; }
          }
        }
        if (best && r >= 1) break;
      }
      return best ? { s: best, d: Math.sqrt(bd) } : null;
    };
    const geo = new THREE.PlaneGeometry(sx, sz, res, res).rotateX(-Math.PI / 2);
    geo.translate((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
    const p = geo.attributes.position;
    const W = this.wallHalfWidth;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let h = nat(x, z);
      const n = nearest(x, z);
      if (n) {
        // flat shelf ≥ one terrain cell wide beside the barrier, so grid interpolation never pokes through the road
        const cellW = Math.max(sx, sz) / res;
        const roadY = n.s.point.y - (T.cut ?? 0.45);
        const k = smooth(W + 1.5 + 1.5 * cellW, W + 1.5 * cellW + (T.blend ?? 45), n.d);
        if (n.s.tunnel && T.tunnelHill && n.d < W + 1.5 + 1.5 * cellW) {
          h = roadY; // keep the road corridor clear; the tunnel shell covers it
        } else if (n.s.elevated || n.s.tunnel && T.tunnelHill) {
          if (n.s.tunnel && T.tunnelHill) h = Math.max(h, n.s.point.y + 9 * (1 - smooth(W + 2 + 2 * cellW, W + 60, n.d)));
          // under bridges keep the natural ground (with a small clearance)
          else h = Math.min(h, roadY - 4);
        } else {
          h = roadY * (1 - k) + h * k;
        }
      }
      p.setY(i, h);
    }
    geo.computeVertexNormals();
    const tex = getTerrainTexture(this.spec.id, T.colors, T.noiseScale || 6);
    const rep = sx / (T.tile || 24);
    tex.map.repeat.set(rep, rep);
    tex.normalMap.repeat.set(rep, rep);
    const mat = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: T.roughness ?? 0.95, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    this.group.add(mesh);
    this._addCollider(mesh, SURFACE.OFFROAD);
    this.terrainMesh = mesh;
    this.terrainHeight = (x, z) => {
      // bilinear sample of the built grid
      const fx = ((x - box.min.x) / sx) * res, fz = ((z - box.min.z) / sz) * res;
      const ix = Math.max(0, Math.min(res - 1, Math.floor(fx))), iz = Math.max(0, Math.min(res - 1, Math.floor(fz)));
      const tx = fx - ix, tz = fz - iz;
      const at = (a, b) => p.getY(b * (res + 1) + a);
      return (at(ix, iz) * (1 - tx) + at(ix + 1, iz) * tx) * (1 - tz) + (at(ix, iz + 1) * (1 - tx) + at(ix + 1, iz + 1) * tx) * tz;
    };
  }

  // ------------------------------------------------------------------ per-frame
  update(dt) {
    this._time = (this._time || 0) + dt;
    if (this.pickupMesh) {
      for (const p of this.nitroPickups) {
        if (p.cooldown > 0) p.cooldown -= dt;
        const visible = p.cooldown <= 0;
        const bob = Math.sin(this._time * 3 + p.index) * 0.22;
        this.pickupMesh.setMatrixAt(p.index, visible ? trs(p.position.x, p.position.y + bob, p.position.z, this._time * 2.4 + p.index) : trs(0, -999, 0, 0, 0.0001, 0.0001, 0.0001));
      }
      this.pickupMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.onUpdate) this.onUpdate(dt, this._time);
  }
}
