/**
 * Interactive hostel props factory:
 *  - Creaky hinged doors (hold Interact = quiet, tap = loud fast swing)
 *  - Steel buckets (knock-over tumble + massive CLANG + screen shake)
 *  - Water coolers & reflective puddles (SQUELCH + slide)
 *  - Hiding spots (bed, closet, laundry rack)
 *  - Bonus loot (Friend's Charger, Leftover Birthday Cake, Confiscated Kettle)
 *  - Room 104 goal door with glowing sign
 *  - Flickering fluorescent tube lights (non-shadow PointLights)
 */

import * as THREE from 'three';
import { NOISE_LEVELS, WORLD } from '../engine/config.js';

export function createDoor(scene, physics, assets, opts) {
  const { x, z, yaw = 0, isGoal = false, label = '' } = opts;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;

  const frameMat = assets.getMaterial('painted_wall', { color: 0x3b3532, roughness: 0.8 });
  const wallFillMat = assets.getMaterial('painted_wall', { repeatX: 0.5, repeatY: 1.5, color: 0xbcb6aa, roughness: 0.92 });
  const postGeo = new THREE.BoxGeometry(0.14, 2.38, 0.24);
  const leftPost = new THREE.Mesh(postGeo, frameMat);
  leftPost.position.set(-0.61, 1.19, 0);
  const rightPost = new THREE.Mesh(postGeo, frameMat);
  rightPost.position.set(0.61, 1.19, 0);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.2, 0.26), frameMat);
  lintel.position.set(0, 2.34, 0);
  group.add(leftPost, rightPost, lintel);

  // Fill remaining corridor width around non-goal doors so they seal wall openings cleanly
  if (!isGoal) {
    const sideW = (WORLD.CELL_SIZE - 1.32) * 0.5;
    const sideGeo = new THREE.BoxGeometry(sideW, WORLD.WALL_HEIGHT, 0.28);
    const sideL = new THREE.Mesh(sideGeo, wallFillMat);
    sideL.position.set(-(0.66 + sideW * 0.5), WORLD.WALL_HEIGHT * 0.5, 0);
    sideL.receiveShadow = true;
    const sideR = new THREE.Mesh(sideGeo, wallFillMat);
    sideR.position.set(0.66 + sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0);
    sideR.receiveShadow = true;
    const topH = WORLD.WALL_HEIGHT - 2.42;
    const topFill = new THREE.Mesh(new THREE.BoxGeometry(1.36, topH, 0.28), wallFillMat);
    topFill.position.set(0, 2.42 + topH * 0.5, 0);
    group.add(sideL, sideR, topFill);

    // Static side colliders matching filler walls
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const offset = 0.66 + sideW * 0.5;
    physics.addStaticBox(x - cos * offset, WORLD.WALL_HEIGHT * 0.5, z + sin * offset, sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0.16, { type: 'wall' });
    physics.addStaticBox(x + cos * offset, WORLD.WALL_HEIGHT * 0.5, z - sin * offset, sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0.16, { type: 'wall' });
  }

  const pivot = new THREE.Group();
  pivot.position.set(-0.54, 0, 0);
  const doorMesh = assets.cloneModel('door');
  const doorSize = assets.getModelSize('door');
  // Since normalized models use floor-center pivot, offset half-width from hinge
  doorMesh.position.x = doorSize[0] * 0.5;
  pivot.add(doorMesh);
  group.add(pivot);

  if (isGoal) {
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 96;
    const ctx = signCanvas.getContext('2d');
    ctx.fillStyle = '#0f2c1f';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#53ff9c';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = '#7dffb3';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || 'ROOM 104', 128, 48);
    const tex = new THREE.CanvasTexture(signCanvas);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.85, 0.32),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    sign.position.set(0, 2.66, 0.14);
    group.add(sign);
    const backSign = sign.clone();
    backSign.rotation.y = Math.PI;
    backSign.position.z = -0.14;
    group.add(backSign);

    const glow = new THREE.PointLight(0x4aff94, 4.5, 6.5, 1.8);
    glow.position.set(0, 2.55, 0.5);
    group.add(glow);
  }

  scene.add(group);

  const meta = { type: 'door', isOpen: false };
  const doorBody = physics.addKinematicDoor(x, 1.1, z, 0.54, 1.1, 0.08, yaw, meta);

  return {
    type: 'door',
    group,
    pivot,
    isGoal,
    x,
    z,
    yaw,
    isOpen: false,
    angle: 0,
    targetAngle: 0,
    meta,
    body: doorBody.body,
    toggle(quiet, audio, noise, onPopup) {
      if (this.isGoal) return 'goal';
      this.isOpen = !this.isOpen;
      this.targetAngle = this.isOpen ? Math.PI * 0.48 : 0;
      this.meta.isOpen = this.isOpen;
      audio.playDoorCreak(!quiet, { x: this.x, y: 1.2, z: this.z });
      const radius = quiet ? NOISE_LEVELS.DOOR_QUIET : NOISE_LEVELS.DOOR_FAST;
      noise.emit(this.x, this.z, radius, 'door', quiet ? 0x7fd4ff : 0xffa63d);
      if (!quiet && onPopup) onPopup('CREAK!', '#ffcf5c');
      return this.isOpen ? 'opened' : 'closed';
    },
    update(dt) {
      this.angle = THREE.MathUtils.lerp(this.angle, this.targetAngle, 1 - Math.exp(-7 * dt));
      this.pivot.rotation.y = this.angle;
      const totalYaw = this.yaw + this.angle;
      const cx = this.x - Math.cos(this.yaw) * 0.54 + Math.cos(totalYaw) * 0.54;
      const cz = this.z + Math.sin(this.yaw) * 0.54 - Math.sin(totalYaw) * 0.54;
      physics.setBodyPose(this.body, cx, 1.1, cz, totalYaw);
    },
  };
}

