/**
 * Warden AI entity with FSM:
 *   patrol -> suspicious -> alerted -> chase -> search -> patrol
 *   (+ stunned 2s 360° spin gag on slipper hit)
 * Uses a clean modelSlot placeholder humanoid (capsule body, head, torch) so
 * a rigged model can be dropped in later, plus A* pathfinding over the level's
 * navGraph, SpotLight + fake light-shaft cone, raycast vision, hearing, and
 * an optional 3D debug overlay (vision cone + A* path + state/suspicion readout).
 */

import * as THREE from 'three';
import { WARDEN_BASE, WARDEN_LINES } from '../engine/config.js';
import { NavGraph } from '../systems/pathfinding.js';

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class Warden {
  constructor(scene, physics, audio, quality, difficulty, callbacks = {}) {
    this.scene = scene;
    this.physics = physics;
    this.audio = audio;
    this.quality = quality;
    this.difficulty = difficulty;
    this.callbacks = callbacks;

    this.nav = new NavGraph();
    this.state = 'patrol';
    this.position = new THREE.Vector3();
    this.yaw = 0;
    this.suspicion = 0; // 0..1
    this.stateTimer = 0;
    this.stunTimer = 0;
    this.stunStartYaw = 0;
    this.timesSpotted = 0;
    this.walkPhase = 0;
    this.alertTarget = new THREE.Vector3();
    this.waypoints = [];
    this.wpIndex = 0;
    this.path = [];
    this.pathIndex = 0;
    this._waitTimer = 0;
    this._stepTimer = 0;
    this._repathTimer = 0;
    this._lastLineTime = -10;
    this.debugEnabled = false;

    this._toPlayer = new THREE.Vector3();
    this._fwd = new THREE.Vector3();

    this._buildHumanoid();
    this._buildDebugVisuals();
    scene.add(this.root);
    scene.add(this.debugGroup);
  }

  /** Placeholder humanoid inside modelSlot so a rigged GLB can replace it easily. */
  _buildHumanoid() {
    this.root = new THREE.Group();
    this.modelSlot = new THREE.Group();
    this.root.add(this.modelSlot);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x5c583b, roughness: 0.85 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xb98560, roughness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.65 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.8, roughness: 0.35 });

    // Capsule torso + legs silhouette
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.82, 6, 12), bodyMat);
    body.position.y = 0.88;
    body.castShadow = true;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.08, 12), darkMat);
    belt.position.y = 0.86;
    this.modelSlot.add(body, belt);

    // Head + spectacles + mustache + warden cap
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.62;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), headMat);
    head.castShadow = true;
    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.06), darkMat);
    stache.position.set(0, -0.045, 0.16);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.11, 10), darkMat);
    cap.position.y = 0.14;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.17), darkMat);
    visor.position.set(0, 0.095, 0.15);
    headGroup.add(head, stache, cap, visor);
    this.modelSlot.add(headGroup);

    // Dizzy stars (shown when stunned by slipper)
    this.starsGroup = new THREE.Group();
    this.starsGroup.position.y = 2.06;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffe14d });
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), starMat);
      s.position.set(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26);
      this.starsGroup.add(s);
    }
    this.starsGroup.visible = false;
    this.root.add(this.starsGroup);

    // Torch arm + SpotLight + cheap additive fake light-shaft cone
    this.torchArm = new THREE.Group();
    this.torchArm.position.set(0.28, 1.28, 0.08);
    const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.28, 8), metalMat);
    torchBody.rotation.x = Math.PI / 2;
    torchBody.position.set(0, -0.05, 0.22);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff6c7 }),
    );
    lens.position.set(0, -0.05, 0.365);
    this.torchArm.add(torchBody, lens);

    this.torch = new THREE.SpotLight(0xfff1c4, 38, 16, Math.PI / 5.5, 0.42, 1.2);
    this.torch.position.set(0, -0.05, 0.36);
    this.torch.target.position.set(0, -0.35, 9.5);
    this.torch.castShadow = this.quality.wardenTorchShadow;
    this.torch.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
    this.torch.shadow.bias = -0.0008;
    this.torch.shadow.camera.near = 0.4;
    this.torch.shadow.camera.far = 16;
    this.torchArm.add(this.torch, this.torch.target);

    const coneLen = 8.5;
    const coneGeo = new THREE.ConeGeometry(3.2, coneLen, 16, 1, true);
    coneGeo.translate(0, -coneLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI / 2);
    this.coneMat = new THREE.MeshBasicMaterial({
      color: 0xffefc0,
      transparent: true,
      opacity: 0.085,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.volCone = new THREE.Mesh(coneGeo, this.coneMat);
    this.volCone.position.set(0, -0.05, 0.36);
    this.volCone.visible = this.quality.volumetricCone;
    this.torchArm.add(this.volCone);
    this.root.add(this.torchArm);
  }

  _buildDebugVisuals() {
    this.debugGroup = new THREE.Group();
    this.debugGroup.visible = false;

    // Vision cone wedge on the floor
    this.debugConeGeo = new THREE.BufferGeometry();
    this.debugConeMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.debugConeMesh = new THREE.Mesh(this.debugConeGeo, this.debugConeMat);
    this.debugConeMesh.position.y = 0.06;
    this.debugGroup.add(this.debugConeMesh);

    // Active A* path line
    this.debugPathGeo = new THREE.BufferGeometry();
    this.debugPathLine = new THREE.Line(
      this.debugPathGeo,
      new THREE.LineBasicMaterial({ color: 0x4dff9e }),
    );
    this.debugGroup.add(this.debugPathLine);

    this.debugEl = document.createElement('div');
    this.debugEl.className = 'warden-debug hidden';
    document.body.appendChild(this.debugEl);
  }

  setDebugVisible(visible) {
    this.debugEnabled = !!visible;
    this.debugGroup.visible = this.debugEnabled;
    this.debugEl.classList.toggle('hidden', !this.debugEnabled);
  }

  applyQuality(quality) {
    this.quality = quality;
    this.torch.castShadow = quality.wardenTorchShadow;
    this.volCone.visible = quality.volumetricCone;
  }

  configure(waypoints, difficulty, navGraphData = null) {
    this.difficulty = difficulty;
    this.nav.load(navGraphData);
    this.waypoints = waypoints.map((p) => new THREE.Vector3(p.x, 0, p.z));
    this.wpIndex = 0;
    this.path = [];
    this.pathIndex = 0;
    this.state = 'patrol';
    this.suspicion = 0;
    this.stunTimer = 0;
    this.stateTimer = 0;
    this.timesSpotted = 0;
    this.starsGroup.visible = false;
    if (this.waypoints.length > 0) {
      this.position.copy(this.waypoints[0]);
      if (this.waypoints.length > 1) {
        const dx = this.waypoints[1].x - this.position.x;
        const dz = this.waypoints[1].z - this.position.z;
        this.yaw = Math.atan2(dx, dz);
      }
      this._setPathTo(this.waypoints[1 % this.waypoints.length].x, this.waypoints[1 % this.waypoints.length].z);
    }
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  _setPathTo(tx, tz) {
    this.path = this.nav.findPath(this.position.x, this.position.z, tx, tz);
    this.pathIndex = 0;
  }

  hearNoise(nx, nz, effectiveRadius, source) {
    if (this.state === 'stunned' || this.state === 'chase') return;
    const dist = Math.hypot(nx - this.position.x, nz - this.position.z);
    const radius = effectiveRadius * this.difficulty.wardenHearingMult;
    if (dist > radius) return;

    this.alertTarget.set(nx, 0, nz);
    const closeness = 1 - dist / Math.max(radius, 0.1);
    const boost = source === 'bucket' || source === 'slipper' || source === 'door'
      ? 0.52
      : 0.22 + closeness * 0.28;
    this.suspicion = Math.min(1, this.suspicion + boost);
    this._setPathTo(nx, nz);

    if (source === 'bucket') {
      this.state = 'suspicious';
      this.stateTimer = 5.5;
      this.speak('medium', true);
    } else if (this.state === 'patrol' || this.state === 'search') {
      this.state = 'suspicious';
      this.stateTimer = 4.5;
      this.speak(this.suspicion > 0.5 ? 'medium' : 'low');
    }
  }

  stun(pos) {
    this.state = 'stunned';
    this.stunTimer = WARDEN_BASE.STUN_DURATION;
    this.stunStartYaw = this.yaw;
    this.starsGroup.visible = true;
    this.suspicion = Math.max(0.4, this.suspicion * 0.6);
    this.audio.playSlipperImpact(true, pos || this.position);
    this.speak('stunned', true);
  }

  speak(category, force = false) {
    const now = performance.now() * 0.001;
    if (!force && now - this._lastLineTime < 4.5) return;
    const list = WARDEN_LINES[category];
    if (!list || !list.length) return;
    this._lastLineTime = now;
    this.callbacks.onSpeak?.(pick(list), category);
  }

  getHitPosition(out = new THREE.Vector3()) {
    return out.set(this.position.x, 1.35, this.position.z);
  }

  _checkVision(player, godMode) {
    if (godMode || player.isHidden) return { sees: false, dist: Infinity, inTorch: false };
    const baseRange = WARDEN_BASE.VISION_RANGE * this.difficulty.wardenVisionRangeMult;
    const range = player.torchOn ? baseRange * 1.22 : baseRange * 0.78;
    const halfAngle = WARDEN_BASE.VISION_HALF_ANGLE * this.difficulty.wardenVisionAngleMult;

    this._toPlayer.set(player.position.x - this.position.x, 0, player.position.z - this.position.z);
    const dist = this._toPlayer.length();
    if (dist > range || dist < 0.01) return { sees: false, dist, inTorch: false };

    this._toPlayer.multiplyScalar(1 / dist);
    this._fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const dot = this._fwd.dot(this._toPlayer);
    const effectiveAngle = player.torchOn ? halfAngle * 1.18 : halfAngle * 0.85;
    if (dot < Math.cos(effectiveAngle)) return { sees: false, dist, inTorch: false };

    const clear = this.physics.hasLineOfSight(
      this.position.x,
      1.55,
      this.position.z,
      player.position.x,
      player.eyeHeight * 0.85,
      player.position.z,
    );
    const inTorch = clear && dot > Math.cos(halfAngle * 0.72) && dist < range * 0.85;
    return { sees: clear, dist, inTorch };
  }

  _followPath(speed, dt) {
    if (this.path.length === 0 || this.pathIndex >= this.path.length) return true;
    const target = this.path[this.pathIndex];
    const arrived = this._moveToward(target.x, target.z, speed, dt);
    if (arrived) {
      this.pathIndex += 1;
      return this.pathIndex >= this.path.length;
    }
    return false;
  }

  _moveToward(tx, tz, speed, dt) {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) return true;

    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 6.5);

    const step = Math.min(dist, speed * dt);
    const blocked = this.physics.raycastDistance(
      this.position.x, 1.0, this.position.z, dx / dist, 0, dz / dist, 0.52,
    ) < 0.48;
    if (!blocked) {
      this.position.x += (dx / dist) * step;
      this.position.z += (dz / dist) * step;
    }

    this.walkPhase += dt * speed * 4.2;
    this._stepTimer -= dt * speed;
    if (this._stepTimer <= 0) {
      this._stepTimer = 1.6;
      this.audio.playFootstep(0.32, this.position);
    }
    return dist < 0.42;
  }

  _updateDebugVisuals(distPlayer) {
    if (!this.debugEnabled) return;
    const range = WARDEN_BASE.VISION_RANGE * this.difficulty.wardenVisionRangeMult;
    const halfAngle = WARDEN_BASE.VISION_HALF_ANGLE * this.difficulty.wardenVisionAngleMult;
    const segs = 12;
    const verts = [this.position.x, 0, this.position.z];
    for (let i = 0; i <= segs; i += 1) {
      const a = this.yaw - halfAngle + (i / segs) * halfAngle * 2;
      verts.push(this.position.x + Math.sin(a) * range, 0, this.position.z + Math.cos(a) * range);
    }
    const indices = [];
    for (let i = 1; i <= segs; i += 1) indices.push(0, i, i + 1);
    this.debugConeGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.debugConeGeo.setIndex(indices);
    this.debugConeMat.color.setHex(
      this.state === 'chase' || this.state === 'alerted' ? 0xff4f42 : this.state === 'suspicious' ? 0xffb84d : 0xffe066,
    );

    const pVerts = [this.position.x, 0.14, this.position.z];
    for (let i = this.pathIndex; i < this.path.length; i += 1) {
      pVerts.push(this.path[i].x, 0.14, this.path[i].z);
    }
    this.debugPathGeo.setAttribute('position', new THREE.Float32BufferAttribute(pVerts, 3));
    this.debugEl.innerHTML =
      `WARDEN: <b>${this.state.toUpperCase()}</b><br/>` +
      `Suspicion: ${Math.round(this.suspicion * 100)}%<br/>` +
      `Dist: ${distPlayer.toFixed(1)}m · Path pts: ${Math.max(0, this.path.length - this.pathIndex)}`;
  }

  update(dt, player, _hidingSpots, time, godMode = false) {
    const speedMult = this.difficulty.wardenSpeedMult;
    const pDist = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);

    if (this.state === 'stunned') {
      this.stunTimer -= dt;
      const prog = 1 - Math.max(0, this.stunTimer) / WARDEN_BASE.STUN_DURATION;
      this.yaw = this.stunStartYaw + prog * Math.PI * 2;
      this.starsGroup.rotation.y = time * 6;
      this.root.position.copy(this.position);
      this.root.rotation.y = this.yaw;
      if (this.stunTimer <= 0) {
        this.starsGroup.visible = false;
        this.state = 'search';
        this.stateTimer = WARDEN_BASE.SEARCH_DURATION * 0.7;
      }
      this._updateDebugVisuals(pDist);
      return { caught: false, danger: 0.25 };
    }

    const vis = this._checkVision(player, godMode);
    if (vis.sees) {
      // Suspicion rises faster when close, sprinting, or lit by his torch
      const distBoost = 1 + Math.max(0, 1 - vis.dist / 10) * 1.1;
      const sprintBoost = player.moveTier === 'sprint' ? 1.55 : 1.0;
      const torchBoost = vis.inTorch ? 1.45 : player.torchOn ? 1.2 : 0.8;
      const rate = 0.36 * distBoost * sprintBoost * torchBoost * this.difficulty.suspicionRateMult;
      this.suspicion = Math.min(1, this.suspicion + rate * dt);
      this.alertTarget.set(player.position.x, 0, player.position.z);

      if (this.suspicion > 0.35 && this.state === 'patrol') {
        this.state = 'suspicious';
        this._setPathTo(this.alertTarget.x, this.alertTarget.z);
        this.speak(this.suspicion > 0.65 ? 'medium' : 'low');
      }
      if (this.suspicion >= 0.95 && this.state !== 'chase' && this.state !== 'alerted') {
        this.state = 'alerted';
        this.stateTimer = WARDEN_BASE.ALERT_WAIT;
        this.timesSpotted += 1;
        this.audio.playAlertSting();
        this.speak('alert', true);
        this.callbacks.onSpotted?.();
      }
    } else {
      this.suspicion = Math.max(0, this.suspicion - 0.14 * dt);
    }

    const isHot = this.state === 'chase' || this.state === 'alerted';
    this.coneMat.color.setHex(isHot ? 0xff9b7a : this.state === 'suspicious' || this.state === 'search' ? 0xffe08a : 0xffefc0);
    this.coneMat.opacity = isHot ? 0.14 : this.state === 'suspicious' ? 0.11 : 0.085;
    this.torch.color.setHex(isHot ? 0xffb399 : 0xfff1c4);

    let caught = false;
    if (this.state === 'patrol' && this.waypoints.length > 0) {
      if (this._followPath(WARDEN_BASE.PATROL_SPEED * speedMult, dt)) {
        this._waitTimer += dt;
        if (this._waitTimer > 1.0) {
          this._waitTimer = 0;
          this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
          const nextWp = this.waypoints[this.wpIndex];
          this._setPathTo(nextWp.x, nextWp.z);
        }
      }
    } else if (this.state === 'suspicious') {
      if (this._followPath(WARDEN_BASE.SUSPICIOUS_SPEED * speedMult, dt)) {
        this.state = 'search';
        this.stateTimer = WARDEN_BASE.SEARCH_DURATION;
      }
    } else if (this.state === 'alerted') {
      this.yaw = Math.atan2(this.alertTarget.x - this.position.x, this.alertTarget.z - this.position.z);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'chase';
        this._setPathTo(this.alertTarget.x, this.alertTarget.z);
      }
    } else if (this.state === 'chase') {
      this._repathTimer -= dt;
      if (vis.sees && this._repathTimer <= 0) {
        this._repathTimer = 0.45;
        this._setPathTo(player.position.x, player.position.z);
      }
      const arrived = vis.sees
        ? this._moveToward(player.position.x, player.position.z, WARDEN_BASE.CHASE_SPEED * speedMult, dt)
        : this._followPath(WARDEN_BASE.CHASE_SPEED * speedMult, dt);
      if (!godMode && !player.isHidden && pDist <= WARDEN_BASE.CATCH_DIST) {
        caught = true;
        this.speak('caught', true);
      } else if (!vis.sees && arrived) {
        this.state = 'search';
        this.stateTimer = WARDEN_BASE.SEARCH_DURATION;
      }
    } else if (this.state === 'search') {
      this.stateTimer -= dt;
      if (this.difficulty.wardenChecksHiding && player.isHidden && player.hiddenSpot) {
        const hs = player.hiddenSpot.interactPos;
        const d = Math.hypot(hs.x - this.position.x, hs.z - this.position.z);
        if (d < 5.5) {
          this._moveToward(hs.x, hs.z, WARDEN_BASE.SEARCH_SPEED * speedMult, dt);
          if (d < 1.35) {
            this.speak('checkingHide', true);
            player.exitHide();
            caught = !godMode;
          }
        } else {
          this.yaw += Math.sin(time * 2.2) * dt * 1.4;
        }
      } else {
        this.yaw += Math.sin(time * 2.4) * dt * 1.5;
      }
      if (this.stateTimer <= 0) {
        this.state = 'patrol';
        this.speak('searchEnd');
        if (this.waypoints.length > 0) {
          const wp = this.waypoints[this.wpIndex];
          this._setPathTo(wp.x, wp.z);
        }
      }
    }

    this.torchArm.rotation.x = Math.sin(time * 2.1) * 0.04;
    this.root.position.set(this.position.x, Math.abs(Math.sin(this.walkPhase)) * 0.03, this.position.z);
    this.root.rotation.y = this.yaw;

    this._updateDebugVisuals(pDist);
    const proximityDanger = THREE.MathUtils.clamp(1 - (pDist - 2.5) / 13, 0, 1);
    const danger = Math.max(
      this.state === 'chase' ? 1 : this.state === 'alerted' ? 0.9 : 0,
      proximityDanger * (this.suspicion > 0.2 ? 0.95 : 0.55),
    );
    return { caught, danger };
  }
}
