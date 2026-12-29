'use client';

import Link from 'next/link';
import { bindingLabel, type Action } from '@/game/config/controls';
import { LESSONS, loadLessons } from '@/game/tutorial/lessons';
import { useBindings, useMounted } from './hooks';
import { Chip, HubPage, Meter, Panel } from './ui';

export default function TutorialScreen() {
  const keys = useBindings('solo');
  const mounted = useMounted();
  const done = mounted ? loadLessons() : [];
  const next = LESSONS.find((l) => !done.includes(l.id)) ?? LESSONS[0];
  return (
    <HubPage featureId="tutorial" actions={<Link href={`/play?lesson=${next.id}`} className="btn primary">▶ {done.length === 0 ? 'Start' : done.length === LESSONS.length ? 'Start again' : `Go on: ${next.title}`}</Link>}>
      <Panel title="Progress" icon="🎯" actions={<Link href="/moves" className="btn small">Move list</Link>}>
        <Meter label={`${done.length} of ${LESSONS.length} lessons`} value={done.length} max={LESSONS.length} showValue={`${Math.round((done.length / LESSONS.length) * 100)}%`} tone="good" />
        <p className="muted small hub-mt">Each lesson is a short match with a list of things to do. It ticks them off while you play.</p>
      </Panel>
      <ol className="hub-steps hub-mt">
        {LESSONS.map((l, i) => {
          const ok = done.includes(l.id);
          return (
            <li key={l.id} className={`hub-panel hub-step${ok ? ' done' : ''}`}>
              <span className="hub-step-num" aria-hidden="true">{ok ? '✓' : i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <h2>{l.title}{ok && <span className="sr-unread"> (done)</span>}</h2>
                <p style={{ margin: '4px 0 8px' }}>{l.intro}</p>
                <div className="hub-chips">{[...new Set(l.goals.flatMap((g) => g.keys))].map((k: Action) => <Chip key={k}><kbd>{bindingLabel(keys, k)}</kbd></Chip>)}</div>
                <ul className="muted small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{l.goals.map((g) => <li key={g.id}>{g.text}</li>)}</ul>
              </div>
              <Link href={`/play?lesson=${l.id}`} className="btn small">{ok ? 'Again' : 'Start'}</Link>
            </li>
          );
        })}
      </ol>
    </HubPage>
  );
}
