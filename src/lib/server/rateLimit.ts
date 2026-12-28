import { getSupabaseAdmin } from './supabaseAdmin';
import { rateLimited } from './validate';

/**
 * Rate limit shared by all server instances (database function `rate_hit`). Without a database, or
 * when it does not answer, the limit of this one instance counts.
 */
export async function limited(key: string, limit: number, windowMs: number): Promise<boolean> {
  if (rateLimited(key, limit, windowMs)) return true;
  const db = getSupabaseAdmin();
  if (!db) return false;
  const { data, error } = await db.rpc('rate_hit', { p_key: key, p_limit: limit, p_seconds: Math.max(1, Math.round(windowMs / 1000)) });
  return !error && data === true;
}
