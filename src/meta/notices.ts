import type { WelcomeOffer } from './welcome';

/** Banner over every hub page and planned maintenance; both are set in the admin panel. */
export interface Notice { text: string; level: 'info' | 'warn'; /** Hidden after this moment (ISO); null = until it is taken down. */ until: string | null }
export interface MaintenancePlan { startsAt: string; endsAt: string; message: string }
export interface HubNotices { notice: Notice | null; maintenance: MaintenancePlan | null; /** Only while it runs. */ sale: { title: string; endsAt: string; top: number } | null; /** Gift for joining now. */ welcome: WelcomeOffer | null }

const time = (v: unknown): string | null => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);
export function cleanNotice(v: unknown): Notice | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const text = typeof o.text === 'string' ? o.text.trim().slice(0, 280) : '';
  return text ? { text, level: o.level === 'warn' ? 'warn' : 'info', until: time(o.until) } : null;
}
export function cleanMaintenance(v: unknown): MaintenancePlan | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const startsAt = time(o.startsAt);
  const endsAt = time(o.endsAt);
  if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) return null;
  return { startsAt, endsAt, message: typeof o.message === 'string' ? o.message.trim().slice(0, 280) : '' };
}
export const maintenanceRuns = (m: MaintenancePlan | null, now: number): boolean => !!m && Date.parse(m.startsAt) <= now && now < Date.parse(m.endsAt);
