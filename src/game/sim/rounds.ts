import { DRAW_CLASSES, ROUNDS, slotOf, STARTERS } from '../config/rounds';
import { mayUse } from '../config/limits';
import { getRoomType } from '../config/rooms';
import { TOOLS } from '../config/tools';
import { magOf, weaponsOf, WEAPONS } from '../config/weapons';
import { nextRandom } from '../core/rng';
import { inRounds } from './arms';
import { isAlive } from './combat';
import { gearOfWeapon } from './gear';
import { endMatch, leader } from './objectives';
import { EMPTY_INPUT, teamRecord, type Fighter, type GameEvent, type InputFrame, type MatchState, type Team, type WeaponId } from './types';

/**
 * Round matches ("Showdown"): time to buy, then one life each. The last side standing wins the
 * round and everybody starts again; the first side with enough rounds wins the match. Survivors
 * keep their weapons, the others start again with a pistol and a knife. Runs on the server only.
 */
const ticks = (s: number) => Math.round(s * 60);
const random = (state: MatchState) => state.config.rules.arms === 'RANDOM';
const pick = <T>(state: MatchState, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(nextRandom(state) * list.length))];

export const buying = (state: MatchState): boolean => state.rounds?.phase === 'BUY' && !random(state);
/** Nobody moves before the round starts. */
export const roundFrozen = (state: MatchState): boolean => state.rounds?.phase === 'BUY';
/** What gets through while waiting: orders, and looking about with the mouse. */
export const waitingInput = (i: InputFrame): InputFrame => ({ ...EMPTY_INPUT, buy: i.buy, gear: i.gear, aim: i.aim });

const allowed = (state: MatchState, w: WeaponId, player = -1) => mayUse(state.config.players[player]?.character, getRoomType(state.config.rules.room), w);

function starters(state: MatchState, player: number): (WeaponId | null)[] {
  const own: (WeaponId | null)[] = [null, null, null];
  for (const w of STARTERS) if (allowed(state, w, player)) own[slotOf(w)] = w;
  return own;
}

export const bestOwned = (own: readonly (WeaponId | null)[]): WeaponId => own.find((w) => w) ?? 'FISTS';
export const ownedWeapon = (state: MatchState, player: number, w: WeaponId): boolean => w === 'FISTS' || !!state.rounds?.own[player]?.includes(w);

/** Can this player buy the weapon right now? */
export function canBuyWeapon(state: MatchState, player: number, w: WeaponId): 'yes' | 'no' | 'coins' | 'own' {
  if (!buying(state) || w === 'FISTS' || !allowed(state, w, player)) return 'no';
  if (ownedWeapon(state, player, w)) return 'own';
  return state.wallets[player].coins >= (WEAPONS.find((x) => x.id === w)?.price ?? Infinity) ? 'yes' : 'coins';
}

/** Weapon order in a round match: true = the player may take it in hand now. */
export function orderWeapon(state: MatchState, player: number, w: WeaponId, events: GameEvent[]): boolean {
  if (ownedWeapon(state, player, w)) return true;
  const ok = canBuyWeapon(state, player, w) === 'yes';
  if (ok) {
    state.wallets[player].coins -= WEAPONS.find((x) => x.id === w)!.price;
    state.rounds!.own[player][slotOf(w)] = w;
  }
  events.push({ type: 'ROUND', action: ok ? 'BOUGHT' : 'DENIED', n: state.rounds!.n, winner: null, player });
  return ok;
}

function arm(state: MatchState, f: Fighter): void {
  f.weapon = bestOwned(state.rounds!.own[f.playerIndex]);
  f.ammo = magOf(f.weapon);
  f.rounds = {};
  f.reloadAt = 0;
  f.shotAt = 0;
  f.aim = 0;
  f.aiming = false;
  f.wantGear = 0;
}

