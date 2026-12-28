import type { BotTypeId } from '../config/botTypes';
import type { WeaponId } from '../sim/types';
import type { Foe, Line, Story } from './types';

/**
 * Story 1, "The Last Slice": somebody stole the last slice of pizza, and the hero wants it back.
 * Forward along the street, up over the roofs, down into the sewer, through the desert, up to the
 * moon and into the oven castle of Baron Von Crust. Geometry: level/lastslice.ts.
 */
const hero = (face: string, text: string): Line => ({ who: 'HERO', face, text });
const foe = (face: string, text: string): Line => ({ who: 'FOE', face, text });
const boss = (face: string, text: string): Line => ({ who: 'BOSS', face, text });
const f = (type: BotTypeId, weapon: WeaponId, x: number, y: number, face: string, hp = 0.6, scale?: number): Foe => ({ type, weapon, x, y, face, hp, ...(scale ? { scale } : {}) });

export const LAST_SLICE: Story = {
  id: 'last-slice',
  map: 'lastslice',
  chapters: [
    {
      title: 'SLEEPY STREET', sub: 'Chapter 1 · You grab a frying pan. It is 3 a.m.', x0: 0, start: { x: 3, y: 8 }, look: 'street', weapon: 'FRYING_PAN',
      lines: [hero('😴', 'Mmm… time for my last slice of pizza.'), hero('😱', 'THE BOX IS EMPTY?!'), hero('😡', 'Somebody will pay for this. With cheese.')],
      taunts: [foe('😂', 'It was delicious!'), foe('🍕', 'Finders eaters!'), foe('😜', 'Nice pyjamas!'), foe('🤫', 'Shh! People are sleeping!')],
      ouch: [foe('😵', 'Not the pan!'), foe('😭', 'I only licked it!'), foe('🥴', 'Tell mum… I am hungry.')],
      fights: [
        { x0: 12, x1: 28, check: { x: 14, y: 8 }, intro: [foe('😏', 'Looking for your pizza?'), hero('🍳', 'I brought a pan. And I am not cooking.')],
          waves: [[f('basic', 'FISTS', 23, 8, '🦝')], [f('basic', 'FISTS', 25, 8, '🦝'), f('basic', 'FISTS', 15, 8, '🦝')]] },
        { x0: 31, x1: 47, check: { x: 33, y: 8 }, intro: [foe('😤', 'The Crumb Gang! Attack!'), hero('🤨', 'You named yourselves after crumbs?')],
          waves: [[f('basic', 'BASEBALL_BAT', 41, 8, '🦝'), f('scout', 'FISTS', 44, 8, '🐿️')], [f('heavy', 'FISTS', 44, 8, '🐻', 0.9, 1.25)]] },
      ],
    },
    {
      title: 'GRANDMA\'S ROOFTOPS', sub: 'Chapter 2 · New weapon: a frozen fish', x0: 49, start: { x: 50, y: 8 }, look: 'roofs', weapon: 'FROZEN_FISH',
      lines: [hero('👃', 'I smell pepperoni… UP there!'), hero('🐟', 'Wait. Why am I holding a fish?')],
      taunts: [foe('😼', 'Meow. I mean: attack!'), foe('🤢', 'What is that smell?'), foe('🐟', 'Give us the fish!'), foe('😹', 'You climb like a sofa!')],
      ouch: [foe('🙀', 'Slapped by a FISH?!'), foe('😿', 'Eight lives left…'), foe('🤧', 'So cold! So smelly!')],
      fights: [
        { x0: 54, x1: 65.5, check: { x: 55.5, y: 14.2 }, intro: [foe('😼', 'This is our roof, human.'), hero('😬', 'Nice kitties. BIG kitties.')],
          waves: [[f('ninja', 'FISTS', 62, 14.2, '🐱'), f('ninja', 'FISTS', 64, 14.2, '🐈')]] },
        { x0: 75, x1: 87.5, check: { x: 76.5, y: 17.8 }, intro: [foe('😾', 'The Baron pays us in tuna!'), hero('🧐', 'The Baron? WHAT Baron?')],
          waves: [[f('ninja', 'SHORT_SWORD', 84, 17.8, '🐱'), f('ninja', 'FISTS', 86, 17.8, '🐈')], [f('berserker', 'FISTS', 85, 17.8, '🦁', 1, 1.2)]] },
      ],
    },
    {
      title: 'THE SMELLY SEWER', sub: 'Chapter 3 · New weapon: grandpa\'s old blunderbuss', x0: 88.4, start: { x: 90, y: 1.2 }, look: 'sewer', weapon: 'BLUNDERBUSS',
      lines: [hero('🤢', 'I fell into the world\'s biggest toilet.'), hero('🔫', 'But look! Somebody flushed a blunderbuss!')],
      taunts: [foe('🐀', 'Squeak! That means OUCH.'), foe('🧀', 'We only took the cheese!'), foe('😎', 'Welcome to our spa!'), foe('💩', 'Do not ask what that is.')],
      ouch: [foe('😵', 'Squeeeak…'), foe('🧼', 'I need a bath anyway!'), foe('🏳️', 'My cheese! Take care of it!')],
      fights: [
        { x0: 100.6, x1: 111.6, check: { x: 101.6, y: 1.2 }, intro: [foe('🐀', 'Halt! Password?'), hero('🤔', 'Uh… cheese?'), foe('😮', 'Correct! Attack anyway!')],
          waves: [[f('scout', 'FISTS', 109, 1.2, '🐀', 0.7, 0.85), f('scout', 'KITCHEN_KNIFE', 111, 1.2, '🐀', 0.7, 0.85)], [f('scout', 'FISTS', 110, 1.2, '🐁', 0.7, 0.8), f('scout', 'FISTS', 108, 1.2, '🐁', 0.7, 0.8), f('basic', 'PISTOL', 111, 1.2, '🐀', 0.7)]] },
        { x0: 118.4, x1: 128, check: { x: 119.4, y: 1.2 }, intro: [foe('🐊', 'Who woke me up?!'), hero('😅', 'The toilet did, sir.')],
          waves: [[f('heavy', 'FISTS', 126, 1.2, '🐊', 1.3, 1.4), f('scout', 'FISTS', 127, 1.2, '🐀', 0.7, 0.85)]] },
      ],
    },
    {
      title: 'THE WILD WILD CRUST', sub: 'Chapter 4 · New weapon: a revolver and a big ego', x0: 133.4, start: { x: 134.5, y: 8 }, look: 'desert', weapon: 'REVOLVER',
      lines: [hero('🤠', 'A desert? Under my city? Sure. Why not.'), hero('🥵', 'It is so hot, my pyjamas are toast.')],
      taunts: [foe('🤠', 'This town is too small for two hats!'), foe('🌵', 'I sat on a cactus. I am angry!'), foe('🐎', 'Where did I park my horse?'), foe('🫘', 'Beans again? BEANS AGAIN?!')],
      ouch: [foe('🪦', 'Bury me with my beans…'), foe('😵', 'My hat! Save the hat!'), foe('🐴', 'Neigh…')],
      fights: [
        { x0: 138, x1: 153.5, check: { x: 139, y: 8 }, intro: [foe('🤠', 'Draw, stranger!'), hero('✏️', 'Draw? I only do stick figures.')],
          waves: [[f('basic', 'REVOLVER', 151, 8, '🤠')], [f('basic', 'REVOLVER', 152, 8, '🤠'), f('basic', 'SHOVEL', 149, 8, '🌵')]] },
        { x0: 158, x1: 174, check: { x: 159, y: 8 }, intro: [foe('💰', 'The Baron wants you extra crispy!'), hero('🍕', 'I want my slice extra FREE.')],
          waves: [[f('basic', 'LEVER_RIFLE', 172, 8, '🤠'), f('berserker', 'BASEBALL_BAT', 169, 8, '🐂', 0.8)], [f('heavy', 'FISTS', 171, 8, '🐂', 1.1, 1.35), f('basic', 'PISTOL', 173, 8, '🤠')]] },
      ],
    },
    {
      title: 'THE CHEESE MOON', sub: 'Chapter 5 · New weapon: a ray gun. Jump high, fall slowly!', x0: 176.6, start: { x: 178, y: 8 }, look: 'moon', weapon: 'RAY_GUN', gravity: 0.4,
      lines: [hero('🚀', 'I jumped… and I am STILL going up!'), hero('🧀', 'It is true! The moon IS made of cheese!')],
      taunts: [foe('👽', 'Take me to your fridge!'), foe('🛸', 'We parked on your lawn. Sorry.'), foe('👾', 'Bleep bloop. That was rude.'), foe('🤖', 'Error 404: mercy not found.')],
      ouch: [foe('👽', 'Phone… home…'), foe('💫', 'I can see my house from here!'), foe('🔌', 'Who unplugged me?')],
      fights: [
        { x0: 188.4, x1: 199.6, check: { x: 190, y: 18 }, intro: [foe('👽', 'Human! Did you bring crackers?'), hero('🙄', 'Everybody here only thinks about food.'), foe('🤨', 'YOU crossed the MOON for one slice.')],
          waves: [[f('basic', 'FISTS', 197, 18, '👽'), f('basic', 'RAY_GUN', 199, 18, '👾')], [f('special', 'FISTS', 196, 18, '👽', 0.7), f('basic', 'LASER_KNIFE', 198, 18, '🤖', 0.9), f('basic', 'FISTS', 194, 18, '👾')]] },
      ],
    },
    {
      title: 'CASTLE OF CRUST', sub: 'Final chapter · New weapon: the giant pizza cutter', x0: 212.4, start: { x: 213.2, y: 8 }, look: 'oven', weapon: 'GREATSWORD',
      lines: [hero('🔥', 'A castle inside an oven. 220 degrees. Fan on.'), hero('😤', 'My slice is close. I can smell it!')],
      taunts: [foe('🍅', 'For the sauce!'), foe('🧄', 'Garlic power!'), foe('🍄', 'I am a fun guy!'), boss('😈', 'I put PINEAPPLE on it! Muahaha!'), boss('🍕', 'You are thin crust. I am DEEP DISH!'), boss('🤌', 'Mamma mia, you are annoying!')],
      ouch: [foe('🥫', 'I am only sauce now…'), foe('🍄', 'Not so fun, guy…')],
      fights: [
        { x0: 214, x1: 239, check: { x: 216, y: 8 }, boss: true, waves: [],
          intro: [boss('👑', 'I am BARON VON CRUST! King of all pizza!'), hero('😠', 'You ate MY last slice!'), boss('😋', 'Not yet. I was heating it up. I am not a MONSTER.')] },
      ],
    },
  ],
  boss: {
    name: 'BARON VON CRUST', face: '👑', scale: 2.1, hp: 620, weapon: 'FISTS', at: { x: 227, y: 8 },
    phases: [
      { at: 0.66, weapon: 'HAMMER', gift: 'FIREWORK',
        lines: [boss('😡', 'Enough! Bring me my MEAT HAMMER!'), hero('🎆', 'Grandma just threw me a firework launcher?!')],
        helpers: [f('basic', 'FISTS', 220, 8, '🍅', 0.4, 0.85), f('basic', 'FISTS', 236, 8, '🍄', 0.4, 0.85)] },
      { at: 0.33, weapon: 'GREATSWORD', gift: 'MINIGUN',
        lines: [boss('🤬', 'Now I am WELL DONE with you!'), hero('🛵', 'The delivery guy left me a minigun. Big tip!')],
        helpers: [f('basic', 'FISTS', 218, 8, '🧄', 0.4, 0.85), f('basic', 'FRYING_PAN', 237, 8, '🍅', 0.4, 0.85)] },
    ],
    ending: [boss('😵', 'Fine… take it… it is in the box…'), hero('🤩', 'MY SLICE! At last!'), hero('😶', '…the box is empty.'), boss('👵', 'Your grandma was here. She was hungry.'), hero('😭', 'GRANDMAAAAA!')],
  },
  npcs: [
    { x: 7.5, y: 8, face: '👮', shirt: '#2563eb', lines: [{ face: '🍩', text: 'A stolen pizza? Call the FBI. I have donuts.' }] },
    { x: 48.4, y: 8, face: '👵', shirt: '#db2777', lines: [{ face: '🐟', text: 'Dear! Take this fish. The ladder is right there!' }] },
    { x: 94.5, y: 1.2, face: '🧟', shirt: '#4d7c0f', lines: [{ face: '🧟', text: 'Braaains… or pizza. Pizza is fine.' }] },
    { x: 136.4, y: 8, face: '🐴', shirt: '#92400e', lines: [{ face: '🐴', text: 'I am a horse. I can talk. Move on.' }] },
    { x: 180, y: 8, face: '👨‍🚀', shirt: '#e2e8f0', lines: [{ face: '⬆️', text: 'Low gravity! Jump up from cheese to cheese!' }] },
    { x: 208.5, y: 23, face: '🐄', shirt: '#f8fafc', lines: [{ face: '🌙', text: 'I jumped over it once. Now I am stuck.' }] },
  ],
  props: [
    { x: 5, y: 8, icon: '🏠', size: 3.4 }, { x: 10.5, y: 8, icon: '🚗', size: 1.9 }, { x: 19, y: 8, icon: '🌳', size: 3.2 }, { x: 29.5, y: 8, icon: '🚏', size: 2 }, { x: 37, y: 8, icon: '🏪', size: 3.6 }, { x: 46, y: 8, icon: '🗑️', size: 1.2 },
    { x: 57, y: 14.2, icon: '🧦', size: 1 }, { x: 65, y: 14.2, icon: '📡', size: 1.6 }, { x: 79, y: 17.8, icon: '🪴', size: 1.2 }, { x: 87, y: 17.8, icon: '🚽', size: 1.4 },
    { x: 92, y: 1.2, icon: '🦴', size: 0.8 }, { x: 106, y: 1.2, icon: '🧻', size: 0.9 }, { x: 123, y: 1.2, icon: '🛁', size: 1.7 },
    { x: 145, y: 8, icon: '🌵', size: 2 }, { x: 153, y: 8, icon: '🌵', size: 2.6 }, { x: 162, y: 8, icon: '🛖', size: 3.2 }, { x: 175, y: 8, icon: '🚀', size: 3.4 },
    { x: 193, y: 18, icon: '🛸', size: 1.8 }, { x: 199, y: 18, icon: '🏁', size: 1.2 }, { x: 203.5, y: 20.6, icon: '🧀', size: 1.1 },
    { x: 215.5, y: 8, icon: '🍾', size: 1.4 }, { x: 226, y: 8, icon: '🍕', size: 2.6 }, { x: 238, y: 8, icon: '🌶️', size: 1.6 },
  ],
  hazards: [
    { x0: 66, y0: 0, x1: 74.5, y1: 3, kind: 'trash' },
    { x0: 98, y0: 0, x1: 100.2, y1: 0.6, kind: 'slime' }, { x0: 112, y0: 0, x1: 114, y1: 0.6, kind: 'slime' }, { x0: 116, y0: 0, x1: 118, y1: 0.6, kind: 'slime' },
    { x0: 154.5, y0: 0, x1: 156.7, y1: 4, kind: 'sand' },
    { x0: 181.5, y0: 0, x1: 212, y1: 3, kind: 'cheese' },
  ],
};
