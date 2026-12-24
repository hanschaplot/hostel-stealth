/**
 * Level manager handling sequential progression (Level 1 -> Level 2)
 * while carrying the active difficulty setting across levels.
 */

import { LEVELS } from './index.js';
import { DIFFICULTY_PRESETS } from '../engine/config.js';
import { buildLevel } from './builder.js';

export class LevelManager {
  constructor(scene, physics, assets) {
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;
    this.currentIndex = 0;
    this.difficultyId = 'senior';
    this.currentLevel = null;
  }

  getDifficulty() {
    return DIFFICULTY_PRESETS[this.difficultyId] || DIFFICULTY_PRESETS.senior;
  }

  getDefinition() {
    return LEVELS[this.currentIndex] || LEVELS[0];
  }

  setDifficulty(difficultyId) {
    if (DIFFICULTY_PRESETS[difficultyId]) {
      this.difficultyId = difficultyId;
    }
  }

  hasNext() {
    return this.currentIndex + 1 < LEVELS.length;
  }

  clear() {
    if (this.currentLevel?.group) {
      this.scene.remove(this.currentLevel.group);
    }
    this.currentLevel = null;
  }

  /** Build the specified level index carrying the current difficulty setting. */
  load(index, quality) {
    this.clear();
    this.currentIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    const levelDef = this.getDefinition();
    const diff = this.getDifficulty();
    this.currentLevel = buildLevel(this.scene, this.physics, this.assets, levelDef, quality, diff);
    return { level: this.currentLevel, levelDef, difficulty: diff };
  }

  /** Advance to the next level in order while preserving difficulty. */
  next(quality) {
    const nextIdx = (this.currentIndex + 1) % LEVELS.length;
    return this.load(nextIdx, quality);
  }
}
