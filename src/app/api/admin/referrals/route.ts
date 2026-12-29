import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseReferralAction } from '@/lib/server/admin/metaActions';
import { pageOf } from '@/lib/server/admin/query';
import { json, requireJson } from '@/lib/server/http';
import { call } from '@/lib/server/meta/db';
import { loadEconomy } from '@/lib/server/meta/handlers';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';
import { PAGE_SIZE } from '@/lib/admin/rules';

/** GET /api/admin/referrals?status=owed&page= — invited members and what their friends earned. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const url = new URL(req.url);
  const { page, from } = pageOf(url);
  const status = url.searchParams.get('status');
  try {
    const [data, e] = await Promise.all([
      call<object>(gate.db, 'admin_referrals', { p_status: status && ['joined', 'paid', 'owed', 'sent', 'cancelled'].includes(status) ? status : null, p_from: from, p_limit: PAGE_SIZE }), loadEconomy(gate.db)]);
    return json({ page, percent: e.referralPct, cash: e.referralCash === 1, holdDays: e.referralHoldDays, now: Date.now(), ...data });
  } catch (e) {
    return metaError(e, 'admin referrals');
  }
}

/** POST /api/admin/referrals {member, action: sent | cancel, note} — for rewards in money. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const a = parseReferralAction(await readJson(req, 2_000));
    await call(db, 'admin_referral', { p_member: a.member, p_action: a.action, p_note: a.note });
    await audit(db, admin, `referral_${a.action}`, 'player', a.member, { note: a.note });
    return json({ ok: true });
  } catch (e) {
    return metaError(e, 'admin referral action');
  }
}
