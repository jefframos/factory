# Egg Run: game design (as built)

Egg Run is the default Eggs game type (it plays with no `?type`; Launch stays at `?type=launch`). It shares the sanctuary, economy, pets, gifts, rebirth and wardrobe with Launch and has its own save. This document describes what the game does today, with the real numbers. Where a number comes from code, the file is named so it can be changed in one place.

The live preset is **phase4**: phase3 unchanged (phase 2b tuned on the first playtest: the first eggs hatch at once, safe while learning, gentler chases), plus four more biomes past the jungle (section 3a, 17). The numbers below are phase 2's where phase3 doesn't change them (phase 1 plus the plan's step 2A: egg labels and carrying by egg size). Where it differs from the game before the plan (preset **baseline**), the baseline value is given in brackets. Presets are explained in section 17, and the plan's progress is tracked in [egg-plan/egg-run-evolution/PROGRESS.md](egg-plan/egg-run-evolution/PROGRESS.md).

- Tunables: `game/EggsConfig.ts` (`RUN`, `HUB`, `SHOES`, `HATS`, `WINGS`, `LAUNCH`, `FOLLOW`, `FAKE_PLAYERS`, `EGGS_FX`)
- Economy: `simulator/config/balance.ts` (`BALANCE`)
- Rules: `simulator/domain/Sanctuary.ts`
- Egg Run itself: `game/EggRun.ts`; world: `game/world/World.ts`; egg looks: `game/world/EggDesign.ts`
- Build (any platform, without touching `.env`): `BUILD_GAME=eggs npm run build-all` from the repo root → `dist/_builds_eggs/`
- Presets (the tunings under test): `simulator/variants/eggrunPresets.ts`; session metrics: `game/RunMetrics.ts`; Egg Run sim: `tools/sim-eggrun.ts`

## 1. The pitch

Run out of a safe hub into a lane of wild biomes, pick up an egg from a nest, and carry it back into your pen before the biome's guardian catches you. The egg hatches into an animal that earns coins forever. Coins buy luck, a faster treadmill, more pen space, shoes, hats, auras and wings (extra jumps in the air). Running on the treadmill makes you faster, and speed opens the next biome. Further and higher nests hold better eggs. Rebirth starts the run again with permanent multipliers.

Core loop, about 10 to 30 seconds per egg:

1. Leave the hub through the gap in the front fence.
2. Run to a nest. Walking into it picks the egg up.
3. Avoid the guardian, or outrun it, or jump onto the steps.
4. Walk into the pen through its gate. The egg drops to the middle of the pen and hatches.
5. Spend the coins and run on the treadmill, then go again.

## 2. Controls

| | Desktop | Touch |
|---|---|---|
| Move | WASD / arrows | Joystick |
| Camera | Mouse drag | Drag the screen |
| Jump | Space (again in the air with wings: 2 to 5 jumps by the pair) | JUMP button (touch only) |
| Grab an egg | Walk into the nest (automatic) | Same |
| Buy at a wing stand | Space, or the stand button | Stand button |
| Treadmill | Stop on it (automatic run); move to step off | Same |
| Shop (luck, treadmill, pen) | Stop at the SHOP counter for 0.35 s | Same |
| Panels | Side buttons: Shop, Animals, Book, Rebirth, Wardrobe | Same |

The player always runs: there is no walk speed. Jumps are full height.

## 3. The world (metres, +z is down the lane)

### Hub (safe; guardians never enter)
- Walkable area: x −28 to 16.5, z −24.5 to 11.2, with rock walls on three sides.
- The front fence at z = 11.2 has an 18 m gap (x −9 to 9) leading into the lane.
- Spawn: (0, 1.5), facing down the lane.
- **Pen:** one big shared pen, centred at (−12, −0.5), 15 × 18 m.
  - The fence is solid and knee-high (0.8 m), so it can be jumped.
  - The gate is 3 m wide, in the middle of the side facing the hub (x = −4.5).
  - A sign over the gate shows the spots used, e.g. `4/30`.
- **SHOP stand:** at (10.5, 2.5), with a vendor behind the counter who turns to face you within about 5 m. Stand in front of it to open the shop.
- **Treadmill:** at (7.5, 8.6), with a "RUN" sign beside it.
- **Wing row:** at the back (where the shoe stands were), two rows of 5 stand spots at z −13 and −17.5, starting at x −1 with 3.5 m between stands; 8 are used. A "WINGS" sign hangs over it.

### Lane
- Each biome is 30 m long and 18 m wide, fenced on both sides. A wall closes the far end of the last biome.

| Biome | z | Speed needed | Guardian |
|---|---|---|---|
| Meadow | 12 to 42 | 0 (open) | Cow |
| Forest | 42 to 72 | 100 | Deer |
| Jungle | 72 to 102 | 400 (baseline 1,200) | Tiger |

- **phase4 adds four more past the jungle** (section 3a): Lagoon (speed 800, Sea Lion), Desert (1,600, Sand Lion), Glacier (3,000, Ice Bear), Volcano (5,000, Magma Mammoth).

- **Locked biome:** a solid, unjumpable gate (4 m high) sits across its start, with a sign showing the speed needed. The ground is greyed out. The gate disappears the moment the biome opens.

### Nests (6 per biome, plus the super egg; baseline to phase2: the first 3 only)
| Nest | Position in biome | x | Height | Colour | Extra luck |
|---|---|---|---|---|---|
| Plain | 18% in (meadow z 17.4) | −3.5 (was 0) | ground | straw | +0 |
| Middle (the first chase's) | 50% in (meadow z 27) | −5 | ground | silver | +0.4 |
| Top | 80% in (meadow z 36) | 6 | 2.25 m, on the steps | gold | +1.0 |
| Plain 2 (phase2b) | 30% in | 5.5 | ground | straw | +0 |
| Middle 2 (phase2b) | 64% in | 5.5 | ground | silver | +0.4 |
| Plain 3 (phase2b) | 70% in | −6.5 | ground | straw | +0 |
| **Climb: course** (phase2b) | 44% in, on the last pillar | −7.5 | 3.6 / 3.75 / 3.9 m | gold | +1.0 |
| **Climb: tower** (phase2b) | 47% in, on the tower | 3 | 3.4 / 3.55 / 3.7 m | gold | +1.0 |
| **Super egg** (phase2b) | 94% in (meadow z 40.2), beside the guardian's bed | −6.5 | ground | pink, ring ×1.8 | (its own roll) |

- **No twins:** two eggs of the same species and look never show in one biome at once: a nest's roll is redone, up to 12 times, until it differs. What shows is still what you get. This leans a little towards rarer eggs (there are only a few commons).
- **Super egg:** one per biome. It shows once 3 eggs are home and the first chase is over, and comes back 90 s after one is taken home.
  - **Inside:** always one of the biome's three rarest species (odds 4 : 2 : 1, the rarest likeliest), always golden, crystal or rainbow (1 : 1.5 : 3.5), always colossal (`superEggFor`).
  - **Look:** ×1.6 a colossal egg, the block character's crown on top, turning slowly, a soft gold beam over it (16 m, see-through), sparkles circling (`superBeam`). Its label reads SUPER EGG, from 12 m, and wins over other eggs unless one is within 3.4 m.
  - **Risk:** taking it enrages the biome's guardian wherever it is, even asleep: it reacts in 0.25 s, runs ×1.1 its chase speed, and chases for 8 s (it still stops at the biome's edge). Colossal: ×0.65 speed and no jump, from the far end of the biome.
  - **Reward:** +40 power on top of the heavy egg's +10, and the animal.
  - The other players never take it.

- **New biome welcome:** until you own an animal from a biome, all its nests get +0.6 extra luck.
- **Refill:** a taken egg's nest refills 4 s after its egg is delivered.
- **Pick-up range:** 1.2 m across the ground (was 1.7: too many eggs were taken by accident), and within 1 m in height (so the top nest can only be taken from the top step).
- **Off the middle line:** the plain nest sits 3.5 m to the side, so running straight down the lane to the next biome doesn't pick its egg up. Browser tests found that at x 0 every trip to the forest took the meadow's plain egg on the way. Swerving past the middle nest (x −5) can still take its egg.
- **Egg label:** from 6 m away the nearest egg shows a label (`eggLabels`), so walking into it is a choice. It shows:
  - the rarity, in its colour and as a word
  - the look and size, when not plain
  - the income it would earn, e.g. `+12/s`
  - for a slow egg, its carry speed and jump, e.g. `SLOW ×0.65 · NO JUMP`

  The exact income can hint at the species; the plan accepts that. The label hides while you carry an egg, during a hatch and when a panel is open. (Baseline: no label.)

### Layout: stone climbing and lava (phase2b, `RUN.layout`)
Every biome has the same plan in stone with a grass top in the biome's colour. Each biome is 0.15 m taller than the one before.
- **Room:** each biome is 30 m wide and 40 m long (was 16 × 26), so the nests are spread out and you choose a way in (`RUN.lane`).
- **Jump course** (screen right, x −12, from 12 m in): four stone pillars, 1.6 m square, 1 m apart, each a jump higher than the last: 0.9 / 1.8 / 2.7 / 3.6 m in the meadow, up to 4 m in the jungle. A climb nest is on the last one.
- **Tower** (screen left, x 5, 18 m in): a 2 m stone tower, 3.4 / 3.55 / 3.7 m, too tall to jump onto. In front of it is a 1 m hop block: get on it, jump, grab the tower's edge, and you pull up. A climb nest is on top.
- **Seen from far:** the two high eggs stand over the lane, so from the hub you can see each biome holds more eggs than the ground ones.
- **Climbing:** every block's edge can be grabbed (the lava game's controller and hand pose), and you pull up on your own. Guardians can't reach you up there.
  - Grabbing needs empty hands. Carrying an egg you can't hang; walk off the edge to come down.
  - No egg is picked up while hanging or pulling up. A pickup then used to break the pose.
