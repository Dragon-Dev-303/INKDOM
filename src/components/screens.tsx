'use client';

import { STYLES } from '@/game/config/styles';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { controlLabels, DEFAULT_BINDINGS, type SchemeId } from '@/game/config/controls';
import { formatInputs, listMoveDocs } from '@/game/combat/movelist';
import { SHOP, TOOLS } from '@/game/config/tools';
import { PREP, TRAPS } from '@/game/config/traps';
import { BUILD_VERSION, TUNING } from '@/game/config/tuning';
import { DEFAULT_SETTINGS, type Settings } from '@/game/settings';
import type { FeedbackPayload } from '@/lib/api';
import { modesByCategory } from '@/game/modes/registry';

/** Keyboard navigation for menus: arrows move focus, Esc goes back, first button autofocuses. */
export function MenuCard({ children, onBack, narrow, overlay }: { children: ReactNode; onBack?: () => void; narrow?: boolean; overlay?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>('button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onBack) { e.preventDefault(); onBack(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA' || (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range')) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>('button:not([disabled]), input, textarea'));
      const idx = items.indexOf(document.activeElement as HTMLElement);
      if (idx < 0) return;
      e.preventDefault();
      const next = items[(idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
      next.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);
  return (
    <div className={`screen${overlay ? ' overlay' : ''}`}>
      <div ref={ref} className={`card${narrow ? ' narrow' : ''}`}>{children}</div>
    </div>
  );
}

// ---------------- Home ----------------
export function HomeScreen(props: {
  onPlay: () => void; onHowTo: () => void; onSettings: () => void; onFeedback: () => void; onShop: () => void; touchOnly: boolean;
  account: { signedIn: boolean; email?: string | null; balance?: number; authEnabled: boolean };
}) {
  const a = props.account;
  return (
    <MenuCard narrow>
      {a.authEnabled && (
        <button className="account-chip" onClick={props.onShop} title={a.signedIn ? 'Open the shop' : 'Sign in'}>
          {a.signedIn ? <>◆ {(a.balance ?? 0).toLocaleString('en-US')} <span className="muted">· {a.email}</span></> : 'Sign in'}
        </button>
      )}
      <h1 className="title"><span className="atk">STIKA</span><span className="def">BOOM</span></h1>
      <p className="subtitle">Beta</p>
      {props.touchOnly && <div className="notice">This beta needs a desktop keyboard (two players share one keyboard).</div>}
      <div className="menu">
        <button className="btn primary" onClick={props.onPlay} data-autofocus>GAME MODES</button>
        <button className="btn" onClick={props.onShop}>SHOP</button>
        <button className="btn" onClick={props.onHowTo}>HOW TO PLAY</button>
        <button className="btn" onClick={props.onSettings}>SETTINGS</button>
      </div>
      <div className="footer-line">
        <button className="link" onClick={props.onFeedback}>Give feedback</button>
        <span>v{BUILD_VERSION}</span>
      </div>
    </MenuCard>
  );
}

// ---------------- How to play ----------------
function KeyTable({ scheme }: { scheme: SchemeId }) {
  const L = controlLabels(DEFAULT_BINDINGS[scheme]);
  const rows: [string, string][] = [
    ['Move', L.move], ['Jump (tap) / climb (hold)', L.jumpClimb], ['Crouch / go down', L.down],
    ['Punch', L.punch], ['Kick', L.kick], ['Heavy', L.heavy], ['Weapon / elbow', L.weapon], ['Special (energy)', L.special],
    ['Block (hold, + down = low)', L.block], ['Dodge', L.dodge], ['Squad command', L.command], ['Call a bot', L.addBot], ['Next bot type', L.nextBot], ['Repair the building (hold, siege defenders)', L.repair], ['Grab / throw / push over an object (sieges)', L.grab], ['Battle shop', L.shop], ['Use tool', L.useTool], ['Next tool', L.nextTool], ['Change gear (method, weapon, gun, bare hands)', L.gear],
  ];
  return (
    <table className="keys">
      <tbody>
        {rows.map(([a, k]) => (
          <tr key={a}><td>{a}</td><td><kbd>{k}</kbd></td></tr>
        ))}
      </tbody>
    </table>
  );
}

const COMBO_IDS = ['flip_over', 'leapfrog', 'meteor', 'rear_uppercut', 'roundhouse', 'power_straight', 'elbow', 'spin_backfist', 'low_kick', 'side_kick', 'lunge_punch', 'knee', 'back_kick', 'crouch_uppercut', 'sweep', 'axe_kick', 'tornado_kick', 'kick_360', 'kick_540', 'kick_720', 'kick_hurricane', 'kick_wheel', 'kick_hook'];

function ComboTable() {
  const docs = listMoveDocs().filter((d) => COMBO_IDS.includes(d.id));
  return (
    <table className="keys">
      <tbody>
        {docs.map((d) => (
          <tr key={d.id}><td>{d.name}{d.requires ? <span className="muted small"> ({d.requires})</span> : null}</td><td><kbd>{formatInputs(d.inputs, DEFAULT_BINDINGS.solo)}</kbd></td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function HowToContent() {
  return (
    <>
      <h3>Game modes</h3>
      <ul className="tips">
        {modesByCategory().map((c) => (
          <li key={c.category}>
            <strong>{c.title}</strong>: {c.modes.map((m) => m.title).join(', ')}.
          </li>
        ))}
        <li><strong>Deathmatch</strong> modes score KOs; the first team to the score limit wins, the leader wins at time-out, a tie is a draw.</li>
        <li><strong>Capture the Flag</strong>: touch the enemy flag to carry it, bring it to your own base while your flag is home. A KO drops it; touching your dropped flag returns it (it also returns by itself after {TUNING.modes.ctf.returnSeconds} s).</li>
        <li><strong>Territory</strong>: stand alone in a zone for {TUNING.modes.territory.captureSeconds} s to take it. Each zone you hold scores {TUNING.modes.territory.pointsPerSecond} point per second. Two teams in a zone freeze it.</li>
        <li>Each mode&apos;s briefing lists its rules, battlefields, durations and XP rewards. Ranked modes add XP to your career level.</li>
      </ul>
      <h3>Fighting methods</h3>
      <ul className="tips">{STYLES.map((s) => <li key={s.id}>{s.icon} <strong>{s.name}</strong>: {s.blurb}</li>)}</ul>
      <h3>Building Siege</h3>
      <p>
        <strong style={{ color: 'var(--attacker)' }}>▲ Attackers</strong> start in the street. Break the front door, then take the building floor by
        floor: the door to the next floor stays locked until every defender on this one is dead, and then it can be smashed. Stand in the rooftop flag zone. Hold it with <strong>no defender inside</strong> for {TUNING.match.captureSeconds} seconds to win.
        <br />
        <strong style={{ color: 'var(--defender)' }}>■ Defenders</strong> guard every floor, their boss on floor 4. They have the keys to every door, and a
        fallen defender returns on the floor above the fight. Stop the capture until the{' '}
        {Math.floor(TUNING.match.timerSeconds / 60)}:00 timer runs out. A defender in the zone pauses the capture. An empty zone slowly loses progress.
        <br />
        <strong>Room objects:</strong> press <kbd>{controlLabels(DEFAULT_BINDINGS.solo).grab}</kbd> next to a chair, plant, TV or crate to lift it, and again to throw it. Push bookcases, fridges and other tall furniture over onto enemies. Barrels explode.
        <br />
        <strong>Arrivals:</strong> a truck brings the attackers into the street, a helicopter drops the defending boss and called bots on the roof.
        <br />
        <strong>Damage and repair:</strong> swings, bullets and rockets wreck walls, windows and furniture. The more a floor is wrecked, the easier its door breaks.
        Defenders hold <kbd>{controlLabels(DEFAULT_BINDINGS.solo).repair}</kbd> next to the damage to mend it, doors too. A door that is already broken stays broken.
      </p>
      <p>
        <strong>Ropes and ladders:</strong> every floor has one, leading through a hatch to the floor above. Hold up to climb, hold down at the top to go back.
        Players do not have to break the door first, but only their Special Forces bots can follow; other bots keep working on the door. A locked door can be broken from behind.
        The flag stays chained until the last door, under the roof, is broken.
      </p>
      <h3>Trap time</h3>
      <p>
        A siege starts with {PREP.seconds} seconds of trap time. Defenders walk through the building and set traps: <kbd>{controlLabels(DEFAULT_BINDINGS.solo).nextTool}</kbd> chooses the
        next trap, <kbd>{controlLabels(DEFAULT_BINDINGS.solo).useTool}</kbd> sets it or takes it back. Attackers fly a drone with the movement keys: every trap it lights up stays visible.
      </p>
      <ul className="tips">{TRAPS.map((t) => <li key={t.id}>{t.icon} <strong>{t.name}</strong> ({t.cost} point{t.cost === 1 ? '' : 's'}): {t.text}</li>)}</ul>
      <p>
        <strong>Breaking the floor:</strong> the wooden pieces of floor crack under blasts and falling bodies. When one breaks, everybody on it falls and its furniture lands on the people below.
        Players can climb the hanging cable up through the hole. Defenders can repair it from the edge.
      </p>
      <h3>Emotions</h3>
      <p>Click your avatar at the edge of the screen and choose a moving emoticon. With the keyboard to yourself: <kbd>T</kbd>, then <kbd>1</kbd> to <kbd>8</kbd>.</p>
      <h3>Battle shop</h3>
      <p>
        You start with {SHOP.startCoins} coins: spend them before the battle or keep them. KOs, broken doors and time earn more. Press <kbd>{controlLabels(DEFAULT_BINDINGS.solo).shop}</kbd> during
        the fight to open the shop; the fight goes on meanwhile. These coins last for one battle and cannot be bought with money.
      </p>
      <ul className="tips">{TOOLS.map((t) => <li key={t.id}>{t.icon} <strong>{t.name}</strong> ({t.cost}): {t.text}{t.team ? (t.team === 'ATTACKER' ? ' Attackers only.' : ' Defenders only.') : ''}</li>)}</ul>
      <h3>Solo vs CPU and online (one keyboard per player)</h3>
      <KeyTable scheme="solo" />
      <h3>Combos (solo keys; Fwd/Back are relative to where you face)</h3>
      <ComboTable />
      <p className="muted small">Full list with frame data: Move list. Change any key in Settings → Controls.</p>
      <div className="two-col">
        <div><h3>Local Player 1 (left side)</h3><KeyTable scheme="localP1" /></div>
        <div><h3>Local Player 2 (right side)</h3><KeyTable scheme="localP2" /></div>
      </div>
      <h3>Squad commands (cycle with your command key)</h3>
      <ul className="tips">
        <li><strong>FOLLOW</strong>: your bots stay with you and fight enemies near you.</li>
        <li><strong>HOLD</strong>: bots guard the spot where you gave the order.</li>
        <li><strong>ATTACK</strong>: bots play the objective: in siege attackers push to the flag and defenders hunt; in other modes they hunt, raid flags or take zones.</li>
      </ul>
      <h3>Calling bots during a match</h3>
      <p>In every mode with squads you can add up to {TUNING.reinforcements.perMatch} bots (1 in 3 v 3 and 4 v 4), one every {TUNING.reinforcements.cooldownSeconds} s. The bottom of the screen shows the type that comes next; one key changes the type, one calls it in.</p>
      <h3>Tips</h3>
      <ul className="tips">
        <li>The outside <strong>ladder</strong> to the floor-2 window opens once the floor-2 door is broken: a shortcut back into the fight.</li>
        <li>Walk off the edge of a <strong>stairwell opening</strong> (yellow marks) to drop one floor fast.</li>
        <li>Standing block stops high and mid attacks; hold <strong>down while blocking</strong> to stop lows. Overheads (air attacks, axe kick, bar smash) beat a crouching block.</li>
        <li>Hitting someone while they start an attack is a <strong>COUNTER</strong> (+20% damage). Long combos deal less per hit.</li>
        <li>Stamina (green) is spent by dodges, heavies and blocking; energy (violet) builds as you fight and powers specials.</li>
        <li>Too many hits in a row knock a fighter down. Only two bots can attack one target at once.</li>
        <li>KO&apos;d fighters respawn: bosses after {TUNING.fighters.bossRespawnSeconds}s, bots after {TUNING.fighters.botRespawnSeconds}s.</li>
        <li><kbd>Esc</kbd> pauses, <kbd>M</kbd> mutes.</li>
      </ul>
    </>
  );
}

export function HowToScreen({ onBack }: { onBack: () => void }) {
  return (
    <MenuCard onBack={onBack}>
      <h2>How to play</h2>
      <HowToContent />
      <div className="row"><button className="btn primary" onClick={onBack} data-autofocus>BACK</button></div>
    </MenuCard>
  );
}

// ---------------- Settings ----------------
export function SettingsScreen({ settings, onChange, onBack }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  return (
    <MenuCard onBack={onBack} narrow>
      <h2>Settings</h2>
      <div className="setting">
        <label htmlFor="mv">Master volume</label>
        <input id="mv" type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => set('masterVolume', +e.target.value)} />
      </div>
      <div className="setting">
        <label htmlFor="sv">Effects volume</label>
        <input id="sv" type="range" min={0} max={1} step={0.05} value={settings.sfxVolume} onChange={(e) => set('sfxVolume', +e.target.value)} />
      </div>
      <Toggle id="mute" label="Mute (M)" checked={settings.muted} onChange={(v) => set('muted', v)} />
      <Toggle id="hints" label="Show control hints in game" checked={settings.showHints} onChange={(v) => set('showHints', v)} />
      <Toggle id="closeCamera" label="Close camera (follows you)" checked={settings.closeCamera} onChange={(v) => set('closeCamera', v)} />
      <Toggle id="mouse" label="Mouse aiming (click in the battle to start)" checked={settings.mouseAim} onChange={(v) => set('mouseAim', v)} />
      <Toggle id="shake" label="Screen shake" checked={settings.screenShake} onChange={(v) => set('screenShake', v)} />
      <Toggle id="calm" label="Reduced flashes" checked={settings.reducedFlashes} onChange={(v) => set('reducedFlashes', v)} />
      <Toggle id="subs" label="Captions for sounds" checked={settings.subtitles} onChange={(v) => set('subtitles', v)} />
      <Toggle id="hc" label="High-contrast team colours" checked={settings.colorScheme === 'highContrast'} onChange={(v) => set('colorScheme', v ? 'highContrast' : 'standard')} />
      <Toggle id="fps" label="Show FPS" checked={settings.showFps} onChange={(v) => set('showFps', v)} />
      <Toggle id="share" label="Share anonymous match stats (helps the playtest)" checked={settings.shareStats} onChange={(v) => set('shareStats', v)} />
      <p className="muted small">Settings are saved in this browser only. Match stats are anonymous: no name, account or personal data.</p>
      <div className="row spread">
        <button className="btn" onClick={() => onChange({ ...DEFAULT_SETTINGS })}>RESET</button>
        <button className="btn primary" onClick={onBack} data-autofocus>BACK</button>
      </div>
    </MenuCard>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="setting">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

// ---------------- Pause ----------------
export function PauseMenu({ onResume, onRestart, onQuit, onEndSession }: {
  onResume: () => void; onRestart: () => void; onQuit: () => void;
  /** Training: finish the session and show its results. */
  onEndSession?: () => void;
}) {
  const [showControls, setShowControls] = useState(false);
  if (showControls) {
    return (
      <MenuCard overlay onBack={() => setShowControls(false)}>
        <h2>Controls</h2>
        <HowToContent />
        <div className="row"><button className="btn primary" onClick={() => setShowControls(false)} data-autofocus>BACK</button></div>
      </MenuCard>
    );
  }
  return (
    <MenuCard overlay narrow onBack={onResume}>
      <h2 className="pause-title">PAUSED</h2>
      <div className="menu">
        <button className="btn primary" onClick={onResume} data-autofocus>RESUME</button>
        {onEndSession && <button className="btn" onClick={onEndSession}>END SESSION</button>}
        <button className="btn" onClick={onRestart}>RESTART MATCH</button>
        <button className="btn" onClick={() => setShowControls(true)}>CONTROLS</button>
        <button className="btn" onClick={onQuit}>QUIT TO HOME</button>
      </div>
    </MenuCard>
  );
}

// ---------------- Feedback (plan §9.4) ----------------
type FbAnswers = Omit<FeedbackPayload, 'sessionId' | 'buildVersion'>;
const EMPTY_FB: FbAnswers = {
  preferredSide: null, funRating: null, objectiveAnswer: '', controlsRating: null, awkwardActions: '', usedCommands: '',
  botsRating: null, unfair: '', confusing: '', bugs: '', playOnline: null, other: '',
};

export function FeedbackScreen({ onSubmit, onBack }: { onSubmit: (a: FbAnswers) => Promise<{ ok: boolean; error?: string }>; onBack: () => void }) {
  const [a, setA] = useState<FbAnswers>(EMPTY_FB);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [err, setErr] = useState('');
  const set = <K extends keyof FbAnswers>(k: K, v: FbAnswers[K]) => setA((prev) => ({ ...prev, [k]: v }));
  const rating = (k: 'funRating' | 'controlsRating' | 'botsRating') => (
    <div className="rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={`btn${a[k] === n ? ' active' : ''}`} onClick={() => set(k, n)} aria-pressed={a[k] === n}>{n}</button>
      ))}
    </div>
  );
  const text = (k: keyof FbAnswers, label: string) => (
    <div className="form-q">
      <label htmlFor={`fb-${k}`}>{label}</label>
      <textarea id={`fb-${k}`} maxLength={2000} value={a[k] as string} onChange={(e) => set(k, e.target.value as never)} />
    </div>
  );
  const submit = async () => {
    setStatus('sending');
    const res = await onSubmit(a);
    if (res.ok) setStatus('sent');
    else { setStatus('error'); setErr(res.error ?? 'Unknown error'); }
  };
  if (status === 'sent') {
    return (
      <MenuCard onBack={onBack} narrow>
        <h2>Thank you!</h2>
        <p>Your feedback was sent. It helps decide what to build next.</p>
        <div className="row"><button className="btn primary" onClick={onBack} data-autofocus>BACK</button></div>
      </MenuCard>
    );
  }
  return (
    <MenuCard onBack={onBack}>
      <h2>Playtest feedback</h2>
      <p className="muted small">Anonymous: please don&apos;t include names or contact details.</p>
      <div className="form-q">
        <label>1. Which side did you enjoy more?</label>
        <div className="choice">
          {(['ATTACKER', 'DEFENDER', 'SAME'] as const).map((s) => (
            <button key={s} type="button" className={`btn${a.preferredSide === s ? ' active' : ''}`} onClick={() => set('preferredSide', s)}>
              {s === 'SAME' ? 'Same' : s === 'ATTACKER' ? 'Attacker' : 'Defender'}
            </button>
          ))}
        </div>
      </div>
      <div className="form-q"><label>2. How fun was it overall? (1–5)</label>{rating('funRating')}</div>
      {text('objectiveAnswer', '3. In your own words, how does the attacker win?')}
      <div className="form-q"><label>4. Did the controls feel responsive? (1–5)</label>{rating('controlsRating')}</div>
      {text('awkwardActions', '4b. Which actions felt awkward?')}
      {text('usedCommands', '5. Did you use squad commands? Which ones?')}
      <div className="form-q"><label>5b. Did the bots do what you expected? (1–5)</label>{rating('botsRating')}</div>
      {text('unfair', '6. Did any part feel unfair?')}
      {text('confusing', '7. Was anything confusing?')}
      {text('bugs', '8. Did you notice bugs?')}
      <div className="form-q">
        <label>9. Would you play this online against a friend?</label>
        <div className="choice">
          {(['YES', 'MAYBE', 'NO'] as const).map((s) => (
            <button key={s} type="button" className={`btn${a.playOnline === s ? ' active' : ''}`} onClick={() => set('playOnline', s)}>
              {s[0] + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>
      {text('other', '10. Anything else?')}
      <div className="row spread">
        <button className="btn" onClick={onBack}>BACK</button>
        <button className="btn primary" onClick={submit} disabled={status === 'sending'}>{status === 'sending' ? 'SENDING…' : 'SEND FEEDBACK'}</button>
      </div>
      {status === 'error' && <p className="status-line" style={{ color: 'var(--danger)' }}>Could not send: {err}</p>}
    </MenuCard>
  );
}
