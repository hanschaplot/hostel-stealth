/**
 * Hostel Warden Stealth Patrol — Entry point & main loop.
 * Coordinates engine modules, entities, levels, touch/desktop input, and UI state.
 */

import './style.css';
import {
  DEFAULT_QUALITY,
  DIFFICULTY_PRESETS,
  QUALITY_PRESETS,
  WARDEN_LINES,
  requestGameFullscreen,
  triggerHaptic,
} from './engine/config.js';
import { AssetManager, MODEL_NAMES } from './engine/assets.js';
import { GameRenderer } from './engine/renderer.js';
import { GameLoop } from './engine/loop.js';
import { PhysicsWorld } from './engine/physics.js';
import { AudioEngine } from './systems/audio.js';
import { NoiseSystem } from './systems/noise.js';
import { InputSystem } from './engine/input.js';
import { DebugTools } from './systems/debug.js';
import { PerfMonitor } from './systems/perfMonitor.js';
import { Player } from './entities/player.js';
import { Warden } from './entities/warden.js';
import { GadgetManager } from './entities/gadgets.js';
import { LevelManager } from './levels/manager.js';
import { ModelTestScene } from './levels/modelTestScene.js';
import { HudUI } from './ui/hud.js';
import { ScreensUI } from './ui/screens.js';

const app = document.getElementById('app');
app.innerHTML = `<div class="canvas-wrap" id="canvas-wrap"></div><div class="loading-overlay" id="loading">Loading hostel assets… <span id="load-pct">0%</span></div>`;
const canvasWrap = document.getElementById('canvas-wrap');
const loadingEl = document.getElementById('loading');
const loadPct = document.getElementById('load-pct');

const gameState = {
  mode: 'loading', // loading | menu | playing | paused | win | caught
  levelIndex: 0,
  difficulty: 'senior',
  quality: DEFAULT_QUALITY,
  elapsed: 0,
  stunFlash: 0,
  blackoutTimer: 0,
  blackoutCooldown: 14,
  missingAssets: [],
};

let currentLevel = null;
let levelManager;
let assets;
let renderer;
let physics;
let audio;
let noise;
let player;
let warden;
let extraWarden = null;
let activeWardens = [];
let gadgets;
let input;
let hud;
let screens;
let debug;
let perfMonitor;
let modelTestScene;
let showcasePanel;
let nearbyInteract = null;
let nearbyHide = null;
const pickupInteractStub = { type: 'pickup', label: 'PICK UP' };

function createShowcasePanel() {
  const el = document.createElement('div');
  el.className = 'showcase-panel hidden';
  const modelBtns = MODEL_NAMES.map(
    (name, idx) => `<button class="chip" data-focus="${idx}" type="button">${idx + 1}. ${name}</button>`,
  ).join('');
  el.innerHTML = `
    <div class="showcase-bar">
      <div class="showcase-title">MODEL SCALE TEST · Floor-center pivot · 1m grid · 2.0m ruler</div>
      <div class="showcase-actions">
        <button class="chip" id="sc-reset" type="button">Reset (R)</button>
        <button class="chip" id="sc-stats" type="button">Stats (F3)</button>
        <button class="chip selected" id="sc-play" type="button">Play Level 1 ▶</button>
      </div>
    </div>
    <div class="showcase-models">${modelBtns}</div>
    <div class="showcase-hint">Drag to orbit · Scroll / pinch to zoom · Press 1–7 to focus model · F3 for FPS</div>
  `;
  app.appendChild(el);
  el.querySelectorAll('[data-focus]').forEach((b) =>
    b.addEventListener('click', () => modelTestScene.focusEntry(Number(b.dataset.focus))),
  );
  el.querySelector('#sc-reset').addEventListener('click', () => modelTestScene.resetView());
  el.querySelector('#sc-stats').addEventListener('click', () => debug.toggleStats());
  el.querySelector('#sc-play').addEventListener('click', () => startGame());
  return el;
}

