import { getCharacter, type CharacterId } from '../config/characters';
import { powerOf } from '../config/power';
import { TUNING } from '../config/tuning';
import { magOf } from '../config/weapons';
import { LESSONS, type LessonId } from '../story/lessons';
import type { BotTypeId } from '../config/botTypes';
import { nextRandom, randomInt } from '../core/rng';
import { floorFromY, surfaceBelow, type LevelDef } from '../level/building';
import { storyOf } from '../story/catalog';
import type { Chapter, Fight, Foe, Line, Story } from '../story/types';
import { isAlive, killFighter } from './combat';
import { applyTraits } from './match';
import { endMatch } from './objectives';
import type { AiLevel, Fighter, GameEvent, MatchState, Vec2, WeaponId } from './types';

/**
 * Story mode: walks the hero through the chapters of a story (story/types.ts). Fighter 0 is the
 * hero, fighter 1 the big boss, who waits at the end of the road; everybody else joins wave by wave.
 */
export interface Bubble { /** Fighter id, or -1 - n for bystander n. */ id: number; face: string; text: string; from: number; until: number }
export interface StoryState {
  chapter: number;
  /** Next (or running) fight of the chapter. */
  fight: number;
  active: boolean;
  wave: number;
  /** Tick the next wave appears; -1 = it is here. */
  waveAt: number;
  foes: number[];
  faces: Record<number, string>;
  check: Vec2;
  queue: Line[];
  nextLine: number;
  bubbles: Bubble[];
  /** Enemies listen to the introduction until this tick (or until they are hit). */
  hold: number;
  tauntAt: number;
  met: boolean[];
  phase: number;
  armorUntil: number;
  /** Lessons of this chapter the hero has done. */
  learned: LessonId[];
  /** Tick the boss fell; -1 before. */
  overAt: number;
}

const LINE_TICKS = 150;
const HERO = 0;
const BOSS = 1;
const RESPAWN_TICKS = 130;
const TOUGH: Record<AiLevel, number> = { EASY: 0.6, NORMAL: 0.82, HARD: 1.1 };

export const inStory = (state: MatchState): boolean => state.config.rules.objective === 'STORY';
export const storyHero = (state: MatchState): Fighter => state.fighters[HERO];
export const storyBoss = (state: MatchState): Fighter => state.fighters[BOSS];
export const chapterOf = (state: MatchState): Chapter | null => (state.story ? storyOf(state.config.map)?.chapters[state.story.chapter] ?? null : null);
/** The fight going on now. */
export function fightOf(state: MatchState): Fight | null {
  return state.story?.active ? chapterOf(state)?.fights[state.story.fight] ?? null : null;
}
export const bossAwake = (state: MatchState): boolean => !!fightOf(state)?.boss;

function arm(f: Fighter, weapon: WeaponId): void {
  f.weapon = weapon;
  f.ammo = magOf(weapon);
  f.reloadAt = 0;
  f.aim = 0;
}

function put(f: Fighter, at: Vec2, level: LevelDef, facing: 1 | -1): void {
  f.pos = { x: at.x, y: at.y };
  f.prevPos = { x: at.x, y: at.y };
  f.vel = { x: 0, y: 0 };
  f.floor = floorFromY(level, at.y);
  f.facing = facing;
}

const heal = (f: Fighter, part: number) => { if (isAlive(f)) f.hp = Math.min(f.maxHp, f.hp + f.maxHp * part); };

export function initStory(state: MatchState, level: LevelDef): void {
  state.story = null;
  const story = inStory(state) ? storyOf(state.config.map) : null;
  if (!story) return;
  const [hero, boss] = state.fighters;
  const first = story.chapters[0];
  state.story = {
    chapter: 0, fight: 0, active: false, wave: 0, waveAt: -1, foes: [], faces: { [BOSS]: story.boss.face }, check: { ...first.start },
    queue: [...first.lines], nextLine: 0, bubbles: [], hold: 0, tauntAt: 0, met: story.npcs.map(() => false), phase: 0, armorUntil: 0, learned: [], overAt: -1,
  };
  put(hero, first.start, level, 1);
  arm(hero, first.weapon);
  put(boss, story.boss.at, level, -1);
  arm(boss, story.boss.weapon);
  boss.scale = story.boss.scale;
  boss.hp = boss.maxHp = Math.round(story.boss.hp * TOUGH[state.config.rules.ai]);
}

