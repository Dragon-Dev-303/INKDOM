'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAccount } from '@/lib/account/AccountContext';
import {
  checkUsername, googleEnabled, resendConfirmation, sendPasswordReset, signInWithEmail, signInWithGoogle, signInWithPassword, signUp, updatePassword,
} from '@/lib/account/api';
import { authProblemMessage, DEFAULT_AFTER_AUTH, EMAIL_RE, safeNext, validateSignIn, validateSignUp, VPN_MESSAGE } from '@/lib/account/flow';
import { lookUpCode, type CodeInfo } from '@/lib/promo';
import { cleanRef, CODE_MAX, loadRef } from '@/lib/referral';
import { normalizeUsername, passwordStrength, usernameProblem } from '@/lib/usernames';
import css from './account.module.css';

type View = 'signin' | 'signup' | 'forgot' | 'magic';
type Msg = { kind: 'info' | 'success' | 'error'; text: string; /** Offers to send the confirmation email to this address again. */ resendTo?: string } | null;

function Notice({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <div className={`notice ${msg.kind}`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</div>;
}

function StrengthMeter({ password }: { password: string }) {
  const s = passwordStrength(password);
  return (
    <>
      <div className={css.meter} aria-hidden>
        {[0, 1, 2, 3].map((i) => <span key={i} className={password && i < Math.max(1, s.score) ? css[`on${s.score}`] : ''} />)}
      </div>
      <div className={`${css.hint} ${s.score >= 3 ? css.ok : css.bad}`}>{password ? `Password strength: ${s.label}` : 'At least 8 characters; mix cases, numbers and symbols for a strong password.'}</div>
    </>
  );
}

/** Sign in · Create account · Forgot password · signed-in account summary (INKDOM_v2_Plan.md §5). */
export default function AccountScreen() {
  const { account, loading, refresh, signOut } = useAccount();
  const router = useRouter();
  const [view, setView] = useState<View>('signin');
  const [msg, setMsg] = useState<Msg>(null);
  /** Shared by all the forms, so switching between them never loses what was typed. */
  const [email, setEmail] = useState('');
  const [google, setGoogle] = useState(false);
  useEffect(() => { void googleEnabled().then(setGoogle); }, []);
  /** Explicit destination from `?next=` (e.g. an invite link); null when the player opened /account directly. */
  const [nextParam, setNextParam] = useState<string | null>(null);
  const next = nextParam ?? DEFAULT_AFTER_AUTH;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const auth = q.get('auth');
    const rawNext = q.get('next');
    /* eslint-disable react-hooks/set-state-in-effect -- reads the URL once after mount */
    if (auth === 'signed-in') setMsg({ kind: 'success', text: 'You are signed in. Welcome to Stikaboom!' });
    else if (auth === 'error' || auth === 'other-browser') {
      // "Other browser" on a sign-up link is good news: the email is confirmed and only the sign-in is left.
      setMsg({ kind: auth === 'error' || rawNext === '/account/reset' ? 'error' : 'info', text: authProblemMessage(auth, rawNext) });
      if (rawNext === '/account/reset') setView('forgot');
    }
    if (q.get('view') === 'signup') setView('signup');
    if (rawNext && !(auth && rawNext === '/account/reset')) setNextParam(safeNext(rawNext));
    /* eslint-enable react-hooks/set-state-in-effect */
    if (auth) {
      q.delete('auth');
      const rest = q.toString();
      window.history.replaceState(null, '', rest ? `${window.location.pathname}?${rest}` : window.location.pathname);
    }
  }, []);

  // Already signed in and sent here with a destination (e.g. from an invite link): go straight on.
  useEffect(() => {
    if (!loading && account.signedIn && nextParam) router.replace(nextParam);
  }, [loading, account.signedIn, nextParam, router]);

  /** After a successful sign-in / sign-up: load the account, then join the game. */
  const enterGame = async () => {
    const a = await refresh();
    if (a.vpn) return setMsg({ kind: 'error', text: VPN_MESSAGE });
    router.push(next);
  };

  if (loading) return <div className={css.wrap}><div className={css.card}><p className="muted">Loading account…</p></div></div>;

  if (account.unreachable) {
    return (
      <div className={css.wrap}><div className={css.card}>
        <h1 className={css.title}>Account</h1>
        <div className="notice error" role="alert">We could not reach the account service. Check your connection and try again.</div>
        <button className="btn primary" onClick={() => void refresh()}>Try again</button>
        <Link className="btn" href="/play">Play local</Link>
      </div></div>
    );
  }

  if (!account.authEnabled) {
    return (
      <div className={css.wrap}><div className={css.card}>
        <h1 className={css.title}>Account</h1>
        <div className="notice">Accounts are not configured on this server yet. Local play is free and needs no account.</div>
        <Link className="btn primary" href="/play">Play local</Link>
      </div></div>
    );
  }

  if (account.signedIn) return <SignedIn msg={msg} onSignOut={async () => { await signOut(); setMsg({ kind: 'info', text: 'Signed out.' }); }} />;

  const go = (v: View, m: Msg = null) => { setView(v); setMsg(m); };
  const form = { setMsg, go, next, email, setEmail };
  return (
    <div className={css.wrap}>
      <div className={css.card}>
        <h1 className={css.title}>{view === 'signup' ? 'Create your account' : view === 'forgot' ? 'Reset password' : view === 'magic' ? 'Email sign-in link' : 'Sign in'}</h1>
        <p className={css.sub}>An account lets you play online, keep your points and cosmetics, and appear on leaderboards. Local play stays free.</p>
        {(view === 'signin' || view === 'signup') && (
          <div className={`segmented ${css.tabs}`} role="tablist">
            <button role="tab" aria-selected={view === 'signin'} className={`btn${view === 'signin' ? ' active' : ''}`} onClick={() => go('signin')}>Sign in</button>
            <button role="tab" aria-selected={view === 'signup'} className={`btn${view === 'signup' ? ' active' : ''}`} onClick={() => go('signup')}>Create account</button>
          </div>
        )}
        <Notice msg={msg} />
        {msg?.resendTo && <ResendButton key={msg.resendTo} email={msg.resendTo} next={next} setMsg={setMsg} />}
        {google && (view === 'signin' || view === 'signup') && <GoogleButton setMsg={setMsg} next={next} />}
        {view === 'signin' && <SignInForm {...form} onDone={enterGame} />}
        {view === 'signup' && <SignUpForm {...form} onDone={enterGame} />}
        {view === 'forgot' && <ForgotForm {...form} />}
        {view === 'magic' && <MagicForm {...form} />}
      </div>
    </div>
  );
}

