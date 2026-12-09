# INKDOM: Game Modes Plan (v0.13)

Branch: `feature/game-modes` (from `dev` @ 87ef13a)
Status: implementation spec. Every brief requirement maps to tasks (§9) and tests (§10). Traceability is in §11.

---

## 1. Brief (verbatim requirements)

| ID | Requirement |
|---|---|
| B1 | Quick Play: 1v1 Duel, 2v2 Battle, Team Deathmatch, Free-for-All |
| B2 | Strategic Warfare: Building Siege (attackers vs defenders), Capture the Flag, Territory Conquest (city map), Alliance War (team vs team) |
| B3 | Practice & Custom: Player vs AI, Training Mode, Custom Battle Room |
| B4 | Each mode has its own rules and victory conditions |
| B5 | Each mode has its own player and AI bot configuration |
| B6 | Each mode has its own battlefield selection |
| B7 | Each mode has matchmaking or a private room system |
| B8 | Each mode has its own reward configuration |
| B9 | Each mode has its own battle duration settings |
| B10 | A dark, cinematic mode-selection interface in INKDOM's visual identity |
| B11 | Reuse the existing combat engine, characters, weapons, skills and animations. No duplicated game logic. |
| B12 | Analyse first. Keep everything that works today. Modular, scalable architecture for future modes. |
| B13 | No placeholder buttons and no fake functionality. Build working modes step by step. |
| B14 | (User) "complete the online game": online play must support the new modes |

## 2. Findings from the code analysis (what constrains the design)

| # | Finding | Location | Consequence |
|---|---|---|---|
| F1 | `Team` is `'ATTACKER' \| 'DEFENDER'`. The engine has exactly 2 teams and 8 fighters. Bosses sit at fixed ids 0 and 4. | `sim/types.ts`, `sim/match.ts` (`bossOf`, `FIGHTER_COUNT`) | Team count, fighter count and boss lookup must become data-driven. |
| F2 | `MatchConfig` = `{p1Team, weapons[2], controllers[2]}`. There are exactly two player inputs. | `types.ts`, `stepMatch` | Use N player slots. The old shape stays accepted (legacy normaliser) so existing callers and tests keep working. |
| F3 | Squads are keyed by team, so a team cannot have 2 bosses. | `MatchState.squads`, `brain.ts` | Squads are keyed by owning player. Every bot has an `owner` boss. |
| F4 | Siege rules (flag zone, timeout = defender wins, CPU defender orders) are hard-wired into `stepMatch` and `brain.commandGoal`. | `match.ts`, `brain.ts` | Move them into an objective module (`sim/objectives.ts`). Add DEATHMATCH, CTF, TERRITORY and TRAINING beside SIEGE. |
| F5 | `BUILDING` is referenced directly inside the sim (`setCommand`, `cpuDefenderOrders`). The renderer and controllers also construct with `BUILDING`. | `match.ts`, controllers | Add a level registry (`level/maps.ts`). `config.map` picks the level, and every sim path uses the `level` argument. |
| F6 | Nav assumes each floor is one contiguous x-range at `y = 4 × floor`, floors 0..4, 45° stairs 4 m high. The ladder "near descent" check assumes a ladder near x = −1. | `nav.ts`, `physics.ts` | New maps follow the same conventions: contiguous floors, stairs only, no ladders. |
| F7 | The level validator requires an `opening` above every stair, even when no slab is there. | `validate.ts` | Relax it: an opening is needed only when a solid blocks the stair's top span. |
| F8 | The renderer draws building-specific decor (housing, floor labels at x = 24.7, roof flag pole at y = 16..19.4) and only two team colours. | `renderer.ts` | Make the world drawing level-driven. Add 4 team colours and objective drawing (CTF flags, zones), plus a generic HUD for non-siege modes. |
| F9 | The online protocol v1 has 2 seats. Quick match is one FIFO. `start.you` is `0 \| 1`. | `protocol.ts`, `Room.ts`, `RoomManager.ts` | Protocol v2: a mode per room, N seats, per-mode queues, CPU fill, host settings, host start. |
| F10 | The match-log API and the `online_matches` table only accept siege values (`winner in ATTACKER/DEFENDER`, `reason in CAPTURE/TIMEOUT`). | `api/match-log`, migration `20261126000000` | Anonymous match logs upload for siege only (unchanged contract). New migration adds `mode` + `details` and relaxes the checks. |
| F11 | Point balances are credited only by signed payment webhooks (real money). | `lib/server/payments` | Mode rewards are **XP / career progression**, not wallet points, so the payments economy is untouched. See §7. |
| F12 | The test suite (243 tests) and typecheck are green at the branch base. | `npm test`, `npm run typecheck` | Every change must keep them green. Old tests are adapted only where a data shape changed (squads per player). |

