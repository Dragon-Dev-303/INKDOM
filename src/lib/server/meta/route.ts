import { connection } from 'next/server';
import { getSessionUser } from '../auth';
import { rejectIfBanned } from '../bans';
import { errorResponse, json, requireJson } from '../http';
import { limited } from '../rateLimit';
import { getSupabaseAdmin } from '../supabaseAdmin';
import { readJson } from '../validate';
import { RuleError, type Rpc } from './db';

/** Shared frame of the /api/meta routes: sign-in, suspension, rate limit, error answers. */
export const NO_DATABASE = 'This server has no database yet (SUPABASE_SECRET_KEY is not set), so nothing can be saved or loaded here.';

export function metaError(e: unknown, context: string): Response {
  return e instanceof RuleError ? json({ error: e.message, code: e.code }, e.status) : errorResponse(e, context);
}

/** `run` gets null for visitors; with `signedIn` they get 401 instead. */
export async function metaGet(context: string, opts: { signedIn: boolean }, run: (db: Rpc, user: string | null) => Promise<unknown>): Promise<Response> {
  await connection();
  const user = await getSessionUser();
  if (!user && opts.signedIn) return json({ error: 'Sign in to see this.', code: 'signed_out' }, 401);
  const db = getSupabaseAdmin();
  if (!db) return json({ error: NO_DATABASE, code: 'no_database' }, 503);
  try {
    return json(await run(db, user?.id ?? null));
  } catch (e) {
    return metaError(e, `meta ${context}`);
  }
}

export async function metaPost(req: Request, context: string, run: (db: Rpc, user: string, body: Record<string, unknown>) => Promise<unknown>, limit = 40): Promise<Response> {
  const bad = requireJson(req);
  if (bad) return bad;
  const user = await getSessionUser();
  if (!user) return json({ error: 'Sign in first.', code: 'signed_out' }, 401);
  const db = getSupabaseAdmin();
  if (!db) return json({ error: NO_DATABASE, code: 'no_database' }, 503);
  if (await limited(`meta-${context}:${user.id}`, limit, 60_000)) return json({ error: 'That was a bit fast. Wait a minute and try again.' }, 429);
  try {
    const banned = await rejectIfBanned(db, user.id);
    if (banned) return banned;
    return json({ ok: true, ...((await run(db, user.id, await readJson(req, 8_000))) as object) });
  } catch (e) {
    return metaError(e, `meta ${context}`);
  }
}
