# NEON VELOCITY — Night Circuit Racing

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/imnotripper/neon-velocity/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/imnotripper/neon-velocity/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down arcade racing game: one neon-lit night circuit ("the Neon Loop"),
eight cars, three laps. Brake late, drift the S-curves, beat seven rivals to
the line.

Made for the make.fun bounty **"Make the best racing game"**:
https://make.fun/bounty/best-racing-game-20261202-2000

## How to play

| Input | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Mouse (hold) | Steer toward the pointer + accelerate |
| Enter / Space / click | Start the race, restart after the finish |
| P / Esc | Pause |
| M | Mute |
| R | Restart the race |

You start last on the grid (P8). Overtake all seven rivals over 3 laps. The
finish line only counts a lap after you have passed every checkpoint, so
cutting a corner cannot steal a lap. Going off the asphalt slows you down;
kissing the neon wall scrubs speed off and throws sparks.

The HUD shows your position (POS), lap (LAP x/3), race time, last and best
lap, a live minimap of the whole circuit, and your speed in km/h. Your best
lap is kept in the browser between visits.

## How to run

No build step, no network. Serve the `game/` folder with any static server
and open it in desktop Chrome:

```sh
node serve.ts
# open http://localhost:8080
```

or with Python:

```sh
python3 -m http.server 8080 --directory game
```

## Structure

```
main.ts                  Entry program: copies game/ + screenshots/ to
                         /output and writes dossier.json (buildDossier).
serve.ts                 Tiny static server for local play-testing.
vendor/makefun-game.ts   The kit's dossier library, unchanged.
game/
  index.html             The page: one canvas, one module script.
  src/
    config.js            Tuning numbers, palette, time/speed formatting.
    track.js             The Neon Loop: Catmull-Rom centreline, lap
                         distance, nearest-point + lateral offset.
    world.js             Cars, arcade physics, AI rivals, laps,
                         checkpoints, positions, final standings.
    input.js             Keyboard + mouse (held keys, one-shot actions).
    audio.js             Synthesised sound (WebAudio): engine hum,
                         countdown beeps, lap chime, finish fanfare.
    render.js            Canvas drawing: track, cars, HUD, minimap and
                         the title / countdown / race / pause / finish
                         screens.
    shots.js             Deterministic screenshot scenes (?shot=...):
                         the same rules, driven by an autopilot.
    main.js              The loop: fixed-step simulation, screens,
                         best-lap saving, screenshot mode.
screenshots/            1-race.jpg (cover), 2-title.jpg, 3-countdown.jpg,
                         4-finish.jpg — real renders of the game's own
                         code, staged by game/src/shots.js.
```

## Sound

All sound is synthesised with WebAudio at run time — there are no audio
files. The engine hum follows your speed; the countdown beeps, a lap earns
a chime, the finish plays a fanfare. Audio starts on your first key press
or click (browsers require a gesture). M mutes.

## Verification (rebuilt 2026-12-03, in-session)

- Headless sim (Node, real `world.js`): full 3-lap race, no NaN; player
  finished P5 of 8 in 0:50.517, best lap 0:16.267; field within ~1 s.
- Browser play-test (headless Chromium): Enter → countdown → drive →
  pause → resume → restart, zero page errors, zero console errors.
- Screenshots: 4 fresh 1280×720 JPEGs from this build, each ≤ 81 KB.
- `MAKEFUN_OUTPUT_DIR=out node main.ts` runs clean; dossier.json verifies
  (re-running `buildDossier` gives byte-identical output).

## Originality

The track shape, car designs, names, colours, sounds and code are original,
written for this entry. No assets are copied from any existing game.