## 3. Architecture

```
src/game/
  sim/types.ts          Team (4), PlayerSlot, MatchRules, MatchConfig (N players), objective state
  sim/teams.ts          team colours/names/shapes helpers (pure)
  sim/objectives.ts     SIEGE | DEATHMATCH | CTF | TERRITORY | TRAINING: init, tick, scoring, timeout
  sim/match.ts          createMatch(N slots), stepMatch(N inputs) delegating rules to objectives
  ai/brain.ts           objective-aware goals (objectiveGoal), owner squads, AI difficulty
  level/maps.ts         MAPS registry: tower (BUILDING), arena, foundry, city + getLevel()
  modes/types.ts        ModeDef, ModeChoices, RewardConfig
  modes/registry.ts     the 11 mode definitions (data only)
  modes/build.ts        buildConfig(mode, choices) → MatchConfig, validateChoices, defaults
  modes/rewards.ts      computeRewards(results, mode, player)
  career.ts             browser career store (XP, level, per-mode record), localStorage
components/modes/       ModeSelect (cinematic UI), ModeSetup (per-mode config), shared parts
server/                 Room (N seats, mode, settings), RoomManager (per-mode queues, CPU fill)
```

Rules:
- `sim`, `ai`, `level`, `config` and **`modes`** stay pure (no React or browser APIs). ESLint enforces this for `modes` as well.
- A new mode = one `ModeDef` entry. A new objective = one module in `objectives.ts`, plus AI goals in `objectiveGoal`. A new map = one `LevelDef` in `maps.ts` (validated by tests).
- Humans and AI still drive fighters only through `InputFrame`. The combat, moves, animation and rig code is unchanged (B11).

## 4. Data contracts

### 4.1 Teams
`Team = 'ATTACKER' | 'DEFENDER' | 'EMERALD' | 'AMBER'`

| Team | Siege name | Generic name | Colour (std / high contrast) | Marker |
|---|---|---|---|---|
| ATTACKER | ATTACKERS | RED | #E4572E / #FFB000 | ▲ |
| DEFENDER | DEFENDERS | BLUE | #2E86DE / #00B3FF | ■ |
| EMERALD | n/a | GREEN | #22C55E / #7CFF6B | ● |
| AMBER | n/a | GOLD | #EAB308 / #FF6BD6 | ◆ |

In Free-for-All each team has exactly one boss, so the HUD shows player names instead of team names.

