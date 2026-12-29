import { postReport } from '@/lib/server/meta/handlers';
import { metaPost } from '@/lib/server/meta/route';

/** POST /api/meta/report {name, reason, details}: goes to the Reports tab of the admin panel. */
export const POST = (req: Request) => metaPost(req, 'report', postReport, 5);
