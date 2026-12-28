import { findItem } from '@/game/config/shop';
import { MODERATOR_PLAYER_ACTIONS } from '@/lib/admin/rules';
import { requireAdmin, staffRole } from '@/lib/server/admin/access';
import { parsePlayerAction } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { callGameServer } from '@/lib/server/admin/gameServer';
import { isUuid } from '@/lib/server/admin/query';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { getStripe } from '@/lib/server/payments/stripe';
import { readJson } from '@/lib/server/validate';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/admin/players/:id — everything about one player. */
export async function GET(_req: Request, ctx: Ctx) {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  const money = admin.role === 'admin';
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: 'Invalid player id' }, 400);
  try {
    const [authUser, profile, owned, payments, ledger, matches, history] = await Promise.all([
      db.auth.admin.getUserById(id),
      db.from('profiles').select('*').eq('user_id', id).maybeSingle(),
      db.from('owned_items').select('item_id,price_paid,acquired_at').eq('user_id', id).order('acquired_at', { ascending: false }),
      db.from('payments')
        .select('*')
        .eq('user_id', id).order('created_at', { ascending: false }).limit(50),
      db.from('point_ledger').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
      db.from('online_matches').select('*').or(`attacker_user.eq.${id},defender_user.eq.${id},details->players.cs.[{"user":"${id}"}]`).order('created_at', { ascending: false }).limit(20),
      db.from('admin_audit').select('id,created_at,admin_email,action,details').eq('target_type', 'player').eq('target_id', id)
        .order('created_at', { ascending: false }).limit(30),
    ]);
    const u = authUser.data?.user ?? null;
    if (!u && !profile.data) return json({ error: 'Player not found' }, 404);
    const err = profile.error ?? owned.error ?? payments.error ?? ledger.error;
    if (err) throw new Error(err.message);
    return json({
      player: {
        user_id: id,
        email: money ? u?.email ?? null : null,
        email_confirmed: Boolean(u?.email_confirmed_at),
        providers: (u?.identities ?? []).map((i) => i.provider),
        created_at: u?.created_at ?? profile.data?.created_at ?? null,
        last_sign_in_at: u?.last_sign_in_at ?? null,
        auth_banned_until: (u as { banned_until?: string | null } | null)?.banned_until ?? null,
        ...(profile.data ?? {}),
        ...(money ? {} : { balance: null }),
      },
      owned: money ? owned.data ?? [] : [],
      // Moderators see no money.
      payments: money ? payments.data ?? [] : [],
      ledger: money ? ledger.data ?? [] : [],
      role: admin.role,
      matches: matches.error ? [] : matches.data ?? [],
      audit: (history.error ? [] : history.data ?? []).filter((h) => money || (MODERATOR_PLAYER_ACTIONS as readonly string[]).includes(h.action as string)),
      stripeApi: Boolean(getStripe()),
    });
  } catch (e) {
    return errorResponse(e, 'admin player');
  }
}

