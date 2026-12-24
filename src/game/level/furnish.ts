import type { AABB } from '../sim/types';
import type { DecorDef, DecorKind } from './building';

/** Room a piece needs: width in metres, whether it is too tall to stand in front of a window, and whether one per floor is enough. */
const SIZE: Partial<Record<DecorKind, { w: number; tall?: boolean; once?: boolean }>> = {
  sofa: { w: 2.4 }, armchair: { w: 1.2 }, coffeeTable: { w: 1.4 }, tv: { w: 2, tall: true }, bookcase: { w: 1.4, tall: true },
  dining: { w: 3.2 }, chair: { w: 0.65 }, kitchen: { w: 3, once: true }, fridge: { w: 1, tall: true, once: true }, bed: { w: 2.6 }, nightstand: { w: 0.65 },
  wardrobe: { w: 1.6, tall: true }, dresser: { w: 1.4, tall: true }, bath: { w: 2 }, toilet: { w: 0.85 }, washbasin: { w: 0.9 },
  plant: { w: 0.9 }, lamp: { w: 0.7 }, piano: { w: 2.3, once: true }, fireplace: { w: 2, tall: true }, desk: { w: 2.4 },
  waterCooler: { w: 0.6 }, vending: { w: 1.1, tall: true }, server: { w: 1, tall: true }, crate: { w: 1.2 }, boxes: { w: 1.7 },
  barrel: { w: 0.85 }, shelf: { w: 2.1, tall: true }, workbench: { w: 2.3 }, pillar: { w: 1, tall: true }, armor: { w: 1.1, tall: true },
  feast: { w: 4 }, throne: { w: 1.5, tall: true, once: true }, chest: { w: 1.2 },
};

/** One floor as a room: pieces along the floor (left to right), things on the wall, and one piece behind the stairs. */
export interface RoomSpec { floor: DecorKind[]; wall: DecorKind[]; corner: DecorKind }

const GAP = 0.3;
const WALL_STEP = 2.8;

/**
 * Furnishes the stretch [a, b] of a floor. Tall pieces never cover a window: the next piece that fits
 * goes there instead. Wall pieces only use wall that is still free.
 */
export function furnish(room: RoomSpec, y: number, a: number, b: number, windows: readonly AABB[], corner?: number): DecorDef[] {
  const out: DecorDef[] = [];
  const taken = windows.map((r) => [r.x0 - 0.2, r.x1 + 0.2]);
  const covered = taken.slice();
  const refill = () => room.floor.filter((kind) => !(SIZE[kind]!.once && out.some((d) => d.kind === kind)));
  let queue = refill();
  let x = a;
  while (x < b) {
    const i = queue.findIndex((kind) => {
      const s = SIZE[kind]!;
      return x + s.w <= b && !(s.tall && taken.some(([p, q]) => x < q && x + s.w > p));
    });
    if (i < 0) {
      // Nothing left fits here: start the list again, or move along.
      const fresh = refill();
      if (queue.length < fresh.length) queue = fresh;
      else x += 0.25;
      continue;
    }
    const [kind] = queue.splice(i, 1);
    const { w, tall } = SIZE[kind]!;
    out.push({ kind, x: x + w / 2, y });
    if (!queue.length) queue = refill();
    if (tall) covered.push([x, x + w]);
    x += w + GAP;
  }
  if (corner !== undefined) out.push({ kind: room.corner, x: corner, y });

  let n = 0;
  let from = a;
  for (const [p, q] of [...covered.sort((s, t) => s[0] - t[0]), [b, b]]) {
    const span = Math.min(p, b) - from;
    const count = span >= 1.5 ? Math.max(1, Math.floor(span / WALL_STEP)) : 0;
    for (let i = 0; i < count; i++) out.push({ kind: room.wall[n++ % room.wall.length], x: from + (span * (i + 0.5)) / count, y });
    from = Math.max(from, q);
  }
  return out;
}

export const isTall = (kind: DecorKind): boolean => !!SIZE[kind]?.tall;
export const decorWidth = (kind: DecorKind): number => SIZE[kind]?.w ?? 0;
