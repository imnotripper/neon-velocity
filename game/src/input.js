// NEON VELOCITY — keyboard + mouse input.
// Holds the live key state the world reads each frame, plus edge-triggered
// actions (start, pause, restart, mute) that main.js consumes once. Safe to
// load in Node: without a window it simply stays idle.
var NV = globalThis.NV || (globalThis.NV = {});

NV.createInput = function () {
  var input = {
    up: false, down: false, left: false, right: false,
    mouse: { active: false, x: 0, y: 0 },
    // One-shot actions, set on keydown / click, cleared by main.js after use.
    pressedStart: false,
    pressedPause: false,
    pressedRestart: false,
    pressedMute: false
  };

  var keyMap = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right'
  };

  function onKeyDown(e) {
    var k = e.code;
    if (keyMap[k]) { input[keyMap[k]] = true; e.preventDefault(); return; }
    if (k === 'Enter' || k === 'Space') { input.pressedStart = true; e.preventDefault(); }
    else if (k === 'KeyP' || k === 'Escape') input.pressedPause = true;
    else if (k === 'KeyR') input.pressedRestart = true;
    else if (k === 'KeyM') input.pressedMute = true;
  }
  function onKeyUp(e) {
    var k = e.code;
    if (keyMap[k]) input[keyMap[k]] = false;
  }
  // A held key must never stick if the window loses focus mid-press.
  function onBlur() {
    input.up = input.down = input.left = input.right = false;
    input.mouse.active = false;
  }

  input.attach = function (canvas) {
    if (typeof window === 'undefined' || !canvas) return;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousedown', function (e) {
      var r = canvas.getBoundingClientRect();
      input.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      input.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      input.mouse.active = true;
      input.pressedStart = true; // click also starts / restarts
    });
    window.addEventListener('mouseup', function () { input.mouse.active = false; });
    canvas.addEventListener('mousemove', function (e) {
      if (!input.mouse.active) return;
      var r = canvas.getBoundingClientRect();
      input.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      input.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    // Don't let the page scroll or lose the game on stray keys.
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  // main.js calls this after acting on the one-shot flags.
  input.consumeActions = function () {
    var a = {
      start: input.pressedStart,
      pause: input.pressedPause,
      restart: input.pressedRestart,
      mute: input.pressedMute
    };
    input.pressedStart = input.pressedPause = input.pressedRestart = input.pressedMute = false;
    return a;
  };

  return input;
};
