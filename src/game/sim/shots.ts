import { getMove } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { baseOf, getWeapon, gunOf, magOf } from '../config/weapons';
import { pelletsOf, powerOf, TRIGGER_MOVE } from './arms';
import { DT, TUNING } from '../config/tuning';
import { nextRandom } from '../core/rng';
import type { LevelDef } from '../level/building';
import { hurtbox, isAlive, isInvulnerable, resolveDoorHit, applyShotHit, shielded } from './combat';
import { damageAt } from './damage';
import { solidView } from './floors';
import { blastTraps, blockerAt, hurtTrap } from './traps';
import { weightOf } from './objects';
import { closedDoorAt } from './siege';
import { walletOf } from './tools';
import { AIM_STEPS, type Fighter, type GameEvent, type InputFrame, type MatchState, type Shot } from './types';

/**
 * Bullets and rockets. A shot is a point that travels in small steps and stops at the first
 * enemy, wall or closed door. Deterministic: spread comes from the match's own random numbers.
 */
const S = TUNING.shots;
/** Share of the body that counts as the head, and what a freely aimed bullet does there. */
const HEAD = 0.2;
const HEAD_DAMAGE = 2;

/** Muzzle height above the feet: a crouching fighter of normal size ducks under it. */
export const muzzleY = (f: Fighter, m?: MoveDef | null): number => f.pos.y + (m?.shot?.height ?? S.muzzleHeight) * f.scale;

/** Angle to the nearest enemy ahead (up = positive); 0 with nobody in the cone. */
export function aimAngle(state: MatchState, f: Fighter, range: number, m?: MoveDef): number {
  if (m?.shot?.down) return -m.shot.down;
  // Shots from the knee go for the legs.
  const aim = (m?.shot?.height ?? S.muzzleHeight) < 1 ? 0.7 : S.aimHeight;
  let best = 0;
  let bestD = range;
  for (const v of state.fighters) {
    if (v.team === f.team || !isAlive(v) || v.action === 'KNOCKDOWN') continue;
    const dx = (v.pos.x - f.pos.x) * f.facing;
    if (dx <= 0.3 || dx >= bestD) continue;
    // Aim at a standing chest, so crouching still ducks the shot.
    const a = Math.atan2(v.pos.y + aim * v.scale - muzzleY(f, m), dx);
    if (Math.abs(a) > S.maxAim) continue;
    bestD = dx;
    best = a;
  }
  return best;
}

/** Called when a gun move starts: lock the aim and use a round. */
export function beginShot(state: MatchState, f: Fighter, m: MoveDef): void {
  if (!m.shot) return;
  f.aim = aimAngle(state, f, m.shot.range * (m.prop || m.tool || m.skill ? 1 : gunOf(f.weapon)?.range ?? 1), m);
  if (m.prop) { f.aim += TUNING.objects.lift; return; }
  if (m.skill) return;
  if (state.tick < (walletOf(state, f)?.ammoUntil ?? 0)) return;
  f.ammo = Math.max(0, f.ammo - (m.shot.rounds ?? 1) * (baseOf(f.weapon) === 'SMG' ? BURST : 1));
  const gun = gunOf(f.weapon);
  if (gun) f.reloadAt = state.tick + moveLength(m) + (f.ammo === 0 ? gun.reloadTicks : S.idleReloadTicks);
}

/** Bullets in one pull of an automatic gun. */
const BURST = 4;
const moveLength = (m: MoveDef) => m.frames.startup + m.frames.active + m.frames.recovery;

/** Refill the magazine when its time comes. */
export function tickReload(f: Fighter, tick: number): void {
  const mag = magOf(f.weapon);
  if (f.ammo < mag && tick >= f.reloadAt) f.ammo = mag;
}

/** Nearest living enemy within `range`, not far above or below. */
function nearestTo(state: MatchState, team: Fighter['team'], x: number, y: number, range: number): Fighter | null {
  let best: Fighter | null = null;
  let d = range;
  for (const v of state.fighters) {
    if (v.team === team || !isAlive(v) || isInvulnerable(v, state.tick) || Math.abs(v.pos.y - y) > 2.6) continue;
    const dx = Math.abs(v.pos.x - x);
    if (dx < d) { d = dx; best = v; }
  }
  return best;
}

