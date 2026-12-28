# Payments setup: points, Stripe, crypto and cosmetics

Players sign in, buy **Stikaboom Points** and spend them on cosmetic items. Payment methods, in the order the shop shows them:

| Method in the shop | Provider | Covers |
|---|---|---|
| **Gamer Pay** | Xsolla Pay Station | paysafecard, gift cards, mobile carrier billing, e-wallets, cards, 700+ local methods |
| Card · Apple Pay · Google Pay | Stripe | cards, wallets, Link, bank debits (ACH, SEPA, iDEAL…) |
| PayPal | PayPal | PayPal balance, or bank/card through PayPal |
| Crypto | NOWPayments | BTC, ETH, USDT, USDC, SOL, LTC, 300+ |
| Bank transfer · Wise | your bank / Wise | manual transfer with a personal reference code |

**Every method switches on by itself once all its REQUIRED keys in `.env.local` are filled in** (the template with comments on where to find each key is in `.env.example`). Methods without keys are hidden from players. The full spec is in [`INKDOM_Payments_Plan.md`](../INKDOM_Payments_Plan.md). This page covers the setup steps.

Each feature switches on when its settings are present. Check `GET /api/health`:

```json
{ "auth": "configured", "wallet": "configured",
  "payments": { "xsolla": "configured", "stripe": "configured", "paypal": "configured", "crypto": "configured", "bank": "configured", "wiseAutoMatch": "configured" } }
```

