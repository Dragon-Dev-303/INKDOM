import type { SupabaseClient } from '@supabase/supabase-js';
import { PAGE_SIZE, UUID_RE } from '@/lib/admin/rules';

/** Helpers for the admin list endpoints. */

export function pageOf(url: URL): { page: number; from: number; to: number } {
  const n = Number.parseInt(url.searchParams.get('page') ?? '0', 10);
  const page = Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : 0;
  return { page, from: page * PAGE_SIZE, to: page * PAGE_SIZE + PAGE_SIZE - 1 };
}

export const isUuid = (s: string) => UUID_RE.test(s);

/** Usernames are [a-z0-9_]: anything else is dropped, so the value is safe inside an ilike pattern. */
export const usernameFragment = (q: string) => q.toLowerCase().replace(/[^a-z0-9_]/g, '').replace(/_/g, '\\_').slice(0, 20);

/**
 * Resolve a free-text player search to user ids: a UUID, an email (exact, via auth.users) or a
 * username fragment. Returns null for "no filter" and [] for "nothing matched".
 */
export async function resolvePlayerQuery(db: SupabaseClient, raw: string | null): Promise<string[] | null> {
  const q = (raw ?? '').trim();
  if (!q) return null;
  if (isUuid(q)) return [q.toLowerCase()];
  if (q.includes('@')) {
    const { data, error } = await db.rpc('admin_find_user_by_email', { p_email: q.slice(0, 320) });
    if (error) throw new Error(`admin_find_user_by_email: ${error.message}`);
    return typeof data === 'string' ? [data] : [];
  }
  const frag = usernameFragment(q);
  if (!frag) return [];
  const { data, error } = await db.from('profiles').select('user_id').ilike('username', `%${frag}%`).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.user_id as string);
}

export interface UserEmailRow { user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null; email_confirmed_at: string | null }

export async function emailsFor(db: SupabaseClient, ids: string[]): Promise<Map<string, UserEmailRow>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db.rpc('admin_user_emails', { p_ids: [...new Set(ids)] });
  if (error) throw new Error(`admin_user_emails: ${error.message}`);
  return new Map(((data ?? []) as UserEmailRow[]).map((r) => [r.user_id, r]));
}

export async function usernamesFor(db: SupabaseClient, ids: (string | null)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (list.length === 0) return new Map();
  const { data, error } = await db.from('profiles').select('user_id,username').in('user_id', list);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r) => [r.user_id as string, (r.username as string | null) ?? '']));
}
