import { sanitizeLoadout } from '@/game/config/shop';
import { isAdminUser } from '@/lib/server/admin/access';
import { authConfigured, getServerSupabase, getSessionUser } from '@/lib/server/auth';
import { errorResponse, json } from '@/lib/server/http';
import { bankDetails } from '@/lib/server/payments/bank';
import { configuredProviders } from '@/lib/server/payments/checkout';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * GET /api/account — wallet for the signed-in player: balance, owned items, loadout and history.
 * Signed out → {signedIn:false} (200) so the client can still show what is available.
 */
export async function GET() {
  const db = getSupabaseAdmin();
  const p = configuredProviders();
  const base = {
    authEnabled: authConfigured(),
    walletEnabled: Boolean(db),
    providers: { xsolla: p.xsolla, stripe: p.stripe, paypal: p.paypal, crypto: p.nowpayments, bank: p.bank },
  };
  const user = await getSessionUser();
  if (!user) return json({ ...base, signedIn: false });
  const isAdmin = isAdminUser(user);
  if (!db) {
    // No service key: the wallet is off, but players may read their own profile (row-level security).
    const own = await getServerSupabase();
    const { data } = own
      ? await own.from('profiles').select('username,display_name,balance,banned_at').eq('user_id', user.id).maybeSingle()
      : { data: null };
    return json({
      ...base, signedIn: true, isAdmin, email: user.email, banned: Boolean(data?.banned_at),
      username: (data?.username as string | null | undefined) ?? user.username ?? null,
      displayName: (data?.display_name as string | null | undefined) ?? null,
      balance: (data?.balance as number | undefined) ?? 0, owned: [], loadout: {}, payments: [], ledger: [],
    });
  }

  try {
    const [profile, owned, payments, ledger] = await Promise.all([
      db.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      db.from('owned_items').select('item_id').eq('user_id', user.id),
      db.from('payments')
        .select('id,provider,provider_ref,pack_id,points,amount_cents,currency,status,provider_status,created_at,paid_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
      db.from('point_ledger')
        .select('id,delta,reason,item_id,payment_id,balance_after,created_at')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
    ]);
    const err = profile.error ?? owned.error ?? payments.error ?? ledger.error;
    if (err) throw new Error(err.message);
    const ownedIds = (owned.data ?? []).map((r) => r.item_id as string);
    return json({
      ...base,
      signedIn: true,
      isAdmin,
      banned: Boolean(profile.data?.banned_at),
      email: user.email,
      username: (profile.data?.username as string | null | undefined) ?? null,
      displayName: (profile.data?.display_name as string | null | undefined) ?? null,
      balance: (profile.data?.balance as number | undefined) ?? 0,
      owned: ownedIds,
      loadout: sanitizeLoadout(profile.data?.loadout, ownedIds),
      // Only bank transfers expose their reference (the player must type it into the transfer).
      payments: (payments.data ?? []).map(({ provider_ref, ...row }) => ({ ...row, reference: row.provider === 'bank' ? provider_ref : null })),
      bankDetails: p.bank ? bankDetails() : null,
      ledger: ledger.data ?? [],
    });
  } catch (e) {
    return errorResponse(e, 'account');
  }
}
