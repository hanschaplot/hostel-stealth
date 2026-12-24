/**
 * Automatic performance monitor for mobile devices.
 * Tracks smoothed FPS during active gameplay and automatically steps quality
 * down (High -> Medium -> Low) if FPS stays below 45 for 3 continuous seconds.
 */

const ORDER = ['high', 'medium', 'low'];

export class PerfMonitor {
  constructor({ thresholdFps = 45, sustainSec = 3.0, warmupSec = 2.5, cooldownSec = 4.0, onDowngrade }) {
    this.thresholdFps = thresholdFps;
    this.sustainSec = sustainSec;
    this.warmupSec = warmupSec;
    this.cooldownSec = cooldownSec;
    this.onDowngrade = onDowngrade;

    this.fps = 60;
    this._smoothedDt = 1 / 60;
    this._lowTimer = 0;
    this._warmupTimer = warmupSec;
    this._cooldownTimer = 0;
  }

  reset() {
    this._lowTimer = 0;
    this._warmupTimer = this.warmupSec;
    this._cooldownTimer = 0;
  }

  update(frameDt, active, currentQualityId) {
    if (!active || document.hidden || frameDt <= 0 || frameDt > 0.5) {
      this._lowTimer = 0;
      return;
    }

    // Exponential moving average for stable FPS readout
    this._smoothedDt = this._smoothedDt * 0.92 + frameDt * 0.08;
    this.fps = 1 / Math.max(this._smoothedDt, 1e-4);

    if (this._warmupTimer > 0) {
      this._warmupTimer -= frameDt;
      return;
    }
    if (this._cooldownTimer > 0) {
      this._cooldownTimer -= frameDt;
      return;
    }

    const idx = ORDER.indexOf(currentQualityId);
    if (idx === -1 || idx >= ORDER.length - 1) {
      this._lowTimer = 0;
      return;
    }

    if (this.fps < this.thresholdFps) {
      this._lowTimer += frameDt;
      if (this._lowTimer >= this.sustainSec) {
        this._lowTimer = 0;
        this._cooldownTimer = this.cooldownSec;
        const nextQuality = ORDER[idx + 1];
        this.onDowngrade?.(nextQuality, Math.round(this.fps));
      }
    } else {
      // Recover gradually instead of snapping on a single good frame
      this._lowTimer = Math.max(0, this._lowTimer - frameDt * 1.5);
    }
  }
}
