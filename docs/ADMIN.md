# Admin panel: setup and operations

The admin panel lives at **`/admin`**. Use it to run the live game: players, wallets, payments, matches, feedback and the online game server. Every action asks for confirmation and is written to an audit log.

## 1. Turn it on (one-time)

1. **Database:** apply `supabase/migrations/20261208000000_admin.sql` after the three earlier migrations (SQL editor, or `supabase db push`). Then apply the later ones in date order; Statistics and Game settings need `20261226000000_admin_stats_settings.sql`.
2. **Web app env (Vercel):**
   - `ADMIN_EMAILS=you@example.com,cofounder@example.com`: who may open the panel.
   - `SUPABASE_SECRET_KEY`: already needed for the wallet.
   - `ADMIN_API_TOKEN`: see §2.
   - `GAME_SERVER_ADMIN_URL`: optional. Defaults to `NEXT_PUBLIC_GAME_SERVER_URL` with `wss://host/ws` rewritten to `https://host`.
3. **Sign in** with a listed email. The email **must be confirmed**: unconfirmed accounts are never admins, even when listed.
4. Open `/admin`. An **Admin** entry appears behind the **Menu** button under *System*, but only for admins.

Non-admins and signed-out visitors get the normal 404 page at `/admin`, and `/api/admin/*` answers 401 or 404.

## 2. Connect the game server

The Live server tab and the kick/ban actions call the game server's `/admin` HTTP API, server to server.

1. Generate a token: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Set `ADMIN_API_TOKEN` to that **same value** on the game server (Render, already listed in `render.yaml`) and on the web app.
3. Redeploy both. Overview → Configuration should show **✓ Game server admin**.

Without `ADMIN_API_TOKEN` on the game server, every `/admin` path returns 404 and the API is switched off.

## 3. What each tab does

| Tab | Shows | Actions |
|---|---|---|
| Overview | Players, revenue, pending payments, matches, feedback, wallet consistency, configuration flags, live server numbers, playtest summary | Links to the other tabs |
| Statistics | Matches, new players and revenue per day; most played modes and room types; average match length | Choose the period |
| Countries | Players, new and active players, buyers and revenue per country. The country is saved at sign-up or at the first signed-in visit (no IP address); see "Countries and VPNs" below. Needs `20261231000000_player_country.sql` | Open the players of a country |
| Players | Search by username, exact email or user id; "suspended only" filter | Open a player |
| Player page | Account, balance, items, payments, points ledger, online matches, admin history | Adjust points · grant or revoke an item (optionally refunding the points paid) · rename · kick · suspend or lift a suspension · payment actions |
| Reports | What players reported, with the number of other reports about the same player | Resolve · dismiss · open again |
| Promo codes | Codes for promoters: visitors, new players, paying players and commission (7 days, 30 days, all time). Needs `20270103000000_promo_codes.sql`. How to use it: `docs/PROMO.md` | Create or change a code · switch it off · copy the link or a report for the promoter |
| Invitations | Who invited whom, first purchases and rewards | For rewards in money: mark as sent · cancel |
| Teams | Members, treasury and buildings of every team | Rename · change the treasury · close a team |
| World | Every building of the shared map | Set owner, defence, condition, garrison and protection |
| Events | Events and seasons | Create, edit and delete events · create seasons · end a season and pay the rewards |
| Messages | Banner, planned maintenance | Banner on every page · plan maintenance (the game server follows it) · message to every inbox |
| Prices | Point packs and cosmetics | Plan several sales of point packs ahead, with buttons for holidays and for 10, 30 and 50 % · change, remove or end a sale · change the price of a cosmetic · take one out of the shop |
| Economy | Welcome gift for new players; prices, incomes and times of teams and territory | Plan, change or end the gift · change any number |
| Payments | Number of payments per status, money received, payment methods on or off, and every payment with its status in plain words. **Needs a look** collects wrong amounts and payments that wait too long (1 day, bank transfers 5). Refreshes every 30 s | **Paid:** refund. **Pending/failed/expired:** credit manually. **Pending:** mark failed or expired · export CSV |
| Matches | Online results with details per match, local playtest logs | Export CSV |
| Feedback | Playtest forms with ratings and answers, filterable by build | — |
| Live server | Rooms, connected players, queue, uptime (auto-refresh every 5 s) | End a match · close a room · message a room or player · kick a player · broadcast a notice · maintenance mode on/off |
| Game settings | Open and closed game modes and room types, message of the day | Close or open a mode or room type · change the message |
| Power | Health, damage and speed of every character and bot | Make a type stronger or weaker · put it back to normal |
| Highlights | Every menu tab, game mode and story with its badge | Choose NEW, HOT, UPDATED, EVENT, BEST or no badge |
| Audit log | Every admin action: who, when, target, details | — (append-only) |

## 4. How the actions behave

