/**
 * ASPHALT ROYAL — Master Game Application Controller
 * Bootstraps Three.js, Rapier3D, Assets, SaveManager, AudioManager, Garage, RaceManager & UI screens.
 */

import { isMobileDevice } from '../config.js';
import { EngineRuntime } from './EngineRuntime.js';
import { AssetManager } from './AssetManager.js';
import { SceneManager } from './SceneManager.js';
import { CameraManager } from './CameraManager.js';
import { InputManager } from './InputManager.js';
import { PhysicsWorld } from '../physics/PhysicsWorld.js';
import { TrackManager } from '../tracks/TrackManager.js';
import { GarageManager } from '../garage/GarageManager.js';
import { RaceManager } from '../racing/RaceManager.js';
import { SaveManager } from '../progression/SaveManager.js';
import { AudioManager } from '../audio/AudioManager.js';
import { MainMenu } from '../ui/MainMenu.js';
import { GarageUI } from '../ui/GarageUI.js';
import { RaceHUD } from '../ui/RaceHUD.js';
import { MobileControls } from '../ui/MobileControls.js';
import { SettingsUI } from '../ui/SettingsUI.js';
import { carFactory } from '../vehicles/CarFactory.js';

export class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.loadingEl = document.getElementById('loading-screen');
    this.loadingStatus = document.getElementById('loading-status');

    this.saveManager = new SaveManager();
    this.audioManager = new AudioManager(this.saveManager.data.settings);
    this.assetManager = new AssetManager();
    this.inputManager = new InputManager();
    this.physicsWorld = new PhysicsWorld();

    this.sceneManager = null;
    this.cameraManager = null;
    this.trackManager = null;
    this.garageManager = null;
    this.raceManager = null;

    this.mainMenu = null;
    this.garageUI = null;
    this.raceHUD = null;
    this.mobileControls = null;
    this.settingsUI = null;

    this.screen = 'MENU'; // MENU | GARAGE | RACE
    this.lastRaceParams = null;
    this._lastTime = 0;
    this._rafId = null;
    this.engine = new EngineRuntime({ fixedDelta: 1 / 60, maxFrameDelta: 0.20, maxSubSteps: 5 });
    this._webglLost = false;
    this._onWebglLost = () => { this._webglLost = true; this.engine.setPaused(true); };
    this._onWebglRestored = () => { this._webglLost = false; this.engine.setPaused(false); this._lastTime = performance.now(); };
  }

  async init() {
    try {
      this._setLoading('LOADING VEHICLE & CIRCUIT DATA...');
      await this.assetManager.loadGameData();

      this._setLoading('INITIALIZING 3D WEBGL ENGINE...');
      this.sceneManager = new SceneManager(this.canvas, this.saveManager.data.settings.quality);
      this.cameraManager = new CameraManager(this.sceneManager.camera, this.canvas);

      this._setLoading('LOADING 3D CAR MODELS...');
      const details = this.sceneManager.preset.carDetail === 'hi' ? ['lod', 'hi'] : ['lod'];
      await carFactory.preload(this.assetManager.carsData.cars, details);

      this._setLoading('INITIALIZING RAPIER3D PHYSICS...');
      await this.physicsWorld.init();

      this.trackManager = new TrackManager(this.assetManager);
      this.garageManager = new GarageManager({
        sceneManager: this.sceneManager,
        assetManager: this.assetManager,
        saveManager: this.saveManager,
        cameraManager: this.cameraManager
      });

      this.raceManager = new RaceManager({
        sceneManager: this.sceneManager,
        physicsWorld: this.physicsWorld,
        trackManager: this.trackManager,
        assetManager: this.assetManager,
        saveManager: this.saveManager,
        audioManager: this.audioManager,
        cameraManager: this.cameraManager
      });

      window.addEventListener('asphalt:webgl-lost', this._onWebglLost);
      window.addEventListener('asphalt:webgl-restored', this._onWebglRestored);
      this._initUI();
      this._applyMobileSettings(this.saveManager.data.settings);
      this._bindGlobalInputs();

      // Enter Main Menu 3D Showroom
      this.openMainMenu();

      if (this.loadingEl) {
        this.loadingEl.classList.add('fade-out');
        setTimeout(() => this.loadingEl.classList.add('hidden'), 420);
      }

      // Expose global handle for automated diagnostics & debugging
      window.__ASPHALT_ROYAL__ = this;
      this.getDiagnostics = () => ({
        runtime: this.engine.getStats(),
        renderer: this.sceneManager.getStats(),
        physics: { ready: this.physicsWorld.ready, staticGeometry: this.physicsWorld.hasStaticGeometry, raycastsLastFrame: this.physicsWorld.raycastsThisFrame },
        race: { screen: this.screen, state: this.raceManager.state, vehicles: this.raceManager.vehicles.length }
      });

      this._lastTime = performance.now();
      this._rafId = requestAnimationFrame((t) => this._loop(t));
    } catch (err) {
      console.error('[Game] Fatal initialization error:', err);
      this._setLoading(`INIT ERROR: ${err.message}`);
    }
  }

  _setLoading(text) {
    if (this.loadingStatus) this.loadingStatus.textContent = text;
  }

  _applyMobileSettings(settings) {
    const mobile = isMobileDevice();
    const steeringMode = settings.touchSteering || 'BUTTONS';
    // tilt mode has no gas button, so it must always accelerate on its own
    const autoGas = mobile ? (steeringMode === 'TILT' || settings.autoGas !== false) : Boolean(settings.autoGas);
    const tiltEnabled = mobile && steeringMode === 'TILT';

    this.inputManager.configureMobile({
      autoGas,
      tiltEnabled,
      tiltSensitivity: settings.tiltSensitivity ?? 1.0
    });

    if (this.mobileControls) {
      this.mobileControls.configure({ steeringMode, autoGas });
    }
  }

  enterFullscreen() {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (req && !document.fullscreenElement && !document.webkitFullscreenElement) {
      try {
        const p = req.call(el);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // ignore fullscreen restriction
      }
    }
    // Lock landscape on mobile browsers that support Screen Orientation API
    if (isMobileDevice() && screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  toggleFullscreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        try {
          const p = exit.call(document);
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
          // ignore
        }
      }
    } else {
      this.enterFullscreen();
    }
  }

  _initUI() {
    this.mainMenu = new MainMenu(document.getElementById('ui-menu'), {
      saveManager: this.saveManager,
      assetManager: this.assetManager,
      audioManager: this.audioManager,
      callbacks: {
        onStartRace: (params) => this.startRace(params),
        onOpenGarage: (carId) => this.openGarage(carId),
        onOpenSettings: () => this.settingsUI.show()
      }
    });

    this.garageUI = new GarageUI(document.getElementById('ui-garage'), {
      saveManager: this.saveManager,
      assetManager: this.assetManager,
      garageManager: this.garageManager,
      cameraManager: this.cameraManager,
      audioManager: this.audioManager,
      callbacks: {
        onBack: () => this.openMainMenu(),
        onStartRace: () => this.startRace({
          trackId: this.saveManager.data.selectedTrackId,
          mode: this.saveManager.data.selectedMode,
          difficulty: this.saveManager.data.selectedDifficulty
        })
      }
    });

    this.raceHUD = new RaceHUD(document.getElementById('ui-hud'), {
      audioManager: this.audioManager,
      callbacks: {
        onTogglePause: () => this.togglePause(),
        onToggleCamera: () => this.toggleCameraMode(),
        onToggleFullscreen: () => this.toggleFullscreen(),
        onRestart: () => this.restartRace(),
        onQuit: () => this.openMainMenu(),
        onGoGarage: () => this.openGarage()
      }
    });

    this.mobileControls = new MobileControls(
      document.getElementById('ui-mobile-controls'),
      this.inputManager,
      { onRequestFullscreen: () => this.enterFullscreen() }
    );

    this.settingsUI = new SettingsUI(document.getElementById('ui-settings'), {
      saveManager: this.saveManager,
      audioManager: this.audioManager,
      callbacks: {
        onSettingsChanged: (settings) => {
          this.sceneManager.applyQuality(settings.quality);
          this.audioManager.setVolumes(settings);
          this.raceHUD.setMinimapVisible(settings.showMinimap);
          this._applyMobileSettings(settings);
          if (this.screen === 'MENU') this.mainMenu.render();
        },
        onClose: () => {
          if (this.screen === 'MENU') this.mainMenu.render();
        }
      }
    });

    this.raceManager.onHudEvent = (type, payload) => {
      this.raceHUD.handleEvent(type, payload);
    };

    this.raceManager.onRaceFinish = (result) => {
      this.mobileControls.hide();
      this.raceHUD.showFinishModal(result);
    };
  }

  _bindGlobalInputs() {
    this.inputManager.on('pause', () => {
      if (this.screen === 'RACE') this.togglePause();
    });
    this.inputManager.on('restart', () => {
      if (this.screen === 'RACE') this.restartRace();
    });
    this.inputManager.on('camera', () => {
      if (this.screen === 'RACE') this.toggleCameraMode();
    });

    // Unlock Web Audio (and enter fullscreen on mobile) on first user gesture
    const unlockAudio = () => {
      this.audioManager.init();
      if (isMobileDevice()) {
        this.enterFullscreen();
      }
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    // mobile browsers suspend audio (fullscreen switch, call, app switch): resume on every later touch
    const resumeAudio = () => { const c = this.audioManager.ctx; if (c && c.state !== 'running') c.resume().catch(() => {}); };
    window.addEventListener('touchend', resumeAudio, { passive: true });
    window.addEventListener('pointerdown', resumeAudio, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeAudio(); });
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
  }

  openMainMenu() {
    this.raceManager.stopRace();
    this.screen = 'MENU';
    this.garageUI.hide();
    this.raceHUD.hide();
    this.mobileControls.hide();
    this.garageManager.enterShowroom(this.saveManager.data.selectedCarId, 'MENU_ORBIT');
    this.mainMenu.show();
  }

  openGarage(carId = null) {
    this.raceManager.stopRace();
    this.screen = 'GARAGE';
    this.mainMenu.hide();
    this.raceHUD.hide();
    this.mobileControls.hide();
    this.garageUI.show(carId || this.saveManager.data.selectedCarId);
  }

  startRace(params) {
    this.lastRaceParams = { ...params };
    this.screen = 'RACE';
    this.mainMenu.hide();
    this.garageUI.hide();
    this.settingsUI.hide();

    // Mobile fullscreen + orientation sensor permission on direct user tap
    if (isMobileDevice()) {
      this.enterFullscreen();
      if ((this.saveManager.data.settings.touchSteering || 'TILT') === 'TILT') {
        this.inputManager.requestTiltPermission().then(() => {
          this.inputManager.calibrateTilt();
          this.mobileControls.show();
        });
      }
    }

    this._applyMobileSettings(this.saveManager.data.settings);
    this.raceHUD.setMinimapVisible(this.saveManager.data.settings.showMinimap);
    this.raceHUD.show();
    this.mobileControls.show();
    this.raceManager.startRace(this.lastRaceParams);
  }

  restartRace() {
    if (!this.lastRaceParams) return;
    this.startRace(this.lastRaceParams);
  }

  togglePause() {
    if (this.screen !== 'RACE') return;
    const paused = this.raceManager.togglePause();
    this.raceHUD.setPaused(paused);
  }

  toggleCameraMode() {
    const next = this.cameraManager.mode === 'RACE_HOOD' ? 'RACE_CHASE' : 'RACE_HOOD';
    this.cameraManager.setMode(next);
    this.saveManager.updateSettings({ cameraMode: next === 'RACE_HOOD' ? 'HOOD' : 'CHASE' });
  }

  _loop(now) {
    this._rafId = requestAnimationFrame((t) => this._loop(t));
    if (this._webglLost || !this.sceneManager) return;

    this.engine.advance(now, (fixedDt) => {
      if (this.screen === 'MENU' || this.screen === 'GARAGE') {
        this.garageManager.update(fixedDt);
      } else if (this.screen === 'RACE') {
        // Read input once per simulation tick so edge-triggered actions (Perfect Nitro) are deterministic.
        const input = this.inputManager.getDriveInput();
        const telemetry = this.raceManager.update(fixedDt, input);
        if (telemetry) this.raceHUD.update(telemetry);
      }
    }, (renderDt) => {
      this.sceneManager.render(renderDt);
    });
  }
}
