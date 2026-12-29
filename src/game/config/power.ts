import { BOT_TYPE_DEFS, type BotTypeId } from './botTypes';
import { CHARACTERS, type CharacterId } from './characters';

/**
 * Power the admin gives a fighter type or bot type, in percent of its normal strength. Stored in
 * `game_settings` under the key "power" as { items: { "fighter:mage": { hp: 90 } } } and copied
 * into MatchConfig, so everybody in a match uses the same numbers. Left out = 100.
 */
export const POWER_STATS = ['hp', 'damage', 'speed'] as const;
export type PowerStat = (typeof POWER_STATS)[number];
export type Power = Partial<Record<PowerStat, number>>;
export type PowerKey = `fighter:${CharacterId}` | `bot:${BotTypeId}`;
export type PowerTable = Partial<Record<PowerKey, Power>>;

/** Speed has the narrow range: faster than this and nobody can be hit any more. */
export const POWER_RANGE: Readonly<Record<PowerStat, readonly [number, number]>> = { hp: [50, 200], damage: [50, 200], speed: [70, 140] };

export const POWER_KEYS: readonly PowerKey[] = [
  ...CHARACTERS.map((c) => `fighter:${c.id}` as const),
  ...BOT_TYPE_DEFS.map((b) => `bot:${b.id}` as const),
];

export const isPowerValue = (stat: PowerStat, v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= POWER_RANGE[stat][0] && v <= POWER_RANGE[stat][1];

/** Keeps only known types and values in range; what is normal anyway is left out. */
export function cleanPower(v: unknown): PowerTable {
  const items = v && typeof v === 'object' ? (v as { items?: unknown }).items : null;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return {};
  const out: PowerTable = {};
  for (const key of POWER_KEYS) {
    const p = Object.hasOwn(items, key) ? (items as Record<string, unknown>)[key] : null;
    if (!p || typeof p !== 'object') continue;
    const kept = POWER_STATS.flatMap((s) => { const n = (p as Record<string, unknown>)[s]; return isPowerValue(s, n) && n !== 100 ? [[s, n] as const] : []; });
    if (kept.length) out[key] = Object.fromEntries(kept);
  }
  return out;
}

/** Multipliers for one fighter (1 = normal). A bot without a type is a soldier. */
export function powerOf(table: PowerTable | undefined, f: { isBoss: boolean; character: string | null; botType: string | null }): Record<PowerStat, number> {
  const p = table?.[(f.isBoss ? `fighter:${f.character}` : `bot:${f.botType ?? 'basic'}`) as PowerKey];
  return { hp: (p?.hp ?? 100) / 100, damage: (p?.damage ?? 100) / 100, speed: (p?.speed ?? 100) / 100 };
}
