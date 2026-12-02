// NEON VELOCITY — the loop. Screens: title → countdown → race → finish
// (pause any time with P). The loop runs the simulation in fixed steps so
// the race plays the same at any display rate, and renders every frame.
// ?shot=race|title|countdown|finish stages a deterministic screenshot scene
// instead of waiting for input.

import { BEST_KEY, CAR, LAPS, STEP } from './config.js';
import { createInput, ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE } from './render.js';
import { createWorld, resetWorld, stepWorld, racePosition, EVENT_FINISH, EVENT_LAP, EVENT_SCRAPE } from './world.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotMode = shotName !== null;
const seed = Number(params.get('seed') ?? 1) || 1;

const world = createWorld(seed);
let screen = SCREEN_TITLE;
let countdown = 0;
let flash = '';
let flashUntil = 0;
let now = 0;
let scrapeCooldown = 0;
let bestLap = readBestLap();
let muted = false;
let accumulator = 0;
let lastFrame = performance.now();

/** The best lap this browser has ever recorded, if any. */
function readBestLap() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const v = raw === null ? null : Number(raw);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function saveBestLap(seconds) {
  bestLap = bestLap === null ? seconds : Math.min(bestLap, seconds);
  try {
    window.localStorage.setItem(BEST_KEY, String(bestLap));
  } catch {
    // Private mode or blocked storage: the lap still shows this session.
  }
}

/** Announce the screen for screen readers. */
function announce(text) {
  statusEl.textContent = text;
}

function startRace() {
  resetWorld(world, seed);
  screen = SCREEN_COUNTDOWN;
  countdown = 3.2;
  flash = '';
  audio.unlock();
  announce('Race starting. Three, two, one, go.');
}

/** Handle one step's events: lap chimes, finish fanfare, wall scrapes. */
function handleEvents(events) {
  const player = world.player;
  if ((events & EVENT_LAP) !== 0) {
    const lapTime = player.lapTimes[player.lapTimes.length - 1];
    if (lapTime !== undefined) saveBestLap(lapTime);
    if (player.lap <= LAPS) {
      flash = player.lap === LAPS ? 'FINAL LAP!' : `LAP ${player.lap}/${LAPS}`;
      flashUntil = now + 2.2;
      if (!shotMode) audio.lapChime();
      announce(`Lap ${player.lap} of ${LAPS}.`);
    }
  }
  if ((events & EVENT_FINISH) !== 0) {
    screen = SCREEN_FINISH;
    if (!shotMode) audio.fanfare();
    const pos = racePosition(world, player);
    announce(`Race over. You finished position ${pos} of 8.`);
  }
  if ((events & EVENT_SCRAPE) !== 0 && scrapeCooldown <= 0) {
    if (!shotMode) audio.scrape();
    scrapeCooldown = 0.35;
  }
}

function update(dt) {
  now += dt;
  scrapeCooldown = Math.max(0, scrapeCooldown - dt);
  const actions = input.takeActions();
  if ((actions & ACTION_MUTE) !== 0) {
    muted = audio.toggleMute();
  }
  if ((actions & ACTION_RESTART) !== 0 && screen !== SCREEN_TITLE) {
    startRace();
    return;
  }

  if (screen === SCREEN_TITLE) {
    if ((actions & ACTION_CONFIRM) !== 0) startRace();
    return;
  }
  if (screen === SCREEN_FINISH) {
    if ((actions & ACTION_CONFIRM) !== 0) startRace();
    return;
  }
  if (screen === SCREEN_PAUSED) {
    if ((actions & ACTION_PAUSE) !== 0 || (actions & ACTION_CONFIRM) !== 0) {
      screen = SCREEN_RACE;
      announce('Race resumed.');
    }
    return;
  }
  if (screen === SCREEN_COUNTDOWN) {
    countdown -= dt;
    if (countdown <= 0.9 && countdown + dt > 0.9) audio.beep(false);
    if (countdown <= 1.9 && countdown + dt > 1.9) audio.beep(false);
    if (countdown <= 2.9 && countdown + dt > 2.9) audio.beep(false);
    if (countdown <= 0) {
      screen = SCREEN_RACE;
      audio.beep(true);
      announce('Go!');
    }
    return;
  }
  // SCREEN_RACE.
  if ((actions & ACTION_PAUSE) !== 0) {
    screen = SCREEN_PAUSED;
    announce('Paused.');
    return;
  }
  const drive = { throttle: input.throttle(), steer: input.steer() };
  world.player.braking = drive.throttle < 0;
  const events = stepWorld(world, drive, dt);
  handleEvents(events);
  audio.engine(Math.min(1, Math.abs(world.player.speed) / CAR.topSpeed), true);
  if (world.raceOver && screen === SCREEN_RACE) {
    screen = SCREEN_FINISH;
    announce('Race over.');
  }
}

function frame(t) {
  const elapsed = Math.min(0.1, (t - lastFrame) / 1000);
  lastFrame = t;
  accumulator += elapsed;
  let guard = 0;
  while (accumulator >= STEP && guard < 5) {
    update(STEP);
    accumulator -= STEP;
    guard += 1;
  }
  if (guard === 5) accumulator = 0;
  renderer.draw(
    {
      world,
      screen,
      countdown,
      flash: flashUntil > now ? flash : '',
      flashUntil,
      now,
      bestLap,
      muted,
    },
    elapsed,
  );
  requestAnimationFrame(frame);
}

function boot() {
  renderer.resize();
  window.addEventListener('resize', () => renderer.resize());
  canvas.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });

  if (shotName) {
    // Screenshot mode: stage the scene from the real rules, then draw it
    // once and hold it still — the frame is what the game really looks like.
    const staged = stageShot(shotName, world, handleEvents);
    screen = staged.screen;
    countdown = staged.countdown;
    renderer.draw(
      { world, screen, countdown, flash: '', flashUntil: 0, now: 1.5, bestLap, muted: false },
      0,
    );
    document.title = `NEON VELOCITY — shot:${shotName}`;
    return;
  }
  announce('Neon Velocity. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

boot();
