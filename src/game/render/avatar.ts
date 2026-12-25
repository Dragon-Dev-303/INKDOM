import type { EmoteId } from '../config/emotes';
import { getCharacter, type CharacterId } from '../config/characters';
import type { Fighter, Team } from '../sim/types';
import { drawHeadgear } from './characterLook';
import { drawEmote } from './emoteArt';
import { drawFigure, type Mood } from './figure';
import { PALETTES, teamColor, teamDark, type Palette } from './renderer';
import { poseFor, solveRig, type Vec } from './rig';

const MOOD: Record<EmoteId, Mood> = { laugh: 'happy', cool: 'calm', love: 'happy', thumbs: 'happy', angry: 'angry', cry: 'hurt', scared: 'hurt', sleepy: 'ko' };

const IDLE = {
  weapon: 'FISTS', action: 'NONE', moveId: null, actionTick: 0, actionDuration: 0, mode: 'GROUND', crouching: false, vel: { x: 0, y: 0 }, stride: 0, reaction: 'high',
} satisfies Partial<Fighter>;

export interface AvatarLook { character?: CharacterId | null; team: Team; emote?: EmoteId | null; /** ms since the emote was sent */ since?: number; ko?: boolean }

/** Head and shoulders of a player's fighter in a team-coloured disc, with the emotion on top. `size` in pixels. */
export function drawAvatar(ctx: CanvasRenderingContext2D, size: number, look: AvatarLook, now: number, pal: Palette = PALETTES.standard): void {
  const type = getCharacter(look.character ?? null);
  const color = teamColor(pal, look.team);
  const dark = teamDark(pal, look.team);
  const tick = Math.floor(now / 16.67);
  const c = size / 2;
  const r = size * 0.44;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  const g = ctx.createLinearGradient(0, c - r, 0, c + r);
  g.addColorStop(0, '#f8fafc');
  g.addColorStop(1, type?.color ?? '#94a3b8');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  // Arms down: only head and shoulders show.
  const j = solveRig({ ...poseFor(IDLE as unknown as Fighter, tick), aF: 0.25, eF: 0.1, aB: -0.25, eB: 0.1 }, 1, true, 0);
  const px = size * 1.2;
  const at = (v: Vec) => [c + (v.x - j.head.x) * px, size * 0.52 - (v.y - j.head.y) * px] as const;
  drawFigure(ctx, j, at, px, {
    front: look.ko ? '#6b7280' : color, back: look.ko ? '#4b5563' : dark, band: null, outline: false, weight: 0.11, scale: 1, facing: 1,
    mood: look.ko ? 'ko' : look.emote ? MOOD[look.emote] : 'calm', time: tick,
  }, (hx, hy, hr) => { if (type) drawHeadgear(ctx, hx, hy, hr, 1, type.id, type.color); }, () => {});
  ctx.restore();
  ctx.strokeStyle = look.ko ? '#6b7280' : color;
  ctx.lineWidth = Math.max(2, size * 0.055);
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.stroke();
  if (look.emote) drawEmote(ctx, look.emote, size * 0.76, size * 0.76, size * 0.2, look.since ?? 0);
}
