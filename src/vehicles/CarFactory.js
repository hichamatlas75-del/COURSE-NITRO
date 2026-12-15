/**
 * ASPHALT ROYAL — Car Factory
 * Produces a uniform "CarRig" for every vehicle, whatever its source:
 *  - GLB/GLTF models (meshopt-compressed, WebP textures): auto-oriented from the wheel nodes, rescaled,
 *    static parts merged per material (draw-call reduction), wheels rebuilt as steer → spin pivots,
 *    brake calipers kept static, paint / brake-light materials cloned per car for live customisation.
 *  - Procedural premium bodies (ProceduralCar) when a car has no GLB.
 *
 * CarRig = { root, body, wheels[{steer, spin, front, side, radius, rest}], dims, exhausts[], headlightAnchor,
 *            paintMaterials[], brakeMaterials[], headlightMaterials[], caliperMaterials[], ownedMaterials[], source }
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { resolvePath } from '../config.js';
import { buildProceduralCar } from './ProceduralCar.js';

const WHEEL_NODE = /^Wheel(Front|Rear)(L|R)$/i;

function toFloatGeometry(src, matrix) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.attributes[name];
    if (!a) continue;
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(i, k);
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0 && g.index) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  return g;
}

function mergeByMaterial(entries) {
  const groups = new Map();
  for (const e of entries) {
    if (!groups.has(e.material)) groups.set(e.material, []);
    groups.get(e.material).push(e.geometry);
  }
  const out = [];
  for (const [material, geos] of groups) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos.map((g) => (g.index ? g : g)), false);
    if (!geo) continue;
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    out.push({ material, geometry: geo });
  }
  return out;
}

export class CarFactory {
  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.templates = new Map(); // path -> template
    this.pending = new Map();
  }

  /** Loads GLB templates needed for the given detail levels. Never throws (procedural fallback). */
  async preload(cars, details = ['lod']) {
    const jobs = [];
    for (const car of cars) {
      if (car.model?.type !== 'glb') continue;
      for (const d of details) {
        const path = car.model[d] || car.model.lod || car.model.hi;
        if (path) jobs.push(this.loadTemplate(path));
      }
    }
    await Promise.all(jobs);
  }

  async loadTemplate(path) {
    if (this.templates.has(path)) return this.templates.get(path);
    if (this.pending.has(path)) return this.pending.get(path);
    const job = this.loader.loadAsync(resolvePath(path))
      .then((gltf) => {
        const tpl = this._prepareGlb(gltf.scene, path);
        this.templates.set(path, tpl);
        return tpl;
      })
      .catch((err) => {
        console.warn(`[CarFactory] GLB unavailable (${path}), using procedural fallback.`, err);
        this.templates.set(path, null);
        return null;
      })
      .finally(() => this.pending.delete(path));
    this.pending.set(path, job);
    return job;
  }

  _prepareGlb(scene, path) {
    scene.updateMatrixWorld(true);
    const wheelNodes = {};
    scene.traverse((o) => {
      const m = o.name && o.name.match(WHEEL_NODE);
      if (m) wheelNodes[`${m[1][0].toUpperCase()}${m[2].toUpperCase()}`] = o;
    });
    if (!wheelNodes.FL || !wheelNodes.FR || !wheelNodes.RL || !wheelNodes.RR) {
      throw new Error('GLB car needs WheelFrontL/R + WheelRearL/R nodes');
    }
    const centerOf = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const c = { FL: centerOf(wheelNodes.FL), FR: centerOf(wheelNodes.FR), RL: centerOf(wheelNodes.RL), RR: centerOf(wheelNodes.RR) };
    const front = c.FL.clone().add(c.FR).multiplyScalar(0.5);
    const rear = c.RL.clone().add(c.RR).multiplyScalar(0.5);
    const fwd = front.clone().sub(rear).normalize();
    const left = c.FL.clone().sub(c.FR);
    left.addScaledVector(fwd, -left.dot(fwd)).normalize();
    const up = new THREE.Vector3().crossVectors(fwd, left).normalize();
    // Car space basis: +X = left, +Y = up, +Z = forward
    const basis = new THREE.Matrix4().makeBasis(left, up, fwd);
    const toCar = basis.clone().invert();

    // Bounds in car space (rotation only) for scale + placement
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(toCar, o.matrixWorld));
      box.union(tmp);
    });
    const size = box.getSize(new THREE.Vector3());
    const scale = size.z > 2.5 && size.z < 7 ? 1 : 4.6 / size.z;
    const mid = box.getCenter(new THREE.Vector3());
    const offset = new THREE.Matrix4().makeTranslation(-mid.x * scale, -box.min.y * scale, -mid.z * scale);
    const carMatrix = new THREE.Matrix4().multiplyMatrices(offset, new THREE.Matrix4().makeScale(scale, scale, scale)).multiply(toCar);

    const isUnderWheel = (o) => {
      let p = o;
      while (p) {
        const m = p.name && p.name.match(WHEEL_NODE);
        if (m) return `${m[1][0].toUpperCase()}${m[2].toUpperCase()}`;
        p = p.parent;
      }
      return null;
    };

    const bodyEntries = [];
    const wheelEntries = { FL: [], FR: [], RL: [], RR: [] };
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = new THREE.Matrix4().multiplyMatrices(carMatrix, o.matrixWorld);
      const geometry = toFloatGeometry(o.geometry, m);
      const material = o.material;
      const wk = isUnderWheel(o);
      if (wk) wheelEntries[wk].push({ geometry, material, name: o.name || '' });
      else bodyEntries.push({ geometry, material });
    });

    const wheels = [];
    let wheelRadius = 0.35;
    for (const key of ['FL', 'FR', 'RL', 'RR']) {
      const list = wheelEntries[key];
      // Tyre = largest part; its centre is the spin axis
      let biggest = null;
      let bigR = 0;
      for (const e of list) {
        e.geometry.computeBoundingBox();
        const s = e.geometry.boundingBox.getSize(new THREE.Vector3());
        if (s.y > bigR) { bigR = s.y; biggest = e; }
      }
      const center = biggest.geometry.boundingBox.getCenter(new THREE.Vector3());
      wheelRadius = bigR / 2;
      const spinParts = [];
      const staticParts = [];
      for (const e of list) {
        e.geometry.translate(-center.x, -center.y, -center.z);
        if (/brakepad|caliper/i.test(e.name)) staticParts.push(e);
        else spinParts.push(e);
      }
      wheels.push({
        key,
        center,
        front: key[0] === 'F',
        side: key[1] === 'L' ? 1 : -1,
        spin: mergeByMaterial(spinParts),
        fixed: mergeByMaterial(staticParts)
      });
    }

    const bodyParts = mergeByMaterial(bodyEntries);
    const fl = wheels.find((w) => w.key === 'FL').center;
    const rl = wheels.find((w) => w.key === 'RL').center;
    const fr = wheels.find((w) => w.key === 'FR').center;
    const scaledBox = box.clone().applyMatrix4(new THREE.Matrix4().makeScale(scale, scale, scale));
    const sz = scaledBox.getSize(new THREE.Vector3());
    for (const mat of new Set([...bodyParts.map((p) => p.material), ...wheels.flatMap((w) => [...w.spin, ...w.fixed].map((p) => p.material))])) {
      mat.userData.shared = true;
      const n = (mat.name || '').toLowerCase();
      // Real-time budget: screen-space transmission costs a full extra scene render → tinted transparent glass instead
      if (mat.transmission > 0) {
        mat.transmission = 0;
        mat.transparent = true;
        mat.opacity = 0.42;
        mat.color.set(0x1a222c);
        mat.roughness = 0.03;
        mat.metalness = 0.2;
        mat.depthWrite = false;
      }
      if (/^paint 1/.test(n)) {
        mat.metalness = 0.55;
        mat.roughness = 0.3;
        mat.clearcoat = 1;
        mat.clearcoatRoughness = 0.03;
      }
      if (n === 'headlight') mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 2.2);
      if (n === 'signallight' || n === 'brakelight') mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 1.6);
      if (n === 'dashboard') mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 1.2);
      // Logo-sheet emissive (badges on rims/mirrors/plate) must not blow out the bloom
      if (mat.emissiveMap && !['dashboard', 'headlight'].includes(n)) mat.emissiveIntensity = 0.25;
    }

    return {
      path,
      bodyParts,
      wheels,
      dims: {
        length: sz.z,
        width: sz.x,
        height: sz.y,
        wheelBase: fl.z - rl.z,
        track: Math.abs(fl.x - fr.x),
        wheelRadius,
        frontAxleZ: fl.z,
        rearAxleZ: rl.z
      },
      rearZ: -sz.z / 2
    };
  }

  _isPaint(m) { return /^paint 1/i.test(m.name || ''); }

  _instantiateGlb(tpl, { paint, accent }) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const cloned = new Map();
    const paintMaterials = [];
    const brakeMaterials = [];
    const headlightMaterials = [];
    const caliperMaterials = [];
    const matFor = (m) => {
      if (cloned.has(m)) return cloned.get(m);
      let out = m;
      const n = (m.name || '').toLowerCase();
      if (this._isPaint(m)) {
        out = m.clone();
        out.color.set(paint);
        out.userData.shared = false;
        paintMaterials.push(out);
      } else if (n === 'brakelight') {
        out = m.clone();
        out.userData.shared = false;
        if (!out.emissive || out.emissive.getHex() === 0) out.emissive = new THREE.Color(0xff1010);
        brakeMaterials.push(out);
      } else if (n === 'brake') {
        out = m.clone();
        out.color.set(accent);
        out.userData.shared = false;
        caliperMaterials.push(out);
      } else if (n === 'headlight') {
        headlightMaterials.push(m);
      }
      cloned.set(m, out);
      return out;
    };

    for (const part of tpl.bodyParts) {
      const mesh = new THREE.Mesh(part.geometry, matFor(part.material));
      const transparent = part.material.transparent || part.material.transmission > 0;
      mesh.castShadow = !transparent;
      mesh.receiveShadow = this._isPaint(part.material);
      if (transparent) mesh.renderOrder = 2;
      body.add(mesh);
    }

    const wheels = [];
    for (const w of tpl.wheels) {
      const steer = new THREE.Group();
      steer.position.copy(w.center);
      const spin = new THREE.Group();
      for (const p of w.spin) {
        const mesh = new THREE.Mesh(p.geometry, matFor(p.material));
        mesh.castShadow = true;
        spin.add(mesh);
      }
      steer.add(spin);
      for (const p of w.fixed) steer.add(new THREE.Mesh(p.geometry, matFor(p.material)));
      root.add(steer);
      wheels.push({ steer, spin, front: w.front, side: w.side, radius: tpl.dims.wheelRadius, rest: steer.position.clone() });
    }

    const rz = tpl.rearZ;
    return {
      root,
      body,
      wheels,
      dims: { ...tpl.dims },
      exhausts: [new THREE.Vector3(-0.42, 0.38, rz + 0.05), new THREE.Vector3(0.42, 0.38, rz + 0.05)],
      headlightAnchor: new THREE.Vector3(0, 0.7, tpl.dims.length / 2),
      paintMaterials,
      brakeMaterials,
      headlightMaterials,
      caliperMaterials,
      ownedMaterials: [...paintMaterials, ...brakeMaterials, ...caliperMaterials],
      source: `glb:${tpl.path}`
    };
  }

  /**
   * detail: 'hi' | 'lod'. Uses the GLB if its template is loaded, else the procedural archetype.
   */
  create(carConfig, { paint, accent, detail = 'lod' } = {}) {
    const colors = { paint: paint || carConfig.defaultColor || '#e62429', accent: accent || carConfig.accentColor || '#ff6b00' };
    const model = carConfig.model || {};
    if (model.type === 'glb') {
      const tpl = this.templates.get(model[detail]) || this.templates.get(model.lod) || this.templates.get(model.hi);
      if (tpl) return this._instantiateGlb(tpl, colors);
    }
    return buildProceduralCar(model.archetype || model.fallbackArchetype || 'hyper', { ...colors, badge: model.badge });
  }

  disposeRig(rig) {
    if (!rig) return;
    for (const m of rig.ownedMaterials || []) m.dispose();
  }
}

/** Shared factory: templates are loaded once (Game.init) and reused by every Vehicle. */
export const carFactory = new CarFactory();
