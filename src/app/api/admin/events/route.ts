import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseEvent, parseSeason } from '@/lib/server/admin/metaActions';
import { isUuid } from '@/lib/server/admin/query';
import { json, requireJson } from '@/lib/server/http';
import { call, META_MIGRATION } from '@/lib/server/meta/db';
import { metaError } from '@/lib/server/meta/route';
import { oneOf, readJson, ValidationError } from '@/lib/server/validate';

/** GET /api/admin/events — all seasons, and the events of the last year. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const [seasons, events] = await Promise.all([
    gate.db.from('seasons').select('*').order('number', { ascending: false }),
    gate.db.from('game_events').select('*').order('starts_at', { ascending: false }).limit(200),
  ]);
  const error = seasons.error ?? events.error;
  if (error) return json({ error: `Not available (${error.message}). Apply ${META_MIGRATION}.` }, 503);
  return json({ seasons: seasons.data ?? [], events: events.data ?? [] });
}

/** POST /api/admin/events {action: save_event | delete_event | save_season | close_season | delete_season, …}. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const b = await readJson(req, 6_000);
    const action = oneOf(b.action, 'action', ['save_event', 'delete_event', 'save_season', 'close_season', 'delete_season'])!;
    const ok = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
    const eventId = () => { if (typeof b.id !== 'string' || !isUuid(b.id)) throw new ValidationError('Unknown event'); return b.id; };
    let target = '';
    let details: Record<string, unknown> = {};
    let result: object = {};
    if (action === 'save_event') {
      const e = parseEvent(b);
      if (b.id) { target = eventId(); ok(await db.from('game_events').update(e).eq('id', target)); }
      else { const r = await db.from('game_events').insert(e).select('id').single(); ok(r); target = String(r.data?.id); }
      details = { ...e };
    } else if (action === 'delete_event') {
      target = eventId();
      ok(await db.from('game_events').delete().eq('id', target));
    } else if (action === 'save_season') {
      const s = parseSeason(b);
      const others = await db.from('seasons').select('number,starts_at,ends_at,closed_at').neq('number', s.number);
      ok(others);
      if ((others.data ?? []).some((o) => !o.closed_at && Date.parse(o.starts_at) < Date.parse(s.ends_at) && Date.parse(o.ends_at) > Date.parse(s.starts_at))) throw new ValidationError('Another open season already covers part of that time');
      const old = await db.from('seasons').select('closed_at').eq('number', s.number).maybeSingle();
      ok(old);
      if (old.data?.closed_at) return json({ error: 'This season is closed and cannot be changed.' }, 409);
      ok(await db.from('seasons').upsert(s, { onConflict: 'number' }));
      target = String(s.number); details = { ...s };
    } else {
      const number = Number(b.number);
      if (!Number.isInteger(number)) throw new ValidationError('Unknown season');
      target = String(number);
      if (action === 'close_season') {
        result = await call<object>(db, 'close_season', { p_number: number, p_reset_map: b.resetMap === true });
        details = { ...result, resetMap: b.resetMap === true };
      } else {
        const r = await db.from('seasons').delete().eq('number', number).gt('starts_at', new Date().toISOString()).select('number');
        ok(r);
        if (!r.data?.length) return json({ error: 'Only seasons that have not started can be deleted.' }, 409);
      }
    }
    await audit(db, admin, action, 'event', target, details);
    return json({ ok: true, ...result });
  } catch (e) {
    return metaError(e, 'admin events');
  }
}
