import { describe, expect, it } from 'vitest';
import { getMove } from '@/game/combat/moves';
import { getWeapon, GUN_IDS, magOf, WEAPONS } from '@/game/config/weapons';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { Ragdoll } from '@/game/render/ragdoll';
import { BONES, poseFor, solveRig, WEAPON_LENGTH } from '@/game/render/rig';
import { holdOf, shoulderGun } from '@/game/render/weaponArt';
import { createMatch, stepMatch } from '@/game/sim/match';
import { WEAPON_IDS, type GameEvent, type WeaponId } from '@/game/sim/types';
import { duelState, input, level, P1, P2, place, run } from './helpers';

/** Attacker with `weapon` on the street facing an unarmed defender `gap` units away. */
function range(weapon: WeaponId, gap: number) {
  const s = duelState({ weapons: [weapon, 'FISTS'] });
  place(P1(s), -10, 0, 1);
  place(P2(s), -10 + gap, 0, -1);
  return s;
}
const fireOnce = (t: number) => input({ weaponPressed: t === 0 });
const hits = (ev: GameEvent[]) => ev.filter((e) => e.type === 'HIT');

describe('holding a gun', () => {
  it('butt just below the shoulder, one hand on the grip, the other under the middle, at every aim', () => {
    const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const id of GUN_IDS) for (const aim of [-0.6, -0.2, 0, 0.3, 0.6]) for (const kick of [0, 1]) for (const scale of [1, 1.15]) {
      const s = range(id, 9);
      const j = solveRig(poseFor(P1(s), 0), scale, true, WEAPON_LENGTH[id]);
      shoulderGun(j, id, scale, { aim, kick });
      const tag = `${id} aim ${aim} kick ${kick}`;
      // Arms keep their length.
      for (const [e, h] of [[j.elbowF, j.handF], [j.elbowB, j.handB]]) {
        expect(gap(j.shoulder, e), tag).toBeCloseTo(BONES.upperArm * scale, 5);
        expect(gap(e, h), tag).toBeCloseTo(BONES.forearm * scale, 5);
      }
      // The barrel points where the fighter aims.
      expect(Math.atan2(j.weaponTip.y - j.handF.y, j.weaponTip.x - j.handF.x), tag).toBeCloseTo(aim, 5);
      if (holdOf(id) === 'PISTOL') { expect(gap(j.handF, j.handB), tag).toBeLessThan(0.12 * scale); continue; }
      const u = { x: Math.cos(aim), y: Math.sin(aim) };
      const along = (p: { x: number; y: number }) => ((p.x - j.handF.x) * u.x + (p.y - j.handF.y) * u.y) / scale;
      expect(along(j.handB), tag).toBeGreaterThan(0.18);
      expect(along(j.handB) / WEAPON_LENGTH[id], tag).toBeLessThan(0.6);
      // The end of the stock touches the chest, below the shoulder joint.
      const stock = { SMG: 0.24, SHOTGUN: 0.27, SNIPER: 0.28, ROCKET: 0.26 }[holdOf(id) as 'SMG'] - 0.08 * kick;
      const butt = { x: j.handF.x - u.x * stock * scale, y: j.handF.y - u.y * stock * scale };
      expect(gap(butt, j.shoulder), tag).toBeLessThan(0.2 * scale);
      expect(butt.y, tag).toBeLessThan(j.shoulder.y);
    }
  });
});

