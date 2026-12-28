import { connection } from 'next/server';
import { cleanHighlights } from '@/lib/highlights';
import { json } from '@/lib/server/http';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/** GET /api/highlights — the badges everybody sees. Without a database there are none. */
export async function GET() {
  await connection();
  const db = getSupabaseAdmin();
  if (!db) return json({ items: {} });
  const { data, error } = await db.from('game_settings').select('value').eq('key', 'highlights').maybeSingle();
  if (error) console.error('highlights:', error.message);
  return json({ items: cleanHighlights(data?.value) });
}
