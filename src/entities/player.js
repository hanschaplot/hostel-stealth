/**
 * First-person player entity.
 * - Camera at 1.6m standing, 1.0m crouching with subtle crouch lean.
 * - Rapier kinematic capsule controller that slides cleanly along walls.
 * - Movement tiers from drag magnitude: <0.35 tiptoe, 0.35-0.8 walk, >0.8 sprint.
 * - Exposes player.noiseLevel ('silent' | 'low' | 'medium' | 'high').
 * - Speed-scaled head bob, torch SpotLight + sway, puddle slip, hiding state,
 *   and held pizza box + active gadget viewmodels.
 */

import * as THREE from 'three';
import { WORLD, PLAYER_SPEED, NOISE_LEVELS } from '../engine/config.js';
import { MOVE_THRESHOLDS } from '../engine/input.js';

export class Player {
  constructor(camera, physics, audio, noise, assets, quality) {
    this.camera = camera;
    this.physics = physics;
    this.audio = audio;
    this.noise = noise;
    this.assets = assets;
    this.quality = quality;

    this.yaw = 0;
    this.pitch = 0;
    this.position = new THREE.Vector3(0, WORLD.PLAYER_HEIGHT_STAND, 0);
    this.eyeHeight = WORLD.PLAYER_HEIGHT_STAND;
    this.isCrouching = false;
    this._crouchBlend = 0; // 0 stand -> 1 crouch (for subtle lean)
    this.isHidden = false;
    this.hiddenSpot = null;
    this.torchOn = true;

    // Public stealth telemetry
    this.moveTier = 'idle';   // 'idle' | 'tiptoe' | 'walk' | 'sprint'
    this.noiseLevel = 'silent'; // 'silent' | 'low' | 'medium' | 'high'
    this.currentSpeed = 0;

    // Puddle slip state
    this.slipTimer = 0;
    this.slipVel = new THREE.Vector2();
    this.screenShake = 0;

    // Head bob & torch sway
    this._bobPhase = 0;
    this._bobBlend = 0;
    this._stepAccum = 0;
    this._torchSwayX = 0;
    this._torchSwayY = 0;
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();

    this._buildTorch();
    this._buildViewmodels();
  }

  _buildTorch() {
    this.torchRig = new THREE.Group();
    this.camera.add(this.torchRig);

    // Realistic flashlight cone with soft penumbra, physical falloff, and shadows on Medium+
    this.torch = new THREE.SpotLight(0xfff0cc, 34, 22, 0.48, 0.58, 1.8);
    this.torch.position.set(0.18, -0.14, -0.12);
    this.torch.target.position.set(0.02, -0.1, -6.5);
    this.torch.castShadow = this.quality.playerTorchShadow;
    this.torch.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
    this.torch.shadow.bias = -0.0008;
    this.torch.shadow.normalBias = 0.02;
    this.torch.shadow.camera.near = 0.25;
    this.torch.shadow.camera.far = 22;
    this.torchRig.add(this.torch, this.torch.target);

    this.handFill = new THREE.PointLight(0xffdfb0, 0.65, 2.5, 2);
    this.handFill.position.set(0, -0.25, -0.45);
    this.torchRig.add(this.handFill);
  }

  /** Live tuning hook for the F2 lil-gui Torch panel. */
  setTorchParams({ angle, intensity, distance, penumbra }) {
    if (angle !== undefined) this.torch.angle = angle;
    if (intensity !== undefined) this.torch.intensity = intensity;
    if (distance !== undefined) {
      this.torch.distance = distance;
      this.torch.shadow.camera.far = Math.max(4, distance);
      this.torch.shadow.camera.updateProjectionMatrix();
    }
    if (penumbra !== undefined) this.torch.penumbra = penumbra;
  }

