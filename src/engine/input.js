/**
 * Unified multi-touch (mobile landscape) + keyboard/mouse (desktop fallback) input.
 * - Left half touch: floating virtual thumbstick under the thumb.
 *   Drag distance ratio: <0.35 tiptoe, 0.35-0.8 walk, >0.8 sprint.
 * - Right half touch: drag to look with adjustable sensitivity.
 * - Throw button: hold, drag to aim (separate touchId), release to throw.
 * - All touch listeners use { passive: false } and preventDefault() so
 *   simultaneous move + look + throw work cleanly without browser gestures.
 * - Desktop: WASD, pointer-lock mouse look, Shift sprint, Ctrl crouch/tiptoe,
 *   E interact, Q toggle gadget, click throw.
 */

export const MOVE_THRESHOLDS = {
  DEADZONE: 0.08,
  TIPTOE_MAX: 0.35,
  WALK_MAX: 0.80,
};

export class InputSystem {
  constructor(touchZoneEl, callbacks = {}) {
    this.el = touchZoneEl;
    this.callbacks = callbacks;

    this.keys = new Set();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    // Adjustable look sensitivities
    this.touchLookSensitivity = callbacks.touchSensitivity ?? 0.0052;
    this.mouseLookSensitivity = callbacks.mouseSensitivity ?? 0.0024;

    // Virtual thumbstick (left half)
    this.stickTouchId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.stickVec = { x: 0, y: 0 };
    this.stickMagnitude = 0;
    this.stickRadius = 52;

    // Look drag (right half)
    this.lookTouchId = null;
    this.lookLast = { x: 0, y: 0 };

    // Throw hold/drag aim (separate touchId for 3-finger multi-touch!)
    this.isAimingThrow = false;
    this.throwTouchId = null;
    this.throwLast = { x: 0, y: 0 };
    this._mouseThrowHeld = false;

    // Interact hold (tap = loud fast, hold = quiet creak; tracked by touchId)
    this.interactTouchId = null;
    this.interactHolding = false;
    this.interactHoldTime = 0;
    this._quietTriggered = false;

    this.active = false;
    this._bindEvents();
  }

  /** Clear stuck keys/touches if OS interrupts touch (notification, call, app switch). */
  resetAllInputs() {
    this.keys.clear();
    this.stickTouchId = null;
    this.lookTouchId = null;
    this.throwTouchId = null;
    this.interactTouchId = null;
    this.stickVec.x = 0;
    this.stickVec.y = 0;
    this.stickMagnitude = 0;
    this.isAimingThrow = false;
    this._mouseThrowHeld = false;
    this.interactHolding = false;
    this.interactHoldTime = 0;
    this._quietTriggered = false;
    this.callbacks.onStickVisual?.(false, 0, 0, 0, 0, 0);
  }

  setLookSensitivity(value) {
    this.touchLookSensitivity = value;
  }

  setMouseSensitivity(value) {
    this.mouseLookSensitivity = value;
  }

  setActive(active) {
    this.active = active;
    if (!active) {
      this.resetAllInputs();
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const code = e.code;
      if (code === 'ControlLeft' || code === 'ControlRight' || code === 'Space') {
        e.preventDefault();
      }
      this.keys.add(code);
      if (code === 'KeyC' && !e.repeat) this.callbacks.onCrouch?.();
      if (code === 'KeyF' && !e.repeat) this.callbacks.onTorch?.();
      if (code === 'KeyQ' && !e.repeat) this.callbacks.onGadgetToggle?.();
      if (code === 'KeyH' && !e.repeat) this.callbacks.onHide?.();
      if ((code === 'KeyP' || code === 'Escape') && !e.repeat) this.callbacks.onPause?.();
      if (code === 'KeyE' && !e.repeat) this.beginInteract();
      if ((code === 'KeyG' || code === 'Space') && !e.repeat) {
        this.isAimingThrow = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      this.keys.delete(code);
      if (code === 'KeyE') this.endInteract();
      if (code === 'KeyG' || code === 'Space') {
        if (this.isAimingThrow) {
          this.isAimingThrow = false;
          this.callbacks.onThrowRelease?.();
        }
      }
    });

    // Desktop pointer lock + left-click throw (when already locked) or right-click throw
    this.el.addEventListener('mousedown', (e) => {
      if (!this.active || e.target.closest('button')) return;
      if (e.button === 0) {
        if (!document.pointerLockElement && this.el.requestPointerLock) {
          try {
            const res = this.el.requestPointerLock();
            if (res && typeof res.catch === 'function') res.catch(() => {});
          } catch {
            // Pointer lock optional
          }
        } else {
          this._mouseThrowHeld = true;
          this.isAimingThrow = true;
        }
      } else if (e.button === 2) {
        this._mouseThrowHeld = true;
        this.isAimingThrow = true;
      }
    });

    this.el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mouseup', (e) => {
      if (this._mouseThrowHeld && (e.button === 0 || e.button === 2)) {
        this._mouseThrowHeld = false;
        this.isAimingThrow = false;
        this.callbacks.onThrowRelease?.();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (document.pointerLockElement) {
        this.lookDeltaX += e.movementX * this.mouseLookSensitivity;
        this.lookDeltaY += e.movementY * this.mouseLookSensitivity;
      }
    });

