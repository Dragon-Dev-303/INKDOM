import { TUNING } from '../config/tuning';
import { surfaceBelow, type LevelDef } from '../level/building';
import { isAlive } from './combat';
import { bodyBox, overlaps } from './physics';
import { flagLocked } from './siege';
import type { EndReason, Fighter, GameEvent, MatchState, Team } from './types';

/**
 * Win rules per objective (INKDOM_Game_Modes_Plan.md §4.3). Pure and deterministic: called once
 * per PLAYING tick by stepMatch after combat, with the index of the first event of this tick so
 * KOs can be scored. The timer itself stays in stepMatch; `timeoutWinner` decides who it favours.
 */

export function endMatch(state: MatchState, winner: Team | null, reason: EndReason, events: GameEvent[]): void {
  state.phase = 'ENDED';
  state.phaseTick = 0;
  state.winner = winner;
  state.endReason = reason;
  events.push({ type: 'MATCH_END', winner, reason });
}

/** Objective state that depends on the level (flags, zones). */
export function initObjective(state: MatchState, level: LevelDef): void {
  const o = state.config.rules.objective;
  state.ctf = [];
  state.zones = [];
  if (o === 'CTF') {
    for (const team of state.teams) {
      const b = level.ctfBases?.[team];
      if (b) state.ctf.push({ team, x: b.x, y: b.y, carrier: -1, atHome: true, droppedAt: -1 });
    }
  }
  if (o === 'TERRITORY') {
    for (let i = 0; i < (level.zones?.length ?? 0); i++) state.zones.push({ owner: null, capturer: null, progress: 0, contested: false });
  }
}

/** Highest score wins; a tie (or nobody scoring) is a draw. */
export function leader(state: MatchState): Team | null {
  let best: Team | null = null;
  let top = -Infinity;
  let tie = false;
  for (const t of state.teams) {
    const s = state.score[t];
    if (s > top) { top = s; best = t; tie = false; } else if (s === top) tie = true;
  }
  return tie ? null : best;
}

export function timeoutWinner(state: MatchState): Team | null {
  switch (state.config.rules.objective) {
    case 'SIEGE': return 'DEFENDER';
    case 'TRAINING': return null;
    default: return leader(state);
  }
}

function addScore(state: MatchState, team: Team, points: number, events: GameEvent[]): void {
  if (points === 0) return;
  state.score[team] += points;
  events.push({ type: 'SCORE', team, score: state.score[team] });
}

function checkLimit(state: MatchState, events: GameEvent[]): void {
  const limit = state.config.rules.scoreLimit;
  if (limit <= 0 || state.phase !== 'PLAYING') return;
  if (!state.teams.some((t) => state.score[t] >= limit)) return;
  endMatch(state, leader(state), 'SCORE', events);
}

/** KOs scored this tick (events from `from` on). Falls (killer -1) and team kills score nothing. */
function scoreKos(state: MatchState, events: GameEvent[], from: number): void {
  const rules = state.config.rules;
  const end = events.length;
  for (let i = from; i < end; i++) {
    const e = events[i];
    if (e.type !== 'KO') continue;
    const victim = state.fighters[e.victim];
    const killer = state.fighters[e.killer];
    if (!victim || !killer || killer.team === victim.team) continue;
    switch (rules.objective) {
      case 'DEATHMATCH':
        addScore(state, killer.team, victim.isBoss ? rules.bossKoPoints : rules.botKoPoints, events);
        break;
      case 'SIEGE':
      case 'TRAINING':
        // Display score only (siege is won by the flag; training never ends).
        state.score[killer.team] += 1;
        break;
      default:
        break;
    }
  }
}

