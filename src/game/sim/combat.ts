import { getRoomType } from '../config/rooms';
import { getMove } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { botKit, fighterKit } from '../config/botTypes';
import { kitOf, type CharacterKit } from '../config/characters';
import { getStyle } from '../config/styles';
import { getWeapon } from '../config/weapons';
import { SHOP } from '../config/tools';
import { TUNING } from '../config/tuning';
import { inRounds, moveTicks, powerOf, reachOf } from './arms';
import { overlaps } from './physics';
import type { LevelDef } from '../level/building';
import { getLevel } from '../level/maps';
import { beginShot } from './shots';
import { damageAt, damageParts } from './damage';
import { defenderDamage, doorBetween, hitDoor } from './siege';
import type { AABB, Fighter, GameEvent, HitReaction, MatchState } from './types';

/**
 * Hit engine (INKDOM_v2_Plan.md §2.4): hitboxes from the move database, block heights,
 * counter-hits, combo damage scaling, juggle limit, stamina guard crush, energy gain.
 */
const C = TUNING.combat;
const HW = TUNING.movement.bodyHalfWidth;
const H = TUNING.movement.bodyHeight;

/** Kit of the boss who leads this fighter's squad. */
const leaderKit = (state: MatchState, f: Fighter): Readonly<CharacterKit> => kitOf(state.config.players[f.owner]?.character);

/** Damage multiplier of everything this fighter hits. */
const baseDamage = (state: MatchState, f: Fighter): number =>
  fighterKit(f).damage * f.boost.damage * (f.isBoss
    ? (state.tick < (state.wallets[f.playerIndex]?.glovesUntil ?? 0) ? SHOP.gloves : 1)
    : C.botDamageMultiplier * leaderKit(state, f).squadDamage * loyalty(state, f));

/** Soldiers fight harder next to their boss. */
function loyalty(state: MatchState, f: Fighter): number {
  const bonus = botKit(f.botType).loyal;
  if (bonus === 1) return 1;
  const b = state.fighters.find((o) => o.isBoss && o.playerIndex === f.owner);
  return b && isAlive(b) && b.floor === f.floor && Math.abs(b.pos.x - f.pos.x) <= 5 ? bonus : 1;
}

/** Best supplier alive in the squad (respawn-time multiplier). */
const supply = (state: MatchState, v: Fighter): number =>
  state.fighters.reduce((m, f) => (f.owner === v.owner && !f.isBoss && f.id !== v.id && f.action !== 'DEAD' ? Math.min(m, botKit(f.botType).supply) : m), 1);

export function attackPhase(f: Fighter): 'startup' | 'active' | 'recovery' | null {
  const m = f.action === 'ATTACK' ? getMove(f.moveId) : null;
  if (!m) return null;
  if (f.actionTick < m.frames.startup) return 'startup';
  if (f.actionTick < m.frames.startup + m.frames.active) return 'active';
  return 'recovery';
}

export const currentMove = (f: Fighter): MoveDef | null => (f.action === 'ATTACK' ? getMove(f.moveId) : null);

export function isAlive(f: Fighter): boolean {
  return f.action !== 'DEAD';
}

export function isInvulnerable(f: Fighter, tick: number): boolean {
  return tick < f.invulnUntil;
}

export function hurtbox(f: Fighter): AABB {
  if (f.action === 'KNOCKDOWN' || (f.action === 'GETUP' && f.actionTick < f.actionDuration / 2)) {
    return { x0: f.pos.x - 0.8, y0: f.pos.y, x1: f.pos.x + 0.8, y1: f.pos.y + 0.5 };
  }
  const height = H * f.scale * (f.crouching ? C.crouchHeightFactor : 1);
  return { x0: f.pos.x - HW, y0: f.pos.y, x1: f.pos.x + HW, y1: f.pos.y + height };
}