function begin(state: MatchState): void {
  const r = state.rounds!;
  r.phase = 'BUY';
  r.left = ticks(random(state) ? ROUNDS.drawSeconds : ROUNDS.buySeconds);
  r.winner = null;
  if (random(state)) {
    const classes = DRAW_CLASSES.filter((c) => allowed(state, weaponsOf(c)[0].id));
    const cls = classes.length ? pick(state, classes) : null;
    r.own = state.config.players.map((_, player) => {
      const own: (WeaponId | null)[] = [null, null, null];
      for (const c of [cls, 'pistol', 'knife'] as const) {
        let list = c ? weaponsOf(c).filter((w) => allowed(state, w.id, player)) : [];
        // Not their kind of weapon: something they can use instead.
        if (c === cls && !list.length) list = WEAPONS.filter((w) => w.id !== 'FISTS' && slotOf(w.id) === slotOf(weaponsOf(cls!)[0].id) && allowed(state, w.id, player));
        if (list.length && !(c === 'pistol' && own[1])) { const w = pick(state, list).id; own[slotOf(w)] = w; }
      }
      return own;
    });
  }
  for (const f of state.fighters) if (f.isBoss) arm(state, f);
}

export function initRounds(state: MatchState): void {
  state.rounds = null;
  if (!inRounds(state)) return;
  state.rounds = { n: 1, phase: 'BUY', left: 0, winner: null, streak: teamRecord(0), own: state.config.players.map((_, i) => starters(state, i)) };
  begin(state);
  state.timeLeftTicks = state.rounds.left;
}

/** Somebody joins a running round match: they shop with the others, or wait for the next round. */
export function enterRounds(state: MatchState, f: Fighter): void {
  const r = state.rounds;
  if (!r) return;
  r.own[f.playerIndex] = starters(state, f.playerIndex);
  arm(state, f);
  if (r.phase === 'BUY') return;
  f.action = 'DEAD';
  f.hp = 0;
  f.deathTick = Math.max(0, state.tick - 600);
  f.respawnAt = -1;
  f.spawnProtected = false;
}

const pay = (state: MatchState, player: number, amount: number) => {
  const w = state.wallets[player];
  if (w && !random(state)) w.coins = Math.min(ROUNDS.maxMoney, w.coins + amount);
};

/** `undefined` = still going, null = nobody won. */
function decided(state: MatchState): Team | null | undefined {
  const up = state.teams.filter((t) => state.fighters.some((f) => f.team === t && isAlive(f)));
  if (up.length <= 1) return up[0] ?? null;
  if (state.rounds!.left > 0) return undefined;
  // Time is up: more people standing, then more health.
  const worth = (t: Team) => state.fighters.reduce((n, f) => n + (f.team === t && isAlive(f) ? 1000 + (f.hp / f.maxHp) * 100 : 0), 0);
  const [a, b] = [...up].sort((x, y) => worth(y) - worth(x));
  return Math.abs(worth(a) - worth(b)) < 0.5 ? null : a;
}

function finish(state: MatchState, winner: Team | null, events: GameEvent[]): void {
  const r = state.rounds!;
  r.phase = 'OVER';
  r.left = ticks(ROUNDS.overSeconds);
  r.winner = winner;
  state.config.players.forEach((p, i) => pay(state, i, winner === null ? ROUNDS.draw : p.team === winner ? ROUNDS.win : Math.min(ROUNDS.lossMax, ROUNDS.loss + ROUNDS.lossStep * r.streak[p.team])));
  for (const t of state.teams) r.streak[t] = winner === null || t === winner ? 0 : r.streak[t] + 1;
  events.push({ type: 'ROUND', action: 'END', n: r.n, winner, player: -1 });
  if (!winner) return;
  state.score[winner]++;
  events.push({ type: 'SCORE', team: winner, score: state.score[winner] });
  const limit = state.config.rules.scoreLimit;
  if (limit > 0 && state.score[winner] >= limit) endMatch(state, winner, 'SCORE', events);
}

