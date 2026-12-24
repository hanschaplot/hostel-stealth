/**
 * Procedural Web Audio engine with HRTF positional PannerNodes.
 * Zero external audio files. AudioContext is feature-detected and resumed on PLAY tap.
 * Generates footsteps, door creak, bucket clang, puddle squelch, thrown thud/bonk,
 * heartbeat, click, pickup chime, alert sting, ambient hum, and win relief sigh.
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.masterVolume = 0.72;
    this.noiseBuffer = null;
    this.muted = false;
    this.unlocked = false;
    this.humGain = null;
    this._heartTimer = 0;
  }

  /** Resume/create AudioContext inside a user gesture (PLAY tap). */
  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.masterVolume;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(1.2);
      this._startAmbientHum();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    return true;
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.master && this.ctx && !this.muted) {
      this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  updateListener(x, y, z, yaw) {
    if (!this.ctx || !this.ctx.listener) return;
    const L = this.ctx.listener;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (L.positionX) {
      L.positionX.value = x;
      L.positionY.value = y;
      L.positionZ.value = z;
      L.forwardX.value = fx;
      L.forwardY.value = 0;
      L.forwardZ.value = fz;
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else if (L.setPosition) {
      L.setPosition(x, y, z);
      L.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  _createNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** Route a node through an HRTF PannerNode for realistic 3D spatialization. */
  _connectPositional(node, pos) {
    if (!pos) {
      node.connect(this.master);
      return node;
    }
    if (typeof this.ctx.createPanner === 'function') {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 1.8;
      p.maxDistance = 30;
      p.rolloffFactor = 1.15;
      if (p.positionX) {
        p.positionX.value = pos.x;
        p.positionY.value = pos.y ?? 1.0;
        p.positionZ.value = pos.z;
      } else if (p.setPosition) {
        p.setPosition(pos.x, pos.y ?? 1.0, pos.z);
      }
      node.connect(p);
      p.connect(this.master);
      return p;
    }
    node.connect(this.master);
    return node;
  }

  _startAmbientHum() {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 100;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0.016;
    osc.connect(filter);
    filter.connect(this.humGain);
    this.humGain.connect(this.master);
    osc.start();
  }

  /** Filtered-noise footstep scaled by intensity (0..1). */
  playFootstep(intensity = 0.4, pos = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260 + intensity * 240 + Math.random() * 80;
    filter.Q.value = 1.8;
    const g = this.ctx.createGain();
    const vol = 0.04 + intensity * 0.17;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(filter);
    filter.connect(g);
    this._connectPositional(g, pos);
    src.start(t);
    src.stop(t + 0.11);
  }

  /** Metallic steel bucket CLANG! */
  playBucketClang(pos) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [340, 563, 812, 1190].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(f * (0.96 + Math.random() * 0.08), t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.9);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22 / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.75 + idx * 0.15);
      osc.connect(g);
      this._connectPositional(g, pos);
      osc.start(t);
      osc.stop(t + 1.1);
    });
  }

  /** Wet water-cooler puddle SQUELCH! */
  playSquelch(pos) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 6.5;
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(1450, t + 0.08);
    filter.frequency.exponentialRampToValueAtTime(280, t + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(filter);
    filter.connect(g);
    this._connectPositional(g, pos);
    src.start(t);
    src.stop(t + 0.3);
  }

  /** Creaky wooden door hinge. */
  playDoorCreak(loud = true, pos = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const dur = loud ? 0.55 : 0.32;
    osc.frequency.setValueAtTime(loud ? 260 : 190, t);
    osc.frequency.linearRampToValueAtTime(loud ? 430 : 215, t + dur * 0.45);
    osc.frequency.linearRampToValueAtTime(loud ? 210 : 175, t + dur);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = loud ? 780 : 480;
    filter.Q.value = 8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(loud ? 0.16 : 0.035, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filter);
    filter.connect(g);
    this._connectPositional(g, pos);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Thrown object thud (or comedic BONK + dizzy whistle on warden hit). */
  playSlipperImpact(isWardenHit, pos) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isWardenHit ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isWardenHit ? 520 : 180, t);
    osc.frequency.exponentialRampToValueAtTime(isWardenHit ? 140 : 65, t + (isWardenHit ? 0.22 : 0.12));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isWardenHit ? 0.42 : 0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isWardenHit ? 0.26 : 0.14));
    osc.connect(g);
    this._connectPositional(g, pos);
    osc.start(t);
    osc.stop(t + 0.28);

    if (isWardenHit) {
      const w = this.ctx.createOscillator();
      w.type = 'sine';
      w.frequency.setValueAtTime(920, t + 0.12);
      w.frequency.linearRampToValueAtTime(520, t + 0.5);
      w.frequency.linearRampToValueAtTime(840, t + 0.85);
      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.11, t + 0.12);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      w.connect(wg);
      this._connectPositional(wg, pos);
      w.start(t + 0.12);
      w.stop(t + 0.95);
    }
  }

  playThud(pos) {
    this.playSlipperImpact(false, pos);
  }

  playClick() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.03);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  playPickup() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [523, 659, 784].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + i * 0.055);
      g.gain.linearRampToValueAtTime(0.13, t + i * 0.055 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.18);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.2);
    });
  }

  playAlertSting() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [392, 587].forEach((f) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  updateHeartbeat(dt, danger) {
    if (!this.ctx || this.muted || danger < 0.12) {
      this._heartTimer = 0.2;
      return;
    }
    this._heartTimer -= dt;
    if (this._heartTimer > 0) return;
    this._heartTimer = Math.max(0.36, 1.05 - danger * 0.68);

    const beat = (delay, vol) => {
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(62, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.11);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol * danger, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.16);
    };
    beat(0, 0.34);
    beat(0.17, 0.22);
  }

  playWinRelief() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.85);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.14, t + 0.12);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(filter);
    filter.connect(sg);
    sg.connect(this.master);
    src.start(t);
    src.stop(t + 0.95);

    [261.6, 329.6, 392.0, 493.9].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + 0.25 + idx * 0.1);
      g.gain.linearRampToValueAtTime(0.12, t + 0.28 + idx * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t + 0.25 + idx * 0.1);
      osc.stop(t + 1.5);
    });
  }
}
