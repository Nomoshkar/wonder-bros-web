import * as Phaser from 'phaser';
import { GAME_W, GAME_H, DEPTH } from '../utils/Constants.js';
import { settings } from '../utils/GameState.js';

/**
 * Canvas2D backdrop system.
 *
 * The game renders with Phaser's Canvas renderer, where Graphics gradient fills
 * are not supported. Every parallax layer is therefore pre-painted into a
 * cached, horizontally tiling Canvas2D strip using real gradients and layered
 * scenery, then scrolled as a TileSprite for crisp, cheap parallax.
 */

const STRIP_W = 1280;
const H = GAME_H;

const THEMES = {
  meadow: {
    top: '#2f8fe8', bottom: '#dff6ff', far: '#8fc8e0', mountain: '#6fb7c4', hill: '#5bc06c', near: '#2d8a55', light: '#fff2b8',
    sunX: 0.8, sunY: 0.16, sunRadius: 190
  },
  cavern: {
    top: '#0a0820', bottom: '#3a1c62', far: '#2a1e52', mountain: '#463473', hill: '#2c2354', near: '#171230', light: '#c79cff',
    sunX: 0.5, sunY: 0.85, sunRadius: 250
  },
  sky: {
    top: '#1a6fe0', bottom: '#fff3d0', far: '#a9d4f2', mountain: '#79a9d0', hill: '#e8f7ff', near: '#b7dff0', light: '#fff0b5',
    sunX: 0.82, sunY: 0.15, sunRadius: 200
  },
  ocean: {
    top: '#183a76', bottom: '#ffe4a8', far: '#3a7fa6', mountain: '#4a7488', hill: '#1e6c7a', near: '#0f3a50', light: '#ffd27a',
    sunX: 0.68, sunY: 0.56, sunRadius: 240
  },
  castle: {
    top: '#150c2a', bottom: '#c14a30', far: '#3b2140', mountain: '#5a2c42', hill: '#33203a', near: '#180f24', light: '#ff9a55',
    sunX: 0.74, sunY: 0.22, sunRadius: 190
  }
};

function toNumber(hex) {
  return typeof hex === 'number' ? hex : Phaser.Display.Color.HexStringToColor(hex).color;
}

