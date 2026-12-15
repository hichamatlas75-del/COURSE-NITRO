/**
 * ASPHALT ROYAL — Offline-First PWA Service Worker
 * Uses relative paths so it works cleanly on GitHub Pages subpaths.
 */

const CACHE_NAME = 'asphalt-royal-v2.0.5';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/garage.css',
  './styles/hud.css',
  './styles/main.css',
  './styles/menu.css',
  './data/cars.json',
  './data/tracks.json',
  './src/ai/OpponentAI.js',
  './src/audio/AudioManager.js',
  './src/config.js',
  './src/core/AssetManager.js',
  './src/core/CameraManager.js',
  './src/core/Game.js',
  './src/core/EngineRuntime.js',
  './src/core/InputManager.js',
  './src/core/SceneManager.js',
  './src/effects/DriftEffects.js',
  './src/effects/NitroEffects.js',
  './src/effects/ParticleManager.js',
  './src/garage/GarageManager.js',
  './src/main.js',
  './src/physics/CollisionManager.js',
  './src/physics/PhysicsWorld.js',
  './src/progression/SaveManager.js',
  './src/racing/CheckpointManager.js',
  './src/racing/LapManager.js',
  './src/racing/RaceManager.js',
  './src/racing/RankingManager.js',
  './src/tracks/DubaiHighway.js',
  './src/tracks/NevadaDesert.js',
  './src/tracks/TokyoNight.js',
  './src/tracks/TrackBuilder.js',
  './src/tracks/TrackDecor.js',
  './src/tracks/TrackManager.js',
  './src/tracks/TrackTextures.js',
  './src/ui/GarageUI.js',
  './src/ui/MainMenu.js',
  './src/ui/MobileControls.js',
  './src/ui/RaceHUD.js',
  './src/ui/SettingsUI.js',
  './src/vehicles/CarFactory.js',
  './src/vehicles/CarTextures.js',
  './src/vehicles/NitroSystem.js',
  './src/vehicles/ProceduralCar.js',
  './src/vehicles/Vehicle.js',
  './src/vehicles/VehicleController.js',
  './src/vehicles/VehicleStats.js',
  './vendor/rapier/rapier.mjs',
  './vendor/three/environments/RoomEnvironment.js',
  './vendor/three/libs/meshopt_decoder.module.js',
  './vendor/three/loaders/GLTFLoader.js',
  './vendor/three/loaders/HDRLoader.js',
  './vendor/three/postprocessing/EffectComposer.js',
  './vendor/three/postprocessing/FXAAPass.js',
  './vendor/three/postprocessing/MaskPass.js',
  './vendor/three/postprocessing/OutputPass.js',
  './vendor/three/postprocessing/Pass.js',
  './vendor/three/postprocessing/RenderPass.js',
  './vendor/three/postprocessing/ShaderPass.js',
  './vendor/three/postprocessing/UnrealBloomPass.js',
  './vendor/three/shaders/CopyShader.js',
  './vendor/three/shaders/FXAAShader.js',
  './vendor/three/shaders/LuminosityHighPassShader.js',
  './vendor/three/shaders/OutputShader.js',
  './vendor/three/three.core.js',
  './vendor/three/three.module.js',
  './vendor/three/utils/BufferGeometryUtils.js',
  './vendor/three/utils/SkeletonUtils.js',
  './assets/icons/favicon-64.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/fonts/rajdhani-500.woff2',
  './assets/fonts/rajdhani-600.woff2',
  './assets/fonts/rajdhani-700.woff2',
  './assets/fonts/teko-var.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const isImmutableVendor = url.pathname.includes('/vendor/') || url.pathname.includes('/assets/');

  if (isImmutableVendor) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first for app scripts/styles/data so updates apply immediately, with offline cache fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
