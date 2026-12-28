import { getWorld, postWorld } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/world?id=prime: who holds what. POST {action, …}: sieges, building work, wonders, private worlds. */
export const GET = (req: Request) => metaGet('world', { signedIn: false }, (db, user) => getWorld(db, user, new URL(req.url).searchParams.get('id')));
export const POST = (req: Request) => metaPost(req, 'world', (db, user, body) => postWorld(db, user, body));
