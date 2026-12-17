import * as Phaser from 'phaser';
import { CHARACTER_STATS, PHYSICS, DEPTH } from '../utils/Constants.js';
import { settings } from '../utils/GameState.js';

// The 128x144 artwork is displayed at 64x72. Physics source dimensions are
// doubled to keep a deliberate, forgiving 26x48 display-space hitbox.
const TEXTURE_SCALE = 0.5;
const BODY_W = 52;
const BODY_H = 96;
const BODY_OFFSET_X = 38;
const BODY_OFFSET_Y = 46;

export class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, characterId) {
    const id = CHARACTER_STATS[characterId] ? characterId : 'mario';
    super(scene, x, y, `hero_${id}`, 0);
    this.characterId = id;
    this.stats = { ...CHARACTER_STATS[id] };
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, 1).setScale(TEXTURE_SCALE).setDepth(DEPTH.PLAYER);
    this.setSize(BODY_W, BODY_H, false);
    this.setOffset(BODY_OFFSET_X, BODY_OFFSET_Y);
    this.setCollideWorldBounds(true);
    // Headroom above the normal sprint cap so slides can carry momentum, while
    // the controller still limits ordinary running to each hero's speed.
    this.body.setMaxVelocity(620, PHYSICS.PLAYER_MAX_VELOCITY_Y);
    this.body.setDragX(0);
    this.body.setBounce(0);
    this.resetState(x, y);
  }

  resetState(x, y) {
    this.setPosition(x, y);
    this.setVelocity(0, 0);
    this.setAlpha(1).setAngle(0).clearTint();
    this.facing = 1;
    this.setFlipX(false);
    this.grounded = false;
    this.coyoteUntil = 0;
    this.jumpBufferedUntil = 0;
    this.jumpHeld = false;
    this.hasDoubleJumped = false;
    this.invincibleUntil = 0;
    this.shieldFlashUntil = 0;
    this.shield = false;
    this.petalGuard = false;
    this.starUntil = 0;
    this.fireUntil = 0;
    this.iceUntil = 0;
    this.leafUntil = 0;
    this.magnetUntil = 0;
    this.groundPounding = false;
    this.dropThroughUntil = 0;
    this.spinUntil = 0;
    this.nextSpinAt = 0;
    this.nextPoundAt = 0;
    this.lastActionAt = 0;
    this.slideUntil = 0;
    this.slideCooldownUntil = 0;
    this.slideDir = 0;
    this.skidUntil = 0;
    this.risingVelocity = 0;
    this.lastGroundDir = 0;
    this.lastGroundMoveAt = -1000;
    this.anims.timeScale = 1;
    this.anims.play(`${this.characterId}_idle`);
  }

  get feetY() { return this.body ? this.body.bottom : this.y - 2; }
  get isInvincible() { return this.scene.time.now < this.invincibleUntil || this.scene.time.now < this.starUntil || this.scene.time.now < this.spinUntil; }
  get isStar() { return this.scene.time.now < this.starUntil; }
  get canShoot() { return this.scene.time.now < this.fireUntil; }
  get canThrowIce() { return this.scene.time.now < this.iceUntil; }
  get hasLeaf() { return this.scene.time.now < this.leafUntil; }
  get isSliding() { return this.scene.time.now < this.slideUntil; }
  get groundPoundRadius() { return this.stats.special === 'groundpound' ? 112 : 88; }
  get magnetRange() {
    const innate = this.stats.special === 'longreach' ? 110 : 0;
    const bell = this.scene.time.now < this.magnetUntil ? 190 : 0;
    return Math.max(innate, bell);
  }

  control(input, time, delta) {
    if (!this.active || !this.body) return;
    const dt = Math.min(delta, 40) / 1000;
    const body = this.body;
    const wasGrounded = this.grounded;
    const wasGroundPounding = this.groundPounding;
    this.grounded = body.blocked.down || body.touching.down;
    if (this.grounded) {
      this.coyoteUntil = time + PHYSICS.COYOTE_MS;
      this.hasDoubleJumped = false;
      this.groundPounding = false;
    }

    const left = input.isDown('left');
    const right = input.isDown('right');
    const direction = Number(right) - Number(left);
    const jumpHeld = input.isDown('jump');
    const jumpPressed = input.consume('jump');
    // Consume the Down edge every frame so a ground-pound press in the air
    // cannot linger and trigger an accidental slide after landing.
    const downPressed = input.consume('down');
    const downHeld = input.isDown('down');
    const running = input.isDown('run');

    // --- Corner correction: nudge around a block edge clipped while rising ---
    if (body.blocked.up && direction && this.risingVelocity < -120) {
      if (this.scene.tryCornerCorrect?.(this, direction)) {
        body.velocity.y = this.risingVelocity * 0.88;
        body.blocked.up = false;
        this.scene.onCornerCorrect?.(this);
      }
    }

    if (this.grounded && direction) {
      this.lastGroundDir = direction;
      this.lastGroundMoveAt = time;
    }

    // --- Slide move: Down on the ground while carrying speed ---
    // A short grace window after releasing a direction lets touch players
    // switch a thumb from Right/Left to Down without losing the slide.
    let sliding = this.grounded && time < this.slideUntil;
    const recentRun = time - this.lastGroundMoveAt <= PHYSICS.SLIDE_GRACE_MS && this.lastGroundDir !== 0;
    const carryingSpeed = Math.abs(body.velocity.x) > PHYSICS.SLIDE_MIN_SPEED;
    if (this.grounded && downPressed && !jumpPressed && !sliding &&
        time > this.slideCooldownUntil && (carryingSpeed || recentRun)) {
      this.slideDir = Math.sign(body.velocity.x) || this.lastGroundDir || this.facing;
      if (Math.abs(body.velocity.x) < PHYSICS.SLIDE_KICK_SPEED) {
        body.velocity.x = this.slideDir * PHYSICS.SLIDE_KICK_SPEED;
      }
      this.slideUntil = time + PHYSICS.SLIDE_DURATION_MS;
      this.slideCooldownUntil = this.slideUntil + PHYSICS.SLIDE_COOLDOWN_MS;
      this.facing = this.slideDir;
      sliding = true;
      this.scene.onPlayerSlide?.(this, this.slideDir);
    }
    if (sliding && (jumpPressed || (direction && direction === -this.slideDir))) {
      this.slideUntil = 0;
      sliding = false;
    }

    let maxSpeed = this.stats.speed * (running ? PHYSICS.SPRINT_MULTIPLIER : 1);
    if (this.stats.special === 'glide' && jumpHeld && body.velocity.y > 0) maxSpeed *= 1.12;
    let targetVelocity = direction * maxSpeed;
    let acceleration;
    if (sliding) {
      const slideSpeed = Math.min(540, this.stats.speed * PHYSICS.SPRINT_MULTIPLIER * PHYSICS.SLIDE_MULTIPLIER);
      targetVelocity = this.slideDir * slideSpeed;
      acceleration = direction ? PHYSICS.RUN_ACCELERATION * 0.75 : PHYSICS.GROUND_DECELERATION * 0.4;
    } else if (this.grounded && direction && Math.sign(body.velocity.x) === -direction && Math.abs(body.velocity.x) > 110) {
      // Snappy pivot: faster turn-around plus a little skid feedback.
      acceleration = PHYSICS.TURN_ACCELERATION;
      if (time > this.skidUntil) this.scene.onPlayerSkid?.(this, direction);
      this.skidUntil = time + 130;
    } else {
      const airborne = !this.grounded;
      acceleration = direction
        ? (airborne ? PHYSICS.AIR_ACCELERATION : PHYSICS.RUN_ACCELERATION)
        : (airborne ? PHYSICS.AIR_DECELERATION : PHYSICS.GROUND_DECELERATION);
    }
    const velocityDelta = targetVelocity - body.velocity.x;
    const velocityStep = acceleration * dt;
    body.velocity.x += Math.sign(velocityDelta) * Math.min(Math.abs(velocityDelta), velocityStep);
    if (sliding) {
      this.facing = this.slideDir;
      if (this.flipX !== this.slideDir < 0) this.setFlipX(this.slideDir < 0);
    } else if (direction) {
      this.facing = direction;
      if (this.flipX !== direction < 0) this.setFlipX(direction < 0);
    }

    // Step over tiny terrain lips instead of catching on a wall.
    if (direction && this.grounded && (body.blocked.left || body.blocked.right)) {
      if (this.scene.tryStepUp(this, direction)) body.velocity.x = targetVelocity;
    }

    if (jumpPressed) {
      this.jumpBufferedUntil = time + PHYSICS.JUMP_BUFFER_MS;
      if (sliding) { this.slideUntil = 0; sliding = false; }
    }
    const canGroundJump = this.grounded || time < this.coyoteUntil;
    if (time < this.jumpBufferedUntil && canGroundJump) {
      // Down + jump drops through cloud platforms; a normal jump never does.
      const dropping = downHeld && this.grounded && this.scene.hasPlatformBelow(this);
      if (dropping) {
        this.dropThroughUntil = time + 280;
        // Move the sprite, not body.position: the next body preUpdate rebuilds
        // its position from the untouched game object and discards that nudge.
        this.y += 5;
        body.updateFromGameObject();
        body.velocity.y = 120;
        this.grounded = false;
      } else {
        body.velocity.y = this.stats.jump;
        this.grounded = false;
        this.coyoteUntil = 0;
        this.slideUntil = 0;
        this.scene.onPlayerJump(this);
      }
      this.jumpBufferedUntil = 0;
      this.hasDoubleJumped = false;
    } else if (jumpPressed && !this.grounded && !this.hasDoubleJumped &&
               (settings.assistMode || this.stats.special === 'flutter')) {
      body.velocity.y = this.stats.jump * (this.stats.special === 'flutter' ? 0.9 : 0.78);
      this.hasDoubleJumped = true;
      this.slideUntil = 0;
      // The air jump consumed this press; do not replay it as a ground jump
      // if the player lands inside the 170ms buffer window.
      this.jumpBufferedUntil = 0;
      this.scene.onPlayerJump(this, true);
    }

    // Releasing jump cuts the arc; holding it preserves the full height.
    if (this.jumpHeld && !jumpHeld && body.velocity.y < -180) body.velocity.y *= 0.48;
    this.jumpHeld = jumpHeld;
    if (jumpHeld && body.velocity.y > 0 && this.stats.special === 'float') body.velocity.y = Math.min(body.velocity.y, 175);
    if (jumpHeld && body.velocity.y > 0 && this.stats.special === 'glide') body.velocity.y = Math.min(body.velocity.y, 115);
    // Super Leaf grants a gentle floating descent to every hero.
    if (jumpHeld && body.velocity.y > 0 && this.hasLeaf && !this.groundPounding) body.velocity.y = Math.min(body.velocity.y, 150);

    // Ground pound: Down in mid-air (stronger for Wario), not while dropping
    // through a one-way platform.
    if (downPressed && !this.grounded && this.dropThroughUntil <= time && !this.groundPounding &&
        time > this.nextPoundAt) {
      this.groundPounding = true;
      this.slideUntil = 0;
      body.velocity.y = this.stats.special === 'groundpound'
        ? PHYSICS.GROUND_POUND_BOSS_SPEED
        : PHYSICS.GROUND_POUND_SPEED;
      body.velocity.x *= 0.4;
      this.scene.onGroundPoundStart?.(this);
    }

    if (input.consume('action')) this.scene.onPlayerAction(this);
    if (wasGroundPounding && this.grounded && !wasGrounded) {
      this.nextPoundAt = time + 300;
      this.scene.onGroundPound(this);
    }

    if (this.grounded && !wasGrounded && !wasGroundPounding && body.velocity.y >= 0) {
      this.scene.onPlayerLand(this, false);
    }
    if (body.velocity.y > PHYSICS.MAX_FALL_SPEED && !this.groundPounding) body.velocity.y = PHYSICS.MAX_FALL_SPEED;
    if (!this.grounded && body.velocity.y < -60) this.risingVelocity = body.velocity.y;
    if (this.grounded) this.risingVelocity = 0;
    this.updatePowerState(time);
    this.updateAnimation(time, direction, running, sliding, dt);
  }

  updatePowerState(time) {
    const reducedMotion = this.scene.reducedMotion;
    const shieldFlashing = time < this.shieldFlashUntil;
    if (shieldFlashing) this.setTint(0x9eeaff);
    if (this.isStar) {
      this.setAlpha(1);
      this.setTint(reducedMotion ? 0xffe28a : (Math.floor(time / 90) % 2 ? 0xffdf4d : 0xffffff));
      return;
    }
    if (time < this.invincibleUntil) {
      if (reducedMotion) {
        if (!shieldFlashing) this.setTint(0xffe28a);
        this.setAlpha(1);
      } else {
        this.setAlpha(Math.sin(time * 0.035) > 0 ? 1 : 0.45);
      }
      if (shieldFlashing) this.setTint(0x9eeaff);
      return;
    }
    this.setAlpha(1);
    if (this.canThrowIce) this.setTint(0xbef4ff);
    else if (this.hasLeaf) this.setTint(0xd6ffb8);
    else if (!shieldFlashing) this.clearTint();
  }

  updateAnimation(time, direction, running, sliding = false, dt = 16) {
    if (!this.grounded) {
      this.anims.play(`${this.characterId}_jump`, true);
      this.anims.timeScale = 1;
    } else if (sliding) {
      this.anims.play(`${this.characterId}_run`, true);
      this.anims.timeScale = 1.8;
    } else if (direction) {
      this.anims.play(`${this.characterId}_run`, true);
      this.anims.timeScale = running ? 1.38 : 0.88 + Math.min(0.22, Math.abs(this.body.velocity.x) / 1400);
    } else {
      this.anims.play(`${this.characterId}_idle`, true);
      this.anims.timeScale = 1;
    }
    // Visual lean only — the Arcade AABB body stays axis-aligned and calibrated.
    let targetAngle = 0;
    if (!this.grounded) {
      targetAngle = this.groundPounding ? 0 : Phaser.Math.Clamp(this.body.velocity.x / 85, -6, 6);
    } else if (sliding) {
      targetAngle = this.slideDir * -15;
    } else if (time < this.skidUntil && direction) {
      targetAngle = -direction * 9;
    } else if (direction) {
      targetAngle = direction * 2.6 + Phaser.Math.Clamp(this.body.velocity.x / 220, -2, 2);
    }
    const blend = Math.min(1, (dt / 1000) * 14);
    this.setAngle(Phaser.Math.Linear(this.angle || 0, targetAngle, blend));
  }

  bounce(combo = 1, holdJump = false) {
    this.setVelocityY(Math.max(-540, PHYSICS.STOMP_VELOCITY - (combo - 1) * 28));
    this.grounded = false;
    this.coyoteUntil = 0;
    this.hasDoubleJumped = false;
    this.jumpBufferedUntil = 0;
    this.groundPounding = false;
    this.slideUntil = 0;
    if (holdJump) this.jumpHeld = true;
  }

  spawnProtect(duration = 1500) {
    const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 1500;
    this.invincibleUntil = Math.max(this.invincibleUntil, this.scene.time.now + safeDuration);
  }

  protect(duration = 14000) {
    this.shield = true;
    this.scene.showPowerup('Super guard', 'Absorbs one hit', duration);
  }

  // Fire, Ice and Leaf all own the Power button; the newest pickup wins so the
  // move kids just earned is always the one that fires.
  enableFire(duration = PHYSICS.POWERUP_FIRE_MS) {
    this.iceUntil = 0;
    this.leafUntil = 0;
    this.fireUntil = this.scene.time.now + duration;
    this.scene.showPowerup('Fire flower', 'Press X / F or Power to throw', duration);
  }

  enableIce(duration = PHYSICS.POWERUP_ICE_MS) {
    this.fireUntil = 0;
    this.leafUntil = 0;
    this.iceUntil = this.scene.time.now + duration;
    this.scene.showPowerup('Ice flower', 'Freeze foes with X / F or Power', duration);
  }

  enableLeaf(duration = PHYSICS.POWERUP_LEAF_MS) {
    this.fireUntil = 0;
    this.iceUntil = 0;
    this.leafUntil = this.scene.time.now + duration;
    this.scene.showPowerup('Super leaf', 'Hold Jump to float · Power for leaf spin', duration);
  }

  makeStar(duration = PHYSICS.POWERUP_STAR_MS) {
    this.starUntil = this.scene.time.now + duration;
    this.scene.showPowerup('Super star', 'Invincible!', duration);
  }

  enableMagnet(duration = PHYSICS.POWERUP_MAGNET_MS) {
    this.magnetUntil = this.scene.time.now + duration;
    this.scene.showPowerup('Super bell', 'Coins come to you', duration);
  }

  clearPowerups() {
    this.shield = false;
    this.petalGuard = false;
    this.starUntil = 0;
    this.fireUntil = 0;
    this.iceUntil = 0;
    this.leafUntil = 0;
    this.magnetUntil = 0;
    this.shieldFlashUntil = 0;
    this.groundPounding = false;
    this.slideUntil = 0;
  }

  hurt() {
    if (this.isInvincible) return 'invincible';
    if (this.shield || this.petalGuard) {
      // A mushroom guard and Daisy's petal guard are separate protective
      // layers. A single hit must consume only the outermost layer.
      if (this.shield) this.shield = false;
      else this.petalGuard = false;
      this.invincibleUntil = this.scene.time.now + 1800;
      this.shieldFlashUntil = this.invincibleUntil;
      this.setVelocityY(-260);
      this.scene.onShieldBreak(this);
      return 'shield';
    }
    return 'hurt';
  }
}

export default Player;
