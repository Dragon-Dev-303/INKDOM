import { describe, expect, it } from 'vitest';
import { SPELLS } from '@/game/combat/blades';
import { MAGIC_MOVES } from '@/game/combat/magicMoves';
import { SIGNATURE_MOVES, signatureOf } from '@/game/combat/signatureMoves';
import { CHARACTER_IDS, CHARACTERS } from '@/game/config/characters';
import { mayUse, typeAllows, weaponFor } from '@/game/config/limits';
import { getRoomType } from '@/game/config/rooms';
import { getWeapon, WEAPONS } from '@/game/config/weapons';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';

const room = getRoomType(null);
const duel = (character: string, weapon = 'PISTOL', other = 'warrior'): MatchState => {
  const c = defaultConfig('duel');
  c.players[0] = { ...c.players[0], controller: 'HUMAN', character: character as never, weapon: weapon as never };
  c.players[1] = { ...c.players[1], controller: 'HUMAN', character: other as never, weapon: 'FISTS' };
  const s = createMatch(c, 5);
  while (s.phase === 'COUNTDOWN') stepMatch(s, [EMPTY_INPUT, EMPTY_INPUT], []);
  for (const f of s.fighters) { f.invulnUntil = 0; f.spawnProtected = false; }
  return s;
};
const act = (s: MatchState, over: Partial<InputFrame>, after = 0) => { const events: GameEvent[] = []; stepMatch(s, [{ ...EMPTY_INPUT, ...over }, EMPTY_INPUT], events); for (let i = 0; i < after; i++) stepMatch(s, [EMPTY_INPUT, EMPTY_INPUT], events); return events; };
const face = (s: MatchState, gap: number) => { const [a, b] = s.fighters; b.pos = { x: a.pos.x + gap, y: a.pos.y }; a.facing = 1; b.facing = -1; };

describe('what each fighter type may carry', () => {
  it('mage nothing, warrior no guns, commander one hand only', () => {
    const list = (who: string) => WEAPONS.filter((w) => w.id !== 'FISTS' && typeAllows(who, w.id));
    expect(list('mage')).toHaveLength(0);
    expect(list('warrior').length).toBeGreaterThan(3);
    expect(list('warrior').some((w) => w.kind === 'gun')).toBe(false);
    expect(list('commander').every((w) => ['pistol', 'knife', 'blade'].includes(w.cls!))).toBe(true);
    for (const c of CHARACTERS) for (const w of c.arms.first) expect(typeAllows(c.id, w), `${c.id} ${w}`).toBe(true);
  });

  it('whoever comes with something else gets a weapon of their type', () => {
    for (const who of CHARACTER_IDS) for (const w of WEAPONS) expect(mayUse(who, room, weaponFor(who, room, w.id)), `${who} ${w.id}`).toBe(true);
    expect(duel('mage').fighters[0].weapon).toBe('FISTS');
    expect(getWeapon(duel('warrior').fighters[0].weapon).kind).not.toBe('gun');
    expect(duel('sniper', 'SNIPER').fighters[0].weapon).toBe('SNIPER');
  });

  it('every type has its own badge and special move', () => {
    expect(new Set(CHARACTERS.map((c) => c.badge.name)).size).toBe(CHARACTERS.length);
    expect(SIGNATURE_MOVES).toHaveLength(CHARACTER_IDS.length - 1);
    for (const who of CHARACTER_IDS) {
      if (who === 'mage') continue;
      const s = duel(who);
      s.fighters[0].energy = 100;
      face(s, 1.5);
      act(s, { down: true });
      act(s, { down: true, specialPressed: true });
      act(s, { down: true });
      expect(s.fighters[0].moveId, who).toBe(signatureOf(who)!.id);
    }
  });

  it('a commander without a squad may call one bot; others may not', () => {
    const call = (who: string) => { const s = duel(who); act(s, { addBotPressed: true }, 5); act(s, { addBotPressed: true }, 5); return s.fighters.length; };
    expect(call('commander')).toBe(3);
    expect(call('warrior')).toBe(2);
  });
});

