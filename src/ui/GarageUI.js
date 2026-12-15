/**
 * ASPHALT ROYAL — Interactive 3D Garage UI
 * Supports 360° orbit/zoom controls, car switching, unlocking with credits,
 * animated stat bars, paint color customization, and engine/nitro/handling upgrades.
 */

import { computeEffectiveStats, getUpgradeCost } from '../vehicles/VehicleStats.js';

export class GarageUI {
  constructor(rootEl, { saveManager, assetManager, garageManager, cameraManager, audioManager, callbacks }) {
    this.rootEl = rootEl;
    this.saveManager = saveManager;
    this.assetManager = assetManager;
    this.garageManager = garageManager;
    this.cameraManager = cameraManager;
    this.audio = audioManager;
    this.callbacks = callbacks;

    this.viewingCarId = null;
    this.toastMessage = '';
  }

  show(carId = null) {
    this.viewingCarId = carId || this.saveManager.data.selectedCarId;
    this.garageManager.enterShowroom(this.viewingCarId, 'GARAGE_ORBIT');
    this.render();
    this.rootEl.classList.remove('hidden');
  }

  hide() {
    this.rootEl.classList.add('hidden');
  }

  _notify(msg) {
    this.toastMessage = msg;
    this.render();
    setTimeout(() => {
      if (this.toastMessage === msg) {
        this.toastMessage = '';
        const toast = this.rootEl.querySelector('.garage-toast');
        if (toast) toast.remove();
      }
    }, 2200);
  }