export function hitbox(f: Fighter): AABB | null {
  const m = currentMove(f);
  if (!m || m.shot || !m.hit.damage || attackPhase(f) !== 'active') return null;
  const front = f.pos.x + f.facing * (m.hit.around ? -HW - m.hit.reach * f.scale : HW);
  const far = f.pos.x + f.facing * (HW + m.hit.reach * reachOf(f.weapon, m) * f.scale * fighterKit(f).reach);
  return {
    x0: Math.min(front, far),
    x1: Math.max(front, far),
    y0: f.pos.y + m.hit.yBand[0] * f.scale,
    y1: f.pos.y + m.hit.yBand[1] * f.scale,
  };
}

/**
 * Fighters walk through each other, but a strike stops at the enemy it is aimed at: without this,
 * lunges and running attacks would carry the attacker past the target and miss.
 */
export function holdStrikes(state: MatchState, who: readonly Fighter[] = state.fighters): void {
  for (const a of who) {
    const phase = attackPhase(a);
    if ((phase !== 'startup' && phase !== 'active') || currentMove(a)?.shot || currentMove(a)?.stunt || a.mode === 'STAIR' || a.mode === 'LADDER') continue;
    const moved = (a.pos.x - a.prevPos.x) * a.facing;
    if (moved <= 0) continue;
    let room = moved;
    for (const v of state.fighters) {
      if (v.team === a.team || v.action === 'DEAD' || Math.abs(v.pos.y - a.pos.y) > 1.2) continue;
      const ahead = (v.pos.x - a.prevPos.x) * a.facing;
      if (ahead > 0) room = Math.min(room, Math.max(0, ahead - 2 * HW));
    }
    if (room < moved) {
      a.pos.x = a.prevPos.x + a.facing * room;
      a.vel.x = 0;
    }
  }
}

/** Spend stamina and pause regeneration. */
export function spendStamina(f: Fighter, amount: number, tick: number): void {
  if (amount <= 0) return;
  f.stamina = Math.max(0, f.stamina - amount);
  f.staminaRegenAt = tick + C.stamina.regenDelayTicks;
}

export function startMove(state: MatchState, f: Fighter, m: MoveDef, events: GameEvent[]): void {
  if (m.turn) f.facing = (f.facing === 1 ? -1 : 1) as 1 | -1;
  f.action = 'ATTACK';
  f.moveId = m.id;
  f.actionTick = 0;
  f.actionDuration = moveTicks(f.weapon, m);
  f.attackHitIds = [];
  beginShot(state, f, m);
  f.dashTicks = m.dash ? m.frames.startup + 1 : 0;
  if (m.dash) f.vel.x = (f.facing * m.dash * 60) / Math.max(1, m.frames.startup);
  if (m.cost?.energy) f.energy = Math.max(0, f.energy - m.cost.energy);
  if (m.cost?.stamina) spendStamina(f, m.cost.stamina, state.tick);
  if (f.spawnProtected) {
    f.spawnProtected = false;
    f.invulnUntil = state.tick;
  }
  events.push({ type: 'ATTACK_START', fighter: f.id, attack: m.id });
}

function setAction(f: Fighter, action: Fighter['action'], duration: number) {
  f.action = action;
  f.actionTick = 0;
  f.actionDuration = duration;
  f.moveId = null;
  f.attackHitIds = [];
  f.dashTicks = 0;
}

export function killFighter(state: MatchState, v: Fighter, killerId: number, events: GameEvent[]): void {
  const respawnSeconds = v.isBoss ? TUNING.fighters.bossRespawnSeconds : TUNING.fighters.botRespawnSeconds * leaderKit(state, v).squadRespawn * supply(state, v);
  setAction(v, 'DEAD', 0);
  v.hp = 0;
  v.crouching = false;
  v.deathTick = state.tick;
  // Round matches: out until the next round.
  // The one bot of a commander without a squad has one life (stories: it comes back).
  const lone = !v.isBoss && !state.story && !state.config.players[v.owner]?.bots && state.config.players[v.owner]?.character === 'commander';
  v.respawnAt = inRounds(state) || lone ? -1 : state.tick + Math.round(respawnSeconds * 60);
  v.stats.deaths++;
  const lost = v.isBoss ? state.wallets[v.playerIndex] : undefined;
  if (lost) lost.armor = lost.shield = 0;
  if (v.mode === 'STAIR' || v.mode === 'LADDER') v.mode = 'AIR';
  v.grounded = false;
  const killer = state.fighters[killerId];
  if (killer && killer.team !== v.team) killer.stats.kos++;
  releaseTokensFor(state, v.id);
  events.push({ type: 'KO', victim: v.id, killer: killerId, x: v.pos.x, y: v.pos.y });
}

