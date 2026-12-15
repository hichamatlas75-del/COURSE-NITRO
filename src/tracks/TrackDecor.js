/**
 * ASPHALT ROYAL — Instanced decor kit shared by the three circuits.
 * Everything here is InstancedMesh (one draw call per kind), density-scaled by the graphics preset,
 * and placed with a road-clearance test so nothing ever intrudes on the drivable corridor.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeInstanced, trs } from './TrackBuilder.js';
import { getFacadeTextures, getSignTexture, getFrondTexture, getConcreteTexture } from './TrackTextures.js';

export function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Occupancy grid to avoid overlapping decor. */
export class Occupancy {
  constructor(cell = 6) { this.cell = cell; this.set = new Set(); }
  free(x, z, r) {
    const c = this.cell, n = Math.ceil(r / c);
    const cx = Math.floor(x / c), cz = Math.floor(z / c);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (this.set.has(`${cx + i},${cz + j}`)) return false;
    return true;
  }
  take(x, z, r) {
    const c = this.cell, n = Math.ceil(r / c);
    const cx = Math.floor(x / c), cz = Math.floor(z / c);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) this.set.add(`${cx + i},${cz + j}`);
  }
}

/** Clearance from the road (any sample), using a full projection (decor placement runs once at load). */
export function roadClear(track, x, z, clearance) {
  const p = track.projectPoint({ x, y: 0, z });
  return p.distance > track.wallHalfWidth + clearance;
}

/** Scatter candidates along both sides of the track. */
export function scatter(track, { every = 20, min = 30, max = 120, rand, count = 1, sides = [-1, 1], jitter = 0.5 }) {
  const out = [];
  const N = track.samples.length;
  const step = Math.max(1, Math.round(every / (track.length / N)));
  for (let i = 0; i < N; i += step) {
    const s = track.samples[i];
    for (const side of sides) {
      for (let c = 0; c < count; c++) {
        const off = min + rand() * (max - min);
        const along = (rand() - 0.5) * every * jitter * 2;
        out.push({
          x: s.point.x + s.right.x * side * off + s.tangent.x * along,
          z: s.point.z + s.right.z * side * off + s.tangent.z * along,
          y: s.point.y,
          yaw: Math.atan2(s.tangent.x, s.tangent.z),
          side,
          s
        });
      }
    }
  }
  return out;
}

/** Window-grid towers: UV tiling follows each instance's real size (no stretched windows). */
function facadeMaterial(tex, { emissiveIntensity = 1.4, roughness = 0.35, metalness = 0.6, color = 0xffffff, tileW = 4, tileH = 3.6 }) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    emissiveMap: tex.emissiveMap,
    emissive: 0xffffff,
    emissiveIntensity,
    roughness,
    metalness,
    color
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aUvScale;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv *= aUvScale;\n#endif\n#ifdef USE_EMISSIVEMAP\n vEmissiveMapUv *= aUvScale;\n#endif');
  };
  mat.customProgramCacheKey = () => `facade-${tileW}-${tileH}`;
  mat.userData.tile = [tileW, tileH];
  return mat;
}

export function buildTowers(track, group, placements, { palettes, glass = false, emissiveIntensity = 1.4, litRatio = 0.45, cols = 8, rows = 16, tileW = 4, tileH = 3.6, metalness = 0.6, roughness = 0.35, castShadow = true }) {
  const byPal = palettes.map(() => []);
  placements.forEach((p, i) => byPal[i % palettes.length].push(p));
  let n = 0;
  byPal.forEach((list, k) => {
    if (!list.length) return;
    const tex = getFacadeTextures(`${track.id}-${k}-${glass}`, palettes[k], litRatio, cols, rows, glass);
    const mat = facadeMaterial(tex, { emissiveIntensity, roughness, metalness, tileW, tileH });
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mats = list.map((p) => trs(p.x, p.y, p.z, p.yaw, p.w, p.h, p.d));
    const mesh = makeInstanced(geo, mat, mats, { castShadow, receiveShadow: false });
    const uvScale = new Float32Array(list.length * 2);
    list.forEach((p, i) => { uvScale[i * 2] = Math.max(p.w, p.d) / (cols * tileW); uvScale[i * 2 + 1] = p.h / (rows * tileH); });
    geo.setAttribute('aUvScale', new THREE.InstancedBufferAttribute(uvScale, 2));
    group.add(mesh);
    n += list.length;
  });
  return n;
}