function enterShowcase() {
  gameState.mode = 'showcase';
  input.setActive(false);
  hud.setVisible(false);
  screens.hideAll();
  if (currentLevel?.group) currentLevel.group.visible = false;
  warden.root.visible = false;
  renderer.scene.fog.density = 0.012;
  renderer.scene.background.setHex(0x141820);
  modelTestScene.setVisible(true);
  modelTestScene.resetView();
  showcasePanel.classList.remove('hidden');
}

function getQuality() {
  return QUALITY_PRESETS[gameState.quality] || QUALITY_PRESETS.medium;
}

function getDifficulty() {
  return DIFFICULTY_PRESETS[gameState.difficulty] || DIFFICULTY_PRESETS.senior;
}

function showComic(text, color = '#ffe44d') {
  hud.showPopup(text, color);
  if (text.includes('CLANG') || text.includes('BONK')) {
    gameState.stunFlash = 0.9;
    triggerHaptic([35, 30, 50]);
  } else if (text.includes('SLIP') || text.includes('SQUELCH')) {
    triggerHaptic(30);
  }
}

function loadLevel(index) {
  gameState.levelIndex = Math.max(0, Math.min(1, index));
  levelManager.setDifficulty(gameState.difficulty);
  const qual = getQuality();

  physics.resetWorld();
  noise.clearListeners();
  noise.resetStats();

  const loaded = levelManager.load(gameState.levelIndex, qual);
  currentLevel = loaded.level;
  const levelDef = loaded.levelDef;
  const diff = loaded.difficulty;
  noise.setShowRipples(diff.showNoiseRipples);

  player.reset(currentLevel.spawn.x, currentLevel.spawn.z, currentLevel.spawn.yaw);

  // Configure primary warden + optional secondary warden for dual-route levels (e.g. Level 2)
  const routes = currentLevel.wardenRoutes || [currentLevel.waypoints];
  warden.root.visible = true;
  warden.configure(routes[0] || [], diff, currentLevel.navGraph);
  activeWardens = [warden];

  if (routes.length > 1) {
    if (!extraWarden) {
      extraWarden = new Warden(
        renderer.scene,
        physics,
        audio,
        { ...qual, wardenTorchShadow: false }, // Enforce <= 2 shadow-casting lights!
        diff,
        {
          onSpeak: (line, cat) => hud.showSubtitle(line, cat),
          onSpotted: () => {
            showComic('SPOTTED!', '#ff5142');
            triggerHaptic([80, 40, 80]);
          },
        },
      );
    }
    extraWarden.applyQuality({ ...qual, wardenTorchShadow: false });
    extraWarden.root.visible = true;
    extraWarden.configure(routes[1], diff, currentLevel.navGraph);
    activeWardens.push(extraWarden);
  } else if (extraWarden) {
    extraWarden.root.visible = false;
    extraWarden.setDebugVisible(false);
  }

  noise.onNoise((event, noiseSys) => {
    for (const w of activeWardens) {
      const effectiveRadius = noiseSys.getEffectiveRadius(event, w.position);
      w.hearNoise(event.position.x, event.position.z, effectiveRadius, event.type);
    }
    if (event.loudness >= 9.5 && event.type !== 'slipper') noise.alertCount += 1;
  });

  gadgets.reset(levelDef.slippers + diff.extraSlippers, levelDef.maggi + diff.extraMaggi);
  gameState.elapsed = 0;
  gameState.blackoutTimer = 0;
  gameState.blackoutCooldown = 12 + Math.random() * 10;
  gameState.stunFlash = 0;

  hud.setLevelLabel(`${levelDef.time} · ${levelDef.title}`, 'Reach Room 104 with the pizza');
}