- **Lava** (forest and jungle only, small pools near the far end): the lava game's lava, bent with the world, in a low stone rim. Stepping in works like being caught: an orange flash, "TOO HOT!", back to the start, the egg back in its nest. Every pool can be jumped or walked round. Most lava is kept for a later **Inferno** biome (library3d's `inferno` pack).
- **Guardians** steer round blocks and pools by their nearest corner, and never stand in lava. **The guide's arrows** and **the other players** go round them too (`Detour.ts`; the other players add at most 3 corners on the way to one stop, so they can't get stuck).
- **No loose obstacles:** rocks, big plants and mossy rocks are only along the sides, never in the lane.
- **Ravine, not fences:** the lane runs along the floor of a ravine. Each side has three terraces of earth, every 4 m a little higher or lower (2.2 to about 7 m). The earth is in the biome's colours (sandy meadow, brown forest, red jungle) with a grass top, and the same terraces close off the far end. Trees, bushes and rocks stand on the terraces. The lane's invisible walls still stop you at the edge. The boxes don't overlap, so their faces don't flicker (z-fighting).
- **RUN sign** right above the treadmill (was 2 m to its side).

**Steps to the top nest:** three solid blocks across the lane, 3.4 m deep.

| Block | x | Top height |
|---|---|---|
| 1 | 0.5 to 2.5 | 0.75 m |
| 2 | 2.5 to 4.5 | 1.5 m |
| 3 | 4.5 to 8 | 2.25 m |

A jump reaches 1.22 m (jump speed 7 m/s, gravity 20), so each block is one jump. Walking off any edge drops you back down.

### Approximate distances (from the pen gate)
| Target | Distance | Time out (base speed) |
|---|---|---|
| Meadow plain nest | 18 m | 4 s |
| Meadow top nest | 38 m | 8.5 s |
| Forest top nest | 67 m | 13 s (at forest speed) |
| Jungle top nest | 97 m | about 14 s (at jungle speed) |

## 3a. More biomes (phase4)

The game played well, so phase4 changes nothing of phase3: it only adds content past the jungle (`MORE_BIOMES`, `MORE_SPECIES`, `MORE_MILESTONES` in `simulator/config/balance.ts`, added by `eggRunBalance` when the preset has `moreBiomes`). Launch is unaffected.

| Biome | Speed needed | Size | Guardian (ability) | Chase | Ground and scenery |
|---|---|---|---|---|---|
| Lagoon | 800 | 64 × 36 m | Sea Lion (charge) | 5.7 m/s | sand and shallow water; palms, leafy plants, mossy rocks, starfish |
| Desert | 1,600 | 72 × 40 m | Sand Lion (pounce) | 6.2 m/s | sand; cacti, cactus flowers, sandstone rocks, dead trees |
| Glacier | 3,000 | 78 × 44 m | Ice Bear (charge) | 7 m/s | snow; snowy pines, bushes, rocks, stumps, snowballs |
| Volcano | 5,000 | 84 × 48 m | Magma Mammoth (charge) | 7.6 m/s | ash; burnt trees, ash and ember rocks, glowing embers |

- **Wider, longer, branching** (`bigPlan` in `game/EggsConfig.ts`; the first three untouched: 30 m wide, as they were). Each biome is wider and longer than the last, and split its own way, so there are several ways through:
  - **Lagoon:** shallow water down the left with two sand islands (an egg on each, a palm), a cliff on the right with a spire off its end (an egg 5 m up), a second cliff near the end.
  - **Desert:** three mesas from alternate walls; the way through zigzags between them. An egg on each mesa, a sandstone spire off the middle one (5.6 m).
  - **Glacier:** two long ice ridges make three ways down; an ice spire off each (5.4 and 5.6 m), a frozen pond on the left.
  - **Volcano:** two lava rivers across half the lane (jumped, or gone round), a plateau in the middle with an obsidian spire on it (5.2 m), an obsidian ridge on the right with its own spire (5.8 m), lava at the far end.
