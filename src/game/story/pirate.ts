import { buildStory } from './road';

/** Story 8: tiny pirates took over the bathtub. */
export const PIRATE = buildStory({
  id: 'pirate', map: 'pirate', name: 'Pirates of the Bathtub', blurb: 'Story 8: bathtub sea, soap iceberg, drain whirlpool, shampoo island and the ghost ship.', y: 6,
  chapters: [
    {
      title: 'THE BATHTUB SEA', sub: 'Chapter 1 · Weapon: a toothbrush sabre', look: 'bath', decor: ['⛵', '🫧', '🦆'], weapon: 'SABRE',
      lines: ['H 🛁 I only wanted a bath. Why is there a PIRATE FLAG?', 'H 🤏 And why am I so small?! I stayed in too long!', 'H 🪥 Fine. Arrr. I have a toothbrush.'],
      taunts: ['🏴‍☠️ Arrr! Hand over the shampoo!', '🦜 Polly wants a SPONGE!', '🧔 I have not washed since 1720!', '🐟 Splash fight!'],
      ouch: ['🌊 Man overboard…', '🦜 Squawk… bye…', '🧼 Clean at last…'],
      road: [
        { go: 11, props: [['🧴', 2.4], ['🪣', 1.6]], npc: ['🧜', '#06b6d4', '🧜', 'I am a mermaid. This tub was quiet before the pirates.'] },
        { fight: 15, intro: ['🏴‍☠️ This is OUR tub! Yo-ho-ho!', 'H 🛁 I PAY the water bill!'], waves: [[['basic', 'FISTS', '🏴‍☠️']], [['basic', 'SABRE', '🧔', 0.5], ['scout', 'FISTS', '🦜', 0.6, 0.75]]] },
        { hop: [[1.8, 1, 3], [1.8, -1, 3], [1.8, 1, 3]], to: [1.8, -1], kind: 'water' },
        { fight: 14, intro: ['🧔 Walk the plank! We sawed it ourselves!'], waves: [[['basic', 'FLINTLOCK', '🏴‍☠️', 0.5], ['berserker', 'FISTS', '🧔', 0.7]]] },
        { gap: 2.1, kind: 'water' }, { go: 6 },
      ],
    },
    {
      title: 'THE SOAP ICEBERG', sub: 'Chapter 2 · New weapon: a harpoon. Careful: everything is slippery!', look: 'ice', decor: ['🧼', '🐧', '❄️'], weapon: 'TRIDENT', grip: 0.4,
      lines: ['H 🧼 An iceberg made of SOAP!', 'H ⛸️ Whoa! I cannot stop! I CANNOT STOP!'],
      taunts: ['🐧 Slide to the left!', '🧊 Chill out!', '⛸️ Nine point five for style!', '🐻‍❄️ I am a POLAR opposite!'],
      ouch: ['🐧 I slipped…', '🧊 I am melting…', '⛸️ Zero points…'],
      road: [
        { go: 7 },
        { stairs: 3 },
        { fight: 15, intro: ['🐧 Dress code: tuxedo!', 'H 🩳 I am in my swimming trunks.'], waves: [[['scout', 'FISTS', '🐧', 0.7, 0.8], ['scout', 'FISTS', '🐧', 0.7, 0.8]], [['basic', 'SPEAR', '🧊', 0.5], ['heavy', 'FISTS', '🐻‍❄️', 0.8, 1.3]]] },
        { stairs: 3 },
        { go: 8, props: [['⛄', 2]], npc: ['⛄', '#e2e8f0', '🥶', 'The top of the soap! Few have made it. Most slipped.'] },
      ],
    },
    {
      title: 'THE DRAIN WHIRLPOOL', sub: 'Chapter 3 · New weapon: a flintlock. The water pulls you BACK!', look: 'sewer', decor: ['🌀', '💇', '🐙'], weapon: 'HAND_CANNON', wind: -1.2,
      lines: ['H 🌀 I slid down and now I am in the DRAIN!', 'H 💇 So much hair. SO MUCH HAIR.'],
      taunts: ['💇 I am the hairball of DOOM!', '🐙 Eight arms, no hugs!', '🦀 I walk sideways and I hit SIDEWAYS!', '🌀 Round and round!'],
      ouch: ['💇 I need conditioner…', '🦀 Shell shock…', '🐙 Tentacle… tired…'],
      road: [
        { go: 8, up: -9 },
        { fight: 15, roof: 7, intro: ['💇 I am nine years of your HAIR!', 'H 🤮 I should have cleaned the drain.'], waves: [[['basic', 'FISTS', '💇'], ['basic', 'FISTS', '🦀', 0.6, 0.85]], [['heavy', 'FISTS', '🐙', 0.8, 1.3], ['basic', 'PISTOL', '🏴‍☠️', 0.5]]] },
        { gap: 1.3, kind: 'slime' }, { go: 5 }, { gap: 1.3, kind: 'slime' },
        { fight: 14, intro: ['🦀 Snip snap, sailor!'], waves: [[['guardian', 'FISTS', '🦀', 0.7, 1.1], ['scout', 'KITCHEN_KNIFE', '🐀', 0.6, 0.8]]] },
        { go: 5 }, { ladder: 7 },
      ],
    },
    {
      title: 'SHAMPOO ISLAND', sub: 'Chapter 4 · New weapon: the captain\'s blunderbuss', look: 'beach', decor: ['🏝️', '🧴', '💰'], weapon: 'BLUNDERBUSS',
      lines: ['H 🏝️ An island! With palm trees! Made of toothbrushes!', 'H 💰 X marks the spot. It says "NO MORE TEARS".'],
      taunts: ['🦜 Pieces of eight! Slices of cake!', '🐒 I am the captain\'s accountant!', '💰 It is MY treasure!', '🥥 Coconut to the FACE!'],
      ouch: ['💀 Davy Jones, here I come…', '🥥 I cracked…', '🐒 I resign…'],
      road: [
        { go: 9, props: [['🌴', 3.2], ['💰', 1.4]] },
        { fight: 16, props: [['🌴', 3.4], ['🛖', 2.8]], intro: ['🐒 You owe the captain nine bananas!', 'H 🍌 I do not even like bananas!', '🐒 HE SAID WHAT?!'], waves: [[['ninja', 'FISTS', '🐒', 0.6], ['basic', 'FLINTLOCK', '🏴‍☠️', 0.5]], [['basic', 'SABRE', '🧔'], ['ninja', 'FISTS', '🐒', 0.6], ['basic', 'SABRE', '🏴‍☠️', 0.5]]] },
        { tower: 4 },
        { go: 5 },
        { hop: [[1.8, 1, 3], [1.8, 0, 3]], to: [1.8, -1], kind: 'water' },
        { go: 7, npc: ['🧞', '#7c3aed', '🧴', 'I live in the shampoo bottle. You have three rinses.'] },
      ],
    },
    {
      title: 'THE GHOST SHIP', sub: 'Final chapter · New weapon: the anchor', look: 'night', decor: ['👻', '🏴‍☠️', '🦆'], weapon: 'HAMMER',
      lines: ['H 👻 A ghost ship. It is made of an old shoebox.', 'H ⚓ This anchor is mine now. My back hurts already.'],
      taunts: ['👻 Boo! Boo-hoo!', 'B 🦆 QUACK, ye scurvy sponge!', 'B 🏴‍☠️ I float! I ALWAYS float!', 'B 😡 Squeeze me and I SQUEAK! Then I ATTACK!'],
      ouch: ['👻 I am dead. Again…', '💀 No body told me…'],
      road: [
        { go: 9, up: -3, props: [['⚓', 1.8], ['🛢️', 1.6]] },
        { boss: 26, props: [['🛢️', 1.6], ['🏴‍☠️', 2], ['🛢️', 1.6]], thin: [[4.5, 1.4, 3.2], [19.5, 1.4, 3.2]], intro: ['B 🦆 I be CAPTAIN RUBBER DUCK! Terror of the seven tubs!', 'H 😳 I have had you since I was THREE!', 'B 😭 And you left me on the SHELF! For TWENTY YEARS! QUACK!'] },
      ],
    },
  ],
  boss: {
    name: 'CAPTAIN RUBBER DUCK', face: '🦆', scale: 2.1, hp: 620, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'SABRE', gift: 'HAND_MORTAR', lines: ['B 🏴‍☠️ Bring me my sword! And a TOWEL!', 'H 💣 A ship cannon! It says "bath bombs only".'], helpers: [['basic', 'FISTS', '👻', 0.4], ['basic', 'FISTS', '🐥', 0.4, 0.7]] },
      { at: 0.33, weapon: 'HAMMER', gift: 'DRUM_SHOTGUN', lines: ['B 😤 SQUEEEEAK! Now I am ANGRY!', 'H 🧼 Full power shampoo gun. NO conditioner.'], helpers: [['basic', 'FISTS', '🐥', 0.4, 0.7], ['basic', 'FISTS', '🐥', 0.4, 0.7]] },
    ],
    ending: ['B 😢 Squeak… I only wanted… to play…', 'H 🥹 Oh, Captain. I missed you too.', 'H 🛁 Come. Bath time. Like the old days.', 'B 🦆 …really? QUACK!', 'H 😱 Wait. WHO PULLED THE PLUG?!'],
  },
});