**How a payment works (all providers):** the server creates a `pending` row with the price from `src/game/config/shop.ts`, sends the player to the provider, and credits points **only** from a verified server-to-server message (signed webhook, or PayPal's capture response). Crediting is idempotent, so retries never credit twice; refunds and chargebacks remove the points.

## 1. Database (once)

Run the migrations in order in the Supabase **SQL Editor** (project `stick-empire-beta`):

1. `supabase/migrations/20261124000000_playtest_tables.sql` (playtest logs; skip if already applied)
2. `supabase/migrations/20261124010000_points_payments.sql` (profiles, payments, ledger, owned items, wallet functions)
3. `supabase/migrations/20261126000000_accounts_online.sql` (if not applied yet)
4. `supabase/migrations/20261208010000_more_payment_providers.sql` (**new:** allows `xsolla`, `paypal`, `bank`; without it those checkouts fail)
5. All later files in `supabase/migrations/` in date order, up to `20261228000000_meta_game.sql` (teams, world, rewards: [WORLD.md](WORLD.md)) and `20261230000000_first_purchase_bonus.sql` (extra points on the first purchase; the bonus stays off until it is applied)

Then **Project Settings → API keys**: copy the **secret** key (`sb_secret_…`) into `SUPABASE_SECRET_KEY`. Never put it in a `NEXT_PUBLIC_` variable.

## 2. Sign-in (Supabase Auth)

**Authentication → URL Configuration**
- **Site URL:** your production URL (e.g. `https://inkdom.vercel.app`)
- **Redirect URLs:** `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback`

**Email magic link:** on by default. Supabase's built-in email sender only sends a few emails per hour. Before real players use it, add your own SMTP server (Authentication → Emails → SMTP, e.g. Resend, Postmark or SendGrid).

**Links that work on any device (recommended).** With the default emails, a link only signs the player in when it is opened in the same browser that asked for it; elsewhere the game asks them to sign in with their password. To make links work everywhere, change the link address in **Authentication → Emails → Templates**:
- *Confirm signup*: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email`
- *Magic link*: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=magiclink`
- *Reset password*: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery`

**Google** (the button appears by itself once this is on):
1. Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** (Web application).
2. Authorized redirect URI: `https://yuoumdofbcivewdcuovv.supabase.co/auth/v1/callback`
3. Supabase → Authentication → Providers → **Google**: paste the Client ID and Secret and enable it.

## 3. Gamer Pay: Xsolla (do this first)

Xsolla is a payment platform built for games: one page with paysafecard, gift cards, mobile carrier billing, regional e-wallets, cards and PayPal, priced in local currency.

1. Sign up at **publisher.xsolla.com** and create a project (type: game). Xsolla must approve the account (company or individual details, payout account) before live payments; sandbox works right away.
2. Keys for `.env.local`:
   - `XSOLLA_MERCHANT_ID`: Company settings → Company.
   - `XSOLLA_PROJECT_ID`: shown under your project name.
   - `XSOLLA_API_KEY`: Company settings → **API keys** → Create (access to all projects). Shown once; copy it.
   - `XSOLLA_WEBHOOK_SECRET`: Project → Project settings → **Webhooks** → turn webhooks on, set the URL to `https://<your-domain>/api/webhooks/xsolla`, copy the secret key.
3. Keep `XSOLLA_SANDBOX=true` while testing. Xsolla's test cards are listed in their docs ("Test the payment process"); test payments are only credited while sandbox is on.
4. **Mode.** `XSOLLA_MODE=simple` (default) sends the price of each pack directly, so nothing needs to be set up in Xsolla. If your account refuses simple checkout (newer accounts may only allow catalog items), use `XSOLLA_MODE=catalog`: in Publisher Account → Store → Virtual items create one item per pack with SKU `inkdom_pack_200`, `inkdom_pack_550`, `inkdom_pack_1200`, `inkdom_pack_2600` and the same USD prices as `shop.ts`.
5. Webhooks handled: `user_validation`, `payment`, `refund` and the newer `order_paid` / `order_canceled`. A wrong amount or unknown order gets HTTP 400 (`INCORRECT_AMOUNT` / `INCORRECT_INVOICE`), which tells Xsolla to cancel and refund that payment.
6. Use **Project → Webhooks → Test webhooks** to send test events; the endpoint must answer 204.

## 4. Stripe (cards, Apple Pay, Google Pay, Link, bank debits)

1. Create a Stripe account. Use **test mode** first.
2. **Developers → API keys**: copy the secret key into `STRIPE_SECRET_KEY`.
3. **Settings → Payment methods**: turn on the methods you want (cards, Apple Pay, Google Pay, Link, ACH Direct Debit, SEPA, iDEAL, Bancontact, Klarna…). The code doesn't restrict methods, so Checkout shows every eligible method for the buyer's country. Bank debits are delayed methods: points arrive on `checkout.session.async_payment_succeeded`.
4. **Webhooks:**
   - **Local testing:** install the Stripe CLI, then run:
     ```bash
     stripe login
     stripe listen --forward-to localhost:3000/api/webhooks/stripe
     ```
     Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`.
   - **Production:** Developers → Webhooks → **Add endpoint** `https://<your-domain>/api/webhooks/stripe` with these events:
     `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`. Copy that endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`.
5. Test cards: `4242 4242 4242 4242` (success), `4000 0000 0000 9995` (declined), `4000 0025 0000 3155` (3-D Secure). Any future date and any CVC work.

## 5. PayPal

1. **developer.paypal.com → Apps & Credentials**, choose **Sandbox** at the top, **Create App** (type Merchant).
2. Copy **Client ID** → `PAYPAL_CLIENT_ID` and **Secret** → `PAYPAL_CLIENT_SECRET`. Keep `PAYPAL_SANDBOX=true`.
3. In the app, **Add Webhook**: URL `https://<your-domain>/api/webhooks/paypal`, events
   `Checkout order approved`, `Payment capture completed`, `Payment capture pending`, `Payment capture denied`, `Payment capture refunded`, `Payment capture reversed`, `Customer dispute created`. Copy the **Webhook ID** → `PAYPAL_WEBHOOK_ID`.
4. Flow: the player approves on PayPal → returns to `/api/checkout/paypal/return` → the server **captures** the order and credits the points. If the player closes the tab before returning, the `Checkout order approved` webhook captures it instead.
5. Test with the sandbox buyer account under Testing Tools → Sandbox Accounts.
6. Live: switch the dashboard to **Live**, create a live app and webhook, replace the three values and set `PAYPAL_SANDBOX=false`.

## 6. NOWPayments (crypto)

1. Create an account at nowpayments.io. Start with the **sandbox** (account-sandbox.nowpayments.io) and set `NOWPAYMENTS_SANDBOX=true`.
2. Add a **payout wallet** (where you receive the crypto).
3. **Settings → Payments → API keys**: create a key and copy it into `NOWPAYMENTS_API_KEY`.
4. **Settings → Payments → IPN**: generate the **IPN secret** and copy it into `NOWPAYMENTS_IPN_SECRET`. The callback URL is sent with each invoice: `SITE_URL/api/webhooks/nowpayments`.
5. IPN callbacks need a **public** URL. To test locally, run a tunnel (e.g. `ngrok http 3000`) and set `SITE_URL` to the tunnel URL.
6. Points are credited when the payment reaches `finished`. Set `NOWPAYMENTS_CREDIT_ON_CONFIRMED=true` to credit at `confirmed` instead (faster, but the funds haven't been sent to you yet).
7. **Underpayments** (`partially_paid`) stay pending. Resolve them in the NOWPayments dashboard (refund, or ask the buyer to top up).

## 7. Bank transfer / Wise

The player picks a pack → gets your bank details, the exact amount and a personal reference (e.g. `INK7KQ2M9XA`) → sends the transfer. The points are credited when a deposit **containing that reference** and at least that amount (in USD) arrives.

1. Fill in `BANK_ACCOUNT_HOLDER` and `BANK_IBAN` or `BANK_ACCOUNT_NUMBER` (plus whatever else your account has: SWIFT, routing number, sort code, bank name/address). With Wise: open your **USD balance → Account details** and copy them. Bank transfers now appear in the shop.
2. **Confirming transfers:**
   - **By hand (any bank):** when you see the money arrive,
     ```bash
     npm run payments:bank -- list                 # open transfers and their references
     npm run payments:bank -- confirm INK7KQ2M9XA  # credit the points
     npm run payments:bank -- cancel INK7KQ2M9XA   # never arrived / wrong amount
     ```
   - **Automatically with Wise:**
     1. Wise → Settings → **Developer tools / API tokens** → add a **read-only** token → `WISE_API_TOKEN`.
     2. `WISE_PROFILE_ID`: with the token, open `https://api.wise.com/v2/profiles` (e.g. `curl -H "Authorization: Bearer <token>" https://api.wise.com/v2/profiles`) and use the `id` of your business profile.
     3. Webhook: Developer tools → **Webhooks** → create, URL `https://<your-domain>/api/webhooks/wise`, event **Balance update** (or the older Balance credit). Copy Wise's **public signing key** from Wise's webhook docs (section "Signature") into `WISE_WEBHOOK_PUBLIC_KEY` (one line, `\n` between lines).
     4. **UK/EEA accounts:** Wise requires Strong Customer Authentication for statements. Create a key pair
        ```bash
        openssl genrsa -out wise_private.pem 2048
        openssl rsa -pubout -in wise_private.pem -out wise_public.pem
        ```
        upload `wise_public.pem` in Wise → Developer tools → **Manage public keys**, and put the contents of `wise_private.pem` into `WISE_PRIVATE_KEY` (one line, `\n` between lines). Never commit the `.pem` files.
     5. Backup sync (catches anything a webhook missed, and expires old pending transfers): set `CRON_SECRET` and call `GET /api/payments/bank/sync` with `Authorization: Bearer <CRON_SECRET>` every 15–60 minutes. On Vercel, add a Cron Job to `vercel.json` (`{"crons":[{"path":"/api/payments/bank/sync","schedule":"0 * * * *"}]}`); Vercel sends that header automatically. Or run `npm run payments:bank -- sync`.
3. Transfers in a currency other than USD are not matched automatically; confirm them by hand.
4. Pending transfers expire after `BANK_TRANSFER_EXPIRY_DAYS` (default 7). A late transfer with the right reference is still credited.

## 8. Environment variables

The complete, commented list is in **`.env.example`**: copy the values you need into `.env.local` (local) or Vercel → Project → Settings → Environment Variables (production), then redeploy. Summary of secrets: `SUPABASE_SECRET_KEY`, `XSOLLA_API_KEY`, `XSOLLA_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_SECRET`, `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, `WISE_API_TOKEN`, `WISE_PRIVATE_KEY`, `CRON_SECRET`. Bank account details are shown to players and are not secret.

| Webhook URL to register | Provider |
|---|---|
| `https://<your-domain>/api/webhooks/xsolla` | Xsolla |
| `https://<your-domain>/api/webhooks/stripe` | Stripe |
| `https://<your-domain>/api/webhooks/paypal` | PayPal |
| `https://<your-domain>/api/webhooks/nowpayments` | NOWPayments (sent automatically) |
| `https://<your-domain>/api/webhooks/wise` | Wise (optional) |

## 9. Changing prices and items

Everything is in `src/game/config/shop.ts`:
- `POINT_PACKS`: price in cents, base points and bonus points.
- `COSMETICS`: id, slot, name, rarity, price and colours.

Don't rename or delete an item id players already own; set a new id instead. Pending payments keep the points and price they were created with. In Xsolla catalog mode, change the item price in Xsolla too.

## 10. Operations

- **Refunds:** refund in the Xsolla, Stripe, PayPal or NOWPayments dashboard. The webhook removes the points automatically. If they were already spent, the balance goes negative and spending is blocked until it is positive again. Items already bought stay owned.
- **Manual adjustment** (support case), in the SQL editor:
  ```sql
  update profiles set balance = balance + 100 where user_id = '<uuid>' returning balance;
  insert into point_ledger (user_id, delta, reason, balance_after)
  select user_id, 100, 'adjust', balance from profiles where user_id = '<uuid>';
  ```
- **Audit:** `select * from wallet_audit where not consistent;` should return no rows.
- **Revenue overview:**
  ```sql
  select provider, status, count(*), sum(amount_cents)/100.0 as usd from payments group by 1, 2 order by 1, 2;
  ```

## 11. Before taking real money

- [ ] Manual tests M-1…M-8 (plan §11) pass in test/sandbox mode
- [ ] Terms of Sale (virtual currency, no cash value, refund policy), Privacy Policy (you now store email addresses), age requirement
- [ ] Check whether you need to register to accept crypto as a business in your country, and how sales tax/VAT applies (Stripe Tax can calculate it)
- [ ] Custom SMTP for magic links
- [ ] Run migration `20261208010000_more_payment_providers.sql`
- [ ] Xsolla account approved (agreements signed, payout details) and `XSOLLA_SANDBOX=false`
- [ ] Switch Stripe to live keys with a live webhook endpoint
- [ ] PayPal live app + live webhook, `PAYPAL_SANDBOX=false`
- [ ] `NOWPAYMENTS_SANDBOX=false` with live keys
- [ ] Bank details checked (send yourself a small test transfer with a reference)
