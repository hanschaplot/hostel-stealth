/**
 * In-game HUD & HTML/CSS touch controls overlay (optimized for 812x375 landscape).
 * Includes:
 *  - Noise meter displaying player.noiseLevel (silent/low/medium/high)
 *  - Suspicion indicator & Room 104 direction cue
 *  - Comic-book popups, warden speech subtitles, heartbeat vignette
 *  - Floating virtual thumbstick (left half: <0.35 tiptoe, 0.35-0.8 walk, >0.8 sprint)
 *  - Right-side buttons: Throw (hold/drag/release), Hide, Interact (context-only),
 *    Gadget Toggle (Slipper/Maggi), Crouch
 *  - Portrait "Rotate your phone!" overlay
 */

import { MOVE_THRESHOLDS } from '../engine/input.js';

export class HudUI {
  constructor(root, input, callbacks) {
    this.root = root;
    this.input = input;
    this.callbacks = callbacks;
    this._popupTimer = 0;
    this._subTimer = 0;

    this.el = document.createElement('div');
    this.el.className = 'hud hidden';
    this.el.innerHTML = `
      <div class="danger-vignette" id="danger-vig"></div>
      <div class="hide-vignette hidden" id="hide-vig"><span>SHHH... PRETENDING TO SLEEP</span></div>
      <div class="crosshair"></div>

      <div class="hud-top">
        <div class="hud-left">
          <div class="hud-level" id="hud-level">12:30 AM · The Warm-Up</div>
          <div class="meter-row">
            <span class="meter-tag">NOISE</span>
            <div class="noise-segs" id="noise-segs" data-level="0" aria-label="Noise level">
              <span class="n-seg"></span>
              <span class="n-seg"></span>
              <span class="n-seg"></span>
            </div>
            <span class="tier-pill" id="noise-pill" data-level="silent">SILENT</span>
          </div>
          <div class="hud-objective" id="hud-objective">OBJ: Reach Room 104</div>
          <div class="hud-meta">
            <span id="hud-gadget">🩴 Slipper ×1</span>
            <span id="hud-loot">Loot: 0/1</span>
          </div>
        </div>

        <div class="hud-center">
          <div class="suspicion-badge" id="susp-badge">
            <span id="susp-icon">👁</span>
            <div class="susp-bar"><div class="susp-fill" id="susp-fill"></div></div>
          </div>
          <div class="compass-pill" id="compass-pill">ROOM 104 <span class="dir-arrow" id="compass-arrow" style="display:inline-block">▲</span> <span id="compass-dist">0m</span></div>
        </div>

        <div class="hud-right">
          <button class="icon-btn" id="btn-mute" type="button" title="Toggle audio">🔊</button>
          <button class="icon-btn" id="btn-debug" type="button" title="Debug panel">⚙</button>
          <button class="icon-btn" id="btn-pause" type="button" title="Pause">❚❚</button>
        </div>
      </div>

      <!-- Floating virtual thumbstick (left half) -->
      <div class="vstick" id="vstick" data-tier="tiptoe">
        <div class="vstick-ring"></div>
        <div class="vstick-knob" id="vstick-knob"></div>
      </div>

      <!-- Right-side HTML/CSS touch controls -->
      <div class="touch-actions" id="touch-actions">
        <div class="act-cluster-top">
          <button class="act-btn act-interact hidden" id="btn-interact" type="button">
            <span class="act-ring" id="interact-ring"></span>
            <span class="act-label" id="interact-label">USE</span>
          </button>
          <button class="act-btn act-hide" id="btn-hide" type="button">
            <span class="act-label" id="hide-label">HIDE</span>
          </button>
        </div>
        <div class="act-cluster-mid">
          <button class="act-btn act-throw" id="btn-throw" type="button">
            <span class="act-label">THROW</span>
          </button>
        </div>
        <div class="act-row">
          <button class="act-mini" id="btn-torch" type="button">🔦</button>
          <button class="act-mini" id="btn-gadget" type="button">🩴 1</button>
          <button class="act-mini" id="btn-crouch" type="button">CROUCH</button>
        </div>
      </div>

      <div class="desktop-hint">WASD Move · Shift Sprint · Ctrl Crouch · F Torch · E Use · Q Gadget · Click Throw · F2 Tune · F3 FPS</div>
      <div class="comic-popup hidden" id="comic-popup"></div>
      <div class="subtitle-box hidden" id="subtitle-box"></div>
    `;
    root.appendChild(this.el);

    this.portraitOverlay = document.createElement('div');
    this.portraitOverlay.className = 'rotate-overlay';
    this.portraitOverlay.innerHTML = `
      <div class="rotate-card">
        <div class="rotate-icon">📱↻</div>
        <h2>Rotate your phone!</h2>
        <p>Hostel Warden Stealth Patrol is played in landscape mode.</p>
      </div>
    `;
    root.appendChild(this.portraitOverlay);

    // Cache DOM refs
    this.dangerVig = this.el.querySelector('#danger-vig');
    this.hideVig = this.el.querySelector('#hide-vig');
    this.levelEl = this.el.querySelector('#hud-level');
    this.noiseSegs = this.el.querySelector('#noise-segs');
    this.noisePill = this.el.querySelector('#noise-pill');
    this.objectiveEl = this.el.querySelector('#hud-objective');
    this.gadgetEl = this.el.querySelector('#hud-gadget');
    this.lootEl = this.el.querySelector('#hud-loot');
    this.suspBadge = this.el.querySelector('#susp-badge');
    this.suspFill = this.el.querySelector('#susp-fill');
    this.compassPill = this.el.querySelector('#compass-pill');
    this.compassArrow = this.el.querySelector('#compass-arrow');
    this.compassDist = this.el.querySelector('#compass-dist');
    this._lastHud = { seg: -1, lvl: '', loot: '', susp: -1, state: '', danger: -1, deg: 9999, dist: -1 };
    this.popupEl = this.el.querySelector('#comic-popup');
    this.subtitleEl = this.el.querySelector('#subtitle-box');
    this.muteBtn = this.el.querySelector('#btn-mute');

    this.stick = this.el.querySelector('#vstick');
    this.knob = this.el.querySelector('#vstick-knob');
    this.btnInteract = this.el.querySelector('#btn-interact');
    this.interactLabel = this.el.querySelector('#interact-label');
    this.interactRing = this.el.querySelector('#interact-ring');
    this.btnHide = this.el.querySelector('#btn-hide');
    this.hideLabel = this.el.querySelector('#hide-label');
    this.btnThrow = this.el.querySelector('#btn-throw');
    this.btnTorch = this.el.querySelector('#btn-torch');
    this.btnGadget = this.el.querySelector('#btn-gadget');
    this.btnCrouch = this.el.querySelector('#btn-crouch');

    this._bindButtons();
  }

