/**
 * Core game configuration, quality presets, and difficulty multipliers.
 * All tuning values live here so gameplay and mobile performance can be
 * adjusted cleanly without touching system code.
 */

export const IS_TOUCH_DEVICE =
  typeof window !== 'undefined' &&
  (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);

/** Rendering quality presets. Default to Medium on touch devices. */
export const QUALITY_PRESETS = {
  low: {
    id: 'low',
    label: 'Low',
    maxPixelRatio: 1.5,
    shadows: false,
    shadowMapSize: 512,
    playerTorchShadow: false,
    wardenTorchShadow: false,
    postProcess: false,
    textureMaxSize: 256,
    anisotropy: 2,
    fogDensity: 0.068,
    volumetricCone: false,
    maxTubeLights: 4,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    maxPixelRatio: 2,
    shadows: true,
    shadowMapSize: 768,
    playerTorchShadow: true,
    wardenTorchShadow: true,
    postProcess: true,
    textureMaxSize: 512,
    anisotropy: 4,
    fogDensity: 0.062,
    volumetricCone: true,
    maxTubeLights: 5,
  },
  high: {
    id: 'high',
    label: 'High',
    maxPixelRatio: 2,
    shadows: true,
    shadowMapSize: 1024,
    playerTorchShadow: true,
    wardenTorchShadow: true,
    postProcess: true,
    textureMaxSize: 1024,
    anisotropy: 4,
    fogDensity: 0.056,
    volumetricCone: true,
    maxTubeLights: 8,
  },
};

export const DEFAULT_QUALITY = IS_TOUCH_DEVICE ? 'medium' : 'high';

/** Difficulty settings implemented strictly as config multipliers. */
export const DIFFICULTY_PRESETS = {
  fresher: {
    id: 'fresher',
    label: 'Fresher',
    desc: 'Slower warden, wider hiding, visible noise ripples, extra Maggi.',
    wardenSpeedMult: 0.78,
    wardenVisionRangeMult: 0.82,
    wardenVisionAngleMult: 0.88,
    wardenHearingMult: 0.75,
    suspicionRateMult: 0.72,
    hideRadiusBonus: 0.55,
    showNoiseRipples: true,
    extraMaggi: 2,
    extraSlippers: 1,
    randomizeHazards: false,
    wardenChecksHiding: false,
    randomBlackouts: false,
    gradeTimeMult: 1.25,
  },
  senior: {
    id: 'senior',
    label: 'Senior',
    desc: 'Standard curfew run with randomized bucket & puddle spawns.',
    wardenSpeedMult: 1.0,
    wardenVisionRangeMult: 1.0,
    wardenVisionAngleMult: 1.0,
    wardenHearingMult: 1.0,
    suspicionRateMult: 1.0,
    hideRadiusBonus: 0.0,
    showNoiseRipples: false,
    extraMaggi: 0,
    extraSlippers: 0,
    randomizeHazards: true,
    wardenChecksHiding: false,
    randomBlackouts: false,
    gradeTimeMult: 1.0,
  },
  nightmare: {
    id: 'nightmare',
    label: "Warden's Nightmare",
    desc: 'Faster warden, random blackouts, checks closets & blanket piles.',
    wardenSpeedMult: 1.22,
    wardenVisionRangeMult: 1.18,
    wardenVisionAngleMult: 1.1,
    wardenHearingMult: 1.25,
    suspicionRateMult: 1.35,
    hideRadiusBonus: -0.1,
    showNoiseRipples: false,
    extraMaggi: 0,
    extraSlippers: 0,
    randomizeHazards: true,
    wardenChecksHiding: true,
    randomBlackouts: true,
    gradeTimeMult: 0.85,
  },
};

export const WORLD = {
  CELL_SIZE: 3.0, // meters per grid tile
  WALL_HEIGHT: 3.2,
  WALL_THICKNESS: 0.24,
  PLAYER_RADIUS: 0.34,
  PLAYER_HEIGHT_STAND: 1.6,
  PLAYER_HEIGHT_CROUCH: 1.0,
  GRAVITY: -18.0,
};

export const PLAYER_SPEED = {
  TIPTOE: 1.55,
  WALK: 3.1,
  SPRINT: 5.1,
  CROUCH_MULT: 0.68,
  SLIP_BOOST: 5.8,
};

export const NOISE_LEVELS = {
  TIPTOE: 1.8, // nearly silent
  WALK: 5.8,
  SPRINT: 12.0,
  CROUCH_MULT: 0.55,
  DOOR_QUIET: 2.2,
  DOOR_FAST: 10.5,
  BUCKET_CLANG: 17.5,
  PUDDLE_SQUELCH: 8.5,
  SLIPPER_THUD: 11.5,
  SLIPPER_BONK: 14.0,
  MAGGI_RUSTLE: 3.2,
};

export const WARDEN_BASE = {
  PATROL_SPEED: 1.75,
  SUSPICIOUS_SPEED: 2.05,
  CHASE_SPEED: 4.35,
  SEARCH_SPEED: 2.25,
  VISION_RANGE: 12.5,
  VISION_HALF_ANGLE: 0.42, // radians (~24° half cone, 48° full)
  HEARING_MULT: 1.0,
  CATCH_DIST: 1.0,
  STUN_DURATION: 2.0,
  SEARCH_DURATION: 6.5,
  ALERT_WAIT: 0.65,
};

/** Warden comedic dialogue lines (from GDD). */
export const WARDEN_LINES = {
  low: [
    'Must be the wind... or a rat.',
    'Hmm? Thought I heard chappals...',
    'Quiet down in there! Sleep time!',
  ],
  medium: [
    'Who ordered food at 3 AM? I can smell oregano.',
    'Stop! I see a shadow near the cooler!',
    'Is someone tiptoeing outside the washroom?',
  ],
  alert: [
    'Hey! Come back here right now!',
    'Running past curfew?! Not in MY hostel!',
  ],
  caught: [
    'ID card! Room number! Calling your parents tomorrow!',
  ],
  stunned: [
    'OW! Who threw a chappal at my spectacles?!',
    'My chai! My glasses! Wait till I catch you!',
  ],
  checkingHide: [
    'Wait... why is this cupboard breathing?',
    'No pretending to sleep with shoes on!',
  ],
  searchEnd: [
    'Stupid rats... better not be Domino’s again.',
    'Back to rounds. Curfew breakers everywhere...',
  ],
};

/** Feature detection helpers. */
export function triggerHaptic(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore blocked vibration calls
  }
}

export function requestGameFullscreen(el = document.documentElement) {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (typeof req === 'function') {
      const res = req.call(el);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    }
  } catch {
    // Fullscreen optional
  }
}
