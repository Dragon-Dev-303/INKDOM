import type { CharacterId } from '../config/characters';
import { buildStory, type Built, type BossScript, type ChapterScript, type FoeSpec } from './road';
import type { StoryCard } from './types';

/**
 * Origin stories: how somebody quite normal became each fighter type. Four chapters: normal life,
 * two of practice, and the one where it happens (`becomes`), with a boss at the end. Every chapter
 * lists what to try (story/lessons.ts), from walking up to what only this type can do.
 */
interface Origin { who: CharacterId; title: string; icon: string; blurb: string; road: string; y?: number; chapters: ChapterScript[]; boss: BossScript }

const weak = (face: string, weapon: FoeSpec[1] = 'FISTS', hp = 0.45): FoeSpec => ['basic', weapon, face, hp];

const COMMANDER: Origin = {
  who: 'commander', title: 'Promoted by Mistake', icon: '👑', road: 'Street → boot camp → desert → fortress',
  blurb: 'You only wanted to deliver a pizza to the army. Somebody gave you the wrong hat.',
  chapters: [
    {
      title: 'PIZZA DELIVERY', sub: 'Chapter 1 · You are a normal person with a pizza', look: 'street', decor: ['🍕', '🛵'], weapon: 'FISTS', lessons: ['move', 'jump', 'punch', 'kick'],
      lines: ['H 🍕 One pizza for the army. Easy.', 'H 🤔 Why is everybody looking at my pizza?'],
      taunts: ['🤤 Is that extra cheese?', '🐕 Woof! PIZZA!', '😈 Tip? You get NO tip!'], ouch: ['🫓 I am flat now…', '🍽️ Still hungry…'],
      road: [
        { go: 14, props: [['🛵', 2], ['📮', 1.6]], npc: ['👵', '#a855f7', '👊', 'Dear, press punch and kick. It worked for me in 1962.'] },
        { fight: 15, intro: ['🤤 Give us the pizza!', 'H 😠 You did not order!'], waves: [[weak('🤤')], [weak('🐕'), weak('😈')]] },
        { go: 5, up: 1.2 }, { go: 7, up: -1.2, props: [['🚧', 1.4]] },
      ],
    },
    {
      title: 'BOOT CAMP', sub: 'Chapter 2 · Somebody gave you a hat and a pistol', look: 'farm', decor: ['🎖️', '⛺'], weapon: 'SERVICE_PISTOL', lessons: ['shoot', 'block', 'dodge', 'spin'],
      lines: ['H 🧢 This is not my hat…', 'H 😳 Why are they all saying SIR to me?'],
      taunts: ['🎯 Practice time, sir!', '🥔 I peeled potatoes for this!', '📣 LEFT! RIGHT! LEFT!'], ouch: ['🫡 Good shot, sir…', '🥔 Back to the potatoes…'],
      road: [
        { go: 8, props: [['⛺', 2.4]], npc: ['🧑‍🍳', '#f8fafc', '🛡️', 'Hold block when they swing, sir. Then hit back, sir.'] },
        { fight: 15, intro: ['📣 Attack the new boss! It is a TEST!', 'H 😰 I failed all my tests!'], waves: [[weak('🥔'), weak('📣')], [weak('🎯', 'PISTOL', 0.35), weak('🥔', 'BASEBALL_BAT')]] },
        { gap: 2, kind: 'trash' }, { go: 6 }, { ladder: 5 },
      ],
    },
    {
      title: 'LOST IN THE DESERT', sub: 'Chapter 3 · New weapon: the parade sword', look: 'desert', decor: ['🐪', '🌵'], weapon: 'SHORT_SWORD', lessons: ['weapon', 'heavy', 'combo'],
      lines: ['H 🗺️ I held the map upside down. Nobody told me.', 'H 🤫 A leader never says "I am lost".'],
      taunts: ['🦂 Sting sting!', '🌵 Hug me!', '🐪 I spit on your plan!'], ouch: ['🏜️ Water…', '🌵 Ouch, my flower…'],
      road: [
        { go: 7, props: [['🌵', 2]], npc: ['🐪', '#d97706', '🙄', 'You were pointing the wrong way for an hour. SIR.'] },
        { fight: 15, intro: ['🦂 This sand is OURS!', 'H 🏖️ Take it. It is in my shoes.'], waves: [[weak('🦂'), weak('🌵')], [['heavy', 'FISTS', '🐪', 0.5, 1.2], weak('🦂')]] },
        { hop: [[1.6, 0.8, 3], [1.7, 0.8, 3]], to: [1.6, -0.6], kind: 'sand' }, { go: 5 },
      ],
    },
    {
      title: 'THE FORTRESS', sub: 'Final chapter', look: 'castle', decor: ['🏰', '🚩'], weapon: 'SERVICE_PISTOL', becomes: 'commander', lessons: ['bot', 'signature'],
      lines: ['H 👑 They followed me through the desert. Then I will LEAD them!', 'H 📢 Press the call key and a bot fights beside me!'],
      taunts: ['📋 Fill in form 27!', 'B 😤 I have FORTY medals!', 'B 🥇 This one is for napping!'], ouch: ['📉 Demoted…', '🏳️ I surrender…'],
      road: [
        { go: 9, props: [['🚩', 2.6]] },
        { fight: 15, intro: ['🫡 Halt! Who is your commander?', 'H 👑 I AM.'], waves: [[weak('💂'), weak('💂')], [weak('💂', 'SHORT_SWORD'), weak('📋')]] },
        { go: 6 },
        { boss: 26, props: [['🚩', 3], ['🏅', 1.6]], intro: ['B 🎖️ I am GENERAL NUISANCE! That is MY hat!', 'H 🧢 Then come and take it.'] },
      ],
    },
  ],
  boss: { name: 'GENERAL NUISANCE', face: '🎖️', scale: 1.7, hp: 360, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'MACE', gift: 'LONG_REVOLVER', lines: ['B 😡 I will throw my medals at you!', 'H 🤠 And I found a bigger pistol.'], helpers: [weak('💂')] }],
    ending: ['B 🏳️ Fine. Keep the hat…', 'H 👑 A leader is somebody who is followed. Even by mistake.', 'H 🍕 Oh no. The pizza is cold.'] },
};

