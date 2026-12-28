import { BUILD_VERSION } from '@/game/config/tuning';
import { requireAdmin } from '@/lib/server/admin/access';
import { callGameServer, gameServerAdminConfigured } from '@/lib/server/admin/gameServer';
import { authConfigured } from '@/lib/server/auth';
import { errorResponse, json } from '@/lib/server/http';
import { nowPaymentsConfigured } from '@/lib/server/payments/nowpayments';
import { stripeConfigured } from '@/lib/server/payments/stripe';
import { META_MIGRATION } from '@/lib/server/meta/db';
import { getSupabase } from '@/lib/server/supabase';

/** GET /api/admin/overview — dashboard: key numbers, playtest summary, configuration, live server. */
export async function GET() {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const [overview, playtest, server, reports] = await Promise.all([
      db.rpc('admin_overview'),
      db.from('playtest_summary').select('*').maybeSingle(),
      callGameServer('/admin/state'),
      db.from('player_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    ]);
    const warnings: string[] = [];
    if (overview.error) warnings.push(`Numbers unavailable (${overview.error.message}). Apply supabase/migrations/20261208000000_admin.sql.`);
    if (playtest.error) warnings.push(`Playtest summary unavailable (${playtest.error.message}).`);
    if (!server.ok) warnings.push(server.error);
    if (reports.error) warnings.push(`Reports, teams, territory and events are not available. Apply ${META_MIGRATION}.`);
    return json({
      openReports: reports.count ?? 0,
      version: BUILD_VERSION,
      // Moderators see no money.
      numbers: overview.error || admin.role !== 'admin' ? null : overview.data,
      playtest: playtest.error ? null : playtest.data,
      config: {
        storage: Boolean(getSupabase()),
        auth: authConfigured(),
        wallet: true,
        stripe: stripeConfigured(),
        crypto: nowPaymentsConfigured(),
        gameServerAdmin: gameServerAdminConfigured(),
      },
      server: server.ok ? server.data : null,
      warnings,
    });
  } catch (e) {
    return errorResponse(e, 'admin overview');
  }
}