/** Street / expressway lamps along the barrier line. */
export function buildLamps(track, group, { every = 36, height = 10, color = '#ffd9a6', intensity = 3, alternate = true, offset = 0.9, arm = 2.2 }) {
  const poles = [], heads = [];
  const N = track.samples.length;
  const step = Math.max(1, Math.round(every / (track.length / N)));
  let k = 0;
  for (let i = 0; i < N; i += step, k++) {
    const s = track.samples[i];
    if (s.tunnel) continue;
    const sides = alternate ? [k % 2 ? 1 : -1] : [-1, 1];
    for (const side of sides) {
      const off = side * (track.wallHalfWidth + offset);
      const x = s.point.x + s.right.x * off, z = s.point.z + s.right.z * off;
      const yaw = Math.atan2(s.right.x * -side, s.right.z * -side);
      poles.push(trs(x, s.point.y, z, yaw));
      heads.push(trs(x - s.right.x * side * arm, s.point.y + height, z - s.right.z * side * arm, yaw));
    }
  }
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.14, height, 8).translate(0, height / 2, 0),
    new THREE.BoxGeometry(0.1, 0.1, arm).translate(0, height, arm / 2)
  ]);
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.8, roughness: 0.4 });
  group.add(makeInstanced(poleGeo, steel, poles));
  const head = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(color), emissiveIntensity: intensity });
  group.add(makeInstanced(new THREE.BoxGeometry(0.35, 0.12, 0.9), head, heads));
  return poles.length;
}

/** Overhead sign gantries with fictional destination boards. */
export function buildGantries(track, group, list) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x8c939b, metalness: 0.85, roughness: 0.35 });
  for (const g of list) {
    const s = track.getSampleAt(g.t);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const root = new THREE.Group();
    root.position.copy(s.point);
    root.rotation.y = yaw;
    const W = track.wallHalfWidth + 1;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8, 0.5), steel);
      post.position.set(side * W, 4, 0);
      root.add(post);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 0.6, 0.6, 0.6), steel);
    truss.position.y = 7.7;
    root.add(truss);
    const boards = g.boards || [{ text: g.text, sub: g.sub }];
    const bw = Math.min(9, (W * 2 - 2) / boards.length - 0.6);
    boards.forEach((b, i) => {
      const tex = getSignTexture(b.text, { bg: g.bg || '#0b5d2e', fg: '#ffffff', sub: b.sub || '', w: 512, h: 256 });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw * 0.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: g.glow ?? 0.25 }));
      const x = (i - (boards.length - 1) / 2) * (bw + 0.6);
      board.position.set(-x, 7.7 - bw * 0.25 - 0.1, -0.35);
      board.rotation.y = Math.PI;
      root.add(board);
    });
    group.add(root);
  }
}

/** Neon blade signs on buildings (grouped per texture → one InstancedMesh each). */
export function buildNeonSigns(track, group, placements, texts) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const byText = texts.map(() => []);
  placements.forEach((p, i) => byText[i % texts.length].push(p));
  byText.forEach((list, k) => {
    if (!list.length) return;
    const t = texts[k];
    const tex = getSignTexture(t.text, { style: 'neon', fg: t.color, w: t.vertical ? 128 : 512, h: t.vertical ? 512 : 128 });
    if (t.vertical) tex.center.set(0.5, 0.5);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(t.color).multiplyScalar(2.2), side: THREE.DoubleSide, toneMapped: false, fog: true });
    const mats = list.map((p) => trs(p.x, p.y, p.z, p.yaw, p.w, p.h, 1));
    group.add(makeInstanced(geo, mat, mats));
  });
}

