// The screenshot scenes behind ?shot=race|title|countdown|finish. Each one
// plays the real rules forward from a fresh world for a fixed number of
// steps, steered by a simple autopilot (chase a point ahead on the racing
// line, brake for the corner after it), so the frame is what a real race
// looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { pointAt } from './track.js';
import { stepWorld } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_RACE, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;
/** Seconds of racing the race shot plays before the frame is taken. */
const RACE_SECONDS = 47;
/** Seconds the finish shot races: long enough for the field to finish. */
const FINISH_SECONDS = 320;

/** Steer + throttle for the autopilot: chase the racing line, brake late. */
function autopilot(world, car) {
  const look = 80 + car.speed * 0.5;
  const target = pointAt(world.track, car.s + look);
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const ahead = pointAt(world.track, car.s + 200 + car.speed * 0.35);
  const now = pointAt(world.track, car.s + 40);
  let turn = ahead.angle - now.angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const throttle = Math.abs(turn) > 0.45 && car.speed > 330 ? 0 : 1;
  return { throttle, steer };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * `onEvent` is called with the step flags the staged race produces.
 */
export function stageShot(name, world, onEvent) {
  if (name === 'title') {
    return { screen: SCREEN_TITLE, countdown: 0 };
  }
  if (name === 'countdown') {
    return { screen: SCREEN_COUNTDOWN, countdown: 2.1 };
  }
  // Any other name stages the race; 'finish' races until the field finishes.
  const seconds = name === 'finish' ? FINISH_SECONDS : RACE_SECONDS;
  for (let i = 0; i < seconds / SAMPLE; i += 1) {
    const player = world.player;
    const drive = player.finished ? { throttle: 0, steer: 0 } : autopilot(world, player);
    const events = stepWorld(world, drive, SAMPLE);
    if (onEvent) onEvent(events);
    if (world.raceOver) break;
  }
  if (name === 'finish') return { screen: SCREEN_FINISH, countdown: 0 };
  return { screen: SCREEN_RACE, countdown: 0 };
}
