// The race itself: cars, physics, laps, positions. The player drives with
// arcade physics (accelerate, brake, steer, drift); seven AI rivals follow
// the centreline with their own skill and racing line, so the field stays
// close for a whole race. Lap counting needs every checkpoint in order, so
// cutting a corner cannot steal a lap.

import { CAR, LAPS, RIVALS, STEP, TRACK_HALF } from './config.js';
import { buildTrack, nearestOnTrack, pointAt, wrapS } from './track.js';
import { createRandom } from './random.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_SCRAPE = 4;

const RIVAL_COLORS = ['#22f6ff', '#ffe14d', '#3dff9e', '#c77dff', '#ff7a1a', '#f4f6ff', '#ff9ecf'];
const RIVAL_NAMES = ['VEX', 'NOVA', 'ORBIT', 'PULSE', 'COMET', 'ION', 'FLARE'];

/** Checkpoint fractions of a lap, in order; all must be passed to count it. */
const CHECKPOINTS = [0.25, 0.5, 0.75];

/** Make one car on the grid. `lane` is its lateral offset from the line. */
function makeCar(track, name, color, isPlayer, s, lane, skill) {
  const at = pointAt(track, s);
  const nx = -Math.sin(at.angle);
  const ny = Math.cos(at.angle);
  return {
    name,
    color,
    isPlayer,
    skill,
    x: at.x + nx * lane,
    y: at.y + ny * lane,
    angle: at.angle,
    speed: 0,
    steer: 0,
    s: wrapS(track, s),
    lap: 1,
    progress: wrapS(track, s),
    // Race progress starts behind the line: the grid rows sit at s = -70,
    // -140, ... so the position at the start reflects the grid order (the
    // player starts P8) instead of a tie at zero.
    totalProgress: s,
    checkpoints: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    finished: false,
    finishTime: Infinity,
    trackIndex: Math.round((wrapS(track, s) / track.length) * track.points.length) % track.points.length,
    offTrack: false,
    scrape: 0,
    drift: 0,
    aiTargetSpeed: 0,
    aiLane: lane,
    aiWobble: 0,
  };
}

export function createWorld(seed = 1) {
  const random = createRandom(seed);
  const track = buildTrack();
  const cars = [];
  // Grid: two columns behind the start line, player last (P8) so the race
  // is a fight forward — overtaking is the fun.
  for (let i = 0; i <= RIVALS; i += 1) {
    const row = Math.floor(i / 2);
    const lane = (i % 2 === 0 ? -1 : 1) * 30;
    // The player sits a nose behind its row-mate, so it starts P8 — last.
    const s = -70 - row * 70 - (i === RIVALS ? 6 : 0);
    if (i === RIVALS) {
      cars.push(makeCar(track, 'YOU', '#ff2d55', true, s, lane, 1));
    } else {
      const skill = 0.84 + random() * 0.2;
      cars.push(makeCar(track, RIVAL_NAMES[i], RIVAL_COLORS[i], false, s, lane, skill));
    }
  }
  // Player is last on the grid: reorder so the player is cars[0] for the
  // renderer and input, rivals after.
  cars.sort((a, b) => (a.isPlayer ? -1 : b.isPlayer ? 1 : 0));
  return {
    track,
    cars,
    time: 0,
    player: cars[0],
    raceOver: false,
    winner: null,
  };
}

/** Reset the world to the grid (same seed gives the same grid). */
export function resetWorld(world, seed = 1) {
  const fresh = createWorld(seed);
  world.track = fresh.track;
  world.cars = fresh.cars;
  world.time = 0;
  world.player = fresh.cars[0];
  world.raceOver = false;
  world.winner = null;
}

/** Steer + throttle for an AI car: chase a point ahead on its racing line. */
function aiDrive(world, car, dt) {
  const lookAhead = 90 + car.speed * 0.35;
  const target = pointAt(world.track, car.s + lookAhead);
  // Wobble the racing line a little so rivals do not drive in lockstep.
  car.aiWobble += dt * 0.7;
  const lane = car.aiLane + Math.sin(car.aiWobble + car.skill * 9) * 14;
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * lane;
  const ty = target.y + ny * lane;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  car.steer = Math.max(-1, Math.min(1, diff * 2.2));
  // Brake for the corner ahead: the tighter the turn, the slower.
  const ahead = pointAt(world.track, car.s + 170 + car.speed * 0.3);
  const now = pointAt(world.track, car.s + 40);
  let turn = ahead.angle - now.angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const corner = Math.abs(turn);
  const targetSpeed = CAR.topSpeed * car.skill * (corner > 0.35 ? 0.52 : corner > 0.15 ? 0.74 : 0.94);
  // Rubber band, gently: a rival far ahead of the player eases off, one far
  // behind pushes harder — the sign matters: gap is positive when the
  // player is ahead of this car, so a positive gap must RAISE its target.
  const gap = world.player.totalProgress - car.totalProgress;
  const band = Math.max(-80, Math.min(80, gap * 0.04));
  car.aiTargetSpeed = Math.max(120, targetSpeed + band);
  return car.speed < car.aiTargetSpeed ? 1 : 0;
}

/**
 * Move one car one fixed step. `throttle` is -1 (brake/reverse), 0, or 1;
 * `steer` is -1 (left), 0, or 1. Returns event flags for this car.
 */
