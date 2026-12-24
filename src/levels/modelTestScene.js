/**
 * Model Verification Test Scene.
 * Displays every normalized GLB in a single row on a textured concrete_floor plane
 * with 1m grid, 2.0m scale ruler, pivot markers, and per-model dimension plaques.
 */

import * as THREE from 'three';
import { MODEL_NAMES } from '../engine/assets.js';

function makeLabelSprite(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(10, 14, 22, 0.88)';
  ctx.fillRect(4, 4, 376, 120);
  ctx.strokeStyle = 'rgba(244, 201, 93, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 376, 120);

  ctx.fillStyle = '#f4c95d';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 192, 46);

  ctx.fillStyle = '#eef2f7';
  ctx.font = '600 22px monospace';
  ctx.fillText(subtitle, 192, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.15, 0.38, 1);
  return sprite;
}

function makeScaleRuler(height = 2.0) {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6be55, roughness: 0.45, metalness: 0.3 });
  const tickMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, height, 0.05), poleMat);
  pole.position.y = height * 0.5;
  pole.castShadow = true;
  group.add(pole);

  [0.5, 1.0, 1.5, 2.0].forEach((y) => {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.025), tickMat);
    tick.position.y = y;
    group.add(tick);

    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffe484';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${y.toFixed(1)}m`, 122, 24);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }),
    );
    sp.scale.set(0.45, 0.17, 1);
    sp.position.set(-0.34, y, 0);
    group.add(sp);
  });

  // Subtle translucent human height guide (1.7m)
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.35 }),
  );
  head.position.set(0, 1.68, 0.25);
  group.add(head);

  return group;
}

export class ModelTestScene {
  constructor(assets, camera, domElement) {
    this.assets = assets;
    this.camera = camera;
    this.domElement = domElement;

    this.group = new THREE.Group();
    this.group.name = 'model_test_scene';
    this.entries = [];

    // Smooth orbit camera parameters
    this.target = new THREE.Vector3(0, 0.85, 0);
    this.desiredTarget = this.target.clone();
    this.yaw = 0.08;
    this.pitch = 0.26;
    this.distance = 8.4;
    this.desiredDistance = 8.4;
    this.dragging = false;
    this.lastPtr = { x: 0, y: 0 };
    this.pinchStartDist = null;
    this.pinchStartCamDist = 8.4;
    this.active = false;

    this._build();
    this._bindControls();
  }

  _build() {
    // Textured concrete_floor plane (repeat 12x12 across 24m x 16m)
    const floorMat = this.assets.getMaterial('concrete_floor', {
      repeatX: 12,
      repeatY: 8,
      color: 0xffffff,
      roughness: 0.92,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 16), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle 1m grid helper for quick visual scale check
    const grid = new THREE.GridHelper(24, 24, 0xf4c95d, 0x3b4656);
    grid.position.y = 0.004;
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    this.group.add(grid);

    // Studio lighting: crisp warm key (shadows) + cool rim so all colors/normal read clearly
    const keyLight = new THREE.DirectionalLight(0xfff3dc, 2.3);
    keyLight.position.set(5, 8.5, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7.5;
    keyLight.shadow.camera.right = 7.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.bias = -0.0006;
    this.group.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88b4ff, 0.95);
    rimLight.position.set(-6, 5, -5);
    this.group.add(rimLight);

    const hemi = new THREE.HemisphereLight(0xc8d9f0, 0x3c3832, 0.95);
    this.group.add(hemi);

    // Arrange all 7 models in a neat spaced row along X
    const spacing = 1.65;
    const totalW = (MODEL_NAMES.length - 1) * spacing;
    const startX = -totalW * 0.5;

    const ringGeo = new THREE.RingGeometry(0.14, 0.19, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x53ff9c, side: THREE.DoubleSide });

    MODEL_NAMES.forEach((name, idx) => {
      const x = startX + idx * spacing;
      const model = this.assets.cloneModel(name);
      model.position.set(x, 0, 0);
      this.group.add(model);

      // Floor-center pivot ring + dot to verify pivot placement
      const pivotRing = new THREE.Mesh(ringGeo, ringMat);
      pivotRing.position.set(x, 0.008, 0);
      this.group.add(pivotRing);

      // Dimension box wireframe (subtle, aids checking exact bounds)
      const box = new THREE.Box3().setFromObject(model);
      const sz = new THREE.Vector3();
      box.getSize(sz);
      const helper = new THREE.Box3Helper(box, 0xf4c95d);
      helper.material.transparent = true;
      helper.material.opacity = 0.25;
      this.group.add(helper);

      const label = makeLabelSprite(
        name,
        `${sz.x.toFixed(2)} × ${sz.y.toFixed(2)} × ${sz.z.toFixed(2)}m`,
      );
      label.position.set(x, 0.28, 1.38);
      this.group.add(label);

      this.entries.push({ name, x, size: sz, boxHelper: helper, model });
    });

    // 2.0m height reference ruler on left edge
    const ruler = makeScaleRuler(2.0);
    ruler.position.set(startX - 1.35, 0, 0);
    this.group.add(ruler);
  }

