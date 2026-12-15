/**
 * ASPHALT ROYAL — Track texture kit (generated on canvas at load: no external image licences, tiny download).
 * Every texture is cached and flagged userData.shared so SceneManager.clearWorld() never disposes it.
 */

import * as THREE from 'three';

const cache = new Map();
let maxAniso = 4;

export function setTextureAnisotropy(n) {
  maxAniso = n;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Tileable value noise in [0,1], several octaves. */
function noiseField(w, h, seed, octaves = 4, base = 8) {
  const out = new Float32Array(w * h);
  const r = rng(seed);
  let amp = 1, total = 0, cells = base;
  for (let o = 0; o < octaves; o++) {
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % cells) * cells, yb = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % cells, xb = (x0 + 1) % cells;
        const v = (g[ya + xa] * (1 - sx) + g[ya + xb] * sx) * (1 - sy) + (g[yb + xa] * (1 - sx) + g[yb + xb] * sx) * sy;
        out[y * w + x] += v * amp;
      }
    }
    total += amp;
    amp *= 0.5;
    cells *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function finish(tex, { srgb = true, repeat = true, aniso = true } = {}) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (aniso) tex.anisotropy = maxAniso;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormal(hgt, w, h, strength) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)];
      const u = hgt[((y - 1 + h) % h) * w + x], d = hgt[((y + 1) % h) * w + x];
      let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * w + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(new THREE.CanvasTexture(c), { srgb: false });
}

/**
 * Road surface across the whole drivable corridor (u: barrier→barrier, v: 16 m tile).
 * spec: { lanes, roadHalf, wallHalf, tone: [r,g,b], line: '#fff', edge: '#fff' | '#ffcc00', wet }
 */
