# Kestrel Drift

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/methakon/kestrel-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/methakon/kestrel-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A space survey game: fly a drift-limited survey hull through the Ashen Reach, sweep sites with
the scanner, land, and lift their samples before the fuel runs down. Runs in a desktop browser
from static files — no build step, no network request.

    node serve.ts          # then open http://localhost:8080

`?shot=start|scan|land|over&seed=N` opens a staged scene: the real rules played forward by an
autopilot from a fixed sector, so a frame is reproducible.

Entry for make.fun's *Make the best space exploration game* bounty.

## Layout

- `game/` — the playable game, plain static files
  - `src/config.js` — every tuning number and colour
  - `src/random.js` — seeded generator, so a seed names a sector
  - `src/sector.js` — sites, starfield, nebulae, asteroids
  - `src/ship.js` — thrust, drag, gravity wells, docking and impacts
  - `src/world.js` — the run: scanning, harvesting, the berth economy, the log
  - `src/render.js` — everything drawn, HUD included
  - `src/input.js` — keys as four flight axes plus actions
  - `src/shots.js` — the staged screenshot scenes and their autopilot
  - `src/main.js` — fixed-step loop, scenes, accessibility line
- `main.ts` — the program that hands the entry in
- `tools/render-shots.mjs` — renders the screenshots in headless Chromium
- `screenshots/` — four renders of the game

## Controls

W/S thrust and retro · A/D turn · Q/E lateral thrusters · SPACE survey sweep · E lift samples
when landed · ENTER launch · R restart.

MIT licensed.