  _bindControls() {
    this._onPointerDown = (e) => {
      if (!this.active || e.target.closest('button, .showcase-panel')) return;
      this.dragging = true;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
    };
    this._onPointerMove = (e) => {
      if (!this.active || !this.dragging) return;
      const dx = e.clientX - this.lastPtr.x;
      const dy = e.clientY - this.lastPtr.y;
      this.lastPtr.x = e.clientX;
      this.lastPtr.y = e.clientY;
      this.yaw -= dx * 0.006;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, 0.06, 1.32);
    };
    this._onPointerUp = () => {
      this.dragging = false;
    };
    this._onWheel = (e) => {
      if (!this.active) return;
      this.desiredDistance = THREE.MathUtils.clamp(this.desiredDistance + e.deltaY * 0.005, 1.6, 16);
    };
    this._onKeyDown = (e) => {
      if (!this.active) return;
      if (e.code === 'KeyR') this.resetView();
      const num = Number(e.key);
      if (num >= 1 && num <= this.entries.length) {
        this.focusEntry(num - 1);
      }
    };
    this._onTouchMove = (e) => {
      if (!this.active) return;
      if (e.touches.length === 2) {
        e.preventDefault();
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        if (this.pinchStartDist === null) {
          this.pinchStartDist = d;
          this.pinchStartCamDist = this.desiredDistance;
        } else {
          this.desiredDistance = THREE.MathUtils.clamp(
            this.pinchStartCamDist * (this.pinchStartDist / Math.max(d, 20)),
            1.6,
            16,
          );
        }
      }
    };
    this._onTouchEnd = () => {
      this.pinchStartDist = null;
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('keydown', this._onKeyDown);
    this.domElement.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this._onTouchEnd);
  }

  focusEntry(index) {
    const entry = this.entries[index];
    if (!entry) return;
    const maxDim = Math.max(entry.size.x, entry.size.y, entry.size.z);
    this.desiredTarget.set(entry.x, Math.max(0.25, entry.size.y * 0.45), 0);
    this.desiredDistance = THREE.MathUtils.clamp(maxDim * 2.25, 1.35, 6.2);
    this.yaw = 0.25;
    this.pitch = 0.28;
  }

  resetView() {
    this.desiredTarget.set(0, 0.85, 0);
    this.desiredDistance = 8.4;
    this.yaw = 0.08;
    this.pitch = 0.26;
  }

  setVisible(vis) {
    this.active = vis;
    this.group.visible = vis;
  }

  update(dt) {
    if (!this.active) return;
    const k = 1 - Math.exp(-8 * dt);
    this.target.lerp(this.desiredTarget, k);
    this.distance = THREE.MathUtils.lerp(this.distance, this.desiredDistance, k);

    const cx = this.target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance;
    const cy = this.target.y + Math.sin(this.pitch) * this.distance;
    const cz = this.target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance;
    this.camera.position.set(cx, Math.max(0.25, cy), cz);
    this.camera.lookAt(this.target);
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._onKeyDown);
    this.domElement.removeEventListener('touchmove', this._onTouchMove);
    this.domElement.removeEventListener('touchend', this._onTouchEnd);
  }
}
