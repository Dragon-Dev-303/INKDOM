# Online play: the Node game server

Two players on different computers play through `server/`, a Node.js WebSocket server that runs the **same simulation** as the browser (`src/game/sim`). The server is authoritative: browsers send only key presses, and the server computes movement, hits, capture and results. Spec: [INKDOM_v2_Plan.md §4](../INKDOM_v2_Plan.md).

```
Browser A ─┐   wss://<game-server>/ws   (protocol v1, JSON)
Browser B ─┴→ gameServer.ts → RoomManager → Room (lobby) → MatchRunner (60 Hz sim, 30 Hz snapshots)
                  └ auth.ts (Supabase token) · persistence.ts (online_matches)
```

## Run locally

```bash
npm run dev:all          # Next.js on :3000 + game server on :3001 (guests allowed)
# or separately:
npm run dev              # web app
ALLOW_GUESTS=true npm run dev:server
```
Then open two browser windows at http://localhost:3000/online. Each window can use **Try as guest** or a real account. Create a room in one and join with the code in the other.

If port 3001 is busy, set `PORT=3002` for the server and `NEXT_PUBLIC_GAME_SERVER_URL=ws://localhost:3002/ws` for the app.

Health: `http://localhost:3001/healthz`. Online smoke test: `node scripts/online-smoke.mjs ws://localhost:3001/ws` (needs guests allowed).

## Deploy

Vercel cannot host WebSockets, so the game server runs separately (about $5–7 per month).

**Render (blueprint included: `render.yaml`)**
1. Render → New → Blueprint → pick the repository. It builds `server/Dockerfile`.
2. Set the env vars:
   - `ALLOWED_ORIGINS=https://<your-vercel-domain>`
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
3. Copy the service URL, e.g. `https://inkdom-game.onrender.com`.
4. In Vercel set `NEXT_PUBLIC_GAME_SERVER_URL=wss://inkdom-game.onrender.com/ws` and redeploy.

**Fly.io / Railway:** same Dockerfile (`docker build -f server/Dockerfile .`), expose port 3001, health check `/healthz`.

Choose a region near your players. The latency badge in a match shows round-trip time; under ~120 ms feels good.

## Server environment

| Variable | Meaning |
|---|---|
| `PORT` | Listen port (default 3001) |
| `ALLOWED_ORIGINS` | Comma list of web origins allowed to connect (empty = any; set it in production) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Verify players' sign-in tokens, read usernames, save `online_matches` |
| `ALLOW_GUESTS` | `true` lets players join without an account. **Development only** |

## How it behaves

- **Modes (protocol v2):** every room plays one game mode from `src/game/modes/registry.ts`: 1v1 Duel, 2v2 Battle, Team Deathmatch, Free-for-All, Building Siege, Capture the Flag, Territory Conquest, Alliance War (quick match + private), and Custom Battle Room (private only). Player vs AI and Training are local only. `/online?mode=ctf` preselects a mode.
- **Rooms:** 6-character codes plus an invite link (`/online?room=CODE`). Seats = the mode's player slots (2 to 6), grouped by team. Each player takes a seat, picks a weapon and presses Ready. The host (★) changes the settings (battlefield, duration, score limit, AI difficulty; objective, teams, squad size and bots in Custom) and can start once at least 2 players are seated and all are ready; empty seats are played by the CPU. A full room starts by itself when everyone is ready. Every setting is checked against the registry on the server (`bad_settings`, `not_host`, `not_ready` errors). A rematch keeps the seats; only siege swaps sides.
- **Quick match:** one FIFO queue per mode. A room opens as soon as the queue holds enough players for every seat. After 30 s (`QUEUE_FILL_MS`) with 2 or more players waiting, the room opens with those players and CPU bosses in the empty seats. Seats are shuffled, so teams are random.
- **Rewards:** the server computes XP per seat with `computeRewards` (+25 % online bonus) and sends it in `end`; the client adds it to the local career. Nothing is written to wallets.
- **History:** `online_matches` gets one row per match: `mode`, and `details` (every seat, score, XP) after migration `20261209000000_game_modes.sql`. Without that migration only classic siege matches are stored.
- **Disconnects:** the boss is played by the AI at once. Reopening the page re-joins the same seat and returns control.
- **Anti-cheat:** inputs only, validated messages (4 KB max, 120 msgs/s), results computed on the server.
- **Bandwidth:** about 740 bytes per snapshot at 30 Hz (about 22 KB/s per player down) and 60 small input messages per second up.

## Extending

| To add… | Change |
|---|---|
| A message | `src/game/net/protocol.ts` (type + `parseClientMsg`), then handle it in `server/gameServer.ts` |
| Snapshot fields | `FIGHTER_FIELDS` / `encodeState` / `applySnapshot` in `src/game/net/codec.ts`, and bump `PROTOCOL_VERSION` |
| A new online mode | Add it to `src/game/modes/registry.ts` with `online: { quick, private }`; the server, lobby and rewards pick it up. Add its id to the `online_matches.mode` check in a migration |
| Client prediction | `OnlineGameController.frame()`: run `stepMatch` locally for your boss and reconcile on snapshots |
| Ranked matchmaking | Replace the per-mode FIFO in `RoomManager.enqueue` / `openQuick` |