  _buildViewmodels() {
    this.pizzaVM = this.assets.cloneModel('pizza_box');
    this.pizzaVM.scale.multiplyScalar(0.72);
    this.pizzaVM.position.set(-0.28, -0.34, -0.48);
    this.pizzaVM.rotation.set(0.18, 0.35, -0.08);
    this.pizzaVM.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.torchRig.add(this.pizzaVM);

    this.slipperVM = this.assets.cloneModel('slipper');
    this.slipperVM.scale.multiplyScalar(0.78);
    this.slipperVM.position.set(0.28, -0.28, -0.42);
    this.slipperVM.rotation.set(0.45, Math.PI - 0.25, 0.15);
    this.slipperVM.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.torchRig.add(this.slipperVM);

    this.maggiVM = new THREE.Group();
    const pkt = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.18, 0.045),
      new THREE.MeshStandardMaterial({ color: 0xf7c600, roughness: 0.45 }),
    );
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.142, 0.06, 0.048),
      new THREE.MeshStandardMaterial({ color: 0xd9261c, roughness: 0.5 }),
    );
    stripe.position.y = 0.03;
    this.maggiVM.add(pkt, stripe);
    this.maggiVM.position.set(0.28, -0.28, -0.42);
    this.maggiVM.rotation.set(0.2, -0.4, -0.1);
    this.maggiVM.visible = false;
    this.torchRig.add(this.maggiVM);
  }

  applyQuality(quality) {
    this.quality = quality;
    this.torch.castShadow = quality.playerTorchShadow;
  }

  reset(x, z, yaw = 0) {
    this.yaw = yaw;
    this.pitch = 0;
    this.isCrouching = false;
    this._crouchBlend = 0;
    this.isHidden = false;
    this.hiddenSpot = null;
    this.slipTimer = 0;
    this.screenShake = 0;
    this.moveTier = 'idle';
    this.noiseLevel = 'silent';
    this.currentSpeed = 0;
    this.eyeHeight = WORLD.PLAYER_HEIGHT_STAND;
    this.torchOn = true;
    this.torch.visible = true;
    this.handFill.visible = true;
    this.physics.createPlayer(x, z);
    this.position.set(x, this.eyeHeight, z);
    this.syncCamera(0);
  }

  toggleTorch() {
    this.torchOn = !this.torchOn;
    this.torch.visible = this.torchOn;
    this.handFill.visible = this.torchOn;
    this.audio.playClick();
  }

  toggleCrouch() {
    if (this.isHidden) return;
    this.isCrouching = !this.isCrouching;
  }

  enterHide(spot) {
    this.isHidden = true;
    this.hiddenSpot = spot;
    this.torchOn = false;
    this.torch.visible = false;
    this.handFill.visible = false;
    this.yaw = spot.exitYaw ?? this.yaw;
    this.pitch = spot.type === 'bed' ? 0.06 : 0;
    this.slipTimer = 0;
    this.noiseLevel = 'silent';
  }

  exitHide() {
    if (!this.isHidden) return;
    this.isHidden = false;
    this.hiddenSpot = null;
    this.torchOn = true;
    this.torch.visible = true;
    this.handFill.visible = true;
    const t = this.physics.playerBody.translation();
    this.position.set(t.x, this.eyeHeight, t.z);
  }

  triggerSlip(dirX, dirZ) {
    if (this.slipTimer > 0.1 || this.isHidden) return;
    const len = Math.hypot(dirX, dirZ) || 1;
    this.slipVel.set((dirX / len) * PLAYER_SPEED.SLIP_BOOST, (dirZ / len) * PLAYER_SPEED.SLIP_BOOST);
    this.slipTimer = 0.62;
    this.screenShake = Math.max(this.screenShake, 0.45);
    this.noiseLevel = 'high';
    this.audio.playSquelch({ x: this.position.x, y: 0.2, z: this.position.z });
    this.noise.emit(this.position.x, this.position.z, NOISE_LEVELS.PUDDLE_SQUELCH, 'puddle', 0x5bd4ff);
  }

  addShake(amount) {
    this.screenShake = Math.min(1.0, this.screenShake + amount);
  }

  setViewmodel(gadgetType, slipperCount, maggiCount, isAiming) {
    this.slipperVM.visible = !this.isHidden && gadgetType === 'slipper' && slipperCount > 0;
    this.maggiVM.visible = !this.isHidden && gadgetType === 'maggi' && maggiCount > 0;
    this.pizzaVM.visible = !this.isHidden;
    const pullZ = isAiming ? -0.32 : -0.42;
    const pullY = isAiming ? -0.21 : -0.28;
    this.slipperVM.position.set(0.28, pullY, pullZ);
    this.maggiVM.position.set(0.28, pullY, pullZ);
  }

  update(dt, input, time) {
    const look = input.consumeLook();
    if (!this.isHidden) {
      this.yaw -= look.dx;
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.dy, -1.3, 1.3);
    } else {
      this.yaw -= look.dx * 0.35;
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.dy * 0.25, -0.3, 0.35);
    }

    const kSway = 1 - Math.exp(-10 * dt);
    this._torchSwayX = THREE.MathUtils.lerp(this._torchSwayX, THREE.MathUtils.clamp(-look.dx * 1.4, -0.07, 0.07), kSway);
    this._torchSwayY = THREE.MathUtils.lerp(this._torchSwayY, THREE.MathUtils.clamp(-look.dy * 1.4, -0.06, 0.06), kSway);

    // Desktop Ctrl acts as hold-to-crouch/tiptoe in addition to toggle
    const effectiveCrouch = this.isCrouching || (input.isCtrlHeld?.() ?? false);
    const kCrouch = 1 - Math.exp(-11 * dt);
    this._crouchBlend = THREE.MathUtils.lerp(this._crouchBlend, effectiveCrouch ? 1 : 0, kCrouch);

    let speed = 0;
    let vx = 0;
    let vz = 0;

    if (this.isHidden && this.hiddenSpot) {
      const targetEye = this.hiddenSpot.type === 'bed' ? 0.5 : 1.32;
      this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, 1 - Math.exp(-8 * dt));
      this.position.set(this.hiddenSpot.hidePos.x, this.eyeHeight, this.hiddenSpot.hidePos.z);
      this.moveTier = 'idle';
      this.noiseLevel = 'silent';
      this.currentSpeed = 0;
    } else {
      const targetEye = effectiveCrouch ? WORLD.PLAYER_HEIGHT_CROUCH : WORLD.PLAYER_HEIGHT_STAND;
      this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, kCrouch);

      if (this.slipTimer > 0) {
        this.slipTimer = Math.max(0, this.slipTimer - dt);
        const drag = 0.35 + (this.slipTimer / 0.62) * 0.65;
        vx = this.slipVel.x * drag;
        vz = this.slipVel.y * drag;
        speed = Math.hypot(vx, vz);
        this.moveTier = 'sprint';
        this.noiseLevel = 'high';
      } else {
        const mv = input.getMoveVector();
        const mag = Math.min(1, Math.hypot(mv.x, mv.y));
        if (mag > MOVE_THRESHOLDS.DEADZONE) {
          let baseSpeed;
          if (mag < MOVE_THRESHOLDS.TIPTOE_MAX) {
            baseSpeed = PLAYER_SPEED.TIPTOE;
            this.moveTier = 'tiptoe';
            this.noiseLevel = effectiveCrouch ? 'silent' : 'low';
          } else if (mag <= MOVE_THRESHOLDS.WALK_MAX) {
            baseSpeed = PLAYER_SPEED.WALK;
            this.moveTier = 'walk';
            this.noiseLevel = effectiveCrouch ? 'low' : 'medium';
          } else {
            baseSpeed = PLAYER_SPEED.SPRINT;
            this.moveTier = 'sprint';
            this.noiseLevel = effectiveCrouch ? 'medium' : 'high';
          }
          if (effectiveCrouch) baseSpeed *= PLAYER_SPEED.CROUCH_MULT;

          this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
          vx = (this._right.x * (mv.x / mag) - this._fwd.x * (mv.y / mag)) * baseSpeed;
          vz = (this._right.z * (mv.x / mag) - this._fwd.z * (mv.y / mag)) * baseSpeed;
          speed = baseSpeed;
        } else {
          this.moveTier = 'idle';
          this.noiseLevel = 'silent';
        }
      }

      const next = this.physics.movePlayer(vx, vz, dt);
      this.position.set(next.x, this.eyeHeight, next.z);
      this.currentSpeed = speed;

      // Speed-scaled head bob & footstep cadence
      const moving = speed > 0.2 && this.slipTimer <= 0;
      this._bobBlend = THREE.MathUtils.lerp(this._bobBlend, moving ? 1 : 0, 1 - Math.exp(-10 * dt));
      if (moving) {
        this._bobPhase += dt * (2.6 + speed * 2.1);
        const stride = this.moveTier === 'sprint' ? 1.55 : this.moveTier === 'walk' ? 1.25 : 0.98;
        this._stepAccum += speed * dt;
        if (this._stepAccum >= stride) {
          this._stepAccum = 0;
          let radius = NOISE_LEVELS.WALK;
          let audioInt = 0.45;
          if (this.moveTier === 'tiptoe') { radius = NOISE_LEVELS.TIPTOE; audioInt = 0.14; }
          else if (this.moveTier === 'sprint') { radius = NOISE_LEVELS.SPRINT; audioInt = 0.92; }
          if (effectiveCrouch) { radius *= NOISE_LEVELS.CROUCH_MULT; audioInt *= 0.55; }
          this.audio.playFootstep(audioInt);
          this.noise.emit(this.position.x, this.position.z, radius, 'step');
        }
      }
    }

    this.screenShake = Math.max(0, this.screenShake - dt * 2.2);
    this.syncCamera(time);
    this.audio.updateListener(this.position.x, this.position.y, this.position.z, this.yaw);
  }

  syncCamera(time) {
    const speedFactor = THREE.MathUtils.clamp(this.currentSpeed / PLAYER_SPEED.SPRINT, 0, 1);
    const bobAmp = (0.015 + speedFactor * 0.055) * this._bobBlend;
    const bobY = Math.sin(this._bobPhase) * bobAmp + Math.sin(time * 1.4) * 0.005;
    const bobX = Math.cos(this._bobPhase * 0.5) * bobAmp * 0.55;

    const shakeX = (Math.random() - 0.5) * 0.08 * this.screenShake;
    const shakeY = (Math.random() - 0.5) * 0.08 * this.screenShake;
    const slipTilt = this.slipTimer > 0 ? Math.sin(this.slipTimer * 18) * 0.18 : 0;

    // Subtle crouch lean (gentle forward tilt + slight roll)
    const crouchPitchLean = this._crouchBlend * -0.055;
    const crouchRollLean = this._crouchBlend * 0.028 * (this.currentSpeed > 0.2 ? Math.sin(this._bobPhase * 0.5) : 1);

    this.camera.position.set(
      this.position.x + bobX + shakeX,
      this.position.y + bobY + shakeY,
      this.position.z,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch + crouchPitchLean + (this.slipTimer > 0 ? -0.14 : 0);
    this.camera.rotation.z = slipTilt + crouchRollLean;

    this.torchRig.position.set(
      this._torchSwayX + bobX * 0.65,
      this._torchSwayY + bobY * 0.55,
      0,
    );
    this.torchRig.rotation.set(bobY * 0.45, this._torchSwayX * 0.9, -bobX * 0.5);
  }

  getForward(out = new THREE.Vector3()) {
    return this.camera.getWorldDirection(out);
  }
}
