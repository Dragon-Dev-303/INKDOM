import { buildStory } from './road';

/** Story 7: the dog really ate the homework. Shrink, jump in and collect it page by page. */
export const HOMEWORK = buildStory({
  id: 'homework', map: 'homework', name: 'The Dog Ate My Homework', blurb: 'Story 7: school, inside the dog, the maths tunnel, library cliffs and the exam arena.', y: 16,
  chapters: [
    {
      title: 'THE SCHOOL', sub: 'Chapter 1 · Weapon: a hockey stick', look: 'office', decor: ['🏫', '📚', '🔔'], weapon: 'BASEBALL_BAT',
      lines: ['H 😅 Professor, my dog ate my homework.', 'H 🧐 He said: "That is the oldest excuse in the WORLD."', 'H 🐶 But he did! Look at him! He burped a FRACTION!'],
      taunts: ['🔔 No running in the hallway!', '🍎 An apple a day! In your FACE!', '🧑‍🏫 Detention!', '🎒 I weigh 40 kilos!'],
      ouch: ['🤕 I want my mum…', '📓 Dear diary… ouch…', '🔔 Class dismissed…'],
      road: [
        { go: 12, props: [['🏫', 3.6], ['🚌', 2.4], ['🎒', 1.2]], npc: ['👦', '#0ea5e9', '🧪', 'I built a shrinking machine for science class. I got a C.'] },
        { fight: 15, intro: ['🎒 Hall pass, please!', 'H 🏒 I have a hockey stick.', '🎒 …that works too. NO IT DOES NOT!'], waves: [[['basic', 'FISTS', '🎒']], [['basic', 'FISTS', '🍎'], ['basic', 'FISTS', '📐']]] },
        { stairs: 1 },
        { fight: 13, intro: ['🧑‍🏫 Pop quiz! Question one: PAIN!'], waves: [[['guardian', 'SPEAR', '📏', 0.6], ['scout', 'FISTS', '🖍️', 0.6, 0.75]]] },
        { go: 6, props: [['🐶', 3]] },
      ],
    },
    {
      title: 'INSIDE THE DOG', sub: 'Chapter 2 · New weapon: a bone. A big one.', look: 'tummy', decor: ['🦴', '🍖', '👟'], weapon: 'BONE_KNIFE',
      lines: ['H 🤏 I am tiny. I am in the dog. I regret everything.', 'H 🦴 Good boy, Rex. GOOD BOY. Please do not chew.'],
      taunts: ['👟 I was a nice shoe once!', '🦠 This is a GUT feeling!', '🎾 He never threw me! I threw HIM!', '🐱 Do not ask how I got here!'],
      ouch: ['🫃 I am digested…', '🎾 I bounced…', '🦠 I feel sick…'],
      road: [
        { go: 7, up: -9, props: [['👟', 1.3]] },
        { fight: 14, roof: 7, intro: ['👟 I was half of a PAIR! He ate only ME!', 'H 😬 There is a sock story like that. Next door.'], waves: [[['basic', 'FISTS', '👟'], ['scout', 'FISTS', '🎾', 0.6, 0.75]], [['basic', 'FISTS', '🦠'], ['basic', 'FISTS', '🦠'], ['scout', 'FISTS', '🎾', 0.5, 0.75]]] },
        { hop: [[1.7, 1, 2.8], [1.7, -1, 2.8], [1.7, 1, 2.8]], to: [1.7, -1], kind: 'acid' },
        { go: 6, npc: ['🐱', '#f59e0b', '😾', 'I am not lost. I live here. The rent is good.'] },
        { fight: 14, intro: ['🦠 We are the tummy bugs! We have YOUR page one!'], waves: [[['heavy', 'FISTS', '🦠', 0.9, 1.35], ['basic', 'BONE_KNIFE', '🦴', 0.5]]] },
        { go: 4 }, { ladder: 6 },
      ],
    },
    {
      title: 'THE MATHS TUNNEL', sub: 'Chapter 3 · New weapon: a pencil that shoots', look: 'paper', decor: ['➗', '✖️', '🟰'], weapon: 'BULLPUP_RIFLE',
      lines: ['H ➗ The dog also ate my MATHS book?!', 'H ✏️ A pencil with 30 rounds. Finally, maths is useful.'],
      taunts: ['➗ I will cut you in HALF!', '✖️ We multiply!', '🥧 3.14159! That is my phone number!', '❓ Find X! I hid it!'],
      ouch: ['➖ I am negative now…', '0️⃣ I feel like nothing…', '🧮 That does not add up…'],
      road: [
        { go: 7 },
        { fight: 16, thin: [[6, 1.4, 4]], intro: ['✖️ If I have two fists and you have one face…', 'H 🧮 …then you have ZERO teeth.'], waves: [[['basic', 'FISTS', '➕'], ['basic', 'PISTOL', '➖', 0.5]], [['basic', 'FISTS', '✖️'], ['basic', 'FISTS', '✖️'], ['basic', 'SHORT_SWORD', '➗', 0.6]]] },
        { gap: 2.2, kind: 'paper' }, { go: 4, up: 1.2 }, { gap: 2.2, up: 1.2, kind: 'paper' },
        { fight: 14, intro: ['🥧 I am PI! I go on FOREVER!', 'H 🍴 I love pie.'], waves: [[['heavy', 'FISTS', '🥧', 0.9, 1.3], ['basic', 'SMG', '📐', 0.5]]] },
        { go: 5 },
      ],
    },
    {
      title: 'LIBRARY CLIFFS', sub: 'Chapter 4 · New weapon: a silent rifle. It is a library!', look: 'library', decor: ['📖', '🤫', '🦉'], weapon: 'SILENT_CARBINE',
      lines: ['H 🤫 Shhh. Even the bookshelves have ears.', 'H 📚 Page two of my homework is right at the top. Of course.'],
      taunts: ['🤫 SHHHHHHHH!!!', '📕 You are overdue since 2011!', '🐛 I am a bookworm. I BITE!', '👓 No food! No drinks! NO MERCY!'],
      ouch: ['📖 The end…', '🔖 I lost my place…', '🐛 What a chapter…'],
      road: [
        { go: 6, props: [['📚', 1.8]] },
        { tower: 4 },
        { fight: 14, intro: ['🤫 You breathe too LOUD!', 'H 😮‍💨 Sorry. SORRY. Oh no, I am still doing it.'], waves: [[['ninja', 'FISTS', '🤫', 0.6], ['basic', 'FISTS', '📕']], [['ninja', 'SHORT_SWORD', '📘', 0.5], ['scout', 'FISTS', '🐛', 0.6, 0.8], ['basic', 'LEVER_RIFLE', '👓', 0.5]]] },
        { tower: 4 },
        { go: 7, npc: ['🧓', '#7c2d12', '🤫', 'I have read every book here. They all end. Spoiler!'] },
      ],
    },
    {
      title: 'THE EXAM ARENA', sub: 'Final chapter · New weapon: the giant fountain pen', look: 'castle', decor: ['📝', '💯', '🖊️'], weapon: 'RAPIER',
      lines: ['H 📄 I have every page. It is wet, but it is MY homework!', 'H 🖊️ The pen is mightier than the sword. This one is both.'],
      taunts: ['💯 You will never get a hundred!', 'B 🖊️ F! F MINUS! F MINUS MINUS!', 'B 🤓 Show me your WORK!', 'B 📏 Sit up STRAIGHT when I defeat you!'],
      ouch: ['📄 I need extra time…', '✂️ Snip…'],
      road: [
        { go: 9, up: -10, props: [['🕰️', 2.2], ['🪑', 1.4]] },
        { boss: 26, props: [['🪑', 1.5], ['📝', 1.6], ['🪑', 1.5]], thin: [[4.5, 1.4, 3.2], [19.5, 1.4, 3.2]], intro: ['B 🖊️ I am PROFESSOR RED PEN! Where is your HOMEWORK?!', 'H 📄 Here! The dog really ate it!', 'B 🧐 It is WET. It has TEETH MARKS. …I give it an F.'] },
      ],
    },
  ],
  boss: {
    name: 'PROFESSOR RED PEN', face: '🧐', scale: 2, hp: 620, weapon: 'FISTS',
    phases: [
      { at: 0.66, weapon: 'SPEAR', gift: 'BLUNDERBUSS', lines: ['B 😡 Time for my LONGEST red pen!', 'H 🖍️ Somebody loaded this thing with crayons!'], helpers: [['basic', 'FISTS', '📐', 0.4, 0.85], ['basic', 'FISTS', '🍎', 0.4, 0.8]] },
      { at: 0.33, weapon: 'KATANA', gift: 'MINIGUN', lines: ['B 🤬 SURPRISE EXAM! No calculators!', 'H 🐶 Rex! You brought me a… MINIGUN?! GOOD BOY!'], helpers: [['basic', 'FISTS', '🎒', 0.4], ['basic', 'FISTS', '🖍️', 0.4, 0.75]] },
    ],
    ending: ['B 😵 Fine… A plus… with a gold star…', 'H 🌟 YES! A PLUS! I will frame it!', 'H 🐶 No, Rex. Rex, NO. DROP IT!', 'B 🐶 *burp*', 'H 😭 REEEEEX!'],
  },
});
