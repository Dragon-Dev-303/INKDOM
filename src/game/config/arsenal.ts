/**
 * The arsenal: nine classes of eleven weapons. Every weapon fights like one of the twelve base
 * weapons (`base`: its attacks and animations) with its own numbers, price and shape.
 * Pure data; config/weapons.ts turns it into the weapon table.
 *
 * The numbers count in full in round matches, where weapons cost money. Everywhere else weapons
 * are free, so there a weapon only trades speed, reach and spread against damage (sim/arms.ts).
 */
export type BaseWeapon =
  | 'FISTS' | 'SHORT_SWORD' | 'IRON_BAR' | 'BASEBALL_BAT' | 'HAMMER' | 'SPEAR' | 'FRYING_PAN'
  | 'PISTOL' | 'SMG' | 'SHOTGUN' | 'SNIPER' | 'ROCKET';
export type GunBase = 'PISTOL' | 'SMG' | 'SHOTGUN' | 'SNIPER' | 'ROCKET';
export type WeaponClass = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'heavy' | 'knife' | 'blade' | 'blunt';

export const CLASSES: readonly { id: WeaponClass; name: string; icon: string; kind: 'gun' | 'melee' }[] = [
  { id: 'pistol', name: 'Pistols', icon: '🔫', kind: 'gun' },
  { id: 'smg', name: 'SMGs', icon: '💨', kind: 'gun' },
  { id: 'shotgun', name: 'Shotguns', icon: '💥', kind: 'gun' },
  { id: 'rifle', name: 'Rifles', icon: '🪖', kind: 'gun' },
  { id: 'sniper', name: 'Sniper rifles', icon: '🎯', kind: 'gun' },
  { id: 'heavy', name: 'Heavy weapons', icon: '🚀', kind: 'gun' },
  { id: 'knife', name: 'Knives', icon: '🔪', kind: 'melee' },
  { id: 'blade', name: 'Swords & spears', icon: '🗡', kind: 'melee' },
  { id: 'blunt', name: 'Clubs & tools', icon: '🔨', kind: 'melee' },
];

/** Shape of a gun, drawn by render/weaponArt.ts. Lengths are shares of the weapon's length. */
export interface GunLook {
  body: string;
  trim: string;
  stock?: 'solid' | 'wire' | 'short';
  mag?: 'grip' | 'box' | 'curve' | 'drum' | 'belt' | 'side' | 'top';
  scope?: boolean;
  /** Something on the barrel. */
  muzzle?: 'silencer' | 'twin' | 'wide' | 'brake' | 'flare' | 'cluster';
  cylinder?: boolean;
  bipod?: boolean;
  /** The bow of a crossbow. */
  bow?: boolean;
  glow?: string;
}
export type MeleeShape =
  | 'straight' | 'curved' | 'wide' | 'saw' | 'hook' | 'needle' | 'double' | 'leaf'
  | 'axe' | 'club' | 'spikes' | 'ball' | 'wrench' | 'fork' | 'guitar' | 'fish' | 'shovel' | 'crowbar';
export interface MeleeLook { shape: MeleeShape; metal: string; grip: string; accent?: string }

export interface GunSpec {
  /** Damage of one bullet in round matches. */
  damage: number;
  /** Ticks between two shots with the trigger held (mouse). */
  rate: number;
  mag: number;
  reloadTicks: number;
  /** Flight distance and spread, relative to the base weapon. */
  range: number;
  spread: number;
  pellets?: number;
}
export interface MeleeSpec {
  /** Damage and reach relative to the base weapon; `tempo` above 1 = slower to recover. */
  damage: number;
  reach: number;
  tempo: number;
}

export interface ArsenalRow<I extends string = string> {
  id: I;
  name: string;
  icon: string;
  cls: WeaponClass;
  base: BaseWeapon;
  length: number;
  price: number;
  blurb: string;
  gun?: GunSpec;
  melee?: MeleeSpec;
  look?: GunLook | MeleeLook;
}

