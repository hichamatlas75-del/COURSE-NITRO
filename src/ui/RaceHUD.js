/**
 * ASPHALT ROYAL — Futuristic Race HUD, Minimap, Pause & Finish Overlays
 */

function formatRaceClock(ms) {
  const safe = Math.max(0, ms || 0);
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const hun = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hun).padStart(2, '0')}`;
}

export class RaceHUD {
  constructor(rootEl, { audioManager, callbacks }) {
    this.rootEl = rootEl;
    this.audio = audioManager;
    this.callbacks = callbacks;

    this._bannerTimeout = null;
    this._stuntTimeout = null;
    this._buildDom();
  }

  _buildDom() {
    this.rootEl.innerHTML = `
      <div class="hud-shell">
        <div class="hud-top">
          <div class="hud-pos-card">
            <span class="hud-label">POS</span>
            <div class="hud-pos-val"><span id="hud-rank">1</span><small>/<span id="hud-total">4</span></small></div>
          </div>

          <div class="hud-center-top">
            <div class="hud-lap-box">
              <span class="hud-label">LAP</span>
              <span id="hud-lap" class="hud-big">1/3</span>
            </div>
            <div class="hud-time-box">
              <span class="hud-label">TIME</span>
              <span id="hud-time" class="hud-mono">00:00.00</span>
            </div>
            <div id="hud-elim-box" class="hud-elim-box hidden">
              <span class="hud-label">ELIMINATION</span>
              <span id="hud-elim-time" class="hud-big">25.0s</span>
            </div>
          </div>

          <div class="hud-right-top">
            <canvas id="hud-minimap" width="136" height="136"></canvas>
            <div class="hud-top-actions">
              <button id="hud-fs-btn" class="hud-icon-btn" title="Plein écran">⛶</button>
              <button id="hud-cam-btn" class="hud-icon-btn" title="Switch Camera (C)">CAM</button>
              <button id="hud-pause-btn" class="hud-icon-btn" title="Pause (ESC)">❚❚</button>
            </div>
          </div>
        </div>

        <div id="hud-countdown" class="hud-countdown hidden">3</div>
        <div id="hud-banner" class="hud-banner hidden"></div>
        <div id="hud-stunt" class="hud-stunt hidden"></div>

        <div class="hud-bottom">
          <div class="hud-drift-meter">
            <div id="hud-drift-live" class="hud-drift-live hidden">
              <span class="drift-tag">DRIFT</span>
              <strong id="hud-drift-pts">+0</strong>
              <div class="drift-angle"><i id="hud-drift-angle"></i></div>
            </div>
            <div class="hud-stunt-total">
              STUNT PTS: <strong id="hud-stunt-total-val">0</strong>
            </div>
          </div>

          <div class="hud-nitro-wrap">
            <div class="nitro-header">
              <span id="hud-nitro-state">NITRO READY</span>
              <span id="hud-perfect-hint" class="perfect-hint hidden">TAP AGAIN: PERFECT!</span>
            </div>
            <div class="nitro-bar-track">
              <div id="hud-nitro-fill" class="nitro-bar-fill" style="width:45%"></div>
              <div id="hud-perfect-zone" class="nitro-perfect-zone hidden"></div>
              <i class="nitro-mark" style="left:14%"></i>
              <i class="nitro-mark ultimate" style="left:96%"></i>
            </div>
            <div class="nitro-tiers">
              <span data-tier="NORMAL">NORMAL</span><span data-tier="PERFECT">PERFECT</span><span data-tier="ULTIMATE">ULTIMATE</span>
            </div>
          </div>

          <div class="hud-speedo">
            <svg class="speedo-svg" viewBox="0 0 200 200" aria-hidden="true">
              <defs>
                <linearGradient id="rpmGrad" x1="0" y1="1" x2="1" y2="0">
                  <stop offset="0" stop-color="#ff7a00"/><stop offset="0.75" stop-color="#ff3b1f"/><stop offset="1" stop-color="#e10600"/>
                </linearGradient>
              </defs>
              <circle cx="100" cy="100" r="92" class="speedo-bg"/>
              <path id="hud-rpm-track" class="rpm-track" d=""/>
              <path id="hud-rpm-red" class="rpm-red" d=""/>
              <path id="hud-rpm-arc" class="rpm-arc" d=""/>
              <g id="hud-rpm-ticks" class="rpm-ticks"></g>
            </svg>
            <div class="speedo-readout">
              <div id="hud-speed" class="speed-num">0</div>
              <div class="speed-unit">KM/H</div>
            </div>
            <div class="speedo-gear"><span id="hud-gear">N</span></div>
            <div class="speedo-rpm-label"><span id="hud-rpm">0</span> RPM</div>
          </div>
        </div>
      </div>

      <div id="hud-pause-overlay" class="modal-overlay hidden">
        <div class="modal-card glass-card">
          <h2>RACE PAUSED</h2>
          <div class="modal-actions">
            <button class="cta-start-racing" data-hud-action="resume">RESUME</button>
            <button class="btn-secondary" data-hud-action="restart">RESTART RACE</button>
            <button class="btn-secondary" data-hud-action="quit">EXIT TO MENU</button>
          </div>
        </div>
      </div>

      <div id="hud-finish-overlay" class="modal-overlay hidden">
        <div id="hud-finish-content" class="modal-card glass-card finish-card"></div>
      </div>
    `;

    this.els = {
      rank: this.rootEl.querySelector('#hud-rank'),
      total: this.rootEl.querySelector('#hud-total'),
      lap: this.rootEl.querySelector('#hud-lap'),
      time: this.rootEl.querySelector('#hud-time'),
      elimBox: this.rootEl.querySelector('#hud-elim-box'),
      elimTime: this.rootEl.querySelector('#hud-elim-time'),
      speed: this.rootEl.querySelector('#hud-speed'),
      gear: this.rootEl.querySelector('#hud-gear'),
      rpm: this.rootEl.querySelector('#hud-rpm'),
      rpmArc: this.rootEl.querySelector('#hud-rpm-arc'),
      driftAngle: this.rootEl.querySelector('#hud-drift-angle'),
      tiers: [...this.rootEl.querySelectorAll('.nitro-tiers span')],
      nitroFill: this.rootEl.querySelector('#hud-nitro-fill'),
      nitroState: this.rootEl.querySelector('#hud-nitro-state'),
      perfectHint: this.rootEl.querySelector('#hud-perfect-hint'),
      perfectZone: this.rootEl.querySelector('#hud-perfect-zone'),
      driftLive: this.rootEl.querySelector('#hud-drift-live'),
      driftPts: this.rootEl.querySelector('#hud-drift-pts'),
      stuntTotal: this.rootEl.querySelector('#hud-stunt-total-val'),
      countdown: this.rootEl.querySelector('#hud-countdown'),
      banner: this.rootEl.querySelector('#hud-banner'),
      stunt: this.rootEl.querySelector('#hud-stunt'),
      minimap: this.rootEl.querySelector('#hud-minimap'),
      pauseOverlay: this.rootEl.querySelector('#hud-pause-overlay'),
      finishOverlay: this.rootEl.querySelector('#hud-finish-overlay'),
      finishContent: this.rootEl.querySelector('#hud-finish-content')
    };

    this.minimapCtx = this.els.minimap.getContext('2d');
    this._buildGauge();

    this.rootEl.querySelector('#hud-fs-btn').addEventListener('click', () => {
      this.audio.playClick();
      if (this.callbacks.onToggleFullscreen) this.callbacks.onToggleFullscreen();
    });
    this.rootEl.querySelector('#hud-pause-btn').addEventListener('click', () => {
      this.audio.playClick();
      this.callbacks.onTogglePause();
    });
    this.rootEl.querySelector('#hud-cam-btn').addEventListener('click', () => {
      this.audio.playClick();
      this.callbacks.onToggleCamera();
    });
    this.rootEl.querySelectorAll('[data-hud-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        const act = btn.getAttribute('data-hud-action');
        if (act === 'resume') this.callbacks.onTogglePause();
        else if (act === 'restart') this.callbacks.onRestart();
        else if (act === 'quit') this.callbacks.onQuit();
      });
    });
  }

  /** RPM dial: 240° sweep from 0 to 9000 rpm, redline from 7600. */
  _buildGauge() {
    const C = 100, R = 82, A0 = 150, SWEEP = 240, MAX = 9000;
    this._arc = (from, to) => {
      const p = (v) => { const a = ((A0 + (v / MAX) * SWEEP) * Math.PI) / 180; return [C + Math.cos(a) * R, C + Math.sin(a) * R]; };
      const [x0, y0] = p(from), [x1, y1] = p(Math.max(from + 1, to));
      const large = ((to - from) / MAX) * SWEEP > 180 ? 1 : 0;
      return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    };
    this.rootEl.querySelector('#hud-rpm-track').setAttribute('d', this._arc(0, MAX));
    this.rootEl.querySelector('#hud-rpm-red').setAttribute('d', this._arc(7600, MAX));
    let ticks = '';
    for (let k = 0; k <= 9; k++) {
      const a = ((A0 + (k / 9) * SWEEP) * Math.PI) / 180;
      const x0 = C + Math.cos(a) * 66, y0 = C + Math.sin(a) * 66, x1 = C + Math.cos(a) * 72, y1 = C + Math.sin(a) * 72;
      ticks += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}"/>`;
      ticks += `<text x="${(C + Math.cos(a) * 56).toFixed(1)}" y="${(C + Math.sin(a) * 56 + 4).toFixed(1)}">${k}</text>`;
    }
    this.rootEl.querySelector('#hud-rpm-ticks').innerHTML = ticks;
    this._rpmShown = 0;
  }

  show() {
    this.els.pauseOverlay.classList.add('hidden');
    this.els.finishOverlay.classList.add('hidden');
    this.rootEl.classList.remove('hidden');
  }

  hide() {
    this.rootEl.classList.add('hidden');
  }

  setPaused(paused) {
    this.els.pauseOverlay.classList.toggle('hidden', !paused);
  }

  setMinimapVisible(visible) {
    this.els.minimap.classList.toggle('hidden', !visible);
  }

  handleEvent(type, payload) {
    if (type === 'countdown') {
      this.els.countdown.textContent = payload.text;
      this.els.countdown.classList.remove('hidden');
      if (payload.text === 'GO!') {
        setTimeout(() => this.els.countdown.classList.add('hidden'), 850);
      }
    } else if (type === 'banner') {
      this.els.banner.textContent = payload.text;
      this.els.banner.className = `hud-banner tone-${(payload.tone || 'NORMAL').toLowerCase()}`;
      clearTimeout(this._bannerTimeout);
      this._bannerTimeout = setTimeout(() => this.els.banner.classList.add('hidden'), 1400);
    } else if (type === 'stunt') {
      this.els.stunt.innerHTML = `<span>${payload.label}</span><strong>+${payload.points}</strong>`;
      this.els.stunt.classList.remove('hidden');
      clearTimeout(this._stuntTimeout);
      this._stuntTimeout = setTimeout(() => this.els.stunt.classList.add('hidden'), 1500);
    }
  }

  update(t) {
    if (!t) return;
    this.els.rank.textContent = String(t.rank);
    this.els.total.textContent = String(t.totalRacers);
    this.els.lap.textContent = `${t.lap}/${t.totalLaps}`;
    this.els.time.textContent = formatRaceClock(t.elapsedMs);
    this.els.speed.textContent = String(Math.round(t.speedKmh));
    if (t.rpm !== undefined) {
      this._rpmShown += (t.rpm - this._rpmShown) * 0.35;
      this.els.rpmArc.setAttribute('d', this._arc(0, Math.min(9000, this._rpmShown)));
      this.els.rpmArc.classList.toggle('redline', this._rpmShown > 7600);
      this.els.rpm.textContent = String(Math.round(this._rpmShown / 100) * 100);
      this.els.gear.textContent = t.speedKmh < 1 && t.throttle < 0.05 ? 'N' : String(t.gear + 1);
    }
    this.els.stuntTotal.textContent = String(t.totalStuntScore);

    // Elimination timer
    if (t.eliminationTimer !== null) {
      this.els.elimBox.classList.remove('hidden');
      this.els.elimTime.textContent = `${t.eliminationTimer.toFixed(1)}s`;
    } else {
      this.els.elimBox.classList.add('hidden');
    }

    // Nitro bar & Perfect timing indicator
    const pct = Math.round(t.nitroNormalized * 100);
    this.els.nitroFill.style.width = `${pct}%`;
    this.els.nitroFill.className = `nitro-bar-fill nitro-${t.nitroLevel.toLowerCase()}`;
    this.els.nitroState.textContent =
      t.nitroLevel === 'ULTIMATE'
        ? 'ULTIMATE NITRO!'
        : t.nitroLevel === 'PERFECT'
          ? 'PERFECT NITRO!'
          : t.nitroLevel === 'NORMAL'
            ? 'NITRO ACTIVE'
            : pct >= 96
              ? 'ULTIMATE READY!'
              : `NITRO ${pct}%`;

    for (const el of this.els.tiers) el.classList.toggle('on', el.dataset.tier === t.nitroLevel);
    this.els.perfectHint.classList.toggle('hidden', !t.perfectWindowActive);
    this.els.perfectZone.classList.toggle('hidden', !t.perfectWindowActive);

    // Drift live readout
    if (t.isDrifting && t.driftScoreCurrent > 10) {
      this.els.driftLive.classList.remove('hidden');
      this.els.driftPts.textContent = `+${t.driftScoreCurrent}`;
      const ang = Math.min(1, Math.abs(t.driftAngle || 0) / 0.9);
      this.els.driftAngle.style.transform = `scaleX(${ang.toFixed(3)})`;
    } else {
      this.els.driftLive.classList.add('hidden');
    }

    // Minimap
    if (!this.els.minimap.classList.contains('hidden')) {
      this._drawMinimap(t.minimapTrack, t.minimapRacers);
    }
  }

  _drawMinimap(trackPts, racers) {
    const ctx = this.minimapCtx;
    const w = this.els.minimap.width;
    const h = this.els.minimap.height;
    ctx.clearRect(0, 0, w, h);

    if (!trackPts || trackPts.length < 3) return;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of trackPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const pad = 14;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const scale = (Math.min(w, h) - pad * 2) / span;
    const ox = (w - (maxX - minX) * scale) * 0.5;
    const oy = (h - (maxZ - minZ) * scale) * 0.5;

    const toX = (x) => ox + (x - minX) * scale;
    const toY = (z) => oy + (z - minZ) * scale;

    const path = () => {
      ctx.beginPath();
      trackPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(toX(p.x), toY(p.z)) : ctx.lineTo(toX(p.x), toY(p.z))));
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 8; ctx.stroke();
    path(); ctx.strokeStyle = 'rgba(210,216,226,0.85)'; ctx.lineWidth = 4; ctx.stroke();
    // start / finish
    const s0 = trackPts[0];
    ctx.fillStyle = '#fff';
    ctx.fillRect(toX(s0.x) - 3, toY(s0.z) - 3, 6, 6);

    for (const r of racers) {
      if (r.eliminated || r.isPlayer) continue;
      ctx.fillStyle = '#ff7a00';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(toX(r.x), toY(r.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    const pl = racers.find((r) => r.isPlayer);
    if (pl) {
      // heading arrow (yaw: +Z forward, map Y grows with Z)
      const x = toX(pl.x), y = toY(pl.z), a = pl.yaw || 0;
      const fx = Math.sin(a), fy = Math.cos(a);
      ctx.fillStyle = '#e10600';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + fx * 7, y + fy * 7);
      ctx.lineTo(x - fx * 4 + fy * 4.5, y - fy * 4 - fx * 4.5);
      ctx.lineTo(x - fx * 4 - fy * 4.5, y - fy * 4 + fx * 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  showFinishModal(result) {
    this.els.finishContent.innerHTML = `
      <div class="finish-badge ${result.victory ? 'win' : 'lose'}">
        ${result.victory ? 'VICTORY' : `FINISHED #${result.rank}`}
      </div>
      <h2>${result.trackName}</h2>
      <div class="finish-stats-grid">
        <div><span>POSITION</span><strong>#${result.rank} / ${result.totalRacers}</strong></div>
        <div><span>RACE TIME</span><strong>${formatRaceClock(result.raceTimeMs)}</strong></div>
        <div><span>BEST LAP</span><strong>${formatRaceClock(result.bestLapMs)}</strong></div>
        <div><span>STUNT SCORE</span><strong>${Math.round(result.stuntScore)}</strong></div>
      </div>
      <div class="finish-rewards">
        <span>+$${result.rewards.earnedCredits.toLocaleString()} CREDITS</span>
        <span>+${result.rewards.earnedXp} XP</span>
        ${result.rewards.isNewRecord ? '<span class="record-tag">NEW RECORD!</span>' : ''}
        ${result.rewards.leveledUp ? `<span class="record-tag">LEVEL ${result.rewards.level}!</span>` : ''}
      </div>
      <div class="modal-actions">
        <button class="cta-start-racing" id="finish-restart">RACE AGAIN</button>
        <button class="btn-secondary" id="finish-garage">GARAGE</button>
        <button class="btn-secondary" id="finish-menu">MAIN MENU</button>
      </div>
    `;
    this.els.finishOverlay.classList.remove('hidden');

    this.els.finishContent.querySelector('#finish-restart').addEventListener('click', () => {
      this.audio.playClick();
      this.callbacks.onRestart();
    });
    this.els.finishContent.querySelector('#finish-garage').addEventListener('click', () => {
      this.audio.playClick();
      this.callbacks.onGoGarage();
    });
    this.els.finishContent.querySelector('#finish-menu').addEventListener('click', () => {
      this.audio.playClick();
      this.callbacks.onQuit();
    });
  }
}
