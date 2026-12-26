import { describe, expect, it } from 'vitest';
import { getMove, MOVES } from '@/game/combat/moves';
import { neutralStarter, starterMove } from '@/game/combat/resolver';
import { STYLES } from '@/game/config/styles';
import { TUNING } from '@/game/config/tuning';
import { defaultChoices, defaultConfig, drawFighters, normalizeChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { parseClientMsg } from '@/game/net/protocol';
import { partsOf } from '@/game/sim/damage';
import { grabSpot, GONE } from '@/game/sim/objects';
import { helicopter, isComing, truck } from '@/game/sim/rides';
import { createMatch } from '@/game/sim/match';
import type { MatchState } from '@/game/sim/types';
import { duelState, input, level, P1, P2, place, run } from './helpers';

const face = (gap: number): MatchState => {
  const s = duelState();
  // Open street: nothing but the two bosses.
  place(P1(s), -6, 0, 1);
  place(P2(s), -6 + gap, 0, -1);
  return s;
};
const heavy = (t: number) => input({ heavyPressed: t === 0 });

describe('fighting methods', () => {
  it('every method but street has its own moves and a preview move', () => {
    for (const st of STYLES) {
      expect(getMove(st.showMove), st.id).not.toBeNull();
      if (st.id !== 'street') expect(MOVES.filter((m) => m.requires?.style === st.id).length, st.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('replaces the common move on the same button only for that method', () => {
    const f = P1(duelState());
    f.weapon = 'FISTS';
    expect(neutralStarter(f, 'H')!.id).toBe('overhand');
    f.style = 'judo';
    expect(neutralStarter(f, 'H')!.id).toBe('judo_seoi');
    expect(starterMove(f, 'H', 'F')!.id).toBe('judo_tomoe');
    expect(neutralStarter(f, 'P')!.id).toBe('jab');
  });

  it('a judo throw beats a block and lands the victim behind the thrower', () => {
    const s = face(0.9);
    P1(s).style = 'judo';
    const events = run(s, 70, heavy, input({ block: true }));
    const hit = events.find((e) => e.type === 'HIT');
    expect(hit).toMatchObject({ attack: 'judo_seoi', blocked: false });
    expect(P2(s).pos.x).toBeLessThan(P1(s).pos.x);
  });

  it('nobody can be thrown out of the air', () => {
    const s = face(0.9);
    P1(s).style = 'judo';
    const v = P2(s);
    const events = run(s, 14, (t) => { v.pos.y = 0.6; v.mode = 'AIR'; v.grounded = false; v.vel.y = 0; return heavy(t); });
    expect(events.some((e) => e.type === 'HIT')).toBe(false);
  });

  it('travels from the menu and from online messages into the match', () => {
    const mode = getMode('siege')!;
    const d = defaultChoices(mode);
    const c = normalizeChoices(mode, { ...d, slots: d.slots.map((x, i) => (i ? x : { ...x, style: 'karate' as const })) });
    expect(c.slots[0].style).toBe('karate');
    const s = createMatch(drawFighters({ ...defaultConfig('siege'), players: defaultConfig('siege').players.map((p, i) => (i ? p : { ...p, style: 'karate' as const })) }), 1);
    expect(P1(s).style).toBe('karate');
    expect(P2(s).style).not.toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'room.update', style: 'judo' }))).toEqual({ t: 'room.update', style: 'judo' });
    expect(parseClientMsg(JSON.stringify({ t: 'room.update', style: 'magic' }))).toBeNull();
  });
});

describe('room objects', () => {
  const parts = partsOf(level);
  const find = (heavyOne: boolean) => {
    const s = duelState();
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].decor === undefined) continue;
      const x = (parts[i].rect.x0 + parts[i].rect.x1) / 2;
      place(P1(s), x, parts[i].floor * 4, 1);
      const spot = grabSpot(s, level, P1(s));
      if (spot?.part === i && spot.heavy === heavyOne && x < 15) return { s, i, x, y: parts[i].floor * 4 };
    }
    throw new Error('none');
  };
  const grab = (t: number) => input({ grabPressed: t === 0 });

  it('lifts a light piece, throws it and hurts whoever it meets', () => {
    const { s, i, x, y } = find(false);
    place(P2(s), x + 3, y, -1);
    s.doors.forEach((d) => { d.state = 'BROKEN'; });
    run(s, 2, grab);
    expect(P1(s).carry).toBe(i);
    expect(s.parts[i]).toBe(GONE);
    const copy = duelState();
    applySnapshot(copy, encodeState(s));
    expect(P1(copy).carry).toBe(i);
    expect(copy.parts[i]).toBe(GONE);
    const hp = P2(s).hp;
    run(s, 60, grab);
    expect(P1(s).carry).toBe(-1);
    expect(P2(s).hp).toBeLessThan(hp);
    expect(s.shots).toHaveLength(0);
  });

  it('a blow makes the carrier drop it', () => {
    const { s } = find(false);
    place(P2(s), -10, 0);
    run(s, 2, grab);
    P1(s).action = 'HITSTUN';
    P1(s).actionDuration = 20;
    const events = run(s, 1);
    expect(P1(s).carry).toBe(-1);
    expect(events.some((e) => e.type === 'BREAK')).toBe(true);
  });

  it('a tall piece falls onto the enemy in front of it', () => {
    const { s, i, x, y } = find(true);
    place(P2(s), x + 1.4, y, -1);
    place(P1(s), x - 0.4, y, 1);
    const hp = P2(s).hp;
    const events = run(s, 30, grab);
    expect(events.some((e) => e.type === 'TOPPLE')).toBe(true);
    expect(s.parts[i]).toBe(0);
    expect(P2(s).hp).toBeLessThan(hp);
  });

  it('does nothing in modes without furniture', () => {
    const s = createMatch(defaultConfig('duel'), 1);
    s.phase = 'PLAYING';
    run(s, 5, grab);
    expect(s.fighters[0].carry).toBe(-1);
  });
});