/** Once per PLAYING tick, after combat. `from` = first event of this tick. */
export function tickRounds(state: MatchState, events: GameEvent[], from: number, respawn: (f: Fighter) => void): void {
  const r = state.rounds;
  if (!r) return;
  for (let i = from, end = events.length; i < end; i++) {
    const e = events[i];
    if (e.type !== 'KO') continue;
    const k = state.fighters[e.killer];
    if (k && k.team !== state.fighters[e.victim]?.team) pay(state, k.owner, slotOf(k.weapon) === 2 && k.weapon !== 'FISTS' ? ROUNDS.knifeKo : ROUNDS.ko);
  }
  r.left = Math.max(0, r.left - 1);
  if (r.phase === 'BUY' && r.left === 0) {
    r.phase = 'LIVE';
    r.left = ticks(state.config.rules.timerSeconds);
    events.push({ type: 'ROUND', action: 'LIVE', n: r.n, winner: null, player: -1 });
  } else if (r.phase === 'LIVE') {
    const w = decided(state);
    if (w !== undefined) finish(state, w, events);
  } else if (r.phase === 'OVER' && r.left === 0) {
    const limit = state.config.rules.scoreLimit;
    // Draw after draw must end some day.
    if (r.n >= limit * 2 + 4) { endMatch(state, leader(state), 'TIMEOUT', events); return; }
    r.n++;
    state.shots = [];
    state.attackTokens = {};
    for (const f of state.fighters) {
      if (f.isBoss && !isAlive(f)) r.own[f.playerIndex] = starters(state, f.playerIndex);
      respawn(f);
    }
    // Vests are counted per round, not per match.
    for (const w of state.wallets) TOOLS.forEach((t, i) => { if (t.instant) w.bag[i] = 0; });
    begin(state);
    events.push({ type: 'ROUND', action: 'START', n: r.n, winner: null, player: -1 });
  }
  state.timeLeftTicks = r.left;
}

/** CPU bosses: shop at the start of a round, change to a loaded weapon during it. */
export function cpuArms(state: MatchState): number[] {
  const orders: number[] = [];
  const r = state.rounds!;
  for (const f of state.fighters) {
    if (!f.isBoss || !isAlive(f) || state.config.players[f.playerIndex]?.controller !== 'CPU') continue;
    const own = r.own[f.playerIndex];
    if (r.phase === 'BUY') {
      if (random(state) || state.playTicks % 60 !== (f.playerIndex * 7) % 60 || own[0]) continue;
      const money = state.wallets[f.playerIndex].coins;
      const can = WEAPONS.filter((w) => w.price > 0 && w.price <= money && slotOf(w.id) === 0 && allowed(state, w.id, f.playerIndex));
      // Something good, or save up for the next round.
      const good = can.filter((w) => w.price >= Math.min(1800, money * 0.4));
      if (good.length && nextRandom(state) < 0.6) orders[f.id] = gearOfWeapon(pick(state, good).id);
      continue;
    }
    if ((state.tick + f.id * 13) % 20 !== 0 || f.wantGear) continue;
    const rounds = (w: WeaponId | null) => (w && magOf(w) ? (w === f.weapon ? f.ammo : f.rounds[w] ?? magOf(w)) : 0);
    if (f.ammo === 0 && magOf(f.weapon)) {
      const other = own.find((w) => w !== f.weapon && rounds(w) > 0) ?? own[2];
      if (other && other !== f.weapon) orders[f.id] = gearOfWeapon(other);
    } else if (own[0] && f.weapon !== own[0] && f.ammo === 0) orders[f.id] = gearOfWeapon(own[0]);
    else if (own[0] && f.weapon !== own[0] && !magOf(f.weapon) && state.tick - f.lastHitTick > 120) orders[f.id] = gearOfWeapon(own[0]);
  }
  return orders;
}
