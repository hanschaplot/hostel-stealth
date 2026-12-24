/**
 * Rapier3D physics wrapper.
 * Handles static level colliders (walls, doors), kinematic player movement
 * via Rapier's character controller, and 3D raycast line-of-sight checks.
 */

import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD } from './config.js';

export const COLLIDER_GROUP_WALL = 1;
export const COLLIDER_GROUP_DOOR = 2;

export class PhysicsWorld {
  constructor() {
    this.initialized = false;
    this.world = null;
    this.controller = null;
    this.playerBody = null;
    this.playerCollider = null;
    this.colliderMeta = new Map(); // colliderHandle -> { type, ref }
    this._tempDelta = { x: 0, y: 0, z: 0 };
    this._tempPos = { x: 0, y: 0, z: 0 };
  }

  async init() {
    if (this.initialized) return;
    await RAPIER.init();
    this.initialized = true;
    this.resetWorld();
  }

  /** Clear and rebuild an empty Rapier world for a fresh level load. */
  resetWorld() {
    if (this.world) {
      this.world.free();
    }
    this.colliderMeta.clear();
    this.world = new RAPIER.World({ x: 0, y: WORLD.GRAVITY, z: 0 });
    this.controller = this.world.createCharacterController(0.03);
    this.controller.setSlideEnabled(true);
    this.controller.enableSnapToGround(0.2);

    // Infinite floor plane at y = 0
    const floorDesc = RAPIER.ColliderDesc.cuboid(120, 0.25, 120).setTranslation(0, -0.25, 0);
    const floorCol = this.world.createCollider(floorDesc);
    this.colliderMeta.set(floorCol.handle, { type: 'floor' });

    this.playerBody = null;
    this.playerCollider = null;
  }

  /** Add a static axis-aligned box collider (walls, closets, pillars). */
  addStaticBox(cx, cy, cz, hx, hy, hz, meta = { type: 'wall' }) {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz);
    const col = this.world.createCollider(desc);
    this.colliderMeta.set(col.handle, meta);
    return col;
  }

  /** Create a kinematic rigid body + collider for a swinging door. */
  addKinematicDoor(cx, cy, cz, hx, hy, hz, yaw = 0, meta = { type: 'door' }) {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(cx, cy, cz)
      .setRotation(this._yawToQuat(yaw));
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    const col = this.world.createCollider(colDesc, body);
    this.colliderMeta.set(col.handle, meta);
    return { body, collider: col };
  }

  setBodyPose(body, x, y, z, yaw) {
    this._tempPos.x = x;
    this._tempPos.y = y;
    this._tempPos.z = z;
    body.setNextKinematicTranslation(this._tempPos);
    body.setNextKinematicRotation(this._yawToQuat(yaw));
  }

  /** Create the player's kinematic capsule body. */
  createPlayer(x, z) {
    const r = WORLD.PLAYER_RADIUS;
    const halfH = (WORLD.PLAYER_HEIGHT_STAND - r * 2) * 0.5;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, r + halfH, z);
    this.playerBody = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(halfH, r);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);
    this.colliderMeta.set(this.playerCollider.handle, { type: 'player' });
    return this.playerBody;
  }

  /** Move the player using Rapier character controller collision resolution. */
  movePlayer(dx, dz, dt) {
    if (!this.playerBody || !this.playerCollider) return { x: 0, z: 0 };
    this._tempDelta.x = dx * dt;
    this._tempDelta.y = -0.02;
    this._tempDelta.z = dz * dt;
    this.controller.computeColliderMovement(this.playerCollider, this._tempDelta);
    const move = this.controller.computedMovement();
    const t = this.playerBody.translation();
    const nx = t.x + move.x;
    const nz = t.z + move.z;
    const fixedY = WORLD.PLAYER_RADIUS + (WORLD.PLAYER_HEIGHT_STAND - WORLD.PLAYER_RADIUS * 2) * 0.5;
    this._tempPos.x = nx;
    this._tempPos.y = fixedY;
    this._tempPos.z = nz;
    this.playerBody.setNextKinematicTranslation(this._tempPos);
    return { x: nx, z: nz };
  }

  step() {
    if (this.world) this.world.step();
  }

  /**
   * 3D raycast to check if line of sight from origin to target is blocked
   * by walls or closed doors (ignores player collider).
   */
  hasLineOfSight(ox, oy, oz, tx, ty, tz) {
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const inv = 1 / dist;
    const ray = new RAPIER.Ray(
      { x: ox, y: oy, z: oz },
      { x: dx * inv, y: dy * inv, z: dz * inv },
    );
    const hit = this.world.castRay(
      ray,
      dist - 0.12,
      true,
      undefined,
      undefined,
      this.playerCollider || undefined,
    );
    if (!hit) return true;
    const meta = this.colliderMeta.get(hit.collider.handle);
    if (meta && meta.type === 'floor') return true;
    if (meta && meta.type === 'door' && meta.isOpen) return true;
    return false;
  }

  /** Returns distance to nearest wall/door along a ray (used for torch/throw checks). */
  raycastDistance(ox, oy, oz, dx, dy, dz, maxDist = 20) {
    const ray = new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz });
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      undefined,
      undefined,
      this.playerCollider || undefined,
    );
    return hit ? hit.timeOfImpact : maxDist;
  }

  _yawToQuat(yaw) {
    const h = yaw * 0.5;
    return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
  }
}
