import { createBotMemory, engage } from '@/game/ai/brain';
import { getLevel } from '@/game/level/maps';
import { isAlive } from '@/game/sim/combat';
import { fightOf, storyBoss, storyHero } from '@/game/sim/story';
import { EMPTY_INPUT, type InputFrame, type MatchState, type Vec2 } from '@/game/sim/types';

/** The way through story 1: where to stand next ('L' = climb the ladder here up to y). */
export const ROAD: readonly (Vec2 & { ladder?: boolean })[] = [
  { x: 48, y: 8 }, { x: 52.4, y: 14.6, ladder: true }, { x: 65.5, y: 14.2 }, { x: 68.6, y: 15.4 }, { x: 72.2, y: 16.6 }, { x: 75.5, y: 17.8 }, { x: 87.5, y: 17.8 },
  { x: 90, y: 1.2 }, { x: 97.5, y: 1.2 }, { x: 101, y: 1.2 }, { x: 111.6, y: 1.2 }, { x: 115, y: 2 }, { x: 119, y: 1.2 }, { x: 131.6, y: 8.6, ladder: true },
  { x: 154, y: 8 }, { x: 157.4, y: 8 }, { x: 180.6, y: 8 }, { x: 184.6, y: 10.7 }, { x: 179.6, y: 13.2 }, { x: 184.6, y: 15.7 }, { x: 189.4, y: 18 }, { x: 199.4, y: 18 },
  { x: 203.5, y: 20.6 }, { x: 208, y: 23 }, { x: 213.5, y: 8 }, { x: 216, y: 8 },
];

/** Plays the hero: fights like a computer player when somebody is there, otherwise follows the road. */
export class StoryPlayer {
  private mem = createBotMemory();
  at = 0;
  private stuck = 0;
  private last = -1;
  constructor(private road = ROAD) {}

  input(state: MatchState): InputFrame {
    const h = storyHero(state);
    if (!isAlive(h)) return EMPTY_INPUT;
    const level = getLevel(state.config.map);
    const fight = fightOf(state);
    if (fight) {
      const foes = state.fighters.filter((f) => f.team !== h.team && isAlive(f) && (f !== storyBoss(state) || fight.boss));
      const near = foes.sort((a, b) => Math.abs(a.pos.x - h.pos.x) - Math.abs(b.pos.x - h.pos.x))[0];
      if (!near) return EMPTY_INPUT;
      if (Math.abs(near.pos.y - h.pos.y) < 1.2 || h.action !== 'NONE') return engage(state, h, near, this.mem, level);
      const d = near.pos.x - h.pos.x;
      return { ...EMPTY_INPUT, right: d > 0.4, left: d < -0.4, down: near.pos.y < h.pos.y, jumpPressed: state.tick % 30 === 0 };
    }
    // Back at a checkpoint: pick up the road there.
    if (h.spawnProtected) this.at = Math.max(0, this.road.findIndex((p) => p.x > h.pos.x - 0.5 && Math.abs(p.y - h.pos.y) < 7));
    // Fell off a platform: start again from the nearest place on this height.
    if (this.at !== this.last) { this.last = this.at; this.stuck = 0; }
    if (++this.stuck > 300 && h.grounded) {
      const near = this.road.map((p, i) => ({ i, d: Math.abs(p.x - h.pos.x) + Math.abs(p.y - h.pos.y) * 9 })).filter((p) => !this.road[p.i].ladder && p.i <= this.at + 1);
      this.at = near.sort((a, b) => a.d - b.d)[0].i;
      this.stuck = 0;
    }
    const t = this.road[this.at];
    if (!t) return EMPTY_INPUT;
    const dx = t.x - h.pos.x;
    const dy = t.y - h.pos.y;
    if (t.ladder) {
      if (dy <= 0.1) { this.at++; return EMPTY_INPUT; }
      return Math.abs(dx) < 0.4 || h.mode === 'LADDER' ? { ...EMPTY_INPUT, up: true } : { ...EMPTY_INPUT, right: dx > 0, left: dx < 0 };
    }
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.15 && h.grounded) { this.at++; return EMPTY_INPUT; }
    const dir = dx > 0 ? 1 : -1;
    const y = h.pos.y;
    // Jump at the edge of what we stand on, at a step, or up to a platform overhead.
    const ground = [...level.solids, ...(level.platforms ?? [])].some((s) => Math.abs(s.y1 - y) < 0.05 && h.pos.x + dir * 0.45 > s.x0 && h.pos.x + dir * 0.45 < s.x1);
    const wall = level.solids.slice(3).some((s) => h.pos.x + dir * 0.6 > s.x0 && h.pos.x + dir * 0.6 < s.x1 && s.y1 > y + 0.1 && s.y0 < y);
    const jump = h.grounded && dy > -6 && (!ground || wall || (dy > 0.3 && Math.abs(dx) < 1.6));
    return { ...EMPTY_INPUT, right: dx > 0.2, left: dx < -0.2, jumpPressed: jump };
  }
}
