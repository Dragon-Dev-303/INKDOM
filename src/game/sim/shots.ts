import { getMove } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { gunOf, magOf } from '../config/weapons';
import { DT, TUNING } from '../config/tuning';
import { nextRandom } from '../core/rng';
import type { LevelDef } from '../level/building';
import { hurtbox, isAlive, isInvulnerable, resolveDoorHit, applyShotHit } from './combat';
import { damageAt } from './damage';
import { solidView } from './floors';
import { blastTraps, blockerAt, hurtTrap } from './traps';
import { weightOf } from './objects';
import { closedDoorAt } from './siege';
import { walletOf } from './tools';
import type { Fighter, GameEvent, MatchState, Shot } from './types';

/**
 * Bullets and rockets. A shot is a point that travels in small steps and stops at the first
 * enemy, wall or closed door. Deterministic: spread comes from the match's own random numbers.
 */
const S = TUNING.shots;

/** Muzzle height above the feet: a crouching fighter of normal size ducks under it. */
export const muzzleY = (f: Fighter): number => f.pos.y + S.muzzleHeight * f.scale;

/** Angle to the nearest enemy ahead (up = positive); 0 with nobody in the cone. */
export function aimAngle(state: MatchState, f: Fighter, range: number): number {
  let best = 0;
  let bestD = range;
  for (const v of state.fighters) {
    if (v.team === f.team || !isAlive(v) || v.action === 'KNOCKDOWN') continue;
    const dx = (v.pos.x - f.pos.x) * f.facing;
    if (dx <= 0.3 || dx >= bestD) continue;
    // Aim at a standing chest, so crouching still ducks the shot.
    const a = Math.atan2(v.pos.y + S.aimHeight * v.scale - muzzleY(f), dx);
    if (Math.abs(a) > S.maxAim) continue;
    bestD = dx;
    best = a;
  }
  return best;
}

/** Called when a gun move starts: lock the aim and use a round. */
export function beginShot(state: MatchState, f: Fighter, m: MoveDef): void {
  if (!m.shot) return;
  f.aim = aimAngle(state, f, m.shot.range);
  if (m.prop) { f.aim += TUNING.objects.lift; return; }
  if (state.tick < (walletOf(state, f)?.ammoUntil ?? 0)) return;
  f.ammo = Math.max(0, f.ammo - 1);
  const gun = gunOf(f.weapon);
  if (gun) f.reloadAt = state.tick + moveLength(m) + (f.ammo === 0 ? gun.reloadTicks : S.idleReloadTicks);
}

const moveLength = (m: MoveDef) => m.frames.startup + m.frames.active + m.frames.recovery;

/** Refill the magazine when its time comes. */
export function tickReload(f: Fighter, tick: number): void {
  const mag = magOf(f.weapon);
  if (f.ammo < mag && tick >= f.reloadAt) f.ammo = mag;
}

function fire(state: MatchState, f: Fighter, m: MoveDef, events: GameEvent[]): void {
  const d = m.shot!;
  if (m.prop && !m.tool && f.carry < 0) return;
  const y = muzzleY(f);
  for (let i = 0; i < d.pellets; i++) {
    const fan = d.pellets > 1 ? (i / (d.pellets - 1) - 0.5) * 2 : nextRandom(state) * 2 - 1;
    const a = f.aim + fan * d.spread;
    state.shots.push({
      id: state.nextShot++, owner: f.id, move: m.id, x: f.pos.x, y, px: f.pos.x, py: y,
      vx: Math.cos(a) * d.speed * f.facing, vy: Math.sin(a) * d.speed, left: Math.round((d.range / d.speed) * 60), prop: m.prop && !m.tool ? f.carry : -1,
    });
  }
  kick(f, m, events);
}

/** Recoil and the shot's event. */
function kick(f: Fighter, m: MoveDef, events: GameEvent[]): void {
  if (m.prop) f.carry = -1;
  if (f.mode === 'GROUND' || f.mode === 'AIR') f.vel.x -= f.facing * m.shot!.recoil;
  events.push({ type: 'SHOT', fighter: f.id, move: m.id, x: f.pos.x, y: muzzleY(f), aim: f.aim });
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
  events.push({ type: 'EXPLODE', x: s.x, y: s.y, r: radius });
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
    applyShotHit(state, owner, v, m, (Math.sign(v.pos.x - s.x) || Math.sign(s.vx) || 1) as 1 | -1, falloff, events);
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
      const v = state.fighters.find((o) => {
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
    else if (hit >= 0) applyShotHit(state, owner, state.fighters[hit], m, (Math.sign(s.vx) || 1) as 1 | -1, thrown ? weightOf(level, s.prop) : 1, events);
  }
  state.shots = keep;
}