- **Eggs up high:** each has the usual six nests, super egg, jump course, tower and steps, plus eggs on the ridges, islands and spires: 6 to 7 of 13 eggs are up high. Everything is climbable: up to ~1.2 m jumped onto, up to ~3.3 m by grabbing the edge. A spire stands about 1 m off a ridge, ~2.5 m above its top. Up high is safe from the guardian (`reachUp`).
- **Trees and boulders in the lane** (`groves`): placed by a seeded generator clear of the eggs, blocks, pools and steps; solid (walked round; guardians and NPCs go round them too).
- **Shallow water** (the lagoon, and the glacier's frozen pond): the lava's shader in blues (`waterLook` in `World.ts`: light caustics, foam at the shore and round the islands, a little see-through). Walking through it, the player is slower (`RUN.water.slow` 0.78). It never sends you home.
- **The end of the lane:** a cliff in four tiers (6 to 20 m) across the volcano's far end, in 4 m pieces, each a little higher or lower (one wide box sagged in the middle under the world's bend, leaving what stood on it floating), with rocks and burnt trees on it, and mountains of huge ash rocks behind with ember rocks on the peaks (a plain cone looked odd). The solid wall there is 40 m tall, and the side walls are 16 m (taller than the most wings can jump).
- **Tests:** the way through each wide biome is checked on foot (a grid search past the blocks, lava, steps, trees and boulders); every ground egg is reachable; every high egg's block is reachable; each has 5+ eggs up high, one 5 m or more.
- **Animals:** 12 a biome (48 in all, 80 with the first three), each a library model in the biome's own colours (palette recolours), the rarer ones with a hat (never the Armor, Boxing or Warrior hat: they don't fit an animal's head; `PET_HATS_UNFIT`, checked at startup), the legendaries bigger. Each has three colour variants (the penguins and bears: just their own). Income: Lagoon 55 to 430/s (about 2.2× the jungle), then about 5× the biome before: Desert 125 to 950/s, Glacier 625 to 4,750/s, Volcano 3,100 to 24,000/s.
  - **Lagoon:** Clownfish, Beach Crab, Tide Chick, Otter, Surf Dog, Pufferfish, Flamingo, Sea Lion, Koi, Pirate Monkey, Golden Koi, Captain Crab. The fish are the animal pack's fish model, first used here.
  - **Desert:** Sand Bunny, Fennec Fox, Scorpion, Dune Cat, Warthog, Gila Worm, Sand Lion, Cactus Chick, Sun Giraffe, Pharaoh Cat, Golden Scorpion, Mirage Fox.
  - **Glacier:** Snow Bunny, Emperor Penguin, Arctic Fox, Snow Chick, Husky, Walrus, Ice Bear, Reindeer, Mammoth, Aurora Cat, Crystal Penguin, Frost King.
  - **Volcano:** Ember Bunny, Lava Crab, Ash Cat, Magma Pig, Cinder Dog, Fire Worm, Obsidian Boar, Phoenix, Magma Mammoth, Inferno Tiger, Volcano King, Blaze Giraffe.
- **Eggs:** each biome its own pattern pair (lagoon hearts/zigzag, desert diamonds/spots, glacier stars/stripes, volcano zigzag/hearts).
- **Milestones:** Lagoon open 3K, Desert open 10K, 44 species 200K, Glacier open 50K, 56 species 1M, Volcano open 250K, 68 species 5M, 80 species 15M coins.
- **Rebirth** still opens with the jungle (`rebirth.opensWith`), as before: going on to the new biomes is the player's choice.
- **Scenery models:** Quaternius' (library3d) in `assets/models/nature-more.glb` (about 310 KB, 27 models, built by `npm --prefix games/eggs run assets`), fetched beside `nature.glb` (unchanged) and used only with phase4.
- **Pacing (Egg Run sim, guided player who goes on before rebirthing):** jungle 7:44, lagoon 11:40, desert 17:01, glacier 28:30, volcano 49:39. Desert and glacier arrive when they did before the lagoon (16:52, 28:56); the volcano ~5 min later (the biomes are longer). The lagoon at 650 speed came 22 s after the jungle (no jungle eggs at all), hence 800.

## 4. Eggs

### What an egg shows
An egg's contents are rolled when it appears in the nest, and you get exactly that animal.
- **Shell colour = rarity:** common green, uncommon blue, rare purple, epic orange, legendary gold, mythical pink.
- **Pattern = biome:** meadow has spots or hearts, forest zigzag or stripes, jungle stars or diamonds.
- **Shapes' colour = species:** each species of a biome has its own (white, yellow, pink, orange, cyan, navy, brown, lime, in the biome's order), so two species never lay the same-looking egg. Before, every common egg of a biome was the same green with white shapes. Launch's eggs change too (looks only).
- **Finish = look:**
  - golden: gold metal over the pattern
  - crystal: see-through blue
  - rainbow: the colours cycle
- **Size:** tiny ×0.8, normal ×1, giant ×1.45, colossal ×1.9.
- **Outline:** every egg has a dark outline (`eggOutline` switch) so it stands out from the grass.

### Odds
Luck makes rarer results more likely. Each step up the rarity, look or size ladder is weighted by (1 + luck) to the power of its rank.

| Table | Base weights |
|---|---|
| Rarity | common 50, uncommon 27, rare 15, epic 6, legendary 1.8, mythical 0.2 (only rarities a biome has count) |
| Look | normal 85, golden 10, crystal 4, rainbow 1 |
| Size | tiny 15, normal 75, giant 9, colossal 1 |

A nest's luck adds up as follows:
- **Luck upgrade:** 0.08 per tier above 1.
- **Depth in the biome:** 0.2 × how far in the nest is (0 to 1).
- **Cap:** these two together are capped at 0.8.
- **On top of the cap:** the nest's level bonus and the new-biome welcome.

Measured payoff in the meadow (4,000 rolls each):

| Nest | Average income per animal | Special look or size |
|---|---|---|
| Plain | 2.4/s | 26% |
| Middle | 3.6/s | 35% |
| Top | 6.3/s | 49% |
| Top, new biome | 9.9/s | 61% |

### Guarantees
- The very first egg, in the meadow's plain nest, is always a normal Bunny.
- The meadow's guardian sleeps until the first egg is in the pen (baseline: 3 eggs), so the first egg is free.
- **The first chase** (once per save): after the first egg the guide sends you to the meadow's middle nest. Its egg is never giant or colossal then. Picking it up wakes the cow, which chases gently this once: 3.4 m/s (normally 3.8), reacting after 0.8 s (normally 0.6), for up to 8 s. Until you escape it once, every meadow chase uses these gentler values. If you're caught, the same egg goes back in its nest and you can try again. Escaping and delivering pays a one-time +15 speed bonus. Saves that already had 2 or more eggs before this existed skip it, with no bonus.

### Carrying
- **Hold:** the egg is hugged in both arms using the character package's hold rig. Eggs bigger than 0.46 m across are shown smaller while carried.
- **Speed and jump by egg size** (preset `carry` and `jump`):

| Size | Run speed | Jump height | Income |
|---|---|---|---|
| Tiny | ×0.98 | full | ×0.75 |
| Normal | ×0.92 | full | ×1 |
| Giant | ×0.78 | ×0.65 (about 0.8 m: still one step at a time) | ×2 |
| Colossal | ×0.65 | none | ×4 |

  (Baseline: ×0.92 for tiny and normal, ×0.7 and no jump for giant and colossal.) Every nest can be reached and left by walking: the steps' edges drop you down. The browser test "heavy-routes" carries colossal eggs home from all three meadow nests and a giant from the top nest. Speed and jump go back to normal on delivery, catch or reload.
- **Delivery:** stepping into the pen delivers the egg; only the pen counts, so walking into the hub isn't enough.
  1. The egg drops to the pen's middle (1.05 s).
  2. It wobbles and hatches (0.55 s).
  3. The camera stays on the animal (1.7 s + 1 s in Egg Run, `RUN.revealLinger`) while the reveal card shows (2.2 s + 1 s).
  4. The animal then wanders off with the rest.