export function createBucket(scene, assets, x, z) {
  const mesh = assets.cloneModel('bucket');
  mesh.position.set(x, 0, z);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  scene.add(mesh);

  return {
    type: 'bucket',
    mesh,
    x,
    z,
    knocked: false,
    rollTimer: 0,
    rollDirX: 1,
    rollDirZ: 0,
    checkKnock(player, audio, noise, onPopup) {
      if (this.knocked || player.isHidden) return;
      const dx = player.position.x - this.x;
      const dz = player.position.z - this.z;
      const dist = Math.hypot(dx, dz);
      // Silent tiptoe avoids kicking it if not directly inside
      const hitRadius = player.moveTier === 'tiptoe' ? 0.34 : 0.62;
      if (dist < hitRadius) {
        this.knocked = true;
        this.rollTimer = 0.85;
        const inv = 1 / Math.max(dist, 0.01);
        this.rollDirX = -dx * inv;
        this.rollDirZ = -dz * inv;
        audio.playBucketClang({ x: this.x, y: 0.25, z: this.z });
        noise.emit(this.x, this.z, NOISE_LEVELS.BUCKET_CLANG, 'bucket', 0xff4238);
        player.addShake(0.62);
        if (onPopup) onPopup('CLANG!', '#ff5747');
      }
    },
    update(dt) {
      if (!this.knocked || this.rollTimer <= 0) return;
      this.rollTimer = Math.max(0, this.rollTimer - dt);
      const amt = this.rollTimer * 2.2 * dt;
      this.mesh.position.x += this.rollDirX * amt;
      this.mesh.position.z += this.rollDirZ * amt;
      this.mesh.rotation.x += dt * 4.5;
      this.mesh.position.y = Math.max(0.14, this.mesh.position.y);
      this.x = this.mesh.position.x;
      this.z = this.mesh.position.z;
    },
  };
}

export function createPuddle(scene, x, z, radius = 1.05, withCooler = false, assets = null, coolerOffset = null) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3b6d8c,
    roughness: 0.08,
    metalness: 0.45,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const geo = new THREE.CircleGeometry(radius, 20);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, 0.016, z);
  mesh.scale.set(1.18, 1, 0.85);
  scene.add(mesh);

  if (withCooler && assets) {
    const cooler = assets.cloneModel('water_cooler');
    const ox = coolerOffset ? coolerOffset.x : x;
    const oz = coolerOffset ? coolerOffset.z : z - radius - 0.35;
    cooler.position.set(ox, 0, oz);
    if (coolerOffset && coolerOffset.yaw) cooler.rotation.y = coolerOffset.yaw;
    scene.add(cooler);
  }

  return {
    type: 'puddle',
    mesh,
    x,
    z,
    radius,
    cooldown: 0,
    update(dt, player, onPopup) {
      if (this.cooldown > 0) this.cooldown -= dt;
      if (player.isHidden || this.cooldown > 0) return;
      const dist = Math.hypot(player.position.x - this.x, player.position.z - this.z);
      if (dist < this.radius * 0.92 && player.moveTier !== 'idle') {
        this.cooldown = 1.1;
        const dirX = Math.sin(-player.yaw);
        const dirZ = -Math.cos(player.yaw);
        if (player.moveTier === 'tiptoe') {
          player.audio.playSquelch({ x: this.x, y: 0.1, z: this.z });
          if (onPopup) onPopup('SQUELCH!', '#6ed4ff');
        } else {
          player.triggerSlip(dirX, dirZ);
          if (onPopup) onPopup('SLIP! SQUELCH!', '#6ed4ff');
        }
      }
    },
  };
}

