/**
 * Hand-authored campaign. Coordinates are in the 960x540 design grid.
 * Every required gap is jumpable by every character; upper routes, vaults and
 * sky-high collectibles are optional bonuses. Each world has two halves:
 * the classic opening and a second act built around that world's new toys.
 */

const ground = (x, w, y = 500, style = 'grass') => ({ x, y, w, h: 140, style });
const platform = (x, y, w, oneWay = true, style = 'cloud') => ({ x, y, w, oneWay, style });
const pipe = (x, h = 80, y = 500) => ({ x, y, w: 80, h, style: 'pipe' });
const block = (x, y, type = 'brick', contents = null) => ({ x, y, type, contents });
const blocks = (x, y, count, type = 'brick', contents = null) =>
  Array.from({ length: count }, (_, index) => block(x + index * 40, y, type, Array.isArray(contents) ? contents[index] : contents));
const coin = (x, y, kind = 'coin') => ({ x, y, kind });
const coinArc = (x, y, count = 5, spacing = 34, height = 48) =>
  Array.from({ length: count }, (_, index) => coin(x + index * spacing, y - Math.sin(index / (count - 1) * Math.PI) * height));
const coinRow = (x, y, count = 5, spacing = 40) =>
  Array.from({ length: count }, (_, index) => coin(x + index * spacing, y));
const gem = (x, y) => coin(x, y, 'gem');
const enemy = (kind, x, y = 500, options = {}) => ({ kind, x, y, options });
const sign = (x, text, y = 500) => ({ x, y, text });
const hazard = (x, y, w, type = 'lava') => ({ x, y, w, h: 80, type });
const spring = (x, y = 500) => ({ x, y, w: 56, h: 24 });
const updraft = (x, y, w, h) => ({ x, y, w, h });
const bloom = (x, y = 500) => ({ x, y });
const wonderSwitch = (x, y = 500) => ({ x, y });
const keyItem = (x, y) => ({ x, y });
const gate = (x, y, options = {}) => ({ x, y, w: options.w || 44, h: options.h || 120, key: options.key ?? 0 });

