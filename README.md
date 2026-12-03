# Midnight Neon Grand Prix

[![Best Racing Game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/elpablo61/best-racing-game-20261202-2000-v4/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Entries](https://make.fun/badge/best-racing-game-20261202-2000/elpablo61/best-racing-game-20261202-2000-v4/entries.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/elpablo61/best-racing-game-20261202-2000-v4/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A neon night-city street-circuit racer. Wet streets, glowing towers, rain, drift smoke and nitro flames — six cars, three laps, two tracks, one winner.

## The game

Top-down arcade racing on two original city circuits:

- **Neon Downtown** — a twisty 3.9 km city loop with chicanes and 90° corners that reward braking early.
- **Skyline Harbor** — a 4.4 km sweepers-and-hairpin circuit along the waterfront.

Six cars with distinct handling: three profiles (**Balanced**, **Speedster**, **Sprinter**) across six named drivers, each with its own colour, silhouette and top speed / acceleration / grip trade-off. Rubber-band AI keeps the field close for the whole race. Drift (Space) trades grip for angle and smoke; nitro (Shift) burns a refilling meter for a straight-line boost.

## How to play

Open `game/index.html` in desktop Chrome (or `node serve.ts` and visit http://localhost:8080). Pick a track, press Enter, and race.

- **Arrows / WASD** — drive
- **Space** — drift
- **Shift** — nitro
- **R** — restart · **M** — mute · **1 / 2** — pick track

HUD shows lap, live position, race time, best lap, speed and the nitro meter, plus a live minimap. The results table lists every driver with best lap and finish time.

## Tech

Plain static files, no build step, no network requests, no libraries. Canvas 2D rendering with a rotating follow camera, Catmull-Rom track splines, WebAudio synthesized engine/skid/countdown sounds (no audio files). Deterministic screenshot staging via `?shot=start|play|end`.

## Files

- `game/index.html` — page, HUD and menus
- `game/style.css` — neon HUD styling
- `game/src/config.js` — tracks, cars, handling profiles
- `game/src/track.js` — Catmull-Rom centreline, curvature, lap measurement
- `game/src/physics.js` — car physics, drift, nitro, rubber-band AI, lap tracking
- `game/src/render.js` — city, road, cars, particles, rain, minimap
- `game/src/audio.js` — synthesized WebAudio engine sounds
- `game/src/main.js` — game loop, states, input, results, screenshot staging
- `main.ts` — hands the game in (copies `game/` + `screenshots/`, writes `dossier.json`)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see [LICENSE](LICENSE).
