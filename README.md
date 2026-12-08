# One-Button Soccer — Kiko FC vs Ash XI

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/kiko719/one-button-soccer-20261208/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/kiko719/one-button-soccer-20261208/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Entry for the make.fun bounty **[Make the best soccer game](https://make.fun/c/best-soccer-game-20261207-1600)** (`best-soccer-game-20261207-1600`, $100 pot, 50 paid places, deadline 2026-12-08 23:00 WIB). Fee $0.

## The idea

**One button, one decision.** Your striker runs into space on his own — there is no
WASD movement. ONE button (SPACE, Enter, or click/tap) is the context action, and the
game always tells you what it will do next:

| Situation | SPACE does |
| --- | --- |
| You have the ball, in range | **SHOOT** at the Ash goal |
| You have the ball, far out | **PASS** to the best teammate |
| A pass is flying to you | **TRAP** — press inside the green ring |
| They have the ball, close | **TACKLE** / **SLIDE** to win it back |
| They have the ball, far | **SPRINT** to close down |
| A teammate has the ball | **CALL FOR IT** |

Skill is decision + timing: pick the run lane with **UP / DOWN** *before* the ball
arrives, then press inside a narrow timing window. A shrinking ring shows the moment —
press in the green for a **PERFECT TRAP** and a burst of pace; press early or late and
the touch is heavy, with a stumble and a red **TOO EARLY / TOO LATE**. The Ash XI press
hard and their stamina drains for it, so the last 30 seconds open up.

A match lasts **90 seconds**. Tied at the whistle? **Golden goal** — next goal wins
(max 30 seconds, then a draw). **SPACE** starts the one-button rematch.

## What is on screen, always

Pitch, two goals with nets, two teams of five (Kiko FC in blue, Ash XI in red), the
ball, a broadcast score bug (KIKO FC 2 – 1 ASH XI + clock), your stamina bar, the run
lane picker, and the next-action chip — `SPACE ▸ SHOOT`, `SPACE ▸ TRAP — NOW!` — that
never leaves the bottom of the screen.

## Play it

```sh
node serve.ts        # then open http://localhost:8080
```

Node 22+ and a desktop browser. No build step, no libraries, no network requests at
runtime; all art is drawn in canvas and all sound is synthesised with WebAudio.
`P` pauses, `M` mutes.

Screenshots are staged deterministically from the real game:
`?shot=start|play|goal|end&seed=7` (see `shots.json`).

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json` with the vendored `vendor/makefun-game.ts`
(copied from the kit unchanged):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Originality

Everything here is original work for this bounty: the idea, the code, the art, the
sounds and the team names (Kiko FC, Ash XI). Nothing is copied from a commercial game.

MIT licensed — see `LICENSE`.
