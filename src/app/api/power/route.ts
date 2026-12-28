import { connection } from 'next/server';
import { cleanPower } from '@/game/config/power';
import { json } from '@/lib/server/http';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/** GET /api/power — strength of fighters and bots set by the admin. Without a database all are normal. */
export async function GET() {
  await connection();
  const db = getSupabaseAdmin();
  if (!db) return json({ items: {} });
  const { data, error } = await db.from('game_settings').select('value').eq('key', 'power').maybeSingle();
  if (error) console.error('power:', error.message);
  return json({ items: cleanPower(data?.value) });
}