/** Stars that bend towards somebody, and the black hole that bends everybody towards itself. */
function steer(state: MatchState, s: Shot, m: MoveDef, owner: Fighter): void {
  const { homing, pull } = m.shot!;
  if (homing) {
    const v = nearestTo(state, owner.team, s.x, s.y, 7);
    if (v) {
      const now = Math.atan2(s.vy, s.vx);
      let turn = Math.atan2(v.pos.y + 0.95 * v.scale - s.y, v.pos.x - s.x) - now;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const a = now + Math.max(-homing * DT, Math.min(homing * DT, turn));
      const speed = Math.hypot(s.vx, s.vy);
      s.vx = Math.cos(a) * speed;
      s.vy = Math.sin(a) * speed;
    }
  }
  if (pull) for (const v of state.fighters) {
    const dx = s.x - v.pos.x;
    if (v.team === owner.team || !isAlive(v) || isInvulnerable(v, state.tick) || Math.abs(dx) > pull || Math.abs(dx) < 0.2 || Math.abs(v.pos.y + 0.9 - s.y) > 2.4) continue;
    if (v.mode === 'GROUND' || v.mode === 'AIR') v.vel.x += Math.sign(dx) * 26 * DT;
  }
}

function fire(state: MatchState, f: Fighter, m: MoveDef, events: GameEvent[], free = false): void {
  const d = m.shot!;
  const own = m.prop || m.tool || m.skill ? null : gunOf(f.weapon);
  const pellets = own ? pelletsOf(f.weapon, m) : d.pellets;
  const range = d.range * (own?.range ?? 1);
  // Running and jumping make free fire less exact.
  const spread = (d.spread + (own && own.spread > 1 && !d.spread ? 0.01 : 0)) * (own?.spread ?? 1) + (free ? Math.min(0.05, Math.abs(f.vel.x) * 0.006) + (f.grounded ? 0 : 0.03) : 0);
  const power = own ? powerOf(state, f.weapon, m, free) : 1;
  if (m.prop && !m.tool && f.carry < 0) return;
  const y = muzzleY(f, m);
  if (d.sky) {
    // Out of the sky, on whoever is nearest; with nobody there a few steps ahead.
    const v = nearestTo(state, f.team, f.pos.x, f.pos.y, m.hit.reach);
    const at = v ? v.pos : { x: f.pos.x + f.facing * 3, y: f.pos.y };
    if (v && v !== f) f.facing = v.pos.x < f.pos.x ? -1 : 1;
    state.shots.push({ id: state.nextShot++, owner: f.id, move: m.id, x: at.x, y: at.y + d.sky, px: at.x, py: at.y + d.sky, vx: 0, vy: -d.speed, left: Math.round((range / d.speed) * 60), prop: -1, power });
    kick(f, m, events);
    return;
  }
  for (let i = 0; i < pellets; i++) {
    const fan = pellets > 1 ? (i / (pellets - 1) - 0.5) * 2 : nextRandom(state) * 2 - 1;
    const a = f.aim + fan * spread;
    state.shots.push({
      id: state.nextShot++, owner: f.id, move: m.id, x: f.pos.x, y, px: f.pos.x, py: y,
      vx: Math.cos(a) * d.speed * f.facing, vy: Math.sin(a) * d.speed, left: Math.round((range / d.speed) * 60), prop: m.prop && !m.tool ? f.carry : -1, power, ...(free ? { free } : {}),
    });
  }
  kick(f, m, events, free);
}

/** Recoil and the shot's event. */
function kick(f: Fighter, m: MoveDef, events: GameEvent[], free = false): void {
  if (m.prop) f.carry = -1;
  if (f.mode === 'GROUND' || f.mode === 'AIR') f.vel.x -= f.facing * m.shot!.recoil * (free ? 0.3 * Math.cos(f.aim) : 1);
  const lift = m.shot!.lift;
  if (lift && (f.mode === 'GROUND' || f.mode === 'AIR')) {
    f.vel.y = Math.max(f.vel.y, lift);
    f.grounded = false;
    f.mode = 'AIR';
  }
  events.push({ type: 'SHOT', fighter: f.id, move: m.id, x: f.pos.x, y: muzzleY(f, m), aim: f.aim });
}