export function releaseTokensFor(state: MatchState, fighterId: number): void {
  delete state.attackTokens[fighterId];
  for (const key of Object.keys(state.attackTokens)) {
    const list = state.attackTokens[+key];
    const idx = list.indexOf(fighterId);
    if (idx >= 0) list.splice(idx, 1);
  }
}

function facesAttacker(v: Fighter, a: Fighter, dir?: 1 | -1): boolean {
  if (dir) return v.facing === -dir;
  const dx = a.pos.x - v.pos.x;
  const towards = dx === 0 ? (-a.facing as 1 | -1) : (Math.sign(dx) as 1 | -1);
  return v.facing === towards;
}

/** Block rules: standing stops high/mid/overhead, crouching stops mid/low. */
export function blocksHeight(v: Fighter, height: MoveDef['hit']['height']): boolean {
  if (v.crouching) return height === 'mid' || height === 'low';
  return height !== 'low';
}

/** Is this fighter holding a shield (from the shop) towards the attack? It covers head to feet. */
export function shielded(state: MatchState, v: Fighter, a: Fighter, dir?: 1 | -1): boolean {
  return v.isBoss && (state.wallets[v.playerIndex]?.shield ?? 0) > 0 && (v.action === 'BLOCK' || v.action === 'BLOCKSTUN') && facesAttacker(v, a, dir);
}

/** The shield takes the whole hit; no stamina, no broken guard. The last hit it takes breaks it. */
function hitShield(state: MatchState, a: Fighter, v: Fighter, m: MoveDef, damage: number, away: 1 | -1, melee: boolean, events: GameEvent[]): void {
  const w = state.wallets[v.playerIndex];
  w.shield = Math.max(0, w.shield - damage);
  const broken = w.shield === 0;
  if (broken) setAction(v, 'BLOCKSTUN', SHIELD_BREAK_TICKS);
  else if (melee) setAction(v, 'BLOCKSTUN', Math.round(m.hit.hitstun * C.block.stunFactor * 0.6));
  if (melee) { v.vel.x = m.hit.knockback * C.block.knockbackFactor * 0.5 * away; a.hitstop = m.hit.hitstop; }
  v.lastHitTick = state.tick;
  events.push({ type: 'SHIELD', victim: v.id, broken, x: v.pos.x - away * 0.45 * v.scale, y: v.pos.y + 1.1 * v.scale });
}
const SHIELD_BREAK_TICKS = 24;

/** Is the victim still inside a combo (has not recovered since the last hit)? */
const inCombo = (v: Fighter) => v.action === 'HITSTUN' || v.action === 'KNOCKDOWN' || (!v.grounded && v.comboHits > 0);

/** `dir` = flight direction of a bullet or blast (melee hits push away from the attacker); `power` scales damage. */
interface PendingHit { a: Fighter; v: Fighter; m: MoveDef; dir?: 1 | -1; power?: number; light?: boolean }

/** A bullet or blast reaching a fighter. */
export function applyShotHit(state: MatchState, a: Fighter, v: Fighter, m: MoveDef, dir: 1 | -1, power: number, events: GameEvent[], light = false): void {
  applyHit(state, { a, v, m, dir, power, light }, events);
}

