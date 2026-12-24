/**
 * Title menu, Pause, Win Report Card (C to S+), and Caught screens.
 */

import { DIFFICULTY_PRESETS, QUALITY_PRESETS } from '../engine/config.js';
import { LEVELS } from '../levels/index.js';

export function computeReportCard({ timesSpotted, alerts, timeSec, parTime, lootCollected, lootTotal, diffMult }) {
  let score = 100;
  score -= timesSpotted * 22;
  score -= Math.min(30, alerts * 6);
  const adjustedPar = parTime * diffMult;
  if (timeSec > adjustedPar) score -= Math.min(25, Math.floor((timeSec - adjustedPar) * 0.6));
  else score += Math.min(12, Math.floor((adjustedPar - timeSec) * 0.35));
  if (lootTotal > 0) score += Math.round((lootCollected / lootTotal) * 14);

  if (score >= 108 && timesSpotted === 0) return { grade: 'S+', note: 'Pizza still warm! Legend of the hostel.' };
  if (score >= 95 && timesSpotted === 0) return { grade: 'S', note: 'Ghost of the corridor. Warden suspects a rat.' };
  if (score >= 82) return { grade: 'A', note: 'Smooth curfew escape. Seniors remain asleep.' };
  if (score >= 66) return { grade: 'B', note: 'Close call! A few suspicious creaks.' };
  return { grade: 'C', note: 'Barely made it inside. Hide that oregano!' };
}

export class ScreensUI {
  constructor(root, state, callbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'screens-layer';
    root.appendChild(this.el);

    this.showMenu();
  }

  hideAll() {
    this.el.innerHTML = '';
    this.el.classList.add('hidden');
  }

