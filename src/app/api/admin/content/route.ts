import { cleanCatalog } from '@/game/config/shop';
import { cleanEconomy } from '@/meta/economy';
import { cleanMaintenance, cleanNotice } from '@/meta/notices';
import { cleanSales } from '@/meta/sale';
import { cleanWelcome } from '@/meta/welcome';
import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { callGameServer } from '@/lib/server/admin/gameServer';
import { CONTENT_KEYS, parseContent } from '@/lib/server/admin/metaActions';
import { json, requireJson } from '@/lib/server/http';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';

const MIGRATION = 'Apply supabase/migrations/20261226000000_admin_stats_settings.sql.';

/** GET /api/admin/content — economy numbers, shop prices, welcome gift, banner and planned maintenance. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { data, error } = await gate.db.from('game_settings').select('key,value,updated_at,updated_by').in('key', [...CONTENT_KEYS]);
  if (error) return json({ error: `Not available (${error.message}). ${MIGRATION}` }, 503);
  const gifts = await gate.db.from('welcome_gifts').select('user_id', { count: 'exact', head: true });
  const row = (key: string) => data?.find((r) => r.key === key);
  const saved = Object.fromEntries((data ?? []).map((r) => [r.key, { at: r.updated_at, by: r.updated_by }]));
  return json({ economy: cleanEconomy(row('economy')?.value), catalog: cleanCatalog(row('catalog')?.value), announcement: cleanNotice(row('announcement')?.value), maintenance: cleanMaintenance(row('maintenance')?.value), sales: cleanSales(row('sale')?.value), welcome: cleanWelcome(row('welcome')?.value), gifts: gifts.error ? null : gifts.count ?? 0, now: Date.now(), saved });
}

/** POST /api/admin/content {key, value} — save one of them. The maintenance plan also goes to the game server. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const { key, value } = parseContent(await readJson(req, 8_000));
    const { error } = await db.from('game_settings').upsert({ key, value: value ?? {}, updated_at: new Date().toISOString(), updated_by: admin.email });
    if (error) return json({ error: `Not saved (${error.message}). ${MIGRATION}` }, 503);
    const live = key === 'maintenance' ? await callGameServer('/admin/schedule', { plan: value }) : null;
    await audit(db, admin, key, key === 'catalog' || key === 'sale' ? 'shop' : 'server', null, { value });
    return json({ ok: true, ...(live && !live.ok ? { liveError: live.error } : {}) });
  } catch (e) {
    return metaError(e, 'admin content');
  }
}
