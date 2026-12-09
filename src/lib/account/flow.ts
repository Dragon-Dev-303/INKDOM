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

/** `/account` link that brings the player back to `next` afterwards (e.g. an invite link). */
export function accountHref(view: 'signin' | 'signup', next?: string): string {
  const q = new URLSearchParams();
  if (view === 'signup') q.set('view', 'signup');
  if (next && safeNext(next, '') === next) q.set('next', next);
  const s = q.toString();
  return s ? `/account?${s}` : '/account';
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
    return 'We could not send an email to this address yet (the game is in closed testing). Please use Continue with Google, or ask the team to add your email.';
  }
  if (m.includes('email rate limit')) return 'Too many sign-up emails were sent in the last hour. Please try again later or use Continue with Google.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a minute and try again.';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'New accounts are switched off right now. Please try again later.';
  if (m.includes('fetch') || m.includes('network')) return 'Could not reach the sign-in service. Check your connection and try again.';
  return msg;
}

export type AuthResult = { ok: true; needsConfirmation?: boolean } | { ok: false; error: string };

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
