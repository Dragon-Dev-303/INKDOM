'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import FighterFigure from '@/components/modes/FighterFigure';
import { resolveLoadout } from '@/game/config/shop';
import { ATTRIBUTE_IDS, ATTRIBUTE_RULES, attributeBonus, attributeBudget, ATTRIBUTES, allocationTotal, BASE_ATTRIBUTES, fitAllocation, NO_POINTS, type AttributeId } from '@/game/config/attributes';
import { CHARACTERS, getCharacter } from '@/game/config/characters';
import { evadeOf } from '@/game/config/evades';
import { STYLES } from '@/game/config/styles';
import { levelFor, loadCareer } from '@/game/career';
import { signatureOf } from '@/game/combat/signatureMoves';
import { loadAttributes, loadFighter, loadStyle, loadTools, saveAttributes, saveFighter, saveStyle, saveTools } from '@/game/fighterPref';
import type { BossBuild } from '@/meta/boss';
import { useAccount } from '@/lib/account/AccountContext';
import { services } from '@/services';
import { ToolPicker } from '../modes/ToolSelect';
import { useAction, useService } from './hooks';
import { Chip, HubPage, Loading, Meter, Panel, Pips, ResultLine } from './ui';

const local = (): BossBuild => ({ character: loadFighter(), style: loadStyle(), allocation: loadAttributes(), tools: loadTools() });
function store(b: BossBuild): void {
  saveFighter(b.character); saveStyle(b.style); saveAttributes(b.allocation); saveTools(b.tools);
}

