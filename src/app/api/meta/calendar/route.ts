import { claimEvent, getCalendar } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/calendar: seasons, events, maintenance. POST {event}: collect an event reward. */
export const GET = () => metaGet('calendar', { signedIn: false }, getCalendar);
export const POST = (req: Request) => metaPost(req, 'calendar', claimEvent);