export function getRoadTextures(key, spec) {
  if (cache.has(key)) return cache.get(key);
  const W = 512, H = 1024;
  const n = noiseField(W, H, 1234 + key.length * 77, 5, 6);
  const fine = noiseField(W, H, 99, 3, 64);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const rough = new Uint8ClampedArray(W * H * 4);
  const [tr, tg, tb] = spec.tone;
  const uRoadL = 0.5 - spec.roadHalf / (2 * spec.wallHalf);
  const uRoadR = 0.5 + spec.roadHalf / (2 * spec.wallHalf);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const u = x / W;
      const onShoulder = u < uRoadL || u > uRoadR;
      // aggregate speckle + large-scale patches + tyre-polished lanes
      const lanePos = ((u - uRoadL) / (uRoadR - uRoadL)) * spec.lanes;
      const inLane = lanePos - Math.floor(lanePos);
      const wheelTrack = !onShoulder && (Math.abs(inLane - 0.27) < 0.09 || Math.abs(inLane - 0.73) < 0.09) ? 1 : 0;
      let v = 0.78 + (n[i] - 0.5) * 0.35 + (fine[i] - 0.5) * 0.5 - wheelTrack * 0.07;
      if (onShoulder) v *= 0.82;
      const j = i * 4;
      img.data[j] = tr * v;
      img.data[j + 1] = tg * v;
      img.data[j + 2] = tb * v;
      img.data[j + 3] = 255;
      let r = spec.wet ? 0.42 + (n[i] - 0.5) * 0.6 - wheelTrack * 0.12 : 0.82 + (fine[i] - 0.5) * 0.2 - wheelTrack * 0.1;
      if (spec.wet && n[i] < 0.36) r = 0.16; // puddles
      r = Math.min(1, Math.max(0.04, r));
      rough[j] = rough[j + 1] = rough[j + 2] = r * 255;
      rough[j + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Markings
  const px = (u) => u * W;
  ctx.fillStyle = spec.edge || '#f2f2f2';
  ctx.globalAlpha = 0.92;
  const edgeW = Math.max(2, (0.2 / (2 * spec.wallHalf)) * W);
  ctx.fillRect(px(uRoadL) + 2, 0, edgeW, H);
  ctx.fillRect(px(uRoadR) - 2 - edgeW, 0, edgeW, H);
  ctx.fillStyle = spec.line || '#f2f2f2';
  const dashW = Math.max(2, (0.15 / (2 * spec.wallHalf)) * W);
  for (let k = 1; k < spec.lanes; k++) {
    const u = uRoadL + ((uRoadR - uRoadL) * k) / spec.lanes;
    if (spec.centerDouble && k === spec.lanes / 2) {
      ctx.fillRect(px(u) - dashW * 2, 0, dashW, H);
      ctx.fillRect(px(u) + dashW, 0, dashW, H);
    } else {
      ctx.fillRect(px(u) - dashW / 2, 0, dashW, H * 0.375); // 6 m dash / 10 m gap
    }
  }
  // worn paint: erase a little with noise
  ctx.globalAlpha = 1;
  const map = finish(new THREE.CanvasTexture(c));
  const rc = canvas(W, H);
  rc.getContext('2d').putImageData(new ImageData(rough, W, H), 0, 0);
  const roughnessMap = finish(new THREE.CanvasTexture(rc), { srgb: false });
  const hgt = new Float32Array(W * H);
  for (let i = 0; i < hgt.length; i++) hgt[i] = fine[i] * 0.7 + n[i] * 0.3;
  const normalMap = heightToNormal(hgt, W, H, 2.2);
  const out = { map, roughnessMap, normalMap };
  cache.set(key, out);
  return out;
}

export function getKerbTexture() {
  if (cache.has('kerb')) return cache.get('kerb');
  const c = canvas(64, 256);
  const ctx = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#f2f2f2' : '#d8141c';
    ctx.fillRect(0, i * 64, 64, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, 6, 256);
  const t = finish(new THREE.CanvasTexture(c));
  cache.set('kerb', t);
  return t;
}

export function getConcreteTexture(tint = '#9a9a96') {
  const key = 'concrete' + tint;
  if (cache.has(key)) return cache.get(key);
  const W = 256, H = 256;
  const n = noiseField(W, H, 77, 5, 4);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const col = new THREE.Color(tint);
  for (let i = 0; i < W * H; i++) {
    const v = 0.75 + (n[i] - 0.5) * 0.5;
    img.data[i * 4] = col.r * 255 * v;
    img.data[i * 4 + 1] = col.g * 255 * v;
    img.data[i * 4 + 2] = col.b * 255 * v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // panel joints
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, 2, H);
  const t = finish(new THREE.CanvasTexture(c));
  cache.set(key, t);
  return t;
}

/** Facade: lit windows (emissive) + dark frame (map). Returns { map, emissiveMap }. */
export function getFacadeTextures(key, palette, litRatio = 0.45, cols = 8, rows = 16, glass = false) {
  if (cache.has('fac' + key)) return cache.get('fac' + key);
  const W = 512, H = 1024;
  const r = rng(key.length * 991 + palette.length * 37 + Math.round(litRatio * 100));
  const cm = canvas(W, H), ce = canvas(W, H);
  const m = cm.getContext('2d'), e = ce.getContext('2d');
  // wall: concrete / dark cladding with a slight vertical gradient so faces are not flat
  const wall = m.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, glass ? '#33465a' : '#262a33');
  wall.addColorStop(1, glass ? '#223040' : '#1a1d24');
  m.fillStyle = wall;
  m.fillRect(0, 0, W, H);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  const cw = W / cols, ch = H / rows;
  for (let y = 0; y < rows; y++) {
    // floor slab band
    m.fillStyle = glass ? 'rgba(170,190,210,0.35)' : 'rgba(120,124,132,0.55)';
    m.fillRect(0, y * ch, W, ch * 0.12);
    // whole floors of office strip lighting now and then
    const officeFloor = r() < litRatio * 0.35;
    const floorColor = palette[Math.floor(r() * palette.length)];
    for (let x = 0; x < cols; x++) {
      const gx = x * cw + cw * 0.08, gy = y * ch + ch * 0.2, gw = cw * 0.84, gh = ch * 0.66;
      // glazing with a sky reflection gradient
      const gl = m.createLinearGradient(gx, gy, gx + gw, gy + gh);
      gl.addColorStop(0, glass ? '#5a7690' : '#1b2230');
      gl.addColorStop(1, glass ? '#1c2a3a' : '#07090d');
      m.fillStyle = gl;
      m.fillRect(gx, gy, gw, gh);
      const lit = officeFloor || r() < litRatio;
      if (lit) {
        const c = officeFloor ? floorColor : palette[Math.floor(r() * palette.length)];
        const a = officeFloor ? 0.75 : 0.35 + r() * 0.65;
        // interior light, brighter at the ceiling, blinds sometimes half drawn
        const blind = r() < 0.3 ? gh * (0.25 + r() * 0.45) : 0;
        const li = e.createLinearGradient(0, gy + blind, 0, gy + gh);
        li.addColorStop(0, c);
        li.addColorStop(1, 'rgba(0,0,0,0.25)');
        e.globalAlpha = a;
        e.fillStyle = li;
        e.fillRect(gx, gy + blind, gw, gh - blind);
        if (blind) { e.globalAlpha = a * 0.35; e.fillStyle = c; e.fillRect(gx, gy, gw, blind); }
        m.fillStyle = 'rgba(255,240,210,0.18)';
        m.fillRect(gx, gy, gw, gh);
      }
      // mullion splitting each bay in two panes + frame
      m.fillStyle = glass ? 'rgba(200,215,230,0.6)' : '#3a3f49';
      m.fillRect(gx + gw / 2 - 1.5, gy, 3, gh);
      e.globalAlpha = 1;
      e.fillStyle = '#000';
      e.fillRect(gx + gw / 2 - 1.5, gy, 3, gh);
      m.strokeStyle = glass ? 'rgba(210,225,240,0.5)' : '#323640';
      m.lineWidth = 2;
      m.strokeRect(gx, gy, gw, gh);
    }
  }
  // vertical pilasters every two bays
  m.fillStyle = glass ? 'rgba(190,205,220,0.25)' : 'rgba(70,74,84,0.8)';
  for (let x = 0; x <= cols; x += 2) m.fillRect(x * cw - 3, 0, 6, H);
  e.globalAlpha = 1;
  const out = { map: finish(new THREE.CanvasTexture(cm)), emissiveMap: finish(new THREE.CanvasTexture(ce)) };
  cache.set('fac' + key, out);
  return out;
}

