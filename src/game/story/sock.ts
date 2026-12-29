import { buildStory } from './road';

/** Story 3: one sock is missing, and the washing machine is the door to a kingdom of single socks. */
export const SOCK = buildStory({
  id: 'sock', map: 'sock', name: 'The Lost Sock', blurb: 'Story 3: laundry room, pipes, bubble falls, sock city and the spin cycle.', y: 14,
  chapters: [
    {
      title: 'THE LAUNDRY ROOM', sub: 'Chapter 1 · Weapon: a wooden spoon… no, an iron bar', look: 'home', decor: ['🧦', '🧺', '👕'], weapon: 'IRON_BAR',
      lines: ['H 🧦 Left sock: here. Right sock: GONE.', 'H 🤔 This is number 47 this year.', 'H 😠 Washing machine… open your mouth.'],
      taunts: ['👕 You never iron me!', '🧺 Dirty fighter!', '👖 I shrank because of YOU!', '🧷 Pointy end first!'],
      ouch: ['🧼 I feel clean…', '👚 I am folding…', '🪡 Torn!'],
      road: [
        { go: 12, props: [['🧺', 1.8], ['🪣', 1.3], ['🧹', 2]], npc: ['👵', '#7c3aed', '🧦', 'The machine eats socks, dear. It is very well fed.'] },
        { fight: 15, intro: ['👖 You washed me at 90 degrees!', 'H 😬 You were a men\'s XL. Now you are cute.'], waves: [[['basic', 'FISTS', '👕']], [['basic', 'FISTS', '👖', 0.6, 0.8], ['basic', 'FISTS', '👚']]] },
        { stairs: 1 },
        { fight: 14, props: [['🧴', 1.2]], intro: ['🧥 Nobody leaves without a dry-clean ticket!'], waves: [[['heavy', 'FISTS', '🧥', 0.8, 1.25], ['scout', 'FISTS', '🩲', 0.6, 0.8]]] },
        { go: 5, props: [['🫧', 1.6]] },
      ],
    },
    {
      title: 'DOWN THE PIPES', sub: 'Chapter 2 · New weapon: a plumber\'s wrench', look: 'pipes', decor: ['🔧', '💧'], weapon: 'WRENCH',
      lines: ['H 🌀 Aaaaah! I am in the PIPES!', 'H 🔧 A wrench. Righty tighty, lefty… fighty.'],
      taunts: ['💧 Drip! Drip! DRIP!', '🧵 I am the lint king!', '🪙 I found your coins. MY coins!', '🐙 Eight arms, zero socks!'],
      ouch: ['💦 Down the drain…', '🧶 I came undone…', '🪙 Take the coins…'],
      road: [
        { go: 7, up: -8, props: [['🪙', 0.8]] },
        { fight: 14, roof: 6.5, intro: ['🧵 I am made of pocket fluff and RAGE!', 'H 🤧 Achoo! Sorry. Dust.'], waves: [[['basic', 'FISTS', '🧵'], ['scout', 'FISTS', '🪙', 0.6, 0.8]], [['basic', 'CROWBAR', '🧵'], ['basic', 'FISTS', '💧']]] },
        { gap: 2.2, kind: 'water' }, { go: 5, up: -1.2 }, { gap: 2.2, up: 1.2, kind: 'water' },
        { fight: 14, intro: ['🐙 I lost EIGHT socks! EIGHT!', 'H 😢 I feel your pain. Eight times.'], waves: [[['heavy', 'FISTS', '🐙', 1, 1.3], ['basic', 'FISTS', '💧', 0.5]]] },
        { go: 6, npc: ['👨‍🔧', '#dc2626', '🔧', 'I am a plumber. I am NOT that plumber. Move along.'] },
        { ladder: 6 },
      ],
    },
    {
      title: 'BUBBLE FALLS', sub: 'Chapter 3 · New weapon: a soap pistol. Bubbles carry you: jump high!', look: 'bath', decor: ['🫧', '🧼'], weapon: 'MACHINE_PISTOL', gravity: 0.45,
      lines: ['H 🫧 Everything is bubbles. I am as light as a sock!', 'H 🧼 This gun shoots soap. Cleanest fight ever.'],
      taunts: ['🫧 Blub blub! That is an insult!', '🧽 I will scrub you!', '🦆 Quack! Wrong story, sorry!', '🧴 For silky smooth DEFEAT!'],
      ouch: ['🫧 Pop!', '🧽 All squeezed out…', '🧼 I slipped…'],
      road: [
        { go: 8, props: [['🧽', 1.4]] },
        { hop: [[2, 2, 3], [2, 2.2, 3], [-2, 2.2, 3], [2, 2.2, 3]], to: [2, 1], kind: 'water' },
        { fight: 14, intro: ['🧽 Stop! You are 40% dirt!', 'H 😤 I showered on Friday!'], waves: [[['basic', 'FISTS', '🧽'], ['basic', 'PISTOL', '🫧', 0.5, 0.9]], [['basic', 'FISTS', '🧴'], ['ninja', 'FISTS', '🫧', 0.5], ['basic', 'FISTS', '🧽']]] },
        { hop: [[2, 1.6, 2.8], [2, 1.6, 2.8]], to: [2, -2], kind: 'water' },
        { go: 6, npc: ['🐟', '#0ea5e9', '🫧', 'I am a goldfish. I have been here for… hello! I am a goldfish.'] },
      ],
    },
    {
      title: 'SOCK CITY', sub: 'Chapter 4 · New weapon: the clothes-peg blaster', look: 'wool', decor: ['🧦', '🧤', '🧣'], weapon: 'BURST_RIFLE',
      lines: ['H 😲 Thousands of single socks! They have a CITY!', 'H 🧦 They have a mayor. He is argyle.'],
      taunts: ['🧦 We LEFT you! Because we are LEFT socks!', '🧤 Talk to the hand!', '🧣 I will wrap this up!', '👃 At least we do not smell. Much.'],
      ouch: ['🧦 I have a hole…', '🧵 I am hanging by a thread…', '🧤 That was… uncalled for…'],
      road: [
        { go: 9, up: -5, props: [['🏘️', 3], ['🧦', 1.4]], npc: ['🧦', '#f59e0b', '👑', 'Your sock? It is happy here. It married a mitten.'] },
        { fight: 16, props: [['🏬', 3.4], ['🎪', 3]], intro: ['🧦 Humans wear us with SANDALS! Revenge!', 'H 😳 That was my dad!'], waves: [[['basic', 'FISTS', '🧦'], ['basic', 'SMG', '🧦', 0.5]], [['berserker', 'FISTS', '🧤', 0.7], ['basic', 'LEVER_RIFLE', '🧣', 0.5], ['basic', 'FISTS', '🧦']]] },
        { tower: 4 },
        { fight: 15, intro: ['🧤 High five! With a FIST!'], waves: [[['guardian', 'FISTS', '🧤', 0.8, 1.2], ['scout', 'SMG', '🧦', 0.6, 0.85]]] },
        { gap: 2.2, kind: 'wool' }, { go: 6 },
      ],
    },
    {
      title: 'THE SPIN CYCLE', sub: 'Final chapter · New weapon: grandma\'s golden scissors', look: 'station', decor: ['🌀', '🧦'], weapon: 'GREATSWORD',
      lines: ['H 🌀 It is hot. It is loud. It is spinning.', 'H 👀 There! My sock! In its TEETH!'],
      taunts: ['🧦 All hail the hot one!', 'B 🌀 I will tumble you on HIGH!', 'B 🔥 You will come out two sizes SMALLER!', 'B 🧦 Socks are my favourite SNACK!'],
      ouch: ['🧦 Free… at last…', '🧤 Thank you… ouch…'],
      road: [
        { go: 9, up: -4, props: [['🧺', 2], ['⚠️', 1.4]] },
        { boss: 26, props: [['🧺', 2], ['🧦', 1.6], ['🧺', 2]], thin: [[5, 1.4, 3.4], [19, 1.4, 3.4]], intro: ['B 🌀 I am THE TUMBLE DRYER! I ate 10,000 socks!', 'H 😠 One of them was MINE!', 'B 😋 The blue one with the ducks? Delicious.'] },
      ],
    },
  ],
  boss: {
    name: 'THE TUMBLE DRYER', face: '🌀', scale: 2.1, hp: 620, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'IRON_BAR', gift: 'FREEZE_SHOTGUN', lines: ['B 🔥 HEAT LEVEL: VOLCANO!', 'H 🧊 A cold-wash cannon! 30 degrees, you monster!'], helpers: [['basic', 'FISTS', '👕', 0.4, 0.85], ['basic', 'FISTS', '🧦', 0.4, 0.8]] },
      { at: 0.33, weapon: 'HAMMER', gift: 'ROTARY_CANNON', lines: ['B 😡 SPIN! SPIN! SPIIIIN!', 'H 🌀 Two can play the spinning game!'], helpers: [['basic', 'FISTS', '🧤', 0.4, 0.85], ['berserker', 'FISTS', '👖', 0.35]] },
    ],
    ending: ['B 🔔 Ding. Cycle… complete…', 'H 🥹 My sock! We are a pair again!', 'H 🧦 I will never lose you…', 'H 😐 …where is the LEFT one?', 'H 😭 I LEFT IT AT HOME IN THE MACHINE!'],
  },
});
