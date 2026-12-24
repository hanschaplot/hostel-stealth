/**
 * Throwable gadgets:
 *  - Stray Slipper: hold/drag to aim (dotted arc preview), release to throw,
 *    decoy thud, stuns warden for 2s + 360° spin on hit, pick up again!
 *  - Maggi Packet: inventory item for silencing students/dogs (Levels 3-4);
 *    still selectable/tossable in prototype.
 */

import * as THREE from 'three';
import { NOISE_LEVELS, WORLD } from '../engine/config.js';

const ARC_DOTS = 14;
const THROW_SPEED = 11.2;
const THROW_UP_BOOST = 3.2;

export class GadgetManager {
  constructor(scene, physics, audio, noise, assets) {
    this.scene = scene;
    this.physics = physics;
    this.audio = audio;
    this.noise = noise;
    this.assets = assets;

    this.activeGadget = 'slipper'; // 'slipper' | 'maggi'
    this.slipperCount = 1;
    this.maggiCount = 1;
    this.thrownItems = []; // active/landed projectiles

    this._velScratch = new THREE.Vector3();
    this._posScratch = new THREE.Vector3();
    this._hitScratch = new THREE.Vector3();
    this._dirScratch = new THREE.Vector3();

    this._buildArcPreview();
  }

  _buildArcPreview() {
    this.arcDots = [];
    const geo = new THREE.SphereGeometry(0.055, 8, 6);
    this.arcMat = new THREE.MeshBasicMaterial({
      color: 0xffe484,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < ARC_DOTS; i += 1) {
      const m = new THREE.Mesh(geo, this.arcMat);
      m.visible = false;
      this.scene.add(m);
      this.arcDots.push(m);
    }
  }

  reset(slippers = 1, maggi = 1) {
    for (const it of this.thrownItems) {
      this.scene.remove(it.mesh);
      if (it.ring) this.scene.remove(it.ring);
    }
    this.thrownItems.length = 0;
    this.slipperCount = slippers;
    this.maggiCount = maggi;
    this.activeGadget = 'slipper';
    this.hideArc();
  }

  toggleGadget() {
    this.activeGadget = this.activeGadget === 'slipper' ? 'maggi' : 'slipper';
    this.audio.playClick();
    return this.activeGadget;
  }

  hideArc() {
    for (let i = 0; i < this.arcDots.length; i += 1) {
      this.arcDots[i].visible = false;
    }
  }

  _computeThrowVelocity(player, out) {
    player.getForward(this._dirScratch);
    out.copy(this._dirScratch).multiplyScalar(THROW_SPEED);
    out.y += THROW_UP_BOOST;
    return out;
  }

  /** Show dotted parabolic preview arc while holding Throw. */
  updateAimArc(player, isAiming) {
    const canThrow =
      (this.activeGadget === 'slipper' && this.slipperCount > 0) ||
      (this.activeGadget === 'maggi' && this.maggiCount > 0);
    if (!isAiming || player.isHidden || !canThrow) {
      this.hideArc();
      return;
    }

    this._computeThrowVelocity(player, this._velScratch);
    const sx = player.position.x + this._dirScratch.x * 0.45;
    const sy = player.position.y - 0.14;
    const sz = player.position.z + this._dirScratch.z * 0.45;
    this.arcMat.color.setHex(this.activeGadget === 'slipper' ? 0x7fd4ff : 0xffd53b);

    for (let i = 0; i < ARC_DOTS; i += 1) {
      const t = (i + 1) * 0.085;
      const px = sx + this._velScratch.x * t;
      const py = sy + this._velScratch.y * t + 0.5 * WORLD.GRAVITY * t * t;
      const pz = sz + this._velScratch.z * t;
      const dot = this.arcDots[i];
      if (py <= 0.05) {
        dot.visible = false;
      } else {
        dot.position.set(px, py, pz);
        dot.scale.setScalar(1 - i * 0.045);
        dot.visible = true;
      }
    }
  }

  /** Launch currently equipped gadget along aim arc. */
  throwActive(player) {
    if (player.isHidden) return false;
    const isSlipper = this.activeGadget === 'slipper';
    if (isSlipper && this.slipperCount <= 0) return false;
    if (!isSlipper && this.maggiCount <= 0) return false;

    if (isSlipper) this.slipperCount -= 1;
    else this.maggiCount -= 1;

    this._computeThrowVelocity(player, this._velScratch);
    const mesh = isSlipper ? this.assets.cloneModel('slipper') : this._createMaggiMesh();
    mesh.position.set(
      player.position.x + this._dirScratch.x * 0.5,
      player.position.y - 0.12,
      player.position.z + this._dirScratch.z * 0.5,
    );
    this.scene.add(mesh);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 18).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: isSlipper ? 0x7fd4ff : 0xffd53b,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    );
    ring.visible = false;
    this.scene.add(ring);

