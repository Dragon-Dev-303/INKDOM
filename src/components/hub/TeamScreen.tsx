'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { getCharacter } from '@/game/config/characters';
import { levelFor } from '@/game/career';
import { useAccount } from '@/lib/account/AccountContext';
import { senderName } from '@/lib/brand';
import { can, EMBLEMS, MAX_ROSTER, PERMISSIONS, rankOf, ROLES, TEAM_COLORS, teamProblem, type TeamForm, type TeamLook, type TeamPermission, type TeamRole } from '@/meta/team';
import type { RelationKind, TeamData, TeamView } from '@/meta/types';
import { services, type DiplomacyStep } from '@/services';
import { ConfirmDialog, type ConfirmProps } from './ConfirmDialog';
import { fmtDateTime, fmtNum, fmtRelative } from './format';
import { useAction, useNow, useService } from './hooks';
import { Tabs } from './Tabs';
import { Chip, type ChipTone, Empty, ErrorNote, FactionBadge, HubPage, Loading, Panel, ResultLine, Stat } from './ui';

type Tab = 'roster' | 'alliances' | 'treasury' | 'log' | 'roles';
const TAB_IDS: readonly Tab[] = ['roster', 'alliances', 'treasury', 'log', 'roles'];
const RELATION: Record<RelationKind, { label: string; tone: ChipTone; icon: string }> = {
  alliance: { label: 'Alliance', tone: 'good', icon: '🤝' }, ceasefire: { label: 'Ceasefire', tone: 'info', icon: '🕊' }, war: { label: 'At war', tone: 'bad', icon: '⚔' }, cooldown: { label: 'Pause after a broken agreement', tone: 'warn', icon: '⏳' },
};
/** Runs a request and shows the outcome; `ask` puts a question in front of it. */
type Act = (job: () => Promise<unknown>, done: string) => Promise<boolean>;
type Ask = (d: Omit<ConfirmProps, 'onClose' | 'onConfirm'> & { job: () => Promise<unknown>; done: string }) => void;

export default function TeamScreen() {
  const [res, reload] = useService('team', () => services.team());
  const { refresh } = useAccount();
  const action = useAction();
  const [question, setQuestion] = useState<Parameters<Ask>[0] | null>(null);
  if (res.status !== 'ready') return <HubPage featureId="team">{res.status === 'loading' ? <Loading /> : <ErrorNote {...res} from="/team" />}</HubPage>;
  const act: Act = async (job, done) => {
    const ok = await action.run(job, done);
    if (ok) { reload(); void refresh(); }
    return ok;
  };
  return (
    <HubPage featureId="team">
      <div className="hub-stack">
        <ResultLine result={action.result} onClose={action.clear} />
        {res.data.team ? <MyTeam data={res.data} t={res.data.team} act={act} ask={setQuestion} busy={action.busy} /> : <NoTeam data={res.data} act={act} busy={action.busy} />}
      </div>
      {question && (
        <ConfirmDialog {...question} onClose={() => setQuestion(null)}
          onConfirm={async () => { const err = await question.job().then(() => null, (e: Error) => e.message); if (!err) void act(async () => {}, question.done); return err; }} />
      )}
    </HubPage>
  );
}

function LookFields({ look, onChange }: { look: TeamLook; onChange: (l: TeamLook) => void }) {
  const colours = (key: 'color' | 'secondary', label: string) => (
    <div className="hub-field">
      <span className="hub-label">{label}</span>
      <div className="hub-chips" role="radiogroup" aria-label={label}>
        {TEAM_COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={look[key] === c} aria-label={c} className={`hub-swatch${look[key] === c ? ' on' : ''}`} style={{ background: c }} onClick={() => onChange({ ...look, [key]: c })} />)}
      </div>
    </div>
  );
  return (
    <>
      <div className="hub-field">
        <span className="hub-label">Emblem</span>
        <div className="hub-chips" role="radiogroup" aria-label="Emblem">
          {EMBLEMS.map((e) => <button key={e} type="button" role="radio" aria-checked={look.emblem === e} className={`btn small${look.emblem === e ? ' active' : ''}`} onClick={() => onChange({ ...look, emblem: e })}>{e}</button>)}
        </div>
      </div>
      {colours('color', 'Colour')}
      {colours('secondary', 'Second colour')}
      <div className="hub-field"><label htmlFor="team-motto">Motto</label><input id="team-motto" className="hub-input" maxLength={80} value={look.motto} onChange={(e) => onChange({ ...look, motto: e.target.value })} /></div>
    </>
  );
}

