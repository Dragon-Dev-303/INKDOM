import { botKit } from '../config/botTypes';
import { TUNING } from '../config/tuning';
import { inChainWindow, starterMove } from '../combat/resolver';
import type { Button } from '../combat/types';
import { nextRandom, randomInt } from '../core/rng';
import { topFloor, type LevelDef } from '../level/building';
import { attackPhase, currentMove, isAlive, releaseTokensFor } from '../sim/combat';
import { repairGoal } from '../sim/damage';
import { grabSpot } from '../sim/objects';
import { firmX, holesOn } from '../sim/floors';
import { trapDef } from '../sim/traps';
import { bodyBox, nearDescent, overlaps } from '../sim/physics';
import { closedDoors, defendersInRoom, doorBetween, frontFloor, intruders, isClimber, hasDoors, ladderOpen, nextDoor, siegeEntry } from '../sim/siege';
import { spawnPoint } from '../sim/spawn';
import type { BaseWeapon } from '../config/arsenal';
import { getWeapon, gunOf } from '../config/weapons';
import { inRounds } from '../sim/arms';
import { muzzleY } from '../sim/shots';
import { castsSpells } from '../combat/blades';
import { bladeRange, chooseSkill, chooseSpell, MAGIC_RANGE } from './bladeFight';
import { gunnerInput } from './gunner';
import { preferredRange, usableRoutines, type Routine } from './routines';
import {
  AIM_STEPS, EMPTY_INPUT, type AiLevel, type BotMemory, type DummyBehavior, type Fighter, type FloorId, type GameEvent, type InputFrame,
  type MatchState,
} from '../sim/types';
import { navigate, type NavGoal, type NavStep } from './nav';

const AI = TUNING.ai;
/** Distance gunners keep from a door they are shooting. */
const BREACH_SHOT = 2.2;

/** Skill of this AI fighter: the match's AI level for teams without a human, NORMAL otherwise. */
function skill(state: MatchState, f: Fighter): (typeof TUNING.aiLevels)[AiLevel] {
  const human = state.config.players.some((p) => p.team === f.team && p.controller === 'HUMAN');
  return TUNING.aiLevels[human ? 'NORMAL' : state.config.rules.ai];
}

const isSiege = (state: MatchState) => state.config.rules.objective === 'SIEGE';

export function createBotMemory(): BotMemory {
  return {
    fsm: 'IDLE', targetId: -1, reactionReadyTick: 0, nextDecisionTick: 0, blockUntil: 0, blockLow: false, routine: [], routineStep: 0,
    retreatUntil: 0, retreatCooldownUntil: 0, bestCost: Infinity, lastProgressTick: 0, stuckLevel: 0, goalKey: '',
    prevUp: false, duckUntil: 0, footwork: 0, footworkUntil: 0, throwAt: 0,
  };
}

const sameSurface = (a: Fighter, b: Fighter) => a.floor === b.floor && a.mode !== 'LADDER' && b.mode !== 'LADDER';

/** The boss leading this fighter's squad. */
function boss(state: MatchState, f: Fighter): Fighter {
  return state.fighters.find((o) => o.isBoss && o.playerIndex === f.owner) ?? state.fighters.find((o) => o.team === f.team && o.isBoss)!;
}

/** Convert a nav step into held inputs. */
function stepToInput(f: Fighter, step: NavStep, input: InputFrame, reach: number): void {
  switch (step.kind) {
    case 'walk': {
      const dx = step.x - f.pos.x;
      if (dx > reach) input.right = true;
      else if (dx < -reach) input.left = true;
      break;
    }
    case 'stairUp': input.up = true; break;
    case 'stairDown': input.down = true; break;
    case 'ladderUp': input.up = true; break;
    case 'ladderDown': input.down = true; input.left = f.mode !== 'LADDER' && f.pos.x < 2; break;
    case 'drop': if (step.dir > 0) input.right = true; else input.left = true; break;
    default: break;
  }
}

/** The way to `goal` for this fighter: only ladders it may use, never through a closed door. */
const route = (state: MatchState, level: LevelDef, f: Fighter, goal: NavGoal, allowDrops: boolean) =>
  navigate(level, f, goal, allowDrops, AI.nodeReach, (n) => !ladderOpen(state, level, f, n), closedDoors(state, level, f));

/** Inputs that move a fighter one step along its path to `goal` (used by bots and tests). */
export function navInput(level: LevelDef, f: Fighter, goal: NavGoal, allowDrops: boolean): { input: InputFrame; arrived: boolean; cost: number } {
  const input: InputFrame = { ...EMPTY_INPUT };
  const r = navigate(level, f, goal, allowDrops, AI.nodeReach);
  stepToInput(f, r.step, input, AI.nodeReach);
  if (f.mode === 'AIR') { input.up = false; input.down = false; }
  return { input, arrived: r.step.kind === 'arrived', cost: r.cost };
}

const PRESS_FIELD: Record<Button, keyof InputFrame> = {
  P: 'punchPressed', K: 'kickPressed', H: 'heavyPressed', W: 'weaponPressed', S: 'specialPressed',
};

function press(input: InputFrame, b: Button) {
  (input[PRESS_FIELD[b]] as boolean) = true;
}

/** Pick a weighted combo routine that reaches the target from here. */
function chooseRoutine(state: MatchState, f: Fighter, dist: number): Routine | null {
  const options = usableRoutines(f, dist);
  if (!options.length) return null;
  const total = options.reduce((s, o) => s + o.weight, 0);
  let r = nextRandom(state) * total;
  for (const o of options) { r -= o.weight; if (r <= 0) return o; }
  return options[options.length - 1];
}

/** Press the first button of a routine, with its opening direction. */
function startRoutine(mem: BotMemory, f: Fighter, r: Routine, input: InputFrame): void {
  mem.routine = [...r.buttons];
  mem.routineStep = 1;
  press(input, r.buttons[0]);
  for (const b of r.chord ?? []) press(input, b);
  if (r.open === 'D') input.down = true;
  if (r.open === 'F') pressFacing(f.facing, input);
}

const jumpy = (f: Fighter) => (f.isBoss ? 1 : botKit(f.botType).jumpy);

