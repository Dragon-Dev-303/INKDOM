import type { RoomTypeId } from '../src/game/config/rooms';
import { getLevel } from '../src/game/level/maps';
import { defaultConfig } from '../src/game/modes/build';
import { getMode } from '../src/game/modes/registry';
import { createMatch, stepMatch } from '../src/game/sim/match';
import { solidView } from '../src/game/sim/floors';
import { bodyBox, overlaps } from '../src/game/sim/physics';
import { teamRecord, WEAPON_IDS, type GameEvent, type LegacyMatchConfig, type MatchConfig, type Team } from '../src/game/sim/types';
import { TUNING } from '../src/game/config/tuning';

export interface SoakReport {
  matches: number;
  failures: string[];
  wins: Record<Team, number>;
  draws: number;
  captures: number;
  /** Total KOs across all matches (AI engagement check). */
  kos: number;
  avgMinutes: number;
  level2Stuck: number;
  level3Stuck: number;
  msPerMatch: number;
}

/**
 * Run CPU-vs-CPU matches headlessly and check invariants every tick (plan §8.3).
 * Any failure reports its seed and tick so the match can be replayed exactly.
 * `mode` = a mode registry id ('siege' keeps the classic legacy config); training sessions
 * never end, so they run for `trainingSeconds` instead. `room` = room type (house rules).
 */
export function runSoak(matches: number, seedBase = 1, mode = 'siege', trainingSeconds = 120, room: RoomTypeId = 'classic'): SoakReport {
  const failures: string[] = [];
  const wins: Record<Team, number> = teamRecord(0);
  let draws = 0;
  let kos = 0;
  let captures = 0;
  let totalTicks = 0;
  let level2 = 0;
  let level3 = 0;
  const def = getMode(mode);
  if (!def) throw new Error(`unknown mode ${mode}`);
  const t0 = Date.now();

  for (let m = 0; m < matches; m++) {
    const seed = seedBase + m * 7919;
    let config: MatchConfig | LegacyMatchConfig;
    if (mode === 'siege' && room === 'classic') {
      config = {
        p1Team: m % 2 === 0 ? 'ATTACKER' : 'DEFENDER',
        weapons: m % 3 === 0 ? ['IRON_BAR', 'SHORT_SWORD'] : ['SHORT_SWORD', 'IRON_BAR'],
        controllers: ['CPU', 'CPU'],
      };
    } else {
      const base = defaultConfig(mode);

      config = { ...base, rules: { ...base.rules, room }, players: base.players.map((p, i) => ({ ...p, controller: 'CPU', weapon: WEAPON_IDS[(i + m * 5) % WEAPON_IDS.length] })) };
    }
    const s = createMatch(config, seed);
    const level = getLevel(s.config.map);
    const training = s.config.rules.objective === 'TRAINING';
    const fighterCount = s.fighters.length;
    const maxTicks = training
      ? trainingSeconds * 60
      : (s.config.rules.timerSeconds + (s.config.rules.prepSeconds ?? 0) + TUNING.match.countdownSeconds + 5) * 60;
    const teams = s.fighters.map((f) => f.team);
    let lastTimer = s.timeLeftTicks;
    let ended = false;
    const fail = (msg: string) => failures.push(`seed ${seed} tick ${s.tick}: ${msg}`);

    for (let t = 0; t < maxTicks; t++) {
      const events: GameEvent[] = [];
      try {
        stepMatch(s, [], events);
      } catch (e) {
        fail(`exception ${(e as Error).stack ?? e}`);
        break;
      }
      for (const e of events) {
        if (e.type === 'KO') kos++;
        if (e.type === 'STUCK' && e.level === 2) level2++;
        if (e.type === 'STUCK' && e.level === 3) level3++;
      }
      if (s.fighters.length !== fighterCount) fail('fighter count changed');
      s.fighters.forEach((f, i) => {
        if (f.team !== teams[i]) fail(`fighter ${i} changed team`);
        if (f.hp < 0 || f.hp > f.maxHp) fail(`fighter ${i} hp ${f.hp}`);
        if (!Number.isFinite(f.pos.x) || !Number.isFinite(f.pos.y)) fail(`fighter ${i} NaN position`);
        if (f.action !== 'DEAD' && (f.mode === 'GROUND' || f.mode === 'AIR')) {
          const b = bodyBox(f);
          if (b.x0 < level.bounds.x0 - 0.5 || b.x1 > level.bounds.x1 + 0.5) fail(`fighter ${i} out of bounds x ${f.pos.x.toFixed(2)}`);
          for (const solid of solidView(s, level).solids) {
            if (overlaps(b, solid)) { fail(`fighter ${i} inside solid at (${f.pos.x.toFixed(2)}, ${f.pos.y.toFixed(2)})`); break; }
          }
        }
      });
      if (s.capture.progress < 0 || s.capture.progress > 1) fail(`capture ${s.capture.progress}`);
      for (const z of s.zones) if (z.progress < 0 || z.progress > 1) fail(`zone progress ${z.progress}`);
      for (const fl of s.ctf) {
        if (fl.carrier >= 0 && s.fighters[fl.carrier].team === fl.team) fail('flag carried by own team');
        if (fl.carrier >= 0 && s.fighters[fl.carrier].action === 'DEAD') fail('flag carried by a dead fighter');
      }
      if (s.config.rules.scoreLimit > 0 && s.phase === 'PLAYING' && s.teams.some((t) => s.score[t] >= s.config.rules.scoreLimit)) fail('score limit passed without ending');
      if (s.timeLeftTicks > lastTimer) fail('timer increased');
      lastTimer = s.timeLeftTicks;
      if (failures.length > 20) break;
      if (s.phase === 'ENDED') { ended = true; break; }
    }
    if (training) {
      if (ended) fail('training session ended by itself');
      totalTicks += s.playTicks;
    } else if (!ended) fail('match did not end');
    else {
      if (s.winner) wins[s.winner]++; else draws++;
      if (s.endReason === 'CAPTURE') captures++;
      totalTicks += s.playTicks;
    }
    if (failures.length > 20) break;
  }
  return {
    matches,
    failures,
    wins,
    draws,
    captures,
    kos,
    avgMinutes: totalTicks / Math.max(1, matches) / 60 / 60,
    level2Stuck: level2,
    level3Stuck: level3,
    msPerMatch: (Date.now() - t0) / Math.max(1, matches),
  };
}
