[![make.fun](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/c/best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/Rkasyz/makefun-two-player-fighting-game/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/Rkasyz/makefun-two-player-fighting-game/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

# Lantern Duel — a two-player fighting game

KALA, Keeper of the Ember Lantern, versus NARA, Dancer of the Tide Lantern — a
best-of-three duel on a lantern-lit skybridge above a festival city at dusk. Two
fighters on one screen, health bars, a round clock, moves with distinct reach and
recovery, and a round that ends with a winner.

## Play

Two players share one keyboard, or one player fights the CPU (press **C** on the
title screen to switch).

| | Move | Jump | Crouch | Jab | Sweep | Heavy | Lantern spark |
|---|---|---|---|---|---|---|---|
| **P1 — Kala** | A / D | W | S | F | G | H | T |
| **P2 — Nara** | ← / → | ↑ | ↓ | , | . | / | ' |

- **Block** by holding away from your foe. Crouch-block stops low sweeps;
  standing block stops overhead heavies; mid attacks are blocked either way.
  A blocked hit still chips a little health.
- **Lantern meter** builds as you land and take hits. At 25 you can throw a
  lantern spark (a projectile); at a full 100 your next **Heavy** becomes a
  **Festival Flare** — a 24-damage lunge with a flash and a long freeze.
- **Kala** hits harder up close and walks slower; **Nara** is quicker, sweeps
  further and throws a faster spark. Learn the matchup.
- First to 2 rounds takes the duel. **P** pauses, **M** mutes, **R** rematches.

## The build

- `game/` — plain static files, no build step, no network request: open
  `game/index.html` in a desktop browser (or `node serve.ts` and open
  http://localhost:8080). All art is drawn on canvas and all sound is
  synthesised with WebAudio; the game loads no files beyond its own.
- `game/src/config.js` — tuning, palette and the move table.
- `game/src/fighter.js` — one fighter's state machine (idle, walk, jump, crouch,
  block, attack, hitstun, blockstun, KO) with input buffering.
- `game/src/world.js` — the match: rounds, timer, hit resolution, projectiles,
  particles, hitstop and screen shake.
- `game/src/render.js` — the dusk sky, festival city, lantern bridge, the two
  fighters, hit sparks and the HUD.
- `game/src/input.js` — two players on one keyboard, edge-triggered attacks.
- `game/src/cpu.js` — a CPU opponent that reads distance and visible state.
- `game/src/audio.js` — synthesised hits, blocks, bells and a pentatonic loop.
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=...`).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json`.

Original work: Kala, Nara, the skybridge, the lantern festival and every line of
art, sound and code are the author's own; nothing copies a commercial game.

## License

MIT — see [LICENSE](LICENSE).
