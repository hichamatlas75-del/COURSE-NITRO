/**
 * ASPHALT ROYAL — Procedural Premium Car Generator
 * Builds smooth, lofted automotive bodies (not boxes) from per-archetype design curves:
 * superellipse cross-sections with tumblehome, real wheel arches + liners, glass greenhouse with painted roof,
 * panel gaps (doors / hood / deck), headlight & tail-light clusters, grille, splitter, side skirts, diffuser fins,
 * airfoil wing or ducktail, mirrors, exhausts, visible cockpit, and multi-spoke wheels with tyres, discs & calipers.
 *
 * Three distinct architectures: HYPER (mid-engine wedge), GT (long-hood fastback), MUSCLE (notchback brute).
 * Geometry is generated once per archetype and merged per material (≈12 draw calls for a body).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getPanelGapTexture,
  getCarbonTexture,
  getTreadNormalMap,
  getSidewallTexture,
  getDiscTexture,
  getGrilleTexture,
  getBadgeTexture,
  getLightLensTexture
} from './CarTextures.js';

// ---------- design curves ----------
function curve(keys) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const [t0, v0] = keys[i - 1];
        const [t1, v1] = keys[i];
        const u = (t - t0) / (t1 - t0);
        const s = u * u * (3 - 2 * u);
        return v0 + (v1 - v0) * s;
      }
    }
    return keys[keys.length - 1][1];
  };
}

export const ARCHETYPES = {
  hyper: {
    L: 4.62, W: 2.02, R: 0.355, tyreW: 0.3, rearTyreW: 0.36, rearAxle: 0.215, frontAxle: 0.815,
    n: 3.4, tumble: 0.2,
    w: [[0, 0.84], [0.08, 0.95], [0.22, 1.0], [0.42, 0.93], [0.6, 0.91], [0.8, 0.985], [0.93, 0.93], [1, 0.72]],
    yb: [[0, 0.36], [0.06, 0.2], [0.5, 0.15], [0.94, 0.16], [1, 0.24]],
    ys: [[0, 0.64], [0.22, 0.72], [0.45, 0.62], [0.8, 0.58], [1, 0.37]],
    yt: [[0, 0.87], [0.08, 0.95], [0.3, 0.97], [0.42, 0.95], [0.6, 0.83], [0.8, 0.72], [0.94, 0.55], [1, 0.42]],
    cabin: { z0: 0.33, roofRear: 0.44, roofFront: 0.6, z1: 0.79, roofY: 1.13, base: 0.78, top: 0.52 },
    seams: { doors: [0.62, 0.42], hood: 0.82, deck: 0.31, bumper: 0.95 },
    wing: { type: 'gt', zn: 0.035, y: 1.26, span: 0.92, chord: 0.42 },
    sideIntake: true, exhausts: [[-0.16, 0.42], [0.16, 0.42]], exhaustR: 0.065,
    spokes: 5, spokeStyle: 'twin', badge: 'VX'
  },
  gt: {
    L: 4.78, W: 1.98, R: 0.35, tyreW: 0.28, rearTyreW: 0.33, rearAxle: 0.2, frontAxle: 0.79,
    n: 3.0, tumble: 0.24,
    w: [[0, 0.86], [0.1, 0.96], [0.22, 0.99], [0.45, 0.92], [0.62, 0.92], [0.8, 0.975], [0.95, 0.9], [1, 0.7]],
    yb: [[0, 0.34], [0.07, 0.21], [0.5, 0.17], [0.94, 0.19], [1, 0.27]],
    ys: [[0, 0.7], [0.2, 0.76], [0.5, 0.69], [0.8, 0.67], [1, 0.46]],
    yt: [[0, 0.9], [0.06, 0.97], [0.18, 0.96], [0.3, 0.93], [0.5, 0.9], [0.62, 0.86], [0.8, 0.8], [0.95, 0.66], [1, 0.52]],
    cabin: { z0: 0.1, roofRear: 0.34, roofFront: 0.52, z1: 0.65, roofY: 1.27, base: 0.8, top: 0.56 },
    seams: { doors: [0.6, 0.38], hood: 0.68, deck: 0.1, bumper: 0.95 },
    wing: { type: 'ducktail', zn: 0.02, y: 1.0, span: 0.86, chord: 0.22 },
    sideIntake: false, exhausts: [[-0.36, 0.3], [-0.24, 0.3], [0.24, 0.3], [0.36, 0.3]], exhaustR: 0.05,
    spokes: 10, spokeStyle: 'multi', badge: 'PX'
  },
  muscle: {
    L: 4.86, W: 2.02, R: 0.37, tyreW: 0.3, rearTyreW: 0.36, rearAxle: 0.19, frontAxle: 0.78,
    n: 5.0, tumble: 0.1,
    w: [[0, 0.92], [0.05, 0.98], [0.2, 1.0], [0.5, 0.95], [0.8, 0.99], [0.96, 0.97], [1, 0.9]],
    yb: [[0, 0.3], [0.05, 0.24], [0.5, 0.19], [0.95, 0.22], [1, 0.3]],
    ys: [[0, 0.78], [0.2, 0.82], [0.5, 0.76], [0.8, 0.78], [1, 0.7]],
    yt: [[0, 0.95], [0.04, 1.0], [0.2, 1.0], [0.26, 0.99], [0.62, 0.95], [0.85, 0.93], [0.97, 0.88], [1, 0.8]],
    cabin: { z0: 0.27, roofRear: 0.37, roofFront: 0.55, z1: 0.66, roofY: 1.36, base: 0.84, top: 0.62 },
    seams: { doors: [0.62, 0.38], hood: 0.68, deck: 0.25, bumper: 0.96 },
    wing: { type: 'duckbill', zn: 0.02, y: 1.06, span: 0.9, chord: 0.18 },
    sideIntake: false, hoodScoop: true, exhausts: [[-0.66, 0.26], [0.66, 0.26]], exhaustR: 0.06,
    spokes: 6, spokeStyle: 'solid', badge: 'TR'
  }
};

// APEX: long-tail Le-Mans-style hypercar — lower, wider, longer tail, canopy cockpit, shark fin, huge wing.
ARCHETYPES.apex = {
  ...ARCHETYPES.hyper,
  L: 4.95, W: 2.06, R: 0.36, rearAxle: 0.25, frontAxle: 0.82, n: 3.0, tumble: 0.28,
  w: [[0, 0.8], [0.1, 0.93], [0.26, 1.0], [0.45, 0.88], [0.62, 0.86], [0.82, 1.0], [0.94, 0.95], [1, 0.66]],
  yb: [[0, 0.3], [0.06, 0.17], [0.5, 0.13], [0.94, 0.14], [1, 0.2]],
  ys: [[0, 0.6], [0.26, 0.7], [0.5, 0.56], [0.82, 0.58], [1, 0.33]],
  yt: [[0, 0.84], [0.1, 0.9], [0.3, 0.93], [0.45, 0.88], [0.62, 0.78], [0.82, 0.74], [0.94, 0.52], [1, 0.37]],
  cabin: { z0: 0.4, roofRear: 0.48, roofFront: 0.62, z1: 0.8, roofY: 1.08, base: 0.62, top: 0.42 },
  seams: { doors: [0.64, 0.46], hood: 0.84, deck: 0.38, bumper: 0.96 },
  wing: { type: 'gt', zn: 0.02, y: 1.22, span: 0.98, chord: 0.5 },
  sharkFin: true, sideIntake: true, exhausts: [[0, 0.5]], exhaustR: 0.085,
  spokes: 7, spokeStyle: 'twin', badge: 'AR'
};

// STRIKE: angular wedge hypercar — knife-edge nose, flat sides, very low roof, roof scoop + big wing.
ARCHETYPES.strike = {
  ...ARCHETYPES.hyper,
  L: 4.72, W: 2.1, R: 0.36, rearAxle: 0.22, frontAxle: 0.8, n: 6.0, tumble: 0.34,
  w: [[0, 0.7], [0.1, 0.92], [0.24, 1.0], [0.44, 0.95], [0.6, 0.93], [0.8, 1.0], [0.94, 0.9], [1, 0.62]],
  yb: [[0, 0.3], [0.06, 0.18], [0.5, 0.14], [0.94, 0.15], [1, 0.18]],
  ys: [[0, 0.62], [0.24, 0.68], [0.45, 0.6], [0.8, 0.55], [1, 0.3]],
  yt: [[0, 0.82], [0.1, 0.9], [0.3, 0.92], [0.44, 0.9], [0.6, 0.78], [0.8, 0.66], [0.94, 0.46], [1, 0.33]],
  cabin: { z0: 0.36, roofRear: 0.46, roofFront: 0.58, z1: 0.8, roofY: 1.07, base: 0.7, top: 0.44 },
  seams: { doors: [0.63, 0.44], hood: 0.83, deck: 0.34, bumper: 0.96 },
  wing: { type: 'gt', zn: 0.03, y: 1.28, span: 0.96, chord: 0.46 },
  hoodScoop: true, sideIntake: true, exhausts: [[-0.1, 0.4], [0, 0.4], [0.1, 0.4]], exhaustR: 0.055,
  spokes: 6, spokeStyle: 'twin', badge: 'SK'
};

// RAVAGE: wide-body track GT — boxed arches, tall shoulders, quad exhaust, swan-neck-style GT wing.
ARCHETYPES.ravage = {
  ...ARCHETYPES.gt,
  L: 4.7, W: 2.12, R: 0.365, tyreW: 0.31, rearTyreW: 0.37, rearAxle: 0.2, frontAxle: 0.8, n: 4.2, tumble: 0.28,
  w: [[0, 0.84], [0.08, 0.97], [0.2, 1.0], [0.36, 0.88], [0.62, 0.88], [0.8, 1.0], [0.94, 0.95], [1, 0.74]],
  yb: [[0, 0.32], [0.06, 0.19], [0.5, 0.16], [0.94, 0.18], [1, 0.25]],
  ys: [[0, 0.68], [0.2, 0.78], [0.5, 0.66], [0.8, 0.7], [1, 0.42]],
  yt: [[0, 0.9], [0.06, 0.98], [0.2, 0.98], [0.32, 0.94], [0.55, 0.88], [0.7, 0.86], [0.82, 0.82], [0.95, 0.64], [1, 0.48]],
  cabin: { z0: 0.18, roofRear: 0.36, roofFront: 0.52, z1: 0.68, roofY: 1.22, base: 0.78, top: 0.5 },
  seams: { doors: [0.61, 0.39], hood: 0.7, deck: 0.16, bumper: 0.95 },
  wing: { type: 'gt', zn: 0.02, y: 1.34, span: 0.94, chord: 0.38 },
  sideIntake: true, hoodScoop: false, exhausts: [[-0.3, 0.3], [-0.18, 0.3], [0.18, 0.3], [0.3, 0.3]], exhaustR: 0.055,
  spokes: 5, spokeStyle: 'solid', badge: 'RV'
};

const templateCache = new Map();
const wheelCache = new Map();

// ---------- geometry helpers ----------
function superRing(N, w, yb, ys, yt, n, tumble) {
  const pts = [];
  const ex = 2 / n;
  for (let k = 0; k < N; k++) {
    const th = -Math.PI / 2 + (k / N) * Math.PI * 2;
    const c = Math.cos(th);
    const s = Math.sin(th);
    let x = w * Math.sign(c) * Math.pow(Math.abs(c), ex);
    const yUp = s >= 0;
    const y = ys + (yUp ? yt - ys : ys - yb) * Math.sign(s) * Math.pow(Math.abs(s), yUp ? ex * 0.9 : ex);
    if (yUp && yt > ys) x *= 1 - tumble * Math.pow((y - ys) / (yt - ys), 1.6);
    pts.push([x, y]);
  }
  return pts;
}

/** Lofts rings (arrays of [x,y]) placed at z stations into an indexed BufferGeometry. */
function loft(zs, rings, { closed = true, capStart = false, capEnd = false } = {}) {
  const N = rings[0].length;
  const pos = [];
  const uv = [];
  const idx = [];
  const ringStride = closed ? N + 1 : N;
  for (let i = 0; i < zs.length; i++) {
    const r = rings[i];
    for (let k = 0; k < ringStride; k++) {
      const p = r[k % N];
      pos.push(p[0], p[1], zs[i]);
      uv.push(k / (ringStride - 1), i / (zs.length - 1));
    }
  }
  for (let i = 0; i < zs.length - 1; i++) {
    for (let k = 0; k < ringStride - 1; k++) {
      const a = i * ringStride + k;
      const b = a + 1;
      const c = a + ringStride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const addCap = (i, flip) => {
    const r = rings[i];
    let cx = 0;
    let cy = 0;
    r.forEach((p) => { cx += p[0]; cy += p[1]; });
    const center = pos.length / 3;
    pos.push(cx / N, cy / N, zs[i]);
    uv.push(0.5, 0.5);
    for (let k = 0; k < N; k++) {
      const a = i * ringStride + k;
      const b = i * ringStride + ((k + 1) % N);
      if (flip) idx.push(center, b, a);
      else idx.push(center, a, b);
    }
  };
  if (capStart) addCap(0, false);
  if (capEnd) addCap(zs.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ensures outward-facing normals using a probe point that must face +Y or a given direction. */
function orientOutward(g, probeDir = new THREE.Vector3(0, 1, 0)) {
  const n = g.attributes.normal;
  const p = g.attributes.position;
  let best = -Infinity;
  let bestI = 0;
  for (let i = 0; i < p.count; i++) {
    const d = p.getX(i) * probeDir.x + p.getY(i) * probeDir.y + p.getZ(i) * probeDir.z;
    if (d > best) { best = d; bestI = i; }
  }
  const dot = n.getX(bestI) * probeDir.x + n.getY(bestI) * probeDir.y + n.getZ(bestI) * probeDir.z;
  if (dot < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      const t = ix[i + 1];
      ix[i + 1] = ix[i + 2];
      ix[i + 2] = t;
    }
    g.index.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}

function placed(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  geo.applyMatrix4(m);
  return geo;
}

function normalizeForMerge(g) {
  let geo = g.index ? g.toNonIndexed() : g;
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  for (const name of Object.keys(geo.attributes)) {
    if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
  }
  geo.morphAttributes = {};
  return geo;
}

function mirrorX(geo) {
  const g = geo.clone();
  g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
  // Restore winding after reflection
  const idx = g.index;
  if (idx) {
    const a = idx.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
  } else {
    const p = g.attributes.position.array;
    const swap = (arr, size) => {
      for (let i = 0; i < arr.length; i += size * 3) {
        for (let k = 0; k < size; k++) {
          const t = arr[i + size + k];
          arr[i + size + k] = arr[i + size * 2 + k];
          arr[i + size * 2 + k] = t;
        }
      }
    };
    swap(p, 3);
    if (g.attributes.uv) swap(g.attributes.uv.array, 2);
  }
  g.computeVertexNormals();
  return g;
}

function airfoilShape(chord, thickness) {
  const s = new THREE.Shape();
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const x = i / N;
    const t = 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    const px = (x - 0.5) * chord;
    if (i === 0) s.moveTo(px, t * chord);
    else s.lineTo(px, t * chord);
  }
  for (let i = N; i >= 0; i--) {
    const x = i / N;
    const t = 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    s.lineTo((x - 0.5) * chord, -t * chord * 0.35);
  }
  return s;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// ---------- wheels ----------
function buildWheelTemplate(R, width, spokes, style) {
  const key = `${R}-${width}-${spokes}-${style}`;
  if (wheelCache.has(key)) return wheelCache.get(key);
  const rimR = R * 0.7;
  const hw = width / 2;

  // Tyre: lathe profile with rounded shoulders, axle along X
  const prof = [
    new THREE.Vector2(rimR * 1.01, -hw + 0.012),
    new THREE.Vector2(rimR + (R - rimR) * 0.45, -hw - 0.004),
    new THREE.Vector2(R - 0.03, -hw + 0.004),
    new THREE.Vector2(R - 0.006, -hw + 0.03),
    new THREE.Vector2(R, -hw + 0.06),
    new THREE.Vector2(R, hw - 0.06),
    new THREE.Vector2(R - 0.006, hw - 0.03),
    new THREE.Vector2(R - 0.03, hw - 0.004),
    new THREE.Vector2(rimR + (R - rimR) * 0.45, hw + 0.004),
    new THREE.Vector2(rimR * 1.01, hw - 0.012)
  ];
  const tyre = new THREE.LatheGeometry(prof, 56);
  tyre.rotateZ(-Math.PI / 2);
  tyre.computeVertexNormals();

  const sidewall = new THREE.RingGeometry(rimR * 1.02, R - 0.035, 48, 1);
  sidewall.rotateY(Math.PI / 2);
  sidewall.translate(hw + 0.006, 0, 0);

  // Rim: barrel + lip + spokes + centre cap + lug nuts (outer face = +X)
  const parts = [];
  const barrel = new THREE.LatheGeometry([
    new THREE.Vector2(rimR * 0.97, -hw + 0.02),
    new THREE.Vector2(rimR, -hw + 0.03),
    new THREE.Vector2(rimR, hw - 0.03),
    new THREE.Vector2(rimR * 1.04, hw - 0.012),
    new THREE.Vector2(rimR * 1.04, hw),
    new THREE.Vector2(rimR * 0.95, hw + 0.004)
  ], 48);
  barrel.rotateZ(-Math.PI / 2);
  parts.push(barrel);

  const hubR = rimR * 0.24;
  const spokeShape = new THREE.Shape();
  const root = style === 'multi' ? 0.032 : style === 'solid' ? 0.07 : 0.05;
  const tip = style === 'multi' ? 0.022 : style === 'solid' ? 0.085 : 0.035;
  spokeShape.moveTo(hubR * 0.8, -root);
  spokeShape.quadraticCurveTo(rimR * 0.6, -root * 0.7, rimR * 0.98, -tip);
  spokeShape.lineTo(rimR * 0.98, tip);
  spokeShape.quadraticCurveTo(rimR * 0.6, root * 0.7, hubR * 0.8, root);
  spokeShape.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 });
  // Shape lies in XY; spoke must lie in the wheel plane (YZ) facing +X
  spokeGeo.rotateY(Math.PI / 2);
  spokeGeo.translate(hw - 0.07, 0, 0);
  const count = style === 'twin' ? spokes * 2 : spokes;
  for (let i = 0; i < count; i++) {
    const g = spokeGeo.clone();
    let a = (i / count) * Math.PI * 2;
    if (style === 'twin') a = Math.floor(i / 2) * ((Math.PI * 2) / spokes) + (i % 2 ? 0.16 : -0.16);
    g.rotateX(a);
    // Concave dish: tilt spokes outwards
    parts.push(g);
  }
  const cap = new THREE.CylinderGeometry(hubR, hubR * 1.1, 0.05, 24);
  cap.rotateZ(Math.PI / 2);
  cap.translate(hw - 0.03, 0, 0);
  parts.push(cap);
  for (let i = 0; i < 5; i++) {
    const nut = new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6);
    nut.rotateZ(Math.PI / 2);
    const a = (i / 5) * Math.PI * 2;
    nut.translate(hw, Math.cos(a) * hubR * 0.62, Math.sin(a) * hubR * 0.62);
    parts.push(nut);
  }
  const rim = mergeGeometries(parts.map(normalizeForMerge));

  const disc = new THREE.CylinderGeometry(rimR * 0.86, rimR * 0.86, 0.028, 40);
  disc.rotateZ(Math.PI / 2);
  disc.translate(hw - 0.16, 0, 0);

  // Caliper: C-shaped arch over the disc (static, steers with the hub)
  const cs = new THREE.Shape();
  const r0 = rimR * 0.62;
  const r1 = rimR * 0.94;
  cs.absarc(0, 0, r1, Math.PI * 0.35, Math.PI * 0.85, false);
  cs.absarc(0, 0, r0, Math.PI * 0.85, Math.PI * 0.35, true);
  const caliper = new THREE.ExtrudeGeometry(cs, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
  caliper.rotateY(Math.PI / 2);
  caliper.translate(hw - 0.2, 0, 0);

  const tpl = { tyre, sidewall, rim, disc, caliper, R, width };
  for (const g of Object.values(tpl)) if (g && g.isBufferGeometry) g.userData.shared = true;
  wheelCache.set(key, tpl);
  return tpl;
}

// ---------- body template ----------
function buildBodyTemplate(archKey) {
  if (templateCache.has(archKey)) return templateCache.get(archKey);
  const A = ARCHETYPES[archKey];
  const L = A.L;
  const HW = A.W / 2;
  const fw = curve(A.w);
  const fyb = curve(A.yb);
  const fys = curve(A.ys);
  const fyt = curve(A.yt);
  const zOf = (zn) => -L / 2 + zn * L;
  const axleR = zOf(A.rearAxle);
  const axleF = zOf(A.frontAxle);
  const wheelY = A.R;
  const archR = A.R + 0.07;

  const byMat = {}; // materialKey -> geometries
  const add = (key, geo) => { (byMat[key] = byMat[key] || []).push(normalizeForMerge(geo)); };

  // --- main body shell ---
  const STATIONS = 72;
  const zs = [];
  const rings = [];
  for (let i = 0; i < STATIONS; i++) {
    const zn = i / (STATIONS - 1);
    const z = zOf(zn);
    const w = fw(zn) * HW;
    const ring = superRing(48, w, fyb(zn), fys(zn), fyt(zn), A.n, A.tumble);
    // Wheel arches: lift the lower flank around each axle
    for (const p of ring) {
      for (const az of [axleR, axleF]) {
        const dz = z - az;
        if (Math.abs(dz) < archR && Math.abs(p[0]) > w * 0.42) {
          const top = wheelY + Math.sqrt(archR * archR - dz * dz);
          if (p[1] < top) p[1] = Math.min(top, fys(zn) + 0.02);
        }
      }
    }
    zs.push(z);
    rings.push(ring);
  }
  const body = orientOutward(loft(zs, rings, { capStart: true, capEnd: true }));
  add('paint', body);

  // Wheel-well liners (dark half tubes)
  for (const az of [axleR, axleF]) {
    for (const side of [-1, 1]) {
      const liner = new THREE.CylinderGeometry(archR, archR, HW * 0.62, 24, 1, true, Math.PI * 0.5, Math.PI);
      liner.rotateZ(Math.PI / 2);
      liner.translate(side * HW * 0.62, wheelY, az);
      add('liner', liner);
    }
  }
  // Underbody tray
  add('trim', placed(new THREE.BoxGeometry(HW * 1.5, 0.04, L * 0.82), { y: 0.17, z: 0 }));

  // --- greenhouse (tinted glass) + painted roof ---
  const C = A.cabin;
  const cz = [];
  const cr = [];
  const roofZ = [];
  const roofR = [];
  const CST = 30;
  const roofTop = (zn) => {
    const deck = fyt(zn);
    if (zn <= C.roofRear) return deck + (C.roofY - deck) * Math.sin(((zn - C.z0) / (C.roofRear - C.z0)) * Math.PI * 0.5);
    if (zn >= C.roofFront) {
      const u = (zn - C.roofFront) / (C.z1 - C.roofFront);
      return C.roofY + (deck - C.roofY) * Math.pow(u, 1.25);
    }
    return C.roofY + 0.015 * Math.sin(((zn - C.roofRear) / (C.roofFront - C.roofRear)) * Math.PI);
  };
  for (let i = 0; i < CST; i++) {
    const zn = C.z0 + (C.z1 - C.z0) * (i / (CST - 1));
    const deck = fyt(zn) - 0.05;
    const top = Math.max(deck + 0.02, roofTop(zn));
    const wBase = C.base * HW * fw(zn);
    const taper = 1 - C.top / C.base;
    cz.push(zOf(zn));
    cr.push(superRing(36, wBase, deck - 0.05, deck, top, 3.2, taper));
    if (zn >= C.roofRear - 0.03 && zn <= C.roofFront + 0.02) {
      const full = superRing(36, wBase, deck - 0.05, deck, top + 0.012, 3.2, taper);
      roofZ.push(zOf(zn));
      // keep only the crown of the section → roof skin
      roofR.push(full.slice(14, 23));
    }
  }
  add('glass', orientOutward(loft(cz, cr, { capStart: true, capEnd: true })));
  if (roofZ.length > 2) {
    add('paint', orientOutward(loft(roofZ, roofR, { closed: false })));
  }
  // B-pillar / window frame strips (gloss black) along the cabin flank
  for (const side of [-1, 1]) {
    const zn = (C.roofRear + C.roofFront) / 2 - 0.02;
    const deck = fyt(zn);
    const h = roofTop(zn) - deck;
    const x = side * C.base * HW * fw(zn) * 0.86;
    add('gloss', placed(new THREE.BoxGeometry(0.05, h * 0.9, 0.09), { x, y: deck + h * 0.45, z: zOf(zn), rz: side * 0.32 }));
  }

  // --- interior: seats, steering wheel, dash ---
  const seatZ = zOf((C.roofRear + C.roofFront) / 2 - 0.02);
  const floorY = fyb(0.5) + 0.12;
  for (const side of [-1, 1]) {
    const seat = placed(new THREE.BoxGeometry(0.46, 0.12, 0.5), { x: side * 0.4, y: floorY + 0.12, z: seatZ });
    const back = placed(new THREE.BoxGeometry(0.46, 0.62, 0.12), { x: side * 0.4, y: floorY + 0.46, z: seatZ - 0.3, rx: -0.22 });
    add('seat', seat);
    add('seat', back);
  }
  const dashZ = zOf(C.roofFront + 0.06);
  add('interior', placed(new THREE.BoxGeometry(HW * 1.5, 0.16, 0.32), { y: fyt(C.roofFront + 0.06) - 0.12, z: dashZ }));
  add('interior', placed(new THREE.TorusGeometry(0.17, 0.022, 8, 24), { x: 0.4, y: fyt(C.roofFront + 0.06) - 0.06, z: dashZ - 0.24, rx: 0.35 }));
  add('interior', placed(new THREE.BoxGeometry(0.18, 0.14, 0.9), { y: floorY + 0.12, z: seatZ + 0.15 }));

  // --- front end: lights, grille, splitter, badge ---
  const frontZn = 0.985;
  const zF = zOf(frontZn);
  const hlZn = archKey === 'muscle' ? 0.975 : 0.93;
  const hlY = archKey === 'muscle' ? fys(hlZn) + 0.02 : (fys(hlZn) + fyt(hlZn)) / 2 + 0.01;
  for (const side of [-1, 1]) {
    const hlShape = archKey === 'muscle' ? roundedRectShape(0.34, 0.11, 0.04) : roundedRectShape(0.42, 0.09, 0.045);
    const hl = new THREE.ExtrudeGeometry(hlShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 });
    hl.rotateY(side * -0.38 + (archKey === 'muscle' ? side * 0.25 : 0));
    hl.rotateX(archKey === 'hyper' ? -0.75 : -0.35);
    const hx = side * HW * fw(hlZn) * (archKey === 'muscle' ? 0.66 : 0.62);
    add('headlight', placed(hl, { x: hx, y: hlY, z: zOf(hlZn) + 0.02 }));
    // LED daytime-running signature (thin bright strip under the lens)
    const drl = new THREE.CapsuleGeometry(0.012, 0.36, 4, 8);
    drl.rotateZ(Math.PI / 2);
    add('drl', placed(drl, { x: hx, y: hlY - 0.065, z: zOf(hlZn) + 0.04, ry: side * -0.35 }));
  }
  // Grille / intake
  const gw = archKey === 'muscle' ? HW * 1.25 : HW * 1.05;
  const gh = archKey === 'muscle' ? 0.2 : 0.16;
  const grilleY = archKey === 'muscle' ? fys(0.99) - 0.06 : fyb(0.99) + 0.13;
  add('grille', placed(new THREE.PlaneGeometry(gw, gh), { y: grilleY, z: zOf(1) + 0.012, rx: -0.15 }));
  // Gloss frame around the intake (rounded-rect ring)
  const frame = roundedRectShape(gw + 0.05, gh + 0.05, 0.04);
  frame.holes.push(roundedRectShape(gw, gh, 0.03));
  add('gloss', placed(new THREE.ExtrudeGeometry(frame, { depth: 0.02, bevelEnabled: false }), { y: grilleY, z: zOf(1) + 0.004, rx: -0.15 }));
  // Carbon splitter
  add('carbon', placed(new THREE.BoxGeometry(HW * Math.min(1.78, fw(0.995) * 1.9), 0.03, 0.28), { y: fyb(0.99) + 0.01, z: zF - 0.02 }));
  // Badge on nose
  add('badge', placed(new THREE.PlaneGeometry(0.16, 0.08), { y: fyt(0.985) + 0.012, z: zOf(0.985), rx: -Math.PI / 2 + 0.5 }));

  // --- flanks: skirts, side intakes, mirrors ---
  for (const side of [-1, 1]) {
    const skirtLen = (A.frontAxle - A.rearAxle) * L - archR * 2.1;
    add('carbon', placed(new THREE.BoxGeometry(0.07, 0.07, skirtLen), {
      x: side * HW * fw(0.5) * 0.98, y: fyb(0.5) + 0.05, z: (axleR + axleF) / 2
    }));
    if (A.sideIntake) {
      const zn = C.z0 + 0.015;
      add('grille', placed(new THREE.PlaneGeometry(0.42, 0.2), {
        x: side * (HW * fw(zn) * 0.985), y: fys(zn) - 0.02, z: zOf(zn) + 0.05, ry: side * Math.PI / 2 - side * 0.12
      }));
    }
    // Mirror housing on a stalk, painted
    const mz = C.roofFront + 0.03;
    const mx = side * (C.base * HW * fw(mz) + 0.1);
    const my = fyt(mz) + 0.12;
    const housing = new THREE.SphereGeometry(0.1, 16, 10);
    add('paint', placed(housing, { x: mx, y: my, z: zOf(mz), sx: 0.75, sy: 0.55, sz: 1.0 }));
    add('gloss', placed(new THREE.BoxGeometry(0.14, 0.03, 0.05), { x: mx - side * 0.09, y: my - 0.05, z: zOf(mz) + 0.02 }));
    add('mirror', placed(new THREE.PlaneGeometry(0.13, 0.07), { x: mx, y: my, z: zOf(mz) - 0.098, ry: Math.PI }));
  }

  // --- rear: tail lights, diffuser, exhausts, wing ---
  const tailZn = 0.012;
  const zR = zOf(tailZn);
  const tlY = (fys(tailZn) + fyt(tailZn)) / 2 + (archKey === 'muscle' ? -0.02 : 0.03);
  const bar = new THREE.CapsuleGeometry(0.024, HW * fw(tailZn) * 1.55, 4, 10);
  bar.rotateZ(Math.PI / 2);
  add('taillight', placed(bar, { y: tlY, z: zR - 0.04 }));
  for (const side of [-1, 1]) {
    const cl = new THREE.ExtrudeGeometry(roundedRectShape(0.32, 0.1, 0.035), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 });
    cl.rotateY(Math.PI);
    add('taillight', placed(cl, { x: side * HW * fw(tailZn) * 0.68, y: tlY - 0.06, z: zR - 0.03 }));
  }
  // Diffuser with vertical strakes
  const dY = fyb(0.02) + 0.06;
  add('carbon', placed(new THREE.BoxGeometry(HW * 1.6, 0.03, 0.42), { y: dY - 0.05, z: zR + 0.14, rx: -0.22 }));
  for (let i = -3; i <= 3; i++) {
    add('carbon', placed(new THREE.BoxGeometry(0.02, 0.15, 0.4), { x: i * HW * 0.21, y: dY, z: zR + 0.14, rx: -0.22 }));
  }
  // Exhausts
  const exhaustAnchors = [];
  for (const [ex, ey] of A.exhausts) {
    const x = ex * (Math.abs(ex) > 0.5 ? HW : 1);
    const tipOut = new THREE.CylinderGeometry(A.exhaustR, A.exhaustR * 1.06, 0.16, 20, 1, true);
    tipOut.rotateX(Math.PI / 2);
    add('chrome', placed(tipOut, { x, y: ey, z: zR - 0.01 }));
    const inner = new THREE.CircleGeometry(A.exhaustR * 0.85, 16);
    add('soot', placed(inner, { x, y: ey, z: zR + 0.03, ry: Math.PI }));
    exhaustAnchors.push(new THREE.Vector3(x, ey, zR - 0.08));
  }
  // Rear badge
  add('badge', placed(new THREE.PlaneGeometry(0.16, 0.08), { y: tlY + 0.1, z: zR - 0.015, ry: Math.PI }));

  // Wing / spoiler
  const Wg = A.wing;
  if (Wg.type === 'gt') {
    const span = A.W * Wg.span;
    const blade = new THREE.ExtrudeGeometry(airfoilShape(Wg.chord, 0.12), { depth: span, bevelEnabled: false, curveSegments: 4 });
    blade.translate(0, 0, -span / 2);
    blade.rotateY(Math.PI / 2);
    blade.rotateX(0.12);
    add('carbon', placed(blade, { y: Wg.y, z: zOf(Wg.zn) + 0.18 }));
    for (const side of [-1, 1]) {
      add('paint', placed(new THREE.BoxGeometry(0.02, 0.28, Wg.chord * 1.25), { x: side * span / 2, y: Wg.y - 0.03, z: zOf(Wg.zn) + 0.18 }));
      const neck = new THREE.BoxGeometry(0.035, Wg.y - fyt(Wg.zn + 0.05) + 0.05, 0.16);
      add('carbon', placed(neck, { x: side * span * 0.26, y: (Wg.y + fyt(Wg.zn + 0.05)) / 2, z: zOf(Wg.zn + 0.06), rx: -0.25 }));
    }
  } else {
    const span = A.W * Wg.span;
    const lip = new THREE.ExtrudeGeometry(airfoilShape(Wg.chord, Wg.type === 'duckbill' ? 0.16 : 0.1), { depth: span, bevelEnabled: false });
    lip.translate(0, 0, -span / 2);
    lip.rotateY(Math.PI / 2);
    lip.rotateX(-0.25);
    add(Wg.type === 'duckbill' ? 'carbon' : 'paint', placed(lip, { y: fyt(Wg.zn + 0.02) + 0.01, z: zOf(Wg.zn) + 0.05 }));
  }
  if (A.hoodScoop) {
    const sc = new THREE.ExtrudeGeometry(roundedRectShape(0.5, 0.12, 0.05), { depth: 0.7, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 });
    add('paint', placed(sc, { y: fyt(0.8) + 0.02, z: zOf(0.74) }));
    add('soot', placed(new THREE.PlaneGeometry(0.42, 0.07), { y: fyt(0.8) + 0.03, z: zOf(0.74) + 0.74 }));
  }
  if (A.sharkFin) {
    const fin = new THREE.Shape();
    fin.moveTo(0, 0);
    fin.lineTo(1.3, 0);
    fin.quadraticCurveTo(0.4, 0.05, 0, 0.32);
    fin.closePath();
    const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false });
    finGeo.rotateY(Math.PI / 2); // tall edge at the roof, tapering back to the tail
    add('paint', placed(finGeo, { x: -0.009, y: fyt(0.45) - 0.03, z: zOf(0.47) }));
  }
  if (archKey === 'hyper' || archKey === 'apex' || archKey === 'strike') {
    // Engine-cover louvres
    for (let i = 0; i < 6; i++) {
      add('carbon', placed(new THREE.BoxGeometry(HW * 0.9, 0.015, 0.05), { y: fyt(0.2 + i * 0.022) + 0.012, z: zOf(0.2 + i * 0.022), rx: 0.35 }));
    }
  }

  const merged = {};
  for (const [k, list] of Object.entries(byMat)) {
    merged[k] = mergeGeometries(list);
    merged[k].computeBoundingSphere();
    merged[k].userData.shared = true;
  }

  const tpl = {
    merged,
    archetype: archKey,
    dims: {
      length: L,
      width: A.W,
      height: C.roofY,
      wheelBase: axleF - axleR,
      track: HW * 1.62,
      wheelRadius: A.R,
      frontAxleZ: axleF,
      rearAxleZ: axleR
    },
    wheelSpecs: [
      { x: HW * 0.82, z: axleF, front: true, w: A.tyreW },
      { x: -HW * 0.82, z: axleF, front: true, w: A.tyreW },
      { x: HW * 0.82, z: axleR, front: false, w: A.rearTyreW },
      { x: -HW * 0.82, z: axleR, front: false, w: A.rearTyreW }
    ],
    exhaustAnchors,
    headlightAnchor: new THREE.Vector3(0, hlY, zF + 0.1),
    seams: A.seams
  };
  templateCache.set(archKey, tpl);
  return tpl;
}