function say(state: MatchState, id: number, face: string, text: string, ticks = LINE_TICKS): void {
  const st = state.story!;
  st.bubbles = st.bubbles.filter((b) => b.id !== id);
  st.bubbles.push({ id, face, text, from: state.tick, until: state.tick + ticks });
}

const standing = (state: MatchState): number[] => state.story!.foes.filter((id) => isAlive(state.fighters[id]));

function speak(state: MatchState, line: Line): boolean {
  const pool = standing(state);
  const id = line.who === 'HERO' ? HERO : line.who === 'BOSS' ? BOSS : pool.length ? pool[randomInt(state, 0, pool.length - 1)] : -1;
  if (id < 0) return false;
  say(state, id, line.face, line.text);
  return true;
}

export type AddFoe = (type: BotTypeId) => Fighter;

function spawn(state: MatchState, level: LevelDef, foes: readonly Foe[], add: AddFoe, events: GameEvent[]): void {
  const st = state.story!;
  for (const d of foes) {
    const f = add(d.type);
    put(f, d, level, d.x > state.fighters[HERO].pos.x ? -1 : 1);
    arm(f, d.weapon);
    f.hp = f.maxHp = Math.max(1, Math.round(f.maxHp * (d.hp ?? 1) * TOUGH[state.config.rules.ai]));
    f.scale *= d.scale ?? 1;
    st.foes.push(f.id);
    st.faces[f.id] = d.face;
    events.push({ type: 'RESPAWN', fighter: f.id });
  }
}

/** The moment of an origin story: the hero is somebody now. */
function become(state: MatchState, id: CharacterId): void {
  const hero = state.fighters[HERO];
  const { kit } = getCharacter(id)!;
  hero.character = id;
  state.config.players[0].character = id;
  const { hp, ...boost } = powerOf(state.config.power, hero);
  hero.boost = boost;
  hero.maxHp = Math.round(TUNING.fighters.bossHp * kit.hp * hp);
  hero.hp = hero.maxHp;
  applyTraits(hero, state.config.players[0].traits);
  hero.scale = TUNING.fighters.bossScale * kit.size;
  hero.energy = TUNING.combat.energy.max;
  if (id === 'commander') state.reserves[0].left = 1;
}

/** Bots of a commander: they stand next to the hero when they arrive or have lost the way. */
export function besideHero(state: MatchState, f: Fighter, level: LevelDef): void {
  const hero = state.fighters[HERO];
  // A step behind, unless there is a hole or a wall.
  const x = hero.pos.x - hero.facing;
  const free = Math.abs(surfaceBelow(level, x, hero.pos.y + 0.1) - hero.pos.y) < 0.05 && !level.solids.some((b) => x > b.x0 - 0.4 && x < b.x1 + 0.4 && b.y1 > hero.pos.y + 0.1 && b.y0 < hero.pos.y + 1.7);
  put(f, free ? { x, y: hero.pos.y } : hero.pos, level, hero.facing);
}

function enter(state: MatchState, story: Story, n: number, events: GameEvent[]): void {
  const st = state.story!;
  const c = story.chapters[n];
  const hero = state.fighters[HERO];
  Object.assign(st, { chapter: n, fight: 0, active: false, foes: [], check: { ...c.start }, queue: [...c.lines], nextLine: state.tick + 60, learned: [] });
  if (c.becomes) become(state, c.becomes);
  arm(hero, c.weapon);
  heal(hero, 1);
  events.push({ type: 'STORY', action: 'CHAPTER', n, x: hero.pos.x, y: hero.pos.y });
}

