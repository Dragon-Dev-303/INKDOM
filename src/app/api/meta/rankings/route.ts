import { getRankings } from '@/lib/server/meta/handlers';
import { metaGet } from '@/lib/server/meta/route';

/** GET /api/meta/rankings?season=1 (0 = all time). */
export const GET = (req: Request) => metaGet('rankings', { signedIn: false }, (db, user) => getRankings(db, user, new URL(req.url).searchParams.get('season')));