function visibleEnemies(state: MatchState, f: Fighter, level: LevelDef): Fighter[] {
  return state.fighters.filter(
    (o) => o.team !== f.team && isAlive(o) && sameSurface(f, o) && Math.abs(o.pos.x - f.pos.x) <= AI.visionRange
      && !doorBetween(state, level, f.pos, o.pos),
  );
}

function pickTarget(state: MatchState, f: Fighter, mem: BotMemory, level: LevelDef): Fighter | null {
  const enemies = visibleEnemies(state, f, level);
  if (!enemies.length) return null;
  enemies.sort((a, b) => Math.abs(a.pos.x - f.pos.x) - Math.abs(b.pos.x - f.pos.x) || a.hp - b.hp);
  const best = enemies[0];
  const cur = enemies.find((e) => e.id === mem.targetId);
  if (cur && Math.abs(cur.pos.x - f.pos.x) <= Math.abs(best.pos.x - f.pos.x) + 2) return cur;
  return best;
}

/** Decide whether the bot may engage `target` under its current orders (plan §4.7.5). */
function mayEngage(state: MatchState, f: Fighter, target: Fighter, level: LevelDef): boolean {
  const dx = Math.abs(target.pos.x - f.pos.x);
  // Anyone in gun range is worth a bullet, whatever the orders (except while carrying a flag).
  const gun = gunOf(f.weapon);
  if (gun && f.ammo > 0 && dx <= gun.idealRange + 2 && !carriesFlag(state, f)) return true;
  // CTF: a flag carrier runs home (unless cornered); raiders push for the flag and only
  // fight what blocks their way; everyone hunts an enemy carrying their flag.
  if (state.config.rules.objective === 'CTF') {
    if (carriesFlag(state, f)) return dx <= 1.5;
    if (state.ctf.some((fl) => fl.carrier === target.id)) return true;
    if (ctfRaider(state, f)) return dx <= 2.5;
  }
  if (f.isBoss) {
    if (isSiege(state)) return f.team === 'ATTACKER' ? dx <= AI.engageRange + 1 : dx <= AI.visionRange;
    return dx <= AI.visionRange;
  }
  const squad = state.squads[f.owner];
  const b = boss(state, f);
  switch (squad.command) {
    case 'FOLLOW': {
      if (!isAlive(b)) return dx <= AI.holdEngage;
      const nearBoss = b.floor === f.floor && Math.abs(b.pos.x - f.pos.x) <= AI.followLeash;
      return nearBoss && dx <= AI.followEngageRange;
    }
    case 'HOLD': {
      if (f.team === 'DEFENDER' && intruders(state, level).includes(target)) return true;
      const anchor = squad.anchors[f.id];
      if (!anchor || anchor.floor !== f.floor) return dx <= AI.engageRange;
      const tFromAnchor = Math.abs(target.pos.x - anchor.x);
      return tFromAnchor <= AI.holdEngage || (dx <= 1.5 && tFromAnchor <= AI.holdLeash);
    }
    case 'ATTACK':
      return isSiege(state) && f.team === 'ATTACKER' ? dx <= AI.engageRange : true;
    // Falling back: only fight what stands in the way.
    case 'RETREAT':
      return dx <= 1.5;
    // Bodyguard: whoever comes near the friend in need, or near the bot itself.
    case 'SUPPORT': {
      const ward = wardOf(state, f);
      return dx <= AI.holdEngage || (!!ward && ward.floor === target.floor && Math.abs(target.pos.x - ward.pos.x) <= AI.followEngageRange);
    }
    case 'PATROL':
      return dx <= AI.visionRange;
  }
}

/** The friend a supporting bot looks after: the one in the worst shape on its side, otherwise its boss. */
function wardOf(state: MatchState, f: Fighter): Fighter | null {
  const hurt = state.fighters.filter((o) => o.team === f.team && o.id !== f.id && isAlive(o) && o.hp < o.maxHp * 0.6)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id - b.id)[0];
  if (hurt) return hurt;
  const b = boss(state, f);
  return isAlive(b) ? b : null;
}

/** Where a retreating squad gathers: attackers in front of the building, defenders at the flag; elsewhere at the start. */
function safePoint(state: MatchState, f: Fighter, level: LevelDef): NavGoal {
  if (isSiege(state) && f.team === 'DEFENDER') return { floor: topFloor(level), x: (level.flagPoleX ?? 0) + (f.botIndex - 2) * 1.2 };
  const s = level.spawns[f.team]?.[0] ?? { x: 0, y: 0 };
  return { floor: Math.max(0, Math.round(s.y / 4)) as FloorId, x: s.x + (f.botIndex - 2) * 0.9 };
}

/** Patrol: from one end of a floor to the other, then the next floor, ten seconds each. Every bot starts elsewhere. */
function patrolPoint(state: MatchState, f: Fighter, level: LevelDef): NavGoal {
  // Attackers cannot pass the closed door, so they scout what is open.
  const open = isSiege(state) && hasDoors(state) ? Math.min(level.floors.length - 1, Math.max(0, nextDoor(state) < 0 ? level.floors.length - 1 : level.gates![nextDoor(state)].from)) + 1 : level.floors.length;
  const leg = Math.floor(state.playTicks / 600) + f.botIndex;
  const fl = level.floors[Math.floor(leg / 2) % Math.max(1, open)];
  return { floor: fl.id, x: leg % 2 ? fl.x1 - 2 : fl.x0 + 2 };
}

const carriesFlag = (state: MatchState, f: Fighter) => state.ctf.some((fl) => fl.carrier === f.id);
/** CTF roles: one fighter in three guards the base; the others raid (unless their own flag is out). */
const ctfGuard = (f: Fighter) => f.id % 3 === 2;
function ctfRaider(state: MatchState, f: Fighter): boolean {
  if (ctfGuard(f)) return false;
  const mine = state.ctf.find((fl) => fl.team === f.team);
  return !mine || mine.atHome || f.id % 2 === 1;
}

/** Nearest living enemy by a cheap path estimate (|dx| + 8 per floor of difference). */
function nearestEnemy(state: MatchState, f: Fighter): Fighter | null {
  let best: Fighter | null = null;
  let bestCost = Infinity;
  for (const o of state.fighters) {
    if (o.team === f.team || !isAlive(o)) continue;
    const c = Math.abs(o.pos.x - f.pos.x) + 8 * Math.abs(o.floor - f.floor) + (o.isBoss ? 0 : 1);
    if (c < bestCost) { bestCost = c; best = o; }
  }
  return best;
}

