[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/imnotripper/neon-velocity/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/imnotripper/neon-velocity/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# NEON VELOCITY

A top-down arcade racing game on a neon-lit night circuit — the Neon Loop. Eight cars, three laps, one long start straight, an S-curve across the top, and glowing walls that bite when you kiss them. You start last on the grid (P8). Fight through the field and win the Loop.

Built for the make.fun bounty [best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000). No libraries, no build step, no network requests — plain static files under `game/`, all sound synthesized in code with the Web Audio API.

## How to play

| Input | Does |
|---|---|
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Hold mouse | Steer toward the pointer and accelerate |
| Enter / Space / click | Start the race, restart after the finish |
| P / Esc | Pause / resume |
| R | Restart the race |
| M | Mute / unmute |

A lap only counts after you pass every checkpoint around the track in order, so cutting a corner cannot steal a lap. Going off the asphalt onto the dark ground slows you down; touching the neon wall scrubs your speed and throws sparks. The rivals follow the racing line with their own pace, and a gentle rubber band keeps the field close all race — nobody runs away with it.

The HUD shows your position (POS n/8), lap (LAP n/3), speed in km/h, race time, last and best lap, and a live minimap with a dot for every car.

## How to run

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Then open http://localhost:8080 in a desktop browser. Or open `game/index.html` through any static file server — the game loads nothing from the network.

## Design

The Neon Loop is one closed circuit: a long start straight, a fast right-hander, an S-curve across the top and a tight left side back onto the straight. The track is a Catmull-Rom spline through 17 control points, sampled into a centreline that the physics, the AI and the renderer all share — what you see is exactly where the cars drive.

A lap is 16 checkpoints, passed in order; the lap only counts once all 16 are cleared, so there is no shortcut through the infield. The seven rivals chase a lookahead point on the racing line in their own lane, brake for bends, and rubber-band gently against your progress so the field stays within a few seconds of each other from lights to flag.

## Files

- `game/index.html` — page + canvas, loads the scripts
- `game/src/config.js` — all tuning numbers (track, physics, colours)
- `game/src/track.js` — track geometry: spline, centreline, checkpoints
- `game/src/world.js` — race state: cars, laps, timing, collisions, AI
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — synthesized sound (engine, beeps, scrapes)
- `game/src/render.js` — all drawing: track, cars, HUD, minimap, screens
- `game/src/shots.js` — scripted staging for the four screenshots
- `game/src/random.js` — tiny seeded random helper
- `game/src/main.js` — game loop and screen wiring
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the output directory and writes `dossier.json`
- `serve.ts` — tiny static server for local testing
- `shots.json` — the four screenshots and their staging URLs

## License

MIT — see [LICENSE](LICENSE).
