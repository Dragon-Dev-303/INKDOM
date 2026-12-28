import { evadeTravel } from '../config/evades';
import { surfaceBelow, type LevelDef } from '../level/building';
import { isAlive } from '../sim/combat';
import { bossAwake, storyBoss, storyHero } from '../sim/story';
import { storyOf } from '../story/catalog';
import type { Fighter, InputFrame, MatchState } from '../sim/types';
import { EMPTY_INPUT } from '../sim/types';
import { createBotMemory, engage } from './brain';

/** Enemies of a story: no way-finding, they fight around the hero and look where they step. */
export function storyInput(state: MatchState, f: Fighter, level: LevelDef): InputFrame {
  const st = state.story!;
  const hero = storyHero(state);
  if (!isAlive(f) || f === hero || (f === storyBoss(state) && !bossAwake(state))) return EMPTY_INPUT;
  const mem = (state.bots[f.id] ??= createBotMemory());
  if (f.team === hero.team) return helperInput(state, f, hero, level);
  const dx = hero.pos.x - f.pos.x;
  const towards = dx >= 0 ? 1 : -1;
  const free = f.action === 'NONE' || f.action === 'BLOCK';
  if (free && (state.tick < st.hold || !isAlive(hero) || st.overAt >= 0)) {
    // Listen, or enjoy the victory.
    return f.facing === towards || Math.abs(dx) < 0.3 ? EMPTY_INPUT : { ...EMPTY_INPUT, left: towards < 0, right: towards > 0 };
  }
  const dy = hero.pos.y - f.pos.y;
  let input: InputFrame;
  if (Math.abs(dy) < 0.9 || !free) input = engage(state, f, hero, mem, level);
  else {
    input = { ...EMPTY_INPUT };
    if (Math.abs(dx) > 0.6) { input.right = dx > 0; input.left = dx < 0; }
    // The hero stands higher: hop after them now and then.
    if (dy > 0 && dy < 5 && Math.abs(dx) < 3.5 && f.grounded && (state.tick + f.id * 17) % 45 === 0) input.jumpPressed = true;
    // Lower: down through a thin platform.
    if (dy < 0 && Math.abs(dx) < 1.5 && f.grounded && (state.tick + f.id * 17) % 30 === 0) { input.down = true; input.jumpPressed = true; }
  }
  return careful(state, f, input, dy, level);
}

/** The bot of a commander: at the nearest enemy, otherwise after the hero. */
function helperInput(state: MatchState, f: Fighter, hero: Fighter, level: LevelDef): InputFrame {
  const boss = storyBoss(state);
  const foes = state.fighters.filter((o) => o.team !== f.team && isAlive(o) && (o !== boss || bossAwake(state)) && Math.abs(o.pos.y - f.pos.y) < 0.9 && Math.abs(o.pos.x - f.pos.x) < 12);
  const near = foes.sort((a, b) => Math.abs(a.pos.x - f.pos.x) - Math.abs(b.pos.x - f.pos.x))[0];
  if (near && state.tick >= state.story!.hold) return careful(state, f, engage(state, f, near, state.bots[f.id], level), 0, level);
  const dx = hero.pos.x - f.pos.x;
  const dy = hero.pos.y - f.pos.y;
  const go = Math.abs(dx) > 1.8;
  return careful(state, f, { ...EMPTY_INPUT, right: go && dx > 0, left: go && dx < 0, jumpPressed: dy > 0.4 && f.grounded && state.tick % 40 === 0 }, dy, level);
}

/** Not over the edge, unless the hero is down there and the landing is dry. */
function careful(state: MatchState, f: Fighter, input: InputFrame, dy: number, level: LevelDef): InputFrame {
  if (f.mode !== 'GROUND') return input;
  const story = storyOf(state.config.map)!;
  const nasty = (x: number, y: number) => story.hazards.some((h) => x > h.x0 && x < h.x1 && y < h.y1);
  const safe = (x: number) => { const y = surfaceBelow(level, x, f.pos.y); return !nasty(x, y) && (y > f.pos.y - 0.3 || dy < -0.3); };
  if (input.right && !safe(f.pos.x + 0.7)) input.right = false;
  if (input.left && !safe(f.pos.x - 0.7)) input.left = false;
  const ahead = input.right ? 1 : input.left ? -1 : 0;
  if (input.jumpPressed && !input.down && !safe(f.pos.x + ahead * 3)) input.jumpPressed = false;
  const away = evadeTravel(f, input);
  if (input.dodgePressed && away && !safe(f.pos.x + away * 1.25 + Math.sign(away) * 0.7)) input.dodgePressed = false;
  return input;
}
