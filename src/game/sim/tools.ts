import { getMove } from '../combat/moves';
import { botKit } from '../config/botTypes';
import { isLoadout, SHOP, TOOLS, toolIndex, toolSold, type ToolId } from '../config/tools';
import { magOf } from '../config/weapons';
import { ROUNDS } from '../config/rounds';
import { nextRandom } from '../core/rng';
import type { LevelDef } from '../level/building';
import { inRounds } from './arms';
import { isAlive, startMove } from './combat';
import { damageAt, isSlabOpen, repairFloor } from './damage';
import { breakSlab } from './floors';
import { closedDoorNear, doorBetween, hitDoor } from './siege';
import type { Fighter, GameEvent, MatchState, PlayerSlot, Wallet } from './types';

/**
 * Battle shop (config/tools.ts): coins, buying and using tools. Runs on the server only; online
 * clients see the wallets in the snapshots. A wallet belongs to a player slot and so to its boss.
 */
export const walletOf = (state: MatchState, f: Fighter): Wallet | undefined => (f.isBoss ? state.wallets[f.playerIndex] : undefined);

export const shopOpen = (state: MatchState): boolean => state.config.rules.objective !== 'TRAINING' && state.config.rules.objective !== 'STORY' && state.config.rules.arms !== 'RANDOM' && !state.config.rules.blades;
/** Tools cost more where weapons do too. */
export const toolCost = (state: MatchState, tool: number): number => TOOLS[tool].cost * (inRounds(state) ? ROUNDS.toolPrice : 1);

const sold = (state: MatchState, player: number, tool: number): boolean => {
  const p = state.config.players[player];
  return !!TOOLS[tool] && !!p && toolSold(TOOLS[tool], state.config.rules.objective, p.team, p.bots);
};

/** Can this player buy the tool right now? 'coins' and 'full' tell the shop panel why not. */
export function canBuy(state: MatchState, player: number, tool: number): 'yes' | 'no' | 'coins' | 'full' {
  const w = state.wallets[player];
  if (!w || !sold(state, player, tool) || (state.rounds && state.rounds.phase !== 'BUY')) return 'no';
  if (w.bag[tool] >= TOOLS[tool].max) return 'full';
  return w.coins >= toolCost(state, tool) ? 'yes' : 'coins';
}

function add(state: MatchState, player: number, tool: number): void {
  const w = state.wallets[player];
  w.bag[tool]++;
  const t = TOOLS[tool];
  if (!t.instant) {
    if (!owns(w, w.pick)) w.pick = tool;
  } else if (t.id === 'vest') w.armor = SHOP.armor;
  else if (t.id === 'shield') w.shield = SHOP.shield;
  else {
    state.reserves[player].left++;
    state.reserves[player].readyTick = state.tick;
  }
}

const owns = (w: Wallet, tool: number): boolean => w.bag[tool] > 0 && !TOOLS[tool].instant;

export const newWallet = (state: MatchState): Wallet => ({
  coins: !shopOpen(state) ? 0 : inRounds(state) ? ROUNDS.startMoney : SHOP.startCoins, bag: TOOLS.map(() => 0), pick: 0, armor: 0, shield: 0, hasteUntil: 0, glovesUntil: 0, ammoUntil: 0,
});

/** Wallets at the start: the coins not spent on the loadout stay in the pocket. */
export function initWallets(state: MatchState): void {
  state.wallets = state.config.players.map(() => newWallet(state));
  if (inRounds(state)) return;
  state.config.players.forEach((slot: PlayerSlot, p) => {
    for (const id of isLoadout(slot.tools) ? slot.tools : []) buyTool(state, p, toolIndex(id), []);
  });
}

export function buyTool(state: MatchState, player: number, tool: number, events: GameEvent[]): boolean {
  const ok = canBuy(state, player, tool) === 'yes';
  if (ok) {
    state.wallets[player].coins -= toolCost(state, tool);
    add(state, player, tool);
  }
  events.push({ type: 'TOOL', player, tool, action: ok ? 'BUY' : 'DENIED' });
  return ok;
}