/** One tick of the story, after the fighting of this tick. */
export function tickStory(state: MatchState, level: LevelDef, events: GameEvent[], from: number, add: AddFoe): void {
  const st = state.story;
  const story = st && storyOf(state.config.map);
  if (!st || !story || state.phase !== 'PLAYING') return;
  const hero = state.fighters[HERO];
  const boss = state.fighters[BOSS];
  const tick = state.tick;

  // What happened this tick.
  const end = events.length;
  const fresh = events.slice(from, end);
  for (const id of story.chapters[st.chapter].lessons ?? []) {
    if (st.learned.includes(id) || !isAlive(hero) || !LESSONS[id].done(state, hero, fresh)) continue;
    st.learned.push(id);
    events.push({ type: 'STORY', action: 'LEARN', n: st.learned.length, x: hero.pos.x, y: hero.pos.y });
  }
  for (const f of state.fighters) {
    if (f.owner !== 0 || f.isBoss || !isAlive(f)) continue;
    const away = Math.abs(f.pos.x - hero.pos.x) > 13 || Math.abs(f.pos.y - hero.pos.y) > 6;
    if (fresh.some((e) => e.type === 'RESPAWN' && e.fighter === f.id) || (away && isAlive(hero) && hero.grounded)) besideHero(state, f, level);
  }
  for (let i = from; i < end; i++) {
    const e = events[i];
    if (e.type === 'RESPAWN' && e.fighter === HERO) { put(hero, st.check, level, 1); arm(hero, heldNow(story, st)); }
    else if (e.type === 'HIT' && e.victim !== HERO) st.hold = 0;
    else if (e.type === 'KO' && st.foes.includes(e.victim)) {
      const ouch = story.chapters[st.chapter].ouch;
      if (nextRandom(state) < 0.75) { const l = ouch[randomInt(state, 0, ouch.length - 1)]; say(state, e.victim, l.face, l.text, 90); }
    }
  }
  if (!isAlive(hero)) hero.respawnAt = Math.min(hero.respawnAt, hero.deathTick + RESPAWN_TICKS);
  for (const id of st.foes) state.fighters[id].respawnAt = -1;

  // Whoever falls into something nasty is out.
  for (const f of state.fighters) {
    if (!isAlive(f) || !story.hazards.some((h) => f.pos.x > h.x0 && f.pos.x < h.x1 && f.pos.y < h.y1)) continue;
    events.push({ type: 'STORY', action: 'SPLAT', n: 0, x: f.pos.x, y: f.pos.y });
    killFighter(state, f, tick - f.lastHitTick < 180 ? f.lastHitterId : -1, events);
    f.respawnAt = f.id === HERO ? tick + RESPAWN_TICKS : f.owner === 0 ? tick + RESPAWN_TICKS * 3 : -1;
  }

  // Wind, or a road that runs backwards.
  const wind = story.chapters[st.chapter].wind;
  if (wind && st.overAt < 0) for (const f of state.fighters) {
    if (!isAlive(f) || f.mode === 'LADDER' || (f === boss && !bossAwake(state))) continue;
    const x = f.pos.x + wind / 60;
    const edge = x + Math.sign(wind) * 0.45;
    if (!level.solids.some((b) => edge > b.x0 && edge < b.x1 && f.pos.y + 0.05 < b.y1 && f.pos.y + 1.7 > b.y0)) f.pos.x = x;
  }

  // The road goes on.
  if (isAlive(hero) && !st.active) {
    const next = story.chapters[st.chapter + 1];
    if (next && hero.pos.x >= next.x0) enter(state, story, st.chapter + 1, events);
  }
  const chapter = story.chapters[st.chapter];
  const fight = chapter.fights[st.fight];
  if (fight && !st.active && isAlive(hero) && hero.pos.x >= fight.x0 + 0.8 && hero.pos.y > fight.check.y - 1.5) {
    // The boss lets his name fade first.
    const wait = fight.boss ? 160 : 20;
    const listen = tick + wait + fight.intro.length * LINE_TICKS;
    Object.assign(st, { active: true, wave: 0, waveAt: -1, foes: [], check: { ...fight.check }, queue: [...fight.intro], nextLine: tick + wait, hold: listen, tauntAt: listen + 60 });
    if (fight.waves[0]) spawn(state, level, fight.waves[0], add, events);
    events.push({ type: 'STORY', action: fight.boss ? 'BOSS' : 'FIGHT', n: st.fight, x: hero.pos.x, y: hero.pos.y });
  } else if (fight && st.active) {
    if (fight.boss) tickBoss(state, story, level, add, events);
    else if (!standing(state).length) {
      if (st.wave + 1 < fight.waves.length) {
        if (st.waveAt < 0) st.waveAt = tick + 50;
        else if (tick >= st.waveAt) { st.wave++; st.waveAt = -1; spawn(state, level, fight.waves[st.wave], add, events); }
      } else {
        Object.assign(st, { active: false, fight: st.fight + 1, queue: [] });
        heal(hero, 0.45);
        events.push({ type: 'STORY', action: 'CLEAR', n: st.fight, x: hero.pos.x, y: hero.pos.y });
      }
    }
  }
  // Nobody touches the boss before the last fight.
  if (!bossAwake(state)) boss.invulnUntil = tick + 2;

  // Closed roads.
  const zone = fightOf(state);
  fence(hero, zone ? zone.x0 : Math.max(0.4, chapter.x0), zone ? zone.x1 : Infinity);
  if (zone) for (const id of [...st.foes, ...(zone.boss ? [BOSS] : [])]) fence(state.fighters[id], zone.x0, zone.x1);

  talk(state, story, chapter);

  if (st.overAt >= 0 && !st.queue.length && tick > st.nextLine) endMatch(state, hero.team, 'SCORE', events);
}

