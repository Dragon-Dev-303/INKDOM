import type { Action } from '../config/controls';
import type { CharacterId } from '../config/characters';
import { buildConfig, defaultChoices, normalizeChoices } from '../modes/build';
import { getMode } from '../modes/registry';
import { getLevel } from '../level/maps';
import type { ModeId } from '../modes/types';
import type { GameEvent, InputFrame, MatchConfig, MatchState } from '../sim/types';

/**
 * Guided lessons (GDD §13): a real match with a list of things to do. The coach watches the
 * simulation and ticks them off; nothing in the match itself changes.
 */
export type LessonId = 'move' | 'combat' | 'combos' | 'squad' | 'flag';
interface Watch { state: MatchState; events: readonly GameEvent[]; input: InputFrame; me: number; /** Free to count with. */ memo: Record<string, number> }
export interface Goal { id: string; text: string; keys: readonly Action[]; done(w: Watch): boolean }
export interface Lesson { id: LessonId; title: string; intro: string; goals: readonly Goal[] }

const my = (w: Watch) => w.state.fighters[w.me];
const hits = (w: Watch) => w.events.filter((e): e is Extract<GameEvent, { type: 'HIT' }> => e.type === 'HIT' && e.attacker === w.me && !e.blocked);
/** True once `n` hits passing the test have landed. */
const count = (w: Watch, key: string, n: number, add: number) => (w.memo[key] = (w.memo[key] ?? 0) + add) >= n;
const ordered = (w: Watch, command: string) => w.events.some((e) => e.type === 'COMMAND' && e.player === 0 && e.command === command);

export const LESSONS: readonly Lesson[] = [
  { id: 'move', title: 'Movement', intro: 'Get to know your legs. The two dummies do not fight back.', goals: [
    { id: 'run', text: 'Run a few steps', keys: ['left', 'right'], done: (w) => count(w, 'run', 60, w.input.left !== w.input.right && Math.abs(my(w).vel.x) > 1 ? 1 : 0) },
    { id: 'jump', text: 'Jump', keys: ['up'], done: (w) => w.events.some((e) => e.type === 'JUMP' && e.fighter === w.me) },
    { id: 'crouch', text: 'Crouch: many blows pass over your head', keys: ['down'], done: (w) => count(w, 'crouch', 20, my(w).crouching ? 1 : 0) },
    { id: 'stairs', text: 'Climb the stairs: stand at their foot and hold up', keys: ['up'], done: (w) => my(w).floor >= 1 && my(w).mode === 'GROUND' },
  ] },
  { id: 'combat', title: 'Fighting', intro: 'The dummies fight back now, but not very well.', goals: [
    { id: 'punch', text: 'Hit somebody with three punches', keys: ['punch'], done: (w) => count(w, 'punch', 3, hits(w).filter((e) => /jab|cross|hook|punch|uppercut/.test(e.attack)).length) },
    { id: 'kick', text: 'Land a kick', keys: ['kick'], done: (w) => hits(w).some((e) => /kick|knee|sweep/.test(e.attack)) },
    { id: 'block', text: 'Hold block and stop a blow', keys: ['block'], done: (w) => w.events.some((e) => e.type === 'HIT' && e.victim === w.me && e.blocked) },
    { id: 'dodge', text: 'Dodge', keys: ['dodge'], done: (w) => w.events.some((e) => e.type === 'DODGE' && e.fighter === w.me) },
    { id: 'ko', text: 'Knock one of them out', keys: ['punch', 'kick', 'heavy'], done: (w) => w.events.some((e) => e.type === 'KO' && e.killer === w.me) },
  ] },
  { id: 'combos', title: 'Combos', intro: 'Press the next button while the last blow lands and they become one move.', goals: [
    { id: 'two', text: 'Two hits in a row', keys: ['punch', 'punch'], done: (w) => hits(w).some((e) => e.combo >= 2) },
    { id: 'three', text: 'Punch, punch, kick', keys: ['punch', 'punch', 'kick'], done: (w) => hits(w).some((e) => e.combo >= 3 && /kick|sweep/.test(e.attack)) },
    { id: 'four', text: 'A combo of four', keys: ['punch', 'punch', 'punch', 'punch'], done: (w) => hits(w).some((e) => e.combo >= 4) },
    { id: 'special', text: 'Land a special move. Hits fill the energy for it', keys: ['special'], done: (w) => { if (w.input.specialPressed) w.memo.at = w.state.tick; return hits(w).length > 0 && w.state.tick - (w.memo.at ?? -999) < 45; } },
  ] },
  { id: 'squad', title: 'Your squad', intro: 'Three bots follow you. One key changes what they do.', goals: [
    { id: 'hold', text: 'HOLD: they stay where you are now', keys: ['command'], done: (w) => ordered(w, 'HOLD') },
    { id: 'attack', text: 'ATTACK: they go after the enemy by themselves', keys: ['command'], done: (w) => ordered(w, 'ATTACK') },
    { id: 'follow', text: 'FOLLOW: they come back to you', keys: ['command'], done: (w) => ordered(w, 'FOLLOW') },
    { id: 'call', text: 'Call one more bot', keys: ['addBot'], done: (w) => w.events.some((e) => e.type === 'REINFORCE' && e.player === 0) },
  ] },
  { id: 'flag', title: 'The flag', intro: 'A real siege, with weak defenders and plenty of time. Take the roof.', goals: [
    { id: 'door', text: 'Break the front door', keys: ['punch', 'kick', 'heavy', 'weapon'], done: (w) => w.events.some((e) => e.type === 'DOOR' && e.action === 'BROKEN') },
    { id: 'climb', text: 'Beat everybody on a floor, break its door and climb', keys: ['up'], done: (w) => my(w).floor >= 2 },
    { id: 'roof', text: 'Reach the roof', keys: ['up'], done: (w) => my(w).floor >= getLevel(w.state.config.map).floors.length - 1 },
    { id: 'capture', text: 'Stay in the flag zone until the bar is full', keys: [], done: (w) => w.events.some((e) => e.type === 'MATCH_END' && e.winner === 'ATTACKER') },
  ] },
];
export const LESSON_IDS: readonly LessonId[] = LESSONS.map((l) => l.id);
export const isLessonId = (v: unknown): v is LessonId => typeof v === 'string' && (LESSON_IDS as readonly string[]).includes(v);
export const getLesson = (id: LessonId): Lesson => LESSONS.find((l) => l.id === id)!;
export const nextLesson = (id: LessonId): LessonId | null => LESSON_IDS[LESSON_IDS.indexOf(id) + 1] ?? null;

