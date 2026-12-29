import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parsePromo } from '@/lib/server/admin/metaActions';
import { isUuid } from '@/lib/server/admin/query';
import { json, requireJson } from '@/lib/server/http';
import { call, RuleError } from '@/lib/server/meta/db';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';

const fail = (e: unknown, context: string) =>
  e instanceof RuleError && e.code === 'not_installed' ? json({ error: 'Promo codes are not switched on yet: apply supabase/migrations/20270103000000_promo_codes.sql.', code: e.code }, 503) : metaError(e, context);

/** GET /api/admin/promos?days=7 — every code with its results. ?id= — players and purchases of one code. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const q = new URL(req.url).searchParams;
  const id = q.get('id');
  const days = Number(q.get('days'));
  try {
    if (id) return isUuid(id) ? json(await call(gate.db, 'admin_promo', { p_id: id })) : json({ error: 'Not found.' }, 404);
    return json({ now: Date.now(), codes: await call(gate.db, 'admin_promos', { p_days: Number.isInteger(days) && days > 0 && days <= 366 ? days : null }) });
  } catch (e) {
    return fail(e, 'admin promos');
  }
}

/** POST /api/admin/promos {id?, code, promoter, percent, months, gift, active} — new code or new terms. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const args = parsePromo(await readJson(req, 2_000));
    const code = await call<string>(db, 'admin_promo_save', args);
    await audit(db, admin, 'promo_save', 'shop', code, args);
    return json({ ok: true, code });
  } catch (e) {
    return fail(e, 'admin promo save');
  }
}
