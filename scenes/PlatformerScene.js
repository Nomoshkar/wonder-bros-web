import * as Phaser from 'phaser';
import { GAME_W, GAME_H, TILE, DEPTH, PHYSICS } from '../utils/Constants.js';
import { getLevel } from '../config/levels.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { createBackdrop, addThemeDecor, updateBackdrop } from './Backdrop.js';
import { AudioManager } from '../utils/AudioManager.js';
import {
  gameState, settings, addScore, collect, saveCheckpoint,
  completeLevel, loseLife, records, clearContinue
} from '../utils/GameState.js';

const SOLID_STYLES = new Set(['grass', 'stone']);
const CELL_SIZE = 160;

export class PlatformerScene extends Phaser.Scene {
  constructor() { super('PlatformerScene'); }

  get reducedMotion() {
    return settings.reducedMotion
      || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  init(data) {
    this.levelId = Number(data?.level) || gameState.level || 1;
    this.level = getLevel(this.levelId);
    this.levelId = this.level.id;
    gameState.level = this.levelId;
    this.characterId = data?.character || gameState.character || 'mario';
    this.respawnData = data?.respawn ? gameState.checkpoint : null;
  }

  create() {
    this.transitioning = false;
    this.hurt = false;
    this.bossDefeated = !this.level.goal.requiresBoss;
    this.stompCombo = 0;
    this.lastStompAt = -1000;
    this.levelElapsed = 0;
    this.levelStartTime = this.time.now;
    this.lastHudUpdate = 0;
    this.lastActionAt = -1000;
    this.goalWarningAt = 0;
    this.nextPowerHintAt = 0;
    this.powerupToken = 0;
    this.coinStreak = 0;
    this.lastCoinAt = -1000;
    this.lastSlideDustAt = 0;
    this.doubleScoreUntil = 0;
    this.bossMusicActive = false;
    this.lastStarMode = false;
    // The old scene's delayed expiry timers die with its clock; do not carry a
    // phantom label into the next level or a checkpoint respawn.
    gameState.powerup = null;
    AudioManager.setStarMode(false);
    this.seenSigns = new Set();
    this.activatedCheckpoints = new Set();
    this.blocks = [];
    this.lavaImages = [];
    this.decorativeTweens = [];
    this.collectibles = [];
    this.projectiles = [];
    this.springs = [];
    this.springData = new Map();
    this.blooms = [];
    this.switches = [];
    this.gates = [];
    this.keySprites = [];
    this.updraftZones = [];
    this.crumbles = [];
    this.movers = [];
    this.worldWidth = this.level.width;
    this.theme = this.level.theme;
    this._scratch = [];
    this.lastBossHits = null;
    this.levelGemIds = (this.level.coins || [])
      .map((item, index) => item.kind === 'gem' ? `${this.levelId}:coin:${index}` : null)
      .filter(Boolean);
    this.levelSeedIds = (this.level.coins || [])
      .map((item, index) => item.kind === 'seed' ? `${this.levelId}:coin:${index}` : null)
      .filter(Boolean);

    this.physics.world.setBounds(0, -140, this.worldWidth, GAME_H + 420);
    this.physics.world.setBoundsCollision(true, true, true, false);
    this.physics.world.gravity.y = PHYSICS.GRAVITY_Y;
    // A scene launched from a paused game must not inherit a paused Arcade
    // world; otherwise the new level renders but never simulates.
    this.physics.world.resume();
    this.cameras.main.setBounds(0, 0, this.worldWidth, GAME_H);
    this.cameras.main.removeAllListeners('camerafadeoutcomplete');
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(350, 0, 0, 0);
    this.cameras.main.setZoom(1);

    this.palette = createBackdrop(this, this.theme, this.worldWidth);
    addThemeDecor(this, this.theme, this.worldWidth, this.palette, this.level);

    this.terrain = this.physics.add.staticGroup();
    this.oneWayPlatforms = this.physics.add.staticGroup();
    this.hazards = this.physics.add.staticGroup();
    this.springsGroup = this.physics.add.staticGroup();
    this.enemyGroup = this.physics.add.group();
    this.itemGroup = this.physics.add.group();
    this.projectileGroup = this.physics.add.group();
    this.keyGroup = this.physics.add.group();

    this.buildTerrain();
    this.buildHazards();
    this.buildCollectibles();
    this.buildBlocks();
    this.buildMovers();
    this.buildUpdrafts();
    this.buildBloomAndSwitches();
    this.buildCheckpoints();
    this.buildSigns();
    this.buildGoal();
    this.buildKeysAndGates();
    this.buildSprings();
    this.buildEnemies();
    this.buildSpatialIndex();

    const checkpoint = this.respawnData?.level === this.levelId ? this.respawnData : null;
    const spawn = checkpoint || this.level.spawn;
    if (checkpoint) {
      const activeCheckpoint = this.checkpoints.find(item =>
        Math.abs(item.x - checkpoint.x) < 2 && Math.abs(item.y - checkpoint.y) < 2);
      if (activeCheckpoint) {
        activeCheckpoint.active = true;
        activeCheckpoint.art.setTint(0x8cff8a);
        this.activatedCheckpoints.add(activeCheckpoint.index);
      }
    }
    this.player = new Player(this, spawn.x, spawn.y, this.characterId);
    this.player.spawnProtect?.(1500);
    this.buildPlayerShadow();
    if (this.characterId === 'daisy') this.player.petalGuard = true;
    this.physics.add.collider(this.player, this.terrain, this.onTerrainCollide, null, this);
    this.physics.add.collider(this.player, this.oneWayPlatforms, this.onOneWayCollide, this.canLandOnPlatform, this);
    this.physics.add.collider(this.player, this.springsGroup, this.onSpringCollide, this.canLandOnSpring, this);
    this.physics.add.collider(this.player, this.enemyGroup, this.onEnemyContact, null, this);
    this.physics.add.overlap(this.player, this.itemGroup, this.onItemContact, null, this);
    this.physics.add.overlap(this.player, this.keyGroup, this.onKeyContact, null, this);
    this.physics.add.overlap(this.player, this.hazards, this.onHazardContact, null, this);
    this.physics.add.overlap(this.player, this.projectileGroup, this.onProjectileContact, null, this);
    for (const checkpointItem of this.checkpoints) {
      this.physics.add.overlap(this.player, checkpointItem.zone, () => this.activateCheckpoint(checkpointItem), null, this);
    }
    for (const bloom of this.blooms) {
      if (bloom.zone) this.physics.add.overlap(this.player, bloom.zone, () => this.activateBloom(bloom), null, this);
    }
    for (const wonderSwitch of this.switches) {
      if (wonderSwitch.zone) this.physics.add.overlap(this.player, wonderSwitch.zone, () => this.activateSwitch(wonderSwitch), null, this);
    }
    for (const gate of this.gates) {
      if (gate.zone && !gate.opened) this.physics.add.overlap(this.player, gate.zone, () => this.tryOpenGate(gate), null, this);
    }
    this.physics.add.overlap(this.player, this.goalZone, () => this.touchGoal(), null, this);
    for (const mover of this.movers) {
      this.physics.add.collider(this.player, mover.sprite, this.onOneWayCollide, this.canLandOnPlatform, this);
    }
    // Process callback keeps pipes/flyers/ghosts/Podoboos from colliding with
    // solid terrain while walkers and shells still bounce off walls.
    this.physics.add.collider(this.enemyGroup, this.terrain, null, enemy => enemy.collidesTerrain, this);
    this.physics.add.collider(this.enemyGroup, this.oneWayPlatforms, null, this.canLandOnPlatform, this);
    for (const mover of this.movers) {
      this.physics.add.collider(this.enemyGroup, mover.sprite, null, this.canLandOnPlatform, this);
    }
    this.physics.add.overlap(this.enemyGroup, this.enemyGroup, this.onEnemyEnemyContact, null, this);
    this.physics.add.collider(this.itemGroup, this.terrain);
    this.physics.add.collider(this.itemGroup, this.oneWayPlatforms, null, this.canLandOnPlatform, this);
    for (const mover of this.movers) {
      this.physics.add.collider(this.itemGroup, mover.sprite, null, this.canLandOnPlatform, this);
    }
    this.physics.add.collider(this.projectileGroup, this.terrain, this.onProjectileTerrain,
      projectile => projectile.projectileType !== 'bubble', this);
    this.physics.add.collider(this.projectileGroup, this.oneWayPlatforms, this.onProjectileTerrain,
      projectile => projectile.projectileType === 'egg', this);
    this.physics.add.overlap(this.projectileGroup, this.enemyGroup, this.onFriendlyProjectileHit,
      (projectile, enemy) => !projectile.hostile && Boolean(enemy), this);

    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);
    this.cameras.main.setDeadzone(86, 46);
    this.cameras.main.setRoundPixels(true);
    this.camLook = 0;

    window.gameScene = this;
    window.gameInput.setActive(true);
    window.gameInput.clear();
    window.gameUI.showGame({ character: this.characterId, levelName: this.level.key });
    window.gameUI.showLevelCard(this.level.title, this.level.subtitle);
    window.gameUI.updateHUD(this.hudData());
    this.bossEnemy = this.enemyGroup.getChildren().find(enemy => enemy.kind === 'bowser') || null;
    if (this.bossEnemy) {
      window.gameUI.showBossBar?.({ name: 'Bowser', hits: this.bossEnemy.bossHits, maxHits: 3 });
    }
    if (this.levelId === 1 && !checkpoint) {
      const touch = window.matchMedia?.('(pointer: coarse)').matches;
      this.time.delayedCall(900, () => window.gameUI?.showToast(
        touch ? 'Hold ← → to move · Tap Jump to leap' : 'Move with ← → or A D · Jump with Space', 'hint'));
    }
    if (checkpoint) window.gameUI.showToast('Back at your checkpoint', 'checkpoint');
    AudioManager.music(this.level.music);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.gameInput.setActive(false);
      AudioManager.setStarMode(false);
      window.gameUI?.hideBossBar?.();
      if (window.gameScene === this) window.gameScene = null;
    });
  }

  // -------------------------------------------------------------------------
  // World construction
  // -------------------------------------------------------------------------

  buildTerrain() {
    for (const definition of this.level.terrain) {
      // Brick/question blocks are created by buildBlocks(), which gives them
      // their art metadata and a correctly sized body. Passing them through
      // buildSolid() would add an invisible default-sized body at (0, 0).
      if (definition.type === 'brick' || definition.type === 'question') continue;
      if (definition.style === 'pipe') this.buildPipe(definition);
      else if (definition.oneWay && definition.style === 'crumble') this.buildCrumble(definition);
      else if (definition.oneWay) this.buildPlatform(definition);
      else this.buildSolid(definition);
    }
  }

  addStaticBody(group, x, y, w, h) {
    const body = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0).setVisible(false);
    this.physics.add.existing(body, true);
    group.add(body);
    return body;
  }

  themedTexture(suffix, fallback) {
    const key = `tile_${this.theme}_${suffix}`;
    return this.textures.exists(key) ? key : fallback;
  }

  tileField(x, y, w, h, topTexture, fillTexture) {
    for (let tx = x; tx < x + w; tx += TILE) {
      this.add.image(tx + TILE / 2, y + TILE / 2, topTexture).setDepth(DEPTH.TERRAIN);
      for (let ty = y + TILE; ty < Math.min(y + h, GAME_H + 70); ty += TILE) {
        this.add.image(tx + TILE / 2, ty + TILE / 2, fillTexture).setDepth(DEPTH.TERRAIN);
      }
    }
  }

  buildSolid(definition) {
    const { x, y, w, h, style = 'stone' } = definition;
    if (!SOLID_STYLES.has(style)) return;
    this.addStaticBody(this.terrain, x, y, w, h);
    const top = this.themedTexture('top', style === 'grass' ? 'tile_grass' : 'tile_stone');
    const fill = this.themedTexture('fill', style === 'grass' ? 'tile_ground' : 'tile_stone');
    this.tileField(x, y, w, h, top, fill);
    if (y === 500 && style === 'grass') {
      // A dark earth lip makes pit edges readable at a glance.
      const edge = this.add.graphics().setDepth(DEPTH.TERRAIN + 1);
      edge.fillStyle(0x241428, 0.32);
      edge.fillRect(x, y + 36, 4, 56);
      edge.fillRect(x + w - 4, y + 36, 4, 56);
    }
  }

  buildPipe(definition) {
    const { x, y, w, h } = definition;
    this.addStaticBody(this.terrain, x, y - h, w, h);
    const topKey = this.themedTexture('pipe_top', 'tile_pipe_top');
    const bodyKey = this.themedTexture('pipe_body', 'tile_pipe_body');
    this.add.image(x + w / 2, y - h + 20, topKey).setDepth(DEPTH.TERRAIN);
    for (let py = y - h + 40; py < y; py += 40) {
      this.add.image(x + w / 2, py + 20, bodyKey).setDepth(DEPTH.TERRAIN);
    }
  }

  buildPlatform(definition) {
    const { x, y, w, style = 'cloud' } = definition;
    this.addStaticBody(this.oneWayPlatforms, x, y, w, 14);
    const texture = this.themedTexture(style === 'stone' ? 'stone' : 'cloud', 'tile_cloud');
    for (let px = x; px < x + w; px += TILE) {
      this.add.image(px + TILE / 2, y + 8, texture).setDepth(DEPTH.TERRAIN);
    }
  }

  buildCrumble(definition) {
    const { x, y, w } = definition;
    const staticObj = this.addStaticBody(this.oneWayPlatforms, x, y, w, 14);
    const texture = this.themedTexture('crumble', 'tile_cloud');
    const artImages = [];
    for (let px = x; px < x + w; px += TILE) {
      const image = this.add.image(px + TILE / 2, y + 8, texture).setDepth(DEPTH.TERRAIN);
      artImages.push(image);
    }
    const crumble = { definition, staticObj, artImages, state: 'idle', respawnAt: 0, baseX: x, baseY: y };
    staticObj.crumbleData = crumble;
    this.crumbles.push(crumble);
  }

  buildHazards() {
    for (const definition of this.level.hazards || []) {
      const { x, y, w, h, type } = definition;
      const hazard = this.addStaticBody(this.hazards, x, y, w, h);
      hazard.hazardType = type;
      if (type === 'water') {
        // Layered Canvas-friendly colour bands (Graphics gradients are WebGL-only).
        this.add.rectangle(x + w / 2, y + 34, w, 68, 0x0d4a72, 0.92).setDepth(DEPTH.DECOR);
        this.add.rectangle(x + w / 2, y + 22, w, 44, 0x1c82ab, 0.9).setDepth(DEPTH.DECOR + 0.2);
        this.add.rectangle(x + w / 2, y + 8, w, 16, 0x53cbe0, 0.85).setDepth(DEPTH.DECOR + 0.4);
        this.add.rectangle(x + w / 2, y + 3, w, 6, 0xbdf5ff, 0.7).setDepth(DEPTH.DECOR + 0.6);
        const waves = this.add.graphics().setDepth(DEPTH.DECOR + 0.8);
        waves.lineStyle(4, 0xd9fbff, 0.85);
        for (let wx = x; wx < x + w; wx += 80) {
          waves.beginPath();
          waves.moveTo(wx, y + 5);
          waves.lineTo(wx + 20, y - 3);
          waves.lineTo(wx + 40, y + 5);
          waves.lineTo(wx + 60, y - 3);
          waves.lineTo(wx + 80, y + 5);
          waves.strokePath();
        }
        const shimmer = this.tweens.add({ targets: waves, alpha: { from: 0.65, to: 1 }, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        if (this.reducedMotion) shimmer.pause();
        this.decorativeTweens.push(shimmer);
      } else {
        // Molten lava with a glowing surface band.
        this.add.rectangle(x + w / 2, y + 14, w, 20, 0xffb23a, 0.55).setDepth(DEPTH.DECOR + 0.5);
        for (let lx = x; lx < x + w; lx += TILE) {
          const lava = this.add.image(lx + TILE / 2, y + TILE / 2, 'tile_lava').setDepth(DEPTH.DECOR);
          this.lavaImages.push(lava);
          const shimmer = this.tweens.add({ targets: lava, alpha: { from: 0.82, to: 1 }, duration: 650, yoyo: true, repeat: -1 });
          if (this.reducedMotion) {
            shimmer.pause();
            lava.setAlpha(1);
          }
          this.decorativeTweens.push(shimmer);
        }
      }
    }
  }

  buildCollectibles() {
    (this.level.coins || []).forEach((definition, index) => {
      const id = `${this.levelId}:coin:${index}`;
      if (gameState.collected.has(id)) return;
      const kind = definition.kind || 'coin';
      const item = this.physics.add.sprite(definition.x, definition.y, `item_${kind}`)
        .setScale(kind === 'gem' ? 0.56 : 0.5).setDepth(DEPTH.ITEMS);
      item.body.setAllowGravity(false).setImmovable(true);
      const radius = kind === 'seed' ? 26 : kind === 'gem' ? 24 : 22;
      const offset = kind === 'seed' ? 6 : kind === 'gem' ? 8 : 10;
      item.body.setCircle(radius, offset, offset);
      item.collectId = id;
      item.collectKind = kind === 'seed' ? 'seed' : kind === 'gem' ? 'gem' : 'coin';
      item.baseY = definition.y;
      item.phase = index * 0.7;
      this.itemGroup.add(item);
      this.collectibles.push(item);
    });
  }

  buildBlocks() {
    (this.level.terrain || []).filter(definition => definition.type === 'brick' || definition.type === 'question').forEach((definition, index) => {
      const { x, y, type, contents } = definition;
      const body = this.addStaticBody(this.terrain, x, y, TILE, TILE);
      const artKey = type === 'question'
        ? this.themedTexture('question', 'tile_question')
        : this.themedTexture('brick', 'tile_brick');
      const art = this.add.image(x + TILE / 2, y + TILE / 2, artKey).setDepth(DEPTH.TERRAIN);
      const id = `${this.levelId}:block:${index}`;
      const powerId = type === 'question' && contents !== 'coin' ? `${this.levelId}:blockpower:${index}` : null;
      const collectId = type === 'question' && contents === 'coin' ? `${this.levelId}:blockcoin:${id}` : null;
      const consumed = Boolean((powerId && gameState.collected.has(powerId))
        || (collectId && gameState.collected.has(collectId)));
      const block = { body, art, type, contents, used: consumed, broken: false, id, powerId, collectId };
      body.blockData = block;
      this.blocks.push(block);
      if (consumed) art.setTexture(this.themedTexture('used', 'tile_used'));
      if (type === 'question' && !consumed) {
        const pulse = this.tweens.add({ targets: art, scaleX: 1.035, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        if (this.reducedMotion) pulse.pause();
        this.decorativeTweens.push(pulse);
      }
    });
  }

  buildMovers() {
    this.movers = [];
    for (const definition of this.level.movers || []) {
      const style = definition.style === 'stone' ? 'stone' : 'cloud';
      const texture = this.themedTexture(style, 'tile_cloud');
      const width = definition.w || 120;
      const sprite = this.physics.add.sprite(definition.x + width / 2, definition.y, texture)
        .setOrigin(0.5, 0.5).setScale(width / TILE, 1).setDepth(DEPTH.TERRAIN);
      sprite.body.setAllowGravity(false).setImmovable(true);
      sprite.body.setSize(TILE, 14, false);
      sprite.body.setOffset(0, 1);
      const mover = {
        ...definition, w: width, sprite,
        originX: sprite.x, originY: sprite.y,
        phase: definition.phase || 0,
        prevX: sprite.x, prevY: sprite.y, prevTop: definition.y - 7
      };
      this.movers.push(mover);
    }
  }

  buildUpdrafts() {
    this.updraftZones = [];
    for (const definition of this.level.updrafts || []) {
      const { x, y, w, h } = definition;
      const sprite = this.add.tileSprite(x + w / 2, y + h / 2, w, h, 'fx_updraft')
        .setDepth(DEPTH.DECOR + 1).setAlpha(0.75);
      this.updraftZones.push({ ...definition, sprite });
    }
  }

  buildBloomAndSwitches() {
    this.blooms = [];
    (this.level.blooms || []).forEach((definition, index) => {
      const id = `${this.levelId}:bloom:${index}`;
      const harvested = gameState.collected.has(id);
      const art = this.add.image(definition.x, definition.y + 2, 'decor_bloom')
        .setOrigin(0.5, 0.972).setDepth(DEPTH.DECOR - 1);
      const bloom = { ...definition, index, id, art, zone: null, activated: harvested };
      if (harvested) {
        art.setAlpha(0.45);
      } else {
        const glow = this.tweens.add({ targets: art, scaleX: 1.04, scaleY: 0.98, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        if (this.reducedMotion) glow.pause();
        this.decorativeTweens.push(glow);
        const zone = this.add.zone(definition.x, definition.y - 44, 76, 88);
        this.physics.add.existing(zone, true);
        bloom.zone = zone;
      }
      this.blooms.push(bloom);
    });
    this.switches = [];
    (this.level.switches || []).forEach((definition, index) => {
      const id = `${this.levelId}:switch:${index}`;
      const used = gameState.collected.has(id);
      const art = this.add.image(definition.x, definition.y + 2, 'decor_switch')
        .setOrigin(0.5, 0.962).setDepth(DEPTH.DECOR - 1);
      const wonderSwitch = { ...definition, index, id, art, zone: null, used };
      if (used) {
        art.setAlpha(0.6).setTint(0x7fa8ff).setScale(1, 0.78);
      } else {
        const glow = this.tweens.add({ targets: art, alpha: { from: 0.86, to: 1 }, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        if (this.reducedMotion) glow.pause();
        this.decorativeTweens.push(glow);
        const zone = this.add.zone(definition.x, definition.y - 28, 62, 62);
        this.physics.add.existing(zone, true);
        wonderSwitch.zone = zone;
      }
      this.switches.push(wonderSwitch);
    });
  }

  buildCheckpoints() {
    this.checkpoints = [];
    for (const [index, definition] of (this.level.checkpoints || []).entries()) {
      // The painted base stops slightly above the canvas edge; sink that
      // transparent foot behind the terrain so the prop does not hover.
      const art = this.add.image(definition.x, definition.y, 'decor_checkpoint').setOrigin(0.5, 0.972).setDepth(DEPTH.DECOR);
      const zone = this.add.zone(definition.x, definition.y - 36, 60, 72);
      this.physics.add.existing(zone, true);
      const checkpoint = { ...definition, art, zone, active: false, index };
      zone.checkpointData = checkpoint;
      this.checkpoints.push(checkpoint);
    }
  }

  buildSigns() {
    this.signs = (this.level.signs || []).map(definition => {
      const art = this.add.image(definition.x, definition.y, 'decor_sign').setOrigin(0.5, 0.964).setDepth(DEPTH.DECOR);
      return { ...definition, art };
    });
  }

  buildGoal() {
    const { x, y } = this.level.goal;
    const goalKey = this.textures.exists(`decor_goal_${this.theme}`) ? `decor_goal_${this.theme}` : 'decor_goal';
    // Soft beacon glow behind the flag.
    const beacon = this.add.ellipse(x, y - 74, 74, 150, this.palette.light || 0xfff2b8, 0.14).setDepth(DEPTH.DECOR - 2);
    const glow = this.tweens.add({ targets: beacon, alpha: { from: 0.1, to: 0.24 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (this.reducedMotion) glow.pause();
    this.decorativeTweens.push(glow);
    this.goalFlag = this.add.image(x, y, goalKey).setOrigin(0.5, 0.981).setDepth(DEPTH.DECOR);
    const zone = this.add.zone(x, y - 80, 65, 160);
    this.physics.add.existing(zone, true);
    this.goalZone = zone;
    if (this.levelId === 5) {
      // Keep the 240px castle inside the right edge of the camera bounds.
      const castleX = Math.min(x + 150, this.worldWidth - 130);
      this.castle = this.add.image(castleX, y, 'decor_castle').setOrigin(0.5, 0.96).setDepth(DEPTH.DECOR - 1);
    }
  }

  buildKeysAndGates() {
    this.keySprites = [];
    this.gates = [];
    (this.level.keys || []).forEach((definition, index) => {
      const keyId = `${this.levelId}:key:${index}`;
      if (gameState.collected.has(keyId)) return;
      const key = this.physics.add.sprite(definition.x, definition.y, 'item_key')
        .setScale(0.55).setDepth(DEPTH.ITEMS);
      key.body.setAllowGravity(false).setImmovable(true);
      key.body.setCircle(22, 10, 10);
      key.keyId = keyId;
      key.baseY = definition.y;
      key.phase = index * 0.9;
      this.keyGroup.add(key);
      key.body.setAllowGravity(false).setImmovable(true);
      this.keySprites.push(key);
    });
    (this.level.gates || []).forEach((definition, index) => {
      const gateId = `${this.levelId}:gate:${index}`;
      if (gameState.collected.has(gateId)) return;
      const { x, y } = definition;
      const w = definition.w || 44;
      const h = definition.h || 120;
      const solid = this.addStaticBody(this.terrain, x - w / 2, y - h, w, h);
      const art = this.add.image(x, y + 2, 'decor_gate').setOrigin(0.5, 0.985).setDepth(DEPTH.TERRAIN + 2);
      art.setDisplaySize(w + 14, h + 8);
      const zone = this.add.zone(x, y - h / 2, w + 44, h + 20);
      this.physics.add.existing(zone, true);
      const gate = { ...definition, index, id: gateId, w, h, key: definition.key ?? 0, solid, art, zone, opened: false, warnAt: -1000 };
      this.gates.push(gate);
    });
  }

  buildSprings() {
    this.springs = [];
    this.springData = new Map();
    (this.level.springs || []).forEach((definition, index) => {
      const art = this.add.image(definition.x, definition.y, 'tile_spring')
        .setOrigin(0.5, 1).setScale(0.9).setDepth(DEPTH.TERRAIN + 1);
      const bodyObj = this.add.rectangle(definition.x, definition.y - 20, 48, 20, 0xffffff, 0).setVisible(false);
      this.physics.add.existing(bodyObj, true);
      this.springsGroup.add(bodyObj);
      const data = { ...definition, index, art, body: bodyObj };
      bodyObj.springData = data;
      this.springs.push(data);
      this.springData.set(bodyObj, data);
    });
  }

  buildEnemies() {
    for (const definition of this.level.enemies) {
      this.spawnEnemy(definition.kind, definition.x, definition.y, definition.options);
    }
  }

  spawnEnemy(kind, x, y, options = {}) {
    if (!this.textures.exists(`enemy_${kind}`)) return null;
    const enemy = new Enemy(this, kind, x, y, options);
    this.enemyGroup.add(enemy);
    return enemy;
  }

  // -------------------------------------------------------------------------
  // Spatial index for solids / one-way platforms
  // -------------------------------------------------------------------------

  buildSpatialIndex() {
    this.cellSize = CELL_SIZE;
    this.solidCells = new Map();
    this.oneWayCells = new Map();
    const indexBody = (cells, obj) => {
      const body = obj?.body;
      if (!body) return;
      const cs = CELL_SIZE;
      const x0 = Math.floor((body.left - 2) / cs);
      const x1 = Math.floor((body.right + 2) / cs);
      const y0 = Math.floor((body.top - 2) / cs);
      const y1 = Math.floor((body.bottom + 2) / cs);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const key = `${cx}:${cy}`;
          let bucket = cells.get(key);
          if (!bucket) { bucket = []; cells.set(key, bucket); }
          bucket.push(obj);
        }
      }
    };
    for (const obj of this.terrain.getChildren()) indexBody(this.solidCells, obj);
    for (const obj of this.oneWayPlatforms.getChildren()) indexBody(this.oneWayCells, obj);
    this._queryId = (this._queryId || 0) + 1;
  }

  queryBodies(cells, left, top, right, bottom, out = []) {
    out.length = 0;
    if (!cells) return out;
    const cs = CELL_SIZE;
    const x0 = Math.floor(left / cs), x1 = Math.floor(right / cs);
    const y0 = Math.floor(top / cs), y1 = Math.floor(bottom / cs);
    const id = (this._queryId = (this._queryId || 0) + 1);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = cells.get(`${cx}:${cy}`);
        if (!bucket) continue;
        for (const obj of bucket) {
          if (!obj || obj._qi === id) continue;
          obj._qi = id;
          const body = obj.body;
          if (!obj.active || !body || body.enable === false) continue;
          out.push(obj);
        }
      }
    }
    return out;
  }

  queryTerrain(left, top, right, bottom, out = []) {
    return this.queryBodies(this.solidCells, left, top, right, bottom, out);
  }

  isSolidAt(x, y) {
    if (!this.solidCells) {
      return this.terrain.getChildren().some(object => object.body && object.body.enable !== false &&
        x >= object.body.left && x <= object.body.right && y >= object.body.top && y <= object.body.bottom);
    }
    const cs = CELL_SIZE;
    const bucket = this.solidCells.get(`${Math.floor(x / cs)}:${Math.floor(y / cs)}`);
    if (!bucket) return false;
    for (const object of bucket) {
      const body = object.body;
      if (!object.active || !body || body.enable === false) continue;
      if (x >= body.left - 0.5 && x <= body.right + 0.5 && y >= body.top - 0.5 && y <= body.bottom + 0.5) return true;
    }
    return false;
  }

  isPlatformAt(x, y) {
    if (this.oneWayCells) {
      const cs = CELL_SIZE;
      const seen = this._platformSeen || (this._platformSeen = new Set());
      seen.clear();
      const x0 = Math.floor((x - 4) / cs), x1 = Math.floor((x + 4) / cs);
      const y0 = Math.floor((y - 12) / cs), y1 = Math.floor((y + 12) / cs);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const bucket = this.oneWayCells.get(`${cx}:${cy}`);
          if (!bucket) continue;
          for (const object of bucket) {
            if (seen.has(object)) continue;
            seen.add(object);
            const body = object.body;
            if (!object.active || !body || body.enable === false) continue;
            if (x >= body.left && x <= body.right && y >= body.top - 3 && y <= body.bottom + 10) return true;
          }
        }
      }
    }
    for (const mover of this.movers) {
      const body = mover?.sprite?.body;
      if (body && x >= body.left && x <= body.right && y >= body.top - 3 && y <= body.bottom + 10) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Collision callbacks & movement helpers
  // -------------------------------------------------------------------------

  onTerrainCollide(player, terrain) {
    if (terrain.blockData) this.hitBlock(player, terrain.blockData);
  }

  canLandOnPlatform(player, platform) {
    if (this.time.now < player.dropThroughUntil) return false;
    const body = player.body;
    const top = platform.body.top;
    return body.velocity.y >= -20 && body.prev.y + body.height <= top + 10;
  }

  canLandOnSpring(player, spring) {
    const body = player.body;
    return body.velocity.y >= -30 && body.prev.y + body.height <= spring.body.top + 16;
  }

  onOneWayCollide(player, platform) {
    player.grounded = true;
    player.coyoteUntil = this.time.now + PHYSICS.COYOTE_MS;
  }

  onSpringCollide(player, springBody) {
    if (this.transitioning || this.hurt) return;
    const data = this.springData.get(springBody);
    if (!data) return;
    player.body.velocity.y = PHYSICS.SPRING_VELOCITY;
    player.grounded = false;
    player.coyoteUntil = 0;
    player.hasDoubleJumped = false;
    player.jumpBufferedUntil = 0;
    player.groundPounding = false;
    player.risingVelocity = PHYSICS.SPRING_VELOCITY;
    if (data.art?.active) {
      this.tweens.killTweensOf(data.art);
      data.art.setScale(0.9, 0.72);
      this.tweens.add({ targets: data.art, scaleY: 1.08, duration: 150, yoyo: true, ease: 'Back.easeOut',
        onComplete: () => { if (data.art?.active) data.art.setScale(0.9); } });
    }
    this.burst(data.x, data.y - 26, 'cyan', this.reducedMotion ? 4 : 10, 130);
    this.floatText(data.x, data.y - 52, 'Boing!', '#9ff3ff');
    AudioManager.sfx('spring');
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(60, 0.003);
    window.gameUI?.updateHUD?.(this.hudData());
    void player;
  }

  hasPlatformBelow(player) {
    const feet = player.feetY;
    if (this.oneWayCells) {
      const candidates = this.queryBodies(this.oneWayCells, player.x - 12, feet - 6, player.x + 12, feet + 38, this._scratch);
      for (const object of candidates) {
        const body = object.body;
        if (!body || body.enable === false) continue;
        if (player.x > body.left - 8 && player.x < body.right + 8 &&
            body.top >= feet - 3 && body.top < feet + 34) return true;
      }
    } else {
      for (const platform of [...this.oneWayPlatforms.getChildren(), ...this.movers.map(mover => mover.sprite)]) {
        if (platform.body && player.x > platform.body.left - 8 && player.x < platform.body.right + 8 &&
            platform.body.top >= feet - 3 && platform.body.top < feet + 34) return true;
      }
    }
    for (const mover of this.movers) {
      const body = mover.sprite?.body;
      if (body && player.x > body.left - 8 && player.x < body.right + 8 &&
          body.top >= feet - 3 && body.top < feet + 34) return true;
    }
    return false;
  }

  anySolidOverlap(rect) {
    const candidates = this.queryTerrain(rect.x, rect.y, rect.right, rect.bottom, []);
    for (const object of candidates) {
      const body = object.body;
      if (body && body.enable !== false && Phaser.Geom.Intersects.RectangleToRectangle(rect, body)) return true;
    }
    return false;
  }

  tryStepUp(player, direction) {
    const body = player.body;
    const aheadX = direction > 0 ? body.right + 4 : body.left - 4;
    const candidates = this.queryTerrain(aheadX - 4, body.bottom - 18, aheadX + 4, body.bottom + 2, []);
    const candidate = candidates.find(object => {
      if (!object.body) return false;
      const top = object.body.top;
      return aheadX >= object.body.left && aheadX <= object.body.right &&
        top < body.bottom - 2 && top >= body.bottom - 14;
    });
    if (!candidate) return false;
    const step = body.bottom - candidate.body.top;
    const destination = new Phaser.Geom.Rectangle(body.x + direction * 4, body.y - step - 2, body.width, body.height);
    if (this.anySolidOverlap(destination)) return false;
    // Arcade has already resolved this frame's collisions and will copy body
    // positions back onto sprites in POST_UPDATE, so move the body directly.
    body.position.x += direction * 4;
    body.position.y -= step + 2;
    body.updateCenter?.();
    body.blocked.left = body.blocked.right = false;
    return true;
  }

  /** Nudge a rising hero sideways around a block corner they barely clipped. */
  tryCornerCorrect(player, direction) {
    const body = player.body;
    const top = body.top;
    const left = body.left;
    const right = body.right;
    const candidates = this.queryTerrain(left - 20, top - 6, right + 20, top + 22, []);
    let best = null;
    for (const object of candidates) {
      const blockBody = object.body;
      if (!blockBody || blockBody.enable === false) continue;
      if (blockBody.bottom < top - 3 || blockBody.bottom > top + 18) continue;
      if (direction > 0 && blockBody.left > left + body.width * 0.45 && blockBody.left < right) {
        const shift = right - blockBody.left + 1.5;
        if (shift <= 18 && (!best || shift < Math.abs(best.shift))) best = { shift: -shift };
      } else if (direction < 0 && blockBody.right < right - body.width * 0.45 && blockBody.right > left) {
        const shift = blockBody.right - left + 1.5;
        if (shift <= 18 && (!best || shift < Math.abs(best.shift))) best = { shift };
      }
    }
    if (!best) return false;
    const destination = new Phaser.Geom.Rectangle(left + best.shift, top - 2, body.width, body.height);
    if (this.anySolidOverlap(destination)) return false;
    body.position.x += best.shift;
    body.updateCenter?.();
    return true;
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  update(time, delta) {
    if (!this.player?.active || this.transitioning || this.hurt) return;
    const dt = Math.min(delta, 50);
    this.levelElapsed += dt;
    gameState.elapsedMs += dt;
    this.player.control(window.gameInput, time, dt);
    if (window.gameInput.isDown('action') && (this.player.canShoot || this.player.canThrowIce) && time - this.lastActionAt > 320) {
      this.onPlayerAction(this.player);
    }
    this.updateMovers(time, dt);
    this.updateUpdrafts(time, dt);
    this.updateCrumbles(time);
    this.enemyGroup.getChildren().forEach(enemy => enemy?.active && enemy.update(time, dt, this.player));
    this.updateCollectibles(time, dt);
    this.updateKeys(time);
    this.updateProjectiles(time, dt);
    this.updateSigns();
    this.updateBossAndStar();
    this.updateCamera(time, dt);
    this.updateWorldSafety();
    updateBackdrop(this);

    if (this.player.isSliding && this.time.now - this.lastSlideDustAt > 80) {
      this.lastSlideDustAt = this.time.now;
      this.burst(this.player.x - this.player.facing * 14, this.player.feetY - 4, 'white', this.reducedMotion ? 1 : 3, 55);
    }
    if (time - this.lastHudUpdate > 200) {
      window.gameUI.updateHUD(this.hudData());
      this.lastHudUpdate = time;
    }
  }

  updateCamera(time, dt) {
    // Gentle look-ahead in the facing direction for a smoother, less stiff view.
    const facingLead = (this.player.facing || 1) * 58 + Phaser.Math.Clamp(this.player.body.velocity.x * 0.07, -34, 34);
    this.camLook = Phaser.Math.Linear(this.camLook || 0, facingLead, Math.min(1, (dt / 1000) * 2.2));
    this.cameras.main.setFollowOffset(-this.camLook, 0);
  }

  updateBossAndStar() {
    const starring = Boolean(this.player?.isStar);
    if (starring !== this.lastStarMode) {
      this.lastStarMode = starring;
      AudioManager.setStarMode(starring);
    }
    if (this.bossEnemy && this.bossEnemy.active && !this.bossDefeated) {
      if (this.bossEnemy.activated && !this.bossMusicActive) {
        this.bossMusicActive = true;
        AudioManager.music('boss');
        window.gameUI?.showBossBar?.({ name: 'Bowser', hits: this.bossEnemy.bossHits, maxHits: 3 });
      }
    }
  }

  updateMovers(time, dt) {
    // Fixed-step Arcade Physics occasionally skips a step on a render frame.
    // On those frames bodies are reset from sprites and POST_UPDATE is skipped,
    // so move lifts and carry riders only when a physics step actually ran.
    if (!this.physics.world.stepsLastFrame) return;
    for (const mover of this.movers) {
      const sprite = mover.sprite;
      if (!sprite?.body) continue;
      const body = sprite.body;
      const prevX = mover.prevX ?? sprite.x;
      const prevY = mover.prevY ?? sprite.y;
      const prevTop = body.top;
      const prevLeft = body.left;
      const prevRight = body.right;
      const omega = Math.PI * 2 / mover.period;
      const t = time + (mover.phase || 0) * mover.period;
      const targetX = mover.originX + Math.sin(t * omega) * (mover.dx || 0);
      const targetY = mover.originY + Math.sin(t * omega) * (mover.dy || 0);
      const deltaX = targetX - prevX;
      const deltaY = targetY - prevY;
      // Move the BODY directly: Arcade POST_UPDATE adds (position - prevFrame)
      // to the sprite, so calling setPosition + updateFromGameObject here would
      // double-apply the delta and make the lift jitter every frame.
      body.position.x = targetX - mover.w / 2;
      body.position.y = targetY - 7;
      body.updateCenter?.();
      if (Math.abs(deltaX) > 0.001 || Math.abs(deltaY) > 0.001) {
        // Riders are carried by the platform's motion so lifts feel solid.
        this.carryRiders(prevTop, prevLeft, prevRight, deltaX, deltaY);
      }
      mover.prevX = targetX;
      mover.prevY = targetY;
      mover.prevTop = targetY - 7;
    }
    void dt;
  }

  carryRiders(prevTop, prevLeft, prevRight, deltaX, deltaY) {
    // Physics has already resolved this frame's collision, so move rider BODIES
    // directly; Arcade's POST_UPDATE sync writes the corrected position back to
    // each sprite (calling updateFromGameObject here would clobber it).
    const carry = rider => {
      const body = rider?.body;
      if (!body || !rider.active) return;
      // Jumping heroes pass up through one-way lifts untouched.
      if (body.velocity.y < -20) return;
      const gap = body.bottom - prevTop;
      if (gap < -10 || gap > 10) return;
      if (body.right < prevLeft - 2 || body.left > prevRight + 2) return;
      body.position.x += deltaX;
      body.position.y += deltaY;
      body.updateCenter?.();
    };
    if (this.player?.active) carry(this.player);
    for (const enemy of this.enemyGroup.getChildren()) {
      if (!enemy?.active || enemy.defeated) continue;
      if (enemy.kind === 'podoboo' || enemy.kind === 'piranha' || enemy.kind === 'boo' || enemy.kind === 'lakitu' || enemy.kind === 'cheep' || enemy.kind === 'blooper') continue;
      carry(enemy);
    }
    for (const item of this.itemGroup.getChildren()) {
      if (item?.active && item.body?.allowGravity) carry(item);
    }
  }

  updateUpdrafts(time, dt) {
    const reduced = this.reducedMotion;
    for (const zone of this.updraftZones) {
      if (zone.sprite?.active) {
        if (!reduced) zone.sprite.tilePositionY -= dt * 0.22;
        zone.sprite.setAlpha(0.68 + Math.sin(time * 0.004 + zone.x) * 0.12);
      }
      const body = this.player.body;
      if (body.right > zone.x && body.left < zone.x + zone.w && body.bottom > zone.y && body.top < zone.y + zone.h) {
        if (body.velocity.y > PHYSICS.UPDRAFT_MAX_RISE) {
          body.velocity.y = Math.max(PHYSICS.UPDRAFT_MAX_RISE, body.velocity.y - PHYSICS.UPDRAFT_STRENGTH * (dt / 1000));
        }
        if (this.player.groundPounding) this.player.groundPounding = false;
        this.player.grounded = false;
        this.player.hasDoubleJumped = false;
      }
    }
  }

  updateCrumbles(time) {
    for (const crumble of this.crumbles) {
      const body = crumble.staticObj?.body;
      if (!body) continue;
      if (crumble.state === 'idle') {
        const playerBody = this.player.body;
        const standing = playerBody.right > body.left && playerBody.left < body.right &&
          Math.abs(playerBody.bottom - body.top) <= 5 && (this.player.grounded || playerBody.velocity.y >= -5);
        if (standing) {
          crumble.state = 'shaking';
          crumble.artImages.forEach((image, index) => {
            this.tweens.add({ targets: image, x: image.x + (index % 2 ? 2.5 : -2.5), duration: 65, yoyo: true, repeat: 3 });
          });
          AudioManager.sfx('bump', { pitch: 1.25 });
          this.time.delayedCall(PHYSICS.CRUMBLE_SHAKE_MS, () => {
            if (!this.sys?.isActive?.() || crumble.state !== 'shaking') return;
            crumble.state = 'gone';
            body.enable = false;
            crumble.respawnAt = this.time.now + PHYSICS.CRUMBLE_RESPAWN_MS;
            this.burst(crumble.baseX + (crumble.definition.w / 2), crumble.baseY + 8, 'white', this.reducedMotion ? 3 : 8, 70);
            crumble.artImages.forEach(image => {
              const baseY = image.y;
              this.tweens.add({ targets: image, y: baseY + 54, alpha: 0, duration: 420, ease: 'Quad.easeIn',
                onComplete: () => { image.y = baseY; } });
            });
          });
        }
      } else if (crumble.state === 'gone' && time >= crumble.respawnAt) {
        crumble.state = 'idle';
        body.enable = true;
        crumble.artImages.forEach(image => {
          image.setAlpha(1).setAngle(0);
        });
        this.burst(crumble.baseX + (crumble.definition.w / 2), crumble.baseY + 8, 'cyan', this.reducedMotion ? 2 : 5, 50);
      }
    }
  }

  updateCollectibles(time, delta) {
    for (let index = this.collectibles.length - 1; index >= 0; index--) {
      const item = this.collectibles[index];
      if (!item || !item.active) { this.collectibles.splice(index, 1); continue; }
      const targetY = this.player.y - 30;
      const distance = Phaser.Math.Distance.Between(item.x, item.y, this.player.x, targetY);
      const magnetizing = Boolean(this.player.magnetRange) && distance < this.player.magnetRange;
      if (!this.reducedMotion) {
        // Do not pin the item to its bob row while it is being pulled: the
        // body sync would erase the vertical magnet movement every frame.
        if (!magnetizing) item.y = item.baseY + Math.sin(time * 0.004 + item.phase) * 4;
        if (item.collectKind === 'coin') item.scaleX = 0.5 * (0.22 + Math.abs(Math.cos(time * 0.004 + item.phase)) * 0.78);
        else if (item.collectKind === 'gem') {
          item.rotation = Math.sin(time * 0.0025 + item.phase) * 0.18;
          item.scaleX = 0.56 * (0.92 + Math.abs(Math.cos(time * 0.003 + item.phase)) * 0.12);
          item.scaleY = 0.56 * (0.92 + Math.abs(Math.sin(time * 0.003 + item.phase)) * 0.12);
        }
      }
      if (magnetizing) {
        const angle = Phaser.Math.Angle.Between(item.x, item.y, this.player.x, targetY);
        item.body.setVelocity(Math.cos(angle) * 330, Math.sin(angle) * 330);
      } else item.body.setVelocity(0, 0);
      const reach = item.collectKind === 'seed' || item.collectKind === 'gem' ? 29 : 23;
      if (distance < reach) this.collectItem(item);
    }
    void delta;
  }

  updateKeys(time) {
    for (let index = this.keySprites.length - 1; index >= 0; index--) {
      const key = this.keySprites[index];
      if (!key || !key.active) { this.keySprites.splice(index, 1); continue; }
      if (!this.reducedMotion) {
        key.y = key.baseY + Math.sin(time * 0.0045 + key.phase) * 5;
        key.rotation = Math.sin(time * 0.0028 + key.phase) * 0.16;
      }
    }
  }

  updateProjectiles(time, delta) {
    for (let index = this.projectiles.length - 1; index >= 0; index--) {
      const projectile = this.projectiles[index];
      if (!projectile || !projectile.active) {
        this.projectiles.splice(index, 1);
        continue;
      }
      if (projectile.projectileType === 'bubble') {
        projectile.body.velocity.y = -95 + Math.sin(time * 0.012 + projectile.phase) * 30;
      }
      if (projectile.projectileType === 'spark') projectile.rotation += delta * 0.012;
      if (projectile.projectileType === 'egg') projectile.rotation = Phaser.Math.Clamp(projectile.body.velocity.x / 60, -0.5, 0.5);
      if (time > projectile.expiresAt) {
        this.burst(projectile.x, projectile.y, projectile.projectileType === 'bubble' ? 'cyan' : 'orange', 5, 55);
        projectile.destroy();
        this.projectiles.splice(index, 1);
      }
    }
  }

  updateSigns() {
    for (const sign of this.signs) {
      if (!this.seenSigns.has(sign.text) && Math.abs(this.player.x - sign.x) < 85) {
        this.seenSigns.add(sign.text);
        window.gameUI.showToast(sign.text.replace(/\n/g, ' · '), 'hint', 3200);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Spring / key / gate / bloom / switch interactions
  // -------------------------------------------------------------------------

  onKeyContact(player, key) {
    if (!key?.active || this.transitioning || this.hurt) return;
    if (!collect(key.keyId, 'key')) { key.destroy(); return; }
    AudioManager.sfx('key');
    this.burst(key.x, key.y, 'gold', this.reducedMotion ? 4 : 12, 110);
    this.floatText(key.x, key.y - 26, '+50', '#ffe58a');
    window.gameUI.showToast('Key found! Open the vault gate.', 'checkpoint', 2600);
    const index = this.keySprites.indexOf(key);
    if (index >= 0) this.keySprites.splice(index, 1);
    key.destroy();
    window.gameUI.updateHUD(this.hudData());
  }

  tryOpenGate(gate) {
    if (!gate || gate.opened || this.transitioning || this.hurt) return;
    const keyId = `${this.levelId}:key:${gate.key}`;
    if (gameState.collected.has(keyId)) {
      this.openGate(gate);
    } else if (this.time.now - gate.warnAt > 1800) {
      gate.warnAt = this.time.now;
      window.gameUI.showToast('Find the key to open this vault.', 'warning', 1600);
    }
  }

  openGate(gate) {
    gate.opened = true;
    collect(gate.id, 'gate');
    if (gate.solid?.body) gate.solid.body.enable = false;
    const solid = gate.solid;
    this.time.delayedCall(0, () => {
      if (!this.sys?.isActive?.()) return;
      if (solid?.active) this.terrain.remove(solid, true, true);
      this.buildSpatialIndex();
    });
    if (gate.zone?.body) {
      gate.zone.body.enable = false;
      gate.zone.setActive(false);
    }
    const art = gate.art;
    if (art?.active) {
      this.tweens.add({
        targets: art, alpha: 0, scaleX: art.scaleX * 1.1, y: art.y - 18, duration: 320, ease: 'Quad.easeIn',
        onComplete: () => art.destroy()
      });
    }
    this.burst(gate.x, gate.y - gate.h / 2, 'gold', this.reducedMotion ? 5 : 16, 150);
    this.floatText(gate.x, gate.y - gate.h - 12, 'Vault opened!', '#ffe58a');
    AudioManager.sfx('gate');
    window.gameUI.showToast('Vault opened!', 'checkpoint', 2200);
    window.gameUI.updateHUD(this.hudData());
  }

  activateBloom(bloom) {
    if (!bloom || bloom.activated || this.transitioning || this.hurt) return;
    if (!collect(bloom.id, 'bloom')) { bloom.activated = true; return; }
    bloom.activated = true;
    if (bloom.zone?.body) {
      bloom.zone.body.enable = false;
      bloom.zone.setActive(false);
    }
    if (bloom.art?.active) {
      this.tweens.add({ targets: bloom.art, scaleX: 1.14, scaleY: 0.9, duration: 130, yoyo: true, ease: 'Quad.easeOut' });
    }
    const count = 10;
    for (let index = 0; index < count; index++) {
      const spread = (index - (count - 1) / 2) / ((count - 1) / 2);
      const x = Phaser.Math.Clamp(bloom.x + spread * 128, 30, this.worldWidth - 30);
      const y = bloom.y - 118 - Math.sin((index / (count - 1)) * Math.PI) * 76;
      this.spawnBonusCoin(x, y, `${bloom.id}:coin:${index}`);
    }
    this.burst(bloom.x, bloom.y - 50, 'pink', this.reducedMotion ? 5 : 16, 150);
    this.floatText(bloom.x, bloom.y - 104, 'Wonder Bloom!', '#ffb8ee');
    AudioManager.sfx('bloom');
    window.gameUI.showToast('Wonder Bloom! Grab the coins!', 'powerup', 2200);
    window.gameUI.updateHUD(this.hudData());
  }

  activateSwitch(wonderSwitch) {
    if (!wonderSwitch || wonderSwitch.used || this.transitioning || this.hurt) return;
    if (!collect(wonderSwitch.id, 'switch')) { wonderSwitch.used = true; return; }
    wonderSwitch.used = true;
    if (wonderSwitch.zone?.body) {
      wonderSwitch.zone.body.enable = false;
      wonderSwitch.zone.setActive(false);
    }
    if (wonderSwitch.art?.active) {
      this.tweens.add({ targets: wonderSwitch.art, scaleY: 0.72, duration: 110, yoyo: true, ease: 'Quad.easeOut' });
      wonderSwitch.art.setTint(0xffe58a);
    }
    this.doubleScoreUntil = this.time.now + 10000;
    this.burst(wonderSwitch.x, wonderSwitch.y - 34, 'violet', this.reducedMotion ? 5 : 16, 140);
    this.burst(wonderSwitch.x, wonderSwitch.y - 34, 'gold', this.reducedMotion ? 3 : 9, 110);
    this.floatText(wonderSwitch.x, wonderSwitch.y - 64, '2× Score!', '#ffe58a');
    AudioManager.sfx('switch');
    window.gameUI.showToast('Wonder Switch! Double score for 10 seconds.', 'powerup', 2400);
    window.gameUI.updateHUD(this.hudData());
  }

  spawnBonusCoin(x, y, id) {
    if (gameState.collected.has(id)) return null;
    const item = this.physics.add.sprite(x, y, 'item_coin').setScale(0.5).setDepth(DEPTH.ITEMS);
    item.body.setAllowGravity(false).setImmovable(true);
    item.body.setCircle(22, 10, 10);
    item.collectId = id;
    item.collectKind = 'coin';
    item.baseY = y;
    item.phase = this.collectibles.length * 0.6;
    this.itemGroup.add(item);
    item.body.setAllowGravity(false).setImmovable(true);
    this.collectibles.push(item);
    return item;
  }

  // -------------------------------------------------------------------------
  // Collectibles & pickups
  // -------------------------------------------------------------------------

  addPoints(points) {
    const doubled = this.time.now < this.doubleScoreUntil ? 2 : 1;
    addScore(Math.max(0, Math.round(points || 0)) * doubled);
  }

  awardDouble(base) {
    if (this.time.now < this.doubleScoreUntil) addScore(base);
  }

  onItemContact(player, item) {
    if (this.transitioning || this.hurt) return;
    if (item.collectId) this.collectItem(item);
    else if (item.powerupType) this.applyItem(item);
  }

  collectItem(item) {
    if (!item || !item.active) return;
    const kind = item.collectKind || 'coin';
    const collected = collect(item.collectId, kind);
    if (!collected) {
      item.destroy();
      return;
    }
    const now = this.time.now;
    let burstColor = 'gold';
    let message = 'Coin +100';
    let sfxName = 'coin';
    let pitch = 1;
    if (kind === 'seed') {
      burstColor = 'green'; message = 'Wonder Seed +500'; sfxName = 'gem'; pitch = 0.9;
      this.awardDouble(500);
    } else if (kind === 'gem') {
      burstColor = 'violet'; message = 'Wonder Gem +300'; sfxName = 'gem';
      this.awardDouble(300);
      this.floatText(item.x, item.y - 22, '+300', '#c9a6ff');
    } else if (kind === 'coin') {
      this.coinStreak = now - this.lastCoinAt < 900 ? this.coinStreak + 1 : 1;
      this.lastCoinAt = now;
      pitch = 1 + Math.min(8, this.coinStreak - 1) * 0.045;
      if (this.coinStreak > 1) addScore((this.coinStreak - 1) * 10);
      this.awardDouble(100);
      if (this.coinStreak === 5 || this.coinStreak === 10 || this.coinStreak === 20) {
        window.gameUI.showToast(`Coin streak ×${this.coinStreak}!`, 'score', 1100);
      }
      if (gameState.coins > 0 && gameState.coins % 100 === 0) {
        if (gameState.lives < gameState.maxLives) {
          gameState.lives += 1;
          window.gameUI.showToast('100 coins! 1-Up!', 'powerup', 2200);
        } else {
          addScore(1000);
          window.gameUI.showToast('100 coins! Jackpot +1000', 'powerup', 2200);
        }
        AudioManager.sfx('oneup');
      }
    }
    this.burst(item.x, item.y, burstColor, this.reducedMotion ? 3 : (kind === 'gem' ? 14 : 9), kind === 'gem' ? 125 : 95);
    AudioManager.sfx(sfxName, { pitch, volume: kind === 'coin' ? 0.9 : 1 });
    window.gameUI.showToast(message, kind === 'coin' ? 'coin' : 'powerup', mostToast(kind));
    const index = this.collectibles.indexOf(item);
    if (index >= 0) this.collectibles.splice(index, 1);
    item.destroy();
    window.gameUI.updateHUD(this.hudData());
  }

  applyItem(item) {
    if (!item || !item.active) return;
    const type = item.powerupType;
    let burstColor = 'pink';
    if (type === 'mushroom') this.player.protect();
    else if (type === 'fireflower') { this.player.enableFire(); burstColor = 'orange'; }
    else if (type === 'iceflower') { this.player.enableIce(); burstColor = 'cyan'; }
    else if (type === 'leaf') { this.player.enableLeaf(); burstColor = 'green'; }
    else if (type === 'star') { this.player.makeStar(); burstColor = 'gold'; }
    else if (type === 'bell') { this.player.enableMagnet(); burstColor = 'gold'; }
    else if (type === 'oneup') {
      const before = gameState.lives;
      gameState.lives = Math.min(gameState.maxLives, gameState.lives + 1);
      if (gameState.lives > before) window.gameUI.showToast('1-Up! Extra heart', 'powerup');
      else { addScore(1000); window.gameUI.showToast('1-Up! Full health bonus +1000', 'powerup'); }
      AudioManager.sfx('oneup');
    }
    this.burst(item.x, item.y, burstColor, this.reducedMotion ? 4 : 16, 140);
    this.floatText(item.x, item.y - 26, '+500', '#ffe58a');
    AudioManager.sfx(type === 'iceflower' ? 'freeze' : type === 'leaf' ? 'leaf' : 'powerup');
    this.addPoints(500);
    item.destroy();
    window.gameUI.updateHUD(this.hudData());
  }

  spawnPowerup(x, y, type) {
    const item = this.physics.add.sprite(x, y, `item_${type}`).setScale(0.5).setDepth(DEPTH.ITEMS);
    item.powerupType = type;
    item.body.setBounce(0.15).setDragX(35).setVelocityX(45);
    // The group colliders created in create() cover this item. Adding a new
    // collider per pickup leaked a pair of colliders for every power-up.
    this.itemGroup.add(item);
    return item;
  }

  // -------------------------------------------------------------------------
  // Blocks
  // -------------------------------------------------------------------------

  hitBlock(player, block) {
    if (!block || block.broken) return;
    if (!player.body.blocked.up) return;
    if (block.used) {
      if (block.type === 'brick' && (player.shield || this.characterId === 'goombella')) this.breakBlock(block);
      return;
    }
    block.used = true;
    this.tweens.add({ targets: block.art, y: block.art.y - 10, duration: 90, yoyo: true, ease: 'Quad.easeOut' });
    AudioManager.sfx('bump');
    if (block.type === 'question') {
      block.art.setTexture(this.themedTexture('used', 'tile_used'));
      if (block.contents === 'coin') {
        if (collect(block.collectId, 'coin')) {
          this.awardDouble(100);
          this.burst(block.art.x, block.art.y, 'gold', this.reducedMotion ? 4 : 8, 120);
          this.floatText(block.art.x, block.art.y - 24, '+100', '#ffe58a');
          AudioManager.sfx('coin');
        }
      } else {
        // Persist the reward so dying and re-entering the level cannot farm
        // a fresh Star/Guard and its score bonus from the same block.
        if (block.powerId) collect(block.powerId, 'power');
        this.spawnPowerup(block.art.x, block.art.y - 40, block.contents || 'mushroom');
      }
    } else if (player.shield || this.characterId === 'goombella') this.breakBlock(block);
    else this.burst(block.art.x, block.art.y + 16, 'white', 3, 45);
    window.gameUI?.updateHUD?.(this.hudData());
  }

  breakBlock(block) {
    if (block.broken) return;
    block.broken = true;
    const solid = block.body;
    block.body = null;
    if (solid?.body) solid.body.enable = false;
    this.burst(block.art.x, block.art.y, 'orange', this.reducedMotion ? 4 : 12, 150);
    this.tweens.add({
      targets: block.art, alpha: 0, scale: 1.35, angle: 12, duration: 180,
      onComplete: () => { if (block.art?.active) block.art.destroy(); }
    });
    this.addPoints(50);
    const artX = block.art.x, artY = block.art.y;
    this.floatText(artX, artY - 18, '+50', '#ffe58a');
    AudioManager.sfx('bump', { pitch: 0.8 });
    this.time.delayedCall(0, () => {
      if (!this.sys?.isActive?.()) return;
      if (solid?.active) this.terrain.remove(solid, true, true);
      this.buildSpatialIndex();
    });
  }

  // -------------------------------------------------------------------------
  // Combat & enemies
  // -------------------------------------------------------------------------

  onEnemyContact(player, enemy) {
    if (!enemy || enemy.defeated || this.transitioning || this.hurt) return;
    const body = player.body;
    const previousBottom = body.prev.y + body.height;
    const stomp = body.velocity.y >= -45 && previousBottom <= enemy.body.top + 16;
    // Frozen enemies are harmless ice blocks: any touch shatters them safely.
    if (enemy.isFrozen) {
      if (stomp) player.bounce?.(1);
      this.shatterEnemy(enemy, 150);
      return;
    }
    // Star power and Bowser Jr.'s shell spin are both offensive invincibility
    // states; contact must defeat the enemy instead of merely ignoring damage.
    if (player.isStar || this.time.now < player.spinUntil) {
      this.defeatEnemy(enemy, 200);
      return;
    }
    if (enemy.isShell) {
      if (stomp) {
        const result = enemy.stomp();
        if (result === 'shellstop') {
          player.bounce(1);
          AudioManager.sfx('stomp');
        }
      } else if (enemy.shellSpeed) this.damagePlayer(enemy, 'shell');
      else {
        enemy.kick(player.x < enemy.x ? 1 : -1);
        AudioManager.sfx('kick');
        this.burst(enemy.x, enemy.y - 14, 'green', 5, 70);
      }
      return;
    }
    if (!stomp) {
      if (enemy.kind === 'bobomb') enemy.lightFuse();
      this.damagePlayer(enemy, enemy.kind);
      return;
    }
    const result = enemy.stomp();
    if (result === 'danger') {
      this.damagePlayer(enemy, enemy.kind);
      return;
    }
    if (result === 'armor') return;
    if (result === 'bosshit' || result === 'bosskill') {
      player.bounce(1);
      return;
    }
    this.registerStomp(enemy.x, enemy.y);
    player.bounce(Math.min(5, this.stompCombo), window.gameInput.isDown('jump'));
    if (result === 'kill') this.defeatEnemy(enemy, 100 * Math.pow(2, Math.min(3, this.stompCombo - 1)));
    else if (result === 'shell') {
      this.burst(enemy.x, enemy.y - 12, 'green', 7, 85);
      this.addPoints(100);
    } else if (result === 'collapse') {
      enemy.anims.pause();
      enemy.setAngle(90).setAlpha(0.45);
      this.time.delayedCall(2400, () => {
        if (this.sys?.isActive?.() && enemy.active) enemy.setAngle(0).setAlpha(1).anims.resume();
      });
      this.addPoints(100);
    } else if (result === 'fuse') {
      window.gameUI.showToast('Bob-omb fuse lit!', 'warning');
    }
  }

  shatterEnemy(enemy, points = 150) {
    if (!enemy || enemy.defeated) return;
    this.burst(enemy.x, enemy.y - 18, 'cyan', this.reducedMotion ? 4 : 12, 120);
    this.burst(enemy.x, enemy.y - 18, 'white', this.reducedMotion ? 2 : 6, 90);
    AudioManager.sfx('freeze', { pitch: 1.35 });
    this.floatText(enemy.x, enemy.y - 38, `+${points}`, '#bdf4ff');
    this.defeatEnemy(enemy, points, 'cyan');
  }

  registerStomp(x, y) {
    const now = this.time.now;
    this.stompCombo = now - this.lastStompAt < 800 ? this.stompCombo + 1 : 1;
    this.lastStompAt = now;
    AudioManager.sfx('stomp', { pitch: 1 + Math.min(4, this.stompCombo - 1) * 0.07 });
    this.burst(x, y - 16, 'white', this.reducedMotion ? 3 : 9, 100);
    if (this.stompCombo > 1) {
      window.gameUI.showToast(`${this.stompCombo}× stomp combo`, 'score', 800);
      this.floatText(x, y - 44, `${this.stompCombo}× combo`, '#ffe58a');
    }
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(70, 0.0035);
    this.physics.world.pause();
    this.time.delayedCall(28, () => {
      if (this.sys?.isActive?.() && this.physics.world && !this.scene.isPaused()) this.physics.world.resume();
    });
  }

  isBoss(enemy) {
    return Boolean(enemy?.boss) || enemy?.kind === 'bowser' || enemy?.kind === 'bowserjr';
  }

  defeatEnemy(enemy, points, burstColor = 'orange') {
    if (!enemy || enemy.defeated) return;
    if (this.isBoss(enemy)) {
      if (this.time.now < enemy.hurtUntil) return;
      enemy.bossHits = Math.max(0, (enemy.bossHits || 0) - 1);
      enemy.hurtUntil = this.time.now + 1000;
      this.addPoints(points || 200);
      this.onBossHit(enemy, enemy.bossHits);
      return;
    }
    enemy.defeat();
    this.burst(enemy.x, enemy.y - 20, burstColor, this.reducedMotion ? 3 : 10, 120);
    this.addPoints(points);
    this.floatText(enemy.x, enemy.y - 32, `+${Math.round(points || 0)}`, '#fff4b0');
    this.tweens.add({
      targets: enemy, scaleY: 0.25, alpha: 0, y: enemy.y + 10, duration: 180,
      onComplete: () => enemy.destroy()
    });
  }

  defeatBoss(enemy) {
    if (!enemy || enemy.defeated) return;
    this.bossDefeated = true;
    this.bossMusicActive = false;
    window.gameUI?.updateBossBar?.(0);
    if (enemy.body) {
      enemy.body.stop();
      enemy.body.enable = false;
    }
    enemy.anims?.stop();
    enemy.defeat?.();
    this.addPoints(2000);
    const x = enemy.x;
    const y = enemy.y - 24;
    this.burst(x, y, 'orange', this.reducedMotion ? 6 : 22, 220);
    this.burst(x - 20, y + 12, 'gold', this.reducedMotion ? 4 : 14, 170);
    this.burst(x + 20, y + 6, 'white', this.reducedMotion ? 4 : 14, 150);
    AudioManager.sfx('explode');
    AudioManager.music(this.level.music);
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(220, 0.008);
    if (!this.reducedMotion) this.cameras.main.flash(140, 255, 214, 150);
    this.goalFlag?.setTint(0x8cff8a);
    // Celebratory coin shower as a reward for the final hit.
    for (let index = 0; index < 8; index++) {
      const spread = (index - 3.5) / 3.5;
      this.spawnBonusCoin(Phaser.Math.Clamp(x + spread * 120, 40, this.worldWidth - 40),
        y - 80 - Math.sin((index / 7) * Math.PI) * 60, `${this.levelId}:bosscoin:${index}`);
    }
    this.floatText(x, y - 60, 'Bowser defeated!', '#ffd76a');
    this.tweens.add({
      targets: enemy,
      alpha: 0,
      scaleX: enemy.scaleX * 1.22,
      scaleY: enemy.scaleY * 1.22,
      angle: 6,
      duration: 360,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (enemy.active && this.sys?.isActive?.()) enemy.destroy();
      }
    });
  }

  onEnemyEnemyContact(first, second) {
    const shell = first.isShell && first.shellSpeed ? first : (second.isShell && second.shellSpeed ? second : null);
    const target = shell === first ? second : first;
    if (shell && target && !target.defeated && !target.isShell) {
      if (target.isFrozen) this.shatterEnemy(target, 150);
      else this.defeatEnemy(target, 150);
    }
  }

  onHazardContact(player, hazard) {
    if (hazard?.body && player?.body) this.damagePlayer(null, hazard.hazardType || 'hazard');
  }

  onProjectileContact(player, projectile) {
    if (!projectile?.hostile || !projectile.active) return;
    // A hostile shot is spent on contact, even when a guard or star absorbs it;
    // otherwise it lingers and can hit again after invincibility expires.
    const x = projectile.x, y = projectile.y;
    const type = projectile.projectileType;
    projectile.destroy();
    this.burst(x, y, type === 'egg' ? 'white' : 'orange', 4, 70);
    this.damagePlayer(null, type === 'egg' ? 'spiny egg' : type === 'bossfire' ? 'boss fire' : 'hammer');
  }

  onProjectileTerrain(projectile) {
    if (!projectile?.active) return;
    const type = projectile.projectileType;
    if (type === 'fire' || type === 'bossfire' || type === 'ice') {
      this.burst(projectile.x, projectile.y, type === 'ice' ? 'cyan' : 'orange', 5, 70);
      projectile.destroy();
      return;
    }
    if (type === 'egg') {
      const x = Phaser.Math.Clamp(projectile.x, 40, this.worldWidth - 40);
      const y = projectile.y + 14;
      projectile.destroy();
      this.burst(x, y - 14, 'white', this.reducedMotion ? 3 : 7, 85);
      AudioManager.sfx('bump', { pitch: 1.3, volume: 0.7 });
      const activeSpawned = this.enemyGroup.getChildren().filter(e => e.active && !e.defeated && e.spawned).length;
      if (activeSpawned < 4) {
        this.spawnEnemy('spiny', x, y, {
          direction: this.player.x < x ? -1 : 1,
          speed: 46, minX: x - 130, maxX: x + 130, spawned: true
        });
      }
    }
  }

  countLakituEggs() {
    let count = 0;
    for (const projectile of this.projectiles) {
      if (projectile?.active && projectile.projectileType === 'egg') count++;
    }
    return count;
  }

  spawnLakituEgg(lakitu) {
    if (this.transitioning || this.hurt || !lakitu?.active) return;
    const egg = this.projectileGroup.create(lakitu.x, lakitu.y - 4, 'projectile_egg')
      .setDepth(DEPTH.PROJECTILES).setScale(0.9);
    egg.body.setAllowGravity(true);
    egg.body.setCircle(10, 6, 6);
    egg.body.setVelocityX(this.player.x > lakitu.x ? 95 : -95);
    egg.body.setVelocityY(40);
    egg.hostile = true;
    egg.projectileType = 'egg';
    egg.expiresAt = this.time.now + 4800;
    egg.phase = 0;
    this.projectiles.push(egg);
    AudioManager.sfx('bump', { pitch: 1.6, volume: 0.5 });
  }

  onPodobooLaunch(enemy) {
    this.burst(enemy.x, enemy.baseY - 6, 'orange', this.reducedMotion ? 2 : 5, 70);
  }

  // -------------------------------------------------------------------------
  // Player event hooks
  // -------------------------------------------------------------------------

  onPlayerJump(player, double = false) {
    AudioManager.sfx('jump', { pitch: double ? 1.16 : 1 });
    this.burst(player.x, player.feetY, double ? 'green' : 'white', this.reducedMotion ? 2 : 5, 65);
  }

  onPlayerLand(player, pounding) {
    this.burst(player.x, player.feetY, 'white', this.reducedMotion ? 2 : 5, 55);
    AudioManager.sfx('land', { volume: 0.8 });
    if (pounding && settings.screenShake && !this.reducedMotion) this.cameras.main.shake(110, 0.006);
  }

  onPlayerSlide(player, direction) {
    AudioManager.sfx('slide');
    this.burst(player.x - direction * 12, player.feetY - 3, 'white', this.reducedMotion ? 3 : 7, 80);
  }

  onPlayerSkid(player, direction) {
    AudioManager.sfx('skid', { pitch: 1 + Math.min(0.2, Math.abs(player.body.velocity.x) / 2500) });
    this.burst(player.x + direction * 8, player.feetY - 2, 'white', this.reducedMotion ? 1 : 3, 45);
  }

  onCornerCorrect(player) {
    this.burst(player.x, player.body.top + 4, 'white', 3, 50);
  }

  onGroundPoundStart(player) {
    this.burst(player.x, player.body.top, 'white', this.reducedMotion ? 2 : 5, 70);
    AudioManager.sfx('whirl', { pitch: 0.72, volume: 0.7 });
  }

  onGroundPound(player) {
    const radius = player.groundPoundRadius || 88;
    this.burst(player.x, player.feetY, 'orange', this.reducedMotion ? 4 : 14, 160);
    this.floatText(player.x, player.feetY - 40, 'Pound!', '#ffc078');
    AudioManager.sfx('bump', { pitch: 0.55, volume: 1.1 });
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(150, 0.008);
    for (const enemy of [...this.enemyGroup.getChildren()]) {
      if (!enemy?.active || enemy.defeated) continue;
      if (Math.abs(enemy.x - player.x) < radius && Math.abs(enemy.bottom - player.feetY) < 70) {
        this.defeatEnemy(enemy, 200);
      }
    }
  }

  onPlayerAction(player) {
    const now = this.time.now;
    if (player.canShoot && now - this.lastActionAt > 320) {
      this.lastActionAt = now;
      const projectile = this.projectileGroup.create(player.x + player.facing * 23, player.y - 38, 'projectile_fire');
      projectile.setDepth(DEPTH.PROJECTILES).setCircle(9, 3, 3);
      projectile.body.setAllowGravity(false).setVelocityX(player.facing * 430).setVelocityY(-25).setBounceY(0.55);
      projectile.projectileType = 'fire';
      projectile.expiresAt = now + 1800;
      projectile.phase = 0;
      this.projectiles.push(projectile);
      AudioManager.sfx('fireball');
    } else if (player.canThrowIce && now - this.lastActionAt > 340) {
      this.lastActionAt = now;
      const projectile = this.projectileGroup.create(player.x + player.facing * 23, player.y - 38, 'projectile_ice');
      projectile.setDepth(DEPTH.PROJECTILES).setScale(0.95);
      projectile.body.setAllowGravity(false).setVelocityX(player.facing * 390).setVelocityY(-20);
      projectile.projectileType = 'ice';
      projectile.expiresAt = now + 1700;
      projectile.phase = 0;
      this.projectiles.push(projectile);
      AudioManager.sfx('ice');
    } else if (player.hasLeaf) {
      if (now > (player.nextSpinAt || 0)) {
        player.spinUntil = now + 520;
        player.nextSpinAt = now + 1600;
        this.burst(player.x, player.y - 30, 'green', this.reducedMotion ? 4 : 12, 130);
        this.burst(player.x, player.y - 30, 'gold', this.reducedMotion ? 2 : 6, 100);
        window.gameUI.showToast('Leaf spin!', 'powerup', 900);
        AudioManager.sfx('whirl');
      }
    } else if (player.stats.special === 'spinshell' && now > (player.nextSpinAt || 0)) {
      player.spinUntil = now + 650;
      player.nextSpinAt = now + 2200;
      this.burst(player.x, player.y - 30, 'green', this.reducedMotion ? 4 : 10, 120);
      window.gameUI.showToast('Shell spin!', 'powerup', 900);
      AudioManager.sfx('whirl');
    } else if (!player.canShoot && !player.canThrowIce && !player.hasLeaf && now > (this.nextPowerHintAt || 0)) {
      this.nextPowerHintAt = now + 3500;
      window.gameUI.showToast('Find a Fire, Ice or Leaf flower to use Power', 'hint');
    }
  }

  onFriendlyProjectileHit(projectile, enemy) {
    if (!projectile?.active || projectile.hostile) return;
    const type = projectile.projectileType;
    if (type !== 'fire' && type !== 'ice') return;
    if (!enemy?.active || enemy.defeated) return;
    if (type === 'ice') {
      const px = projectile.x, py = projectile.y;
      projectile.destroy();
      if (this.isBoss(enemy)) {
        this.burst(px, py, 'cyan', 8, 90);
        this.defeatEnemy(enemy, 150);
        return;
      }
      if (enemy.isFrozen) {
        this.shatterEnemy(enemy, 150);
        return;
      }
      if (enemy.freeze(PHYSICS.FREEZE_MS)) {
        this.burst(enemy.x, enemy.y - 20, 'cyan', this.reducedMotion ? 3 : 10, 95);
        AudioManager.sfx('freeze');
        this.addPoints(50);
        this.floatText(enemy.x, enemy.y - 42, 'Frozen!', '#bdf4ff');
      }
      return;
    }
    const px = projectile.x, py = projectile.y;
    projectile.destroy();
    this.burst(px, py, 'orange', 6, 80);
    this.defeatEnemy(enemy, 200);
  }

  spawnBossFire(x, y, direction) {
    const fire = this.projectileGroup.create(x, y, 'projectile_fire').setScale(1.35).setDepth(DEPTH.PROJECTILES);
    fire.body.setAllowGravity(false).setVelocityX(direction * 230).setVelocityY(-70);
    fire.hostile = true;
    fire.projectileType = 'bossfire';
    fire.expiresAt = this.time.now + 3500;
    fire.phase = 0;
    this.projectiles.push(fire);
    this.burst(x, y, 'orange', 5, 70);
    AudioManager.sfx('bowserfire');
  }

  spawnHammer(x, y, direction) {
    const hammer = this.projectileGroup.create(x, y, 'projectile_spark').setTint(0xb8c1cf).setScale(1.1);
    hammer.body.setAllowGravity(true).setVelocityX(direction * 115).setVelocityY(-210).setBounce(0.25);
    hammer.hostile = true;
    hammer.projectileType = 'hammer';
    hammer.expiresAt = this.time.now + 4500;
    hammer.phase = 0;
    this.projectiles.push(hammer);
  }

  onBobombExplode(enemy) {
    const x = enemy.x, y = enemy.y - 20;
    enemy.defeat();
    this.burst(x, y, 'orange', this.reducedMotion ? 5 : 22, 220);
    AudioManager.sfx('explode');
    this.floatText(x, y - 34, 'Boom!', '#ffb06a');
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(180, 0.009);
    if (Phaser.Math.Distance.Between(this.player.x, this.player.y - 25, x, y) < 105) this.damagePlayer(null, 'explosion');
    enemy.destroy();
  }

  onShellBounce() { AudioManager.sfx('bump', { pitch: 1.15 }); }

  onShieldBreak(player) {
    gameState.powerup = null;
    this.burst(player.x, player.y - 30, 'cyan', this.reducedMotion ? 5 : 12, 130);
    AudioManager.sfx('hurt', { pitch: 1.15, volume: 0.7 });
    window.gameUI.showToast('Guard absorbed the hit', 'powerup');
    window.gameUI.updateHUD(this.hudData());
    player.setTint(0x9eeaff);
  }

  onBossHit(enemy, hits) {
    window.gameUI?.updateBossBar?.(hits);
    this.burst(enemy.x, enemy.y - 50, 'orange', this.reducedMotion ? 5 : 12, 150);
    this.burst(enemy.x, enemy.y - 50, 'gold', this.reducedMotion ? 3 : 7, 120);
    AudioManager.sfx('explode', { pitch: 1.1 });
    if (settings.screenShake && !this.reducedMotion) this.cameras.main.shake(160, 0.006);
    window.gameUI.showToast(hits > 0 ? `Bowser · ${hits} hits left` : 'Bowser defeated!', hits ? 'warning' : 'score', 1800);
    if (!hits) {
      this.defeatBoss(enemy);
      this.time.delayedCall(500, () => {
        if (this.sys?.isActive?.() && !this.transitioning) {
          window.gameUI.showToast('The way to the castle is open!', 'checkpoint');
        }
      });
    }
  }

  // -------------------------------------------------------------------------
  // Damage & progression
  // -------------------------------------------------------------------------

  damagePlayer(source, cause) {
    if (this.transitioning || this.hurt || !this.player.active) return;
    const result = this.player.hurt();
    if (result === 'invincible') {
      if (source && this.player.isStar) this.defeatEnemy(source, 200);
      return;
    }
    if (result === 'shield') {
      if (source && !source.defeated && source.body) this.player.setVelocityX(this.player.x < source.x ? -170 : 170);
      return;
    }
    this.hurt = true;
    this.transitioning = true;
    gameState.powerup = null;
    this.player.clearPowerups?.();
    AudioManager.setStarMode(false);
    this.lastStarMode = false;
    window.gameInput.setActive(false);
    const lives = loseLife();
    window.gameUI.updateHUD(this.hudData());
    AudioManager.sfx('hurt');
    this.floatText(this.player.x, this.player.y - 70, cause === 'fall' || cause === 'water' || cause === 'lava' ? 'Splash!' : 'Ouch!', '#ffb0b0');
    // Keep the body enabled so the death hop can actually integrate before the
    // scene restarts; collisions and hazards ignore the player while hurt.
    this.player.setVelocity(0, -280);
    this.tweens.add({ targets: this.player, alpha: 0, angle: this.player.facing * 90, duration: 650, ease: 'Quad.easeIn' });
    this.time.delayedCall(800, () => {
      if (!this.sys?.isActive?.()) return;
      this.physics.world.resume();
      if (lives <= 0) {
        // Game over ends the run; leaving the last checkpoint in storage would
        // let Continue resurrect the same dead save from the character menu.
        clearContinue();
        gameState.checkpoint = null;
        window.gameUI?.hideBossBar?.();
        window.gameUI.showGameOver({ score: gameState.score, highScore: gameState.highScore });
      } else {
        window.gameUI.showToast(cause === 'fall' ? 'Careful! Back to your checkpoint' : 'Try again! Back to your checkpoint', 'warning', 1600);
        this.scene.restart({ level: this.levelId, character: this.characterId, respawn: true });
      }
    });
  }

  activateCheckpoint(checkpoint) {
    if (checkpoint.active || this.transitioning || this.hurt) return;
    checkpoint.active = true;
    checkpoint.art.setTint(0x8cff8a);
    saveCheckpoint(this.levelId, checkpoint.x, checkpoint.y);
    this.burst(checkpoint.x, checkpoint.y - 55, 'green', this.reducedMotion ? 5 : 12, 120);
    AudioManager.sfx('flag', { pitch: 1.08 });
    window.gameUI.showCheckpoint();
  }

  computeRank(gems, seeds, elapsedMs) {
    const par = this.level.par || 120000;
    const points = gems * 2 + seeds * 2 + (elapsedMs <= par ? 2 : 1);
    if (points >= 7) return 'S';
    if (points >= 5) return 'A';
    if (points >= 3) return 'B';
    return 'C';
  }

  touchGoal() {
    if (this.transitioning || this.hurt || !this.player?.active) return;
    if (this.level.goal.requiresBoss && !this.bossDefeated) {
      if (!this.goalWarningAt || this.time.now - this.goalWarningAt > 2000) {
        this.goalWarningAt = this.time.now;
        window.gameUI.showToast('Defeat Bowser first!', 'warning');
      }
      return;
    }
    this.transitioning = true;
    window.gameInput.setActive(false);
    this.player.body.setVelocity(0, 0);
    this.cameras.main.stopFollow();
    this.cameras.main.setFollowOffset(0, 0);
    AudioManager.sfx('flag');
    AudioManager.setStarMode(false);
    window.gameUI?.hideBossBar?.();
    // Award the time bonus before the continue save is written.
    const timeBonus = Math.max(0, 3000 - Math.floor(this.levelElapsed / 100) * 10);
    this.addPoints(timeBonus);
    const gemsThisLevel = this.levelGemIds.filter(id => gameState.collected.has(id)).length;
    const seedsThisLevel = this.levelSeedIds.filter(id => gameState.collected.has(id)).length;
    const rank = this.computeRank(gemsThisLevel, seedsThisLevel, this.levelElapsed);
    const clearPayload = {
      level: this.levelId,
      title: this.level.key,
      score: gameState.score,
      coins: gameState.coins,
      seeds: seedsThisLevel,
      gems: gemsThisLevel,
      gemsTotal: this.levelGemIds.length,
      elapsedMs: this.levelElapsed,
      timeBonus,
      rank
    };
    completeLevel(this.levelId, this.levelElapsed);
    this.burst(this.player.x, this.player.y - 50, 'gold', this.reducedMotion ? 6 : 30, 240);
    this.tweens.add({ targets: this.goalFlag, y: this.goalFlag.y + 100, duration: 700, ease: 'Sine.easeIn' });
    // Fireworks celebration.
    const fireworkAt = (delay, color, ox) => this.time.delayedCall(delay, () => {
      if (!this.sys?.isActive?.()) return;
      this.burst(this.player.x + ox, this.player.y - 120, color, this.reducedMotion ? 5 : 18, 200);
      AudioManager.sfx('firework', { volume: 0.7 });
    });
    fireworkAt(240, 'gold', -60);
    fireworkAt(620, 'pink', 50);
    fireworkAt(980, 'cyan', 0);
    if (this.levelId === 5) {
      this.time.delayedCall(1000, () => {
        if (!this.sys?.isActive?.()) return;
        AudioManager.music('victory');
        window.gameUI.showVictory({
          score: gameState.score, coins: gameState.coins, seeds: gameState.seeds,
          gems: gameState.gems, elapsedMs: gameState.elapsedMs, bestTimes: records.bestTimes, rank
        });
      });
    } else {
      AudioManager.sfx('clear');
      window.gameUI.showLevelClear?.(clearPayload);
      this.time.delayedCall(2400, () => {
        if (!this.sys?.isActive?.()) return;
        this.scene.start('PlatformerScene', { level: this.levelId + 1, character: this.characterId });
      });
    }
  }

  showPowerup(label, description, duration) {
    gameState.powerup = label;
    // A second pickup of the same power-up must not let the first pickup's
    // expiry timer clear the refreshed label early.
    const token = ++this.powerupToken;
    window.gameUI.showToast(`${label} · ${description}`, 'powerup', 2200);
    this.floatText(this.player.x, this.player.y - 76, label, '#fff2b0');
    this.time.delayedCall(duration, () => {
      if (this.sys?.isActive?.() && this.powerupToken === token && gameState.powerup === label) gameState.powerup = null;
    });
    window.gameUI.updateHUD(this.hudData());
  }

  activePowerLabel() {
    const player = this.player;
    if (!player) return null;
    if (player.isStar) return 'Star';
    if (player.canThrowIce) return 'Ice Flower';
    if (player.canShoot) return 'Fire Flower';
    if (player.hasLeaf) return 'Super Leaf';
    if (player.shield) return 'Super Guard';
    if (this.time.now < player.magnetUntil) return 'Super Bell';
    if (player.petalGuard) return 'Petal Guard';
    return null;
  }

  pauseSummary() {
    const gems = this.levelGemIds.filter(id => gameState.collected.has(id)).length;
    return {
      levelName: this.level.key,
      score: gameState.score,
      gems,
      gemsTotal: this.levelGemIds.length,
      elapsedMs: this.levelElapsed
    };
  }

  hudData() {
    return {
      score: gameState.score,
      coins: gameState.coins,
      seeds: gameState.seeds,
      gems: gameState.gems,
      lives: gameState.lives,
      maxLives: gameState.maxLives,
      level: this.levelId,
      levelName: this.level.key,
      character: this.characterId,
      powerup: this.activePowerLabel(),
      elapsedMs: gameState.elapsedMs
    };
  }

  // -------------------------------------------------------------------------
  // World safety, shadow & effects
  // -------------------------------------------------------------------------

  updateWorldSafety() {
    this.updatePlayerShadow();
    if (this.player.y > GAME_H + 95) this.damagePlayer(null, 'fall');
    // A power-up that slips past a lift or ledge must not fall forever.
    const items = this.itemGroup.getChildren();
    for (let index = items.length - 1; index >= 0; index--) {
      const item = items[index];
      if (item?.active && item.y > GAME_H + 90) item.destroy();
    }
    // Enemies knocked into pits used to keep falling and updating forever.
    const enemies = this.enemyGroup.getChildren();
    for (let index = enemies.length - 1; index >= 0; index--) {
      const enemy = enemies[index];
      if (!enemy?.active || enemy.defeated || enemy.y <= GAME_H + 140) continue;
      if (enemy.kind === 'podoboo') continue;
      enemy.defeat();
      enemy.destroy();
    }
  }

  buildPlayerShadow() {
    this.playerShadowOuter = this.add.ellipse(0, 0, 54, 18, 0x142033, 0.10).setDepth(DEPTH.PLAYER - 2);
    this.playerShadowInner = this.add.ellipse(0, 0, 38, 11, 0x142033, 0.20).setDepth(DEPTH.PLAYER - 1);
  }

  updatePlayerShadow() {
    if (!this.player?.active || !this.playerShadowOuter?.active) return;
    const x = this.player.x;
    const feet = this.player.feetY;
    let surface = GAME_H + 20;
    if (this.solidCells) {
      const candidates = this.queryBodies(this.solidCells, x - 2, feet - 4, x + 2, GAME_H + 60, this._scratch);
      for (const object of candidates) {
        const body = object.body;
        if (!body || body.enable === false || x < body.left || x > body.right) continue;
        if (body.top >= feet - 4 && body.top < surface) surface = body.top;
      }
      const platforms = this.queryBodies(this.oneWayCells, x - 2, feet - 4, x + 2, GAME_H + 60, this._shadowScratch || (this._shadowScratch = []));
      for (const object of platforms) {
        const body = object.body;
        if (!body || body.enable === false || x < body.left || x > body.right) continue;
        if (body.top >= feet - 4 && body.top < surface) surface = body.top;
      }
    } else {
      const surfaces = [...this.terrain.getChildren(), ...this.oneWayPlatforms.getChildren(), ...this.movers.map(mover => mover.sprite)];
      for (const object of surfaces) {
        if (!object.body || x < object.body.left || x > object.body.right) continue;
        if (object.body.top >= feet - 4 && object.body.top < surface) surface = object.body.top;
      }
    }
    for (const mover of this.movers) {
      const body = mover.sprite?.body;
      if (!body || x < body.left || x > body.right) continue;
      if (body.top >= feet - 4 && body.top < surface) surface = body.top;
    }
    const height = Math.max(0, surface - feet);
    const scale = Phaser.Math.Clamp(1 - height / 300, 0.38, 1);
    for (const shadow of [this.playerShadowOuter, this.playerShadowInner]) {
      shadow.setPosition(x, surface + 3).setScale(scale).setAlpha((height ? 0.45 : 1) * scale);
    }
  }

  floatText(x, y, text, color = '#fff4b0') {
    if (!text || !this.sys?.isActive?.()) return;
    const label = this.add.text(x, y, String(text), {
      fontFamily: 'ui-rounded, "Segoe UI", system-ui, sans-serif',
      fontSize: '15px',
      fontStyle: 'bold',
      color,
      stroke: '#1b1230',
      strokeThickness: 4
    }).setOrigin(0.5).setDepth(DEPTH.PARTICLES + 1).setResolution(2);
    if (this.reducedMotion) {
      this.time.delayedCall(450, () => { if (label.active) label.destroy(); });
      return;
    }
    this.tweens.add({
      targets: label, y: y - 34, alpha: 0, duration: 720, ease: 'Quad.easeOut',
      onComplete: () => { if (label.active) label.destroy(); }
    });
  }

  burst(x, y, color, count = 8, speed = 100) {
    const key = `particle_${color}`;
    if (!this.textures.exists(key)) return;
    const emitter = this.add.particles(x, y, key, {
      speed: { min: speed * 0.35, max: speed },
      angle: { min: 190, max: 350 },
      lifespan: { min: 260, max: 520 },
      gravityY: 420,
      scale: { start: 1, end: 0 },
      quantity: count,
      emitting: false
    }).setDepth(DEPTH.PARTICLES);
    emitter.explode(count);
    this.time.delayedCall(650, () => { if (emitter?.active) emitter.destroy(); });
  }

  refreshMotionSettings() {
    // Settings can change before this scene has ever been created (menu,
    // character select or boot failure); there is nothing to refresh yet.
    if (!this.scene?.isActive?.() || !Array.isArray(this.decorativeTweens)) return;
    const osPrefersReduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reduce = this.reducedMotion || osPrefersReduced;
    for (const tween of this.decorativeTweens) {
      if (!tween) continue;
      if (reduce) tween.pause();
      else tween.resume();
    }
    if (reduce) {
      for (const lava of this.lavaImages) lava?.setAlpha(1);
      for (const block of this.blocks) if (!block.broken && block.art?.active) block.art.setScale(1);
    }
    for (const { mote, tween } of this.ambientMotes || []) {
      if (reduce) tween?.pause();
      else tween?.resume();
      mote?.setVisible(!reduce);
    }
  }

  setPaused(paused) {
    if (paused) {
      this.physics.world.pause();
      this.tweens.pauseAll();
      window.gameInput.setActive(false);
    } else if (!this.transitioning && !this.hurt) {
      this.physics.world.resume();
      this.tweens.resumeAll();
      // resumeAll() would also restart decorative tweens we paused for
      // reduced motion, so re-apply the preference after unpausing.
      this.refreshMotionSettings();
      window.gameInput.setActive(true);
      window.gameInput.clear();
    }
  }

  /** Called by game.js before a restart so paused physics/tweens do not leak. */
  prepareForLaunch() {
    this.physics?.world?.resume();
    this.tweens?.resumeAll?.();
  }

  // Deterministic hooks used by the browser regression suite.
  _testTeleport(x, y = this.level.spawn.y) {
    this.player.setPosition(x, y);
    this.player.body.reset(x, y);
    this.player.setVelocity(0, 0);
  }

  _testGivePowerup(type) {
    if (type === 'fireflower') this.player.enableFire();
    if (type === 'iceflower') this.player.enableIce();
    if (type === 'leaf') this.player.enableLeaf();
    if (type === 'star') this.player.makeStar();
    if (type === 'mushroom') this.player.protect();
    if (type === 'bell') this.player.enableMagnet();
    if (type === 'oneup') gameState.lives = Math.min(gameState.maxLives, gameState.lives + 1);
  }
}

function mostToast(kind) {
  if (kind === 'coin') return 900;
  if (kind === 'gem') return 1500;
  if (kind === 'seed') return 1500;
  return 1400;
}

export default PlatformerScene;
