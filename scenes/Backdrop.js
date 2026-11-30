import * as Phaser from 'phaser';
import { GAME_W, GAME_H, DEPTH } from '../utils/Constants.js';
import { settings } from '../utils/GameState.js';

const THEMES = {
  meadow: { top: '#43a7ee', bottom: '#c8efff', far: '#8bc9d8', mountain: '#68a7a0', hill: '#3e9b59', near: '#237349', light: '#fff2b8' },
  cavern: { top: '#100d26', bottom: '#302252', far: '#292044', mountain: '#403568', hill: '#2d2852', near: '#191631', light: '#bc9cff' },
  sky: { top: '#2f7fe0', bottom: '#e6f9ff', far: '#a9cde6', mountain: '#6e9fc4', hill: '#dff5fb', near: '#a6d4e4', light: '#fff0b5', sunX: 0.82, sunY: 0.15 },
  ocean: { top: '#155f86', bottom: '#ffd3a3', far: '#2f7f95', mountain: '#3b7280', hill: '#1d6b76', near: '#103f52', light: '#ffd27a', sunX: 0.67, sunY: 0.53, sunRadius: 240 },
  castle: { top: '#21182f', bottom: '#603448', far: '#493044', mountain: '#65404e', hill: '#422b3e', near: '#271e30', light: '#ffad67' }
};

function colorNumber(hex) { return typeof hex === 'number' ? hex : Phaser.Display.Color.HexStringToColor(hex).color; }

function skyTexture(scene, themeName, theme) {
  const key = `sky_${themeName}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = GAME_W;
  canvas.height = GAME_H;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, GAME_H);
  gradient.addColorStop(0, theme.top);
  gradient.addColorStop(1, theme.bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, GAME_W, GAME_H);
  const sunX = GAME_W * (theme.sunX ?? 0.78);
  const sunY = GAME_H * (theme.sunY ?? 0.19);
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, theme.sunRadius ?? 190);
  glow.addColorStop(0, `${theme.light}ee`);
  glow.addColorStop(0.2, `${theme.light}66`);
  glow.addColorStop(1, `${theme.light}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, GAME_W, GAME_H);
  if (themeName === 'ocean') {
    // Warm haze sitting over the waterline so the reef reads as a sunset lagoon.
    const haze = ctx.createLinearGradient(0, GAME_H * 0.38, 0, GAME_H);
    haze.addColorStop(0, 'rgba(255,196,128,0)');
    haze.addColorStop(0.55, 'rgba(255,196,128,0.22)');
    haze.addColorStop(1, 'rgba(255,196,128,0.05)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, GAME_W, GAME_H);
  }
  scene.textures.addCanvas(key, canvas);
  return key;
}

function smoothHill(g, base, width, topColor, bottomColor, seed, amplitude = 70, alpha = 1) {
  g.fillGradientStyle(colorNumber(topColor), colorNumber(topColor), colorNumber(bottomColor), colorNumber(bottomColor), alpha);
  g.beginPath();
  g.moveTo(-160, GAME_H + 40);
  for (let x = -160; x <= width + 320; x += 8) {
    const wave = Math.sin((x + seed) * 0.0055) * 0.62 + Math.sin((x + seed) * 0.014) * 0.25;
    g.lineTo(x, base - amplitude * (wave + 1) * 0.5);
  }
  g.lineTo(width + 320, GAME_H + 40);
  g.closePath();
  g.fillPath();
}

function cloud(g, x, y, scale = 1, alpha = 1) {
  g.fillStyle(0x315d7c, 0.10 * alpha);
  g.fillEllipse(x + 5 * scale, y + 15 * scale, 104 * scale, 26 * scale);
  g.fillStyle(0xffffff, 0.96 * alpha);
  g.fillCircle(x - 30 * scale, y + 8 * scale, 20 * scale);
  g.fillCircle(x - 8 * scale, y - 2 * scale, 29 * scale);
  g.fillCircle(x + 23 * scale, y + 2 * scale, 24 * scale);
  g.fillCircle(x + 45 * scale, y + 10 * scale, 17 * scale);
  g.fillRoundedRect(x - 47 * scale, y + 7 * scale, 99 * scale, 20 * scale, 10 * scale);
  g.fillStyle(0xd7edf7, 0.55 * alpha);
  g.fillEllipse(x + 2 * scale, y + 20 * scale, 76 * scale, 10 * scale);
  g.fillStyle(0xffffff, 0.55 * alpha);
  g.fillEllipse(x - 10 * scale, y - 11 * scale, 27 * scale, 10 * scale);
}