// ---------- materials ----------
function makeMaterials(archKey, paintHex, accentHex, badge) {
  const A = ARCHETYPES[archKey];
  const shared = (m) => { m.userData.shared = true; return m; };
  const S = makeMaterials._shared || (makeMaterials._shared = {
    glass: shared(new THREE.MeshPhysicalMaterial({ color: 0x0b0f15, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.78, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 })),
    trim: shared(new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.75, metalness: 0.2 })),
    liner: shared(new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.95, side: THREE.DoubleSide })),
    gloss: shared(new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: 0.15, metalness: 0.3, clearcoat: 1 })),
    carbon: shared(new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: getCarbonTexture(), roughness: 0.35, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.1 })),
    chrome: shared(new THREE.MeshStandardMaterial({ color: 0xd6dbe2, roughness: 0.12, metalness: 1, side: THREE.DoubleSide })),
    soot: shared(new THREE.MeshBasicMaterial({ color: 0x050505 })),
    seat: shared(new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.85 })),
    interior: shared(new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.6, metalness: 0.2 })),
    grille: shared(new THREE.MeshStandardMaterial({ color: 0xffffff, map: getGrilleTexture(), roughness: 0.5, metalness: 0.6 })),
    mirror: shared(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 1 })),
    headlight: shared(new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: getLightLensTexture(), emissive: 0xcfe6ff, emissiveMap: getLightLensTexture(), emissiveIntensity: 1.6, roughness: 0.05, metalness: 0.2, clearcoat: 1 })),
    drl: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.0) })),
    tyre: shared(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.88, metalness: 0, normalMap: getTreadNormalMap(), normalScale: new THREE.Vector2(0.9, 0.9) })),
    sidewall: shared(new THREE.MeshStandardMaterial({ map: getSidewallTexture(), roughness: 0.85, transparent: false })),
    disc: shared(new THREE.MeshStandardMaterial({ map: getDiscTexture(), roughness: 0.35, metalness: 0.85 }))
  });
  const treadMap = S.tyre.normalMap;
  treadMap.repeat.set(10, 1);

  const panel = getPanelGapTexture(archKey, A.seams);
  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    map: panel,
    metalness: 0.55,
    roughness: 0.3,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envMapIntensity: 1.25
  });
  const rim = new THREE.MeshStandardMaterial({ color: archKey === 'gt' ? 0x9aa1ab : 0x1d2026, roughness: 0.22, metalness: 0.95 });
  const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(accentHex), roughness: 0.35, metalness: 0.3 });
  const taillight = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1018, emissiveIntensity: 2.2, roughness: 0.2 });
  const badgeMat = new THREE.MeshBasicMaterial({ map: getBadgeTexture(badge || A.badge, accentHex), transparent: true });
  return { ...S, paint, rim, caliper, taillight, badge: badgeMat };
}

