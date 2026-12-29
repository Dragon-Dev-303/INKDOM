import { buildStory } from './road';

/** Story 6: the internet is gone and a dragon ate the password. */
export const WIFI = buildStory({
  id: 'wifi', map: 'wifi', name: 'Quest for the Wi-Fi', blurb: 'Story 6: living room, cable jungle, cloud city, spam swamp and the server dungeon.', y: 5,
  chapters: [
    {
      title: 'THE LIVING ROOM', sub: 'Chapter 1 · Weapon: an old guitar you never learned to play', look: 'home', decor: ['📶', '📺', '🎮'], weapon: 'GUITAR',
      lines: ['H 😱 No Wi-Fi. NO WI-FI!', 'H 📺 The film stopped at 99%. NINETY-NINE!', 'H 🎸 I will find the internet. With music. And violence.'],
      taunts: ['📺 Are you still watching?', '🐶 The dinosaur game is all you have!', '🔌 Have you tried turning it off?', '🛋️ Sit back down!'],
      ouch: ['📴 Switching off…', '🔇 Muted…', '🛋️ I need a cushion…'],
      road: [
        { go: 12, props: [['🛋️', 2.6], ['📺', 1.8], ['🪴', 1.8]], npc: ['👧', '#ec4899', '📵', 'I talked to Mum for ten minutes. She seems nice.'] },
        { fight: 15, intro: ['📺 Are you still watching?', 'H 😡 I was! Until YOU stopped!'], waves: [[['basic', 'FISTS', '📺']], [['basic', 'FISTS', '🎮'], ['scout', 'FISTS', '🖱️', 0.6, 0.75]]] },
        { stairs: 2 },
        { fight: 13, intro: ['🛋️ Nobody gets up from ME!'], waves: [[['heavy', 'FISTS', '🛋️', 0.8, 1.3], ['basic', 'FISTS', '🔌', 0.5]]] },
        { go: 5, props: [['🔌', 1.6]] },
      ],
    },
    {
      title: 'THE CABLE JUNGLE', sub: 'Chapter 2 · New weapon: a machete. Mind the sparks!', look: 'cyber', decor: ['🐍', '🌿', '🔌'], weapon: 'MACHETE',
      lines: ['H 🐍 Behind the TV there is a JUNGLE of cables.', 'H 🔪 Which one is the printer? ALL OF THEM.'],
      taunts: ['🐍 Hisss! USB-Sss!', '🐒 I ate your charger!', '🕷️ Welcome to the World Wide WEB!', '🔌 Wrong way round! Always!'],
      ouch: ['🐍 Disssconnected…', '🙈 See no… anything…', '🕸️ My website is down…'],
      road: [
        { go: 7, up: -1 },
        { hop: [[1.7, 1.2, 2.8], [1.7, 1.2, 2.8], [1.8, 1, 2.8], [1.8, -1, 2.8]], to: [1.7, 0.6], kind: 'sparks' },
        { fight: 15, intro: ['🐒 This is my adapter! There are many like it!', 'H 🐵 But none of them FIT!'], waves: [[['ninja', 'FISTS', '🐒', 0.6], ['basic', 'FISTS', '🐍']], [['ninja', 'FISTS', '🐒', 0.6], ['scout', 'KITCHEN_KNIFE', '🕷️', 0.6, 0.8], ['basic', 'FISTS', '🐍']]] },
        { tower: 4 },
        { go: 6, npc: ['🧔', '#854d0e', '🧭', 'I went behind the TV to find the HDMI port. That was in spring.'] },
      ],
    },
    {
      title: 'CLOUD CITY', sub: 'Chapter 3 · New weapon: a dart pistol. All your photos live here. Jump high!', look: 'clouds', decor: ['☁️', '📷', '💾'], weapon: 'SILENT_SMG', gravity: 0.45,
      lines: ['H ☁️ So THIS is the cloud! It is really a cloud!', 'H 📷 And there are my 12,000 photos of the same cat.'],
      taunts: ['☁️ Your storage is FULL!', '🍪 Accept ALL cookies!', '👼 Upgrade to premium!', '📸 You blinked in every photo!'],
      ouch: ['🌧️ I am raining…', '🗑️ Deleted… for 30 days…', '🍪 Rejected…'],
      road: [
        { go: 7 },
        { hop: [[2.2, 2, 3], [2.2, 2.2, 3], [-2, 2.2, 3], [2.2, 2.2, 3]], to: [2.2, 0.6], kind: 'void' },
        { fight: 15, intro: ['🍪 Do you accept cookies?', 'H 😋 Yes.', '🍪 WE ARE THE COOKIES!'], waves: [[['basic', 'FISTS', '🍪'], ['basic', 'FISTS', '☁️']], [['basic', 'SMG', '👼', 0.5], ['basic', 'FISTS', '🍪'], ['special', 'FISTS', '☁️', 0.6]]] },
        { hop: [[2.3, 1.8, 3], [2.3, -1.8, 3]], to: [2.2, 0], kind: 'void' },
        { go: 6, npc: ['👼', '#f8fafc', '💾', 'Forgot your password? What was the name of your first goldfish?'] },
      ],
    },
    {
      title: 'THE SPAM SWAMP', sub: 'Chapter 4 · New weapon: the ad blocker', look: 'sewer', decor: ['📧', '💰', '🤴'], weapon: 'AUTO_SHOTGUN',
      lines: ['H 📧 It smells like 2004 in here.', 'H 🛡️ An ad blocker! Exactly 12 gauge.'],
      taunts: ['🤴 I am a prince! Send me money!', '🎁 You are visitor number ONE MILLION!', '💊 Doctors HATE this trick!', '📧 Re: Re: Re: Re: PUNCH!'],
      ouch: ['🚫 Unsubscribed…', '🤴 My inheritance…', '🎁 You won… nothing…'],
      road: [
        { go: 8, up: -9, props: [['📧', 1.4]] },
        { fight: 16, roof: 7, intro: ['🤴 Dear friend! I have 9 million dollars for you!', 'H 🙄 Put it in this shotgun.'], waves: [[['basic', 'FISTS', '🤴'], ['basic', 'FISTS', '📧']], [['basic', 'PISTOL', '🎁', 0.5], ['basic', 'FISTS', '💊'], ['berserker', 'FISTS', '🤴', 0.6]]] },
        { gap: 2.2, kind: 'slime' }, { go: 4 }, { gap: 2.2, kind: 'slime' },
        { fight: 14, intro: ['🎁 CONGRATULATIONS! You won a PUNCH!'], waves: [[['heavy', 'FISTS', '🎁', 0.9, 1.3], ['basic', 'SMG', '📧', 0.5]]] },
        { go: 5, props: [['🗑️', 1.4]] },
      ],
    },
    {
      title: 'THE SERVER DUNGEON', sub: 'Final chapter · New weapon: a sword made of pure signal', look: 'castle', decor: ['📶', '👑', '🐉'], weapon: 'LASER_SWORD',
      lines: ['H 🏰 Five bars! FIVE BARS! It is close!', 'H 🐉 The dragon said the King has the password. It also said "burp".'],
      taunts: ['💾 Error! ERROR!', 'B 👑 Your connection is NOT SECURE!', 'B 📶 I give you ONE bar! ONE!', 'B ⏳ BUFFERING… just kidding. PUNCH!'],
      ouch: ['💾 Not saved…', '🔵 Blue screen…'],
      road: [
        { go: 9, props: [['🖥️', 1.8], ['🕯️', 1.4]], npc: ['🐉', '#16a34a', '😅', 'Sorry I ate the password. It tasted like capital letters.'] },
        { boss: 26, props: [['🖥️', 2], ['👑', 1.4], ['🖥️', 2]], thin: [[5, 1.4, 3], [20, 1.4, 3]], intro: ['B 👑 I am the ROUTER KING! Kneel before my ANTENNAS!', 'H 😤 Give me the password!', 'B 😏 It is 63 letters. With TWO emojis. MUAHAHA!'] },
      ],
    },
  ],
  boss: {
    name: 'THE ROUTER KING', face: '📡', scale: 2.1, hp: 640, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'HAMMER', gift: 'PLASMA_CANNON', lines: ['B 🔴 My lights are RED now! You know what THAT means!', 'H 🤔 Nobody knows what that means!'], helpers: [['basic', 'FISTS', '💾', 0.4, 0.85], ['basic', 'FISTS', '🖱️', 0.4, 0.8]] },
      { at: 0.33, weapon: 'LASER_SWORD', gift: 'RAIL_GUN', lines: ['B ⚡ FIRMWARE UPDATE! Do NOT turn me off!', 'H 🔌 I am going to turn you off. AND on again.'], helpers: [['basic', 'FISTS', '🎁', 0.4, 0.85], ['basic', 'FISTS', '💾', 0.4, 0.85]] },
    ],
    ending: ['B 📴 The password… is…', 'H 👂 Yes? YES?!', 'B 😵 …"password"…', 'H 😶 …', 'H 😭 I TRIED EVERYTHING ELSE!'],
  },
});
