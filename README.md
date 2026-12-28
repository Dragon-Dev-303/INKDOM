# Stikaboom (Beta MVP)

A local two-player stickman building siege that runs in the browser. Two human bosses, each leading 3 AI soldiers, fight floor by floor through a building (six to choose from, 3 to 8 floors). Every floor is closed by a door: attackers smash the front door, and each inner door unlocks only when every defender on that floor is down. The **attacker** wins by holding the rooftop flag zone uncontested for 8 seconds. The **defender** wins by stopping that until the 5:00 timer runs out.

Built to the brief `Stick_Empire_Low_Cost_Beta_MVP_Plan.docx` and the detailed plan `Stick_Empire_Beta_Completion_Plan.md` (the game was called Stick Empire then; both documents are kept outside this repository).

| Part | Technology |
|---|---|
| Game | TypeScript, HTML5 Canvas 2D, fixed 60 Hz simulation |
| Web app | Next.js (App Router) + React |
| Backend | Next.js API routes on Node.js (`src/app/api`) |
| Storage | Supabase (Postgres): match logs, feedback, wallets, payments, owned items |
| Accounts | Supabase Auth: email magic link + Google (only needed for the shop) |
| Payments | Stripe Checkout (cards, Apple/Google Pay, Link, local methods) + NOWPayments (crypto) |
| Tests | Vitest (unit, integration, headless soak) |

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local   # optional: add Supabase URL + publishable key
npm run dev                  # http://localhost:3000
```

The game works fully without Supabase. Only saving match stats and feedback needs it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server with debug keys enabled |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | All unit and integration tests, plus a 30-match soak run |
| `npm run soak -- 500` | Long soak: 500 CPU-vs-CPU matches, checks invariants every tick |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint, including the architecture rule below |

## Controls

| Action | Player 1 | Player 2 |
|---|---|---|
| Move | A / D | ← / → |
| Jump (tap) / climb stairs and ladder (hold) | W | ↑ |
| Go down stairs / ladder | S | ↓ |
| Punch / Kick / Weapon | F / G / H | Num1 / Num2 / Num3 (or K / L / ;) |
| Block (hold) | R | Num0 (or I) |
| Squad command FOLLOW → HOLD → ATTACK | Q | Num Enter (or P) |
| Pause / Mute | Esc / M | Esc / M |

**Attacks.** Every weapon and gun has at least five attacks: plain, forward, down, in the air and heavy (`src/game/combat/armedMoves.ts`, table in [docs/CONTROLS.md](docs/CONTROLS.md)). `npx tsx scripts/weapon-balance.ts 8 1` measures them.

**Movement.** Poses and timing: `src/game/anim/` (stances and strikes in `authored.ts` and `armed.ts`, idle rhythm in `idle.ts`); planted feet: `render/footwork.ts`; comic reactions: `render/reactions.ts`.

**Weapons.** Six melee weapons (sword, iron bar, baseball bat, sledgehammer, spear, frying pan) and five guns (pistol, SMG, shotgun, sniper rifle, rocket launcher), all on the weapon button. Bullets are ducked by crouching, blocked by guarding and stopped by closed doors; an empty gun is a club until it reloads by itself. Items: `src/game/config/weapons.ts`; strikes and shots: `src/game/combat/moves.ts`; bullets: `src/game/sim/shots.ts`.

**Changing gear.** Every player can change fighting method, weapon or gun, or go bare-handed, at any time in a battle: C (solo and online), 2 (player 1) or Num . (player 2). Rules: `src/game/sim/gear.ts`.

**Room types.** Ten special rooms (Fight Club, Moon, Ice, Blackout, Titans…) with their own rules and scenery: `src/game/config/rooms.ts`, `src/game/render/roomArt.ts`.

**Battle shop.** Coins are for one battle only and have nothing to do with the points shop. Each player starts with 100, spends them before the fight or during it, and earns more from knockouts, broken doors and time. Solo keys: B shop, H use tool, N next tool. Prices and effects: `src/game/config/tools.ts`; rules: `src/game/sim/tools.ts`.

**Trap time.** A siege opens with 20 seconds in which defenders set traps (N next, H set or take back) and attackers scout with a drone (movement keys). Traps and numbers: `src/game/config/traps.ts`; rules: `src/game/sim/traps.ts`.

**Breaking floors.** Each floor has weak wooden pieces (`src/game/level/slabs.ts`). Blasts, falling bodies and the Floor bomb open them (`src/game/sim/floors.ts`): people and furniture fall, players climb up through the hole.

**Emotions.** Avatars at the screen edge open a picker with eight animated emoticons (T, then 1 to 8, when alone at the keyboard). List: `src/game/config/emotes.ts`; art: `src/game/render/emoteArt.ts`.

**Sky Flag.** Capture the flag for real players only (`playersOnly` in the mode registry), on a free-form map without floors (`src/game/level/skyflag.ts`): two on one keyboard, or up to 16 v 16 on the home network or online.

**Ropes and ladders.** Every floor has one through a hatch to the floor above (`src/game/level/ropes.ts`). Only bosses and bots with `climbs` (Special Forces) can take it past a locked door. The rooftop flag stays chained until the last door is broken. Bot types: `src/game/config/botTypes.ts`.

**Style credit.** The look and action follow two MIT-licensed projects, [stickman-arena](https://github.com/blackorange-mega/stickman-arena) and [stick-fighter](https://github.com/deepgram-devs/stick-fighter). No code was copied.

See [docs/CONTROLS.md](docs/CONTROLS.md) for a printable card. Player 2 can be set to **CPU (practice)** on the Match Setup screen to play alone.

## Project structure

```
src/
  app/                    Next.js pages and API routes
    api/match-log/        POST anonymous match summary + event log → Supabase
    api/feedback/         POST playtest feedback form → Supabase
    api/health/           GET deployment check (which features are configured)
    api/account/          GET wallet: balance, owned items, loadout, history
    api/checkout/stripe/  POST create a Stripe Checkout for a point pack
    api/checkout/crypto/  POST create a NOWPayments crypto invoice for a point pack
    api/webhooks/stripe/  POST signed Stripe events: credit / fail / refund points
    api/webhooks/nowpayments/ POST signed crypto IPN: credit / fail / refund points
    api/shop/buy|equip/   POST spend points on a cosmetic / equip it
    auth/callback/        GET finish magic-link / Google sign-in
  proxy.ts                keeps the sign-in cookie fresh
  components/             React screens (Home, How to Play, Settings, Setup, Pause, Results, Feedback, Shop)
  game/
    config/tuning.ts      ALL gameplay numbers (balance here)
    config/controls.ts    key bindings
    config/shop.ts        point packs (prices) and the cosmetic catalog
    level/building.ts     the building: geometry, stairs, ladder, nav graph, spawns, flag zone
    sim/                  pure simulation: physics, combat, match rules (no browser code)
    ai/                   bot brain (state machine) and waypoint navigation
    render/               Canvas renderer, FK stickman rig, effects
    audio/                procedural Web Audio sound effects (no asset files)
    telemetry/            anonymous match log
    GameController.ts     loop + input + render + audio glue
  lib/                    API clients; server/ holds Supabase, auth, validation and payments/ (core logic, Stripe, NOWPayments)