describe('magic', () => {
  it('has twelve spells, and each one can be cast', () => {
    expect(new Set(MAGIC_MOVES.map((m) => m.id)).size).toBe(12);
    const keys = { P: 'punchPressed', K: 'kickPressed', W: 'weaponPressed', H: 'heavyPressed', S: 'specialPressed' } as const;
    for (const low of [false, true]) for (const [k, key] of Object.entries(keys)) {
      const s = duel('mage');
      s.fighters[0].energy = 100;
      face(s, 2.5);
      if (low) act(s, { down: true });
      act(s, { down: low, [key]: true });
      expect(s.fighters[0].moveId, `${low} ${k}`).toBe(SPELLS[low ? 1 : 0][k as keyof typeof keys].id);
    }
    for (const low of [false, true]) {
      const s = duel('mage');
      s.fighters[0].energy = 100;
      face(s, 2.5);
      for (let i = 0; i < 4; i++) act(s, { down: low, block: true });
      act(s, { down: low });
      expect(s.fighters[0].moveId, `block key ${low}`).toBe(SPELLS[low ? 1 : 0].L.id);
    }
  });

  it.each(MAGIC_MOVES.filter((m) => !m.heal).map((m) => [m.name, m] as const))('%s hurts', (_, m) => {
    const low = Object.values(SPELLS[1]).includes(m);
    const k = Object.entries(SPELLS[low ? 1 : 0]).find(([, x]) => x === m)![0];
    const s = duel('mage');
    const [a, b] = s.fighters;
    a.energy = 100;
    // The pull of a black hole needs somebody near; the others may be further away.
    face(s, m.shot ? 3.2 : m.stunt ? 3.5 : 1.3);
    const hp = b.hp;
    const key = { P: 'punchPressed', K: 'kickPressed', W: 'weaponPressed', H: 'heavyPressed', S: 'specialPressed' }[k];
    if (key) act(s, { down: low, [key]: true }, 170);
    else { for (let i = 0; i < 4; i++) act(s, { down: low, block: true }); act(s, { down: low }, 170); }
    expect(b.hp, m.id).toBeLessThan(hp);
    expect(a.hp).toBe(a.maxHp);
  });

  it('healing light heals', () => {
    const s = duel('mage');
    const [a] = s.fighters;
    a.energy = 100; a.hp = 50;
    act(s, { down: true });
    // Second book, block key: tap.
    const book = Object.entries(SPELLS[1]).find(([, m]) => m.heal)![0];
    if (book === 'L') { for (let i = 0; i < 4; i++) act(s, { down: true, block: true }); act(s, { down: true }, 60); }
    else act(s, { down: true, weaponPressed: true }, 60);
    expect(a.hp).toBeGreaterThan(60);
  });
});

describe('spinning kicks', () => {
  it.each([
    ['kick_360', { kickPressed: true, heavyPressed: true }], ['kick_540', { kickPressed: true, specialPressed: true }],
    ['kick_720', { heavyPressed: true, specialPressed: true }], ['kick_hurricane', { kickPressed: true, heavyPressed: true, specialPressed: true }],
    ['kick_wheel', { down: true, kickPressed: true, heavyPressed: true }], ['kick_hook', { right: true, kickPressed: true, heavyPressed: true }],
  ] as const)('%s starts and hits', (id, input) => {
    const s = duel('warrior', 'FISTS');
    s.fighters[0].energy = 100;
    face(s, 1.2);
    const hp = s.fighters[1].hp;
    act(s, input);
    act(s, { down: 'down' in input, right: 'right' in input });
    expect(s.fighters[0].moveId).toBe(id);
    act(s, {}, 80);
    expect(s.fighters[1].hp).toBeLessThan(hp);
  });

  it('four kicks in a row end in a 360', () => {
    const s = duel('warrior', 'FISTS');
    face(s, 1);
    const seen = new Set<string>();
    for (let i = 0; i < 140; i++) { act(s, { kickPressed: i % 4 === 0 }); if (s.fighters[0].moveId) seen.add(s.fighters[0].moveId); }
    expect([...seen]).toContain('kick_360');
  });
});

it('CPU fighters of every type play a whole duel', () => {
  for (const who of CHARACTER_IDS) {
    const c = drawFighters(defaultConfig('duel'), () => 0.4);
    c.players = c.players.map((p, i) => ({ ...p, controller: 'CPU', character: i ? 'tank' : who, weapon: 'PISTOL' }));
    const s = createMatch(c, 9);
    for (let i = 0; i < 60 * 40; i++) stepMatch(s, [], []);
    expect(s.fighters.reduce((n, f) => n + f.stats.damage, 0), who).toBeGreaterThan(30);
  }
}, 30000);
