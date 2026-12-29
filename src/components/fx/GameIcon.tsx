import type { ReactNode } from 'react';

/**
 * Stikaboom's own icons: thick ink outline, flat colour, one highlight, like the fighters.
 * Drawn on a 48 × 48 grid. No hooks, so they work in server components too.
 */
const INK = '#0b0d12';
const RED = '#ff5a36';
const BLUE = '#3b9bff';
const GOLD = '#ffd23f';
const PAPER = '#fff7e3';
const STEEL = '#cfd8e6';

const ICONS = {
  home: <><path d="M6 24 24 7l18 17-4 4-1-1v14H11V27l-1 1z" fill={RED} /><path d="M20 41V29h8v12z" fill={GOLD} /></>,
  swords: <><path d="m8 7 8 1 20 21-6 6L9 15z" fill={STEEL} /><path d="m40 7-8 1-20 21 6 6 21-20z" fill={PAPER} /><path d="m9 28 11 11M39 28 28 39" /><path d="m10 38-4 4M38 38l4 4" strokeWidth="6" /><path d="m10 38-4 4M38 38l4 4" stroke={GOLD} strokeWidth="2.4" /></>,
  globe: <><circle cx="24" cy="24" r="18" fill={BLUE} /><path d="M10 15c7-1 9 3 14 2s4 6 0 8-8 1-8 6-6 1-9-3M31 38c-1-6 2-8 6-8 3 0 4-3 4-6" fill="#59d98c" /></>,
  cap: <><path d="M3 19 24 9l21 10-21 10z" fill={BLUE} /><path d="M12 25v10c6 6 18 6 24 0V25l-12 6z" fill="#7cc0ff" /><path d="M43 20v13" /><circle cx="43" cy="36" r="3" fill={GOLD} /></>,
  fist: <><path d="M10 22c0-4 5-5 6-2 0-6 7-6 7-1 1-5 7-4 7 1 1-4 7-3 7 2v11c0 7-5 10-13 10S10 40 10 32z" fill={GOLD} /><path d="M16 20v7M23 19v8M30 20v7M12 32c6-3 11-2 13 2" /><path d="m24 3 0 6M10 7l3 6M38 7l-3 6" /></>,
  map: <><path d="m5 12 12-5 14 5 12-5v29l-12 5-14-5-12 5z" fill="#7ddc8a" /><path d="M17 7v29M31 12v29" /><path d="M11 27c5-7 9 3 14-3s6-2 10-6" stroke={RED} strokeDasharray="3 4" /></>,
  calendar: <><rect x="6" y="9" width="36" height="33" rx="5" fill={PAPER} /><path d="M6 18h36v-4a5 5 0 0 0-5-5H11a5 5 0 0 0-5 5z" fill={RED} /><path d="M15 5v8M33 5v8" strokeWidth="4" /><path d="m24 21 2.6 5.3 5.8.8-4.2 4 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4 5.8-.8z" fill={GOLD} strokeWidth="2.4" /></>,
  crown: <><path d="M5 15l9 8L24 8l10 15 9-8-4 24H9z" fill={GOLD} /><path d="M10 34h28" /><circle cx="24" cy="28" r="3" fill={RED} strokeWidth="2" /></>,
  robot: <><path d="M24 4v7" /><circle cx="24" cy="5" r="3" fill={RED} strokeWidth="2.4" /><rect x="8" y="11" width="32" height="25" rx="8" fill={BLUE} /><rect x="13" y="17" width="22" height="11" rx="5" fill={INK} /><circle cx="19" cy="22.500" r="2.600" fill={GOLD} stroke="none" /><circle cx="29" cy="22.500" r="2.600" fill={GOLD} stroke="none" /><path d="M16 36v6h16v-6" fill={STEEL} /><path d="M4 20v8M44 20v8" strokeWidth="4" /></>,
  target: <><circle cx="24" cy="25" r="18" fill={RED} /><circle cx="24" cy="25" r="11" fill={PAPER} strokeWidth="2.400" /><circle cx="24" cy="25" r="4.500" fill={RED} strokeWidth="2.400" /><path d="m24 25 17-18" /><path d="m37 4 1 6 6 1-5 4-4-1-1-4z" fill={GOLD} strokeWidth="2.400" /></>,
  bag: <><path d="M9 17h30l3 25H6z" fill={RED} /><path d="M16 21v-6a8 8 0 0 1 16 0v6" fill="none" strokeWidth="3.500" /><path d="m24 23 6 6-6 8-6-8z" fill={GOLD} strokeWidth="2.400" /></>,
  shield: <><path d="M24 4 41 9v14c0 11-8 18-17 21C15 41 7 34 7 23V9z" fill={BLUE} /><path d="M24 4v40C15 41 7 34 7 23V9z" fill="#7cc0ff" strokeWidth="0" /><path d="M24 4 41 9v14c0 11-8 18-17 21C15 41 7 34 7 23V9z" fill="none" /><path d="m24 14 2.900 5.900 6.500 1-4.700 4.500 1.100 6.500-5.800-3-5.800 3 1.100-6.500-4.700-4.500 6.500-1z" fill={GOLD} strokeWidth="2.400" /></>,
  friends: <><circle cx="16" cy="15" r="8" fill={RED} /><path d="M4 41c0-10 5-15 12-15s12 5 12 15z" fill={RED} /><circle cx="33" cy="17" r="7" fill={BLUE} /><path d="M23 41c0-9 4-14 10-14s11 5 11 14z" fill={BLUE} /></>,
  trophy: <><path d="M13 12H5c0 9 4 13 10 14M35 12h8c0 9-4 13-10 14" fill="none" /><path d="M12 6h24v12c0 9-5 14-12 14s-12-5-12-14z" fill={GOLD} /><path d="M21 32h6v5h6v6H15v-6h6z" fill="#e8a013" /><path d="M18 11v8" stroke={PAPER} strokeWidth="3.500" /></>,
  mail: <><rect x="4" y="10" width="40" height="29" rx="5" fill={PAPER} /><path d="m6 13 18 15 18-15" fill={GOLD} /></>,
  user: <><circle cx="24" cy="16" r="10" fill={RED} /><path d="M14 14c5 2 15 2 20 0" stroke={GOLD} strokeWidth="4" /><path d="M7 43c0-11 7-16 17-16s17 5 17 16z" fill={RED} /></>,
  gear: <><path d="M20 4h8l1 6 5 2 5-4 5 6-3 5 1 5 5 3-3 8-6-1-4 4 1 6h-8l-3-5h-5l-4 5-7-4 2-6-3-4-6-1 1-8 6-2 1-5-3-5 6-5 5 3z" fill={STEEL} strokeLinejoin="round" /><circle cx="24" cy="24.500" r="7" fill={INK} /></>,
  help: <><circle cx="24" cy="24" r="19" fill={BLUE} /><path d="M17 19c0-9 14-9 14 0 0 6-7 5-7 11" stroke={INK} strokeWidth="9" /><path d="M17 19c0-9 14-9 14 0 0 6-7 5-7 11" stroke={PAPER} strokeWidth="4.500" /><circle cx="24" cy="36.500" r="3.500" fill={PAPER} strokeWidth="2.400" /></>,
  key: <><circle cx="16" cy="17" r="11" fill={GOLD} /><circle cx="16" cy="17" r="4" fill={INK} /><path d="m23 25 15 15 4-4-3-3 3-3-4-4-3 3-8-8z" fill={GOLD} /></>,
  wrench: <><path d="M30 5c7-1 13 5 12 12l-3 5-8-2-2-8zM29 20 12 40c-3 3-9-2-6-6l19-17" fill={STEEL} /><path d="M31 5c-8 1-10 9-7 14l5 5c6 2 13-1 13-8l-7 3-6-5z" fill={STEEL} /></>,
  gem: <><path d="M14 7h20l10 12-20 23L4 19z" fill={GOLD} /><path d="M4 19h40M14 7l3 12 7 23 7-23 3-12M17 19l7-12 7 12" strokeWidth="2.200" /><path d="M14 8 6 19h11z" fill={PAPER} stroke="none" opacity=".75" /></>,
  chat: <><path d="M12 7h24c5 0 8 4 8 9v11c0 5-3 9-8 9H25l-10 8v-8h-3c-5 0-8-4-8-9V16c0-5 3-9 8-9z" fill="#5865f2" /><circle cx="17" cy="19" r="3.4" fill={PAPER} stroke="none" /><circle cx="31" cy="19" r="3.4" fill={PAPER} stroke="none" /><path d="M15 26c5 5 13 5 18 0" stroke={PAPER} strokeWidth="3.4" /></>,
  menu: <><rect x="5" y="5" width="16" height="16" rx="4" fill={RED} /><rect x="27" y="5" width="16" height="16" rx="4" fill={BLUE} /><rect x="5" y="27" width="16" height="16" rx="4" fill={GOLD} /><rect x="27" y="27" width="16" height="16" rx="4" fill="#59d98c" /></>,
  lock: <><path d="M14 22v-6a10 10 0 0 1 20 0v6" fill="none" strokeWidth="9" /><path d="M14 22v-6a10 10 0 0 1 20 0v6" fill="none" stroke={STEEL} strokeWidth="4" /><rect x="8" y="21" width="32" height="22" rx="5" fill={GOLD} /><path d="M24 29v6" strokeWidth="5" /></>,
  gift: <><rect x="8" y="21" width="32" height="22" rx="3" fill={RED} /><rect x="5" y="14" width="38" height="10" rx="3" fill={RED} /><path d="M20 14h8v29h-8z" fill={GOLD} /><path d="M24 14C10 14 12 2 18 4c4 1 6 10 6 10s2-9 6-10c6-2 8 10-6 10z" fill={GOLD} /></>,
  flag: <><path d="M11 5v39" strokeWidth="7" /><path d="M11 5v39" stroke={STEEL} strokeWidth="2.500" /><path d="M13 7c9-5 14 5 27 0v20c-13 5-18-5-27 0z" fill={RED} /></>,
  bolt: <path d="M28 3 8 27h12l-3 18 22-27H26z" fill={GOLD} />,
  star: <path d="m24 4 6 13 14 2-10 10 3 15-13-7-13 7 3-15L4 19l14-2z" fill={GOLD} />,
  city: <><path d="M5 43V20h12v23z" fill={BLUE} /><path d="M17 43V7h15v36z" fill={PAPER} /><path d="M32 43V17h11v26z" fill={RED} /><path d="M22 14h5M22 21h5M22 28h5M9 27h4M9 34h4M36 24h3M36 31h3M3 43h42" /></>,
  chart: <><path d="M6 42V27h9v15z" fill={BLUE} /><path d="M19.500 42V17h9v25z" fill={GOLD} /><path d="M33 42V6h9v36z" fill={RED} /></>,
  masks: <><path d="M5 8c7 3 15 3 22 0v14c0 8-4 13-11 16C9 35 5 30 5 22z" fill={GOLD} /><path d="M11 18h3M19 18h3M11 26c3 4 7 4 10 0" /><path d="M29 14c5 1 10 1 14-1v13c0 8-4 13-11 16-4-1-7-3-9-6" fill={BLUE} /></>,
  belt: <><path d="M4 19h40v9H4z" fill={INK} /><path d="M17 17h14v13H17z" fill={RED} /><path d="m20 30-7 13 7 1 5-13M28 30l6 13-7 1-3-13" fill={RED} /></>,
  backpack: <><path d="M16 12V8a8 8 0 0 1 16 0v4" fill="none" /><path d="M9 21c0-7 5-10 15-10s15 3 15 10v17c0 4-2 5-6 5H15c-4 0-6-1-6-5z" fill="#59b86a" /><rect x="15" y="27" width="18" height="11" rx="3" fill={GOLD} /><path d="M24 27v5M16 19h16" /></>,
  scroll: <><path d="M11 6h27v29H11z" fill={PAPER} /><path d="M38 35H16c0 8-10 8-10 0h5M38 35c0 8-3 8-6 8H11" fill={PAPER} /><path d="M17 14h15M17 21h15M17 28h9" /></>,
  sparkle: <><path d="m20 6 4 13 13 4-13 5-4 14-5-14-12-5 12-4z" fill={GOLD} /><path d="m37 4 2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill={PAPER} strokeWidth="2.400" /></>,
  horn: <><path d="M6 19h8L36 7v31L14 29H6z" fill={RED} /><path d="m13 29 3 13h7l-4-12" fill={GOLD} /><path d="M41 15c3 5 3 10 0 15" /></>,
  tools: <><path d="m8 40 20-20 5 5-20 20c-3 3-8-2-5-5z" fill={GOLD} /><path d="M20 12 32 4l12 12-6 8z" fill={STEEL} /></>,
  screen: <><rect x="4" y="7" width="40" height="27" rx="4" fill={BLUE} /><path d="M10 13h28v15H10z" fill={INK} strokeWidth="0" /><path d="M14 43h20M24 34v9" strokeWidth="4.500" /><path d="m15 24 5-5 4 4 8-7" stroke={GOLD} /></>,
  cash: <><rect x="3" y="12" width="42" height="25" rx="4" fill="#59b86a" /><circle cx="24" cy="24.500" r="7" fill={PAPER} /><path d="M10 19v0M38 30v0" strokeWidth="5" /></>,
  close: <><path d="m11 11 26 26M37 11 11 37" strokeWidth="12" /><path d="m11 11 26 26M37 11 11 37" stroke={PAPER} strokeWidth="5.500" /></>,
  check: <><path d="m8 25 11 11 21-24" strokeWidth="12" /><path d="m8 25 11 11 21-24" stroke="#6ee787" strokeWidth="5.500" /></>,
  back: <><path d="M30 8 14 24l16 16" strokeWidth="12" /><path d="M30 8 14 24l16 16" stroke={PAPER} strokeWidth="5.500" /></>,
  plus: <><path d="M24 9v30M9 24h30" strokeWidth="13" /><path d="M24 9v30M9 24h30" stroke="#6ee787" strokeWidth="6.500" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** Icon of every screen in the feature registry. */
export const FEATURE_ICON: Record<string, IconName> = {
  hub: 'home', play: 'swords', online: 'globe', tutorial: 'cap', moves: 'fist', world: 'map', city: 'city', building: 'city', events: 'calendar', boss: 'crown', hangar: 'robot',
  commander: 'target', shop: 'bag', team: 'shield', friends: 'friends', leaderboard: 'trophy', inbox: 'mail', profile: 'user', settings: 'gear', help: 'help', account: 'key', admin: 'wrench', 'admin-player': 'user',
};

/** Emojis that screens pass as a panel icon, and the drawing that replaces them. */
const EMOJI: Record<string, IconName> = {
  '🎁': 'gift', '📬': 'mail', '📨': 'mail', '✉': 'mail', '🎭': 'masks', '📊': 'chart', '📈': 'chart', '🥋': 'belt', '🎒': 'backpack', '🤖': 'robot', '🎯': 'target', '⚔️': 'swords', '⚔': 'swords', '🌍': 'globe', '🌐': 'globe', '🔒': 'lock',
  '⚑': 'flag', '🚩': 'flag', '✨': 'sparkle', '🔧': 'tools', '🛠': 'wrench', '🛠️': 'wrench', '📜': 'scroll', '🏢': 'city', '🏙': 'city', '🏛': 'city', '📅': 'calendar', '🏆': 'trophy', '🎉': 'friends', '👥': 'friends', '💵': 'cash', '💰': 'cash', '🏦': 'cash',
  '✚': 'plus', 'ℹ': 'help', '❔': 'help', '💻': 'screen', '🛡': 'shield', '🛡️': 'shield', '👤': 'user', '⚙': 'gear', '⚙️': 'gear', '📣': 'horn', '🗺': 'map', '🗺️': 'map', '🎓': 'cap', '🛒': 'bag', '👑': 'crown', '🔑': 'key', '⭐': 'star', '🏅': 'star', '⚡': 'bolt', '💎': 'gem', '◆': 'gem',
};

export function GameIcon({ name, size = 28, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`gi ${className}`} width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}

/** The drawing for an emoji, or the emoji itself when there is none. */
export function Glyph({ icon, size = 26 }: { icon: string; size?: number }) {
  const name = EMOJI[icon.trim()];
  return name ? <GameIcon name={name} size={size} /> : <span aria-hidden="true" style={{ fontSize: size * 0.85, lineHeight: 1 }}>{icon}</span>;
}
