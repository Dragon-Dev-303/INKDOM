import { json, requireJson } from '@/lib/server/http';
import { cleanRef } from '@/lib/referral';
import type { CodeInfo } from '@/lib/promo';
import { call } from '@/lib/server/meta/db';
import { metaError, NO_DATABASE } from '@/lib/server/meta/route';
import { limited } from '@/lib/server/rateLimit';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { clientKey, readJson } from '@/lib/server/validate';

/** POST /api/promo {code, visit} — for visitors: is this a code, what does it give; `visit` counts a click on the link. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const db = getSupabaseAdmin();
  if (!db) return json({ error: NO_DATABASE, code: 'no_database' }, 503);
  if (await limited(`promo:${clientKey(req)}`, 30, 60_000)) return json({ error: 'That was a bit fast. Wait a minute and try again.' }, 429);
  try {
    const b = await readJson(req, 500);
    const code = cleanRef(b.code);
    return json(code ? await call<CodeInfo>(db, 'promo_look', { p_code: code, p_visit: b.visit === true }) : { kind: null, gift: 0 });
  } catch (e) {
    return metaError(e, 'promo code');
  }
}
