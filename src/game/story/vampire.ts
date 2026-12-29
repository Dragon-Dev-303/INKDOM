import { buildStory } from './road';

/** Story 9: Count Carrotula only bites vegetables. Prove it to the village. */
export const VAMPIRE = buildStory({
  id: 'vampire', map: 'vampire', name: 'The Vegetarian Vampire', blurb: 'Story 9: graveyard, pumpkin field, castle stairs, bat kitchen and the salad bar.', y: 7,
  chapters: [
    {
      title: 'THE GRAVEYARD', sub: 'Chapter 1 · Weapon: a grave-digger\'s shovel', look: 'night', decor: ['🦇', '🪦', '🥕'], weapon: 'SHOVEL',
      lines: ['H 🧛 Good evening. I am Count Carrotula. I bite only tomatoes.', 'H 😔 The village does not believe me. They brought torches.', 'H 🥕 I will prove it. With this shovel.'],
      taunts: ['🧟 Braaains! Or broccoli?', '💀 I have a bone to pick with you!', '👻 Boo! Did it work?', '🔦 Get the vampire!'],
      ouch: ['🪦 Back to bed…', '💀 I fell to pieces…', '👻 I am too dead for this…'],
      road: [
        { go: 12, props: [['🪦', 1.6], ['🌲', 3.2], ['🪦', 1.5]], npc: ['⚰️', '#78350f', '⚰️', 'I am a coffin. Come back at sunrise. I made the bed.'] },
        { fight: 15, props: [['🪦', 1.4], ['🪦', 1.6]], intro: ['🧟 Fresh braaains!', 'H 🥦 Have you tried cauliflower? It LOOKS like a brain!'], waves: [[['basic', 'FISTS', '🧟']], [['basic', 'FISTS', '🧟'], ['basic', 'FISTS', '💀', 0.5]]] },
        { gap: 2.1, kind: 'trash' },
        { fight: 14, up: 1.2, intro: ['💀 I have NO BODY to go dancing with!'], waves: [[['basic', 'SHORT_SWORD', '💀', 0.5], ['ninja', 'FISTS', '👻', 0.6]]] },
        { go: 6, props: [['🌲', 3.4]] },
      ],
    },
    {
      title: 'THE PUMPKIN FIELD', sub: 'Chapter 2 · New weapon: a pitchfork the villagers dropped', look: 'farm', decor: ['🎃', '🌾', '🐦‍⬛'], weapon: 'PITCHFORK',
      lines: ['H 🎃 Mmm, pumpkins. My favourite blood type.', 'H 😰 They have FACES. I do not eat things with faces!'],
      taunts: ['🎃 Trick or TREAT-ment!', '👨‍🌾 He bit my tomato! I saw it!', '🐦‍⬛ Caw! Caw! That is all I know!', '🌾 Hay! Hay you!'],
      ouch: ['🥧 I am a pie now…', '🐦‍⬛ Caw… ching…', '👨‍🌾 My poor turnips…'],
      road: [
        { go: 7, up: -1.2, props: [['🎃', 1.4]] },
        { fight: 16, props: [['🎃', 1.5], ['🌾', 1.6], ['🎃', 1.3]], intro: ['👨‍🌾 You drank my prize tomato DRY!', 'H 😋 Guilty. It was a very good year.'], waves: [[['basic', 'PITCHFORK', '👨‍🌾', 0.5], ['basic', 'FISTS', '🎃']], [['berserker', 'FISTS', '🎃', 0.7], ['scout', 'FISTS', '🐦‍⬛', 0.6, 0.8], ['basic', 'FISTS', '👨‍🌾']]] },
        { hop: [[1.7, 1.1, 2.8], [1.7, 1.1, 2.8], [1.8, 1.1, 2.8]], to: [1.6, 0.5], kind: 'sand' },
        { go: 7, npc: ['👧', '#f43f5e', '🍅', 'I believe you, Mr. Count. Want my tomato? Mum says I must eat it.'] },
      ],
    },
    {
      title: 'THE CASTLE STAIRS', sub: 'Chapter 3 · New weapon: a silver revolver. Four hundred steps…', look: 'castle', decor: ['🦇', '🕯️', '🏰'], weapon: 'LONG_REVOLVER',
      lines: ['H 🏰 Home, sweet home! Why did I build it on a MOUNTAIN?', 'H 🦇 I could turn into a bat. But I am afraid of heights.'],
      taunts: ['🦇 Eek! Squeak! A VAMPIRE!', '🐺 Awooo! I mean: hello!', '🛡️ I am an empty suit! Of ANGER!', '🕷️ Eight legs, four pairs of shoes!'],
      ouch: ['🐺 I need a vet…', '🛡️ Clang…', '🦇 Night night…'],
      road: [
        { go: 6 }, { stairs: 3 },
        { fight: 15, props: [['🕯️', 1.4], ['🗿', 2.2]], intro: ['🐺 No dogs allowed? I LIVE here!', 'H 🦴 Fetch!'], waves: [[['berserker', 'FISTS', '🐺', 0.7], ['scout', 'FISTS', '🦇', 0.6, 0.75]], [['riot', 'IRON_BAR', '🛡️', 0.8, 1.1], ['scout', 'FISTS', '🦇', 0.6, 0.75], ['basic', 'CROSSBOW', '🛡️', 0.5]]] },
        { tower: 4 },
        { fight: 14, intro: ['🛡️ Who polishes me? NOBODY!'], waves: [[['guardian', 'HALBERD', '🛡️', 0.7, 1.15], ['ninja', 'FISTS', '🦇', 0.5]]] },
        { stairs: 2 }, { go: 5 },
      ],
    },
    {
      title: 'THE BAT KITCHEN', sub: 'Chapter 4 · New weapon: a cleaver for vegetables. Honest!', look: 'oven', decor: ['🍲', '🔪', '🧅'], weapon: 'CLEAVER',
      lines: ['H 👨‍🍳 My kitchen! And my cooks are… cooking GARLIC?!', 'H 🤧 I am allergic! Everybody knows I am allergic!'],
      taunts: ['🧅 I will make you CRY!', '👨‍🍳 The soup needs more COUNT!', '🌶️ Too hot for you?', '🔪 Chop chop!'],
      ouch: ['🧅 I have so many layers… of pain…', '🍲 I am in the soup…', '🌶️ I lost my spice…'],
      road: [
        { go: 7, up: -3, props: [['🍲', 1.6]] },
        { fight: 16, thin: [[6, 1.4, 4]], intro: ['👨‍🍳 The Giant Garlic pays better!', 'H 😢 I gave you dental insurance!'], waves: [[['basic', 'FRYING_PAN', '👨‍🍳'], ['basic', 'FISTS', '🧅', 0.6, 0.85]], [['basic', 'CLEAVER', '👨‍🍳', 0.5], ['basic', 'FISTS', '🌶️', 0.5, 0.85], ['basic', 'FISTS', '🧅', 0.6, 0.85]]] },
        { hop: [[1.6, 1, 3], [1.7, -1, 3]], to: [1.6, 0], kind: 'lava' },
        { go: 7, npc: ['🐀', '#6b7280', '👨‍🍳', 'I can cook too. But that is somebody else\'s film.'] },
      ],
    },
    {
      title: 'THE SALAD BAR', sub: 'Final chapter · New weapon: the giant salad fork', look: 'salad', decor: ['🥗', '🍅', '🧄'], weapon: 'TRIDENT',
      lines: ['H 🥗 The holy place. The all-you-can-eat SALAD BAR.', 'H 🤢 It smells of… oh no. Oh NO.'],
      taunts: ['🥦 Eat your greens!', 'B 🧄 BREATHE IN, little Count!', 'B 😤 No vampire touches MY buffet!', 'B 🧄 I am in EVERY dish! EVERY! DISH!'],
      ouch: ['🥗 I am dressed for my funeral…', '🥒 In a pickle…'],
      road: [
        { go: 7, up: -5, props: [['🥬', 1.6]] },
        { gap: 2.1, kind: 'salad' },
        { boss: 26, props: [['🍅', 1.6], ['🥦', 2.2], ['🥕', 1.8]], thin: [[4.5, 1.4, 3.2], [19.5, 1.4, 3.2]], intro: ['B 🧄 I am the GIANT GARLIC! Fear my BREATH!', 'H 🧛 I only want a tomato!', 'B 😡 That is what your GRANDFATHER said!'] },
      ],
    },
  ],
  boss: {
    name: 'THE GIANT GARLIC', face: '🧄', scale: 2.2, hp: 620, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'MACE', gift: 'COMBAT_SHOTGUN', lines: ['B 🤢 GARLIC BREATH, LEVEL TWO!', 'H 🍃 A mint gun! Double fresh!'], helpers: [['basic', 'FISTS', '🥦', 0.4, 0.85], ['basic', 'FISTS', '🥒', 0.4, 0.85]] },
      { at: 0.33, weapon: 'HAMMER', gift: 'MACHINE_GUN', lines: ['B 🧄 I will turn you into GARLIC BREAD!', 'H 🍅 A tomato machine gun. It is so beautiful. I could cry.'], helpers: [['basic', 'FISTS', '🧅', 0.4, 0.85], ['basic', 'FISTS', '🌽', 0.4, 0.85]] },
    ],
    ending: ['B 😵 I am… crushed… garlic…', 'H 🍅 Villagers! Watch! I bite… THE TOMATO!', 'H 🎉 They clap! They love me!', 'B 🧓 Count… a tomato is a FRUIT.', 'H 😱 I HAVE BEEN LIVING A LIE!'],
  },
});
