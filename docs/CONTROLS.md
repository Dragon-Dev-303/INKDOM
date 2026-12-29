# Stikaboom: controls and combos

Keys can be changed in **Settings → Controls**. Fwd/Back are relative to the way your fighter faces.

## Single player (vs CPU) and online: one keyboard per player

| Action | Key |
|---|---|
| Move | **A / D** (or ← / →) |
| Jump (tap) · climb stairs/ladder (hold at the foot) | **W** |
| Crouch · go down stairs/ladder (at the top) | **S** |
| Punch | **J** |
| Kick | **K** |
| Heavy (crushes guard, uses stamina) | **U** |
| Weapon (elbow when unarmed) | **I** |
| Special (uses energy) | **O** |
| Block (hold; add **S** to block low) | **L** |
| Dodge (every fighter has their own, see below) | **Space**, or tap **L** |
| Squad command (FOLLOW → HOLD → ATTACK) | **Q** |
| Change gear: fighting method, weapon, gun or nothing | **C** |

## Dodges

Press **Space** or tap **L** (holding **L** still blocks). Hold **A** or **D** to choose the direction. For the mage, **L** casts Blink, so use **Space** to vanish. In Blade Masters, **L** is a blade skill, so use **Space**.

| Fighter | Dodge | What happens |
|---|---|---|
| Commander | Combat roll | Rolls away |
| Warrior | Whirl step | Spins forward past the blow |
| Assassin | Shadow dash | Runs through the enemy and appears behind them |
| Mage | Vanish | Disappears and comes back somewhere else |
| Engineer | Electric dome | Stays put; nothing gets through |
| Medic | First-aid slide | Slides away and gets 2 HP back |
| Sniper | Double backflip | The longest way back |
| Tank | Bulldozer | Walks forward through the blow |
| Pilot | Jetpack | Shoots up into the air |
| Strategist | Decoy | Leaves a dummy behind and slips away unseen |

## Story Mode

Open **Game modes → Story Mode**, choose the difficulty and click a story. The keys are the single-player keys above.

- Go right. Hold **W** on a ladder to climb; press **A** or **D** to let go of it.
- **W** jumps up through thin platforms; **S + W** drops down through them.
- Red walls of light close the road during a fight. Beat everybody and it opens again.
- Every chapter hands you its own weapon, so **C** (change gear) does nothing here.
- After a KO or a fall you stand up at the last checkpoint. There is no limit.

## Combos

| Move | Input | Notes |
|---|---|---|
| Jab → Cross → Lead hook → Rear uppercut | J → J → J → J | Last hit launches and knocks down |
| Roundhouse kick | J → K | |
| Power straight | J → U | Crushes guard |
| Elbow (unarmed) / weapon strike (armed) | J → I | |
| Spinning backfist | J → O | 25 energy |
| Low kick | J → J → K | Must be blocked low |
| Front kick → Roundhouse → Side kick | K → K → K | Big pushback |
| Lunge punch | Fwd + J | Covers distance |
| Knee | Fwd + K | Small launch |
| Back kick | tap Back + K | Turns and kicks; knockdown |
| Crouching uppercut | Down + J | Anti-air launcher |
| Leg sweep | Down + K | Low, knockdown |
| Axe kick | I + O together | Overhead (beats crouch block) |
| Tornado kick | O | 50 energy, knockdown |
| Diving punch / Flying kick | J / K in the air | Overheads |

### Acrobatics: two or three keys together

Press the keys at the same moment (three keys may be up to 6 ticks, 0.1 s, apart). They work with every fighting method, weapon and gun, on level ground.

| Move | Keys | What it does |
|---|---|---|
| Flip over | J + K | Somersault over the enemy and land behind them. Cannot be hit in the air. Attack on landing |
| Rising fist | J + U | Spinning uppercut into the air. Launches |
| Suplex | J + I | Grab and throw over your head. Cannot be blocked |
| Cartwheel kick | K + I | Wheel in, heels first |
| Backflip kick | U + I | Kick under the chin and land out of reach |
| Head bounce | J + K in the air | Land on a head and bounce off |
| Falling heel | Forward + J + U | Flying somersault, heel out. Knocks down |
| Slide through | Down + J + K | Between their legs, trips them, ends behind them |
| Leapfrog kick | Forward + K + I | Over their shoulders, then both feet in the back |
| Meteor | J + K + U | Two somersaults onto the enemy. The strongest |
| Flip and throw | J + K + I | Flip over, grab from behind, throw. Cannot be blocked |
| Helicopter | K + U + I | Handstand with spinning legs. Hits on both sides |

### Spinning kicks

| Kick | Keys | What it does |
|---|---|---|
| 360 kick | K + U, or K → K → K → K | One full turn |
| 540 kick | K + O | One and a half turns, knocks down |
| 720 kick | U + O | Two turns, crushes a block |
| Hurricane kick | K + U + O | Flies along, turning. Hits on both sides |
| Spinning hook kick | Forward + K + U | Heel to the head |
| Spinning sweep | Down + K + U | Takes the legs away on both sides |

### Fighter types: weapons, badges and special moves

Every type may carry only some weapons (`arms` in `src/game/config/characters.ts`, rules in `src/game/config/limits.ts`). The rule of a room comes first. **Down + O** is the special move of the type (`src/game/combat/signatureMoves.ts`). A commander may call one bot with **E**, also without a squad.

The mage carries nothing. The keys J K L I U O cast six spells, and six more with **Down** held (`src/game/combat/magicMoves.ts`).

