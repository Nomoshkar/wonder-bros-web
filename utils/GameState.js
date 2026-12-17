/** Persistent settings, records and resumable run state. Storage is optional. */

import { getLevel } from '../config/levels.js';

const PREFIX = 'superWonderBros_v3_';
const DEFAULT_SETTINGS = Object.freeze({
  musicVolume: 0.28,
  sfxVolume: 0.55,
  muted: false,
  reducedMotion: false,
  screenShake: true,
  highContrast: false,
  assistMode: true,
  showTouch: 'auto',
  controlSize: 'comfortable',
  handedness: 'right',
  autoDash: false
});

const CHARACTER_IDS = [
  'mario', 'luigi', 'peach', 'toad', 'toadette', 'yoshi',
  'daisy', 'rosalina', 'goombella', 'bowserjr', 'wario', 'waluigi'
];

const SCORE_BY_KIND = {
  coin: 100,
  seed: 500,
  gem: 300,
  key: 50,
  bloom: 100,
  switch: 100,
  gate: 200
};

function read(key, fallback) {
  try {
    const value = localStorage.getItem(PREFIX + key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private browsing, storage quotas and embedded previews must not break play.
  }
}

function finiteNumber(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function volume(value, fallback) {
  if (value == null || value === '') return fallback;
  let number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  if (number > 1) number /= 100;
  return Math.max(0, Math.min(1, number));
}

function booleanSetting(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true' || value === 'on') return true;
  if (value === 0 || value === '0' || value === 'false' || value === 'off') return false;
  return fallback;
}

function sanitizeSettings(source = {}) {
  const input = isRecord(source) ? source : {};
  return {
    musicVolume: volume(input.musicVolume ?? input.music, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: volume(input.sfxVolume ?? input.sfx, DEFAULT_SETTINGS.sfxVolume),
    muted: booleanSetting(input.muted, DEFAULT_SETTINGS.muted),
    reducedMotion: booleanSetting(input.reducedMotion, DEFAULT_SETTINGS.reducedMotion),
    screenShake: booleanSetting(input.screenShake, DEFAULT_SETTINGS.screenShake),
    highContrast: booleanSetting(input.highContrast, DEFAULT_SETTINGS.highContrast),
    assistMode: booleanSetting(input.assistMode ?? input.assist, DEFAULT_SETTINGS.assistMode),
    showTouch: input.showTouch === true ? 'on' : input.showTouch === false ? 'off'
      : (['auto', 'on', 'off'].includes(input.showTouch) ? input.showTouch : DEFAULT_SETTINGS.showTouch),
    controlSize: input.controlSize === 'large' ? 'large' : 'comfortable',
    handedness: input.handedness === 'left' ? 'left' : 'right',
    autoDash: booleanSetting(input.autoDash, DEFAULT_SETTINGS.autoDash)
  };
}

// Lets the DOM shell refresh its Continue button without a page reload.
function notifySaveUpdated() {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  if (typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent('game:save-updated'));
}

const osReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
const storedSettings = read('settings', {});
export const settings = sanitizeSettings({
  ...DEFAULT_SETTINGS,
  reducedMotion: osReducedMotion,
  ...(isRecord(storedSettings) ? storedSettings : {})
});
write('settings', settings);

export function updateSettings(patch) {
  const source = isRecord(patch) ? { ...patch } : {};
  // Accept the short names used by the DOM shell and older embeds.
  if (source.musicVolume == null && source.music != null) source.musicVolume = source.music;
  if (source.sfxVolume == null && source.sfx != null) source.sfxVolume = source.sfx;
  if (source.showTouch == null && source.touchControls != null) source.showTouch = source.touchControls;
  if (source.assistMode == null && source.assist != null) source.assistMode = source.assist;
  Object.assign(settings, sanitizeSettings({ ...settings, ...source }));
  write('settings', settings);
  return settings;
}

export function resetSettings() {
  Object.assign(settings, sanitizeSettings({
    ...DEFAULT_SETTINGS,
    reducedMotion: osReducedMotion
  }));
  write('settings', settings);
  return settings;
}

const storedBestTimes = read('bestTimes', {});
export const records = {
  highScore: finiteNumber(read('highScore', 0), 0, 0, 999999999),
  unlockedLevel: finiteNumber(read('unlockedLevel', 1), 1, 1, 5),
  bestTimes: isRecord(storedBestTimes) ? { ...storedBestTimes } : {}
};

export const gameState = {
  character: 'mario',
  level: 1,
  score: 0,
  coins: 0,
  seeds: 0,
  gems: 0,
  lives: 5,
  maxLives: 5,
  elapsedMs: 0,
  powerup: null,
  checkpoint: null,
  collected: new Set(),
  levelTimes: {},
  highScore: records.highScore,
  started: false
};

export function startRun(character = 'mario', level = 1) {
  const id = CHARACTER_IDS.includes(character) ? character : 'mario';
  const maxLives = settings.assistMode ? 5 : 3;
  const requested = Math.floor(Number(level)) || 1;
  // Level select can only start already-unlocked worlds.
  const startLevel = Math.max(1, Math.min(5, records.unlockedLevel, requested));
  const levelData = getLevel(startLevel);
  Object.assign(gameState, {
    character: id,
    level: startLevel,
    score: 0,
    coins: 0,
    seeds: 0,
    gems: 0,
    lives: maxLives,
    maxLives,
    elapsedMs: 0,
    powerup: null,
    checkpoint: { level: startLevel, x: levelData.spawn.x, y: levelData.spawn.y },
    collected: new Set(),
    levelTimes: {},
    started: true
  });
  // Starting a new run replaces the old save with a valid starting checkpoint.
  // Clearing storage first would leave no resumable run if the tab closed
  // before the player reached the first checkpoint.
  saveCheckpoint(startLevel, levelData.spawn.x, levelData.spawn.y);
  return gameState;
}

/** Clear persistent pickup IDs for one level so a retry restores its blocks. */
export function clearLevelCollected(level = gameState.level) {
  const prefix = `${Number(level)}:`;
  let removed = 0;
  for (const id of Array.from(gameState.collected)) {
    if (typeof id === 'string' && id.startsWith(prefix)) {
      gameState.collected.delete(id);
      removed += 1;
    }
  }
  return removed;
}

export function addScore(points) {
  gameState.score += Math.max(0, Math.round(points || 0));
  if (gameState.score > records.highScore) {
    records.highScore = gameState.score;
    gameState.highScore = records.highScore;
    write('highScore', records.highScore);
  }
}

export function collect(id, kind = 'coin') {
  if (!id) return false;
  if (gameState.collected.has(id)) return false;
  gameState.collected.add(id);
  if (kind === 'coin') gameState.coins += 1;
  if (kind === 'seed') gameState.seeds += 1;
  if (kind === 'gem') gameState.gems += 1;
  const points = SCORE_BY_KIND[kind];
  if (points) addScore(points);
  return true;
}

export function saveCheckpoint(level, x, y) {
  gameState.checkpoint = { level, x, y };
  write('continue', {
    version: 3,
    character: gameState.character,
    level,
    x,
    y,
    score: gameState.score,
    coins: gameState.coins,
    seeds: gameState.seeds,
    gems: gameState.gems,
    lives: gameState.lives,
    maxLives: gameState.maxLives,
    elapsedMs: gameState.elapsedMs,
    collected: Array.from(gameState.collected),
    levelTimes: gameState.levelTimes
  });
  notifySaveUpdated();
}

export function getContinue() {
  const data = read('continue', null);
  if (!isRecord(data) || data.version !== 3 || !CHARACTER_IDS.includes(data.character)) return null;
  if (!Number.isInteger(data.level) || data.level < 1 || data.level > 5) return null;
  const level = getLevel(data.level);
  if (!Number.isFinite(data.x) || data.x < -40 || data.x > level.width + 40) return null;
  if (!Number.isFinite(data.y) || data.y < -200 || data.y > 800) return null;
  return data;
}

export function restoreContinue() {
  const data = getContinue();
  if (!data) return false;
  const level = finiteNumber(Number(data.level), 1, 1, 5);
  // The live assist-mode setting owns the heart cap, not stale save data.
  const maxLives = settings.assistMode ? 5 : 3;
  Object.assign(gameState, {
    character: data.character,
    level,
    score: finiteNumber(data.score, 0, 0, 999999999),
    coins: finiteNumber(data.coins, 0, 0, 999999),
    seeds: finiteNumber(data.seeds, 0, 0, 999999),
    // `gems` is an optional additive field: older version-3 saves default to 0.
    gems: finiteNumber(data.gems, 0, 0, 999999),
    lives: finiteNumber(data.lives, maxLives, 1, maxLives),
    maxLives,
    elapsedMs: finiteNumber(data.elapsedMs, 0, 0, 999999999),
    powerup: null,
    checkpoint: { level, x: data.x, y: data.y },
    collected: new Set(Array.isArray(data.collected)
      ? data.collected.filter(id => typeof id === 'string')
      : []),
    levelTimes: isRecord(data.levelTimes) ? { ...data.levelTimes } : {},
    started: true
  });
  return true;
}

export function hasContinue() {
  return getContinue() !== null;
}

export function clearContinue() {
  try { localStorage.removeItem(PREFIX + 'continue'); } catch { /* optional storage */ }
  notifySaveUpdated();
}

export function completeLevel(level, elapsedMs) {
  if (!isRecord(records.bestTimes)) records.bestTimes = {};
  const time = finiteNumber(Number(elapsedMs), 0, 0, 999999999);
  const previous = Number(records.bestTimes[level]);
  // A stored zero is still a real best time; the old `|| Infinity` treated it
  // as missing and allowed any later, slower run to overwrite it.
  const best = Number.isFinite(previous) && previous >= 0 ? previous : Infinity;
  if (time < best) {
    records.bestTimes[level] = time;
    write('bestTimes', records.bestTimes);
  }
  gameState.levelTimes[level] = time;
  records.unlockedLevel = Math.max(records.unlockedLevel, Math.min(5, level + 1));
  write('unlockedLevel', records.unlockedLevel);
  if (level < 5) {
    const next = getLevel(level + 1);
    saveCheckpoint(level + 1, next.spawn.x, next.spawn.y);
  } else clearContinue();
}

export function loseLife() {
  gameState.lives = Math.max(0, gameState.lives - 1);
  return gameState.lives;
}

export function resetRun() {
  gameState.started = false;
  gameState.powerup = null;
  gameState.checkpoint = null;
}

// Compatibility with older debug tooling and external embeds.
window.gameState = gameState;
window.gameSettings = settings;
window.gameSave = { hasContinue, getContinue, records };