/** Palm trees: curved trunk + alpha-tested frond crown (2 draw calls for all palms). */
export function buildPalms(group, placements) {
  if (!placements.length) return 0;
  const trunkParts = [];
  for (let k = 0; k < 8; k++) {
    const seg = new THREE.CylinderGeometry(0.22 - k * 0.012, 0.25 - k * 0.012, 1.2, 8).translate(0.05 * k * k * 0.1, 0.6 + k * 1.15, 0);
    trunkParts.push(seg);
  }
  const trunk = mergeGeometries(trunkParts);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 0.95 });
  const frondGeos = [];
  for (let k = 0; k < 9; k++) {
    const g = new THREE.PlaneGeometry(1.2, 4.2, 1, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 2.1; // 0..4.2 along frond
      p.setY(i, y);
      p.setZ(i, -0.06 * y * y); // droop
    }
    g.rotateX(-Math.PI / 2 + 0.55).rotateY((k / 9) * Math.PI * 2).translate(0.35, 9.3, 0);
    frondGeos.push(g);
  }
  const crown = mergeGeometries(frondGeos);
  crown.computeVertexNormals();
  const frondMat = new THREE.MeshStandardMaterial({ map: getFrondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  const mats = placements.map((p) => trs(p.x, p.y, p.z, p.yaw, p.s, p.s, p.s));
  group.add(makeInstanced(trunk, trunkMat, mats, { castShadow: true }));
  group.add(makeInstanced(crown, frondMat, mats, { castShadow: true }));
  return placements.length;
}

/** Desert rocks: deformed icosahedra, flat-shaded, 3 shape variants. */
export function buildRocks(group, placements, { color = 0x9c6a46, rand }) {
  if (!placements.length) return 0;
  const variants = [0, 1, 2].map((v) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const r = seeded(17 + v * 31);
    const map = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!map.has(key)) map.set(key, 0.75 + r() * 0.5);
      const k = map.get(key);
      p.setXYZ(i, p.getX(i) * k * (1 + v * 0.2), p.getY(i) * k * (0.7 - v * 0.1), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  });
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, map: getConcreteTexture('#b38a66') });
  variants.forEach((g, v) => {
    const list = placements.filter((_, i) => i % 3 === v);
    group.add(makeInstanced(g, mat, list.map((p) => trs(p.x, p.y, p.z, rand() * 6.28, p.s, p.s * (0.6 + rand() * 0.6), p.s * (0.8 + rand() * 0.4))), { castShadow: true, receiveShadow: true }));
  });
  return placements.length;
}

/** Saguaro-style cacti + low desert shrubs. */
export function buildCacti(group, placements) {
  if (!placements.length) return 0;
  const parts = [new THREE.CylinderGeometry(0.28, 0.32, 5, 10).translate(0, 2.5, 0)];
  parts.push(new THREE.CylinderGeometry(0.2, 0.22, 1.4, 8).rotateZ(Math.PI / 2).translate(0.7, 2.2, 0));
  parts.push(new THREE.CylinderGeometry(0.19, 0.2, 2.0, 8).translate(1.35, 3.1, 0));
  parts.push(new THREE.CylinderGeometry(0.18, 0.2, 1.1, 8).rotateZ(Math.PI / 2).translate(-0.55, 3.0, 0));
  parts.push(new THREE.CylinderGeometry(0.17, 0.18, 1.5, 8).translate(-1.05, 3.65, 0));
  const geo = mergeGeometries(parts);
  const mat = new THREE.MeshStandardMaterial({ color: 0x4d6b3a, roughness: 0.8 });
  group.add(makeInstanced(geo, mat, placements.map((p) => trs(p.x, p.y, p.z, p.yaw, p.s, p.s, p.s)), { castShadow: true }));
  return placements.length;
}

export function buildShrubs(group, placements) {
  if (!placements.length) return 0;
  const g = new THREE.IcosahedronGeometry(1, 0).scale(1, 0.55, 1).translate(0, 0.35, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x6b6a3c, roughness: 1, flatShading: true });
  group.add(makeInstanced(g, mat, placements.map((p) => trs(p.x, p.y, p.z, p.yaw, p.s, p.s, p.s))));
  return placements.length;
}

/** Overpass bridge crossing above the circuit (interchange look), with piers outside the corridor. */
export function buildOverpass(track, group, { t, height = 9.5, width = 14, span = 160, angle = Math.PI / 2, color = '#a8a39a' }) {
  const s = track.getSampleAt(t);
  const yaw = Math.atan2(s.tangent.x, s.tangent.z) + angle;
  const root = new THREE.Group();
  root.position.set(s.point.x, s.point.y, s.point.z);
  root.rotation.y = yaw;
  const mat = new THREE.MeshStandardMaterial({ map: getConcreteTexture(color), roughness: 0.85 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 1.4, span), mat);
  deck.position.y = height + 0.7;
  deck.castShadow = true;
  deck.receiveShadow = true;
  root.add(deck);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.0, span), mat);
  for (const side of [-1, 1]) {
    const r = rail.clone();
    r.position.set(side * (width / 2 - 0.2), height + 1.9, 0);
    root.add(r);
  }
  const clear = track.wallHalfWidth + 4;
  for (const z of [-clear / Math.max(0.3, Math.abs(Math.sin(angle))), clear / Math.max(0.3, Math.abs(Math.sin(angle))), -span * 0.4, span * 0.4]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, height + 4, 2.2), mat);
    pier.position.set(0, (height - 4) / 2, z);
    pier.castShadow = true;
    root.add(pier);
  }
  group.add(root);
}

/**
 * Silhouette dressing for box towers: setback tiers + podiums (returned as extra facade placements),
 * roof parapets, rooftop plant, antennas with red aviation beacons and vertical LED edge strips.
 * Everything below is instanced: 5 draw calls whatever the tower count.
 */