/** The weapon of the chapter, or the last present of the boss fight. */
const heldNow = (story: Story, st: StoryState): WeaponId => (st.phase > 0 ? story.boss.phases[st.phase - 1].gift : story.chapters[st.chapter].weapon);

function fence(f: Fighter, x0: number, x1: number): void {
  if (!isAlive(f) || f.mode === 'LADDER') return;
  const x = Math.max(x0, Math.min(x1, f.pos.x));
  if (x !== f.pos.x) { f.pos.x = x; f.vel.x = 0; }
}

function tickBoss(state: MatchState, story: Story, level: LevelDef, add: AddFoe, events: GameEvent[]): void {
  const st = state.story!;
  const boss = state.fighters[BOSS];
  const hero = state.fighters[HERO];
  const tick = state.tick;
  if (!isAlive(boss)) {
    boss.respawnAt = -1;
    hero.invulnUntil = tick + 2;
    if (st.overAt >= 0) return;
    Object.assign(st, { overAt: tick, queue: [...story.boss.ending], nextLine: tick + 50, bubbles: [] });
    for (const id of standing(state)) { killFighter(state, state.fighters[id], HERO, events); state.fighters[id].respawnAt = -1; }
    return;
  }
  // Too big to be thrown about: he shrugs off the third hit in a row and everything right after it.
  if (boss.action === 'KNOCKDOWN' || (boss.action === 'HITSTUN' && (boss.comboHits >= 3 || tick < st.armorUntil))) {
    if (tick >= st.armorUntil) st.armorUntil = tick + 75;
    boss.action = 'NONE';
    boss.actionTick = 0;
    boss.comboHits = boss.juggleHits = boss.stagger = 0;
  }
  const p = story.boss.phases[st.phase];
  if (p && boss.hp < boss.maxHp * p.at) {
    st.phase++;
    arm(boss, p.weapon);
    boss.action = 'NONE';
    boss.moveId = null;
    boss.invulnUntil = tick + 100;
    arm(hero, p.gift);
    heal(hero, 0.5);
    spawn(state, level, p.helpers, add, events);
    Object.assign(st, { queue: [...p.lines], nextLine: tick + 115 });
    events.push({ type: 'STORY', action: 'PHASE', n: st.phase, x: boss.pos.x, y: boss.pos.y });
  }
}

function talk(state: MatchState, story: Story, chapter: Chapter): void {
  const st = state.story!;
  const tick = state.tick;
  const hero = state.fighters[HERO];
  st.bubbles = st.bubbles.filter((b) => b.until > tick);
  if (!isAlive(hero)) return;
  if (st.queue.length) {
    if (tick >= st.nextLine) st.nextLine = tick + (speak(state, st.queue.shift()!) ? LINE_TICKS : 0);
  } else if (st.active && st.overAt < 0 && tick >= st.tauntAt && tick >= st.nextLine) {
    speak(state, chapter.taunts[randomInt(state, 0, chapter.taunts.length - 1)]);
    st.tauntAt = tick + randomInt(state, 220, 400);
  }
  story.npcs.forEach((n, i) => {
    if (st.met[i] || Math.abs(n.x - hero.pos.x) > 3.2 || Math.abs(n.y - hero.pos.y) > 2.5) return;
    st.met[i] = true;
    n.lines.forEach((l) => say(state, -1 - i, l.face, l.text, 300));
  });
}
