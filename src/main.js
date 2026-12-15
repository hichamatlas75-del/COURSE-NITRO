/**
 * ASPHALT ROYAL — Application Entrypoint & PWA Service Worker Registration
 */

import { Game } from './core/Game.js';

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    return;
  }

  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(newWorker);
          }
        });
      });
    })
    .catch((err) => {
      console.warn('[PWA] Service Worker registration skipped:', err);
    });
}

function showUpdateBanner(worker) {
  const banner = document.getElementById('pwa-update-banner');
  if (!banner) return;
  banner.classList.remove('hidden');
  const btn = banner.querySelector('#pwa-reload-btn');
  if (btn) {
    btn.onclick = () => {
      worker.postMessage({ type: 'SKIP_WAITING' });
      window.location.reload();
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  registerServiceWorker();
  const game = new Game();
  game.init();
});
