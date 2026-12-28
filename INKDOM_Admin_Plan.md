# INKDOM: Admin panel plan and spec (branch `feature/admin-panel`)

Status: **implemented on this branch**. Operator guide: [docs/ADMIN.md](docs/ADMIN.md).

## 1. Goal and scope

Give the game owner one place to **run the live game** without opening the Supabase SQL editor, the Render shell or the Stripe dashboard for routine work.

| # | Need | Covered by |
|---|---|---|
| G1 | See the health of the game at a glance | Overview tab (§7.1) |
| G2 | Find any player and see everything about them | Players tab + player page (§6.1, §7.2) |
| G3 | Fix wallets: compensate, claw back, grant/revoke cosmetics | Player actions (§6.2) |
| G4 | Moderate: rename, kick, suspend/unsuspend | Player actions (§6.2), game-server bans (§5.4) |
| G5 | Handle payments: refunds, lost webhooks, stale pending rows | Payment actions (§6.3) |
| G6 | Watch and control the online server: rooms, players, notices, maintenance | Live server tab (§5, §6.4) |
| G7 | Read playtest data: match logs, feedback | Matches and Feedback tabs |
| G8 | Accountability: who did what, when | Audit log (§4.2, §7) |
| G9 | Secure by default: nothing exposed to non-admins | §3, §5.1 |

Out of scope for v1 (§12): roles below full admin, editing the item catalog or prices in the UI, season/world/event management (these features are still mock services), player messaging/inbox.

## 2. Architecture

```
Browser (/admin, client components)
   │ same-origin fetch + Supabase session cookie
   ▼
Next.js /api/admin/*  ── requireAdmin() ── ADMIN_EMAILS + confirmed email
   │ service-role client                       │ Bearer ADMIN_API_TOKEN
   ▼                                           ▼
Supabase (tables + SECURITY DEFINER fns)   Game server (Render) /admin/* HTTP
```

- The web app is the only caller of the game-server admin API. The token never reaches the browser.
- All state-changing actions write `admin_audit` after they succeed.

## 3. Access control

| Rule | Implementation |
|---|---|
| Admin = signed in, email in `ADMIN_EMAILS` (case-insensitive), **email confirmed** | `isAdminUser()` in `src/lib/server/admin/access.ts` |
| Allow-list lives in env, never in the DB | Database bugs cannot escalate privileges |
| `/admin` pages: non-admin → `notFound()` | `src/app/(hub)/admin/page.tsx`, `players/[id]/page.tsx` |
| `/api/admin/*`: signed out 401, non-admin **404**, no service key 503 | `requireAdmin()` in every route |
| Nav entry only for admins | `FeatureDef.adminOnly`, `featuresByGroup({includeAdmin})`, `/api/account` → `isAdmin` |
| Admin cannot suspend their own account | Player `ban` action |

## 4. Data model: `supabase/migrations/20261208000000_admin.sql`

### 4.1 Columns
| Table | Column | Type | Notes |
|---|---|---|---|
| profiles | `banned_at` | timestamptz null | non-null = suspended; partial index |
| profiles | `ban_reason` | text ≤ 200 | |
| point_ledger | `note` | text ≤ 200 | admin adjustments and revoke refunds |

### 4.2 `admin_audit` (append-only)
`id bigint identity, created_at, admin_user uuid, admin_email, action ≤40, target_type ∈ {player,payment,room,server}, target_id ≤80, details jsonb object < 8 KB`. RLS on, no policies; anon and authenticated have every privilege revoked.

### 4.3 Functions (service_role only)
| Function | Behaviour |
|---|---|
| `admin_adjust_points(user, delta, note) → int` | delta ≠ 0 and \|delta\| ≤ 1 000 000; user must exist; locks via UPDATE; ledger `adjust` with note; returns the new balance |
| `admin_grant_item(user, item) → bool` | Insert `price_paid = 0`; false if already owned |
| `admin_revoke_item(user, item, refund) → (revoked, refunded, balance)` | Delete, strip from loadout; if refund and price > 0, credit the price back with ledger `refund` |
| `admin_find_user_by_email(email) → uuid` | Case-insensitive lookup in auth.users |
| `admin_user_emails(uuid[])` | email, created, last sign-in, confirmed |
| `admin_overview() → jsonb` | 16 dashboard counters, including `wallet_inconsistent` from `wallet_audit` |

## 5. Game server admin API (`server/admin.ts`)

### 5.1 Transport and auth
- Same HTTP server as `/healthz`. `Authorization: Bearer <ADMIN_API_TOKEN>`, compared via SHA-256 + `timingSafeEqual`.
- With no token configured, every `/admin*` path returns **404**. A wrong or missing header returns 401. JSON bodies are capped at 4 KB.

