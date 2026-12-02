// Keyboard and mouse input. Held keys steer and drive; one-shot presses
// (start, restart, pause, mute) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost or counted twice.
// The mouse drives too: hold the pointer down and the car steers toward it.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;
  let pointerDown = false;
  let pointerX = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of
  // everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    pointerDown = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    pointerDown = true;
    pointerX = event.clientX;
    // A click is also a confirm (start the race, restart from the finish).
    actions |= ACTION_CONFIRM;
  });
  // A long right-press while mouse-driving must not open the menu.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointermove', (event) => {
    pointerX = event.clientX;
  });
  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  return {
    /** -1 to 1: steering from keys, or toward the held pointer. */
    steer() {
      const keys = (right ? 1 : 0) - (left ? 1 : 0);
      if (keys !== 0) return keys;
      if (pointerDown) {
        const half = window.innerWidth / 2;
        return Math.max(-1, Math.min(1, (pointerX - half) / (half * 0.45)));
      }
      return 0;
    },
    /** -1 (brake/reverse), 0, or 1 (accelerate). */
    throttle() {
      if (up) return 1;
      if (down) return -1;
      if (pointerDown) return 1;
      return 0;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** True while the pointer is held down (mouse driving). */
    pointerHeld() {
      return pointerDown;
    },
  };
}