function NoTeam({ data, act, busy }: { data: TeamData; act: Act; busy: boolean }) {
  const { account } = useAccount();
  const [f, setF] = useState<TeamForm>({ name: '', tag: '', emblem: EMBLEMS[0], color: TEAM_COLORS[0], secondary: TEAM_COLORS[2], motto: '' });
  const problem = f.name || f.tag ? teamProblem(f) : null;
  const balance = account.balance ?? 0;
  const poor = balance < data.teamCost;
  const create = (e: FormEvent) => { e.preventDefault(); void act(() => services.createTeam(f), `${f.name} is founded. Invite your first members.`); };
  return (
    <div className="hub-grid hub-grid-main">
      <Panel title="Create a team" icon="✚">
        <form onSubmit={create}>
          <div className="hub-row" style={{ alignItems: 'flex-start' }}>
            <div className="hub-field" style={{ flex: 2, minWidth: 180 }}><label htmlFor="team-name">Name</label><input id="team-name" className="hub-input" required maxLength={24} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="hub-field" style={{ width: 110 }}><label htmlFor="team-tag">Tag</label><input id="team-tag" className="hub-input" required maxLength={4} value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value.toUpperCase() })} placeholder="CRQ" /></div>
          </div>
          <LookFields look={f} onChange={(l) => setF({ ...f, ...l })} />
          {f.name && <p>Preview: <FactionBadge faction={{ ...f, tag: f.tag || '…' }} full /> <FactionBadge faction={{ ...f, tag: f.tag || '…' }} /></p>}
          {problem && <p className="muted small" role="status">{problem}</p>}
          <div className="hub-row">
            <button className="btn primary" disabled={busy || poor || !!teamProblem(f)}>Create for ◆ {fmtNum(data.teamCost)}</button>
            <span className="muted small">You have ◆ {fmtNum(balance)}. {poor && <>Collect the daily reward on the <Link href="/">hub</Link>, or get points in the <Link href="/shop">shop</Link>.</>}</span>
          </div>
        </form>
      </Panel>
      <div className="hub-stack">
        <Panel title="Invitations" icon="📨">
          {data.invites.length === 0 ? <Empty title="No invitations">Ask the leader of a team to invite you by your username{account.username ? <>: <b>{account.username}</b></> : ''}.</Empty> : (
            <div className="hub-stack" style={{ gap: 8 }}>
              {data.invites.map((i) => (
                <div key={i.id} className="hub-card">
                  <FactionBadge faction={i} full />
                  <span className="muted small">{i.members}/{MAX_ROSTER} bosses · from {i.by}</span>
                  <div className="hub-row">
                    <button className="btn small primary" disabled={busy} onClick={() => void act(() => services.answerInvite(i.id, true), `Welcome to ${i.name}.`)}>Join</button>
                    <button className="btn small" disabled={busy} onClick={() => void act(() => services.answerInvite(i.id, false), 'Invitation declined.')}>Decline</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Good to know" icon="ℹ">
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            <li>A team has up to ten bosses and shares one treasury.</li>
            <li>Together you capture buildings on the <Link href="/world">world map</Link>; they earn points every day.</li>
            <li>New small teams are protected at first.</li>
            <li>A team never makes you stronger in a fight.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function MyTeam({ data, t, act, ask, busy }: { data: TeamData; t: TeamView; act: Act; ask: Ask; busy: boolean }) {
  const [tab, setTab] = useState<Tab>('roster');
  const now = useNow();
  const me = t.roster.find((m) => m.you)!;
  const f = t.faction;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (q && TAB_IDS.includes(q)) setTab(q); // eslint-disable-line react-hooks/set-state-in-effect -- the link in a message opens a tab
  }, []);
  const props = { data, t, act, ask, busy, now, role: me.role };
  const offers = t.relations.filter((r) => r.pending && !r.mine).length;
  return (
    <>
      <div className="hub-banner" style={{ '--fc': f.color, '--fc2': f.secondary } as CSSProperties}>
        <div className="hub-emblem" aria-hidden="true">{f.emblem}</div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h2>{f.name} <span className="muted" style={{ fontSize: 16 }}>[{f.tag}]</span></h2>
          {f.motto && <p style={{ margin: '4px 0 8px', fontStyle: 'italic' }}>“{f.motto}”</p>}
          <div className="hub-chips">
            <Chip>👥 {t.roster.length}/{MAX_ROSTER} bosses</Chip>
            <Chip>🏢 {t.held} {t.held === 1 ? 'building' : 'buildings'}</Chip>
            <Chip>🏙 {t.cities} {t.cities === 1 ? 'city' : 'cities'} governed</Chip>
          </div>
        </div>
        <Stat label="Treasury" value={`◆ ${fmtNum(t.treasury)}`} sub={`+${fmtNum(Math.max(0, t.income - t.upkeep))} a day`} />
      </div>

      {t.sieges.map((s) => {
        const attack = s.attacker === f.id || !(s.defender === f.id || data.team?.relations.some((r) => r.kind === 'alliance' && r.faction === s.defender));
        return (
          <div key={s.id} className="notice error hub-row spread" role="status">
            <span>⚔ <Link href={`/world/building/${s.building_id}`}>{s.building}</Link>: {s.attacker === f.id ? 'your attack' : s.defender === f.id ? 'you are under attack' : 'an ally needs help'} ({s.status === 'playing' ? 'fighting' : 'getting ready'})</span>
            <Link className="btn small primary" href={`/online?siege=${s.id}`}>{attack ? 'Join the attack' : 'Defend'}</Link>
          </div>
        );
      })}

      <Tabs<Tab> label="Team sections" value={tab} onChange={setTab} tabs={[
        { id: 'roster', label: 'Members', badge: `${t.roster.length}/${MAX_ROSTER}` }, { id: 'alliances', label: 'Alliances', badge: offers || undefined }, { id: 'treasury', label: 'Treasury' }, { id: 'log', label: 'What happened' }, { id: 'roles', label: 'Roles' },
      ]}>
        {tab === 'roster' && <Roster {...props} />}
        {tab === 'alliances' && <Alliances {...props} />}
        {tab === 'treasury' && <Treasury {...props} />}
        {tab === 'log' && (t.log.length === 0 ? <Empty title="Nothing yet">Sieges, new members and agreements show up here.</Empty> : (
          <ul className="hub-timeline">
            {t.log.map((l) => (
              <li key={l.id} style={{ '--dot': l.kind === 'siege-won' || l.kind === 'defended' ? 'var(--good)' : l.kind === 'siege-lost' || l.kind === 'building-lost' ? 'var(--danger)' : 'var(--info)' } as CSSProperties}>
                <div className="hub-row" style={{ gap: 8 }}><strong>{l.building_id ? <Link href={`/world/building/${l.building_id}`}>{l.summary}</Link> : l.summary}</strong>{l.points > 0 && <Chip tone="good">+{l.points} ◆</Chip>}</div>
                <div className="muted small">{fmtDateTime(l.created_at)}</div>
              </li>
            ))}
          </ul>
        ))}
        {tab === 'roles' && (
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>May</th>{ROLES.map((r) => <th key={r.id} className="num">{r.label}</th>)}</tr></thead>
              <tbody>
                {(Object.keys(PERMISSIONS) as TeamPermission[]).map((p) => (
                  <tr key={p}><td>{PERMISSIONS[p].label}</td>{ROLES.map((r) => <td key={r.id} className="num">{can(r.id, p) ? <span className="hub-perm-yes" aria-label="yes">✓</span> : <span className="hub-perm-no" aria-label="no">—</span>}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tabs>
    </>
  );
}

interface TabProps { data: TeamData; t: TeamView; act: Act; ask: Ask; busy: boolean; now: number; role: TeamRole }

function Roster({ t, act, ask, busy, now, role }: TabProps) {
  const [name, setName] = useState('');
  const [post, setPost] = useState({ subject: '', body: '' });
  const [look, setLook] = useState<TeamLook | null>(null);
  const full = t.roster.length >= MAX_ROSTER;
  return (
    <div className="hub-stack">
      {can(role, 'invite') && (
        <form className="hub-row" onSubmit={(e) => { e.preventDefault(); void act(() => services.invite(name), `${name} is invited.`).then((ok) => ok && setName('')); }}>
          <input className="hub-input" style={{ maxWidth: 240 }} required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} aria-label="Username to invite" placeholder="Username" disabled={full} />
          <button className="btn primary" disabled={busy || full}>Invite</button>
          {full && <span className="muted small">All ten places are taken.</span>}
        </form>
      )}
      {t.invited.length > 0 && (
        <div className="hub-chips">Invited: {t.invited.map((i) => (
          <Chip key={i.id}>{i.name} {can(role, 'invite') && <button className="link small" onClick={() => void act(() => services.cancelInvite(i.id), 'Invitation taken back.')} aria-label={`Take back the invitation of ${i.name}`}>✕</button>}</Chip>
        ))}</div>
      )}
      <div className="hub-roster">
        {t.roster.map((m) => {
          const c = getCharacter(m.character);
          const below = !m.you && can(role, 'manageRoles') && rankOf(m.role) < rankOf(role);
          return (
            <div key={m.id} className={`hub-card${m.you ? ' selected' : ''}`}>
              <span className="hub-card-title"><span>{m.name}{m.you ? ' (you)' : ''}</span>
                <Chip tone={m.role === 'founder' ? 'accent' : rankOf(m.role) >= 3 ? 'info' : 'neutral'}>{ROLES.find((r) => r.id === m.role)?.label}</Chip></span>
              <span className="muted">{c ? `${c.icon} ${c.name} · ` : ''}Level {levelFor(m.xp)} · Rating {m.rating}</span>
              <span className="muted">Gave ◆ {fmtNum(m.contribution)} · {m.last_match && now ? `last online match ${fmtRelative(m.last_match, now)}` : 'no online match yet'}</span>
              {below && (
                <div className="hub-row">
                  <select className="hub-select" style={{ width: 'auto' }} aria-label={`Role of ${m.name}`} value={m.role} disabled={busy}
                    onChange={(e) => { const r = e.target.value as TeamRole; if (r === 'founder') ask({ danger: true, title: `Hand the team over to ${m.name}?`, confirmLabel: 'Hand it over', effect: 'They become the founder and you become a co-leader. Only they can give it back.', job: () => services.setRole(m.id, r), done: `${m.name} leads the team now.` }); else void act(() => services.setRole(m.id, r), `${m.name} is now ${r}.`); }}>
                    {ROLES.filter((r) => r.rank < rankOf(role) || (role === 'founder' && r.id === 'founder')).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                  <button className="btn small" onClick={() => ask({ danger: true, title: `Remove ${m.name}?`, confirmLabel: 'Remove', effect: 'They leave the team right away. Points they gave stay in the treasury.', job: () => services.removeMember(m.id), done: `${m.name} was removed.` })}>Remove</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {can(role, 'announce') && (
        <Panel title="Write to everybody" icon="📣">
          <form onSubmit={(e) => { e.preventDefault(); void act(() => services.announce(post.subject, post.body), 'Sent to the inbox of every member.').then((ok) => ok && setPost({ subject: '', body: '' })); }}>
            <div className="hub-field"><label htmlFor="ann-s">Subject</label><input id="ann-s" className="hub-input" required maxLength={100} value={post.subject} onChange={(e) => setPost({ ...post, subject: e.target.value })} /></div>
            <div className="hub-field"><label htmlFor="ann-b">Text</label><textarea id="ann-b" className="hub-textarea" required maxLength={2000} value={post.body} onChange={(e) => setPost({ ...post, body: e.target.value })} /></div>
            <button className="btn" disabled={busy}>Send</button>
          </form>
        </Panel>
      )}
      {rankOf(role) >= 4 && (look ? (
        <Panel title="Look of the team" icon="🎨">
          <LookFields look={look} onChange={setLook} />
          <div className="hub-row"><button className="btn primary" disabled={busy} onClick={() => void act(() => services.editTeam(look), 'Saved.').then((ok) => ok && setLook(null))}>Save</button><button className="btn" onClick={() => setLook(null)}>Cancel</button></div>
        </Panel>
      ) : <div><button className="btn small" onClick={() => setLook({ emblem: t.faction.emblem, color: t.faction.color, secondary: t.faction.secondary, motto: t.faction.motto })}>Change emblem, colours and motto</button></div>)}
      <div className="hub-row">
        {role !== 'founder' && <button className="btn small" onClick={() => ask({ danger: true, title: 'Leave the team?', confirmLabel: 'Leave', effect: 'You can only come back with a new invitation. Points you gave stay in the treasury.', job: services.leaveTeam, done: 'You left the team.' })}>Leave the team</button>}
        {role === 'founder' && <button className="btn small adm-danger" onClick={() => ask({ danger: true, title: `Close ${t.faction.name} for good?`, confirmLabel: 'Close the team', effect: `All ${t.roster.length} members lose their team, ${t.held} buildings become free, and the ${fmtNum(t.treasury)} points in the treasury are gone. This cannot be undone.`, job: services.disbandTeam, done: 'The team is closed.' })}>Close the team</button>}
      </div>
    </div>
  );
}

function Alliances({ data, t, act, ask, busy, now, role }: TabProps) {
  const [other, setOther] = useState('');
  const may = can(role, 'diplomacy');
  const name = (id: string) => data.factions.find((f) => f.id === id)?.name ?? 'that team';
  const step = (id: string, s: DiplomacyStep, done: string) => void act(() => services.diplomacy(id, s), done);
  const known = new Set(t.relations.map((r) => r.faction));
  const free = data.factions.filter((f) => f.id !== t.faction.id && !known.has(f.id));
  return (
    <div className="hub-stack">
      {t.relations.length === 0 && <Empty title="No agreements yet">Allies help each other in sieges. During a ceasefire nobody attacks.</Empty>}
      <div className="hub-auto-grid">
        {t.relations.map((r) => (
          <div key={r.faction} className="hub-card">
            <span className="hub-card-title"><FactionBadge faction={data.factions.find((f) => f.id === r.faction)} full />{r.kind && <Chip tone={RELATION[r.kind].tone}>{RELATION[r.kind].icon} {RELATION[r.kind].label}</Chip>}</span>
            <span className="muted small">{r.kind && now > 0 && <>Since {fmtRelative(r.since, now)}{r.expires_at && <> · ends {fmtRelative(r.expires_at, now)}</>} · </>}trust {r.reputation > 0 ? '+' : ''}{r.reputation}</span>
            {r.pending && <span>{r.mine ? 'You offered' : 'They offer'} {r.pending === 'alliance' ? 'an alliance' : 'a ceasefire'}.</span>}
            {may && (
              <div className="hub-row">
                {r.pending && !r.mine && <button className="btn small primary" disabled={busy} onClick={() => step(r.faction, 'accept', 'Agreed.')}>Accept</button>}
                {r.pending && <button className="btn small" disabled={busy} onClick={() => step(r.faction, 'decline', r.mine ? 'Offer withdrawn.' : 'Offer declined.')}>{r.mine ? 'Withdraw' : 'Decline'}</button>}
                {(r.kind === 'alliance' || r.kind === 'ceasefire') && <button className="btn small" onClick={() => ask({ danger: true, title: `End the ${r.kind} with ${name(r.faction)}?`, confirmLabel: 'End it', effect: 'They are told right away. For a while neither of you can attack the other or make a new agreement, and their trust in you drops.', job: () => services.diplomacy(r.faction, 'peace'), done: 'The agreement is over.' })}>End it</button>}
                {r.kind === 'war' && <button className="btn small" disabled={busy} onClick={() => step(r.faction, 'peace', 'The war is over.')}>Make peace</button>}
                {r.kind === 'war' && !r.pending && <button className="btn small" disabled={busy} onClick={() => step(r.faction, 'offer-ceasefire', 'Ceasefire offered.')}>Offer a ceasefire</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {may ? free.length > 0 && (
        <Panel title="New agreement" icon="🤝">
          <div className="hub-row">
            <select className="hub-select" style={{ maxWidth: 280 }} aria-label="Team" value={other} onChange={(e) => setOther(e.target.value)}><option value="">Choose a team…</option>{free.map((f) => <option key={f.id} value={f.id}>[{f.tag}] {f.name}</option>)}</select>
            <button className="btn" disabled={!other || busy} onClick={() => { step(other, 'offer-alliance', `Alliance offered to ${name(other)}.`); setOther(''); }}>Offer an alliance</button>
            <button className="btn" disabled={!other || busy} onClick={() => { step(other, 'offer-ceasefire', `Ceasefire offered to ${name(other)}.`); setOther(''); }}>Offer a ceasefire</button>
            <button className="btn" disabled={!other || busy} onClick={() => ask({ danger: true, title: `Declare war on ${name(other)}?`, confirmLabel: 'Declare war', effect: 'Everybody in their team is told. Attacking does not need a declaration; this only makes your intentions clear.', job: () => services.diplomacy(other, 'war'), done: 'War is declared.' })}>Declare war</button>
          </div>
        </Panel>
      ) : <p className="muted small">The founder and co-leaders make agreements.</p>}
    </div>
  );
}

function Treasury({ t, act, busy, now }: TabProps) {
  const { account } = useAccount();
  const [points, setPoints] = useState('');
  const n = Number(points);
  const ok = Number.isInteger(n) && n > 0 && n <= (account.balance ?? 0);
  return (
    <div className="hub-stack">
      <div className="hub-stats"><Stat label="In the treasury" value={`◆ ${fmtNum(t.treasury)}`} /><Stat label="Income a day" value={`+${fmtNum(t.income)}`} sub="from buildings" /><Stat label="Upkeep a day" value={`−${fmtNum(t.upkeep)}`} sub="for higher defences" /></div>
      <form className="hub-row" onSubmit={(e) => { e.preventDefault(); void act(() => services.deposit(n), `You gave ${fmtNum(n)} points to the team.`).then((done) => done && setPoints('')); }}>
        <input className="hub-input" style={{ width: 130 }} inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value.replace(/\D/g, ''))} aria-label="Points to give" placeholder="Points" />
        <button className="btn" disabled={!ok || busy}>Give to the team</button>
        <span className="muted small">You have ◆ {fmtNum(account.balance ?? 0)}. Points given to the team cannot be taken back.</span>
      </form>
      <p className="muted small">The treasury pays for defences, repairs, garrison bots and city wonders. Spend it on the page of a building or city.</p>
      {t.entries.length > 0 && (
        <div className="hub-table-wrap"><table className="hub-table">
          <thead><tr><th>When</th><th>What</th><th className="hub-hide-sm">By</th><th className="num">Points</th></tr></thead>
          <tbody>{t.entries.map((e) => <tr key={e.id}><td>{now ? fmtRelative(e.created_at, now) : ''}</td><td>{e.reason}</td><td className="hub-hide-sm">{senderName(e.by_name)}</td><td className={`num ${e.delta >= 0 ? 'hub-up' : 'hub-down'}`}>{e.delta >= 0 ? '+' : ''}{fmtNum(e.delta)}</td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}
