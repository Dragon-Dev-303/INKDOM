'use client';

import { useSyncExternalStore } from 'react';
import { bindingLabel } from '@/game/config/controls';
import { getLesson, nextLesson, type LessonCoach, type LessonId } from '@/game/tutorial/lessons';
import { useBindings } from '../hub/hooks';
import { MenuCard } from '../screens';
import css from './lesson.module.css';

/** The to-do list over the battle. */
export function LessonPanel({ coach, onNext }: { coach: LessonCoach; onNext: (id: LessonId | null) => void }) {
  const done = useSyncExternalStore(coach.subscribe, () => coach.snapshot, () => coach.snapshot);
  const keys = useBindings('solo');
  const { lesson } = coach;
  const next = nextLesson(lesson.id);
  const current = lesson.goals.find((g) => !done.includes(g.id));
  return (
    <aside className={css.panel} aria-label={`Lesson: ${lesson.title}`}>
      <h2>{lesson.title}</h2>
      <p>{lesson.intro}</p>
      <ol aria-live="polite">
        {lesson.goals.map((g) => (
          <li key={g.id} className={done.includes(g.id) ? css.done : g === current ? css.now : undefined}>
            <span aria-hidden="true">{done.includes(g.id) ? '✔' : '○'}</span>
            <span>{g.text}{g.keys.length > 0 && <span className={css.keys}>{g.keys.map((k, i) => <kbd key={i}>{bindingLabel(keys, k)}</kbd>)}</span>}</span>
          </li>
        ))}
      </ol>
      {!current && (
        <div className={css.end} role="status">
          <strong>Well done!</strong>
          {next && <button className="btn small primary" onClick={() => onNext(next)}>Next: {getLesson(next).title}</button>}
          <button className="btn small" onClick={() => onNext(null)}>All lessons</button>
        </div>
      )}
    </aside>
  );
}

/** Browsers only play sound after a click, so a lesson opened by a link starts with one. */
export function LessonStart({ id, onStart, onBack }: { id: LessonId; onStart: () => void; onBack: () => void }) {
  const l = getLesson(id);
  return (
    <MenuCard overlay narrow onBack={onBack}>
      <h2>Lesson: {l.title}</h2>
      <p>{l.intro}</p>
      <div className="row"><button className="btn" onClick={onBack}>BACK</button><button className="btn primary" onClick={onStart} data-autofocus>START</button></div>
    </MenuCard>
  );
}
