// NEON VELOCITY — race state.
// Owns the cars, the laps, the timing and every rule that moves a car:
// player physics, the rival autopilot, car-vs-car shoves, off-track drag and
// the neon-wall scrub. Pure simulation: no DOM, no canvas, no audio here, so
// the same code runs headless in Node for the verification race.
var NV = globalThis.NV || (globalThis.NV = {});

NV.createRace = function (cfg, seed) {
  var rng = NV.makeRng(seed || 1);
  var track = NV.buildTrack(cfg);
  var L = track.length;

  // Grid: two columns, rows 34 px apart behind the start line. The player
  // (index 7) starts last, back row, right column.
  var cars = [];
  for (var i = 0; i < cfg.carCount; i++) {
    var row = Math.floor(i / 2);
    var col = i % 2 === 0 ? -1 : 1;
    var sPos = L - 46 - row * 34;
    var at = track.pointAt(sPos);
    var tan = track.tangentAt(sPos);
    // Lateral offset from the centreline: left/right of travel direction.
    var nx = -tan.y, ny = tan.x;
    var lane = col * 24;
    // Every car faces the start-line direction, so the grid lines up neatly
    // even where the road curves behind the line.
    var gridAngle = track.tangentAt(0).angle;
    var skill = i === 7 ? 1 : rng.range(cfg.ai.skillMin, cfg.ai.skillMax);
    cars.push({
      index: i,
      name: cfg.cars[i].name,
      color: cfg.cars[i].color,
      dark: cfg.cars[i].dark,
      isPlayer: i === 7,
      x: at.x + nx * lane,
      y: at.y + ny * lane,
      angle: gridAngle,
      speed: 0,
      steer: 0,
      s: sPos,
      prevS: sPos,
      prog: 0,          // total track progress (px), never wraps
      lap: 1,
      nextCheckpoint: 1, // checkpoints[0] sits at the start line, already passed
      lapStartTime: 0,
      lapTimes: [],
      bestLap: null,
      finished: false,
      finishTime: null,
      skill: skill,
      laneOffset: rng.range(cfg.ai.laneMin, cfg.ai.laneMax),
      offTrack: false,
      scraping: false,
      sparks: 0,
      throttle: 0,
      brake: 0
    });
  }

  var race = {
    cfg: cfg,
    track: track,
    cars: cars,
    seed: seed || 1,
    state: 'title',        // title | countdown | racing | paused | finished
    countdownT: 0,         // seconds into the countdown
    lights: 0,             // red lights lit, 0..3
    raceTime: 0,
    sparks: [],            // {x,y,vx,vy,life,color}
    finishOrder: [],       // car indices in finish order
    playerFinished: false,
    allFinished: false,
    message: ''
  };

  function angleDiff(a, b) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  // --- driving -----------------------------------------------------------
  // Shared steering/throttle application for one car over dt seconds.
  // throttle: 0..1, brake: 0..1, steer: -1..1 (positive = left).
  function drive(car, throttle, brake, steer, dt) {
    var p = cfg.player;
    var top = p.maxSpeed * (car.isPlayer ? 1 : car.skill);
    if (car.offTrack) top *= p.offTrackMax;
    if (throttle > 0) car.speed += p.accel * throttle * (car.isPlayer ? 1 : car.skill) * dt;
    if (brake > 0) {
      if (car.speed > 5) car.speed -= p.brake * brake * dt;
      else car.speed -= p.reverseAccel * brake * dt; // reverse out of trouble
    }
    // Drag + rolling resistance.
    var drag = 0.22 + (car.offTrack ? p.offTrackDrag : 0);
    car.speed -= car.speed * drag * dt;
    if (car.speed > top) car.speed = top;
    if (car.speed < -p.maxReverse) car.speed = -p.maxReverse;
    if (Math.abs(car.speed) < 0.6 && throttle === 0 && brake === 0) car.speed = 0;

    var speedF = Math.min(1, Math.abs(car.speed) / 150);
    var turn = steer * p.steerRate * speedF * (1 - 0.35 * Math.min(1, Math.abs(car.speed) / p.maxSpeed));
    car.angle += turn * dt * (car.speed < 0 ? -1 : 1);
    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;
  }

  // Rival autopilot: chase a point ahead on the centreline, in its own lane,
  // ease off for sharp bends, rubber-band against the player's progress.
  function driveAI(car, dt) {
    var p = cfg.player, ai = cfg.ai;
    var look = ai.lookaheadBase + Math.abs(car.speed) * ai.lookaheadSpeed;
    var target = track.pointAt(car.s + look);
    var tan = track.tangentAt(car.s + look);
    // Chase a point ahead on the centreline, shifted into the car's own lane.
    var tx = target.x + (-tan.y) * car.laneOffset;
    var ty = target.y + (tan.x) * car.laneOffset;
    var want = Math.atan2(ty - car.y, tx - car.x);
    var steer = Math.max(-1, Math.min(1, angleDiff(car.angle, want) * 1.25));

    // Brake for the bend ahead: the sharper the turn, the slower.
    var bend = Math.abs(track.turnAhead(car.s, 130));
    var cornerTop = p.maxSpeed * car.skill * (bend > 0.55 ? 0.52 : bend > 0.3 ? 0.72 : 1);
    var throttle = car.speed < cornerTop ? 1 : 0;
    var brake = car.speed > cornerTop + 40 ? 0.8 : 0;

    // Rubber band vs the player: ease off far ahead, catch up from behind.
    var player = cars[7];
    var gap = car.prog - player.prog;
    var pace = 1;
    if (!player.finished) {
      if (gap > ai.bandGap) pace = ai.bandAhead;
      else if (gap < -ai.bandGap) pace = ai.bandBehind;
    }
    if (race.playerFinished) pace *= ai.closingBoost;
    car._pace = pace;
    if (car.speed > p.maxSpeed * car.skill * pace) throttle = 0;
    drive(car, throttle, brake, steer, dt);
  }

  // --- track contact -----------------------------------------------------
  function contact(car, dt) {
    var near = track.nearest(car.x, car.y);
    car.s = near.s;
    car.offTrack = near.dist > track.halfWidth - 4;
    var wasScraping = car.scraping;
    car.scraping = false;
    if (near.dist > track.halfWidth - 9) {
      // Touching the neon wall: push the car back onto the road and scrub
      // speed in proportion to how hard it hit — a light graze while
      // running parallel to the wall costs almost nothing, ploughing into
      // it costs a lot. The heading is only ever nudged toward the road,
      // never flipped, so a scrape cannot turn a car around.
      var over = near.dist - (track.halfWidth - 9);
      var tan = track.tangentAt(near.s);
      var nx = -tan.y, ny = tan.x;
      var side = near.side >= 0 ? 1 : -1;
      car.x -= nx * side * over;
      car.y -= ny * side * over;
      var vx = Math.cos(car.angle) * car.speed, vy = Math.sin(car.angle) * car.speed;
      var outward = (vx * nx + vy * ny) * side; // > 0: heading into the wall
      var roadAngle = tan.angle + (car.speed < 0 ? Math.PI : 0);
      car.angle += angleDiff(car.angle, roadAngle) * (outward > 0 ? 0.3 : 0.08);
      if (!wasScraping && outward > 20) car.speed *= 1 - 0.55 * Math.min(1, outward / 250);
      else if (outward > 0) car.speed *= 1 - 1.4 * dt; // grinding the wall bleeds speed fast
      car.scraping = outward > 25;
      // Sparks only when the car is actually biting into the wall, not when
      // it is merely grazing along parallel to it.
      if (outward > 25 && (car.isPlayer || Math.abs(car.speed) > 120)) {        for (var k = 0; k < 2; k++) {
          race.sparks.push({
            x: car.x, y: car.y,
            vx: (rng.next() - 0.5) * 260, vy: (rng.next() - 0.5) * 260,
            life: 0.35 + rng.next() * 0.25, color: rng.pick(['#ffd23d', '#ff7a1a', '#ffffff'])
          });
        }
      }
    }
  }

  function collideCars() {
    var r = cfg.collisionRadius;
    for (var i = 0; i < cars.length; i++) {
      for (var j = i + 1; j < cars.length; j++) {
        var a = cars[i], b = cars[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        if (d > 0.01 && d < r * 2) {
          var push = (r * 2 - d) / 2 * cfg.collisionPush;
          var ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          // Trade a little speed along the shove direction.
          var avg = (a.speed + b.speed) / 2;
          a.speed = a.speed * 0.92 + avg * 0.08;
          b.speed = b.speed * 0.92 + avg * 0.08;
        }
      }
    }
  }

  // --- laps & timing -----------------------------------------------------
  function lapLogic(car, dt) {
    // Progress along the track, wrapped delta so infield jumps cannot count.
    var ds = car.s - car.prevS;
    if (ds > L / 2) ds -= L;
    if (ds < -L / 2) ds += L;
    // A single frame cannot legitimately move further than the car actually
    // drove, so progress can never outrun speed — cutting a corner gains
    // nothing, because prog only advances as fast as the car travels.
    var maxStep = Math.abs(car.speed) * dt + 10;
    if (Math.abs(ds) > maxStep) ds = Math.sign(ds) * maxStep;
    car.prevS = car.s;
    car.prog += ds;

    if (car.finished) return;
    // Checkpoints: each counts only when the car is actually near the road
    // at that gate (nearest-sample distance close to the centreline).
    var cp = track.checkpoints[car.nextCheckpoint];
    var gateS = (car.lap - 1) * L + cp;
    var near = track.nearest(car.x, car.y);
    if (car.prog >= gateS - 12 && near.dist <= track.halfWidth + 18) {
      car.nextCheckpoint++;
      if (car.nextCheckpoint >= track.checkpoints.length) car.nextCheckpoint = 0;
    }
    // Lap completes on crossing the start line with every gate passed.
    var lapEnd = car.lap * L;
    if (car.prog >= lapEnd - 6 && car.nextCheckpoint === 0) {
      var lapTime = race.raceTime - car.lapStartTime;
      car.lapTimes.push(lapTime);
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap++;
      car.lapStartTime = race.raceTime;
      car.nextCheckpoint = 1;
      if (car.lap > cfg.laps) {
        car.finished = true;
        car.finishTime = race.raceTime;
        race.finishOrder.push(car.index);
        if (car.isPlayer) race.playerFinished = true;
      }
    }
  }

  function positions() {
    var order = cars.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.prog - a.prog;
    });
    var pos = {};
    for (var i = 0; i < order.length; i++) pos[order[i].index] = i + 1;
    return { order: order, pos: pos };
  }

  // --- public API --------------------------------------------------------
  race.startCountdown = function () {
    race.state = 'countdown';
    race.countdownT = 0;
    race.lights = 0;
    race.raceTime = 0;
  };
  race.beginRace = function () {
    race.state = 'racing';
    for (var i = 0; i < cars.length; i++) {
      cars[i].lapStartTime = 0;
      cars[i].prevS = cars[i].s;
    }
  };
  race.pause = function () { if (race.state === 'racing') race.state = 'paused'; };
  race.resume = function () { if (race.state === 'paused') race.state = 'racing'; };
  race.player = function () { return cars[7]; };
  race.positions = positions;

  // One simulation step. `input` is {up, down, left, right, mouse} for the
  // player; the rivals always drive themselves. Returns nothing; read the
  // race object for state.
  race.update = function (input, dt) {
    if (race.state === 'countdown') {
      race.countdownT += dt;
      var lit = Math.min(3, Math.floor(race.countdownT / cfg.countdownStep) + 1);
      if (lit > race.lights) race.lights = lit;
      if (race.countdownT >= cfg.countdownStep * 3) race.beginRace();
      return;
    }
    if (race.state !== 'racing') return;
    race.raceTime += dt;

    // Player.
    var p = cars[7];
    var steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    var throttle = input.up ? 1 : 0;
    var brake = input.down ? 1 : 0;
    if (input.mouse && input.mouse.active) {
      var dx = input.mouse.x - p.x, dy = input.mouse.y - p.y;
      var want = Math.atan2(dy, dx);
      var diff = angleDiff(p.angle, want);
      steer = Math.max(-1, Math.min(1, diff * 1.8));
      throttle = Math.abs(diff) < 1.2 ? 1 : 0.35;
      if (Math.hypot(dx, dy) < 26) throttle = 0;
    }
    p.throttle = throttle; p.brake = brake;
    drive(p, throttle, brake, steer, dt);

    // Rivals.
    for (var i = 0; i < 7; i++) driveAI(cars[i], dt);

    collideCars();
    for (var j = 0; j < cars.length; j++) {
      contact(cars[j], dt);
      lapLogic(cars[j], dt);
    }

    // Sparks age out.
    for (var s = race.sparks.length - 1; s >= 0; s--) {
      var sp = race.sparks[s];
      sp.life -= dt;
      sp.x += sp.vx * dt; sp.y += sp.vy * dt;
      sp.vx *= 0.92; sp.vy *= 0.92;
      if (sp.life <= 0) race.sparks.splice(s, 1);
    }

    race.allFinished = race.finishOrder.length === cars.length;
    if (race.playerFinished && race.allFinished) race.state = 'finished';
  };

  return race;
};
