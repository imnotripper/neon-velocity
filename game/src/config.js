// NEON VELOCITY — all tuning numbers in one place.
// The track, the cars, the physics and the colours live here so a balance
// change never means hunting through the simulation or the renderer.
var NV = globalThis.NV || (globalThis.NV = {});

NV.CONFIG = {
  // Logical playfield. The canvas is exactly this size; CSS scales it.
  viewW: 1280,
  viewH: 720,
  hudH: 56,

  // The Neon Loop: a rounded loop with an S-curve across the top and a long
  // start straight along the bottom. Points are in playfield coordinates and
  // are joined by a closed Catmull-Rom spline in track.js. The list runs
  // clockwise starting on the start straight.
  trackPoints: [
    [180, 600], [440, 602], [700, 600], [960, 598], [1110, 556],
    [1162, 458], [1124, 352], [1032, 288], [922, 248], [806, 296],
    [694, 252], [562, 208], [424, 218], [306, 258], [214, 338],
    [152, 448], [142, 540]
  ],
  trackHalfWidth: 54,
  // How many checkpoints a lap is split into. A lap only counts after every
  // one is passed in order, so cutting the infield cannot steal a lap.
  checkpointCount: 16,

  laps: 3,
  carCount: 8,

  // Player physics, in pixels and seconds.
  player: {
    accel: 400,
    brake: 640,
    reverseAccel: 260,
    maxSpeed: 430,
    maxReverse: 130,
    // Steering: radians per second at full lock and low speed.
    steerRate: 3.1,
    // Extra speed loss while off the asphalt.
    offTrackDrag: 1.15,
    offTrackMax: 0.55,
    // Speed kept after kissing the neon wall.
    wallKeep: 0.62,
    grip: 2.6
  },

  // Rival autopilot. Each rival gets a skill factor in [skillMin, skillMax]
  // that scales its top speed and acceleration, plus a fixed lane offset so
  // the pack spreads across the road instead of single-filing.
  ai: {
    skillMin: 0.925,
    skillMax: 0.985,
    lookaheadBase: 95,
    lookaheadSpeed: 0.22,
    laneMin: -22,
    laneMax: 22,
    // Rubber band: a rival this far ahead of the player (px of track
    // progress) eases off, this far behind catches up. Keeps the field close.
    bandGap: 520,
    bandAhead: 0.93,
    bandBehind: 1.07,
    // Extra pace once the player has finished, so the field wraps up fast.
    closingBoost: 1.08
  },

  // Car-vs-car shove.
  collisionRadius: 13,
  collisionPush: 0.55,

  // Countdown: seconds per light, three lights then GO.
  countdownStep: 1.0,

  // Speed shown in the HUD: px/s * this = km/h.
  kmhFactor: 0.55,

  // The eight starters. The player is last on the grid (index 7).
  cars: [
    { name: 'VEX',   color: '#ff2d78', dark: '#8f103f' },
    { name: 'NOVA',  color: '#ffd23d', dark: '#8a6d00' },
    { name: 'ORBIT', color: '#3dff7a', dark: '#0a7a33' },
    { name: 'PIXEL', color: '#ff7a1a', dark: '#8a3d00' },
    { name: 'COMET', color: '#b26bff', dark: '#4d1a8a' },
    { name: 'JINX',  color: '#ff5c5c', dark: '#8a1a1a' },
    { name: 'BLAZE', color: '#5ce1ff', dark: '#0a5a75' },
    { name: 'YOU',   color: '#22d3ee', dark: '#0a6a7d' }
  ],

  palette: {
    bg: '#05060f',
    ground: '#0a0d1d',
    asphalt: '#171a2e',
    asphaltEdge: '#232744',
    wallOuter: '#ff2d78',
    wallInner: '#22d3ee',
    startLine: '#f5f7ff',
    hudBg: 'rgba(5, 8, 20, 0.88)',
    hudLine: 'rgba(120, 220, 255, 0.25)',
    text: '#eaf6ff',
    dim: '#8fa3c8',
    accent: '#22d3ee',
    gold: '#ffd23d'
  }
};
