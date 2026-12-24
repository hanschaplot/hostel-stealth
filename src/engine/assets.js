/**
 * Asset loader for PBR textures and GLB models.
 * - Color maps use SRGBColorSpace; normal & roughness maps use NoColorSpace.
 * - All textures use RepeatWrapping and anisotropy 4 (overridden per quality).
 * - Every GLB is normalized to real-world hostel scale with its pivot at floor center
 *   (x = 0, z = 0, minY = 0) and records diagnostic metadata.
 * - Falls back to primitive placeholders if any asset fails to load.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const TEXTURE_NAMES = [
  'ceiling',
  'concrete_floor',
  'painted_wall',
  'rusty_metal',
  'tiles',
];

/**
 * Target real-world dimensions in meters.
 * All normalized models get their pivot at floor center (0, 0, 0).
 */
export const MODEL_SPECS = {
  bed: { mode: 'length', target: 2.0, note: 'Single hostel bed (~2.0m long)' },
  bucket: { mode: 'height', target: 0.30, note: 'Utility bucket (~0.30m tall)' },
  closet: { mode: 'height', target: 2.0, note: 'Wardrobe closet (~2.0m tall)' },
  door: { mode: 'height', target: 2.1, note: 'Wooden hostel door (~2.1m tall)' },
  pizza_box: { mode: 'width', target: 0.35, note: 'Pizza box (~0.35m wide; lid open in GLB)' },
  slipper: { mode: 'length', target: 0.27, note: 'Slipper pair (~0.27m long)' },
  water_cooler: { mode: 'height', target: 1.1, note: 'Water cooler (~1.1m tall)' },
};

export const MODEL_NAMES = Object.keys(MODEL_SPECS);

export class AssetManager {
  constructor() {
    this.texLoader = new THREE.TextureLoader();
    this.gltfLoader = new GLTFLoader();
    this.rawTextures = new Map();
    this.materials = new Map();
    this.models = new Map();
    this.modelMeta = new Map();
    this.missingAssets = [];
    this.quality = null;
  }

  /** Load all textures and models in parallel, reporting 0..1 progress. */
  async loadAll(qualityPreset, onProgress) {
    this.quality = qualityPreset;
    const total = TEXTURE_NAMES.length + MODEL_NAMES.length;
    let done = 0;
    const tick = () => {
      done += 1;
      if (onProgress) onProgress(done / total);
    };

    await Promise.all([
      ...TEXTURE_NAMES.map((name) => this._loadTextureSet(name).finally(tick)),
      ...MODEL_NAMES.map((name) => this._loadModel(name).finally(tick)),
    ]);

    return {
      missingAssets: [...this.missingAssets],
      modelMeta: Object.fromEntries(this.modelMeta.entries()),
    };
  }

  applyQuality(qualityPreset) {
    this.quality = qualityPreset;
    const aniso = qualityPreset.anisotropy ?? 4;
    for (const set of this.rawTextures.values()) {
      for (const tex of [set.color, set.normal, set.roughness]) {
        if (!tex) continue;
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      }
    }
  }

