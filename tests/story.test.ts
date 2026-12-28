import { describe, expect, it } from 'vitest';
import { getLevel } from '@/game/level/maps';
import { validateLevel } from '@/game/level/validate';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { computeRewards } from '@/game/modes/rewards';
import { computeResults, createMatch, stepMatch } from '@/game/sim/match';
import { isAlive, killFighter } from '@/game/sim/combat';
import { fightOf, storyBoss, storyHero } from '@/game/sim/story';
import { ORIGINS, STORIES } from '@/game/story/catalog';
import { EMPTY_INPUT, type AiLevel, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';
import { StoryPlayer } from './storyPlayer';

const start = (ai: AiLevel = 'NORMAL', seed = 5): MatchState => {
  const s = createMatch(drawFighters(defaultConfig('story', { ai }), () => 0.3), seed);
  while (s.phase === 'COUNTDOWN') stepMatch(s, [EMPTY_INPUT], []);
  return s;
};
const run = (s: MatchState, n: number, input: InputFrame = EMPTY_INPUT) => { const e: GameEvent[] = []; for (let i = 0; i < n; i++) stepMatch(s, [input], e); return e; };
const go = (s: MatchState, x: number, y: number) => { const h = storyHero(s); h.pos = { x, y }; h.vel = { x: 0, y: 0 }; h.mode = 'GROUND'; run(s, 1); };
const beatAll = (s: MatchState) => { for (const id of s.story!.foes) if (isAlive(s.fighters[id])) killFighter(s, s.fighters[id], 0, []); };
const story = STORIES[0].story!;

describe('story catalogue', () => {
  it('has ten stories and all can be played', () => {
    expect(STORIES).toHaveLength(10);
    expect(new Set(STORIES.map((s) => s.id)).size).toBe(10);
    for (const s of STORIES) expect(s.story!.chapters.length, s.id).toBeGreaterThanOrEqual(5);
    expect([...getMode('story')!.maps].sort()).toEqual([...STORIES, ...ORIGINS].map((s) => s.story!.map).sort());
  });

  it.each([...STORIES, ...ORIGINS].map((s) => [s.id, s.story!] as const))('%s: everybody and everything stands on something', (_, story) => {
    const L = getLevel(story.map);
    expect(validateLevel(L)).toEqual([]);
    const on = (x: number, y: number) => [...L.solids, ...L.platforms!].some((p) => Math.abs(p.y1 - y) < 1e-6 && x > p.x0 && x < p.x1);
    const at = [...story.chapters.flatMap((c) => [c.start, ...c.fights.flatMap((f) => [f.check, ...f.waves.flat()])]), ...story.npcs, ...story.props, ...story.boss.phases.flatMap((p) => p.helpers), story.boss.at];
    for (const p of at) expect(on(p.x, p.y), JSON.stringify(p)).toBe(true);
    for (const c of story.chapters) for (const f of c.fights) for (const w of f.waves.flat()) expect(w.x > f.x0 && w.x < f.x1).toBe(true);
  });
});

describe('story 1', () => {
  it.each([1, 2, 3])('can be played from the street to the end (seed %i)', (seed) => {
    const s = start('NORMAL', seed);
    const p = new StoryPlayer();
    const events: GameEvent[] = [];
    const lookAt: Record<number, number> = {};
    for (let i = 0; i < 60 * 60 * 14 && s.phase === 'PLAYING'; i++) { stepMatch(s, [p.input(s)], events); lookAt[s.story!.chapter] ??= Math.round(s.tick / 60); }
    const h = storyHero(s);
    const note = JSON.stringify({ chapterAt: lookAt, sec: s.tick / 60 | 0, deaths: h.stats.deaths, x: h.pos.x, y: h.pos.y, boss: storyBoss(s).hp, road: p.at });
    expect(s.phase, note).toBe('ENDED');
    expect(s.winner).toBe('ATTACKER');
    expect(events.filter((e) => e.type === 'STORY' && e.action === 'CHAPTER')).toHaveLength(5);
    const r = computeRewards(computeResults(s), getMode('story')!, 0);
    expect(r.result).toBe('WIN');
  }, 60000);

  it('each chapter changes the weapon, and nobody can swap it', () => {
    const s = start();
    const h = storyHero(s);
    expect(h.weapon).toBe('FRYING_PAN');
    run(s, 40, { ...EMPTY_INPUT, gear: 3 });
    expect(h.weapon).toBe('FRYING_PAN');
    go(s, 50, 8);
    expect(h.weapon).toBe('FROZEN_FISH');
  });

  it('a fight closes the road, comes in waves and opens it again', () => {
    const s = start();
    const f = story.chapters[0].fights[0];
    go(s, 14, 8);
    expect(fightOf(s)).toBe(f);
    expect(s.story!.foes).toHaveLength(1);
    go(s, 40, 8);
    expect(storyHero(s).pos.x).toBeLessThanOrEqual(f.x1);
    beatAll(s); run(s, 60);
    expect(s.story!.wave).toBe(1);
    beatAll(s);
    expect(run(s, 60).some((e) => e.type === 'STORY' && e.action === 'CLEAR')).toBe(true);
    expect(s.story!.active).toBe(false);
  });

  it('a KO or a fall brings the hero back to the checkpoint with the right weapon', () => {
    const s = start();
    go(s, 50, 8);
    go(s, 70, 9);
    const e = run(s, 200);
    expect(e.some((x) => x.type === 'STORY' && x.action === 'SPLAT')).toBe(true);
    const h = storyHero(s);
    expect(isAlive(h)).toBe(true);
    expect([h.pos.x, h.pos.y, h.weapon]).toEqual([50, 8, 'FROZEN_FISH']);
  });

  it('they talk: lines at the start, taunts in a fight, bystanders', () => {
    const s = start();
    const said = new Set<number>();
    for (let i = 0; i < 1500; i++) { run(s, 1); if (i === 600) go(s, 7.5, 8); if (i === 900) go(s, 14, 8); storyHero(s).hp = 150; for (const b of s.story!.bubbles) said.add(b.id); }
    expect(said.has(0)).toBe(true);
    expect(said.has(-1)).toBe(true);
    expect([...said].some((id) => id > 1)).toBe(true);
  });

  it('the boss sleeps until the last fight, changes twice and cannot be held in one endless combo', () => {
    const s = start();
    const boss = storyBoss(s);
    run(s, 1);
    expect(boss.invulnUntil).toBeGreaterThan(s.tick - 2);
    for (const c of story.chapters.slice(1)) go(s, c.start.x, c.start.y);
    go(s, 216, 8);
    expect(fightOf(s)?.boss).toBe(true);
    boss.action = 'KNOCKDOWN'; boss.actionDuration = 60; run(s, 1);
    expect(boss.action).not.toBe('KNOCKDOWN');
    boss.hp = boss.maxHp * 0.6; run(s, 1);
    expect([s.story!.phase, storyHero(s).weapon, boss.weapon]).toEqual([1, 'FIREWORK', 'HAMMER']);
    boss.hp = boss.maxHp * 0.3; run(s, 1);
    expect([s.story!.phase, storyHero(s).weapon]).toEqual([2, 'MINIGUN']);
    killFighter(s, boss, 0, []);
    run(s, 60 * 20);
    expect(s.phase).toBe('ENDED');
    expect(s.winner).toBe('ATTACKER');
  });
});