const WARRIOR: Origin = {
  who: 'warrior', title: 'The Angry Dishwasher', icon: '⚔', road: 'Kitchen → barn → graveyard → castle hall',
  blurb: 'You wash dishes in a castle. One day the dirty dishes fight back.',
  chapters: [
    {
      title: 'THE DISHES', sub: 'Chapter 1 · Four thousand dirty plates', look: 'home', decor: ['🍽️', '🧽'], weapon: 'FISTS', lessons: ['move', 'punch', 'kick', 'heavy'],
      lines: ['H 🧽 Plate number 3,999…', 'H 😨 Did that fork just LOOK at me?'],
      taunts: ['🍴 Fork you!', '🥄 Spoon attack!', '🍽️ We will NEVER be clean!'], ouch: ['✨ So shiny…', '🫧 Rinse me…'],
      road: [
        { go: 13, props: [['🍽️', 1.6], ['🧺', 1.6]], npc: ['🐭', '#94a3b8', '💪', 'Use the heavy hit! Slow, but it cracks everything.'] },
        { fight: 15, intro: ['🍴 No more washing!', 'H 🧼 You will be spotless!'], waves: [[weak('🍴'), weak('🥄')], [weak('🍽️', 'FISTS', 0.6), weak('🍴')]] },
        { stairs: 2 }, { go: 5 },
      ],
    },
    {
      title: 'THE BARN', sub: 'Chapter 2 · New weapon: a table leg', look: 'farm', decor: ['🐓', '🌾'], weapon: 'BASEBALL_BAT', lessons: ['weapon', 'combo', 'spin', 'block'],
      lines: ['H 🪵 The table broke. The leg is quite nice.', 'H 🔄 And what if I kick while I turn round?'],
      taunts: ['🐓 COCK-A-DOODLE-FIGHT!', '🐐 I eat table legs!', '🐄 MOOOVE!'], ouch: ['🥚 I need to lie down…', '🐐 Tasty stick…'],
      road: [
        { go: 7, up: -1.2, npc: ['👨‍🌾', '#65a30d', '🌀', 'Kick and heavy together. My cow does it every morning.'] },
        { fight: 16, intro: ['🐐 That is MY table leg!'], waves: [[weak('🐓'), weak('🐐')], [['heavy', 'FISTS', '🐄', 0.55, 1.25], weak('🐓')]] },
        { gap: 2.1, kind: 'sand' }, { go: 6, up: 1.2 }, { gap: 2.1, up: -1.2, kind: 'sand' }, { go: 6 },
      ],
    },
    {
      title: 'THE OLD GRAVES', sub: 'Chapter 3 · New weapon: a real sword!', look: 'night', decor: ['🦇', '🪦'], weapon: 'SHORT_SWORD', lessons: ['weapon', 'dodge', 'low'],
      lines: ['H 🗡️ It says: "Do not take this sword." Oops.', 'H 💀 Excuse me, is this yours?'],
      taunts: ['💀 I have a bone to pick with you!', '👻 BOO! Did it work?', '🦴 You make me rattle!'], ouch: ['⚰️ Good night again…', '🦴 I fell apart…'],
      road: [
        { go: 7, props: [['🪦', 1.6], ['🪦', 1.4]], npc: ['🧟', '#65a30d', '🥱', 'Hit their feet. We never look down.'] },
        { fight: 15, intro: ['💀 Give back grandpa\'s sword!', 'H 😬 Grandpa can have it on Friday.'], waves: [[weak('💀', 'SHORT_SWORD'), weak('👻')], [weak('💀'), weak('🦴', 'IRON_BAR'), weak('👻')]] },
        { tower: 2 }, { go: 6 },
      ],
    },
    {
      title: 'THE GREAT HALL', sub: 'Final chapter', look: 'castle', decor: ['🍖', '🏰'], weapon: 'MACE', becomes: 'warrior', lessons: ['weapon', 'signature', 'spin2'],
      lines: ['H ⚔️ No more dishes. I am a WARRIOR!', 'H 🌀 Crouch plus special: everybody flies!'],
      taunts: ['🍗 Dinner is served!', 'B 🥩 I am VERY rare!', 'B 🔥 Medium? NEVER!'], ouch: ['🧂 Too salty…', '🍽️ I am finished…'],
      road: [
        { go: 9, props: [['🕯️', 1.6]] },
        { fight: 15, intro: ['🍗 Nobody leaves without dessert!'], waves: [[weak('🍗'), weak('🧀')], [weak('🍗', 'SPEAR'), weak('🥖', 'BASEBALL_BAT')]] },
        { go: 5 },
        { boss: 26, props: [['🕯️', 1.8], ['🍷', 1.6]], intro: ['B 🥩 I am SIR LOIN OF BEEF! Wash my plate!', 'H 😤 Wash it YOURSELF.'] },
      ],
    },
  ],
  boss: { name: 'SIR LOIN OF BEEF', face: '🥩', scale: 1.8, hp: 420, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'HAMMER', gift: 'KATANA', lines: ['B 🔨 Now I am TENDERISED!', 'H 🔪 Then I need a sharper knife.'], helpers: [weak('🍗')] }],
    ending: ['B 🍽️ Well… done…', 'H ⚔️ From now on everybody washes their own plate.', 'H 🏆 And I keep the sword.'] },
};

