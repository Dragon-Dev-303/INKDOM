import type { SupabaseClient } from '@supabase/supabase-js';
import { json } from './http';

/**
 * Suspended accounts (INKDOM_Admin_Plan.md §5.4) can still sign in to read their account page
 * but cannot spend, buy or equip. The game server refuses them separately (server/auth.ts).
 * Before the admin migration is applied the column does not exist: treat that as "not banned".
 */
export async function isBanned(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.from('profiles').select('banned_at').eq('user_id', userId).maybeSingle();
  if (error) return false;
  return Boolean((data as { banned_at?: string | null } | null)?.banned_at);
}

export async function rejectIfBanned(db: SupabaseClient, userId: string): Promise<Response | null> {
  return (await isBanned(db, userId)) ? json({ error: 'This account is suspended.' }, 403) : null;
}
