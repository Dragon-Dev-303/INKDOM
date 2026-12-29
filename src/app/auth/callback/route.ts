import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { authLinkProblem, authProblemHref, safeNext, withSignedInFlag } from '@/lib/account/flow';
import { getServerSupabase } from '@/lib/server/auth';
import { siteUrl } from '@/lib/server/http';

const EMAIL_TYPES: readonly EmailOtpType[] = ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email'];
const isLocal = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

/** The public address; in local development, whichever port the dev server really runs on. */
function baseUrl(req: Request): string {
  const site = siteUrl(req);
  return isLocal(site) && isLocal(req.url) ? new URL(req.url).origin : site;
}

/**
 * GET /auth/callback — finishes email confirmation, magic-link, Google and password-reset flows,
 * then redirects to `next` (same-site paths only; the game's online lobby by default).
 * - `?code=…` (PKCE, the default emails and Google): only works in the browser that asked for it.
 * - `?token_hash=…&type=…`: works in any browser or device; needs the email templates in docs/PAYMENTS.md §2.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = EMAIL_TYPES.find((t) => t === url.searchParams.get('type'));
  const next = safeNext(url.searchParams.get('next'));
  const base = baseUrl(req);
  const failed = (error?: Parameters<typeof authLinkProblem>[0]) => NextResponse.redirect(`${base}${authProblemHref(authLinkProblem(error), next)}`);

  const supabase = await getServerSupabase();
  if (!supabase || (!code && !(tokenHash && type))) return failed();
  try {
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! });
    if (error) return failed(error);
  } catch (e) {
    console.error('auth callback:', e instanceof Error ? e.message : e);
    return failed();
  }
  return NextResponse.redirect(`${base}${withSignedInFlag(next)}`);
}
