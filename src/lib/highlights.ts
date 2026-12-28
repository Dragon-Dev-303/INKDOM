/**
 * Badges the admin puts on menu tabs, game modes and stories ("NEW", "HOT", …). Stored in
 * `game_settings` under the key "highlights" as { items: { "story:monday": "NEW" } }.
 */
export const HIGHLIGHT_LABELS = ['NEW', 'HOT', 'UPDATED', 'EVENT', 'BEST'] as const;
export type HighlightLabel = (typeof HIGHLIGHT_LABELS)[number];
export type Highlights = Record<string, HighlightLabel>;
export type HighlightKind = 'menu' | 'mode' | 'story';
export const highlightKey = (kind: HighlightKind, id: string) => `${kind}:${id}`;

export const isHighlightLabel = (v: unknown): v is HighlightLabel => HIGHLIGHT_LABELS.includes(v as HighlightLabel);

/** Keeps only well-formed entries: what is read back is never trusted blindly. */
export function cleanHighlights(v: unknown): Highlights {
  const items = v && typeof v === 'object' ? (v as { items?: unknown }).items : null;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return {};
  return Object.fromEntries(Object.entries(items).filter((e): e is [string, HighlightLabel] => /^(menu|mode|story):[\w-]{1,40}$/.test(e[0]) && isHighlightLabel(e[1])));
}