function GoogleButton({ setMsg, next }: { setMsg: (m: Msg) => void; next: string }) {
  return (
    <>
      <button type="button" className={`btn ${css.google}`} onClick={async () => { const r = await signInWithGoogle(next); if (!r.ok) setMsg({ kind: 'error', text: r.error }); }}>
        Continue with Google
      </button>
      <div className={css.or}><span>or with email</span></div>
    </>
  );
}

function ResendButton({ email, next, setMsg }: { email: string; next: string; setMsg: (m: Msg) => void }) {
  const [busy, setBusy] = useState(false);
  const resend = async () => {
    setBusy(true);
    const r = await resendConfirmation(email, next);
    setBusy(false);
    setMsg(r.ok
      ? { kind: 'success', text: `We sent a new confirmation link to ${email}. It can take a minute; check your spam folder too.`, resendTo: email }
      : { kind: 'error', text: r.error, resendTo: email });
  };
  return <button type="button" className="link" disabled={busy} onClick={() => void resend()}>{busy ? 'Sending…' : 'Send the confirmation email again'}</button>;
}

type FormProps = { setMsg: (m: Msg) => void; go: (v: View, m?: Msg) => void; next: string; email: string; setEmail: (e: string) => void };
type EnterProps = FormProps & { onDone: () => Promise<void> };

function SignInForm({ setMsg, onDone, go, email, setEmail }: EnterProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = validateSignIn({ email, password });
    if (problem) return setMsg({ kind: 'error', text: problem });
    setBusy(true);
    const r = await signInWithPassword(email.trim(), password);
    if (!r.ok) { setBusy(false); return setMsg({ kind: 'error', text: r.error, ...(r.unconfirmed ? { resendTo: email.trim() } : {}) }); }
    setMsg({ kind: 'success', text: 'Signed in. Joining the game…' });
    await onDone();
    setBusy(false);
  };
  return (
    <form className={css.form} onSubmit={submit} noValidate>
      <div className={css.row}><label htmlFor="si-email">Email</label><input id="si-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className={css.row}><label htmlFor="si-pw">Password</label><input id="si-pw" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <div className={css.links}>
        <button type="button" className="link" onClick={() => go('forgot')}>Forgot password?</button>
        <button type="button" className="link" onClick={() => go('magic')}>Email me a sign-in link</button>
      </div>
    </form>
  );
}

