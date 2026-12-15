/**
 * ASPHALT ROYAL — Asset & Procedural Texture Manager
 * Loads JSON configs, optional GLB/GLTF models (via GLTFLoader), and generates crisp procedural PBR textures.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { resolvePath } from '../config.js';

export class AssetManager {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.carsData = null;
    this.tracksData = null;
    this.textures = new Map();
    this.modelCache = new Map();
  }

  async loadGameData() {
    const [carsRes, tracksRes] = await Promise.all([
      fetch(resolvePath('data/cars.json')),
      fetch(resolvePath('data/tracks.json'))
    ]);
    if (!carsRes.ok) throw new Error(`Failed to load cars.json (${carsRes.status})`);
    if (!tracksRes.ok) throw new Error(`Failed to load tracks.json (${tracksRes.status})`);

    this.carsData = await carsRes.json();
    this.tracksData = await tracksRes.json();
    return { carsData: this.carsData, tracksData: this.tracksData };
  }

  /**
   * Attempts to load an external GLB model if present; gracefully returns null so
   * procedural supercar geometry takes over without breaking gameplay.
   */
  async tryLoadGLTF(relativePath) {
    if (!relativePath) return null;
    if (this.modelCache.has(relativePath)) {
      const cached = this.modelCache.get(relativePath);
      return cached ? cached.clone(true) : null;
    }
    try {
      const url = resolvePath(relativePath);
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) {
        this.modelCache.set(relativePath, null);
        return null;
      }
      const gltf = await this.gltfLoader.loadAsync(url);
      this.modelCache.set(relativePath, gltf.scene);
      return gltf.scene.clone(true);
    } catch {
      this.modelCache.set(relativePath, null);
      return null;
    }
  }

  getAsphaltTexture(variant = 'tokyo') {
    const key = `asphalt-${variant}`;
    if (this.textures.has(key)) return this.textures.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Base asphalt tone
    const baseColors = {
      tokyo: '#181b22',
      dubai: '#2a2b30',
      nevada: '#342c28'
    };
    ctx.fillStyle = baseColors[variant] || '#1c1e24';
    ctx.fillRect(0, 0, 512, 512);

    // Asphalt grain noise
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const shade = 20 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},0.28)`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(110, 0, 55, 512);
    ctx.fillRect(347, 0, 55, 512);

    // Outer shoulder racing lines
    const edgeColor = variant === 'tokyo' ? '#05d9e8' : variant === 'dubai' ? '#ffaa00' : '#ff5522';
    ctx.fillStyle = edgeColor;
    ctx.fillRect(14, 0, 10, 512);
    ctx.fillRect(488, 0, 10, 512);

    // Center dashed line
    ctx.fillStyle = variant === 'nevada' ? '#ffd166' : '#ffffff';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(252, y + 8, 8, 34);
    }

    // Wet specular streaks for Tokyo Night
    if (variant === 'tokyo') {
      const grad = ctx.createLinearGradient(0, 0, 512, 0);
      grad.addColorStop(0, 'rgba(5,217,232,0.06)');
      grad.addColorStop(0.5, 'rgba(255,42,109,0.05)');
      grad.addColorStop(1, 'rgba(5,217,232,0.06)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    this.textures.set(key, texture);
    return texture;
  }

  getCheckeredTexture() {
    const key = 'checkered-start';
    if (this.textures.has(key)) return this.textures.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const size = 16;
    for (let y = 0; y < 64; y += size) {
      for (let x = 0; x < 256; x += size) {
        const white = ((x / size) + (y / size)) % 2 === 0;
        ctx.fillStyle = white ? '#f8fafc' : '#0f1116';
        ctx.fillRect(x, y, size, size);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  getRampChevronTexture() {
    const key = 'ramp-chevron';
    if (this.textures.has(key)) return this.textures.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#ff6b00';
    ctx.lineWidth = 18;
    for (let y = 40; y <= 240; y += 64) {
      ctx.beginPath();
      ctx.moveTo(32, y + 28);
      ctx.lineTo(128, y - 16);
      ctx.lineTo(224, y + 28);
      ctx.stroke();
    }

    ctx.fillStyle = '#ff2a2a';
    ctx.fillRect(0, 0, 14, 256);
    ctx.fillRect(242, 0, 14, 256);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  getBuildingWindowTexture(accentColor = '#05d9e8') {
    const key = `building-${accentColor}`;
    if (this.textures.has(key)) return this.textures.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0d111a';
    ctx.fillRect(0, 0, 256, 512);

    for (let y = 12; y < 500; y += 22) {
      for (let x = 10; x < 246; x += 20) {
        const lit = Math.random();
        if (lit > 0.42) {
          ctx.fillStyle = lit > 0.88 ? accentColor : lit > 0.68 ? '#ffd6a5' : '#94b8ff';
          ctx.fillRect(x, y, 12, 11);
        } else {
          ctx.fillStyle = '#141926';
          ctx.fillRect(x, y, 12, 11);
        }
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  dispose() {
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
  }
}
