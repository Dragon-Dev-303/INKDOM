/**
 * Numeric encodings for the online protocol (INKDOM_v2_Plan.md §4.2, T-N01), packed by binary.ts:
 * InputFrame ⇄ one whole number below 2^41, MatchState → compact numeric snapshot → applied onto a client
 * MatchState. Only render-relevant fields travel; AI memory, RNG and input logs stay on the server.
 */
import { BLADE_MOVES } from '../combat/bladeMoves';
import { MAGIC_MOVES } from '../combat/magicMoves';
import { MOVES, OBJECT_MOVES, TOOL_MOVES } from '../combat/moves';
import { BOT_TYPE_IDS } from '../config/botTypes';
import type {
  ActionState, CaptureState, DoorState, EndReason, Fighter, HitReaction, InputFrame, MatchPhase, MatchState, Mode, SquadCommand,
} from '../sim/types';
import { AIM_STEPS, EMPTY_INPUT, SQUAD_COMMANDS, TEAMS, WEAPON_IDS, type RoundPhase } from '../sim/types';
import { STYLE_IDS } from '../config/styles';
import { getLevel } from '../level/maps';
import { partsOf } from '../sim/damage';
import { GONE } from '../sim/objects';
import { addBot, startingBots } from '../sim/match';
import type { Button, RelDir } from '../combat/types';
import type { EncodedState, OwnState } from './protocol';

// ---------------- input bitmask ----------------
const INPUT_KEYS: readonly (keyof InputFrame)[] = [
  'left', 'right', 'up', 'down', 'jumpPressed', 'punchPressed', 'kickPressed', 'heavyPressed',
  'weaponPressed', 'specialPressed', 'block', 'dodgePressed', 'commandPressed', 'addBotPressed', 'nextBotPressed', 'repair', 'grabPressed', 'useToolPressed', 'nextToolPressed', 'fire',
];
/** The shop order (a small number) sits above the key bits. */
const BUY_SHIFT = INPUT_KEYS.length;
/** Above it the gear order (sim/gear.ts). */
const GEAR_UNIT = 2 ** (BUY_SHIFT + 4);
const GEAR_SIZE = 128;
/** On top the mouse direction. These two lie above 32 bits: plain arithmetic instead of bit operators. */
const AIM_UNIT = GEAR_UNIT * GEAR_SIZE;
export const INPUT_LIMIT = AIM_UNIT * (AIM_STEPS + 1);
/** Edge-triggered fields (must never be dropped; merged when frames are coalesced). */
export const PRESS_KEYS: readonly (keyof InputFrame)[] = INPUT_KEYS.filter((k) => k.endsWith('Pressed'));

export function encodeInput(i: InputFrame): number {
  let bits = 0;
  INPUT_KEYS.forEach((k, n) => { if (i[k]) bits |= 1 << n; });
  return (bits | ((i.buy & 15) << BUY_SHIFT)) + (i.gear % GEAR_SIZE) * GEAR_UNIT + Math.min(AIM_STEPS, i.aim) * AIM_UNIT;
}

export function decodeInput(all: number): InputFrame {
  const bits = all % GEAR_UNIT;
  const out = { ...EMPTY_INPUT } as InputFrame;
  INPUT_KEYS.forEach((k, n) => { (out[k] as boolean) = (bits & (1 << n)) !== 0; });
  out.buy = (bits >> BUY_SHIFT) & 15;
  out.gear = Math.floor(all / GEAR_UNIT) % GEAR_SIZE;
  out.aim = Math.floor(all / AIM_UNIT);
  return out;
}

/** Keep only held keys (used when the server repeats the last frame). */
export function heldOnly(i: InputFrame): InputFrame {
  const out = { ...i, buy: 0, gear: 0 };
  for (const k of PRESS_KEYS) (out[k] as boolean) = false;
  return out;
}