- **Hatching on a timer (phase2b, `incubate`):** a delivered egg doesn't hatch at once.
  - It hops onto a straw spot inside the pen's gate (8 spots, `RUN.incubator`) under a countdown ring.
  - Its timer by size: tiny 6 s, normal 8 s, giant 15 s, colossal 25 s, super egg 40 s. The save's very first egg takes 3 s.
  - When ready, "Egg Ready!" floats over it in place of the ring, the egg shakes, and the guide's arrows lead back to it ("Egg ready! Go hatch it!").
  - After the hatch, the new animal's rarity, name and coins a second float over it for 3.6 s (`hatchTag`).
  - Walking up to it (1.3 m) hatches it with the usual hatch and reveal, and the animal joins the pen. Not while carrying an egg, hanging, or with a panel open.
  - The delivery's speed is paid when the egg comes home; the animal, its coins and its discovery come at the hatch.
  - The timer is real time and saved (`incubating` in the save), so eggs left waiting are ready when you come back.
  - With all 8 spots taken, an egg hatches at once as before. Older presets always hatch at once.
- **Quick repeats:** a repeat hatch is shorter: a species you already have, normal look, tiny or normal size. The egg drops in 0.35 s, hatches in 0.35 s, and the camera and card stay 0.6 s, so the camera is back after 1.3 s. New species, special looks and giant or colossal eggs always get the full reveal. (Baseline: always the full reveal.)
- **What a delivery gives (speed, paid only when the egg is in the pen):**

| | Speed |
|---|---|
| A normal or tiny egg | +5 |
| A giant or colossal egg | +10 |
| A guardian chased you on the way and you got it home | +3 |
| A species new to you | +10 |
| Your first escape ever (once per save) | +15 |

  These replace the old flat +2 per catch, and rebirths multiply them. A caught egg pays nothing. (Baseline: +2 per catch.)
- **Full collection:** if you already own 60 animals, a nest won't let you pick up its egg, and the game says "Bag full", at most once every 3 s.

## 5. Guardians (one per biome)

- **Model:** a colossal version of one of the biome's animals, ×1.35 (about 2.6 m tall).
- **Look:** a red outline (`guardianOutline`), a "!" over its head when it sees you, and "Zzz" while asleep (`guardianMarks`).

| | Meadow (Cow) | Forest (Deer) | Jungle (Tiger) |
|---|---|---|---|
| Chase speed | 3.8 m/s | 4.4 m/s | 5.2 m/s |

phase4's: Lagoon (Sea Lion, charge) 5.7 m/s, Desert (Sand Lion, pounce) 6.2 m/s, Glacier (Ice Bear, charge) 7 m/s, Volcano (Magma Mammoth, charge) 7.6 m/s (section 3a).

**Shared values:**
- Patrol: 1.4 m/s between its nests, pausing 1 to 2.5 s at each.
- Sight: 7 m, or 10 m when you carry an egg from its biome.
- Reaction: 0.6 s after seeing you ("!"), then it chases.
- Gives up: after 5.5 s of chasing (the first chase: 8 s), or the moment you leave its biome. It then walks back and ignores you for 3 s.
- Catches you: within 1.1 m while you're below 0.9 m (you're safe on the steps).
- It never enters the hub, leaves its biome, or walks into the steps.

**Before the gentle first chase (phase2b):** the cow keeps to the far quarter of the meadow (its bed, the steps' foot), so it starts well away from the middle egg. That chase: 3 m/s (phase1/2: 3.4), reacts in 1.2 s (0.8), gives up after 7 s (8).

**Abilities (phase2b, `guardianAbilities`):** used in a chase, when you're on the ground in range, not in the first 1.2 s of a chase and never in the gentle first chase. Each shows on the ground first (red, filling up), and is committed before it goes: a sidestep beats it.

| | Deer: charge | Tiger: pounce |
|---|---|---|
| Range | 2.5 to 6 m | 2.5 to 7 m |
| Warning | 0.7 s, an arrow along its line | 0.85 s, a circle where you stood |
| Attack | 0.65 s straight at ×1.6 its chase speed (about 4.6 m); touching catches | 0.45 s leap onto the circle; within 1.3 m of the landing catches |
| Rest after | 1.2 s | 1.4 s |
| Again after | 5 s | 6 s |

A pounce onto the steps isn't tried. The cow has no ability.

**Caught:** the screen flashes red (`caughtFlash`), "CAUGHT!" shows, the egg goes back into its nest, and you return to the spawn point. Every guardian that was chasing gives up.

**Escape design:** you can always escape. You start at 4.5 m/s, and it takes 0.6 s to react and gives up after 5.5 s. A heavy egg (3.15 m/s at base speed) can be caught by any guardian, which is the risk that comes with the reward.

## 6. Speed (the treadmill)

"Power" is speed in Egg Run.

**Run speed** = 4.5 m/s × speed factor × (1 + 3% per pair of designer shoes owned) × the carry factor.

The speed factor is 1 + 0.5 × √(power / 1200), capped at 2:

| Power | Factor | Run speed |
|---|---|---|
| 0 | 1.00 | 4.5 m/s |
| 100 (Forest) | 1.14 | 5.15 m/s |
| 1,200 (Jungle) | 1.50 | 6.75 m/s |
| 4,800 or more | 2.00 | 9 m/s (cap) |

**On the treadmill:**
- Stop on the belt and you run in place automatically, outside the physics, playing the run animation.
- Each step pays power and shows "+n". A step comes every 0.5 s ÷ pace, where pace = 1 + 0.12 × (treadmill tier − 1). The belt and your legs speed up with the pace.
- Move the stick or jump to step off.

**Treadmill tiers (shop):**

| Tier | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Cost | free | 150 (baseline 300) | 1.8K | 7.5K | 28K | 100K | 380K | 1.3M |
| Power per step | 1 and 2, alternating (baseline 1) | 2 | 3 | 5 | 8 | 12 | 18 | 25 |
| Power per second | 3 (baseline 2) | 4.5 | 7.4 | 13.3 | 23 | 38 | 61 | 92 |

Rebirths multiply power gains by 1 + 0.25 per rebirth.

The first two eggs (the Bunny, then the first chase) pay about 48 speed together: 5 + 10 new, then 5 + 3 escaped + 10 new + 15 first escape. The forest's 100 then takes about 17 s on the treadmill at tier 1, or a few more eggs. The jungle needs 300 more: about 40 s at tier 4, or roughly 25 to 40 eggs. (Baseline: the forest took about 50 s of treadmill. The jungle's 1,100 more took about 83 s at tier 4, or 50 s at tier 5.)

## 7. Coins and upgrades

