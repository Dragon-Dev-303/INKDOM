import { EMOTE_GAP_MS, EMOTE_MS, type EmoteId } from '../config/emotes';

/** Which emotion each player is showing now. Shared by the game picture (over the fighter's head) and the avatars. */
export class EmoteBoard {
  private shown = new Map<number, { id: EmoteId; at: number }>();
  onShow: ((slot: number, id: EmoteId) => void) | null = null;

  /** False when the last one is too fresh. */
  show(slot: number, id: EmoteId, now = performance.now()): boolean {
    const last = this.shown.get(slot);
    if (last && now - last.at < EMOTE_GAP_MS) return false;
    this.shown.set(slot, { id, at: now });
    this.onShow?.(slot, id);
    return true;
  }

  /** The emotion a player shows and how long ago it began (ms). */
  current(slot: number, now = performance.now()): { id: EmoteId; since: number } | null {
    const e = this.shown.get(slot);
    return e && now - e.at < EMOTE_MS ? { id: e.id, since: now - e.at } : null;
  }

  clear(): void { this.shown.clear(); }
}