/**
 * Where an AI fighter heads to play the objective (non-siege modes): CPU bosses always, bots
 * under the ATTACK order. Deterministic: depends only on the match state.
 */
export function objectiveGoal(state: MatchState, f: Fighter, level: LevelDef): NavGoal | null {
  const hunt = (): NavGoal | null => {
    const e = nearestEnemy(state, f);
    return e ? { floor: e.floor, x: e.pos.x } : null;
  };
  switch (state.config.rules.objective) {
    case 'CTF': {
      const base = level.ctfBases?.[f.team];
      const mine = state.ctf.find((fl) => fl.team === f.team);
      const theirs = state.ctf.find((fl) => fl.team !== f.team);
      const at = (x: number, y: number): NavGoal => ({ floor: Math.round(y / 4) as FloorId, x });
      if (carriesFlag(state, f) && base) return at(base.x, base.y);
      // Our flag is out: chase the carrier or pick it up from the ground.
      if (mine && !mine.atHome) {
        if (mine.carrier >= 0) { const c = state.fighters[mine.carrier]; return { floor: c.floor, x: c.pos.x }; }
        if (f.id % 2 === 0 || !theirs) return at(mine.x, mine.y);
      }
      // One fighter in three guards the base; the rest raid the enemy flag (or escort its carrier).
      if (ctfGuard(f) && base) return at(base.x + (base.x < 0 ? 2 : -2), base.y);
      if (theirs) {
        if (theirs.carrier >= 0) { const c = state.fighters[theirs.carrier]; return { floor: c.floor, x: c.pos.x - c.facing * 1.5 }; }
        // Half the raiders take the upper lane (to its far end, then drop down) so attacks
        // arrive from two directions instead of jamming the ground lane.
        const upper = level.floors[1];
        if (upper && f.id % 2 === 0) {
          const dir = Math.sign(theirs.x - f.pos.x) || 1;
          const laneEnd = dir > 0 ? upper.x1 - 1 : upper.x0 + 1;
          if ((laneEnd - f.pos.x) * dir > 1 && !(f.floor === 1 && (laneEnd - f.pos.x) * dir <= 1)) return { floor: 1, x: laneEnd };
        }
        return at(theirs.x, theirs.y);
      }
      return hunt();
    }
    case 'TERRITORY': {
      const zones = level.zones ?? [];
      let best: NavGoal | null = null;
      let bestCost = Infinity;
      zones.forEach((z, i) => {
        const st = state.zones[i];
        if (!st) return;
        const inside = overlaps(bodyBox(f), z.rect);
        const secured = st.owner === f.team && st.progress >= 1 && !st.contested;
        // One fighter in four stays to guard a zone it already holds; the rest push on.
        if (secured && !(inside && f.id % 4 === 0)) return;
        const x = (z.rect.x0 + z.rect.x1) / 2 + ((f.id % 3) - 1) * 0.9;
        // Spread out: each fighter prefers a different zone when costs are close.
        const c = Math.abs(x - f.pos.x) + 8 * Math.abs(z.floor - f.floor) + ((f.id + i) % zones.length) * 3 - (inside ? 6 : 0);
        if (c < bestCost) { bestCost = c; best = { floor: z.floor, x }; }
      });
      return best ?? hunt();
    }
    default:
      return hunt();
  }
}

/** Where the bot should go when not fighting. Null = stay put. */
function commandGoal(state: MatchState, f: Fighter, level: LevelDef): NavGoal | null {
  const flagX = level.flagPoleX ?? 0;
  const siege = isSiege(state);
  const roof = topFloor(level);
  // An attacker climbed past the fight: the boss, climbers and whoever is on that floor go after them.
  if (siege && f.team === 'DEFENDER' && (f.isBoss || state.squads[f.owner].command !== 'FOLLOW')) {
    const prey = intruders(state, level).filter((o) => isClimber(f) || o.floor === f.floor)
      .sort((a, b) => Math.abs(a.floor - f.floor) - Math.abs(b.floor - f.floor) || Math.abs(a.pos.x - f.pos.x) - Math.abs(b.pos.x - f.pos.x))[0];
    if (prey) return { floor: prey.floor, x: prey.pos.x };
  }
  if (f.isBoss) {
    if (!siege) return objectiveGoal(state, f, level);
    // CPU boss behaviour (practice mode and soak tests).
    if (f.team === 'ATTACKER') return { floor: roof, x: flagX + (state.tick % 600 < 300 ? -1 : 1) };
    // Behind siege doors the defending boss commands from under the roof and falls back to the flag.
    if (hasDoors(state)) return frontFloor(state, level) < roof ? { floor: roof - 1, x: level.garrison?.[roof - 1] ?? flagX } : { floor: roof, x: flagX };
    const threat = state.capture.progress > 0
      || state.fighters.some((o) => o.team === 'ATTACKER' && isAlive(o) && o.floor >= roof - 1);
    if (threat) return { floor: roof, x: flagX };
    const prey = nearestEnemyByPath(state, f, level);
    return prey ? { floor: prey.floor, x: prey.pos.x } : { floor: roof, x: flagX };
  }
  const squad = state.squads[f.owner];
  const slot = f.botIndex - 2; // -1, 0, 1
  // Medics go to the friend who needs them most.
  if (botKit(f.botType).healAlly) {
    const hurt = state.fighters.filter((o) => o.team === f.team && o.id !== f.id && isAlive(o) && o.floor === f.floor && o.hp < o.maxHp * 0.7)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) return { floor: hurt.floor, x: hurt.pos.x - hurt.facing * 1.2 };
  }
  switch (squad.command) {
    case 'FOLLOW': {
      const b = boss(state, f);
      if (!isAlive(b)) return null;
      return { floor: b.floor, x: b.pos.x - b.facing * (1.4 + 0.9 * (f.botIndex - 1)) };
    }
    case 'HOLD': {
      const a = squad.anchors[f.id];
      return a ? { floor: a.floor, x: a.x } : null;
    }
    case 'ATTACK': {
      if (!siege) return objectiveGoal(state, f, level);
      if (f.team === 'ATTACKER') return { floor: roof, x: flagX + slot * 1.2 };
      const prey = nearestEnemyByPath(state, f, level);
      return prey ? { floor: prey.floor, x: prey.pos.x } : { floor: roof, x: flagX + slot * 1.2 };
    }
    case 'RETREAT': return safePoint(state, f, level);
    case 'SUPPORT': {
      const ward = wardOf(state, f);
      return ward ? { floor: ward.floor, x: ward.pos.x - ward.facing * (1 + 0.7 * f.botIndex) } : null;
    }
    case 'PATROL': return patrolPoint(state, f, level);
  }
}

