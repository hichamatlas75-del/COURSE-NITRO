/**
 * ASPHALT ROYAL — Offline-First PWA Service Worker
 * Uses relative paths so it works cleanly on GitHub Pages subpaths.
 */

const CACHE_NAME = 'asphalt-royal-v1.0.1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './styles/menu.css',
  './styles/garage.css',
  './styles/hud.css',
  './data/cars.json',
  './data/tracks.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/favicon-64.png',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/loaders/GLTFLoader.js',
  './vendor/three/utils/BufferGeometryUtils.js',
  './vendor/three/utils/SkeletonUtils.js',
  './vendor/rapier/rapier.mjs',
  './src/main.js',
  './src/config.js',
  './src/core/Game.js',
  './src/core/SceneManager.js',
  './src/core/CameraManager.js',
  './src/core/InputManager.js',
  './src/core/AssetManager.js',
  './src/physics/PhysicsWorld.js',
  './src/physics/CollisionManager.js',
  './src/vehicles/Vehicle.js',
  './src/vehicles/VehicleController.js',
  './src/vehicles/VehicleStats.js',
  './src/vehicles/NitroSystem.js',
  './src/racing/RaceManager.js',
  './src/racing/CheckpointManager.js',
  './src/racing/LapManager.js',
  './src/racing/RankingManager.js',
  './src/tracks/TrackManager.js',
  './src/tracks/TokyoNight.js',
  './src/tracks/DubaiHighway.js',
  './src/tracks/NevadaDesert.js',
  './src/ai/OpponentAI.js',
  './src/effects/NitroEffects.js',
  './src/effects/DriftEffects.js',
  './src/effects/ParticleManager.js',
  './src/garage/GarageManager.js',
  './src/progression/SaveManager.js',
  './src/audio/AudioManager.js',
  './src/ui/MainMenu.js',
  './src/ui/RaceHUD.js',
  './src/ui/MobileControls.js',
  './src/ui/GarageUI.js',
  './src/ui/SettingsUI.js'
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