function startGame() {
  audio.unlock();
  requestGameFullscreen();
  modelTestScene.setVisible(false);
  showcasePanel.classList.add('hidden');
  renderer.scene.fog.density = getQuality().fogDensity;
  renderer.scene.background.setHex(0x07090f);
  warden.root.visible = true;
  loadLevel(gameState.levelIndex);
  perfMonitor?.reset();
  screens.hideAll();
  hud.setVisible(true);
  input.setActive(true);
  gameState.mode = 'playing';
}

function pauseGame() {
  if (gameState.mode !== 'playing') return;
  gameState.mode = 'paused';
  input.setActive(false);
  screens.showPause();
}

function resumeGame() {
  if (gameState.mode !== 'paused') return;
  gameState.mode = 'playing';
  screens.hideAll();
  input.setActive(true);
}

function triggerWin() {
  if (gameState.mode !== 'playing') return;
  gameState.mode = 'win';
  input.setActive(false);
  hud.setVisible(false);
  audio.playWinRelief();
  triggerHaptic([20, 40, 20]);
  const levelDef = levelManager.getDefinition();
  const lootCollected = currentLevel.loot.filter((l) => l.collected).length;
  const totalSpotted = activeWardens.reduce((sum, w) => sum + w.timesSpotted, 0);
  screens.showWin({
    timesSpotted: totalSpotted,
    alerts: noise.alertCount,
    timeSec: gameState.elapsed,
    parTime: levelDef.parTime,
    lootCollected,
    lootTotal: currentLevel.loot.length,
    diffMult: getDifficulty().gradeTimeMult,
  });
}

function triggerCaught() {
  if (gameState.mode !== 'playing') return;
  gameState.mode = 'caught';
  input.setActive(false);
  hud.setVisible(false);
  audio.playAlertSting();
  triggerHaptic([120, 60, 180]);
  screens.showCaught(WARDEN_LINES.caught[0]);
}

function handleInteract(quiet) {
  if (gameState.mode !== 'playing') return;
  // Check dropped gadget pickup first
  const picked = gadgets.pickupNearest(player);
  if (picked) {
    showComic(picked === 'slipper' ? 'SLIPPER +1' : 'MAGGI +1', '#7dffb3');
    return;
  }
  if (!nearbyInteract) return;
  if (nearbyInteract.type === 'loot') {
    nearbyInteract.collected = true;
    nearbyInteract.mesh.visible = false;
    audio.playPickup();
    showComic(`+${nearbyInteract.name.toUpperCase()}`, '#ffe44d');
  } else if (nearbyInteract.type === 'slipper_pickup') {
    nearbyInteract.collected = true;
    nearbyInteract.mesh.visible = false;
    nearbyInteract.ring.visible = false;
    gadgets.slipperCount += 1;
    audio.playPickup();
    showComic('SLIPPER +1', '#7fd4ff');
  } else if (nearbyInteract.type === 'door') {
    const res = nearbyInteract.toggle(quiet, audio, noise, showComic);
    if (res === 'goal') triggerWin();
  }
}

function handleHide() {
  if (gameState.mode !== 'playing') return;
  if (player.isHidden) {
    player.exitHide();
    audio.playClick();
  } else if (nearbyHide) {
    player.enterHide(nearbyHide);
    audio.playClick();
    showComic('SHHH!', '#9fd8ff');
  }
}

