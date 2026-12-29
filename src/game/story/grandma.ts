import { buildStory } from './road';

/** Story 4: grandma flew to space to return a sweater. Up the rocket and out to the wool planet. */
export const GRANDMA = buildStory({
  id: 'grandma', map: 'grandma', name: 'Grandma Goes to Space', blurb: 'Story 4: garden, rocket, space station, cookie moon and the wool planet.', y: 6,
  chapters: [
    {
      title: 'GRANDMA\'S GARDEN', sub: 'Chapter 1 · Weapon: a garden shovel', look: 'farm', decor: ['🌻', '🦋', '🚀'], weapon: 'SHOVEL',
      lines: ['H 📝 "Gone to space. Soup is in the fridge. Kisses, Grandma."', 'H 😨 She is 84! She cannot even park!', 'H 🚀 At least she took the big rocket. I take the small… oh.'],
      taunts: ['🍄 Off the lawn!', '🐌 I am coming for you! Slowly!', '🧙 Gnomes never sleep!', '🐝 Bzzz off!'],
      ouch: ['🪦 Plant me somewhere nice…', '🥕 I am mashed…', '🐌 That was… too fast…'],
      road: [
        { go: 13, props: [['🏡', 3.6], ['🌻', 1.8], ['🌳', 3.2]], npc: ['👴', '#16a34a', '🧶', 'She went to return a sweater. The shop is on another planet.'] },
        { fight: 15, intro: ['🧙 We gnomes guard this garden since 1974!', 'H 😅 I always thought you were plastic.'], waves: [[['basic', 'FISTS', '🧙', 0.6, 0.75]], [['basic', 'SHOVEL', '🧙', 0.5, 0.75], ['basic', 'FISTS', '🧙', 0.6, 0.75]]] },
        { gap: 2, kind: 'water' },
        { fight: 14, up: 1, intro: ['🐌 I waited three weeks to get here!'], waves: [[['heavy', 'FISTS', '🐌', 0.8, 1.2], ['scout', 'FISTS', '🐝', 0.5, 0.75]]] },
        { go: 6, props: [['🚀', 3.6]] },
        { ladder: 6 },
      ],
    },
    {
      title: 'INSIDE THE ROCKET', sub: 'Chapter 2 · New weapon: a knitting needle. A LONG one.', look: 'pipes', decor: ['🔧', '⭐'], weapon: 'SPEAR',
      lines: ['H 🚀 Ten… nine… why did it skip to ONE?!', 'H 🧶 She left her knitting needles. Pointy!'],
      taunts: ['🤖 Tickets, please!', '🛠️ Do not touch the red button!', '🐹 I am the engine! Run, run!', '🔴 Who touched the red button?!'],
      ouch: ['🤖 Rebooting… never…', '🐹 I quit the wheel…', '🔩 A screw is loose…'],
      road: [
        { go: 6, props: [['🧯', 1.2]] },
        { tower: 4 },
        { fight: 14, intro: ['🤖 No ticket, no space!', 'H 👵 I am the grandchild!', '🤖 That is what they ALL say.'], waves: [[['basic', 'FISTS', '🤖'], ['basic', 'WRENCH', '🛠️']], [['scout', 'FISTS', '🐹', 0.6, 0.75], ['scout', 'FISTS', '🐹', 0.6, 0.75], ['riot', 'FISTS', '🤖', 0.7]]] },
        { tower: 4 },
        { go: 6, npc: ['🐹', '#d97706', '🎡', 'The rocket has hamster power. My cousin is the brakes.'] },
      ],
    },
    {
      title: 'THE SPACE STATION', sub: 'Chapter 3 · New weapon: a laser. Pew pew!', look: 'station', decor: ['🛰️', '🪐', '👵'], weapon: 'LASER_SMG', gravity: 0.6,
      lines: ['H 👨‍🚀 Space! It is big. And it has a gift shop.', 'H 🔫 "Free laser with every postcard." Deal.'],
      taunts: ['👽 Give us the cookie recipe!', '🛸 We come in peace! Now hold still!', '👾 One cup of sugar or your life!', '🍪 Chewy or crunchy?! ANSWER!'],
      ouch: ['👽 I only wanted… one cookie…', '👾 Game over…', '🛸 I am illegally parked…'],
      road: [
        { go: 8, up: -1, props: [['🛰️', 2]] },
        { fight: 16, roof: 8, intro: ['👽 Your grandma has the secret of the COOKIE!', 'H 🍪 It is butter. The secret is always butter.'], waves: [[['basic', 'FISTS', '👽'], ['basic', 'RAY_GUN', '👽', 0.5]], [['basic', 'FISTS', '👾'], ['basic', 'LASER_KNIFE', '👽', 0.6], ['basic', 'FISTS', '👾']]] },
        { hop: [[2, 1.6, 2.8], [2.2, 1.6, 2.8], [2.2, -1, 2.8]], to: [2, 0], kind: 'void' },
        { fight: 15, intro: ['👾 She made us wear SWEATERS! They ITCH!'], waves: [[['heavy', 'FISTS', '👾', 0.9, 1.3], ['basic', 'PISTOL', '👽', 0.6]]] },
        { go: 5, npc: ['👨‍🚀', '#e2e8f0', '🧣', 'She was here. She fixed the station and gave me a scarf.'] },
      ],
    },
    {
      title: 'THE COOKIE MOON', sub: 'Chapter 4 · New weapon: a cookie cannon. Jump high!', look: 'moon', decor: ['🍪', '🥛'], weapon: 'GRENADE_LAUNCHER', gravity: 0.4,
      lines: ['H 🍪 Grandma baked a MOON?!', 'H 💥 And her cookies are as hard as I remember. Fire!'],
      taunts: ['🍪 Bite me! No, wait!', '🥛 I am here for the dunk!', '🐜 Four billion ants cannot be wrong!', '👽 More crumbs! MORE!'],
      ouch: ['🍪 That is how I crumble…', '🥛 I am spilled…', '🐜 Tell the queen…'],
      road: [
        { go: 7, up: -3 },
        { hop: [[2, 2.4, 3], [-2, 2.4, 3], [2, 2.4, 3], [2.2, 2.2, 3]], to: [2, 1], kind: 'cheese' },
        { fight: 16, intro: ['🍪 I am one tough cookie!', 'H 🥛 I brought milk.'], waves: [[['basic', 'FISTS', '🍪'], ['basic', 'FISTS', '🍪']], [['basic', 'FISTS', '🥛'], ['scout', 'FISTS', '🐜', 0.6, 0.75], ['heavy', 'FISTS', '🍪', 0.7, 1.25]]] },
        { hop: [[2.2, 2, 3], [2.2, -2, 3]], to: [2, -2], kind: 'cheese' },
        { go: 6, props: [['🥛', 1.8]] },
      ],
    },
    {
      title: 'THE WOOL PLANET', sub: 'Final chapter · New weapon: the scissor sword', look: 'wool', decor: ['🧶', '🐑', '🧵'], weapon: 'LASER_SWORD',
      lines: ['H 🐑 A planet of wool. The sheep look nervous.', 'H 👵 GRANDMA! Dinner is getting cold!'],
      taunts: ['🐑 Baaaad idea!', 'B 🦑 Knit one! Purl two! CRUSH THREE!', 'B 🧶 You will be a lovely pair of MITTENS!', 'B 😤 She said my stitches are UNEVEN!'],
      ouch: ['🐑 Baa… bye…', '🧶 I unravel…'],
      road: [
        { go: 10, up: -4, props: [['🐑', 1.8], ['🧶', 1.8]], npc: ['👵', '#db2777', '🧶', 'Hello, dear! He will not take the sweater back. Be polite. Then hit him.'] },
        { boss: 26, props: [['🧶', 2.4], ['🐑', 1.8], ['🧶', 2.4]], thin: [[4.5, 1.4, 3.2], [19, 1.4, 3.2]], intro: ['B 🦑 I am the KNITTING KRAKEN! NO REFUNDS!', 'H 🧾 She has the receipt!', 'B 😱 …NOT THE RECEIPT! ATTACK!'] },
      ],
    },
  ],
  boss: {
    name: 'THE KNITTING KRAKEN', face: '🦑', scale: 2.1, hp: 640, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'TRIDENT', gift: 'PLASMA_RIFLE', lines: ['B 😡 EIGHT needles! At the SAME TIME!', 'H 👵 Grandma threw me something from her handbag. It is PLASMA.'], helpers: [['basic', 'FISTS', '🐑', 0.4, 0.85], ['basic', 'FISTS', '🐑', 0.4, 0.85]] },
      { at: 0.33, weapon: 'HALBERD', gift: 'MINIGUN', lines: ['B 🤬 I will knit your COFFIN! In BEIGE!', 'H 👜 What ELSE is in that handbag?!'], helpers: [['basic', 'FISTS', '👽', 0.4], ['basic', 'FISTS', '🐑', 0.4, 0.85]] },
    ],
    ending: ['B 🏳️ Fine! Full refund! Take it!', 'H 👵 Well done! Now home, before the soup gets cold.', 'H 🥰 I missed you, Grandma. How much was the sweater?', 'B 🦑 Four dollars.', 'H 😳 We crossed the GALAXY for FOUR DOLLARS?!'],
  },
});