/** Choose the next tool in the bag. */
export function nextTool(w: Wallet): void {
  for (let i = 1; i <= TOOLS.length; i++) {
    const t = (w.pick + i) % TOOLS.length;
    if (owns(w, t)) { w.pick = t; return; }
  }
}

const ready = (f: Fighter) => isAlive(f) && (f.action === 'NONE' || f.action === 'BLOCK') && f.mode !== 'LADDER' && f.mode !== 'STAIR' && f.carry < 0;

/** Use the chosen tool. False = not possible here; the tool is kept. */
export function applyTool(state: MatchState, level: LevelDef, f: Fighter, events: GameEvent[]): boolean {
  const w = walletOf(state, f);
  if (!w) return false;
  if (!owns(w, w.pick)) nextTool(w);
  const tool = w.pick;
  const done = owns(w, tool) && ready(f) && effect(state, level, f, w, TOOLS[tool].id, events);
  if (done) {
    w.bag[tool]--;
    if (!w.bag[tool]) nextTool(w);
  }
  events.push({ type: 'TOOL', player: f.playerIndex, tool, action: done ? 'USE' : 'DENIED' });
  return done;
}

/** The weak piece of floor a floor bomb would open from here, or -1: attackers look up first. */
export function breachTarget(state: MatchState, level: LevelDef, f: Fighter): number {
  let best = -1;
  let bestGap: number = SHOP.breachReach;
  for (const floor of f.team === 'ATTACKER' ? [f.floor + 1, f.floor] : [f.floor]) {
    level.slabs?.forEach((s, i) => {
      const gap = Math.abs(f.pos.x - (s.rect.x0 + s.rect.x1) / 2);
      if (s.floor === floor && gap < bestGap && !isSlabOpen(state, level, i)) { best = i; bestGap = gap; }
    });
    if (best >= 0) break;
  }
  return best;
}

function effect(state: MatchState, level: LevelDef, f: Fighter, w: Wallet, id: ToolId, events: GameEvent[]): boolean {
  switch (id) {
    case 'medkit':
      if (f.hp >= f.maxHp) return false;
      f.hp = Math.min(f.maxHp, f.hp + f.maxHp * SHOP.heal);
      return true;
    case 'ammo':
      if (!magOf(f.weapon)) return false;
      f.ammo = magOf(f.weapon);
      w.ammoUntil = state.tick + SHOP.ammoTicks;
      return true;
    case 'drink':
      f.stamina = 100;
      w.hasteUntil = state.tick + SHOP.hasteTicks;
      return true;
    case 'gloves':
      w.glovesUntil = state.tick + SHOP.gloveTicks;
      return true;
    case 'grenade':
    case 'flash':
      startMove(state, f, getMove(id === 'grenade' ? 'grenade_throw' : 'flash_throw')!, events);
      return true;
    case 'doorBomb': {
      const i = closedDoorNear(state, level, f, SHOP.doorBombReach);
      if (i < 0) return false;
      const r = level.gates![i].rect;
      const x = (r.x0 + r.x1) / 2;
      events.push({ type: 'EXPLODE', x, y: r.y0 + 1.2, r: 2 });
      hitDoor(state, level, i, f, state.doors[i].maxHp * SHOP.doorBomb, events);
      damageAt(state, level, x, r.y0 + 1.2, 1.6, f, 60, events);
      return true;
    }
    case 'breach': {
      const i = breachTarget(state, level, f);
      if (i < 0 || !state.parts.length) return false;
      const r = level.slabs![i].rect;
      events.push({ type: 'EXPLODE', x: (r.x0 + r.x1) / 2, y: r.y0, r: 1.6 });
      breakSlab(state, level, i, f.id, events);
      return true;
    }
    case 'repairKit': return repairFloor(state, level, f, SHOP.repairDoor, events);
    default: return false;
  }
}

/** Bots that carry throwables (Grenadier, Special Forces) use the same key as the players. */
export function throwByBot(state: MatchState, f: Fighter, events: GameEvent[]): void {
  const what = botKit(f.botType).throws;
  const mem = state.bots[f.id];
  if (!what || !mem || state.tick < mem.throwAt || !ready(f)) return;
  mem.throwAt = state.tick + THROW_EVERY;
  startMove(state, f, getMove(what)!, events);
}
const THROW_EVERY = 540;

