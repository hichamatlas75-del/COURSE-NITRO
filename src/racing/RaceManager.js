/**
 * ASPHALT ROYAL — Race Session Orchestrator
 * Coordinates countdown, player & AI vehicles, Rapier3D physics, collisions, checkpoints,
 * laps, Elimination timer, Stunt Race scoring, particle effects, and finish rewards.
 */

import * as THREE from 'three';
import { GAME_MODES } from '../config.js';
import { Vehicle } from '../vehicles/Vehicle.js';
import { VehicleController } from '../vehicles/VehicleController.js';
import { OpponentAI } from '../ai/OpponentAI.js';
import { CollisionManager } from '../physics/CollisionManager.js';
import { CheckpointManager } from './CheckpointManager.js';
import { LapManager } from './LapManager.js';
import { RankingManager } from './RankingManager.js';
import { ParticleManager } from '../effects/ParticleManager.js';
import { NitroEffects } from '../effects/NitroEffects.js';
import { DriftEffects } from '../effects/DriftEffects.js';

const AI_NAMES = ['KAIRO', 'VEGA', 'NOVA', 'APEX-7'];
const AI_COLORS = ['#00b4ff', '#ff6b00', '#7b2cff', '#00d27a'];

export class RaceManager {
  constructor({ sceneManager, physicsWorld, trackManager, assetManager, saveManager, audioManager, cameraManager }) {
    this.sceneManager = sceneManager;
    this.physicsWorld = physicsWorld;
    this.trackManager = trackManager;
    this.assetManager = assetManager;
    this.saveManager = saveManager;
    this.audioManager = audioManager;
    this.cameraManager = cameraManager;

    this.controller = new VehicleController();
    this.collisionManager = new CollisionManager();
    this.rankingManager = new RankingManager();

    this.track = null;
    this.vehicles = [];
    this.playerVehicle = null;
    this.aiControllers = [];
    this.checkpointManager = null;
    this.lapManager = null;
    this.particleManager = null;
    this.nitroEffects = null;
    this.driftEffects = null;

    this.state = 'IDLE'; // IDLE | COUNTDOWN | RACING | PAUSED | FINISHED
    this.mode = 'QUICK_RACE';
    this.difficulty = 'NORMAL';
    this.careerEventId = null;
    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;
    this.raceElapsedMs = 0;
    this.eliminationTimer = 25;
    this.onHudEvent = null;
    this.onRaceFinish = null;
  }