const ASSASSIN: Origin = {
  who: 'assassin', title: 'Shhh!', icon: '🗡', road: 'Library → rooftops → dark park → bell tower',
  blurb: 'You are a quiet librarian. The world is much too loud. You will fix that.',
  chapters: [
    {
      title: 'THE LIBRARY', sub: 'Chapter 1 · Silence, please', look: 'library', decor: ['📚', '🤫'], weapon: 'FISTS', lessons: ['move', 'jump', 'punch', 'dodge'],
      lines: ['H 🤫 Shhh. People are reading.', 'H 😠 Who eats CRISPS in a library?!'],
      taunts: ['📱 HELLO? YES! I AM IN THE LIBRARY!', '🥨 CRUNCH CRUNCH!', '🎧 UNTZ UNTZ UNTZ!'], ouch: ['🔇 …', '🤐 I will be quiet…'],
      road: [
        { go: 13, props: [['📚', 2], ['🪑', 1.6]], npc: ['🐈‍⬛', '#1f2937', '💨', 'Do not block. Dodge. They hit where you WERE.'] },
        { fight: 15, intro: ['📱 WAIT, SOMEBODY IS SAYING SHHH!', 'H 🤫 SHHH!'], waves: [[weak('📱'), weak('🥨')], [weak('🎧'), weak('📱')]] },
        { ladder: 6 },
      ],
    },
    {
      title: 'OVER THE ROOFS', sub: 'Chapter 2 · New weapon: the letter opener', look: 'roofs', decor: ['🌙', '🐈'], weapon: 'COMBAT_KNIFE', lessons: ['weapon', 'spin', 'air', 'combo'],
      lines: ['H 🌙 Up here it is almost quiet. Almost.', 'H 🎺 WHO plays the trumpet at midnight?'],
      taunts: ['🎺 TOOT TOOT!', '🥁 BADUM TSSS!', '🐈 MEOOOOOW!'], ouch: ['🎶 The song is over…', '🎺 Toot…'],
      road: [
        { go: 7 }, { gap: 2.2, kind: 'void' }, { go: 6, up: 1.2 }, { gap: 2.2, up: -1.2, kind: 'void' },
        { fight: 15, intro: ['🎺 This is a CONCERT!', 'H 🎟️ I want my money back.'], waves: [[weak('🎺'), weak('🥁')], [['scout', 'FISTS', '🐈', 0.4, 0.8], weak('🎻'), weak('🎺')]] },
        { hop: [[1.6, 0.9, 2.8], [1.7, 0.9, 2.8]], to: [1.6, -0.5], kind: 'void' }, { go: 5 },
      ],
    },
    {
      title: 'THE DARK PARK', sub: 'Chapter 3 · New weapon: a gardening tool from Japan', look: 'night', decor: ['🦉', '🌳'], weapon: 'KUNAI', lessons: ['behind', 'dodge', 'low'],
      lines: ['H 🦉 Even the owl is quiet. I like the owl.', 'H 🌙 From behind it hurts more. Walk past them and turn.'],
      taunts: ['🛹 WOOHOO! KICKFLIP!', '📢 TESTING! ONE! TWO!', '🎉 PARTYYY!'], ouch: ['🌳 Peace and quiet…', '😴 Zzz…'],
      road: [
        { go: 7, up: -3, props: [['🌳', 3.4]], npc: ['🦉', '#78350f', '🌙', 'Jump over them. Turn round. Say nothing.'] },
        { fight: 16, thin: [[5, 1.4, 4]], intro: ['🎉 The party is HERE now!'], waves: [[weak('🛹'), weak('🎉')], [weak('📢'), weak('🎉'), ['heavy', 'FISTS', '🔊', 0.45, 1.2]]] },
        { gap: 2.1, kind: 'water' }, { go: 6 },
      ],
    },
    {
      title: 'THE BELL TOWER', sub: 'Final chapter', look: 'castle', decor: ['🔔', '🌙'], weapon: 'KATANA', becomes: 'assassin', lessons: ['signature', 'behind', 'weapon'],
      lines: ['H 🌙 You did not hear me coming. I am the ASSASSIN.', 'H 👤 Crouch plus special: I am behind you.'],
      taunts: ['🔔 DING!', 'B 📢 WHAT? I CANNOT HEAR YOU!', 'B 🗣️ I ONLY HAVE ONE VOLUME!'], ouch: ['🔕 …ding…', '🤫 Shhh…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['🔔 DING DONG! Intruder!'], waves: [[weak('🔔'), weak('🔔')], [weak('🥁', 'BASEBALL_BAT'), weak('🔔')]] },
        { tower: 2 }, { go: 6 },
        { boss: 26, props: [['🔔', 2.6]], intro: ['B 📢 I AM MISTER LOUD! WELCOME TO MY SHOW!', 'H 🤫 The show is over.'] },
      ],
    },
  ],
  boss: { name: 'MISTER LOUD', face: '📢', scale: 1.7, hp: 380, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'BASEBALL_BAT', gift: 'SILENT_PISTOL', lines: ['B 🎸 NOW WITH GUITAR!', 'H 🤐 Mine makes no sound at all.'], helpers: [weak('🥁')] }],
    ending: ['B 🤐 …', 'H 🤫 Listen. Do you hear that? Nothing. Beautiful.', 'H 📚 Your books are due on Monday.'] },
};

const MAGE: Origin = {
  who: 'mage', title: 'The Wrong Book', icon: '🔮', road: 'Magic school → cloud stairs → ice hall → star temple',
  blurb: 'You clean the floor of a magic school. Then you read the wrong book out loud.',
  chapters: [
    {
      title: 'MAGIC SCHOOL', sub: 'Chapter 1 · You are the cleaner', look: 'library', decor: ['📖', '🧹'], weapon: 'FISTS', lessons: ['move', 'jump', 'punch', 'kick'],
      lines: ['H 🧹 Frog slime on the floor. AGAIN.', 'H 📖 What does this book say? "Abra… ca… oops."'],
      taunts: ['📕 You bent my page!', '🐸 Ribbit! I was a teacher!', '🧹 I sweep YOU!'], ouch: ['📖 The end…', '🐸 Rib… bit…'],
      road: [
        { go: 13, props: [['📚', 2], ['🧹', 1.6]], npc: ['🐸', '#16a34a', '😒', 'You woke up the books. Punch them back to sleep.'] },
        { fight: 15, intro: ['📕 WHO READ US WITHOUT WASHING HANDS?'], waves: [[weak('📕'), weak('📗')], [weak('📘'), weak('🧹')]] },
        { stairs: 2 }, { go: 5 },
      ],
    },
    {
      title: 'THE CLOUD STAIRS', sub: 'Chapter 2 · No magic yet, but very good shoes', look: 'clouds', decor: ['☁️', '🦄'], weapon: 'FISTS', gravity: 0.75, lessons: ['spin', 'spin2', 'air', 'dodge'],
      lines: ['H 🦄 The magic exam is at the top? I only have a mop!', 'H 🌀 Turning kicks are ALMOST magic.'],
      taunts: ['🦄 I am not cute! I am FIERCE!', '☁️ Fluffy PUNCH!', '🧚 Tooth fairy! Give me teeth!'], ouch: ['🌈 Pretty…', '🌧️ I am rain now…'],
      road: [
        { go: 7 }, { hop: [[1.6, 1, 3], [1.7, 1, 3]], to: [1.6, 0], kind: 'void' },
        { fight: 15, intro: ['🧚 Tickets, please! One tooth each!', 'H 😬 I need those.'], waves: [[weak('🧚'), weak('☁️')], [weak('🦄', 'FISTS', 0.6), weak('🧚')]] },
        { tower: 2 }, { go: 6, npc: ['🧙', '#6366f1', '✨', 'You came without magic? Then you may have some.'] },
      ],
    },
    {
      title: 'THE EXAM', sub: 'Chapter 3', look: 'ice', decor: ['❄️', '✨'], weapon: 'FISTS', becomes: 'mage', lessons: ['spell', 'fire', 'thunder', 'meteor'],
      lines: ['H ✨ My hands are glowing. Is that NORMAL?', 'H 🔥 Every attack key is a spell now!'],
      taunts: ['⛄ Do you want to build a fight?', '🐧 Slide attack!', '🧊 Chill out!'], ouch: ['💧 I am melting…', '🐧 Cold feet…'],
      road: [
        { go: 9, props: [['⛄', 2]], npc: ['🧙', '#6366f1', '📖', 'Six spells standing. The colour bar shows what is ready.'] },
        { fight: 16, intro: ['⛄ Question one: can you do FIRE?', 'H 🔥 Question two?'], waves: [[weak('⛄'), weak('🐧')], [weak('🐧'), weak('⛄'), ['heavy', 'FISTS', '🧊', 0.5, 1.2]]] },
        { gap: 2.1, kind: 'water' }, { go: 6 },
      ],
    },
    {
      title: 'THE STAR TEMPLE', sub: 'Final chapter · The second book: crouch and cast', look: 'olympus', decor: ['⭐', '🔮'], weapon: 'FISTS', lessons: ['low1', 'fire', 'meteor'],
      lines: ['H 📖 There is a SECOND book. For short people?', 'H 🔮 Hold down and cast: ice, stone, wind and stars!'],
      taunts: ['🃏 Pick a card!', 'B 🎩 Nothing up my sleeve!', 'B 🐇 The rabbit works for ME!'], ouch: ['💨 I disappear…', '🃏 Wrong card…'],
      road: [
        { go: 7 },
        { fight: 15, intro: ['🃏 Ladies and gentlemen: PAIN!'], waves: [[weak('🃏'), weak('🐇')], [weak('🐇'), weak('🃏', 'SHORT_SWORD'), weak('🕊️')]] },
        { go: 5 },
        { boss: 26, props: [['🔮', 1.8], ['🎩', 1.8]], intro: ['B 🎩 I am PROFESSOR ABRACADAVER! My magic is REAL!', 'H 🤨 I can see the string.'] },
      ],
    },
  ],
  boss: { name: 'PROFESSOR ABRACADAVER', face: '🎩', scale: 1.6, hp: 400, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'IRON_BAR', gift: 'FISTS', lines: ['B 🪄 Then I will use my BIG wand!', 'H ✨ I do not need one.'], helpers: [weak('🐇')] }],
    ending: ['B 🐇 The rabbit… was the real magician…', 'H 🔮 I am a mage! No weapons, just words.', 'H 🧹 Mop, clean the floor! …it works!'] },
};