function stepCar(world, car, throttle, steer, dt) {
  let events = 0;
  const near = nearestOnTrack(world.track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.offTrack = !near.onTrack;
  const accelScale = car.offTrack ? CAR.offTrackAccel : 1;
  if (throttle > 0) car.speed += CAR.accel * accelScale * dt;
  else if (throttle < 0) {
    car.speed += (car.speed > 20 ? -CAR.brake : -CAR.accel * 0.6) * dt;
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
  }
  // Drag: stronger off the asphalt, and a cap at the top speed.
  const drag = car.offTrack ? CAR.offTrackDrag : CAR.drag;
  car.speed -= car.speed * drag * dt * 0.9;
  if (car.speed > CAR.topSpeed) car.speed = CAR.topSpeed;
  if (Math.abs(car.speed) < 4 && throttle === 0) car.speed = 0;

  // Steering bites only while moving, and less at full speed; hard steering
  // at speed is a drift (the car slides sideways and leaves marks).
  const speedFactor = Math.min(1, Math.abs(car.speed) / 240);
  const steerAuthority = (1 - (Math.abs(car.speed) / CAR.topSpeed) * 0.45) * speedFactor;
  const turning = steer * CAR.steerRate * steerAuthority;
  car.angle += turning * dt * (car.speed < 0 ? -1 : 1);
  car.drift = Math.abs(steer) > 0.7 && Math.abs(car.speed) > 380 ? 1 : Math.max(0, car.drift - dt * 3);

  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  car.x += nx * car.speed * dt;
  car.y += ny * car.speed * dt;

  // Track edge: the wall pushes the car back in and scrubs speed off.
  const after = nearestOnTrack(world.track, car.x, car.y, car.trackIndex);
  car.trackIndex = after.index;
  if (Math.abs(after.lateral) > TRACK_HALF - 10) {
    const over = Math.abs(after.lateral) - (TRACK_HALF - 10);
    const edgeAngle = pointAt(world.track, after.s).angle;
    const push = after.lateral > 0 ? -1 : 1;
    const px = -Math.sin(edgeAngle);
    const py = Math.cos(edgeAngle);
    car.x += px * push * over;
    car.y += py * push * over;
    if (car.speed > 260) {
      car.speed *= 0.985;
      car.scrape = 1;
      events |= EVENT_SCRAPE;
    } else {
      car.speed *= 0.995;
    }
  }
  car.scrape = Math.max(0, car.scrape - dt * 4);

  // Lap + checkpoint bookkeeping from the centreline distance.
  const prevS = car.s;
  car.s = after.s;
  let ds = car.s - prevS;
  if (ds < -world.track.length / 2) ds += world.track.length;
  if (ds > world.track.length / 2) ds -= world.track.length;
  car.progress = car.s;
  car.totalProgress += ds;
  const frac = car.s / world.track.length;
  if (car.checkpoints < CHECKPOINTS.length && frac >= CHECKPOINTS[car.checkpoints] && frac < CHECKPOINTS[car.checkpoints] + 0.2) {
    car.checkpoints += 1;
  }
  if (car.checkpoints === CHECKPOINTS.length && prevS > world.track.length * 0.85 && car.s < world.track.length * 0.15) {
    const lapTime = world.time - car.lapStart;
    car.lapTimes.push(lapTime);
    if (lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap += 1;
    car.checkpoints = 0;
    car.lapStart = world.time;
    events |= EVENT_LAP;
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishTime = world.time;
      events |= EVENT_FINISH;
    }
  }
  return events;
}

/** Push two overlapping cars apart so they cannot drive through each other.
 * Only the faster car approaching from behind loses speed; the car ahead is
 * barely touched. Averaging both cars' speeds here would pin a whole pile-up
 * at a crawl, since every pair is re-averaged every step. */
function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 44;
  if (d >= min || d === 0) return;
  const push = (min - d) / 2;
  const ux = dx / d;
  const uy = dy / d;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  // Is b ahead of a (along a's heading)? Then a is the one rear-ending.
  const bAheadOfA = dx * Math.cos(a.angle) + dy * Math.sin(a.angle) > 0;
  if (bAheadOfA) {
    if (a.speed > b.speed) a.speed = b.speed * 0.94;
  } else if (b.speed > a.speed) {
    b.speed = a.speed * 0.94;
  }
}

/** Current race position of `car` (1 = first), by total progress. */
export function racePosition(world, car) {
  let pos = 1;
  for (const other of world.cars) {
    if (other === car) continue;
    if (other.finished && car.finished) {
      if (other.finishTime < car.finishTime) pos += 1;
    } else if (other.finished && !car.finished) pos += 1;
    else if (!other.finished && !car.finished && other.totalProgress > car.totalProgress) pos += 1;
  }
  return pos;
}

/**
 * Advance the race one fixed step. `drive` is the player's { throttle,
 * steer }. Returns event flags (lap, finish, scrape) for the player.
 */
export function stepWorld(world, drive, dt = STEP) {
  world.time += dt;
  let events = 0;
  const player = world.player;
  for (const car of world.cars) {
    if (car.finished) continue;
    const throttle = car.isPlayer ? drive.throttle : aiDrive(world, car, dt);
    const steer = car.isPlayer ? drive.steer : car.steer;
    const ev = stepCar(world, car, throttle, steer, dt);
    if (car.isPlayer) events |= ev;
  }
  for (let i = 0; i < world.cars.length; i += 1) {
    for (let j = i + 1; j < world.cars.length; j += 1) {
      collideCars(world.cars[i], world.cars[j]);
    }
  }
  if ((events & EVENT_FINISH) !== 0 && !world.raceOver) {
    world.raceOver = true;
    world.winner = player;
  }
  // The race also ends when every rival has finished ahead of the player.
  if (!world.raceOver && world.cars.every((c) => c.finished)) {
    world.raceOver = true;
  }
  return events;
}

/** Final standings, best first: finishers by time, then by progress. */
export function standings(world) {
  return [...world.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}