function tree(g, x, y, scale, palette) {
  g.fillStyle(0x6c4934, 0.22);
  g.fillEllipse(x + 5 * scale, y + 3 * scale, 58 * scale, 13 * scale);
  g.fillGradientStyle(colorNumber('#936747'), colorNumber('#6d4532'), colorNumber('#60402f'), colorNumber('#8a6041'), 1);
  g.fillRoundedRect(x - 7 * scale, y - 72 * scale, 14 * scale, 78 * scale, 5 * scale);
  g.fillStyle(0xe0b47c, 0.32);
  g.fillRoundedRect(x - 4 * scale, y - 67 * scale, 3 * scale, 62 * scale, 2 * scale);
  g.fillGradientStyle(colorNumber(palette.hill), colorNumber(palette.near), colorNumber(palette.near), colorNumber(palette.hill), 1);
  g.fillCircle(x - 22 * scale, y - 75 * scale, 30 * scale);
  g.fillCircle(x + 23 * scale, y - 73 * scale, 29 * scale);
  g.fillCircle(x, y - 100 * scale, 37 * scale);
  g.fillStyle(0xffffff, 0.14);
  g.fillEllipse(x - 13 * scale, y - 118 * scale, 31 * scale, 15 * scale);
  g.fillStyle(0xffffff, 0.07);
  g.fillCircle(x + 24 * scale, y - 77 * scale, 18 * scale);
}

function mountain(g, x, base, width, height, top, bottom) {
  g.fillGradientStyle(colorNumber(top), colorNumber(top), colorNumber(bottom), colorNumber(bottom), 0.92);
  g.beginPath();
  g.moveTo(x - width * 0.58, base);
  g.lineTo(x - width * 0.18, base - height * 0.56);
  g.lineTo(x, base - height);
  g.lineTo(x + width * 0.16, base - height * 0.61);
  g.lineTo(x + width * 0.58, base);
  g.closePath();
  g.fillPath();
  g.fillStyle(0xffffff, 0.22);
  g.beginPath();
  g.moveTo(x - width * 0.13, base - height * 0.72);
  g.lineTo(x, base - height);
  g.lineTo(x + width * 0.14, base - height * 0.7);
  g.lineTo(x + width * 0.03, base - height * 0.76);
  g.closePath();
  g.fillPath();
}

function crystal(g, x, y, scale, hue) {
  g.fillStyle(hue, 0.10);
  g.fillCircle(x, y - 20 * scale, 48 * scale);
  g.fillGradientStyle(0xd9c8ff, hue, hue, 0x59449b, 0.92);
  g.fillTriangle(x, y - 82 * scale, x - 19 * scale, y - 18 * scale, x + 19 * scale, y - 18 * scale);
  g.fillTriangle(x - 4 * scale, y - 62 * scale, x - 26 * scale, y - 6 * scale, x + 2 * scale, y - 6 * scale);
  g.fillStyle(0xffffff, 0.42);
  g.fillTriangle(x, y - 78 * scale, x - 5 * scale, y - 24 * scale, x + 3 * scale, y - 24 * scale);
}