/** What an attacker does about the closed door ahead: clear its floor, or smash it. */
function doorTask(state: MatchState, f: Fighter, level: LevelDef): { goal: NavGoal; breach: 1 | -1 | 0 } | null {
  if (f.team !== 'ATTACKER' || !hasDoors(state)) return null;
  const i = nextDoor(state);
  if (i < 0) return null;
  const g = level.gates![i];
  const floor = Math.max(0, g.from) as FloorId;
  const unlocked = state.doors[i].state === 'UNLOCKED';
  let order = f.isBoss ? 'ATTACK' : state.squads[f.owner].command;
  if (order === 'HOLD' || order === 'RETREAT' || order === 'SUPPORT' || order === 'PATROL') return null;
  // The boss climbed on alone: Special Forces go along, everyone else keeps working on the door.
  const lead = boss(state, f);
  if (order === 'FOLLOW' && isAlive(lead) && lead.floor > floor) {
    if (isClimber(f)) return null;
    order = 'ATTACK';
  }
  if (order === 'FOLLOW') {
    // Followers help with a door their boss stands at, or has started shooting from a distance.
    const range = state.doors[i].hp < state.doors[i].maxHp ? 7 : 4;
    const b = boss(state, f);
    if (!unlocked || !isAlive(b) || b.floor !== floor || Math.abs(b.pos.x - g.rect.x0) > range) return null;
  }
  if (unlocked) {
    const edge = g.dir > 0 ? g.rect.x0 : g.rect.x1;
    // Gunners shoot the door from behind the ones with hammers.
    const ranged = !!gunOf(f.weapon) && f.ammo > 0;
    const back = ranged ? BREACH_SHOT : 0.45;
    return { goal: { floor, x: edge - g.dir * (back + (ranged ? 0.55 : 0.16) * (f.id % 4)) }, breach: g.dir };
  }
  const guards = defendersInRoom(state, g).sort((a, b) => Math.abs(a.pos.x - f.pos.x) - Math.abs(b.pos.x - f.pos.x));
  return { goal: { floor, x: guards[0]?.pos.x ?? level.garrison?.[floor] ?? 12 }, breach: 0 };
}

/** Training dummy input: stand still, or hold a guard facing the nearest enemy. */
export function dummyInput(state: MatchState, f: Fighter, behavior: DummyBehavior): InputFrame {
  const input: InputFrame = { ...EMPTY_INPUT };
  if (behavior !== 'BLOCK' || !isAlive(f)) return input;
  const e = nearestEnemy(state, f);
  if (!e) return input;
  const towards: 1 | -1 = e.pos.x >= f.pos.x ? 1 : -1;
  if (f.facing !== towards && f.action === 'NONE') pressFacing(towards, input);
  else { input.block = true; input.down = e.crouching; }
  return input;
}

function nearestEnemyByPath(state: MatchState, f: Fighter, level: LevelDef): Fighter | null {
  let best: Fighter | null = null;
  let bestCost = Infinity;
  for (const o of state.fighters) {
    if (o.team === f.team || !isAlive(o)) continue;
    const r = route(state, level, f, { floor: o.floor, x: o.pos.x }, f.team === 'DEFENDER');
    if (r.cost < bestCost) { bestCost = r.cost; best = o; }
  }
  return best;
}

function holdsToken(state: MatchState, f: Fighter, targetId: number): boolean {
  if (f.isBoss) return true;
  const list = (state.attackTokens[targetId] ??= []);
  if (list.includes(f.id)) return true;
  if (list.length < AI.maxAttackersPerTarget) { list.push(f.id); return true; }
  return false;
}

function dropTokens(state: MatchState, f: Fighter, exceptTarget: number): void {
  for (const key of Object.keys(state.attackTokens)) {
    if (+key === exceptTarget) continue;
    const list = state.attackTokens[+key];
    const i = list.indexOf(f.id);
    if (i >= 0) list.splice(i, 1);
  }
}

function forceRespawnBot(state: MatchState, f: Fighter, level: LevelDef): void {
  const sp = siegeEntry(state, level, f) ?? spawnPoint(level, f.team, f.spawnSlot);
  f.pos = { x: sp.x, y: sp.y };
  f.prevPos = { x: sp.x, y: sp.y };
  f.vel = { x: 0, y: 0 };
  f.mode = 'GROUND';
  f.grounded = true;
  f.floor = sp.y === 0 ? 0 : (Math.round(sp.y / 4) as FloorId);
  f.invulnUntil = state.tick + Math.round(TUNING.fighters.spawnProtectionSeconds * 60);
  f.spawnProtected = true;
}

/**
 * Produce this tick's InputFrame for an AI-controlled fighter (bot or CPU boss).
 * Movement is evaluated every tick (precise stair/edge handling); decisions
 * (targets, attacks, blocks, retreats) at 10 Hz, staggered per fighter.
 */
export function computeAiInput(state: MatchState, f: Fighter, level: LevelDef, events: GameEvent[]): InputFrame {
  const input = think(state, f, level, events);
  // A flip or a high kick can land somebody on a ledge of the outer wall, where no path begins: step down.
  const b = level.building;
  if (isSiege(state) && isAlive(f) && f.action === 'NONE' && f.mode === 'GROUND' && f.pos.y > 1.5) {
    if (f.pos.x < b.x0 || f.pos.x > b.x1) return { ...EMPTY_INPUT, left: true }; // out on the left, back in on the right
  }
  if (isSiege(state) && isAlive(f) && f.action === 'NONE' && f.mode === 'GROUND') watchStep(state, f, level, input);
  return input;
}

