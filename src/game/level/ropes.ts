import type { FloorId } from '../sim/types';
import type { LadderDef, LevelDef, NavEdge, NavNode } from './building';

/**
 * The way up without a door: on every floor a rope or ladder leads through a hatch to the floor
 * above. Only bosses and Special Forces bots climb it (sim/siege.ts `canClimb`). The hatch is not a
 * hole in the floor: climbers pass, nobody falls through.
 */
export function withRopes(level: LevelDef, fromStair = 2.6): LevelDef {
  const nodes: NavNode[] = [...level.nav.nodes];
  let edges: NavEdge[] = [...level.nav.edges];
  const ladders: LadderDef[] = [...level.ladders];

  /** Put a waypoint on a floor, splitting the walk edge it stands on. */
  const place = (id: string, name: string, x: number, floor: FloorId) => {
    const at = (nid: string) => nodes.find((n) => n.id === nid)!;
    const e = edges.find((ed) => {
      const [a, b] = [at(ed.a), at(ed.b)];
      return ed.type === 'walk' && a.floor === floor && (a.x - x) * (b.x - x) <= 0;
    });
    nodes.push({ id, name, x, y: level.floors[floor].y, floor });
    if (!e) return;
    edges = [...edges.filter((o) => o !== e), { a: e.a, b: id, type: 'walk' }, { a: id, b: e.b, type: 'walk' }];
  };

  for (const st of level.stairs) {
    const k = st.footFloor;
    // Beside the way out: the climber saves the door, not the walk across the floor.
    const x = st.foot.x > st.top.x ? st.top.x - fromStair : st.top.x + fromStair;
    const [y0, y1] = [st.foot.y, st.top.y];
    ladders.push({ id: `R${k + 1}`, x, y0, y1, topExit: { x, y: y1 }, bottomFloor: k, topFloor: st.topFloor, inside: true, rope: k % 2 === 0 });
    place(`C${k}`, `${level.floors[k].name} rope`, x, k);
    place(`U${k + 1}`, `${level.floors[k + 1].name} hatch`, x, st.topFloor);
    edges.push({ a: `C${k}`, b: `U${k + 1}`, type: 'ladder', ref: ladders.length - 1 });
  }
  return { ...level, ladders, nav: { nodes, edges } };
}