| Method | Path | Body | Result |
|---|---|---|---|
| GET | `/admin/state` | — | `{now, uptimeSeconds, maintenance, stats, rooms[], connections[], queue[]}` |
| POST | `/admin/rooms/close` | `{code, reason?}` | 200 / 404 unknown / 400 bad code |
| POST | `/admin/kick` | `{userId, reason?}` | `{kicked: bool}` |
| POST | `/admin/broadcast` | `{message ≤280, level: info\|warn}` | `{delivered: n}` |
| POST | `/admin/maintenance` | `{enabled: bool, message?}` | `{maintenance}` |

### 5.2 Maintenance mode
While enabled: `room.create`, `queue.join` and `room.join` into another room → `error{code:'maintenance'}`. Seated players, reconnects and running matches are unaffected. Players who connect while it is on get a `notice`. The state is in memory (resets on restart). `/healthz` reports `maintenance`.

### 5.3 Kick
`rooms.leave(user)` (in a match the AI takes over), then `error{code:'kicked'}` and close code 4006. The client stops auto-reconnecting.

### 5.4 Bans
`Authenticator.verify` returns `'banned'` when `profiles.banned_at` is set. The server sends `error{code:'banned'}` and closes with code 4005. The web shop, equip and checkout endpoints return 403 through `rejectIfBanned()`. Supabase Auth `ban_duration` blocks sign-in.

### 5.5 Protocol additions (`src/game/net/protocol.ts`)
Error codes `maintenance | banned | kicked`, and server message `{t:'notice', message, level}`. The online screen shows notices as a dismissible banner and shows "An administrator closed this room" on `room.closed{reason:'closed_by_admin'}`.

## 6. Web admin API contract (`src/app/api/admin/*`)

All responses are `Cache-Control: no-store`. Lists are paged 25 per page (`?page=` from 0).

### 6.1 Read
| Route | Query | Returns |
|---|---|---|
| GET `/overview` | — | `{version, numbers, playtest, config, server, warnings[]}` |
| GET `/players` | `q` (username fragment / exact email / uuid), `filter=banned`, `page` | `{players[], total, page}` |
| GET `/players/:id` | — | `{player, owned, payments(50), ledger(50), matches(20), audit(30), stripeApi}` |
| GET `/payments` | `status, provider, q, page` | `{payments[] + username, total, page, stripeApi}` |
| GET `/matches` | `kind=online\|playtest, page` | `{matches[], total}` |
| GET `/feedback` | `build, page` | `{feedback[], total}` |
| GET `/audit` | `target, page` | `{entries[], total}` |
| GET `/server` | — | game-server state + `base` |

### 6.2 Player actions: POST `/players/:id`
| action | Fields | Validation | Effect |
|---|---|---|---|
| `adjust_points` | `delta, note` | integer, ≠ 0, \|delta\| ≤ 100 000; note 3–200 | `admin_adjust_points` |
| `grant_item` | `itemId` | catalog item | 409 if already owned |
| `revoke_item` | `itemId, refund` | catalog item; `refund === true` | 409 if not owned |
| `ban` | `reason` | 3–200; not self | profile flag + Auth ban + kick |
| `unban` | — | | clears both |
| `rename` | `username, displayName?` | `usernameProblem()`; unique (409) | from/to stored in audit |
| `kick` | — | | game-server kick |

### 6.3 Payment actions: POST `/payments/:id`
Allowed set = `paymentActions(payment, {stripeApi})` in `src/lib/admin/rules.ts` (shared with the UI); anything else → 409.

| Status | Actions |
|---|---|
| paid | `refund` (note): Stripe API first if possible, then `refund_payment` |
| pending | `credit` (note), `mark_failed`, `mark_expired` |
| failed / expired | `credit` (note) |
| refunded | none |

### 6.4 Server actions: POST `/server`
`close_room{code}`, `kick{userId}`, `broadcast{message, level}`, `maintenance{enabled, message}` are forwarded to §5.1 and audited.

## 7. UI (`src/components/admin/*`, styles `adm-*` in hub.css)

- `/admin` uses the hub shell and `HubPage`. Its tabs (synced to `?tab=`) are Overview, Players, Payments, Matches, Feedback, Live server and Audit log.
- `/admin/players/:id`: account details, an actions panel, items (grant/revoke), payments (with actions), ledger, online matches and admin history.
- Every state change opens a native `<dialog>` confirm. The dialog states the effect in plain words, plus a required reason where the action is money- or moderation-related. Result banners list warnings, for example "Sign-in block failed".
- Live server auto-refreshes every 5 s without flicker: the old data stays on screen until the new data arrives.

