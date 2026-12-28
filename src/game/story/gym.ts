import { buildStory } from './road';

/** Story 10: the gods got lazy. Climb Olympus and make them do push-ups. */
export const GYM = buildStory({
  id: 'gym', map: 'gym', name: 'Zeus Needs a Gym', blurb: 'Story 10: village, mountain stairs, cave of excuses, cloud treadmill and Olympus.', y: 4,
  chapters: [
    {
      title: 'THE VILLAGE', sub: 'Chapter 1 · Weapon: a dumbbell on a stick', look: 'beach', decor: ['🌧️', '☀️', '🐐'], weapon: 'MACE',
      lines: ['H 🌦️ Snow, sun, rain and FROGS. Before breakfast!', 'H ⚡ Zeus is too lazy to do the weather.', 'H 💪 I am a personal trainer. I know what to do.'],
      taunts: ['🐐 Baa! I skip leg day!', '🏺 I am ancient and ANGRY!', '🫒 Olive you NOT!', '🍇 More grapes! Less running!'],
      ouch: ['🏺 I am history…', '🫒 The pits…', '🐐 My beard…'],
      road: [
        { go: 12, props: [['🏛️', 3.6], ['🏺', 1.6], ['🫒', 1.2]], npc: ['👴', '#f8fafc', '🐸', 'It rained frogs on Tuesday. The frogs did not like it either.'] },
        { fight: 15, intro: ['🐐 Only gods and goats go up the mountain!', 'H 🏋️ How many push-ups can you do, goat?'], waves: [[['basic', 'FISTS', '🐐']], [['basic', 'FISTS', '🐐'], ['basic', 'FISTS', '🏺']]] },
        { stairs: 2 },
        { fight: 14, props: [['🏛️', 3]], intro: ['🏺 I am 2,500 years old! Respect your ELDERS!'], waves: [[['guardian', 'SPEAR', '🏺', 0.6], ['scout', 'FISTS', '🐐', 0.6, 0.8]]] },
        { go: 5 },
      ],
    },
    {
      title: 'THE MOUNTAIN STAIRS', sub: 'Chapter 2 · New weapon: a spear. This is your warm-up.', look: 'ice', decor: ['🏔️', '🦅', '💦'], weapon: 'SPEAR',
      lines: ['H 🏔️ Ten thousand steps. My watch will be so happy.', 'H 🥵 Knees up! Come on! One, two! One, two!'],
      taunts: ['🐂 I am the Mini-taur! With a small M!', '🦅 I only eat livers!', '🪨 I push rocks. It is a living.', '👁️ I have my EYE on you!'],
      ouch: ['🪨 It rolled down again…', '🐂 I am lost. In a maze…', '👁️ My eye! My only eye!'],
      road: [
        { go: 5 }, { stairs: 3 },
        { fight: 14, intro: ['🐂 Welcome to my maze!', 'H 🤨 This is a staircase.', '🐂 The architect was CHEAP!'], waves: [[['berserker', 'FISTS', '🐂', 0.7, 0.9], ['basic', 'FISTS', '🪨']], [['ninja', 'FISTS', '🦅', 0.6], ['berserker', 'FISTS', '🐂', 0.6, 0.9]]] },
        { tower: 4 },
        { fight: 14, intro: ['👁️ I am a Cyclops! I see you! Kind of. No depth.'], waves: [[['heavy', 'HAMMER', '👁️', 0.9, 1.4], ['basic', 'FISTS', '🪨', 0.5]]] },
        { stairs: 2 },
        { go: 7, npc: ['🧗', '#ef4444', '🪨', 'I push this rock up every day. My arms look GREAT.'] },
      ],
    },
    {
      title: 'THE CAVE OF EXCUSES', sub: 'Chapter 3 · New weapon: a T-shirt cannon', look: 'castle', decor: ['🛋️', '🍩', '📺'], weapon: 'LEVER_SHOTGUN',
      lines: ['H 🕳️ I fell into the Cave of Excuses!', 'H 👕 "Too tired." "Too cold." "My dog ate my shoes." I heard them all.'],
      taunts: ['🍩 Start tomorrow!', '🛋️ It is raining! Stay in!', '🍕 Pizza is a vegetable!', '🐍 One more epissssode!'],
      ouch: ['🍩 I feel a hole in me…', '🛋️ I should have stretched…', '🍕 Fine… I will jog…'],
      road: [
        { go: 7, up: -9 },
        { fight: 16, roof: 7, intro: ['🍩 You deserve a break! And a donut! And a PUNCH!', 'H 💪 Pain is just… no wait, this really hurts.'], waves: [[['basic', 'FISTS', '🍩'], ['basic', 'FISTS', '🍕']], [['heavy', 'FISTS', '🛋️', 0.8, 1.3], ['basic', 'PISTOL', '📺', 0.5], ['scout', 'FISTS', '🐍', 0.6, 0.85]]] },
        { hop: [[1.7, -1, 3], [1.8, 1, 3], [1.8, 1, 3]], to: [1.7, 0], kind: 'lava' },
        { go: 6, npc: ['🐶', '#1f2937', '🐶', 'I have three heads and they all want different walks.'] },
        { ladder: 7 },
      ],
    },
    {
      title: 'THE CLOUD TREADMILL', sub: 'Chapter 4 · New weapon: a discus gun. The road runs BACKWARDS!', look: 'clouds', decor: ['🏃', '☁️', '⏱️'], weapon: 'TACTICAL_SMG', wind: -2,
      lines: ['H 🏃 The clouds move BACKWARDS! It is a treadmill!', 'H 😤 Level nine! Incline ten! LET US GO!'],
      taunts: ['👟 Too slow! I have WINGS on my shoes!', '👼 Cardio is a sin!', '🎺 Toot toot! Out of breath?', '🏹 Love hurts! So do ARROWS!'],
      ouch: ['👟 I have a cramp…', '👼 I need water…', '🎺 Prrrrt…'],
      road: [
        { go: 12 },
        { fight: 16, intro: ['👟 I am the god of delivery! You were not home!', 'H 📦 I WAS HOME! YOU NEVER RANG!'], waves: [[['scout', 'FISTS', '👟'], ['basic', 'FISTS', '👼', 0.6, 0.85]], [['basic', 'CROSSBOW', '👼', 0.5, 0.85], ['scout', 'FISTS', '👟'], ['basic', 'FISTS', '🎺']]] },
        { gap: 1.1, kind: 'void' }, { go: 6, up: 1.2 }, { gap: 1.1, up: 1.2, kind: 'void' },
        { fight: 15, intro: ['🎺 And now: the final sprint!'], waves: [[['berserker', 'FISTS', '🏃', 0.8], ['basic', 'SMG', '🎺', 0.5]]] },
        { stairs: 2 },
        { go: 6, npc: ['🧘', '#a855f7', '🧘', 'Breathe in… breathe out… duck.'] },
      ],
    },
    {
      title: 'OLYMPUS', sub: 'Final chapter · New weapon: a barbell. 200 kilos.', look: 'olympus', decor: ['⚡', '🏋️', '🍇'], weapon: 'HAMMER',
      lines: ['H 🏛️ Olympus! It is full of sofas!', 'H 🏋️ Zeus! When was your last squat?!'],
      taunts: ['🍇 Feed him another grape!', 'B ⚡ I bench-pressed the TITANS! Once!', 'B 😤 Leg day is EVERY day! From TOMORROW!', 'B 🌩️ I am not out of breath! That was THUNDER!'],
      ouch: ['🍇 I am wine now…', '☁️ Puff…'],
      road: [
        { go: 9, props: [['🏛️', 3.6], ['🛋️', 2.2]] },
        { boss: 28, props: [['🏛️', 3.6], ['🏋️', 2], ['🏛️', 3.6]], thin: [[4.5, 1.4, 3.4], [21, 1.4, 3.4]], intro: ['B ⚡ I am ZEUS, KING OF LEG DAY!', 'H 🤨 Your legs are two breadsticks.', 'B 😳 …it is the TOGA! The toga makes them look small! ATTACK!'] },
      ],
    },
  ],
  boss: {
    name: 'ZEUS, KING OF LEG DAY', face: '🧔‍♂️', scale: 2.2, hp: 660, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'TRIDENT', gift: 'FIREWORK', lines: ['B 🔱 I borrowed this from my BROTHER!', 'H 🎆 And I borrowed THIS from the village party!'], helpers: [['basic', 'FISTS', '👼', 0.4, 0.8], ['basic', 'FISTS', '🐐', 0.4, 0.85]] },
      { at: 0.33, weapon: 'LASER_SWORD', gift: 'RAIL_GUN', lines: ['B ⚡ FEEL THE LIGHTNING! Ow. My shoulder.', 'H 🌩️ You dropped a thunderbolt. I plugged it into this gun.'], helpers: [['basic', 'FISTS', '🍇', 0.4, 0.8], ['basic', 'FISTS', '🏺', 0.4]] },
    ],
    ending: ['B 😮‍💨 Stop… I cannot… feel… my legs…', 'H 💪 That means it WORKS! Ten push-ups! GO!', 'B 🥹 One… two… I feel… ALIVE!', 'H ☀️ Look! The sun is back! We did it!', 'B 🐸 Same time tomorrow? …oh. Sorry about the frogs.'],
  },
});