  render() {
    const cars = this.assetManager.carsData.cars;
    const palette = this.assetManager.carsData.paintPalette;
    const car = cars.find((c) => c.id === this.viewingCarId) || cars[0];
    const owned = this.saveManager.isCarUnlocked(car.id);
    const equipped = this.saveManager.data.selectedCarId === car.id;
    const custom = this.saveManager.getCarCustomization(car.id, car.defaultColor);
    const stats = computeEffectiveStats(car, custom);
    const credits = this.saveManager.getCredits();
    const maxLvl = car.upgrades?.maxLevel || 5;

    const upgrades = [
      { key: 'engine', label: 'ENGINE', level: custom.engineLevel, cost: getUpgradeCost(car, 'engine', custom.engineLevel) },
      { key: 'nitro', label: 'NITRO', level: custom.nitroLevel, cost: getUpgradeCost(car, 'nitro', custom.nitroLevel) },
      { key: 'handling', label: 'HANDLING', level: custom.handlingLevel, cost: getUpgradeCost(car, 'handling', custom.handlingLevel) }
    ];

    this.rootEl.innerHTML = `
      <div class="garage-shell">
        <header class="garage-header">
          <button class="btn-back" data-garage-action="back">← BACK TO MENU</button>
          <div class="garage-title-block">
            <span class="car-class-tag">${car.class}</span>
            <h2>${car.name}</h2>
            <p>${car.tagline}</p>
          </div>
          <div class="pill pill-credits">
            <span class="pill-label">CREDITS</span>
            <span class="pill-val">$${credits.toLocaleString()}</span>
          </div>
        </header>

        <div class="garage-center-hint">
          <span>DRAG TO ROTATE 360°</span>
          <div class="zoom-btns">
            <button data-garage-action="zoom-in" title="Zoom In">+</button>
            <button data-garage-action="zoom-out" title="Zoom Out">−</button>
          </div>
        </div>

        <aside class="garage-panel glass-card">
          <div class="stat-bars">
            ${this._renderStatBar('TOP SPEED', `${stats.topSpeedKmh} KM/H`, Math.min(100, (stats.topSpeedKmh / 460) * 100))}
            ${this._renderStatBar('ACCELERATION', stats.acceleration, stats.acceleration)}
            ${this._renderStatBar('HANDLING', stats.handling, stats.handling)}
            ${this._renderStatBar('NITRO POWER', stats.nitro, stats.nitro)}
            ${this._renderStatBar('BRAKING', stats.braking, stats.braking)}
            <div class="stat-meta-row">
              <span>MASS: <strong>${stats.mass} KG</strong></span>
              <span>TIER: <strong>LVL ${car.level}</strong></span>
            </div>
          </div>

          <div class="garage-section">
            <h3>METALLIC PAINT</h3>
            <div class="paint-swatches">
              ${palette.map((p) => `
                <button
                  class="swatch ${custom.color.toLowerCase() === p.hex.toLowerCase() ? 'active' : ''}"
                  style="background:${p.hex}"
                  title="${p.name}"
                  data-paint="${p.hex}"
                  ${!owned ? 'disabled' : ''}
                ></button>
              `).join('')}
            </div>
          </div>

          <div class="garage-section">
            <h3>PERFORMANCE UPGRADES</h3>
            <div class="upgrade-list">
              ${upgrades.map((u) => {
                const maxed = u.level >= maxLvl;
                return `
                  <div class="upgrade-row">
                    <div>
                      <div class="upgrade-name">${u.label} <span class="upgrade-lvl">LVL ${u.level}/${maxLvl}</span></div>
                      <div class="upgrade-pips">
                        ${Array.from({ length: maxLvl }, (_, i) => `<span class="pip ${i < u.level ? 'filled' : ''}"></span>`).join('')}
                      </div>
                    </div>
                    <button
                      class="btn-upgrade"
                      data-upgrade="${u.key}"
                      data-cost="${u.cost}"
                      ${!owned || maxed ? 'disabled' : ''}
                    >
                      ${maxed ? 'MAXED' : `$${u.cost.toLocaleString()}`}
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="garage-cta-row">
            ${!owned ? `
              <button class="cta-start-racing full-width" data-garage-action="buy">
                UNLOCK FOR $${car.price.toLocaleString()}
              </button>
            ` : equipped ? `
              <button class="cta-start-racing full-width" data-garage-action="race-now">
                RACE WITH ${car.name.toUpperCase()}
              </button>
            ` : `
              <button class="cta-start-racing full-width" data-garage-action="equip">
                SELECT VEHICLE
              </button>
            `}
          </div>
        </aside>

        <div class="garage-car-strip">
          ${cars.map((c) => {
            const isOwned = this.saveManager.isCarUnlocked(c.id);
            const isViewing = c.id === car.id;
            return `
              <button class="car-thumb ${isViewing ? 'active' : ''} ${isOwned ? 'owned' : 'locked'}" data-view-car="${c.id}">
                <span class="thumb-dot" style="background:${this.saveManager.getCarCustomization(c.id, c.defaultColor).color}"></span>
                <span class="thumb-name">${c.name}</span>
                <span class="thumb-tag">${isOwned ? c.class : `$${c.price.toLocaleString()}`}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${this.toastMessage ? `<div class="garage-toast">${this.toastMessage}</div>` : ''}
      </div>
    `;

    this._bindEvents(car);
  }

  _renderStatBar(label, valueText, pct) {
    return `
      <div class="stat-row">
        <div class="stat-head">
          <span>${label}</span>
          <strong>${valueText}</strong>
        </div>
        <div class="stat-track">
          <div class="stat-fill" style="width:${Math.round(pct)}%"></div>
        </div>
      </div>
    `;
  }

  _bindEvents(car) {
    this.rootEl.querySelectorAll('[data-garage-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const act = btn.getAttribute('data-garage-action');
        if (act === 'back') {
          this.callbacks.onBack();
        } else if (act === 'zoom-in') {
          this.cameraManager.zoom(-0.9);
        } else if (act === 'zoom-out') {
          this.cameraManager.zoom(0.9);
        } else if (act === 'buy') {
          const res = this.saveManager.unlockCar(car.id, car.price, car.defaultColor);
          if (res.ok) {
            this.saveManager.selectCar(car.id);
            this._notify(`${car.name} UNLOCKED!`);
          } else {
            this._notify('NOT ENOUGH CREDITS — WIN RACES TO EARN MORE!');
          }
        } else if (act === 'equip') {
          this.saveManager.selectCar(car.id);
          this._notify(`${car.name} EQUIPPED!`);
        } else if (act === 'race-now') {
          this.callbacks.onStartRace();
        }
      });
    });

    this.rootEl.querySelectorAll('[data-view-car]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.viewingCarId = btn.getAttribute('data-view-car');
        this.garageManager.displayCar(this.viewingCarId);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-paint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const hex = btn.getAttribute('data-paint');
        this.garageManager.setPaintColor(hex);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const statKey = btn.getAttribute('data-upgrade');
        const cost = Number(btn.getAttribute('data-cost'));
        const res = this.saveManager.upgradeCarStat(car.id, statKey, cost, car.upgrades?.maxLevel || 5);
        if (res.ok) {
          this._notify(`${statKey.toUpperCase()} UPGRADED TO LVL ${res.newLevel}!`);
        } else {
          this._notify('INSUFFICIENT CREDITS!');
        }
      });
    });
  }
}