// ---------------- enums as small integers ----------------
const PHASES: readonly MatchPhase[] = ['COUNTDOWN', 'PLAYING', 'ENDED'];
const CAPTURE: readonly CaptureState[] = ['IDLE', 'CAPTURING', 'CONTESTED', 'DECAYING'];
const COMMANDS: readonly SquadCommand[] = SQUAD_COMMANDS;
const MODES: readonly Mode[] = ['GROUND', 'AIR', 'STAIR', 'LADDER'];
const ACTIONS: readonly ActionState[] = ['NONE', 'ATTACK', 'BLOCK', 'BLOCKSTUN', 'GUARDBREAK', 'HITSTUN', 'KNOCKDOWN', 'GETUP', 'DODGE', 'DEAD'];
const REACTIONS: readonly HitReaction[] = ['high', 'mid', 'low', 'launch'];
const MOVE_IDS: readonly string[] = [...MOVES, ...OBJECT_MOVES, ...TOOL_MOVES, ...BLADE_MOVES, ...MAGIC_MOVES].map((m) => m.id);
const ROUND_PHASES: readonly RoundPhase[] = ['BUY', 'LIVE', 'OVER'];
/** Added to the aim angle while the gun follows the mouse. */
const AIMING = 10;
const REASONS: readonly EndReason[] = ['CAPTURE', 'TIMEOUT', 'SCORE'];

const DOORS: readonly DoorState['state'][] = ['LOCKED', 'UNLOCKED', 'BROKEN'];

/** Building damage travels as 0..20 per part (-1 = carried off), 24 parts to a row. */
const PART_STEPS = 20;
const PARTS_PER_ROW = 24;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Per-fighter fields in snapshot order. */
const FIGHTER_FIELDS = [
  'x', 'y', 'vx', 'vy', 'facing', 'grounded', 'floor', 'mode', 'action', 'actionTick', 'actionDuration', 'move',
  'hp', 'invulnUntil', 'spawnProtected', 'flashUntil', 'deathTick', 'respawnAt', 'crouching', 'stamina', 'energy',
  'comboHits', 'reaction', 'stride', 'kos', 'deaths', 'stagger', 'ammo', 'reloadAt', 'aim', 'repairing', 'carry',
] as const;
/** Steps per unit of each field above in the binary packets (binary.ts). */
export const FIGHTER_SCALE: readonly number[] = FIGHTER_FIELDS.map((k) => ({
  x: 1000, y: 1000, stride: 1000, aim: 1000, vx: 10, vy: 10, hp: 10, stagger: 10,
} as Partial<Record<string, number>>)[k] ?? 1);

// ---------------- a player's own fighter ----------------
const BUTTONS: readonly Button[] = ['P', 'K', 'H', 'W', 'S'];
const DIRS: readonly RelDir[] = ['N', 'F', 'B', 'D', 'U'];
/** Scales of OwnState.v, in the order written by encodeOwn. */
export const OWN_SCALE: readonly number[] = [1, 1000, 1000, 100, 100, 1, 1, 1, 10000, 1, 1, 1, 1, 1, 1, 1, 1];

/** The fields only the owner needs, to continue their own fighter ahead of the server. */
export function encodeOwn(f: Fighter, ack: number): OwnState {
  return {
    v: [ack, f.vel.x, f.vel.y, f.stamina, f.energy, f.hitstop, f.dashTicks, f.stairId, f.stairS, f.ladderId, f.buffer.jump,
      f.staminaRegenAt, f.dodgeReadyAt, f.lastGroundedTick, f.lastHitTick, f.attackHitIds.length, f.shotAt],
    log: f.inputLog.map((p) => [BUTTONS.indexOf(p.b), DIRS.indexOf(p.dir), p.air ? 1 : 0, p.tick, p.used ? 1 : 0]),
  };
}

export function applyOwn(f: Fighter, own: OwnState): void {
  const v = own.v;
  if (v.length !== OWN_SCALE.length) return;
  f.vel = { x: v[1], y: v[2] };
  f.stamina = v[3]; f.energy = v[4]; f.hitstop = v[5]; f.dashTicks = v[6];
  f.stairId = v[7]; f.stairS = v[8]; f.ladderId = v[9]; f.buffer.jump = v[10];
  f.staminaRegenAt = v[11]; f.dodgeReadyAt = v[12]; f.lastGroundedTick = v[13]; f.lastHitTick = v[14];
  f.shotAt = v[16];
  f.attackHitIds = Array.from({ length: Math.min(64, v[15]) }, () => -1); // only "did it land" matters here
  f.inputLog = own.log.map(([b, dir, air, tick, used]) => ({ b: BUTTONS[b] ?? 'P', dir: DIRS[dir] ?? DIRS[0], air: air === 1, tick, used: used === 1 }));
}