function findContextTargets() {
  nearbyInteract = null;
  nearbyHide = null;
  if (!currentLevel || player.isHidden) return;

  const px = player.position.x;
  const pz = player.position.z;
  const hideBonus = getDifficulty().hideRadiusBonus;

  // Priority: dropped gadget -> floor slipper pickup -> loot -> door (zero per-frame allocs)
  const pickup = gadgets.findNearbyPickup(player);
  if (pickup) {
    pickupInteractStub.label = pickup.type === 'slipper' ? 'PICK UP' : 'MAGGI';
    nearbyInteract = pickupInteractStub;
  } else {
    for (const spk of currentLevel.slipperPickups || []) {
      if (spk.collected) continue;
      if (Math.hypot(px - spk.x, pz - spk.z) < 2.0) {
        spk.label = 'SLIPPER';
        nearbyInteract = spk;
        break;
      }
    }
    if (!nearbyInteract) {
      for (const l of currentLevel.loot) {
        if (l.collected) continue;
        if (Math.hypot(px - l.x, pz - l.z) < 2.1) {
          l.label = 'GRAB';
          nearbyInteract = l;
          break;
        }
      }
    }
    if (!nearbyInteract) {
      for (const d of currentLevel.doors) {
        if (Math.hypot(px - d.x, pz - d.z) < 2.45) {
          nearbyInteract = d;
          break;
        }
      }
    }
  }

  for (const h of currentLevel.hidingSpots) {
    if (Math.hypot(px - h.x, pz - h.z) < 2.25 + hideBonus) {
      nearbyHide = h;
      break;
    }
  }
}

function applyQuality(id) {
  gameState.quality = id;
  const q = getQuality();
  renderer.applyQuality(q);
  assets.applyQuality(q);
  player.applyQuality(q);
  warden.applyQuality(q);
  if (extraWarden) extraWarden.applyQuality({ ...q, wardenTorchShadow: false });
}

