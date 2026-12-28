import { getSessionUser, type SessionUser } from '../auth';
import { json } from '../http';
import type { StaffRole } from '@/lib/admin/rules';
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

/** Moderators keep order: they see players, matches and reports, and may kick and suspend. No money, no settings. */
export function staffRole(user: Pick<SessionUser, 'email' | 'emailConfirmed'> | null, moderators = parseAdminEmails(process.env.MODERATOR_EMAILS)): StaffRole | null {
  if (isAdminUser(user)) return 'admin';
  return isAdminUser(user, moderators) ? 'moderator' : null;
}

export interface AdminUser extends SessionUser { email: string; role: StaffRole }

/** The signed-in admin or moderator, or null (not signed in, or on neither list). */
export async function getStaffUser(): Promise<AdminUser | null> {
  const user = await getSessionUser();
  const role = staffRole(user);
  return user && role ? ({ ...user, role } as AdminUser) : null;
}

/**
 * Gate for every /api/admin route. Returns the admin and the service-role client, or a response:
 * 401 signed out · 404 not on a list (the panel does not advertise itself) · 403 a moderator where
 * only admins may go (the default) · 503 storage missing.
 */
export async function requireAdmin(least: StaffRole = 'admin'): Promise<{ admin: AdminUser; db: NonNullable<ReturnType<typeof getSupabaseAdmin>> } | Response> {
  const user = await getSessionUser();
  if (!user) return json({ error: 'Sign in required' }, 401);
  const role = staffRole(user);
  if (!role) return json({ error: 'Not found' }, 404);
  if (least === 'admin' && role !== 'admin') return json({ error: 'Only admins can do this.' }, 403);
  const db = getSupabaseAdmin();
  if (!db) return json({ error: 'SUPABASE_SECRET_KEY is not configured' }, 503);
  return { admin: { ...user, role } as AdminUser, db };
}
