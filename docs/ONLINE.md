# Online play: the Node game server

Up to 8 players on different computers play through `server/`, a Node.js WebSocket server that runs the **same simulation** as the browser (`src/game/sim`). The server is authoritative: browsers send only key presses, and the server computes movement, hits, capture and results. Spec: [INKDOM_v2_Plan.md §4](../INKDOM_v2_Plan.md).

```
Browser A ─┐   wss://<game-server>/ws   (protocol v16: JSON lobby, binary match)
Browser B ─┴→ gameServer.ts → RoomManager → Room (lobby) → MatchRunner (60 Hz sim, 30 or 60 Hz snapshots)
                  └ auth.ts (Supabase token) · persistence.ts (online_matches)
```

## Home-network (LAN) game

```bash
npm run lan              # or double-click play-lan.bat
```
Builds the game when needed, starts the site on port 3000 and the game server on port 3001, and prints the address everybody on the network opens, e.g. `http://192.168.1.20:3000/online`. Players type a name; no account or internet is needed. Allow Node.js on **private networks** if Windows Firewall asks. The internet site (https) cannot reach a home-network server, so everyone opens the printed address.

## Run locally (development)

```bash
npm run dev:all          # Next.js on :3000 + game server on :3001 (guests allowed)
# or separately:
npm run dev              # web app
ALLOW_GUESTS=true npm run dev:server
```
Then open two browser windows at http://localhost:3000/online. Each window can type a name or use a real account. Create a room in one and join with the code in the other.

If port 3001 is busy, set `PORT=3002` for the server and `NEXT_PUBLIC_GAME_SERVER_URL=ws://localhost:3002/ws` for the app.

Health: `http://localhost:3001/healthz`. Online smoke test: `npx tsx scripts/online-smoke.ts ws://localhost:3001/ws siege 4 10 10` (needs guests allowed) fills 10 rooms of 4 v 4 for 10 seconds and prints update rate, gaps, ping and traffic.

## Deploy

Vercel cannot host WebSockets, so the game server runs separately. `render.yaml` uses the free plan, which sleeps after 15 quiet minutes (the next player waits about a minute); change `plan` to `starter` (about $7 a month) before you advertise online matches.

**Render (blueprint included: `render.yaml`)**
1. Render → New → Blueprint → pick the repository and the branch **`dev`** (not `main`, which is older). It builds `server/Dockerfile`.
2. Render asks for two values: `SUPABASE_SECRET_KEY` and `ADMIN_API_TOKEN` (a long random text). The website address, the Supabase address and the region are in `render.yaml`; the region cannot be changed later.
3. Copy the service URL, e.g. `https://inkdom-game.onrender.com`.
4. In Vercel set `NEXT_PUBLIC_GAME_SERVER_URL=wss://inkdom-game.onrender.com/ws` and the same `ADMIN_API_TOKEN`, then redeploy.
5. Check: **Admin → Live server** shows the server, and two players can meet in an online room.

**Fly.io / Railway:** same Dockerfile (`docker build -f server/Dockerfile .`), expose port 3001, health check `/healthz`.

Choose a region near your players. The latency badge in a match shows round-trip time; under ~120 ms feels good.

## Server environment

| Variable | Meaning |
|---|---|
| `PORT` | Listen port (default 3001) |
| `ALLOWED_ORIGINS` | Comma list of web origins allowed to connect (empty = any; set it in production) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Verify players' sign-in tokens, read usernames, save `online_matches` |
| `ALLOW_GUESTS` | `true` lets players join without an account: development and home-network games, not the internet server. Also allows every blade in Blade Masters |
| `SNAPSHOT_HZ` | `30` (default) or `60` (home network) updates per second |
| `LAN_URL` | Address shown in invites; set by `scripts/lan.mjs`. Also allows every blade in Blade Masters |

## How it behaves

