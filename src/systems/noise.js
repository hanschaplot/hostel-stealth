/**
 * Noise propagation bus + wall occlusion + pooled 3D floor ripples.
 * - Events carry { position: { x, y, z }, loudness, type }.
 * - Sources: player movement tier ('step'), creaky door ('door'),
 *   bucket knock ('bucket'), puddle splash ('puddle'), thrown landing ('slipper'/'bonk').
 * - Walls or closed doors between source and listener halve effective hearing radius.
 * - Visible expanding floor ripples render ONLY on Fresher difficulty.
 */

import * as THREE from 'three';

const POOL_SIZE = 10;

export class NoiseSystem {
  constructor(scene, physics = null) {
    this.scene = scene;
    this.physics = physics;
    this.listeners = [];
    this.showRipples = false; // Enabled exclusively on Fresher difficulty
    this.lastNoiseDisplay = 0; // 0..1 continuous decay for subtle 3-level meter
    this.alertCount = 0;

    // Pooled floor rings (zero per-frame allocations)
    this.pool = [];
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf4c95d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.04;
      scene.add(mesh);
      this.pool.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.75,
        maxRadius: 4,
      });
    }
    this._cursor = 0;
  }

  setPhysics(physics) {
    this.physics = physics;
  }

  onNoise(fn) {
    this.listeners.push(fn);
  }

  clearListeners() {
    this.listeners.length = 0;
  }

  setShowRipples(show) {
    this.showRipples = !!show;
    if (!this.showRipples) {
      for (const r of this.pool) {
        r.active = false;
        r.mesh.visible = false;
      }
    }
  }

  resetStats() {
    this.alertCount = 0;
    this.lastNoiseDisplay = 0;
  }

  /**
   * Computes effective hearing radius from source to listener.
   * Walls or closed doors between source and listener halve the radius.
   */
  getEffectiveRadius(event, listenerPos) {
    const base = event.loudness;
    if (!this.physics || !listenerPos) return base;
    const clear = this.physics.hasLineOfSight(
      event.position.x,
      event.position.y ?? 1.0,
      event.position.z,
      listenerPos.x,
      listenerPos.y ?? 1.4,
      listenerPos.z,
    );
    return clear ? base : base * 0.5;
  }

  /** Emit a structured noise event { position, loudness, type }. */
  emitEvent(event, color = null) {
    const { position, loudness, type = 'step' } = event;
    const normalized = Math.min(1, loudness / 14);
    if (normalized > this.lastNoiseDisplay) this.lastNoiseDisplay = normalized;

    for (let i = 0; i < this.listeners.length; i += 1) {
      this.listeners[i](event, this);
    }

    if (this.showRipples && loudness >= 2.2) {
      const r = this.pool[this._cursor];
      this._cursor = (this._cursor + 1) % POOL_SIZE;
      r.active = true;
      r.age = 0;
      r.duration = type === 'bucket' || type === 'bonk' ? 1.05 : 0.68;
      r.maxRadius = Math.min(loudness * 0.52, 7.5);
      r.mesh.position.set(position.x, 0.045, position.z);
      r.mesh.scale.setScalar(0.2);
      r.mat.color.setHex(
        color ?? (loudness >= 11 ? 0xff4f42 : loudness >= 6 ? 0xffa63d : 0x7fd4ff),
      );
      r.mat.opacity = 0.62;
      r.mesh.visible = true;
    }
  }

  /** Convenience wrapper for emitters passing flat world coordinates. */
  emit(x, z, loudness, type = 'step', color = null) {
    this.emitEvent({ position: { x, y: 0.9, z }, loudness, type }, color);
  }

  /** Returns discrete 0..3 noise meter level for the subtle 3-bar HUD indicator. */
  getMeterLevel() {
    if (this.lastNoiseDisplay > 0.66) return 3;
    if (this.lastNoiseDisplay > 0.34) return 2;
    if (this.lastNoiseDisplay > 0.08) return 1;
    return 0;
  }

  update(dt) {
    this.lastNoiseDisplay = Math.max(0, this.lastNoiseDisplay - dt * 1.35);
    for (let i = 0; i < this.pool.length; i += 1) {
      const r = this.pool[i];
      if (!r.active) continue;
      r.age += dt;
      const t = r.age / r.duration;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 2);
      r.mesh.scale.setScalar(0.25 + ease * r.maxRadius);
      r.mat.opacity = (1 - t) * 0.58;
    }
  }
}
