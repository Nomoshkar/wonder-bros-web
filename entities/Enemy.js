import * as Phaser from 'phaser';
import { DEPTH } from '../utils/Constants.js';
import { settings } from '../utils/GameState.js';

const WALKERS = new Set(['goomba', 'koopa', 'spiny', 'beetle', 'hammerbro', 'bobomb', 'drybones', 'bowserjr', 'bowser']);
const FLYERS = new Set(['boo', 'paratroopa', 'cheep', 'blooper']);

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, kind, x, y, options = {}) {
    super(scene, x, y, `enemy_${kind}`, 0);
    this.kind = kind;
    this.scene = scene;
    this.options = options;
    this.patrolDirection = options.direction || -1;
    this.speed = options.speed || 52;
    this.minX = options.minX ?? x - 150;
    this.maxX = options.maxX ?? x + 150;
    this.baseY = y;
    this.phase = options.phase ?? Math.random() * Math.PI * 2;
    this.activated = false;
    this.defeated = false;
    this.isShell = false;
    this.shellSpeed = 0;
    this.stunned = false;
    this.boss = kind === 'bowser' || kind === 'bowserjr';
    this.bossHits = this.boss ? 3 : 0;
    this.bossAttacks = 0;
    this.hurtUntil = 0;
    this.nextAttack = scene.time.now + 1800;
    this.fuseUntil = 0;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1).setScale(0.5).setDepth(DEPTH.ENEMIES);
    const isLargeBoss = kind === 'bowser';
    const bodyH = this.boss ? (isLargeBoss ? 86 : 58) : (kind === 'piranha' ? 38 : 32) * 2;
    const bodyW = this.boss ? (isLargeBoss ? 60 : 44) : 28 * 2;
    this.body.setSize(bodyW, bodyH, false);
    this.body.setOffset((96 - bodyW) / 2, 94 - bodyH);
    this.setCollideWorldBounds(true);
    this.body.setMaxVelocity(500, 900);
    this.body.setDragX(0);
    if (!WALKERS.has(kind)) this.body.setAllowGravity(false);
    this.anims.play(`enemy_${kind}`);
    if (this.boss) this.setScale(isLargeBoss ? 1.15 : 0.725);
    if (kind === 'boo') this.setAlpha(0.86);
  }

  get top() { return this.body.top; }
  get bottom() { return this.body.bottom; }
  get isDangerous() {
    if (this.defeated || this.stunned || (this.isShell && !this.shellSpeed)) return false;
    return (this.kind !== 'piranha') || (this.kind === 'piranha' && this.y < this.baseY - 10);
  }

  update(time, delta, player) {
    if (!this.active || this.defeated || this.stunned) return;
    if (this.boss) this.constrainBoss();
    const distance = Math.abs(player.x - this.x);
    if (!this.activated) {
      if (distance > 680) {
        this.body.setVelocityX(0);
        if (FLYERS.has(this.kind)) this.body.setVelocityY(0);
        return;
      }
      this.activated = true;
    }

    if (this.isShell) {
      if (this.shellSpeed) {
        this.body.setVelocityX(this.shellSpeed);
        const worldBounds = this.body.world?.bounds;
        const atWorldEdge = worldBounds && (this.body.left <= worldBounds.left || this.body.right >= worldBounds.right);
        // A kicked shell travels until it meets a wall or a ledge, not until it
        // reaches the shell's old patrol markers.
        let bounced = false;
        if (this.body.blocked.left || this.body.blocked.right || atWorldEdge) {
          this.shellSpeed *= -1;
          this.scene.onShellBounce(this);
          bounced = true;
        }
        if (!bounced && this.grounded()) {
          const ahead = this.x + Math.sign(this.shellSpeed) * 23;
          if (!this.hasGroundAhead(ahead, this.feetY + 7)) {
            this.shellSpeed *= -1;
            this.scene.onShellBounce(this);
          }
        }
      }
      return;
    }

    if (this.kind === 'piranha') {
      const cycle = Math.sin(time * 0.0017 + this.phase);
      const target = this.baseY - Math.max(0, cycle) * 54;
      this.y = Phaser.Math.Linear(this.y, target, Math.min(1, delta / 90));
      this.body.updateFromGameObject();
      return;
    }

    if (FLYERS.has(this.kind)) {
      this.phase += delta * 0.002;
      if (this.kind === 'boo') {
        let dx = player.x - this.x;
        const dy = player.y - 42 - this.y;
        // Respect the encounter zone while chasing; otherwise a Boo follows
        // the player across the whole level and abandons its cavern room.
        if (dx < 0 && this.x <= this.minX) dx = 0;
        if (dx > 0 && this.x >= this.maxX) dx = 0;
        const length = Math.hypot(dx, dy) || 1;
        // Boos freeze and fade while the player faces them; look away and they
        // chase at their configured speed (matches the level 2 tutorial sign).
        const watched = player.facing === Math.sign(this.x - player.x);
        const speed = watched ? this.speed * 0.35 : this.speed;
        this.body.setVelocity((dx / length) * speed, (dy / length) * speed);
        this.setAlpha(watched ? 0.38 : 0.9);
        this.setFlipX(dx < 0);
      } else if (this.kind === 'cheep' || this.kind === 'blooper') {
        this.body.setVelocity(this.patrolDirection * this.speed, Math.sin(this.phase * 2) * 34);
        if (this.x < this.minX || this.x > this.maxX) this.patrolDirection *= -1;
        this.setFlipX(this.patrolDirection < 0);
      } else {
        this.body.setVelocity(this.patrolDirection * this.speed, Math.sin(this.phase * 2.2) * 38);
        if (this.x < this.minX || this.x > this.maxX) this.patrolDirection *= -1;
        this.setFlipX(this.patrolDirection < 0);
      }
      const minY = this.baseY - 90;
      const maxY = this.baseY + 55;
      if (this.y < minY) {
        this.y = minY;
        if (this.body.velocity.y < 0) this.body.setVelocityY(0);
        this.body.updateFromGameObject();
      } else if (this.y > maxY) {
        this.y = maxY;
        if (this.body.velocity.y > 0) this.body.setVelocityY(0);
        this.body.updateFromGameObject();
      }
      return;
    }

    if (!WALKERS.has(this.kind)) return;
    if (this.fuseUntil) {
      if (time >= this.fuseUntil) {
        this.scene.onBobombExplode(this);
        return;
      }
      this.setTint(settings.reducedMotion ? 0xffb070 : (Math.floor(time / 90) % 2 ? 0xffffff : 0xff8060));
    } else if (!this.boss || time >= this.hurtUntil) {
      this.clearTint();
    }

    if (this.boss) {
      // Recoil slowly while staggered instead of speeding up and attacking.
      this.setFlipX(this.patrolDirection < 0);
      this.body.setVelocityX(this.patrolDirection * (time < this.hurtUntil ? 34 : this.speed));
      if (time > this.nextAttack && time >= this.hurtUntil && this.grounded()) {
        this.bossAttacks += 1;
        if (this.bossAttacks % 2) this.setVelocityY(-470);
        else this.scene.spawnBossFire(this.x, this.y - 38, this.patrolDirection);
        this.nextAttack = time + 1750;
      }
      return;
    }

    if (this.body.blocked.left || this.body.blocked.right || this.x <= this.minX || this.x >= this.maxX) {
      this.patrolDirection *= -1;
    }
    const aheadX = this.x + this.patrolDirection * 23;
    if (this.grounded() && !this.hasGroundAhead(aheadX, this.feetY + 7)) this.patrolDirection *= -1;
    this.body.setVelocityX(this.patrolDirection * this.speed);
    this.setFlipX(this.patrolDirection < 0);
    if (this.kind === 'hammerbro' && time > this.nextAttack && this.grounded()) {
      this.scene.spawnHammer(this.x, this.y - 38, this.patrolDirection);
      this.nextAttack = time + 2600;
    }
  }

  constrainBoss() {
    if (this.y > 560) {
      this.y = this.baseY;
      this.body.setVelocityY(0);
      this.body.updateFromGameObject();
    }
    const worldBounds = this.body.world?.bounds;
    if (this.body.blocked.left || this.body.blocked.right || this.x < this.minX || this.x > this.maxX ||
        (worldBounds && (this.x <= worldBounds.left || this.x >= worldBounds.right))) {
      this.patrolDirection *= -1;
    }
    if (this.x < this.minX) {
      this.x = this.minX;
      this.body.updateFromGameObject();
    } else if (this.x > this.maxX) {
      this.x = this.maxX;
      this.body.updateFromGameObject();
    }
  }

  hasGroundAhead(x, y) {
    if (this.scene.isSolidAt?.(x, y)) return true;
    for (const platform of this.scene.oneWayPlatforms?.getChildren() || []) {
      const body = platform?.body;
      if (body && x >= body.left && x <= body.right && y >= body.top && y <= body.bottom + 8) return true;
    }
    for (const mover of this.scene.movers || []) {
      const body = mover?.sprite?.body;
      if (body && x >= body.left && x <= body.right && y >= body.top && y <= body.bottom + 8) return true;
    }
    for (const hazard of this.scene.hazards?.getChildren() || []) {
      const body = hazard?.body;
      if (body && x >= body.left && x <= body.right && y >= body.top - 30 && y <= body.bottom) return false;
    }
    return false;
  }

  grounded() { return this.body.blocked.down || this.body.touching.down; }
  get feetY() { return this.body.bottom; }

  stomp() {
    if (this.defeated) return 'none';
    // toShell() changes kind to 'shell', so the shell check must come before
    // the koopa/beetle branch or a second stomp falls through to defeat().
    if (this.isShell) {
      this.shellSpeed = 0;
      this.body.setVelocityX(0);
      return 'shellstop';
    }
    if (this.boss) {
      if (this.scene.time.now < this.hurtUntil) return 'armor';
      this.bossHits -= 1;
      this.hurtUntil = this.scene.time.now + 1000;
      // Give the player a short breather after a successful hit instead of
      // letting a queued attack fire the instant the stagger ends.
      this.nextAttack = Math.max(this.nextAttack, this.hurtUntil + 450);
      this.setTint(0xffb36b);
      this.scene.onBossHit(this, this.bossHits);
      return this.bossHits <= 0 ? 'bosskill' : 'bosshit';
    }
    if (this.kind === 'koopa' || this.kind === 'paratroopa' || this.kind === 'beetle') {
      if (this.isShell) {
        this.shellSpeed = 0;
        this.body.setVelocityX(0);
        return 'shellstop';
      }
      this.toShell();
      return 'shell';
    }
    if (this.kind === 'spiny' || this.kind === 'piranha') return 'danger';
    if (this.kind === 'drybones') {
      this.stunned = true;
      this.body.setVelocityX(0);
      this.body.enable = false;
      this.scene.time.delayedCall(2400, () => {
        if (this.active && !this.defeated) {
          this.stunned = false;
          this.patrolDirection *= -1;
          this.body.enable = true;
        }
      });
      return 'collapse';
    }
    if (this.kind === 'bobomb') {
      // A stomp tightens an already-lit side-contact fuse, but repeated bounces
      // must not keep extending the countdown.
      const stompFuse = this.scene.time.now + 650;
      this.fuseUntil = this.fuseUntil ? Math.min(this.fuseUntil, stompFuse) : stompFuse;
      return 'fuse';
    }
    this.defeat();
    return 'kill';
  }

  toShell() {
    this.isShell = true;
    this.shellSpeed = 0;
    this.kind = 'shell';
    this.setTexture('enemy_shell', 0);
    this.anims.play('enemy_shell');
    this.setScale(0.5);
    this.body.setAllowGravity(true);
    this.body.setSize(60, 44, false);
    this.body.setOffset(18, 50);
    this.body.setVelocity(0, 0);
  }

  kick(direction) {
    if (!this.isShell) return;
    this.shellSpeed = direction * 390;
    this.patrolDirection = direction;
    this.body.setVelocityX(this.shellSpeed);
  }

  lightFuse() {
    if (this.kind === 'bobomb' && !this.fuseUntil) this.fuseUntil = this.scene.time.now + 1400;
  }

  defeat() {
    if (this.defeated) return;
    this.defeated = true;
    this.body.enable = false;
  }
}

export default Enemy;
