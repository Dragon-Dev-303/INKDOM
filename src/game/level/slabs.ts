import type { LevelDef, SlabDef } from './building';

/**
 * Weak pieces of floor in a siege building. Enough damage breaks one open: whoever stands on it falls
 * to the floor below, furniture included, and players can climb up through the hole. Solid beams stay
 * between them, so a floor can always be crossed (bots jump the holes).
 */
export const SLAB_WIDTH = 2;
const GAP = 2.6;
const PER_FLOOR = 3;

export function withSlabs(level: LevelDef): LevelDef {
  const slabs: SlabDef[] = [];
  const top = level.floors.length - 1;
  for (let k = 1; k < top; k++) {
    const fl = level.floors[k];
    const under = level.floors[k - 1];
    // Never next to stairs, ropes or doors: those ways always stay open.
    const keep: [number, number][] = [];
    for (const s of level.stairs) {
      if (s.footFloor === k || s.topFloor === k) keep.push([s.footFloor === k ? s.foot.x : s.top.x, 1.6]);
      // Under the slab: a hole above a staircase would be no fall at all.
      if (s.topFloor === k) keep.push([(s.foot.x + s.top.x) / 2, 2.6]);
    }
    for (const l of level.ladders) if (l.topFloor === k || l.bottomFloor === k) { keep.push([l.x, 1.3]); keep.push([l.topExit.x, 1.3]); }
    for (const g of level.gates ?? []) if (g.from === k || g.from === k - 1) keep.push([(g.rect.x0 + g.rect.x1) / 2, 1.6]);
    const lo = Math.max(fl.x0, under.x0, level.building.x0) + 0.7;
    const hi = Math.min(fl.x1, under.x1, level.building.x1) - 0.7;
    const found: number[] = [];
    for (let x = lo; x + SLAB_WIDTH <= hi; x += 0.2) {
      const mid = x + SLAB_WIDTH / 2;
      if (found.length && x < found[found.length - 1] + SLAB_WIDTH + GAP) continue;
      if (keep.every(([c, r]) => Math.abs(mid - c) >= SLAB_WIDTH / 2 + r)) found.push(x);
    }
    // At most three, spread over the room.
    const n = Math.min(PER_FLOOR, found.length);
    for (let i = 0; i < n; i++) {
      const x = Math.round(found[n === 1 ? Math.floor(found.length / 2) : Math.round((i * (found.length - 1)) / (n - 1))] * 10) / 10;
      slabs.push({ floor: k, rect: { x0: x, y0: fl.y - 0.3, x1: x + SLAB_WIDTH, y1: fl.y } });
    }
  }
  // Broken beams hang down into the hole: a way up for players.
  const ladders = slabs.map((s, i) => {
    const y1 = level.floors[s.floor].y;
    return { id: `H${i + 1}`, x: (s.rect.x0 + s.rect.x1) / 2, y0: level.floors[s.floor - 1].y, y1, topExit: { x: s.rect.x1 + 0.5, y: y1 }, bottomFloor: s.floor - 1, topFloor: s.floor, inside: true, slab: i };
  });
  return { ...level, slabs, ladders: [...level.ladders, ...ladders] };
}
