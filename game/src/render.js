// NEON VELOCITY — all drawing.
// One canvas, one painter: the night circuit, the cars, the sparks, the HUD
// with its live minimap, and the title / countdown / pause / finish screens.
// The track is drawn from the same centreline table the physics uses, so
// what you see is exactly where the cars drive.
var NV = globalThis.NV || (globalThis.NV = {});

NV.createRenderer = function (canvas, cfg) {
  var ctx = canvas.getContext('2d');
  var W = cfg.viewW, H = cfg.viewH, HUD = cfg.hudH;
  var pal = cfg.palette;

  function fmtTime(t) {
    if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
    var m = Math.floor(t / 60), s = t - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(3).padStart(6, '0');
  }

  function drawBackground() {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    // Faint stars over the dark ground.
    ctx.fillStyle = 'rgba(180, 210, 255, 0.5)';
    for (var i = 0; i < 70; i++) {
      var sx = (i * 173.3) % W, sy = (i * 97.7) % (H - 120) + 60;
      ctx.fillRect(sx, sy, 1.4, 1.4);
    }
    // Distant skyline silhouette along the bottom edge.
    ctx.fillStyle = '#0b0e22';
    var bx = 0;
    while (bx < W) {
      var bw = 46 + ((bx * 7) % 60), bh = 26 + ((bx * 13) % 46);
      ctx.fillRect(bx, H - bh, bw, bh);
      bx += bw + 8;
    }
  }

  function strokeCentreline(track, width, style, glow) {
    ctx.beginPath();
    var pts = track.samples;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (glow) { ctx.shadowColor = style; ctx.shadowBlur = glow; }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawTrack(track) {
    // Ground ring, then asphalt, then the two glowing neon walls.
    strokeCentreline(track, track.halfWidth * 2 + 26, '#0a0d1d', 0);
    strokeCentreline(track, track.halfWidth * 2, pal.asphalt, 0);
    // Subtle asphalt centre dashes.
    ctx.save();
    ctx.beginPath();
    var pts = track.samples;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.setLineDash([26, 34]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(190, 210, 255, 0.16)';
    ctx.stroke();
    ctx.restore();
    strokeCentreline(track, track.halfWidth * 2 + 8, pal.wallOuter, 14);
    strokeCentreline(track, track.halfWidth * 2 - 8, pal.wallInner, 10);
    // Re-lay asphalt over the glow bleed so the road stays dark inside.
    strokeCentreline(track, track.halfWidth * 2 - 10, pal.asphalt, 0);

    // Start / finish line: a chequered band across the road at s = 0.
    var at = track.pointAt(0), tan = track.tangentAt(0);
    var nx = -tan.y, ny = tan.x;
    for (var k = -3; k < 3; k++) {
      for (var j = -2; j < 2; j++) {
        var cx = at.x + nx * (k * 9 + 4.5) + tan.x * (j * 9 + 4.5);
        var cy = at.y + ny * (k * 9 + 4.5) + tan.y * (j * 9 + 4.5);
        ctx.fillStyle = (k + j) % 2 === 0 ? '#f5f7ff' : '#11142a';
        ctx.fillRect(cx - 4.5, cy - 4.5, 9, 9);
      }
    }
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Neon underglow.
    ctx.shadowColor = car.color;
    ctx.shadowBlur = 14;
    // Body: a rounded wedge, nose to the right.
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(8, -8);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-13, -4);
    ctx.lineTo(-13, 4);
    ctx.lineTo(-10, 8);
    ctx.lineTo(8, 8);
    ctx.closePath();
    ctx.fillStyle = car.color;
    ctx.fill();
    ctx.shadowBlur = 0;
    // Cockpit + racing stripe.
    ctx.fillStyle = 'rgba(5, 8, 20, 0.85)';
    ctx.beginPath();
    ctx.ellipse(1, 0, 5.5, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(-2, -1.2, 12, 2.4);
    // Headlight beam.
    var grad = ctx.createLinearGradient(14, 0, 52, 0);
    grad.addColorStop(0, 'rgba(255, 244, 190, 0.30)');
    grad.addColorStop(1, 'rgba(255, 244, 190, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(14, -3); ctx.lineTo(52, -11); ctx.lineTo(52, 11); ctx.lineTo(14, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Name tag above the car.
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = car.isPlayer ? '#ffffff' : 'rgba(234, 246, 255, 0.75)';
    ctx.fillText(car.name, car.x, car.y - 20);
  }

  function drawSparks(sparks) {
    for (var i = 0; i < sparks.length; i++) {
      var s = sparks[i];
      ctx.globalAlpha = Math.max(0, s.life * 2.4);
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawMinimap(track, cars, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 20, 0.75)';
    ctx.strokeStyle = pal.hudLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill(); ctx.stroke();
    // Scale the whole circuit into the box with a small margin.
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var pts = track.samples;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    var sc = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxY - minY));
    var ox = x + (w - (maxX - minX) * sc) / 2 - minX * sc;
    var oy = y + (h - (maxY - minY) * sc) / 2 - minY * sc;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * sc + ox, pts[0].y * sc + oy);
    for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x * sc + ox, pts[j].y * sc + oy);
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(120, 220, 255, 0.55)';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.asphaltEdge;
    ctx.stroke();
    for (var k = 0; k < cars.length; k++) {
      var c = cars[k];
      ctx.beginPath();
      ctx.arc(c.x * sc + ox, c.y * sc + oy, c.isPlayer ? 4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = c.isPlayer ? '#ffffff' : c.color;
      ctx.fill();
      if (c.isPlayer) { ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    ctx.restore();
  }

  function drawHUD(race) {
    var p = race.player();
    var pos = race.positions().pos[p.index];
    ctx.fillStyle = pal.hudBg;
    ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = pal.hudLine;
    ctx.fillRect(0, HUD - 1, W, 1);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Position.
    ctx.fillStyle = pal.accent;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('POS ' + pos + '/8', 16, 34);
    // Lap.
    ctx.fillStyle = pal.text;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('LAP ' + Math.min(p.lap, cfg.laps) + '/' + cfg.laps, 150, 32);
    // Speed.
    var kmh = Math.round(Math.abs(p.speed) * cfg.kmhFactor);
    ctx.fillStyle = pal.gold;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(String(kmh), 268, 36);
    ctx.fillStyle = pal.dim;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('km/h', 268 + ctx.measureText(String(kmh)).width + 34, 36);
    // Times.
    ctx.fillStyle = pal.dim;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('TIME', 430, 20);
    ctx.fillText('LAST', 560, 20);
    ctx.fillText('BEST', 690, 20);
    ctx.fillStyle = pal.text;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(fmtTime(race.raceTime), 430, 42);
    var last = p.lapTimes.length ? p.lapTimes[p.lapTimes.length - 1] : null;
    ctx.fillText(fmtTime(last), 560, 42);
    ctx.fillStyle = p.bestLap !== null ? '#3dff7a' : pal.text;
    ctx.fillText(fmtTime(p.bestLap), 690, 42);
    // Mute hint.
    ctx.fillStyle = pal.dim;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('M mute · P pause · R restart', 820, 34);
    // Minimap, top right.
    drawMinimap(race.track, race.cars, W - 196, 6, 184, 44);
  }

  function drawCountdownLights(race) {
    var cx = W / 2, cy = 96;
    for (var i = 0; i < 3; i++) {
      var lit = i < race.lights;
      ctx.beginPath();
      ctx.arc(cx - 56 + i * 56, cy, 20, 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ff2d3d' : 'rgba(255, 45, 61, 0.18)';
      ctx.shadowColor = '#ff2d3d';
      ctx.shadowBlur = lit ? 18 : 0;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (race.state === 'racing' && race.raceTime < 0.9) {
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3dff7a';
      ctx.shadowColor = '#3dff7a'; ctx.shadowBlur = 22;
      ctx.fillText('GO!', cx, cy + 8);
      ctx.shadowBlur = 0;
    }
  }

  function overlayPanel(title, lines, accent) {
    ctx.fillStyle = 'rgba(3, 5, 14, 0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent || pal.text;
    ctx.shadowColor = accent || pal.accent;
    ctx.shadowBlur = 24;
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText(title, W / 2, 250);
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.text;
    ctx.font = '20px system-ui, sans-serif';
    for (var i = 0; i < lines.length; i++) ctx.fillText(lines[i], W / 2, 300 + i * 34);
  }

  function drawTitle(race) {
    drawBackground();
    // The whole circuit, big and glowing, behind the title.
    ctx.save();
    ctx.globalAlpha = 0.95;
    drawTrack(race.track);
    ctx.restore();
    ctx.fillStyle = 'rgba(3, 5, 14, 0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eaf6ff';
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 30;
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('NEON VELOCITY', W / 2, 250);
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.gold;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('THE NEON LOOP  ·  8 CARS  ·  3 LAPS', W / 2, 296);
    ctx.fillStyle = pal.text;
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText('Press ENTER or click to race — you start last on the grid.', W / 2, 360);
    ctx.fillStyle = pal.dim;
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('Arrows / WASD to drive  ·  hold the mouse to steer  ·  P pause  ·  R restart  ·  M mute', W / 2, 396);
    ctx.fillText('Beat the field from P8. Mind the walls — they bite.', W / 2, 424);
  }

  function drawFinish(race) {
    drawBackground();
    drawTrack(race.track);
    var order = race.positions().order;
    ctx.fillStyle = 'rgba(3, 5, 14, 0.78)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.gold;
    ctx.shadowColor = pal.gold; ctx.shadowBlur = 22;
    ctx.font = 'bold 46px system-ui, sans-serif';
    var p = race.player();
    var pPos = race.positions().pos[p.index];
    ctx.fillText(pPos === 1 ? 'YOU WIN THE NEON LOOP!' : 'RACE COMPLETE — P' + pPos, W / 2, 108);
    ctx.shadowBlur = 0;
    // Standings table.
    var x0 = W / 2 - 330, y0 = 150, rowH = 44;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = pal.dim;
    ctx.textAlign = 'left';
    ctx.fillText('POS', x0, y0);
    ctx.fillText('DRIVER', x0 + 70, y0);
    ctx.fillText('TOTAL TIME', x0 + 300, y0);
    ctx.fillText('BEST LAP', x0 + 480, y0);
    ctx.fillRect(x0, y0 + 10, 660, 1);
    for (var i = 0; i < order.length; i++) {
      var c = order[i], y = y0 + 10 + (i + 1) * rowH;
      if (c.isPlayer) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.fillRect(x0 - 12, y - 28, 684, 40);
      }
      ctx.fillStyle = i === 0 ? pal.gold : pal.text;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(String(i + 1), x0, y);
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(x0 + 52, y - 7, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.text;
      // The player's own name already reads YOU, so mark the row with a
      // star instead of a redundant "(YOU)" suffix.
      ctx.fillText(c.name + (c.isPlayer ? '  ★' : ''), x0 + 70, y);
      ctx.fillText(fmtTime(c.finishTime), x0 + 300, y);
      ctx.fillStyle = '#3dff7a';
      ctx.fillText(fmtTime(c.bestLap), x0 + 480, y);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.text;
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Press ENTER or click to race again.', W / 2, y0 + 10 + 9 * rowH + 18);
  }

  function draw(race) {
    if (race.state === 'title') { drawTitle(race); return; }
    drawBackground();
    drawTrack(race.track);
    for (var i = 0; i < race.cars.length; i++) drawCar(race.cars[i]);
    drawSparks(race.sparks);
    drawHUD(race);
    if (race.state === 'countdown') drawCountdownLights(race);
    if (race.state === 'racing' && race.raceTime < 0.9) drawCountdownLights(race);
    if (race.state === 'paused') {
      overlayPanel('PAUSED', ['P or Esc to resume', 'R to restart the race', 'M to mute'], pal.accent);
    }
    if (race.state === 'finished') drawFinish(race);
  }

  return { draw: draw, fmtTime: fmtTime };
};
