import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseBuildingChange } from '@/lib/server/admin/metaActions';
import { json, requireJson } from '@/lib/server/http';
import { call } from '@/lib/server/meta/db';
import { getWorld } from '@/lib/server/meta/handlers';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';

/** GET /api/admin/world — the shared world as players see it. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  try {
    return json(await getWorld(gate.db, null, null));
  } catch (e) {
    return metaError(e, 'admin world');
  }
}

/** POST /api/admin/world {building, owner|null, defence, repair, garrison, shieldHours} — set one building. A running siege there is called off. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const c = parseBuildingChange(await readJson(req, 2_000));
    await call(db, 'admin_building', { p_building: c.building.id, p_world: c.world, p_city: c.building.cityId, p_owner: c.owner, p_defence: c.defence, p_repair: c.repair, p_garrison: c.garrison, p_shield_hours: c.shieldHours });
    await audit(db, admin, 'building', 'world', c.building.id, { name: c.building.name, owner: c.owner, defence: c.defence, repair: c.repair, garrison: c.garrison, shieldHours: c.shieldHours });
    return json({ ok: true });
  } catch (e) {
    return metaError(e, 'admin world action');
  }
}
