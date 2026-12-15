# ASPHALT ROYAL — Premium 3D Arcade Racing Game

**RULE THE ROAD** — A 100% client-side, installable PWA 3D arcade racing game built with **Three.js**, **Rapier3D**, **Web Audio API**, and **ES Modules**, engineered for zero-backend deployment on **GitHub Pages** across PC, Android, and iPhone.

---

## 1. Installation

No backend or production build step is required. All browser dependencies (`Three.js` and `@dimforge/rapier3d-compat` with inline WASM) are vendored directly in `./vendor/` for reliable GitHub Pages hosting and full offline PWA support.

```bash
git clone https://github.com/hichamatlas75-del/COURSE-NITRO.git
cd COURSE-NITRO
```

*(Optional — only if you want to run Node.js CLI unit tests or reinstall npm packages)*:
```bash
npm install
```

---

## 2. Lancement local

Serve the project root over HTTP (required for ES Modules and Service Worker):

```bash
# Option 1: Python 3
python3 -m http.server 8080

# Option 2: Node.js
npx serve -l 8080 .
```

Then open `http://localhost:8080` in Chrome, Edge, Firefox, or Safari.

---

## 3. Configuration

- **Vehicles & Paint Palette**: Edit `data/cars.json` to tune base stats (`topSpeed`, `acceleration`, `handling`, `nitro`, `braking`, `mass`), upgrade costs, and metallic paint swatches.
- **Circuits & Career Events**: Edit `data/tracks.json` to configure the 3 circuits (`tokyo-night`, `dubai-highway`, `nevada-desert`) and Career championship events.
- **Graphics & Audio**: Configurable live in-game via **SETTINGS** (`LOW` / `MEDIUM` / `HIGH` graphics presets, Master/Engine/SFX volume sliders, Chase/Hood camera, Minimap toggle) and automatically saved to `localStorage` (`asphalt_royal_save_v1`).
- **3D Models Note**: All 5 supercars (`Falcon GT`, `Vortex R`, `Phantom X`, `Thunder RS`, `Royal Hyper GT`) use high-detail procedural Three.js supercar geometry (aerodynamic extruded profiles, clearcoat PBR paint, widebody fenders, carbon splitters/diffusers, GT wings, rotating metallic rims, LED lights, and dual nitro flame cones). `AssetManager.tryLoadGLTF()` is ready to automatically load optional `.glb` models if placed in `assets/models/cars/`.

---

## 4. Tests

### Automated CLI Unit Tests
```bash
node tests/run-unit-tests.mjs
```

### Interactive Browser Test Suite
With a local server running, open:
```text
http://localhost:8080/tests/test-runner.html
```
Validates: Three.js renderer, data & supercar mesh loading, Rapier3D physics, keyboard/touch controls, acceleration/braking/steering, Normal/Perfect/Ultimate Nitro, drifting, stunt ramps, collisions, checkpoints, lap timing, rankings, AI opponents, LocalStorage save/reload, PWA manifest/SW, and GitHub Pages relative paths.

---

## 5. Déploiement GitHub Pages

1. Push the repository to GitHub (branch `main`).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. Save. GitHub Pages will publish at:
   `https://<username>.github.io/<repository-name>/`
5. Because `.nojekyll`, `manifest.json`, `sw.js`, `index.html` (`importmap`), and `src/config.js` (`resolvePath`) all use relative `./` paths, the game works seamlessly under any GitHub Pages subpath.

---

## 6. Installation PWA

Once hosted over HTTPS (such as GitHub Pages) or `localhost`:
- **Android (Chrome/Edge)**: Tap **Install App** / **Add to Home Screen** from the browser menu.
- **iPhone / iPad (Safari)**: Tap **Share → Add to Home Screen**.
- **Desktop (Chrome/Edge)**: Click the install icon in the address bar.

After the first full load, `sw.js` caches all essential scripts, styles, data, icons, and vendored 3D/physics engines so the game launches offline. When a new version is published, an in-app update banner prompts the player to reload.

---

## 7. Structure

```text
COURSE-NITRO/
├── index.html
├── manifest.json
├── sw.js
├── .nojekyll
├── README.md
├── LICENSE
├── data/
│   ├── cars.json
│   └── tracks.json
├── vendor/
│   ├── three/
│   └── rapier/
├── assets/
│   └── icons/
├── styles/
│   ├── main.css
│   ├── menu.css
│   ├── garage.css
│   └── hud.css
├── src/
│   ├── main.js
│   ├── config.js
│   ├── core/ (Game, SceneManager, CameraManager, InputManager, AssetManager)
│   ├── physics/ (PhysicsWorld, CollisionManager)
│   ├── vehicles/ (Vehicle, VehicleController, VehicleStats, NitroSystem)
│   ├── racing/ (RaceManager, CheckpointManager, LapManager, RankingManager)
│   ├── tracks/ (TrackManager, TokyoNight, DubaiHighway, NevadaDesert)
│   ├── ai/ (OpponentAI)
│   ├── effects/ (ParticleManager, NitroEffects, DriftEffects)
│   ├── garage/ (GarageManager)
│   ├── progression/ (SaveManager)
│   ├── audio/ (AudioManager)
│   └── ui/ (MainMenu, GarageUI, RaceHUD, MobileControls, SettingsUI)
└── tests/
    ├── test-runner.html
    └── run-unit-tests.mjs
```

---

## 8. Dépannage

- **Blank screen / CORS error when opening `index.html` via `file://`**: Always serve via a local HTTP server (`python3 -m http.server 8080`) or GitHub Pages HTTPS.
- **No sound at startup**: Browsers require a first click or key press before unlocking Web Audio; interact with any menu button to activate engine and SFX synthesis.
- **Low FPS on older smartphones**: Open **SETTINGS** and switch Graphics Quality to **LOW** (disables shadows, caps pixel ratio at `1.0`, and limits particles).
- **Resetting corrupted or old save data**: Open **SETTINGS → RESET PROGRESS** or clear `asphalt_royal_save_v1` in browser LocalStorage.

---

## 9. Crédits & licences

- **Car Concept** (voiture « Falcon GT ») — Khronos glTF-Sample-Assets, © 2024 Darmstadt Graphics Group GmbH, modèle d'Eric Chadwick dérivé d'un modèle CC0 d'Unity Fan — **CC-BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
- **HDRI / ciels** — Poly Haven (https://polyhaven.com), **CC0** : `shanghai_bund`, `kloofendal_48d_partly_cloudy_puresky`, `qwantani_dusk_2_puresky`.
- **Polices** Rajdhani & Teko — **SIL Open Font License 1.1**.
- **three.js** r187 (MIT) et **Rapier** 0.21 (Apache-2.0), intégrés dans `vendor/`.
- Les autres voitures, circuits, textures et sons sont générés par le code du jeu. Les marques, logos et enseignes sont fictifs.

Rapport complet de la refonte 2.0 (architecture, tests, performances mesurées) : [`docs/03_RAPPORT_REFONTE.md`](docs/03_RAPPORT_REFONTE.md).
