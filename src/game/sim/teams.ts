import type { MatchState, Team } from './types';

/**
 * Team display helpers (INKDOM_Game_Modes_Plan.md §4.1). Pure, shared by the renderer, the
 * presenter and React screens so every place names and marks teams the same way.
 */
export const TEAM_SHAPE: Record<Team, string> = { ATTACKER: '▲', DEFENDER: '■', EMERALD: '●', AMBER: '◆' };
export const TEAM_COLOR_NAME: Record<Team, string> = { ATTACKER: 'RED', DEFENDER: 'BLUE', EMERALD: 'GREEN', AMBER: 'GOLD' };
/** CSS colour variables (globals.css). */
export const TEAM_CSS_VAR: Record<Team, string> = {
  ATTACKER: 'var(--attacker)', DEFENDER: 'var(--defender)', EMERALD: 'var(--emerald)', AMBER: 'var(--amber)',
};

/** "P1", "P2" for humans in slot order (keyboard order), "CPU" otherwise; online names win. */
export function playerLabel(state: Pick<MatchState, 'config'>, player: number, names?: readonly (string | null)[]): string {
  const slot = state.config.players[player];
  if (!slot) return '?';
  if (slot.controller === 'CPU') return 'CPU';
  const n = names?.[player];
  if (n) return n;
  const ordinal = state.config.players.slice(0, player + 1).filter((p) => p.controller === 'HUMAN').length;
  return `P${ordinal}`;
}

/** Team name for banners/HUD: siege roles, the lone boss's label in free-for-all, else a colour. */
export function teamLabel(state: Pick<MatchState, 'config'>, team: Team, names?: readonly (string | null)[]): string {
  if (state.config.rules.objective === 'SIEGE') return team === 'ATTACKER' ? 'ATTACKERS' : 'DEFENDERS';
  const slots = state.config.players.map((p, i) => ({ p, i })).filter((x) => x.p.team === team);
  if (slots.length === 1 && state.config.players.length > 2 && new Set(state.config.players.map((p) => p.team)).size > 2) {
    return playerLabel(state, slots[0].i, names);
  }
  return TEAM_COLOR_NAME[team];
}