/** What lies in the way: jump over holes and known floor traps, smash barricades and automatic guns. */
function watchStep(state: MatchState, f: Fighter, level: LevelDef, input: InputFrame): void {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (!dir || input.up || input.down) return;
  if (f.team === 'ATTACKER') for (const t of state.traps) {
    if (Math.abs(t.y - f.pos.y) > 0.3) continue;
    const d = trapDef(t);
    const gap = (t.x - f.pos.x) * dir - d.half;
    if (d.solid) {
      const armed = !!gunOf(f.weapon) && f.ammo > 0;
      if (gap < -0.2 || gap > (armed ? 3 : 0.75) || f.facing !== dir) continue;
      input.left = input.right = input.jumpPressed = false;
      if ((state.tick + f.id * 3) % 9 === 0) press(input, armed ? 'W' : 'P');
      const mem = state.bots[f.id];
      if (mem) resetStuck(mem, state.tick);
      return;
    }
    // Not everybody looks where they are going.
    if (t.seen && d.id !== 'shock' && gap > 0.2 && gap < 0.8 && (f.id + Math.round(t.x)) % 4 !== 0) { input.jumpPressed = true; return; }
  }
  for (const h of holesOn(state, level, f.floor)) {
    const gap = ((dir > 0 ? h.x0 : h.x1) - f.pos.x) * dir;
    if (gap < 0.45 && gap > -0.35) { input.jumpPressed = true; return; }
  }
}

/** What a fighter in the middle of something does: go on with a combo, stay down, keep blocking. Null = free. */
function midAction(state: MatchState, f: Fighter, mem: BotMemory, input: InputFrame, level: LevelDef): InputFrame | null {
  const tick = state.tick;
  // Mid-combo: feed the next button of the routine when the chain window opens.
  if (f.action === 'ATTACK' && mem.routineStep < mem.routine.length && inChainWindow(f)) {
    press(input, mem.routine[mem.routineStep++]);
    // After a full string, sometimes step back out.
    if (mem.routineStep === mem.routine.length && nextRandom(state) < 0.35) { mem.footwork = 1; mem.footworkUntil = tick + 40; }
    resetStuck(mem, tick);
    return input;
  }
  // Busy (stunned / attacking): the simulation controls the body.
  if (f.action !== 'NONE' && f.action !== 'BLOCK') { resetStuck(mem, tick); return input; }
  mem.routine = [];
  mem.routineStep = 0;
  if (tick < mem.duckUntil && f.mode === 'GROUND') { if (!nearDescent(level, f)) input.down = true; return input; }
  if (tick < mem.blockUntil) { input.block = true; input.down = mem.blockLow; return input; }
  return null;
}

/** Fight this one opponent and nothing else: no orders and no way-finding (ai/storyBrain.ts). */
export function engage(state: MatchState, f: Fighter, target: Fighter, mem: BotMemory, level: LevelDef): InputFrame {
  const input: InputFrame = { ...EMPTY_INPUT };
  const busy = midAction(state, f, mem, input, level);
  if (busy) return busy;
  const decide = state.tick >= mem.nextDecisionTick;
  if (decide) mem.nextDecisionTick = state.tick + AI.decisionInterval;
  if (decide && f.mode === 'GROUND' && dodgeFire(state, f, mem, input)) return input;
  if (mem.targetId !== target.id) {
    const sk = skill(state, f);
    mem.targetId = target.id;
    mem.reactionReadyTick = state.tick + randomInt(state, sk.reactionMin, sk.reactionMax);
  }
  mem.fsm = 'ATTACK';
  return fightInput(state, f, target, mem, decide, input, level);
}

