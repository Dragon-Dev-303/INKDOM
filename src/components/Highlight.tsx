'use client';

import { useEffect, useState } from 'react';
import { cleanHighlights, highlightKey, type HighlightKind, type Highlights } from '@/lib/highlights';

let loading: Promise<Highlights> | null = null;
/** One request per page load, shared by every badge. */
const load = () => (loading ??= fetch('/api/highlights').then((r) => (r.ok ? r.json() : null)).then(cleanHighlights, () => ({})));

export function useHighlights(): Highlights {
  const [items, setItems] = useState<Highlights>({});
  useEffect(() => {
    let live = true;
    void load().then((h) => { if (live) setItems(h); });
    return () => { live = false; };
  }, []);
  return items;
}

/** The badge the admin chose for a menu tab, mode or story, if any. */
export function HighlightBadge({ items, kind, id }: { items: Highlights; kind: HighlightKind; id: string }) {
  const label = items[highlightKey(kind, id)];
  return label ? <span className={`hl-badge hl-${label.toLowerCase()}`}>{label}</span> : null;
}
