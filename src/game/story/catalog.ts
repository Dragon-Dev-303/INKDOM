import type { MapId } from '../sim/types';
import { CHICKEN } from './chicken';
import { GRANDMA } from './grandma';
import { GYM } from './gym';
import { HOMEWORK } from './homework';
import { LAST_SLICE } from './lastSlice';
import { MONDAY } from './monday';
import { PIRATE } from './pirate';
import { SOCK } from './sock';
import { VAMPIRE } from './vampire';
import { WIFI } from './wifi';
import { ORIGIN_BUILDS, ORIGIN_CARDS } from './origins';
import type { Story, StoryCard } from './types';

/** The ten stories in menu order. A new one: write its script (see road.ts), add its map id and its card. */
export const STORIES: readonly StoryCard[] = [
  { id: 'last-slice', title: 'The Last Slice', icon: '🍕', story: LAST_SLICE, boss: 'Baron Von Crust', road: 'Street → rooftops → sewer → desert → moon → oven castle', blurb: 'Somebody stole your last slice of pizza at 3 a.m. You own a frying pan. This is war.' },
  { id: 'monday', title: 'The Day Monday Escaped', icon: '📅', story: MONDAY.story, boss: 'Giant Alarm Clock', road: 'Bedroom → office tower → calendar maze → coffee pipes → weekend beach', blurb: 'Monday broke out of the calendar and now every day is Monday. Fight your way back to Saturday with a stapler.' },
  { id: 'sock', title: 'The Lost Sock', icon: '🧦', story: SOCK.story, boss: 'The Tumble Dryer', road: 'Laundry room → pipes → bubble falls → sock city → spin cycle', blurb: 'One sock is missing. You climb into the washing machine and find a whole kingdom of single socks.' },
  { id: 'grandma', title: 'Grandma Goes to Space', icon: '👵', story: GRANDMA.story, boss: 'The Knitting Kraken', road: 'Garden → rocket → space station → cookie moon → wool planet', blurb: 'Grandma flew to space to return a sweater. Aliens want her cookie recipe. Bring her home before dinner.' },
  { id: 'chicken', title: 'Why the Chicken Crossed', icon: '🐔', story: CHICKEN.story, boss: 'Colonel Drumstick', road: 'Farm → motorway → wind tunnel → truck stop → egg volcano', blurb: 'The most famous question in the world, answered at last: with rockets.' },
  { id: 'wifi', title: 'Quest for the Wi-Fi', icon: '📶', story: WIFI.story, boss: 'The Router King', road: 'Living room → cable jungle → cloud city → spam swamp → server dungeon', blurb: 'The internet is gone. The password is 63 letters long, and a dragon ate the paper.' },
  { id: 'homework', title: 'The Dog Ate My Homework', icon: '🐶', story: HOMEWORK.story, boss: 'Professor Red Pen', road: 'School → inside the dog → maths tunnel → library cliffs → exam arena', blurb: 'It is true this time. You shrink, jump into the dog and get your homework back page by page.' },
  { id: 'pirate', title: 'Pirates of the Bathtub', icon: '🛁', story: PIRATE.story, boss: 'Captain Rubber Duck', road: 'Bathtub sea → soap iceberg → drain whirlpool → shampoo island → ghost ship', blurb: 'Tiny pirates took over the bathtub. Yo-ho-ho and a bottle of shampoo.' },
  { id: 'vampire', title: 'The Vegetarian Vampire', icon: '🧛', story: VAMPIRE.story, boss: 'The Giant Garlic', road: 'Graveyard → pumpkin field → castle stairs → bat kitchen → salad bar', blurb: 'Count Carrotula only bites tomatoes, but the village does not believe it. Help him prove it, loudly.' },
  { id: 'gym', title: 'Zeus Needs a Gym', icon: '⚡', story: GYM.story, boss: 'Zeus, King of Leg Day', road: 'Village → mountain stairs → cave of excuses → cloud treadmill → Olympus', blurb: 'The gods got lazy and the weather is broken. Climb Olympus and make them do push-ups.' },
];

/** How every fighter type became what it is: shorter stories that also teach the game. */
export const ORIGINS: readonly StoryCard[] = ORIGIN_CARDS.map((c, i) => ({ ...c, story: ORIGIN_BUILDS[i].story }));

const BY_MAP = new Map<string, Story>([...STORIES, ...ORIGINS].flatMap((s) => (s.story ? [[s.story.map, s.story] as const] : [])));
/** The story played on a map, if any. */
export const storyOf = (map: MapId | string): Story | null => BY_MAP.get(map) ?? null;
/** Is this the story of how somebody became a fighter type? */
export const originOf = (map: MapId | string) => storyOf(map)?.chapters.find((c) => c.becomes)?.becomes ?? null;
