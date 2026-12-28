import { describe, expect, it } from 'vitest';
import { runSoak } from '../scripts/soakCore';
import { dummyInput } from '@/game/ai/brain';
import { TUNING } from '@/game/config/tuning';
import { getLevel, MAPS } from '@/game/level/maps';
import { validateLevel } from '@/game/level/validate';
import { buildConfig, defaultChoices, defaultConfig, mapSupports, normalizeChoices, optionsFor, validateChoices } from '@/game/modes/build';
import { getMode, MODES, modesByCategory } from '@/game/modes/registry';
import { computeRewards, ONLINE_BONUS } from '@/game/modes/rewards';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { Fx } from '@/game/render/fx';
import { PALETTES, Renderer } from '@/game/render/renderer';
import { bossOf, computeResults, createMatch, stepMatch } from '@/game/sim/match';
import { tickObjective } from '@/game/sim/objectives';
import { EMPTY_INPUT, MAP_IDS, type Fighter, type GameEvent, type MatchConfig, type MatchState, type Team } from '@/game/sim/types';

const inputsFor = (s: MatchState) => s.config.players.map(() => EMPTY_INPUT);

/** A PLAYING match where every fighter is parked dead (no respawn) so tests place only who they need. */
function parked(config: MatchConfig, seed = 5): MatchState {
  const s = createMatch(config, seed);
  s.phase = 'PLAYING';
  for (const f of s.fighters) park(f);
  return s;
}
function park(f: Fighter) {
  f.action = 'DEAD';
  f.hp = 0;
  f.respawnAt = Number.MAX_SAFE_INTEGER;
  f.pos = { x: 0, y: -50 };
}
function revive(f: Fighter, x: number, y: number) {
  f.action = 'NONE';
  f.hp = f.maxHp;
  f.pos = { x, y };
  f.prevPos = { x, y };
  f.vel = { x: 0, y: 0 };
  const floor = Math.round(y / 4);
  f.floor = floor as Fighter['floor'];
}
const bossesOf = (s: MatchState, team: Team) => s.fighters.filter((f) => f.isBoss && f.team === team);

// ---------------------------------------------------------------- registry (T-R*)
describe('mode registry (T-R1, T-R2)', () => {
  it('has 16 modes in 4 categories; every default is valid and every listed map is compatible', () => {
    expect(MODES).toHaveLength(16);
    const cats = modesByCategory();
    expect(cats.map((c) => c.category)).toEqual(['STORY', 'QUICK', 'STRATEGIC', 'PRACTICE']);
    expect(cats.map((c) => c.modes.length)).toEqual([1, 6, 6, 3]);
    for (const mode of MODES) {
      const c = defaultChoices(mode);
      expect(validateChoices(mode, c), mode.id).toEqual([]);
      for (const objective of mode.objectives) {
        const o = optionsFor(mode, { objective, teamCount: c.teamCount });
        expect(o.maps.length, `${mode.id}/${objective}`).toBeGreaterThan(0);
        for (const m of o.maps) expect(mapSupports(m, objective, o.teamCounts[0])).toBe(true);
      }
    }
  });

  it('buildConfig produces the slot and bot layout of each mode (§5)', () => {
    const expected: Record<string, { bosses: number; fighters: number; teams: number }> = {
      duel: { bosses: 2, fighters: 2, teams: 2 },
      duo: { bosses: 4, fighters: 4, teams: 2 },
      tdm: { bosses: 6, fighters: 12, teams: 2 },
      ffa: { bosses: 4, fighters: 4, teams: 4 },
      siege: { bosses: 2, fighters: 8, teams: 2 },
      ctf: { bosses: 4, fighters: 12, teams: 2 },
      territory: { bosses: 4, fighters: 12, teams: 2 },
      alliance: { bosses: 4, fighters: 16, teams: 2 },
      'vs-ai': { bosses: 2, fighters: 8, teams: 2 },
      training: { bosses: 2, fighters: 4, teams: 2 },
    };
    for (const [id, e] of Object.entries(expected)) {
      const s = createMatch(defaultConfig(id), 1);
      expect(s.fighters.filter((f) => f.isBoss), id).toHaveLength(e.bosses);
      expect(s.fighters, id).toHaveLength(e.fighters);
      expect(s.teams, id).toHaveLength(e.teams);
    }
  });

  it('normalizeChoices repairs invalid input and caps keyboard humans', () => {
    const duo = getMode('duo')!;
    const c = normalizeChoices(duo, { map: 'tower', timerSeconds: 7, slots: Array(4).fill({ controller: 'HUMAN', weapon: 'FISTS' }) });
    expect(validateChoices(duo, c)).toEqual([]);
    expect(c.slots.filter((s) => s.controller === 'HUMAN')).toHaveLength(duo.humans.max);
    expect(validateChoices(getMode('training')!, defaultChoices(getMode('training')!), { online: true })).toContain('mode is local only');
  });

  it('siege mode keeps the classic layout and fighter ids', () => {
    const s = createMatch(defaultConfig('siege'), 3);
    expect(s.fighters.map((f) => f.team)).toEqual(['ATTACKER', 'ATTACKER', 'ATTACKER', 'ATTACKER', 'DEFENDER', 'DEFENDER', 'DEFENDER', 'DEFENDER']);
    expect(bossOf(s, 'ATTACKER').id).toBe(0);
    expect(bossOf(s, 'DEFENDER').id).toBe(4);
  });

  it('every bot belongs to a boss of its own team (T-M3)', () => {
    const s = createMatch(defaultConfig('alliance'), 2);
    for (const f of s.fighters.filter((x) => !x.isBoss)) {
      const boss = s.fighters.find((b) => b.isBoss && b.playerIndex === f.owner)!;
      expect(boss.team).toBe(f.team);
    }
  });
});