/** Sign / neon panel with fictional text. style: 'neon' | 'gantry' | 'billboard' */
export function getSignTexture(text, { bg = '#0a2a6a', fg = '#ffffff', style = 'gantry', sub = '', w = 512, h = 128, font = 'bold' } = {}) {
  const key = `sign:${text}:${bg}:${fg}:${style}:${sub}:${w}x${h}`;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  if (style === 'neon') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.shadowColor = fg;
    ctx.shadowBlur = h * 0.18;
    ctx.strokeStyle = fg;
    ctx.lineWidth = h * 0.04;
    ctx.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16);
  } else {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(3, h * 0.035);
    ctx.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (h > w) {
    // vertical sign: characters stacked top to bottom
    const chars = [...text];
    const cs = Math.min(w * 0.7, (h * 0.86) / chars.length);
    ctx.font = `${font} ${cs}px "Yu Gothic", "Meiryo", "Noto Sans JP", "Rajdhani", sans-serif`;
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, h * 0.07 + cs * (i + 0.5) + (h * 0.86 - cs * chars.length) / 2, w * 0.9));
    const tv = finish(new THREE.CanvasTexture(c), { repeat: false });
    cache.set(key, tv);
    return tv;
  }
  const size = sub ? h * 0.42 : h * 0.55;
  ctx.font = `${font} ${size}px "Rajdhani", "Segoe UI", "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif`;
  ctx.fillText(text, w / 2, sub ? h * 0.38 : h * 0.52, w * 0.9);
  if (sub) {
    ctx.font = `600 ${h * 0.24}px "Rajdhani", "Segoe UI", sans-serif`;
    ctx.globalAlpha = 0.85;
    ctx.fillText(sub, w / 2, h * 0.76, w * 0.9);
  }
  const t = finish(new THREE.CanvasTexture(c), { repeat: false });
  cache.set(key, t);
  return t;
}

export function getTerrainTexture(key, colors, scale = 6) {
  const k = 'terr' + key;
  if (cache.has(k)) return cache.get(k);
  const W = 512, H = 512;
  const n = noiseField(W, H, key.length * 313, 6, scale);
  const f = noiseField(W, H, 5, 3, 64);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const a = new THREE.Color(colors[0]), b = new THREE.Color(colors[1]), d = new THREE.Color(colors[2] || colors[1]);
  const tmp = new THREE.Color();
  for (let i = 0; i < W * H; i++) {
    const t = n[i];
    tmp.copy(a).lerp(b, Math.min(1, Math.max(0, (t - 0.3) * 2.2)));
    if (f[i] > 0.62) tmp.lerp(d, 0.5);
    const s = 0.85 + (f[i] - 0.5) * 0.4;
    img.data[i * 4] = tmp.r * 255 * s;
    img.data[i * 4 + 1] = tmp.g * 255 * s;
    img.data[i * 4 + 2] = tmp.b * 255 * s;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const hgt = new Float32Array(W * H);
  for (let i = 0; i < hgt.length; i++) hgt[i] = n[i] * 0.6 + f[i] * 0.4;
  const out = { map: finish(new THREE.CanvasTexture(c)), normalMap: heightToNormal(hgt, W, H, 3) };
  cache.set(k, out);
  return out;
}

/** Palm frond (alpha-tested leaf strip). */
export function getFrondTexture() {
  if (cache.has('frond')) return cache.get('frond');
  const W = 128, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = '#5a4a22';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  const r = rng(42);
  for (let y = 8; y < H; y += 7) {
    const len = (W / 2) * Math.sin((y / H) * Math.PI) * (0.85 + r() * 0.15);
    for (const s of [-1, 1]) {
      ctx.strokeStyle = `rgb(${40 + r() * 30},${95 + r() * 40},${35 + r() * 20})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(W / 2, y);
      ctx.lineTo(W / 2 + s * len, y + 16 + r() * 10);
      ctx.stroke();
    }
  }
  const t = finish(new THREE.CanvasTexture(c), { repeat: false });
  cache.set('frond', t);
  return t;
}

export function getChevronTexture(color = '#ff5a00') {
  const key = 'chev' + color;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = color;
  for (let i = -1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 128 + 96);
    ctx.lineTo(128, i * 128);
    ctx.lineTo(256, i * 128 + 96);
    ctx.lineTo(256, i * 128 + 150);
    ctx.lineTo(128, i * 128 + 54);
    ctx.lineTo(0, i * 128 + 150);
    ctx.fill();
  }
  // tread plate dots
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 4; y < 256; y += 12) for (let x = (y / 12) % 2 ? 4 : 10; x < 256; x += 12) ctx.fillRect(x, y, 4, 2);
  const t = finish(new THREE.CanvasTexture(c));
  cache.set(key, t);
  return t;
}