type G = [damage: number, rate: number, mag: number, reloadTicks: number, range: number, spread: number, pellets?: number];
const gun = (cls: WeaponClass, base: GunBase) => <I extends string>(id: I, name: string, icon: string, price: number, length: number, g: G, look: GunLook | null, blurb: string): ArsenalRow<I> => ({
  id, name, icon, cls, base, price, length, blurb,
  gun: { damage: g[0], rate: g[1], mag: g[2], reloadTicks: g[3], range: g[4], spread: g[5], ...(g[6] ? { pellets: g[6] } : {}) }, ...(look ? { look } : {}),
});
const melee = (cls: WeaponClass) => <I extends string>(id: I, name: string, icon: string, base: BaseWeapon, price: number, length: number, m: [damage: number, reach: number, tempo: number], look: MeleeLook | null, blurb: string): ArsenalRow<I> => ({
  id, name, icon, cls, base, price, length, blurb, melee: { damage: m[0], reach: m[1], tempo: m[2] }, ...(look ? { look } : {}),
});

const pistol = gun('pistol', 'PISTOL');
const smg = gun('smg', 'SMG');
const shotgun = gun('shotgun', 'SHOTGUN');
const rifle = gun('rifle', 'SMG');
const sniper = gun('sniper', 'SNIPER');
const machine = gun('heavy', 'SMG');
const launcher = gun('heavy', 'ROCKET');
const knife = melee('knife');
const blade = melee('blade');
const blunt = melee('blunt');

const K = '#1f2937';