  _downscaleIfNeeded(tex, maxSize) {
    const img = tex.image;
    if (!img || !maxSize || (img.width <= maxSize && img.height <= maxSize)) return;
    const scale = Math.min(maxSize / img.width, maxSize / img.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(64, Math.round(img.width * scale));
    canvas.height = Math.max(64, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      tex.image = canvas;
      tex.needsUpdate = true;
    }
  }

  async _loadTextureSet(name) {
    const base = `${import.meta.env.BASE_URL}assets/textures/${name}`;
    const aniso = this.quality?.anisotropy ?? 4;
    const maxSize = this.quality?.textureMaxSize ?? 1024;

    const loadOne = (file, isSRGB) =>
      new Promise((resolve) => {
        this.texLoader.load(
          `${base}/${file}`,
          (tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.anisotropy = aniso;
            this._downscaleIfNeeded(tex, maxSize);
            resolve(tex);
          },
          undefined,
          () => {
            this.missingAssets.push(`texture:${name}/${file}`);
            resolve(null);
          },
        );
      });

    const [color, normal, roughness] = await Promise.all([
      loadOne('color.jpg', true),
      loadOne('normal.jpg', false),
      loadOne('roughness.jpg', false),
    ]);
    this.rawTextures.set(name, { color, normal, roughness });
  }

  /** Returns a cached MeshStandardMaterial with cloned UV repeat handles. */
  getMaterial(name, opts = {}) {
    const rx = opts.repeatX ?? 1;
    const ry = opts.repeatY ?? 1;
    const tint = opts.color ?? 0xffffff;
    const rough = opts.roughness ?? 1.0;
    const metal = opts.metalness ?? 0.0;
    const ns = opts.normalScale ?? 1.0;
    const key = `${name}|${rx}|${ry}|${tint}|${rough}|${metal}|${ns}`;
    if (this.materials.has(key)) return this.materials.get(key);

    const set = this.rawTextures.get(name);
    const cloneTex = (t) => {
      if (!t) return null;
      const c = t.clone();
      c.repeat.set(rx, ry);
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.anisotropy = this.quality?.anisotropy ?? 4;
      c.needsUpdate = true;
      return c;
    };

    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      map: set ? cloneTex(set.color) : null,
      normalMap: set ? cloneTex(set.normal) : null,
      roughnessMap: set ? cloneTex(set.roughness) : null,
      roughness: rough,
      metalness: metal,
      normalScale: new THREE.Vector2(ns, ns),
    });
    this.materials.set(key, mat);
    return mat;
  }

  async _loadModel(name) {
    const url = `${import.meta.env.BASE_URL}assets/models/${name}.glb`;
    try {
      const gltf = await new Promise((resolve, reject) => {
        this.gltfLoader.load(url, resolve, undefined, reject);
      });
      const { wrapper, meta } = this._normalizeModel(name, gltf);
      this.models.set(name, wrapper);
      this.modelMeta.set(name, meta);
    } catch (err) {
      console.warn(`[Assets] Failed to load ${url}:`, err);
      this.missingAssets.push(`model:${name}.glb`);
      this.models.set(name, this._createFallbackModel(name));
      this.modelMeta.set(name, { fallback: true });
    }
  }

  /**
   * Scales uniformly to MODEL_SPECS real-world size and shifts pivot to floor center
   * (x = 0, z = 0, minY = 0).
   */
  _normalizeModel(name, gltf) {
    const spec = MODEL_SPECS[name];
    const wrapper = new THREE.Group();
    const inner = gltf.scene;
    wrapper.add(inner);

    let triangles = 0;
    let meshCount = 0;
    const noShadow = name === 'slipper' || name === 'pizza_box';
    inner.traverse((obj) => {
      if (obj.isMesh) {
        meshCount += 1;
        obj.castShadow = !noShadow;
        obj.receiveShadow = true;
        const g = obj.geometry;
        if (g?.index) triangles += Math.floor(g.index.count / 3);
        else if (g?.attributes?.position) triangles += Math.floor(g.attributes.position.count / 3);
      }
    });

    wrapper.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(inner);
    const rawSize = new THREE.Vector3();
    box.getSize(rawSize);

    if (rawSize.x < 1e-6 && rawSize.y < 1e-6 && rawSize.z < 1e-6) {
      this.missingAssets.push(`model:${name}.glb (empty bounds)`);
      return { wrapper: this._createFallbackModel(name), meta: { fallback: true } };
    }

    // Compute uniform scale factor from real-world target
    let scale = 1;
    if (spec.mode === 'height') {
      scale = spec.target / Math.max(rawSize.y, 1e-6);
    } else if (spec.mode === 'length') {
      scale = spec.target / Math.max(rawSize.x, rawSize.z, 1e-6);
    } else if (spec.mode === 'width') {
      scale = spec.target / Math.max(Math.min(rawSize.x, rawSize.z), 1e-6);
    }

    inner.scale.multiplyScalar(scale);
    wrapper.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(inner);
    const center = new THREE.Vector3();
    const finalSize = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(finalSize);

    // Pivot strictly at floor center: (centerX -> 0, minY -> 0, centerZ -> 0)
    inner.position.x -= center.x;
    inner.position.y -= box.min.y;
    inner.position.z -= center.z;
    wrapper.updateMatrixWorld(true);

    return {
      wrapper,
      meta: {
        name,
        meshCount,
        triangles,
        scaleApplied: +scale.toFixed(6),
        rawSize: [+rawSize.x.toFixed(3), +rawSize.y.toFixed(3), +rawSize.z.toFixed(3)],
        size: [+finalSize.x.toFixed(3), +finalSize.y.toFixed(3), +finalSize.z.toFixed(3)],
        animations: (gltf.animations || []).length,
        fallback: false,
      },
    };
  }

  /** Returns a clone of a normalized model template (floor-center pivot). */
  cloneModel(name) {
    const tpl = this.models.get(name) || this._createFallbackModel(name);
    const clone = tpl.clone(true);
    clone.name = `model_${name}`;
    return clone;
  }

  getModelSize(name) {
    return this.modelMeta.get(name)?.size || [0.5, 0.5, 0.5];
  }

  _createFallbackModel(name) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xb05c4f, roughness: 0.75 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat);
    mesh.position.y = 0.25;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    g.name = `fallback_${name}`;
    return g;
  }
}
