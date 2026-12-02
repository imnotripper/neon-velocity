// NEON VELOCITY — every tuning number and colour lives here.
// The world is a fixed 3000x1875 logical area; the renderer scales the
// camera view to fit the window, so no rule below depends on screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 3000, height: 1875 };

/** Fixed simulation step, in seconds: 60 updates per second. */
export const STEP = 1 / 60;

/** Laps that make up one race around the Neon Loop. */
export const LAPS = 3;

/** Cars on the grid: the player plus this many AI rivals. */
export const RIVALS = 7;

/** Track half-width in world units (the asphalt is twice this wide). */
export const TRACK_HALF = 64;

/** Player car tuning (world units per second). */
export const CAR = {
  length: 46,
  width: 24,
  accel: 430,
  brake: 760,
  reverseMax: 170,
  topSpeed: 640,
  drag: 0.28,
  offTrackDrag: 1.15,
  offTrackAccel: 0.45,
  steerRate: 2.35,
};

/** Lap time as 1:23.456. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Speed for the HUD, in km/h: top speed reads just under 200. */
export function speedKmh(speed) {
  return Math.round(Math.abs(speed) * 0.31);
}

export const PALETTE = {
  backdrop: '#070312',
  grid: '#141233',
  asphalt: '#1a1633',
  asphaltEdge: '#241d4d',
  neonCyan: '#22f6ff',
  neonPink: '#ff2d95',
  neonYellow: '#ffe14d',
  neonGreen: '#3dff9e',
  neonOrange: '#ff7a1a',
  white: '#f4f6ff',
  text: '#eef2ff',
  muted: '#8f96c9',
  panel: 'rgba(10, 8, 32, 0.78)',
  panelEdge: '#2de2ff',
  player: '#ff2d55',
  headlight: '#fff3b0',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const FONT_MONO = '"Cascadia Mono", "SF Mono", Consolas, monospace';

/** Best lap kept between visits (this browser only). */
export const BEST_KEY = 'neon-velocity.best-lap';
