/**
 * Data-driven modular hostel wing builder.
 * - Uses InstancedMesh for repeating walls, baseboards, concrete/tile floors,
 *   ceilings, and rusty metal corridor pipes.
 * - Tiles UVs proportionally to world meters (TILE_METERS) so textures never stretch.
 * - Builds rusty_metal door frames around door.glb student room doors, the creaky
 *   door, and the Room 104 goal door.
 * - Adds water_cooler.glb with puddle decals, noise-driven flickering tube lights,
 *   and Rapier static colliders for all walls and non-openable room doors.
 */

import * as THREE from 'three';
import { WORLD } from '../engine/config.js';
import {
  createBucket,
  createPuddle,
  createHidingSpot,
  createLootItem,
  createSlipperPickup,
} from '../entities/props.js';

const UV_METERS_PER_REPEAT = 2.0; // 1 texture tile = 2m x 2m in world space

/** Smooth 1D value noise (0..1) for realistic flickering fluorescent tube lights. */
function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function valueNoise1D(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

export function gridToWorld(col, row) {
  return { x: col * WORLD.CELL_SIZE, z: row * WORLD.CELL_SIZE };
}

function makeRoomPlaque(text, isGoal = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = isGoal ? '#0f2c1f' : '#1d1e22';
  ctx.fillRect(4, 4, 248, 80);
  ctx.strokeStyle = isGoal ? '#53ff9c' : '#9c7853';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 246, 78);
  ctx.fillStyle = isGoal ? '#7dffb3' : '#f2e8d5';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 44);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.26),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
}

/**
 * Creates a hostel door with a rusty_metal frame and optional plaque.
 * Decorative student room doors stay closed with a static Rapier collider.
 */
