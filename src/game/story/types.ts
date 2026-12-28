import type { BotTypeId } from '../config/botTypes';
import type { CharacterId } from '../config/characters';
import type { MapId, Vec2, WeaponId } from '../sim/types';
import type { LessonId } from './lessons';

/**
 * Story mode: a story is data. One long road (a free-form level) cut into chapters by x. A chapter
 * changes the scenery, the hero's weapon and sometimes gravity; its fights lock the road until
 * everybody is beaten. sim/story.ts plays it, render/storyArt.ts paints it.
 */
export type StoryLook = 'street' | 'roofs' | 'sewer' | 'desert' | 'moon' | 'oven'
  | 'home' | 'office' | 'paper' | 'beach' | 'pipes' | 'wool' | 'farm' | 'motorway' | 'clouds' | 'station' | 'ice' | 'cyber' | 'tummy' | 'bath' | 'night' | 'castle' | 'salad' | 'olympus' | 'library';
/** Who speaks: the hero, a random enemy still standing, or the big boss. */
export type Speaker = 'HERO' | 'FOE' | 'BOSS';

export interface Line { who: Speaker; face: string; text: string }

export interface Foe {
  type: BotTypeId;
  weapon: WeaponId;
  x: number;
  y: number;
  /** Shown over the head instead of a number. */
  face: string;
  /** Health relative to a normal soldier of this type. */
  hp?: number;
  scale?: number;
}

export interface Fight {
  /** The road is closed between these two while the fight lasts. */
  x0: number;
  x1: number;
  /** Where the hero stands up again after a KO. */
  check: Vec2;
  waves: Foe[][];
  intro: Line[];
  boss?: boolean;
}

export interface Chapter {
  title: string;
  /** Said under the title. */
  sub: string;
  /** The chapter begins here; nobody walks back out of it. */
  x0: number;
  start: Vec2;
  look: StoryLook;
  weapon: WeaponId;
  /** Origin stories: what the hero learns here (story/lessons.ts). */
  lessons?: LessonId[];
  /** Origin stories: from here on the hero is this type. */
  becomes?: CharacterId;
  /** 1 = normal. */
  gravity?: number;
  /** Pushes everybody sideways, metres per second (negative = against the hero). */
  wind?: number;
  /** 1 = normal, less = slippery. */
  grip?: number;
  /** Giant things drifting in the background. */
  decor?: string[];
  lines: Line[];
  /** Shouted now and then during fights, and by the ones who are beaten. */
  taunts: Line[];
  ouch: Line[];
  fights: Fight[];
}

/** Bystanders: they only talk. */
export interface Npc { x: number; y: number; face: string; shirt: string; lines: { face: string; text: string }[] }
/** Things standing around, drawn as emoji. */
export interface Prop { x: number; y: number; icon: string; size: number }
export interface Hazard { x0: number; y0: number; x1: number; y1: number; kind: 'trash' | 'slime' | 'sand' | 'cheese' | 'water' | 'lava' | 'cars' | 'acid' | 'paper' | 'wool' | 'void' | 'salad' | 'sparks' }

/** The boss changes when his health falls below `at`. */
export interface BossPhase { at: number; weapon: WeaponId; gift: WeaponId; lines: Line[]; helpers: Foe[] }
export interface BossDef { name: string; face: string; scale: number; hp: number; weapon: WeaponId; at: Vec2; phases: BossPhase[]; ending: Line[] }

export interface Story {
  id: string;
  map: MapId;
  chapters: Chapter[];
  boss: BossDef;
  npcs: Npc[];
  props: Prop[];
  hazards: Hazard[];
}

/** A card in the story menu. `story` is missing while it is still being written. */
export interface StoryCard { id: string; title: string; icon: string; blurb: string; road: string; boss: string; story?: Story; /** Origin stories: who the hero becomes. */ who?: CharacterId }