export function encodeState(s: MatchState): EncodedState {
  const cpuBits = s.config.players.reduce((bits, p, i) => { if (p.controller === 'CPU') bits[i >> 4] |= 1 << (i & 15); return bits; }, [0, 0]);
  const m = [
    s.tick, PHASES.indexOf(s.phase), s.phaseTick, s.playTicks, s.timeLeftTicks,
    r3(s.capture.progress), CAPTURE.indexOf(s.capture.state), r3(s.capture.peak),
    s.winner ? TEAMS.indexOf(s.winner) : -1, s.endReason ? REASONS.indexOf(s.endReason) : -1, ...cpuBits,
  ];
  const o: NonNullable<EncodedState['o']> = {
    sc: TEAMS.map((t) => r1(s.score[t])),
    sq: s.squads.map((q) => COMMANDS.indexOf(q.command)),
  };
  if (s.ctf.length) o.fl = s.ctf.map((f) => [r3(f.x), r3(f.y), f.carrier, f.atHome ? 1 : 0, f.droppedAt]);
  if (s.zones.length) o.zn = s.zones.map((z) => [z.owner ? TEAMS.indexOf(z.owner) : -1, z.capturer ? TEAMS.indexOf(z.capturer) : -1, r3(z.progress), z.contested ? 1 : 0]);
  if (s.doors.length) o.dr = s.doors.map((d) => [DOORS.indexOf(d.state), r1(d.hp), d.hitTick]);
  if (s.parts.length) {
    const max = partsOf(getLevel(s.config.map));
    o.pt = [];
    for (let i = 0; i < max.length; i += PARTS_PER_ROW) {
      o.pt.push(Array.from({ length: PARTS_PER_ROW }, (_, k) => (i + k >= max.length ? 0 : s.parts[i + k] < 0 ? -1 : Math.ceil((s.parts[i + k] / max[i + k].hp) * PART_STEPS))));
    }
  }
  if (s.shots.length) o.sh = s.shots.map((b) => [b.id, b.owner, MOVE_IDS.indexOf(b.move), r3(b.x), r3(b.y), r1(b.vx), r1(b.vy), b.prop]);
  o.rs = s.reserves.map((r) => [r.left, r.readyTick, BOT_TYPE_IDS.indexOf(r.pick)]);
  o.wl = s.wallets.map((w) => [w.coins, w.pick, r1(w.armor), r1(w.shield), w.hasteUntil, w.glovesUntil, w.ammoUntil, ...w.bag]);
  // What every boss holds and how they fight: both can change during the battle.
  o.gr = s.fighters.filter((x) => x.isBoss).map((x) => [x.id, WEAPON_IDS.indexOf(x.weapon), STYLE_IDS.indexOf(x.style ?? 'street')]);
  if (s.rounds) {
    const r = s.rounds;
    o.rd = [r.n, ROUND_PHASES.indexOf(r.phase), r.left, r.winner ? TEAMS.indexOf(r.winner) : -1];
    o.rw = r.own.map((own) => own.map((w) => (w ? WEAPON_IDS.indexOf(w) : -1)));
  }
  if (s.prep.left > 0) {
    o.pp = [s.prep.left];
    o.pq = s.prep.points.map((n, i) => [n, s.prep.pick[i]]);
    o.dn = s.drones.map((d) => [r3(d.x), r3(d.y), d.up ? 1 : 0]);
  }
  if (s.traps.length) o.tr = s.traps.map((t) => [t.kind, t.owner, r3(t.x), r3(t.y), r1(t.hp), t.seen ? 1 : 0, t.uses, t.readyAt]);
  if (s.guns.length) o.mg = s.guns.map((g) => [g.user, r3(g.aim), r3(g.heat), g.hot ? 1 : 0, g.shotAt, g.burstUntil]);
  const started = s.config.players.reduce((n, p) => n + 1 + startingBots(p), 0);
  if (s.fighters.length > started) o.ad = s.fighters.slice(started).map((x) => [x.owner, BOT_TYPE_IDS.indexOf(x.botType ?? 'basic')]);
  const f = s.fighters.map((x) => [
    r3(x.pos.x), r3(x.pos.y), r1(x.vel.x), r1(x.vel.y), x.facing, x.grounded ? 1 : 0, x.floor, MODES.indexOf(x.mode),
    ACTIONS.indexOf(x.action), x.actionTick, x.actionDuration, x.moveId ? MOVE_IDS.indexOf(x.moveId) : -1,
    r1(x.hp), x.invulnUntil, x.spawnProtected ? 1 : 0, x.flashUntil, x.deathTick, x.respawnAt, x.crouching ? 1 : 0,
    Math.round(x.stamina), Math.round(x.energy), x.comboHits, REACTIONS.indexOf(x.reaction), r3(x.stride),
    x.stats.kos, x.stats.deaths, r1(x.stagger), x.ammo, x.reloadAt, r3(x.aim + (x.aiming ? AIMING : 0)), x.repairing ? 1 : 0, x.carry,
  ]);
  return { m, f, o };
}

