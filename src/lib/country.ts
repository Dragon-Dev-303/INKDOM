/** Two-letter country codes: what the host reports about a visit, and names for the admin panel. */

/** The host (Vercel) adds the country to every request. Null when it is missing or unknown, as on a home network. */
export function visitCountry(headers: Headers): string | null {
  const c = headers.get('x-vercel-ip-country')?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : null;
}

const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' });
export const countryName = (code: string | null | undefined): string => (code ? names.of(code) ?? code : 'Not known yet');

const VISIT_EVERY = 12 * 3_600_000;
/**
 * Is there something new to save about this visit? The country once, the time twice a day.
 * False before migration 20261231000000_player_country.sql, when the profile has no such columns.
 */
export function visitIsNews(profile: Record<string, unknown> | null | undefined, country: string | null, now: number): boolean {
  if (!profile || !('seen_at' in profile)) return false;
  if (!profile.country && country) return true;
  return !profile.seen_at || now - Date.parse(String(profile.seen_at)) > VISIT_EVERY;
}