export const LEVELS = [
  {
    id: 1,
    key: 'Mushroom Meadow',
    title: 'MUSHROOM MEADOW',
    subtitle: 'Run, jump and find your feet',
    theme: 'meadow',
    music: 'level1',
    width: 5200,
    par: 95000,
    spawn: { x: 80, y: 500 },
    goal: { x: 5000, y: 500 },
    terrain: [
      ground(0, 840), ground(960, 480), ground(1560, 680), ground(2360, 1240),
      pipe(400, 80), pipe(1090, 80), pipe(1900, 80),
      { x: 2920, y: 420, w: 120, h: 80, style: 'stone' },
      platform(840, 405, 120), platform(2260, 410, 100),
      ...blocks(670, 360, 3), ...blocks(1980, 340, 2),
      block(300, 360, 'question', 'mushroom'),
      block(1290, 365, 'question', 'fireflower'),
      block(1690, 365, 'question', 'coin'),
      ...blocks(1745, 365, 2),
      ...blocks(2520, 360, 4),
      block(2720, 330, 'question', 'star'),
      // Second act: Blossom Hill â€” springs, a vault terrace and a festive slope.
      ground(3720, 560), ground(4400, 760),
      platform(3860, 300, 140), platform(4040, 250, 120),
      platform(4040, 420, 240),
      ...blocks(4460, 350, 3),
      block(4590, 350, 'question', 'iceflower'),
      block(4750, 360, 'question', 'leaf')
    ],
    springs: [spring(3850, 500)],
    blooms: [bloom(4620, 500)],
    switches: [wonderSwitch(4860, 500)],
    keys: [keyItem(3900, 460)],
    gates: [gate(4160, 420, { h: 120 })],
    coins: [
      ...coinArc(500, 420, 5), ...coinArc(850, 380, 5, 32, 50),
      ...coinRow(1120, 365, 3), ...coinArc(1450, 405, 5, 34, 58),
      ...coinRow(2000, 290, 3), ...coinArc(2250, 385, 5, 32, 45),
      ...coinRow(2550, 315, 3), coin(2940, 365, 'seed'),
      // Blossom Hill collectibles
      ...coinArc(3740, 430, 5, 30, 40),
      ...coinArc(3850, 282, 5, 30, 42),
      ...coinRow(4470, 300, 4, 34),
      ...coinArc(4810, 385, 5, 30, 48),
      gem(4100, 200), gem(4240, 370), gem(4700, 350)
    ],
    enemies: [
      enemy('goomba', 660, 500, { direction: -1, minX: 570, maxX: 800 }),
      enemy('goomba', 1210, 500, { direction: 1, minX: 1000, maxX: 1400 }),
      enemy('paratroopa', 1470, 320, { direction: -1, speed: 58, minX: 1380, maxX: 1580 }),
      enemy('koopa', 1740, 500, { direction: -1, minX: 1600, maxX: 1860 }),
      enemy('goomba', 2130, 500, { direction: 1, minX: 2010, maxX: 2220 }),
      enemy('goomba', 2680, 500, { direction: -1, minX: 2440, maxX: 2860 }),
      enemy('koopa', 3060, 500, { direction: -1, minX: 2990, maxX: 3300 }),
      // Blossom Hill patrols
      enemy('goomba', 4210, 500, { direction: -1, minX: 4090, maxX: 4270 }),
      enemy('paratroopa', 4340, 260, { direction: 1, speed: 60, minX: 4300, maxX: 4530 }),
      enemy('paratroopa', 4640, 300, { direction: -1, speed: 62, minX: 4490, maxX: 4770 }),
      enemy('koopa', 4840, 500, { direction: -1, minX: 4660, maxX: 4930 })
    ],
    checkpoints: [{ x: 1605, y: 500 }, { x: 4740, y: 500 }],
    updrafts: [],
    signs: [
      sign(190, 'ARROWS / A D\nTO MOVE'),
      sign(600, 'SPACE / Z\nTO JUMP'),
      sign(2380, 'COINS +100\nSTOMPS + MORE'),
      sign(3760, 'SPRINGS LAUNCH\nYOU SKYWARD'),
      sign(3985, 'FIND THE KEY\nFOR THE VAULT'),
      sign(4440, 'SLIDE WITH DOWN\nON THE GROUND'),
      sign(4660, 'GEMS HIDE\nOFF THE BEATEN PATH')
    ]
  },
  {
    id: 2,
    key: 'Wonder Bloom Cavern',
    title: 'WONDER BLOOM CAVERN',
    subtitle: 'Mind the ceiling. Bash the blocks.',
    theme: 'cavern',
    music: 'level2',
    width: 4720,
    par: 100000,
    spawn: { x: 80, y: 500 },
    goal: { x: 4520, y: 500 },
    terrain: [
      ground(0, 720), ground(820, 640), ground(1580, 520), ground(2220, 980),
      { x: 0, y: 120, w: 3200, h: 40, style: 'stone' },
      pipe(560, 80), pipe(1810, 80),
      ...blocks(280, 310, 5), ...blocks(980, 350, 4),
      ...blocks(1410, 285, 3), ...blocks(2320, 365, 5),
      block(720, 360, 'question', 'fireflower'),
      block(1200, 330, 'question', 'mushroom'),
      block(2020, 360, 'question', 'star'),
      // Keep the lower route clear: a 48px-tall hero cannot stand on a lift
      // whose surface is only 10px below the question block above it.
      platform(780, 410, 100), platform(1460, 410, 120),
      platform(2100, 410, 120), platform(2780, 400, 160, true, 'stone'),
      // Second act: Crystal Grotto â€” crumble ledges, vault and wind lift.
      { x: 3200, y: 120, w: 1500, h: 40, style: 'stone' },
      ground(3320, 540), ground(3980, 700),
      platform(3420, 420, 240, true, 'stone'),
      platform(3620, 330, 110, true, 'crumble'),
      platform(3750, 300, 110, true, 'crumble'),
      platform(3880, 330, 110, true, 'crumble'),
      pipe(3700, 80),
      platform(4260, 250, 140, true, 'stone'),
      ...blocks(4040, 350, 3),
      block(4180, 350, 'question', 'iceflower'),
      block(4440, 350, 'question', 'leaf')
    ],
    updrafts: [updraft(4305, 260, 90, 240)],
    springs: [],
    blooms: [bloom(4020, 500)],
    switches: [wonderSwitch(4630, 500)],
    keys: [keyItem(3405, 462)],
    gates: [gate(3540, 420, { h: 120 })],
    coins: [
      ...coinRow(290, 265, 5), ...coinArc(800, 390, 5, 32, 48),
      ...coinRow(990, 305, 4), ...coinArc(1460, 380, 5, 32, 46),
      ...coinRow(1780, 400, 3), ...coinArc(2100, 385, 5, 32, 52),
      ...coinRow(2330, 320, 5), ...coinRow(2790, 285, 4), coin(2855, 255, 'seed'),
      // Crystal Grotto collectibles
      ...coinArc(3325, 400, 5, 32, 50),
      ...coinRow(3630, 278, 4, 32),
      ...coinRow(4272, 200, 2, 28), ...coinRow(4354, 200, 2, 28),
      gem(3610, 370), gem(3805, 248), gem(4330, 208)
    ],
    enemies: [
      enemy('goomba', 430, 500, { direction: -1, minX: 350, maxX: 530 }),
      enemy('koopa', 1030, 500, { direction: 1, minX: 880, maxX: 1250 }),
      enemy('boo', 1300, 280, { direction: -1, minX: 1100, maxX: 1510, speed: 45 }),
      enemy('piranha', 600, 500, { phase: 0 }), enemy('piranha', 1850, 500, { phase: 2 }),
      enemy('goomba', 1950, 500, { direction: -1, minX: 1640, maxX: 2070 }),
      enemy('beetle', 2470, 500, { direction: 1, minX: 2280, maxX: 2710 }),
      enemy('boo', 2750, 250, { direction: 1, minX: 2500, maxX: 3010, speed: 48 }),
      // Crystal Grotto encounters
      enemy('boo', 3460, 260, { direction: -1, minX: 3320, maxX: 3650, speed: 44 }),
      enemy('piranha', 3740, 500, { phase: 1 }),
      enemy('spiny', 4100, 500, { direction: -1, minX: 3990, maxX: 4170 }),
      enemy('boo', 4320, 250, { direction: 1, minX: 4100, maxX: 4500, speed: 48 }),
      enemy('beetle', 4350, 500, { direction: 1, minX: 4230, maxX: 4460 })
    ],
    checkpoints: [{ x: 1630, y: 500 }, { x: 4210, y: 500 }],
    signs: [
      sign(170, 'BASH ? BLOCKS\nFROM BELOW'),
      sign(2250, 'BOOS HIDE\nWHEN WATCHED'),
      sign(3352, 'FIND THE KEY\nFOR THE VAULT'),
      sign(4250, 'WINDS LIFT\nYOU HIGH')
    ]
  },
  {
    id: 3,
    key: 'Sky Drift Isles',
    title: 'SKY DRIFT ISLES',
    subtitle: 'Leap from cloud to cloud',
    theme: 'sky',
    music: 'level3',
    width: 4860,
    par: 105000,
    spawn: { x: 80, y: 500 },
    goal: { x: 4660, y: 500 },
    terrain: [
      ground(0, 560), ground(760, 380), ground(1320, 420), ground(1920, 340), ground(2520, 880),
      platform(560, 410, 200), platform(900, 400, 160), platform(1140, 410, 180),
      platform(1740, 400, 180), platform(2260, 400, 180), platform(2440, 440, 80),
      ...blocks(360, 360, 3), block(1510, 330, 'question', 'mushroom'),
      ...blocks(2680, 360, 4), block(2900, 320, 'question', 'star'),
      // Second act: Zephyr Heights â€” updraft, cloud crumbles, Lakitu and vault.
      ground(3520, 500), ground(4140, 680),
      platform(3530, 210, 130),
      platform(3760, 420, 240),
      platform(4060, 360, 110, true, 'crumble'),
      platform(4190, 310, 110, true, 'crumble'),
      platform(4320, 260, 140),
      ...blocks(4460, 350, 2),
      block(4560, 350, 'question', 'leaf')
    ],
    updrafts: [updraft(3545, 220, 100, 280)],
    springs: [],
    blooms: [bloom(4200, 500)],
    switches: [wonderSwitch(4280, 500)],
    keys: [keyItem(3690, 458)],
    gates: [gate(3880, 420, { h: 120 })],
    coins: [
      ...coinArc(550, 390, 6, 32, 55), ...coinRow(910, 285, 4),
      ...coinArc(1140, 390, 6, 32, 52), ...coinRow(1400, 350, 3),
      ...coinArc(1740, 380, 6, 32, 55), ...coinArc(2260, 380, 6, 32, 52),
      ...coinRow(2690, 315, 4), coin(2790, 220, 'seed'),
      // Zephyr Heights collectibles
      ...coinRow(3540, 168, 2, 24), coin(3638, 166),
      ...coinArc(3710, 405, 5, 32, 42),
      ...coinRow(4080, 312, 2, 32),
      ...coinRow(4340, 212, 2, 28), coin(4412, 214), coin(4440, 214),
      gem(3600, 170), gem(3950, 370), gem(4380, 215)
    ],
    enemies: [
      enemy('paratroopa', 480, 310, { direction: -1, speed: 60, minX: 400, maxX: 650 }),
      enemy('goomba', 970, 500, { direction: 1, minX: 790, maxX: 1110 }),
      enemy('paratroopa', 1490, 260, { direction: -1, speed: 66, minX: 1370, maxX: 1700 }),
      enemy('koopa', 2070, 500, { direction: -1, minX: 1950, maxX: 2220 }),
      enemy('paratroopa', 2370, 260, { direction: 1, speed: 62, minX: 2200, maxX: 2550 }),
      enemy('goomba', 2780, 500, { direction: -1, minX: 2560, maxX: 3030 }),
      // Zephyr Heights encounters
      enemy('paratroopa', 3620, 310, { direction: -1, speed: 60, minX: 3520, maxX: 3750 }),
      enemy('goomba', 3700, 500, { direction: -1, minX: 3655, maxX: 3745 }),
      enemy('lakitu', 4250, 190, { direction: -1, speed: 66, minX: 4060, maxX: 4640 }),
      enemy('paratroopa', 4220, 290, { direction: 1, speed: 64, minX: 4090, maxX: 4400 }),
      enemy('koopa', 4520, 500, { direction: -1, minX: 4430, maxX: 4610 })
    ],
    checkpoints: [{ x: 1970, y: 500 }, { x: 4380, y: 500 }],
    signs: [
      sign(170, 'HOLD JUMP FOR\nA HIGHER LEAP'),
      sign(2560, 'CLOUDS ARE\nONE-WAY'),
      sign(3590, 'RIDE THE WIND\nUP HIGH'),
      sign(4300, 'CRUMBLING CLOUDS\nONLY LAST A MOMENT')
    ]
  },
  {
    id: 4,
    key: 'Tidal Reef',
    title: 'TIDAL REEF',
    subtitle: 'Time the tides and ride the lift',
    theme: 'ocean',
    music: 'level4',
    width: 4840,
    par: 110000,
    spawn: { x: 80, y: 500 },
    goal: { x: 4640, y: 500 },
    terrain: [
      ground(0, 600), ground(850, 420), ground(1510, 400), ground(2160, 360), ground(2780, 620),
      pipe(430, 80), pipe(1730, 80),
      ...blocks(290, 360, 3), ...blocks(1110, 340, 4),
      ...blocks(2320, 355, 4), block(2500, 275, 'question', 'bell'),
      platform(600, 420, 250, true, 'stone'), platform(1270, 400, 240, true, 'stone'),
      platform(1910, 405, 250, true, 'stone'), platform(2520, 410, 260, true, 'stone'),
      // Second act: Sunset Shallows â€” spring, lifts, bubbles and vault.
      ground(3520, 460), ground(4100, 700),
      platform(3600, 420, 240, true, 'stone'),
      platform(3840, 290, 140, true, 'stone'),
      platform(4440, 250, 150, true, 'stone')
    ],
    movers: [
      { x: 620, y: 340, w: 120, dx: 120, dy: 0, period: 3200 },
      { x: 1950, y: 335, w: 120, dx: 120, dy: 0, period: 2800 },
      { x: 3985, y: 350, w: 100, dx: 0, dy: 90, period: 3000 },
      { x: 4350, y: 330, w: 130, dx: 140, dy: 0, period: 3400 }
    ],
    hazards: [hazard(0, 520, 4840, 'water')],
    updrafts: [updraft(4485, 260, 90, 240)],
    springs: [spring(3860, 500)],
    blooms: [bloom(4160, 500)],
    switches: [wonderSwitch(4370, 500)],
    keys: [keyItem(3550, 458)],
    gates: [gate(3720, 420, { h: 120 })],
    coins: [
      ...coinRow(300, 315, 3), ...coinArc(600, 400, 6, 32, 45),
      ...coinRow(1120, 295, 4), ...coinArc(1310, 380, 6, 32, 48),
      ...coinRow(1770, 390, 3), ...coinArc(1940, 370, 6, 32, 46),
      ...coinRow(2330, 310, 4), ...coinArc(2520, 390, 6, 32, 48), coin(2810, 350, 'seed'),
      // Sunset Shallows collectibles
      ...coinArc(3535, 400, 5, 30, 45),
      ...coinRow(3900, 240, 2, 28),
      ...coinArc(4140, 420, 5, 32, 50),
      ...coinRow(4445, 205, 2, 26), coin(4540, 205), coin(4566, 205),
      gem(3790, 366), gem(3910, 245), gem(4515, 208)
    ],
    enemies: [
      enemy('cheep', 680, 400, { direction: -1, speed: 65, minX: 570, maxX: 850 }),
      enemy('goomba', 1030, 500, { direction: 1, minX: 880, maxX: 1230 }),
      enemy('blooper', 1390, 280, { direction: -1, speed: 50, minX: 1250, maxX: 1490 }),
      enemy('koopa', 1650, 500, { direction: -1, minX: 1550, maxX: 1870 }),
      enemy('cheep', 2050, 390, { direction: 1, speed: 65, minX: 1900, maxX: 2170 }),
      enemy('beetle', 2400, 500, { direction: 1, minX: 2200, maxX: 2500 }),
      enemy('blooper', 2670, 280, { direction: -1, speed: 52, minX: 2500, maxX: 2780 }),
      enemy('goomba', 2990, 500, { direction: -1, minX: 2830, maxX: 3160 }),
      // Sunset Shallows encounters
      enemy('cheep', 3690, 390, { direction: -1, speed: 65, minX: 3580, maxX: 3960 }),
      enemy('blooper', 3780, 250, { direction: 1, speed: 50, minX: 3560, maxX: 3980 }),
      enemy('goomba', 4210, 500, { direction: -1, minX: 4130, maxX: 4310 }),
      enemy('cheep', 4470, 390, { direction: 1, speed: 66, minX: 4330, maxX: 4720 }),
      enemy('blooper', 4590, 260, { direction: -1, speed: 52, minX: 4380, maxX: 4720 })
    ],
    checkpoints: [{ x: 2210, y: 500 }, { x: 4250, y: 500 }],
    signs: [
      sign(160, 'WATER HURTS\nUSE THE CLOUDS'),
      sign(2820, 'STONE IS SAFE\nWATER HURTS'),
      sign(3505, 'SPRINGS AND LIFTS\nHELP YOU CLIMB'),
      sign(3940, 'FIND THE KEY\nFOR THE VAULT')
    ]
  },
  {
    id: 5,
    key: 'Molten Bonekeep',
    title: 'MOLTEN BONEKEEP',
    subtitle: 'One last stand in Bowser’s keep',
    theme: 'castle',
    music: 'level5',
    width: 5240,
    par: 115000,
    spawn: { x: 80, y: 500 },
    goal: { x: 5060, y: 500, requiresBoss: true },
    terrain: [
      ground(0, 650), ground(810, 520), ground(1510, 470), ground(2160, 420), ground(2760, 940),
      { x: 0, y: 100, w: 3700, h: 40, style: 'stone' },
      ...blocks(350, 355, 4), ...blocks(1060, 340, 4),
      ...blocks(1690, 350, 4), ...blocks(2290, 350, 3),
      block(560, 300, 'question', 'fireflower'),
      block(1390, 260, 'question', 'mushroom'),
      block(2100, 260, 'question', 'star'),
      block(2820, 330, 'question', 'fireflower'),
      platform(650, 405, 160, true, 'stone'), platform(1330, 405, 180, true, 'stone'),
      platform(1980, 400, 180, true, 'stone'), platform(2580, 410, 180, true, 'stone'),
      // Second act: Throne Approach â€” heat vents, a vault, lava bubbles and the arena.
      { x: 3700, y: 100, w: 1520, h: 40, style: 'stone' },
      ground(3820, 500), ground(4440, 760),
      platform(3720, 350, 110, true, 'crumble'),
      platform(3860, 270, 130, true, 'stone'),
      platform(4020, 420, 240, true, 'stone')
    ],
    hazards: [hazard(0, 520, 5240, 'lava')],
    updrafts: [updraft(3875, 280, 90, 220)],
    springs: [spring(4055, 500)],
    blooms: [bloom(3910, 500)],
    switches: [wonderSwitch(4290, 500)],
    keys: [keyItem(3830, 462)],
    gates: [gate(4140, 420, { h: 120 })],
    coins: [
      ...coinRow(360, 310, 4), ...coinArc(650, 385, 6, 32, 45),
      ...coinRow(1070, 295, 4), ...coinArc(1330, 385, 6, 32, 48),
      ...coinRow(1700, 305, 4), ...coinArc(1980, 375, 6, 32, 46),
      ...coinRow(2300, 305, 3), ...coinArc(2580, 390, 6, 32, 48), coin(2880, 350, 'seed'),
      // Throne Approach collectibles
      ...coinRow(3730, 295, 2, 30),
      coin(3872, 230), coin(3898, 232), coin(3955, 230), coin(3980, 228),
      ...coinRow(4035, 372, 2, 28), coin(4240, 372),
      ...coinArc(4500, 420, 5, 32, 48),
      gem(3925, 228), gem(4060, 306), gem(4205, 368)
    ],
    enemies: [
      enemy('drybones', 490, 500, { direction: -1, minX: 380, maxX: 610 }),
      enemy('hammerbro', 1080, 500, { direction: -1, minX: 860, maxX: 1280 }),
      enemy('bobomb', 1710, 500, { direction: 1, speed: 38, minX: 1550, maxX: 1920 }),
      enemy('drybones', 2320, 500, { direction: 1, minX: 2200, maxX: 2530 }),
      enemy('podoboo', 730, 524, { phase: 0.12 }),
      // Throne Approach
      enemy('podoboo', 3760, 524, { phase: 0.15 }),
      enemy('podoboo', 4380, 524, { phase: 0.62 }),
      enemy('drybones', 4220, 500, { direction: -1, minX: 4160, maxX: 4260 }),
      // Bowser fights alone in the final arena.
      enemy('bowser', 4720, 500, { direction: -1, speed: 80, minX: 4520, maxX: 4990 })
    ],
    checkpoints: [{ x: 2800, y: 500 }, { x: 3975, y: 500 }],
    signs: [
      sign(160, 'FIRE FLOWER\nPRESS X / F'),
      sign(2820, 'STOMP BOWSER\nTHREE TIMES'),
      sign(4485, 'DODGE HIS FIRE\nSTOMP 3 TIMES')
    ]
  }
];

export function getLevel(id) {
  return LEVELS.find(level => level.id === Number(id)) || LEVELS[0];
}