function think(state: MatchState, f: Fighter, level: LevelDef, events: GameEvent[]): InputFrame {
  const mem = (state.bots[f.id] ??= createBotMemory());
  const input: InputFrame = { ...EMPTY_INPUT };
  const tick = state.tick;

  if (!isAlive(f)) {
    if (mem.fsm !== 'DEAD') { mem.fsm = 'DEAD'; releaseTokensFor(state, f.id); mem.targetId = -1; }
    return input;
  }
  if (mem.fsm === 'DEAD') { mem.fsm = 'RESPAWN'; resetStuck(mem, tick); }

  const busy = midAction(state, f, mem, input, level);
  if (busy) return busy;

  if (gunnerInput(state, level, f, input)) { mem.fsm = 'ATTACK'; resetStuck(mem, tick); return input; }

  const decide = tick >= mem.nextDecisionTick;
  if (decide) mem.nextDecisionTick = tick + AI.decisionInterval;

  // --- Gunfire: duck, jump, block or roll out of the way ---
  if (decide && f.mode === 'GROUND' && dodgeFire(state, f, mem, input)) return input;

  // --- Retreat check ---
  if (decide && tick >= mem.retreatCooldownUntil && f.hp < f.maxHp * AI.retreatHpFraction
    && (f.isBoss || !botKit(f.botType).fearless)) {
    const close = visibleEnemies(state, f, level).filter((e) => Math.abs(e.pos.x - f.pos.x) <= 3).length;
    if (close >= 2) {
      mem.retreatUntil = tick + AI.retreatTicks;
      mem.retreatCooldownUntil = tick + AI.retreatCooldownTicks;
    }
  }
  if (tick < mem.retreatUntil) {
    mem.fsm = 'RETREAT';
    const enemies = visibleEnemies(state, f, level);
    const nearest = enemies.sort((a, b) => Math.abs(a.pos.x - f.pos.x) - Math.abs(b.pos.x - f.pos.x))[0];
    const away = nearest ? (f.pos.x >= nearest.pos.x ? 1 : -1) : f.facing;
    const r = navigate(level, f, { floor: f.floor, x: f.pos.x + away * 4 }, false, AI.nodeReach);
    stepToInput(f, r.step, input, AI.nodeReach);
    resetStuck(mem, tick);
    return input;
  }

  // --- Target selection ---
  let target: Fighter | null = mem.targetId >= 0 ? state.fighters[mem.targetId] : null;
  if (decide) {
    const t = pickTarget(state, f, mem, level);
    if (t && t.id !== mem.targetId) {
      const sk = skill(state, f);
      mem.reactionReadyTick = tick + randomInt(state, sk.reactionMin, sk.reactionMax);
    }
    target = t && mayEngage(state, f, t, level) ? t : null;
    mem.targetId = target ? target.id : -1;
    dropTokens(state, f, mem.targetId);
  }
  if (target && (!isAlive(target) || !sameSurface(f, target))) { target = null; mem.targetId = -1; }

  if (target) {
    mem.fsm = 'ATTACK';
    resetStuck(mem, tick);
    return fightInput(state, f, target, mem, decide, input, level);
  }

  // --- Move to command goal ---
  // Quiet moment: put the house back together. Followers only do it when their boss does.
  const order = f.isBoss ? 'HOLD' : state.squads[f.owner]?.command;
  const own = f.team === 'DEFENDER' && (order !== 'FOLLOW' || boss(state, f).repairing) ? commandGoal(state, f, level) : null;
  const fix = own && own.floor === f.floor ? repairGoal(state, level, f) : null;
  if (fix && f.grounded && Math.abs(fix.x - f.pos.x) <= 0.4) {
    mem.fsm = 'IDLE';
    resetStuck(mem, tick);
    input.repair = true;
    return input;
  }
  if (fix && f.grounded && Math.abs(fix.x - f.pos.x) <= 1.5) {
    // The last steps: path finding already counts as "there" a little too early to reach the job.
    mem.fsm = 'MOVE';
    resetStuck(mem, tick);
    moveAlong(f, fix.x > f.pos.x ? 1 : -1, input, level);
    return input;
  }
  const task = fix ? { goal: fix, breach: 0 as const } : doorTask(state, f, level);
  const wish = task?.goal ?? commandGoal(state, f, level);
  const goal = wish && isSiege(state) ? { floor: wish.floor, x: firmX(state, level, wish.floor, wish.x) } : wish;
  if (!goal) { mem.fsm = 'IDLE'; resetStuck(mem, tick); return input; }
  mem.fsm = f.isBoss || state.squads[f.owner]?.command !== 'FOLLOW' ? 'MOVE' : 'FOLLOW';
  const allowDrops = !isSiege(state) || f.team === 'DEFENDER';
  const r = route(state, level, f, goal, allowDrops);
  // Behind a closed door with no way round: wait for it to open.
  if (r.cost === Infinity) { mem.fsm = 'IDLE'; resetStuck(mem, tick); return input; }
  if (task?.breach && f.mode === 'GROUND' && f.floor === goal.floor && Math.abs(goal.x - f.pos.x) <= 0.4) {
    mem.fsm = 'ATTACK';
    resetStuck(mem, tick);
    if (f.facing !== task.breach) pressFacing(task.breach, input);
    else if (decide && nextRandom(state) < AI.attackChancePerDecision) {
      const routine = chooseRoutine(state, f, gunOf(f.weapon) ? BREACH_SHOT : 0.9);
      if (routine) startRoutine(mem, f, routine, input);
    }
    return input;
  }
  if (r.step.kind === 'arrived' || (r.cost < 1 && !task?.breach)) {
    mem.fsm = 'IDLE';
    resetStuck(mem, tick);
    return input;
  }
  stepToInput(f, r.step, input, AI.nodeReach);
  if (f.mode === 'AIR') { input.up = false; input.down = false; }
  checkStuck(state, f, mem, goal, r.cost, r.firstNode, input, level, events);
  // Avoid turning a held "up" into an accidental jump: only stairs/ladders use it.
  mem.prevUp = input.up;
  return input;
}

