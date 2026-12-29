import { getFriends, postFriends } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/friends: my invite code and who joined. POST {action: claim | payout}. */
export const GET = () => metaGet('friends', { signedIn: true }, (db, user) => getFriends(db, user!));
export const POST = (req: Request) => metaPost(req, 'friends', postFriends, 10);
