/**
 * ASPHALT ROYAL — GPU particle system
 * Two THREE.Points clouds (additive glow + alpha smoke/dust) backed by fixed ring buffers:
 * 2 draw calls for every particle in the race, zero allocations per spawn. Capacity follows the preset's maxParticles.
 * Each particle: position, velocity, colour, size (world metres, perspective-scaled), life, drag, gravity, grow.
 */

import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec4 aColor;   // rgb + alpha
attribute float aSize;
varying vec4 vColor;
uniform float uScale;
#include <fog_pars_vertex>
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
varying vec4 vColor;
uniform float uSoft;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, uSoft);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <fog_fragment>
}`;

class PointPool {
  constructor(capacity, additive) {
    this.cap = capacity;
    this.n = 0; // live count (compacted each update)
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.baseAlpha = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aColor', this.aCol);
    g.setAttribute('aSize', this.aSize);
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 }, uSoft: { value: additive ? 1.6 : 1.1 } }]),
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
  }

  add(px, py, pz, vx, vy, vz, color, size, life, alpha, grow, drag, grav) {
    let i = this.n;
    if (i >= this.cap) i = (Math.random() * this.cap) | 0; // full: recycle a random slot
    else this.n++;
    this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = color.r; this.col[i * 4 + 1] = color.g; this.col[i * 4 + 2] = color.b; this.col[i * 4 + 3] = alpha;
    this.life[i] = life; this.maxLife[i] = life;
    this.baseSize[i] = size; this.size[i] = size;
    this.baseAlpha[i] = alpha; this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav;
  }

  _copy(from, to) {
    for (let k = 0; k < 3; k++) { this.pos[to * 3 + k] = this.pos[from * 3 + k]; this.vel[to * 3 + k] = this.vel[from * 3 + k]; }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from]; this.baseSize[to] = this.baseSize[from];
    this.size[to] = this.size[from]; this.baseAlpha[to] = this.baseAlpha[from]; this.grow[to] = this.grow[from];
    this.drag[to] = this.drag[from]; this.grav[to] = this.grav[from];
  }

  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) this._copy(n, i);
        i--;
        continue;
      }
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const r = this.life[i] / this.maxLife[i];
      this.size[i] = this.baseSize[i] * (1 + (1 - r) * this.grow[i]);
      this.col[i * 4 + 3] = this.baseAlpha[i] * Math.min(1, r * 1.6) * Math.min(1, (1 - r) * 12 + 0.2);
    }
    this.n = n;
    this.points.geometry.setDrawRange(0, n);
    if (n) {
      this.aPos.addUpdateRange(0, n * 3); this.aPos.needsUpdate = true;
      this.aCol.addUpdateRange(0, n * 4); this.aCol.needsUpdate = true;
      this.aSize.addUpdateRange(0, n); this.aSize.needsUpdate = true;
    }
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

const _c = new THREE.Color();

export class ParticleManager {
  constructor(parentGroup, maxParticles = 900) {
    this.parentGroup = parentGroup;
    this.maxParticles = maxParticles;
    this.group = new THREE.Group();
    this.group.name = 'particles';
    this.glow = new PointPool(Math.ceil(maxParticles * 0.45), true);
    this.smoke = new PointPool(Math.ceil(maxParticles * 0.55), false);
    this.group.add(this.smoke.points, this.glow.points);
    if (parentGroup) parentGroup.add(this.group);
  }

  setMaxParticles(limit) {
    this.maxParticles = limit; // capacity is fixed per race (pools are sized at construction)
  }

  /** Viewport height (px) → perspective size factor. Called by the race loop on resize. */
  setViewport(heightPx, fovDeg = 60) {
    const s = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.glow.material.uniforms.uScale.value = s;
    this.smoke.material.uniforms.uScale.value = s;
  }

  /** Legacy API (kept): additive → glow pool, else smoke pool. */
  spawn({ position, velocity, color = 0xff7a00, size = 1.0, life = 0.45, additive = true, alpha, grow, drag, gravity }) {
    _c.set(color);
    const pool = additive ? this.glow : this.smoke;
    pool.add(position.x, position.y, position.z, velocity.x, velocity.y, velocity.z, _c, size, life,
      alpha ?? (additive ? 0.9 : 0.55), grow ?? (additive ? 0.6 : 2.2), drag ?? (additive ? 2.5 : 1.6), gravity ?? (additive ? 4 : -0.6));
  }

  /** Fast path without object allocations. */
  emit(additive, px, py, pz, vx, vy, vz, color, size, life, alpha, grow, drag, gravity) {
    _c.set(color);
    (additive ? this.glow : this.smoke).add(px, py, pz, vx, vy, vz, _c, size, life, alpha, grow, drag, gravity);
  }

  spawnCollisionSparks(point, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 14;
      this.emit(true, point.x, point.y + 0.4, point.z, Math.cos(a) * sp, 3 + Math.random() * 7, Math.sin(a) * sp,
        Math.random() > 0.35 ? 0xffb347 : 0xffffff, 0.16 + Math.random() * 0.12, 0.35 + Math.random() * 0.35, 1, -0.4, 1.2, 18);
    }
  }

  spawnLandingDust(position, impact = 0.5) {
    const n = Math.round(10 + impact * 22);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, sp = 3 + Math.random() * 5 * (0.5 + impact);
      this.emit(false, position.x + Math.cos(a) * 1.2, position.y + 0.2, position.z + Math.sin(a) * 1.2, Math.cos(a) * sp, 0.6 + Math.random(), Math.sin(a) * sp,
        this.dustColor || 0xb9b1a6, 1.1 + Math.random() * 0.8, 0.9 + Math.random() * 0.6, 0.42, 2.6, 2.2, -0.3);
    }
  }

  update(dt) {
    this.glow.update(dt);
    this.smoke.update(dt);
  }

  get count() {
    return this.glow.n + this.smoke.n;
  }

  clear() {
    this.glow.n = 0;
    this.smoke.n = 0;
    this.glow.points.geometry.setDrawRange(0, 0);
    this.smoke.points.geometry.setDrawRange(0, 0);
  }

  dispose() {
    if (this.parentGroup) this.parentGroup.remove(this.group);
    this.glow.dispose();
    this.smoke.dispose();
  }
}