  startRace({ trackId, mode = 'QUICK_RACE', difficulty = 'NORMAL', laps = null, careerEventId = null }) {
    this.mode = GAME_MODES[mode] ? mode : 'QUICK_RACE';
    this.difficulty = difficulty;
    this.careerEventId = careerEventId;

    const modeCfg = GAME_MODES[this.mode];
    const totalLaps = laps || modeCfg.defaultLaps || 3;

    // Dispose the previous race's cars, reset the collision world, load the 3D track (+ its colliders)
    this._disposeVehicles();
    if (this.physicsWorld.ready) {
      this.physicsWorld.resetWorld();
    }
    this.track = this.trackManager.loadTrack(trackId, this.sceneManager, this.physicsWorld);
    if (this.physicsWorld.ready) this.physicsWorld.commit();
    this.controller.setEnvironment({ physicsWorld: this.physicsWorld, track: this.track });
    const playerDetail = this.sceneManager.preset.carDetail === 'hi' ? 'hi' : 'lod';

    // Setup effects inside worldGroup
    this._disposeEffects();
    const maxParticles = this.sceneManager.preset.maxParticles || 900;
    this.particleManager = new ParticleManager(this.sceneManager.worldGroup, maxParticles);
    this.particleManager.dustColor = this.track.spec?.dustColor || 0xb9b1a6;
    this.nitroEffects = new NitroEffects(this.particleManager);
    this.driftEffects = new DriftEffects(this.particleManager, this.sceneManager.worldGroup, Math.round(maxParticles * 0.6));
    if (this.track.spec?.smokeColor) this.driftEffects.smokeColor = this.track.spec.smokeColor;

    this.checkpointManager = new CheckpointManager(12);
    this.lapManager = new LapManager(totalLaps);

    // Spawn player vehicle
    this.vehicles = [];
    this.aiControllers = [];

    const carsList = this.assetManager.carsData.cars;
    const selectedCarId = this.saveManager.data.selectedCarId;
    const playerCarConfig = carsList.find((c) => c.id === selectedCarId) || carsList[0];
    const playerCustom = this.saveManager.getCarCustomization(playerCarConfig.id, playerCarConfig.defaultColor);

    const player = new Vehicle({
      id: 'player',
      name: this.saveManager.data.profile.driverName || 'YOU',
      carConfig: playerCarConfig,
      customization: playerCustom,
      isPlayer: true,
      detail: playerDetail
    });

    const opponentCount = modeCfg.opponents;
    const playerGridSlot = opponentCount; // Start at rear of grid for exciting overtaking
    const pPose = this.track.getStartGridPose(playerGridSlot);
    player.setPose(pPose.x, pPose.y, pPose.z, pPose.yaw);
    this.sceneManager.worldGroup.add(player.root);
    this.vehicles.push(player);
    this.playerVehicle = player;

    // Spawn AI opponents
    for (let i = 0; i < opponentCount; i++) {
      const aiCarCfg = carsList[(i + 1) % carsList.length];
      const aiVehicle = new Vehicle({
        id: `ai-${i}`,
        name: AI_NAMES[i % AI_NAMES.length],
        carConfig: aiCarCfg,
        customization: {
          color: AI_COLORS[i % AI_COLORS.length],
          engineLevel: Math.min(5, playerCustom.engineLevel),
          nitroLevel: Math.min(5, playerCustom.nitroLevel),
          handlingLevel: Math.min(5, playerCustom.handlingLevel)
        },
        isPlayer: false,
        detail: 'lod'
      });

      const pose = this.track.getStartGridPose(i);
      aiVehicle.setPose(pose.x, pose.y, pose.z, pose.yaw);
      this.sceneManager.worldGroup.add(aiVehicle.root);
      this.vehicles.push(aiVehicle);

      const lanePref = (i - 1) * 4.5;
      this.aiControllers.push(new OpponentAI(aiVehicle, this.difficulty, lanePref, { index: i }));
    }

    for (const v of this.vehicles) {
      v.trackProgress = this.track.projectPoint(v.position).t;
      this.checkpointManager.registerVehicle(v);
      this.lapManager.registerVehicle(v);
    }

    // Configure camera & audio
    const camMode = 'RACE_CHASE'; // every race opens on the chase cam; CAM switches during the race
    this.cameraManager.setMode(camMode);
    this.cameraManager.snapToVehicle(this.playerVehicle);
    this.audioManager.startEngine();

    this.state = 'COUNTDOWN';
    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;
    this.raceElapsedMs = 0;
    this.eliminationTimer = GAME_MODES.ELIMINATION.eliminationInterval || 25;

    this._emitEvent('countdown', { text: '3' });
  }

  togglePause() {
    if (this.state === 'RACING') {
      this.state = 'PAUSED';
      this.audioManager.stopEngine();
      return true;
    } else if (this.state === 'PAUSED') {
      this.state = 'RACING';
      this.audioManager.startEngine();
      return false;
    }
    return false;
  }

  _disposeEffects() {
    if (this.particleManager) this.particleManager.dispose();
    if (this.driftEffects) this.driftEffects.dispose();
    this.particleManager = null;
    this.driftEffects = null;
  }

  stopRace() {
    this.state = 'IDLE';
    this.audioManager.stopEngine();
    this._disposeEffects();
    this.sceneManager.setSpeedFX({});
    this._disposeVehicles();
    this.vehicles = [];
    this.aiControllers = [];
    this.playerVehicle = null;
  }

  _disposeVehicles() {
    for (const v of this.vehicles) {
      if (v.root.parent) v.root.parent.remove(v.root);
      v.dispose();
    }
    this.vehicles = [];
  }