/** A strike or bullet landing on a siege door. */
export function resolveDoorHit(state: MatchState, level: LevelDef, door: number, a: Fighter, m: MoveDef, events: GameEvent[]): void {
  hitDoor(state, level, door, a, m.hit.damage * baseDamage(state, a) * (fighterKit(a).category[m.category] ?? 1), events);
}

function applyHit(state: MatchState, { a, v, m, dir, power = 1, light = false }: PendingHit, events: GameEvent[]): void {
  const tick = state.tick;
  const hit = m.hit;
  const ak = fighterKit(a);
  const vk = fighterKit(v);
  const room = getRoomType(state.config.rules.room);
  const mult = baseDamage(state, a) * room.damage
    * (ak.category[m.category] ?? 1) * (getStyle(a.style).category[m.category] ?? 1) * (facesAttacker(v, a, dir) ? (m.shot && !v.isBoss ? botKit(v.botType).shotTaken : 1) : ak.backstab) * power;
  if (!hit.grab && shielded(state, v, a, dir)) {
    hitShield(state, a, v, m, hit.damage * mult * defenderDamage(state, v), (dir ?? (Math.sign(v.pos.x - a.pos.x) || a.facing)) as 1 | -1, !dir, events);
    return;
  }
  const blocking = !hit.grab && v.action === 'BLOCK' && v.actionTick >= C.block.activationTicks && facesAttacker(v, a, dir);
  const blocked = blocking && blocksHeight(v, hit.height);
  const counter = !blocked && v.action === 'ATTACK' && attackPhase(v) === 'startup';
  let damage = hit.damage * mult * defenderDamage(state, v);
  let kb = hit.knockback * vk.knockbackTaken;
  let guardBreak = false;
  let combo = 0;

  if (blocked) {
    damage *= C.block.chip * vk.chipTaken;
    kb *= C.block.knockbackFactor;
    spendStamina(v, (hit.damage * C.stamina.blockCostFactor + (hit.guardCrush ?? 0)) * vk.blockCost, tick);
    if (hit.guardBreak || v.stamina <= 0) {
      guardBreak = true;
      setAction(v, 'GUARDBREAK', C.block.guardBreakTicks);
    } else {
      setAction(v, 'BLOCKSTUN', Math.round(hit.hitstun * C.block.stunFactor));
    }
  } else if (light) {
    // Free fire: it hurts and shoves, but nobody is held in place by a stream of bullets.
    kb *= 0.35;
    combo = 1;
    v.energy = Math.min(C.energy.max, v.energy + C.energy.onHurt * 0.3 * room.energy);
  } else {
    combo = inCombo(v) ? v.comboHits + 1 : 1;
    v.comboHits = combo;
    const scale = Math.max(C.scalingMin, 1 - C.scalingStep * (combo - 1));
    damage *= scale * (counter ? C.counterDamage * ak.counter * (a.boost.counter ?? 1) : 1);
    v.comboDamage = (combo === 1 ? 0 : v.comboDamage) + damage;
    const hitstun = Math.max(6, hit.hitstun + (counter ? C.counterHitstun : 0) - Math.max(0, combo - C.hitstunDecayAfter));

    if (tick - v.lastHitTick > C.stagger.resetTicks) v.stagger = 0;
    v.stagger += hit.stagger;
    const airborne = !v.grounded && v.mode === 'AIR';
    if (airborne) v.juggleHits++;
    const knockdown = hit.knockdown === true || (hit.knockdown === 'counter' && counter) ||
      v.stagger >= C.stagger.threshold + vk.staggerBonus || v.juggleHits > C.juggleLimit;
    if (knockdown) {
      v.stagger = 0;
      damageAt(state, getLevel(state.config.map), v.pos.x, v.pos.y + 0.6, 0.6, a, TUNING.damage.bodySlam, events);
      setAction(v, 'KNOCKDOWN', C.stagger.knockdownTicks);
      if (v.mode === 'STAIR') v.mode = 'AIR';
    } else {
      setAction(v, 'HITSTUN', hitstun);
    }
    const reaction: HitReaction = hit.launch ? 'launch' : hit.height === 'low' ? 'low' : hit.height === 'mid' ? 'mid' : 'high';
    v.reaction = reaction;
    v.crouching = false;
    v.energy = Math.min(C.energy.max, v.energy + C.energy.onHurt * vk.energyGain * (v.boost.energy ?? 1) * room.energy);
    a.energy = Math.min(C.energy.max, a.energy + C.energy.onHit * ak.energyGain * (a.boost.energy ?? 1) * room.energy);
  }

  // A vest from the shop takes the damage first.
  const vest = v.isBoss ? state.wallets[v.playerIndex] : undefined;
  const soaked = Math.min(vest?.armor ?? 0, damage);
  if (vest) vest.armor -= soaked;
  a.stats.damage += Math.min(v.hp, damage - soaked);
  if (room.lifesteal && isAlive(a)) a.hp = Math.min(a.maxHp, a.hp + Math.min(v.hp, damage - soaked) * room.lifesteal);
  v.hp = Math.max(0, v.hp - (damage - soaked));
  v.lastHitTick = tick;
  v.lastHitterId = a.id;
  v.flashUntil = tick + TUNING.fx.hitFlashTicks;
  const away = (dir ?? (hit.behind ? -a.facing : Math.sign(v.pos.x - a.pos.x) || a.facing)) as 1 | -1;
  if (light && !blocked) v.vel.x += kb * away; else v.vel.x = kb * away;
  if (v.mode === 'LADDER') {
    v.mode = 'AIR';
    v.grounded = false;
  } else if (!blocked && !light && v.mode !== 'STAIR') {
    if (hit.launch && v.juggleHits <= C.juggleLimit) {
      v.vel.y = hit.launch;
      v.grounded = false;
      v.mode = 'AIR';
    } else if (v.grounded) {
      v.vel.y = C.hopVelocity;
      v.grounded = false;
    }
  }
  if (!dir) a.hitstop = hit.hitstop;
  if (hit.bounce && !dir && a.mode === 'AIR') {
    // Off their head and free again: the next one may be close.
    a.vel.y = hit.bounce;
    a.actionTick = Math.max(a.actionTick, m.frames.startup + m.frames.active);
  }
  if (!light) v.hitstop = hit.hitstop;

  events.push({
    type: 'HIT', attacker: a.id, victim: v.id, attack: m.id, blocked, guardBreak, counter, combo,
    damage, x: dir ? v.pos.x - dir * 0.2 : v.pos.x + (a.pos.x - v.pos.x) * 0.3, y: v.pos.y + 1.2 * v.scale, heavy: hit.damage >= 11 || counter,
  });

  if (v.hp <= 0) killFighter(state, v, a.id, events);
}

