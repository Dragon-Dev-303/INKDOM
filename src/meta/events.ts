export type EventKind = 'rogue-ai' | 'blackout' | 'storm' | 'supply-crisis' | 'lab-incident' | 'rare-boss' | 'portal' | 'festival';
export const EVENT_KINDS: Record<EventKind, { label: string; icon: string }> = {
  'rogue-ai': { label: 'Rogue AI invasion', icon: '🤖' },
  blackout: { label: 'City blackout', icon: '🌑' },
  storm: { label: 'Storm', icon: '⛈' },
  'supply-crisis': { label: 'Supply crisis', icon: '📉' },
  'lab-incident': { label: 'Laboratory incident', icon: '☣' },
  'rare-boss': { label: 'Rare boss', icon: '👹' },
  portal: { label: 'Temporary portal', icon: '🌀' },
  festival: { label: 'Festival', icon: '🎉' },
};
export const EVENT_KIND_IDS = Object.keys(EVENT_KINDS) as EventKind[];
export const eventKind = (k: string) => EVENT_KINDS[k as EventKind] ?? EVENT_KINDS.festival;
