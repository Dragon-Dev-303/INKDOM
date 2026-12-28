import { getHistory } from '@/lib/server/meta/handlers';
import { metaGet } from '@/lib/server/meta/route';

/** GET /api/meta/history?building=quillport-1: past sieges of a building. */
export const GET = (req: Request) => metaGet('history', { signedIn: false }, async (db, user) => ({ history: await getHistory(db, user, new URL(req.url).searchParams.get('building')) }));
