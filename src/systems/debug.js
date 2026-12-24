/**
 * Optional developer debug panel using lil-gui and stats.js.
 * Collapsed/hidden by default so smartphone HUD stays unobstructed.
 */

import GUI from 'lil-gui';
import Stats from 'stats.js';
import { QUALITY_PRESETS } from '../engine/config.js';

export class DebugTools {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.open = false;
    this.statsVisible = false;

    this.stats = new Stats();
    this.stats.showPanel(0);
    this.stats.dom.style.position = 'fixed';
    this.stats.dom.style.left = '8px';
    this.stats.dom.style.top = '8px';
    this.stats.dom.style.zIndex = '90';
    this.stats.dom.style.display = 'none';
    document.body.appendChild(this.stats.dom);

    // F2 toggles lil-gui tuning panel; F3 toggles stats.js overlay
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F2') {
        e.preventDefault();
        this.toggleGui();
      } else if (e.code === 'F3') {
        e.preventDefault();
        this.toggleStats();
      }
    });

    this.gui = new GUI({ title: 'Hostel Debug' });
    this.gui.domElement.style.position = 'fixed';
    this.gui.domElement.style.top = '8px';
    this.gui.domElement.style.right = '56px';
    this.gui.domElement.style.zIndex = '90';
    this.gui.domElement.style.display = 'none';

    this.state = {
      quality: callbacks.getQuality(),
      fogDensity: QUALITY_PRESETS[callbacks.getQuality()].fogDensity,
      showRipples: true,
      wardenDebug: false,
      godMode: false,
      wardenState: 'patrol',
    };

    this.gui
      .add(this.state, 'quality', ['low', 'medium', 'high'])
      .name('Quality')
      .onChange((val) => callbacks.onQualityChange(val));
    this.gui
      .add(this.state, 'fogDensity', 0.01, 0.14, 0.002)
      .name('Fog')
      .onChange((val) => callbacks.onFogChange(val));
    this.gui
      .add(this.state, 'showRipples')
      .name('Noise Ripples')
      .onChange((val) => callbacks.onRipplesChange(val));
    this.gui
      .add(this.state, 'wardenDebug')
      .name('Warden Debug')
      .onChange((val) => callbacks.onWardenDebugChange?.(val));
    this.gui.add(this.state, 'godMode').name('Ghost Mode');
    this.gui.add(this.state, 'wardenState').name('Warden').listen();
    // Live torch tuning folder (F2)
    const torchDefaults = callbacks.getTorchParams?.() || {
      angle: 0.48,
      intensity: 34,
      distance: 22,
      penumbra: 0.58,
    };
    this.torchState = { ...torchDefaults };
    const torchFolder = this.gui.addFolder('Player Torch');
    torchFolder
      .add(this.torchState, 'angle', 0.15, 1.0, 0.01)
      .name('Cone Angle')
      .onChange((val) => callbacks.onTorchChange?.({ angle: val }));
    torchFolder
      .add(this.torchState, 'intensity', 5, 80, 1)
      .name('Intensity')
      .onChange((val) => callbacks.onTorchChange?.({ intensity: val }));
    torchFolder
      .add(this.torchState, 'distance', 6, 36, 0.5)
      .name('Distance')
      .onChange((val) => callbacks.onTorchChange?.({ distance: val }));
    torchFolder
      .add(this.torchState, 'penumbra', 0, 1, 0.02)
      .name('Penumbra')
      .onChange((val) => callbacks.onTorchChange?.({ penumbra: val }));
    torchFolder.open();

    this.gui.add({ next: () => callbacks.onLoadLevel(1) }, 'next').name('Load Level 2');
    this.gui.add({ win: () => callbacks.onForceWin() }, 'win').name('Test Win');
  }

  toggleGui() {
    this.open = !this.open;
    this.gui.domElement.style.display = this.open ? 'block' : 'none';
  }

  toggleStats() {
    this.statsVisible = !this.statsVisible;
    this.stats.dom.style.display = this.statsVisible ? 'block' : 'none';
  }

  toggle() {
    this.toggleGui();
    if (this.open !== this.statsVisible) this.toggleStats();
  }

  setWardenState(label) {
    this.state.wardenState = label;
  }

  begin() {
    if (this.statsVisible) this.stats.begin();
  }

  end() {
    if (this.statsVisible) this.stats.end();
  }
}