    this.thrownItems.push({
      type: this.activeGadget,
      mesh,
      ring,
      vel: this._velScratch.clone(),
      landed: false,
      impactedOnce: false,
    });
    this.audio.playFootstep(0.25);
    this.hideArc();
    return true;
  }

  _createMaggiMesh() {
    const g = new THREE.Group();
    g.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.22, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xf7c600, roughness: 0.45 }),
      ),
    );
    return g;
  }

  pickupNearest(player) {
    for (let i = this.thrownItems.length - 1; i >= 0; i -= 1) {
      const it = this.thrownItems[i];
      if (!it.landed) continue;
      const d = Math.hypot(player.position.x - it.mesh.position.x, player.position.z - it.mesh.position.z);
      if (d < 1.85) {
        this.scene.remove(it.mesh);
        this.scene.remove(it.ring);
        this.thrownItems.splice(i, 1);
        if (it.type === 'slipper') this.slipperCount += 1;
        else this.maggiCount += 1;
        this.audio.playPickup();
        return it.type;
      }
    }
    return null;
  }

  findNearbyPickup(player) {
    for (let i = 0; i < this.thrownItems.length; i += 1) {
      const it = this.thrownItems[i];
      if (!it.landed) continue;
      const d = Math.hypot(player.position.x - it.mesh.position.x, player.position.z - it.mesh.position.z);
      if (d < 1.85) return it;
    }
    return null;
  }

  update(dt, warden, time, onPopup) {
    for (let i = 0; i < this.thrownItems.length; i += 1) {
      const it = this.thrownItems[i];
      if (it.landed) {
        it.ring.visible = true;
        it.ring.position.set(it.mesh.position.x, 0.03, it.mesh.position.z);
        const s = 0.85 + Math.sin(time * 4) * 0.18;
        it.ring.scale.setScalar(s);
        continue;
      }

      // Gravity integration
      it.vel.y += WORLD.GRAVITY * dt;
      const speed = it.vel.length();
      if (speed > 0.01) {
        this._dirScratch.copy(it.vel).divideScalar(speed);
        const hitDist = this.physics.raycastDistance(
          it.mesh.position.x,
          it.mesh.position.y,
          it.mesh.position.z,
          this._dirScratch.x,
          this._dirScratch.y,
          this._dirScratch.z,
          speed * dt + 0.14,
        );
        if (hitDist < speed * dt + 0.12 && it.mesh.position.y > 0.14) {
          // Bounce off wall
          it.vel.x *= -0.4;
          it.vel.z *= -0.4;
          if (!it.impactedOnce) {
            it.impactedOnce = true;
            this.audio.playSlipperImpact(false, it.mesh.position);
            this.noise.emit(
              it.mesh.position.x,
              it.mesh.position.z,
              it.type === 'slipper' ? NOISE_LEVELS.SLIPPER_THUD : NOISE_LEVELS.MAGGI_RUSTLE,
              'slipper',
            );
          }
        }
      }

      it.mesh.position.addScaledVector(it.vel, dt);
      it.mesh.rotation.x += dt * 11;
      it.mesh.rotation.y += dt * 7;

      // Check direct hit on any active warden!
      const wardenList = Array.isArray(warden) ? warden : warden ? [warden] : [];
      for (let wi = 0; wi < wardenList.length; wi += 1) {
        const w = wardenList[wi];
        if (!w || w.state === 'stunned') continue;
        w.getHitPosition(this._hitScratch);
        const dWarden = it.mesh.position.distanceTo(this._hitScratch);
        if (dWarden < 0.78) {
          if (it.type === 'slipper') {
            w.stun(this._hitScratch);
            this.noise.emit(this._hitScratch.x, this._hitScratch.z, NOISE_LEVELS.SLIPPER_BONK, 'bonk', 0xffe44d);
            if (onPopup) onPopup('BONK! 360° STUN!', '#ffe44d');
          } else if (onPopup) {
            onPopup('BOOP!', '#ffd53b');
          }
          it.vel.x *= -0.35;
          it.vel.z *= -0.35;
          it.vel.y = 2.0;
          it.impactedOnce = true;
          break;
        }
      }

      // Floor hit
      if (it.mesh.position.y <= 0.05) {
        it.mesh.position.y = 0.05;
        if (!it.impactedOnce) {
          it.impactedOnce = true;
          this.audio.playSlipperImpact(false, it.mesh.position);
          this.noise.emit(
            it.mesh.position.x,
            it.mesh.position.z,
            it.type === 'slipper' ? NOISE_LEVELS.SLIPPER_THUD : NOISE_LEVELS.MAGGI_RUSTLE,
            'slipper',
          );
          if (onPopup) onPopup(it.type === 'slipper' ? 'THWACK!' : 'CRINKLE!', '#7fd4ff');
        }
        it.vel.set(0, 0, 0);
        it.mesh.rotation.set(0, it.mesh.rotation.y, 0);
        it.landed = true;
      }
    }
  }
}