All of these use stamina or energy, and a miss leaves you open. Moves are in `src/game/combat/stuntMoves.ts`, their motion in `src/game/anim/stunts.ts`.

### Weapons and guns: five or more attacks each

| | I → I → I | Fwd + I | Down + I | I in the air | U |
|---|---|---|---|---|---|
| Bare hands | Elbow, slap, backhand | Headbutt | Toe stomp | Elbow drop | Overhand |
| Sword | Slash, backslash, thrust | Dashing lunge | Shin cut | Falling cut | Whirlwind |
| Iron bar | Smash, sweep, rising bar | Shove | Toe crusher | Falling smash | Whirl |
| Baseball bat | Swing, home run, dizzy swing | Bunt | Tee off | Piñata | Called shot |
| Sledgehammer | Slam, spin, ceiling shot | Ram | Toe flattener | Pancake | Hammer throw |
| Spear | Thrust, sweep, propeller | Pole vault | Ankle poke | Falling spear | Javelin lunge |
| Frying pan | Slap, bonk, pancake flip | Tennis serve | Shin clang | Dinner bell | Gong |
| Pistol | Shot, double tap, fan (3 rounds) | Movie shot | Knee shot | Backflip shot | Pistol whip |
| SMG | Burst | Run and spray | Tap dance | Bullet ballet | Barrel jab |
| Shotgun | Blast | Hip blast | Shotgun jump | Air blast | Stock golf |
| Sniper rifle | Shot | 360 no-scope | Kneeling shot | Jump shot | Lance |
| Rocket launcher | Rocket | Hip rocket | Rocket jump | Air strike | Tube bonk |

A fighting method's own throw or strike replaces U. Shots from the knee hit people who duck. While a gun reloads, I → I is a gun butt and a boot to the rear.

The full list with frame data is on the **Move list** page (`/moves`).

## Rules of combat
- A standing block stops high and mid attacks. Hold **down** while blocking to stop lows. Overheads beat a crouching block.
- Hitting an opponent while they start an attack is a **COUNTER**: +20% damage.
- Each extra hit in a combo deals 10% less (down to 30%). At most 3 hits in the air, then the opponent falls.
- **Stamina** (green): dodges, heavies and blocking spend it. At zero your guard breaks.
- **Energy** (violet): builds when you hit or get hit, and powers specials.

## Changing gear during a battle
The gear key opens a panel with every fighting method, weapon and gun, and bare hands. Your choice is put on as soon as your hands are free and is kept after a knockout. A gun remembers how many bullets it had. Some room types limit the choice (for example, no weapons in Fight Club).

## Mouse aiming
Works for a player who has the keyboard to themselves (solo and online), in every mode. The keyboard keeps working as before.

| Mouse | With a gun | Without a gun |
|---|---|---|
| First left click | Turns mouse aiming on | the same |
| Move | The gun points at the crosshair, in every direction | You face the mouse |
| Left button | Shoot; hold it to keep shooting, also while running and jumping | Strike with the weapon |
| Right button | Heavy attack | Heavy attack |

A freely aimed shot to the head counts double. Pressing the weapon key (**I**) goes back to automatic aiming. Settings → "Mouse aiming" turns it off.

## Mounted guns (Bridge War)
A gun stands inside each building at both of its bridges. Only that building's team can use it, one player at a time.

| Key | What it does |
|---|---|
| **G** beside the gun | Take the gun; **G** again lets go |
| **J** (or hold the left mouse button) | Fire |
| **W / S** or the mouse | Aim up and down |
| Jump, dodge or step back | Let go of the gun |

It overheats when you fire for too long, and works again once it has cooled. A hit that knocks you down takes you off the gun.

## Blade Masters
Only blades: the combat knife, the katana and the electric knife. **J, K, L, I, U and O** are six different skills for each blade; the fighter select lists them. After a hit you can go straight into another skill.

**Tap L** for its skill, **hold L** to block. Some skills cost energy or stamina.

On your computer and on the home network all three blades can be used. On the internet site everybody has the combat knife.

## Showdown (rounds)
One life a round; the last team standing wins it.

| When | Keys |
|---|---|
| Buy time | Click a weapon, or **A / D** class, **W / S** weapon, **J** buy, or two number keys (3 then 2 = second shotgun). **B** closes and opens the menu |
| During the round | **1** main weapon, **2** pistol, **3** knife, **4** fists. **C** or the mouse wheel takes the next one |

Money: 800 to start with; a KO pays 300 (1500 with a knife), a won round 3250, a lost one 1400 and 500 more for every loss before it (up to 3400). Survivors keep their weapons. With random weapons everybody gets one of the same class each round.

## Local two players on one keyboard

| Action | Player 1 | Player 2 (laptop alternative) |
|---|---|---|
| Move / jump / crouch | A D / W / S | ← → / ↑ / ↓ |
| Punch · Kick · Heavy | F · G · T | Num1 · Num2 · Num4 (K · L · O) |
| Weapon · Special | H · Y | Num3 · Num6 (; · P) |
| Block · Dodge | R · L-Shift | Num0 · Num5 (I · U) |
| Squad command | Q | Num Enter (Enter) |
| Change gear | 2 | Num . (-) |

Both: **Esc** pauses (in online play it opens the menu, but the match keeps running), **M** mutes.

## Shield

Buy the shield (60) in the battle shop, or under Equipment in the Showdown buy menu. It hangs on your back. **Hold Block** and it covers you from head to feet against bullets and strikes from the front. It does not stop throws or attacks from behind. Every hit wears it down; after 130 damage it breaks. A knockout also loses it.