  /** Controller events → audio / HUD / camera (launches and landings come from real ramp geometry). */
  _handleDriveEvents(v, ev) {
    if (ev.launched && v.isPlayer) {
      this.audioManager.playJump();
      if (ev.launched.type !== 'AIRBORNE JUMP') this._emitEvent('banner', { text: ev.launched.type, tone: 'PERFECT' });
    }
    if (ev.landed) {
      if (v.isPlayer) {
        if (this.audioManager.playLanding) this.audioManager.playLanding(ev.landed.impact);
        this.cameraManager.addShake(0.2 + ev.landed.impact * 0.5);
        if (ev.landed.stunt) this._emitEvent('stunt', ev.landed.stunt);
      }
      if (this.particleManager.spawnLandingDust) this.particleManager.spawnLandingDust(v.position, ev.landed.impact);
    }
    if (ev.shift && v.isPlayer && this.audioManager.playShift) this.audioManager.playShift(ev.shift, v.throttle);
  }

  update(dt, playerInput) {
    if (this.state === 'IDLE' || this.state === 'PAUSED') return null;

    const clampedDt = Math.min(dt, 0.05);
    this.trackManager.update(clampedDt);

    if (this.state === 'COUNTDOWN') {
      this.countdownTimer -= clampedDt;
      const sec = Math.ceil(this.countdownTimer);
      if (sec < this.lastCountdownInt && sec >= 1) {
        this.lastCountdownInt = sec;
        this.audioManager.playCountdownBeep(false);
        this._emitEvent('countdown', { text: String(sec) });
      }
      if (this.countdownTimer <= 0) {
        this.state = 'RACING';
        this.audioManager.playCountdownBeep(true);
        this._emitEvent('countdown', { text: 'GO!' });
      }
      // Cars settle on their springs on the grid
      const idle = { throttle: 0, brake: 0, steer: 0 };
      for (const v of this.vehicles) this.controller.update(v, idle, clampedDt);
      this.cameraManager.update(clampedDt, this.playerVehicle);
      return this.getTelemetry();
    }

    if (this.state === 'RACING') {
      this.raceElapsedMs += clampedDt * 1000;

      // Update player vehicle
      const pEvents = this.controller.update(this.playerVehicle, playerInput, clampedDt);
      this._handleDriveEvents(this.playerVehicle, pEvents);
      if (pEvents.nitroTriggered) {
        this.audioManager.playNitroTrigger(pEvents.nitroTriggered);
        if (pEvents.nitroTriggered === 'ULTIMATE' || pEvents.nitroTriggered === 'PERFECT') {
          this.nitroEffects.emitShockwave(this.playerVehicle);
          this.cameraManager.addShake(pEvents.nitroTriggered === 'ULTIMATE' ? 0.65 : 0.3);
        }
        this._emitEvent('banner', {
          text: pEvents.nitroTriggered === 'ULTIMATE'
            ? 'ULTIMATE NITRO!'
            : pEvents.nitroTriggered === 'PERFECT'
              ? 'PERFECT NITRO!'
              : 'NITRO BOOST',
          tone: pEvents.nitroTriggered
        });
      }
      if (pEvents.driftCompleted) {
        this._emitEvent('stunt', {
          label: `DRIFT ${pEvents.driftCompleted.meters}m`,
          points: pEvents.driftCompleted.score
        });
      }

      // Update AI opponents
      for (const ai of this.aiControllers) {
        const aiInput = ai.computeInput(this.track, this.vehicles, this.playerVehicle, clampedDt);
        const aiEvents = this.controller.update(ai.vehicle, aiInput, clampedDt);
        this._handleDriveEvents(ai.vehicle, aiEvents);
      }

      // Resolve vehicle-to-vehicle collisions
      this.collisionManager.resolveVehicleCollisions(this.vehicles, ({ a, b, intensity, point }) => {
        this.particleManager.spawnCollisionSparks(point, 10);
        a.triggerImpact?.(point, intensity);
        b.triggerImpact?.(point, intensity);
        if (a.isPlayer || b.isPlayer) {
          this.audioManager.playCollision(intensity);
          this.cameraManager.addShake(intensity * 0.6);
        }
      });

      // Resolve track walls, ramps, pickups, checkpoints & laps for all vehicles
      for (const v of this.vehicles) {
        this.collisionManager.resolveTrackInteractions(v, this.track, clampedDt, {
          onWallHit: ({ vehicle, intensity, point }) => {
            vehicle.triggerImpact?.(point, intensity);
            this.particleManager.spawnCollisionSparks(point, 7);
            if (vehicle.isPlayer) {
              this.audioManager.playCollision(intensity * 0.7);
              this.cameraManager.addShake(intensity * 0.35);
            }
          },
          onPickup: ({ vehicle }) => {
            if (vehicle.isPlayer) {
              this._emitEvent('stunt', { label: 'NITRO PACK', points: 150 });
            }
          }
        });

        // Visual FX
        this.nitroEffects.update(v, clampedDt);
        this.driftEffects.update(v, clampedDt);

        // Checkpoints & Laps
        const crossedLap = this.checkpointManager.updateVehicle(v);
        if (crossedLap) {
          const lapRes = this.lapManager.onLapCrossed(v, this.raceElapsedMs);
          if (v.isPlayer) {
            if (lapRes.finished) {
              this._finishRace();
            } else {
              this._emitEvent('banner', { text: `LAP ${lapRes.currentLap} / ${this.lapManager.totalLaps}`, tone: 'NORMAL' });
            }
          }
        }
      }

      // Elimination Mode countdown
      if (this.mode === 'ELIMINATION') {
        this.eliminationTimer -= clampedDt;
        if (this.eliminationTimer <= 0) {
          this._runEliminationTick();
        }
      }

      // Update particles, audio & camera
      const cam = this.cameraManager.camera;
      this.particleManager.setViewport(this.sceneManager.renderer.domElement.height, cam ? cam.fov : 60);
      this.particleManager.update(clampedDt);
      const pv = this.playerVehicle;
      this.audioManager.updateVehicleAudio({
        speedKmh: pv.speedKmh,
        maxSpeedKmh: pv.stats.topSpeedKmh,
        throttle: playerInput.throttle,
        isDrifting: pv.isDrifting,
        nitroState: pv.nitro.activeLevel,
        rpm: pv.rpm,
        gear: pv.gear,
        tyreSlip: pv.tyreSlip,
        isAirborne: pv.isAirborne,
        isBraking: pv.isBraking
      });
      this.sceneManager.updateShadowTarget(pv.position);
      this.cameraManager.update(clampedDt, pv);
      this._updateSpeedFX(pv);
    } else if (this.state === 'FINISHED') {
      if (this.particleManager) this.particleManager.update(clampedDt);
      this.cameraManager.update(clampedDt, this.playerVehicle);
    }

    return this.getTelemetry();
  }

