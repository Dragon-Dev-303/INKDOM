import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { toCsv } from '@/lib/server/admin/csv';
import { errorResponse, json } from '@/lib/server/http';

const TABLES = {
  players: { table: 'profiles', columns: ['user_id', 'username', 'display_name', 'balance', 'banned_at', 'ban_reason', 'created_at', 'country'] },
  payments: { table: 'payments', columns: ['id', 'user_id', 'provider', 'provider_ref', 'pack_id', 'points', 'amount_cents', 'currency', 'status', 'created_at', 'paid_at'] },
  matches: { table: 'online_matches', columns: ['id', 'created_at', 'mode', 'room_code', 'attacker_name', 'defender_name', 'winner', 'reason', 'duration_seconds', 'attacker_kos', 'defender_kos', 'disconnects', 'build_version', 'details'] },
  audit: { table: 'admin_audit', columns: ['id', 'created_at', 'admin_email', 'action', 'target_type', 'target_id', 'details'] },
} as const;
const CHUNK = 1000;
const MAX_ROWS = 5000;

/** GET /api/admin/export?what=players|payments|matches|audit — the newest 5000 rows as a CSV file. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  const what = new URL(req.url).searchParams.get('what') ?? '';
  if (!Object.hasOwn(TABLES, what)) return json({ error: 'what must be players, payments, matches or audit' }, 400);
  const { table, columns } = TABLES[what as keyof typeof TABLES];
  try {
    const rows: Record<string, unknown>[] = [];
    while (rows.length < MAX_ROWS) {
      const { data, error } = await db.from(table).select(what === 'players' ? '*' : columns.join(',')).order('created_at', { ascending: false }).range(rows.length, rows.length + CHUNK - 1);
      if (error) throw new Error(error.message);
      const part = (data ?? []) as unknown as Record<string, unknown>[];
      rows.push(...part);
      if (part.length < CHUNK) break;
    }
    await audit(db, admin, 'export', 'server', what, { rows: rows.length });
    // The mark at the start makes Excel read the file as UTF-8.
    return new Response(`\uFEFF${toCsv(columns, rows)}`, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="stikaboom-${what}-${new Date().toISOString().slice(0, 10)}.csv"` },
    });
  } catch (e) {
    return errorResponse(e, 'admin export');
  }
}