### Income
- **Per animal in the pen:** species income × look (normal 1, golden 2, crystal 3, rainbow 5) × size (tiny 0.75, normal 1, giant 2, colossal 4).
- **Multiplier:** income is × (1 + 0.5 per rebirth) × (1 + the pets' bonus).
- **Offline:** while away you earn 25% of your income, for up to 2 hours.
- **Selling:** an animal sells for 5 × its income × look × size. The last one of a species asks for confirmation; protected animals can't be sold.

| Meadow (8) | /s | Forest (12) | /s | Jungle (12) | /s |
|---|---|---|---|---|---|
| Bunny (common) | 1 | Caterpillar (common) | 5 | Parrot (common) | 25 |
| Chick (common) | 1 | Bee (common) | 5 | Monkey (common) | 25 |
| Penguin (common) | 1 | Crab (common) | 5 | Sunset Parrot (common) | 27 |
| Cat (uncommon) | 1.5 | Beaver (uncommon) | 7.5 | Koala (uncommon) | 38 |
| Dog (uncommon) | 1.5 | Hog (uncommon) | 7.5 | Panda (uncommon) | 38 |
| Pig (rare) | 2.5 | Polar Bear (uncommon) | 7.5 | Elephant (uncommon) | 40 |
| Cow (epic) | 4 | Fox (rare) | 12 | Tiger (rare) | 60 |
| Royal Bunny (legendary) | 7 | Ember Fox (rare) | 14 | Lion (rare) | 65 |
| | | Deer (epic) | 20 | Giraffe (epic) | 100 |
| | | Frost Deer (epic) | 24 | Candy Elephant (epic) | 110 |
| | | Pirate Hog (legendary) | 35 | King Panda (legendary) | 175 |
| | | Queen Bee (legendary) | 40 | Fire Lion (legendary) | 190 |

There are 32 species (80 with phase4's biomes, section 3a): meadow 8, then 12 a biome, rows of four in the Index (a bigger biome later adds four more). The rarer ones wear hats. Some reuse a model in their own bright colours, taller the rarer they are (`scale`: 1.1 to 1.3). Each biome earns about 5 times more than the one before.

- **Colour variants (Egg Run):** besides its own colours, each species has three more (e.g. White, Blue, Black Bunny), rolled on every catch: 60 / 25 / 11 / 4%, leaning rarer with luck. They earn and sell × 1, 1.25, 1.6, 2.5. The panda, King Panda, penguin and polar bear have only their own, because their bodies use the eyes' colours. The name shows the colour (the reveal card, the hatch tag).

### Shop (SHOP stand)
- **Opening it:** a green circle on the floor in front of the vendor; stand in it a moment and the shop opens. The stall has a collider. The vendor's look is fixed (`HUB.shop.vendorSeed`).
- **Tabs:** Upgrades (the rows below), then Shoes, Hats and Auras (cards, three a row: the picture, name, what it gives, and the price / WEAR / ON button).
- **Upgrade rows (as dig's):** picture, name, now → next, a level bar (a segment a level: green bought, yellow next, grey to come; one long bar for the pen's 26 levels) and the price. All five fit without scrolling.
- **Pen sign and row:** animals in the pen out of its spots (2/8), not spots out of the most (was 8/30, which read as animals).

| Row | What | Costs |
|---|---|---|
| LUCK | +0.08 luck per tier (gear tier) | 100, 500, 2K, 7K, 25K, 90K, 320K, 1.1M, 3.5M (tiers 2 to 10) |
| TREADMILL | see section 6 | see section 6 |
| PEN | +1 spot: 4 to start, 30 at most. The best animal in storage moves into the new spot at once |
| FASTER EGGS | Each level: the hatch wait × 0.88 (8 levels: 64% faster). Only with a hatch timer | 250, 800, 2.5K, 7K, 20K, 60K, 180K, 500K |
| COIN BOOST | Each level: +10% of all coin income (10 levels: +100%) | 400, 1.2K, 3.5K, 10K, 28K, 80K, 220K, 600K, 1.6M, 4M | 100 (baseline 150), 350, 800, 1.8K, 4K, 8K, 16K, 32K, 65K, 130K, 250K, 450K, 800K, 1.4M, 2.4M, 4M, 6M, 9M, 13M, 19M, 27M, 38M, 52M, 70M, 95M, 125M |

- **Pen full:** walk into your pen with every spot taken and the big button turns red, **SELL** (a toast says "Pen full! Sell animals or buy more room" once a visit). It opens the Animals panel already in sell mode. Not while carrying an egg.
- **Collection limit:** you can own 60 animals in all. Those that don't fit in the pen wait in storage, and the Animals panel moves them.

### Shoes (the shop's Shoes tab)
- **9 designer pairs** (the wardrobe's) at 200 (baseline 300), 600, 1.2K, 2.5K, 5K, 10K, 20K, 40K and 80K coins, bought through the wardrobe's purchase (as the auras). You put them on at once; WEAR puts an owned pair back on.
- **Each pair owned: +3% run speed, permanently** (rebirths included): +27% with all nine.
- (Until 2026-12-09 they were stands at the back of the hub, with a 10th stand free for an ad. The stands are the wings' now.)

### Hats (the shop's Hats tab)
- The block pack's hats (the wardrobe's), for coins, just for the look: 18 for sale, cheapest first (Cashier, Green, Chef, Hard hat...), the Viking, Warrior and the Crown last. Prices `HATS.prices`: 250, 400, 600, 900, 1.3K, 1.8K, 2.5K, 3.5K, 5K, 7K, 10K, 14K, 20K, 30K, 45K, 70K, 100K, 200K (the Crown).
- ON (worn): tap to take it off.

### Wings (stands at the back of the hub)
- **8 pairs** on stands where the shoe stands were (`WINGS`, `game/WingShop.ts`). Each stand's tag shows its jumps (a yellow "3 JUMPS" badge) over its price, OWNED or WEARING. Bought with coins, worn at once. Owned and worn are in the save (`wings`), kept through rebirth.
- **On a pad:** the big button moves from its corner to the middle of the screen's bottom, bigger, pulsing and rocking, with a yellow glow behind it and a line over it ("Fairy Wings: 3 JUMPS"). It shows the price (green when you can afford it) or WEAR.
- **Worn: more jumps before landing** (`jumps`, 2 = a double jump), each in the air the pair's `lift` × a jump. The wings flap with each.

| Wings | Rarity | Price | Jumps | Air jump |
|---|---|---|---|---|
| Angel | common | 1K | 2 | × 0.8 |
| Leaf | common | 3K | 2 | × 0.9 |
| Fairy | rare | 8K | 3 | × 0.85 |
| Ice | rare | 20K | 3 | × 0.95 |
| Fire | epic | 50K | 4 | × 0.9 |
| Bat | epic | 120K | 4 | × 1 |
| Gold | legendary | 300K | 5 | × 1 |
| Rainbow | legendary | 800K | 5 | × 1.1 |

- **Models:** the library's wing icon (Layer Lab `PictoIcon_Wing`) painted in each design's colours with a dark outline, then made a thick 3D piece (`tools/models/icon-to-mesh.mjs`): `node games/eggs/tools/bake-wings.mjs` writes `assets/models/wings/<id>.glb` (about 90 KB each, loaded only when shown). One wing; the game mirrors it for the pair.
- **On the back:** at the shoulders, behind the body (`WINGS.size`, `root`, `back`, `up`, `spread`), with a slow flutter.

### Auras (the shop's Auras tab)
The character package's own auras (the wardrobe's aura items: its trails, sparkles, embers, confetti and glow), drawn by the package's `Aura` as in lava. The shop sells them for coins, through the wardrobe's purchase (as the shoes and hats), so they're owned and worn in the wardrobe save and kept through rebirth. One worn at a time; it makes you faster: speed × (1 + its bonus). The card's frame shows the rarity; the button shows the price, WEAR (owned) or ON (worn: tap to take it off).

| Aura | Rarity | Speed | Price |
|---|---|---|---|
| Sunset trail | common | +3% | 500 |
| Ocean trail | uncommon | +5% | 1.5K |
| Starlight | uncommon | +7% | 5K |
| Embers | rare | +10% | 15K |
| Candy swirl | rare | +13% | 40K |
| Aurora trail | epic | +16% | 100K |
| Confetti | epic | +20% | 250K |
| Galaxy glow | legendary | +25% | 600K |
| Rainbow trail | mythical | +30% | 1.5M |

### The bin (on the screen's right from the start view, past the pen's front corner, x −7.5, z 10.1: off the way home to the gate)
- A trash can (library3d City2 `Trash_Can_03`, 1.25 m tall). While you carry an egg, a red ring marks its spot (1.7 m).
- In the ring with an egg, the button turns red: **THROW EGG**. The first press asks (**SURE?**, with a tick); a second press within 3 s throws the egg away. Walking off cancels. On a keyboard Space presses it, so a single jump never throws an egg away.
- The egg goes back in its nest, as it was, and nothing is paid. Any chasing guardian gives up.

### Wardrobe
Clothes come from the character package: the free items are free, the rest cost one rewarded ad each. Coins don't buy clothes here. The shop sells the shoes, hats and auras: the wardrobe hides those until owned (then they're worn there too), and its Aura tab is hidden.

## 8. Pets (followers)

- **Slots:** 3 follow slots, +1 per rebirth, up to 6. An animal either follows you or sits in the pen, never both.
- **Choosing pets:** in the Animals panel, BEST fills the pen with your best earners and makes your next best follow you. The paw circle on each card toggles one animal.
- **Bonus:** each pet adds a share of all your coin income, by rarity × look.

| | Common | Uncommon | Rare | Epic | Legendary | Mythical |
|---|---|---|---|---|---|---|
| Bonus | +2% | +3% | +5% | +8% | +12% | +20% |

The look multiplies that bonus: golden ×1.5, crystal ×2, rainbow ×3.
- **How they move:** they trot behind you in formation at 75% of their pen size, catching up faster the further behind they are (up to 9 m/s), and jump straight to you past 12 m.

## 9. Rebirth

- **When:** available once the jungle is open (phase4 too: not the volcano), for 1.5M coins. Each rebirth after that costs 3 times more (4.5M, 13.5M, and so on).
- **Resets:** coins, power (speed), luck tier, treadmill tier, faster eggs, coin boost and the opened biomes.
- **Keeps:** all animals, pen spots, pets, the Book, shoes, hats, auras, wings and clothes.
- **Gives:** +0.5 to the coin multiplier, +0.25 to the power multiplier, and +1 pet slot.
- **After a rebirth:** you return to the spawn point if you were in the lane, and the guide only shows the next biome's speed.
- **Pacing (Egg Run sim, simulated active time; see section 17):** the first rebirth comes at about 30 min for an active player who takes the top nests (99 of 100 runs reach it within 40 min). Guided and cautious players mostly haven't reached it at 40 min. The Launch sim's 22 min doesn't apply to Egg Run.

## 10. Free rewards (paid at once, no claim screen)

**Playtime gifts:** the gift box counts down on screen, and its clock only runs while playing. Each gift pays the larger of a minimum or a number of seconds of current income:

| At | 1 min | 3 min | 5 min | 10 min | 15 min | 25 min | 40 min |
|---|---|---|---|---|---|---|---|
| Minimum | 20 | 50 | 100 | 250 | 500 | 1,200 | 3,000 |
| Or seconds of income | 5 | 8 | 15 | 20 | 25 | 30 | 40 |

**Daily streak:**
- When it's paid: the first start of each day after the first day you played.
- How the streak counts: it goes up on consecutive days and goes back to 1 after a missed day.

| Day | 1 | 2 | 3 | 4 | 5 | 6 | 7+ |
|---|---|---|---|---|---|---|---|
| Minimum | 100 | 200 | 350 | 500 | 800 | 1,200 | 2,500 |
| Or seconds of income | 30 | 40 | 50 | 60 | 75 | 90 | 150 |

**Milestones** (coins):

| Milestone | Coins |
|---|---|
| First animal placed | 50 (baseline 30) |
| 5 catches | 40 |
| 3 species | 60 |
| 6 species | 150 |
| Forest open | 100 |
| 12 species | 1,500 |
| Jungle open | 1,000 |
| 24 species | 20,000 |
| All 32 species | 60,000 |

## 11. Guide (tutorial)

The guide resumes from the save. Each step shows a banner, and the steps that need a walk also draw an arrow path on the ground.
1. **GRAB AN EGG:** the path leads to the meadow's plain nest.
2. **BRING IT TO THE PEN:** the path leads to the pen gate. This shows whenever you carry an egg, and reads **RUN! TO THE PEN** once a guardian has chased you.
3. **GRAB THE MIDDLE EGG:** the first chase (section 4). The path leads to the meadow's middle nest. This step lasts until you escape once and get the egg home.
4. **BUY AN UPGRADE:** shown only while you haven't bought any luck, treadmill or pen yet and can afford one. The path leads to the SHOP. It ends when you buy something or the forest opens.
5. **SPEED FOR FOREST:** with a speed counter (e.g. 48/100).
   - While the treadmill needs more than 20 s, it reads **EGGS = SPEED FOR FOREST** and the path leads to a meadow nest.
   - Within 20 s, it reads **TREADMILL: 17s TO FOREST** and the path leads to the treadmill.
   - On the belt it reads **KEEP RUNNING!**.
   - (Baseline: straight to the treadmill after the first egg.)
6. **GRAB A FOREST EGG:** the path leads to the forest's first nest.
7. **Done:** the banner shows the next biome's speed target. After any rebirth the guide goes straight to this step.

## 12. The world around you

- **Each biome its own ground (`BIOME_PLANS`):** Meadow 40 m, Forest 48 m, Jungle 56 m, each laid out differently. Meadow: jump course left, tower right, steps (top nest) right. Forest, the other way round: steps and top nest left, jump course right and deeper, tower left. Jungle: tower early on the right, jump course deep in left of the middle, steps right. Nests, lava pools and climbing heights per biome.
- **Lava gaps between biomes (`RUN.gap`):** the next biome starts 1.4 m on, and the gap is lava: jump it. The gate stands at its near edge (a locked biome stops you before the lava). Stepping in sends you home, the egg back in its nest. A 2.2 m stone bridge runs along the right-hand wall for heavy eggs (colossal: no jump; giant: 65%). Made-up players hop over it. The lava's surface has a vertex every few metres, so it bends with the ground (one quad sank under the grass). The biome's name sign hangs over the lane above it.

- **Rivals (phase2b, `rivals`; `RIVALS` in EggsConfig):** four made-up players who stay the whole visit, in place of the passers-by below.
  - **Bigger hub:** with rivals the hub runs from x −28 to 30 and back to z −56 (was −28 to 16.5, back to −24.5), with the same front fence. Launch keeps the old hub.
  - **Pens down both sides:** every pen looks like the player's: 15 × 18 m, the same floor, fence and sign. Each sign shows the owner's name over a count: "YOU" with your spots (e.g. 3/10), or a rival's name with the animals they've hatched.
    - Your side (screen right): your pen at the front, then two rival pens behind it (middles at z −20.5 and −40.5).
    - The other side: the shop and treadmill at the front as before, then two rival pens (x 14). Their gates face the middle aisle (x 1).
  - **Wings:** the stands are in the open field beside the shop and treadmill (screen left from the start): 3 rows of 4 from x 14.5, z −6 to 3 (8 used), with their sign behind at z −9.
  - **The aisle:** the rivals walk to and from the lane along it.
  - **Giant scoreboard** at the back of the aisle (x 1, z −52), 14 × 9 m on two posts, facing the lane so it's seen when coming home. It shows the same TOP SPEED ranking as the HUD's board: medals for the top three, the player's row green, aura dots.
  - **Big animals:** their eggs go to their own pen, sit there 4 s shaking, then hatch into a giant or colossal animal. A better rival gets colossal ones more often, and special looks too. A pen shows its 6 biggest animals (3 on phones), and each rival starts with 1 to 4.
  - **Skill and speed:** the skills are ×0.7, ×1, ×1.35 and ×1.8.
    - Their speed starts at the player's speed × skill + 15.
    - They earn 6 × skill per egg home and 1.2 × skill a second on the treadmill.
    - They run at 4.5 m/s × runSpeed(their speed) × 0.75, so better players are faster.
    - They're caught on 40% ÷ skill of trips, and they go for an egg 80% of the time, otherwise the treadmill or their pen.
  - **Scoreboard** (top left, under the gift, "TOP SPEED"): everyone by speed, the player's row in green, refreshed twice a second. Climbing a place shows a toast ("YOU'RE #2!", "YOU'RE THE FASTEST!").
  - **Auras:** the three best-placed rivals wear one: gold for 1st, purple for 2nd, blue for 3rd. It's a glowing disc, a column of light and rising sparkles, and the 1st's is bigger. The scoreboard marks them with a dot in that colour. The player has no aura.

- **Fake players:** up to 3 at once (2 on phones). One arrives every 4 to 12 s and stays 60 to 150 s.
  - **Look:** random outfits, a name tag (visible within 22 m), and 1 to 3 pets (1 to 2 on phones), sometimes golden or giant.
  - **What they do:** they visit the shop, the treadmill (where they run on it), and the pen. They never collide with you.
  - **Not stuck (fake players and rivals):** each walks its own line (noise on the lane mouth and nest stops, its own pace ± 12%). Boxes that touch once padded (the stairs, the pillar course) are gone round as one, and never the box it's walking into. If one gets no nearer where it's going for 5 s (`FAKE_PLAYERS.stuck`), it shrinks away and pops up at the hub, as a caught one does (a leaving one just goes).
  - **Egg trips (Egg Run):** more than half the time they walk down the lane to a ground nest, take its egg (a real one, so it refills 4 s later), and carry it in both arms to the pen, where it goes in. They never take the super egg, the first animal, the first chase's egg, an egg up the steps, or any egg within 12 m of you. About a third are caught on the way home: they vanish with the egg and turn up at the hub with nothing, as you would. (Before: they swung at the throw pad as in Launch.)
- **Vendor:** stands behind the SHOP counter.
- **Ads:**
  - **Commercial breaks:** only at natural breaks, 2.5 s after the jungle (or a later biome) opens and after a rebirth. Never in the tutorial or a reveal.
  - **Rewarded ads:** only when you choose one (wardrobe items).
- **Saves:** the game saves under `eggs.eggrun.v1`, separately from Launch. The wardrobe, economy and boy/girl choice are shared across the game types.

## 13. Effects switches (dev panel, `?dev`)

| Switch | What it does |
|---|---|
| `worldBend` | Curves the world away from the camera's focus |
| `sky` | Sky and clouds |
| `cameraFollow` | Camera follows the egg's drop |
| `eggSparkle` | Sparkles when a special egg lands (Launch) |
| `hatchBurst` | Burst when an egg hatches |
| `coinPops` | Floating coins for milestones |
| `animalWander` | Pen animals wander |
| `rainbowCycle` | Rainbow colour cycling |
| `pets` | Your pets following you |
| `fakePlayers` | Fake players in the hub |
| `eggOutline` | Dark outline on eggs |
| `guardianOutline` | Red outline on guardians |
| `guardianMarks` | "!" and "Zzz" over guardians |
| `caughtFlash` | Red screen flash when caught |
| `eggLabels` | The label over the nearest egg |
| `guardianAbilities` | The deer's charge and the tiger's pounce |
| `superBeam` | The super egg's beam of light and sparkles |
| `hatchTag` | The new animal's rarity, name and coins floating up after its hatch |
| `rivalAuras` | The top three rivals' auras |
| `playerAura` | The aura you wear (the character package's) |
| `playerWings` | The wings you wear (off: not drawn; the extra jumps stay) |
| `wingFlap` | The worn wings' flutter and their flap on each air jump |
| `rarityGlow` | The rim of light round rare, epic, legendary and mythical animals |

The dev panel can also add coins (+1,000 or +1M) and power (+25), open every biome, give the next gift now, reset the save, and switch the game type.

The **Cheats** panel (Egg Run, `?dev`; never saved, all off on reload):
- **Open all areas:** every biome's gate gone and its nests and guardian live, without the power (the save's power and opened biomes stay as they were). Eggs brought home from there still count.
- **God mode:** guardians give up when they reach you, and lava does nothing.
- **Fly:** no gravity or walls; move as usual, Space or E up, Shift or Q down (keyboard), at **Fly speed** (4 to 60 m/s). Off: you fall from where you are.
- **Go home** and **Go to <biome>** (each biome's start, facing in).

The **Egg Run preset** panel has:
- one button per preset (it reloads with `?preset=`; reset the save for a clean comparison)
- live monitors of the session funnel and trips
- **Print run metrics (console)** (section 17)

## 14. Loading and smoothness

**Loading screen:** the core `HtmlLoader`, as the other games (`loader.config.ts`: sky blue to meadow green, a golden bar), up from the first line. Its bar moves at each load step (platform, assets, character) and it fades once the first frame is ready, or on a load error.

The first frame needs only the hub, the character and the meadow. Everything else is prepared in the background, a piece at a time, so nothing is built mid-play:
- **Animals:** the models for every species in the open biomes and the next one.
- **Reveal pictures:** each species' card picture, drawn ahead because drawing it reads back from the GPU and would stall the reveal.
- **Eggs:** each species' egg textures, and one egg of each look with its shaders compiled.
- **When a biome opens:** the warm-up runs again for the biome after it.
- **Guardians:** made after the first frame (after the first catch's animal), only for the open biomes and the next; a later biome's when the one before opens. Hidden until their biome opens, textures uploaded and shaders compiled. The red outline uses one shader for all guardians.
- **Waited for before the first frame (only):** the two UI atlases with the font (woff2, 96 kB; was a 420 kB TTF), nature.glb, the character, the save. Egg Run fetches the treats (foods.glb) only when the shop first pictures one; Launch still waits for them.
- **Split from the main script:** the first visit's boy/girl choice (with gsap), started after the first frame, and the `?dev` overlay. Main script 1,862 → 1,731 kB (542 → 497 kB gzipped).
- **Fake players and rivals:** none come until the first catch's animal and the guardians have loaded (or 8 s, `FAKE_PLAYERS.beginBy`). Then one at a time, `rivalEvery` 1 s apart, each fully loaded and prepared before it pops in; a rival's pen animals appear as they load.

## 15. Analytics events

| Event | When |
|---|---|
| `game first-input` | The first tap or key |
| `body <boy\|girl> pick` | The boy or girl choice |
| `tutorial <step> complete` | Each guide step finished |
| `catch <n> complete` | Each of the first 10 catches |
| `egg <look> grab` | An egg picked up (kept for history) |
| `egg <size-look> pickup` | An egg picked up, with its size |
| `egg super pickup` / `complete` / `fail` | A super egg picked up, home, or caught with it |
| `egg <size-look> discard` | An egg thrown away at the bin |
| `guardian <biome> charge\|pounce` | A guardian's ability began (its warning) |
| `egg caught fail` | Caught by a guardian (kept for history) |
| `expedition <biome> start` | Walked from the hub into the lane without an egg (once per trip) |
| `expedition <biome> complete` | An egg delivered into the pen |
| `expedition <biome> fail` | Caught |
| `chase <biome> start` / `start-intro` / `start-rage` | A guardian began chasing (`start-intro`: the gentle first chase; `start-rage`: after its super egg) |
| `chase <biome> escape` | A chase ended without a catch (gave up, or you left the biome) |
| `training <tier> start` / `end` | Stepped onto or off the treadmill |
| `gate <biome> locked` | Walked up to a locked biome's gate (once per approach) |
| `sanctuary full block` | An egg refused because the collection is full |
| `biome <id> unlock` | A biome opened |
| `upgrade <what-tier> complete` | A shop upgrade bought |
| `shoes <item> buy` | A pair of shoes bought |
| `rebirth <n> complete` | A rebirth |
| `gift playtime\|day-n claim` | A gift paid |
| `wardrobe outfit change` | The outfit changed |
| `panel wardrobe open` | The wardrobe opened |

## 16. Not built yet

- Speed-based gates are the only kind. Pet Simulator and similar games usually charge coins at each zone gate.
- There are 3 biomes and 21 species. No mythical species exist yet, though the odds tables include the rarity.
- Leaderboards, codes and events.
- The rest of the plan (egg-plan phases 2B, 3 to 5): new forest and jungle layouts, Desert and Frozen Lands, Auto Place Best, Book rewards, mastery nests. See PROGRESS.md.
- Every time in section 17 is simulated. The first real playtest (2026-12-09: 589 gameplays, 4:50 average) is in egg-plan/egg-run-evolution/PROGRESS.md: trips fail 31 to 35% of the time, well over the sim's `ASSUME`.

## 17. Presets and metrics

**Presets** (`simulator/variants/eggrunPresets.ts`): a preset is a named set of the numbers under test, applied over the shared balance without changing it, so Launch is unaffected.
- `baseline`: the game before the plan.
- `phase1`: the first-session changes (section 4, 6, 11).
- `phase2`: phase 1 plus 2A (egg labels; carry and jump by size).
- `phase2b`: phase 2 plus six nests a biome, the super eggs, the gentler first chase with the cow kept away, and the deer's charge and the tiger's pounce (2C). Kept as the rollback.
- `phase3`: phase 2b tuned on the first playtest. The first three eggs hatch at once. The first eggs, and each new biome until its first animal, are safe: no catch, and lava puts you back. Meadow and forest guardians are slower and chases shorter. The super egg's guardian is less fierce, and a lost super egg pays 15 power. Kept as the rollback for phase4.
- `phase4`: phase3 unchanged plus the lagoon, desert, glacier and volcano (section 3a). This is the live preset (`DEFAULT_RUN_PRESET`, version `eggrun-phase4-2`).
- With `?dev`, `?preset=<id>` or the dev panel picks another. Without `?dev` the default always plays.

**Session metrics** (`game/RunMetrics.ts`, dev only): kept in memory for one page, never saved or sent.
- Counted in active seconds only: after the first input, with no pause, hidden tab, ad or open panel.
- Records the first time of each milestone: first delivery, chase, escape, failure, upgrade, heavy egg, shoes, a full pen, forest, jungle, desert, glacier and volcano open, first forest and jungle egg.
- Counts pickups, deliveries, chases, escapes, failures (including heavy-egg failures) and gate bumps, super egg pickups, deliveries and failures, and guardian abilities used, plus the treadmill's share of the first 2 minutes. Milestones also record the first super egg picked up and home.
- Every summary carries the preset's version (now `eggrun-phase4-2`), so results from different tunings never mix.

**Tests:**
- `npm --prefix games/eggs test`: 15 rule tests (rewards, one-time flags, saves and migration, luck tables, offline income, Launch isolation, carry by size).
- `npm --prefix games/eggs run test:browser`: 7 scenarios played in Chromium with real keys. 72/72 passed on 2026-12-08:
  - first session (first egg, first chase and escape, shop, treadmill, forest)
  - caught and retry
  - heavy-egg routes
  - reloads before, during and after a delivery
  - an old save's migration
  - Launch unchanged
  - a touch screen booting
- Results and screenshots go to `games/eggs/tests/output/` (gitignored).

**Egg Run sim** (`npm --prefix games/eggs run sim:eggrun [minutes] [seeds]`): 100 seeds × 40 simulated active minutes for each preset and player type.
- **Real in the sim:** the economy, the nests' luck, the hub's distances, run and carry speeds, the treadmill's rate and the hatch times.
- **Assumed** (`ASSUME` in the file, to be replaced with real metrics): how often a trip meets a chase and how often a chase ends in a catch.
- **Player types:**
  - guided: follows the guide, middle nests
  - cautious: plain nests, trains early
  - active: top nests, little training
  - novice: guided, slower, catches more

Medians (2026-12-08):

| Milestone | baseline guided | phase1 guided | phase1 cautious | phase1 active | phase1 novice |
|---|---|---|---|---|---|
| First egg home | 0:12 | 0:12 | 0:12 | 0:10 | 0:17 |
| First chase | 1:28 | **0:25** | 1:42 | 0:26 | 0:35 |
| First upgrade | 1:12 | 1:02 | 0:52 | 1:04 | 1:16 |
| Forest open | 1:09 | **0:59** | 0:49 | 1:22 | 1:12 |
| First forest egg | 1:44 | 1:35 | 1:19 | 2:01 | 2:24 |
| Jungle open | 14:34 | **7:57** | 4:41 | 6:44 | 10:16 |
| First rebirth (reached by 40 min) | 37:50 (15%) | 36:59 (38%) | 38:52 (4%) | 29:51 (99%) | 37:09 (3%) |
| Treadmill share of the first 2 min | 41% | **14%** | 24% | 12% | 14% |
| Eggs home per 10 min | 15.7 | 15.5 | 17.4 | 14.8 | 10.1 |

**What the sim says:**
- Phase 1 brings the first chase into the plan's 30 to 40 s window for guided players (0:25).
- It cuts treadmill time in the first two minutes from 41% to 14%.
- It opens the forest in about a minute.
- The jungle (target 4 to 5 min) is reached at 4:41 by cautious players but about 8 min by guided ones. The guide only sends players to the treadmill when it needs 20 s or less, so guided players train little.
- Next things to tune:
  - the guide's treadmill threshold
  - the jungle gate
  - the per-delivery rewards