/**
 * Apply a snapshot onto a client-side MatchState created with the same config/seed.
 * prevPos is set to the previous position so the renderer can interpolate between snapshots.
 * `skip` = a fighter the client moves itself (online prediction).
 */
export function applySnapshot(s: MatchState, e: EncodedState, skip = -1): void {
  const m = e.m;
  s.tick = m[0];
  s.phase = PHASES[m[1]] ?? 'PLAYING';
  s.phaseTick = m[2];
  s.playTicks = m[3];
  s.timeLeftTicks = m[4];
  s.capture.progress = m[5];
  s.capture.state = CAPTURE[m[6]] ?? 'IDLE';
  s.capture.peak = m[7];
  s.winner = m[8] >= 0 ? TEAMS[m[8]] ?? null : null;
  s.endReason = REASONS[m[9]] ?? null;
  s.config.players.forEach((p, i) => { p.controller = m[10 + (i >> 4)] & (1 << (i & 15)) ? 'CPU' : 'HUMAN'; });
  const o = e.o;
  if (o) {
    TEAMS.forEach((t, i) => { s.score[t] = o.sc[i] ?? 0; });
    o.sq.forEach((c, i) => { if (s.squads[i]) s.squads[i].command = COMMANDS[c] ?? 'FOLLOW'; });
    o.fl?.forEach((v, i) => {
      const f = s.ctf[i];
      if (!f) return;
      f.x = v[0]; f.y = v[1]; f.carrier = v[2]; f.atHome = v[3] === 1; f.droppedAt = v[4];
    });
    o.zn?.forEach((v, i) => {
      const z = s.zones[i];
      if (!z) return;
      z.owner = v[0] >= 0 ? TEAMS[v[0]] ?? null : null;
      z.capturer = v[1] >= 0 ? TEAMS[v[1]] ?? null : null;
      z.progress = v[2];
      z.contested = v[3] === 1;
    });
  }
  const flying = new Map(s.shots.map((b) => [b.id, b]));
  s.shots = (o?.sh ?? []).map(([id, owner, move, x, y, vx, vy, prop]) => {
    const was = flying.get(id);
    return { id, owner, move: MOVE_IDS[move] ?? '', x, y, px: was?.x ?? x, py: was?.y ?? y, vx, vy, left: 0, prop };
  });
  if (o) {
    o.dr?.forEach((v, i) => {
      const d = s.doors[i];
      if (!d) return;
      d.state = DOORS[v[0]] ?? 'LOCKED'; d.hp = v[1]; d.hitTick = v[2];
    });
    if (o.pt && s.parts.length) {
      const flat = o.pt.flat();
      partsOf(getLevel(s.config.map)).forEach((p, i) => { const step = flat[i] ?? PART_STEPS; s.parts[i] = step < 0 ? GONE : (step / PART_STEPS) * p.hp; });
    }
    o.rs?.forEach((v, i) => {
      const r = s.reserves[i];
      if (r) { r.left = v[0]; r.readyTick = v[1]; r.pick = BOT_TYPE_IDS[v[2]] ?? 'basic'; }
    });
    o.wl?.forEach(([coins, pick, armor, shield, hasteUntil, glovesUntil, ammoUntil, ...bag], i) => {
      if (s.wallets[i]) s.wallets[i] = { coins, pick, armor, shield, hasteUntil, glovesUntil, ammoUntil, bag };
    });
    s.prep = o.pp?.length ? { left: o.pp[0], points: (o.pq ?? []).map((r) => r[0]), pick: (o.pq ?? []).map((r) => r[1]) } : { left: 0, points: s.prep.points, pick: s.prep.pick };
    if (o.rd?.length && s.rounds) {
      const [n, phase, left, winner] = o.rd;
      s.rounds = {
        ...s.rounds, n, phase: ROUND_PHASES[phase] ?? 'LIVE', left, winner: TEAMS[winner] ?? null,
        own: s.config.players.map((_, i) => (o.rw?.[i] ?? [-1, -1, -1]).map((w) => WEAPON_IDS[w] ?? null)),
      };
    }
    s.drones = (o.dn ?? []).map(([x, y, up]) => ({ x, y, up: up === 1 }));
    s.traps = (o.tr ?? []).map(([kind, owner, x, y, hp, seen, uses, readyAt]) => ({ kind, owner, x, y, hp, seen: seen === 1, uses, readyAt }));
    // Reinforcements called since the last snapshot (also after a reconnect).
    const started = s.config.players.reduce((n, p) => n + 1 + startingBots(p), 0);
    for (const [owner, type] of o.ad?.slice(s.fighters.length - started) ?? []) {
      const x = addBot(s, owner, BOT_TYPE_IDS[type] ?? 'basic');
      const v = e.f[x.id];
      if (v) x.pos = { x: v[0], y: v[1] };
    }
  }
  applyGear(s, e, (id) => id !== skip);
  // A player's own view keeps the newest guns itself (net/onlineView.ts).
  if (skip < 0) applyGuns(s, e);
  e.f.forEach((v, i) => {
    if (s.fighters[i] && i !== skip) applyFighter(s.fighters[i], v);
  });
}