  _bindButtons() {
    this.input.bindThrowButton(this.btnThrow);

    const onPress = (el, fn) => {
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      }, { passive: false });
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    };

    // Interact supports tap (fast/loud) and hold (quiet creak), tracked by touchId
    this.btnInteract.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.input.interactTouchId !== null) return;
      this.input.interactTouchId = e.changedTouches[0].identifier;
      this.input.beginInteract();
    }, { passive: false });
    const endI = (e) => {
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        if (e.changedTouches[i].identifier === this.input.interactTouchId) {
          e.preventDefault();
          e.stopPropagation();
          this.input.interactTouchId = null;
          this.input.endInteract();
        }
      }
    };
    this.btnInteract.addEventListener('touchend', endI, { passive: false });
    this.btnInteract.addEventListener('touchcancel', endI, { passive: false });
    this.btnInteract.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.input.interactTouchId !== null) return;
      this.input.beginInteract();
    });
    this.btnInteract.addEventListener('mouseup', () => this.input.endInteract());

    onPress(this.btnHide, () => this.callbacks.onHide?.());
    onPress(this.btnTorch, () => this.callbacks.onTorch?.());
    onPress(this.btnGadget, () => this.callbacks.onGadgetToggle?.());
    onPress(this.btnCrouch, () => this.callbacks.onCrouch?.());

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute?.();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
    });
    this.el.querySelector('#btn-debug').addEventListener('click', () => this.callbacks.onToggleDebug?.());
    this.el.querySelector('#btn-pause').addEventListener('click', () => this.callbacks.onPause?.());
  }

  setVisible(vis) {
    this.el.classList.toggle('hidden', !vis);
  }

  setLevelLabel(label, objective = 'Reach Room 104 with the pizza') {
    this.levelEl.textContent = label;
    if (this.objectiveEl) this.objectiveEl.textContent = `OBJ: ${objective}`;
  }

  updateStick(active, ox, oy, dx, dy, mag = 0) {
    if (!active) {
      this.stick.style.opacity = '0';
      return;
    }
    this.stick.style.opacity = '1';
    this.stick.style.left = `${ox}px`;
    this.stick.style.top = `${oy}px`;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.stick.dataset.tier =
      mag < MOVE_THRESHOLDS.TIPTOE_MAX
        ? 'tiptoe'
        : mag <= MOVE_THRESHOLDS.WALK_MAX
          ? 'walk'
          : 'sprint';
  }

  updateControls({
    interactPrompt,
    hideAvailable,
    isHidden,
    holdProgress,
    gadget,
    slipperCount,
    maggiCount,
    isCrouching,
    torchOn,
  }) {
    if (interactPrompt) {
      this.btnInteract.classList.remove('hidden');
      this.interactLabel.textContent = interactPrompt;
      this.interactRing.style.setProperty('--hold', `${Math.round(holdProgress * 100)}%`);
    } else {
      this.btnInteract.classList.add('hidden');
    }

    // Hide button stays visible on right side; dimmed unless near a hiding spot or hidden
    this.hideLabel.textContent = isHidden ? 'EXIT' : 'HIDE';
    this.btnHide.classList.toggle('ready', !!hideAvailable || isHidden);

    this.btnTorch.classList.toggle('active', !!torchOn);
    this.btnGadget.textContent = gadget === 'slipper' ? `🩴 ${slipperCount}` : `🍜 ${maggiCount}`;
    this.gadgetEl.textContent = gadget === 'slipper' ? `🩴 Slipper ×${slipperCount}` : `🍜 Maggi ×${maggiCount}`;
    this.btnCrouch.classList.toggle('active', isCrouching);
    this.btnThrow.classList.toggle(
      'empty',
      (gadget === 'slipper' && slipperCount <= 0) || (gadget === 'maggi' && maggiCount <= 0),
    );
  }

  showPopup(text, color = '#ffe44d') {
    this.popupEl.textContent = text;
    this.popupEl.style.color = color;
    this.popupEl.classList.remove('hidden', 'pop-anim');
    void this.popupEl.offsetWidth;
    this.popupEl.classList.add('pop-anim');
    this._popupTimer = 1.1;
  }

  showSubtitle(text, category = 'low') {
    this.subtitleEl.textContent = `Warden: "${text}"`;
    this.subtitleEl.dataset.cat = category;
    this.subtitleEl.classList.remove('hidden');
    this._subTimer = 3.4;
  }

  update(dt, state) {
    if (this._popupTimer > 0) {
      this._popupTimer -= dt;
      if (this._popupTimer <= 0) this.popupEl.classList.add('hidden');
    }
    if (this._subTimer > 0) {
      this._subTimer -= dt;
      if (this._subTimer <= 0) this.subtitleEl.classList.add('hidden');
    }

    // Only mutate DOM nodes when values actually change (prevents 60Hz WebView layout thrash)
    const lvl = state.noiseLevel || 'silent';
    const segLevel = state.noiseMeterLevel ?? (lvl === 'high' ? 3 : lvl === 'medium' ? 2 : lvl === 'low' ? 1 : 0);
    if (segLevel !== this._lastHud.seg) {
      this._lastHud.seg = segLevel;
      this.noiseSegs.dataset.level = String(segLevel);
    }
    if (lvl !== this._lastHud.lvl) {
      this._lastHud.lvl = lvl;
      this.noisePill.textContent = lvl.toUpperCase();
      this.noisePill.dataset.level = lvl;
    }

    const lootText = `Loot: ${state.lootCollected}/${state.lootTotal}`;
    if (lootText !== this._lastHud.loot) {
      this._lastHud.loot = lootText;
      this.lootEl.textContent = lootText;
    }

    const sPct = Math.round(state.suspicion * 100);
    if (sPct !== this._lastHud.susp) {
      this._lastHud.susp = sPct;
      this.suspFill.style.width = `${sPct}%`;
    }
    if (state.wardenState !== this._lastHud.state) {
      this._lastHud.state = state.wardenState;
      this.suspBadge.dataset.state = state.wardenState;
    }

    const dangerOp = Math.round(Math.min(0.85, state.danger * 0.72) * 50) / 50;
    if (dangerOp !== this._lastHud.danger) {
      this._lastHud.danger = dangerOp;
      this.dangerVig.style.opacity = `${dangerOp}`;
    }
    this.hideVig.classList.toggle('hidden', !state.isHidden);

    const deg = Math.round((state.goalAngle * 180) / Math.PI);
    if (Math.abs(deg - this._lastHud.deg) >= 2) {
      this._lastHud.deg = deg;
      this.compassArrow.style.transform = `rotate(${deg}deg)`;
    }
    if (state.goalDist !== this._lastHud.dist) {
      this._lastHud.dist = state.goalDist;
      this.compassDist.textContent = `${state.goalDist}m`;
    }
  }
}