/** The gun move going off this tick: once in its active frames, or every `every` ticks for automatic fire. */
function firing(f: Fighter): MoveDef | null {
  if (f.action !== 'ATTACK' || f.hitstop > 0) return null;
  const m = getMove(f.moveId);
  if (!m?.shot) return null;
  const t = f.actionTick - m.frames.startup;
  if (t < 0 || t >= m.frames.active) return null;
  return (m.shot.every ? t % m.shot.every === 0 : t === 0) ? m : null;
}

/**
 * Mouse aiming: the gun follows the mouse in every direction and fires as long as the trigger is
 * held, also while running, jumping and on stairs. `real` false = online prediction (no bullet).
 */
export function pullTrigger(state: MatchState, f: Fighter, input: InputFrame, events: GameEvent[], real = true): void {
  const gun = gunOf(f.weapon);
  const free = (f.action === 'NONE' || f.action === 'BLOCK') && f.mode !== 'LADDER' && f.carry < 0 && !f.repairing;
  f.aiming = !!gun && input.aim > 0 && free;
  if (!gun || !f.aiming) return;
  const a = ((input.aim - 1) / AIM_STEPS) * Math.PI * 2;
  const side = Math.cos(a);
  if (Math.abs(side) > 0.02) f.facing = side > 0 ? 1 : -1;
  f.aim = Math.atan2(Math.sin(a), Math.abs(side));
  if (!input.fire || f.action !== 'NONE' || f.ammo <= 0 || state.tick < f.shotAt) return;
  const m = getMove(TRIGGER_MOVE[getWeapon(f.weapon).base] ?? '');
  if (!m?.shot) return;
  f.shotAt = state.tick + gun.rate;
  if (f.spawnProtected) { f.spawnProtected = false; f.invulnUntil = state.tick; }
  if (state.tick >= (walletOf(state, f)?.ammoUntil ?? 0)) {
    f.ammo--;
    f.reloadAt = state.tick + (f.ammo === 0 ? gun.reloadTicks : S.idleReloadTicks);
  }
  if (real) fire(state, f, m, events, true);
  else kick(f, m, events, true);
}

export function fireGuns(state: MatchState, events: GameEvent[]): void {
  for (const f of state.fighters) {
    const m = firing(f);
    if (m) fire(state, f, m, events);
  }
}

/** Online prediction: flash, sound and recoil at once; the bullet itself comes from the server. */
export function predictShot(f: Fighter, events: GameEvent[]): void {
  const m = firing(f);
  if (m) kick(f, m, events);
}

/** Flashbang: hands over the eyes, unable to do anything. */
function blind(v: Fighter, ticks: number): void {
  if (v.action === 'KNOCKDOWN' || v.action === 'GETUP') return;
  v.action = 'HITSTUN';
  v.actionTick = 0;
  v.actionDuration = ticks;
  v.moveId = null;
  v.attackHitIds = [];
  v.dashTicks = 0;
  v.crouching = false;
  v.reaction = 'high';
  if (v.mode === 'LADDER') { v.mode = 'AIR'; v.grounded = false; }
}

function explode(state: MatchState, s: Shot, m: MoveDef, direct: number, level: LevelDef, events: GameEvent[]): void {
  const radius = m.shot!.blast ?? 0;
  const owner = state.fighters[s.owner];
  events.push({ type: 'EXPLODE', x: s.x, y: s.y, r: radius, ...(m.skill ? { move: m.id } : {}) });
  if (!m.shot!.flash) damageAt(state, level, s.x, s.y, radius * 0.8, owner, m.hit.damage * TUNING.damage.blast, events);
  if (!m.shot!.flash) blastTraps(state, s.x, s.y, radius, m.hit.damage * 3, s.owner, events);
  for (const v of state.fighters) {
    if (!isAlive(v)) continue;
    const cy = v.pos.y + 0.9 * v.scale;
    const d = Math.hypot(v.pos.x - s.x, cy - s.y);
    if (v.id !== direct && d > radius) continue;
    // Floors and closed doors shield from the blast.
    if (Math.abs(v.pos.y - s.y) > 2.6 || closedDoorAt(state, level, s.x, v.pos.x, v.pos.y) >= 0) continue;
    if (m.shot!.flash) {
      if (v.team !== owner.team && !isInvulnerable(v, state.tick)) blind(v, m.shot!.flash);
      continue;
    }
    if (v.id === owner.id) {
      if (m.skill) continue;
      // Rocket jump: thrown about, not hurt.
      if (v.mode === 'GROUND' || v.mode === 'AIR') {
        v.vel.x = (Math.sign(v.pos.x - s.x) || -v.facing) * 6;
        v.vel.y = 8;
        v.grounded = false;
        v.mode = 'AIR';
      }
      continue;
    }
    if (v.team === owner.team || isInvulnerable(v, state.tick)) continue;
    const falloff = v.id === direct ? 1 : Math.max(0.5, 1 - 0.5 * (d / radius));
    applyShotHit(state, owner, v, m, (Math.sign(v.pos.x - s.x) || Math.sign(s.vx) || 1) as 1 | -1, falloff * (s.power ?? 1), events);
  }
}

