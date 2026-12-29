# World map, teams and everything around the matches

## Turn it on

1. Apply `supabase/migrations/20261228000000_meta_game.sql` after all earlier migrations. It is safe to run twice. It counts the online matches played so far and starts season 1 (90 days).
2. `SUPABASE_SECRET_KEY` must be set on the web app **and** on the game server. The game server decides sieges.
3. Deploy the web app and the game server together: the online protocol changed (v16), so an old page has to be reloaded.

Without a database the map still opens, with every building free, and the pages say what is missing.

## How it works

| Topic | Rules |
|---|---|
| City | One city, Quillport, with 30 buildings joined by roads. 16 buildings govern it, 30 are full control. Another city = one more name in `PRIME_CITIES` (`src/meta/world.ts`); its streets are made from the name |
| Teams | Up to 10 bosses. Creating one costs points. Ranks: founder, co-leader, officer, member, recruit (`src/meta/team.ts`) |
| Sieges | Officers and higher attack a building. The battle is a 2 v 2 siege on the game server; allies may help, the computer fills empty seats. Holding the roof takes the building |
| Attack times | Free buildings: always. Owned ones: 2 to 3 hours a week. After a capture 24 hours of protection. New small teams are protected for 3 days |
| Defence | Level 1 to 10 decides how good the computer defenders are; garrison = bots per defending boss; condition falls with every siege |
| Income | 20 points a day per building, +10% from 16 buildings in a city, +180 for all 30. Buildings 11 to 20 earn 75%, later ones 50%. Paid once per day (UTC) by the first visit to the map or team page, or by `GET /api/meta/settle` with `CRON_SECRET` |
| Wonders | Paid from the treasury of the governing team |
| Rating | Starts at 1000, moves after online matches between people (not in custom rooms). Separate per season |
| Private worlds | One city with 30 buildings, joined with a code, no attack times, no points |

All numbers can be changed in Admin → Economy. Start values: `src/meta/economy.ts`.

## Inviting friends

Needs `supabase/migrations/20261229000000_referrals.sql`, after the one above.

**The big city** needs `supabase/migrations/20270102000000_big_city.sql`: 16 and 30 buildings instead of 6 and 10 for governing and full control. Without it the map works, but income still follows the old numbers. Run it once only: it also frees buildings of the cities that left the map.

**Discord:** the invite link is `DISCORD_URL` in `src/lib/brand.ts`.

**Welcome gift:** everybody who joins during a campaign collects points once in the lobby (Admin → Economy). Needs `supabase/migrations/20270101000000_welcome_gift.sql`, which also starts the test play: 1000 points, 28 December 2026 to 15 January 2027 (UTC), for the first 1000 players.

**Promoters** have their own codes: `docs/PROMO.md`.

- Every player has a link on `/friends` (`https://your-site/?ref=CODE`). The code is remembered for 30 days in that browser and filled in on the sign-up form.
- The **first** purchase of points by an invited new member pays the person who invited them 50%. It works for every payment method, because the database does it when a payment becomes paid.
- Admin → Economy → Inviting friends: the percentage, and whether it is paid in points (right away) or in money (you send it by PayPal after 14 days and mark it in Admin → Invitations).
- A refund or chargeback takes the reward back. Codes only work in the first 7 days of an account and before its first purchase, once, and never for yourself.

## Where things are

| Part | Where |
|---|---|
| Rules that must hold at the same moment (points, ownership) | SQL functions in the migration; only the service role may run them |
| Checks and prices | `src/lib/server/meta/handlers.ts`, routes in `src/app/api/meta/` |
| The map, control, attack times | `src/meta/world.ts`, joined with the database in `src/meta/view.ts` |
| Siege rooms | `server/sieges.ts`, `server/Room.ts`, `server/RoomManager.ts` |
| Screens | `src/components/hub/`, data through `src/services/index.ts` |
| Commander | `src/game/commander.ts`, support calls in `src/game/sim/support.ts` |
| Lessons | `src/game/tutorial/lessons.ts` |
| Tests | `tests/metaSql.test.ts` and `tests/meta.test.ts` run the real migrations on a local Postgres (PGlite); `tests/sieges.test.ts` plays a siege from the website to the new owner |