function fightInput(
  state: MatchState, f: Fighter, target: Fighter, mem: BotMemory, decide: boolean, input: InputFrame, level: LevelDef,
): InputFrame {
  const tick = state.tick;
  const dx = target.pos.x - f.pos.x;
  const dist = Math.abs(dx);
  const towards: 1 | -1 = dx >= 0 ? 1 : -1;
  const away: 1 | -1 = dx >= 0 ? -1 : 1;
  const hasToken = holdsToken(state, f, target.id);
  const sk = skill(state, f);

  if (f.mode === 'STAIR') {
    // Fighting on stairs: walk along the slope toward the target.
    if (dist > 1.2) { if (towards > 0) input.right = true; else input.left = true; }
  }

  // Block reaction to an incoming attack.
  if (decide && target.action === 'ATTACK' && attackPhase(target) === 'startup' && target.facing === -towards) {
    const def = currentMove(target);
    if (def && dist <= 0.6 + def.hit.reach * target.scale + 0.4) {
      const roll = nextRandom(state);
      if (roll < AI.dodgeChance * sk.dodge && f.stamina > 40 && f.mode === 'GROUND') {
        input.dodgePressed = true;
        return input;
      }
      if (roll < AI.dodgeChance * sk.dodge + AI.blockChance * sk.block * (f.isBoss ? 1 : botKit(f.botType).blockBias)) {
        mem.blockUntil = tick + (def.frames.startup - target.actionTick) + def.frames.active + 2;
        input.block = true;
        mem.blockLow = def.hit.height === 'low';
        input.down = mem.blockLow;
        return input;
      }
    }
  }

  // Grenades and flashbangs first, then the gun.
  if (decide && !f.isBoss && botKit(f.botType).throws && tick >= mem.throwAt && f.mode === 'GROUND' && f.grounded && dist > 2.5 && dist < 9) {
    if (f.facing !== towards) pressFacing(towards, input); else input.useToolPressed = true;
    return input;
  }

  if (objectInput(state, f, dist, towards, decide, input, level)) return input;

  if (gunOf(f.weapon) && f.ammo > 0) {
    const out = gunInput(state, f, dist, towards, mem, decide, input, level);
    return inRounds(state) ? freeFire(state, f, target, mem, out) : out;
  }

  if (!hasToken) {
    // Wait outside the brawl, never quite standing still.
    if (tick >= mem.footworkUntil) {
      mem.footwork = (randomInt(state, 0, 2) - 1) as -1 | 0 | 1;
      mem.footworkUntil = tick + randomInt(state, 15, 40);
    }
    const want = AI.circleDistance + mem.footwork * 0.7;
    if (dist < want - 0.3) moveAlong(f, away, input, level);
    else if (dist > want + 0.6) moveAlong(f, towards, input, level);
    else if (f.facing !== towards && f.mode !== 'STAIR') pressFacing(towards, input);
    return input;
  }

  // Now and then a melee fighter leaps in with a flying attack.
  if (f.mode === 'AIR' && !f.grounded) {
    if (dist > 0.6) pressFacing(towards, input);
    if (dist < 1.5 && f.vel.y < 4 && f.facing === towards) press(input, getWeapon(f.weapon).kind !== 'gun' && f.id % 3 ? 'W' : f.id % 2 ? 'K' : 'P');
    return input;
  }
  if (decide && f.mode === 'GROUND' && dist > 1.8 && dist < 3.4 && nextRandom(state) < AI.leapChance * jumpy(f)) {
    pressFacing(towards, input);
    input.jumpPressed = true;
    return input;
  }
  // Hit-and-run: hop back out after a string instead of standing in front of the target.
  if (tick < mem.footworkUntil && mem.footwork !== 0 && dist < 2.6) { moveAlong(f, away, input, level); return input; }

  // Fighters pass through each other: step back out when standing inside the target.
  // One of the two makes room, to the side with more of it; the other strikes.
  if (dist < 0.35 && f.mode === 'GROUND' && f.id > target.id) {
    const { x0, x1 } = level.floors[f.floor];
    moveAlong(f, f.pos.x < (x0 + x1) / 2 ? 1 : -1, input, level);
    return input;
  }
  const blades = !!state.config.rules.blades;
  // Blades: some skills cross the gap, so an opening may come before the feet get there.
  if (blades && decide && f.facing === towards && f.mode === 'GROUND' && tick >= mem.reactionReadyTick && nextRandom(state) < AI.attackChancePerDecision * sk.attack * (dist > 2 ? 0.35 : 1)) {
    const skill = chooseSkill(state, f, dist);
    if (skill === 'L') { mem.blockUntil = tick + 3; mem.blockLow = false; input.block = true; return input; }
    if (skill) { startRoutine(mem, f, { buttons: [...skill], weight: 1 }, input); return input; }
  }
  // Magic works from far away; a mage only walks when nobody is near enough.
  const magic = castsSpells(state.config.rules, f);
  if (magic && f.facing === towards && decide && tick >= mem.reactionReadyTick && nextRandom(state) < AI.attackChancePerDecision * sk.attack) {
    const spell = chooseSpell(state, f, dist);
    if (spell?.key === 'L') { mem.blockUntil = tick + 3; mem.blockLow = spell.low; input.block = true; input.down = spell.low; return input; }
    if (spell) { startRoutine(mem, f, { buttons: [spell.key], weight: 1, ...(spell.low ? { open: 'D' as const } : {}) }, input); return input; }
  }
  if (magic && dist < 2.6 && f.mode === 'GROUND' && f.id % 2 === Math.floor(tick / 90) % 2) { moveAlong(f, away, input, level); return input; }
  const desired = magic ? MAGIC_RANGE : blades ? bladeRange(f) : preferredRange(f);
  if (dist > desired + 0.25) {
    moveAlong(f, towards, input, level);
    return input;
  }
  if (f.facing !== towards) { pressFacing(towards, input); return input; }

  if (!blades && !magic && decide && tick >= mem.reactionReadyTick && nextRandom(state) < AI.attackChancePerDecision * sk.attack) {
    const routine = chooseRoutine(state, f, dist);
    if (routine) startRoutine(mem, f, routine, input);
  }
  return input;
}

/** Use the room: throw what is lying about at someone further off, tip cupboards onto someone close. */
function objectInput(state: MatchState, f: Fighter, dist: number, towards: 1 | -1, decide: boolean, input: InputFrame, level: LevelDef): boolean {
  if (!state.parts.length || !decide || f.mode !== 'GROUND') return false;
  if (f.carry >= 0) {
    if (dist > 6) return false;
    if (f.facing !== towards) pressFacing(towards, input);
    else input.grabPressed = true;
    return true;
  }
  if (dist > 7) return false;
  const s = grabSpot(state, level, f);
  if (!s || (s.heavy ? dist > 2.6 || (s.x - f.pos.x) * towards < 0 : dist < 2)) return false;
  if (nextRandom(state) >= TUNING.objects.aiChance * (s.heavy ? 2.5 : 1)) return false;
  input.grabPressed = true;
  return true;
}

/** React to a bullet or rocket about to arrive. One decision per approach, so nobody dodges everything. */
function dodgeFire(state: MatchState, f: Fighter, mem: BotMemory, input: InputFrame): boolean {
  if (!state.shots.length) return false;
  const shot = state.shots.find((s) => {
    if (state.fighters[s.owner]?.team === f.team || Math.abs(s.y - f.pos.y - 1) > 1.4) return false;
    const eta = (f.pos.x - s.x) / s.vx;
    return eta > 0 && eta < 0.35;
  });
  if (!shot) return false;
  const roll = nextRandom(state);
  const p = AI.dodgeFireChance * skill(state, f).dodge;
  if (f.isBoss && (state.wallets[f.playerIndex]?.shield ?? 0) > 0 && f.facing !== Math.sign(shot.vx) && roll < 0.6) {
    mem.blockUntil = state.tick + 24;
    mem.blockLow = false;
    input.block = true;
    return true;
  }
  if (roll < p * 0.5) { mem.duckUntil = state.tick + 22; input.down = true; return true; }
  if (roll < p * (0.5 + 0.3 * jumpy(f))) { input.jumpPressed = true; return true; }
  if (roll < p * 1.4) {
    if (f.facing === Math.sign(shot.vx)) { pressFacing(-f.facing as 1 | -1, input); return true; }
    mem.blockUntil = state.tick + 16;
    mem.blockLow = false;
    input.block = true;
    return true;
  }
  return false;
}