function rgba(hex, alpha) {
  const num = typeof hex === 'number' ? hex : Number.parseInt(hex.replace('#', ''), 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 1) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function circle(ctx, x, y, r, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function ellipse(ctx, x, y, rx, ry, fill, stroke = null, lineWidth = 1, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function linear(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function radial(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function seeded(index) {
  const v = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Draw an element at x, wrapping around the strip edge so layers tile seamlessly. */
function tileDraw(ctx, x, margin, draw) {
  draw(x);
  if (x < margin) draw(x + STRIP_W);
  if (x > STRIP_W - margin) draw(x - STRIP_W);
}

function makeLayerTexture(scene, key, width, height, draw) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  draw(ctx, width, height);
  scene.textures.addCanvas(key, canvas);
  return key;
}

// ---------------------------------------------------------------------------
// Sky paintings
// ---------------------------------------------------------------------------

function paintSky(ctx, themeName, theme) {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  if (themeName === 'meadow') {
    gradient.addColorStop(0, '#2478da');
    gradient.addColorStop(0.45, '#5fb8f6');
    gradient.addColorStop(1, '#d9f4ff');
  } else if (themeName === 'cavern') {
    gradient.addColorStop(0, '#090720');
    gradient.addColorStop(0.5, '#1d1244');
    gradient.addColorStop(0.82, '#3d206e');
    gradient.addColorStop(1, '#6d2f92');
  } else if (themeName === 'sky') {
    gradient.addColorStop(0, '#1459cc');
    gradient.addColorStop(0.42, '#3f9cf2');
    gradient.addColorStop(0.78, '#a5dcff');
    gradient.addColorStop(1, '#fff1c9');
  } else if (themeName === 'ocean') {
    gradient.addColorStop(0, '#152c68');
    gradient.addColorStop(0.34, '#3568b0');
    gradient.addColorStop(0.58, '#f39a76');
    gradient.addColorStop(0.72, '#ffd08e');
    gradient.addColorStop(1, '#ffe9b8');
  } else {
    gradient.addColorStop(0, '#0e0820');
    gradient.addColorStop(0.45, '#2c1030');
    gradient.addColorStop(0.78, '#6e1f36');
    gradient.addColorStop(1, '#cf4a2e');
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, GAME_W, H);

  const sunX = GAME_W * (theme.sunX ?? 0.8);
  const sunY = H * (theme.sunY ?? 0.17);
  const radius = theme.sunRadius ?? 190;

  if (themeName === 'meadow') {
    // Fluffy background cloud bands.
    for (const [cx, cy, s, a] of [[140, 120, 1.1, 0.55], [520, 72, 0.8, 0.42], [760, 168, 1.25, 0.5], [880, 60, 0.65, 0.35]]) {
      softCloud(ctx, cx, cy, s, a);
    }
    glow(ctx, sunX, sunY, radius, 'rgba(255,246,190,', 0.95);
    circle(ctx, sunX, sunY, 44, radial(ctx, sunX - 12, sunY - 14, 4, 54, [[0, '#fffef2'], [0.55, '#ffe98f'], [1, '#ffcb54']]));
    // Distant birds.
    for (const [bx, by, bs] of [[310, 150, 1], [356, 132, 0.75], [640, 112, 0.8]]) {
      ctx.strokeStyle = 'rgba(38, 72, 108, 0.42)';
      ctx.lineWidth = 2 * bs;
      ctx.beginPath();
      ctx.moveTo(bx - 12 * bs, by);
      ctx.quadraticCurveTo(bx - 5 * bs, by - 7 * bs, bx, by);
      ctx.quadraticCurveTo(bx + 5 * bs, by - 7 * bs, bx + 12 * bs, by);
      ctx.stroke();
    }
  } else if (themeName === 'cavern') {
    // Starfield and deep magical glow.
    for (let i = 0; i < 70; i++) {
      const x = seeded(i + 1) * GAME_W;
      const y = seeded(i + 31) * H * 0.7;
      const r = 0.6 + seeded(i + 61) * 1.4;
      circle(ctx, x, y, r, `rgba(${i % 3 === 0 ? '255,214,255' : '190,235,255'},${0.25 + seeded(i) * 0.55})`);
    }
    const g1 = ctx.createRadialGradient(GAME_W * 0.28, H * 0.92, 10, GAME_W * 0.28, H * 0.92, 360);
    g1.addColorStop(0, 'rgba(86, 232, 226, 0.42)');
    g1.addColorStop(0.5, 'rgba(70, 120, 230, 0.16)');
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1; ctx.fillRect(0, 0, GAME_W, H);
    const g2 = ctx.createRadialGradient(GAME_W * 0.76, H * 0.86, 10, GAME_W * 0.76, H * 0.86, 380);
    g2.addColorStop(0, 'rgba(255, 120, 220, 0.34)');
    g2.addColorStop(0.55, 'rgba(160, 80, 230, 0.14)');
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, GAME_W, H);
  } else if (themeName === 'sky') {
    glow(ctx, sunX, sunY, radius, 'rgba(255,247,205,', 0.95);
    circle(ctx, sunX, sunY, 40, radial(ctx, sunX - 10, sunY - 12, 4, 48, [[0, '#fffef6'], [0.55, '#fff0a0'], [1, '#ffd25e']]));
    ctx.save();
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 8; i++) {
      const angle = -0.2 + i * 0.28;
      ctx.strokeStyle = '#fff8d0';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(sunX + Math.cos(angle) * 58, sunY + Math.sin(angle) * 58);
      ctx.lineTo(sunX + Math.cos(angle) * 330, sunY + Math.sin(angle) * 330);
      ctx.stroke();
    }
    ctx.restore();
    for (const [cx, cy, s, a] of [[150, 190, 1.4, 0.5], [560, 240, 1.1, 0.42], [800, 330, 1.7, 0.48]]) {
      softCloud(ctx, cx, cy, s, a);
    }
  } else if (themeName === 'ocean') {
    // Low sunset sun and shimmering ocean glow.
    glow(ctx, sunX, sunY, radius + 60, 'rgba(255,214,140,', 0.95);
    circle(ctx, sunX, sunY, 62, radial(ctx, sunX - 16, sunY - 18, 5, 72, [[0, '#fffbe6'], [0.45, '#ffe08a'], [1, '#ff9c58']]));
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = linear(ctx, sunX, sunY + 40, sunX, H, [[0, '#fff3c4'], [0.55, '#ffc37a'], [1, 'rgba(255,180,120,0)']]);
    ctx.beginPath();
    ctx.moveTo(sunX - 54, sunY + 40);
    ctx.lineTo(sunX + 54, sunY + 40);
    ctx.lineTo(sunX + 140, H);
    ctx.lineTo(sunX - 140, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    for (const [cx, cy, s, a] of [[170, 110, 1.1, 0.4], [470, 180, 0.9, 0.35], [820, 96, 1.3, 0.4]]) {
      softCloud(ctx, cx, cy, s, a, 'rgba(255, 190, 150,');
    }
  } else {
    // Blood moon over the keep.
    glow(ctx, sunX, sunY, radius + 70, 'rgba(255,124,60,', 0.9);
    circle(ctx, sunX, sunY, 66, radial(ctx, sunX - 18, sunY - 18, 6, 78, [[0, '#ffe2b0'], [0.4, '#ff9a5c'], [1, '#c83a34']]));
    ctx.save();
    ctx.globalAlpha = 0.24;
    circle(ctx, sunX - 18, sunY - 10, 15, '#8f2430');
    circle(ctx, sunX + 20, sunY + 14, 20, '#8f2430');
    circle(ctx, sunX + 4, sunY - 26, 9, '#8f2430');
    ctx.restore();
    for (let i = 0; i < 48; i++) {
      const x = seeded(i + 4) * GAME_W;
      const y = seeded(i + 46) * H * 0.56;
      circle(ctx, x, y, 0.6 + seeded(i + 9) * 1.1, `rgba(255,220,190,${0.18 + seeded(i) * 0.4})`);
    }
  }
}

function glow(ctx, x, y, radius, rgbPrefix, alpha) {
  const g = ctx.createRadialGradient(x, y, 4, x, y, radius);
  g.addColorStop(0, `${rgbPrefix}${alpha})`);
  g.addColorStop(0.35, `${rgbPrefix}${alpha * 0.42})`);
  g.addColorStop(1, `${rgbPrefix}0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function softCloud(ctx, x, y, s, alpha, prefix = 'rgba(255,255,255,') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = `${prefix}${alpha * 0.55})`;
  ellipse(ctx, 0, 12, 90, 20, ctx.fillStyle);
  ctx.fillStyle = `${prefix}${alpha})`;
  circle(ctx, -42, 2, 24, ctx.fillStyle);
  circle(ctx, -10, -12, 34, ctx.fillStyle);
  circle(ctx, 32, -4, 28, ctx.fillStyle);
  circle(ctx, 62, 8, 18, ctx.fillStyle);
  roundRect(ctx, -62, 4, 140, 22, 11, ctx.fillStyle);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Meadow layers
// ---------------------------------------------------------------------------

function paintMeadowFar(ctx) {
  // Layered pastel mountains with snowy peaks.
  for (let i = 0; i < 4; i++) {
    const x = i * 320 + 60;
    tileDraw(ctx, x, 280, px => {
      const h = 200 + (i % 3) * 42;
      const base = 460;
      ctx.beginPath();
      ctx.moveTo(px - 240, base);
      ctx.quadraticCurveTo(px - 120, base - h * 0.45, px - 30, base - h * 0.86);
      ctx.lineTo(px, base - h);
      ctx.lineTo(px + 40, base - h * 0.78);
      ctx.quadraticCurveTo(px + 150, base - h * 0.36, px + 250, base);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, 0, base - h, 0, base, [[0, '#b9e4ec'], [0.5, '#82c6d6'], [1, '#5aa7be']]);
      ctx.fill();
      // Sunlit face.
      ctx.beginPath();
      ctx.moveTo(px, base - h);
      ctx.lineTo(px + 40, base - h * 0.78);
      ctx.quadraticCurveTo(px + 100, base - h * 0.5, px + 165, base - h * 0.16);
      ctx.lineTo(px + 30, base - h * 0.2);
      ctx.quadraticCurveTo(px + 20, base - h * 0.55, px, base - h);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fill();
      // Snow cap.
      ctx.beginPath();
      ctx.moveTo(px - 30, base - h * 0.86);
      ctx.lineTo(px, base - h);
      ctx.lineTo(px + 40, base - h * 0.78);
      ctx.lineTo(px + 16, base - h * 0.72);
      ctx.lineTo(px + 2, base - h * 0.8);
      ctx.lineTo(px - 12, base - h * 0.72);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fill();
    });
  }
  // Low cloud bank on the horizon.
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillRect(0, 400, STRIP_W, 160);
}

function drawTree(ctx, x, y, s, dark = false) {
  ctx.fillStyle = 'rgba(40,30,40,0.18)';
  ellipse(ctx, x + 6 * s, y + 4 * s, 42 * s, 10 * s, ctx.fillStyle);
  ctx.fillStyle = linear(ctx, x - 10 * s, 0, x + 10 * s, 0, [[0, '#9a6b42'], [0.6, '#74492f'], [1, '#553222']]);
  roundRect(ctx, x - 7 * s, y - 68 * s, 14 * s, 72 * s, 5 * s, ctx.fillStyle);
  ctx.fillStyle = 'rgba(255,225,170,0.25)';
  roundRect(ctx, x - 4 * s, y - 64 * s, 3.5 * s, 56 * s, 2 * s, ctx.fillStyle);
  const darkSet = ['#4aa95e', '#2f8650', '#1d6541'];
  const lightSet = ['#8ce07d', '#4cae62', '#2a7c4a'];
  const colors = dark ? darkSet : lightSet;
  ctx.fillStyle = radial(ctx, x - 14 * s, y - 104 * s, 4, 66 * s, [[0, colors[0]], [0.55, colors[1]], [1, colors[2]]]);
  circle(ctx, x - 26 * s, y - 78 * s, 30 * s, ctx.fillStyle);
  circle(ctx, x + 27 * s, y - 76 * s, 28 * s, ctx.fillStyle);
  circle(ctx, x, y - 106 * s, 38 * s, ctx.fillStyle);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ellipse(ctx, x - 12 * s, y - 124 * s, 20 * s, 8 * s, ctx.fillStyle, null, 1, -0.3);
}

function paintMeadowMid(ctx) {
  // Rolling hills.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 16) {
    const y = 438 - Math.sin((x / STRIP_W) * Math.PI * 2) * 28 - Math.sin((x / STRIP_W) * Math.PI * 6 + 1) * 12;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 390, 0, H, [[0, '#8ed77d'], [0.35, '#59b968'], [1, '#2c8a56']]);
  ctx.fill();
  // Hilltop highlight.
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= STRIP_W; x += 16) {
    const y = 438 - Math.sin((x / STRIP_W) * Math.PI * 2) * 28 - Math.sin((x / STRIP_W) * Math.PI * 6 + 1) * 12;
    if (x === 0) ctx.moveTo(x, y + 4); else ctx.lineTo(x, y + 4);
  }
  ctx.stroke();
  // Windmill and tiny mushroom cottage villages on the ridge.
  for (const [x, s] of [[200, 1], [840, 0.85]]) {
    tileDraw(ctx, x, 90, px => {
      const base = 422;
      ctx.fillStyle = '#f4e6c4';
      roundRect(ctx, px - 26 * s, base - 66 * s, 52 * s, 68 * s, 6 * s, ctx.fillStyle, 'rgba(70,50,60,0.35)', 2);
      ctx.fillStyle = '#e2574c';
      ctx.beginPath();
      ctx.moveTo(px - 34 * s, base - 62 * s);
      ctx.lineTo(px, base - 104 * s);
      ctx.lineTo(px + 34 * s, base - 62 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8fc9ff';
      roundRect(ctx, px - 14 * s, base - 42 * s, 14 * s, 18 * s, 3 * s, ctx.fillStyle);
      roundRect(ctx, px + 4 * s, base - 42 * s, 14 * s, 18 * s, 3 * s, ctx.fillStyle);
      ctx.fillStyle = '#7a4a35';
      roundRect(ctx, px - 8 * s, base - 20 * s, 16 * s, 22 * s, 3 * s, ctx.fillStyle);
    });
  }
  for (let i = 0; i < 9; i++) {
    const x = 90 + i * 142 + seeded(i + 3) * 30;
    const s = 0.62 + (i % 3) * 0.14;
    tileDraw(ctx, x, 70, px => drawTree(ctx, px, 446 + (i % 2) * 8, s, false));
  }
}

function paintMeadowNear(ctx) {
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 16) {
    const y = 486 - Math.sin((x / STRIP_W) * Math.PI * 4 + 0.6) * 22 - Math.sin((x / STRIP_W) * Math.PI * 2) * 14;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 440, 0, H, [[0, '#5cba68'], [0.4, '#318f58'], [1, '#1b6444']]);
  ctx.fill();
  for (let i = 0; i < 7; i++) {
    const x = 60 + i * 190 + seeded(i + 12) * 40;
    const s = 0.95 + (i % 3) * 0.18;
    tileDraw(ctx, x, 120, px => drawTree(ctx, px, 502, s, true));
  }
  // Flowers & bushes along the base.
  for (let i = 0; i < 22; i++) {
    const x = (i / 22) * STRIP_W + seeded(i + 21) * 26;
    tileDraw(ctx, x, 40, px => {
      const y = 512 + (i % 3) * 8;
      ctx.fillStyle = '#1f7048';
      circle(ctx, px - 10, y, 10, ctx.fillStyle);
      circle(ctx, px + 4, y - 4, 13, ctx.fillStyle);
      circle(ctx, px + 15, y + 2, 9, ctx.fillStyle);
      const color = ['#ffd65b', '#ff8ebd', '#fff4d0'][i % 3];
      for (let p = 0; p < 5; p++) {
        const angle = (p / 5) * Math.PI * 2;
        circle(ctx, px + Math.cos(angle) * 5, y - 16 + Math.sin(angle) * 5, 3, color);
      }
      circle(ctx, px, y - 16, 2.4, '#ffb03c');
    });
  }
}

// ---------------------------------------------------------------------------
// Cavern layers
// ---------------------------------------------------------------------------

function drawCrystalCluster(ctx, x, y, s, colors, glowColor) {
  const g = ctx.createRadialGradient(x, y - 30 * s, 4, x, y - 30 * s, 70 * s);
  g.addColorStop(0, rgba(glowColor, 0.4));
  g.addColorStop(1, rgba(glowColor, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - 80 * s, y - 110 * s, 160 * s, 160 * s);
  const shards = [[0, -84, 17, 66], [-22, -52, 13, 48], [21, -58, 12, 46], [36, -32, 9, 28]];
  for (let i = 0; i < shards.length; i++) {
    const [dx, top, w, len] = shards[i];
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + top * s);
    ctx.lineTo(x + (dx + w) * s, y + (top + len * 0.72) * s);
    ctx.lineTo(x + (dx + w * 0.7) * s, y + 4 * s);
    ctx.lineTo(x + (dx - w * 0.7) * s, y + 4 * s);
    ctx.lineTo(x + (dx - w) * s, y + (top + len * 0.72) * s);
    ctx.closePath();
    ctx.fillStyle = linear(ctx, x + (dx - w) * s, y + top * s, x + (dx + w) * s, y + 4 * s,
      [[0, colors[0]], [0.45, colors[1]], [1, colors[2]]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 8, 40, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + top * s);
    ctx.lineTo(x + (dx + w * 0.2) * s, y + 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

function drawCaveMushroom(ctx, x, y, s, capA, capB, glowColor) {
  const g = ctx.createRadialGradient(x, y - 70 * s, 6, x, y - 70 * s, 110 * s);
  g.addColorStop(0, rgba(glowColor, 0.36));
  g.addColorStop(1, rgba(glowColor, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - 120 * s, y - 180 * s, 240 * s, 200 * s);
  ctx.fillStyle = linear(ctx, x - 10 * s, 0, x + 10 * s, 0, [[0, '#d9cdf2'], [0.6, '#9c8cc4'], [1, '#5f518c']]);
  roundRect(ctx, x - 7 * s, y - 64 * s, 14 * s, 66 * s, 6 * s, ctx.fillStyle);
  ctx.fillStyle = radial(ctx, x - 10 * s, y - 78 * s, 4, 52 * s, [[0, capA], [0.6, capB], [1, '#2a1a55']]);
  ctx.beginPath();
  ctx.ellipse(x, y - 58 * s, 42 * s, 26 * s, 0, Math.PI, Math.PI * 2);
  ctx.quadraticCurveTo(x + 26 * s, y - 50 * s, x, y - 52 * s);
  ctx.quadraticCurveTo(x - 26 * s, y - 50 * s, x - 42 * s, y - 58 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (const [dx, dy, r] of [[-20, -68, 4], [4, -76, 5], [23, -64, 3.2], [-4, -62, 2.6]]) {
    circle(ctx, x + dx * s, y + dy * s, r * s, ctx.fillStyle);
  }
}

function paintCavernFar(ctx) {
  // Cave ceiling with hanging stalactites.
  const top = linear(ctx, 0, 0, 0, 220, [[0, '#0b0822'], [0.6, '#22164c'], [1, 'rgba(34,22,76,0)']]);
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, STRIP_W, 220);
  for (let i = 0; i < 16; i++) {
    const x = i * 80 + seeded(i + 2) * 20;
    const h = 60 + seeded(i + 9) * 110;
    tileDraw(ctx, x, 60, px => {
      ctx.beginPath();
      ctx.moveTo(px - 26, 0);
      ctx.lineTo(px + 26, 0);
      ctx.lineTo(px + 6, h * 0.7);
      ctx.lineTo(px, h);
      ctx.lineTo(px - 7, h * 0.68);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, px, 0, px, h, [[0, '#2a1f55'], [0.6, '#3f3178'], [1, '#5a4aa0']]);
      ctx.fill();
    });
  }
  // Distant glowing crystals & mushrooms.
  for (const [x, y, s, c] of [[160, 430, 0.9, ['#d9c8ff', '#8f7bff', '#4b3ba8']], [520, 470, 1.15, ['#c8fbff', '#5fe3ef', '#2a7cb8']], [880, 440, 0.95, ['#ffd0f7', '#ef7be0', '#8f34b0']], [1130, 480, 0.8, ['#c8fbff', '#5fe3ef', '#2a7cb8']]]) {
    tileDraw(ctx, x, 100, px => drawCrystalCluster(ctx, px, y, s, c, c[1]));
  }
  // Rock floor mist.
  ctx.fillStyle = linear(ctx, 0, 380, 0, H, [[0, 'rgba(70,50,130,0)'], [0.5, 'rgba(70,50,130,0.4)'], [1, 'rgba(20,14,48,0.9)']]);
  ctx.fillRect(0, 380, STRIP_W, 160);
}

function paintCavernMid(ctx) {
  // Rock arches / pillars.
  for (const [x, w, h] of [[120, 120, 300], [470, 90, 250], [740, 150, 330], [1060, 100, 270]]) {
    tileDraw(ctx, x, 160, px => {
      ctx.beginPath();
      ctx.moveTo(px - w / 2, H);
      ctx.quadraticCurveTo(px - w / 2 + 10, H - h * 0.55, px - w * 0.22, H - h);
      ctx.quadraticCurveTo(px, H - h - 26, px + w * 0.22, H - h);
      ctx.quadraticCurveTo(px + w / 2 - 10, H - h * 0.55, px + w / 2, H);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, px - w / 2, 0, px + w / 2, 0, [[0, '#2a2058'], [0.45, '#443582'], [1, '#1a1438']]);
      ctx.fill();
      ctx.fillStyle = 'rgba(140, 230, 255, 0.14)';
      for (let i = 0; i < 5; i++) {
        ellipse(ctx, px - w * 0.2 + seeded(i + px) * w * 0.4, H - h * (0.2 + (i % 3) * 0.2), 8, 4, ctx.fillStyle);
      }
    });
  }
  for (const [x, y, s, a, b, g] of [[250, 500, 1.15, '#c6fbff', '#4ed3e8', '#5fe3ef'], [620, 512, 0.95, '#ffd1f6', '#ec77db', '#ef7be0'], [940, 500, 1.2, '#d7c4ff', '#8d6ff0', '#a487ff']]) {
    tileDraw(ctx, x, 130, px => drawCaveMushroom(ctx, px, y, s, a, b, g));
  }
  ctx.fillStyle = linear(ctx, 0, 400, 0, H, [[0, 'rgba(60, 40, 120, 0)'], [0.65, 'rgba(60, 40, 120, 0.35)'], [1, 'rgba(18, 12, 42, 0.86)']]);
  ctx.fillRect(0, 400, STRIP_W, 140);
}

function paintCavernNear(ctx) {
  // Foreground dark rock shelf with luminous growths.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 20) {
    const y = 505 - Math.abs(Math.sin((x / STRIP_W) * Math.PI * 4)) * 26;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 460, 0, H, [[0, '#2a1f52'], [0.5, '#191233'], [1, '#0d0a1d']]);
  ctx.fill();
  for (const [x, s, a, b, g] of [[140, 0.7, '#ffd1f6', '#ec77db', '#ef7be0'], [430, 0.62, '#c6fbff', '#4ed3e8', '#5fe3ef'], [790, 0.76, '#d7c4ff', '#8d6ff0', '#a487ff'], [1090, 0.66, '#c6fbff', '#4ed3e8', '#5fe3ef']]) {
    tileDraw(ctx, x, 90, px => drawCaveMushroom(ctx, px, 520, s, a, b, g));
  }
  // Hanging vines.
  ctx.strokeStyle = 'rgba(40, 82, 96, 0.7)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 10; i++) {
    const x = 60 + i * 128;
    tileDraw(ctx, x, 30, px => {
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.bezierCurveTo(px + 14, 46, px - 12, 84, px + 6, 128 + (i % 3) * 22);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 230, 190, 0.35)';
      ellipse(ctx, px + 6, 132 + (i % 3) * 22, 7, 12, ctx.fillStyle);
    });
  }
}

// ---------------------------------------------------------------------------
// Sky layers
// ---------------------------------------------------------------------------

function drawFloatingIsland(ctx, x, y, s, withTree = true) {
  // Underside rock.
  ctx.beginPath();
  ctx.moveTo(x - 100 * s, y);
  ctx.lineTo(x - 72 * s, y + 22 * s);
  ctx.lineTo(x - 40 * s, y + 38 * s);
  ctx.lineTo(x - 12 * s, y + 88 * s);
  ctx.lineTo(x + 10 * s, y + 56 * s);
  ctx.lineTo(x + 44 * s, y + 32 * s);
  ctx.lineTo(x + 76 * s, y + 16 * s);
  ctx.lineTo(x + 100 * s, y);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, y, 0, y + 88 * s, [[0, '#7f6fc0'], [0.5, '#584b94'], [1, '#352d68']]);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 40 * s, y + 38 * s);
  ctx.lineTo(x - 12 * s, y + 88 * s);
  ctx.lineTo(x + 10 * s, y + 56 * s);
  ctx.lineTo(x + 27 * s, y + 30 * s);
  ctx.closePath();
  ctx.fillStyle = 'rgba(28, 24, 66, 0.4)';
  ctx.fill();
  // Grass cap.
  ellipse(ctx, x, y - 2 * s, 104 * s, 17 * s, linear(ctx, 0, y - 18 * s, 0, y + 14 * s, [[0, '#b8f48f'], [0.5, '#63c777'], [1, '#2f8f5c']]));
  ctx.strokeStyle = 'rgba(30, 96, 70, 0.55)';
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.ellipse(x, y - 2 * s, 100 * s, 14 * s, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();
  // Dangling vines.
  ctx.strokeStyle = 'rgba(50, 130, 92, 0.75)';
  ctx.lineWidth = 2.2 * s;
  for (const dx of [-62, -24, 22, 58]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * s, y + 6 * s);
    ctx.quadraticCurveTo(x + (dx + 10) * s, y + 30 * s, x + (dx + 4) * s, y + (46 + Math.abs(dx) % 18) * s);
    ctx.stroke();
  }
  if (withTree) {
    ctx.fillStyle = '#7a5238';
    roundRect(ctx, x - 5 * s, y - 54 * s, 10 * s, 52 * s, 4 * s, ctx.fillStyle);
    ctx.fillStyle = radial(ctx, x - 8 * s, y - 74 * s, 3, 38 * s, [[0, '#a6ee86'], [0.6, '#45b267'], [1, '#23804f']]);
    circle(ctx, x, y - 66 * s, 25 * s, ctx.fillStyle);
    circle(ctx, x - 19 * s, y - 56 * s, 17 * s, ctx.fillStyle);
    circle(ctx, x + 19 * s, y - 56 * s, 17 * s, ctx.fillStyle);
  }
}

function drawRainbowArc(ctx, cx, baseY, rx, ry) {
  const colors = ['#ff6b7a', '#ffa14f', '#ffe05a', '#7fe08a', '#5cc8ff', '#7d8cff', '#c17bff'];
  ctx.save();
  ctx.lineCap = 'butt';
  for (let i = 0; i < colors.length; i++) {
    ctx.beginPath();
    ctx.ellipse(cx, baseY, rx - i * 12, ry - i * 12, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = rgba(colors[i], 0.3);
    ctx.lineWidth = 12;
    ctx.stroke();
  }
  ctx.restore();
}

function paintSkyFar(ctx) {
  drawRainbowArc(ctx, STRIP_W * 0.5, 470, 470, 300);
  // Distant cloud banks.
  for (let i = 0; i < 6; i++) {
    const x = i * 218 + 70;
    const y = 330 + (i % 3) * 34;
    tileDraw(ctx, x, 130, px => softCloud(ctx, px, y, 1.2 + (i % 2) * 0.25, 0.55));
  }
  for (const [x, y, s] of [[220, 250, 0.72], [840, 212, 0.62], [1150, 268, 0.7]]) {
    tileDraw(ctx, x, 110, px => drawFloatingIsland(ctx, px, y, s, false));
  }
}

function paintSkyMid(ctx) {
  // Sea of clouds.
  for (let i = 0; i < 8; i++) {
    const x = i * 164 + 40;
    const y = 448 + (i % 2) * 18;
    tileDraw(ctx, x, 130, px => softCloud(ctx, px, y, 1.45 + (i % 3) * 0.18, 0.86));
  }
  ctx.fillStyle = linear(ctx, 0, 470, 0, H, [[0, 'rgba(255,255,255,0.4)'], [1, 'rgba(205,236,255,0.7)']]);
  ctx.fillRect(0, 470, STRIP_W, 70);
  for (const [x, y, s] of [[160, 330, 1.0], [520, 292, 0.86], [930, 336, 1.08]]) {
    tileDraw(ctx, x, 130, px => drawFloatingIsland(ctx, px, y, s, true));
  }
  // Tiny sky temple on the central island.
  tileDraw(ctx, 520, 90, px => {
    const y = 292;
    ctx.fillStyle = '#f6ecd2';
    roundRect(ctx, px - 26, y - 86, 52, 36, 4, ctx.fillStyle, 'rgba(103,86,120,0.5)', 2);
    ctx.fillStyle = '#ffd66c';
    ctx.beginPath();
    ctx.moveTo(px - 36, y - 84); ctx.lineTo(px, y - 112); ctx.lineTo(px + 36, y - 84); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7fc7ff';
    roundRect(ctx, px - 8, y - 76, 16, 22, 4, ctx.fillStyle);
    ctx.fillStyle = '#ffe9a6';
    circle(ctx, px, y - 118, 7, ctx.fillStyle);
  });
}

function paintSkyNear(ctx) {
  for (let i = 0; i < 7; i++) {
    const x = i * 190 + 60;
    const y = 512 + (i % 2) * 10;
    tileDraw(ctx, x, 160, px => softCloud(ctx, px, y, 1.75, 0.95));
  }
  // Sparkles.
  for (let i = 0; i < 18; i++) {
    const x = seeded(i + 71) * STRIP_W;
    const y = 80 + seeded(i + 91) * 360;
    const r = 2 + seeded(i + 11) * 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 2); ctx.lineTo(r * 0.5, -r * 0.5); ctx.lineTo(r * 2, 0); ctx.lineTo(r * 0.5, r * 0.5);
    ctx.lineTo(0, r * 2); ctx.lineTo(-r * 0.5, r * 0.5); ctx.lineTo(-r * 2, 0); ctx.lineTo(-r * 0.5, -r * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Ocean layers
// ---------------------------------------------------------------------------

function drawSeaStack(ctx, x, base, w, h, top, bottom, rim = '#ffbe86') {
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, base);
  ctx.lineTo(x - w * 0.38, base - h * 0.45);
  ctx.lineTo(x - w * 0.26, base - h * 0.9);
  ctx.lineTo(x - w * 0.08, base - h);
  ctx.lineTo(x + w * 0.2, base - h * 0.86);
  ctx.lineTo(x + w * 0.38, base - h * 0.42);
  ctx.lineTo(x + w * 0.5, base);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, x - w * 0.4, base - h, x + w * 0.4, base, [[0, top], [0.55, bottom], [1, '#0c2b3d']]);
  ctx.fill();
  // Sunset rim light on the lit side.
  ctx.beginPath();
  ctx.moveTo(x - w * 0.08, base - h);
  ctx.lineTo(x + w * 0.2, base - h * 0.86);
  ctx.lineTo(x + w * 0.38, base - h * 0.42);
  ctx.lineTo(x + w * 0.24, base - h * 0.5);
  ctx.lineTo(x + w * 0.08, base - h * 0.84);
  ctx.closePath();
  ctx.fillStyle = rgba(rim, 0.42);
  ctx.fill();
  ctx.fillStyle = rgba(rim, 0.62);
  circle(ctx, x - w * 0.12, base - h * 0.98, 5, ctx.fillStyle);
  circle(ctx, x + w * 0.1, base - h * 0.99, 4, ctx.fillStyle);
  circle(ctx, x + w * 0.26, base - h * 0.9, 3.4, ctx.fillStyle);
  ctx.fillStyle = 'rgba(8, 30, 46, 0.35)';
  ellipse(ctx, x + w * 0.04, base - h * 0.3, w * 0.12, h * 0.22, ctx.fillStyle);
}

function drawCoralFan(ctx, x, y, s, color, alpha = 0.85) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = 2.6 * s;
  for (const angle of [-1.05, -0.7, -0.35, 0, 0.35, 0.7, 1.05]) {
    const ex = x + Math.sin(angle) * 46 * s;
    const ey = y - Math.cos(angle) * 64 * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(angle) * 20 * s, y - Math.cos(angle) * 30 * s, ex, ey);
    ctx.stroke();
    circle(ctx, ex, ey, 3 * s, rgba(color, Math.min(1, alpha + 0.1)));
  }
}

function paintOceanFar(ctx) {
  // Distant islands and sea stacks on the horizon.
  ctx.fillStyle = 'rgba(255, 205, 150, 0.24)';
  ctx.fillRect(0, 300, STRIP_W, 240);
  for (let i = 0; i < 6; i++) {
    const x = i * 240 + 80;
    tileDraw(ctx, x, 160, px => drawSeaStack(ctx, px, 380, 200 + (i % 3) * 40, 120 + (i % 2) * 34, '#a85c72', '#5c345f', '#ffd08a'));
  }
  // Sea birds.
  ctx.strokeStyle = 'rgba(58, 34, 66, 0.55)';
  ctx.lineWidth = 2;
  for (const [bx, by, s] of [[260, 170, 1], [318, 150, 0.8], [720, 196, 0.9], [1030, 140, 0.7]]) {
    ctx.beginPath();
    ctx.moveTo(bx - 12 * s, by);
    ctx.quadraticCurveTo(bx - 5 * s, by - 7 * s, bx, by);
    ctx.quadraticCurveTo(bx + 5 * s, by - 7 * s, bx + 12 * s, by);
    ctx.stroke();
  }
  // Whale tail silhouette breaching.
  tileDraw(ctx, 560, 90, px => {
    ctx.fillStyle = '#2c3c64';
    ctx.beginPath();
    ctx.moveTo(px - 16, 360);
    ctx.quadraticCurveTo(px - 4, 330, px, 300);
    ctx.quadraticCurveTo(px - 34, 286, px - 42, 262);
    ctx.quadraticCurveTo(px - 12, 272, px + 2, 292);
    ctx.quadraticCurveTo(px + 16, 270, px + 42, 258);
    ctx.quadraticCurveTo(px + 32, 288, px + 4, 300);
    ctx.quadraticCurveTo(px + 10, 332, px + 20, 360);
    ctx.closePath();
    ctx.fill();
  });
}

function paintOceanMid(ctx) {
  // Ocean swell bands.
  for (let layer = 0; layer < 3; layer++) {
    const baseY = 392 + layer * 26;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= STRIP_W; x += 16) {
      const y = baseY + Math.sin((x / STRIP_W) * Math.PI * (6 + layer * 2) + layer) * (8 - layer * 2);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(STRIP_W, H);
    ctx.closePath();
    ctx.fillStyle = [
      linear(ctx, 0, baseY - 10, 0, baseY + 50, [[0, '#3e9db5'], [1, '#1d6a86']]),
      linear(ctx, 0, baseY - 10, 0, baseY + 50, [[0, '#2a88a4'], [1, '#165a78']]),
      linear(ctx, 0, baseY - 10, 0, baseY + 50, [[0, '#1f7594'], [1, '#0f4868']])
    ][layer];
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 238, 196, 0.42)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= STRIP_W; x += 16) {
      const y = baseY + Math.sin((x / STRIP_W) * Math.PI * (6 + layer * 2) + layer) * (8 - layer * 2);
      if (x === 0) ctx.moveTo(x, y + 2); else ctx.lineTo(x, y + 2);
    }
    ctx.stroke();
  }
  // Sea stacks with coral and a lighthouse.
  for (const [x, w, h] of [[130, 200, 190], [470, 140, 130], [760, 230, 210], [1080, 160, 160]]) {
    tileDraw(ctx, x, 150, px => drawSeaStack(ctx, px, 452, w, h, '#3e8fa2', '#174c62', '#ffc48c'));
  }
  tileDraw(ctx, 760, 90, px => {
    // Lighthouse on the tall stack.
    const y = 242;
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath();
    ctx.moveTo(px - 13, y + 54); ctx.lineTo(px - 9, y - 18); ctx.lineTo(px + 9, y - 18); ctx.lineTo(px + 13, y + 54); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e85a54';
    for (const [yy, hh] of [[y + 12, 10], [y - 8, 10]]) ctx.fillRect(px - 11, yy, 22, hh);
    ctx.fillStyle = '#ffd76a';
    roundRect(ctx, px - 11, y - 30, 22, 14, 4, ctx.fillStyle);
    ctx.fillStyle = '#c74b4b';
    ctx.beginPath(); ctx.moveTo(px - 14, y - 30); ctx.lineTo(px, y - 46); ctx.lineTo(px + 14, y - 30); ctx.closePath(); ctx.fill();
    glow(ctx, px, y - 24, 46, 'rgba(255, 224, 130,', 0.8);
  });
}

function paintOceanNear(ctx) {
  // Coral reef foreground.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 20) {
    const y = 500 + Math.sin((x / STRIP_W) * Math.PI * 6) * 12;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 480, 0, H, [[0, '#2c7d8c'], [0.4, '#1b556c'], [1, '#0d324c']]);
  ctx.fill();
  for (let i = 0; i < 8; i++) {
    const x = 70 + i * 160;
    const color = ['#ff8f86', '#ffc170', '#ff9ed2', '#7de8dc'][i % 4];
    tileDraw(ctx, x, 80, px => drawCoralFan(ctx, px, 508, 1.05 + (i % 3) * 0.15, color, 0.86));
  }
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 220;
    tileDraw(ctx, x, 70, px => {
      // Seaweed curls.
      ctx.strokeStyle = 'rgba(72, 190, 150, 0.8)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(px, 540);
      ctx.bezierCurveTo(px - 18, 508, px + 18, 486, px - 4, 458);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(160, 240, 190, 0.55)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      // Shells on the reef base.
      circle(ctx, px + 36, 512, 8, '#ffe0b8', '#a8645c', 2);
      ctx.beginPath(); ctx.moveTo(px + 36, 512); ctx.lineTo(px + 36, 505); ctx.strokeStyle = '#c98a72'; ctx.lineWidth = 1.5; ctx.stroke();
    });
  }
}

// ---------------------------------------------------------------------------
// Castle layers
// ---------------------------------------------------------------------------

function lavaCrack(ctx, x, y, w, seed) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i <= 5; i++) {
    ctx.lineTo(x + (w * i) / 5, y + (seeded(seed + i) - 0.5) * 18);
  }
  ctx.strokeStyle = 'rgba(255, 130, 54, 0.85)';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 224, 120, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function paintCastleFar(ctx) {
  // Jagged volcanic range with glowing lava veins.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 32) {
    const ridge = 330 - Math.abs(Math.sin((x / STRIP_W) * Math.PI * 3)) * 150 - seeded(x) * 26;
    ctx.lineTo(x, ridge);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 140, 0, H, [[0, '#6c2f4c'], [0.45, '#4a203c'], [1, '#1c1026']]);
  ctx.fill();
  // Lit slopes.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 32) {
    const ridge = 330 - Math.abs(Math.sin((x / STRIP_W) * Math.PI * 3)) * 150 - seeded(x) * 26;
    ctx.lineTo(x, ridge + 16);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 120, 60, 0.16)';
  ctx.fill();
  for (const [x, y, w, s] of [[160, 330, 90, 1], [520, 300, 120, 9], [900, 340, 100, 17]]) {
    tileDraw(ctx, x, 80, px => lavaCrack(ctx, px, y, w, s));
  }
  // Distant keep silhouette.
  for (const [x, w, h] of [[300, 90, 190], [690, 120, 240], [1040, 84, 170]]) {
    tileDraw(ctx, x, 80, px => {
      const baseY = 380;
      ctx.fillStyle = linear(ctx, px - w / 2, 0, px + w / 2, 0, [[0, '#321b3f'], [0.6, '#241330'], [1, '#170c22']]);
      ctx.fillRect(px - w / 2, baseY - h, w, h);
      for (let c = 0; c < 4; c++) ctx.fillRect(px - w / 2 + c * (w / 4), baseY - h - 16, w / 6, 18);
      ctx.fillStyle = 'rgba(255, 176, 84, 0.8)';
      for (let i = 0; i < 3; i++) {
        roundRect(ctx, px - w * 0.26 + i * w * 0.24, baseY - h + 42, 10, 20, 5, ctx.fillStyle);
      }
    });
  }
  ctx.fillStyle = linear(ctx, 0, 420, 0, H, [[0, 'rgba(120, 30, 30, 0)'], [1, 'rgba(255, 110, 50, 0.16)']]);
  ctx.fillRect(0, 420, STRIP_W, 120);
}

function paintCastleMid(ctx) {
  // Fortress walls & towers with glowing windows and chains.
  for (const [x, w, h] of [[170, 190, 250], [560, 250, 300], [960, 180, 240]]) {
    tileDraw(ctx, x, 150, px => {
      const baseY = 492;
      ctx.fillStyle = linear(ctx, px - w / 2, 0, px + w / 2, 0, [[0, '#3c2748'], [0.5, '#2b1a38'], [1, '#190f26']]);
      ctx.fillRect(px - w / 2, baseY - h, w, h);
      // Battlements.
      for (let c = 0; c < Math.floor(w / 28); c++) {
        ctx.fillStyle = c % 2 ? '#352143' : '#2c1a3a';
        ctx.fillRect(px - w / 2 + c * 28, baseY - h - 18, 18, 20);
      }
      // Brick courses.
      ctx.strokeStyle = 'rgba(10, 6, 20, 0.32)';
      ctx.lineWidth = 1.2;
      for (let y = baseY - h + 16; y < baseY; y += 26) {
        ctx.beginPath(); ctx.moveTo(px - w / 2, y); ctx.lineTo(px + w / 2, y); ctx.stroke();
      }
      // Lit windows.
      for (let i = 0; i < Math.floor(w / 62); i++) {
        const wx = px - w / 2 + 30 + i * 62;
        glow(ctx, wx, baseY - h * 0.5, 26, 'rgba(255, 176, 84,', 0.8);
        roundRect(ctx, wx - 7, baseY - h * 0.5 - 12, 14, 24, 4, '#ffc45c', '#3a1b26', 2);
        ctx.strokeStyle = '#4a2230'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(wx, baseY - h * 0.5 - 12); ctx.lineTo(wx, baseY - h * 0.5 + 12); ctx.stroke();
      }
    });
  }
  // Central gate with orange glow.
  tileDraw(ctx, 560, 130, px => {
    const baseY = 492;
    ctx.fillStyle = '#1a0f26';
    ctx.beginPath();
    ctx.moveTo(px - 34, baseY); ctx.lineTo(px - 34, baseY - 66);
    ctx.quadraticCurveTo(px, baseY - 112, px + 34, baseY - 66);
    ctx.lineTo(px + 34, baseY); ctx.closePath(); ctx.fill();
    glow(ctx, px, baseY - 36, 44, 'rgba(255, 130, 52,', 0.65);
    ctx.fillStyle = linear(ctx, 0, baseY - 90, 0, baseY, [[0, '#ffb04a'], [1, '#b8362c']]);
    ctx.beginPath();
    ctx.moveTo(px - 24, baseY); ctx.lineTo(px - 24, baseY - 60);
    ctx.quadraticCurveTo(px, baseY - 94, px + 24, baseY - 60);
    ctx.lineTo(px + 24, baseY); ctx.closePath(); ctx.fill();
  });
  // Chains.
  ctx.strokeStyle = 'rgba(24, 16, 36, 0.8)';
  ctx.lineWidth = 5;
  for (const x of [340, 800]) {
    tileDraw(ctx, x, 40, px => {
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px + 8, 110); ctx.stroke();
      ctx.fillStyle = 'rgba(210, 180, 150, 0.3)';
      for (let y = 14; y < 108; y += 18) circle(ctx, px + y * 0.07, y, 4.4, ctx.fillStyle);
    });
  }
  // Lava glow from below.
  ctx.fillStyle = linear(ctx, 0, 420, 0, H, [[0, 'rgba(255, 110, 40, 0)'], [0.6, 'rgba(255, 110, 40, 0.35)'], [1, 'rgba(255, 150, 50, 0.6)']]);
  ctx.fillRect(0, 420, STRIP_W, 120);
}

function paintCastleNear(ctx) {
  // Basalt spikes, chains and embers.
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= STRIP_W; x += 32) {
    const y = 500 - Math.abs(Math.sin((x / STRIP_W) * Math.PI * 7)) * 34;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(STRIP_W, H);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, 460, 0, H, [[0, '#2c1c3a'], [0.5, '#1a1027'], [1, '#0d0814']]);
  ctx.fill();
  for (const [x, h] of [[130, 96], [430, 128], [760, 110], [1080, 138]]) {
    tileDraw(ctx, x, 70, px => {
      ctx.beginPath();
      ctx.moveTo(px - 34, H);
      ctx.lineTo(px - 10, H - h * 0.55);
      ctx.lineTo(px, H - h);
      ctx.lineTo(px + 12, H - h * 0.6);
      ctx.lineTo(px + 36, H);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, px - 30, 0, px + 30, 0, [[0, '#2c1b3a'], [0.5, '#3c2748'], [1, '#160d22']]);
      ctx.fill();
    });
  }
  for (const [x, y, w, s] of [[60, 506, 130, 33], [560, 512, 160, 51], [990, 504, 120, 77]]) {
    tileDraw(ctx, x, 90, px => lavaCrack(ctx, px, y, w, s));
  }
  // Floating embers baked into the strip.
  for (let i = 0; i < 40; i++) {
    const x = seeded(i + 200) * STRIP_W;
    const y = 90 + seeded(i + 240) * 400;
    glow(ctx, x, y, 10, 'rgba(255, 170, 80,', 0.5);
    circle(ctx, x, y, 1.6 + seeded(i) * 1.6, 'rgba(255, 214, 130, 0.85)');
  }
}

// ---------------------------------------------------------------------------
// Shared drifter textures (clouds, balloons) + theme ambience
// ---------------------------------------------------------------------------

function cloudTexture(scene) {
  return makeLayerTexture(scene, 'wb_drift_cloud', 240, 96, ctx => {
    softCloud(ctx, 120, 50, 1.25, 0.96);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ellipse(ctx, 104, 38, 34, 9, ctx.fillStyle, null, 1, -0.2);
  });
}

function balloonTexture(scene) {
  return makeLayerTexture(scene, 'wb_drift_balloon', 96, 128, ctx => {
    const colors = [['#ff8a8a', '#e8495b'], ['#7fd7ff', '#3a8be8'], ['#ffd66a', '#f09a2e'], ['#c7a3ff', '#8a5cf0']];
    colors.forEach((pair, index) => {
      const x = 12 + index * 20;
      const y = 24 + (index % 2) * 5;
      ctx.beginPath();
      ctx.ellipse(x, y, 8.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = linear(ctx, x - 8, y - 10, x + 8, y + 10, [[0, '#ffffff'], [0.25, pair[0]], [1, pair[1]]]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,30,70,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(70,55,90,0.5)';
      ctx.beginPath(); ctx.moveTo(x - 3, y + 12); ctx.lineTo(x, y + 34); ctx.moveTo(x + 3, y + 12); ctx.lineTo(x, y + 34); ctx.stroke();
    });
    ctx.fillStyle = '#8a5a3c';
    roundRect(ctx, 42, 58, 12, 10, 3, ctx.fillStyle);
    ctx.strokeStyle = 'rgba(255,220,140,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(42, 58); ctx.lineTo(48, 46); ctx.lineTo(54, 58); ctx.stroke();
  });
}

const AMBIENCE = {
  meadow: { color: 0xfff2b0, count: 16, kind: 'petal' },
  cavern: { color: 0xc7a6ff, count: 26, minY: 150, kind: 'spore' },
  sky: { color: 0xffffff, count: 20, kind: 'spark' },
  ocean: { color: 0xbff6ff, count: 20, kind: 'bubble' },
  castle: { color: 0xffa65e, count: 28, minY: 170, kind: 'ember' }
};

function addMotes(scene, worldWidth, color, count, minY = 90, kind = 'mote') {
  const motes = [];
  const floor = Math.max(40, Math.min(minY, 400));
  const reduced = settings.reducedMotion
    || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  for (let index = 0; index < count; index++) {
    const x = 60 + Math.random() * Math.max(120, worldWidth - 120);
    const y = floor + Math.random() * (430 - floor);
    const radius = kind === 'bubble' ? 2.2 + Math.random() * 2.4 : 1.5 + Math.random() * 1.9;
    const mote = scene.add.circle(x, y, radius, color, kind === 'ember' ? 0.55 : 0.3 + Math.random() * 0.3)
      .setDepth(DEPTH.DECOR - 1);
    if (kind === 'bubble') {
      mote.setStrokeStyle(1.2, 0xffffff, 0.55);
      mote.setFillStyle(color, 0.14);
    }
    const rise = kind === 'ember' || kind === 'bubble' || kind === 'spore' ? -(35 + Math.random() * 50) : -(18 + Math.random() * 26);
    const tween = scene.tweens.add({
      targets: mote,
      y: y + rise,
      x: x + (Math.random() - 0.5) * (kind === 'petal' ? 54 : 26),
      alpha: kind === 'ember' ? 0.12 : 0.06,
      duration: 2600 + Math.random() * 3000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: Math.random() * 2200
    });
    if (reduced) {
      tween.pause();
      mote.setVisible(false);
    }
    motes.push({ mote, tween });
  }
  return motes;
}

function isTouchDevice() {
  return Boolean(globalThis.matchMedia?.('(any-pointer: coarse)').matches);
}

function addDrifters(scene, themeName, worldWidth, lite = false) {
  const reduced = settings.reducedMotion
    || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const addDrifter = (texture, x, y, scale, alpha, scrollFactor, depth, displacement, duration, tint = null) => {
    const sprite = scene.add.image(x, y, texture)
      .setScale(scale).setAlpha(alpha).setScrollFactor(scrollFactor).setDepth(depth);
    if (tint != null) sprite.setTint(tint);
    const tween = scene.tweens.add({
      targets: sprite,
      x: x + displacement,
      y: y + (themeName === 'sky' ? 14 : 6),
      duration,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: Math.random() * 1200
    });
    if (reduced) tween.pause();
    scene.decorativeTweens.push(tween);
    return sprite;
  };
  const cloudKey = () => cloudTexture(scene);
  if (themeName === 'castle') {
    // Slow ember smoke drifting over the keep.
    const smokeCount = lite ? 3 : 4;
    for (let i = 0; i < smokeCount; i++) {
      const x = 220 + i * (worldWidth / smokeCount);
      addDrifter(cloudKey(), x, 150 + (i % 2) * 60, 1.5, 0.12, 0.18, DEPTH.BACKGROUND + 4.5, 70, 12000 + i * 1600, 0x5a2a52);
    }
    return;
  }
  if (themeName === 'cavern') {
    // Floating will-o'-wisps.
    const wispCount = lite ? 3 : 4;
    for (let i = 0; i < wispCount; i++) {
      const x = 240 + i * (worldWidth / wispCount);
      const wisp = scene.add.circle(0, 0, 7, 0x9af7ee, 0.5).setDepth(DEPTH.BACKGROUND + 4.5).setScrollFactor(0.3);
      const halo = scene.add.circle(0, 0, 20, 0x9af7ee, 0.12).setDepth(DEPTH.BACKGROUND + 4.4).setScrollFactor(0.3);
      wisp.setPosition(x, 170 + (i % 2) * 70);
      halo.setPosition(wisp.x, wisp.y);
      const tween = scene.tweens.add({
        targets: [wisp, halo], y: wisp.y - 34, x: wisp.x + 24,
        duration: 3600 + i * 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 500
      });
      if (reduced) tween.pause();
      scene.decorativeTweens.push(tween);
    }
    return;
  }
  const cloudCount = lite ? (themeName === 'ocean' ? 2 : 3) : (themeName === 'ocean' ? 3 : 5);
  for (let i = 0; i < cloudCount; i++) {
    const x = 180 + i * (worldWidth / cloudCount) + (i % 2) * 60;
    const tint = themeName === 'ocean' ? 0xffd0b0 : themeName === 'meadow' ? 0xffffff : 0xf4fbff;
    addDrifter(cloudKey(), x, 70 + (i * 47) % 150, 0.62 + (i % 3) * 0.16, 0.78, 0.14 + (i % 2) * 0.05,
      DEPTH.BACKGROUND + 4.6, 64 + i * 6, 10000 + i * 1900, tint);
  }
  if (themeName === 'sky') {
    const balloonKey = balloonTexture(scene);
    const balloonCount = lite ? 2 : 3;
    for (let i = 0; i < balloonCount; i++) {
      const x = 400 + i * (worldWidth / (balloonCount + 0.2));
      addDrifter(balloonKey, x, 150 + (i % 2) * 90, 0.85 + i * 0.12, 0.95, 0.24, DEPTH.BACKGROUND + 4.7, -70, 13000 + i * 2100, null);
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Scroll the cached parallax strips to follow the camera. */
export function updateBackdrop(scene) {
  const layers = scene?.backdropLayers;
  if (!layers || !layers.length) return;
  const scrollX = scene.cameras?.main?.scrollX || 0;
  for (const layer of layers) {
    if (layer.sprite?.active) layer.sprite.tilePositionX = scrollX * layer.factor;
  }
}

// Only one theme's large parallax canvases are kept in the TextureManager at a
// time; revisiting a world regenerates its strips once. This keeps mobile
// memory flat across a full five-world run.
let cachedBackdropTheme = null;

export function createBackdrop(scene, themeName, worldWidth) {
  const name = THEMES[themeName] ? themeName : 'meadow';
  const theme = THEMES[name];
  scene.ambientMotes = [];
  const palette = Object.fromEntries(Object.entries(theme).map(([key, value]) => [key, toNumber(value)]));
  palette.theme = name;
  if (cachedBackdropTheme && cachedBackdropTheme !== name) {
    const old = cachedBackdropTheme;
    for (const key of [`wb_sky_${old}`, `wb_layer_${old}_0`, `wb_layer_${old}_1`, `wb_layer_${old}_2`]) {
      if (scene.textures.exists(key)) scene.textures.remove(key);
    }
  }
  cachedBackdropTheme = name;
  scene.cameras.main.setBackgroundColor(theme.top);

  const skyKey = makeLayerTexture(scene, `wb_sky_${name}`, GAME_W, H, ctx => paintSky(ctx, name, theme));
  scene.add.image(0, 0, skyKey).setOrigin(0).setDepth(DEPTH.BACKGROUND).setScrollFactor(0);

  const painters = {
    meadow: [paintMeadowFar, paintMeadowMid, paintMeadowNear],
    cavern: [paintCavernFar, paintCavernMid, paintCavernNear],
    sky: [paintSkyFar, paintSkyMid, paintSkyNear],
    ocean: [paintOceanFar, paintOceanMid, paintOceanNear],
    castle: [paintCastleFar, paintCastleMid, paintCastleNear]
  }[name];
  const factors = [0.09, 0.24, 0.46];
  scene.backdropLayers = [];
  painters.forEach((paint, index) => {
    const key = makeLayerTexture(scene, `wb_layer_${name}_${index}`, STRIP_W, H, paint);
    const sprite = scene.add.tileSprite(0, 0, GAME_W, H, key)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.BACKGROUND + 1 + index);
    scene.backdropLayers.push({ sprite, factor: factors[index] });
  });

  // Vignette (cached, subtle so hazards keep full contrast).
  const vignetteKey = makeLayerTexture(scene, 'wb_vignette', GAME_W, H, ctx => {
    const gradient = ctx.createRadialGradient(GAME_W / 2, GAME_H / 2, 180, GAME_W / 2, GAME_H / 2, 610);
    gradient.addColorStop(0, 'rgba(8,14,30,0)');
    gradient.addColorStop(1, name === 'cavern' || name === 'castle' ? 'rgba(6,4,18,0.5)' : 'rgba(8,14,30,0.26)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GAME_W, H);
  });
  scene.add.image(0, 0, vignetteKey).setOrigin(0).setDepth(DEPTH.BACKGROUND + 8).setScrollFactor(0).setAlpha(0.78);

  // Touch devices get fewer ambient sprites/decor draw calls so Canvas2D stays
  // smooth on phones while keeping every visual layer and theme intact.
  const lite = isTouchDevice();
  addDrifters(scene, name, worldWidth, lite);
  const ambience = AMBIENCE[name] || AMBIENCE.meadow;
  const moteCount = Math.max(6, Math.ceil(ambience.count * (lite ? 0.6 : 1)));
  scene.ambientMotes = addMotes(scene, worldWidth, ambience.color, moteCount, ambience.minY ?? 90, ambience.kind);
  updateBackdrop(scene);
  return palette;
}

/** Foreground decor placed on real ground surfaces of the current level. */
export function addThemeDecor(scene, themeName, width, palette, level = scene?.level) {
  if (!scene) return;
  const theme = THEMES[themeName] ? themeName : 'meadow';
  const decor = scene.add.graphics().setDepth(DEPTH.DECOR);
  const groundSegments = (level?.terrain || []).filter(item =>
    item.style === 'grass' && !item.oneWay && typeof item.x === 'number');
  const onGround = (x, margin = 12) => groundSegments.some(seg =>
    x >= seg.x + margin && x <= seg.x + seg.w - margin);
  const yFor = x => {
    const seg = groundSegments.find(item => x >= item.x && x <= item.x + item.w);
    return seg ? (seg.y ?? 500) : 500;
  };
  const colors = {
    meadow: [0xffd65b, 0xf278ad, 0xfff1cf],
    cavern: [0x7ff5ea, 0xf28cff, 0xa58bff],
    sky: [0xffffff, 0xffe27a, 0xffb3d9],
    ocean: [0xff9eb0, 0x7ff0e2, 0xffe4a8],
    castle: [0xff8a3c, 0xffd35a, 0x9a7db8]
  }[theme];
  const decorStep = isTouchDevice() ? 118 : 92;

  for (let x = 60; x < width - 40; x += decorStep) {
    if (!onGround(x, 16)) continue;
    const y = yFor(x); // top of ground surface
    const variant = Math.floor(x / decorStep) % 4;
    if (theme === 'meadow') {
      // Grass tuft + flower or tiny mushroom.
      decor.lineStyle(2, 0x2a7c49, 0.85);
      for (const dx of [-4, 0, 4]) {
        decor.beginPath();
        decor.moveTo(x + dx, y - 1);
        decor.lineTo(x + dx * 1.7, y - 8 - (dx === 0 ? 3 : 0));
        decor.strokePath();
      }
      if (variant < 3) {
        const flowerX = x + 14;
        decor.fillStyle(0x267344, 0.9);
        decor.fillRoundedRect(flowerX - 1, y - 11, 2.5, 11, 1);
        const petal = colors[variant];
        for (let petalIndex = 0; petalIndex < 5; petalIndex++) {
          const angle = (petalIndex / 5) * Math.PI * 2;
          decor.fillStyle(petal, 1);
          decor.fillCircle(flowerX + Math.cos(angle) * 4.2, y - 13 + Math.sin(angle) * 4.2, 3);
        }
        decor.fillStyle(0xfff1cf, 1);
        decor.fillCircle(flowerX, y - 13, 2.3);
      } else {
        // Little red mushroom.
        decor.fillStyle(0xfff1cf, 1);
        decor.fillRoundedRect(x + 11, y - 9, 5, 9, 2);
        decor.fillStyle(0xe8504a, 1);
        decor.fillEllipse(x + 13.5, y - 10, 14, 9);
        decor.fillStyle(0xffffff, 1);
        decor.fillCircle(x + 10, y - 11, 1.5);
        decor.fillCircle(x + 16, y - 9.5, 1.3);
      }
    } else if (theme === 'cavern') {
      // Glowing crystal shards & tiny luminous mushrooms.
      const color = colors[variant % 3];
      decor.fillStyle(color, 0.22);
      decor.fillCircle(x, y - 8, 14);
      decor.fillStyle(color, 0.95);
      decor.fillTriangle(x - 5, y, x, y - 15, x + 5, y);
      decor.fillStyle(0xffffff, 0.55);
      decor.fillTriangle(x - 1.5, y - 2, x, y - 14, x + 1.5, y - 2);
      if (variant % 2 === 0) {
        decor.fillStyle(0x9c8cc4, 0.9);
        decor.fillRoundedRect(x + 13, y - 7, 3.5, 7, 1);
        decor.fillStyle(color, 0.85);
        decor.fillEllipse(x + 14.7, y - 8, 11, 7);
      }
    } else if (theme === 'sky') {
      // Star flowers / cloud puffs.
      decor.fillStyle(0xffffff, 0.85);
      decor.fillCircle(x, y - 5, 5);
      decor.fillCircle(x + 6, y - 3, 4);
      decor.fillStyle(colors[variant % 3], 0.95);
      decor.fillTriangle(x + 12, y - 13, x + 14, y - 7, x + 10, y - 7);
      decor.fillTriangle(x + 12, y - 13, x + 18, y - 10.5, x + 12, y - 3);
    } else if (theme === 'ocean') {
      // Shells, coral sprigs and sea stars.
      if (variant % 2 === 0) {
        // Starfish.
        decor.fillStyle(0xff9eb0, 0.95);
        const cx = x, cy = y - 5;
        for (let arm = 0; arm < 5; arm++) {
          const angle = (arm / 5) * Math.PI * 2 - Math.PI / 2;
          const nx = Math.cos(angle + Math.PI / 2), ny = Math.sin(angle + Math.PI / 2);
          decor.fillTriangle(cx + Math.cos(angle) * 8, cy + Math.sin(angle) * 8,
            cx + nx * 2.5, cy + ny * 2.5, cx - nx * 2.5, cy - ny * 2.5);
        }
        decor.fillStyle(0xffe4a8, 0.95);
        decor.fillCircle(cx, cy, 2.2);
      } else {
        // Coral fan.
        decor.lineStyle(2.2, colors[1], 0.85);
        for (const angle of [-0.7, -0.35, 0, 0.35, 0.7]) {
          decor.beginPath();
          decor.moveTo(x, y - 1);
          decor.lineTo(x + Math.sin(angle) * 12, y - 1 - Math.cos(angle) * 14);
          decor.strokePath();
        }
        decor.fillStyle(colors[0], 0.9);
        decor.fillCircle(x, y - 15, 2.6);
      }
    } else {
      // Castle: small flames/braziers or bone piles.
      if (variant % 2 === 0) {
        decor.fillStyle(0x1c1428, 1);
        decor.fillRoundedRect(x - 3, y - 4, 8, 4, 1.5);
        decor.fillStyle(0xff8a3c, 0.95);
        decor.fillTriangle(x - 4, y - 4, x + 1, y - 15, x + 6, y - 4);
        decor.fillStyle(0xffe27a, 0.95);
        decor.fillTriangle(x - 1.5, y - 4, x + 1, y - 10, x + 3.5, y - 4);
        decor.fillStyle(0xff8a3c, 0.14);
        decor.fillCircle(x + 1, y - 8, 13);
      } else {
        decor.fillStyle(0xd9cbb8, 0.75);
        decor.fillRoundedRect(x - 7, y - 4, 15, 3.5, 1.7);
        decor.fillCircle(x - 8, y - 3, 2.6);
        decor.fillCircle(x + 8, y - 3, 2.6);
      }
    }
  }
  void palette;
}

export function addMeadowDecor(scene, width, palette) {
  addThemeDecor(scene, 'meadow', width, palette);
}