export default function BossScreen() {
  const [me] = useService('me', () => services.me());
  const [start, setStart] = useState<{ build: BossBuild; level: number } | null>(null);
  const status = me.status;
  useEffect(() => {
    if (status === 'loading') return;
    const data = me.status === 'ready' ? me.data : null;
    // The boss saved in the account wins: it may come from another device.
    const build = data?.boss ?? local();
    if (data?.boss) store(data.boss);
    setStart({ build, level: Math.max(levelFor(loadCareer().xp), levelFor(data?.stats?.xp ?? 0)) }); // eslint-disable-line react-hooks/set-state-in-effect -- browser storage is read after mount
    // Once per answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  return <HubPage featureId="boss">{start ? <Editor {...start} /> : <Loading />}</HubPage>;
}

function Editor({ build, level }: { build: BossBuild; level: number }) {
  const { account } = useAccount();
  const budget = attributeBudget(level);
  const [b, setB] = useState<BossBuild>({ ...build, allocation: fitAllocation(build.allocation, budget) });
  const [saved, setSaved] = useState(JSON.stringify(b));
  const act = useAction();
  const look = account.signedIn ? account.loadout : null;
  const cosmetics = useMemo(() => resolveLoadout(look), [look]);
  const who = getCharacter(b.character)!;
  const base = BASE_ATTRIBUTES[b.character];
  const left = budget - allocationTotal(b.allocation);
  const special = signatureOf(b.character);
  const evade = evadeOf(b.character);
  const change = (id: AttributeId, d: number) => setB((x) => ({ ...x, allocation: { ...x.allocation, [id]: x.allocation[id] + d } }));
  const save = () => {
    store(b);
    void act.run(async () => { if (account.signedIn) await services.saveBoss(b); }, account.signedIn ? 'Saved in your account.' : 'Saved in this browser. Sign in to have your boss on every device.')
      .then((ok) => ok && setSaved(JSON.stringify(b)));
  };

  return (
    <div className="hub-stack">
      <ResultLine result={act.result} onClose={act.clear} />
      <div className="hub-row spread">
        <span className="muted">This fighter is picked for you before every battle.</span>
        <div className="hub-row">
          <Link href="/shop" className="btn">🎨 Cosmetics</Link>
          <button className="btn primary" disabled={act.busy || saved === JSON.stringify(b)} onClick={save}>{saved === JSON.stringify(b) ? 'Saved' : 'Save boss'}</button>
        </div>
      </div>
      <div className="boss-top">
        <div className="boss-stage" style={{ '--who': who.color } as CSSProperties}>
          <div className="boss-stage-name"><strong>{who.name}</strong><Chip tone="accent">Level {level} · {who.role}</Chip></div>
          <FighterFigure key={`${b.character}-${b.style}`} id={b.character} team="ATTACKER" style={b.style} cosmetics={cosmetics} animate />
        </div>
        <Panel title="Fighter" icon="🎭">
          <div className="fighter-pick" role="radiogroup" aria-label="Fighter type">
            {CHARACTERS.map((c) => (
              <button key={c.id} role="radio" aria-checked={c.id === b.character} className={`hub-card${c.id === b.character ? ' selected' : ''}`} onClick={() => setB({ ...b, character: c.id })}>
                <FighterFigure id={c.id} team="ATTACKER" />
                <strong>{c.name}</strong>
                <span className="muted">{c.role}</span>
                <Pips value={c.difficulty} max={3} label="Difficulty" />
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="hub-grid hub-grid-main">
        <Panel title="Attributes" icon="📊" actions={<button className="btn small" onClick={() => setB({ ...b, allocation: { ...NO_POINTS } })}>Take all back</button>}>
          <div className="hub-row spread" style={{ marginBottom: 6 }}>
            <div className="hub-budget" aria-live="polite">{left} {left === 1 ? 'point' : 'points'} left</div>
            <p className="muted small" style={{ maxWidth: 340, margin: 0 }}>
              For matches where you are the only person: against the computer and in stories. Online everybody has the same values.
              {budget < ATTRIBUTE_RULES.maxBudget && ' Every level brings one more point.'}
            </p>
          </div>
          {ATTRIBUTE_IDS.map((id) => {
            const a = ATTRIBUTES[id];
            const own = b.allocation[id];
            const bonus = Math.round((attributeBonus(id, base[id] + own) - attributeBonus(id, base[id])) * 10) / 10;
            const next = Math.round((attributeBonus(id, base[id] + own + 1) - attributeBonus(id, base[id] + own)) * 10) / 10;
            return (
              <div key={id} className="hub-attr">
                <div className="hub-attr-name"><strong><span aria-hidden="true">{a.icon}</span> {a.label}</strong><span>+{bonus}% {a.effect}</span></div>
                <div className="hub-stepper">
                  <button className="btn" onClick={() => change(id, -1)} disabled={own === 0} aria-label={`One point less for ${a.label}`}>−</button>
                  <output aria-label={`${a.label} points`}>{own}</output>
                  <button className="btn" onClick={() => change(id, 1)} disabled={left <= 0 || own >= ATTRIBUTE_RULES.maxPerAttribute} aria-label={`One point more for ${a.label}`}>+</button>
                </div>
                <Meter label={own >= ATTRIBUTE_RULES.maxPerAttribute ? 'Maximum' : `Next point: +${next}%`} value={own} max={ATTRIBUTE_RULES.maxPerAttribute} showValue="" />
              </div>
            );
          })}
        </Panel>
        <div className="hub-stack">
          <Panel title={who.name} icon={who.icon}>
            <p>{who.tagline}</p>
            <ul className="small" style={{ paddingLeft: 18, lineHeight: 1.6 }}>
              <li><b>{who.passive.name}:</b> {who.passive.text}</li>
              <li><b>{who.badge.name}:</b> {who.badge.text}</li>
              {special && <li><b>{special.name}</b> (down + special): {special.description}</li>}
              <li><b>Dodge:</b> {evade.name}</li>
              <li><b>Weapons:</b> {who.arms.text}</li>
            </ul>
            <Link href="/moves" className="btn small">All moves</Link>
          </Panel>
          <Panel title="Fighting method" icon="🥋">
            <select className="hub-select" aria-label="Fighting method" value={b.style} onChange={(e) => setB({ ...b, style: e.target.value as BossBuild['style'] })}>
              {STYLES.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
            </select>
            <p className="muted small">{STYLES.find((s) => s.id === b.style)?.blurb}</p>
          </Panel>
        </div>
      </div>
      <Panel title="Tools" icon="🎒" actions={<Chip>For modes with a battle shop</Chip>}>
        <ToolPicker tools={b.tools} objective="SIEGE" team="ATTACKER" bots={3} onChange={(tools) => setB({ ...b, tools })} />
      </Panel>
    </div>
  );
}
