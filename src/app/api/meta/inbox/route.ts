import { getInbox, getUnread, postInbox } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/inbox (?count=1: only the number of unread messages). POST {action: read | delete | send | block | unblock}. */
export const GET = (req: Request) => metaGet('inbox', { signedIn: true }, (db, user) => (new URL(req.url).searchParams.has('count') ? getUnread : getInbox)(db, user!));
export const POST = (req: Request) => metaPost(req, 'inbox', postInbox);
