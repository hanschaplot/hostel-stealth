/**
 * Three.js renderer, scene, fog, and lightweight post-processing manager.
 * Respects mobile quality caps: pixel ratio <= 2 (1.5 on Low), max 2 shadow lights.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MoodPostShader } from '../systems/postprocess.js';

export class GameRenderer {
  constructor(container, qualityPreset) {
    this.container = container;
    this.quality = qualityPreset;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090f);
    this.scene.fog = new THREE.FogExp2(0x07090f, qualityPreset.fogDensity);

    const w = Math.max(container.clientWidth || window.innerWidth, 1);
    const h = Math.max(container.clientHeight || window.innerHeight, 1);

    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.08, 55);
    this.scene.add(this.camera);

    this.webgl = new THREE.WebGLRenderer({
      antialias: qualityPreset.id !== 'low',
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.25;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.shadowMap.enabled = qualityPreset.shadows;
    // PCFShadowMap is notably faster than PCFSoftShadowMap on mid-range mobile GPUs
    this.webgl.shadowMap.type = qualityPreset.id === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityPreset.maxPixelRatio));
    this.webgl.setSize(w, h);
    this.webgl.domElement.classList.add('game-canvas');
    container.appendChild(this.webgl.domElement);

    // Very dim moody ambient so flickering tubes and torches carry the atmosphere
    this.hemiLight = new THREE.HemisphereLight(0x3a4a66, 0x100e0b, 0.24);
    this.scene.add(this.hemiLight);

    // Subtle cool moonlight bounce (no shadows)
    this.moonFill = new THREE.DirectionalLight(0x526b96, 0.12);
    this.moonFill.position.set(12, 18, -10);
    this.scene.add(this.moonFill);

    this._initComposer(w, h);
    this._onResizeBound = () => this.resize();
    window.addEventListener('resize', this._onResizeBound);
  }

  _initComposer(w, h) {
    this.composer = new EffectComposer(this.webgl);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.moodPass = new ShaderPass(MoodPostShader);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.moodPass);
    this.composer.addPass(this.outputPass);
    this.composer.setSize(w, h);
  }

  applyQuality(qualityPreset) {
    this.quality = qualityPreset;
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityPreset.maxPixelRatio));
    this.webgl.shadowMap.enabled = qualityPreset.shadows;
    this.webgl.shadowMap.type = qualityPreset.id === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.webgl.shadowMap.needsUpdate = true;
    this.scene.fog.density = qualityPreset.fogDensity;
    this.resize();
  }

  resize() {
    const w = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.webgl.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /** Update post-process uniforms and draw a frame. */
  render(time, fx = {}) {
    if (this.quality.postProcess) {
      const u = this.moodPass.uniforms;
      u.uTime.value = time;
      u.uAlertTint.value = fx.alertTint ?? 0;
      u.uStunFlash.value = fx.stunFlash ?? 0;
      u.uBlackout.value = fx.blackout ?? 0;
      this.composer.render();
    } else {
      this.webgl.render(this.scene, this.camera);
    }
  }

  dispose() {
    window.removeEventListener('resize', this._onResizeBound);
    this.webgl.dispose();
  }
}
