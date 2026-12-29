'use client';

import { useEffect, useRef, useState } from 'react';
import { loadBindings } from '@/game/controlsStore';
import type { CharacterId } from '@/game/config/characters';
import { EMOTES, type EmoteId } from '@/game/config/emotes';
import type { EmoteBoard } from '@/game/presentation/EmoteBoard';
import { drawAvatar } from '@/game/render/avatar';
import { drawEmote } from '@/game/render/emoteArt';
import type { Team } from '@/game/sim/types';
import css from './avatars.module.css';

/** Canvas that draws every frame (about 30 a second is plenty here). */
function Live({ size, draw, className }: { size: number; draw: (ctx: CanvasRenderingContext2D, px: number, now: number) => void; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fn = useRef(draw);
  useEffect(() => { fn.current = draw; });
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const px = Math.round(size * Math.min(window.devicePixelRatio || 1, 2));
    c.width = c.height = px;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 32) return;
      last = now;
      fn.current(ctx, px, now);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [size]);
  return <canvas ref={ref} className={className} style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Eight moving emoticons to choose from. */
function EmotePicker({ side, onPick }: { side: 'left' | 'right' | 'below'; onPick: (id: EmoteId) => void }) {
  return (
    <div className={`${css.picker} ${css[side]}`} role="menu" aria-label="Choose an emotion">
      {EMOTES.map((e, i) => (
        <button key={e.id} type="button" role="menuitem" className={css.choice} title={e.name} aria-label={e.name} onPointerDown={(ev) => ev.preventDefault()} onMouseDown={(ev) => ev.preventDefault()} onClick={() => onPick(e.id)}>
          <Live size={42} draw={(ctx, px, now) => { ctx.clearRect(0, 0, px, px); drawEmote(ctx, e.id, px / 2, px * 0.54, px * 0.29, now + i * 370, true); }} />
          <span>{i + 1}</span>
        </button>
      ))}
    </div>
  );
}

/** Avatars per side of the screen. */
const MAX_FACES = 5;

export interface AvatarPlayer { slot: number; name: string; team: Team; character?: CharacterId | null; /** Controlled at this screen: click to choose an emotion */ mine: boolean }

/** One player's avatar. */
export function Avatar({ player, board, size = 52, open, side, isDown, onToggle, onPick, hint }: {
  player: AvatarPlayer; board: EmoteBoard; size?: number; open: boolean; side: 'left' | 'right' | 'below'; isDown?: (slot: number) => boolean;
  onToggle: () => void; onPick: (id: EmoteId) => void; hint?: string;
}) {
  const art = (
    <Live size={size} draw={(ctx, px) => {
      const e = board.current(player.slot);
      drawAvatar(ctx, px, { character: player.character, team: player.team, emote: e?.id, since: e?.since, ko: isDown?.(player.slot) }, performance.now());
    }} />
  );
  return (
    <div className={`${css.avatar} ${side === 'right' ? css.flip : ''}`}>
      {player.mine ? (
        // Never takes the keyboard focus: the space bar would press it during the fight.
        <button type="button" className={css.face} aria-haspopup="menu" aria-expanded={open} aria-label={`${player.name}: show an emotion`} title="Show an emotion"
          onMouseDown={(e) => e.preventDefault()} onClick={onToggle}>{art}{hint && <span className={css.key}>{hint}</span>}</button>
      ) : <span className={css.face}>{art}</span>}
      <span className={css.name}>{player.name}</span>
      {open && <EmotePicker side={side} onPick={onPick} />}
    </div>
  );
}

/**
 * Avatars of all players at both edges of the battle: click your own (or press T when you have the
 * keyboard to yourself), then choose an emotion by mouse or with 1 to 8.
 */
export default function AvatarBar({ players, board, isDown, onEmote }: {
  players: AvatarPlayer[]; board: EmoteBoard; isDown: (slot: number) => boolean; onEmote: (slot: number, id: EmoteId) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [keyed, setKeyed] = useState(false);
  const mine = players.filter((p) => p.mine);
  const solo = mine.length === 1 ? mine[0].slot : null;
  const latest = useRef({ open, onEmote });
  useEffect(() => { latest.current = { open, onEmote }; });
  useEffect(() => {
    if (solo === null) return;
    // A player may have put a fight key on T.
    const free = !Object.values(loadBindings('solo')).some((codes) => codes.includes('KeyT'));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the key hint depends on saved settings
    setKeyed(free);
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (free && e.code === 'KeyT') { setOpen((o) => (o === solo ? null : solo)); return; }
      const n = /^Digit([1-8])$/.exec(e.code);
      if (n && latest.current.open === solo) { latest.current.onEmote(solo, EMOTES[Number(n[1]) - 1].id); setOpen(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [solo]);
  const teams = [...new Set(players.map((p) => p.team))];
  // Big teams: only the first few faces fit, your own always among them.
  const faces = (k: 0 | 1) => players.filter((p) => teams.indexOf(p.team) % 2 === k).sort((a, b) => Number(b.mine) - Number(a.mine)).slice(0, MAX_FACES);
  const column = (k: 0 | 1) => (
    <div className={`${css.column} ${k ? css.colRight : ''}`}>
      {faces(k).map((p) => (
        <Avatar key={p.slot} player={p} board={board} isDown={isDown} side={k ? 'right' : 'left'} open={open === p.slot} hint={keyed && p.slot === solo ? 'T' : undefined}
          onToggle={() => setOpen((o) => (o === p.slot ? null : p.slot))} onPick={(id) => { onEmote(p.slot, id); setOpen(null); }} />
      ))}
    </div>
  );
  return <>{column(0)}{column(1)}</>;
}