/** POST /api/admin/players/:id {action, …} — see parsePlayerAction for the actions. */
export async function POST(req: Request, ctx: Ctx) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: 'Invalid player id' }, 400);

  try {
    const a = parsePlayerAction(await readJson(req, 4_000));
    if (admin.role !== 'admin' && !MODERATOR_PLAYER_ACTIONS.includes(a.action)) return json({ error: 'Only admins can do this.' }, 403);
    const { data: user } = await db.auth.admin.getUserById(id);
    if (!user?.user) return json({ error: 'Player not found' }, 404);
    // Moderators cannot act against the people who run the game.
    if (admin.role !== 'admin' && staffRole({ email: user.user.email ?? null, emailConfirmed: true })) return json({ error: 'You cannot do this to an admin or moderator.' }, 403);
    const warnings: string[] = [];

    switch (a.action) {
      case 'adjust_points': {
        const { data, error } = await db.rpc('admin_adjust_points', { p_user_id: id, p_delta: a.delta, p_note: `${a.note} (by ${admin.email})` });
        if (error) throw new Error(`admin_adjust_points: ${error.message}`);
        await audit(db, admin, 'adjust_points', 'player', id, { delta: a.delta, note: a.note, balance: data });
        return json({ ok: true, balance: data });
      }
      case 'grant_item': {
        const { data, error } = await db.rpc('admin_grant_item', { p_user_id: id, p_item_id: a.itemId });
        if (error) throw new Error(`admin_grant_item: ${error.message}`);
        if (!data) return json({ error: 'The player already owns this item' }, 409);
        await audit(db, admin, 'grant_item', 'player', id, { itemId: a.itemId, name: findItem(a.itemId)?.name });
        return json({ ok: true });
      }
      case 'revoke_item': {
        const { data, error } = await db.rpc('admin_revoke_item', { p_user_id: id, p_item_id: a.itemId, p_refund: a.refund });
        if (error) throw new Error(`admin_revoke_item: ${error.message}`);
        const row = (Array.isArray(data) ? data[0] : data) as { revoked: boolean; refunded: number; balance: number } | undefined;
        if (!row?.revoked) return json({ error: 'The player does not own this item' }, 409);
        await audit(db, admin, 'revoke_item', 'player', id, { itemId: a.itemId, refunded: row.refunded });
        return json({ ok: true, refunded: row.refunded, balance: row.balance });
      }
      case 'ban': {
        if (id === admin.id) return json({ error: 'You cannot suspend your own account' }, 400);
        const { error } = await db.from('profiles').upsert({ user_id: id, banned_at: new Date().toISOString(), ban_reason: a.reason, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (error) throw new Error(error.message);
        // Also block sign-in and token refresh in Supabase Auth (~100 years).
        const authBan = await db.auth.admin.updateUserById(id, { ban_duration: '876000h' });
        if (authBan.error) warnings.push(`Sign-in block failed: ${authBan.error.message}`);
        const kick = await callGameServer('/admin/kick', { userId: id, reason: 'This account was suspended.' });
        if (!kick.ok) warnings.push(`Not removed from the game server: ${kick.error}`);
        await audit(db, admin, 'ban', 'player', id, { reason: a.reason });
        return json({ ok: true, warnings });
      }
      case 'unban': {
        const { error } = await db.from('profiles').update({ banned_at: null, ban_reason: null, updated_at: new Date().toISOString() }).eq('user_id', id);
        if (error) throw new Error(error.message);
        const authBan = await db.auth.admin.updateUserById(id, { ban_duration: 'none' });
        if (authBan.error) warnings.push(`Sign-in unblock failed: ${authBan.error.message}`);
        await audit(db, admin, 'unban', 'player', id);
        return json({ ok: true, warnings });
      }
      case 'rename': {
        const taken = await db.from('profiles').select('user_id').eq('username', a.username).neq('user_id', id).maybeSingle();
        if (taken.error) throw new Error(taken.error.message);
        if (taken.data) return json({ error: 'That username is taken' }, 409);
        const before = await db.from('profiles').select('username,display_name').eq('user_id', id).maybeSingle();
        const { error } = await db.from('profiles').update({ username: a.username, display_name: a.displayName, updated_at: new Date().toISOString() }).eq('user_id', id);
        if (error) throw new Error(error.message);
        await audit(db, admin, 'rename', 'player', id, { from: before.data ?? null, to: { username: a.username, display_name: a.displayName } });
        return json({ ok: true });
      }
      case 'kick': {
        const r = await callGameServer<{ kicked: boolean }>('/admin/kick', { userId: id });
        if (!r.ok) return json({ error: r.error }, r.status === 503 ? 503 : 502);
        await audit(db, admin, 'kick', 'player', id, { wasOnline: r.data.kicked });
        return json({ ok: true, kicked: r.data.kicked });
      }
    }
  } catch (e) {
    return errorResponse(e, 'admin player action');
  }
}