  _updateSpeedFX(v) {
    const lvl = v.nitro.activeLevel;
    const nitroK = lvl === 'ULTIMATE' ? 1 : lvl === 'PERFECT' ? 0.7 : lvl === 'NORMAL' ? 0.45 : 0;
    const speedK = THREE.MathUtils.clamp((v.speedKmh - 150) / 250, 0, 1);
    const tint = lvl === 'PERFECT' ? '#2a9dff' : lvl === 'ULTIMATE' ? '#ff2a7a' : '#ff7a00';
    // Heat haze centred on the exhausts, projected to screen
    const hc = this._heatTmp || (this._heatTmp = new THREE.Vector3());
    hc.set(0, 0.45, -v.rig.dims.length * 0.55).applyMatrix4(v.root.matrixWorld).project(this.sceneManager.camera);
    this.sceneManager.setSpeedFX({
      speed: speedK * 0.6 + nitroK * 0.55,
      streaks: nitroK,
      heat: nitroK > 0 ? 0.5 + nitroK * 0.5 : 0,
      heatCenter: new THREE.Vector2(hc.x * 0.5 + 0.5, hc.y * 0.5 + 0.5),
      tint
    });
  }

  _runEliminationTick() {
    const rankings = this.rankingManager.computeRankings(this.vehicles, this.mode);
    const alive = rankings.filter((r) => !r.eliminated);
    if (alive.length <= 1) {
      this._finishRace();
      return;
    }

    const last = alive[alive.length - 1];
    last.vehicle.eliminated = true;
    this._emitEvent('banner', { text: `${last.name} ELIMINATED!`, tone: 'ULTIMATE' });

    if (last.isPlayer || alive.length - 1 <= 1) {
      this._finishRace();
    } else {
      this.eliminationTimer = GAME_MODES.ELIMINATION.eliminationInterval || 25;
    }
  }

