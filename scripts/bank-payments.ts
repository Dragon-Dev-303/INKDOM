/**
 * Bank transfers by hand (any bank, or Wise without the API).
 *
 *   npm run payments:bank -- list              open bank transfers (last 30 days)
 *   npm run payments:bank -- confirm INK7KQ2M9XA   money arrived → credit the points
 *   npm run payments:bank -- cancel INK7KQ2M9XA    mark as failed (no points)
 *   npm run payments:bank -- sync              match Wise deposits now (needs WISE_*)
 *
 * Uses SUPABASE_URL + SUPABASE_SECRET_KEY from .env.local.
 */
import { createClient } from '@supabase/supabase-js';
import { syncBankTransfers } from '../src/lib/server/payments/bank';
import { normalizeReference } from '../src/lib/server/payments/core';
import { SupabasePaymentStore } from '../src/lib/server/payments/store';

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local');
  const store = new SupabasePaymentStore(createClient(url, key, { auth: { persistSession: false } }));

  if (cmd === 'list') {
    const open = await store.listOpen('bank', new Date(Date.now() - 30 * 86_400_000));
    if (open.length === 0) console.log('No open bank transfers.');
    for (const p of open) {
      console.log(`${p.provider_ref}  ${(p.amount_cents / 100).toFixed(2)} ${p.currency.toUpperCase()}  ${p.points} pts  ${p.status}  ${p.created_at}  user ${p.user_id}`);
    }
    return;
  }
  if (cmd === 'sync') {
    console.log(await syncBankTransfers(store));
    return;
  }
  if ((cmd === 'confirm' || cmd === 'cancel') && arg) {
    const pay = await store.findByProviderRef('bank', normalizeReference(arg));
    if (!pay) throw new Error(`No bank transfer with reference ${arg}`);
    if (cmd === 'confirm') {
      const r = await store.credit(pay.id, 'bank:confirmed_manually', null);
      console.log(r.credited ? `Credited ${pay.points} points. New balance: ${r.balance}` : `Already ${pay.status}; nothing changed.`);
    } else {
      const ok = await store.mark(pay.id, 'failed', 'bank:cancelled_manually');
      console.log(ok ? 'Marked as failed.' : `Payment is ${pay.status}; not changed.`);
    }
    return;
  }
  console.log('Usage: npm run payments:bank -- list | sync | confirm <REFERENCE> | cancel <REFERENCE>');
  process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