/** The match a lesson takes place in; the player is always slot 0. */
export function lessonConfig(id: LessonId, character: CharacterId): MatchConfig {
  const modeId: ModeId = id === 'flag' ? 'siege' : id === 'squad' ? 'vs-ai' : 'training';
  const mode = getMode(modeId)!;
  const base = defaultChoices(mode);
  const c = normalizeChoices(mode, {
    ...base, ai: 'EASY', dummy: id === 'move' ? 'IDLE' : id === 'combos' ? 'IDLE' : 'FIGHT',
    ...(id === 'flag' ? { map: 'warehouse' as const, timerSeconds: Math.max(...mode.durations) } : {}),
  });
  const slots = c.slots.map((s, i) => (i === 0 ? { ...s, controller: 'HUMAN' as const, character } : { ...s, controller: 'CPU' as const }));
  const config = buildConfig(mode, { ...c, slots });
  if (id === 'flag') {
    // One defender bot instead of three, and no waiting for traps.
    for (const p of config.players) if (p.team === 'DEFENDER') p.bots = 1;
    config.rules.prepSeconds = 0;
  }
  return config;
}

/** Watches one lesson. Goals may be reached in any order. */
export class LessonCoach {
  readonly lesson: Lesson;
  private reached = new Set<string>();
  private memo: Record<string, number> = {};
  private listeners = new Set<() => void>();
  constructor(id: LessonId) { this.lesson = getLesson(id); }

  tick(state: MatchState, events: readonly GameEvent[], inputs: readonly InputFrame[]): void {
    if (state.phase === 'COUNTDOWN') return;
    const me = state.fighters.findIndex((f) => f.isBoss && f.playerIndex === 0);
    let changed = false;
    for (const g of this.lesson.goals) {
      if (this.reached.has(g.id) || !g.done({ state, events, input: inputs[0], me, memo: this.memo })) continue;
      this.reached.add(g.id);
      changed = true;
    }
    if (!changed) return;
    this.snapshot = [...this.reached];
    if (this.finished) markLesson(this.lesson.id);
    for (const l of this.listeners) l();
  }
  get finished(): boolean { return this.reached.size === this.lesson.goals.length; }
  /** Same array until something changes (React external store). */
  snapshot: readonly string[] = [];
  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
}

const KEY = 'inkdom.lessons.v1';
export function loadLessons(): LessonId[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? LESSON_IDS.filter((id) => v.includes(id)) : [];
  } catch {
    return [];
  }
}
export function markLesson(id: LessonId): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(KEY, JSON.stringify([...new Set([...loadLessons(), id])])); } catch { /* storage blocked: only this visit */ }
}
