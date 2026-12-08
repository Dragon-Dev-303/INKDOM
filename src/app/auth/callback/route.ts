import { NextResponse } from 'next/server';
import { safeNext, withSignedInFlag } from '@/lib/account/flow';
import { getServerSupabase } from '@/lib/server/auth';
import { siteUrl } from '@/lib/server/http';

/**
 * GET /auth/callback?code=…&next=/path — finishes email confirmation, magic-link, Google and
 * password-reset flows (PKCE): exchanges the code for a session cookie, then redirects to `next`
 * (same-site paths only; the game's online lobby by default).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const base = siteUrl(req);
  if (!code) return NextResponse.redirect(`${base}/account?auth=error`);
  const supabase = await getServerSupabase();
  if (!supabase) return NextResponse.redirect(`${base}/account?auth=error`);
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${base}/account?auth=error`);
  return NextResponse.redirect(`${base}${withSignedInFlag(next)}`);
}