function createHostelDoor(parent, physics, assets, opts) {
  const { x, z, yaw = 0, isGoal = false, locked = false, label = '', creaky = false } = opts;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yaw;

  const doorSize = assets.getModelSize('door');
  const doorW = Math.min(1.18, Math.max(0.92, doorSize[0]));
  const doorH = Math.min(2.25, Math.max(2.05, doorSize[1]));

  // Rusty metal frame posts + lintel
  const rustyMat = assets.getMaterial('rusty_metal', {
    repeatX: 0.4,
    repeatY: doorH / UV_METERS_PER_REPEAT,
    color: 0x8f8278,
    metalness: 0.65,
    roughness: 0.58,
  });
  const postGeo = new THREE.BoxGeometry(0.11, doorH + 0.14, 0.24);
  const postL = new THREE.Mesh(postGeo, rustyMat);
  postL.position.set(-(doorW * 0.5 + 0.055), (doorH + 0.14) * 0.5, 0);
  const postR = new THREE.Mesh(postGeo, rustyMat);
  postR.position.set(doorW * 0.5 + 0.055, (doorH + 0.14) * 0.5, 0);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.24, 0.14, 0.26), rustyMat);
  lintel.position.set(0, doorH + 0.07, 0);
  group.add(postL, postR, lintel);

  // Fill corridor gap around interactive pass-through doors (like the creaky door)
  if (!locked && !isGoal) {
    const cs = WORLD.CELL_SIZE;
    const wallFillMat = assets.getMaterial('painted_wall', {
      repeatX: 0.5,
      repeatY: WORLD.WALL_HEIGHT / UV_METERS_PER_REPEAT,
      color: 0xbcb6aa,
      roughness: 0.92,
    });
    const sideW = Math.max(0.1, (cs - (doorW + 0.22)) * 0.5);
    const sideGeo = new THREE.BoxGeometry(sideW, WORLD.WALL_HEIGHT, 0.28);
    const sL = new THREE.Mesh(sideGeo, wallFillMat);
    sL.position.set(-(doorW * 0.5 + 0.11 + sideW * 0.5), WORLD.WALL_HEIGHT * 0.5, 0);
    sL.receiveShadow = true;
    const sR = new THREE.Mesh(sideGeo, wallFillMat);
    sR.position.set(doorW * 0.5 + 0.11 + sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0);
    sR.receiveShadow = true;
    const topH = Math.max(0.1, WORLD.WALL_HEIGHT - (doorH + 0.14));
    const topFill = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.24, topH, 0.28), wallFillMat);
    topFill.position.set(0, doorH + 0.14 + topH * 0.5, 0);
    group.add(sL, sR, topFill);

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const offset = doorW * 0.5 + 0.11 + sideW * 0.5;
    physics.addStaticBox(x - cos * offset, WORLD.WALL_HEIGHT * 0.5, z + sin * offset, sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0.16, { type: 'wall' });
    physics.addStaticBox(x + cos * offset, WORLD.WALL_HEIGHT * 0.5, z - sin * offset, sideW * 0.5, WORLD.WALL_HEIGHT * 0.5, 0.16, { type: 'wall' });
  }

  // Hinged door leaf (model has floor-center pivot)
  const pivot = new THREE.Group();
  pivot.position.set(-doorW * 0.5, 0, 0);
  const doorMesh = assets.cloneModel('door');
  doorMesh.position.x = doorW * 0.5;
  pivot.add(doorMesh);
  group.add(pivot);

  if (label || isGoal) {
    const plaque = makeRoomPlaque(label || 'ROOM 104', isGoal);
    plaque.position.set(0, doorH + 0.34, 0.15);
    group.add(plaque);
    if (!locked) {
      const back = plaque.clone();
      back.rotation.y = Math.PI;
      back.position.z = -0.15;
      group.add(back);
    }
  }

  if (isGoal) {
    const goalGlow = new THREE.PointLight(0x4aff94, 4.8, 7.0, 1.8);
    goalGlow.position.set(0, doorH + 0.25, 0.65);
    group.add(goalGlow);
  }

  parent.add(group);

  if (locked) {
    const hx = Math.abs(Math.cos(yaw)) * (doorW * 0.5) + Math.abs(Math.sin(yaw)) * 0.12;
    const hz = Math.abs(Math.sin(yaw)) * (doorW * 0.5) + Math.abs(Math.cos(yaw)) * 0.12;
    physics.addStaticBox(x, doorH * 0.5, z, hx, doorH * 0.5, hz, { type: 'wall' });
    return null;
  }

  const meta = { type: 'door', isOpen: false };
  const doorBody = physics.addKinematicDoor(x, doorH * 0.5, z, doorW * 0.5, doorH * 0.5, 0.08, yaw, meta);

  return {
    type: 'door',
    group,
    pivot,
    isGoal,
    creaky,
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
      audio.playDoorCreak(!quiet || this.creaky, { x: this.x, y: 1.2, z: this.z });
      const radius = quiet ? 2.2 : this.creaky ? 11.5 : 8.5;
      noise.emit(this.x, this.z, radius, 'door', quiet ? 0x7fd4ff : 0xffa63d);
      if (!quiet && onPopup) onPopup(this.creaky ? 'CREEEAK!' : 'CREAK!', '#ffcf5c');
      return this.isOpen ? 'opened' : 'closed';
    },
    update(dt) {
      this.angle = THREE.MathUtils.lerp(this.angle, this.targetAngle, 1 - Math.exp(-7 * dt));
      this.pivot.rotation.y = this.angle;
      const totalYaw = this.yaw + this.angle;
      const half = doorW * 0.5;
      const cx = this.x - Math.cos(this.yaw) * half + Math.cos(totalYaw) * half;
      const cz = this.z + Math.sin(this.yaw) * half - Math.sin(totalYaw) * half;
      physics.setBodyPose(this.body, cx, doorH * 0.5, cz, totalYaw);
    },
  };
}