/** Move every shot and apply what it hits. */
export function stepShots(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (!state.shots.length) return;
  const keep: Shot[] = [];
  const { solids } = solidView(state, level);
  for (const s of state.shots) {
    const m = getMove(s.move);
    const owner = state.fighters[s.owner];
    if (!m?.shot || !owner) continue;
    s.px = s.x;
    s.py = s.y;
    steer(state, s, m, owner);
    const steps = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * DT) / S.stepLength));
    const thrown = s.prop >= 0;
    // Furniture coming down with the floor is as wide as it looks.
    const wide = thrown && s.vx === 0 ? 0.6 : 0;
    if (thrown || m.tool) s.vy -= TUNING.objects.gravity * DT;
    let done = --s.left < 0;
    let hit = -1;
    for (let i = 0; i < steps && !done; i++) {
      const x0 = s.x;
      s.x += (s.vx * DT) / steps;
      s.y += (s.vy * DT) / steps;
      const door = closedDoorAt(state, level, x0, s.x, s.y);
      if (door >= 0) {
        s.x = x0;
        done = true;
        events.push({ type: 'IMPACT', x: s.x, y: s.y });
        if (owner.team === 'ATTACKER') resolveDoorHit(state, level, door, owner, m, events);
        break;
      }
      const block = owner.team === 'ATTACKER' && state.traps.length ? blockerAt(state, x0, s.x, s.y) : -1;
      if (block >= 0) {
        s.x = x0;
        done = true;
        events.push({ type: 'IMPACT', x: s.x, y: s.y });
        if (!m.shot.blast) hurtTrap(state, state.traps[block], m.hit.damage, owner.id, events);
        break;
      }
      const v = m.shot.ghost ? undefined : state.fighters.find((o) => {
        if (o.team === owner.team || !isAlive(o) || isInvulnerable(o, state.tick)) return false;
        const b = hurtbox(o);
        return s.x > b.x0 - wide && s.x < b.x1 + wide && s.y > b.y0 && s.y < b.y1;
      });
      if (v) { hit = v.id; done = true; break; }
      if (solids.some((b) => s.x > b.x0 && s.x < b.x1 && s.y > b.y0 && s.y < b.y1)) {
        s.x = x0;
        done = true;
        events.push({ type: 'IMPACT', x: s.x, y: s.y });
      }
    }
    if (!done) { keep.push(s); continue; }
    // A bullet that missed ends up in the wall, a window or the furniture.
    if (!m.shot.blast && hit < 0 && state.parts.length) {
      damageAt(state, level, s.x, s.y, 0.3, owner, m.hit.damage * TUNING.damage.bullet, events);
      if (s.left < 0) events.push({ type: 'IMPACT', x: s.x, y: s.y });
    }
    if (thrown) events.push({ type: 'BREAK', part: 'furniture', x: s.x, y: s.y });
    if (m.shot.blast) explode(state, s, m, hit, level, events);
    else if (hit >= 0) {
      const v = state.fighters[hit];
      const b = hurtbox(v);
      const head = !!s.free && !shielded(state, v, owner, (Math.sign(s.vx) || 1) as 1 | -1) && v.action !== 'KNOCKDOWN' && m.shot.pellets === 1 && s.y > b.y1 - (b.y1 - b.y0) * HEAD;
      if (head) events.push({ type: 'HEADSHOT', victim: v.id, x: s.x, y: b.y1 });
      applyShotHit(state, owner, v, m, (Math.sign(s.vx) || 1) as 1 | -1, thrown ? weightOf(level, s.prop) : (s.power ?? 1) * (head ? HEAD_DAMAGE : 1), events, !!s.free);
    }
  }
  state.shots = keep;
}