/** Round matches: aim with a virtual mouse, in bursts, never quite steady. */
function freeFire(state: MatchState, f: Fighter, target: Fighter, mem: BotMemory, input: InputFrame): InputFrame {
  const gun = gunOf(f.weapon)!;
  const t = state.tick;
  const dx = target.pos.x - f.pos.x;
  const dy = target.pos.y + 1.25 * target.scale * (target.crouching ? 0.6 : 1) - muzzleY(f);
  const shake = AIM_ERROR[state.config.rules.ai] * (Math.sin(t / 19 + f.id * 2.1) + 0.6 * Math.sin(t / 7 + f.id * 5.3));
  const angle = Math.atan2(dy, dx) + shake;
  input.weaponPressed = false;
  input.aim = 1 + (Math.round((angle / (Math.PI * 2)) * AIM_STEPS) + AIM_STEPS * 2) % AIM_STEPS;
  const burst = gun.rate > 20 || (t + f.id * 37) % 75 < 42;
  input.fire = burst && t >= mem.reactionReadyTick && Math.abs(dx) < SIGHT[getWeapon(f.weapon).base]! * gun.range;
  return input;
}
const AIM_ERROR: Record<AiLevel, number> = { EASY: 0.11, NORMAL: 0.065, HARD: 0.03 };
/** How far each kind of gun reaches, a little less than its bullets fly. */
const SIGHT: Partial<Record<BaseWeapon, number>> = { PISTOL: 12, SMG: 9, SHOTGUN: 5, SNIPER: 22, ROCKET: 15 };

/** Gunners keep their distance: back off when crowded, close in when far, side-step between shots. */
function gunInput(
  state: MatchState, f: Fighter, dist: number, towards: 1 | -1, mem: BotMemory, decide: boolean, input: InputFrame, level: LevelDef,
): InputFrame {
  const tick = state.tick;
  const away: 1 | -1 = towards === 1 ? -1 : 1;
  const ideal = gunOf(f.weapon)!.idealRange;
  const sk = skill(state, f);
  if (f.mode === 'STAIR') {
    if (f.facing !== towards) { pressFacing(towards, input); return input; }
  } else if (dist < 1.1 && decide && nextRandom(state) < 0.55) {
    // Someone in your face: kick them away, or roll back.
    if (f.facing !== towards) { pressFacing(towards, input); return input; }
    if (nextRandom(state) < 0.35 && f.stamina > 40) input.dodgePressed = true;
    else press(input, nextRandom(state) < 0.5 ? 'H' : 'K');
    return input;
  } else if (dist > ideal + 2.5) {
    moveAlong(f, towards, input, level);
    return input;
  }
  if (decide && tick >= mem.footworkUntil) {
    const r = nextRandom(state);
    mem.footwork = r < 0.4 ? 0 : dist < ideal - 0.5 ? away : dist > ideal + 0.5 ? towards : r < 0.7 ? 1 : -1;
    mem.footworkUntil = tick + randomInt(state, 10, 26);
    if (mem.footwork !== 0 && nextRandom(state) < 0.12 * jumpy(f)) input.jumpPressed = true;
  }
  const ready = decide && tick >= mem.reactionReadyTick && nextRandom(state) < AI.shootChancePerDecision * sk.attack;
  if (ready) {
    if (f.facing !== towards) { pressFacing(towards, input); mem.footworkUntil = tick; mem.footwork = 0; return input; }
    press(input, 'W');
    // Now and then on the move or from the knee.
    const how = f.mode === 'GROUND' ? nextRandom(state) : 1;
    const range = (open: 'F' | 'D') => (starterMove(f, 'W', open)?.hit.reach ?? 0) >= dist;
    if (how < 0.2 && range('F')) pressFacing(towards, input);
    else if (how < 0.38 && range('D')) input.down = true;
    return input;
  }
  if (mem.footwork !== 0 && f.mode !== 'STAIR') moveAlong(f, mem.footwork, input, level);
  else if (f.facing !== towards) pressFacing(towards, input);
  return input;
}

function pressFacing(dir: 1 | -1, input: InputFrame) {
  if (dir > 0) input.right = true; else input.left = true;
}

/** Walk horizontally without stepping off the safe part of the current floor. */
function moveAlong(f: Fighter, dir: 1 | -1, input: InputFrame, level: LevelDef) {
  if (f.mode === 'GROUND' || f.mode === 'AIR') {
    const fl = level.floors[f.floor];
    if (dir > 0 && f.pos.x >= fl.x1 - 0.1) return;
    if (dir < 0 && f.pos.x <= fl.x0 + 0.1) return;
  }
  pressFacing(dir, input);
}

function resetStuck(mem: BotMemory, tick: number) {
  mem.bestCost = Infinity;
  mem.lastProgressTick = tick;
  mem.stuckLevel = 0;
}

/** Three-step stuck recovery (plan §4.7.6). */
function checkStuck(
  state: MatchState, f: Fighter, mem: BotMemory, goal: NavGoal, cost: number,
  firstNode: { x: number; y: number; floor: FloorId } | null, input: InputFrame, level: LevelDef, events: GameEvent[],
) {
  const S = AI.stuck;
  const tick = state.tick;
  const key = `${goal.floor}:${Math.round(goal.x / 2)}`;
  if (key !== mem.goalKey) { mem.goalKey = key; resetStuck(mem, tick); }
  if (cost < mem.bestCost - S.progressEpsilon) {
    mem.bestCost = cost;
    mem.lastProgressTick = tick;
    mem.stuckLevel = 0;
    return;
  }
  const elapsed = tick - mem.lastProgressTick;
  if (elapsed >= S.repathTicks && mem.stuckLevel < 1) {
    mem.stuckLevel = 1;
    if (f.mode === 'GROUND') input.jumpPressed = true;
    events.push({ type: 'STUCK', bot: f.id, level: 1, x: f.pos.x, y: f.pos.y });
  } else if (elapsed >= S.teleportTicks && mem.stuckLevel < 2) {
    mem.stuckLevel = 2;
    const n = firstNode;
    if (n) {
      f.pos = { x: n.x, y: n.y };
      f.prevPos = { x: n.x, y: n.y };
      f.vel = { x: 0, y: 0 };
      f.mode = 'GROUND';
      f.grounded = true;
      f.floor = n.floor;
    }
    events.push({ type: 'STUCK', bot: f.id, level: 2, x: f.pos.x, y: f.pos.y });
  } else if (elapsed >= S.respawnTicks && mem.stuckLevel < 3) {
    mem.stuckLevel = 3;
    state.stuckEvents++;
    events.push({ type: 'STUCK', bot: f.id, level: 3, x: f.pos.x, y: f.pos.y });
    forceRespawnBot(state, f, level);
    resetStuck(mem, tick);
  }
}
