import { skillsOf } from '../combat/blades';
import { getMove, MOVES, moveTotal } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { getBotType, type BotTypeId } from '../config/botTypes';
import { getCharacter, type CharacterId } from '../config/characters';
import type { ResolvedCosmetics } from '../config/shop';
import { getStyle, type StyleId } from '../config/styles';
import { TUNING } from '../config/tuning';
import { gunOf } from '../config/weapons';
import type { Fighter, Team, WeaponId } from '../sim/types';
import { drawBotGear, drawHeadgear, drawShield } from './characterLook';
import { drawHat } from './cosmetics';
import { drawFigure, type Mood } from './figure';
import { PALETTES, teamColor, teamDark } from './renderer';
import { cheerPose, mixPose, poseFor, solveRig, turnJoints, WEAPON_LENGTH, type Pose, type Vec } from './rig';
import { drawGripHand, drawWeapon, gripWithBothHands, screenDir, shoulderGun } from './weaponArt';

/** What a fighter outside a battle is doing. */
export type MenuAct = 'idle' | 'run' | 'cheer' | 'fly' | 'jump';

export interface MenuFighter {
  id?: CharacterId | null;
  /** A squad bot instead of a boss. */
  bot?: BotTypeId;
  team: Team;
  weapon?: WeaponId;
  style?: StyleId;
  /** Feet, in canvas pixels. */
  x: number;
  y: number;
  /** Pixels per game unit. */
  px: number;
  facing?: 1 | -1;
  tick: number;
  act?: MenuAct;
  /** Attack in progress and how far it is, in ticks. */
  move?: MoveDef | null;
  moveTick?: number;
  mood?: Mood;
  cosmetics?: ResolvedCosmetics | null;
}

/** Ticks a move takes to melt back into the stance. */
export const MOVE_BLEND = 8;

/** The move that shows off a fighter: fighting method, then weapon, then its own signature. */
export function signatureMove(id: CharacterId | null | undefined, weapon: WeaponId = 'FISTS', style?: StyleId): MoveDef | null {
  const def = getCharacter(id ?? null);
  return (style && style !== 'street' ? getMove(getStyle(style).showMove) : null) ?? skillsOf(weapon)?.P
    ?? MOVES.find((m) => m.trigger?.button === 'W' && weapon !== 'FISTS' && m.requires?.weapons?.includes(weapon)) ?? (def ? getMove(def.showMove) ?? null : null);
}

function pose(o: MenuFighter, move: string | null, t: number): Pose {
  const act = o.act ?? 'idle';
  const f = {
    id: 0, comboHits: 0, style: o.style, weapon: o.weapon ?? 'FISTS', action: move ? 'ATTACK' : act === 'fly' ? 'HITSTUN' : 'NONE', moveId: move,
    actionTick: act === 'fly' ? o.tick % 60 : t, actionDuration: act === 'fly' ? 120 : 0, mode: act === 'fly' || act === 'jump' ? 'AIR' : 'GROUND', crouching: false,
    vel: { x: act === 'run' ? 5 : 0, y: act === 'jump' ? 2 : 0 }, facing: 1, stride: act === 'run' ? (o.tick * 5) / 60 : 0, reaction: act === 'fly' ? 'launch' : 'high',
  } satisfies Partial<Fighter>;
  const p = poseFor(f as unknown as Fighter, o.tick);
  return act === 'cheer' ? cheerPose(p, o.tick) : p;
}

/** Draws a fighter or bot with the rig of the battle, for menus. Answers where the front hand is (for trails and sparks). */
export function drawMenuFighter(ctx: CanvasRenderingContext2D, o: MenuFighter): { x: number; y: number } {
  const weapon = o.weapon ?? 'FISTS';
  const { tick, px } = o;
  const facing = o.facing ?? 1;
  const def = getCharacter(o.id ?? null);
  const look = def ?? (o.bot ? getBotType(o.bot) : null);
  const plain = !look && o.id === null;
  const front = plain ? '#4b5563' : teamColor(PALETTES.standard, o.team);
  const back = plain ? '#374151' : teamDark(PALETTES.standard, o.team);
  const size = (def ? TUNING.fighters.bossScale : 1.05) * (look?.kit.size ?? 1);
  const move = o.move ?? null;
  const t = o.moveTick ?? -1;
  const total = move ? moveTotal(move) : 0;
  const busy = !!move && t >= 0 && t < total + MOVE_BLEND;

  const idle = pose(o, null, 0);
  let p = idle;
  let raw = 0; // how much of the pose comes from a move that is not a shot
  let shot = false;
  if (move && busy) {
    const strike = pose(o, move.id, Math.min(t, total - 1));
    p = t < 4 ? mixPose(idle, strike, t / 4) : t < total ? strike : mixPose(strike, idle, (t - total) / MOVE_BLEND);
    shot = !!move.shot;
    if (!shot) raw = t < 4 ? t / 4 : t < total ? 1 : 1 - (t - total) / MOVE_BLEND;
  }
  let j = solveRig(p, size, o.act !== 'fly' && o.act !== 'jump', WEAPON_LENGTH[weapon]);
  gripWithBothHands(j, weapon, size);
  if (gunOf(weapon)) {
    const jerk = shot ? Math.max(0, Math.min(1, j.weaponAngle - Math.PI / 2)) : 0;
    shoulderGun(j, weapon, size, { aim: jerk * 0.3 - (shot ? 0 : 0.03), kick: jerk, weight: 1 - raw });
  }
  j = turnJoints(j, p.turn);
  // Always drawn facing right; the other way round is a mirror image.
  const at = (v: Vec) => [v.x * px, -(v.y + 0.12) * px] as const;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (facing < 0) ctx.scale(-1, 1);
  drawFigure(ctx, j, at, px, {
    front, back, band: def || plain ? null : look?.color ?? null, outline: false, weight: 0.1, scale: size, facing: 1,
    mood: o.mood ?? (busy && t < total ? 'angry' : o.act === 'cheer' ? 'happy' : o.act === 'fly' ? 'dizzy' : 'calm'), time: tick, speed: o.act === 'run' ? 5 : 0,
  }, (hx, hy, r) => {
    if (def) drawHeadgear(ctx, hx, hy, r, 1, def.id, def.color);
    else if (o.bot) drawBotGear(ctx, hx, hy, r, 1, o.bot, look?.color ?? '#fff');
    if (o.cosmetics?.hat) drawHat(ctx, hx, hy, r, 1, o.cosmetics.hat);
  }, () => {
    const [hx, hy] = at(j.handF);
    drawWeapon(ctx, weapon, hx, hy, screenDir([hx, hy], at(j.weaponTip)), px * size, 1, o.cosmetics?.weapon ?? null);
    if (gunOf(weapon) && raw < 0.5) drawGripHand(ctx, at(j.handB)[0], at(j.handB)[1], 0.058 * size * px, back);
    if (o.bot === 'riot') { const [sx, sy] = at({ x: 0.45 * size, y: 0.95 * size - 0.12 }); drawShield(ctx, sx, sy, 1.3 * size * px, 1); }
  });
  ctx.restore();
  const tip = weapon === 'FISTS' ? j.handF : j.weaponTip;
  const [tx, ty] = at(tip);
  return { x: o.x + tx * facing, y: o.y + ty };
}
