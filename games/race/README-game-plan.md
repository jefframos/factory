# Race: Game Plan

Short, bright, endless racing. Every race is 30 to 40 seconds long, you nearly always win, and the next race starts straight away. During a race you drive through gates that visibly change your car, part by part, or swap it for a different car. Between races your car is yours: paint and stickers come from the car-wash game's garage, and new colours, stickers and cars unlock as you win.

The look is a low chase camera, a road that bends and dips all the time, warm colour and fog on the horizon. The road is free steering: no fixed lanes, but three painted lanes, so gates can sit in lanes later.

## 1. Core loop (one race, about 40 s)

```
START (rolling, no menu) -> drive, steer -> GATES (pick one: the car changes on the spot)
   -> overtake rivals -> FINISH (position, coins fly to the wallet) -> next race starts (about 2 s)
                                                       \-> garage button (optional, any time between races)
```

- **The start is rolling.** The car is already moving at the back of 5 rivals. There's no countdown wait; the first gate is about 4 s in.
- **Gates** are archways across the road, two or three side by side, each with a big icon (and a number where it helps, e.g. +1). You steer through the one you want, the car changes instantly, with a pop, sparkles and a sound.
- **Rivals** start ahead and drive at set speeds with small lane changes. Your upgrades from the gates are what let you pass them.
- **The finish** is a banner across the road with confetti. Position is shown big (1st), coins pay at once (no claim screen), and the next race rolls in.
- **Losing:** the first races can't be lost. Through race 5, the rivals are slower and ease off near the finish, so the player always wins. After that, losing (4th place or worse) is possible but rare: you still get a few coins, and the next race is a bit easier.

## 2. Gates: the fun part

Each gate changes the car physically: a part appears or grows, and the car drives differently straight away. The gate effects last for that race only. The car's permanent level (section 4) decides where you start.

| Gate | What you see | What it does |
|---|---|---|
| Engine +1 | A bigger hood scoop; exhaust flames | Higher top speed |
| Wheels +1 | Bigger, chunkier wheels | More grip: bends push you out less |
| Nitro | Blue canisters on the roof; a boost when collected | A burst of speed (3 s) |
| Spoiler | A rear wing that grows | Grip and a bit of speed |
| Armour | Bumper plates | Hitting rivals and kerbs slows you less |
| **Car swap** | The car morphs into another (sports car, truck, police car...) | That car's stats for the rest of the race; the first time a car is driven it's added to the garage as a find |
| Bad gate (later) | A red arch: −1, smaller wheels | A choice with a trap: pick the good side |

- Gates come in pairs or threes on straights and gentle sweeps, never in tight bends.
- **Gates can be missed.** They never fill the road: there's room beside and between them, so a player who'd rather keep their line just drives past.
- Early races only have good gates, so it's "which is better?". Traps come from race 6 on.
- The car-swap gate is the hook. The 52 cars and 7 trucks are the content: every swap shows a car you might not have, and driving it once unlocks it (the same rule as the car-wash garage wall).

## 3. The first 3 minutes

| Time | What happens | What it teaches |
|---|---|---|
| 0:00 | The game opens mid-race at the back of the grid. A hand shows drag left/right. | Steering |
| 0:04 | First gate pair: Engine +1 / Wheels +1. Exhaust flames appear. | Gates change the car |
| 0:12 | Overtake the first rivals; the position counter ticks 6 → 3. | Passing |
| 0:30 | Finish 1st: confetti, coins fly in. Race 2 starts at once. | The loop is quick |
| 0:35 | Race 2: hills; a Nitro gate; a third gate appears. | Choosing among three |
| 1:10 | Race 3: a **car-swap gate**; the car turns into a sports car mid-race. It's added to the garage at the finish. | Cars are collectable |
| 1:45 | After race 3: the paint gun unlocks. The garage opens once: the car on the turntable, spray it a colour (about 15 s), flag to go. | Your car is yours |
| 2:05 | Race 4: a tighter, wilder track; Spoiler gate. | The track gets crazier |
| 2:40 | Race 5: a **champion race** (a rival with a gold car). Winning gives the champion's car. | Goals beyond the next race |
| 3:00 | The player has won about 4 races, owns 2 to 3 cars, painted one, and seen every core idea. | |

The aim is the same as the car wash's playtest target: the first touch within 5 s, a first win before 40 s, and something new every 30 to 40 s for the first 5 minutes.

## 4. Progression (between races)