// ---------------- SIEGE (unchanged beta rules) ----------------
function updateCapture(state: MatchState, level: LevelDef, events: GameEvent[]) {
  const T = TUNING.match;
  const zone = level.flagZone;
  if (!zone) return;
  let attackers = 0;
  let attackerBoss = false;
  let defenders = 0;
  for (const f of state.fighters) {
    if (!isAlive(f) || !overlaps(bodyBox(f), zone)) continue;
    if (f.team === 'ATTACKER') { attackers++; if (f.isBoss) attackerBoss = true; } else defenders++;
  }
  const canCapture = !flagLocked(state) && attackers > 0 && (!T.captureRequiresBoss || attackerBoss);
  const cap = state.capture;
  const prevState = cap.state;
  if (canCapture && defenders === 0) {
    cap.progress += 1 / (T.captureSeconds * 60);
    cap.state = 'CAPTURING';
  } else if (attackers > 0 && defenders > 0) {
    cap.state = 'CONTESTED';
  } else if (cap.progress > 0) {
    cap.progress -= 1 / (T.decaySeconds * 60);
    cap.state = 'DECAYING';
  } else {
    cap.state = 'IDLE';
  }
  cap.progress = Math.max(0, Math.min(1, cap.progress));
  if (cap.progress === 0 && cap.state === 'DECAYING') cap.state = 'IDLE';
  cap.peak = Math.max(cap.peak, cap.progress);
  if (cap.state !== prevState) events.push({ type: 'CAPTURE_STATE', state: cap.state });
  const milestone = Math.floor(cap.progress * 4); // 1..3 => 25/50/75
  if (milestone > cap.milestones && milestone <= 3) {
    cap.milestones = milestone;
    events.push({ type: 'CAPTURE_MILESTONE', pct: (milestone * 25) as 25 | 50 | 75 });
  }
  if (cap.progress < 0.25 * cap.milestones - 0.125) cap.milestones = Math.max(0, Math.floor(cap.progress * 4));
  if (cap.progress >= 1) endMatch(state, 'ATTACKER', 'CAPTURE', events);
}

// ---------------- CTF ----------------
const near = (f: Fighter, x: number, y: number, r: number) => Math.abs(f.pos.x - x) <= r && Math.abs(f.pos.y - y) <= 1.0;

function sendHome(state: MatchState, level: LevelDef, i: number) {
  const flag = state.ctf[i];
  const b = level.ctfBases?.[flag.team];
  if (!b) return;
  flag.x = b.x;
  flag.y = b.y;
  flag.carrier = -1;
  flag.atHome = true;
  flag.droppedAt = -1;
}

function updateCtf(state: MatchState, level: LevelDef, events: GameEvent[]) {
  const C = TUNING.modes.ctf;
  const carrying = new Set(state.ctf.map((fl) => fl.carrier).filter((c) => c >= 0));
  state.ctf.forEach((flag, i) => {
    if (flag.carrier >= 0) {
      const c = state.fighters[flag.carrier];
      if (!c || !isAlive(c)) {
        const fl = level.floors[c?.floor ?? 0] ?? level.floors[0];
        flag.x = Math.max(fl.x0, Math.min(fl.x1, c ? c.pos.x : flag.x));
        flag.y = level.freeform ? surfaceBelow(level, flag.x, c?.pos.y ?? flag.y) : fl.y;
        flag.carrier = -1;
        flag.droppedAt = state.tick;
        carrying.delete(c?.id ?? -1);
        events.push({ type: 'FLAG', action: 'DROPPED', flagTeam: flag.team, by: c?.id ?? -1, x: flag.x, y: flag.y });
      } else {
        flag.x = c.pos.x;
        flag.y = c.pos.y;
      }
      return;
    }
    if (!flag.atHome && state.tick - flag.droppedAt >= C.returnSeconds * 60) {
      sendHome(state, level, i);
      events.push({ type: 'FLAG', action: 'RETURNED', flagTeam: flag.team, by: -1, x: flag.x, y: flag.y });
      return;
    }
    for (const f of state.fighters) {
      if (!isAlive(f) || !near(f, flag.x, flag.y, C.touchRadius)) continue;
      if (f.team === flag.team) {
        if (!flag.atHome) {
          sendHome(state, level, i);
          events.push({ type: 'FLAG', action: 'RETURNED', flagTeam: flag.team, by: f.id, x: flag.x, y: flag.y });
          return;
        }
      } else if (!carrying.has(f.id)) {
        flag.carrier = f.id;
        flag.atHome = false;
        flag.droppedAt = -1;
        carrying.add(f.id);
        events.push({ type: 'FLAG', action: 'TAKEN', flagTeam: flag.team, by: f.id, x: flag.x, y: flag.y });
        return;
      }
    }
  });
  // Captures: carrier reaches their own base while their own flag is at home.
  state.ctf.forEach((flag, i) => {
    if (flag.carrier < 0 || state.phase !== 'PLAYING') return;
    const c = state.fighters[flag.carrier];
    const base = level.ctfBases?.[c.team];
    const own = state.ctf.find((x) => x.team === c.team);
    if (!base || (own && !own.atHome) || !near(c, base.x, base.y, C.baseRadius)) return;
    events.push({ type: 'FLAG', action: 'CAPTURED', flagTeam: flag.team, by: c.id, x: c.pos.x, y: c.pos.y });
    sendHome(state, level, i);
    addScore(state, c.team, 1, events);
    checkLimit(state, events);
  });
}