function createFlickeringTube(parent, x, z, flicker, withLight, tint = 0xddeeff, seed = 0) {
  const fixture = new THREE.Group();
  fixture.position.set(x, WORLD.WALL_HEIGHT - 0.1, z);
  const tubeMat = new THREE.MeshBasicMaterial({ color: tint });
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, 0.09), tubeMat);
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.055, 0.17),
    new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.6, roughness: 0.55 }),
  );
  housing.position.y = 0.05;
  fixture.add(housing, tube);

  let light = null;
  if (withLight) {
    light = new THREE.PointLight(tint, 6.2, 8.8, 1.7);
    light.position.y = -0.25;
    fixture.add(light);
  }
  parent.add(fixture);

  return {
    light,
    tubeMat,
    baseIntensity: 6.2,
    flicker,
    seed,
    update(time, blackout) {
      let mult = blackout ? 0.03 : 0.9;
      if (this.flicker && !blackout) {
        // Layered value noise produces organic dying-ballast stutter
        const n1 = valueNoise1D(time * 9.5 + this.seed);
        const n2 = valueNoise1D(time * 27.0 + this.seed * 3.1);
        mult = n1 < 0.22 ? 0.08 : n2 < 0.16 ? 0.35 : 0.72 + n1 * 0.35;
      }
      if (this.light) this.light.intensity = this.baseIntensity * mult;
      this.tubeMat.color.setHex(tint).multiplyScalar(0.18 + mult * 0.82);
    },
  };
}