const ENGINEER: Origin = {
  who: 'engineer', title: 'It Was Only a Toaster', icon: '🔧', road: 'Kitchen → pipes → robot city → space station',
  blurb: 'You repaired a toaster a little too well. Now it wants to rule the world.',
  chapters: [
    {
      title: 'BREAKFAST', sub: 'Chapter 1 · The toast is burnt', look: 'home', decor: ['🍞', '🔌'], weapon: 'FISTS', lessons: ['move', 'punch', 'kick', 'block'],
      lines: ['H 🍞 I gave the toaster a brain. For better toast.', 'H 😱 It ran away. With my butter!'],
      taunts: ['☕ I am BOILING!', '🧇 Waffle you!', '🔌 Shocking, right?'], ouch: ['🔋 Low battery…', '🪫 Zzzt…'],
      road: [
        { go: 13, props: [['🧊', 2.2], ['☕', 1.2]], npc: ['🐹', '#f59e0b', '🛡️', 'Hold block! An engineer waits for the opening.'] },
        { fight: 15, intro: ['🧇 The toaster is our KING!'], waves: [[weak('🧇'), weak('☕')], [weak('🔌'), weak('🧇')]] },
        { go: 5, up: -3 },
      ],
    },
    {
      title: 'UNDER THE HOUSE', sub: 'Chapter 2 · New weapon: a wrench', look: 'pipes', decor: ['🔩', '⚙️'], weapon: 'WRENCH', lessons: ['weapon', 'heavy', 'spin', 'combo'],
      lines: ['H 🔧 Righty tighty, lefty… BONK.', 'H 🧈 A trail of butter! This way!'],
      taunts: ['🔩 I have a screw loose!', '🚿 Splish splash SMASH!', '🪠 Plunger of DOOM!'], ouch: ['🔩 I came apart…', '💧 Leaking…'],
      road: [
        { go: 7, npc: ['🐀', '#6b7280', '🌀', 'Kick and heavy together, and you spin like a fan.'] },
        { fight: 16, roof: 6.5, intro: ['🪠 No humans in the pipes!'], waves: [[weak('🔩'), weak('🪠')], [['heavy', 'FISTS', '🚿', 0.5, 1.2], weak('🔩')]] },
        { hop: [[1.6, 0.9, 3], [1.7, 0.9, 3]], to: [1.6, -0.6], kind: 'slime' }, { go: 6 }, { ladder: 5 },
      ],
    },
    {
      title: 'ROBOT CITY', sub: 'Chapter 3 · New weapon: the nail gun', look: 'cyber', decor: ['🤖', '💾'], weapon: 'NAIL_GUN', lessons: ['shoot', 'dodge', 'low'],
      lines: ['H 🤖 The toaster built a CITY? In one morning?', 'H 😤 I need four hours for a shelf!'],
      taunts: ['🤖 BEEP. BOOP. BUTTER.', '💾 Error 404: mercy not found!', '🖨️ PC LOAD PUNCH!'], ouch: ['🔄 Restarting…', '💾 Not saved…'],
      road: [
        { go: 7 },
        { fight: 15, intro: ['🤖 Human detected. Please hold still.', 'H 🔨 Please hold still too.'], waves: [[weak('🤖'), weak('💾')], [weak('🤖', 'PISTOL', 0.35), weak('🖨️'), weak('🤖')]] },
        { gap: 2.1, kind: 'sparks' }, { go: 6, up: 1.2 }, { gap: 2.1, up: -1.2, kind: 'sparks' }, { go: 5 },
      ],
    },
    {
      title: 'THE TOAST STATION', sub: 'Final chapter', look: 'station', decor: ['🍞', '🛰️'], weapon: 'PUMP_SHOTGUN', becomes: 'engineer', lessons: ['signature', 'shoot', 'block'],
      lines: ['H ⚙️ I built it. I can UNBUILD it. I am an ENGINEER!', 'H ⚡ Crouch plus special: a ball of electricity.'],
      taunts: ['🥪 Sandwich ATTACK!', 'B 🍞 You will be TOAST!', 'B 🔥 Setting: EXTRA DARK!'], ouch: ['🍞 Crumbs…', '🧈 Slippery…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['🥪 Protect the holy toaster!'], waves: [[weak('🥪'), weak('🥐')], [weak('🥐'), ['engineer', 'WRENCH', '🥖', 0.5]]] },
        { go: 5 },
        { boss: 26, props: [['🛰️', 2], ['🧈', 1.4]], intro: ['B 🍞 I am TOASTER 3000! You gave me LIFE!', 'H 🔌 And I kept the plug.'] },
      ],
    },
  ],
  boss: { name: 'TOASTER 3000', face: '🍞', scale: 1.8, hp: 420, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'HAMMER', gift: 'SCRAP_SMG', lines: ['B 🔥 BAGEL MODE ACTIVATED!', 'H 🔩 I built this one from your old parts.'], helpers: [weak('🥐')] }],
    ending: ['B 🍞 Ding… your toast… is ready…', 'H ⚙️ An engineer always reads the manual. Afterwards.', 'H 😋 Mmm. Perfect toast.'] },
};

