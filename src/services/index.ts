import type { BossBuild } from '@/meta/boss';
import type { HubNotices } from '@/meta/notices';
import type { TeamForm, TeamLook, TeamRole } from '@/meta/team';
import type { CalendarData, FriendsData, InboxData, MeData, RankingsData, SiegeRecord, TeamData, WorldData } from '@/meta/types';
import type { BuildingWork } from '@/meta/economy';
import type { WonderType } from '@/meta/world';

/**
 * What the hub screens load and do (routes under /api/meta). Screens only use `services`, so tests
 * and demos can replace any of it with `configureServices`.
 */
export type ServiceErrorCode = 'signed_out' | 'no_database' | 'not_installed' | 'offline' | string;
export class ServiceError extends Error {
  constructor(message: string, readonly code: ServiceErrorCode = '') { super(message); }
}

async function request<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/meta/${path}`, {
      credentials: 'same-origin', cache: 'no-store',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ServiceError('No connection to the server. Check your internet and try again.', 'offline');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new ServiceError(data.error ?? `The server answered with error ${res.status}.`, data.code);
  return data as T;
}

export type DiplomacyStep = 'offer-alliance' | 'offer-ceasefire' | 'accept' | 'decline' | 'war' | 'peace';

const api = {
  me: () => request<MeData>('me'),
  claimDaily: () => request<{ points: number; streak: number; balance: number }>('me', { action: 'daily' }),
  claimWelcome: () => request<{ points: number; balance: number }>('me', { action: 'welcome' }),
  saveBoss: (build: BossBuild) => request<object>('me', { action: 'boss', build }),
  calendar: () => request<CalendarData>('calendar'),
  claimEvent: (event: string) => request<{ points: number; balance: number }>('calendar', { event }),
  rankings: (season: number) => request<RankingsData>(`rankings?season=${season}`),
  inbox: () => request<InboxData>('inbox'),
  unread: () => request<{ unread: number }>('inbox?count=1'),
  readMessage: (id: number | null) => request<object>('inbox', { action: 'read', ...(id ? { id } : {}) }),
  deleteMessage: (id: number) => request<object>('inbox', { action: 'delete', id }),
  sendMessage: (to: { name: string } | { reply: number }, subject: string, body: string) => request<object>('inbox', { action: 'send', ...('reply' in to ? { id: to.reply } : { to: to.name }), subject, body }),
  block: (who: { name: string } | { message: number }, on: boolean) => request<object>('inbox', { action: on ? 'block' : 'unblock', ...('message' in who ? { id: who.message } : { name: who.name }) }),
  report: (name: string, reason: string, details: string) => request<object>('report', { name, reason, details }),
  team: () => request<TeamData>('team'),
  createTeam: (f: TeamForm) => request<{ id: string }>('team', { action: 'create', ...f }),
  editTeam: (l: TeamLook) => request<object>('team', { action: 'edit', ...l }),
  invite: (name: string) => request<object>('team', { action: 'invite', name }),
  cancelInvite: (player: string) => request<object>('team', { action: 'cancel_invite', player }),
  answerInvite: (team: string, accept: boolean) => request<object>('team', { action: accept ? 'accept' : 'decline', team }),
  leaveTeam: () => request<object>('team', { action: 'leave' }),
  disbandTeam: () => request<object>('team', { action: 'disband' }),
  setRole: (player: string, role: TeamRole) => request<object>('team', { action: 'role', player, role }),
  removeMember: (player: string) => request<object>('team', { action: 'remove', player }),
  deposit: (points: number) => request<{ balance: number; treasury: number }>('team', { action: 'deposit', points }),
  announce: (subject: string, body: string) => request<object>('team', { action: 'announce', subject, body }),
  diplomacy: (team: string, step: DiplomacyStep) => request<object>('team', { action: 'diplomacy', team, step }),
  world: (id: string) => request<WorldData>(`world?id=${encodeURIComponent(id)}`),
  history: async (building: string) => (await request<{ history: SiegeRecord[] }>(`history?building=${encodeURIComponent(building)}`)).history,
  siege: (building: string) => request<{ siege: string }>('world', { action: 'siege', building }),
  work: (building: string, action: BuildingWork) => request<{ treasury: number }>('world', { action, building }),
  fundWonder: (city: string, type: WonderType, points: number) => request<{ treasury: number; progress: number; built: boolean }>('world', { action: 'wonder', city, type, points }),
  createWorld: (name: string) => request<{ id: string; code: string }>('world', { action: 'create_world', name }),
  joinWorld: (code: string) => request<{ id: string }>('world', { action: 'join_world', code }),
  leaveWorld: (world: string) => request<object>('world', { action: 'leave_world', world }),
  friends: () => request<FriendsData>('friends'),
  claimRef: (code: string) => request<{ linked: boolean }>('friends', { action: 'claim', code }),
  setPayout: (email: string) => request<object>('friends', { action: 'payout', email }),
  notices: () => request<HubNotices>('notices'),
};
export type Services = typeof api;

export const services: Services = { ...api };
export function configureServices(overrides: Partial<Services>): void { Object.assign(services, overrides); }
export function resetServices(): void { Object.assign(services, api); }
