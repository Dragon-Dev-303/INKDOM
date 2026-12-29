'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAccount } from '@/lib/account/AccountContext';
import { accountHref } from '@/lib/account/flow';
import { REPORT_REASONS } from '@/lib/reportReasons';
import { services } from '@/services';
import { useAction } from './hooks';
import { HubPage, Panel, ResultLine } from './ui';

const FAQ: { q: string; a: ReactNode }[] = [
  { q: 'How do I win a siege?', a: 'Attackers win by holding the rooftop flag for 8 seconds with no defender in the zone. Defenders win when the time runs out. Every other mode explains its rules before the battle.' },
  { q: 'I am new. Where do I start?', a: <>With the five short lessons in <Link href="/tutorial">Training</Link>.</> },
  { q: 'Can I change the keys?', a: <>Yes, in <Link href="/settings">Settings → Controls</Link>.</> },
  { q: 'Does buying points make me stronger?', a: 'No. Points buy looks, teams and private worlds. Online everybody fights with the same values.' },
  { q: 'What do the boss attributes do?', a: <>They count in matches against the computer. You get more of them with every level. See the <Link href="/boss">boss editor</Link>.</> },
  { q: 'How does the world map work?', a: <>Teams attack buildings and keep them. The city has 30 buildings; a team with 16 of them governs it. Buildings earn points for the team every day. See the <Link href="/world">map</Link>.</> },
  { q: 'Why can I not attack a building right now?', a: 'Owned buildings can only be attacked at one time each week, so nobody has to guard them around the clock. After a capture they are protected for a while.' },
  { q: 'Can I play without an account?', a: <>Yes, everything on one computer. You need an <Link href="/account">account</Link> for online matches, teams, points and messages.</> },
];

export default function HelpScreen() {
  const { account, loading } = useAccount();
  const act = useAction();
  const [f, setF] = useState<{ name: string; reason: string; details: string }>({ name: '', reason: REPORT_REASONS[0], details: '' });
  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('report');
    if (name) setF((x) => ({ ...x, name: name.slice(0, 40) })); // eslint-disable-line react-hooks/set-state-in-effect -- link from a message
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void act.run(() => services.report(f.name, f.reason, f.details), 'Thank you. A moderator will look at it.').then((ok) => ok && setF({ ...f, name: '', details: '' }));
  };
  return (
    <HubPage featureId="help">
      <div className="hub-grid hub-grid-main">
        <Panel title="Questions and answers" icon="❓">
          <div className="hub-faq">{FAQ.map((x) => <details key={x.q}><summary>{x.q}</summary><div>{x.a}</div></details>)}</div>
        </Panel>
        <div className="hub-stack">
          <Panel title="Report a player" icon="🚩">
            <ResultLine result={act.result} onClose={act.clear} />
            {!account.signedIn && !loading ? <p>Please <Link href={accountHref('signin', '/help')}>sign in</Link> to report somebody, so we can follow it up.</p> : (
              <form onSubmit={submit}>
                <div className="hub-field"><label htmlFor="rep-name">Username</label><input id="rep-name" className="hub-input" required minLength={2} maxLength={40} autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
                <div className="hub-field"><label htmlFor="rep-reason">Reason</label><select id="rep-reason" className="hub-select" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}>{REPORT_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
                <div className="hub-field"><label htmlFor="rep-details">What happened?</label><textarea id="rep-details" className="hub-textarea" maxLength={1000} placeholder="Match, time and what you saw" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></div>
                <button className="btn primary" disabled={act.busy || loading}>Send report</button>
              </form>
            )}
          </Panel>
          <Panel title="Found a bug, or have an idea?" icon="✉">
            <p className="small">Choose <strong>Give feedback</strong> on the results screen after a local match. It goes straight to the team.</p>
            <Link href="/play" className="btn small">Play a match</Link>
          </Panel>
        </div>
      </div>
    </HubPage>
  );
}
