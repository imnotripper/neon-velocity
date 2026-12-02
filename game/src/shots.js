// NEON VELOCITY — scripted staging for the four screenshots.
// ?shot=title | countdown | race | finish (&seed=N) puts the game into a
// deterministic, photogenic state using only the real world + render code,
// then sets window.__shotReady so the screenshot tool knows the frame is done.
var NV = globalThis.NV || (globalThis.NV = {});

NV.stageShot = function (race, renderer, which, seed) {
  var cfg = race.cfg;
  var blank = { up: false, down: false, left: false, right: false, mouse: { active: false, x: 0, y: 0 } };

  // A scripted driver for the player: the same autopilot the rivals use, so
  // staged races are real simulated races, not posed pictures.
  function autoPlayer(dt) {
    // Temporarily pretend the player is a rival: drive with the AI routine
    // by calling the world's own step with a synthetic input built from the
    // centreline. The world has no public AI-for-player entry, so instead we
    // steer toward the lookahead point directly here.
    var p = race.player();
    var track = race.track;
    var look = 95 + Math.abs(p.speed) * 0.22;
    var target = track.pointAt(p.s + look);
    var want = Math.atan2(target.y - p.y, target.x - p.x);
    var d = want - p.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    var steer = Math.max(-1, Math.min(1, d * 1.6));
    var bend = Math.abs(track.turnAhead(p.s, 130));
    var top = cfg.player.maxSpeed * 0.97 * (bend > 0.55 ? 0.55 : bend > 0.3 ? 0.75 : 1);
    return {
      up: p.speed < top, down: p.speed > top + 40,
      left: steer < -0.08, right: steer > 0.08,
      mouse: { active: false, x: 0, y: 0 }
    };
  }

  function runSim(seconds, drivePlayer) {
    var steps = Math.ceil(seconds * 60);
    var dt = 1 / 60;
    for (var i = 0; i < steps; i++) {
      race.update(drivePlayer ? autoPlayer(dt) : blank, dt);
      if (race.state === 'finished') break;
    }
  }

  if (which === 'title') {
    race.state = 'title';
  } else if (which === 'countdown') {
    race.startCountdown();
    race.countdownT = 1.05; // two red lights lit, third about to light
    race.lights = 2;
  } else if (which === 'race') {
    race.startCountdown();
    race.countdownT = 3; // jump straight past the lights
    race.beginRace();
    runSim(26, true); // mid-race, lap 2, field spread out
  } else if (which === 'finish') {
    race.startCountdown();
    race.countdownT = 3;
    race.beginRace();
    runSim(400, true); // whole race, everyone to the line
    if (race.state !== 'finished') race.state = 'finished';
  } else {
    race.state = 'title';
  }
  renderer.draw(race);
  if (typeof window !== 'undefined') window.__shotReady = true;
};
