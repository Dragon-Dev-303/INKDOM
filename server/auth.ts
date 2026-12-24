import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Who is connecting: verified from the Supabase access token sent in `hello`. */
export interface Identity { userId: string; name: string; guest: boolean }

/** `'banned'` = a real account that an admin suspended (INKDOM_Admin_Plan.md §5.4). */
export type VerifyResult = Identity | null | 'banned';

export interface Authenticator { verify(token: string | null): Promise<VerifyResult> }

let admin: SupabaseClient | null | undefined;
function getAdmin(): SupabaseClient | null {
  if (admin !== undefined) return admin;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  admin = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return admin;
}

/**
 * Without SUPABASE_SECRET_KEY: a client that acts as the connecting player (public key + their own
 * token). Supabase still checks the token, and row-level security lets a player read their own profile.
 */
function asPlayer(token: string): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
}

/**
 * Production authenticator: Supabase checks the JWT (`auth.getUser`), the username comes
 * from `profiles`. With `allowGuests` (local development only) a missing/invalid token gets
 * a temporary guest identity so two browser tabs can test without accounts.
 */
export function supabaseAuthenticator(opts: { allowGuests: boolean; db?: () => SupabaseClient | null }): Authenticator {
  const clientFor = (token: string) => (opts.db ? opts.db() : getAdmin() ?? asPlayer(token));
  let guestN = 0;
  const guest = (): Identity => {
    guestN++;
    const id = `guest-${Date.now().toString(36)}-${guestN}`;
    return { userId: id, name: `Guest${(1000 + Math.floor(Math.random() * 9000))}`, guest: true };
  };
  return {
    async verify(token) {
      const sb = token ? clientFor(token) : null;
      if (token && sb) {
        const { data, error } = await sb.auth.getUser(token);
        if (!error && data.user) {
          const { data: p } = await sb.from('profiles').select('username,display_name,banned_at').eq('user_id', data.user.id).maybeSingle();
          if (p?.banned_at) return 'banned';
          const name = (p?.display_name as string | null) || (p?.username as string | null) || data.user.email?.split('@')[0] || 'Player';
          return { userId: data.user.id, name: name.slice(0, 20), guest: false };
        }
      }
      return opts.allowGuests ? guest() : null;
    },
  };
}

/** Test authenticator: the token is the identity ("id:name"). User ids in `banned` are refused. */
export function tokenIsIdentity(banned: ReadonlySet<string> = new Set()): Authenticator {
  return {
    async verify(token) {
      if (!token) return null;
      const [userId, name] = token.split(':');
      if (userId && banned.has(userId)) return 'banned';
      return userId ? { userId, name: name || userId, guest: false } : null;
    },
  };
}

export { getAdmin };