/** Collect every active hitbox overlap this tick, then apply them together so trades work. */
export function resolveHits(state: MatchState, events: GameEvent[], level: LevelDef = getLevel(state.config.map)): void {
  const pending: PendingHit[] = [];
  for (const a of state.fighters) {
    if (!isAlive(a)) continue;
    const hb = hitbox(a);
    const m = currentMove(a);
    if (!hb || !m) continue;
    // Each swing also catches what stands around; only big blows leave marks on the walls.
    if (state.parts.length && a.hitstop === 0 && a.actionTick === m.frames.startup) {
      damageParts(state, level, hb, a, m.hit.damage * baseDamage(state, a) * TUNING.damage.melee, events, m.hit.damage >= 11);
    }
    for (const v of state.fighters) {
      if (v.team === a.team || !isAlive(v) || isInvulnerable(v, state.tick)) continue;
      if (a.attackHitIds.includes(v.id)) continue;
      if (m.hit.height === 'high' && v.crouching) continue; // ducked
      if (!overlaps(hb, hurtbox(v))) continue;
      if (m.hit.grab && (v.mode !== 'GROUND' || !v.grounded || v.action === 'KNOCKDOWN' || v.action === 'GETUP')) continue; // nobody to hold on to
      if (doorBetween(state, level, a.pos, v.pos)) continue;
      a.attackHitIds.push(v.id);
      // A knife in the back ends most round matches early.
      const back = inRounds(state) && getWeapon(a.weapon).cls === 'knife' && m.category === 'weapon' && !facesAttacker(v, a) ? 2.5 : 1;
      pending.push({ a, v, m, power: powerOf(state, a.weapon, m) * back });
    }
  }
  // Attackers strike the closed door in front of them (once per swing; ids below -1 mark doors).
  state.doors.forEach((d, i) => {
    if (d.state === 'BROKEN') return;
    for (const a of state.fighters) {
      if (a.team !== 'ATTACKER' || !isAlive(a) || a.attackHitIds.includes(-2 - i)) continue;
      const hb = hitbox(a);
      const m = currentMove(a);
      if (!hb || !m || !overlaps(hb, level.gates![i].rect)) continue;
      a.attackHitIds.push(-2 - i);
      resolveDoorHit(state, level, i, a, m, events);
    }
  });
  for (const p of pending) {
    if (!isAlive(p.v)) continue;
    applyHit(state, p, events);
  }
}

