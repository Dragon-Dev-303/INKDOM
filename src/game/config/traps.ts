/**
 * Trap time: before a siege the defenders set traps for a few seconds while the attackers scout the
 * building with a small drone. Order = online encoding: only append.
 */
export type TrapKind = 'banana' | 'spring' | 'shock' | 'barricade' | 'turret';

export interface TrapDef {
  id: TrapKind;
  name: string;
  icon: string;
  text: string;
  /** Trap points it costs. */
  cost: number;
  /** Damage it takes before it breaks. */
  hp: number;
  /** Size from its middle (half width) and height. */
  half: number;
  height: number;
  /** Stands in the way and can be shot and smashed; the attackers see it. */
  solid?: boolean;
  /** Times it goes off (0 = no limit) and ticks until it is ready again. */
  uses: number;
  cooldown: number;
}

export const TRAPS: readonly TrapDef[] = [
  { id: 'banana', name: 'Banana peel', icon: '🍌', text: 'One attacker slips and lands on their back.', cost: 1, hp: 1, half: 0.3, height: 0.15, uses: 1, cooldown: 0 },
  { id: 'spring', name: 'Spring floor', icon: '🌀', text: 'Throws attackers back where they came from, 3 times.', cost: 1, hp: 20, half: 0.45, height: 0.15, uses: 3, cooldown: 120 },
  { id: 'shock', name: 'Electric door', icon: '⚡', text: 'Shocks whoever comes near the closest door. Recharges.', cost: 2, hp: 40, half: 0.8, height: 0.2, uses: 0, cooldown: 270 },
  { id: 'barricade', name: 'Barricade', icon: '🪵', text: 'Attackers must smash it to get past. You walk through.', cost: 2, hp: 130, half: 0.3, height: 1.7, solid: true, uses: 0, cooldown: 0 },
  { id: 'turret', name: 'Automatic gun', icon: '🔫', text: 'Shoots attackers on its floor until it is smashed or empty.', cost: 3, hp: 70, half: 0.3, height: 1, solid: true, uses: 45, cooldown: 34 },
];

export const PREP = {
  seconds: 20,
  /** Trap points per defending player, for 1, 2, 3, 4 players a side. */
  points: [5, 5, 3, 2],
  /** Defenders hurry while they build. */
  speed: 1.6,
  /** Traps keep this far apart. */
  spacing: 0.9,
  turretRange: 8,
  drone: { speed: 9, cpuSpeed: 4.5, sight: 3.2, radius: 0.35 },
} as const;