export function createHidingSpot(scene, physics, assets, opts) {
  const { type, x, z, yaw = 0 } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;

  if (type === 'bed') {
    g.add(assets.cloneModel('bed'));
  } else if (type === 'closet') {
    g.add(assets.cloneModel('closet'));
    physics.addStaticBox(x, 1.0, z, 0.52, 1.0, 0.35, { type: 'prop' });
  } else {
    // Procedural laundry rack with hanging colorful towels/shirts
    const metal = assets.getMaterial('rusty_metal', { metalness: 0.75, roughness: 0.45 });
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 6), metal);
    legL.position.set(-0.75, 0.85, 0);
    const legR = legL.clone();
    legR.position.x = 0.75;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6), metal);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 1.68;
    g.add(legL, legR, bar);
    const clothColors = [0x4c6b9b, 0x9b4c4c, 0xd4cfc0, 0x4b7a5a];
    clothColors.forEach((c, i) => {
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.92, 0.08),
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }),
      );
      cloth.position.set(-0.5 + i * 0.34, 1.2, (i % 2) * 0.03 - 0.015);
      g.add(cloth);
    });
  }
  scene.add(g);

  const exitX = x + Math.sin(yaw) * 0.95;
  const exitZ = z + Math.cos(yaw) * 0.95;
  return {
    type,
    x,
    z,
    label: type === 'bed' ? 'Fake Sleep (Bed)' : type === 'closet' ? 'Hide (Closet)' : 'Hide (Laundry)',
    hidePos: new THREE.Vector3(x, type === 'bed' ? 0.5 : 1.38, z),
    interactPos: new THREE.Vector3(exitX, 0, exitZ),
    exitYaw: yaw,
  };
}

export function createLootItem(scene, opts) {
  const { name, x, z } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0.45, z);

  if (name.includes('Cake')) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf4e4c1, roughness: 0.7 }),
    );
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.185, 0.035, 12),
      new THREE.MeshStandardMaterial({ color: 0xd96682, roughness: 0.5 }),
    );
    top.position.y = 0.065;
    g.add(base, top);
  } else if (name.includes('Kettle')) {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.13, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: 0xc2ccd6, metalness: 0.9, roughness: 0.25 }),
    );
    g.add(body);
  } else {
    // Charger brick + glowing indicator
    const brick = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.35 }),
    );
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.022),
      new THREE.MeshBasicMaterial({ color: 0x4dff9e }),
    );
    led.position.set(0.05, 0.045, 0.08);
    g.add(brick, led);
  }

  const glow = new THREE.PointLight(0xffe27a, 1.8, 3.2, 2);
  glow.position.y = 0.25;
  g.add(glow);
  scene.add(g);

  return {
    type: 'loot',
    name,
    x,
    z,
    mesh: g,
    collected: false,
    update(time) {
      if (this.collected) return;
      g.rotation.y = time * 1.4;
      g.position.y = 0.48 + Math.sin(time * 2.5) * 0.08;
    },
  };
}

export function createSlipperPickup(scene, assets, x, z) {
  const mesh = assets.cloneModel('slipper');
  mesh.position.set(x, 0.02, z);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  scene.add(mesh);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.28, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x7fd4ff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  ring.position.set(x, 0.025, z);
  scene.add(ring);

  return {
    type: 'slipper_pickup',
    name: 'Stray Slipper',
    x,
    z,
    mesh,
    ring,
    collected: false,
    update(time) {
      if (this.collected) return;
      ring.scale.setScalar(0.88 + Math.sin(time * 4) * 0.14);
      mesh.rotation.y = time * 0.8;
    },
  };
}

export function createTubeLight(scene, x, z, flicker = false, withPointLight = true, tint = 0xddeeff) {
  const fixture = new THREE.Group();
  fixture.position.set(x, WORLD.WALL_HEIGHT - 0.12, z);
  const tubeMat = new THREE.MeshBasicMaterial({ color: tint });
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.1), tubeMat);
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.05, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.5, roughness: 0.6 }),
  );
  housing.position.y = 0.05;
  fixture.add(housing, tube);

  let light = null;
  if (withPointLight) {
    light = new THREE.PointLight(tint, 7.5, 9.5, 1.5);
    light.position.y = -0.25;
    fixture.add(light);
  }
  scene.add(fixture);

  return {
    light,
    tubeMat,
    baseIntensity: 7.5,
    flicker,
    phase: Math.random() * 100,
    update(time, blackout) {
      let mult = blackout ? 0.05 : 1;
      if (this.flicker && !blackout) {
        const s = Math.sin(time * 17 + this.phase) * Math.sin(time * 43 + this.phase * 0.5);
        mult = s > 0.72 ? 0.12 : 0.85 + Math.sin(time * 7 + this.phase) * 0.15;
      }
      if (this.light) this.light.intensity = this.baseIntensity * mult;
      this.tubeMat.color.setHex(tint).multiplyScalar(0.25 + mult * 0.75);
    },
  };
}
