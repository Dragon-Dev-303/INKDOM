import { findItem, priceOf } from '@/game/config/shop';
import { rejectIfBanned } from '@/lib/server/bans';
import { errorResponse, json, requireJson, requireUser } from '@/lib/server/http';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { loadCatalog } from '@/lib/server/catalog';
import { limited } from '@/lib/server/rateLimit';
import { readJson } from '@/lib/server/validate';

/** POST /api/shop/buy {itemId} — spend points; the price always comes from the server catalog. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const db = getSupabaseAdmin();
  if (!db) return json({ error: 'Wallet storage is not configured' }, 503);
  if (await limited(`buy:${user.id}`, 30, 60_000)) return json({ error: 'Too many requests' }, 429);
  try {
    const banned = await rejectIfBanned(db, user.id);
    if (banned) return banned;
    const body = await readJson(req, 1_000);
    const item = findItem(body.itemId);
    if (!item) return json({ error: 'Unknown item' }, 400);
    const catalog = await loadCatalog(db);
    if (catalog.hidden.includes(item.id)) return json({ error: 'This item is not for sale at the moment' }, 409);
    const price = priceOf(item, catalog);
    // The price on the player's screen may be old: never charge more than they saw.
    if (typeof body.price === 'number' && body.price < price) return json({ error: `The price changed to ${price} points. Reload the shop to see it.` }, 409);
    const { data, error } = await db.rpc('purchase_item', { p_user_id: user.id, p_item_id: item.id, p_price: price });
    if (error) throw new Error(error.message);
    const row = (Array.isArray(data) ? data[0] : data) as { ok: boolean; error: string | null; balance: number } | undefined;
    if (!row?.ok) {
      if (row?.error === 'already_owned') return json({ error: 'You already own this item', balance: row.balance }, 409);
      if (row?.error === 'insufficient_points') return json({ error: 'Not enough points', balance: row.balance }, 402);
      throw new Error(`purchase_item returned ${JSON.stringify(row)}`);
    }
    return json({ ok: true, itemId: item.id, balance: row.balance });
  } catch (e) {
    return errorResponse(e, 'shop buy');
  }
}
