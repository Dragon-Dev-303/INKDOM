'use client';

import type { PaymentProvider, StaffRole } from '@/lib/admin/rules';
import type { ServerRules } from '@/game/net/protocol';
import type { Team } from '@/game/sim/types';
import type { MatchDetails } from '@/lib/matchDetails';

/** Browser wrapper for /api/admin/* (same-origin cookies carry the session). */

export type AdminResult<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

async function call<T>(path: string, init?: RequestInit): Promise<AdminResult<T>> {
  try {
    const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, error: String(data.error ?? `HTTP ${res.status}`), status: res.status };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error', status: 0 };
  }
}

export const adminGet = <T>(path: string) => call<T>(path);

export const adminPost = <T = Record<string, unknown>>(path: string, body: Record<string, unknown>) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Builds "/api/admin/x?a=1&b=2", skipping empty values. */
export function adminUrl(path: string, params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '' && !(k === 'page' && v === 0)) q.set(k, String(v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

// ---------------- response shapes ----------------

export interface Numbers {
  players: number; players_7d: number; banned: number; points_outstanding: number;
  payments_paid: number; revenue_cents: number; revenue_cents_30d: number; refunded_cents: number;
  payments_pending: number; payments_stale: number;
  online_matches: number; online_matches_24h: number; playtest_matches: number;
  feedback: number; feedback_7d: number; wallet_inconsistent: number;
}

export interface PlaytestSummary {
  matches: number; avg_minutes: number | null; median_minutes: number | null; attacker_win_pct: number | null;
  capture_end_pct: number | null; stuck_level3_events: number | null; sessions: number;
}

export interface Maintenance { enabled: boolean; message: string; since: number | null }

export interface SeatInfo { userId: string; name: string; side: Team; weapon: string; ready: boolean; connected: boolean; wantsRematch: boolean }

export interface ServerState {
  ok: boolean; now: number; uptimeSeconds: number; maintenance: Maintenance; rules?: ServerRules;
  stats: { rooms: number; playing: number; queued: number; connections: number };
  rooms: { name: string; settings: { map: string; room?: string }; score?: Partial<Record<Team, number>> | null; code: string; phase: 'LOBBY' | 'PLAYING' | 'ENDED'; hostId: string; quick: boolean; mode: string; seatTeams: Team[]; seats: (SeatInfo | null)[]; createdAt: number; lastActive: number; timeLeftSeconds: number | null; tick: number | null }[];
  connections: { userId: string; name: string; guest: boolean; connectedAt: number; room: string | null }[];
  queue: { userId: string; name: string; guest: boolean }[];
  base?: string | null;
}

export interface Overview {
  openReports: number;
  version: string;
  numbers: Numbers | null;
  playtest: PlaytestSummary | null;
  config: { storage: boolean; auth: boolean; wallet: boolean; stripe: boolean; crypto: boolean; gameServerAdmin: boolean };
  server: ServerState | null;
  warnings: string[];
}

export interface PlayerRow {
  user_id: string; username: string | null; display_name: string | null; /** Null for moderators. */ balance: number | null;
  banned_at: string | null; ban_reason: string | null; created_at: string; email: string | null; last_sign_in_at: string | null;
  /** Two letters; null = not known yet. */ country?: string | null; seen_at?: string | null;
}

/** `country` null = players whose country is not known yet. */
export interface CountryRow { country: string | null; players: number; new_30d: number; active_30d: number; buyers: number; revenue_cents: number }

export interface PaymentRow {
  id: string; user_id: string; username?: string | null; provider: PaymentProvider; provider_ref: string | null;
  provider_payment_intent: string | null; pack_id: string; points: number; bonus_points?: number; amount_cents: number; currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded'; provider_status: string | null; created_at: string; paid_at: string | null; updated_at?: string | null;
}

export interface PaymentSummary {
  counts: Record<PaymentRow['status'], number>; /** Payments that need a look. */ check: number;
  money: { revenue_cents: number; revenue_cents_30d: number; refunded_cents: number } | null;
  methods: { provider: PaymentProvider; on: boolean; test: boolean }[];
}

export interface LedgerRow { id: number; delta: number; reason: string; item_id: string | null; payment_id: string | null; balance_after: number; note?: string | null; created_at: string }

export interface OnlineMatchRow {
  id: string; room_code: string | null; attacker_user: string | null; defender_user: string | null; attacker_name: string | null; defender_name: string | null;
  /** null = draw (game-modes migration). */
  winner: Team | null; reason: 'CAPTURE' | 'TIMEOUT' | 'SCORE'; duration_seconds: number; attacker_kos: number; defender_kos: number;
  disconnects: number; build_version: string; created_at: string;
  /** Present after migration 20261209000000_game_modes.sql. */
  mode?: string;
  details?: MatchDetails;
}

export type { MatchDetails } from '@/lib/matchDetails';

export interface StatsResponse {
  range: number;
  days: { day: string; matches: number; players: number; revenue_cents: number }[];
  modes: { id: string; matches: number }[];
  rooms: { id: string; matches: number }[];
  avg_seconds: number | null;
}

export interface PlaytestMatchRow {
  id: string; created_at: string; session_id: string; build_version: string; p1_team: string; p2_controller: 'HUMAN' | 'CPU';
  winner: 'ATTACKER' | 'DEFENDER'; end_reason: 'CAPTURE' | 'TIMEOUT'; duration_seconds: number; attacker_kos: number; defender_kos: number;
  peak_capture: number; stuck_events: number;
}

export interface FeedbackRow {
  id: string; created_at: string; session_id: string; build_version: string; preferred_side: string | null; fun_rating: number | null;
  objective_answer: string; controls_rating: number | null; awkward_actions: string; used_commands: string; bots_rating: number | null;
  unfair: string; confusing: string; bugs: string; play_online: string | null; other: string;
}

export interface AuditRow { id: number; created_at: string; admin_email: string | null; action: string; target_type: string; target_id: string | null; details: Record<string, unknown> }

export interface PlayerDetail {
  player: PlayerRow & { email_confirmed: boolean; providers: string[]; auth_banned_until: string | null; loadout?: Record<string, string | null> };
  owned: { item_id: string; price_paid: number; acquired_at: string }[];
  payments: PaymentRow[];
  ledger: LedgerRow[];
  matches: OnlineMatchRow[];
  audit: AuditRow[];
  stripeApi: boolean;
  role: StaffRole;
}

export interface Paged { page: number; total: number }