// ---------------- TERRITORY ----------------
function updateZones(state: MatchState, level: LevelDef, events: GameEvent[]) {
  const T = TUNING.modes.territory;
  const rate = 1 / (T.captureSeconds * 60);
  const defs = level.zones ?? [];
  state.zones.forEach((z, i) => {
    const rect = defs[i]?.rect;
    if (!rect) return;
    const present: Team[] = [];
    for (const f of state.fighters) {
      if (isAlive(f) && !present.includes(f.team) && overlaps(bodyBox(f), rect)) present.push(f.team);
    }
    if (present.length >= 2) {
      if (!z.contested) events.push({ type: 'ZONE', zone: i, action: 'CONTESTED', team: null });
      z.contested = true;
      return;
    }
    z.contested = false;
    if (present.length === 1) {
      const t = present[0];
      if (z.capturer === null || z.capturer === t) {
        z.capturer = t;
        // Snap so N additions of 1/N reach exactly 1 (float sums land a hair short).
        z.progress = z.progress + rate > 1 - 1e-9 ? 1 : z.progress + rate;
        if (z.progress >= 1 && z.owner !== t) {
          z.owner = t;
          events.push({ type: 'ZONE', zone: i, action: 'CAPTURED', team: t });
        }
      } else {
        z.progress = Math.max(0, z.progress - rate);
        if (z.progress <= 0) {
          if (z.owner !== null) events.push({ type: 'ZONE', zone: i, action: 'NEUTRALISED', team: t });
          z.owner = null;
          z.capturer = t;
        }
      }
    } else if (z.owner === null && z.progress > 0) {
      // An abandoned half-capture slowly fades.
      z.progress = Math.max(0, z.progress - rate / 2);
      if (z.progress === 0) z.capturer = null;
    } else if (z.owner !== null && z.progress < 1) {
      z.progress = Math.min(1, z.progress + rate / 2);
    }
  });
  if (state.playTicks % 60 === 0) {
    for (const z of state.zones) if (z.owner) addScore(state, z.owner, T.pointsPerSecond, events);
    checkLimit(state, events);
  }
}

/** Advance the objective by one PLAYING tick. May end the match. */
export function tickObjective(state: MatchState, level: LevelDef, events: GameEvent[], fromEvent: number): void {
  scoreKos(state, events, fromEvent);
  switch (state.config.rules.objective) {
    case 'SIEGE': updateCapture(state, level, events); break;
    case 'DEATHMATCH': checkLimit(state, events); break;
    case 'CTF': updateCtf(state, level, events); break;
    case 'TERRITORY': updateZones(state, level, events); break;
    case 'TRAINING': break;
    case 'ROUNDS': break; // sim/rounds.ts
    case 'STORY': break; // sim/story.ts
  }
}