    // Clear stuck touches when switching apps or pulling down a phone notification shade
    window.addEventListener('blur', () => this.resetAllInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAllInputs();
    });

    // Multi-touch listeners (passive: false so preventDefault works on mobile)
    this.el.addEventListener('touchstart', (e) => this._onTouchStart(e), { passive: false });
    this.el.addEventListener('touchmove', (e) => this._onTouchMove(e), { passive: false });
    this.el.addEventListener('touchend', (e) => this._onTouchEnd(e), { passive: false });
    this.el.addEventListener('touchcancel', (e) => this._onTouchEnd(e), { passive: false });
  }

  _onTouchStart(e) {
    if (!this.active) return;
    if (e.target.closest('button')) return;
    e.preventDefault();
    const halfW = window.innerWidth * 0.5;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (t.clientX < halfW && this.stickTouchId === null) {
        this.stickTouchId = t.identifier;
        this.stickOrigin.x = t.clientX;
        this.stickOrigin.y = t.clientY;
        this.stickVec.x = 0;
        this.stickVec.y = 0;
        this.stickMagnitude = 0;
        this.callbacks.onStickVisual?.(true, t.clientX, t.clientY, 0, 0, 0);
      } else if (t.clientX >= halfW && this.lookTouchId === null) {
        this.lookTouchId = t.identifier;
        this.lookLast.x = t.clientX;
        this.lookLast.y = t.clientY;
      }
    }
  }

  _onTouchMove(e) {
    if (!this.active) return;
    if (e.target.closest('button')) return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (t.identifier === this.stickTouchId) {
        const dx = t.clientX - this.stickOrigin.x;
        const dy = t.clientY - this.stickOrigin.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, this.stickRadius);
        const ang = Math.atan2(dy, dx);
        const ox = Math.cos(ang) * clamped;
        const oy = Math.sin(ang) * clamped;
        this.stickMagnitude = clamped / this.stickRadius;
        this.stickVec.x = ox / this.stickRadius;
        this.stickVec.y = oy / this.stickRadius;
        this.callbacks.onStickVisual?.(
          true,
          this.stickOrigin.x,
          this.stickOrigin.y,
          ox,
          oy,
          this.stickMagnitude,
        );
      } else if (t.identifier === this.lookTouchId) {
        this.lookDeltaX += (t.clientX - this.lookLast.x) * this.touchLookSensitivity;
        this.lookDeltaY += (t.clientY - this.lookLast.y) * this.touchLookSensitivity;
        this.lookLast.x = t.clientX;
        this.lookLast.y = t.clientY;
      }
    }
  }

  _onTouchEnd(e) {
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i];
      if (t.identifier === this.stickTouchId) {
        this.stickTouchId = null;
        this.stickVec.x = 0;
        this.stickVec.y = 0;
        this.stickMagnitude = 0;
        this.callbacks.onStickVisual?.(false, 0, 0, 0, 0, 0);
      } else if (t.identifier === this.lookTouchId) {
        this.lookTouchId = null;
      }
    }
  }

  /** Attach multi-touch hold/drag/release behavior to the Throw button. */
  bindThrowButton(btn) {
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.active || this.throwTouchId !== null) return;
      const t = e.changedTouches[0];
      this.throwTouchId = t.identifier;
      this.throwLast.x = t.clientX;
      this.throwLast.y = t.clientY;
      this.isAimingThrow = true;
    }, { passive: false });

    btn.addEventListener('touchmove', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.isAimingThrow) return;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const t = e.changedTouches[i];
        if (t.identifier === this.throwTouchId) {
          this.lookDeltaX += (t.clientX - this.throwLast.x) * this.touchLookSensitivity * 0.9;
          this.lookDeltaY += (t.clientY - this.throwLast.y) * this.touchLookSensitivity * 0.9;
          this.throwLast.x = t.clientX;
          this.throwLast.y = t.clientY;
        }
      }
    }, { passive: false });

    const endTouch = (e) => {
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        if (e.changedTouches[i].identifier === this.throwTouchId) {
          e.preventDefault();
          e.stopPropagation();
          this.throwTouchId = null;
          if (this.isAimingThrow) {
            this.isAimingThrow = false;
            this.callbacks.onThrowRelease?.();
          }
        }
      }
    };
    btn.addEventListener('touchend', endTouch, { passive: false });
    btn.addEventListener('touchcancel', endTouch, { passive: false });

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // Guard against synthetic mousedown emitted after touchstart on Android WebViews
      if (this.throwTouchId !== null) return;
      if (this.active) this.isAimingThrow = true;
    });
    window.addEventListener('mouseup', () => {
      if (this.isAimingThrow && !this._mouseThrowHeld && this.throwTouchId === null) {
        this.isAimingThrow = false;
        this.callbacks.onThrowRelease?.();
      }
    });
  }

  beginInteract() {
    if (!this.active) return;
    this.interactHolding = true;
    this.interactHoldTime = 0;
    this._quietTriggered = false;
  }

  endInteract() {
    if (!this.interactHolding) return;
    const wasQuiet = this._quietTriggered;
    this.interactHolding = false;
    this.interactHoldTime = 0;
    if (!wasQuiet) this.callbacks.onInteract?.(false);
  }

  update(dt) {
    if (this.interactHolding && !this._quietTriggered) {
      this.interactHoldTime += dt;
      if (this.interactHoldTime >= 0.48) {
        this._quietTriggered = true;
        this.callbacks.onInteract?.(true);
      }
    }
  }

  getInteractHoldProgress() {
    return this.interactHolding ? Math.min(1, this.interactHoldTime / 0.48) : 0;
  }

  isCtrlHeld() {
    return this.keys.has('ControlLeft') || this.keys.has('ControlRight');
  }

  getMoveVector() {
    if (this.stickTouchId !== null) {
      return this.stickVec;
    }
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    if (len > 0) {
      const mag = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
        ? 1.0
        : this.isCtrlHeld() || this.keys.has('AltLeft')
          ? 0.28
          : 0.62;
      return { x: (x / len) * mag, y: (y / len) * mag };
    }
    return { x: 0, y: 0 };
  }

  consumeLook() {
    const out = { dx: this.lookDeltaX, dy: this.lookDeltaY };
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return out;
  }
}