/** Coins: a trickle for everyone, more for KOs and broken doors. `from` = first event of this tick. */
export function tickCoins(state: MatchState, events: readonly GameEvent[], from: number): void {
  if (!shopOpen(state) || inRounds(state)) return;
  if (state.playTicks % SHOP.coinEveryTicks === 0) for (const w of state.wallets) w.coins++;
  for (let i = from; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'KO') {
      const v = state.fighters[e.victim];
      const k = state.fighters[e.killer];
      if (k && v && k.team !== v.team) state.wallets[k.owner].coins += Math.round((v.isBoss ? SHOP.bossKo : SHOP.botKo) * (k.isBoss ? 1 : SHOP.squadShare));
    } else if (e.type === 'DOOR' && e.action === 'BROKEN') {
      state.config.players.forEach((p, n) => { if (p.team === 'ATTACKER') state.wallets[n].coins += SHOP.doorBroken; });
    }
  }
}

/** A CPU boss shops and uses its bag, twice a second at most. */
export function cpuTools(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (!shopOpen(state) || state.playTicks % 30 !== 15) return;
  for (const f of state.fighters) {
    if (!f.isBoss || state.config.players[f.playerIndex].controller !== 'CPU' || !isAlive(f)) continue;
    const w = state.wallets[f.playerIndex];
    const chance = (p: number) => nextRandom(state) < p;
    const spend = (id: ToolId): boolean => {
      const t = toolIndex(id);
      if (!owns(w, t) || !ready(f)) return false;
      w.pick = t;
      return applyTool(state, level, f, events);
    };
    let near = Infinity;
    for (const o of state.fighters) {
      if (o.team === f.team || !isAlive(o) || Math.abs(o.pos.y - f.pos.y) > 1 || doorBetween(state, level, f.pos, o.pos)) continue;
      const dx = o.pos.x - f.pos.x;
      if (Math.sign(dx) === f.facing) near = Math.min(near, Math.abs(dx));
    }
    if (f.hp < f.maxHp * 0.45 && spend('medkit')) continue;
    if (near > 2.5 && near < 8 && chance(0.3) && (spend('grenade') || spend('flash'))) continue;
    if (near < 5 && chance(0.2) && (spend('gloves') || spend('drink') || spend('ammo'))) continue;
    const door = f.team === 'ATTACKER' ? closedDoorNear(state, level, f, SHOP.doorBombReach) : -1;
    if (door >= 0 && state.doors[door].hp < state.doors[door].maxHp && spend('doorBomb')) continue;
    if (f.team === 'DEFENDER' && near === Infinity && state.doors.some((d, i) => d.state !== 'BROKEN' && d.hp < d.maxHp * 0.6 && Math.max(0, level.gates![i].from) === f.floor) && spend('repairKit')) continue;
    if (f.team === 'DEFENDER' && owns(w, toolIndex('breach'))) {
      // Drop the floor from under them.
      const i = breachTarget(state, level, f);
      const r = i < 0 ? null : level.slabs![i].rect;
      if (r && (f.pos.x < r.x0 - 0.3 || f.pos.x > r.x1 + 0.3) && state.fighters.some((o) => o.team !== f.team && isAlive(o) && Math.abs(o.pos.y - r.y1) < 0.5 && o.pos.x > r.x0 && o.pos.x < r.x1) && spend('breach')) continue;
    }
    if (state.config.rules.ai === 'EASY' || !chance(0.12)) continue;
    const want = Math.min(TOOLS.length - 1, Math.floor(nextRandom(state) * TOOLS.length));
    if (TOOLS[want].id !== 'backup' && (TOOLS[want].id !== 'breach' || f.team === 'DEFENDER') && (TOOLS[want].id !== 'ammo' || magOf(f.weapon)) && canBuy(state, f.playerIndex, want) === 'yes') buyTool(state, f.playerIndex, want, events);
  }
}