/** Reset victim combo bookkeeping once they are back in control. */
export function updateComboState(f: Fighter): void {
  if (f.comboHits > 0 && f.grounded && f.action !== 'HITSTUN' && f.action !== 'KNOCKDOWN') {
    f.comboHits = 0;
    f.comboDamage = 0;
    f.juggleHits = 0;
  }
}

/** Stamina regeneration after the delay. */
export function regenStamina(f: Fighter, tick: number): void {
  if (tick >= f.staminaRegenAt && f.stamina < C.stamina.max && f.action !== 'BLOCK') {
    f.stamina = Math.min(C.stamina.max, f.stamina + (C.stamina.regenPerSecond * fighterKit(f).staminaRegen * (f.boost.stamina ?? 1)) / 60);
  }
}

/** Passive healing (medic): only after a while without being hit. */
export function regenHealth(f: Fighter, tick: number): void {
  const k = fighterKit(f);
  if (k.regenPerSecond <= 0 || !isAlive(f) || f.hp >= f.maxHp) return;
  if (tick - f.lastHitTick < k.regenDelaySeconds * 60) return;
  f.hp = Math.min(f.maxHp, f.hp + k.regenPerSecond / 60);
}

/** Healing moves: the caster and friends close by. */
export function castAuras(state: MatchState, events: GameEvent[]): void {
  for (const f of state.fighters) {
    const m = currentMove(f);
    if (!m?.heal || f.hitstop > 0 || f.actionTick !== m.frames.startup) continue;
    for (const o of state.fighters) {
      if (o.team !== f.team || !isAlive(o) || Math.hypot(o.pos.x - f.pos.x, o.pos.y - f.pos.y) > HEAL_RANGE) continue;
      const by = Math.min(m.heal, o.maxHp - o.hp);
      o.hp += by;
      if (by >= 1) events.push({ type: 'HEAL', fighter: o.id, by: Math.round(by) });
    }
  }
}
const HEAL_RANGE = 4;

/** Medic bots mend the most wounded ally within reach. */
export function healAllies(state: MatchState): void {
  for (const f of state.fighters) {
    const rate = f.isBoss ? 0 : botKit(f.botType).healAlly;
    if (!rate || !isAlive(f)) continue;
    let best: Fighter | null = null;
    for (const o of state.fighters) {
      if (o.id === f.id || o.team !== f.team || !isAlive(o) || o.hp >= o.maxHp) continue;
      if (o.floor !== f.floor || Math.abs(o.pos.x - f.pos.x) > TUNING.reinforcements.healRange) continue;
      if (!best || o.hp / o.maxHp < best.hp / best.maxHp) best = o;
    }
    if (best) best.hp = Math.min(best.maxHp, best.hp + rate / 60);
  }
}
