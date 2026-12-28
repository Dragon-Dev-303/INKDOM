import { describe, expect, it } from 'vitest';
import { GUARD } from '@/game/anim/authored';
import { moveClipTime, sampleClip, strikeWeight } from '@/game/anim/clips';
import { getClip } from '@/game/anim/library';
import { MAGIC_MOVES } from '@/game/combat/magicMoves';
import { getMove, MOVES, moveTotal } from '@/game/combat/moves';
import { TUNING } from '@/game/config/tuning';
import { aimStrike, allStaticPoses, BONES, poseFor, solveRig, type Joints } from '@/game/render/rig';
import { WEAPON_IDS, type ActionState, type Fighter, type Mode } from '@/game/sim/types';
import { duelState, P1 } from './helpers';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function checkJoints(j: Joints, scale: number, label: string) {
  const s = scale;
  const pairs: [keyof Joints, keyof Joints, number][] = [
    ['hip', 'shoulder', BONES.torso], ['shoulder', 'neckTop', BONES.neck], ['neckTop', 'head', BONES.headR],
    ['shoulder', 'elbowF', BONES.upperArm], ['elbowF', 'handF', BONES.forearm],
    ['shoulder', 'elbowB', BONES.upperArm], ['elbowB', 'handB', BONES.forearm],
    ['hip', 'kneeF', BONES.thigh], ['kneeF', 'footF', BONES.shin],
    ['hip', 'kneeB', BONES.thigh], ['kneeB', 'footB', BONES.shin],
  ];
  for (const [a, b, len] of pairs) {
    const pa = j[a] as { x: number; y: number };
    const pb = j[b] as { x: number; y: number };
    // Millions of these: the slow expect() only speaks up when something is wrong.
    if (Math.abs(dist(pa, pb) - len * s) < 5e-7) continue;
    expect(Number.isFinite(pa.x) && Number.isFinite(pa.y), `${label}: ${a} finite`).toBe(true);
    expect(dist(pa, pb), `${label}: ${a}-${b} length`).toBeCloseTo(len * s, 6);
  }
}

describe('stickman rig sanity (no disconnected limbs)', () => {
  it('keeps every bone length constant for all static poses', () => {
    for (const [name, pose] of Object.entries(allStaticPoses())) {
      for (const scale of [1, 1.15]) checkJoints(solveRig(pose, scale, true, 0.75), scale, name);
    }
  });

  it('keeps bone lengths for runtime poses across every action and mode', () => {
    const s = duelState();
    const f: Fighter = P1(s);
    const actions: ActionState[] = ['NONE', 'BLOCK', 'BLOCKSTUN', 'GUARDBREAK', 'HITSTUN', 'KNOCKDOWN', 'GETUP', 'DODGE', 'DEAD'];
    const modes: Mode[] = ['GROUND', 'AIR', 'STAIR', 'LADDER'];
    for (const action of actions) {
      for (const mode of modes) {
        for (let t = 0; t < 40; t += 3) {
          Object.assign(f, { action, mode, actionTick: t, actionDuration: 30, stride: t * 0.37, vel: { x: t % 2 ? 4 : 0, y: t % 4 ? 3 : -3 } });
          checkJoints(solveRig(poseFor(f, t), f.scale, mode === 'GROUND', 0.9), f.scale, `${action}/${mode}/${t}`);
        }
      }
    }
    for (const weapon of WEAPON_IDS) {
      for (const m of MOVES) {
        for (let t = 0; t < moveTotal(m); t++) {
          Object.assign(f, { weapon, action: 'ATTACK', moveId: m.id, mode: 'GROUND', crouching: false, actionTick: t, actionDuration: 99 });
          checkJoints(solveRig(poseFor(f, t), f.scale, true, 0.9), f.scale, m.id + "/" + weapon + "/" + t);
        }
      }
    }
    for (const m of MAGIC_MOVES) for (let t = 0; t < moveTotal(m); t++) {
      Object.assign(f, { weapon: 'FISTS', action: 'ATTACK', moveId: m.id, actionTick: t });
      checkJoints(solveRig(poseFor(f, t), f.scale, true, 0.9), f.scale, `${m.id}/${t}`);
    }
    for (const reaction of ['high', 'mid', 'low', 'launch'] as const) {
      Object.assign(f, { action: 'HITSTUN', reaction, actionTick: 3, actionDuration: 20 });
      checkJoints(solveRig(poseFor(f, 3), f.scale, true, 0.9), f.scale, reaction);
    }
  });

  it('standing poses keep the head above the hips and feet on the ground', () => {
    const j = solveRig(allStaticPoses().GUARD, 1, true, 0.75);
    expect(j.head.y).toBeGreaterThan(j.hip.y);
    expect(Math.min(j.footF.y, j.footB.y)).toBeCloseTo(0, 6);
    expect(j.head.y + BONES.headR).toBeGreaterThan(1.6);
  });

  it('has long-limbed proportions (arms and legs longer than the torso)', () => {
    expect(BONES.thigh + BONES.shin).toBeGreaterThan(BONES.torso * 2);
    expect(BONES.upperArm + BONES.forearm).toBeGreaterThan(BONES.torso * 1.5);
    const j = solveRig(allStaticPoses().GUARD, 1, true, 0);
    expect(j.head.y + BONES.headR).toBeLessThan(TUNING.movement.bodyHeight + 0.1);
  });
});

describe('strike feel', () => {
  // Straight strikes: at the contact frame the fist/foot must be inside the move's hitbox and the limb straight.
  const AIMED = ['jab', 'cross', 'power_straight', 'overhand', 'front_kick', 'roundhouse', 'side_kick', 'low_kick', 'back_kick'];
  for (const id of AIMED) {
    it(`${id} lands inside its hitbox, limb extended`, () => {
      const m = getMove(id)!;
      const clip = getClip(m.clip)!;
      const ct = moveClipTime(m.frames, m.frames.startup, clip);
      const pose = aimStrike(sampleClip(clip, ct, GUARD), m, clip, strikeWeight(clip, ct));
      const j = solveRig(pose, 1, true, 0);
      const end = clip.snap === 'hF' ? j.footF : clip.snap === 'hB' ? j.footB : clip.snap === 'aB' ? j.handB : j.handF;
      const HW = TUNING.movement.bodyHalfWidth;
      expect(end.x, 'x').toBeGreaterThan(HW);
      expect(end.x, 'x').toBeLessThan(HW + m.hit.reach);
      expect(end.y, 'y').toBeGreaterThan(m.hit.yBand[0] - 0.05);
      expect(end.y, 'y').toBeLessThan(m.hit.yBand[1] + 0.05);
      const flex = clip.snap === 'aB' ? pose.eB : clip.snap === 'aF' ? pose.eF : clip.snap === 'hB' ? pose.kB : pose.kF;
      expect(flex).toBeLessThan(0.35);
    });
  }

  it('mocap strikes start and end on the fighter stance (no pop)', () => {
    for (const id of ['jab', 'cross', 'front_kick', 'roundhouse', 'side_kick']) {
      const clip = getClip(id)!;
      for (const t of [0, 1]) {
        const p = sampleClip(clip, t, GUARD);
        for (const k of ['aF', 'aB', 'eF', 'eB', 'torso'] as const) expect(p[k], `${id}@${t} ${k}`).toBeCloseTo(GUARD[k], 5);
      }
    }
  });

  it('kicks re-chamber: the knee folds again after contact before the foot comes down', () => {
    const clip = getClip('low_kick')!;
    const after = sampleClip(clip, clip.release + (1 - clip.release) * 0.42, GUARD);
    expect(after.kF).toBeGreaterThan(1);
  });
});
