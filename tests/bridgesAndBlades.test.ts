import { describe, expect, it } from 'vitest';
import { getClip } from '@/game/anim/library';
import { BLADE_MOVES } from '@/game/combat/bladeMoves';
import { allowedBlades, BLADES, SKILL_KEYS, skillsOf, TAP_TICKS } from '@/game/combat/blades';
import { getMove, MOVES } from '@/game/combat/moves';
import { ROOM_TYPE_IDS } from '@/game/config/rooms';
import { getLevel } from '@/game/level/maps';
import { validateLevel } from '@/game/level/validate';
import { buildConfig, defaultChoices, defaultConfig, drawFighters, normalizeChoices, roomsWithout, validateChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { applySnapshot, encodeOwn, encodeState } from '@/game/net/codec';
import { SnapshotDecoder, SnapshotEncoder } from '@/game/net/binary';
import { gearAllowed, gearOfStyle, gearOfWeapon } from '@/game/sim/gear';
import { addPlayer, createMatch, stepMatch } from '@/game/sim/match';
import { MOUNT, mountOf } from '@/game/sim/mounts';
import { EMPTY_INPUT, type Fighter, type GameEvent, type InputFrame, type MatchConfig, type MatchState, type WeaponId } from '@/game/sim/types';

const frame = (o: Partial<InputFrame> = {}): InputFrame => ({ ...EMPTY_INPUT, ...o });
function run(s: MatchState, ticks: number, p1: Partial<InputFrame> = {}, p2: Partial<InputFrame> = {}): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) stepMatch(s, [frame(p1), frame(p2)], ev);
  return ev;
}
const ready = (c: MatchConfig): MatchState => {
  const s = createMatch(c, 5);
  while (s.phase === 'COUNTDOWN') run(s, 1);
  for (const f of s.fighters) { f.invulnUntil = 0; f.spawnProtected = false; }
  return s;
};
const put = (f: Fighter, x: number, y: number, facing: 1 | -1 = 1) => {
  f.pos = { x, y }; f.prevPos = { x, y }; f.vel = { x: 0, y: 0 }; f.floor = Math.floor(y / 4); f.facing = facing; f.mode = 'GROUND'; f.grounded = true; f.action = 'NONE'; f.actionTick = 0;
};
const humans = (id: string, over = {}): MatchConfig => defaultConfig(id, { slotsPerTeam: 1, bots: 0, slots: [{ controller: 'HUMAN', weapon: 'PISTOL' }, { controller: 'HUMAN', weapon: 'PISTOL' }], ...over });

describe('Twin Bridges', () => {
  const L = getLevel('bridges');
  it('is a valid, mirrored map with a gun inside each building at every bridge end', () => {
    expect(validateLevel(L)).toEqual([]);
    expect(L.guns).toHaveLength(4);
    for (const g of L.guns!) {
      expect(Math.abs(g.x)).toBeGreaterThan(8);
      expect(Math.sign(g.x)).toBe(-g.dir);
      expect(g.team).toBe(g.x < 0 ? 'ATTACKER' : 'DEFENDER');
    }
  });

  it('platforms over both bridges are reached with a plain jump', () => {
    for (const [x, y, top] of [[-4.7, 4, 5.35], [0, 4, 5.35], [-4.5, 8, 9.35]]) {
      const s = ready(humans('bridgewar'));
      const f = s.fighters[0];
      put(f, x, y);
      run(s, 1, { jumpPressed: true });
      run(s, 90);
      expect(f.pos.y).toBeCloseTo(top, 3);
    }
    // From the side platform on to the high one in the middle.
    const s = ready(humans('bridgewar'));
    put(s.fighters[0], -3.6, 9.35);
    run(s, 1, { jumpPressed: true, right: true });
    run(s, 28, { right: true });
    run(s, 60);
    expect(s.fighters[0].pos.y).toBeCloseTo(10.6, 3);
  });

  it('one can walk from the yard over the stairs and a bridge into the other building', () => {
    const s = ready(humans('bridgewar'));
    const f = s.fighters[0];
    put(f, -21.6, 0);
    run(s, 80, { up: true, right: true });
    run(s, 400, { right: true });
    expect(f.pos.y).toBeCloseTo(4, 3);
    expect(f.pos.x).toBeGreaterThan(9);
  });
});