  showMenu(missingAssets = []) {
    this.el.classList.remove('hidden');
    const levelCards = LEVELS.map(
      (lv) => `
      <button class="chip ${this.state.levelIndex === lv.index ? 'selected' : ''}" data-level="${lv.index}" type="button">
        <strong>${lv.time}</strong><br/><small>${lv.title}</small>
      </button>`,
    ).join('');

    const diffChips = Object.values(DIFFICULTY_PRESETS).map(
      (d) => `<button class="chip ${this.state.difficulty === d.id ? 'selected' : ''}" data-diff="${d.id}" type="button">${d.label}</button>`,
    ).join('');

    const qualChips = Object.values(QUALITY_PRESETS).map(
      (q) => `<button class="chip ${this.state.quality === q.id ? 'selected' : ''}" data-qual="${q.id}" type="button">${q.label}</button>`,
    ).join('');

    const warn = missingAssets.length
      ? `<div class="asset-warn">Fallback placeholders used for: ${missingAssets.join(', ')}</div>`
      : '';

    this.el.innerHTML = `
      <div class="menu-card">
        <div class="menu-badge">CURFEW CRISIS · FIRST-PERSON 3D</div>
        <h1 class="menu-title">HOSTEL WARDEN<br/><span>STEALTH PATROL</span></h1>
        <p class="menu-sub">Sneak the cold pizza past curfew without getting caught or waking the seniors.</p>

        <div class="menu-group">
          <span class="group-label">LEVEL</span>
          <div class="chip-row">${levelCards}</div>
        </div>
        <div class="menu-group">
          <span class="group-label">DIFFICULTY</span>
          <div class="chip-row">${diffChips}</div>
        </div>
        <div class="menu-group">
          <span class="group-label">QUALITY</span>
          <div class="chip-row">${qualChips}</div>
        </div>

        <button class="play-btn" id="btn-play" type="button">▶ PLAY</button>
        <div class="menu-tip">Mobile: Left thumbstick tiptoe/walk/sprint · Right drag look · Hold Throw to aim</div>
        ${warn}
      </div>
    `;

    this.el.querySelectorAll('[data-level]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.levelIndex = Number(b.dataset.level);
        this.showMenu(missingAssets);
      }),
    );
    this.el.querySelectorAll('[data-diff]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.difficulty = b.dataset.diff;
        this.showMenu(missingAssets);
      }),
    );
    this.el.querySelectorAll('[data-qual]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.quality = b.dataset.qual;
        this.callbacks.onQualityChange?.(b.dataset.qual);
        this.showMenu(missingAssets);
      }),
    );
    this.el.querySelector('#btn-play').addEventListener('click', () => this.callbacks.onPlay?.());
  }

  showPause() {
    this.el.classList.remove('hidden');
    const qualChips = Object.values(QUALITY_PRESETS).map(
      (q) => `<button class="chip ${this.state.quality === q.id ? 'selected' : ''}" data-qual="${q.id}" type="button">${q.label}</button>`,
    ).join('');

    this.el.innerHTML = `
      <div class="menu-card compact">
        <h2>PAUSED</h2>
        <div class="menu-group">
          <span class="group-label">QUALITY</span>
          <div class="chip-row">${qualChips}</div>
        </div>
        <div class="btn-stack">
          <button class="play-btn" id="btn-resume" type="button">RESUME</button>
          <button class="chip" id="btn-restart" type="button">RESTART LEVEL</button>
          <button class="chip" id="btn-menu" type="button">MAIN MENU</button>
        </div>
      </div>
    `;
    this.el.querySelectorAll('[data-qual]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.quality = b.dataset.qual;
        this.callbacks.onQualityChange?.(b.dataset.qual);
        this.showPause();
      }),
    );
    this.el.querySelector('#btn-resume').addEventListener('click', () => this.callbacks.onResume?.());
    this.el.querySelector('#btn-restart').addEventListener('click', () => this.callbacks.onRestart?.());
    this.el.querySelector('#btn-menu').addEventListener('click', () => this.callbacks.onMenu?.());
  }

  showWin(stats) {
    this.el.classList.remove('hidden');
    const report = computeReportCard(stats);
    const hasNext = this.state.levelIndex + 1 < LEVELS.length;
    this.el.innerHTML = `
      <div class="menu-card compact">
        <div class="menu-badge success">ROOM 104 LOCKED · *SIGH OF RELIEF*</div>
        <div class="grade-stamp">${report.grade}</div>
        <p class="menu-sub">${report.note}</p>
        <div class="stat-grid">
          <div><span>TIME</span><strong>${stats.timeSec.toFixed(1)}s</strong></div>
          <div><span>SPOTTED</span><strong>${stats.timesSpotted}</strong></div>
          <div><span>ALERTS</span><strong>${stats.alerts}</strong></div>
          <div><span>LOOT</span><strong>${stats.lootCollected}/${stats.lootTotal}</strong></div>
        </div>
        <div class="btn-stack">
          ${hasNext ? `<button class="play-btn" id="btn-next" type="button">NEXT LEVEL ▶</button>` : ''}
          <button class="chip" id="btn-replay" type="button">REPLAY</button>
          <button class="chip" id="btn-menu" type="button">MENU</button>
        </div>
      </div>
    `;
    this.el.querySelector('#btn-next')?.addEventListener('click', () => this.callbacks.onNextLevel?.());
    this.el.querySelector('#btn-replay').addEventListener('click', () => this.callbacks.onRestart?.());
    this.el.querySelector('#btn-menu').addEventListener('click', () => this.callbacks.onMenu?.());
  }

  showCaught(line) {
    this.el.classList.remove('hidden');
    this.el.innerHTML = `
      <div class="menu-card compact caught">
        <div class="menu-badge danger">BUSTED!</div>
        <h2 class="caught-title">CAUGHT BY THE WARDEN</h2>
        <p class="warden-quote">"${line}"</p>
        <div class="btn-stack">
          <button class="play-btn" id="btn-retry" type="button">TRY AGAIN</button>
          <button class="chip" id="btn-menu" type="button">MAIN MENU</button>
        </div>
      </div>
    `;
    this.el.querySelector('#btn-retry').addEventListener('click', () => this.callbacks.onRestart?.());
    this.el.querySelector('#btn-menu').addEventListener('click', () => this.callbacks.onMenu?.());
  }
}
