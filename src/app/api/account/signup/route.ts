import { callbackHref, EMAIL_RE, interpretSignUp, VPN_MESSAGE } from '@/lib/account/flow';
import { cleanRef } from '@/lib/referral';
import { getServerSupabase } from '@/lib/server/auth';
import { errorResponse, json, requireJson, siteUrl } from '@/lib/server/http';
import { limited } from '@/lib/server/rateLimit';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { clientKey, readJson, str, ValidationError } from '@/lib/server/validate';
import { checkVisit } from '@/lib/server/visit';
import { normalizeUsername, usernameProblem } from '@/lib/usernames';

/**
 * POST /api/account/signup {email, password, username, next?, ref?} → AuthResult.
 * Runs here and not in the browser, so that the country is known from the first moment (many players
 * never come back to confirm their email) and nobody signs up through a VPN or proxy.
 * The cookies set here are the ones the browser client and /auth/callback read.
 */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  if (await limited(`signup:${clientKey(req)}`, 20, 3_600_000)) return json({ error: 'Too many attempts. Please try again later.' }, 429);
  try {
    const body = await readJson(req, 4_000);
    const email = str(body.email, 'Email', 254, { required: true });
    if (!EMAIL_RE.test(email)) throw new ValidationError('Please enter a valid email address.');
    // Not through str(): spaces around a password belong to it.
    const password = body.password;
    if (typeof password !== 'string' || !password || password.length > 200) throw new ValidationError('Please enter a password.');
    const username = normalizeUsername(str(body.username, 'Username', 40, { required: true }));
    const problem = usernameProblem(username);
    if (problem) throw new ValidationError(`Username: ${problem}.`);
    const ref = cleanRef(str(body.ref, 'Code', 40));

    const supabase = await getServerSupabase();
    if (!supabase) return json({ error: 'Accounts are not configured on this server.' }, 503);
    const visit = await checkVisit(req);
    if (visit.vpn) return json({ error: VPN_MESSAGE }, 403);

    const r = await supabase.auth.signUp({
      email, password,
      // The confirmation email's link signs the player in and drops them into the game. It must open on the
      // address the player is on now; Supabase only accepts the addresses on its redirect list.
      options: {
        emailRedirectTo: callbackHref(req.headers.get('origin') ?? siteUrl(req), str(body.next, 'Next', 500)),
        data: { username, display_name: username, ...(ref ? { ref } : {}) },
      },
    });
    const result = interpretSignUp(r);
    if (!result.ok) return json({ error: result.error }, 400);
    const db = getSupabaseAdmin();
    if (db && visit.country && r.data.user) {
      const { error } = await db.from('profiles').update({ country: visit.country }).eq('user_id', r.data.user.id).is('country', null);
      if (error) console.error('signup country:', error.message); // the first signed-in visit tries again
    }
    return json(result);
  } catch (e) {
    return errorResponse(e, 'signup');
  }
}