const MEDIC: Origin = {
  who: 'medic', title: 'First Day at the Hospital', icon: '⛑', road: 'Hospital → motorway → inside the patient → the lab',
  blurb: 'It is your first day. The patient is one kilometre tall, and has a cold.',
  chapters: [
    {
      title: 'THE WAITING ROOM', sub: 'Chapter 1 · You have a plaster and a smile', look: 'office', decor: ['🩹', '🩺'], weapon: 'FISTS', lessons: ['move', 'jump', 'punch', 'kick'],
      lines: ['H 🩹 First day! I will help EVERYBODY!', 'H 😅 Why is everybody so angry?'],
      taunts: ['🤧 I waited SIX HOURS!', '🤒 My number was 12! It says 9,000!', '🤕 I was here FIRST!'], ouch: ['🛌 Finally, a bed…', '🩹 Thank you, doctor…'],
      road: [
        { go: 13, props: [['🪑', 1.6], ['🪴', 1.8]], npc: ['👩‍⚕️', '#38bdf8', '☕', 'New? Punch first, then ask where it hurts.'] },
        { fight: 15, intro: ['🤧 The doctor will see us NOW!'], waves: [[weak('🤧'), weak('🤒')], [weak('🤕'), weak('🤧')]] },
        { go: 6, up: 1.2 },
      ],
    },
    {
      title: 'THE AMBULANCE RACE', sub: 'Chapter 2 · The ambulance has no fuel. Run!', look: 'motorway', decor: ['🚑', '🚧'], weapon: 'FISTS', lessons: ['dodge', 'block', 'spin', 'combo'],
      lines: ['H 🚑 The patient is on the other side of the motorway.', 'H 🏃 In an emergency you may do a 360° kick.'],
      taunts: ['🚗 HONK HONK!', '🚕 The meter is running!', '🛵 Out of my way!'], ouch: ['🛞 Flat tyre…', '🚗 I need a mechanic…'],
      road: [
        { go: 7, npc: ['👮', '#1d4ed8', '🛑', 'Back off for three seconds and you heal. Later. When you are a medic.'] }, { gap: 2.2, kind: 'cars' },
        { fight: 15, intro: ['🚕 You are blocking the road!'], waves: [[weak('🚗'), weak('🛵')], [['heavy', 'FISTS', '🚚', 0.5, 1.25], weak('🚕')]] },
        { hop: [[1.7, 0.8, 3], [1.7, 0.8, 3]], to: [1.7, -0.6], kind: 'cars' }, { go: 6 },
      ],
    },
    {
      title: 'INSIDE THE PATIENT', sub: 'Chapter 3 · New weapon: a very small vaccine gun', look: 'tummy', decor: ['🦠', '🫧'], weapon: 'POCKET_PISTOL', lessons: ['shoot', 'low', 'air'],
      lines: ['H 🫢 "Open wide", I said. I did not mean THIS.', 'H 💉 This will only hurt a little.'],
      taunts: ['🦠 Achoo!', '🍔 I am yesterday\'s lunch!', '🧀 Digest THIS!'], ouch: ['🧼 No! Not SOAP!', '💉 Immune…'],
      road: [
        { go: 7, up: -2, npc: ['🩸', '#dc2626', '🥵', 'I am a red blood cell. I have walked round here all day!'] },
        { fight: 16, intro: ['🦠 We live here! We pay RENT!'], waves: [[weak('🦠'), weak('🦠')], [weak('🍔'), weak('🧀'), weak('🦠')]] },
        { gap: 2.1, kind: 'acid' }, { go: 6 }, { ladder: 5 },
      ],
    },
    {
      title: 'THE LAB', sub: 'Final chapter', look: 'cyber', decor: ['🧬', '💊'], weapon: 'SMG', becomes: 'medic', lessons: ['signature', 'shoot', 'dodge'],
      lines: ['H ⛑️ Nobody gets left behind. I am a MEDIC!', 'H 💚 Crouch plus special: first aid for me and my friends.'],
      taunts: ['🧫 We are GROWING!', 'B 🦠 I mutate twice a day!', 'B 🤧 ACHOO! You are welcome!'], ouch: ['🧼 So clean…', '💊 Cured…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['🧫 Nobody disturbs the king of colds!'], waves: [[weak('🧫'), weak('🦠')], [weak('🦠'), weak('🧫', 'IRON_BAR'), weak('🦠')]] },
        { go: 5 },
        { boss: 26, props: [['🧬', 2], ['💊', 1.4]], intro: ['B 🦠 I am KING COLD! I make the whole world sneeze!', 'H 🍋 I brought hot lemon.'] },
      ],
    },
  ],
  boss: { name: 'KING COLD', face: '🦠', scale: 1.8, hp: 380, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'MACE', gift: 'TOMMY_GUN', lines: ['B 🤧 I MUTATE! Now I am a FLU!', 'H 💉 Then you need a double dose.'], helpers: [weak('🧫')] }],
    ending: ['B 🧼 I feel… healthy… how terrible…', 'H ⛑️ Next patient, please!', 'H 😳 There are HOW many in the waiting room?'] },
};

