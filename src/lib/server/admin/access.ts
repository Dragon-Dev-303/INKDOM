import { getSessionUser, type SessionUser } from '../auth';
import { json } from '../http';
import { getSupabaseAdmin } from '../supabaseAdmin';

/**
 * Who may use the admin panel (INKDOM_Admin_Plan.md §3). The allow-list lives in the server
 * env `ADMIN_EMAILS` (comma separated), never in the database, so no SQL or API bug can
 * promote a player. The account must also have a confirmed email: otherwise anybody could
 * sign up with an admin's address on a project with email confirmation turned off.
 */
export function parseAdminEmails(raw: string | undefined): Set<string> {
  return new Set((raw ?? '').split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')));
}

export function isAdminUser(user: Pick<SessionUser, 'email' | 'emailConfirmed'> | null, allow = parseAdminEmails(process.env.ADMIN_EMAILS)): boolean {
  if (!user?.email || !user.emailConfirmed) return false;
  return allow.has(user.email.trim().toLowerCase());
}

export interface AdminUser extends SessionUser { email: string }

/** The signed-in admin, or null (not signed in, or not on the list). */
export async function getAdminUser(): Promise<AdminUser | null> {
  const user = await getSessionUser();
  return user && isAdminUser(user) ? (user as AdminUser) : null;
}

/**
 * Gate for every /api/admin route. Returns the admin and the service-role client, or a response:
 * 401 signed out · 404 not an admin (the panel does not advertise itself) · 503 storage missing.
 */
export async function requireAdmin(): Promise<{ admin: AdminUser; db: NonNullable<ReturnType<typeof getSupabaseAdmin>> } | Response> {
  const user = await getSessionUser();
  if (!user) return json({ error: 'Sign in required' }, 401);
  if (!isAdminUser(user)) return json({ error: 'Not found' }, 404);
  const db = getSupabaseAdmin();
  if (!db) return json({ error: 'SUPABASE_SECRET_KEY is not configured' }, 503);
  return { admin: user as AdminUser, db };
}
