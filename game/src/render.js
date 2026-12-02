// Everything the player sees: the neon track, the cars, the HUD and every
// screen (title, countdown, race, paused, finish). One canvas, one logical
// view of 1280x720; the camera follows the player during the race and shows
// the whole circuit on the title screen.

import { CAR, LAPS, PALETTE, VIEW, WORLD, formatTime, speedKmh } from './config.js';
import { pointAt } from './track.js';
import { racePosition, standings } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

const GRID_STEP = 80;
const SKID_MAX = 420;

/** Rounded-rectangle path helper. */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let scale = 1;
  let skidMarks = [];
  let sparks = [];

  // Static decoration, placed once with a fixed seed so every run agrees.
  let deco = null;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || VIEW.width;
    const h = canvas.clientHeight || VIEW.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
  }

  function buildDeco(world) {
    const pts = world.track.points;
    const decoTrees = [];
    const decoLights = [];
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 0) / 4294967296);
    };
    // Neon palms and floodlight towers just outside the asphalt, every
    // stretch of the loop, alternating sides.
    for (let i = 0; i < pts.length; i += 14) {
      const p = pointAt(world.track, world.track.cum[i]);
      const side = i % 28 === 0 ? 1 : -1;
      const off = 108 + rnd() * 60;
      const nx = -Math.sin(p.angle) * side;
      const ny = Math.cos(p.angle) * side;
      decoTrees.push({ x: p.x + nx * off, y: p.y + ny * off, r: 5 + rnd() * 4, hue: rnd() });
      if (i % 56 === 0) decoLights.push({ x: p.x + nx * (off + 26), y: p.y + ny * (off + 26) });
    }
    // Distant city glow, scattered over the whole world behind the track.
    const city = [];
    for (let i = 0; i < 90; i += 1) {
      city.push({ x: rnd() * WORLD.width, y: rnd() * WORLD.height, r: 1 + rnd() * 2.2, a: 0.12 + rnd() * 0.25 });
    }
    deco = { trees: decoTrees, lights: decoLights, city };
  }

  /** Camera: follow the player, clamped so the view never leaves the world. */
  function cameraFor(state) {
    const world = state.world;
    if (state.screen === SCREEN_TITLE || state.screen === SCREEN_FINISH) {
      // Whole-circuit view: fit the whole world into the 1280x720 view.
      const s = Math.min(VIEW.width / (WORLD.width + 40), VIEW.height / (WORLD.height + 40));
      return { x: WORLD.width / 2, y: WORLD.height / 2, zoom: s };
    }
    const p = world.player;
    const zoom = 1.0;
    const hw = VIEW.width / 2 / zoom;
    const hh = VIEW.height / 2 / zoom;
    const x = Math.max(hw - 40, Math.min(WORLD.width - hw + 40, p.x));
    const y = Math.max(hh - 40, Math.min(WORLD.height - hh + 40, p.y));
    return { x, y, zoom };
  }

  function drawBackground() {
    // City glow dots (world space, behind the track).
    if (deco) {
      for (const c of deco.city) {
        ctx.globalAlpha = c.a;
        ctx.fillStyle = '#5f6cff';
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Blueprint grid.
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= WORLD.width; x += GRID_STEP) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD.height);
    }
    for (let y = 0; y <= WORLD.height; y += GRID_STEP) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD.width, y);
    }
    ctx.stroke();
  }

  function drawTrack(world) {
    const pts = world.track.points;
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    // Outer neon glow.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(34, 246, 255, 0.22)';
    ctx.lineWidth = 158;
    trace();
    ctx.stroke();
    // Asphalt.
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = 128;
    trace();
    ctx.stroke();
    // Neon rails on both edges: offset polylines, one each side of the
    // centreline, so the road reads as a lit circuit at any zoom.
    const rail = (side) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const ex = p[0] - Math.sin(ang) * side * 64;
        const ey = p[1] + Math.cos(ang) * side * 64;
        if (i === 0) ctx.moveTo(ex, ey);
        else ctx.lineTo(ex, ey);
      }
      ctx.closePath();
    };
    ctx.strokeStyle = PALETTE.neonCyan;
    ctx.shadowColor = PALETTE.neonCyan;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4;
    rail(1);
    ctx.stroke();
    rail(-1);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Centre dashes.
    ctx.strokeStyle = 'rgba(238, 242, 255, 0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    trace();
    ctx.stroke();
    ctx.setLineDash([]);
    // Start/finish: a checkered band across the asphalt at s = 0. After
    // rotating to the road direction, x runs along the road and y across it:
    // 2 squares along, 8 squares across the 128-wide asphalt.
    const at = pointAt(world.track, 0);
    const nx = -Math.sin(at.angle);
    const ny = Math.cos(at.angle);
    const half = 64;
    const square = 16;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(at.angle);
    for (let col = 0; col < 8; col += 1) {
      for (let row = 0; row < 2; row += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f4f6ff' : '#0a0820';
        ctx.fillRect(-square + row * square, -half + col * square, square, square);
      }
    }
    ctx.restore();
    // Start posts: two short pink posts at the track edges over the line.
    ctx.strokeStyle = PALETTE.neonPink;
    ctx.lineWidth = 6;
    ctx.shadowColor = PALETTE.neonPink;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(at.x + nx * -72, at.y + ny * -72);
    ctx.lineTo(at.x + nx * -72, at.y + ny * -72 - 34);
    ctx.moveTo(at.x + nx * 72, at.y + ny * 72);
    ctx.lineTo(at.x + nx * 72, at.y + ny * 72 - 34);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawDeco() {
    if (!deco) return;
    for (const t of deco.trees) {
      ctx.fillStyle = t.hue > 0.5 ? 'rgba(61, 255, 158, 0.75)' : 'rgba(34, 246, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(238, 242, 255, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const l of deco.lights) {
      ctx.save();
      ctx.globalAlpha = 0.045;
      ctx.fillStyle = PALETTE.headlight;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 100, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = PALETTE.neonYellow;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSkids() {
    for (const m of skidMarks) {
      ctx.globalAlpha = Math.max(0, m.life) * 0.55;
      ctx.strokeStyle = '#0b0818';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawCar(car, isPlayer, now) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Headlight beam for the player: a cone of light up the road.
    if (isPlayer) {
      const grad = ctx.createLinearGradient(24, 0, 260, 0);
      grad.addColorStop(0, 'rgba(255, 243, 176, 0.34)');
      grad.addColorStop(1, 'rgba(255, 243, 176, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(20, -8);
      ctx.lineTo(260, -52);
      ctx.lineTo(260, 52);
      ctx.lineTo(20, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowColor = car.color;
    ctx.shadowBlur = isPlayer ? 18 : 10;
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Nose + cockpit + spoiler, in darker shades of the same car.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.moveTo(CAR.length / 2 - 4, -CAR.width / 2 + 4);
    ctx.lineTo(CAR.length / 2 + 2, 0);
    ctx.lineTo(CAR.length / 2 - 4, CAR.width / 2 - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0d0a24';
    roundRect(ctx, -6, -8, 18, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Wheels.
    ctx.fillStyle = '#0a0817';
    ctx.fillRect(-16, -CAR.width / 2 - 3, 10, 5);
    ctx.fillRect(8, -CAR.width / 2 - 3, 10, 5);
    ctx.fillRect(-16, CAR.width / 2 - 2, 10, 5);
    ctx.fillRect(8, CAR.width / 2 - 2, 10, 5);
    // Headlights / brake lights.
    ctx.fillStyle = isPlayer ? PALETTE.headlight : '#fff8d0';
    ctx.fillRect(CAR.length / 2 - 1, -9, 3, 4);
    ctx.fillRect(CAR.length / 2 - 1, 5, 3, 4);
    ctx.fillStyle = car.braking ? '#ff2244' : '#a31630';
    ctx.fillRect(-CAR.length / 2 - 1, -9, 3, 4);
    ctx.fillRect(-CAR.length / 2 - 1, 5, 3, 4);
    ctx.restore();
    // Player marker: a small chevron above the car so it is findable.
    if (isPlayer) {
      const bob = Math.sin(now * 5) * 2;
      ctx.fillStyle = PALETTE.neonYellow;
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - 34 + bob);
      ctx.lineTo(car.x - 8, car.y - 44 + bob);
      ctx.lineTo(car.x + 8, car.y - 44 + bob);
      ctx.closePath();
      ctx.fill();
    }
    // Scrape sparks.
    if (car.scrape > 0.4) {
      for (let i = 0; i < 3; i += 1) {
        sparks.push({
          x: car.x + (Math.random() - 0.5) * 30,
          y: car.y + (Math.random() - 0.5) * 30,
          life: 0.35,
        });
      }
    }
  }

  function drawSparks(dt) {
    for (const s of sparks) {
      ctx.globalAlpha = Math.max(0, s.life * 2.4);
      ctx.fillStyle = PALETTE.neonYellow;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
      s.life -= dt;
    }
    sparks = sparks.filter((s) => s.life > 0);
    ctx.globalAlpha = 1;
  }

  /** Track the skid marks left by drifting cars, fading them out. */
  function updateSkids(world, dt) {
    for (const car of world.cars) {
      if (car.drift > 0.5 && Math.abs(car.speed) > 300) {
        const bx = car.x - Math.cos(car.angle) * 16;
        const by = car.y - Math.sin(car.angle) * 16;
        const px = -Math.sin(car.angle);
        const py = Math.cos(car.angle);
        skidMarks.push({ x1: bx + px * 9, y1: by + py * 9, x2: bx + px * 9 - Math.cos(car.angle) * 10, y2: by + py * 9 - Math.sin(car.angle) * 10, life: 1 });
        skidMarks.push({ x1: bx - px * 9, y1: by - py * 9, x2: bx - px * 9 - Math.cos(car.angle) * 10, y2: by - py * 9 - Math.sin(car.angle) * 10, life: 1 });
        if (skidMarks.length > SKID_MAX) skidMarks.splice(0, skidMarks.length - SKID_MAX);
      }
    }
    for (const m of skidMarks) m.life -= dt * 0.12;
    skidMarks = skidMarks.filter((m) => m.life > 0);
  }

  // ---- HUD + screens (screen space, after the world transform) ----

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    // Corner ticks, like the mockup's HUD frames.
    ctx.strokeStyle = PALETTE.neonPink;
    ctx.lineWidth = 3;
    const c = 10;
    ctx.beginPath();
    ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
    ctx.moveTo(x + w - c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + c);
    ctx.moveTo(x + w, y + h - c); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - c, y + h);
    ctx.moveTo(x + c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - c);
    ctx.stroke();
  }

  function text(str, x, y, size, color, align = 'left', weight = 800, font = '"Segoe UI", system-ui, sans-serif') {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function glowText(str, x, y, size, color, align = 'left', blur = 16) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    text(str, x, y, size, color, align);
    ctx.restore();
  }

  function drawMinimap(world) {
    const bx = 1000;
    const by = 22;
    const bw = 258;
    const bh = 158;
    panel(bx, by, bw, bh);
    text('MAP', bx + bw / 2, by + 20, 13, PALETTE.neonCyan, 'center', 800);
    const sx = bx + 14;
    const sy = by + 30;
    const sw = bw - 28;
    const sh = bh - 44;
    const kx = sw / WORLD.width;
    const ky = sh / WORLD.height;
    const pts = world.track.points;
    ctx.strokeStyle = PALETTE.neonCyan;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => {
      const mx = sx + p[0] * kx;
      const my = sy + p[1] * ky;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.stroke();
    // Finish line tick on the minimap.
    const at = pointAt(world.track, 0);
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(sx + at.x * kx - 3, sy + at.y * ky - 3, 6, 6);
    for (const car of world.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(sx + car.x * kx, sy + car.y * ky, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHud(state) {
    const world = state.world;
    const player = world.player;
    const pos = racePosition(world, player);
    const lap = Math.min(player.lap, LAPS);
    // Position, top-left.
    panel(22, 22, 210, 64);
    text('POS', 40, 62, 26, PALETTE.neonPink, 'left', 800);
    glowText(`${pos}/8`, 108, 66, 40, PALETTE.neonPink, 'left', 14);
    // Lap, top-centre.
    panel(500, 14, 280, 72);
    glowText(`LAP ${lap}/${LAPS}`, 640, 72, 52, PALETTE.neonCyan, 'center', 18);
    // Race time under the lap.
    text(formatTime(world.time), 640, 108, 20, PALETTE.muted, 'center', 600, '"Cascadia Mono", Consolas, monospace');
    // Minimap, top-right.
    drawMinimap(world);
    // Speed, bottom-right.
    panel(1000, 620, 258, 76);
    text('SPEED', 1022, 668, 24, PALETTE.neonCyan, 'left', 800);
    glowText(`${speedKmh(player.speed)}`, 1132, 678, 52, PALETTE.neonCyan, 'center', 16);
    text('km/h', 1244, 672, 18, PALETTE.neonCyan, 'right', 700);
    // Lap times, bottom-left.
    panel(22, 596, 300, 100);
    const last = player.lapTimes.length > 0 ? player.lapTimes[player.lapTimes.length - 1] : null;
    text('LAST LAP', 40, 626, 15, PALETTE.muted, 'left', 700);
    text(last === null ? '--:--.---' : formatTime(last), 40, 654, 22, PALETTE.text, 'left', 700, '"Cascadia Mono", Consolas, monospace');
    text('BEST LAP', 40, 682, 15, PALETTE.muted, 'left', 700);
    text(player.bestLap === Infinity ? '--:--.---' : formatTime(player.bestLap), 170, 682, 22, PALETTE.neonGreen, 'left', 700, '"Cascadia Mono", Consolas, monospace');
    // Off-track warning.
    if (player.offTrack && state.screen === SCREEN_RACE) {
      glowText('OFF TRACK — SLOWING', 640, 180, 26, PALETTE.neonYellow, 'center', 14);
    }
    // Flash message (lap / final lap).
    if (state.flash && state.flashUntil > state.now) {
      glowText(state.flash, 640, 250, 44, PALETTE.neonYellow, 'center', 20);
    }
    if (state.muted) text('MUTED (M)', 22, 40, 14, PALETTE.muted, 'left', 600);
  }

  function drawCountdown(state) {
    const t = state.countdown;
    const lights = 3;
    const lit = t <= 0.05 ? lights : Math.max(0, Math.ceil(3 - t));
    // Light gantry.
    panel(490, 240, 300, 110);
    for (let i = 0; i < lights; i += 1) {
      const cx = 550 + i * 90;
      ctx.fillStyle = i < lit ? '#ff2244' : '#3a1030';
      ctx.shadowColor = i < lit ? '#ff2244' : 'transparent';
      ctx.shadowBlur = i < lit ? 22 : 0;
      ctx.beginPath();
      ctx.arc(cx, 295, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    const label = t <= 0.05 ? 'GO!' : `${Math.ceil(t)}`;
    glowText(label, 640, 480, 110, t <= 0.05 ? PALETTE.neonGreen : PALETTE.neonCyan, 'center', 30);
    // Kept low so it never sits on top of the cars on the grid.
    text('GET READY — UP / W TO ACCELERATE', 640, 566, 20, PALETTE.text, 'center', 700);
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(4, 2, 16, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    glowText('NEON', 640, 150, 96, PALETTE.neonCyan, 'center', 34);
    glowText('VELOCITY', 640, 240, 96, PALETTE.neonPink, 'center', 34);
    text('NIGHT CIRCUIT  •  8 CARS  •  3 LAPS  •  ONE NEON LOOP', 640, 292, 22, PALETTE.text, 'center', 700);
    text('Brake late. Drift the S-curves. Beat seven rivals to the line.', 640, 330, 20, PALETTE.muted, 'center', 600);
    panel(430, 380, 420, 190);
    text('HOW TO RACE', 640, 412, 18, PALETTE.neonYellow, 'center', 800);
    text('↑ / W — accelerate      ↓ / S — brake / reverse', 640, 448, 18, PALETTE.text, 'center', 600);
    text('← → / A D — steer      MOUSE — hold to steer + drive', 640, 478, 18, PALETTE.text, 'center', 600);
    text('P — pause      M — mute      R — restart', 640, 508, 18, PALETTE.text, 'center', 600);
    text('First over the line after 3 laps wins.', 640, 540, 18, PALETTE.muted, 'center', 600);
    if (state.bestLap !== null) {
      text(`YOUR BEST LAP: ${formatTime(state.bestLap)}`, 640, 606, 20, PALETTE.neonGreen, 'center', 700, '"Cascadia Mono", Consolas, monospace');
    }
    const pulse = 0.65 + Math.sin(state.now * 4) * 0.35;
    ctx.globalAlpha = pulse;
    glowText('PRESS ENTER OR CLICK TO RACE', 640, 668, 30, PALETTE.neonYellow, 'center', 20);
    ctx.globalAlpha = 1;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4, 2, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    glowText('PAUSED', 640, 330, 84, PALETTE.neonCyan, 'center', 28);
    text('P or ESC — resume      R — restart the race', 640, 390, 22, PALETTE.text, 'center', 600);
  }

  function drawFinish(state) {
    const world = state.world;
    const board = standings(world);
    const playerPos = board.indexOf(world.player) + 1;
    ctx.fillStyle = 'rgba(4, 2, 16, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const title = playerPos === 1 ? 'YOU WIN THE NEON LOOP!' : `FINISHED P${playerPos} OF 8`;
    glowText(title, 640, 130, 58, playerPos === 1 ? PALETTE.neonYellow : PALETTE.neonCyan, 'center', 26);
    text(`TOTAL TIME  ${formatTime(world.player.finishTime === Infinity ? world.time : world.player.finishTime)}`, 640, 176, 24, PALETTE.text, 'center', 700, '"Cascadia Mono", Consolas, monospace');
    panel(360, 210, 560, 330);
    text('FINAL STANDINGS', 640, 246, 20, PALETTE.neonYellow, 'center', 800);
    board.forEach((car, i) => {
      const y = 282 + i * 30;
      const time = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, LAPS)}/${LAPS}`;
      const best = car.bestLap === Infinity ? '' : `  BEST ${formatTime(car.bestLap)}`;
      text(`${i + 1}`, 400, y, 20, PALETTE.muted, 'left', 700, '"Cascadia Mono", Consolas, monospace');
      text(car.name, 450, y, 20, car.isPlayer ? PALETTE.neonYellow : PALETTE.text, 'left', car.isPlayer ? 800 : 600);
      text(`${time}${best}`, 890, y, 20, car.isPlayer ? PALETTE.neonYellow : PALETTE.text, 'right', 600, '"Cascadia Mono", Consolas, monospace');
    });
    const pulse = 0.65 + Math.sin(state.now * 4) * 0.35;
    ctx.globalAlpha = pulse;
    glowText('PRESS ENTER OR CLICK — RACE AGAIN', 640, 600, 28, PALETTE.neonYellow, 'center', 18);
    ctx.globalAlpha = 1;
  }

  return {
    resize,
    /** Draw one frame. `state` carries world, screen, countdown, flash, now. */
    draw(state, dt) {
      if (!deco) buildDeco(state.world);
      resize();
      const cam = cameraFor(state);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(scale, scale);
      // Backdrop in screen space so it covers the whole view whatever the
      // camera shows; the grid and city glow are drawn in world space.
      ctx.fillStyle = PALETTE.backdrop;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      // World space: centre the camera.
      ctx.save();
      ctx.translate(VIEW.width / 2, VIEW.height / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);
      drawBackground();
      drawTrack(state.world);
      drawDeco();
      drawSkids();
      updateSkids(state.world, dt);
      // Cars, farthest first so the player draws on top when overlapped.
      const ordered = [...state.world.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
      for (const car of ordered) drawCar(car, car.isPlayer, state.now);
      drawSparks(dt);
      ctx.restore();
      // Screen space HUD / overlays.
      if (state.screen === SCREEN_TITLE) drawTitle(state);
      else if (state.screen === SCREEN_COUNTDOWN) {
        drawHud(state);
        drawCountdown(state);
      } else if (state.screen === SCREEN_RACE || state.screen === SCREEN_PAUSED) {
        drawHud(state);
        if (state.screen === SCREEN_PAUSED) drawPaused();
      } else if (state.screen === SCREEN_FINISH) drawFinish(state);
    },
  };
}