async function boot() {
  const qual = getQuality();
  assets = new AssetManager();
  renderer = new GameRenderer(canvasWrap, qual);
  physics = new PhysicsWorld();
  audio = new AudioEngine();
  noise = new NoiseSystem(renderer.scene, physics);
  levelManager = new LevelManager(renderer.scene, physics, assets);

  const [, assetReport] = await Promise.all([
    physics.init(),
    assets.loadAll(qual, (p) => {
      loadPct.textContent = `${Math.round(p * 100)}%`;
    }),
  ]);
  gameState.missingAssets = assetReport.missingAssets;
  if (assetReport.missingAssets.length) {
    console.warn('[Assets] Missing/fallback assets:', assetReport.missingAssets);
  }

  player = new Player(renderer.camera, physics, audio, noise, assets, qual);
  warden = new Warden(renderer.scene, physics, audio, qual, getDifficulty(), {
    onSpeak: (line, cat) => hud.showSubtitle(line, cat),
    onSpotted: () => {
      showComic('SPOTTED!', '#ff5142');
      triggerHaptic([80, 40, 80]);
    },
  });
  gadgets = new GadgetManager(renderer.scene, physics, audio, noise, assets);

  input = new InputSystem(canvasWrap, {
    onStickVisual: (active, ox, oy, dx, dy, mag) => hud.updateStick(active, ox, oy, dx, dy, mag),
    onCrouch: () => player.toggleCrouch(),
    onTorch: () => player.toggleTorch(),
    onGadgetToggle: () => gadgets.toggleGadget(),
    onHide: handleHide,
    onInteract: handleInteract,
    onThrowRelease: () => {
      if (gadgets.throwActive(player)) triggerHaptic(20);
    },
    onPause: () => (gameState.mode === 'playing' ? pauseGame() : resumeGame()),
  });

  hud = new HudUI(app, input, {
    onHide: handleHide,
    onTorch: () => player.toggleTorch(),
    onGadgetToggle: () => gadgets.toggleGadget(),
    onCrouch: () => player.toggleCrouch(),
    onToggleMute: () => {
      audio.setMuted(!audio.muted);
      return audio.muted;
    },
    onToggleDebug: () => debug.toggleGui(),
    onPause: pauseGame,
  });

  screens = new ScreensUI(app, gameState, {
    onPlay: startGame,
    onResume: resumeGame,
    onRestart: startGame,
    onNextLevel: () => {
      if (levelManager.hasNext()) {
        gameState.levelIndex = levelManager.currentIndex + 1;
      } else {
        gameState.levelIndex = 0;
      }
      startGame();
    },
    onMenu: () => {
      gameState.mode = 'menu';
      input.setActive(false);
      hud.setVisible(false);
      modelTestScene.setVisible(false);
      showcasePanel.classList.add('hidden');
      renderer.scene.fog.density = getQuality().fogDensity;
      renderer.scene.background.setHex(0x07090f);
      if (currentLevel?.group) currentLevel.group.visible = true;
      warden.root.visible = true;
      screens.showMenu(gameState.missingAssets);
    },
    onQualityChange: applyQuality,
  });

  debug = new DebugTools({
    getQuality: () => gameState.quality,
    getTorchParams: () => ({
      angle: player.torch.angle,
      intensity: player.torch.intensity,
      distance: player.torch.distance,
      penumbra: player.torch.penumbra,
    }),
    onTorchChange: (params) => player.setTorchParams(params),
    onQualityChange: applyQuality,
    onFogChange: (val) => {
      renderer.scene.fog.density = val;
    },
    onRipplesChange: (val) => noise.setShowRipples(val),
    onWardenDebugChange: (val) => {
      activeWardens.forEach((w) => w.setDebugVisible(val));
    },
    onLoadLevel: (idx) => {
      gameState.levelIndex = idx;
      startGame();
    },
    onForceWin: triggerWin,
  });

  // Build Model Verification Test Scene; ?scene=play jumps straight into Level 1
  modelTestScene = new ModelTestScene(assets, renderer.camera, canvasWrap);
  renderer.scene.add(modelTestScene.group);
  showcasePanel = createShowcasePanel();

  perfMonitor = new PerfMonitor({
    thresholdFps: 45,
    sustainSec: 3.0,
    onDowngrade: (newQual, avgFps) => {
      applyQuality(newQual);
      if (debug) debug.state.quality = newQual;
      hud.showPopup(`AUTO ${newQual.toUpperCase()} (${avgFps} FPS)`, '#7fd4ff');
    },
  });

  // Load Level 1 behind the title screen; support ?scene=models and ?scene=play shortcuts
  loadLevel(0);
  loadingEl.classList.add('hidden');
  const params = new URLSearchParams(window.location.search);
  if (params.get('scene') === 'models') {
    enterShowcase();
  } else if (params.get('scene') === 'play') {
    startGame();
  } else {
    gameState.mode = 'menu';
    screens.showMenu(gameState.missingAssets);
  }

  // Fixed-timestep 60Hz physics/simulation + rAF render loop
  let blackout = false;
  let danger = 0;

  function fixedUpdate(dt, t) {
    // Nightmare random blackout pulses
    blackout = false;
    if (gameState.mode === 'playing' && getDifficulty().randomBlackouts) {
      if (gameState.blackoutTimer > 0) {
        gameState.blackoutTimer -= dt;
        blackout = true;
      } else {
        gameState.blackoutCooldown -= dt;
        if (gameState.blackoutCooldown <= 0) {
          gameState.blackoutTimer = 4.0 + Math.random() * 2.5;
          gameState.blackoutCooldown = 16 + Math.random() * 10;
          showComic('BLACKOUT!', '#8cb4ff');
        }
      }
    }

    if (gameState.mode === 'playing' && currentLevel) {
      gameState.elapsed += dt;
      for (const lt of currentLevel.tubeLights) lt.update(t, blackout);
      for (const l of currentLevel.loot) l.update(t);
      for (const spk of currentLevel.slipperPickups || []) spk.update(t);
      for (const d of currentLevel.doors) d.update(dt);

      input.update(dt);
      player.update(dt, input, t);
      physics.step();

      for (const b of currentLevel.buckets) {
        b.checkKnock(player, audio, noise, showComic);
        b.update(dt);
      }
      for (const p of currentLevel.puddles) p.update(dt, player, showComic);

      gadgets.updateAimArc(player, input.isAimingThrow);
      gadgets.update(dt, activeWardens, t, showComic);
      player.setViewmodel(gadgets.activeGadget, gadgets.slipperCount, gadgets.maggiCount, input.isAimingThrow);

      let maxDanger = 0;
      let maxSuspicion = 0;
      let leadState = 'patrol';
      let anyCaught = false;
      for (const w of activeWardens) {
        const res = w.update(dt, player, currentLevel.hidingSpots, t, debug.state.godMode);
        if (res.danger > maxDanger) {
          maxDanger = res.danger;
          leadState = w.state;
        }
        if (w.suspicion > maxSuspicion) maxSuspicion = w.suspicion;
        if (res.caught) anyCaught = true;
      }
      danger = maxDanger;
      debug.setWardenState(leadState);
      noise.update(dt);
      audio.updateHeartbeat(dt, danger);

      if (anyCaught) triggerCaught();

      findContextTargets();
      const gdx = currentLevel.goalPos.x - player.position.x;
      const gdz = currentLevel.goalPos.z - player.position.z;
      const rawGoalDist = Math.hypot(gdx, gdz);
      const goalDist = Math.round(rawGoalDist);
      const worldAngle = Math.atan2(-gdx, -gdz);
      const goalAngle = player.yaw - worldAngle;

      // Reaching Room 104 threshold triggers the win cleanly
      if (rawGoalDist < 1.75) {
        triggerWin();
        return;
      }

      const interactPrompt = nearbyInteract
        ? nearbyInteract.type === 'door'
          ? nearbyInteract.isGoal
            ? 'LOCK 104'
            : nearbyInteract.isOpen
              ? 'CLOSE'
              : 'OPEN'
          : nearbyInteract.label || 'USE'
        : null;

      hud.updateControls({
        interactPrompt,
        hideAvailable: !!nearbyHide,
        isHidden: player.isHidden,
        holdProgress: input.getInteractHoldProgress(),
        gadget: gadgets.activeGadget,
        slipperCount: gadgets.slipperCount,
        maggiCount: gadgets.maggiCount,
        isCrouching: player.isCrouching,
        torchOn: player.torchOn,
      });

      hud.update(dt, {
        noise: noise.lastNoiseDisplay,
        noiseMeterLevel: noise.getMeterLevel(),
        noiseLevel: player.noiseLevel,
        moveTier: player.moveTier,
        isCrouching: player.isCrouching,
        suspicion: maxSuspicion,
        wardenState: leadState,
        danger,
        isHidden: player.isHidden,
        lootCollected: currentLevel.loot.filter((l) => l.collected).length,
        lootTotal: currentLevel.loot.length,
        goalDist,
        goalAngle,
      });
    } else if (gameState.mode === 'showcase') {
      modelTestScene.update(dt);
      danger = 0;
    } else if (gameState.mode === 'menu' && currentLevel) {
      for (const lt of currentLevel.tubeLights) lt.update(t, false);
      player.camera.position.set(
        currentLevel.spawn.x + Math.sin(t * 0.25) * 0.6,
        1.68,
        currentLevel.spawn.z - 0.6 + Math.cos(t * 0.2) * 0.5,
      );
      player.camera.rotation.set(-0.04, Math.sin(t * 0.22) * 0.35, 0);
    }

    gameState.stunFlash = Math.max(0, gameState.stunFlash - dt * 3.5);
  }

  function renderFrame(frameDt, t) {
    debug.begin();
    perfMonitor.update(frameDt, gameState.mode === 'playing', gameState.quality);
    renderer.render(t, {
      alertTint: danger * (0.65 + 0.35 * Math.sin(t * 7)),
      stunFlash: gameState.stunFlash,
      blackout: blackout ? 0.85 : player.isHidden ? 0.45 : 0,
    });
    debug.end();
  }

  const loop = new GameLoop({ fixedHz: 60, onFixedUpdate: fixedUpdate, onRender: renderFrame });
  loop.start();
}

boot().catch((err) => {
  console.error('Boot error:', err);
  loadingEl.textContent = `Error starting game: ${err.message}`;
});
