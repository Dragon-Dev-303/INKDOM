/** Teams (GDD §4, §11): roles, permissions, emblems. The database functions enforce the same ranks. */
export const MAX_ROSTER = 10;

export type TeamRole = 'founder' | 'co-leader' | 'officer' | 'member' | 'recruit';
export type TeamPermission = 'deposit' | 'invite' | 'declareSiege' | 'announce' | 'spendTreasury' | 'diplomacy' | 'manageRoles' | 'transferOwnership';

/** Rank a member needs at least. */
export const PERMISSIONS: Record<TeamPermission, { label: string; rank: number }> = {
  deposit: { label: 'Give points to the treasury', rank: 1 },
  invite: { label: 'Invite players', rank: 3 },
  declareSiege: { label: 'Start sieges', rank: 3 },
  announce: { label: 'Write to the whole team', rank: 3 },
  spendTreasury: { label: 'Spend the treasury', rank: 4 },
  diplomacy: { label: 'Alliances, ceasefires and war', rank: 4 },
  manageRoles: { label: 'Change roles, remove members', rank: 4 },
  transferOwnership: { label: 'Hand over or close the team', rank: 5 },
};
export const ROLES: readonly { id: TeamRole; label: string; rank: number }[] = [
  { id: 'founder', label: 'Founder', rank: 5 }, { id: 'co-leader', label: 'Co-leader', rank: 4 }, { id: 'officer', label: 'Officer', rank: 3 },
  { id: 'member', label: 'Member', rank: 2 }, { id: 'recruit', label: 'Recruit', rank: 1 },
];
export const rankOf = (role: string | null | undefined): number => ROLES.find((r) => r.id === role)?.rank ?? 0;
export const can = (role: string | null | undefined, p: TeamPermission): boolean => rankOf(role) >= PERMISSIONS[p].rank;

export const EMBLEMS = ['✒', '◈', '✦', '❦', '✧', '▲', '☾', '♜', '⚓', '☀', '♞', '⚡', '☘', '❄', '♛', '☠'] as const;
export const TEAM_COLORS = ['#e4572e', '#2e86de', '#eab308', '#22c55e', '#a855f7', '#94a3b8', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#f43f5e'] as const;

export interface TeamLook { emblem: string; color: string; secondary: string; motto: string }
export interface TeamForm extends TeamLook { name: string; tag: string }

/** Offensive names are handled by reports and the admin panel; here only the form is checked. */
export function teamProblem(t: TeamForm): string | null {
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '&.-]{1,22}[\p{L}\p{N}.]$/u.test(t.name)) return 'Name: 3 to 24 letters, numbers or spaces';
  if (!/^[A-Z0-9]{2,4}$/.test(t.tag)) return 'Tag: 2 to 4 capital letters or numbers';
  return lookProblem(t);
}
export function lookProblem(t: TeamLook): string | null {
  if (!(EMBLEMS as readonly string[]).includes(t.emblem)) return 'Choose an emblem from the list';
  if (![t.color, t.secondary].every((c) => /^#[0-9a-f]{6}$/.test(c))) return 'Choose two colours';
  if (t.motto.length > 80) return 'Motto: at most 80 characters';
  return null;
}
