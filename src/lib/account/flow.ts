import { normalizeUsername, passwordStrength, usernameProblem } from '../usernames';

/**
 * Pure sign-in / sign-up rules shared by the account screen, the auth callback and the tests.
 * No React, no Supabase: everything here is deterministic.
 */

/** Where a player lands after signing in or creating an account: straight into online play. */
export const DEFAULT_AFTER_AUTH = '/online';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Only same-site relative paths are allowed as the post-login destination (no open redirects):
 * rejects absolute URLs, protocol-relative `//host`, backslash tricks and control characters.
 */
export function safeNext(raw: string | null | undefined, fallback = DEFAULT_AFTER_AUTH): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return fallback;
  }
  return raw;
}

/** Adds `auth=signed-in` to a destination so the landing screen can greet the player. */
export function withSignedInFlag(next: string): string {
  return `${next}${next.includes('?') ? '&' : '?'}auth=signed-in`;
}

/** Email links and Google return here; the callback then sends the player on to `next` (the game by default). */
export const callbackHref = (origin: string, next?: string): string => `${origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`;

/** Shown when a new account, or the first visit with it, comes through a VPN or proxy. */
export const VPN_MESSAGE = 'Please turn off your VPN or proxy, then try again. We need to see your real country once, when you join.';

/** `/account` link that brings the player back to `next` afterwards (e.g. an invite link). */
export function accountHref(view: 'signin' | 'signup', next?: string): string {
  const q = new URLSearchParams();
  if (view === 'signup') q.set('view', 'signup');
  if (next && safeNext(next, '') === next) q.set('next', next);
  const s = q.toString();
  return s ? `/account?${s}` : '/account';
}

/**
 * Why an email link could not finish the sign-in:
 * - `error`: the link is broken, already used or expired;
 * - `other-browser`: the link itself was fine (the email is confirmed), but it was opened in a
 *   different browser or device from the one that asked for it, so no session could be started.
 */
export type AuthLinkProblem = 'error' | 'other-browser';

/** Supabase error codes meaning "this browser does not hold the secret the link was made with". */
const OTHER_BROWSER_CODES = new Set(['pkce_code_verifier_not_found', 'bad_code_verifier', 'flow_state_not_found']);

export function authLinkProblem(error: { message?: string; code?: string; name?: string } | null | undefined): AuthLinkProblem {
  if (!error) return 'error';
  if (OTHER_BROWSER_CODES.has(error.code ?? '') || error.name === 'AuthPKCECodeVerifierMissingError') return 'other-browser';
  return /code verifier|code challenge/i.test(error.message ?? '') ? 'other-browser' : 'error';
}

/** Account-screen address explaining a link problem; keeps the destination (e.g. an invite) for the sign-in that follows. */
export function authProblemHref(problem: AuthLinkProblem, next: string): string {
  const q = new URLSearchParams({ auth: problem });
  if (next !== DEFAULT_AFTER_AUTH) q.set('next', next);
  return `/account?${q}`;
}

export function authProblemMessage(problem: AuthLinkProblem, next: string | null): string {
  if (next === '/account/reset') {
    return problem === 'other-browser'
      ? 'Open the reset link in the same browser you asked for it from, or request a new one here.'
      : 'That reset link has already been used or has expired. Please request a new one.';
  }
  return problem === 'other-browser'
    ? 'Your email is confirmed. The link was opened in a different browser, so please sign in here with your email and password.'
    : 'That link has already been used or has expired. If you have confirmed your email, just sign in below.';
}

export function validateSignIn(p: { email: string; password: string }): string | null {
  if (!EMAIL_RE.test(p.email.trim())) return 'Please enter a valid email address.';
  if (!p.password) return 'Please enter your password.';
  return null;
}

export interface SignUpInput {
  username: string;
  email: string;
  password: string;
  confirm: string;
  age: boolean;
  terms: boolean;
  /** Result of the live availability check: false = taken/invalid, null = unknown. */
  nameAvailable?: boolean | null;
  nameProblem?: string | null;
}

/** null when the form can be submitted, otherwise the message to show. Checks run in field order. */
export function validateSignUp(p: SignUpInput): string | null {
  const u = normalizeUsername(p.username);
  const problem = usernameProblem(u) ?? (p.nameAvailable === false ? p.nameProblem ?? 'Username unavailable' : null);
  if (problem) return `Username: ${problem}.`;
  if (!EMAIL_RE.test(p.email.trim())) return 'Please enter a valid email address.';
  if (p.password.length < 8) return 'Password must be at least 8 characters.';
  if (passwordStrength(p.password).score < 2) return 'Please choose a stronger password (mix letters, numbers or symbols).';
  if (p.password !== p.confirm) return 'Passwords do not match.';
  if (!p.age) return 'You must be 13 or older to create an account.';
  if (!p.terms) return 'Please accept the Terms of Service and Privacy Policy.';
  return null;
}

/** Turns Supabase Auth error messages into player-friendly text. */
export function friendlyAuthError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return 'Wrong email or password.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first (check your inbox).';
  if (m.includes('already registered') || m.includes('already been registered')) return 'An account with this email already exists. Sign in instead.';
  if (m.includes('email address not authorized') || m.includes('email_address_not_authorized')) {
    return 'We could not send an email to this address yet (the game is in closed testing). Please ask the team to add your email.';
  }
  if (m.includes('email rate limit')) return 'Too many sign-up emails were sent in the last hour. Please try again later.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a minute and try again.';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'New accounts are switched off right now. Please try again later.';
  if (m.includes('sending') && m.includes('email')) return 'The email could not be sent. Please try again in a few minutes.';
  if (m.includes('is invalid') && m.includes('email')) return 'That email address was not accepted. Please check it, or use another one.';
  if (m.includes('should be different from the old')) return 'The new password must be different from your current one.';
  if (m.includes('provider is not enabled')) return 'Google sign-in is not available right now. Please use your email.';
  if (m.includes('session missing') || m.includes('session_not_found')) return 'Your session has ended. Please sign in again.';
  if (m.includes('fetch') || m.includes('network')) return 'Could not reach the sign-in service. Check your connection and try again.';
  return msg;
}

/** `unconfirmed`: the password was right but the email still has to be confirmed (offer to resend the link). */
export type AuthResult = { ok: true; needsConfirmation?: boolean } | { ok: false; error: string; unconfirmed?: true };

/** Shape of `supabase.auth.signUp` we depend on. */
export interface SignUpResponse {
  data: { user: { identities?: unknown[] | null } | null; session: unknown | null };
  error: { message: string } | null;
}

/** Interprets a sign-up response: errors, "email already used", or whether email confirmation is pending. */
export function interpretSignUp(r: SignUpResponse): AuthResult {
  if (r.error) return { ok: false, error: friendlyAuthError(r.error.message) };
  // Supabase returns a user with no identities when the email is already registered (anti-enumeration).
  if (r.data.user && (r.data.user.identities ?? []).length === 0) return { ok: false, error: 'An account with this email already exists. Sign in instead.' };
  return { ok: true, needsConfirmation: !r.data.session };
}