function SignUpForm({ setMsg, onDone, go, next, email, setEmail }: EnterProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // The form is only shown in the browser, after the account was loaded.
  const [ref, setRef] = useState(() => loadRef() ?? '');
  const code = cleanRef(ref);
  /** What the typed code is; `for` tells old answers from new ones. */
  const [found, setFound] = useState<{ for: string; info: CodeInfo | null } | null>(null);
  useEffect(() => {
    if (!code) return;
    const id = window.setTimeout(() => void lookUpCode(code).then((info) => setFound({ for: code, info })), 350);
    return () => window.clearTimeout(id);
  }, [code]);
  const info = code && found?.for === code ? found.info : null;
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nameState, setNameState] = useState<{ checking: boolean; available: boolean | null; problem: string | null }>({ checking: false, available: null, problem: null });

  // Debounced live availability check.
  useEffect(() => {
    const u = normalizeUsername(username);
    const local = usernameProblem(u);
    /* eslint-disable react-hooks/set-state-in-effect -- derived validation state for the field */
    if (!u) { setNameState({ checking: false, available: null, problem: null }); return; }
    if (local) { setNameState({ checking: false, available: false, problem: local }); return; }
    setNameState({ checking: true, available: null, problem: null });
    /* eslint-enable react-hooks/set-state-in-effect */
    let stale = false;
    const id = window.setTimeout(async () => {
      const r = await checkUsername(u);
      if (!stale) setNameState({ checking: false, available: r.available, problem: r.problem });
    }, 350);
    return () => { stale = true; window.clearTimeout(id); };
  }, [username]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const u = normalizeUsername(username);
    const problem = validateSignUp({ username: u, email, password, confirm, age, terms, nameAvailable: nameState.available, nameProblem: nameState.problem });
    if (problem) return setMsg({ kind: 'error', text: problem });
    setBusy(true);
    // No answer (null) never stops a sign-up; the database checks the code again.
    const known = code ? info ?? (await lookUpCode(code)) : null;
    if ((ref.trim() && !code) || known?.kind === null) { setBusy(false); return setMsg({ kind: 'error', text: 'We do not know this code. Check the letters, or leave the field empty.' }); }
    const r = await signUp({ email: email.trim(), password, username: u, next, ref: code });
    if (!r.ok) { setBusy(false); return setMsg({ kind: 'error', text: r.error }); }
    if (r.needsConfirmation) {
      go('signin', {
        kind: 'success', resendTo: email.trim(),
        text: `Almost done! We sent a confirmation link to ${email.trim()}. Open it in this browser and you will go straight into the game. If you open it on another device, come back here and sign in.`,
      });
      return;
    }
    setMsg({ kind: 'success', text: `Welcome, ${u}! Your account is ready. Joining the game…` });
    await onDone();
    setBusy(false);
  };

  const nameHint = nameState.checking ? 'Checking…' : nameState.problem ?? (nameState.available ? 'Available ✓' : '3–20 characters: letters, numbers, _');
  return (
    <form className={css.form} onSubmit={submit} noValidate>
      <div className={css.row}>
        <label htmlFor="su-name">Username (shown to other players)</label>
        <input id="su-name" className="input" autoComplete="username" maxLength={20} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} aria-describedby="su-name-hint" />
        <div id="su-name-hint" className={`${css.hint} ${nameState.available ? css.ok : nameState.problem ? css.bad : ''}`}>{nameHint}</div>
      </div>
      <div className={css.row}><label htmlFor="su-email">Email</label><input id="su-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className={css.row}>
        <label htmlFor="su-pw">Password</label>
        <input id="su-pw" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <StrengthMeter password={password} />
      </div>
      <div className={css.row}>
        <label htmlFor="su-pw2">Confirm password</label>
        <input id="su-pw2" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div className={`${css.hint} ${confirm && confirm !== password ? css.bad : css.ok}`}>{confirm ? (confirm === password ? 'Passwords match ✓' : 'Passwords do not match') : ''}</div>
      </div>
      <div className={css.row}>
        <label htmlFor="su-ref">Promo code or friend’s code (optional)</label>
        <input id="su-ref" className="input" autoComplete="off" maxLength={CODE_MAX} value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} aria-describedby="su-ref-hint" />
        <div id="su-ref-hint" className={`${css.hint} ${info ? (info.kind ? css.ok : css.bad) : ''}`} aria-live="polite">{info && (info.kind === null ? 'We do not know this code' : info.kind === 'friend' ? 'Your friend’s code ✓' : info.gift > 0 ? `${info.gift.toLocaleString('en-US')} free points after you confirm your email ✓` : 'Promo code found ✓')}</div>
      </div>
      <label className={css.check}><input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} /> I am 13 years or older.</label>
      <label className={css.check}><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I accept the <Link href="/help#terms">Terms of Service</Link> and <Link href="/help#privacy">Privacy Policy</Link>.</label>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
    </form>
  );
}

