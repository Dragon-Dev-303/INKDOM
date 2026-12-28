import { cleanHighlights } from '@/lib/highlights';
import { requireAdmin } from '@/lib/server/admin/access';
import { parseHighlights } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { readJson } from '@/lib/server/validate';

const MIGRATION = 'Apply supabase/migrations/20261226000000_admin_stats_settings.sql.';

/** GET /api/admin/highlights — badges on menu tabs, modes and stories. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { data, error } = await gate.db.from('game_settings').select('value,updated_at,updated_by').eq('key', 'highlights').maybeSingle();
  if (error) return json({ error: `Highlights unavailable (${error.message}). ${MIGRATION}` }, 503);
  return json({ items: cleanHighlights(data?.value), updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null });
}

/** POST /api/admin/highlights {items: {"mode:duel": "NEW"}} — replaces all badges. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const items = parseHighlights(await readJson(req, 6_000));
    const { error } = await db.from('game_settings').upsert({ key: 'highlights', value: { items }, updated_at: new Date().toISOString(), updated_by: admin.email });
    if (error) return json({ error: `Not saved (${error.message}). ${MIGRATION}` }, 503);
    await audit(db, admin, 'highlights', 'server', null, { items });
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e, 'admin highlights');
  }
}