const SNIPER: Origin = {
  who: 'sniper', title: 'The Lost Glasses', icon: '🎯', road: 'Beach fair → farm → rooftops → above the clouds',
  blurb: 'You are terrible at the shooting stand. Then you clean your glasses.',
  chapters: [
    {
      title: 'THE BEACH FAIR', sub: 'Chapter 1 · You missed 100 of 100', look: 'beach', decor: ['🎡', '🎈'], weapon: 'FISTS', lessons: ['move', 'jump', 'kick', 'block'],
      lines: ['H 🎈 One hundred shots, zero balloons.', 'H 👓 Hey! That seagull took my glasses!'],
      taunts: ['🎈 Pop! Not me!', '🤡 Honk! Missed again!', '🍿 This is a good show!'], ouch: ['🎈 Pffffft…', '🤡 Not funny…'],
      road: [
        { go: 13, props: [['🎡', 3.4], ['🎪', 3]], npc: ['🤹', '#ec4899', '🦵', 'No glasses? Kick at everything that moves.'] },
        { fight: 15, intro: ['🤡 Look, it is the one who NEVER hits!', 'H 😠 Come closer and say that.'], waves: [[weak('🤡'), weak('🎈')], [weak('🍿'), weak('🤡')]] },
        { go: 5, up: 1.2 }, { go: 5, up: 1.2 },
      ],
    },
    {
      title: 'THE SCARECROW FIELD', sub: 'Chapter 2 · New weapon: grandpa\'s long revolver', look: 'farm', decor: ['🐦', '🌽'], weapon: 'LONG_REVOLVER', lessons: ['shoot', 'dodge', 'spin', 'low'],
      lines: ['H 🤠 Breathe in. Aim. Breathe out. Shoot.', 'H 😮 I HIT something! It was a cow. Sorry, cow.'],
      taunts: ['🌽 I am ALL ears!', '🐦 Caw! Missed!', '🎃 Boo!'], ouch: ['🍿 I am popcorn…', '🪶 Caw…'],
      road: [
        { go: 7, npc: ['🐄', '#f8fafc', '😐', 'They come close? Kick them away. Then shoot.'] },
        { fight: 16, intro: ['🌽 Get off my field!'], waves: [[weak('🌽'), weak('🐦')], [weak('🎃'), weak('🌽'), weak('🐦')]] },
        { gap: 2.1, kind: 'water' }, { go: 6 }, { ladder: 6 },
      ],
    },
    {
      title: 'AFTER THE SEAGULL', sub: 'Chapter 3 · New weapon: a crossbow', look: 'roofs', decor: ['🕊️', '👓'], weapon: 'CROSSBOW', lessons: ['shoot', 'air', 'heavy'],
      lines: ['H 🏹 One arrow at a time. Every one must count.', 'H 👓 There! My glasses are on a chimney!'],
      taunts: ['🕊️ Coo coo, coward!', '🦝 This is MY bin!', '🧹 I just cleaned here!'], ouch: ['🪶 I will fly south…', '🗑️ Back in the bin…'],
      road: [
        { go: 7 }, { gap: 2.2, kind: 'void' },
        { fight: 15, intro: ['🦝 Those are nice glasses. MINE now!'], waves: [[weak('🦝'), weak('🕊️')], [weak('🦝', 'IRON_BAR'), weak('🧹'), weak('🕊️')]] },
        { tower: 2 }, { go: 6, npc: ['🕊️', '#e5e7eb', '👓', 'Take them back. Everything looks ugly with these.'] },
      ],
    },
    {
      title: 'ABOVE THE CLOUDS', sub: 'Final chapter', look: 'clouds', decor: ['🎈', '🎯'], weapon: 'SNIPER', becomes: 'sniper', lessons: ['signature', 'shoot', 'dodge'],
      lines: ['H 👓 I can see EVERYTHING. I am the SNIPER!', 'H 🎯 Crouch plus special: one perfect shot.'],
      taunts: ['🎈 We are full of hot air!', 'B 🧸 Nobody EVER wins me!', 'B 🎪 The game is RIGGED!'], ouch: ['🎈 POP!', '🎟️ You win…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['🎈 One hundred balloons. Now WE shoot!'], waves: [[weak('🎈'), weak('🎈')], [weak('🎈', 'PISTOL', 0.35), weak('🤡'), weak('🎈')]] },
        { go: 5 },
        { boss: 28, props: [['🎪', 3]], intro: ['B 🧸 I am the FIRST PRIZE! Big, soft and MEAN!', 'H 🎯 I will take you home.'] },
      ],
    },
  ],
  boss: { name: 'THE FIRST PRIZE', face: '🧸', scale: 1.9, hp: 380, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'BASEBALL_BAT', gift: 'LONG_REVOLVER', lines: ['B 🧵 You ripped my STUFFING!', 'H 🤠 Then the revolver. For the close ones.'], helpers: [weak('🤡')] }],
    ending: ['B 🧸 You… won… me…', 'H 🎯 One hundred out of one hundred.', 'H 🤗 And he is really soft!'] },
};

const TANK: Origin = {
  who: 'tank', title: 'The Smallest Mover', icon: '🛡', road: 'Flat → street → ice slope → furnace',
  blurb: 'You move furniture and you are not strong. The piano does not care.',
  chapters: [
    {
      title: 'FOURTH FLOOR, NO LIFT', sub: 'Chapter 1 · The box says "feathers". It lies.', look: 'home', decor: ['📦', '🛋️'], weapon: 'FISTS', lessons: ['move', 'punch', 'heavy', 'block'],
      lines: ['H 📦 Only two hundred boxes left…', 'H 😳 The boxes have FISTS?'],
      taunts: ['📦 This side UP!', '🪑 Sit on THIS!', '🏺 I am FRAGILE! And ANGRY!'], ouch: ['📦 Handle with care…', '🏺 Crash…'],
      road: [
        { go: 13, props: [['📦', 1.6], ['🛋️', 2]], npc: ['🐢', '#16a34a', '🐢', 'Slow is fine. Block, then one heavy hit.'] },
        { fight: 15, intro: ['📦 We do NOT want to move!'], waves: [[weak('📦'), weak('🪑')], [weak('🏺'), weak('📦', 'FISTS', 0.6)]] },
        { stairs: 2 }, { go: 5 },
      ],
    },
    {
      title: 'DOWN THE STREET', sub: 'Chapter 2 · New weapon: a big hammer', look: 'street', decor: ['🎹', '🚚'], weapon: 'HAMMER', lessons: ['weapon', 'combo', 'spin', 'low'],
      lines: ['H 🎹 The piano rolled away. Follow the music!', 'H 💪 My arms are getting bigger. Weird.'],
      taunts: ['🎹 PLINK PLONK!', '🎻 We are the string quartet of PAIN!', '🥁 BOOM!'], ouch: ['🎵 Wrong note…', '🎹 Plonk…'],
      road: [
        { go: 7, up: -1.2, npc: ['🏋️', '#f97316', '🥦', 'Every box you carry makes you bigger. Also: broccoli.'] },
        { fight: 16, intro: ['🎻 And a one, and a two…'], waves: [[weak('🎻'), weak('🎺')], [['heavy', 'FISTS', '🎹', 0.55, 1.3], weak('🥁')]] },
        { gap: 2, kind: 'trash' }, { go: 7 },
      ],
    },
    {
      title: 'THE ICE SLOPE', sub: 'Chapter 3 · New weapon: a salt cannon', look: 'ice', decor: ['🧊', '⛷️'], weapon: 'PUMP_SHOTGUN', grip: 0.55, lessons: ['shoot', 'heavy', 'jump'],
      lines: ['H 🧂 Salt against the ice. A LOT of salt.', 'H 🥶 I carry a fridge over a glacier. WHY?'],
      taunts: ['⛷️ Wheeee!', '🐻‍❄️ This is a no-fridge zone!', '🐧 We have enough cold!'], ouch: ['🧂 Too salty…', '⛷️ My ski…'],
      road: [
        { go: 7, up: -2 },
        { fight: 16, intro: ['🐻‍❄️ A FRIDGE? Here?! Are you joking?'], waves: [[weak('⛷️'), weak('🐧')], [['heavy', 'FISTS', '🐻‍❄️', 0.5, 1.25], weak('🐧')]] },
        { gap: 2, kind: 'water' }, { go: 7 },
      ],
    },
    {
      title: 'THE FURNACE', sub: 'Final chapter', look: 'oven', decor: ['🔥', '🛋️'], weapon: 'LIGHT_MACHINE_GUN', becomes: 'tank', lessons: ['signature', 'shoot', 'block'],
      lines: ['H 🧱 I look at the door. The DOOR moves. I am the TANK!', 'H 💥 Crouch plus special: earthquake!'],
      taunts: ['🪵 We are the firewood!', 'B 🛋️ Nobody moves ME!', 'B 😤 I have been here since 1974!'], ouch: ['🔥 Warm…', '🪵 Ash…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['🪵 The sofa stays WHERE IT IS!'], waves: [[weak('🪵'), weak('🪵')], [weak('🪵', 'IRON_BAR'), weak('🔥'), weak('🪵')]] },
        { go: 5 },
        { boss: 26, props: [['🔥', 2]], intro: ['B 🛋️ I am THE UNMOVABLE SOFA! Seven movers gave up!', 'H 💪 I am number eight.'] },
      ],
    },
  ],
  boss: { name: 'THE UNMOVABLE SOFA', face: '🛋️', scale: 2, hp: 460, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'MACE', gift: 'ROCKET', lines: ['B 🛏️ I am ALSO A BED!', 'H 🚀 And this is my moving truck.'], helpers: [weak('🪑')] }],
    ending: ['B 🛋️ I… moved…', 'H 🧱 Where do you want it?', 'H 😩 "A bit more to the left"?!'] },
};