- **Wins and coins.** Each race pays by finishing position plus a bonus for overtakes. Coins buy permanent car levels and garage items.
- **Car levels (permanent).** Each owned car has a level (1 to 10) that sets its starting engine and grip. Gates then add to that during a race. Levels cost coins; this is the long-term sink.
- **Unlocks by races won**, one roughly every 2 to 3 races early on:
  - paint gun (race 3), first colours, then more colours;
  - stickers (race 6), then more shapes;
  - stripes (race 9);
  - rare finishes: gold, chrome, pearl, candy (the car wash's `Finishes`), as champion rewards;
  - new gate types (Nitro, Spoiler, Armour, then traps) and new track features.
- **The garage** is the car wash's scene with no dirt: the turntable, the paint gun with precise and wide brushes, stickers, stripes, and the keep heart (My Cars). It's optional and never forced after the first visit. A button sits beside the "next race" moment.
- **The car collection** is the car wash's garage wall: every car, its finishes, and found/owned states. Cars come from swap gates (found), champion races (owned), or are bought with coins.

## 5. The long term

- **Regions.** A set of about 10 races, each set in a region with its own look and track features:
  - countryside (hills);
  - coast (water with fans);
  - desert (jumps);
  - snow (slides);
  - city at night (tunnels and lights);
  - mountains (tunnels with wings).

  Each region ends in a champion race.
- **New track features**, each brought in the way the car wash brings new tools (a card, then a lesson):
  - boost pads;
  - jumps;
  - tunnels where a **Wings** gate lets you fly through;
  - water stretches where a **Fans** gate turns the car into a hover car on the UFO game's water shader;
  - loops later.
- **The track keeps getting wilder:** the generator's wildness rises with the region and race number.
- **Collections as goals:** every car, every finish, region trophies.
- **Later:** daily race seeds (the same track for everyone), and a ghost of your best run.

## 6. How it looks and feels

- **Camera:** low and behind, following the road. It swoops over crests and leans into banks, and the view widens with speed.
- **World:** bright sky, fog on the horizon, striped grass, red-and-white kerbs, trees and lamps. Later, region sets: palms and sea, cacti, snow pines, city blocks.
- **Cars:** the City2 kit's cars (52 plus 7 trucks) at one scale, with vertex colours and no textures, so they're cheap to draw. Gate parts are small add-on models attached to the car.
- **HUD (icons, bars, numbers; a word only for panel titles):**
  - position, big at the top left;
  - a race timeline across the top: a bar with the player's and rivals' dots and the finish flag;
  - coins at the top right;
  - the gate icons are on the gates themselves, not the HUD.
- **Feedback:** a pop and sparkles on every gate, a whoosh on overtakes, confetti at the finish, coins flying to the wallet. Every effect gets a debug switch.

## 7. What's reused from the car wash

| Car wash | Race |
|---|---|
| `DirtyCar` paint texture, decals, stripes, `exportStyle` / `importStyle` | The player's car look, kept and drawn on the car in races |
| `DetailPanel`, `SprayCan`, brushes, colour bar | The garage's customisation |
| `Finishes` (rare gold, chrome, pearl, candy) | Champion rewards, rare car colours |
| `CarCollection`, `GarageWall`, `MyCars` | Owned and found cars, kept looks |
| `ToolGift` (the NEW card) | New gates, features and unlocks |
| `CleanAnalytics` funnel pattern, `Gameplay`, `SaveStorage` | The same, with race steps |
| `build-cars.mjs`, `build-world.mjs` | Cars and roadside props |

## 8. Build order

1. **Race loop:** a finite track with start and finish, 5 rival cars with simple AI, position, finish, results, the next race at once, coins. *Playable: race after race.*
2. **Gates:** gate placement on the track (straights only), Engine, Wheels and Nitro, the visible parts on the car, the car-swap gate. *Playable: the core fun.*
3. **Progression:** race count, unlock schedule, car levels, the saved wallet, the car collection, champion races.
4. **Garage:** port the car wash's paint, sticker and keep system without dirt, and draw the saved look on the race car.
5. **HUD and feel:** position, race timeline, effects and sounds, the first-3-minutes lessons.
6. **Track features and regions:** boost pads, jumps, tunnels with wings, water with fans (UFO water shader), region sets.
7. **Analytics and playtest:** the funnel (touch, race-01..race-20, first gate, first swap, first paint, champion-01) and playtime marks, judged against the first-3-minutes targets.

## 9. Decided, and still open

- **Decided:** the first races (through race 5) can't be lost.
- **Decided:** gates can be missed (they never fill the road).
- **Decided:** no ads for now.
- **Open:** gates as two side by side, or three in the three lanes? (Three suits the painted lanes.)
- **Open:** car levels bought with coins in the garage, or earned per car by racing it?
