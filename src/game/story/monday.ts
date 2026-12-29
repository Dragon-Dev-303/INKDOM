import { buildStory } from './road';

/** Story 2: Monday broke out of the calendar. Fight back to the weekend, armed with office supplies. */
export const MONDAY = buildStory({
  id: 'monday', map: 'monday', name: 'The Day Monday Escaped', blurb: 'Story 2: bedroom, office tower, calendar maze, coffee pipes and the weekend beach.', y: 8,
  chapters: [
    {
      title: 'THE BEDROOM', sub: 'Chapter 1 · Sunday, 11:59 p.m. You hold a pillow. No, a bat.', look: 'home', decor: ['⏰', '💤', '📅'], weapon: 'BASEBALL_BAT',
      lines: ['H 😌 One more minute of Sunday…', 'H 😱 Why does the calendar have LEGS?!', 'H 😤 It is Monday again. And again. AND AGAIN.'],
      taunts: ['⏰ BEEP BEEP BEEP!', '🥱 Five more minutes? NO minutes!', '📧 You have 9,000 new emails!', '☕ No coffee for you!'],
      ouch: ['😴 Finally… sleep…', '🔕 Snooze…', '🔋 Battery low…'],
      road: [
        { go: 13, props: [['🛏️', 3], ['🧸', 1.4], ['🪴', 1.8]], npc: ['🐱', '#f97316', '😾', 'Every day is Monday? I am a cat. I did not notice.'] },
        { fight: 16, intro: ['⏰ WAKE UP! WAKE UP! WAKE UP!', 'H 😠 I will show you the snooze button.'], waves: [[['basic', 'FISTS', '⏰']], [['basic', 'FISTS', '⏰'], ['scout', 'FISTS', '📱', 0.5, 0.85]]] },
        { gap: 2, kind: 'trash' },
        { go: 8, up: 1.2, props: [['🪜', 2], ['🧦', 1]] },
        { fight: 15, up: -1.2, intro: ['📱 1% battery! 100% ANGRY!', 'H 🔌 I hid your charger.'], thin: [[5, 1.4, 4]], waves: [[['basic', 'BASEBALL_BAT', '⏰'], ['scout', 'FISTS', '📱', 0.6, 0.85]], [['heavy', 'FISTS', '🛏️', 0.8, 1.3]]] },
        { go: 6, props: [['🚪', 2.6]] },
        { ladder: 6 },
      ],
    },
    {
      title: 'THE OFFICE TOWER', sub: 'Chapter 2 · New weapon: the stapler of justice', look: 'office', decor: ['📎', '☕', '📊'], weapon: 'NAIL_GUN',
      lines: ['H 📎 A stapler with automatic fire. HR will not like this.', 'H 👆 The elevator is broken. Of course. It is Monday.'],
      taunts: ['📊 Let us have a meeting about this fight!', '👔 This could have been an email!', '🖨️ Paper jam! PAPER JAM!', '☕ I had nine coffees!'],
      ouch: ['📉 My numbers are down…', '🏖️ I take a sick day…', '📝 I will write a complaint…'],
      road: [
        { go: 7, props: [['🖨️', 1.6]], npc: ['🧑‍💼', '#64748b', '🫠', 'I came in for five minutes. That was in 2009.'] },
        { fight: 15, intro: ['👔 Do you have an appointment?', 'H 📎 Yes. With your knees.'], waves: [[['basic', 'FISTS', '👔'], ['basic', 'WRENCH', '🖨️']], [['basic', 'PISTOL', '👔', 0.5], ['berserker', 'FISTS', '☕', 0.6]]] },
        { tower: 4 },
        { fight: 14, props: [['🪴', 1.8], ['💼', 1.2]], intro: ['📊 Welcome to the meeting about meetings!', 'H 🫥 I would rather fight.'], waves: [[['basic', 'FISTS', '📊'], ['riot', 'FISTS', '🗄️', 0.7]], [['heavy', 'HAMMER', '🖨️', 0.8, 1.25], ['scout', 'FISTS', '📎', 0.6, 0.8]]] },
        { stairs: 2 }, { go: 5, props: [['🪟', 2.4]] },
      ],
    },
    {
      title: 'THE CALENDAR MAZE', sub: 'Chapter 3 · New weapon: a very sharp ruler', look: 'paper', decor: ['📅', '✏️', '1️⃣'], weapon: 'KATANA',
      lines: ['H 😵‍💫 I jumped out of the window and landed in NOVEMBER.', 'H 📏 A ruler! It measures pain in centimetres.'],
      taunts: ['1️⃣ I am the first of the month. Pay your rent!', '📅 You missed the dentist!', '🎂 You forgot my birthday!', '✏️ I will cross you out!'],
      ouch: ['🗑️ Old news…', '📆 See you next year…', '🩹 Paper cut!'],
      road: [
        { go: 7, up: -9 },
        { hop: [[1.6, 1, 3], [1.7, 1, 3], [1.7, -1, 3]], to: [1.6, 0], kind: 'paper' },
        { fight: 15, intro: ['🎂 You forgot my birthday THREE TIMES!', 'H 😬 Happy… birthday?'], waves: [[['ninja', 'SHORT_SWORD', '1️⃣', 0.5], ['basic', 'FISTS', '🎂']], [['ninja', 'FISTS', '2️⃣', 0.5], ['ninja', 'FISTS', '3️⃣', 0.5], ['basic', 'SHORT_SWORD', '📅']]] },
        { gap: 2.1, kind: 'paper' },
        { go: 8, up: 1.2, npc: ['🎅', '#dc2626', '🎄', 'Is it December yet? No? I will wait behind this page.'] },
        { gap: 2.1, up: -1.2, kind: 'paper' },
        { fight: 14, intro: ['📅 There is no Tuesday! Tuesday is a MYTH!'], waves: [[['guardian', 'SPEAR', '✏️', 0.6], ['basic', 'FISTS', '📅']]] },
        { go: 5, props: [['🗑️', 1.3]] },
      ],
    },
    {
      title: 'THE COFFEE PIPES', sub: 'Chapter 4 · New weapon: the espresso machine gun', look: 'pipes', decor: ['☕', '🫘'], weapon: 'TOMMY_GUN',
      lines: ['H ☕ So THIS is where all the coffee goes!', 'H 😈 One shot of espresso. Two hundred shots, actually.'],
      taunts: ['🫘 We are full of beans!', '☕ Decaf is a crime!', '🥛 Do you want milk with that?', '🫖 Tea is better! TEA IS BETTER!'],
      ouch: ['🫗 Spilled…', '🧊 I am iced coffee now…', '😴 No… caffeine…'],
      road: [
        { go: 7, up: -3, props: [['☕', 1.6]] },
        { fight: 16, roof: 6.5, intro: ['🫘 Who goes there? Latte or espresso?', 'H 🔫 Double shot.'], waves: [[['basic', 'FISTS', '🫘', 0.6, 0.85], ['basic', 'FISTS', '🫘', 0.6, 0.85], ['basic', 'SMG', '☕', 0.5]], [['heavy', 'FISTS', '🫖', 0.9, 1.3], ['basic', 'PISTOL', '🥛', 0.5]]] },
        { hop: [[1.6, 1.1, 2.8], [1.6, 1.1, 2.8], [1.7, 1.1, 2.8]], to: [1.5, 0.5], kind: 'slime' },
        { go: 6, npc: ['🧟', '#65a30d', '🥱', 'I am not a zombie. I just need a cappuccino.'] },
        { ladder: 5 },
      ],
    },
    {
      title: 'WEEKEND BEACH', sub: 'Final chapter · New weapon: a beach-party crossbow', look: 'beach', decor: ['⛱️', '🌴', '🍹'], weapon: 'CROSSBOW',
      lines: ['H 🏖️ The weekend! I can see it! I can SMELL the sunscreen!', 'H 😨 And I can hear… ticking.'],
      taunts: ['🦀 Pinch time!', '🩴 Take that flip-flop!', 'B ⏰ TICK. TOCK. TO WORK!', 'B 😡 Your weekend is CANCELLED!', 'B ⏱️ I never stop. I have NO off button!'],
      ouch: ['🍹 Tell my cocktail… I loved it…', '🏝️ Worth it…'],
      road: [
        { go: 11, props: [['🌴', 3.4], ['⛱️', 2.4]], npc: ['🦩', '#ec4899', '🍹', 'It was Saturday here. Then HE came. Tick tock.'] },
        { boss: 26, props: [['🌴', 3.4], ['🏖️', 2.4], ['🌴', 3]], thin: [[4, 1.4, 3], [20, 1.4, 3]], intro: ['B ⏰ I am the GIANT ALARM CLOCK! It is ALWAYS 6 a.m.!', 'H 😤 I want my Saturday back!', 'B 📅 Saturday is in my pocket. With your holidays!'] },
      ],
    },
  ],
  boss: {
    name: 'GIANT ALARM CLOCK', face: '⏰', scale: 2, hp: 600, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'HAMMER', gift: 'HAND_MORTAR', lines: ['B 🔔 RIIIIING! Time for OVERTIME!', 'H 🥥 A coconut cannon. The beach provides.'], helpers: [['basic', 'FISTS', '🦀', 0.4, 0.8], ['basic', 'FISTS', '📱', 0.4, 0.85]] },
      { at: 0.33, weapon: 'MACE', gift: 'LIGHT_MACHINE_GUN', lines: ['B 😤 I will ring until the END OF TIME!', 'H 🔋 And I found your batteries.'], helpers: [['basic', 'FISTS', '👔', 0.4], ['basic', 'BASEBALL_BAT', '🦀', 0.4, 0.8]] },
    ],
    ending: ['B 🪫 Tick… tock… ti…', 'H 🥳 Saturday! It is SATURDAY!', 'H 😎 Sunscreen, sand, no plans…', 'B 📱 Your boss is calling. Something about Saturday work.', 'H 😭 NOOOOO!'],
  },
});
