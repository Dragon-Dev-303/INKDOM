import { getMe, postMe } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/me: profile, statistics, daily reward, saved boss. POST {action: daily | boss | welcome}. */
export const GET = () => metaGet('me', { signedIn: true }, (db, user) => getMe(db, user!));
export const POST = (req: Request) => metaPost(req, 'me', postMe);
