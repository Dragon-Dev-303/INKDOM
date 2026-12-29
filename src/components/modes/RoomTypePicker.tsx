'use client';

import type { CSSProperties } from 'react';
import { getRoomType, ROOM_TYPES, type RoomTypeId } from '@/game/config/rooms';
import css from './roomTypes.module.css';

const vars = (accent: string) => ({ '--room': accent }) as CSSProperties;

/** Gallery of room types. `value` null = nothing chosen yet. Closed ones (admin panel) cannot be picked. */
export default function RoomTypePicker({ value, onPick, disabled, closed = [] }: {
  value: RoomTypeId | null; onPick: (id: RoomTypeId) => void; disabled?: boolean; closed?: readonly RoomTypeId[];
}) {
  const chosen = value ? getRoomType(value) : null;
  return (
    <div>
      <div className={css.gallery} role="group" aria-label="Room type">
        {ROOM_TYPES.map((r) => {
          const shut = closed.includes(r.id) && r.id !== value;
          return (
            <button key={r.id} type="button" className={css.card} data-room={r.id} style={vars(r.accent)} aria-pressed={r.id === value}
              disabled={disabled || shut} onClick={() => onPick(r.id)}>
              <span className={css.art} aria-hidden="true"><span className={css.icon}>{r.icon}</span></span>
              <span className={css.body}>
                <span className={css.name}>{r.name}</span>
                <span className={css.tag}>{shut ? 'Closed at the moment' : r.tagline}</span>
              </span>
            </button>
          );
        })}
      </div>
      {chosen && (
        <div className={css.rules} style={vars(chosen.accent)} role="status">
          <b>{chosen.icon} {chosen.name}</b>
          <ul>{chosen.rules.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** Small label in the room's colour (room list, lobby, admin). */
export function RoomTypeTag({ id }: { id: string | null | undefined }) {
  const r = getRoomType(id);
  return <span className={css.tagChip} style={vars(r.accent)}>{r.icon} {r.name}</span>;
}

/** Wide themed heading of a lobby. */
export function RoomTypeBanner({ id }: { id: RoomTypeId }) {
  const r = getRoomType(id);
  return (
    <div className={css.banner} data-room={r.id} style={vars(r.accent)}>
      <span className={css.art} aria-hidden="true" />
      <span className={css.bannerText}>
        <span className={css.name}>{r.icon} {r.name}</span>
        <span className={css.bannerRules}>{r.rules.join(' ')}</span>
      </span>
    </div>
  );
}
