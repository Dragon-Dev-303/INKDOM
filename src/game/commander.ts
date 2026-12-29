import type { BotTypeId } from './config/botTypes';
import { newSeed } from './core/rng';
import { getLevel } from './level/maps';
import { buildConfig, defaultChoices, drawFighters, normalizeChoices } from './modes/build';
import { getMode } from './modes/registry';
import { computeResults, createMatch, isMatchOverForUi, orderSquad, stepMatch, type MatchResults } from './sim/match';
import { airStrike, callSupport, SUPPORT, type SupportId } from './sim/support';
import { isAlive } from './sim/combat';
import type { AiLevel, GameEvent, MapId, MatchState, SquadCommand, Team } from './sim/types';

/**
 * Commander battles: a real siege in which computer bosses fight and the player only leads. What the
 * player sees of the enemy is what the own side sees, plus reconnaissance.
 */
const SIGHT = 11;
const REMEMBER = 5 * 60;
const RECON = 10 * 60;
const STRIKE_WARNING = 3 * 60;

export class CommanderBattle {
  readonly state: MatchState;
  readonly squads: readonly number[];
  readonly log: { at: number; text: string }[] = [];
  private readyAt: Partial<Record<SupportId, number>> = {};
  private left: Record<string, number> = Object.fromEntries(SUPPORT.map((s) => [s.id, s.charges]));
  private seen = new Map<number, { x: number; y: number; tick: number }>();
  private reconUntil = 0;
  private strikeAt: { tick: number; player: number } | null = null;

  constructor(map: MapId, readonly side: Extract<Team, 'ATTACKER' | 'DEFENDER'>, ai: AiLevel) {
    const mode = getMode('siege')!;
    const c = normalizeChoices(mode, { ...defaultChoices(mode), map, slotsPerTeam: 2, ai }, 0);
    const config = drawFighters(buildConfig(mode, { ...c, slots: c.slots.map((s) => ({ ...s, controller: 'CPU' as const })) }));
    this.state = createMatch(config, newSeed());
    this.state.prep.left = 0;
    this.squads = config.players.flatMap((p, i) => (p.team === side ? [i] : []));
  }

  get over(): boolean { return isMatchOverForUi(this.state); }
  results(): MatchResults { return computeResults(this.state); }
  note(text: string): void { this.log.unshift({ at: this.state.playTicks, text }); this.log.length = Math.min(this.log.length, 12); }

  step(): void {
    const events: GameEvent[] = [];
    stepMatch(this.state, [], events);
    if (this.strikeAt && this.state.tick >= this.strikeAt.tick) {
      const n = airStrike(this.state, this.strikeAt.player, events);
      this.note(n ? `Air strike hit ${n} ${n === 1 ? 'enemy' : 'enemies'}` : 'Air strike hit nobody');
      this.strikeAt = null;
    }
    for (const e of events) {
      if (e.type === 'DOOR' && e.action === 'BROKEN') this.note(`${getLevel(this.state.config.map).gates?.[e.door]?.name ?? 'A door'} is broken`);
      if (e.type === 'CAPTURE_STATE' && e.state === 'CAPTURING') this.note('The attackers are taking the flag');
      if (e.type === 'KO' && this.state.fighters[e.victim]?.isBoss) this.note(`${this.state.fighters[e.victim].team === this.side ? 'One of our bosses is' : 'An enemy boss is'} down`);
    }
    if (this.state.tick % 6 === 0) this.look();
  }

  private look(): void {
    const { fighters, tick } = this.state;
    const mine = fighters.filter((f) => f.team === this.side && isAlive(f));
    for (const f of fighters) {
      if (f.team === this.side) continue;
      if (!isAlive(f)) { this.seen.delete(f.id); continue; }
      if (tick < this.reconUntil || mine.some((m) => m.floor === f.floor && Math.abs(m.pos.x - f.pos.x) <= SIGHT)) this.seen.set(f.id, { x: f.pos.x, y: f.pos.y, tick });
    }
  }

  /** Enemies on the map; `age` 0 = seen now, 1 = nearly forgotten. */
  sightings(): { id: number; x: number; y: number; age: number; boss: boolean }[] {
    return [...this.seen].flatMap(([id, s]) => {
      const age = (this.state.tick - s.tick) / REMEMBER;
      return age < 1 ? [{ id, x: s.x, y: s.y, age, boss: this.state.fighters[id].isBoss }] : [];
    });
  }

  order(player: number, command: SquadCommand): void {
    if (this.state.phase === 'PLAYING') orderSquad(this.state, player, command, []);
  }

  support(id: SupportId): { left: number; wait: number } {
    return { left: this.left[id], wait: Math.max(0, Math.ceil(((this.readyAt[id] ?? 0) - this.state.tick) / 60)) };
  }

  call(player: number, id: SupportId, bot: BotTypeId): boolean {
    const def = SUPPORT.find((s) => s.id === id)!;
    const { left, wait } = this.support(id);
    if (left <= 0 || wait > 0 || !callSupport(this.state, player, id, [], bot)) return false;
    this.left[id]--;
    this.readyAt[id] = this.state.tick + def.cooldown * 60;
    if (id === 'recon') this.reconUntil = this.state.tick + RECON;
    if (id === 'strike') this.strikeAt = { tick: this.state.tick + STRIKE_WARNING, player };
    this.note(`${def.name}${id === 'strike' ? ' in 3 seconds' : ''}`);
    return true;
  }
}