const PILOT: Origin = {
  who: 'pilot', title: 'Afraid of Heights', icon: '🚁', road: 'Airport → tower roofs → clouds → the storm',
  blurb: 'You sell tickets at the airport and never look out of the window. Today the pilot is late.',
  chapters: [
    {
      title: 'THE AIRPORT', sub: 'Chapter 1 · Both feet on the ground, please', look: 'office', decor: ['🧳', '✈️'], weapon: 'FISTS', lessons: ['move', 'jump', 'kick', 'punch'],
      lines: ['H 🎫 Next, please. And do NOT show me the plane.', 'H 😰 The pilot is sick? Who, ME?!'],
      taunts: ['🧳 I weigh 40 kilos!', '🛂 Belt off! Shoes off! FISTS UP!', '⏰ Your flight is DELAYED!'], ouch: ['🧳 Lost luggage…', '😴 Gate closed…'],
      road: [
        { go: 13, props: [['🧳', 1.4], ['🪑', 1.6]], npc: ['🧑‍✈️', '#1d4ed8', '🤢', 'I ate the fish. Take my jacket. Jump a lot.'] },
        { fight: 15, intro: ['🛂 That bag is one gram too heavy!'], waves: [[weak('🛂'), weak('🧳')], [weak('⏰'), weak('🧳')]] },
        { ladder: 6 },
      ],
    },
    {
      title: 'THE TOWER ROOFS', sub: 'Chapter 2 · Do not look down', look: 'roofs', decor: ['🪁', '🐦'], weapon: 'FISTS', lessons: ['air', 'spin', 'spin2', 'dodge'],
      lines: ['H 😱 I looked down. I should not have looked down.', 'H 🦅 A kick in the air feels… good?'],
      taunts: ['🐦 This is OUR airspace!', '🪁 Wheee!', '🦅 No flying without FEATHERS!'], ouch: ['🪶 Landing…', '🪁 No wind…'],
      road: [
        { go: 7 }, { gap: 2.2, kind: 'void' }, { go: 6, up: 1.2, npc: ['🦢', '#f8fafc', '💨', 'Jump, then kick. Pilots hit hardest from above.'] }, { gap: 2.2, up: -1.2, kind: 'void' },
        { fight: 15, thin: [[5.5, 1.4, 4]], intro: ['🦅 Ticket for the sky, please!'], waves: [[weak('🐦'), weak('🪁')], [weak('🦅', 'FISTS', 0.6), weak('🐦')]] },
        { tower: 2 }, { go: 6 },
      ],
    },
    {
      title: 'IN THE CLOUDS', sub: 'Chapter 3 · New weapon: the emergency SMG', look: 'clouds', decor: ['☁️', '🛩️'], weapon: 'PDW', gravity: 0.6, lessons: ['shoot', 'air', 'low'],
      lines: ['H ☁️ I am standing on a cloud. That is not science.', 'H 🔫 "In an emergency, break glass." It IS one.'],
      taunts: ['👽 Papers, please!', '🛸 Bzzz! Wrong lane!', '🎈 Up, up and PUNCH!'], ouch: ['🪂 Mayday…', '🎈 Pfff…'],
      road: [
        { go: 7 }, { hop: [[2, 1.5, 3], [2, 1.5, 3], [2, 1, 3]], to: [1.8, -0.5], kind: 'void' },
        { fight: 15, intro: ['👽 You are flying without a plane!', 'H 😳 …I am?'], waves: [[weak('👽'), weak('🎈')], [weak('👽', 'PISTOL', 0.35), weak('🛸'), weak('🎈')]] },
        { gap: 2.4, kind: 'void' }, { go: 6 },
      ],
    },
    {
      title: 'THE STORM', sub: 'Final chapter', look: 'station', decor: ['🌪️', '⚡'], weapon: 'ASSAULT_RIFLE', becomes: 'pilot', lessons: ['signature', 'air', 'shoot'],
      lines: ['H 🚁 I am not afraid any more. I am the PILOT!', 'H 💣 Crouch plus special: dive bomb!'],
      taunts: ['⚡ Fasten your seatbelt!', 'B 🌪️ Tomato juice, ANYBODY?', 'B 💨 I spill every coffee!'], ouch: ['🌤️ Clear sky…', '⚡ Bzz…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['⚡ We expect some TURBULENCE!'], waves: [[weak('⚡'), weak('☁️')], [weak('⚡'), weak('☁️'), weak('⚡')]] },
        { go: 5 },
        { boss: 26, thin: [[4, 1.4, 3], [19, 1.4, 3]], intro: ['B 🌪️ I am CAPTAIN TURBULENCE! Nobody lands on MY watch!', 'H 😎 Ladies and gentlemen, please hold on.'] },
      ],
    },
  ],
  boss: { name: 'CAPTAIN TURBULENCE', face: '🌪️', scale: 1.8, hp: 400, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'IRON_BAR', gift: 'TOMMY_GUN', lines: ['B ⛈️ Now with THUNDER!', 'H 🥜 And here are your peanuts.'], helpers: [weak('⚡')] }],
    ending: ['B 🌤️ The weather… is getting… nice…', 'H 🚁 We have landed. Please clap.', 'H 😱 Wait. I am still up here. HOW do I get down?'] },
};

