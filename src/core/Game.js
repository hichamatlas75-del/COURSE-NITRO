/**
 * ASPHALT ROYAL — Master Game Application Controller
 * Bootstraps Three.js, Rapier3D, Assets, SaveManager, AudioManager, Garage, RaceManager & UI screens.
 */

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
  }

  async init() {
    try {
      this._setLoading('LOADING VEHICLE & CIRCUIT DATA...');
      await this.assetManager.loadGameData();

      this._setLoading('INITIALIZING 3D WEBGL ENGINE...');
      this.sceneManager = new SceneManager(this.canvas, this.saveManager.data.settings.quality);
      this.cameraManager = new CameraManager(this.sceneManager.camera, this.canvas);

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

      this._initUI();
      this._bindGlobalInputs();

      // Enter Main Menu 3D Showroom
      this.openMainMenu();

      if (this.loadingEl) {
        this.loadingEl.classList.add('fade-out');
        setTimeout(() => this.loadingEl.classList.add('hidden'), 420);
      }

      // Expose global handle for automated diagnostics & debugging
      window.__ASPHALT_ROYAL__ = this;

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
        onRestart: () => this.restartRace(),
        onQuit: () => this.openMainMenu(),
        onGoGarage: () => this.openGarage()
      }
    });

    this.mobileControls = new MobileControls(
      document.getElementById('ui-mobile-controls'),
      this.inputManager
    );

    this.settingsUI = new SettingsUI(document.getElementById('ui-settings'), {
      saveManager: this.saveManager,
      audioManager: this.audioManager,
      callbacks: {
        onSettingsChanged: (settings) => {
          this.sceneManager.applyQuality(settings.quality);
          this.audioManager.setVolumes(settings);
          this.raceHUD.setMinimapVisible(settings.showMinimap);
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

    // Unlock Web Audio on first user gesture
    const unlockAudio = () => {
      this.audioManager.init();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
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
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    if (this.screen === 'MENU' || this.screen === 'GARAGE') {
      this.garageManager.update(dt);
    } else if (this.screen === 'RACE') {
      const input = this.inputManager.getDriveInput();
      const telemetry = this.raceManager.update(dt, input);
      if (telemetry) {
        this.raceHUD.update(telemetry);
      }
    }

    this.sceneManager.render();
  }
}
