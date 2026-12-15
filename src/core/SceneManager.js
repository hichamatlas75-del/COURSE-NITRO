/**
 * ASPHALT ROYAL — Three.js Scene & Renderer Manager
 * Handles WebGLRenderer, dynamic lighting, procedural environment reflections,
 * graphics quality presets (LOW/MEDIUM/HIGH), WebGL context loss, and resource cleanup.
 */

import * as THREE from 'three';
import { GRAPHICS_PRESETS } from '../config.js';

export class SceneManager {
  constructor(canvas, quality = 'MEDIUM') {
    this.canvas = canvas;
    this.quality = GRAPHICS_PRESETS[quality] ? quality : 'MEDIUM';
    this.preset = GRAPHICS_PRESETS[this.quality];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07090f');
    this.scene.fog = new THREE.FogExp2('#0c1020', 0.0018);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.preset.antialias,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      this.preset.drawDistance
    );

    this.envRenderTarget = null;
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this._setupLights();
    this._buildEnvironmentMap();
    this.applyQuality(this.quality);
    this._bindEvents();
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0x88b4ff, 0x1a1520, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    this.sunLight.position.set(60, 110, 40);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    const d = 90;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xff4422, 0.9);
    this.rimLight.position.set(-50, 30, -60);
    this.scene.add(this.rimLight);
  }

  _buildEnvironmentMap() {
    // Procedural studio/skybox cube reflection so supercar clearcoat paint gleams realistically
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color('#0c111d');

      const stripMat1 = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const stripMat2 = new THREE.MeshBasicMaterial({ color: 0xff6b00 });
      const stripMat3 = new THREE.MeshBasicMaterial({ color: 0x05d9e8 });

      const topStrip = new THREE.Mesh(new THREE.PlaneGeometry(30, 6), stripMat1);
      topStrip.position.set(0, 12, 0);
      topStrip.rotation.x = Math.PI / 2;
      envScene.add(topStrip);

      const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), stripMat2);
      leftStrip.position.set(-14, 5, 0);
      leftStrip.rotation.y = Math.PI / 2;
      envScene.add(leftStrip);

      const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), stripMat3);
      rightStrip.position.set(14, 5, 0);
      rightStrip.rotation.y = -Math.PI / 2;
      envScene.add(rightStrip);

      this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
      pmrem.dispose();
    } catch (err) {
      console.warn('[SceneManager] Procedural env map skipped:', err);
    }
  }

  applyQuality(qualityName) {
    this.quality = GRAPHICS_PRESETS[qualityName] ? qualityName : 'MEDIUM';
    this.preset = GRAPHICS_PRESETS[this.quality];

    const pr = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sunLight.castShadow = this.preset.shadows;
    this.sunLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);

    this.camera.far = this.preset.drawDistance;
    this.camera.updateProjectionMatrix();

    this.scene.environment = this.preset.envReflections && this.envRenderTarget
      ? this.envRenderTarget.texture
      : null;
  }

  setAtmosphere({ bgColor, fogColor, fogDensity, sunColor, sunIntensity, hemiSky, hemiGround, rimColor }) {
    this.scene.background = new THREE.Color(bgColor || '#07090f');
    this.scene.fog = new THREE.FogExp2(fogColor || '#0c1020', fogDensity ?? 0.0018);
    if (sunColor) this.sunLight.color.set(sunColor);
    if (sunIntensity !== undefined) this.sunLight.intensity = sunIntensity;
    if (hemiSky) this.hemiLight.color.set(hemiSky);
    if (hemiGround) this.hemiLight.groundColor.set(hemiGround);
    if (rimColor) this.rimLight.color.set(rimColor);
  }

  updateShadowTarget(position) {
    if (!this.preset.shadows || !position) return;
    this.sunLight.position.set(position.x + 55, position.y + 95, position.z + 35);
    this.sunLight.target.position.copy(position);
    this.sunLight.target.updateMatrixWorld();
  }

  clearWorld() {
    const disposeObject = (obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose && m.dispose());
        } else if (obj.material.dispose) {
          obj.material.dispose();
        }
      }
    };
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      child.traverse(disposeObject);
      this.worldGroup.remove(child);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  _bindEvents() {
    this._onResize = () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', this._onResize);

    this._onContextLost = (e) => {
      e.preventDefault();
      console.warn('[SceneManager] WebGL context lost.');
      window.dispatchEvent(new CustomEvent('asphalt:webgl-lost'));
    };
    this._onContextRestored = () => {
      console.info('[SceneManager] WebGL context restored.');
      this._buildEnvironmentMap();
      this.applyQuality(this.quality);
      window.dispatchEvent(new CustomEvent('asphalt:webgl-restored'));
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    this.clearWorld();
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.renderer.dispose();
  }
}