/** The order is part of the online protocol. */
export const ARSENAL = [
  // ---------------- Pistols ----------------
  pistol('PISTOL', 'Pistol', '🔫', 0, 0.42, [14, 15, 8, 80, 1, 1], null, 'Accurate single shots.'),
  pistol('POCKET_PISTOL', 'Pocket pistol', '🤏', 200, 0.3, [11, 10, 6, 55, 0.75, 1.6], { body: '#9ca3af', trim: K, mag: 'grip' }, 'Tiny, quick, loud enough.'),
  pistol('SILENT_PISTOL', 'Silenced pistol', '🤫', 300, 0.62, [15, 15, 12, 80, 1, 0.6], { body: K, trim: '#374151', mag: 'grip', muzzle: 'silencer' }, 'Long, quiet and very straight.'),
  pistol('SERVICE_PISTOL', 'Service pistol', '👮', 250, 0.44, [13, 12, 15, 85, 1, 1.1], { body: '#374151', trim: '#111827', mag: 'grip' }, 'Fifteen rounds of good manners.'),
  pistol('REVOLVER', 'Revolver', '🤠', 600, 0.5, [30, 26, 6, 120, 1.1, 0.8], { body: '#9ca3af', trim: '#8a5a2f', cylinder: true }, 'Six shots. Count them.'),
  pistol('LONG_REVOLVER', 'Long revolver', '🌵', 750, 0.72, [36, 32, 6, 130, 1.4, 0.4], { body: '#cbd5e1', trim: '#6b3f1d', cylinder: true, scope: true }, 'A small rifle that thinks it is a pistol.'),
  pistol('HAND_CANNON', 'Hand cannon', '🦅', 700, 0.52, [34, 24, 7, 100, 1.1, 1.2], { body: '#d1d5db', trim: '#4b5563', mag: 'grip', muzzle: 'brake' }, 'One hit is an argument. Two is the end of it.'),
  pistol('MACHINE_PISTOL', 'Machine pistol', '🐝', 500, 0.46, [9, 5, 20, 95, 0.8, 3], { body: '#4b5563', trim: K, mag: 'box' }, 'A pistol that cannot stop.'),
  pistol('FLINTLOCK', 'Flintlock', '🏴‍☠️', 350, 0.6, [48, 60, 1, 90, 0.9, 1.5], { body: '#8a5a2f', trim: '#c9a227', muzzle: 'flare' }, 'One ball, one chance, lots of smoke.'),
  pistol('GOLDEN_GUN', 'Golden gun', '🏆', 1500, 0.46, [70, 48, 3, 130, 1.2, 0.2], { body: '#facc15', trim: '#a16207', mag: 'grip', glow: '#facc15' }, 'Everybody knows what it does.'),
  pistol('RAY_GUN', 'Ray gun', '👽', 900, 0.48, [17, 9, 16, 90, 1.2, 0.3], { body: '#22d3ee', trim: '#a21caf', muzzle: 'flare', glow: '#67e8f9' }, 'Pew. Also pew pew.'),
  // ---------------- SMGs ----------------
  smg('SMG', 'SMG', '💨', 1000, 0.62, [9, 5, 24, 100, 1, 1], null, 'Bursts of four. Sprays a little.'),
  smg('MICRO_SMG', 'Micro SMG', '🧃', 850, 0.46, [8, 4, 24, 85, 0.8, 1.7], { body: '#374151', trim: '#111827', mag: 'grip', stock: 'wire' }, 'All the bullets, now.'),
  smg('SILENT_SMG', 'Silenced SMG', '🐈‍⬛', 1400, 0.8, [10, 5, 32, 100, 1.1, 0.7], { body: K, trim: '#4b5563', mag: 'curve', stock: 'wire', muzzle: 'silencer' }, 'Purrs instead of barking.'),
  smg('TOMMY_GUN', 'Gangster gun', '🎩', 1500, 0.82, [11, 6, 48, 140, 1, 1.4], { body: '#4b5563', trim: '#8a5a2f', mag: 'drum', stock: 'solid' }, 'Bring a hat and a violin case.'),
  smg('DRUM_SMG', 'Trench SMG', '🥁', 1300, 0.78, [9, 4, 60, 150, 0.9, 1.9], { body: '#57534e', trim: '#7c4a21', mag: 'drum', stock: 'solid' }, 'Sixty rounds without a break.'),
  smg('TOP_SMG', 'Bullpup SMG', '🧀', 2000, 0.6, [9, 4, 50, 130, 1, 1.1], { body: '#4d6b3c', trim: '#111827', mag: 'top', stock: 'short' }, 'Fifty rounds on the roof.'),
  smg('BURST_SMG', 'Compact SMG', '📎', 1250, 0.66, [11, 6, 30, 95, 1.1, 0.8], { body: '#1e3a5f', trim: '#111827', mag: 'box', stock: 'wire' }, 'Small, tidy and to the point.'),
  smg('SCRAP_SMG', 'Scrap SMG', '🔧', 700, 0.64, [8, 5, 28, 110, 0.8, 2.2], { body: '#a16207', trim: '#57534e', mag: 'side' }, 'Mostly pipe. Works mostly.'),
  smg('TACTICAL_SMG', 'Tactical SMG', '🦾', 1700, 0.72, [12, 6, 30, 95, 1.15, 0.6], { body: '#6b7280', trim: '#0f172a', mag: 'curve', stock: 'short', scope: true }, 'Has a sight. You could even use it.'),
  smg('PDW', 'Pocket rifle', '📦', 1900, 0.68, [13, 6, 40, 115, 1.2, 0.8], { body: '#a8a29e', trim: '#44403c', mag: 'box', stock: 'wire', muzzle: 'brake' }, 'A rifle that shrank in the wash.'),
  smg('LASER_SMG', 'Laser SMG', '🔆', 2200, 0.7, [11, 4, 36, 110, 1.2, 0.3], { body: '#7c3aed', trim: '#1e1b4b', mag: 'box', stock: 'short', glow: '#c4b5fd' }, 'Straight lines only.'),
  // ---------------- Shotguns ----------------
  shotgun('SHOTGUN', 'Shotgun', '💥', 1100, 0.95, [11, 46, 4, 120, 1, 1], null, 'Knocks people over up close.'),
  shotgun('SAWED_OFF', 'Sawed-off', '🪚', 700, 0.62, [14, 30, 2, 95, 0.65, 1.8, 7], { body: '#6b7280', trim: '#7c4a21', muzzle: 'twin' }, 'Shorter gun, wider problem.'),
  shotgun('DOUBLE_BARREL', 'Double barrel', '🦆', 1000, 1.05, [16, 24, 2, 120, 1, 1.1], { body: '#9ca3af', trim: '#8a5a2f', stock: 'solid', muzzle: 'twin' }, 'Two shots, then a long think.'),
  shotgun('PUMP_SHOTGUN', 'Pump shotgun', '⛽', 1300, 1, [12, 40, 7, 140, 1.1, 0.9], { body: '#374151', trim: '#111827', stock: 'solid' }, 'The sound alone clears a room.'),
  shotgun('AUTO_SHOTGUN', 'Auto shotgun', '🚿', 2000, 0.98, [8, 22, 7, 150, 0.95, 1.4], { body: '#4b5563', trim: '#111827', stock: 'solid', mag: 'box' }, 'No pumping, just thumping.'),
  shotgun('DRUM_SHOTGUN', 'Drum shotgun', '🛢', 2400, 0.92, [8, 20, 12, 190, 0.85, 1.7], { body: '#57534e', trim: K, stock: 'short', mag: 'drum' }, 'Twelve doors opened per minute.'),
  shotgun('SLUG_GUN', 'Slug gun', '🐌', 1600, 1.08, [52, 44, 5, 130, 2, 0.2, 1], { body: '#6b7280', trim: '#4d6b3c', stock: 'solid', scope: true }, 'One big bullet instead of six small ones.'),
  shotgun('COMBAT_SHOTGUN', 'Combat shotgun', '🎖', 1800, 1, [12, 32, 6, 130, 1.2, 0.8], { body: '#3f5a3a', trim: '#111827', stock: 'wire', muzzle: 'brake' }, 'For people who read the manual.'),
  shotgun('BLUNDERBUSS', 'Blunderbuss', '📯', 900, 0.9, [11, 70, 1, 110, 0.8, 2.2, 10], { body: '#c9a227', trim: '#7c4a21', stock: 'solid', muzzle: 'flare' }, 'Loaded with nails, spoons and hope.'),
  shotgun('LEVER_SHOTGUN', 'Lever shotgun', '🐎', 1200, 0.96, [13, 34, 5, 125, 1, 1], { body: '#a16207', trim: '#7c4a21', stock: 'solid' }, 'Spin it once for luck.'),
  shotgun('FREEZE_SHOTGUN', 'Frost blaster', '🧊', 1700, 0.94, [13, 42, 5, 125, 1, 0.8, 6], { body: '#7dd3fc', trim: '#0c4a6e', stock: 'short', muzzle: 'wide', glow: '#bae6fd' }, 'Six cold splinters at once.'),
  // ---------------- Rifles ----------------
  rifle('ASSAULT_RIFLE', 'Assault rifle', '🪖', 2700, 0.98, [18, 7, 30, 130, 1.6, 0.9], { body: '#4b5563', trim: '#8a5a2f', stock: 'solid', mag: 'curve' }, 'Kicks hard, forgives nothing.'),
  rifle('CARBINE', 'Carbine', '🦅', 2900, 0.96, [16, 6, 30, 120, 1.7, 0.6], { body: K, trim: '#111827', stock: 'short', mag: 'box', scope: true }, 'Quick, calm and expensive.'),
  rifle('SILENT_CARBINE', 'Silenced carbine', '🌙', 3000, 1.16, [16, 6, 25, 120, 1.7, 0.45], { body: '#334155', trim: '#0f172a', stock: 'short', mag: 'box', muzzle: 'silencer' }, 'They will wonder where it came from.'),
  rifle('BULLPUP_RIFLE', 'Bullpup rifle', '🐂', 3100, 0.86, [17, 7, 30, 135, 1.8, 0.4], { body: '#4d6b3c', trim: '#111827', stock: 'short', mag: 'curve', scope: true }, 'Everything behind the trigger.'),
  rifle('BUDGET_RIFLE', 'Budget rifle', '🪙', 1800, 0.94, [15, 7, 25, 125, 1.4, 1.2], { body: '#78716c', trim: '#57534e', stock: 'solid', mag: 'curve' }, 'Cheap and cheerful.'),
  rifle('BURST_RIFLE', 'Patrol rifle', '🚓', 2100, 0.98, [16, 8, 28, 120, 1.6, 0.7], { body: '#1e3a5f', trim: '#0f172a', stock: 'solid', mag: 'box' }, 'Steady work, every day.'),
  rifle('BATTLE_RIFLE', 'Battle rifle', '⚔', 3200, 1.1, [26, 12, 20, 140, 2, 0.35], { body: '#6b7280', trim: '#7c4a21', stock: 'solid', mag: 'box', muzzle: 'brake' }, 'Slower. You feel every one.'),
  rifle('LEVER_RIFLE', 'Cowboy rifle', '🐴', 1500, 1.08, [32, 26, 10, 130, 2, 0.3], { body: '#c9a227', trim: '#7c4a21', stock: 'solid' }, 'Works best at noon.'),
  rifle('DESERT_RIFLE', 'Desert rifle', '🐪', 2800, 1, [17, 7, 32, 125, 1.7, 0.7], { body: '#c8ad7f', trim: '#7c6a46', stock: 'short', mag: 'box', scope: true }, 'Sand in every part of it.'),
  rifle('JUNGLE_RIFLE', 'Jungle rifle', '🌴', 2500, 1, [19, 8, 24, 130, 1.5, 0.9], { body: '#3f5a3a', trim: '#1a2e16', stock: 'wire', mag: 'curve', muzzle: 'brake' }, 'Loud enough to wake parrots.'),
  rifle('PLASMA_RIFLE', 'Plasma rifle', '🔮', 3500, 1, [18, 6, 28, 125, 1.8, 0.2], { body: '#0ea5e9', trim: '#1e1b4b', stock: 'solid', mag: 'box', muzzle: 'wide', glow: '#38bdf8' }, 'From the future, no refunds.'),
  // ---------------- Sniper rifles ----------------
  sniper('SNIPER', 'Sniper rifle', '🎯', 3500, 1.25, [80, 70, 3, 140, 1, 1], null, 'One slow, heavy shot across the room.'),
  sniper('SCOUT_RIFLE', 'Scout rifle', '🪶', 1700, 1.15, [52, 48, 8, 120, 1, 0.5], { body: '#4b5563', trim: '#3f5a3a', stock: 'solid', scope: true }, 'Light on its feet.'),
  sniper('HEAVY_SNIPER', 'Heavy sniper', '🐘', 4750, 1.4, [130, 90, 5, 170, 1.2, 0.2], { body: '#3f5a3a', trim: '#1a2e16', stock: 'solid', scope: true, muzzle: 'brake', bipod: true }, 'One hit, one ticket home.'),
  sniper('AUTO_SNIPER', 'Auto sniper', '🥨', 4500, 1.28, [45, 22, 12, 160, 1, 1], { body: '#57534e', trim: '#292524', stock: 'solid', scope: true, mag: 'box' }, 'Considered rude everywhere.'),
  sniper('SILENT_SNIPER', 'Silenced sniper', '🦉', 3800, 1.45, [75, 66, 6, 140, 1, 0.3], { body: '#1e293b', trim: '#0f172a', stock: 'solid', scope: true, muzzle: 'silencer' }, 'Nobody heard anything.'),
  sniper('HUNTING_RIFLE', 'Hunting rifle', '🦌', 1400, 1.2, [58, 62, 5, 140, 0.9, 1], { body: '#6b7280', trim: '#8a5a2f', stock: 'solid', scope: true }, 'Smells of pine.'),
  sniper('MUSKET', 'Musket', '🎺', 600, 1.4, [75, 100, 1, 140, 0.8, 4], { body: '#a16207', trim: '#7c4a21', stock: 'solid' }, 'Very old. Very sure of itself.'),
  sniper('MARKSMAN_RIFLE', 'Marksman rifle', '🏹', 3000, 1.2, [42, 28, 10, 130, 1, 0.5], { body: '#a8a29e', trim: '#44403c', stock: 'solid', scope: true, mag: 'box' }, 'Two calm shots win arguments.'),
  sniper('ANTI_TANK_RIFLE', 'Anti-tank rifle', '🛡', 5000, 1.55, [150, 120, 2, 190, 1.2, 0.4], { body: '#4d6b3c', trim: '#292524', stock: 'solid', muzzle: 'brake', bipod: true, scope: true }, 'You are not a tank. It does not care.'),
  sniper('CROSSBOW', 'Crossbow', '🏰', 1000, 0.95, [70, 75, 1, 85, 0.8, 0.5], { bow: true, body: '#7c4a21', trim: '#44403c', stock: 'solid', muzzle: 'wide' }, 'Medieval post service.'),
  sniper('RAIL_GUN', 'Rail gun', '🧲', 4900, 1.35, [110, 80, 4, 160, 1.3, 0], { body: '#e2e8f0', trim: '#0369a1', stock: 'short', scope: true, muzzle: 'twin', glow: '#38bdf8' }, 'Draws a line through the map.'),
  // ---------------- Heavy weapons ----------------
  launcher('ROCKET', 'Rocket launcher', '🚀', 4500, 1.1, [80, 90, 1, 170, 1, 1], null, 'Everyone near the blast flies. You too.'),
  machine('MACHINE_GUN', 'Machine gun', '🎼', 4200, 1.15, [15, 5, 80, 220, 1.5, 1.6], { body: '#3f5a3a', trim: '#111827', stock: 'solid', mag: 'belt', bipod: true }, 'Eighty rounds of bass drum.'),
  machine('LIGHT_MACHINE_GUN', 'Light machine gun', '🎵', 3600, 1.08, [14, 5, 60, 190, 1.5, 1.3], { body: '#57534e', trim: '#7c4a21', stock: 'solid', mag: 'drum', bipod: true }, 'Light is relative.'),
  machine('MINIGUN', 'Minigun', '🌪', 5200, 1.1, [10, 2, 120, 260, 1.3, 2.6], { body: '#6b7280', trim: '#facc15', mag: 'belt', muzzle: 'cluster' }, 'It costs a fortune to fire for twelve seconds.'),
  launcher('GRENADE_LAUNCHER', 'Grenade launcher', '🥚', 3800, 0.8, [55, 45, 6, 190, 0.7, 1], { body: '#4d6b3c', trim: '#111827', stock: 'short', cylinder: true, muzzle: 'wide' }, 'Six eggs, badly behaved.'),
  launcher('FIREWORK', 'Firework launcher', '🎆', 2200, 0.9, [48, 60, 3, 150, 0.9, 4], { body: '#dc2626', trim: '#facc15', muzzle: 'cluster', glow: '#f472b6' }, 'Happy new year, over there.'),
  launcher('HAND_MORTAR', 'Hand mortar', '🍾', 2500, 0.62, [62, 80, 1, 110, 0.55, 2], { body: '#c9a227', trim: '#7c4a21', stock: 'solid', muzzle: 'flare' }, 'Point it away from friends.'),
  launcher('TWIN_ROCKET', 'Twin rockets', '👯', 5400, 1.15, [70, 40, 2, 200, 1, 1.5], { body: '#4b5563', trim: '#dc2626', muzzle: 'twin' }, 'One for you, one for whoever is behind you.'),
  launcher('PLASMA_CANNON', 'Plasma cannon', '☄', 5600, 1.05, [75, 55, 4, 200, 1.1, 0.5], { body: '#7c3aed', trim: '#1e1b4b', stock: 'short', muzzle: 'wide', glow: '#c4b5fd' }, 'A small sun, hand delivered.'),
  machine('NAIL_GUN', 'Nail gun', '🔩', 2300, 0.7, [11, 4, 50, 140, 1, 1.4], { body: '#facc15', trim: '#1f2937', mag: 'side' }, 'Home improvement, from a distance.'),
  machine('ROTARY_CANNON', 'Pocket cannon', '🎡', 4800, 1, [30, 12, 30, 230, 1.5, 1.2], { body: '#292524', trim: '#a8a29e', stock: 'short', mag: 'drum', muzzle: 'brake' }, 'Needs a very big pocket.'),
  // ---------------- Knives ----------------
  knife('COMBAT_KNIFE', 'Combat knife', '🔪', 'SHORT_SWORD', 0, 0.42, [1, 0.72, 0.7], { shape: 'saw', metal: '#9ca3af', grip: K }, 'Everybody starts with one.'),
  knife('KITCHEN_KNIFE', 'Kitchen knife', '🍅', 'SHORT_SWORD', 100, 0.46, [1.05, 0.75, 0.75], { shape: 'wide', metal: '#e5e7eb', grip: '#7c4a21' }, 'Straight from dinner.'),
  knife('BUTTERFLY_KNIFE', 'Butterfly knife', '🦋', 'SHORT_SWORD', 300, 0.38, [0.95, 0.68, 0.55], { shape: 'straight', metal: '#cbd5e1', grip: '#7c3aed' }, 'Half of it is showing off.'),
  knife('DAGGER', 'Dagger', '🗝', 'SHORT_SWORD', 250, 0.5, [1.1, 0.78, 0.72], { shape: 'leaf', metal: '#e5e7eb', grip: '#7f1d1d', accent: '#c9a227' }, 'For people with a cloak.'),
  knife('KARAMBIT', 'Claw knife', '🦖', 'SHORT_SWORD', 400, 0.36, [1.2, 0.65, 0.62], { shape: 'hook', metal: '#f59e0b', grip: K }, 'Curved, like its plans.'),
  knife('HUNTING_KNIFE', 'Hunting knife', '🐻', 'SHORT_SWORD', 200, 0.5, [1.15, 0.78, 0.82], { shape: 'curved', metal: '#cbd5e1', grip: '#8a5a2f' }, 'The bear lent it to you.'),
  knife('CLEAVER', 'Cleaver', '🥩', 'SHORT_SWORD', 300, 0.48, [1.35, 0.72, 0.95], { shape: 'wide', metal: '#9ca3af', grip: '#44403c', accent: '#7f1d1d' }, 'Chops first, asks later.'),
  knife('KUNAI', 'Kunai', '🥷', 'SHORT_SWORD', 250, 0.38, [1, 0.7, 0.58], { shape: 'leaf', metal: '#475569', grip: '#7f1d1d' }, 'Silent, unlike you.'),
  knife('STILETTO', 'Stiletto', '👠', 'SHORT_SWORD', 300, 0.5, [1.1, 0.82, 0.7], { shape: 'needle', metal: '#f1f5f9', grip: '#111827' }, 'Thin, sharp and Italian.'),
  knife('BONE_KNIFE', 'Bone knife', '🦴', 'SHORT_SWORD', 150, 0.44, [1, 0.74, 0.74], { shape: 'curved', metal: '#f5f0dc', grip: '#7c4a21' }, 'The dog wants it back.'),
  knife('LASER_KNIFE', 'Electric knife', '🖊', 'SHORT_SWORD', 800, 0.52, [1.4, 0.82, 0.7], { shape: 'straight', metal: '#f43f5e', grip: '#e2e8f0', accent: '#fb7185' }, 'Also toasts bread.'),
  // ---------------- Swords & spears ----------------
  blade('SHORT_SWORD', 'Sword', '🗡', 'SHORT_SWORD', 500, 0.85, [1, 1, 1], null, 'Slash, backslash and a lunging thrust.'),
  blade('SPEAR', 'Spear', '🔱', 'SPEAR', 600, 1.45, [1, 1, 1], null, 'Longest reach without a trigger.'),
  blade('KATANA', 'Katana', '🌸', 'SHORT_SWORD', 900, 1.02, [1.15, 1.1, 0.95], { shape: 'curved', metal: '#f1f5f9', grip: '#111827', accent: '#dc2626' }, 'Folded a thousand times, sharpened once.'),
  blade('MACHETE', 'Machete', '🌿', 'SHORT_SWORD', 500, 0.72, [1.05, 0.92, 0.88], { shape: 'wide', metal: '#94a3b8', grip: '#111827' }, 'Clears paths and rooms.'),
  blade('GREATSWORD', 'Greatsword', '🏰', 'SHORT_SWORD', 1100, 1.3, [1.45, 1.25, 1.4], { shape: 'double', metal: '#cbd5e1', grip: '#7c4a21', accent: '#c9a227' }, 'Swing it on Monday, hit on Tuesday.'),
  blade('RAPIER', 'Rapier', '🤺', 'SHORT_SWORD', 700, 1.05, [0.9, 1.15, 0.78], { shape: 'needle', metal: '#f1f5f9', grip: '#1e3a5f', accent: '#facc15' }, 'Politely pointy.'),
  blade('SABRE', 'Pirate sabre', '🏴‍☠️', 'SHORT_SWORD', 650, 0.92, [1.08, 1.02, 0.95], { shape: 'curved', metal: '#cbd5e1', grip: '#7c4a21', accent: '#facc15' }, 'Arr.'),
  blade('TRIDENT', 'Trident', '🧜', 'SPEAR', 850, 1.5, [1.15, 1.02, 1.12], { shape: 'fork', metal: '#38bdf8', grip: '#c9a227' }, 'Three points for style.'),
  blade('HALBERD', 'Halberd', '🚩', 'SPEAR', 1000, 1.6, [1.3, 1.08, 1.3], { shape: 'axe', metal: '#cbd5e1', grip: '#7c4a21', accent: '#dc2626' }, 'Axe, spear and flagpole in one.'),
  blade('PITCHFORK', 'Pitchfork', '🌾', 'SPEAR', 400, 1.4, [0.95, 0.98, 0.98], { shape: 'fork', metal: '#78716c', grip: '#a16207' }, 'The village is angry.'),
  blade('LASER_SWORD', 'Light blade', '💡', 'SHORT_SWORD', 1600, 1.05, [1.4, 1.1, 0.9], { shape: 'straight', metal: '#4ade80', grip: '#94a3b8', accent: '#86efac' }, 'Hums. You will hum along.'),
  // ---------------- Clubs & tools ----------------
  blunt('IRON_BAR', 'Iron bar', '🔩', 'IRON_BAR', 300, 0.9, [1, 1, 1], null, 'The smash breaks any block.'),
  blunt('BASEBALL_BAT', 'Baseball bat', '⚾', 'BASEBALL_BAT', 400, 0.9, [1, 1, 1], null, 'The second swing is a home run.'),
  blunt('HAMMER', 'Sledgehammer', '🔨', 'HAMMER', 800, 1.05, [1, 1, 1], null, 'Slow. Sends people to the ceiling.'),
  blunt('FRYING_PAN', 'Frying pan', '🍳', 'FRYING_PAN', 300, 0.7, [1, 1, 1], null, 'Quick, loud and embarrassing. BONK.'),
  blunt('CROWBAR', 'Crowbar', '🚪', 'IRON_BAR', 350, 0.8, [1.02, 0.95, 0.9], { shape: 'crowbar', metal: '#dc2626', grip: '#7f1d1d' }, 'Opens boxes and discussions.'),
  blunt('WRENCH', 'Wrench', '🔧', 'IRON_BAR', 300, 0.68, [1, 0.88, 0.84], { shape: 'wrench', metal: '#9ca3af', grip: '#6b7280' }, 'Fixes most people.'),
  blunt('SPIKED_BAT', 'Spiked bat', '🌹', 'BASEBALL_BAT', 700, 0.92, [1.25, 1.02, 1.15], { shape: 'spikes', metal: '#8a5a2f', grip: '#dc2626', accent: '#cbd5e1' }, 'Bat, but worse.'),
  blunt('MACE', 'Mace', '⭐', 'HAMMER', 900, 0.95, [1.05, 0.95, 0.88], { shape: 'ball', metal: '#6b7280', grip: '#7c4a21', accent: '#cbd5e1' }, 'A star on a stick.'),
  blunt('SHOVEL', 'Shovel', '🪦', 'FRYING_PAN', 350, 1, [1.1, 1.2, 1.2], { shape: 'shovel', metal: '#94a3b8', grip: '#a16207' }, 'Digs you in, sends them out.'),
  blunt('GUITAR', 'Guitar', '🎸', 'BASEBALL_BAT', 500, 1, [1.1, 1.05, 1.1], { shape: 'guitar', metal: '#dc2626', grip: '#7c4a21', accent: '#fde68a' }, 'The last chord of the concert.'),
  blunt('FROZEN_FISH', 'Frozen fish', '🐟', 'FRYING_PAN', 200, 0.8, [1.05, 1.08, 1.05], { shape: 'fish', metal: '#7dd3fc', grip: '#0284c7', accent: '#f1f5f9' }, 'Fresh yesterday. SLAP.'),
] as const satisfies readonly ArsenalRow[];

export type ArsenalId = (typeof ARSENAL)[number]['id'];
export type WeaponId = 'FISTS' | ArsenalId;