describe('Mounted guns', () => {
  const at = (over = {}) => {
    const s = ready(humans('bridgewar', over));
    put(s.fighters[0], -9.8, 4, 1);
    put(s.fighters[1], 3, 4, -1);
    return s;
  };
  it('grab mans it, an attack key fires a burst, and grab lets go', () => {
    const s = at();
    const [a, b] = s.fighters;
    run(s, 1, { grabPressed: true });
    expect(mountOf(s, a)).toBe(0);
    const ev = run(s, 1, { punchPressed: true }).concat(run(s, 60));
    expect(ev.filter((e) => e.type === 'SHOT').length).toBe(Math.ceil(MOUNT.burst / MOUNT.rate));
    expect(b.hp).toBeLessThan(b.maxHp);
    expect(a.action).toBe('NONE');
    expect(a.weapon).toBe('PISTOL');
    expect(a.ammo).toBeGreaterThan(0);
    run(s, 1, { grabPressed: true });
    expect(mountOf(s, a)).toBe(-1);
  });
  it('only the own team can use it, one at a time', () => {
    const s = at();
    put(s.fighters[1], -9.3, 4);
    run(s, 1, {}, { grabPressed: true });
    expect(s.guns[0].user).toBe(-1);
  });
  it('overheats, cools down and works again', () => {
    const s = at();
    s.fighters[1].pos.x = 26; put(s.fighters[1], 26, 0);
    run(s, 1, { grabPressed: true });
    const ev = run(s, 400, { fire: true, aim: 1 });
    expect(ev.some((e) => e.type === 'MOUNT' && e.action === 'HOT')).toBe(true);
    const hot = s.guns[0].hot;
    run(s, 200);
    expect(s.guns[0].hot).toBe(false);
    expect(hot || s.guns[0].heat < 1).toBe(true);
    expect(run(s, 10, { fire: true, aim: 1 }).some((e) => e.type === 'SHOT')).toBe(true);
  });
  it('up and down aim within limits; a step back, a jump and a KO let go', () => {
    const s = at();
    const a = s.fighters[0];
    run(s, 1, { grabPressed: true });
    run(s, 200, { up: true });
    expect(s.guns[0].aim).toBeCloseTo(MOUNT.maxAim);
    expect(a.pos.y).toBeCloseTo(4);
    run(s, 1, { left: true });
    expect(mountOf(s, a)).toBe(-1);
    put(a, -9.8, 4);
    run(s, 1, { grabPressed: true });
    run(s, 1, { jumpPressed: true });
    expect(mountOf(s, a)).toBe(-1);
    put(a, -9.8, 4);
    run(s, 1, { grabPressed: true });
    expect(mountOf(s, a)).toBe(0);
    a.action = 'KNOCKDOWN'; a.actionDuration = 40;
    run(s, 1);
    expect(s.guns[0].user).toBe(-1);
  });
  it('travels in snapshots', () => {
    const s = at();
    run(s, 1, { grabPressed: true });
    run(s, 12, { fire: true, aim: 1 });
    const enc = new SnapshotEncoder();
    enc.next(s.tick, encodeState(s), []);
    const got = new SnapshotDecoder().decode(enc.packet({ own: null }, encodeOwn(s.fighters[0], 1)))!;
    const c = createMatch(s.config, 5);
    applySnapshot(c, got.s);
    expect(c.guns[0]).toMatchObject({ user: s.fighters[0].id, hot: false, shotAt: s.guns[0].shotAt });
    expect(c.guns[0].heat).toBeCloseTo(s.guns[0].heat, 2);
  });
  it('bots man the guns and hurt people with them, and matches make progress', () => {
    let manned = 0;
    let shots = 0;
    let score = 0;
    for (const seed of [1, 2, 3]) {
      const mode = getMode('bridgewar')!;
      const c = normalizeChoices(mode, { ...defaultChoices(mode), slots: undefined }, 0);
      const s = createMatch(drawFighters({ ...buildConfig(mode, c), players: buildConfig(mode, c).players.map((p) => ({ ...p, controller: 'CPU' as const })) }, () => 0.4), seed);
      const ev: GameEvent[] = [];
      while (s.phase !== 'ENDED' && s.tick < 60 * 200) { stepMatch(s, [], ev); manned += s.guns.some((g) => g.user >= 0) ? 1 : 0; }
      shots += ev.filter((e) => e.type === 'HIT' && e.attack === 'mount_gun').length;
      score += ev.filter((e) => e.type === 'KO' || (e.type === 'FLAG' && e.action === 'TAKEN')).length;
      expect(s.fighters.every((f) => Number.isFinite(f.pos.x))).toBe(true);
    }
    expect(manned).toBeGreaterThan(300);
    expect(shots).toBeGreaterThan(20);
    expect(score).toBeGreaterThan(5);
  });
});