function skyIsland(g, x, y, scale, alpha = 1, tree = true) {
  // A soft halo keeps the rock silhouette readable against the bright sky.
  g.fillStyle(0xffffff, 0.10 * alpha);
  g.fillEllipse(x, y + 12 * scale, 224 * scale, 46 * scale);

  g.fillStyle(0x557f9c, alpha);
  g.beginPath();
  g.moveTo(x - 100 * scale, y);
  g.lineTo(x - 74 * scale, y + 20 * scale);
  g.lineTo(x - 46 * scale, y + 36 * scale);
  g.lineTo(x - 14 * scale, y + 86 * scale);
  g.lineTo(x + 10 * scale, y + 56 * scale);
  g.lineTo(x + 42 * scale, y + 30 * scale);
  g.lineTo(x + 74 * scale, y + 16 * scale);
  g.lineTo(x + 100 * scale, y);
  g.closePath();
  g.fillPath();
  g.fillStyle(0x35556d, alpha * 0.55);
  g.beginPath();
  g.moveTo(x - 46 * scale, y + 36 * scale);
  g.lineTo(x - 14 * scale, y + 86 * scale);
  g.lineTo(x + 10 * scale, y + 56 * scale);
  g.lineTo(x + 42 * scale, y + 30 * scale);
  g.lineTo(x + 16 * scale, y + 24 * scale);
  g.closePath();
  g.fillPath();

  // Grassy cap and a bright rolling edge.
  g.fillStyle(0x5fb586, alpha);
  g.fillEllipse(x, y - 2 * scale, 204 * scale, 30 * scale);
  g.fillStyle(0x8fd7a8, alpha * 0.75);
  g.fillEllipse(x, y - 8 * scale, 184 * scale, 16 * scale);
  g.fillStyle(0xffffff, 0.18 * alpha);
  g.fillEllipse(x - 18 * scale, y - 12 * scale, 72 * scale, 8 * scale);

  g.lineStyle(Math.max(1, 2 * scale), 0x3f8f66, 0.65 * alpha);
  for (const vine of [-66, -30, 18, 56]) {
    g.beginPath();
    g.moveTo(x + vine * scale, y + 4 * scale);
    g.lineTo(x + (vine + 8) * scale, y + (30 + Math.abs(vine) % 24) * scale);
    g.strokePath();
  }

  if (tree) {
    const t = scale * 0.9;
    g.fillStyle(0x7a5238, 0.95 * alpha);
    g.fillRoundedRect(x - 4 * t, y - 44 * t, 8 * t, 42 * t, 3 * t);
    g.fillStyle(0x3f8f66, alpha);
    g.fillCircle(x, y - 56 * t, 22 * t);
    g.fillCircle(x - 17 * t, y - 48 * t, 15 * t);
    g.fillCircle(x + 17 * t, y - 47 * t, 15 * t);
    g.fillStyle(0xffffff, 0.12 * alpha);
    g.fillEllipse(x - 6 * t, y - 62 * t, 18 * t, 8 * t);
  }
}

function bird(g, x, y, scale, color, alpha) {
  g.lineStyle(Math.max(1, 1.8 * scale), color, alpha);
  g.beginPath();
  g.moveTo(x - 11 * scale, y);
  g.lineTo(x - 4 * scale, y - 5 * scale);
  g.lineTo(x, y);
  g.lineTo(x + 4 * scale, y - 5 * scale);
  g.lineTo(x + 11 * scale, y);
  g.strokePath();
}

function seaStack(g, x, base, width, height, top, bottom, alpha = 1) {
  g.fillStyle(bottom, alpha);
  g.beginPath();
  g.moveTo(x - width * 0.5, base);
  g.lineTo(x - width * 0.38, base - height * 0.45);
  g.lineTo(x - width * 0.26, base - height * 0.92);
  g.lineTo(x - width * 0.08, base - height);
  g.lineTo(x + width * 0.2, base - height * 0.86);
  g.lineTo(x + width * 0.38, base - height * 0.42);
  g.lineTo(x + width * 0.5, base);
  g.closePath();
  g.fillPath();
  g.fillStyle(top, alpha * 0.55);
  g.fillEllipse(x, base - height * 0.88, width * 0.56, height * 0.26);

  g.fillStyle(0xffffff, 0.08 * alpha);
  g.fillEllipse(x - width * 0.1, base - height * 0.8, width * 0.24, height * 0.16);
  g.fillStyle(0x0b3440, 0.34 * alpha);
  g.fillEllipse(x + width * 0.04, base - height * 0.28, width * 0.22, height * 0.4);

  // Coral and spray catch the sunset light on the rock tops.
  g.fillStyle(0xff9b85, 0.55 * alpha);
  g.fillCircle(x - width * 0.12, base - height * 0.96, 6);
  g.fillCircle(x + width * 0.1, base - height * 0.98, 5);
  g.fillCircle(x + width * 0.26, base - height * 0.9, 4);
}

