import { describe, expect, it } from 'vitest';
import { getClip } from '@/game/anim/library';
import { getMove, MOVES, moveTotal } from '@/game/combat/moves';
import { listMoveDocs } from '@/game/combat/movelist';
import { WEAPONS } from '@/game/config/weapons';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { plantFeet } from '@/game/render/footwork';
import { react, REACT_TICKS } from '@/game/render/reactions';
import { BONES, baseStance, clipFor, mixPose, poseFor, solveRig, type Joints } from '@/game/render/rig';
import { startMove } from '@/game/sim/combat';
import { createMatch } from '@/game/sim/match';
import type { GameEvent, InputFrame, WeaponId } from '@/game/sim/types';
import { duelState, input, P1, P2, place, run } from './helpers';

function face(weapon: WeaponId, gap: number) {
  const s = duelState({ weapons: [weapon, 'FISTS'] });
  place(P1(s), -10, 0, 1);
  place(P2(s), -10 + gap, 0, -1);
  return s;
}
/** The first move started by one press. */
function first(weapon: WeaponId, press: Partial<InputFrame>, air = false): string {
  const s = face(weapon, 14);
  if (air) { const f = P1(s); f.pos.y = 1.5; f.mode = 'AIR'; f.grounded = false; f.vel.y = 4; }
  const e = run(s, 4, (t) => (t === 0 ? input(press) : input())).find((x) => x.type === 'ATTACK_START');
  return e?.type === 'ATTACK_START' ? e.attack : '';
}

describe('many ways to use a weapon', () => {
  it('every weapon and gun has different attacks for neutral, forward, down, air and heavy', () => {
    for (const w of WEAPONS) {
      const got = [
        first(w.id, { weaponPressed: true }), first(w.id, { weaponPressed: true, right: true }), first(w.id, { weaponPressed: true, down: true }),
        first(w.id, { weaponPressed: true }, true), first(w.id, { heavyPressed: true }),
      ];
      expect(new Set(got).size, `${w.id}: ${got.join(', ')}`).toBe(5);
      if (w.kind !== 'unarmed') for (const id of got) expect(getMove(id)?.requires?.weapons, id).toContain(w.base);
    }
  });

  it('every armed strike and shot hurts someone in front of it', () => {
    for (const m of MOVES.filter((x) => x.category === 'weapon')) {
      const s = face(m.requires?.weapons?.[0] ?? 'FISTS', m.shot ? 1.3 : 0.7 + m.hit.reach * 0.4 + (m.dash ?? 0) * 0.5);
      const f = P1(s);
      if (m.trigger?.air === 'air') { f.pos.y = m.shot ? 0.2 : 0.7; f.mode = 'AIR'; f.grounded = false; }
      startMove(s, f, m, []);
      run(s, moveTotal(m) + 30);
      expect(P2(s).hp, m.id).toBeLessThan(P2(s).maxHp);
    }
  });

  it('a shot from the knee hits someone who ducks', () => {
    const s = face('PISTOL', 5);
    const ev = run(s, 50, (t) => input({ weaponPressed: t === 0, down: t < 3 }), input({ down: true }));
    expect(ev.some((e) => e.type === 'HIT' && e.attack === 'pistol_kneel')).toBe(true);
  });

  it('the shotgun jump throws the shooter up, and fanning uses three rounds', () => {
    const s = face('SHOTGUN', 12);
    let top = 0;
    run(s, 45, (t) => { top = Math.max(top, P1(s).pos.y); return input({ weaponPressed: t === 0, down: t < 3 }); });
    expect(top).toBeGreaterThan(1.5);
    const p = face('PISTOL', 12);
    const n = P1(p).ammo;
    const ev = run(p, 90, (t) => input({ weaponPressed: t === 0 || t === 9 || t === 16 }));
    expect(ev.filter((e) => e.type === 'SHOT')).toHaveLength(5);
    expect(P1(p).ammo).toBe(n - 5);
  });

  it('new moves reach online clients and the move list', () => {
    const a = face('ROCKET', 12);
    startMove(a, P1(a), getMove('rocket_swing')!, []);
    const b = createMatch(a.config, 1);
    applySnapshot(b, JSON.parse(JSON.stringify(encodeState(a))));
    expect(P1(b).moveId).toBe('rocket_swing');
    for (const d of listMoveDocs()) expect(d.inputs.length, d.id).toBeGreaterThan(0);
  });
});

describe('human movement', () => {
  const lengths = (j: Joints) => ([[j.hip, j.kneeF, BONES.thigh], [j.kneeF, j.footF, BONES.shin], [j.hip, j.kneeB, BONES.thigh], [j.kneeB, j.footB, BONES.shin]] as const)
    .map(([a, b, l]) => Math.hypot(a.x - b.x, a.y - b.y) - l);

  it('planted feet stay put while the body sways, and step after it when it moves off', () => {
    const f = P1(duelState());
    const at = (x: number, tick: number, mem: ReturnType<typeof plantFeet> | null) => {
      const j = solveRig(baseStance(f), 1, true, 0);
      const next = plantFeet(mem, j, x, 1, 1, tick);
      for (const d of lengths(j)) expect(Math.abs(d)).toBeLessThan(1e-6);
      return { mem: next, foot: x + j.footF.x };
    };
    const start = at(0, 0, null);
    let r = at(0.1, 1, start.mem);
    expect(r.foot).toBeCloseTo(start.foot, 5);
    for (let t = 2; t < 30; t++) r = at(0.6, t, r.mem);
    expect(Math.abs(r.foot - start.foot - 0.6)).toBeLessThan(0.17);
  });

  it('repeated attacks take turns between animations; other clips exist', () => {
    const m = getMove('sword_slash')!;
    expect(new Set([0, 1, 2].map((v) => clipFor(m, v)!.id)).size).toBe(3);
    for (const x of MOVES) for (const id of x.alts ?? []) expect(getClip(id), `${x.id} ${id}`).not.toBeNull();
  });

  it('a finished spin is not unwound', () => {
    const base = baseStance(P1(duelState()));
    const half = mixPose({ ...base, turn: Math.PI * 4 }, base, 0.5);
    expect(half.turn).toBeCloseTo(0, 6);
  });

  it('standing still is alive, and comic reactions end where they began', () => {
    const f = P1(duelState());
    const a = poseFor(f, 0, { idle: 0 });
    expect(Math.abs(a.aF - poseFor(f, 20, { idle: 20 }).aF)).toBeGreaterThan(0.005);
    for (const k of Object.keys(REACT_TICKS) as (keyof typeof REACT_TICKS)[]) {
      const end = react(k, a, REACT_TICKS[k]);
      expect(end.tall, k).toBeCloseTo(1, 1);
      expect(end.pose.hop, k).toBeCloseTo(a.hop, 5);
    }
  });

  it('events stay plain data', () => {
    const s = face('FRYING_PAN', 1.2);
    const ev: GameEvent[] = run(s, 40, (t) => input({ heavyPressed: t === 0 }));
    expect(ev).toEqual(JSON.parse(JSON.stringify(ev)));
  });
});
