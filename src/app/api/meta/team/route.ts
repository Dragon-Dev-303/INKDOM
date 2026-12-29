import { getTeam, postTeam } from '@/lib/server/meta/handlers';
import { metaGet, metaPost } from '@/lib/server/meta/route';

/** GET /api/meta/team: my team or my invitations. POST {action, …}: see postTeam. */
export const GET = () => metaGet('team', { signedIn: true }, (db, user) => getTeam(db, user!));
export const POST = (req: Request) => metaPost(req, 'team', postTeam);
