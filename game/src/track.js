// NEON LOOP — the track. A closed Catmull-Rom loop through sixteen control
// points: a long bottom straight, a hairpin at each end, and three crests
// with S-curve dips across the top, so the shape is recognisable from one
// screenshot. The world is 3000x1875; the asphalt is TRACK_HALF wide each
// side of the centreline.

import { TRACK_HALF, WORLD } from './config.js';

// Control points, clockwise from the start/finish straight. The bottom
// straight sits low (y = 1380) and the left side drops straight down to
// meet it, so the final approach never runs alongside the straight: the
// closest two sections of the loop are ~139 apart, more than the asphalt
// is wide, and the nearest-point lookup can never jump across the loop.
const CONTROL = [
  [625, 1725],
  [2475, 1725],
  [2775, 1688],
  [2875, 1350],
  [2825, 950],
  [2600, 675],
  [2325, 850],
  [2125, 525],
  [1775, 475],
  [1475, 825],
  [1225, 500],
  [850, 500],
  [575, 725],
  [425, 1025],
  [400, 1375],
  [462, 1662],
];

/** Samples per Catmull-Rom segment; the loop is sampled this densely. */
const SAMPLES_PER_SEGMENT = 24;

/** One point of the sampled centreline: centripetal Catmull-Rom. The
 * centripetal form (parameterised by the square root of each chord) never
 * loops or overshoots, even where the control points are unevenly spaced
 * — the long bottom straight next to the short corner segments. */
function catmullRom(p0, p1, p2, p3, t) {
  const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const d23 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  const t0 = 0;
  const t1 = t0 + Math.pow(d01, 0.5);
  const t2 = t1 + Math.pow(d12, 0.5);
  const t3 = t2 + Math.pow(d23, 0.5);
  const tt = t1 + (t2 - t1) * t;
  const lerp = (a, b, ta, tb, x) => [
    ((tb - x) / (tb - ta)) * a[0] + ((x - ta) / (tb - ta)) * b[0],
    ((tb - x) / (tb - ta)) * a[1] + ((x - ta) / (tb - ta)) * b[1],
  ];
  const a1 = lerp(p0, p1, t0, t1, tt);
  const a2 = lerp(p1, p2, t1, t2, tt);
  const a3 = lerp(p2, p3, t2, t3, tt);
  const b1 = lerp(a1, a2, t0, t2, tt);
  const b2 = lerp(a2, a3, t1, t3, tt);
  return lerp(b1, b2, t1, t2, tt);
}

/** Build the sampled centreline once: points, tangents, cumulative length. */
export function buildTrack() {
  const n = CONTROL.length;
  if (n < 3) throw new Error('NEON LOOP needs at least 3 control points');
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      points.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  const count = points.length;
  const cum = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[count];
  return { points, cum, length, count };
}

/** Wrap a distance along the loop into [0, length). */
export function wrapS(track, s) {
  const s2 = s % track.length;
  return s2 < 0 ? s2 + track.length : s2;
}

/** Centreline point + heading at distance `s` along the loop. */
export function pointAt(track, s) {
  const w = wrapS(track, s);
  // Binary search the cumulative table for the segment holding w.
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < w) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.count - 1);
  const segLen = track.cum[i + 1] - track.cum[i];
  const t = segLen > 0 ? (w - track.cum[i]) / segLen : 0;
  const a = track.points[i];
  const b = track.points[(i + 1) % track.count];
  const x = a[0] + (b[0] - a[0]) * t;
  const y = a[1] + (b[1] - a[1]) * t;
  return { x, y, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), index: i };
}

/**
 * Nearest centreline distance + lateral offset for a world position.
 * `hint` is the caller's last index: the search starts there and walks
 * outward, so it stays cheap and never jumps across the loop.
 */
export function nearestOnTrack(track, x, y, hint) {
  const count = track.count;
  const start = ((hint % count) + count) % count;
  let bestIndex = start;
  let bestDist = Infinity;
  // Walk both ways from the hint; the nearest point is always close to the
  // last one for a car moving at racing speed. The window (±48 samples,
  // ~700 units of track) is wide enough for any one step's movement and
  // narrow enough that it cannot reach a different part of the loop. The
  // whole window is searched: stopping early can return a point up to a
  // corner away from the true nearest one.
  for (let step = 0; step < 48; step += 1) {
    for (const dir of [1, -1]) {
      const i = (start + dir * step + count * 2) % count;
      const p = track.points[i];
      const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }
  }
  // Refine with the segment after the best point for a smooth s value.
  const a = track.points[bestIndex];
  const b = track.points[(bestIndex + 1) % count];
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby || 1;
  let t = ((x - a[0]) * abx + (y - a[1]) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a[0] + abx * t;
  const cy = a[1] + aby * t;
  const segLen = Math.sqrt(len2);
  const s = wrapS(track, track.cum[bestIndex] + segLen * t);
  // Lateral offset: positive to the left of the driving direction.
  const nx = -(aby / segLen);
  const ny = abx / segLen;
  const lateral = (x - cx) * nx + (y - cy) * ny;
  const dist = Math.hypot(x - cx, y - cy);
  return { s, lateral, dist, index: bestIndex, onTrack: Math.abs(lateral) <= TRACK_HALF };
}

/** World bounds, for decoration placement. */
export function worldBounds() {
  return { width: WORLD.width, height: WORLD.height };
}
