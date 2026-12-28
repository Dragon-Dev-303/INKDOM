import { buildStory } from './road';

/** Story 5: why the chicken crossed the road. The answer has rockets. */
export const CHICKEN = buildStory({
  id: 'chicken', map: 'chicken', name: 'Why the Chicken Crossed', blurb: 'Story 5: farm, motorway, wind tunnel, truck stop and the egg volcano.', y: 6,
  chapters: [
    {
      title: 'THE FARM', sub: 'Chapter 1 · Weapon: a pitchfork', look: 'farm', decor: ['🐔', '🌽', '❓'], weapon: 'PITCHFORK',
      lines: ['H 🐔 Bawk. I mean: hello. I am a chicken. In a human costume.', 'H 🥚 Somebody took my egg to the OTHER SIDE of the road.', 'H 😤 Everybody asks why I crossed. Watch closely.'],
      taunts: ['🐷 Oink! That means NO!', '🐮 Moo-ve back!', '🐑 Baa! Humbug!', '🌽 I am all ears!'],
      ouch: ['🥓 Not the bacon…', '🐮 Udder defeat…', '🌽 Popped…'],
      road: [
        { go: 12, props: [['🏚️', 3.6], ['🚜', 2.4], ['🌾', 1.6]], npc: ['👨‍🌾', '#2563eb', '🤨', 'A talking chicken? Third one today.'] },
        { fight: 15, intro: ['🐷 Nobody leaves the farm! It is in the CONTRACT!', 'H 🐔 I signed it with my foot!'], waves: [[['basic', 'FISTS', '🐷']], [['basic', 'FISTS', '🐑'], ['basic', 'SHOVEL', '🐷', 0.5]]] },
        { gap: 2, kind: 'sand' }, { go: 6, up: 1.2, props: [['🌽', 2]] },
        { fight: 14, up: -1.2, intro: ['🐮 You shall not graze!'], waves: [[['heavy', 'FISTS', '🐮', 0.9, 1.3], ['scout', 'FISTS', '🐭', 0.6, 0.75]]] },
        { stairs: 2 }, { go: 5, props: [['🚏', 2]] },
      ],
    },
    {
      title: 'THE ROAD', sub: 'Chapter 2 · New weapon: a "borrowed" stop sign. Jump from bridge to bridge!', look: 'motorway', decor: ['🚦', '🚧', '❓'], weapon: 'HALBERD',
      lines: ['H 🛣️ There it is. THE ROAD.', 'H 🛑 This stop sign is mine now. Stop asking why.'],
      taunts: ['👮 Do you have a licence to cluck?', '🚧 Road closed! FOREVER!', '🦝 I own this lane!', '🚓 Pull over, poultry!'],
      ouch: ['🚑 Call me… an ambulance…', '🛞 I am flat…', '🚧 Under construction…'],
      road: [
        { go: 7 },
        { hop: [[1.8, 1, 3], [1.9, 0, 3], [1.9, 1, 3], [1.9, -1, 3]], to: [1.8, 0], kind: 'cars' },
        { fight: 15, props: [['🚧', 1.4], ['🚦', 2]], intro: ['👮 Why did you cross the road?', 'H 🐔 I am HALFWAY! Ask me later!'], waves: [[['basic', 'FISTS', '👮'], ['basic', 'PISTOL', '👮', 0.5]], [['riot', 'IRON_BAR', '🚧', 0.7], ['scout', 'FISTS', '🦝', 0.6, 0.85]]] },
        { hop: [[1.8, 1.1, 2.8], [1.8, 1.1, 2.8], [1.9, -1.2, 2.8], [1.9, -1, 2.8]], to: [1.8, 0], kind: 'cars' },
        { go: 7, npc: ['🦔', '#78716c', '😰', 'I have waited here since 1987. You go first.'] },
      ],
    },
    {
      title: 'THE WIND TUNNEL', sub: 'Chapter 3 · New weapon: a shotgun. The wind blows AGAINST you!', look: 'clouds', decor: ['🌬️', '🪁', '🍃'], weapon: 'PUMP_SHOTGUN', wind: -1.5,
      lines: ['H 🌬️ Whoa! This wind wants me back on the farm!', 'H 🪶 I just lost three feathers and my dignity.'],
      taunts: ['🪁 Go with the flow!', '🦅 Real birds can FLY!', '🎈 I am full of hot air!', '🌪️ You spin me right round!'],
      ouch: ['🎈 Pfffffft…', '🪁 My string…', '🦅 I need a new wing…'],
      road: [
        { go: 9, up: 1 },
        { fight: 16, intro: ['🦅 A bird that WALKS! Hahaha!', 'H 😠 I am more of a ground specialist.'], waves: [[['ninja', 'FISTS', '🦅', 0.6], ['basic', 'FISTS', '🎈', 0.5, 0.9]], [['ninja', 'FISTS', '🦆', 0.6], ['basic', 'FISTS', '🪁'], ['ninja', 'SHORT_SWORD', '🦅', 0.5]]] },
        { stairs: 3 },
        { gap: 1.2, kind: 'void' },
        { fight: 14, intro: ['🎈 Prepare to be blown away!'], waves: [[['berserker', 'FISTS', '🌪️', 0.7], ['basic', 'SMG', '🎈', 0.5]]] },
        { go: 6, npc: ['🦉', '#a16207', '🌬️', 'Who turned on the fan? WHO?'] },
      ],
    },
    {
      title: 'THE LAST TRUCK STOP', sub: 'Chapter 4 · New weapon: the answer. It is a rocket launcher.', look: 'desert', decor: ['🌮', '⛽'], weapon: 'ROCKET',
      lines: ['H 🚀 "Free rockets with every taco." I love this place.', 'H 🌮 I ate the taco. Now BOOM.'],
      taunts: ['🌮 It is Taco FIGHT-day!', '🦊 Dinner walks in by itself!', '🍟 Do you want fries with that?', '🧂 I am so salty!'],
      ouch: ['🌮 I fall apart…', '🦊 I turn vegetarian…', '🍟 I am toast. No, fries…'],
      road: [
        { go: 9, up: -4, props: [['⛽', 2.2], ['🌵', 2.2]] },
        { fight: 18, props: [['🚚', 2.8], ['🌵', 2.4]], intro: ['🦊 Hello, dinner. Would you like some sauce?', 'H 🚀 Only if it is EXPLOSIVE.'], waves: [[['scout', 'FISTS', '🦊'], ['basic', 'FISTS', '🌮']], [['heavy', 'FISTS', '🍔', 0.8, 1.3], ['basic', 'PISTOL', '🍟', 0.5], ['scout', 'FISTS', '🦊', 0.7]]] },
        { gap: 2.1, kind: 'sand' },
        { go: 7, npc: ['🐢', '#15803d', '🥱', 'I crossed it too. Nobody makes jokes about ME.'] },
        { ladder: 6 },
      ],
    },
    {
      title: 'EGG VOLCANO', sub: 'Final chapter · New weapon: a very big whisk', look: 'oven', decor: ['🍳', '🥚', '🍗'], weapon: 'MACE',
      lines: ['H 🌋 A volcano that cooks eggs. MY egg is in there!', 'H 🐔 Hold on, Junior! Mama is coming! Or papa. It is complicated.'],
      taunts: ['🍗 Join the bucket!', 'B 🎖️ Eleven herbs! ZERO mercy!', 'B 🍗 I will make you a COMBO MEAL!', 'B 🧂 You need more SEASONING!'],
      ouch: ['🍗 Finger… licking… gone…', '🧈 I am melting…'],
      road: [
        { go: 7, props: [['🥚', 1.4]] },
        { hop: [[1.7, 1, 3], [1.7, 1, 3]], to: [1.6, -1], kind: 'lava' },
        { boss: 26, props: [['🍳', 2.2], ['🥚', 1.6], ['🔥', 2]], thin: [[4, 1.4, 3], [20, 1.4, 3]], intro: ['B 🎖️ I am COLONEL DRUMSTICK! Why did you cross the road?!', 'H 🐔 To kick your BUCKET!', 'B 😮 …that is actually a good answer.'] },
      ],
    },
  ],
  boss: {
    name: 'COLONEL DRUMSTICK', face: '🍗', scale: 2, hp: 620, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'SPIKED_BAT', gift: 'TWIN_ROCKET', lines: ['B 😡 Bring me the EXTRA CRISPY bat!', 'H 🚀 TWO rockets?! It is not even my birthday!'], helpers: [['basic', 'FISTS', '🍟', 0.4, 0.85], ['basic', 'FISTS', '🌭', 0.4, 0.85]] },
      { at: 0.33, weapon: 'MACE', gift: 'GOLDEN_GUN', lines: ['B 🤬 Now you get the FAMILY SIZE beating!', 'H 🥇 The golden egg… it was a GUN all along!'], helpers: [['basic', 'FISTS', '🍔', 0.4], ['basic', 'FISTS', '🍟', 0.4, 0.85]] },
    ],
    ending: ['B 🏳️ I surrender… I will sell salad…', 'H 🥚 My egg! Safe and warm!', 'H 🐣 It is hatching! Say something, Junior!', 'B 🐣 …why did we cross the road?', 'H 🤦 Oh no. It is hereditary.'],
  },
});
