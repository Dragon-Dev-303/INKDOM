import type { ObjectiveKind, Team } from '../sim/types';

/**
 * The battle shop: tools bought with coins earned in the fight, before it (starting coins) or during
 * it. Coins belong to one match and have nothing to do with the points of the cosmetics shop.
 * The simulation reads this table (sim/tools.ts), so prices are the same for everyone, online too.
 */
export type ToolId = 'medkit' | 'vest' | 'ammo' | 'grenade' | 'flash' | 'drink' | 'gloves' | 'doorBomb' | 'repairKit' | 'backup' | 'breach' | 'shield';

export interface ToolDef {
  id: ToolId;
  name: string;
  icon: string;
  text: string;
  cost: number;
  /** Works the moment it is bought; everything else goes into the bag until the use key is pressed. */
  instant?: boolean;
  /** Most of it in the bag at once; instant tools: most bought per battle. */
  max: number;
  /** Only sold in sieges / to this side. */
  siege?: boolean;
  team?: Team;
}

/** Order = number keys 1…9, 0 in the shop, and the online encoding: only append. */
export const TOOLS: readonly ToolDef[] = [
  { id: 'medkit', name: 'Medkit', icon: '🩹', text: 'Heals 60% of your health.', cost: 40, max: 3 },
  { id: 'vest', name: 'Armour vest', icon: '🦺', text: 'Soaks up the next 50 damage. Put on at once.', cost: 55, max: 3, instant: true },
  { id: 'ammo', name: 'Ammo box', icon: '🔋', text: 'Full gun, and no reloading for 20 seconds.', cost: 30, max: 3 },
  { id: 'grenade', name: 'Grenade', icon: '💣', text: 'Throw it: a big blast that knocks everyone down.', cost: 35, max: 3 },
  { id: 'flash', name: 'Flashbang', icon: '💥', text: 'Throw it: enemies nearby are blinded for 1.5 seconds.', cost: 30, max: 3 },
  { id: 'drink', name: 'Energy drink', icon: '🥤', text: 'Run 35% faster for 15 seconds, stamina refilled.', cost: 25, max: 3 },
  { id: 'gloves', name: 'Power gloves', icon: '🥊', text: '35% more damage for 15 seconds.', cost: 45, max: 3 },
  { id: 'doorBomb', name: 'Door bomb', icon: '🧨', text: 'Blows a third of the strength off the door next to you.', cost: 60, max: 2, siege: true, team: 'ATTACKER' },
  { id: 'repairKit', name: 'Repair kit', icon: '🧰', text: 'Mends your whole floor and half of its door at once.', cost: 50, max: 2, siege: true, team: 'DEFENDER' },
  { id: 'backup', name: 'Backup call', icon: '📻', text: 'One more bot to call in, right now.', cost: 70, max: 2, instant: true },
  { id: 'breach', name: 'Floor bomb', icon: '🕳️', text: 'Blows a weak piece of floor open: attackers the one above, defenders the one next to them.', cost: 45, max: 2, siege: true },
  { id: 'shield', name: 'Shield', icon: '🛡️', text: 'Hold block: stops hits and bullets from the front until it breaks.', cost: 60, max: 3, instant: true },
];
export const TOOL_IDS: readonly ToolId[] = TOOLS.map((t) => t.id);
export const toolIndex = (id: ToolId): number => TOOL_IDS.indexOf(id);

/** Coins and the strength of each tool. */
export const SHOP = {
  startCoins: 100,
  /** One coin every so many ticks. */
  coinEveryTicks: 180,
  botKo: 12, bossKo: 25,
  /** Share of a KO's coins for one scored by a player's bot. */
  squadShare: 0.5,
  /** Every attacker when a door breaks; every defender for repairing one is paid by the KOs they get. */
  doorBroken: 30,
  heal: 0.6, armor: 50, shield: 130, ammoTicks: 1200, hasteTicks: 900, haste: 1.35, gloveTicks: 900, gloves: 1.35,
  doorBomb: 0.34, doorBombReach: 3, breachReach: 2.2, repairDoor: 0.5, flashTicks: 90,
} as const;

/** Most tools one player may take into a battle. */
export const LOADOUT_MAX = 6;

/** Is this tool sold to this side in this kind of match? */
export function toolSold(t: ToolDef, objective: ObjectiveKind, team: Team, bots: number): boolean {
  if (objective === 'TRAINING' || objective === 'STORY') return false;
  if (t.siege && objective !== 'SIEGE') return false;
  if (t.id === 'backup' && bots <= 0) return false;
  return !t.team || t.team === team;
}

export const isTool = (v: unknown): v is ToolId => typeof v === 'string' && (TOOL_IDS as readonly string[]).includes(v);
export const loadoutCost = (tools: readonly ToolId[]): number => tools.reduce((n, id) => n + TOOLS[toolIndex(id)].cost, 0);

/** Tools chosen before a battle: known, within the starting coins and the limit of each. */
export function isLoadout(v: unknown): v is ToolId[] {
  return Array.isArray(v) && v.length <= LOADOUT_MAX && v.every(isTool) && loadoutCost(v) <= SHOP.startCoins
    && TOOLS.every((t) => v.filter((id) => id === t.id).length <= t.max);
}

/** What a CPU boss brings along. */
export function drawLoadout(random: () => number, objective: ObjectiveKind, team: Team): ToolId[] {
  const out: ToolId[] = [];
  const pool = TOOLS.filter((t) => t.id !== 'backup' && toolSold(t, objective, team, 1));
  for (let i = 0; i < 3; i++) {
    const t = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    if (isLoadout([...out, t.id])) out.push(t.id);
  }
  return out;
}