### 4.2 Match configuration (sim)
```ts
type ObjectiveKind = 'SIEGE' | 'DEATHMATCH' | 'CTF' | 'TERRITORY' | 'TRAINING';
type AiLevel = 'EASY' | 'NORMAL' | 'HARD';
type DummyBehavior = 'IDLE' | 'BLOCK' | 'FIGHT';
interface PlayerSlot { team: Team; weapon: WeaponId; controller: 'HUMAN' | 'CPU'; bots: number /*0..3*/ }
interface MatchRules {
  objective: ObjectiveKind;
  timerSeconds: number;   // 0 = unlimited (training)
  scoreLimit: number;     // 0 = none
  bossKoPoints: number;   // deathmatch scoring
  botKoPoints: number;
  ai: AiLevel;            // skill of AI fighters on teams with no human
  dummy: DummyBehavior;   // training only
}
interface MatchConfig { mode: string; map: MapId; players: PlayerSlot[]; rules: MatchRules }
```
- The legacy `{p1Team, weapons, controllers}` is still accepted by `createMatch`. It is normalised to the siege config: P1 = slot 0, P2 = slot 1, 3 bots each, map `tower`, siege rules from `TUNING.match`.
- Fighter order (= fighter id): teams in `TEAMS` order, then slots in index order, each boss followed by its bots. For legacy siege this gives the previous ids (attacker boss 0, defender boss 4).
- `Fighter` adds `owner` (player slot index; bosses own themselves), `spawnSlot` (index into the team's spawn list) and `stats.damage`.
- `MatchState` adds `score: Record<Team, number>`, `ctf: CtfFlag[]`, `zones: ZoneState[]`, `squads: SquadState[]` (per player slot), `winner: Team | null` (null when ENDED = draw), and `endReason: 'CAPTURE' | 'TIMEOUT' | 'SCORE' | null`.

### 4.3 Objective rules (exact numbers)

| Objective | Scoring | Ends when | Timeout winner |
|---|---|---|---|
| SIEGE | Unchanged: 8 s uncontested capture of the roof zone, 16 s decay, `score` = team KOs (display only) | capture = 100 % → ATTACKER (`CAPTURE`) | DEFENDER (`TIMEOUT`) |
| DEATHMATCH | Killer's team gets `bossKoPoints` for a boss KO and `botKoPoints` for a bot KO. Falls out of the world score nothing. | a team reaches `scoreLimit` (`SCORE`) | highest score. A tie is a draw. |
| CTF | +1 per capture. Pick up the enemy flag by touching it (any alive fighter, radius 0.9 m). Capture = carrier touches **own** base while own flag is at home. A KO'd carrier drops the flag. Touching your own dropped flag returns it. A dropped flag auto-returns after 20 s. | `scoreLimit` captures (`SCORE`) | highest score. A tie is a draw. |
| TERRITORY | 3 zones. One team alone in a zone moves capture progress at 1/5 s (5 s to take a neutral zone; an owned zone takes 5 s to neutralise, then 5 s to take). 2+ teams present = contested (frozen). Each owned zone scores +1 per second. | `scoreLimit` points (`SCORE`) | highest score. A tie is a draw. |
| TRAINING | `score` = player team KOs | never (the player ends the session) | n/a |

AI difficulty multipliers (they apply only to AI fighters on teams with **no human** slot):

| Level | Reaction ticks | Block chance | Attack chance | Dodge chance |
|---|---|---|---|---|
| EASY | 16–24 | ×0.5 | ×0.6 | ×0.5 |
| NORMAL | 9–15 (current) | ×1 | ×1 | ×1 |
| HARD | 6–10 | ×1.6 | ×1.3 | ×1.5 |

Training dummies (enemy team, i.e. not slot 0's team): IDLE = no input, BLOCK = hold block while facing the nearest enemy, FIGHT = normal AI at EASY.

### 4.4 Maps

| Map id | Name | Size (camera) | Floors | Team spawns | Objective data |
|---|---|---|---|---|---|
| `tower` | The Tower (existing building) | 38 × 21 | F1–F4 + roof, ladder, 4 stairs | ATK street, DEF F4, GREEN F2, GOLD F3 | siege flag zone |
| `arena` | Ink Pit | 30 × 11 | ground −14..14, platform F2 −6..6, 2 stairs | ATK left, DEF right, GREEN/GOLD platform | n/a |
| `foundry` | Foundry Yard | 46 × 13 | ground −22..22, catwalk F2 −14..14, 2 stairs | ATK/DEF at bases, GREEN/GOLD catwalk | CTF bases ATK x = −20, DEF x = 20 (ground) |
| `city` | Market District | 54 × 15 | ground −26..26, F2 −16..16, F3 −5..5, 4 stairs | ATK west, DEF east, GREEN/GOLD F2 | 3 zones: West F2 (−14..−10), Center F3 (−2..2), East F2 (10..14); CTF bases at x = ±24 |

Map compatibility: SIEGE → `tower`. CTF → `foundry`, `city`. TERRITORY → `city`. DEATHMATCH/TRAINING → all four.
Every map must pass `validateLevel` (reachability from every team spawn, stair/opening rules, spawns on floors).

## 5. Mode catalogue (registry data)

| Mode id | Title | Cat. | Objective | Teams × slots | Bots/slot | Maps (default first) | Duration options (default) | Score limit options (default) | KO points boss/bot | Local humans | Online |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `duel` | 1v1 Duel | Quick | DEATHMATCH | 2 × 1 | 0 | arena, tower, foundry | 2/3/5 min (3) | 3/5/10 KOs (5) | 1/0 | 1–2 | quick + private, 2 seats |
| `duo` | 2v2 Battle | Quick | DEATHMATCH | 2 × 2 | 0 | arena, foundry, city | 3/4/6 min (4) | 5/10/15 (10) | 1/0 | 1–2 | quick + private, 4 seats |
| `tdm` | Team Deathmatch | Quick | DEATHMATCH | 2 × 3 | 1 | foundry, city, tower | 4/5/8 min (5) | 20/30/50 (30) | 2/1 | 1–2 | quick + private, 6 seats |
| `ffa` | Free-for-All | Quick | DEATHMATCH | 4 × 1 | 0 | arena, foundry, city | 3/5/8 min (5) | 5/8/12 (8) | 1/0 | 1–2 | quick + private, 4 seats |
| `siege` | Building Siege | Strategic | SIEGE | 2 × 1 | 3 | tower | 3/5/7 min (5) | n/a | n/a | 1–2 | quick + private, 2 seats |
| `ctf` | Capture the Flag | Strategic | CTF | 2 × 2 | 2 | foundry, city | 4/6/10 min (6) | 1/3/5 captures (3) | n/a | 1–2 | quick + private, 4 seats |
| `territory` | Territory Conquest | Strategic | TERRITORY | 2 × 2 | 2 | city | 5/7/10 min (7) | 100/150/250 pts (150) | n/a | 1–2 | quick + private, 4 seats |
| `alliance` | Alliance War | Strategic | DEATHMATCH (war score) | 2 × 2 | 3 | city, foundry | 6/8/12 min (8) | 40/60/100 (60) | 3/1 | 1–2 | quick + private, 4 seats |
| `vs-ai` | Player vs AI | Practice | DEATHMATCH or SIEGE (choice) | 2 × 1 | 0–3 (3) | all compatible | 3/5/8 min (5) | 5/10/20 (10) | 3/1 | exactly 1 | local only |
| `training` | Training Mode | Practice | TRAINING | 2 × 1 | dummies 0–3 (2) | arena, all | unlimited | none | n/a | exactly 1 | local only |
| `custom` | Custom Battle Room | Practice | any (choice) | 2 or 4 (FFA) × 1–3 | 0–3 | per objective | 2–12 min or unlimited (0 only for deathmatch) | per objective | 1–3 / 0–2 | 0–2 (CPU fill) | private room only, seats = slots |

Matchmaking (B7):
- **Quick match** (per-mode queue on the game server): a room opens as soon as the queue holds `seats` players. When ≥ 2 players have waited 30 s (`QUEUE_FILL_MS`), the room opens with those humans and CPU bosses fill the empty seats. Seats are shuffled, so teams are random.
- **Private room**: the host picks the mode and settings (map, duration, score limit, AI level, custom layout). Players share a code or invite link and choose their seat (seat = team slot). Each player picks a weapon and readies up. The host can start once every seated human is ready and ≥ 2 humans are seated. Empty seats become CPU.
- **Reconnect**: unchanged (the AI holds the seat). A rematch re-runs the same mode. Only siege swaps sides.
- **Local**: one human uses the one-keyboard `solo` scheme. Two humans use `localP1`/`localP2`. CPU fills every other slot.

## 6. Mode-selection UI (B10)

Route `/play` (full screen, existing GameApp) now opens on **Mode Select** instead of the old setup screen:
- Cinematic header: animated ink-wash backdrop (CSS radial gradients and slow drift), INKDOM wordmark, career strip (level, XP bar, matches, wins), ESC = back to the hub.
- Three category bands (QUICK PLAY / STRATEGIC WARFARE / PRACTICE & CUSTOM). Each mode is a card with its glyph, title, tagline, chips (players, duration, objective) and an "ONLINE" badge where supported.
- Keyboard: arrows move between cards, Enter opens the card, Esc goes back. Focus rings use `--accent`.
- **Mode Briefing / Setup** panel: rules and victory text, battlefield picker with a live mini-map (`MapPreview` generalised for any level), duration and score-limit segmented controls, AI difficulty, a slot table (team, controller Human/CPU, weapon, bots), a rewards table and the START button. Custom Battle Room exposes the objective, team count, slots per team and bots per slot.
- "Play online" on an online-capable mode links to `/online?mode=<id>`. The online screen also has a mode picker for quick match and private rooms.
- The hub hero and feature registry point to the new selector. The old two-player setup screen is replaced: siege uses the same generic setup (side choice included), so no dead screens remain.

## 7. Rewards (B8)

`RewardConfig = { win, loss, draw, perKo, perScore, perMinute, maxPerMatch }` (XP).

| Mode | win | loss | draw | perKo | perScore | perMinute | cap |
|---|---|---|---|---|---|---|---|
| duel | 120 | 40 | 70 | 10 | 0 | 5 | 300 |
| duo | 140 | 50 | 80 | 8 | 0 | 5 | 320 |
| tdm | 160 | 60 | 90 | 5 | 0 | 6 | 380 |
| ffa | 150 (1st) | 40 | n/a | 10 | 0 | 5 | 340 |
| siege | 200 | 70 | n/a | 6 | 0 | 8 | 420 |
| ctf | 200 | 70 | 110 | 5 | 40 | 6 | 450 |
| territory | 200 | 70 | 110 | 5 | 0.5 | 6 | 450 |
| alliance | 220 | 80 | 120 | 4 | 0 | 6 | 480 |
| vs-ai | 80 | 25 | 40 | 5 | 0 | 3 | 200 (×0.5 EASY, ×1 NORMAL, ×1.5 HARD) |
| training | 0 | 0 | 0 | 2 | 0 | 4 | 60 |
| custom | 0 | 0 | 0 | 0 | 0 | 0 | 0 (unranked) |

- Online matches get +25 % XP. In FFA, 2nd place gets the draw value.
- `computeRewards` is pure and tested. The client applies the result to the career store (`inkdom.career.v1` in localStorage): XP, level (`level = floor(sqrt(xp / 100)) + 1`), matches, wins, and a per-mode record. The results screen shows the itemised breakdown and any level-up.
- Online: the server computes the rewards per seat and sends them in `end`, so a client cannot change them. Persisting server-side XP to a profile table is **not** part of this plan; it needs a schema decision. Wallet points are never granted by modes.

## 8. Online protocol v2 (B7, B14)

`PROTOCOL_VERSION = 2`. Client → server changes:
- `room.create { mode, settings? }`
- `queue.join { mode }`
- `room.update { weapon?, ready?, seat? }` (`seat` = move to an empty seat; `side` stays accepted for 2-seat siege and duel)
- `room.settings { map?, timerSeconds?, scoreLimit?, ai?, objective?, teams?, slotsPerTeam?, botsPerSlot? }` (host only, lobby only)
- `room.start` (host only)

Server → client:
- `RoomView { code, phase, hostId, quick, mode, settings, seats: (SeatView | null)[], seatTeams: Team[] }`
- `start { seed, config, you: number, names: string[], timeLeftTicks }`
- `end { results, rewards: (Reward | null)[] }`
- `queue { waiting, mode, needed }`

Validation: every field is checked against the registry (mode exists, online-capable, map compatible, option values allowed). Bad input → `bad_message`. Rate limits are unchanged.

Snapshot (`EncodedState`): `m = [tick, phase, phaseTick, playTicks, timeLeft, capProgress, capState, capPeak, winnerTeamIdx (-1 = none/draw), reasonIdx, cpuBits]` and a new `o: { sc: number[4] /*team scores*/, sq: number[] /*squad cmd per slot*/, fl?: number[][] /*CTF flags*/, zn?: number[][] /*zones*/ }`.

## 9. Tasks

| ID | Task | Files | Acceptance criteria | Est. |
|---|---|---|---|---|
| M01 | Generalise types (teams, slots, rules, objective state) + legacy normaliser | sim/types.ts, sim/match.ts | Existing 243 tests pass with legacy configs | 2 h |
| M02 | Objective module: SIEGE extracted unchanged, plus DEATHMATCH, CTF, TERRITORY, TRAINING | sim/objectives.ts | §4.3 numbers; tests T-O* | 4 h |
| M03 | N-slot createMatch/stepMatch, per-owner squads, spawn slots | sim/match.ts | Fighter ids/order per §4.2; T-M* | 3 h |
| M04 | AI: owner squads, objectiveGoal, difficulty, training dummies | ai/brain.ts | T-A*; soak per mode has no invariant failures | 3 h |
| M05 | Maps: arena, foundry, city + registry + validator relaxation | level/maps.ts, validate.ts | validateLevel = [] for all maps; T-L* | 3 h |
| M06 | Mode registry + buildConfig + validateChoices + rewards | modes/* | 11 modes; T-R* | 3 h |
| M07 | Renderer: level-driven world, 4 team colours, CTF/zones drawing, generic HUD | render/renderer.ts | render smoke test for every mode/map (T-V*) | 4 h |
| M08 | Presenter: new events, team labels, draws | presentation/MatchPresenter.ts | banner text for every end reason | 1 h |
| M09 | Local controller: N slots, solo/local schemes, map per config | GameController.ts | Human slots get bindings; CPU slots none | 1 h |
| M10 | Mode Select + Mode Setup UI + generic results with rewards + career | components/modes/*, GameApp.tsx, screens.tsx, globals.css | All 11 modes start from the UI and finish with results | 6 h |
| M11 | Protocol v2, codec v2 | net/protocol.ts, net/codec.ts | Round-trip tests for every objective (T-N*) | 2 h |
| M12 | Server: rooms with modes/seats/settings, per-mode queues, CPU fill, host start, rewards in `end` | server/* | T-S* (integration over real sockets) | 4 h |
| M13 | Online UI: mode picker, N seats, settings, results with rewards | components/online/OnlineScreen.tsx | Can create, join, start and finish a duo match with 2 browser tabs | 3 h |
| M14 | Migration: `online_matches.mode`, `details jsonb`, relaxed checks; persistence writes them | supabase/migrations, server/persistence.ts | Migration file reviewed; **not applied** to the live project without approval | 1 h |
| M15 | Soak per mode, docs (README, ONLINE.md, CONTROLS.md), lint rule for `modes/` | scripts/soakCore.ts, docs | `npm test`, `typecheck`, `lint` green | 2 h |

## 10. Test cases

| ID | Test |
|---|---|
| T-M1 | Legacy siege config produces 8 fighters with the previous ids/teams; `bossOf` still works |
| T-M2 | `duo` config → 4 bosses, 0 bots; two per team; ids grouped by team |
| T-M3 | `alliance` → 16 fighters; every bot's `owner` is a boss on the same team |
| T-O1 | DEATHMATCH: a boss KO adds `bossKoPoints` to the killer team; reaching the limit ends with `SCORE` |
| T-O2 | DEATHMATCH timeout with equal scores → `winner === null` (draw) |
| T-O3 | CTF: pickup → carry to own base with own flag home → +1, flags reset; dropping on KO; return by touch; auto-return after 20 s |
| T-O4 | CTF: no capture while own flag is away |
| T-O5 | TERRITORY: neutral zone taken in 5 s by a lone team; contested freezes; +1/s per owned zone; limit ends the match |
| T-O6 | TRAINING: no timeout after 10 min of ticks; dummies IDLE produce no input |
| T-O7 | SIEGE behaviour unchanged (existing capture tests pass untouched) |
| T-A1 | CPU-only soak for every mode finishes with no invariant failure, all fighters stay in bounds |
| T-A2 | DEATHMATCH CPU bots reach and engage enemies on every map (KOs > 0 within 90 s) |
| T-A3 | HARD AI reaction window < EASY reaction window |
| T-L1 | Every map passes `validateLevel`; every team spawn is on a floor and reachable |
| T-R1 | Registry has 11 modes in 3 categories; every default choice passes `validateChoices`; every map listed is compatible |
| T-R2 | `buildConfig` per mode → slot/bot counts per §5 |
| T-R3 | `computeRewards`: win/loss/draw/KO/score values, cap, online bonus, vs-AI difficulty factor, custom = 0 |
| T-N1 | Codec round-trip keeps score, CTF flags, zones, winner/draw, CPU bits for N players |
| T-S1 | Server: two sockets quick-queue `duel` → room with mode duel; both ready → start; inputs move a boss |
| T-S2 | Server: private `duo` room, 2 humans, host start → 2 CPU seats; `end` includes rewards |
| T-S3 | Server: queue fill after timeout opens a room with CPU seats |
| T-S4 | Server rejects invalid mode/settings and non-host settings |
| T-V1 | Renderer smoke: a frame renders for every mode × default map without throwing (mock canvas) |

## 11. Traceability

| Req | Tasks | Tests |
|---|---|---|
| B1 | M02, M03, M06, M10 | T-M2, T-O1, T-O2, T-R1, T-R2 |
| B2 | M02, M05, M06 | T-O3, T-O4, T-O5, T-O7, T-M3 |
| B3 | M04, M06, M10 | T-O6, T-R2 |
| B4 | M02 | T-O* |
| B5 | M03, M04, M06 | T-M*, T-A* |
| B6 | M05, M06, M10 | T-L1, T-R1 |
| B7 | M11, M12, M13 | T-S* |
| B8 | M06, M10, M12 | T-R3, T-S2 |
| B9 | M06 | T-R1, T-R2 |
| B10 | M10 | manual checklist §12 |
| B11 | all: combat, moves, rig, anim untouched | existing combat/combo/rig tests |
| B12 | M01, M15 | full suite green, lint |
| B13 | every button in M10/M13 is wired; no "coming soon" in the new UI | manual checklist §12 |
| B14 | M11–M14 | T-S*, T-N1 |

## 12. Manual checklist
1. `/play` opens Mode Select; every card opens its setup; Esc returns.
2. Start each of the 11 modes locally vs CPU; the HUD shows the right objective widget; the match ends with the right banner; the results show rewards; career XP rises (except custom).
3. Two humans on one keyboard in `duo` (same team and opposite teams).
4. `npm run dev:all`, two browsers: quick-match `duel`; private `ctf` room with settings changed by the host; reconnect mid-match; rematch.
5. Siege plays exactly as before (capture, timer, squad orders, debug keys).

## 13. Out of scope / decisions for the owner
- Server-side XP persistence and ranked ratings need a profile schema decision (§7).
- Applying the M14 migration to the live Supabase project needs explicit approval.
- Gamepad/touch controls are unchanged.