- **Modes:** every room plays one game mode from `src/game/modes/registry.ts`: 1v1 Duel, 2v2 Battle, Team Deathmatch, Free-for-All, Showdown (rounds; `arms` = buy or random weapons), Building Siege, Capture the Flag, Sky Flag (players only: empty seats stay empty), Territory Conquest, Alliance War (quick match + private), and Custom Battle Room (private only). Player vs AI and Training are local only. `/online?mode=ctf` preselects a mode.
- **Room types:** the host must pick one of ten when creating a room: Classic, Fight Club, Dojo, High Noon, Moon, Ice, Neon, Blackout, Inferno or Titans (`src/game/config/rooms.ts`). A type changes the rules (allowed weapons, gravity, grip, speed, damage, light) and the scenery. Quick match always plays Classic.
- **Changing gear:** players change fighting method, weapon or gun during a match (`src/game/sim/gear.ts`); the server checks that the room type allows it.
- **Closed modes and room types:** an administrator can close them and set a message of the day (docs/ADMIN.md). Creating such a room fails with the `closed` error.
- **Update both together:** browsers and the game server must run the same protocol version, so deploy the site and the game server at the same time.
- **Rooms:** 6-character codes plus an invite link (`/online?room=CODE`). Seats = the mode's player slots (2 to 32, up to 16 v 16), grouped by team. A room is public (in the room list) or private (link or code only), and the host can remove players from the lobby. Each player takes a seat, picks a fighter, weapon and bots and presses Ready. The host (★) changes the settings (battlefield, duration, score limit, AI difficulty; objective, teams, squad size and bots in Custom) and can start once at least 2 players are seated and all are ready; empty seats are played by the CPU. A full room starts by itself when everyone is ready. Every setting is checked against the registry on the server (`bad_settings`, `not_host`, `not_ready` errors). A rematch keeps the seats; only siege swaps sides.
- **Room list:** `rooms.list` returns open rooms, best fit first: same size and mode, then same size, then same mode; within each, the closest player level. Up to 100 open rooms are all shown. Above 100 only similar rooms are shown (first 20) until the player presses **Show more rooms** (`RoomManager.list`, `ROOM_LIST_ALL`, `ROOM_PAGE`).
- **Live rooms:** the list stands at the top of the online page. *Playing now* shows public matches with score or flag, clock or round, players, watchers and free places (`RoomSummary.live`).
- **Joining a running match:** `room.join` also works during a match when a place is open (`Room.joinMatch`). The newcomer goes to the side with fewer people and takes over a CPU boss or the fighter of somebody who left. In rooms without bots they become one more fighter (`addPlayer` in `src/game/sim/match.ts`, run by the server and every browser through the `joined` message); in Showdown they wait for the next round. A player who only lost the connection keeps their place. XP is scaled to the share of the match played. Quick matches are closed.
- **Watching:** `room.watch` sends the snapshots of a public match without a fighter (`you: -1`), up to 40 people per match. *Join the fight* takes a place if one is open.
- **Big teams:** 5, 6, 8, 12 or 16 a side (`src/game/modes/size.ts`), without squads. Measured with 32 fighters: at most 0.5 ms per simulation tick and 14 KB/s per player.
- **4 v 4 siege:** 8 bosses with 1 bot each, plus 1 more to call in. Doors and defenders are stronger in bigger teams (`TUNING.doors.teamDoorHp`, `teamDamageTaken`).
- **No bots:** when creating a room, or later in the room settings, the host can choose *No bots* (`noBots`). Then nobody has a squad or reinforcements, empty seats stay empty, at least two sides need a player, and the fighter of a player who loses the connection stands still instead of being played by the CPU. Such rooms are marked in the room list. Quick matches keep the bots.
- **Quick match:** one FIFO queue per mode. A room opens as soon as the queue holds enough players for every seat. After 30 s (`QUEUE_FILL_MS`) with 2 or more players waiting, the room opens with those players and CPU bosses in the empty seats. Seats are shuffled, so teams are random.
- **Rewards:** the server computes XP per seat with `computeRewards` (+25 % online bonus) and sends it in `end`; the client adds it to the local career. Nothing is written to wallets.
- **History:** `online_matches` gets one row per match: `mode`, and `details` (every seat, score, XP) after migration `20261209000000_game_modes.sql`. Without that migration only classic siege matches are stored; Sky Flag results also need `20261225000000_sky_flag_mode.sql`, Showdown results `20261226010000_showdown_mode.sql`.
- **Disconnects:** the boss is played by the AI at once. Reopening the page re-joins the same seat and returns control.
- **Anti-cheat:** inputs only, validated messages (4 KB max, 120 lobby messages and 300 inputs per second), results computed on the server.
- **Bandwidth:** about 1.2 KB/s per player in a 1 v 1 siege and 3.5 KB/s in 4 v 4 at 30 Hz, and 60 inputs of 3 to 6 bytes per second up.
- **Capacity:** measured on the development PC with the test players on the same machine: 10 full 4 v 4 rooms (80 players) ran at 30 updates/s with a 4.6 ms ping (99 %); 30 rooms (240 players) used about one CPU core and the 99 % ping rose to 63 ms. Rooms waiting in the lobby cost almost nothing.

## Speed

- **Your own fighter moves at once** (`net/onlineView.ts`): each key press is applied locally with the same rules as the server, and every snapshot corrects the result. Only hits, damage and KOs wait for the server.
- **Other fighters** are drawn between two snapshots, about 33 ms behind on a steady line, and only as much later as an uneven line needs.
- **Small packets** (`net/binary.ts`): a snapshot holds only what changed. A backed-up line skips snapshots instead of queueing them.
- **No lasting delay** (`MatchRunner`): inputs that piled up during a hiccup are worked off, without losing a press.
- The distance to the server matters most: choose a region near your players.

## Extending

| To add… | Change |
|---|---|
| A message | `src/game/net/protocol.ts` (type + `parseClientMsg`), then handle it in `server/gameServer.ts` |
| Snapshot fields | `FIGHTER_FIELDS` / `encodeState` / `applySnapshot` in `src/game/net/codec.ts`, and add its scale in `FIGHTER_SCALE`, and bump `PROTOCOL_VERSION` |
| A new online mode | Add it to `src/game/modes/registry.ts` with `online: { quick, private }`; the server, lobby and rewards pick it up. Add its id to the `online_matches.mode` check in a migration |
| A room type | One entry in `ROOM_TYPES` (`src/game/config/rooms.ts`) and its scenery in `src/game/render/roomArt.ts` |
| Ranked matchmaking | Replace the per-mode FIFO in `RoomManager.enqueue` / `openQuick` |
