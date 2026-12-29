import type { controlLabels } from '../config/controls';
import { getMove } from '../combat/moves';
import type { Fighter, GameEvent, MatchState } from '../sim/types';

/**
 * What a chapter teaches: a small list on the screen that ticks itself off when the hero does it.
 * Nothing waits for it, the road goes on either way.
 */
type Keys = ReturnType<typeof controlLabels>;
interface Lesson {
  text: string;
  keys: (L: Keys) => string;
  done: (s: MatchState, hero: Fighter, events: readonly GameEvent[]) => boolean;
}
const first = (label: string) => label.split(' / ')[0];
/** The hero starts a move like this. */
const starts = (test: (id: string) => boolean): Lesson['done'] => (_, h, events) => events.some((e) => e.type === 'ATTACK_START' && e.fighter === h.id && test(e.attack));
const kind = (...c: string[]) => starts((id) => c.includes(getMove(id)?.category ?? ''));
const SPINS = new Set(['kick_360', 'kick_540', 'kick_720', 'kick_hurricane', 'kick_wheel', 'kick_hook']);
const BOOK1 = new Set(['mg_spark', 'mg_fire', 'mg_blink', 'mg_frost', 'mg_thunder', 'mg_meteor']);

const table = {
  move: { text: 'Walk', keys: (L) => L.move, done: (_, h) => Math.abs(h.vel.x) > 1 },
  jump: { text: 'Jump', keys: (L) => first(L.jumpClimb), done: (_, h, events) => events.some((e) => e.type === 'JUMP' && e.fighter === h.id) },
  punch: { text: 'Punch', keys: (L) => L.punch, done: kind('punch') },
  kick: { text: 'Kick', keys: (L) => L.kick, done: kind('kick') },
  heavy: { text: 'Heavy hit: slow but strong', keys: (L) => L.heavy, done: kind('heavy') },
  weapon: { text: 'Use your weapon', keys: (L) => L.weapon, done: kind('weapon') },
  shoot: { text: 'Shoot', keys: (L) => L.weapon, done: (_, h, events) => events.some((e) => e.type === 'SHOT' && e.fighter === h.id) },
  block: { text: 'Hold to block', keys: (L) => L.block, done: (_, h) => h.action === 'BLOCK' && h.actionTick > 12 },
  dodge: { text: 'Dodge out of the way', keys: (L) => `${L.dodge} or tap ${L.block}`, done: (_, h, events) => events.some((e) => e.type === 'DODGE' && e.fighter === h.id) },
  combo: { text: 'Combo: 3 hits in a row', keys: (L) => `${L.punch} ${L.punch} ${L.kick}`, done: (_, h, events) => events.some((e) => e.type === 'HIT' && e.attacker === h.id && e.combo >= 3) },
  spin: { text: '360° kick', keys: (L) => `${L.kick} + ${L.heavy}`, done: starts((id) => SPINS.has(id)) },
  spin2: { text: '720° kick', keys: (L) => `${L.heavy} + ${L.special}`, done: starts((id) => id === 'kick_720') },
  air: { text: 'Kick in the air', keys: (L) => `${first(L.jumpClimb)}, ${L.kick}`, done: kind('air') },
  low: { text: 'Kick low at the feet', keys: (L) => `${L.down} + ${L.kick}`, done: starts((id) => getMove(id)?.hit.height === 'low') },
  behind: { text: 'Hit somebody from behind', keys: () => '🌙', done: (s, h, events) => events.some((e) => e.type === 'HIT' && e.attacker === h.id && s.fighters[e.victim].facing === h.facing) },
  spell: { text: 'Cast a spell', keys: (L) => `${L.punch} ${L.kick} ${L.weapon} ${L.heavy}`, done: starts((id) => BOOK1.has(id)) },
  fire: { text: 'Fireball', keys: (L) => L.kick, done: starts((id) => id === 'mg_fire') },
  thunder: { text: 'Thunderbolt', keys: (L) => L.heavy, done: starts((id) => id === 'mg_thunder') },
  low1: { text: 'Second book: crouch and cast', keys: (L) => `${L.down} + ${L.kick}`, done: starts((id) => id.startsWith('mg_') && !BOOK1.has(id)) },
  meteor: { text: 'Meteor (when energy is full)', keys: (L) => L.special, done: starts((id) => id === 'mg_meteor') },
  bot: { text: 'Call a bot to help you', keys: (L) => L.addBot, done: (_, _h, events) => events.some((e) => e.type === 'REINFORCE' && e.player === 0) },
  signature: { text: 'Your special move (needs energy)', keys: (L) => `${L.down} + ${L.special}`, done: starts((id) => id.startsWith('sig_')) },
} satisfies Record<string, Lesson>;

export type LessonId = keyof typeof table;
export const LESSONS: Readonly<Record<LessonId, Lesson>> = table;
