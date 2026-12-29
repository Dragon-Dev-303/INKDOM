import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, getCharacter } from '@/game/config/characters';
import { typeAllows } from '@/game/config/limits';
import { TUNING } from '@/game/config/tuning';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { createMatch, stepMatch } from '@/game/sim/match';
import { storyBoss, storyHero } from '@/game/sim/story';
import { AI_LEVELS, EMPTY_INPUT, type AiLevel, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';
import { ORIGINS, originOf } from '@/game/story/catalog';
import { ORIGIN_BUILDS } from '@/game/story/origins';
import { StoryPlayer } from './storyPlayer';

const begin = (map: string, ai: AiLevel = 'NORMAL', seed = 3): MatchState => {
  const s = createMatch(drawFighters(defaultConfig('story', { map: map as never, ai }), () => 0.3), seed);
  while (s.phase === 'COUNTDOWN') stepMatch(s, [EMPTY_INPUT], []);
  return s;
};
const press = (s: MatchState, over: Partial<InputFrame>, n = 1, events: GameEvent[] = []) => { for (let i = 0; i < n; i++) stepMatch(s, [{ ...EMPTY_INPUT, ...over }], events); return events; };
/** Straight to the chapter where it happens. */
const skipTo = (s: MatchState, n: number) => { const c = ORIGIN_BUILDS.find((b) => b.story.map === s.config.map)!.story.chapters; for (let i = 1; i <= n; i++) { storyHero(s).pos = { ...c[i].start }; press(s, {}, 1); } };

describe('origin stories', () => {
  it('there is one for every fighter type, and only weapons that type may carry once it is one', () => {
    expect(ORIGINS.map((o) => o.who)).toEqual([...CHARACTER_IDS]);
    for (const { story } of ORIGIN_BUILDS) {
      const who = originOf(story.map)!;
      const from = story.chapters.findIndex((c) => c.becomes);
      expect(from, story.id).toBeGreaterThanOrEqual(2);
      for (const w of [...story.chapters.slice(from).map((c) => c.weapon), ...story.boss.phases.map((p) => p.gift)]) expect(typeAllows(who, w), `${story.id} ${w}`).toBe(true);
      for (const c of story.chapters) expect(c.lessons?.length, c.title).toBeGreaterThanOrEqual(3 - Number(!!c.becomes));
    }
  });

  it.each(CHARACTER_IDS)('%s starts as nobody and becomes one', (who) => {
    const s = begin(`origin-${who}`);
    const h = storyHero(s);
    expect(h.character).toBeNull();
    const at = ORIGIN_BUILDS[CHARACTER_IDS.indexOf(who)].story.chapters.findIndex((c) => c.becomes);
    skipTo(s, at);
    expect(h.character).toBe(who);
    expect(h.maxHp).toBe(Math.round(TUNING.fighters.bossHp * getCharacter(who)!.kit.hp));
    // A new game starts from the beginning again.
    expect(storyHero(begin(`origin-${who}`)).character).toBeNull();
  });

  it('lessons tick themselves off', () => {
    const s = begin('origin-warrior');
    expect(s.story!.learned).toEqual([]);
    press(s, { right: true }, 20);
    press(s, { punchPressed: true }); press(s, {}, 60);
    press(s, { kickPressed: true }); press(s, {}, 60);
    expect(s.story!.learned).toEqual(expect.arrayContaining(['move', 'punch', 'kick']));
    expect(s.story!.learned).not.toContain('heavy');
  });

  it('the new commander calls a bot, which stays close', () => {
    const s = begin('origin-commander');
    press(s, { addBotPressed: true }, 2);
    expect(s.fighters.some((f) => f.owner === 0 && !f.isBoss)).toBe(false);
    skipTo(s, 3);
    press(s, { addBotPressed: true }); press(s, {}, 5);
    const bot = s.fighters.find((f) => f.owner === 0 && !f.isBoss)!;
    expect(bot).toBeTruthy();
    expect(s.story!.learned).toContain('bot');
    press(s, { right: true }, 90);
    expect(Math.abs(bot.pos.x - storyHero(s).pos.x)).toBeLessThan(6);
  });

  it.each(ORIGIN_BUILDS.flatMap((b) => AI_LEVELS.map((ai) => [b.story.id, ai, b] as const)))('%s can be played to the end on %s', (_, ai, { story, way }) => {
    const s = begin(story.map, ai);
    const p = new StoryPlayer(way);
    const events: GameEvent[] = [];
    for (let i = 0; i < 60 * 60 * 12 && s.phase === 'PLAYING'; i++) stepMatch(s, [p.input(s)], events);
    const h = storyHero(s);
    const note = JSON.stringify({ sec: s.tick / 60 | 0, ch: s.story!.chapter, deaths: h.stats.deaths, falls: events.filter((e) => e.type === 'STORY' && e.action === 'SPLAT').length, x: h.pos.x, y: h.pos.y, boss: storyBoss(s).hp, fight: s.story!.active, next: way[p.at] });
    if (process.env.ORIGIN_LOG) appendFileSync(process.env.ORIGIN_LOG, `${story.id} ${ai} ${note}\n`);
    expect(s.phase, note).toBe('ENDED');
    expect(s.winner).toBe('ATTACKER');
  }, 90000);
});
