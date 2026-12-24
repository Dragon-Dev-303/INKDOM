import { SIEGE_MAPS } from '../level/maps';
import type { ModeCategory, ModeDef, ModeId } from './types';

/**
 * The mode catalogue (INKDOM_Game_Modes_Plan.md §5, rewards §7). Adding a mode = one entry here;
 * the selection UI, setup screen, online lobby and rewards all read this list.
 */
const MIN = 60;

export const MODE_CATEGORIES: Record<ModeCategory, { title: string; subtitle: string; order: number }> = {
  QUICK: { title: 'Quick Play', subtitle: 'Fast fights. Jump in, score KOs, get out.', order: 0 },
  STRATEGIC: { title: 'Strategic Warfare', subtitle: 'Objectives, squads and map control.', order: 1 },
  PRACTICE: { title: 'Practice & Custom', subtitle: 'Sharpen your combos or build your own battle.', order: 2 },
};

export const MODES: readonly ModeDef[] = [
  // ---------------- Quick Play ----------------
  {
    id: 'duel', category: 'QUICK', title: '1v1 Duel', glyph: '⚔',
    tagline: 'Boss against boss. No squads, no excuses.',
    description: 'Two bosses meet in a small arena. Every knockout is a point. First to the limit wins.',
    objectives: ['DEATHMATCH'], teamCounts: [2], slotsPerTeam: [1], bots: [0],
    maps: ['arena', 'foundry', 'tower'],
    durations: [2 * MIN, 3 * MIN, 5 * MIN], defaultDuration: 3 * MIN,
    scoreLimits: [3, 5, 10], defaultScore: 5, koPoints: { boss: 1, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['1 boss per side, no bots.', 'A KO scores 1 point. KO’d bosses respawn after 5 s.', 'Combos, blocks and dodges decide it.'],
    victory: 'First to the KO limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 120, loss: 40, draw: 70, perKo: 10, perScore: 0, perMinute: 5, maxPerMatch: 300 },
    ranked: true,
  },
  {
    id: 'duo', category: 'QUICK', title: '2v2 Battle', glyph: '⚔⚔',
    tagline: 'Two bosses a side. Cover your partner.',
    description: 'Team up with a partner (human or CPU) against two bosses. Team KOs count towards the limit.',
    objectives: ['DEATHMATCH'], teamCounts: [2], slotsPerTeam: [2], bots: [0],
    maps: ['arena', 'foundry', 'city'],
    durations: [3 * MIN, 4 * MIN, 6 * MIN], defaultDuration: 4 * MIN,
    scoreLimits: [5, 10, 15], defaultScore: 10, koPoints: { boss: 1, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['2 bosses per team, no bots.', 'Each KO scores 1 point for the team.', 'Two humans can share a keyboard on the same or opposite teams.'],
    victory: 'First team to the KO limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 140, loss: 50, draw: 80, perKo: 8, perScore: 0, perMinute: 5, maxPerMatch: 320 },
    ranked: true,
  },
  {
    id: 'tdm', category: 'QUICK', title: 'Team Deathmatch', glyph: '☠',
    tagline: 'Up to four bosses a side, each with a bodyguard.',
    description: 'Big team brawl: three or four bosses per team, each leading one bot. Boss KOs are worth double.',
    objectives: ['DEATHMATCH'], teamCounts: [2], slotsPerTeam: [3, 4], bots: [1],
    maps: ['foundry', 'city', 'tower'],
    durations: [4 * MIN, 5 * MIN, 8 * MIN], defaultDuration: 5 * MIN,
    scoreLimits: [20, 30, 50], defaultScore: 30, koPoints: { boss: 2, bot: 1 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['3 or 4 bosses per team, 1 bot each.', 'Boss KO = 2 points, bot KO = 1 point.', 'Use your squad command to keep your bot close or send it in.'],
    victory: 'First team to the score limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 160, loss: 60, draw: 90, perKo: 5, perScore: 0, perMinute: 6, maxPerMatch: 380 },
    ranked: true,
  },
  {
    id: 'ffa', category: 'QUICK', title: 'Free-for-All', glyph: '✦',
    tagline: 'Four bosses. Everyone is the enemy.',
    description: 'Four bosses, four colours, one arena. Steal KOs, survive the crossfire and finish first.',
    objectives: ['DEATHMATCH'], teamCounts: [4], slotsPerTeam: [1], bots: [0],
    maps: ['arena', 'foundry', 'city'],
    durations: [3 * MIN, 5 * MIN, 8 * MIN], defaultDuration: 5 * MIN,
    scoreLimits: [5, 8, 12], defaultScore: 8, koPoints: { boss: 1, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['4 bosses, each on their own team.', 'Each KO scores 1 point.', 'Placement decides rewards: 1st wins, 2nd earns the draw bonus.'],
    victory: 'First to the KO limit wins. At time-out the highest score wins; a tie for first is a draw.',
    rewards: { win: 150, loss: 40, draw: 80, perKo: 10, perScore: 0, perMinute: 5, maxPerMatch: 340 },
    ranked: true,
  },
  // ---------------- Strategic Warfare ----------------
  {
    id: 'siege', category: 'STRATEGIC', title: 'Building Siege', glyph: '▲',
    tagline: 'Six buildings. Storm one, or hold the roof.',
    description: 'Fight a building floor by floor. A locked door closes every floor: beat everyone on it, smash the door and climb. At the top waits the rooftop flag.',
    objectives: ['SIEGE'], teamCounts: [2], slotsPerTeam: [1, 2, 3, 4], bots: [3],
    maps: [...SIEGE_MAPS],
    durations: [3 * MIN, 5 * MIN, 7 * MIN, 10 * MIN], defaultDuration: 5 * MIN,
    scoreLimits: [], defaultScore: 0, koPoints: { boss: 0, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['Break the front door to get in.', 'The door to the next floor stays locked until every defender on this floor is dead. Then break it.', 'Fallen defenders come back on the floor above the fight.', 'Throw chairs, plants and TVs, push cupboards over: the grab key turns the room into a weapon.', 'Called bots arrive by truck (attackers) or helicopter onto the roof (defenders).', 'Fighting wrecks walls, windows and furniture, and a wrecked floor has a weaker door. Defenders can repair both, until the door breaks.', 'Each boss leads 3 bots and can call 3 more during the match. In 3 v 3 and 4 v 4 it is 1 bot, plus 1 more.', 'Hold the roof zone with no defender inside for 8 s to capture.', 'An empty zone slowly loses progress.'],
    victory: 'Attackers win by capturing the flag. Defenders win when the timer runs out.',
    rewards: { win: 200, loss: 70, draw: 70, perKo: 6, perScore: 0, perMinute: 8, maxPerMatch: 420 },
    ranked: true,
  },
  {
    id: 'ctf', category: 'STRATEGIC', title: 'Capture the Flag', glyph: '⚑',
    tagline: 'Steal their flag. Bring it home.',
    description: 'Each team guards a flag at its gate. Grab the enemy flag and carry it to your own base while your flag is safe.',
    objectives: ['CTF'], teamCounts: [2], slotsPerTeam: [2, 3, 4], bots: [2, 0, 1, 3],
    maps: ['foundry', 'city'],
    durations: [4 * MIN, 6 * MIN, 10 * MIN], defaultDuration: 6 * MIN,
    scoreLimits: [1, 3, 5], defaultScore: 3, koPoints: { boss: 0, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['Touch the enemy flag to pick it up. A KO drops it.', 'Touch your own dropped flag to return it; it also returns by itself after 20 s.', 'You can only score while your own flag is at home.'],
    victory: 'First team to the capture limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 200, loss: 70, draw: 110, perKo: 5, perScore: 40, perMinute: 6, maxPerMatch: 450 },
    ranked: true,
  },
  {
    id: 'territory', category: 'STRATEGIC', title: 'Territory Conquest', glyph: '◈',
    tagline: 'Three districts. Hold them to bleed the enemy.',
    description: 'Fight for the West Rooftops, the Clock Tower and the East Rooftops of the city. Every zone you own scores each second.',
    objectives: ['TERRITORY'], teamCounts: [2], slotsPerTeam: [2, 3, 4], bots: [2, 0, 1, 3],
    maps: ['city'],
    durations: [5 * MIN, 7 * MIN, 10 * MIN], defaultDuration: 7 * MIN,
    scoreLimits: [100, 150, 250], defaultScore: 150, koPoints: { boss: 0, bot: 0 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['Stand alone in a zone for 5 s to take it (an enemy zone needs 5 s to neutralise first).', 'Two teams in a zone = contested: nothing moves.', 'Each owned zone scores 1 point per second.'],
    victory: 'First team to the point limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 200, loss: 70, draw: 110, perKo: 5, perScore: 0.5, perMinute: 6, maxPerMatch: 450 },
    ranked: true,
  },
  {
    id: 'alliance', category: 'STRATEGIC', title: 'Alliance War', glyph: '⛨',
    tagline: 'Two alliances, full squads, all-out war.',
    description: 'Two bosses per alliance, each leading a full squad of three bots: sixteen fighters. War score rewards taking out commanders.',
    objectives: ['DEATHMATCH'], teamCounts: [2], slotsPerTeam: [2], bots: [3],
    maps: ['city', 'foundry'],
    durations: [6 * MIN, 8 * MIN, 12 * MIN], defaultDuration: 8 * MIN,
    scoreLimits: [40, 60, 100], defaultScore: 60, koPoints: { boss: 3, bot: 1 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 2 },
    online: { quick: true, private: true },
    rules: ['2 bosses per alliance, 3 bots each (16 fighters).', 'War score: boss KO = 3, bot KO = 1.', 'Coordinate squad orders: HOLD a chokepoint, ATTACK to push.'],
    victory: 'First alliance to the war-score limit wins. At time-out the higher score wins; a tie is a draw.',
    rewards: { win: 220, loss: 80, draw: 120, perKo: 4, perScore: 0, perMinute: 6, maxPerMatch: 480 },
    ranked: true,
  },
  // ---------------- Practice & Custom ----------------
  {
    id: 'vs-ai', category: 'PRACTICE', title: 'Player vs AI', glyph: '◎',
    tagline: 'You and your squad against a CPU commander.',
    description: 'Fight a CPU boss and its squad at the difficulty you choose: a skirmish to a KO limit, or a full siege.',
    objectives: ['DEATHMATCH', 'SIEGE'], teamCounts: [2], slotsPerTeam: [1], bots: [3, 0, 1, 2],
    maps: ['arena', 'foundry', 'city', ...SIEGE_MAPS],
    durations: [3 * MIN, 5 * MIN, 8 * MIN], defaultDuration: 5 * MIN,
    scoreLimits: [5, 10, 20], defaultScore: 10, koPoints: { boss: 3, bot: 1 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 1, max: 1 },
    online: null,
    rules: ['You lead a squad against a CPU boss with an equal squad.', 'Skirmish: boss KO = 3, bot KO = 1. Siege: classic rules.', 'Harder AI reacts faster, blocks and dodges more, and earns more XP.'],
    victory: 'Skirmish: first to the score limit or ahead at time-out. Siege: capture or hold the flag.',
    rewards: { win: 80, loss: 25, draw: 40, perKo: 5, perScore: 0, perMinute: 3, maxPerMatch: 200 },
    ranked: true,
  },
  {
    id: 'training', category: 'PRACTICE', title: 'Training Mode', glyph: '✚',
    tagline: 'Dummies, no timer, no pressure.',
    description: 'Practise combos, blocks and movement against training dummies that stand still, guard or fight back. End the session whenever you like.',
    objectives: ['TRAINING'], teamCounts: [2], slotsPerTeam: [1], bots: [2, 0, 1, 3],
    maps: ['arena', 'foundry', 'city', 'tower'],
    durations: [0], defaultDuration: 0,
    scoreLimits: [], defaultScore: 0, koPoints: { boss: 0, bot: 0 },
    aiLevels: [], dummies: ['IDLE', 'BLOCK', 'FIGHT'], humans: { min: 1, max: 1 },
    online: null,
    rules: ['No timer and no score limit.', 'Dummies respawn after a KO. Choose idle, guarding or fighting dummies.', 'Open the pause menu and choose End session to see your stats.'],
    victory: 'No winner: a training session ends when you choose.',
    rewards: { win: 0, loss: 0, draw: 0, perKo: 2, perScore: 0, perMinute: 4, maxPerMatch: 60 },
    ranked: true,
  },
  {
    id: 'custom', category: 'PRACTICE', title: 'Custom Battle Room', glyph: '⚙',
    tagline: 'Your rules, your teams, your battlefield.',
    description: 'Pick the objective, teams, squad sizes, battlefield, timer, score limit and AI skill. Play locally or open a private online room.',
    objectives: ['DEATHMATCH', 'SIEGE', 'CTF', 'TERRITORY'], teamCounts: [2, 4], slotsPerTeam: [1, 2, 3, 4], bots: [0, 1, 2, 3],
    maps: ['arena', 'foundry', 'city', ...SIEGE_MAPS],
    durations: [2 * MIN, 3 * MIN, 5 * MIN, 8 * MIN, 12 * MIN, 0], defaultDuration: 5 * MIN,
    scoreLimits: [], defaultScore: 0, koPoints: { boss: 1, bot: 1 },
    aiLevels: ['EASY', 'NORMAL', 'HARD'], humans: { min: 0, max: 2 },
    online: { quick: false, private: true },
    rules: ['Every setting is yours; options follow the objective you choose.', 'Empty seats are played by the CPU (0 humans = spectate a CPU battle).', 'Custom battles are unranked: no XP.'],
    victory: 'Depends on the objective you choose.',
    rewards: { win: 0, loss: 0, draw: 0, perKo: 0, perScore: 0, perMinute: 0, maxPerMatch: 0 },
    ranked: false,
  },
];

export function getMode(id: string | null | undefined): ModeDef | undefined {
  return MODES.find((m) => m.id === id);
}

export function modesByCategory(): { category: ModeCategory; title: string; subtitle: string; modes: ModeDef[] }[] {
  return (Object.keys(MODE_CATEGORIES) as ModeCategory[])
    .sort((a, b) => MODE_CATEGORIES[a].order - MODE_CATEGORIES[b].order)
    .map((category) => ({ category, ...MODE_CATEGORIES[category], modes: MODES.filter((m) => m.category === category) }));
}

export const isModeId = (id: string): id is ModeId => MODES.some((m) => m.id === id);