export function towerTiers(towers, rand) {
  const extra = [];
  for (const t of towers) {
    const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
    if (t.h > 34 && rand() < 0.7) {
      // one or two setbacks, offset towards the back so the skyline is not symmetric
      let w = t.w, d = t.d, y = t.y + t.h, h = t.h;
      const tiers = t.h > 70 && rand() < 0.5 ? 2 : 1;
      for (let k = 0; k < tiers; k++) {
        w *= 0.62 + rand() * 0.16; d *= 0.62 + rand() * 0.16; h *= 0.22 + rand() * 0.18;
        const ox = (rand() - 0.5) * (t.w - w) * 0.5;
        extra.push({ x: t.x + ox * c, y, z: t.z - ox * s, yaw: t.yaw, w, d, h });
        y += h;
      }
      t.top = { y, w, d, x: extra[extra.length - 1].x, z: extra[extra.length - 1].z };
    }
    if (t.dist !== undefined && t.dist < 110 && rand() < 0.75) {
      // lit podium at street level (shops / lobby)
      extra.push({ x: t.x, y: t.y, z: t.z, yaw: t.yaw, w: t.w + 5, d: t.d + 5, h: 5 + rand() * 4, podium: true });
    }
    if (!t.top) t.top = { y: t.y + t.h, w: t.w, d: t.d, x: t.x, z: t.z };
  }
  return extra;
}

export function buildTowerDressing(track, group, towers, rand, { ledColors = ['#00e5ff', '#ff2a8a', '#ffb020', '#9b5cff'], ledRatio = 0.45 } = {}) {
  const parapets = [], plant = [], masts = [], beacons = [], leds = [], ledCols = [];
  for (const t of towers) {
    const top = t.top || { y: t.y + t.h, w: t.w, d: t.d, x: t.x, z: t.z };
    const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
    const at = (lx, lz) => [top.x + lx * c + lz * s, top.z - lx * s + lz * c];
    parapets.push(trs(top.x, top.y, top.z, t.yaw, top.w + 0.6, 1.1, top.d + 0.6));
    // rooftop plant: AC units / water tanks
    const units = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < units; i++) {
      const [px, pz] = at((rand() - 0.5) * top.w * 0.6, (rand() - 0.5) * top.d * 0.6);
      plant.push(trs(px, top.y, pz, t.yaw, 2 + rand() * 3, 1.5 + rand() * 2.5, 2 + rand() * 3));
    }
    if (top.y - t.y > 45 && rand() < 0.65) {
      const mh = 6 + rand() * 14;
      masts.push(trs(top.x, top.y, top.z, 0, 1, mh, 1));
      beacons.push(trs(top.x, top.y + mh, top.z, 0, 1, 1, 1));
    }
    // LED strips on the two street-facing vertical edges (full height of the main shaft)
    if (rand() < ledRatio) {
      const col = new THREE.Color(ledColors[Math.floor(rand() * ledColors.length)]);
      for (const sx of [-1, 1]) {
        const lx = sx * (t.w / 2 + 0.05), lz = t.d / 2 + 0.05;
        const px = t.x + lx * c + lz * s, pz = t.z - lx * s + lz * c;
        leds.push(trs(px, t.y + 6, pz, t.yaw, 0.35, t.h - 6, 0.35));
        ledCols.push(col);
      }
      // crown band
      leds.push(trs(t.x, t.y + t.h - 0.6, t.z, t.yaw, t.w + 0.25, 0.45, t.d + 0.25));
      ledCols.push(col);
    }
  }
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.8, metalness: 0.2 });
  const plantMat = new THREE.MeshStandardMaterial({ color: 0x5a5f68, roughness: 0.6, metalness: 0.4 });
  group.add(makeInstanced(box(), dark, parapets));
  group.add(makeInstanced(box(), plantMat, plant));
  if (masts.length) {
    group.add(makeInstanced(new THREE.CylinderGeometry(0.12, 0.25, 1, 6).translate(0, 0.5, 0), plantMat, masts));
    group.add(makeInstanced(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.2) }), beacons));
  }
  if (leds.length) {
    const ledMesh = makeInstanced(box(), new THREE.MeshBasicMaterial({ color: 0xffffff }), leds);
    // over-bright instance colors so the strips bloom like LEDs
    ledCols.forEach((col, i) => ledMesh.setColorAt(i, col.clone().multiplyScalar(2.2)));
    ledMesh.instanceColor.needsUpdate = true;
    group.add(ledMesh);
  }
  return parapets.length + plant.length + masts.length + beacons.length + leds.length;
}