function ForgotForm({ setMsg, go, email, setEmail }: FormProps) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setMsg({ kind: 'error', text: 'Please enter a valid email address.' });
    setBusy(true);
    const r = await sendPasswordReset(email.trim());
    setBusy(false);
    // Supabase answers "ok" for unknown emails too, so this never reveals whether an email is registered.
    setMsg(r.ok ? { kind: 'success', text: `If an account exists for ${email.trim()}, a reset link is on its way. Open it in this browser.` } : { kind: 'error', text: r.error });
  };
  return (
    <form className={css.form} onSubmit={submit} noValidate>
      <div className={css.row}><label htmlFor="fp-email">Email</label><input id="fp-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      <div className={css.links}><button type="button" className="link" onClick={() => go('signin')}>← Back to sign in</button></div>
    </form>
  );
}

function MagicForm({ setMsg, go, next, email, setEmail }: FormProps) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setMsg({ kind: 'error', text: 'Please enter a valid email address.' });
    setBusy(true);
    const r = await signInWithEmail(email.trim(), next);
    setBusy(false);
    setMsg(r.ok ? { kind: 'success', text: `Check ${email.trim()} for a sign-in link, and open it in this browser.` } : { kind: 'error', text: r.error });
  };
  return (
    <form className={css.form} onSubmit={submit} noValidate>
      <div className={css.row}><label htmlFor="ml-email">Email</label><input id="ml-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Email me a link'}</button>
      <div className={css.links}><button type="button" className="link" onClick={() => go('signin')}>← Back to sign in</button></div>
    </form>
  );
}

function SignedIn({ msg, onSignOut }: { msg: Msg; onSignOut: () => Promise<void> }) {
  const { account } = useAccount();
  const [pw, setPw] = useState('');
  const [pwMsg, setPwMsg] = useState<Msg>(null);
  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 8 || passwordStrength(pw).score < 2) return setPwMsg({ kind: 'error', text: 'Choose a stronger password (8+ characters, mixed).' });
    const r = await updatePassword(pw);
    setPwMsg(r.ok ? { kind: 'success', text: 'Password updated.' } : { kind: 'error', text: r.error });
    if (r.ok) setPw('');
  };
  return (
    <div className={css.wrap}>
      <div className={css.card}>
        <h1 className={css.title}>{account.username ?? 'Your account'}</h1>
        <p className={css.sub}>Signed in as {account.email}</p>
        <Notice msg={msg} />
        <dl className={css.profile}>
          <dt>Username</dt><dd>{account.username ?? '—'}</dd>
          <dt>Email</dt><dd>{account.email}</dd>
          <dt>Points</dt><dd>◆ {(account.balance ?? 0).toLocaleString('en-US')}</dd>
          <dt>Cosmetics owned</dt><dd>{account.owned?.length ?? 0}</dd>
        </dl>
        <div className={css.actions}>
          <Link className="btn primary" href="/online">Play online</Link>
          <Link className="btn" href="/play">Play local</Link>
          <Link className="btn" href="/shop">Shop</Link>
          <Link className="btn" href="/profile">Profile</Link>
          <Link className="btn" href="/settings">Settings</Link>
        </div>
        <h3>Change password</h3>
        <form className={css.form} onSubmit={change} noValidate>
          <input className="input" type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" />
          {pw && <StrengthMeter password={pw} />}
          <button className="btn" type="submit">Update password</button>
          <Notice msg={pwMsg} />
        </form>
        <div className={css.links} style={{ marginTop: 18 }}>
          <button className="link" onClick={() => void onSignOut()}>Sign out</button>
        </div>
      </div>
    </div>
  );
}
