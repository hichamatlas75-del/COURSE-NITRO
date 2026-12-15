/**
 * ASPHALT ROYAL — AAA Main Menu, Quick Race, Career & Collection UI
 */

import { GAME_MODES, AI_DIFFICULTIES } from '../config.js';

function formatTime(ms) {
  if (!ms) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export class MainMenu {
  constructor(rootEl, { saveManager, assetManager, audioManager, callbacks }) {
    this.rootEl = rootEl;
    this.saveManager = saveManager;
    this.assetManager = assetManager;
    this.audio = audioManager;
    this.callbacks = callbacks;
    this.activeSubPanel = null; // null | QUICK_RACE | CAREER | COLLECTION
  }

  show(subPanel = null) {
    this.activeSubPanel = subPanel;
    this.render();
    this.rootEl.classList.remove('hidden');
  }

  hide() {
    this.rootEl.classList.add('hidden');
  }

  render() {
    const profile = this.saveManager.data.profile;
    const cars = this.assetManager.carsData.cars;
    const tracks = this.assetManager.tracksData.tracks;
    const selectedCar = cars.find((c) => c.id === this.saveManager.data.selectedCarId) || cars[0];
    const selectedTrack = tracks.find((t) => t.id === this.saveManager.data.selectedTrackId) || tracks[0];

    let panelHtml = '';
    if (this.activeSubPanel === 'QUICK_RACE') {
      panelHtml = this._renderQuickRacePanel(tracks);
    } else if (this.activeSubPanel === 'CAREER') {
      panelHtml = this._renderCareerPanel(tracks);
    } else if (this.activeSubPanel === 'COLLECTION') {
      panelHtml = this._renderCollectionPanel(cars);
    }

    this.rootEl.innerHTML = `
      <div class="menu-shell">
        <header class="menu-topbar">
          <div class="brand-lockup">
            <div class="brand-badge">AR</div>
            <div>
              <h1 class="brand-title">ASPHALT <span>ROYAL</span></h1>
              <p class="brand-subtitle">RULE THE ROAD</p>
            </div>
          </div>

          <div class="profile-pills">
            <div class="pill">
              <span class="pill-label">DRIVER</span>
              <span class="pill-val">LVL ${profile.level}</span>
            </div>
            <div class="pill pill-credits">
              <span class="pill-label">CREDITS</span>
              <span class="pill-val">$${profile.credits.toLocaleString()}</span>
            </div>
            <div class="pill">
              <span class="pill-label">WINS</span>
              <span class="pill-val">${profile.racesWon}</span>
            </div>
          </div>
        </header>

        <div class="menu-body">
          <nav class="menu-nav" aria-label="Main Menu">
            <button class="nav-btn nav-btn-primary" data-action="play">
              <span class="nav-num">01</span>
              <span class="nav-text">PLAY</span>
              <span class="nav-meta">${selectedTrack.name}</span>
            </button>
            <button class="nav-btn ${this.activeSubPanel === 'CAREER' ? 'active' : ''}" data-action="career">
              <span class="nav-num">02</span>
              <span class="nav-text">CAREER</span>
              <span class="nav-meta">${this.saveManager.data.completedCareerEvents.length}/${this.assetManager.tracksData.careerEvents.length} EVENTS</span>
            </button>
            <button class="nav-btn ${this.activeSubPanel === 'QUICK_RACE' ? 'active' : ''}" data-action="quick-race">
              <span class="nav-num">03</span>
              <span class="nav-text">QUICK RACE</span>
              <span class="nav-meta">MODES & TRACKS</span>
            </button>
            <button class="nav-btn" data-action="garage">
              <span class="nav-num">04</span>
              <span class="nav-text">GARAGE</span>
              <span class="nav-meta">${selectedCar.name}</span>
            </button>
            <button class="nav-btn ${this.activeSubPanel === 'COLLECTION' ? 'active' : ''}" data-action="collection">
              <span class="nav-num">05</span>
              <span class="nav-text">COLLECTION</span>
              <span class="nav-meta">${this.saveManager.data.unlockedCars.length}/${cars.length} CARS</span>
            </button>
            <button class="nav-btn" data-action="settings">
              <span class="nav-num">06</span>
              <span class="nav-text">SETTINGS</span>
              <span class="nav-meta">${this.saveManager.data.settings.quality} GFX</span>
            </button>
          </nav>

          <div class="menu-stage-right">
            ${panelHtml || `
              <div class="showcase-callout">
                <span class="car-class-tag">${selectedCar.class}</span>
                <h2>${selectedCar.name}</h2>
                <p>${selectedCar.tagline}</p>
                <div class="callout-meta">
                  <span>CIRCUIT: <strong>${selectedTrack.name}</strong></span>
                  <span>MODE: <strong>${GAME_MODES[this.saveManager.data.selectedMode]?.label || 'QUICK RACE'}</strong></span>
                </div>
                <button class="cta-start-racing" data-action="start-racing">
                  START RACING
                </button>
              </div>
            `}
          </div>
        </div>

        <footer class="menu-footer">
          <span>WASD / ARROWS: DRIVE &nbsp;|&nbsp; SPACE: NITRO (DOUBLE-TAP: PERFECT) &nbsp;|&nbsp; SHIFT: DRIFT &nbsp;|&nbsp; C: CAMERA</span>
        </footer>
      </div>
    `;

    this._bindEvents();
  }

  _renderQuickRacePanel(tracks) {
    const curTrack = this.saveManager.data.selectedTrackId;
    const curMode = this.saveManager.data.selectedMode;
    const curDiff = this.saveManager.data.selectedDifficulty;

    const modeKeys = ['QUICK_RACE', 'TIME_ATTACK', 'ELIMINATION', 'STUNT_RACE'];

    return `
      <section class="subpanel glass-card">
        <div class="subpanel-header">
          <h2>RACE SETUP</h2>
          <button class="btn-close" data-action="close-panel">✕</button>
        </div>

        <div class="subpanel-section">
          <h3>SELECT CIRCUIT</h3>
          <div class="track-grid">
            ${tracks.map((t) => {
              const best = this.saveManager.data.bestTimes[t.id]?.bestRaceMs;
              return `
                <button class="track-card ${t.id === curTrack ? 'selected' : ''}" data-select-track="${t.id}">
                  <div class="track-card-title">${t.name}</div>
                  <div class="track-card-sub">${t.subtitle}</div>
                  <div class="track-card-meta">
                    <span>${t.lengthKm} KM</span>
                    <span>BEST: ${formatTime(best)}</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="subpanel-section">
          <h3>GAME MODE</h3>
          <div class="chip-row">
            ${modeKeys.map((k) => `
              <button class="chip ${curMode === k ? 'selected' : ''}" data-select-mode="${k}">
                ${GAME_MODES[k].label}
              </button>
            `).join('')}
          </div>
          <p class="mode-desc">${GAME_MODES[curMode]?.description || ''}</p>
        </div>

        <div class="subpanel-section">
          <h3>AI DIFFICULTY</h3>
          <div class="chip-row">
            ${Object.keys(AI_DIFFICULTIES).map((d) => `
              <button class="chip ${curDiff === d ? 'selected' : ''}" data-select-diff="${d}">
                ${AI_DIFFICULTIES[d].label}
              </button>
            `).join('')}
          </div>
        </div>

        <button class="cta-start-racing full-width" data-action="start-racing">
          LAUNCH RACE
        </button>
      </section>
    `;
  }

  _renderCareerPanel(tracks) {
    const events = this.assetManager.tracksData.careerEvents;
    const completed = this.saveManager.data.completedCareerEvents;

    return `
      <section class="subpanel glass-card">
        <div class="subpanel-header">
          <h2>CAREER CHAMPIONSHIP</h2>
          <button class="btn-close" data-action="close-panel">✕</button>
        </div>
        <div class="career-list">
          ${events.map((ev) => {
            const done = completed.includes(ev.id);
            const track = tracks.find((t) => t.id === ev.trackId);
            return `
              <div class="career-card ${done ? 'completed' : ''}">
                <div class="career-info">
                  <div class="career-season">${ev.season}</div>
                  <div class="career-title">${ev.title} ${done ? '<span class="badge-done">WON</span>' : ''}</div>
                  <div class="career-meta">
                    <span>${track?.name || ev.trackId}</span> •
                    <span>${GAME_MODES[ev.mode]?.label || ev.mode}</span> •
                    <span>${ev.difficulty}</span> •
                    <span class="reward-tag">+$${ev.rewardCredits.toLocaleString()}</span>
                  </div>
                </div>
                <button class="btn-race-ev" data-career-event="${ev.id}">RACE</button>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  _renderCollectionPanel(cars) {
    const unlocked = this.saveManager.data.unlockedCars;
    const selectedId = this.saveManager.data.selectedCarId;

    return `
      <section class="subpanel glass-card">
        <div class="subpanel-header">
          <h2>SUPERCAR COLLECTION</h2>
          <button class="btn-close" data-action="close-panel">✕</button>
        </div>
        <div class="collection-grid">
          ${cars.map((car) => {
            const owned = unlocked.includes(car.id);
            const active = car.id === selectedId;
            return `
              <div class="collection-card ${owned ? 'owned' : 'locked'} ${active ? 'selected' : ''}" data-inspect-car="${car.id}">
                <div class="col-top">
                  <span class="car-class-tag">${car.class}</span>
                  <span class="col-status">${active ? 'EQUIPPED' : owned ? 'OWNED' : `$${car.price.toLocaleString()}`}</span>
                </div>
                <div class="col-name">${car.name}</div>
                <div class="col-stats">
                  <span>SPD ${car.stats.topSpeed}</span>
                  <span>ACC ${car.stats.acceleration}</span>
                  <span>HND ${car.stats.handling}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  _bindEvents() {
    this.rootEl.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const act = btn.getAttribute('data-action');
        if (act === 'play' || act === 'start-racing') {
          this.callbacks.onStartRace({
            trackId: this.saveManager.data.selectedTrackId,
            mode: this.saveManager.data.selectedMode,
            difficulty: this.saveManager.data.selectedDifficulty
          });
        } else if (act === 'quick-race') {
          this.activeSubPanel = this.activeSubPanel === 'QUICK_RACE' ? null : 'QUICK_RACE';
          this.render();
        } else if (act === 'career') {
          this.activeSubPanel = this.activeSubPanel === 'CAREER' ? null : 'CAREER';
          this.render();
        } else if (act === 'collection') {
          this.activeSubPanel = this.activeSubPanel === 'COLLECTION' ? null : 'COLLECTION';
          this.render();
        } else if (act === 'garage') {
          this.callbacks.onOpenGarage();
        } else if (act === 'settings') {
          this.callbacks.onOpenSettings();
        } else if (act === 'close-panel') {
          this.activeSubPanel = null;
          this.render();
        }
      });
    });

    this.rootEl.querySelectorAll('[data-select-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.saveManager.data.selectedTrackId = btn.getAttribute('data-select-track');
        this.saveManager.save();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-select-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.saveManager.data.selectedMode = btn.getAttribute('data-select-mode');
        this.saveManager.save();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-select-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.saveManager.data.selectedDifficulty = btn.getAttribute('data-select-diff');
        this.saveManager.save();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-career-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const evId = btn.getAttribute('data-career-event');
        const ev = this.assetManager.tracksData.careerEvents.find((e) => e.id === evId);
        if (ev) {
          this.callbacks.onStartRace({
            trackId: ev.trackId,
            mode: ev.mode,
            difficulty: ev.difficulty,
            laps: ev.laps,
            careerEventId: ev.id
          });
        }
      });
    });

    this.rootEl.querySelectorAll('[data-inspect-car]').forEach((card) => {
      card.addEventListener('click', () => {
        this.audio.playClick();
        const carId = card.getAttribute('data-inspect-car');
        this.callbacks.onOpenGarage(carId);
      });
    });
  }
}