- **Adjust points:** atomic SQL function. Writes a ledger row (reason `adjust`, with your note and email). The balance may go negative.
- **Grant item:** free (`price_paid = 0`). **Revoke item:** removes and unequips it. "Refund" gives back what the player paid for it.
- **Suspend:** sets `profiles.banned_at` and bans the account in Supabase Auth, which blocks sign-in and token refresh. It also kicks the player from the game server. Suspended players cannot buy, equip, check out or join online play. Points and items are kept. **Lift suspension** reverses all of it. You cannot suspend yourself.
- **Kick:** disconnects the player now and frees their seat (the AI takes over a running match). They can reconnect. Use Suspend to keep someone out.
- **Refund (Stripe, Stripe configured, payment has a payment intent):** Stripe refunds the money first. Only if that succeeds are the points removed. The later `charge.refunded` webhook is then a no-op.
- **Refund (crypto, or Stripe without a payment intent):** "Record refund" removes the points only. Return the money yourself in the provider dashboard.
- **Credit manually:** for a lost webhook. Check the provider dashboard first. Uses the same idempotent `credit_payment` function as the webhooks, so the payment can never be credited twice.
- **Close room:** players go back to the menu and see "An administrator closed this room". A running match ends without a saved result.
- **End match:** stops the running match now.
- **Message:** a notice for one room or one player. It is not stored.
- **Game settings:** stored in `game_settings` and sent to the game server, which also reads them again when it restarts. Matches already running are not affected.
- **Power:** stored in `game_settings` under the key `power`, in percent (health and damage 50–200, speed 70–140), and sent to the game server. It counts from the next match; players who have the game open need to reload the page. Story bosses keep their own health.
- **Highlights:** stored in `game_settings` under the key `highlights`. Players see the badges when they next load the page.
- **Export CSV:** the newest 5000 rows. Each export is written to the audit log. The files hold personal data: keep them private.
- **Broadcast:** a banner for everyone connected right now. It is not stored.
- **Maintenance mode:** blocks new rooms, joins and quick match, and shows your message. Matches already running finish normally. Players who connect while it is on see the message. It is held in memory, so a game-server restart turns it off. Turn it on before a deploy and wait for "playing" to reach 0.

## 5. Security model

- **The allow-list is in env, not the database.** No SQL bug, RLS mistake or API bug can turn a player into an admin.
- **Every check runs on the server.** `requireAdmin()` runs in every `/api/admin` route, and the pages check again before rendering. The browser only holds the normal Supabase session cookie.
- **All writes use the service role** through SQL functions that `anon` and `authenticated` cannot execute. `admin_audit` has RLS on and no policies.
- **The game-server token** is compared in constant time and is never sent to the browser.
- **Inputs are validated** (`src/lib/server/admin/actions.ts`): ±100 000 points per adjustment, catalog items only, username rules, notes of 3–200 characters, notices of up to 280 characters.

## 6. Moderators

`MODERATOR_EMAILS` on the web app lists people who help to keep order. They open the same `/admin` page with fewer tabs: Overview, Players, Reports, Matches, Feedback and Live server.

They may rename, kick and suspend players, close rooms, write to rooms and handle reports. They never see emails, balances, payments or the audit log, cannot change settings, and cannot act against admins or other moderators. The server checks this on every request.

## Countries and VPNs

- **When the country is saved:** when a player creates an account with email and password, even if they never confirm the email. With Google or an email link: at the first signed-in visit. The first country stays.
- **"Not known yet":** the player joined before this worked and never signed in, or the host reported no country.
- **VPN and proxy check:** create a free account at [proxycheck.io](https://proxycheck.io), copy the API key, add it in Vercel as `PROXYCHECK_KEY` (Production) and redeploy. `/api/health` then shows `vpnCheck: configured`. The free plan allows 1,000 checks a day; one check is made per sign-up and one at the first visit if the country is still unknown.
- **What players see:** creating an account through a VPN, proxy or Tor is refused with a request to turn it off. An account whose country is not known yet stays signed out until it is off. Players with a known country are not checked again, and admins and moderators are never kept out.
- **If proxycheck.io does not answer** (or the daily limit is reached), players are let in and the country of the host is used.
- The IP address goes to proxycheck.io for the check. It is not stored in our database.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| `/admin` shows 404 while signed in | Your email is missing from `ADMIN_EMAILS` (check spelling, then redeploy), or the email is not confirmed |
| Overview: "Numbers unavailable … Apply …admin.sql" | Run the admin migration |
| Reports, Teams, World or Events ask for a migration | Apply `20261228000000_meta_game.sql` (docs/WORLD.md) |
| Statistics or Game settings ask for a migration | Apply `20261226000000_admin_stats_settings.sql` |
| Live server: "not configured" | `ADMIN_API_TOKEN` is missing on the web app, or there is no game server URL |
| Live server: "unauthorized" | The tokens on the two services differ |
| Live server: "unreachable" | Wrong `GAME_SERVER_ADMIN_URL`, or the game server is asleep (Render free plans) |
| Suspend shows "Sign-in block failed" | The Supabase Auth admin call failed. The in-game ban still applies; retry the action |
