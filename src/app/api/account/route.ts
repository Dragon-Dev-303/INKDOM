import { sanitizeLoadout } from '@/game/config/shop';
import { staffRole } from '@/lib/server/admin/access';
import { authConfigured, getServerSupabase, getSessionUser } from '@/lib/server/auth';
import { errorResponse, json } from '@/lib/server/http';
import { bankDetails } from '@/lib/server/payments/bank';
import { configuredProviders } from '@/lib/server/payments/checkout';
import { loadCatalog, loadOffer } from '@/lib/server/catalog';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { visitIsNews } from '@/lib/country';
import { checkVisit } from '@/lib/server/visit';

/**
 * GET /api/account — wallet for the signed-in player: balance, owned items, loadout and history.
 * Signed out → {signedIn:false} (200) so the client can still show what is available.
 */
export async function GET(req: Request) {
  const db = getSupabaseAdmin();
  const p = configuredProviders();
  const base = {
    authEnabled: authConfigured(),
    walletEnabled: Boolean(db),
    providers: { xsolla: p.xsolla, stripe: p.stripe, paypal: p.paypal, crypto: p.nowpayments, bank: p.bank },
  };
  const user = await getSessionUser();
  if (!user) return json({ ...base, signedIn: false });
  const isAdmin = staffRole(user) !== null;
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
    const [profile, owned, payments, ledger, catalog, offer] = await Promise.all([
      db.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      db.from('owned_items').select('item_id').eq('user_id', user.id),
      db.from('payments')
        .select('*')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
      db.from('point_ledger')
        .select('*')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
      loadCatalog(db),
      loadOffer(db, user.id),
    ]);
    const err = profile.error ?? owned.error ?? payments.error ?? ledger.error;
    if (err) throw new Error(err.message);
    // The first visit decides the country, so it must not come through a VPN. Staff are never kept out.
    const first = Boolean(profile.data && 'country' in profile.data && !profile.data.country);
    const { country, vpn } = first ? await checkVisit(req) : { country: null, vpn: false };
    if (vpn && !isAdmin) return json({ ...base, signedIn: false, vpn: true });
    if (visitIsNews(profile.data, country, Date.now())) {
      const { error } = await db.rpc('note_visit', { p_user: user.id, p_country: country });
      if (error) console.error('note_visit', error.message); // never in the way of the account page
    }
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
      catalog,
      sale: offer.sale,
      firstBuyPct: offer.firstBuyPct,
      loadout: sanitizeLoadout(profile.data?.loadout, ownedIds),
      // Only bank transfers expose their reference (the player must type it into the transfer).
      payments: (payments.data ?? []).map((y) => ({
        id: y.id, provider: y.provider, pack_id: y.pack_id, points: y.points, bonus_points: y.bonus_points ?? 0, amount_cents: y.amount_cents, currency: y.currency, status: y.status,
        provider_status: y.provider_status, created_at: y.created_at, paid_at: y.paid_at, reference: y.provider === 'bank' ? y.provider_ref : null,
      })),
      bankDetails: p.bank ? bankDetails() : null,
      ledger: (ledger.data ?? []).map((l) => ({
        id: l.id, delta: l.delta, reason: l.reason, item_id: l.item_id, payment_id: l.payment_id, balance_after: l.balance_after, created_at: l.created_at,
        // Notes of admin adjustments are internal; rewards and team payments explain themselves with theirs.
        note: l.reason === 'reward' || l.reason === 'team' || l.reason === 'spend' ? l.note ?? null : null,
      })),
    });
  } catch (e) {
    return errorResponse(e, 'account');
  }
}