/**
 * Builds a full car instance for an archetype. Returns the common CarRig interface used by Vehicle.
 */
export function buildProceduralCar(archKey, { paint = '#e62429', accent = '#ff6b00', badge = null } = {}) {
  const key = ARCHETYPES[archKey] ? archKey : 'hyper';
  const tpl = buildBodyTemplate(key);
  const mats = makeMaterials(key, paint, accent, badge);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  for (const [k, geo] of Object.entries(tpl.merged)) {
    const mesh = new THREE.Mesh(geo, mats[k] || mats.trim);
    mesh.castShadow = !['glass', 'badge', 'drl', 'soot', 'interior', 'seat', 'liner', 'mirror'].includes(k);
    mesh.receiveShadow = k === 'paint';
    if (k === 'glass') mesh.renderOrder = 2;
    body.add(mesh);
  }

  const wheels = [];
  for (const ws of tpl.wheelSpecs) {
    const wt = buildWheelTemplate(tpl.dims.wheelRadius, ws.w, ARCHETYPES[key].spokes, ARCHETYPES[key].spokeStyle);
    const steer = new THREE.Group();
    steer.position.set(ws.x, tpl.dims.wheelRadius, ws.z);
    const mount = new THREE.Group();
    if (ws.x < 0) mount.scale.x = -1; // outer face always points away from the car
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(wt.tyre, mats.tyre);
    tyre.castShadow = true;
    spin.add(tyre);
    spin.add(new THREE.Mesh(wt.sidewall, mats.sidewall));
    spin.add(new THREE.Mesh(wt.rim, mats.rim));
    spin.add(new THREE.Mesh(wt.disc, mats.disc));
    mount.add(spin);
    mount.add(new THREE.Mesh(wt.caliper, mats.caliper));
    steer.add(mount);
    root.add(steer);
    wheels.push({ steer, spin, front: ws.front, side: Math.sign(ws.x), radius: tpl.dims.wheelRadius, rest: steer.position.clone() });
  }

  return {
    root,
    body,
    wheels,
    dims: tpl.dims,
    exhausts: tpl.exhaustAnchors.map((v) => v.clone()),
    headlightAnchor: tpl.headlightAnchor.clone(),
    paintMaterials: [mats.paint],
    brakeMaterials: [mats.taillight],
    headlightMaterials: [mats.headlight],
    caliperMaterials: [mats.caliper],
    ownedMaterials: [mats.paint, mats.rim, mats.caliper, mats.taillight, mats.badge],
    source: `procedural:${key}`
  };
}
