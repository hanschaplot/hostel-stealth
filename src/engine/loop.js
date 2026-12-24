/**
 * Fixed-timestep game loop (60 Hz physics/simulation, requestAnimationFrame render).
 * Clamps frame delta to prevent spiral-of-death when a tab is backgrounded.
 */

export class GameLoop {
  constructor({ onFixedUpdate, onRender, fixedHz = 60, maxFrameDt = 0.1 }) {
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;
    this.fixedDt = 1 / fixedHz;
    this.maxFrameDt = maxFrameDt;

    this.running = false;
    this._rafId = null;
    this._lastTime = 0;
    this._accumulator = 0;
    this._elapsed = 0;
    this._tickBound = (now) => this._tick(now);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._lastTime = performance.now();
    this._accumulator = 0;
    this._rafId = requestAnimationFrame(this._tickBound);
  }

  stop() {
    this.running = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _tick(now) {
    if (!this.running) return;
    this._rafId = requestAnimationFrame(this._tickBound);

    const frameDt = Math.min(this.maxFrameDt, Math.max(0, (now - this._lastTime) * 0.001));
    this._lastTime = now;
    this._accumulator += frameDt;
    this._elapsed += frameDt;

    // Run simulation/physics at a deterministic 60 Hz
    while (this._accumulator >= this.fixedDt) {
      if (this.onFixedUpdate) this.onFixedUpdate(this.fixedDt, this._elapsed);
      this._accumulator -= this.fixedDt;
    }

    const alpha = this._accumulator / this.fixedDt;
    if (this.onRender) this.onRender(frameDt, this._elapsed, alpha);
  }
}
