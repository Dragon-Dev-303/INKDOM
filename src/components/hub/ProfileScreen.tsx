'use client';

import Link from 'next/link';
import { getCharacter } from '@/game/config/characters';
import { useMemo } from 'react';
import FighterFigure from '@/components/modes/FighterFigure';
import { COSMETICS, resolveLoadout, SLOT_LABELS } from '@/game/config/shop';
import { levelProgress, loadCareer } from '@/game/career';
import { MAPS } from '@/game/level/maps';
import { getMode } from '@/game/modes/registry';
import type { MapId } from '@/game/sim/types';
import { useAccount } from '@/lib/account/AccountContext';
import { services } from '@/services';
import { badgesOf, myMatch } from '@/meta/profile';
import type { MeData } from '@/meta/types';
import { fmtDate, fmtDuration, fmtNum, fmtRelative } from './format';
import { useMounted, useNow, useService } from './hooks';
import { Chip, Empty, ErrorNote, FactionBadge, HubPage, Loading, Meter, Panel, RarityChip, Stat } from './ui';

export default function ProfileScreen() {
  const [res] = useService('me', () => services.me());
  return (
    <HubPage featureId="profile" actions={<Link href="/settings" className="btn small">⚙ Settings</Link>}>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <><ErrorNote {...res} from="/profile" /><LocalCareer /></>}
      {res.status === 'ready' && <Profile me={res.data} />}
    </HubPage>
  );
}

/** Matches against the computer are counted in this browser only. */
function LocalCareer() {
  const mounted = useMounted();
  if (!mounted) return null;
  const c = loadCareer();
  const l = levelProgress(c.xp);
  return (
    <Panel title="On this device" icon="💻" className="hub-mt">
      <p className="muted small">Local matches and stories, saved in this browser.</p>
      <Meter label={`Level ${l.level}`} value={l.into} max={l.needed} showValue={`${fmtNum(l.into)} / ${fmtNum(l.needed)} XP`} />
      <div className="hub-stats hub-mt"><Stat label="Matches" value={c.matches} /><Stat label="Wins" value={c.wins} /></div>
    </Panel>
  );
}

function Profile({ me }: { me: MeData }) {
  const { account } = useAccount();
  const now = useNow();
  const s = me.stats;
  const l = levelProgress(s?.xp ?? 0);
  const boss = getCharacter(me.boss?.character);
  const look = account.loadout;
  const cosmetics = useMemo(() => resolveLoadout(look), [look]);
  const owned = COSMETICS.filter((c) => account.owned?.includes(c.id));
  const on = Object.values(account.loadout ?? {});
  const badges = badgesOf(me);
  return (
    <>
      <div className="hub-banner" style={{ ['--fc' as string]: me.team?.color ?? 'var(--attacker)' }}>
        <div className="hub-avatar"><FighterFigure id={boss?.id ?? 'commander'} team="ATTACKER" cosmetics={cosmetics} animate cheer /></div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h2>{me.name}</h2>
          <div className="hub-row" style={{ gap: 8, margin: '4px 0 10px' }}>
            {boss && <Chip tone="accent">{boss.icon} {boss.name}</Chip>}
            {me.team ? <Link href="/team"><FactionBadge faction={me.team} full /></Link> : <Link href="/team" className="small">Find a team</Link>}
            {me.joined_at && <span className="muted small">Joined {fmtDate(me.joined_at)}</span>}
          </div>
          <Meter label={`Level ${l.level}`} value={l.into} max={l.needed} showValue={`${fmtNum(l.into)} / ${fmtNum(l.needed)} XP`} />
        </div>
      </div>

      {s ? (
        <div className="hub-stats hub-mt">
          <Stat label="Rating" value={fmtNum(s.rating)} sub={me.season ? `season rank ${me.season.rank}` : undefined} />
          <Stat label="Online matches" value={s.matches} />
          <Stat label="Won" value={`${Math.round((s.wins / Math.max(1, s.matches)) * 100)}%`} sub={`${s.wins} won · ${s.losses} lost${s.draws ? ` · ${s.draws} draws` : ''}`} />
          <Stat label="Flags taken" value={s.captures} />
          <Stat label="Roofs held" value={s.defences} />
          <Stat label="KOs" value={fmtNum(s.kos)} />
          <Stat label="Best streak" value={s.best_streak} />
          <Stat label="Time played" value={s.seconds >= 3600 ? `${Math.round(s.seconds / 3600)} h` : `${Math.round(s.seconds / 60)} min`} />
        </div>
      ) : <div className="hub-mt"><Empty title="No online matches yet"><Link href="/online">Play your first one</Link>. Your rating starts at 1000.</Empty></div>}

      <div className="hub-grid hub-grid-main hub-mt">
        <Panel title="Recent online matches" icon="🕹">
          {me.matches.length === 0 ? <Empty title="Nothing yet" /> : (
            <div className="hub-table-wrap"><table className="hub-table">
              <thead><tr><th>Result</th><th>Mode</th><th className="hub-hide-sm">Battlefield</th><th className="hub-hide-sm">Against</th><th className="num">KOs</th><th className="num">Length</th><th className="num">When</th></tr></thead>
              <tbody>{me.matches.map((m) => {
                const x = myMatch(m, me.id);
                return (
                  <tr key={m.id}>
                    <td><Chip tone={x.result === 'win' ? 'good' : x.result === 'loss' ? 'bad' : 'neutral'}>{x.result === 'win' ? 'Won' : x.result === 'loss' ? 'Lost' : 'Draw'}</Chip></td>
                    <td>{getMode(m.mode ?? 'siege')?.title ?? m.mode}</td>
                    <td className="hub-hide-sm">{MAPS[m.details?.map as MapId]?.name ?? '—'}</td>
                    <td className="hub-hide-sm">{x.against}</td>
                    <td className="num">{x.kos ?? '—'}</td>
                    <td className="num">{fmtDuration(Number(m.duration_seconds))}</td>
                    <td className="num">{now ? fmtRelative(m.created_at, now) : ''}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </Panel>
        <div className="hub-stack">
          <Panel title="Badges" icon="🎖">{badges.length ? <div className="hub-chips">{badges.map((b) => <Chip key={b.name} title={b.how}><span aria-hidden="true">{b.icon}</span> {b.name}</Chip>)}</div> : <p className="muted small">Win matches, take flags and hold roofs to earn badges.</p>}</Panel>
          <Panel title="Cosmetics" icon="🎨" actions={<Link href="/shop" className="btn small">Shop</Link>}>
            {owned.length === 0 ? <p className="muted small">You own none yet.</p> : (
              <div className="hub-stack" style={{ gap: 6 }}>{owned.map((c) => <div key={c.id} className="hub-slot"><span className="hub-slot-label">{SLOT_LABELS[c.slot]}</span><span style={{ flex: 1 }}>{c.name}</span><RarityChip rarity={c.rarity} />{on.includes(c.id) && <Chip tone="good">On</Chip>}</div>)}</div>
            )}
          </Panel>
          <LocalCareer />
        </div>
      </div>
    </>
  );
}