// ---------------------------------------------------------------- maps (T-L1)
describe('battlefields (T-L1)', () => {
  it('every map validates and has spawns for its teams', () => {
    for (const id of MAP_IDS) {
      const L = getLevel(id);
      expect(validateLevel(L), id).toEqual([]);
      expect(L.spawns.ATTACKER?.length, id).toBeGreaterThan(0);
      expect(L.spawns.DEFENDER?.length, id).toBeGreaterThan(0);
      expect(MAPS[id].name.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------- objectives (T-O*)
describe('objectives (T-O*)', () => {
  it('DEATHMATCH: boss and bot KOs score, the limit ends the match with SCORE (T-O1)', () => {
    const cfg = defaultConfig('tdm', { scoreLimit: 20 });
    const s = parked(cfg);
    const L = getLevel(cfg.map);
    const [a] = bossesOf(s, 'ATTACKER');
    const [d] = bossesOf(s, 'DEFENDER');
    const bot = s.fighters.find((f) => !f.isBoss && f.team === 'DEFENDER')!;
    const ev: GameEvent[] = [{ type: 'KO', victim: d.id, killer: a.id, x: 0, y: 0 }, { type: 'KO', victim: bot.id, killer: a.id, x: 0, y: 0 }];
    tickObjective(s, L, ev, 0);
    expect(s.score.ATTACKER).toBe(cfg.rules.bossKoPoints + cfg.rules.botKoPoints);
    expect(s.phase).toBe('PLAYING');
    s.score.ATTACKER = 19;
    tickObjective(s, L, [{ type: 'KO', victim: bot.id, killer: a.id, x: 0, y: 0 }], 0);
    expect(s.phase).toBe('ENDED');
    expect(s.winner).toBe('ATTACKER');
    expect(s.endReason).toBe('SCORE');
  });

  it('DEATHMATCH: team kills and falls score nothing; a timeout tie is a draw (T-O2)', () => {
    const cfg = defaultConfig('duo', { timerSeconds: 180 });
    const s = parked(cfg);
    const [a1, a2] = bossesOf(s, 'ATTACKER');
    tickObjective(s, getLevel(cfg.map), [{ type: 'KO', victim: a2.id, killer: a1.id, x: 0, y: 0 }, { type: 'KO', victim: a1.id, killer: -1, x: 0, y: 0 }], 0);
    expect(s.score.ATTACKER).toBe(0);
    s.timeLeftTicks = 1;
    const ev: GameEvent[] = [];
    stepMatch(s, inputsFor(s), ev);
    expect(s.phase).toBe('ENDED');
    expect(s.winner).toBeNull();
    expect(ev.some((e) => e.type === 'MATCH_END' && e.winner === null && e.reason === 'TIMEOUT')).toBe(true);
  });

  it('CTF: take, drop on KO, return by touch, auto-return, capture only while own flag is home (T-O3, T-O4)', () => {
    const cfg = defaultConfig('ctf', { map: 'foundry' });
    const s = parked(cfg);
    const L = getLevel('foundry');
    const bases = L.ctfBases!;
    const [a] = bossesOf(s, 'ATTACKER');
    const [d] = bossesOf(s, 'DEFENDER');
    const defFlag = s.ctf.find((f) => f.team === 'DEFENDER')!;
    const atkFlag = s.ctf.find((f) => f.team === 'ATTACKER')!;
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { s.tick++; s.playTicks++; tickObjective(s, L, [], 0); } };

    // Attacker takes the defender flag.
    revive(a, bases.DEFENDER!.x, bases.DEFENDER!.y);
    tick();
    expect(defFlag.carrier).toBe(a.id);
    expect(defFlag.atHome).toBe(false);

    // Carrier KO'd mid-field: the flag drops where they fell.
    a.pos = { x: 0, y: 0 };
    tick();
    park(a);
    tick();
    expect(defFlag.carrier).toBe(-1);
    expect(defFlag.x).toBeCloseTo(0, 5);

    // A defender touching it returns it home.
    revive(d, 0, 0);
    tick();
    expect(defFlag.atHome).toBe(true);
    expect(defFlag.x).toBe(bases.DEFENDER!.x);
    park(d);

    // Dropped flags return by themselves after returnSeconds.
    revive(a, bases.DEFENDER!.x, bases.DEFENDER!.y);
    tick();
    a.pos = { x: 3, y: 0 };
    tick();
    park(a);
    tick();
    expect(defFlag.atHome).toBe(false);
    tick(TUNING.modes.ctf.returnSeconds * 60);
    expect(defFlag.atHome).toBe(true);

    // No capture while the carrier's own flag is away.
    revive(a, bases.DEFENDER!.x, bases.DEFENDER!.y);
    tick();
    atkFlag.atHome = false;
    atkFlag.x = 5;
    atkFlag.droppedAt = s.tick;
    a.pos = { x: bases.ATTACKER!.x, y: bases.ATTACKER!.y };
    tick();
    expect(s.score.ATTACKER).toBe(0);
    // Own flag back home → the capture scores and resets the enemy flag.
    atkFlag.atHome = true;
    atkFlag.x = bases.ATTACKER!.x;
    tick();
    expect(s.score.ATTACKER).toBe(1);
    expect(defFlag.atHome).toBe(true);
    expect(defFlag.carrier).toBe(-1);
  });

  it('TERRITORY: 5 s capture, contested freeze, 1 point per second per zone, limit ends (T-O5)', () => {
    const cfg = defaultConfig('territory', { scoreLimit: 100 });
    const s = parked(cfg);
    const L = getLevel(cfg.map);
    const zone = L.zones![0];
    const [a] = bossesOf(s, 'ATTACKER');
    const [d] = bossesOf(s, 'DEFENDER');
    const cx = (zone.rect.x0 + zone.rect.x1) / 2;
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { s.tick++; s.playTicks++; tickObjective(s, L, [], 0); } };

    revive(a, cx, zone.rect.y0);
    tick(TUNING.modes.territory.captureSeconds * 60 - 2);
    expect(s.zones[0].owner).toBeNull();
    tick(2);
    expect(s.zones[0].owner).toBe('ATTACKER');

    // Contested: progress frozen.
    revive(d, cx, zone.rect.y0);
    const before = s.zones[0].progress;
    tick(120);
    expect(s.zones[0].contested).toBe(true);
    expect(s.zones[0].progress).toBe(before);
    park(d);

    const score = s.score.ATTACKER;
    tick(600);
    expect(s.score.ATTACKER - score).toBe(10 * TUNING.modes.territory.pointsPerSecond);
    s.score.ATTACKER = 99;
    tick(60);
    expect(s.phase).toBe('ENDED');
    expect(s.endReason).toBe('SCORE');
    expect(s.winner).toBe('ATTACKER');
  });

  it('TRAINING never times out and idle dummies send no input (T-O6)', () => {
    const s = createMatch(defaultConfig('training', { dummy: 'IDLE' }), 4);
    for (let t = 0; t < 10 * 60 * 60; t++) stepMatch(s, inputsFor(s), []);
    expect(s.phase).toBe('PLAYING');
    const dummy = s.fighters.find((f) => f.team !== s.config.players[0].team)!;
    expect(dummyInput(s, dummy, 'IDLE')).toEqual(EMPTY_INPUT);
  });
});

// ---------------------------------------------------------------- AI (T-A*)
describe('mode AI (T-A1, T-A2, T-A3)', () => {
  it('HARD reacts faster than EASY', () => {
    expect(TUNING.aiLevels.HARD.reactionMax).toBeLessThan(TUNING.aiLevels.EASY.reactionMin);
  });

  for (const mode of ['duel', 'duo', 'tdm', 'ffa', 'ctf', 'territory', 'alliance', 'vs-ai', 'training', 'custom']) {
    it(`CPU-only soak: ${mode}`, () => {
      const report = runSoak(2, 500, mode, 60);
      expect(report.failures, report.failures.join('\n')).toEqual([]);
      if (mode !== 'training') expect(report.kos, 'bots engage').toBeGreaterThan(0);
    });
  }
});

// ---------------------------------------------------------------- rewards (T-R3)
describe('rewards (T-R3)', () => {
  const finished = (id: string, winner: Team | null, opts: { minutes?: number; score?: Partial<Record<Team, number>> } = {}) => {
    const s = createMatch(defaultConfig(id), 1);
    s.phase = 'ENDED';
    s.winner = winner;
    s.endReason = 'TIMEOUT';
    s.playTicks = (opts.minutes ?? 0) * 3600;
    Object.assign(s.score, opts.score ?? {});
    return computeResults(s);
  };

  it('win / loss / draw base values', () => {
    const duel = getMode('duel')!;
    expect(computeRewards(finished('duel', 'ATTACKER'), duel, 0).xp).toBe(duel.rewards.win);
    expect(computeRewards(finished('duel', 'ATTACKER'), duel, 1).xp).toBe(duel.rewards.loss);
    expect(computeRewards(finished('duel', null), duel, 0)).toMatchObject({ xp: duel.rewards.draw, result: 'DRAW' });
  });

  it('per minute, per score, cap and online bonus', () => {
    const ctf = getMode('ctf')!;
    const r = computeRewards(finished('ctf', 'ATTACKER', { minutes: 3, score: { ATTACKER: 2 } }), ctf, 0);
    expect(r.xp).toBe(ctf.rewards.win + 2 * ctf.rewards.perScore + 3 * ctf.rewards.perMinute);
    const capped = computeRewards(finished('ctf', 'ATTACKER', { minutes: 60, score: { ATTACKER: 5 } }), ctf, 0);
    expect(capped.xp).toBe(ctf.rewards.maxPerMatch);
    const online = computeRewards(finished('ctf', 'ATTACKER', { minutes: 60, score: { ATTACKER: 5 } }), ctf, 0, { online: true });
    expect(online.xp).toBe(Math.round(ctf.rewards.maxPerMatch * (1 + ONLINE_BONUS)));
  });

  it('vs-AI difficulty factor, FFA second place, custom is unranked', () => {
    const vs = getMode('vs-ai')!;
    const base = computeRewards(finished('vs-ai', 'ATTACKER'), vs, 0, { ai: 'NORMAL' }).xp;
    expect(computeRewards(finished('vs-ai', 'ATTACKER'), vs, 0, { ai: 'EASY' }).xp).toBe(Math.round(base * 0.5));
    expect(computeRewards(finished('vs-ai', 'ATTACKER'), vs, 0, { ai: 'HARD' }).xp).toBe(Math.round(base * 1.5));
    const ffa = getMode('ffa')!;
    const res = finished('ffa', 'ATTACKER', { score: { ATTACKER: 8, DEFENDER: 5, EMERALD: 2, AMBER: 1 } });
    expect(computeRewards(res, ffa, 1)).toMatchObject({ placement: 2, xp: ffa.rewards.draw });
    expect(computeRewards(finished('custom', 'ATTACKER'), getMode('custom')!, 0).xp).toBe(0);
  });
});

// ---------------------------------------------------------------- codec (T-N1)
describe('snapshot codec v2 (T-N1)', () => {
  it('round-trips score, flags, zones, squads, CPU bits and a draw', () => {
    for (const id of ['ctf', 'territory', 'ffa']) {
      const cfg = defaultConfig(id);
      const a = createMatch(cfg, 11);
      for (let t = 0; t < 900; t++) stepMatch(a, inputsFor(a), []);
      a.score.ATTACKER = 3;
      if (a.ctf.length) { a.ctf[0].atHome = false; a.ctf[0].x = 1.5; a.ctf[0].droppedAt = a.tick; }
      if (a.zones.length) { a.zones[1].owner = 'DEFENDER'; a.zones[1].progress = 0.5; a.zones[1].contested = true; }
      a.config.players[0].controller = 'CPU';
      a.phase = 'ENDED';
      a.winner = null;
      a.endReason = 'SCORE';
      const b = createMatch({ ...cfg, players: cfg.players.map((p) => ({ ...p, controller: 'HUMAN' as const })) }, 11);
      applySnapshot(b, JSON.parse(JSON.stringify(encodeState(a))));
      expect(b.score, id).toEqual(a.score);
      expect(b.ctf, id).toEqual(a.ctf);
      expect(b.zones.map((z) => ({ ...z, progress: Math.round(z.progress * 100) })), id).toEqual(a.zones.map((z) => ({ ...z, progress: Math.round(z.progress * 100) })));
      expect(b.squads.map((q) => q.command), id).toEqual(a.squads.map((q) => q.command));
      expect(b.config.players.map((p) => p.controller), id).toEqual(a.config.players.map((p) => p.controller));
      expect([b.phase, b.winner, b.endReason], id).toEqual(['ENDED', null, 'SCORE']);
    }
  });
});

// ---------------------------------------------------------------- renderer (T-V1)
describe('renderer smoke for every mode and battlefield (T-V1)', () => {
  it('draws without errors or non-finite coordinates', () => {
    (globalThis as unknown as { window: unknown }).window = { devicePixelRatio: 1 };
    let bad = 0;
    const gradient = { addColorStop: () => {} };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
        if (prop === 'measureText') return (t: string) => ({ width: t.length * 7 });
        return (...args: unknown[]) => { if (args.some((x) => typeof x === 'number' && !Number.isFinite(x))) bad++; };
      },
      set(target, prop: string, value) { target[prop] = value; return true; },
    });
    const canvas = { width: 0, height: 0, getContext: () => ctx, getBoundingClientRect: () => ({ width: 1366, height: 768 }) } as unknown as HTMLCanvasElement;
    (globalThis as unknown as { document: unknown }).document = { createElement: () => canvas };
    for (const mode of MODES) {
      for (const objective of mode.objectives) {
        const c0 = normalizeChoices(mode, { objective }, 99);
        for (const map of optionsFor(mode, c0).maps) {
          const cfg = buildConfig(mode, normalizeChoices(mode, { ...c0, map }, 99));
          const s = createMatch(cfg, 3);
          const r = new Renderer(canvas, getLevel(map));
          const fx = new Fx();
          for (let t = 0; t < 400; t++) {
            stepMatch(s, inputsFor(s), []);
            if (t % 100 === 0) {
              r.render(s, 0.5, fx, {
                palette: PALETTES.standard, showHints: true, debug: t === 0, showFps: false, fps: 60, stepMs: 0, now: t * 16,
                banners: [], toasts: [], smallWindow: false,
              });
            }
          }
        }
      }
    }
    expect(bad).toBe(0);
  });
});