describe('Blade Masters', () => {
  const duel = (w: WeaponId, rule: 'ALL' | 'DEFAULT' = 'ALL') => {
    const mode = getMode('blades')!;
    const s = ready(buildConfig(mode, normalizeChoices(mode, { ...defaultChoices(mode), slotsPerTeam: 1, slots: [{ controller: 'HUMAN', weapon: w }, { controller: 'HUMAN', weapon: w }] }), rule));
    put(s.fighters[0], -11, 0, 1);
    put(s.fighters[1], -9.9, 0, -1);
    s.fighters[0].energy = 100;
    return s;
  };
  const PRESS = { P: 'punchPressed', K: 'kickPressed', W: 'weaponPressed', H: 'heavyPressed', S: 'specialPressed' } as const;
  const use = (s: MatchState, k: (typeof SKILL_KEYS)[number]) => (k === 'L' ? run(s, 3, { block: true }).concat(run(s, 1)) : run(s, 1, { [PRESS[k]]: true }));

  it('has three blades with six different skills, apart from the ordinary moves', () => {
    expect(BLADES).toEqual(['COMBAT_KNIFE', 'KATANA', 'LASER_KNIFE']);
    const ids = BLADES.flatMap((w) => SKILL_KEYS.map((k) => skillsOf(w)![k].id));
    expect(new Set(ids).size).toBe(18);
    expect(BLADE_MOVES).toHaveLength(18);
    for (const id of ids) { expect(getClip(getMove(id)!.clip)).toBeTruthy(); expect(MOVES.some((m) => m.id === id)).toBe(false); }
  });

  for (const w of BLADES) for (const k of SKILL_KEYS) {
    it(`${w}: ${k} starts its skill and hurts somebody in front`, () => {
      const s = duel(w);
      const m = skillsOf(w)![k];
      const start = use(s, k);
      expect(start.some((e) => e.type === 'ATTACK_START' && e.attack === m.id)).toBe(true);
      const ev = run(s, 70);
      expect(ev.filter((e) => e.type === 'HIT' && e.attack === m.id)).toHaveLength(1);
      if (m.cost?.energy) expect(s.fighters[0].energy).toBeLessThan(100 - m.cost.energy + 10);
    });
  }

  it('holding L blocks and is no skill', () => {
    const s = duel('KATANA');
    run(s, TAP_TICKS + 5, { block: true });
    expect(s.fighters[0].action).toBe('BLOCK');
    expect(run(s, 5).some((e) => e.type === 'ATTACK_START')).toBe(false);
  });

  it('skills chain into other skills on hit, and need their energy', () => {
    const s = duel('COMBAT_KNIFE');
    run(s, 1, { punchPressed: true });
    while (!s.fighters[0].attackHitIds.length) run(s, 1);
    const ev = run(s, 1, { heavyPressed: true }).concat(run(s, 8));
    expect(ev.some((e) => e.type === 'ATTACK_START' && e.attack === 'knife_rise')).toBe(true);
    const t = duel('COMBAT_KNIFE');
    t.fighters[0].energy = 39;
    expect(run(t, 5, { specialPressed: true }).some((e) => e.type === 'ATTACK_START')).toBe(false);
  });

  it('production allows only the standard knife, whatever was asked for', () => {
    expect(allowedBlades('DEFAULT')).toEqual(['COMBAT_KNIFE']);
    const mode = getMode('blades')!;
    const c = normalizeChoices(mode, { ...defaultChoices(mode), slots: [{ controller: 'HUMAN', weapon: 'KATANA', style: 'karate' }, { controller: 'CPU', weapon: 'SHOTGUN' }] });
    const cfg = drawFighters(buildConfig(mode, c));
    expect(cfg.rules.blades).toBe('DEFAULT');
    expect(cfg.players.map((p) => p.weapon)).toEqual(['COMBAT_KNIFE', 'COMBAT_KNIFE']);
    expect(cfg.players.every((p) => !p.style && !p.tools)).toBe(true);
    const s = createMatch({ ...cfg, players: [{ ...cfg.players[0], weapon: 'KATANA' }, cfg.players[1]] }, 1);
    expect(s.fighters[0].weapon).toBe('COMBAT_KNIFE');
    expect(addPlayer(s, { team: 'ATTACKER', weapon: 'KATANA', controller: 'HUMAN', bots: 0 }).weapon).toBe('COMBAT_KNIFE');
    expect(gearAllowed(s, gearOfWeapon('KATANA'))).toBe(false);
    expect(gearAllowed(s, gearOfStyle('karate'))).toBe(false);
  });

  it('a test at home allows all three and nothing else', () => {
    const s = duel('LASER_KNIFE');
    expect(s.fighters[0].weapon).toBe('LASER_KNIFE');
    for (const w of BLADES) expect(gearAllowed(s, gearOfWeapon(w))).toBe(true);
    for (const w of ['FISTS', 'PISTOL', 'MACHETE'] as WeaponId[]) expect(gearAllowed(s, gearOfWeapon(w))).toBe(false);
    run(s, 2, { gear: gearOfWeapon('KATANA') });
    expect(s.fighters[0].weapon).toBe('KATANA');
  });

  it('has no mounted guns and no rooms without blades', () => {
    const mode = getMode('blades')!;
    expect(createMatch(defaultConfig('blades', { map: 'bridges' }), 1).guns).toEqual([]);
    expect(roomsWithout(mode).sort()).toEqual(['fightclub', 'western']);
    for (const room of ROOM_TYPE_IDS) expect(validateChoices(mode, normalizeChoices(mode, { ...defaultChoices(mode), room }))).toEqual([]);
  });

  it('computer fighters use nearly every skill of every blade', () => {
    const used = new Set<string>();
    for (let seed = 1; seed <= 9; seed++) {
      const w = BLADES[seed % 3];
      const s = duel(w);
      s.config.players.forEach((p) => { p.controller = 'CPU'; });
      const ev: GameEvent[] = [];
      s.rngState = seed * 991;
      while (s.phase !== 'ENDED' && s.tick < 60 * 120) stepMatch(s, [], ev);
      for (const e of ev) if (e.type === 'ATTACK_START') used.add(e.attack);
      expect(ev.some((e) => e.type === 'KO')).toBe(true);
    }
    expect([...used].every((id) => getMove(id)?.skill)).toBe(true);
    expect(used.size).toBeGreaterThanOrEqual(16);
  });
});