/** Build a level from a level definition object. */
export function buildLevel(scene, physics, assets, levelDef, quality, difficulty) {
  const levelGroup = new THREE.Group();
  scene.add(levelGroup);

  const grid = levelDef.grid;
  const rows = grid.length;
  const cols = Math.max(...grid.map((r) => r.length));
  const cs = WORLD.CELL_SIZE;
  const wh = WORLD.WALL_HEIGHT;

  const walls = [];
  const concreteCells = [];
  const tileCells = [];
  const ceilingCells = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const ch = grid[r][c] || ' ';
      const pos = gridToWorld(c, r);
      if (ch === '#') {
        walls.push(pos);
        physics.addStaticBox(pos.x, wh * 0.5, pos.z, cs * 0.5, wh * 0.5, cs * 0.5, { type: 'wall' });
      } else if (ch === '.' || ch === 'T') {
        if (ch === 'T') tileCells.push(pos);
        else concreteCells.push(pos);
        ceilingCells.push(pos);
      }
    }
  }

  const dummy = new THREE.Object3D();
  const wallRepeatX = cs / UV_METERS_PER_REPEAT;
  const wallRepeatY = wh / UV_METERS_PER_REPEAT;

  // Instanced walls (world-scaled UVs)
  const wallMat = assets.getMaterial('painted_wall', {
    repeatX: wallRepeatX,
    repeatY: wallRepeatY,
    color: 0xbcb6aa,
    roughness: 0.92,
  });
  const wallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(cs, wh, cs), wallMat, walls.length);
  wallInst.receiveShadow = true;
  wallInst.castShadow = true;
  walls.forEach((p, i) => {
    dummy.position.set(p.x, wh * 0.5, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wallInst.setMatrixAt(i, dummy.matrix);
  });
  wallInst.instanceMatrix.needsUpdate = true;
  levelGroup.add(wallInst);

  // Instanced rusty metal baseboard trim
  const trimMat = assets.getMaterial('rusty_metal', {
    repeatX: wallRepeatX,
    repeatY: 0.14,
    color: 0x6f645c,
    roughness: 0.65,
    metalness: 0.55,
  });
  const trimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(cs + 0.04, 0.22, cs + 0.04), trimMat, walls.length);
  walls.forEach((p, i) => {
    dummy.position.set(p.x, 0.11, p.z);
    dummy.updateMatrix();
    trimInst.setMatrixAt(i, dummy.matrix);
  });
  trimInst.instanceMatrix.needsUpdate = true;
  levelGroup.add(trimInst);

  // Instanced floors (world-scaled UVs)
  const floorGeo = new THREE.PlaneGeometry(cs, cs);
  floorGeo.rotateX(-Math.PI / 2);
  if (concreteCells.length > 0) {
    const fMat = assets.getMaterial('concrete_floor', { repeatX: wallRepeatX, repeatY: wallRepeatX, color: 0xa6a39c, roughness: 0.9 });
    const fInst = new THREE.InstancedMesh(floorGeo, fMat, concreteCells.length);
    fInst.receiveShadow = true;
    concreteCells.forEach((p, i) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.updateMatrix();
      fInst.setMatrixAt(i, dummy.matrix);
    });
    fInst.instanceMatrix.needsUpdate = true;
    levelGroup.add(fInst);
  }

  if (tileCells.length > 0) {
    const tMat = assets.getMaterial('tiles', { repeatX: cs / 1.4, repeatY: cs / 1.4, color: 0xb9d2d8, roughness: 0.32 });
    const tInst = new THREE.InstancedMesh(floorGeo, tMat, tileCells.length);
    tInst.receiveShadow = true;
    tileCells.forEach((p, i) => {
      dummy.position.set(p.x, 0.003, p.z);
      dummy.updateMatrix();
      tInst.setMatrixAt(i, dummy.matrix);
    });
    tInst.instanceMatrix.needsUpdate = true;
    levelGroup.add(tInst);
  }

  // Instanced ceiling panels
  const ceilGeo = new THREE.PlaneGeometry(cs, cs);
  ceilGeo.rotateX(Math.PI / 2);
  const cMat = assets.getMaterial('ceiling', { repeatX: wallRepeatX, repeatY: wallRepeatX, color: 0x91969e, roughness: 0.95 });
  const cInst = new THREE.InstancedMesh(ceilGeo, cMat, ceilingCells.length);
  ceilingCells.forEach((p, i) => {
    dummy.position.set(p.x, wh, p.z);
    dummy.updateMatrix();
    cInst.setMatrixAt(i, dummy.matrix);
  });
  cInst.instanceMatrix.needsUpdate = true;
  levelGroup.add(cInst);

  // Instanced rusty metal overhead pipes (corridor detail)
  if (levelDef.pipes?.length) {
    const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, cs, 8);
    pipeGeo.rotateZ(Math.PI / 2);
    const pipeMat = assets.getMaterial('rusty_metal', { repeatX: 1.5, repeatY: 0.4, color: 0x7c6758, metalness: 0.72, roughness: 0.52 });
    const pipeInst = new THREE.InstancedMesh(pipeGeo, pipeMat, levelDef.pipes.length);
    levelDef.pipes.forEach((pp, i) => {
      const wp = gridToWorld(pp.col, pp.row);
      dummy.position.set(wp.x + (pp.ox || 0), wh - (pp.drop || 0.28), wp.z + (pp.oz || 0));
      dummy.rotation.set(0, pp.yaw || 0, 0);
      dummy.scale.set(pp.lenScale || 1, 1, 1);
      dummy.updateMatrix();
      pipeInst.setMatrixAt(i, dummy.matrix);
    });
    pipeInst.instanceMatrix.needsUpdate = true;
    levelGroup.add(pipeInst);
  }

  // Doors: interactive creaky/goal doors + locked student room doors
  const doors = [];
  for (const d of levelDef.doors || []) {
    const wp = gridToWorld(d.col, d.row);
    const built = createHostelDoor(levelGroup, physics, assets, {
      x: wp.x + (d.ox || 0),
      z: wp.z + (d.oz || 0),
      yaw: d.yaw || 0,
      isGoal: !!d.isGoal,
      locked: !!d.locked,
      creaky: !!d.creaky,
      label: d.label || '',
    });
    if (built) doors.push(built);
  }

  // Buckets
  const buckets = [];
  for (const b of levelDef.buckets || []) {
    const wp = gridToWorld(b.col, b.row);
    buckets.push(createBucket(levelGroup, assets, wp.x + (b.ox || 0), wp.z + (b.oz || 0)));
  }
  if (difficulty.randomizeHazards && levelDef.randomBucketSpots?.length) {
    const spot = levelDef.randomBucketSpots[Math.floor(Math.random() * levelDef.randomBucketSpots.length)];
    const wp = gridToWorld(spot.col, spot.row);
    buckets.push(createBucket(levelGroup, assets, wp.x + (spot.ox || 0), wp.z + (spot.oz || 0)));
  }

  // Water coolers + puddles
  const puddles = [];
  for (const p of levelDef.puddles || []) {
    const wp = gridToWorld(p.col, p.row);
    const coolerOffset = p.cooler
      ? {
          x: gridToWorld(p.cooler.col, p.cooler.row).x + (p.cooler.ox || 0),
          z: gridToWorld(p.cooler.col, p.cooler.row).z + (p.cooler.oz || 0),
          yaw: p.cooler.yaw || 0,
        }
      : null;
    puddles.push(
      createPuddle(levelGroup, wp.x + (p.ox || 0), wp.z + (p.oz || 0), p.radius || 1.0, !!p.cooler, assets, coolerOffset),
    );
  }

  // Hiding spots
  const hidingSpots = [];
  for (const h of levelDef.hidingSpots || []) {
    const wp = gridToWorld(h.col, h.row);
    hidingSpots.push(
      createHidingSpot(levelGroup, physics, assets, {
        type: h.type,
        x: wp.x + (h.ox || 0),
        z: wp.z + (h.oz || 0),
        yaw: h.yaw || 0,
      }),
    );
  }

  // Bonus loot
  const loot = [];
  for (const l of levelDef.loot || []) {
    const wp = gridToWorld(l.col, l.row);
    loot.push(createLootItem(levelGroup, { name: l.name, x: wp.x + (l.ox || 0), z: wp.z + (l.oz || 0) }));
  }

  // Floor slipper pickups
  const slipperPickups = [];
  for (const spk of levelDef.slipperPickups || []) {
    const wp = gridToWorld(spk.col, spk.row);
    slipperPickups.push(createSlipperPickup(levelGroup, assets, wp.x + (spk.ox || 0), wp.z + (spk.oz || 0)));
  }

  // Flickering tube lights (real PointLights capped per quality)
  const tubeLights = [];
  (levelDef.lights || []).forEach((lt, idx) => {
    const wp = gridToWorld(lt.col, lt.row);
    tubeLights.push(
      createFlickeringTube(
        levelGroup,
        wp.x,
        wp.z,
        !!lt.flicker,
        idx < quality.maxTubeLights,
        lt.tint || 0xddeeff,
        idx * 17.3,
      ),
    );
  });

  const sp = gridToWorld(levelDef.spawn.col, levelDef.spawn.row);
  const rawRoutes = levelDef.wardenPatrols?.length
    ? levelDef.wardenPatrols
    : levelDef.wardenPatrol
      ? [levelDef.wardenPatrol]
      : [];
  const wardenRoutes = rawRoutes.map((route) =>
    route.map((p) => {
      const wp = gridToWorld(p.col, p.row);
      return { x: wp.x + (p.ox || 0), z: wp.z + (p.oz || 0) };
    }),
  );

  // Convert level navGraph grid coords to world coords for A* pathfinding
  const navGraph = levelDef.navGraph
    ? {
        nodes: levelDef.navGraph.nodes.map((n) => {
          const wp = gridToWorld(n.col, n.row);
          return { id: n.id, x: wp.x + (n.ox || 0), z: wp.z + (n.oz || 0) };
        }),
        edges: levelDef.navGraph.edges || [],
      }
    : null;

  const goalDoor = doors.find((d) => d.isGoal);
  return {
    group: levelGroup,
    spawn: { x: sp.x, z: sp.z, yaw: levelDef.spawn.yaw || 0 },
    waypoints: wardenRoutes[0] || [],
    wardenRoutes,
    navGraph,
    doors,
    buckets,
    puddles,
    hidingSpots,
    loot,
    slipperPickups,
    tubeLights,
    goalPos: goalDoor ? { x: goalDoor.x, z: goalDoor.z } : { x: sp.x, z: sp.z },
    parTime: levelDef.parTime || 75,
  };
}
