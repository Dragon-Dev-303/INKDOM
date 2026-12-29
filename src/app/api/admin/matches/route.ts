import { isModeId } from '@/game/modes/registry';
import { requireAdmin } from '@/lib/server/admin/access';
import { pageOf } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';

/** GET /api/admin/matches?kind=online|playtest&mode=&page= — online results or local playtest logs. */
export async function GET(req: Request) {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db } = gate;
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  const kind = url.searchParams.get('kind') === 'playtest' ? 'playtest' : 'online';
  const mode = url.searchParams.get('mode');
  const online = () => {
    const q = db.from('online_matches').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(from, to);
    return mode && isModeId(mode) ? q.eq('mode', mode) : q;
  };
  try {
    const { data, error, count } = kind === 'online'
      ? await online()
      : await db.from('match_logs')
        .select('id,created_at,session_id,build_version,seed,p1_team,p2_controller,winner,end_reason,duration_seconds,attacker_kos,defender_kos,peak_capture,stuck_events', { count: 'exact' })
        .order('created_at', { ascending: false }).range(from, to);
    if (error) throw new Error(error.message);
    return json({ kind, page, total: count ?? 0, matches: data ?? [] });
  } catch (e) {
    return errorResponse(e, 'admin matches');
  }
}