const STRATEGIST: Origin = {
  who: 'strategist', title: 'Twelve Moves Ahead', icon: '♟', road: 'Chess club → paper maze → ice board → the black castle',
  blurb: 'You always lose at chess, because you are too polite. Then the pieces come alive.',
  chapters: [
    {
      title: 'THE CHESS CLUB', sub: 'Chapter 1 · Lost again, in four moves', look: 'library', decor: ['♟️', '🏆'], weapon: 'FISTS', lessons: ['move', 'punch', 'kick', 'dodge'],
      lines: ['H ♟️ Checkmate in four moves. Again. By a child.', 'H 😯 The pawn just climbed off the board!'],
      taunts: ['♟️ One step forward!', '♟️ We are only pawns. But we are MANY!', '⏱️ Your time is running!'], ouch: ['♟️ Off the board…', '📦 Back in the box…'],
      road: [
        { go: 13, props: [['📚', 2], ['♟️', 1.6]], npc: ['👧', '#f472b6', '🙄', 'I beat you with a pawn. Let them attack, dodge, THEN hit.'] },
        { fight: 15, intro: ['♟️ Pawns, FORWARD!'], waves: [[weak('♟️'), weak('♟️')], [weak('♟️'), weak('⏱️')]] },
        { go: 5, up: 1.2 }, { go: 5, up: -1.2 },
      ],
    },
    {
      title: 'THE PAPER MAZE', sub: 'Chapter 2 · New weapon: a letter knife', look: 'paper', decor: ['📐', '✏️'], weapon: 'COMBAT_KNIFE', lessons: ['weapon', 'behind', 'spin', 'low'],
      lines: ['H 📐 A plan! I need a PLAN. Step one: do not cry.', 'H 🧠 Step two: stand where they do not look.'],
      taunts: ['🐴 Two forward, one to the side!', '✏️ I will erase you!', '📎 It looks like you are losing!'], ouch: ['🐴 Neigh…', '✏️ I am blunt…'],
      road: [
        { go: 7, npc: ['📎', '#94a3b8', '💡', 'It looks like you are in a fight. Try it from behind!'] },
        { fight: 16, thin: [[5.5, 1.4, 4]], intro: ['🐴 The knight jumps over EVERYTHING!'], waves: [[weak('🐴'), weak('✏️')], [weak('🐴'), weak('📎'), weak('🐴')]] },
        { hop: [[1.6, 0.9, 3], [1.7, -0.9, 3]], to: [1.6, 0.4], kind: 'paper' }, { go: 6 },
      ],
    },
    {
      title: 'THE ICE BOARD', sub: 'Chapter 3 · New weapon: a silent argument', look: 'ice', decor: ['♜', '❄️'], weapon: 'SILENT_PISTOL', lessons: ['shoot', 'dodge', 'combo'],
      lines: ['H ❄️ They are towers. Towers only walk straight.', 'H 😏 I know their next move. And the one after that.'],
      taunts: ['🗼 Straight ahead! ALWAYS straight ahead!', '⛪ I only walk diagonally!', '♟️ For the king!'], ouch: ['🗼 Timber…', '⛪ Amen…'],
      road: [
        { go: 7, up: -2 },
        { fight: 15, intro: ['🗼 Nobody passes the tower!', 'H 🧠 I thought you would say that.'], waves: [[weak('⛪'), weak('♟️')], [['heavy', 'FISTS', '🗼', 0.5, 1.25], weak('⛪')]] },
        { gap: 2.1, kind: 'water' }, { go: 6 }, { ladder: 6 },
      ],
    },
    {
      title: 'THE BLACK CASTLE', sub: 'Final chapter', look: 'castle', decor: ['♚', '♛'], weapon: 'BURST_RIFLE', becomes: 'strategist', lessons: ['signature', 'behind', 'shoot'],
      lines: ['H 🧠 I am twelve moves ahead. I am the STRATEGIST!', 'H 💨 Crouch plus special: smoke, step, CHECKMATE.'],
      taunts: ['👸 The queen goes WHERE SHE WANTS!', 'B 🤴 I only walk one step. That is ENOUGH!', 'B 😤 Bring me my horse!'], ouch: ['🏳️ I resign…', '👸 How rude…'],
      road: [
        { go: 9 },
        { fight: 15, intro: ['👸 You are in MY square!'], waves: [[weak('♟️'), weak('♟️')], [weak('👸', 'SHORT_SWORD', 0.6), weak('🐴')]] },
        { go: 5 },
        { boss: 26, props: [['🕯️', 1.8], ['🏰', 2.4]], intro: ['B 🤴 I am THE BLACK KING! I have never lost!', 'H ♟️ You have never played against ME.'] },
      ],
    },
  ],
  boss: { name: 'THE BLACK KING', face: '🤴', scale: 1.7, hp: 400, weapon: 'FISTS',
    phases: [{ at: 0.5, weapon: 'MACE', gift: 'ASSAULT_RIFLE', lines: ['B 😡 I change the RULES! I may move TWICE!', 'H 📝 I planned for that. Page nine.'], helpers: [weak('♟️')] }],
    ending: ['B 🤴 Check… mate…', 'H 🧠 The best move is the one nobody sees.', 'H 😏 Now. Where is that child?'] },
};

const ALL = [COMMANDER, WARRIOR, ASSASSIN, MAGE, ENGINEER, MEDIC, SNIPER, TANK, PILOT, STRATEGIST];

export const ORIGIN_BUILDS: readonly Built[] = ALL.map((o) => buildStory({
  id: `origin-${o.who}`, map: `origin-${o.who}`, name: o.title, blurb: `Origin story: ${o.road}.`, y: o.y ?? 8, chapters: o.chapters, boss: o.boss,
}));
export const ORIGIN_CARDS: readonly Omit<StoryCard, 'story'>[] = ALL.map((o) => ({ id: `origin-${o.who}`, title: o.title, icon: o.icon, blurb: o.blurb, road: o.road, boss: o.boss.name, who: o.who }));