/** Mounted guns. */
export function applyGuns(s: MatchState, e: EncodedState): void {
  e.o?.mg?.forEach(([user, aim, heat, hot, shotAt, burstUntil], i) => {
    if (s.guns[i]) Object.assign(s.guns[i], { user, aim, heat, hot: hot === 1, shotAt, burstUntil });
  });
}

/** Weapons and fighting methods of the bosses `who` accepts. */
export function applyGear(s: MatchState, e: EncodedState, who: (id: number) => boolean): void {
  for (const [id, weapon, style] of e.o?.gr ?? []) {
    const x = s.fighters[id];
    if (!x || !who(id)) continue;
    x.weapon = WEAPON_IDS[weapon] ?? x.weapon;
    x.style = STYLE_IDS[style] ?? x.style;
  }
}

/** One fighter row of a snapshot. */
export function applyFighter(x: Fighter, v: readonly number[]): void {
  if (v.length !== FIGHTER_FIELDS.length) return;
  x.prevPos = { x: x.pos.x, y: x.pos.y };
  x.pos = { x: v[0], y: v[1] };
  x.vel = { x: v[2], y: v[3] };
  x.facing = v[4] === -1 ? -1 : 1;
  x.grounded = v[5] === 1;
  x.floor = v[6] as Fighter['floor'];
  x.mode = MODES[v[7]] ?? 'GROUND';
  x.action = ACTIONS[v[8]] ?? 'NONE';
  x.actionTick = v[9];
  x.actionDuration = v[10];
  x.moveId = v[11] >= 0 ? MOVE_IDS[v[11]] ?? null : null;
  x.hp = v[12];
  x.invulnUntil = v[13];
  x.spawnProtected = v[14] === 1;
  x.flashUntil = v[15];
  x.deathTick = v[16];
  x.respawnAt = v[17];
  x.crouching = v[18] === 1;
  x.stamina = v[19];
  x.energy = v[20];
  x.comboHits = v[21];
  x.reaction = REACTIONS[v[22]] ?? 'high';
  x.stride = v[23];
  x.stats.kos = v[24];
  x.stats.deaths = v[25];
  x.stagger = v[26];
  x.ammo = v[27];
  x.reloadAt = v[28];
  x.aiming = v[29] > AIMING / 2;
  x.aim = v[29] - (x.aiming ? AIMING : 0);
  x.repairing = v[30] === 1;
  x.carry = v[31];
}

/** Snap prevPos to pos (after a teleport-like jump, e.g. first snapshot or reconnect). */
export function settle(s: MatchState): void {
  for (const f of s.fighters) f.prevPos = { x: f.pos.x, y: f.pos.y };
}
