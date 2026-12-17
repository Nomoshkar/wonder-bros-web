/**
 * AudioManager — procedural Web-Audio sound + music engine.
 *
 * No external audio files are needed: every SFX and music track is synthesised
 * at runtime from oscillators, filtered noise and per-track melodies. The
 * single AudioContext resumes on the first user gesture (autoplay policy).
 *
 * Public API:
 *   AudioManager.init()              // lazily create the AudioContext
 *   AudioManager.resume()            // call from a user gesture
 *   AudioManager.sfx(name, opts)     // one-shot sound effect ({ pitch, volume })
 *   AudioManager.music(key)          // start / switch to a named track
 *   AudioManager.stopMusic(fadeMs)   // fade out + stop current music
 *   AudioManager.setMusicVolume(v)   // 0..1
 *   AudioManager.setSfxVolume(v)     // 0..1
 *   AudioManager.muteAll(bool)       // master mute
 *   AudioManager.setStarMode(bool)   // sparkle counter-melody while starred
 *
 * Tracks: menu, level1..level5, boss, victory.
 */
export const AudioManager = (() => {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let muted = false;
  let _musicVolume = 0.35;
  let _sfxVolume = 0.5;

  let currentTrack = null;       // track key string
  let schedulerTimer = null;     // setInterval id
  let nextNoteTime = 0;          // audio-context seconds
  let stepIndex = 0;             // 16th-note step counter
  let activeTrack = null;        // the resolved track table for currentTrack
  let lastBassRoot = 48;
  let starMode = false;
  let starStep = 0;
  const noiseBuffers = new Map();

  // --- Low-level init (called lazily / on first user gesture) ---
  function _ensureContext() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 1;
      masterGain.connect(ctx.destination);

      musicGain = ctx.createGain();
      musicGain.gain.value = _musicVolume;
      musicGain.connect(masterGain);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = _sfxVolume;
      sfxGain.connect(masterGain);
    } catch (e) {
      console.warn('[AudioManager] Web Audio unavailable:', e);
      ctx = null;
    }
    return ctx;
  }

  function init() { return _ensureContext(); }

  function resume() {
    _ensureContext();
    // Safari can leave an AudioContext in the non-standard "interrupted"
    // state after Siri, a call or an alarm. Treat any non-running state as
    // resumable so audio does not stay dead for the rest of the session.
    if (ctx && ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
  }

  // --- MIDI helpers ---
  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  // Play a single tone with an ADSR-ish envelope onto `dest` (a gain node).
  function _voice(freq, time, dur, type, vol, dest, slideTo = null) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(Math.max(1, freq), time);
    if (slideTo != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), time + dur);
    const v = Math.max(0.0001, vol);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(v, time + 0.012);
    g.gain.exponentialRampToValueAtTime(v * 0.62, time + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g); g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  function _noiseBuffer(dur) {
    const key = dur.toFixed(3);
    const cached = noiseBuffers.get(key);
    if (cached) return cached;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noiseBuffers.set(key, buf);
    return buf;
  }

  function _noise(time, dur, vol, dest, filterType = 'lowpass', from = 900, to = 120, q = 0.8) {
    if (!ctx || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = _noiseBuffer(dur);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol), time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter); filter.connect(g); g.connect(dest);
    src.start(time); src.stop(time + dur + 0.04);
  }

  // --- Sound effects (one-shot) ---
  const SFX = {
    jump:       { type: 'square',   freqs: [440, 720],            dur: 0.18, sweep: true,  vol: 0.42 },
    stomp:      { type: 'square',   freqs: [230, 108],            dur: 0.16, sweep: true,  vol: 0.5 },
    coin:       { type: 'square',   freqs: [988, 1318],           dur: 0.18, sweep: true,  vol: 0.4 },
    gem:        { type: 'triangle', freqs: [880, 1108, 1318, 1760], dur: 0.38, arpeggio: true, vol: 0.42 },
    powerup:    { type: 'triangle', freqs: [392, 523, 659, 784],  dur: 0.5,  arpeggio: true, vol: 0.46 },
    hurt:       { type: 'sawtooth', freqs: [330, 120],            dur: 0.35, sweep: true,  vol: 0.42 },
    enemydie:   { type: 'square',   freqs: [196, 70],             dur: 0.25, sweep: true,  vol: 0.42 },
    fireball:   { type: 'sawtooth', freqs: [880, 300],            dur: 0.22, sweep: true,  vol: 0.36 },
    ice:        { type: 'sine',     freqs: [1280, 420],           dur: 0.26, sweep: true,  vol: 0.4 },
    freeze:     { type: 'triangle', freqs: [1560, 620, 1860],     dur: 0.3,  arpeggio: true, vol: 0.36 },
    leaf:       { type: 'triangle', freqs: [420, 780],            dur: 0.16, sweep: true,  vol: 0.34 },
    whirl:      { type: 'triangle', freqs: [540, 880, 1180],      dur: 0.22, arpeggio: true, vol: 0.34 },
    explode:    { type: 'sawtooth', freqs: [200, 60],             dur: 0.5,  sweep: true,  vol: 0.55, noise: true, noiseFrom: 1100, noiseTo: 110 },
    firework:   { type: 'sawtooth', freqs: [420, 90],             dur: 0.34, sweep: true,  vol: 0.34, noise: true, noiseFrom: 2200, noiseTo: 240 },
    flag:       { type: 'triangle', freqs: [523, 659, 784, 1046], dur: 0.7,  arpeggio: true, vol: 0.5 },
    clear:      { type: 'triangle', freqs: [523, 659, 784, 1046, 1318], dur: 0.95, arpeggio: true, vol: 0.5 },
    oneup:      { type: 'triangle', freqs: [523, 659, 784, 1046, 1318, 1568], dur: 0.62, arpeggio: true, vol: 0.45 },
    select:     { type: 'square',   freqs: [660, 880],            dur: 0.09, sweep: true,  vol: 0.32 },
    bump:       { type: 'square',   freqs: [180, 120],            dur: 0.08, sweep: true,  vol: 0.28 },
    kick:       { type: 'square',   freqs: [240, 480],            dur: 0.12, sweep: true,  vol: 0.36 },
    spring:     { type: 'triangle', freqs: [260, 980, 1320],      dur: 0.28, arpeggio: true, vol: 0.5 },
    slide:      { type: 'square',   freqs: [520, 170],            dur: 0.17, sweep: true,  vol: 0.24 },
    skid:       { type: 'square',   freqs: [350, 190],            dur: 0.09, sweep: true,  vol: 0.18 },
    land:       { type: 'triangle', freqs: [160, 92],             dur: 0.08, sweep: true,  vol: 0.22 },
    key:        { type: 'triangle', freqs: [784, 988, 1175],      dur: 0.3,  arpeggio: true, vol: 0.42 },
    gate:       { type: 'triangle', freqs: [294, 440, 588, 784],  dur: 0.42, arpeggio: true, vol: 0.44 },
    bloom:      { type: 'triangle', freqs: [523, 659, 784, 1046, 1318], dur: 0.5, arpeggio: true, vol: 0.46 },
    switch:     { type: 'square',   freqs: [330, 660, 990],       dur: 0.24, arpeggio: true, vol: 0.38 },
    bossroar:   { type: 'sawtooth', freqs: [130, 52],             dur: 0.55, sweep: true,  vol: 0.52, noise: true, noiseFrom: 420, noiseTo: 80 },
    bowserfire: { type: 'sawtooth', freqs: [180, 90],             dur: 0.3,  sweep: true,  vol: 0.44 }
  };

  function sfx(name, opts = {}) {
    if (!_ensureContext() || muted) return;
    resume();
    const def = SFX[name];
    if (!def) return;
    const pitch = clamp(Number(opts.pitch) || 1, 0.3, 4);
    const gain = clamp(Number(opts.volume) || 1, 0, 2);
    const t = ctx.currentTime;
    const dur = def.dur;
    if (def.noise) {
      _noise(t, dur, def.vol * gain, sfxGain, def.noiseFilter || 'lowpass',
        (def.noiseFrom || 900) * pitch, (def.noiseTo || 120) * pitch, 0.9);
      if (!def.freqs) return;
    }
    if (def.arpeggio) {
      const step = dur / def.freqs.length;
      def.freqs.forEach((f, i) => _voice(f * pitch, t + i * step, step * 1.5, def.type, def.vol * gain, sfxGain));
    } else if (def.sweep) {
      const f0 = def.freqs[0] * pitch;
      const f1 = def.freqs[def.freqs.length - 1] * pitch;
      _voice(f0, t, dur, def.type, def.vol * gain, sfxGain, f1);
    } else {
      _voice(def.freqs[0] * pitch, t, dur, def.type, def.vol * gain, sfxGain);
    }
  }

  // ===================================================================
  //  MUSIC — richer loops with harmony, arpeggios and varied percussion
  // ===================================================================
  const R = 0;

  const TRACKS = {
    menu: {
      bpm: 94, leadType: 'triangle', harmonyType: 'sine', bassType: 'sine',
      lead: [
        [72, 1], [76, 1], [79, 1], [84, 1], [79, 1], [76, 1], [72, 2],
        [74, 1], [77, 1], [81, 1], [86, 1], [81, 1], [77, 1], [74, 2],
        [76, 1], [79, 1], [84, 1], [88, 1], [84, 1], [79, 1], [76, 2],
        [77, 1], [81, 1], [79, 1], [76, 1], [72, 2], [R, 1], [R, 1]
      ],
      harmony: [
        [60, 4], [64, 4], [65, 4], [67, 4], [64, 4], [65, 4], [67, 2], [64, 2], [60, 4]
      ],
      bass: [[48, 2], [55, 2], [43, 2], [50, 2], [45, 2], [52, 2], [41, 2], [43, 2], [48, 2], [55, 2], [43, 2], [50, 2]],
      arp: { octave: 24, pattern: [0, R, 7, R, 12, R, 7, R], type: 'sine', vol: 0.045 },
      drums: { kick: [0, 8], hat: [2, 6, 10, 14], shaker: [1, 3, 5, 7, 9, 11, 13, 15] }
    },
    // Mushroom Meadow — bright, bouncy festival romp.
    level1: {
      bpm: 130, leadType: 'square', harmonyType: 'triangle', bassType: 'sawtooth',
      lead: [
        [72, 0.5], [76, 0.5], [79, 0.5], [76, 0.5], [72, 0.5], [76, 0.5], [79, 0.5], [84, 0.5],
        [79, 0.5], [76, 0.5], [72, 0.5], [76, 0.5], [74, 0.5], [77, 0.5], [81, 1], [79, 1],
        [72, 0.5], [76, 0.5], [79, 0.5], [81, 0.5], [84, 0.5], [81, 0.5], [79, 0.5], [76, 0.5],
        [77, 0.5], [81, 0.5], [79, 0.5], [74, 0.5], [72, 1.5], [R, 0.5]
      ],
      harmony: [
        [64, 2], [67, 2], [65, 2], [69, 2], [64, 2], [67, 2], [62, 2], [67, 2]
      ],
      bass: [
        [48, 1], [52, 1], [55, 1], [52, 1], [50, 1], [54, 1], [45, 1], [47, 1],
        [48, 1], [52, 1], [55, 1], [57, 1], [53, 1], [48, 1], [43, 1], [47, 1]
      ],
      arp: { octave: 24, pattern: [0, R, 12, R, 7, R, 12, R, 0, R, 12, R, 7, R, 16, R], type: 'triangle', vol: 0.05 },
      drums: { kick: [0, 4, 8, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], shaker: [1, 3, 5, 7, 9, 11, 13, 15] }
    },
    // Wonder Bloom Cavern — mysterious, glowing minor-key groove.
    level2: {
      bpm: 112, leadType: 'sawtooth', harmonyType: 'triangle', bassType: 'square',
      lead: [
        [69, 1], [R, 0.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5],
        [71, 1], [R, 0.5], [74, 0.5], [77, 1], [76, 1],
        [69, 1], [R, 0.5], [72, 0.5], [76, 1], [79, 0.5], [77, 0.5],
        [76, 1], [74, 1], [72, 1], [69, 1]
      ],
      harmony: [
        [57, 4], [55, 4], [60, 4], [52, 4], [57, 4], [59, 4], [60, 4], [57, 4]
      ],
      bass: [
        [33, 2], [33, 2], [31, 2], [31, 2], [29, 2], [29, 2], [31, 2], [36, 2],
        [33, 2], [33, 2], [36, 2], [38, 2], [33, 2], [31, 2], [29, 2], [33, 2]
      ],
      arp: { octave: 24, pattern: [0, 7, 12, 7, 0, 7, 12, 7, 3, 7, 12, 7, 3, 7, 15, 7], type: 'sine', vol: 0.055 },
      drums: { kick: [0, 8], snare: [4, 12], hat: [2, 6, 10, 14], tom: [14] }
    },
    // Sky Drift Isles — airy waltz with bell arpeggios.
    level3: {
      bpm: 108, leadType: 'triangle', harmonyType: 'sine', bassType: 'sine',
      lead: [
        [76, 1], [79, 1], [83, 2], [81, 1], [78, 1], [74, 2],
        [76, 1], [79, 1], [84, 2], [83, 1], [79, 1], [76, 2],
        [79, 1], [83, 1], [86, 1], [84, 1], [83, 1], [79, 1], [76, 2],
        [77, 1], [81, 1], [84, 1], [83, 1], [79, 1], [76, 1], [72, 2]
      ],
      harmony: [
        [64, 4], [62, 4], [60, 4], [62, 4], [67, 4], [64, 4], [65, 4], [60, 4]
      ],
      bass: [[40, 2], [38, 2], [41, 2], [43, 2], [45, 2], [43, 2], [41, 2], [40, 2]],
      arp: { octave: 24, pattern: [0, R, 4, 7, R, 12, 7, R, 0, R, 4, 7, R, 12, 16, R], type: 'sine', vol: 0.05 },
      drums: { kick: [0, 10], shaker: [2, 4, 6, 8, 10, 12, 14, 15], hat: [4, 12] }
    },
    // Tidal Reef — warm sunset swell with gentle percussion.
    level4: {
      bpm: 92, leadType: 'sine', harmonyType: 'triangle', bassType: 'triangle',
      lead: [
        [77, 2], [81, 1], [74, 1], [72, 2], [77, 1], [76, 1],
        [74, 2], [77, 1], [81, 1], [84, 2], [81, 1], [77, 1],
        [79, 2], [83, 1], [76, 1], [74, 2], [79, 1], [78, 1],
        [76, 2], [72, 1], [76, 1], [77, 2], [74, 2]
      ],
      harmony: [
        [62, 4], [65, 4], [62, 4], [60, 4], [67, 4], [64, 4], [62, 4], [65, 4]
      ],
      bass: [[38, 4], [33, 4], [36, 4], [31, 4], [43, 4], [40, 4], [38, 4], [33, 4]],
      arp: { octave: 12, pattern: [R, R, 7, R, R, 12, R, R, R, R, 7, R, R, 16, R, R], type: 'sine', vol: 0.06 },
      drums: { kick: [0, 8], shaker: [2, 6, 10, 14], hat: [4, 12], tom: [15] }
    },
    // Molten Bonekeep — driving battle march.
    level5: {
      bpm: 142, leadType: 'square', harmonyType: 'sawtooth', bassType: 'sawtooth',
      lead: [
        [69, 0.5], [69, 0.5], [72, 0.5], [74, 0.5], [76, 1], [74, 0.5], [72, 0.5],
        [69, 0.5], [69, 0.5], [72, 0.5], [74, 0.5], [76, 1], [79, 1],
        [77, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [71, 2],
        [72, 0.5], [74, 0.5], [76, 0.5], [77, 0.5], [79, 1], [81, 1], [81, 1]
      ],
      harmony: [
        [45, 2], [48, 2], [45, 2], [43, 2], [41, 2], [45, 2], [47, 2], [40, 2]
      ],
      bass: [
        [33, 1], [33, 0.5], [33, 0.5], [36, 1], [35, 1], [35, 2],
        [31, 1], [31, 0.5], [31, 0.5], [34, 1], [36, 1], [33, 2]
      ],
      arp: { octave: 24, pattern: [0, 0, 7, 0, 12, 0, 7, 0, 0, 0, 7, 0, 12, 0, 15, 0], type: 'square', vol: 0.035 },
      drums: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], tom: [14, 15] }
    },
    // Bowser encounter — faster, heavier battle theme.
    boss: {
      bpm: 158, leadType: 'sawtooth', harmonyType: 'square', bassType: 'square',
      lead: [
        [62, 0.5], [65, 0.5], [67, 0.5], [70, 0.5], [72, 0.5], [70, 0.5], [67, 0.5], [65, 0.5],
        [64, 0.5], [67, 0.5], [69, 0.5], [72, 0.5], [74, 1], [72, 1],
        [74, 0.5], [72, 0.5], [70, 0.5], [67, 0.5], [69, 0.5], [67, 0.5], [65, 0.5], [62, 0.5],
        [63, 0.5], [67, 0.5], [70, 0.5], [75, 0.5], [74, 1.5], [R, 0.5]
      ],
      harmony: [[50, 2], [48, 2], [46, 2], [45, 2], [50, 2], [48, 2], [46, 2], [51, 2]],
      bass: [
        [38, 0.5], [38, 0.5], [38, 0.5], [38, 0.5], [36, 0.5], [36, 0.5], [36, 0.5], [36, 0.5],
        [34, 0.5], [34, 0.5], [34, 0.5], [34, 0.5], [33, 0.5], [33, 0.5], [33, 0.5], [39, 0.5],
        [38, 0.5], [38, 0.5], [38, 0.5], [38, 0.5], [36, 0.5], [36, 0.5], [36, 0.5], [36, 0.5],
        [34, 0.5], [34, 0.5], [34, 0.5], [34, 0.5], [33, 1], [33, 1]
      ],
      arp: { octave: 24, pattern: [0, 12, 0, 12, 7, 12, 0, 12, 0, 12, 0, 12, 7, 12, 16, 12], type: 'sawtooth', vol: 0.032 },
      drums: { kick: [0, 3, 8, 11], snare: [4, 12], hat: [2, 6, 10, 14], tom: [13, 14, 15] }
    },
    // Victory fanfare loop.
    victory: {
      bpm: 124, leadType: 'triangle', harmonyType: 'square', bassType: 'sawtooth',
      lead: [
        [72, 0.5], [76, 0.5], [79, 0.5], [84, 0.5], [81, 0.5], [84, 0.5], [88, 1], [86, 1],
        [84, 0.5], [81, 0.5], [79, 0.5], [76, 0.5], [79, 1], [76, 1], [72, 2],
        [74, 0.5], [77, 0.5], [81, 0.5], [86, 0.5], [84, 0.5], [81, 0.5], [79, 1], [84, 1],
        [86, 0.5], [84, 0.5], [81, 0.5], [79, 0.5], [84, 2], [R, 2]
      ],
      harmony: [[48, 2], [43, 2], [41, 2], [36, 2], [50, 2], [45, 2], [43, 2], [48, 2]],
      bass: [[48, 2], [43, 2], [41, 2], [36, 2], [50, 2], [45, 2], [43, 2], [48, 2]],
      arp: { octave: 24, pattern: [0, R, 4, R, 7, R, 12, R, 0, R, 4, R, 7, R, 12, R], type: 'triangle', vol: 0.055 },
      drums: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14] }
    }
  };

  // --- 16th-note scheduler (Web Audio look-ahead pattern) ---
  const SCHEDULE_AHEAD = 0.12;   // seconds to schedule ahead
  const SCHEDULE_INTERVAL = 25;  // ms timer

  function _expandGrid(noteList) {
    const grid = [];
    for (const [m, beats] of noteList) {
      const slots = Math.max(1, Math.round(beats * 4));
      grid.push(m);
      for (let i = 1; i < slots; i++) grid.push(R);
    }
    return grid;
  }

  function _kick(time) {
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
    g.gain.setValueAtTime(0.32, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(g); g.connect(musicGain);
    osc.start(time); osc.stop(time + 0.16);
  }

  function _hat(time, vol = 0.11) {
    _noise(time, 0.05, vol, musicGain, 'highpass', 7400, 6400, 0.7);
  }

  function _snare(time) {
    _noise(time, 0.13, 0.2, musicGain, 'bandpass', 1900, 1300, 0.9);
    _voice(190, time, 0.09, 'triangle', 0.12, musicGain, 120);
  }

  function _tom(time) {
    _voice(160, time, 0.14, 'sine', 0.2, musicGain, 86);
  }

  function _scheduleStep(track, stepTime, step) {
    if (!ctx || muted) return;
    // We expand notes into a flat 16th-note grid lazily once.
    if (!track._leadGrid) {
      track._leadGrid = _expandGrid(track.lead);
      track._harmonyGrid = track.harmony ? _expandGrid(track.harmony) : null;
      track._bassGrid = _expandGrid(track.bass);
    }
    const leadGrid = track._leadGrid;
    const harmonyGrid = track._harmonyGrid;
    const bassGrid = track._bassGrid;
    const secPer16 = (60 / track.bpm) / 4;
    const i = step % leadGrid.length;
    const bi = step % bassGrid.length;

    const leadMidi = leadGrid[i];
    if (leadMidi > 0) {
      _voice(midiToFreq(leadMidi), stepTime, secPer16 * 3, track.leadType, 0.17, musicGain);
    }
    if (harmonyGrid) {
      const harmonyMidi = harmonyGrid[step % harmonyGrid.length];
      if (harmonyMidi > 0) {
        _voice(midiToFreq(harmonyMidi), stepTime, secPer16 * 3.8, track.harmonyType || 'triangle', 0.075, musicGain);
      }
    }
    const bassMidi = bassGrid[bi];
    if (bassMidi > 0) {
      lastBassRoot = bassMidi;
      _voice(midiToFreq(bassMidi), stepTime, secPer16 * 3.2, track.bassType, 0.15, musicGain);
    }
    if (track.arp) {
      const pattern = track.arp.pattern;
      const interval = pattern[step % pattern.length];
      if (interval > 0) {
        _voice(midiToFreq(lastBassRoot + track.arp.octave + interval), stepTime, secPer16 * 1.7,
          track.arp.type || 'sine', track.arp.vol || 0.05, musicGain);
      }
    }
    if (starMode) {
      // Sparkling counter-melody while the Super Star is active.
      const sparkle = [72, 76, 79, 84, 88, 84, 79, 76];
      if (step % 2 === 0) {
        const note = sparkle[starStep % sparkle.length];
        _voice(midiToFreq(note + 12), stepTime, secPer16 * 1.4, 'triangle', 0.055, musicGain);
        starStep++;
      }
    }
    if (track.drums) {
      const inBeat = step % 16;
      if (track.drums.kick?.includes(inBeat)) _kick(stepTime);
      if (track.drums.snare?.includes(inBeat)) _snare(stepTime);
      if (track.drums.tom?.includes(inBeat)) _tom(stepTime);
      if (track.drums.hat?.includes(inBeat)) _hat(stepTime, 0.085);
      if (track.drums.shaker?.includes(inBeat)) _noise(stepTime, 0.035, 0.05, musicGain, 'highpass', 5200, 4600, 0.6);
    }
  }

  function _scheduler() {
    if (!ctx || !activeTrack) return;
    const secPer16 = (60 / activeTrack.bpm) / 4;
    // Background tabs throttle intervals. Drop overdue beats instead of
    // scheduling a burst of past notes, and preserve the melody position.
    if (nextNoteTime < ctx.currentTime - SCHEDULE_AHEAD) {
      const skipped = Math.max(1, Math.ceil((ctx.currentTime - nextNoteTime) / secPer16));
      stepIndex += skipped;
      nextNoteTime += skipped * secPer16;
    }
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD) {
      _scheduleStep(activeTrack, nextNoteTime, stepIndex);
      nextNoteTime += secPer16;
      stepIndex++;
    }
  }

  function music(key) {
    if (!_ensureContext()) return;
    resume();
    if (currentTrack === key && schedulerTimer) { return; }
    const track = TRACKS[key];
    if (!track) { return; }
    if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
    activeTrack = track;
    currentTrack = key;
    stepIndex = 0;
    starStep = 0;
    starMode = false;
    const firstBass = track.bass?.find(([m]) => m > 0);
    lastBassRoot = firstBass ? firstBass[0] : 48;
    nextNoteTime = ctx.currentTime + 0.05;
    // Gentle fade-in that stays silent when the player set volume to zero.
    const now = ctx.currentTime;
    const target = Math.max(0, _musicVolume);
    musicGain.gain.cancelScheduledValues(now);
    if (target <= 0.0005) {
      musicGain.gain.setValueAtTime(0, now);
    } else {
      musicGain.gain.setValueAtTime(0.0001, now);
      musicGain.gain.exponentialRampToValueAtTime(target, now + 0.4);
    }
    schedulerTimer = setInterval(_scheduler, SCHEDULE_INTERVAL);
  }

  function stopMusic(fadeMs = 350) {
    if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
    if (musicGain && ctx) {
      musicGain.gain.cancelScheduledValues(ctx.currentTime);
      const t = ctx.currentTime;
      const current = Math.max(0, musicGain.gain.value);
      musicGain.gain.setValueAtTime(current, t);
      musicGain.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fadeMs / 1000));
    }
    activeTrack = null;
    currentTrack = null;
    starMode = false;
  }

  function setMusicVolume(v) {
    _musicVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (!musicGain || !ctx) return;
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    const current = Math.max(0, musicGain.gain.value);
    musicGain.gain.setValueAtTime(current, now);
    if (_musicVolume <= 0.0005) musicGain.gain.linearRampToValueAtTime(0, now + 0.06);
    else musicGain.gain.setTargetAtTime(_musicVolume, now, 0.05);
  }

  function setSfxVolume(v) {
    _sfxVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (!sfxGain || !ctx) return;
    const now = ctx.currentTime;
    sfxGain.gain.cancelScheduledValues(now);
    sfxGain.gain.setValueAtTime(sfxGain.gain.value, now);
    sfxGain.gain.setTargetAtTime(_sfxVolume, now, 0.05);
  }

  function muteAll(m) {
    muted = !!m;
    if (masterGain && ctx) masterGain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
  }

  function setStarMode(enabled) {
    starMode = !!enabled;
  }

  function isMuted() { return muted; }
  function getMusicTrack() { return currentTrack; }

  return {
    init, resume,
    sfx, music, stopMusic,
    setMusicVolume, setSfxVolume, muteAll, setStarMode, isMuted, getMusicTrack
  };
})();

// Unlock audio on the first user gesture and keep resuming on later gestures:
// mobile browsers suspend or interrupt AudioContexts after calls, backgrounding
// or a locked screen, so every fresh tap should try to wake the context again.
(() => {
  const unlock = () => {
    AudioManager.resume();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && AudioManager.resume) AudioManager.resume();
  });
})();
