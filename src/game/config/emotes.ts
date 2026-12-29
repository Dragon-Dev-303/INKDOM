/** Emotions a player can show over their avatar. Order = online encoding: only append. */
export type EmoteId = 'laugh' | 'cool' | 'love' | 'thumbs' | 'angry' | 'cry' | 'scared' | 'sleepy';

export const EMOTES: readonly { id: EmoteId; name: string }[] = [
  { id: 'laugh', name: 'Laugh' },
  { id: 'cool', name: 'Cool' },
  { id: 'love', name: 'Love' },
  { id: 'thumbs', name: 'Well done' },
  { id: 'angry', name: 'Angry' },
  { id: 'cry', name: 'Cry' },
  { id: 'scared', name: 'Scared' },
  { id: 'sleepy', name: 'Sleepy' },
];
/** How long one stays on screen, and the shortest time between two. */
export const EMOTE_MS = 2600;
export const EMOTE_GAP_MS = 700;
