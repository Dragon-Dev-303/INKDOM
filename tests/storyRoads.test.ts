import { describe, expect, it } from 'vitest';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { createMatch, stepMatch } from '@/game/sim/match';
import { storyBoss, storyHero } from '@/game/sim/story';
import { EMPTY_INPUT, type GameEvent } from '@/game/sim/types';
import { CHICKEN } from '@/game/story/chicken';
import { GRANDMA } from '@/game/story/grandma';
import { GYM } from '@/game/story/gym';
import { HOMEWORK } from '@/game/story/homework';
import { MONDAY } from '@/game/story/monday';
import { PIRATE } from '@/game/story/pirate';
import { line } from '@/game/story/road';
import { SOCK } from '@/game/story/sock';
import { VAMPIRE } from '@/game/story/vampire';
import { WIFI } from '@/game/story/wifi';
import { StoryPlayer } from './storyPlayer';

/** A computer player walks, jumps, climbs and fights through every story. */
describe('stories 2 to 10', () => {
  it.each([MONDAY, SOCK, GRANDMA, CHICKEN, WIFI, HOMEWORK, PIRATE, VAMPIRE, GYM].map((b) => [b.story.id, b] as const))('%s can be played to the end', (_, { story, way }) => {
    const s = createMatch(drawFighters(defaultConfig('story', { map: story.map }), () => 0.3), 3);
    const p = new StoryPlayer(way);
    const events: GameEvent[] = [];
    const chapterAt: Record<number, number> = {};
    while (s.phase === 'COUNTDOWN') stepMatch(s, [EMPTY_INPUT], events);
    for (let i = 0; i < 60 * 60 * 15 && s.phase === 'PLAYING'; i++) { stepMatch(s, [p.input(s)], events); chapterAt[s.story!.chapter] ??= Math.round(s.tick / 60); }
    const h = storyHero(s);
    const note = JSON.stringify({ chapterAt, sec: s.tick / 60 | 0, deaths: h.stats.deaths, falls: events.filter((e) => e.type === 'STORY' && e.action === 'SPLAT').length, x: h.pos.x, y: h.pos.y, boss: storyBoss(s).hp, fight: s.story!.active, next: way[p.at] });
    expect(s.phase, note).toBe('ENDED');
    expect(s.winner).toBe('ATTACKER');
    expect(events.filter((e) => e.type === 'STORY' && e.action === 'CHAPTER')).toHaveLength(story.chapters.length - 1);
  }, 90000);

  it('a script line knows who speaks', () => {
    expect(line('H 😴 Good night.')).toEqual({ who: 'HERO', face: '😴', text: 'Good night.' });
    expect(line('🐸 Ribbit!')).toEqual({ who: 'FOE', face: '🐸', text: 'Ribbit!' });
  });
});