supabase/migrations/      database schema (tables, row-level security, metrics view)
tests/                    Vitest suites
scripts/                  soak runner
docs/                     controls, deployment, test checklist, playtest kit, known issues
```

**Architecture rule.** Code in `src/game/sim`, `ai`, `level` and `config` must not import React, Next.js, renderer or browser APIs. ESLint enforces this. As a result the whole match simulation runs headless in tests and soak runs, and can later run on an authoritative server for online play. Humans and bots both drive fighters through the same `InputFrame`.

## Tuning guide

Everything lives in `src/game/config/tuning.ts`. The most useful values:

| Value | Effect |
|---|---|
| `match.timerSeconds` (300) | Match length; the defender wins at 0 |
| `match.captureSeconds` (8) | Uncontested time needed to capture |
| `match.decaySeconds` (16) | How fast an empty zone loses progress |
| `match.captureRequiresBoss` (false) | Whether attacker bots can capture alone |
| `fighters.bossHp` / `botHp` (150 / 70) | Toughness |
| `fighters.bossRespawnSeconds` / `botRespawnSeconds` (5 / 8) | Respawn delays |
| `ATTACKS.*` | Startup / active / recovery frames, damage, reach, knockback, hit-stun per attack |
| `combat.block.chip` (0.2) | Damage taken through a block |
| `combat.stagger.threshold` (4) | Hits before a knockdown (prevents stun-locks) |
| `combat.botDamageMultiplier` (0.8) | Bot damage relative to bosses |
| `movement.bossRunSpeed` / `botRunSpeed` | Movement speed |
| `ai.blockChance` (0.25) | How often bots block an incoming attack |
| `ai.reactionMinTicks` / `reactionMaxTicks` | Bot reaction delay (difficulty) |
| `ai.maxAttackersPerTarget` (2) | How many bots may gang up on one target |
| `ai.attackChancePerDecision` (0.6) | Bot aggression |

To change the map, edit `src/game/level/building.ts`. `validateLevel()` (run by `npm test`) checks that every waypoint is reachable and every stair has an opening.

## Debug keys (development builds, or add `?debug=1` to the URL)

F3 overlay (colliders, hit/hurt boxes, nav graph, bot states, seed) · F4 slow motion · F5 single-step while paused · F6 KO all defender bots · F7 set capture to 90% · F8 set timer to 10 s.

## Backend and data

- The browser posts to `/api/match-log` (when "Share anonymous match stats" is on in Settings) and to `/api/feedback`.
- The API routes validate and bound every field, rate-limit by IP, and insert with the Supabase **publishable** key from server-side environment variables.
- Row-level security allows **insert only**. The public API can't read any row. View the data in the Supabase dashboard; `select * from playtest_summary;` gives the brief §11 metrics.
- Playtest logs and feedback are anonymous: `session_id` is a random id per browser tab session.

## Points shop and payments

Signed-in players buy points (4 packs, $1.99–$19.99) by card/wallet through Stripe or with crypto through NOWPayments, then spend them on cosmetic hats, weapon skins and attack trails for their boss. Cosmetics are visual only and never change the simulation. Points are credited **only by signed webhooks**, exactly once, inside database functions. Setup: [docs/PAYMENTS.md](docs/PAYMENTS.md). Spec: [INKDOM_Payments_Plan.md](INKDOM_Payments_Plan.md).

## Deployment

See [docs/DEPLOY.md](docs/DEPLOY.md).

## Status

See [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) and [docs/TEST_CHECKLIST.md](docs/TEST_CHECKLIST.md).

## Game modes (0.13.0-alpha)

Spec: [INKDOM_Game_Modes_Plan.md](INKDOM_Game_Modes_Plan.md). `/play` opens the mode selector (four categories, keyboard navigable), then a briefing/setup screen per mode, then the fighter select (and the bot squad select where there are bots), then a results screen with XP.

| Category | Modes | Objective |
|---|---|---|
| Quick Play | 1v1 Duel, 2v2 Battle, Team Deathmatch, Free-for-All, Showdown, Blade Masters | Deathmatch: KOs score, score limit or leader at time-out. Showdown: rounds with one life, money and weapons |
| Strategic Warfare | Building Siege, Capture the Flag, Territory Conquest, Alliance War, Bridge War | Rooftop flag hold; flag runs; zone control; big-squad war score |
| Practice & Custom | Player vs AI, Training Mode, Custom Battle Room | Difficulty choice; dummies with no timer; every setting open |

| Part | Where |
|---|---|
| Mode data (rules, layouts, battlefields, durations, score limits, AI, matchmaking, rewards) | `src/game/modes/registry.ts` |
| Choices → `MatchConfig`, validation (shared by client and server) | `src/game/modes/build.ts` |
| Arsenal: 9 types with 11 weapons each; round mode rules | `src/game/config/arsenal.ts`, `src/game/config/rounds.ts`, `src/game/sim/rounds.ts` |
| XP rewards (pure; server computes online XP) and local career | `src/game/modes/rewards.ts`, `src/game/career.ts` |
| Objective rules (siege, deathmatch, CTF, territory, training) | `src/game/sim/objectives.ts` |
| Battlefields: Tower, Ink Pit, Foundry Yard, Market District | `src/game/level/building.ts`, `src/game/level/maps.ts` |
| Siege buildings: Office Block, Grand Hotel, Warehouse, Stone Castle, Skyscraper (add one with `makeBuilding`; measure it with `npx tsx scripts/siege-balance.ts 20 1 "" 500 office`) | `src/game/level/buildings.ts`, furniture in `src/game/render/decorArt.ts` |
| Fighter types: 10 types with stats and a passive (`npx tsx scripts/fighter-balance.ts` measures them) | `src/game/config/characters.ts`, headgear in `src/game/render/characterLook.ts` |
| Fighting methods (judo, karate…) | `src/game/config/styles.ts`, moves with `requires.style` in `src/game/combat/moves.ts` |
| Room objects as weapons (`TUNING.objects`) | `src/game/sim/objects.ts` |
| Helicopter and truck (`TUNING.rides`) | `src/game/sim/rides.ts`, drawn in `src/game/render/ridesArt.ts` |
| Building damage and repair (`TUNING.damage`) | `src/game/sim/damage.ts` |
| Building fight: doors, locks, garrison (`npx tsx scripts/siege-balance.ts` measures it) | `src/game/sim/siege.ts`, gates in `src/game/level/building.ts` |
| Bot types: 14 types, squad points, bots called in mid-match | `src/game/config/botTypes.ts`, `src/components/modes/SquadPicker.tsx` |
| UI | `src/components/modes/` (select, setup, fighter and squad select, results), `src/components/online/OnlineScreen.tsx` |
| Online protocol v2 (mode rooms, N seats, host settings, per-mode queues with CPU fill) | `src/game/net/protocol.ts`, `server/` · [docs/ONLINE.md](docs/ONLINE.md) |

**Story Mode** (local, one player): `src/game/story/` holds the ten story cards (`catalog.ts`) and one script per story (chapters, weapons, fights, lines, boss). Stories 2–10 are built by `road.ts`, which turns a list of road pieces into the level, the story and the way through; story 1 has its own level, `src/game/level/lastslice.ts`. `sim/story.ts` plays it, `ai/storyBrain.ts` moves the enemies, `render/storyArt.ts` paints it. Add a story: a script like `monday.ts`, the map id in `sim/types.ts`, `level/maps.ts` and the mode's `maps`, and its card. `tests/story.test.ts` and `tests/storyRoads.test.ts` play every story from start to end.

Add a mode: one entry in `registry.ts` (reuse an objective), or a new objective in `sim/objectives.ts` + AI goal in `ai/brain.ts` + drawing in `render/renderer.ts`. Add a battlefield: a `LevelDef` in `level/maps.ts` that passes `validateLevel` (tests check every map). `npm run soak -- 20 1 all` soaks every mode.

## v2: accounts, online 1v1, real-motion combat (0.11.0-alpha)

Spec: [INKDOM_v2_Plan.md](INKDOM_v2_Plan.md).

| Feature | Where |
|---|---|
| Sign up / sign in / password reset (username + email + password, Google, magic link) | `/account`, `src/components/account/`, migration `20261126000000_accounts_online.sql` |
| Online 1v1 (quick match, private rooms, reconnect, AI takeover) | `/online`, `server/` (Node WebSocket game server), `src/game/net/` · [docs/ONLINE.md](docs/ONLINE.md) |
| Combo combat: 27 moves, chains, directional/air/chord moves, counter-hits, damage scaling, juggle limit, stamina, energy, crouch, dodge, unarmed (Fists) | `src/game/combat/` (data-driven) · [docs/CONTROLS.md](docs/CONTROLS.md) |
| Hand-authored stick-fighter strikes; CMU motion capture for the guard stance (its strikes are kept as a fallback) | `tools/mocap/`, `src/game/anim/` · [docs/MOCAP.md](docs/MOCAP.md) |
| All hub screens of the GDD (hub, world map, cities, buildings, team, boss editor, bot hangar, commander, leaderboard, events, inbox, profile, settings with key remapping, help) | `src/app/(hub)/`, `src/components/hub/`, `src/features/registry.ts`, `src/services/` · [docs/WORLD.md](docs/WORLD.md) |

### New scripts
| Command | What it does |
|---|---|
| `npm run lan` | Home-network game: builds, then serves site and game server to everyone on the network (or double-click `play-lan.bat`) |
| `npm run dev:all` | Web app (:3000) + game server (:3001, guests allowed) |
| `npm run server` / `npm run dev:server` | Game server (reads `.env.local`) |
| `npm run mocap` | Rebuild motion clips from CMU data |
| `npx tsx scripts/online-smoke.ts ws://host:3001/ws [mode]` | Online smoke and load test: `[mode] [players per team] [rooms] [seconds]` |

### Extending (all modular)
- **New move:** one entry in `src/game/combat/moves.ts` (plus an optional chain edge and clip). Move list, How to Play and AI pick it up.
- **New motion:** add a clip in `tools/mocap/build.ts` (mocap) or `src/game/anim/authored.ts`.
- **New screen:** add an entry to `src/features/registry.ts` plus a page in `src/app/(hub)/`.
- **New hub data:** a SQL function in a migration, a handler in `src/lib/server/meta/handlers.ts`, a route under `src/app/api/meta/`, one line in `src/services/index.ts`.
- **New protocol message:** `src/game/net/protocol.ts` + `server/gameServer.ts`.
- **New control scheme (gamepad, touch):** `src/game/config/controls.ts`. The simulation only sees `InputFrame`s.