describe('weapons', () => {
  it('the table covers every weapon id and each has its own weapon-button move', () => {
    expect(WEAPONS.map((w) => w.id).sort()).toEqual([...WEAPON_IDS].sort());
    for (const w of WEAPONS) {
      const s = range(w.id, 9);
      const first = run(s, 3, fireOnce).find((e) => e.type === 'ATTACK_START');
      const m = first?.type === 'ATTACK_START' ? getMove(first.attack) : null;
      expect(m?.requires?.weapons, w.id).toContain(w.base);
      expect(!!m?.shot, w.id).toBe(w.kind === 'gun');
    }
  });

  it('every gun hurts a standing enemy in its range', () => {
    for (const id of GUN_IDS) {
      const s = range(id, getWeapon(id).base === 'SHOTGUN' ? 2.2 : 6);
      expect(hits(run(s, 90, fireOnce)).length, id).toBeGreaterThan(0);
      expect(P2(s).hp, id).toBeLessThan(P2(s).maxHp);
    }
  });

  it('crouching ducks a bullet, blocking takes only chip damage', () => {
    const duck = range('PISTOL', 6);
    expect(hits(run(duck, 60, fireOnce, input({ down: true })))).toHaveLength(0);
    const guard = range('PISTOL', 6);
    const ev = hits(run(guard, 60, fireOnce, input({ block: true })));
    expect(ev[0]).toMatchObject({ blocked: true });
    expect(P2(guard).maxHp - P2(guard).hp).toBeLessThan(3);
  });

  it('an empty gun becomes a club until it is reloaded', () => {
    const s = range('ROCKET', 11);
    run(s, 70, fireOnce);
    expect(P1(s).ammo).toBe(0);
    const ev = run(s, 5, fireOnce);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'ATTACK_START', attack: 'gun_butt' }));
    run(s, 260);
    expect(P1(s).ammo).toBe(magOf('ROCKET'));
  });

  it('a rocket launches the enemy, and the shooter without hurting them', () => {
    const s = range('ROCKET', 1.4);
    let top = 0;
    const ev = run(s, 60, (t) => { top = Math.max(top, P1(s).pos.y); return fireOnce(t); });
    expect(ev.some((e) => e.type === 'EXPLODE')).toBe(true);
    expect(P2(s).hp).toBeLessThan(P2(s).maxHp);
    expect(P1(s).hp).toBe(P1(s).maxHp);
    expect(top).toBeGreaterThan(0.5);
  });

  it('closed doors stop bullets; an attacker can shoot an unlocked door down', () => {
    const s = duelState({ weapons: ['SNIPER', 'FISTS'] });
    place(P1(s), -4, 0, 1);
    place(P2(s), 4, 0, -1);
    const hp = s.doors[0].hp;
    const ev = run(s, 80, fireOnce);
    expect(hits(ev)).toHaveLength(0);
    expect(s.doors[0].hp).toBeLessThan(hp);
    s.doors[0].state = 'BROKEN';
    expect(hits(run(s, 80, fireOnce)).length).toBe(1);
  });

  it('bullets pass allies', () => {
    const s = range('PISTOL', 6);
    P2(s).team = 'ATTACKER';
    expect(hits(run(s, 60, fireOnce))).toHaveLength(0);
  });

  it('shots, ammunition and aim reach online clients', () => {
    const a = range('PISTOL', 9);
    run(a, 9, fireOnce);
    expect(a.shots).toHaveLength(1);
    const b = createMatch(a.config, 1);
    applySnapshot(b, JSON.parse(JSON.stringify(encodeState(a))));
    expect(b.shots).toHaveLength(1);
    expect(b.shots[0].x).toBeCloseTo(a.shots[0].x, 2);
    expect(P1(b).ammo).toBe(magOf('PISTOL') - 1);
  });

  it('CPU gunners shoot, and matches with every weapon replay identically', () => {
    const cfg = { p1Team: 'ATTACKER' as const, weapons: ['SMG', 'ROCKET'] as [WeaponId, WeaponId], controllers: ['CPU', 'CPU'] as ['CPU', 'CPU'] };
    const play = () => {
      const s = createMatch(cfg, 31);
      const ev: GameEvent[] = [];
      for (let i = 0; i < 60 * 45; i++) stepMatch(s, [], ev);
      return { s, shots: ev.filter((e) => e.type === 'SHOT').length };
    };
    const a = play();
    expect(a.shots).toBeGreaterThan(5);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(play().s));
  });
});

describe('ragdoll', () => {
  it('stays in one piece, above the floor, and comes to rest', () => {
    const s = duelState();
    const f = P1(s);
    const j = solveRig(poseFor(f, 0), f.scale, true, 0.8);
    const world = (p: { x: number; y: number }) => ({ x: p.x - 6, y: p.y });
    const at = { ...j };
    for (const k of Object.keys(j) as (keyof typeof j)[]) if (k !== 'weaponAngle') at[k] = world(j[k]);
    const body = new Ragdoll(at, f.scale, { x: 14, y: 9 });
    for (let i = 0; i < 240; i++) body.step(level.solids, null);
    const a = body.joints(0.8);
    for (let i = 0; i < 30; i++) body.step(level.solids, null);
    const b = body.joints(0.8);
    expect(Math.abs(a.hip.x - b.hip.x)).toBeLessThan(0.2);
    for (const k of ['head', 'hip', 'handF', 'footB'] as const) {
      expect(b[k].y, k).toBeGreaterThan(-0.05);
      expect(Math.hypot(b[k].x - b.hip.x, b[k].y - b.hip.y), k).toBeLessThan(2.2);
    }
    expect(b.hip.y).toBeLessThan(1);
  });
});

describe('ring out', () => {
  it('a fighter knocked off the back of the roof is out, credited to the last hitter', () => {
    const s = duelState();
    place(P2(s), 25, 3, -1);
    Object.assign(P2(s), { mode: 'AIR', grounded: false, lastHitterId: P1(s).id, lastHitTick: s.tick });
    const ev = run(s, 60);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'KO', victim: P2(s).id, killer: P1(s).id }));
  });
});
