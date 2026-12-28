import { FEATURES } from '@/features/registry';
import { MODES } from '@/game/modes/registry';
import { ORIGINS, STORIES } from '@/game/story/catalog';
import { highlightKey, type HighlightKind } from './highlights';

export interface HighlightTarget { key: string; icon: string; title: string }

/** Everything that can carry a badge, for the admin panel and the check on the server. */
export const HIGHLIGHT_GROUPS: { kind: HighlightKind; title: string; icon: string; hint: string; targets: HighlightTarget[] }[] = [
  { kind: 'menu', title: 'Menu tabs', icon: '🧭', hint: 'Shown in the menu and on the tiles of the hub page.',
    targets: FEATURES.filter((f) => !f.parent && !f.adminOnly).map((f) => ({ key: highlightKey('menu', f.id), icon: f.icon, title: f.title })) },
  { kind: 'mode', title: 'Game modes', icon: '🎮', hint: 'Shown on the cards of the game mode page.',
    targets: MODES.map((m) => ({ key: highlightKey('mode', m.id), icon: m.glyph, title: m.title })) },
  { kind: 'story', title: 'Stories', icon: '📖', hint: 'Shown on the cards of Story Mode.',
    targets: [...STORIES, ...ORIGINS].map((s) => ({ key: highlightKey('story', s.id), icon: s.icon, title: s.title })) },
];
export const HIGHLIGHT_KEYS: ReadonlySet<string> = new Set(HIGHLIGHT_GROUPS.flatMap((g) => g.targets.map((t) => t.key)));