describe('helicopter and truck', () => {
  const siege = () => {
    const c = defaultConfig('siege', { map: 'tower' });
    const s = createMatch({ ...c, players: c.players.map((p) => ({ ...p, controller: 'HUMAN' as const })) }, 3);
    return s;
  };

  it('bring the teams in during the countdown', () => {
    const s = siege();
    expect(truck(s)!.moving).toBe(true);
    expect(Math.abs(helicopter(s)!.dx)).toBeGreaterThan(5);
    run(s, 100);
    expect(truck(s)).toEqual({ dx: 0, moving: false });
    expect(helicopter(s)).toEqual({ dx: 0, rope: true });
    expect(P2(s).pos.y).toBe(16);
  });

  it('bring called bots: truck to the street, helicopter to the roof', () => {
    const s = siege();
    s.phase = 'PLAYING';
    s.playTicks = 1000;
    s.tick = 1000;
    run(s, 2, input({ addBotPressed: true }), input({ addBotPressed: true }));
    const [a, d] = s.fighters.slice(8);
    expect([a.team, d.team]).toEqual(['ATTACKER', 'DEFENDER']);
    expect(isComing(a) && isComing(d)).toBe(true);
    run(s, 40);
    expect(truck(s)!.dx).toBeGreaterThan(3);
    run(s, TUNING.rides.arriveTicks - 39);
    expect(a.action).toBe('NONE');
    expect(a.pos.x).toBeLessThan(0);
    expect(d.pos.y).toBeGreaterThan(16);
    expect(helicopter(s)!.rope).toBe(true);
    run(s, 60);
    expect(d.grounded).toBe(true);
    run(s, 200);
    expect(helicopter(s)).toBeNull();
    expect(a.stats.deaths + d.stats.deaths).toBe(0);
  });
});
