import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanCatalog, type Catalog } from '@/game/config/shop';
import { cleanEconomy } from '@/meta/economy';
import { cleanSale, saleRuns, type Sale } from '@/meta/sale';

export interface PackOffer { /** The sale running right now. */ sale: Sale | null; /** Extra points this player gets on their next purchase, in %. */ firstBuyPct: number }
/** What the player pays and gets for point packs now. The shop shows it and the checkout charges it. */
export async function loadOffer(db: SupabaseClient, userId: string, now = Date.now()): Promise<PackOffer> {
  const [settings, bought] = await Promise.all([
    db.from('game_settings').select('key,value').in('key', ['sale', 'economy']),
    db.from('payments').select('id,first_bonus_pct').eq('user_id', userId).in('status', ['paid', 'refunded']).limit(1),
  ]);
  // Before migration 20261230000000_first_purchase_bonus.sql nobody could pay the bonus out, so it is not promised.
  const noBonus = bought.error?.code === '42703';
  const error = settings.error ?? (noBonus ? null : bought.error);
  if (error) throw new Error(error.message);
  const value = (key: string) => settings.data?.find((r) => r.key === key)?.value as unknown;
  const sale = cleanSale(value('sale'));
  return { sale: saleRuns(sale, now) ? sale : null, firstBuyPct: noBonus || bought.data?.length ? 0 : cleanEconomy(value('economy')).firstBuyPct };
}

/** Prices and hidden items as set in the admin panel. */
export async function loadCatalog(db: SupabaseClient): Promise<Catalog> {
  const { data, error } = await db.from('game_settings').select('value').eq('key', 'catalog').maybeSingle();
  if (error) console.error('catalog:', error.message);
  return cleanCatalog(data?.value);
}
