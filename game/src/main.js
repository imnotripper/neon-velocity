// NEON VELOCITY — game loop and screen wiring.
// Owns the frame loop, the screen state machine (title → countdown → racing
// → paused / finished), the one-shot input actions and the audio hooks. The
// simulation itself lives in world.js; the pictures in render.js.
var NV = globalThis.NV || (globalThis.NV = {});

(function () {
  var cfg = NV.CONFIG;
  var canvas = document.getElementById('game');
  var renderer = NV.createRenderer(canvas, cfg);
  var input = NV.createInput();
  var audio = NV.createAudio();
  input.attach(canvas);

  var params = new URLSearchParams(location.search);
  var seed = parseInt(params.get('seed') || '1', 10) || 1;
  var shot = params.get('shot');
  var race = NV.createRace(cfg, seed);

  // Debug hook for the automated play-test: state, speed, lap, position.
  window.NV_DEBUG = function () {
    var p = race.player();
    return {
      state: race.state,
      speed: Math.round(Math.abs(p.speed) * cfg.kmhFactor),
      lap: p.lap,
      pos: race.positions().pos[p.index],
      time: race.raceTime,
      lights: race.lights,
      finished: race.state === 'finished'
    };
  };

  var lastBeepLight = 0;
  var finishedJingle = false;

  function newRace() {
    race = NV.createRace(cfg, seed);
    lastBeepLight = 0;
    finishedJingle = false;
  }

  function act(actions) {
    if (actions.mute) {
      var muted = audio.toggleMute();
      var hint = document.getElementById('mute-hint');
      if (hint) hint.textContent = muted ? 'muted (M)' : '';
    }
    if (actions.restart) {
      if (race.state !== 'title') { newRace(); race.startCountdown(); audio.unlock(); }
      return;
    }
    if (actions.pause) {
      if (race.state === 'racing') race.pause();
      else if (race.state === 'paused') race.resume();
      return;
    }
    if (actions.start) {
      audio.unlock();
      if (race.state === 'title') { newRace(); race.startCountdown(); }
      else if (race.state === 'finished') { newRace(); race.startCountdown(); }
      else if (race.state === 'paused') race.resume();
    }
  }

  var lastT = performance.now();
  // Hiding the tab mid-race pauses the game instead of letting the field
  // drive away while nobody is watching.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && race.state === 'racing') race.pause();
  });
  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    act(input.consumeActions());

    // Countdown beeps + GO.
    if (race.state === 'countdown' && race.lights > lastBeepLight) {
      lastBeepLight = race.lights;
      if (race.lights < 3) audio.countBeep();
    }
    var wasRacing = race.state === 'racing';
    race.update(input, dt);
    if (!wasRacing && race.state === 'racing') audio.goBeep();
    if (race.state === 'finished' && !finishedJingle) {
      finishedJingle = true;
      audio.finishJingle();
    }

    // Engine hum follows the player's speed; scrape noise on wall contact.
    var p = race.player();
    audio.engine(Math.min(1, Math.abs(p.speed) / cfg.player.maxSpeed), race.state === 'racing');
    if (race.state === 'racing' && p.scraping) audio.scrape(Math.min(1, Math.abs(p.speed) / 300));

    renderer.draw(race);
    requestAnimationFrame(frame);
  }

  if (shot) {
    // Staged screenshot mode: no loop, one deterministic frame.
    NV.stageShot(race, renderer, shot, seed);
  } else {
    requestAnimationFrame(frame);
  }
})();