function coralFan(g, x, y, scale, color, alpha = 1) {
  const tips = [];
  g.lineStyle(Math.max(1, 1.8 * scale), color, alpha);
  for (const angle of [-1.0, -0.62, -0.25, 0.1, 0.45, 0.8]) {
    const ex = x + Math.sin(angle) * 46 * scale;
    const ey = y - Math.cos(angle) * 62 * scale;
    tips.push([ex, ey]);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(ex, ey);
    g.strokePath();
  }
  g.fillStyle(color, alpha);
  for (const [ex, ey] of tips) g.fillCircle(ex, ey, 2.6 * scale);
}

function fishSchool(g, x, y, scale, color, alpha) {
  g.fillStyle(color, alpha);
  for (const [dx, dy] of [[0, 0], [28, -12], [52, 6], [80, -6]]) {
    const fx = x + dx * scale;
    const fy = y + dy * scale;
    g.fillEllipse(fx, fy, 13 * scale, 6 * scale);
    g.fillTriangle(fx - 8 * scale, fy, fx - 3 * scale, fy - 4 * scale, fx - 3 * scale, fy + 4 * scale);
  }
}

function waveCrests(g, y, width, color, alpha) {
  g.lineStyle(2, color, alpha);
  for (let x = -40; x < width + 80; x += 84) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 16, y - 5);
    g.lineTo(x + 32, y);
    g.lineTo(x + 48, y - 5);
    g.lineTo(x + 64, y);
    g.strokePath();
  }
}

function addMotes(scene, worldWidth, color, count, minY = 90) {
  const motes = [];
  const floor = Math.max(40, Math.min(minY, 400));
  for (let index = 0; index < count; index++) {
    const x = 80 + Math.random() * (worldWidth - 160);
    const y = floor + Math.random() * (420 - floor);
    const mote = scene.add.circle(x, y, 1.5 + Math.random() * 1.8, color, 0.18 + Math.random() * 0.25).setDepth(DEPTH.DECOR - 1);
    const tween = scene.tweens.add({
      targets: mote, y: y - 20 - Math.random() * 25, alpha: 0.05,
      duration: 2600 + Math.random() * 2800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
      delay: Math.random() * 1800
    });
    // Keep the objects alive so turning reduced motion off can restore them.
    const reducedMotion = settings.reducedMotion
      || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reducedMotion) {
      tween.pause();
      mote.setVisible(false);
    }
    motes.push({ mote, tween });
  }
  return motes;
}

