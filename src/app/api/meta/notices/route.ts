import { connection } from 'next/server';
import { json } from '@/lib/server/http';
import { getNotices } from '@/lib/server/meta/handlers';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/** GET /api/meta/notices: the banner over the hub pages. Never fails: without a database there is none. */
export async function GET() {
  await connection();
  const db = getSupabaseAdmin();
  const none = { notice: null, maintenance: null, sale: null, welcome: null };
  if (!db) return json(none);
  return json(await getNotices(db).catch((e: unknown) => { console.error('notices:', e instanceof Error ? e.message : e); return none; }));
}
