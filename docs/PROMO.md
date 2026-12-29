# Promo codes for promoters

Needs `supabase/migrations/20270103000000_promo_codes.sql`, after all earlier migrations. Safe to run twice.

## Use it

1. **Admin → Promo codes → New code.** Code (3 to 16 letters and numbers, such as `CHARLIE`), promoter, commission. The code cannot be renamed later, because links with it are already out there.
2. **Copy link** and send it to the promoter: `https://your-site/?ref=CHARLIE`. Players can also type the code when they sign up, or on `/friends` in their first 7 days.
3. **Copy report** gives the numbers of the chosen period as text for the promoter, without names of players.
4. **Details** lists the players and purchases of the code. The commission is information only: you pay the promoter outside the game, and the game does not record that.

## Rules

| Topic | Rule |
|---|---|
| Counts for | The first purchase of each player, or every purchase in the first N months after joining. Set per code |
| Commission | Share of what the player paid, before the fees of the payment service. Only paid purchases, for every payment method |
| Refund | The purchase stays in the list as refunded and no longer counts. It is worth waiting some days before you pay the promoter |
| Free points for the player | Optional; arrive once, after the email is confirmed. Set the commission to 0% for a code that only gives points |
| Who can use a code | New players: first 7 days, nothing bought yet, one code only (promoter or friend) |
| Visitors | One browser counts once a day (UTC) |
| Switched off | Brings no new players; players who already joined still count |
| Changed terms | Count for purchases from then on |

Friends' invite codes (`docs/WORLD.md`) are separate: every player has one, normally paid in points.

## Where things are

`src/components/admin/PromosTab.tsx` (screen), `src/app/api/admin/promos` and `src/app/api/promo` (server), `src/lib/promo.ts` (limits), the functions `promo_*` and `admin_promo*` in the migration (all counting rules), `tests/promos.test.ts`.
