'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { services, ServiceError } from '@/services';
import { lookUpCode } from '../promo';
import { cleanRef, clearRef, isNewVisit, loadInvite, loadRef, saveRef, type Invite } from '../referral';
import { getBrowserSupabase } from '../supabase/browser';
import { fetchAccount, OFFLINE_ACCOUNT, signOut as apiSignOut, type AccountState } from './api';

/**
 * App-wide account state (signed-in user, points, owned items, loadout). Mounted once in the
 * root layout; screens read it with `useAccount()`. Refreshes on Supabase auth changes.
 */
interface AccountCtx {
  account: AccountState;
  loading: boolean;
  refresh: () => Promise<AccountState>;
  setAccount: (a: AccountState) => void;
  signOut: () => Promise<void>;
  /** Came with the link of a friend or a promoter. */
  invite: Invite | null;
}

const Ctx = createContext<AccountCtx>({
  account: OFFLINE_ACCOUNT, loading: true, refresh: async () => OFFLINE_ACCOUNT, setAccount: () => {}, signOut: async () => {}, invite: null,
});

export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountState>(OFFLINE_ACCOUNT);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const a = await fetchAccount();
    // A failed request says nothing about the player: keep what we knew rather than signing them out on screen.
    setAccount((prev) => (a.unreachable && prev.signedIn ? prev : a));
    setLoading(false);
    return a;
  }, []);

  useEffect(() => {
    void refresh(); // eslint-disable-line react-hooks/set-state-in-effect -- initial fetch of the external account state
    const sb = getBrowserSupabase();
    const sub = sb?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') void refresh();
    });
    return () => sub?.data.subscription.unsubscribe();
  }, [refresh]);

  // Invite links work on every page. The code is kept until there is an account to connect it to;
  // sign-up by email sends it along already, sign-in with Google or a link needs this.
  const [invite, setInvite] = useState<Invite | null>(null);
  useEffect(() => {
    const code = cleanRef(new URLSearchParams(window.location.search).get('ref'));
    const known = loadInvite();
    const visit = code !== null && isNewVisit(code);
    const now: Invite | null = code && known?.code !== code ? { code, info: null } : known;
    if (!now) return;
    if (code) saveRef(now.code, now.info); // a new visit starts the 30 days again
    // Asked every time, so a code that was changed or switched off meanwhile promises nothing.
    void lookUpCode(now.code, visit).then((info) => {
      // Signed in meanwhile: the code is used up and must not come back.
      if (info && loadRef() === now.code) saveRef(now.code, info);
      setInvite({ code: now.code, info: info ?? now.info });
    });
  }, []);
  const { signedIn } = account;
  useEffect(() => {
    const code = signedIn ? loadRef() : null;
    if (!code) return;
    // "Not a new member" and "unknown code" are final answers; only a failed connection is tried again later.
    void services.claimRef(code).then(clearRef, (e: unknown) => { if (e instanceof ServiceError && ['code_unknown', 'own_code', 'not_new'].includes(e.code)) clearRef(); });
  }, [signedIn]);

  const signOut = useCallback(async () => {
    await apiSignOut();
    await refresh();
  }, [refresh]);

  const value = useMemo(() => ({ account, loading, refresh, setAccount, signOut, invite }), [account, loading, refresh, signOut, invite]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAccount = () => useContext(Ctx);
