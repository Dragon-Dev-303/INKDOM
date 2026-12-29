import { getServerSupabase } from '@/lib/server/auth';
import { json } from '@/lib/server/http';
import { limited } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/validate';
import { normalizeUsername, usernameProblem } from '@/lib/usernames';

/** GET /api/account/username?u=name → {available, problem} (live check on the sign-up form). */
export async function GET(req: Request) {
  if (await limited(`uname:${clientKey(req)}`, 60, 60_000)) return json({ error: 'Too many requests' }, 429);
  const raw = new URL(req.url).searchParams.get('u') ?? '';
  const problem = usernameProblem(raw);
  if (problem) return json({ available: false, problem });
  // A yes/no database function open to visitors, so the check needs no service key.
  const db = await getServerSupabase();
  const { data, error } = db ? await db.rpc('username_available', { p_username: normalizeUsername(raw) }) : { data: null, error: null };
  // If the check can't run, sign-up still works (the database keeps names unique).
  if (error || typeof data !== 'boolean') return json({ available: true, problem: null, unchecked: true });
  return json({ available: data, problem: data ? null : 'Already taken' });
}
