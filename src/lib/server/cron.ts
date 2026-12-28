import { timingSafeEqual } from 'node:crypto';
import { json } from './http';

/** Null when the request carries `Authorization: Bearer <CRON_SECRET>`; otherwise the answer to send. */
export function rejectUnlessCron(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: 'CRON_SECRET is not set' }, 503);
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : json({ error: 'Unauthorized' }, 401);
}