  _finishRace() {
    if (this.state === 'FINISHED') return;
    this.state = 'FINISHED';
    this.audioManager.stopEngine();

    const rankings = this.rankingManager.computeRankings(this.vehicles, this.mode);
    const playerEntry = rankings.find((r) => r.isPlayer);
    const rank = playerEntry ? playerEntry.rank : 1;
    const victory = rank === 1 || (this.mode === 'TIME_ATTACK' && !this.playerVehicle.eliminated);

    this.audioManager.playRaceResult(victory);

    const rewardSummary = this.saveManager.recordRaceResult({
      trackId: this.track.id,
      rank,
      totalRacers: this.vehicles.length,
      raceTimeMs: this.raceElapsedMs,
      bestLapMs: this.lapManager.getBestLapMs('player'),
      stuntScore: this.playerVehicle.totalStuntScore,
      careerEventId: this.careerEventId
    });

    if (this.onRaceFinish) {
      this.onRaceFinish({
        victory,
        rank,
        totalRacers: this.vehicles.length,
        raceTimeMs: this.raceElapsedMs,
        bestLapMs: this.lapManager.getBestLapMs('player'),
        stuntScore: this.playerVehicle.totalStuntScore,
        rankings,
        rewards: rewardSummary,
        trackName: this.track.name,
        mode: this.mode
      });
    }
  }

  _emitEvent(type, payload) {
    if (this.onHudEvent) {
      this.onHudEvent(type, payload);
    }
  }

  getTelemetry() {
    if (!this.playerVehicle) return null;
    const rankings = this.rankingManager.computeRankings(this.vehicles, this.mode);
    const pRank = rankings.find((r) => r.isPlayer)?.rank || 1;
    return {
      speedKmh: this.playerVehicle.speedKmh,
      rpm: this.playerVehicle.rpm || 900,
      gear: this.playerVehicle.gear || 0,
      throttle: this.playerVehicle.throttle || 0,
      driftAngle: this.playerVehicle.driftAngle || 0,
      rank: pRank,
      totalRacers: this.vehicles.length,
      lap: this.playerVehicle.lap,
      totalLaps: this.lapManager ? this.lapManager.totalLaps : 3,
      elapsedMs: this.raceElapsedMs,
      nitroNormalized: this.playerVehicle.nitro.getNormalized(),
      nitroLevel: this.playerVehicle.nitro.activeLevel,
      perfectWindowActive: this.playerVehicle.nitro.perfectWindowActive,
      isDrifting: this.playerVehicle.isDrifting,
      driftScoreCurrent: Math.round(this.playerVehicle.driftScoreCurrent),
      totalStuntScore: Math.round(this.playerVehicle.totalStuntScore),
      mode: this.mode,
      eliminationTimer: this.mode === 'ELIMINATION' ? Math.max(0, this.eliminationTimer) : null,
      minimapTrack: this.track ? this.track.getMinimapPoints() : [],
      minimapRacers: this.vehicles.map((v) => ({
        x: v.position.x,
        z: v.position.z,
        yaw: v.yaw,
        isPlayer: v.isPlayer,
        eliminated: v.eliminated
      }))
    };
  }
}