### 7.1 Overview alerts
Wallets inconsistent with the ledger appear as a red alert. Payments pending for more than a day appear as an amber alert linking to Payments. Missing migration or configuration appears as warnings.

## 8. Configuration

| Var | Where | Purpose |
|---|---|---|
| `ADMIN_EMAILS` | web | admin allow-list |
| `ADMIN_API_TOKEN` | web + game server | game-server admin API secret (≥ 24 characters; the server warns below that) |
| `GAME_SERVER_ADMIN_URL` | web (optional) | default: derived from `NEXT_PUBLIC_GAME_SERVER_URL` |

## 9. Task breakdown

| ID | Task | Files | Acceptance |
|---|---|---|---|
| AD-01 | Migration: ban/notes columns, audit table, 6 functions | `supabase/migrations/20261208000000_admin.sql` | Applies after the earlier 3; functions run only as service_role |
| AD-02 | Access gate + admin nav entry | `lib/server/admin/access.ts`, registry, Nav, `/api/account` | A-01, A-02 |
| AD-03 | Action validation + payment rules | `lib/server/admin/actions.ts`, `lib/admin/rules.ts` | A-03 … A-05 |
| AD-04 | Game-server admin API, maintenance, kick, bans | `server/admin.ts`, `gameServer.ts`, `auth.ts`, `RoomManager.ts`, `Room.ts` | A-07 … A-14 |
| AD-05 | Web → game-server client | `lib/server/admin/gameServer.ts` | A-06 + live call test |
| AD-06 | Admin API routes (8 routes) | `app/api/admin/**` | Typecheck; manual M-A1…M-A10 |
| AD-07 | Ban enforcement in shop/equip/checkout | `lib/server/bans.ts` + 3 routes | M-A5 |
| AD-08 | Admin UI (7 tabs + player page) | `components/admin/*`, `app/(hub)/admin/**`, hub.css | Lint clean; manual checklist |
| AD-09 | Online client: notices, new error codes | `OnlineClient.ts`, `OnlineScreen.tsx` | A-09, M-A8 |
| AD-10 | Docs + env | `docs/ADMIN.md`, `.env.example`, `render.yaml`, KNOWN_ISSUES #19–21 | — |

## 10. Automated tests: `tests/admin.test.ts`

| ID | Covers |
|---|---|
| A-01 | allow-list parsing; listed + confirmed required |
| A-02 | admin screens hidden from the default nav |
| A-03 | player action validation (delta limits, notes, catalog items, usernames) |
| A-04 | payment action matrix + refund labelling + notes |
| A-05 | server action validation |
| A-06 | URL derivation, paging, ilike sanitising, token comparison |
| A-07 | game-server API: 401 bad token, 404 when disabled |
| A-08 | state lists connections and rooms |
| A-09 | broadcast reaches players |
| A-10 | maintenance blocks create/queue, late joiners see notice, lifts |
| A-11 | close room → `room.closed{closed_by_admin}`, 404 after |
| A-12 | kick → `error{kicked}`, close 4006 |
| A-13 | banned identity → `error{banned}`, close 4005 |
| A-14 | 404 unknown route, 405 wrong method, 400 bad JSON |

## 11. Manual checks (run against a staging Supabase + Stripe test mode)

| ID | Steps | Expect |
|---|---|---|
| M-A1 | Visit `/admin` signed out, as a player, and as an admin | 404, 404, panel |
| M-A2 | Overview before and after the migration | warning, then numbers |
| M-A3 | Adjust +500 with a note | balance +500; ledger row `adjust` with note; audit row |
| M-A4 | Grant hat, equip it as the player, revoke it with refund | item gone, unequipped, points back |
| M-A5 | Suspend a player | they cannot sign in, buy or equip; online shows "suspended"; lift reverses all |
| M-A6 | Refund a Stripe test payment | refund in the Stripe dashboard; points removed; webhook = already_processed |
| M-A7 | Credit a pending payment | status paid, balance +points; second click → already credited |
| M-A8 | Two browsers online: broadcast, close room, kick | banner; "An administrator closed this room"; kicked message |
| M-A9 | Maintenance on, then try quick match; maintenance off | blocked with your message; works again |
| M-A10 | Audit log | every action above listed with admin email |

## 12. Next steps (built on 2026-12-28, see docs/ADMIN.md)

- Moderator role (read-only plus kick/suspend, no money actions), stored as a second env list.
- Player reports queue (Help → "Report a player" is still a mock).
- Catalog/price editor (prices are code today, which keeps them reviewable).
- Scheduled maintenance windows and persistent announcements (needs a table plus the hub banner).
