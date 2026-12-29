import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminUser } from './access';

export type AuditTarget = 'player' | 'payment' | 'room' | 'server' | 'team' | 'world' | 'event' | 'shop' | 'report';

/**
 * Append one row to admin_audit. Every state-changing admin action calls this after it
 * succeeds. A failed audit write is logged but does not undo the action (it already happened).
 */
export async function audit(db: SupabaseClient, admin: AdminUser, action: string, target: AuditTarget, targetId: string | null, details: Record<string, unknown> = {}): Promise<void> {
  const { error } = await db.from('admin_audit').insert({
    admin_user: admin.id,
    admin_email: admin.email,
    action: action.slice(0, 40),
    target_type: target,
    target_id: targetId?.slice(0, 80) ?? null,
    details,
  });
  if (error) console.error(`admin audit (${action}) failed:`, error.message);
}
