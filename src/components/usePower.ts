'use client';

import { useEffect, useState } from 'react';
import { cleanPower, type PowerTable } from '@/game/config/power';

let loading: Promise<PowerTable> | null = null;
/** One request per page load, shared by the menus and the match. */
const load = () => (loading ??= fetch('/api/power').then((r) => (r.ok ? r.json() : null)).then(cleanPower, () => ({})));

/** Strength of fighters and bots as set in the admin panel. */
export function usePower(): PowerTable {
  const [table, setTable] = useState<PowerTable>({});
  useEffect(() => {
    let live = true;
    void load().then((p) => { if (live) setTable(p); });
    return () => { live = false; };
  }, []);
  return table;
}