export function createBackdrop(scene, themeName, worldWidth) {
  scene.ambientMotes = [];
  const source = THEMES[themeName] || THEMES.meadow;
  const palette = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, colorNumber(value)]));
  scene.cameras.main.setBackgroundColor(source.top);
  scene.add.image(0, 0, skyTexture(scene, themeName, source)).setOrigin(0).setDepth(DEPTH.BACKGROUND).setScrollFactor(0);

  const far = scene.add.graphics().setDepth(DEPTH.BACKGROUND + 1).setScrollFactor(0.12);
  const mid = scene.add.graphics().setDepth(DEPTH.BACKGROUND + 2).setScrollFactor(0.28);
  const near = scene.add.graphics().setDepth(DEPTH.BACKGROUND + 3).setScrollFactor(0.52);

  if (themeName === 'meadow') {
    for (let x = -100, i = 0; x < worldWidth + 500; x += 390, i++) {
      mountain(far, x + 150, 440, 430, 175 + (i % 3) * 22, '#b9e2e4', palette.far);
    }
    smoothHill(mid, 458, worldWidth + 500, '#78b68b', '#3e8e62', 160, 92);
    smoothHill(near, 505, worldWidth + 700, '#4ca95e', '#226f47', 520, 78);
    for (let x = 50, i = 0; x < worldWidth + 400; x += 165, i++) {
      tree(near, x, 486 + Math.sin(x * 0.01) * 9, 0.72 + (i % 4) * 0.06, palette);
    }
    for (let x = 110, i = 0; x < worldWidth + 500; x += 490, i++) {
      cloud(far, x, 82 + (i * 37) % 130, 0.8 + (i % 3) * 0.12, 0.92);
    }
    scene.ambientMotes = addMotes(scene, worldWidth, 0xfff2b0, 14);
  } else if (themeName === 'sky') {
    // High-altitude cloud sea with drifting islands instead of a generic
    // mountain horizon, so the sky world never reads like the ocean level.
    for (let x = -140, i = 0; x < worldWidth + 500; x += 300, i++) {
      cloud(far, x, 300 + (i * 37) % 90, 1.3, 0.34);
    }
    for (let x = 120, i = 0; x < worldWidth + 500; x += 620, i++) {
      skyIsland(far, x, 236 + (i * 53) % 100, 0.72, 0.62, false);
    }
    for (let x = -100, i = 0; x < worldWidth + 500; x += 280, i++) {
      cloud(mid, x, 424 + (i * 29) % 70, 1.05, 0.52);
    }
    for (let x = 70, i = 0; x < worldWidth + 520; x += 540, i++) {
      skyIsland(mid, x, 320 + (i * 47) % 80, 1.0, 1, true);
    }
    for (let x = 260, i = 0; x < worldWidth + 400; x += 700, i++) {
      skyIsland(near, x, 168 + (i * 31) % 60, 0.5, 0.6, false);
    }
    for (let x = 130, i = 0; x < worldWidth + 500; x += 520, i++) {
      cloud(far, x, 78 + (i * 43) % 100, 0.9, 0.92);
    }
    near.lineStyle(2, 0x3f6f8e, 0.32);
    for (let x = 220, i = 0; x < worldWidth + 400; x += 760, i++) {
      bird(near, x, 186 + (i * 43) % 80, 0.8, 0x3f6f8e, 0.34);
      bird(near, x + 48, 206 + (i * 37) % 70, 0.6, 0x3f6f8e, 0.26);
    }
    scene.ambientMotes = addMotes(scene, worldWidth, 0xffffff, 18);
  } else if (themeName === 'cavern') {
    far.fillGradientStyle(palette.far, palette.far, palette.mountain, palette.mountain, 1);
    far.fillRect(-200, 0, worldWidth + 600, 250);
    for (let x = -40, i = 0; x < worldWidth + 400; x += 150, i++) {
      far.fillGradientStyle(palette.mountain, palette.mountain, palette.hill, palette.hill, 1);
      far.beginPath();
      far.moveTo(x - 45, 0); far.lineTo(x + 45, 0); far.lineTo(x + 12, 125 + (i * 53) % 130); far.closePath(); far.fillPath();
    }
    mid.fillStyle(palette.light, 0.055);
    for (let x = 210; x < worldWidth + 400; x += 540) {
      mid.fillTriangle(x, 0, x + 150, 0, x - 90, 520);
      mid.fillTriangle(x + 35, 0, x + 110, 0, x - 40, 520);
    }
    smoothHill(mid, 500, worldWidth + 500, '#45406d', '#252144', 20, 120);
    for (let x = 80, i = 0; x < worldWidth + 300; x += 250, i++) {
      crystal(mid, x, 486, 0.7 + (i % 3) * 0.16, i % 4 ? 0x8c72d8 : 0x4ac8c3);
    }
    scene.ambientMotes = addMotes(scene, worldWidth, 0xc7a6ff, 22, 210);
  } else if (themeName === 'ocean') {
    // Sunset lagoon: sea stacks, reef silhouettes and coral replace the
    // daytime cloud cards used by the sky world.
    for (let x = -80, i = 0; x < worldWidth + 600; x += 430, i++) {
      seaStack(far, x + 110, 505, 300, 190 + (i % 3) * 24, 0x2f7f95, 0x164957, 0.7);
    }
    smoothHill(mid, 500, worldWidth + 500, '#2b8794', '#145b6c', 110, 62);
    for (let x = 40, i = 0; x < worldWidth + 500; x += 340, i++) {
      seaStack(mid, x, 505, 170, 118 + (i % 4) * 18, 0x3b8f9c, 0x145260, 0.92);
    }
    fishSchool(far, 250, 292, 0.9, 0xffd9a1, 0.32);
    fishSchool(far, 1180, 246, 0.7, 0xffd9a1, 0.24);
    fishSchool(far, 2380, 304, 0.8, 0xffd9a1, 0.28);
    near.fillGradientStyle(palette.hill, palette.hill, palette.near, palette.near, 0.95);
    near.fillRect(-100, 512, worldWidth + 500, 90);
    waveCrests(near, 514, worldWidth, 0xffffff, 0.28);
    for (let x = 80, i = 0; x < worldWidth + 400; x += 260, i++) {
      coralFan(near, x, 524, 1.05 + (i % 3) * 0.1, i % 2 ? 0xff9b7f : 0xffc27a, 0.55);
    }
    scene.ambientMotes = addMotes(scene, worldWidth, 0xffe0a8, 16);
  } else {
    far.fillGradientStyle(palette.far, palette.far, palette.mountain, palette.mountain, 0.9);
    far.fillRect(-100, 60, worldWidth + 500, 480);
    for (let x = -60; x < worldWidth + 400; x += 260) {
      far.fillGradientStyle('#654052', '#654052', '#392638', '#392638', 1);
      far.fillRoundedRect(x, 145, 135, 395, 12);
      far.fillRoundedRect(x + 25, 92, 85, 90, 8);
      for (let crenel = 0; crenel < 4; crenel++) far.fillRoundedRect(x + 15 + crenel * 32, 70, 20, 48, 4);
      far.fillStyle(palette.light, 0.24);
      far.fillRoundedRect(x + 32, 215, 20, 52, 10);
      far.fillRoundedRect(x + 84, 215, 20, 52, 10);
      far.fillStyle(0x140f20, 0.5);
      far.fillRoundedRect(x + 49, 365, 38, 175, 18);
    }
    mid.fillStyle(palette.light, 0.06);
    for (let x = 170; x < worldWidth + 400; x += 390) mid.fillTriangle(x, 0, x + 80, 0, x - 140, 540);
    smoothHill(near, 520, worldWidth + 500, '#4b3040', '#241b2b', 60, 45);
    scene.ambientMotes = addMotes(scene, worldWidth, 0xffa65e, 24, 210);
  }

  // Soft cinematic edge shading, kept subtle so hazards retain full contrast.
  const vignetteKey = 'wb_vignette';
  if (!scene.textures.exists(vignetteKey)) {
    const canvas = document.createElement('canvas');
    canvas.width = GAME_W; canvas.height = GAME_H;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(GAME_W / 2, GAME_H / 2, 160, GAME_W / 2, GAME_H / 2, 590);
    gradient.addColorStop(0, 'rgba(8,14,30,0)');
    gradient.addColorStop(1, 'rgba(8,14,30,0.20)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, GAME_W, GAME_H);
    scene.textures.addCanvas(vignetteKey, canvas);
  }
  scene.add.image(0, 0, vignetteKey).setOrigin(0).setDepth(DEPTH.BACKGROUND + 8).setScrollFactor(0).setAlpha(0.65);
  return palette;
}

export function addMeadowDecor(scene, width, palette) {
  const decor = scene.add.graphics().setDepth(DEPTH.DECOR);
  const colors = [0xffd65b, 0xf278ad, 0xfff1cf];
  for (let x = 130; x < width - 80; x += 175) {
    if (x % 350 < 200) {
      decor.fillStyle(0x267344, 0.8);
      decor.fillRoundedRect(x - 1, 488, 3, 12, 2);
      decor.fillStyle(colors[(x / 175 | 0) % colors.length]);
      for (let petal = 0; petal < 5; petal++) {
        const angle = petal * Math.PI * 2 / 5;
        decor.fillCircle(x + Math.cos(angle) * 4, 487 + Math.sin(angle) * 4, 3);
      }
      decor.fillStyle(0xfff1cf);
      decor.fillCircle(x, 487, 2.4);
    }
  }
  void palette;
}
