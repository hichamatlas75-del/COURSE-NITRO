/**
 * ASPHALT ROYAL — Rendering Engine
 * WebGL2 PBR renderer: HDRI image-based lighting (Poly Haven CC0), real sky panoramas, ACES tone mapping,
 * sun shadows that follow the player, post-processing (bloom, speed/heat FX pass, FXAA),
 * LOW / MEDIUM / HIGH profiles from GPU detection and dynamic resolution driven by measured frame time.
 */

import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { GRAPHICS_PRESETS, detectQuality, resolvePath } from '../config.js';

// Radial speed blur + streaks + chromatic fringe + nitro heat shimmer + vignette, in one cheap full-screen pass.
const SpeedFXShader = {
  uniforms: {
    tDiffuse: { value: null },
    strength: { value: 0 },
    streaks: { value: 0 },
    heat: { value: 0 },
    heatCenter: { value: new THREE.Vector2(0.5, 0.25) },
    tint: { value: new THREE.Color(1, 0.55, 0.15) },
    time: { value: 0 },
    aspect: { value: 1.6 },
    vignette: { value: 0.35 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float strength, streaks, heat, time, aspect, vignette;
    uniform vec2 heatCenter;
    uniform vec3 tint;
    varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      // Heat shimmer behind the exhausts while nitro burns
      if (heat > 0.001) {
        vec2 hd = (uv - heatCenter) * vec2(aspect, 1.0);
        float hm = exp(-dot(hd, hd) * 18.0) * heat;
        uv += vec2(sin(uv.y * 90.0 + time * 23.0), cos(uv.x * 70.0 + time * 19.0)) * 0.0045 * hm;
      }
      vec2 c = vec2(0.5, 0.52);
      vec2 dir = uv - c;
      float d = length(dir * vec2(aspect, 1.0));
      vec3 col = texture2D(tDiffuse, uv).rgb;
      if (strength > 0.001) {
        float amt = strength * smoothstep(0.12, 0.85, d) * 0.06;
        vec3 acc = col;
        for (int i = 1; i < 7; i++) {
          float s = 1.0 - amt * float(i) / 6.0;
          acc += texture2D(tDiffuse, c + dir * s).rgb;
        }
        col = acc / 7.0;
        // Chromatic fringe at the screen edges
        float ca = strength * 0.004 * d;
        col.r = mix(col.r, texture2D(tDiffuse, uv + dir * ca).r, 0.6);
        col.b = mix(col.b, texture2D(tDiffuse, uv - dir * ca).b, 0.6);
      }
      if (streaks > 0.001) {
        float ang = atan(dir.y, dir.x);
        float lane = floor(ang * 64.0);
        float on = step(0.93, hash(lane + floor(time * 9.0 + hash(lane) * 7.0)));
        float radial = smoothstep(0.32, 0.95, d);
        col += tint * on * radial * streaks * 0.55;
      }
      float v = smoothstep(0.95, 0.25, d * (1.0 + strength * 0.25));
      col *= mix(1.0, v, vignette + strength * 0.25);
      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class SceneManager {
  constructor(canvas, quality = 'AUTO') {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false; // composer renders several passes; we reset once per frame

    const detected = detectQuality(this.renderer);
    this.gpuName = detected.gpu;
    this.autoQuality = detected.quality;
    this.qualitySetting = quality;
    this.quality = quality === 'AUTO' || !GRAPHICS_PRESETS[quality] ? detected.quality : quality;
    this.preset = GRAPHICS_PRESETS[this.quality];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07090f');
    this.scene.fog = new THREE.FogExp2('#0c1020', 0.0018);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.15, this.preset.drawDistance);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.hdrLoader = new HDRLoader();
    this.texLoader = new THREE.TextureLoader();
    this.envCache = new Map();
    this.currentEnvKey = null;
    this.roomEnv = null;

    // Dynamic resolution state
    this.renderScale = this.preset.renderScale;
    this._frameTimes = [];
    this._dynTimer = 0;
    this.fps = 60;

    this.fx = { speed: 0, streaks: 0, heat: 0, heatCenter: new THREE.Vector2(0.5, 0.2), tint: new THREE.Color('#ff7a00') };

    this._setupLights();
    this._setupComposer();
    this.applyQuality(this.qualitySetting);
    this._bindEvents();
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0x9fc4ff, 0x2a2018, 0.35);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.sunLight.position.set(60, 110, 40);
    this.sunOffset = new THREE.Vector3(60, 110, 40);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 400;
    const d = 46;
    Object.assign(this.sunLight.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  _setupComposer() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.3, 0.35, 1.5);
    this.composer.addPass(this.bloomPass);

    this.speedPass = new ShaderPass(SpeedFXShader);
    this.composer.addPass(this.speedPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.fxaaPass = new FXAAPass();
    this.composer.addPass(this.fxaaPass);
  }

  /** qualityName: AUTO | LOW | MEDIUM | HIGH */
  applyQuality(qualityName) {
    this.qualitySetting = qualityName || 'AUTO';
    this.quality = this.qualitySetting === 'AUTO' || !GRAPHICS_PRESETS[this.qualitySetting] ? this.autoQuality : this.qualitySetting;
    this.preset = GRAPHICS_PRESETS[this.quality];
    this.renderScale = this.preset.renderScale;

    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.sunLight.castShadow = this.preset.shadows;
    this.sunLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.bloomPass.enabled = this.preset.bloom;
    this.speedPass.enabled = true;
    this.fxaaPass.enabled = this.preset.fxaa;

    this.camera.far = this.preset.drawDistance;
    this.camera.updateProjectionMatrix();
    this._applySize();
    // Materials must recompile when shadow support toggles
    this.scene.traverse((o) => {
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { m.needsUpdate = true; });
      }
    });
  }

  _applySize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio) * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set((w * pr) / 2, (h * pr) / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.speedPass.uniforms.aspect.value = w / h;
  }

  /**
   * Loads (and caches) an HDRI for lighting + optional panoramic sky for the background.
   * spec: { key, hdr, sky, exposure, envIntensity, bgIntensity, background: Color|null, blur }
   */
  async setEnvironment(spec) {
    if (spec.key === 'studio') {
      if (!this.roomEnv) {
        this.roomEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      }
      this.scene.environment = this.roomEnv;
      this.scene.background = new THREE.Color(spec.background || '#07090f');
      this.scene.environmentIntensity = spec.envIntensity ?? 1.0;
      this.renderer.toneMappingExposure = spec.exposure ?? 1.0;
      this.currentEnvKey = 'studio';
      return;
    }

    let cached = this.envCache.get(spec.key);
    if (!cached) {
      cached = {};
      try {
        const hdr = await this.hdrLoader.loadAsync(resolvePath(spec.hdr));
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        cached.env = this.pmrem.fromEquirectangular(hdr).texture;
        cached.hdr = hdr;
      } catch (err) {
        console.warn('[SceneManager] HDRI failed, falling back to studio env:', err);
        cached.env = this.roomEnv || (this.roomEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture);
      }
      if (spec.sky) {
        try {
          const file = spec.sky.replace('{res}', this.preset.skyRes);
          const tex = await this.texLoader.loadAsync(resolvePath(file));
          tex.mapping = THREE.EquirectangularReflectionMapping;
          tex.colorSpace = THREE.SRGBColorSpace;
          cached.sky = tex;
        } catch (err) {
          console.warn('[SceneManager] Sky panorama failed:', err);
        }
      }
      this.envCache.set(spec.key, cached);
    }

    this.scene.environment = this.preset.envReflections ? cached.env : null;
    this.scene.environmentIntensity = spec.envIntensity ?? 1.0;
    this.scene.environmentRotation.set(0, spec.envRotation || 0, 0);
    if (cached.sky) {
      this.scene.background = cached.sky;
      this.scene.backgroundIntensity = spec.bgIntensity ?? 1.0;
      this.scene.backgroundRotation.set(0, spec.envRotation || 0, 0);
      this.scene.backgroundBlurriness = 0;
    } else if (spec.background === 'hdr' && cached.hdr) {
      this.scene.background = cached.hdr;
      this.scene.backgroundBlurriness = spec.blur ?? 0;
    } else if (spec.gradient) {
      this.scene.background = this._gradientSky(spec.key, spec.gradient);
      this.scene.backgroundIntensity = 1;
      this.scene.backgroundRotation.set(0, 0, 0);
    } else {
      this.scene.background = new THREE.Color(spec.background || '#07090f');
    }
    this.renderer.toneMappingExposure = spec.exposure ?? 1.0;
    this.currentEnvKey = spec.key;
  }

  /** Night sky as a vertical gradient (zenith to horizon glow), equirect-mapped. stops: [[0..1 from zenith, color]] */
  _gradientSky(key, stops) {
    this._gradCache = this._gradCache || new Map();
    if (this._gradCache.has(key)) return this._gradCache.get(key);
    const c = document.createElement('canvas');
    c.width = 4; c.height = 512;
    const ctx = c.getContext('2d');
    const gr = ctx.createLinearGradient(0, 0, 0, 512);
    for (const [t, col] of stops) gr.addColorStop(t, col);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 4, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this._gradCache.set(key, tex);
    return tex;
  }

  setAtmosphere({ fogColor, fogDensity, sunColor, sunIntensity, sunDirection, hemiSky, hemiGround, hemiIntensity, bloom }) {
    this.scene.fog = new THREE.FogExp2(fogColor || '#0c1020', fogDensity ?? 0.0018);
    if (sunColor) this.sunLight.color.set(sunColor);
    if (sunIntensity !== undefined) this.sunLight.intensity = sunIntensity;
    if (sunDirection) this.sunOffset.copy(sunDirection).normalize().multiplyScalar(160);
    if (hemiSky) this.hemiLight.color.set(hemiSky);
    if (hemiGround) this.hemiLight.groundColor.set(hemiGround);
    if (hemiIntensity !== undefined) this.hemiLight.intensity = hemiIntensity;
    if (bloom) {
      this.bloomPass.strength = bloom.strength ?? 0.3;
      this.bloomPass.radius = bloom.radius ?? 0.35;
      this.bloomPass.threshold = bloom.threshold ?? 1.5;
    }
  }

  updateShadowTarget(position) {
    if (!position) return;
    // Snap to shadow-map texels to avoid shimmering while driving
    const step = (this.sunLight.shadow.camera.right * 2) / this.preset.shadowMapSize;
    const x = Math.round(position.x / step) * step;
    const z = Math.round(position.z / step) * step;
    this.sunLight.position.set(x + this.sunOffset.x, position.y + this.sunOffset.y, z + this.sunOffset.z);
    this.sunLight.target.position.set(x, position.y, z);
    this.sunLight.target.updateMatrixWorld();
  }

  /** Visual FX driven by vehicle physics (speed ratio, nitro level), set every frame by RaceManager. */
  setSpeedFX({ speed = 0, streaks = 0, heat = 0, heatCenter = null, tint = null }) {
    this.fx.speed = speed;
    this.fx.streaks = streaks;
    this.fx.heat = heat;
    if (heatCenter) this.fx.heatCenter.copy(heatCenter);
    if (tint) this.fx.tint.set(tint);
  }

  clearWorld() {
    const disposeObject = (obj) => {
      if (obj.userData && obj.userData.sharedAsset) return;
      if (obj.geometry && !obj.geometry.userData.shared) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => { if (!m.userData.shared && m.dispose) m.dispose(); });
      }
    };
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      child.traverse(disposeObject);
      this.worldGroup.remove(child);
    }
    this.setSpeedFX({});
  }

  _updateDynamicResolution(dt) {
    this._frameTimes.push(dt);
    if (this._frameTimes.length > 90) this._frameTimes.shift();
    this._dynTimer += dt;
    if (this._dynTimer < 1.5 || this._frameTimes.length < 45) return;
    this._dynTimer = 0;
    const avg = this._frameTimes.reduce((a, b) => a + b, 0) / this._frameTimes.length;
    this.fps = 1 / avg;
    let next = this.renderScale;
    if (this.fps < 50) next -= 0.1;
    else if (this.fps > 58.5 && this.renderScale < this.preset.renderScale) next += 0.05;
    next = THREE.MathUtils.clamp(next, this.preset.minRenderScale, this.preset.renderScale);
    if (Math.abs(next - this.renderScale) > 0.01) {
      this.renderScale = next;
      this._applySize();
    }
  }

  render(dt = 1 / 60) {
    this._updateDynamicResolution(dt);
    const u = this.speedPass.uniforms;
    u.time.value += dt;
    u.strength.value = this.preset.speedBlur ? this.fx.speed : 0;
    u.streaks.value = this.fx.streaks;
    u.heat.value = this.preset.speedBlur ? this.fx.heat : 0;
    u.heatCenter.value.copy(this.fx.heatCenter);
    u.tint.value.copy(this.fx.tint);
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  getStats() {
    const info = this.renderer.info;
    return {
      quality: this.quality,
      gpu: this.gpuName,
      fps: Math.round(this.fps),
      renderScale: Number(this.renderScale.toFixed(2)),
      drawCalls: info.render.calls, // includes post-processing passes
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures
    };
  }

  _bindEvents() {
    this._onResize = () => this._applySize();
    window.addEventListener('resize', this._onResize);
    this._onContextLost = (e) => {
      e.preventDefault();
      console.warn('[SceneManager] WebGL context lost.');
      window.dispatchEvent(new CustomEvent('asphalt:webgl-lost'));
    };
    this._onContextRestored = () => {
      console.info('[SceneManager] WebGL context restored.');
      this.envCache.clear();
      this.roomEnv = null;
      this.applyQuality(this.qualitySetting);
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
    this.composer.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
