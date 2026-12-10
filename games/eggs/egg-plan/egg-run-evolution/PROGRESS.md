# Egg Run evolution: progress log

The as-built numbers live in [games/eggs/EGG-RUN.md](../../EGG-RUN.md); this file tracks the plan's phases: what's done, what's skipped or blocked, and the metrics each change produced. Newest entry first.

## Status

| Phase | State |
|---|---|
| 0: audit, baseline, harness | Done: unit tests, browser tests and the Egg Run sim all run. |
| 1: first chase and pacing | Built and tested in the browser (preset `phase1`). |
| 2A: egg labels, carry by size | Built and tested in the browser. Live as preset `phase2`, the default. |
| 2B: layouts | First pass built: a climb tower (grab its edge, as the lava game) and two lava pools in every biome, themed. Not the plan's exact forest and jungle shapes yet. |
| 2C: guardian abilities | Built: the deer charges, the tiger pounces (preset `phase2b`, the default). The cow kept its chase but is kept away before the first chase. |
| Beyond the plan (owner's requests) | Super eggs, other players on egg trips, the bin, no look-alike eggs. All in `phase2b`. |
| 3 to 5 | Not started |

**How to test:**
- `npm --prefix games/eggs test` runs the rules' unit tests (node).
- `npm --prefix games/eggs run test:browser` plays the game in Chromium with real keys. Add `-- --headed` to watch, or `-- --only first-session` for one scenario. It writes a report and screenshots to `games/eggs/tests/output/<time>/`, which is gitignored.
- `npm --prefix games/eggs run sim:eggrun` runs the sim.

**Egg Run is the default game type** from 2026-12-08, at the owner's request (`DEFAULT_TYPE = 'eggrun'` in `simulator/variants/registry.ts`). Launch is still at `?type=launch`, with its own save and unchanged tuning.

## 2026-12-10: phase4-2, bigger branching biomes, the lagoon, a closed end

The owner played phase4: the new biomes look good but are empty and boring, the volcano's end is underwhelming (open to the sky). Asked: close the end with a wall; further biomes bigger and wider with branching ways, more trees and obstacles, more verticality (eggs up high); a shallow-water biome with the lava's shader in blue; the first three untouched. Version `eggrun-phase4-2`.

- [x] **Wider and longer** (`bigPlan`): Lagoon 64 × 36, Desert 72 × 40, Glacier 78 × 44, Volcano 84 × 48 m (were 30 wide, 60-68 long). The lane's width per biome in World (`halfAt`): ground, gate, gap, ravine, walls, guardians.
- [x] **Branching:** ridges split each biome its own way (lagoon cliffs and water, desert zigzag mesas, glacier three ways, volcano lava rivers round a plateau). Trees and boulders in the lane, solid (seeded groves).
- [x] **Verticality:** 6-7 eggs of 13 on blocks; a spire with an egg 5-5.8 m up in each.
- [x] **Lagoon** between the jungle and the desert: 12 animals (fish model first used), Sea Lion guardian (charge), shallow water slows (0.78), islands.
- [x] **The end:** tiered cliff 6-20 m, the volcano behind it; walls 40 m (end) and 16 m (sides).
- [x] **Gates:** lagoon 800, desert 1,600, glacier 3,000, volcano 5,000 (sim: 11:40, 17:01, 28:30, 49:39; desert and glacier as before).
- Tests: 31 pass (new: the wide biomes walkable through, every egg reachable, eggs up high). Typecheck passes. **Not played in the browser yet.**
- [x] **After a look:** the Armor, Boxing and Warrior hats don't fit an animal's head: off every species (tiger, frost deer and four new ones), `PET_HATS_UNFIT` checked at startup. The end's plain cone replaced by mountains of huge ash rocks; the end cliff in 4 m pieces (one wide box sagged under the bend: things on it floated). The Cheats panel's open-all now loads every biome's guardian (only the unlocked ones and the next had loaded: empty biomes).

## 2026-12-10: phase4, more biomes (content only)

The owner: the game performed well, change nothing, but it needs more content. New preset `phase4` (version `eggrun-phase4-1`), the default: phase3 exactly, plus three biomes past the jungle. `phase3` is the rollback.

- [x] **Desert, Glacier, Volcano** (EGG-RUN.md section 3a): speed 1,000 / 2,500 / 4,500; 60, 64, 68 m long; guardians Sand Lion (pounce), Ice Bear (charge), Magma Mammoth (charge) at 6.2, 7, 7.6 m/s; each its own layout (six nests, super egg, course, tower, steps, 2-4 lava pools near the end).
- [x] **36 new animals** (12 a biome), library models in new palette colours, hats on the rarer ones, three colour variants each (penguins and bears: their own only). Income ~5× per biome.
- [x] **Scenery:** Quaternius cacti, snowy pines, burnt trees and rocks in a new `nature-more.glb` (~310 KB, lazy beside nature.glb). `nature.glb`, `foods.glb` and the UI atlas rebuilt byte-identical.
- [x] **Unchanged on purpose:** phase3's tuning (a test checks phase4 equals phase3 but the biomes), Launch, and rebirth, which still opens with the jungle (`rebirth.opensWith`).
- [x] **Metrics:** desert / glacier / volcano open milestones (RunMetrics), analytics by preset version.
- **Sim** (a player who goes on before rebirthing; simulated time): guided desert 16:52, glacier 28:56, volcano 44:58; active 14:39 / 24:04 / 40:59; novice 23:17 / 39:26 / 66:53. First tries 2,000 / 4,000 / 8,000 left guided players 30 min after the jungle and no one reached the volcano in 150 min.
- Tests: 30 pass (new: phase4 is phase3 plus the biomes; every new biome complete; rebirth with the jungle). Typecheck and build pass. **Not played in the browser yet:** look at the new biomes' colours and scenery, and the animals' recolours.

## 2026-12-09: shop tabs for shoes and hats, wing stands with a double jump

The owner asked to move the shoes into the shop, put a wings shop where the shoe stands were (wings give a double jump), and sell hats in the shop too.

- [x] **Shop tabs:** Upgrades, Shoes, Hats, Auras. The three item tabs share one card grid (`EggsUi.fillCards`): picture (the wardrobe's thumbnail) or colour swatch, name, perk, price / WEAR / ON.
- [x] **Shoes in the shop:** the same 9 pairs and prices, still +3% speed each. The shoe stands and their ad stand are gone.
- [x] **Hats in the shop:** 18 of the block pack's hats for coins (`HATS`), cosmetic only.
- [x] **Wardrobe:** hides the shoes and hats the shop sells until they're owned, so they can't be had for an ad there instead.
- [x] **Wing stands** (`game/WingShop.ts`, `WINGS`): 8 pairs where the shoe stands were (the rivals' field with rivals), 1K to 800K coins. Any pair worn gives a double jump (`maxJumps` 2), and better wings jump higher the second time (`lift` 0.8 to 1.15). The pair on the back flutters and flaps on the double jump. Switches: `playerWings`, `wingFlap`.
- [x] **Wing models:** baked from the library's wing icon by `tools/bake-wings.mjs` (8 colourways, about 90 KB each, lazy loaded).
- [x] **Save:** `wings: { owned, worn }`, kept through rebirth; a broken entry loses only the bad parts. New metric: the `first-wings` milestone, and `wings <id> buy` / `hat <id> buy` events.
- Tests: 29 pass (a new one for buying, wearing and reloading wings). Typecheck and build pass. Not tried in the browser yet: **check the wings' place on the back** (`WINGS.back`, `up`, `size`) and the tab labels' fit on a phone.
- **After the owner's first look (same day):**
  - Wings give more jumps the better they are (2, 2, 3, 3, 4, 4, 5, 5), shown on each stand's tag ("3 JUMPS") and over the button.
  - On a stand the buy button moves from the corner to the bottom's middle, bigger, pulsing, with a glow (`StandLabel.detail`).
  - Bluer sky: zenith #1a7fff, horizon and fog #9fd4ff, less cloud (0.4).
- **To watch:** the double jump may make the climbs and the ravine easier; the first pair at 1K should land around the forest. Hats have no perk, so they're the first place to try ads or paid items later.

## 2026-12-09: phase3, tuned on the playtest (keep new players)

The owner asked for points 1 to 4 of the playtest's list below, to keep players longer (not ads yet). New preset `phase3` (version `eggrun-phase3-1`), now the default; `phase2b` is kept as the rollback.

- [x] **The first three eggs hatch at once** (`instantHatch: 3`): the animal shows when the egg is home, no waiting in the pen.
- [x] **Safe while learning** (`safeStart`):
  - It covers the first 3 eggs, and each new biome until its first animal.
  - A guardian that reaches you gives up and rests 3 s; you keep the egg ("Phew! Run home!").
  - Lava puts you back on the ground beside it with the egg ("Hot! Jump over the lava!").
  - The lava gap before a new biome counts as part of it.
  - Never with a super egg.
  - New analytics: `expedition <biome> spared` and `spared-lava`.
- [x] **Gentler chases:** the meadow's guardian runs 3.4 m/s (was 3.8) and the forest's 4 m/s (was 4.4); the jungle's is unchanged. A chase gives up after 4.5 s (was 5.5).
- [x] **Fairer super eggs:** the guardian reacts in 0.6 s (was 0.25) at its normal chase speed (was ×1.1) for 6 s (was 8). A lost super egg still pays 15 power.
- [x] **Into the forest:** the unlock toast says "Forest open! Follow the path!". The guide's banner says "New! Grab a Forest egg". Its path leads to the easiest nest, a plain one near the way in (was the first nest in the list). Safe start covers that first forest trip.
- [x] **Sim calibrated on the field:**
  - `ASSUME.caught` raised to 0.3, 0.55 and 0.4 by nest level.
  - New `ASSUME.lost` (lava and falls, by biome): 0.08, 0.14, 0.14.
  - It now models the preset's chase speed, chase length and safe start, and prints the share of failed trips.
  - With these, `phase2b` fails 15 to 56% of trips by player type, which brackets the field's 31%.
- **Sim, `phase2b` → `phase3`** (simulated active time; compare, don't quote):

| Player | Trips failed | First forest egg | First jungle egg |
|---|---|---|---|
| guided | 29% → 24% | 2:13 → 1:48 | 9:53 → 8:27 |
| cautious | 15% → 13% | 1:28 → 1:28 | 5:45 → 5:36 |
| active | 21% → 18% | 2:27 → 2:11 | 7:48 → 7:24 |
| novice | 56% → 46% | 4:06 → 2:17 | 14:50 → 11:00 |

- Unit tests: 28 pass (new: phase3's rules; incubation takes the eggs home so far). Typecheck passes. Not played in the browser.
- **To check in the next playtest:**
  - `tutorial-grab` → `catch-1` (was 74%);
  - the share of trips failed (was 31 to 35%);
  - super eggs home against lost (was 26%);
  - `biome-forest-unlock` → `tutorial-forest` (was 188 → 66);
  - average playtime (was 4:50).

## 2026-12-09: first real playtest (589 gameplays, average 4:50)

The first live data: `games/eggs/data/progress-events.csv` and `other-events.csv` (the portal's event export). The owner reports an **average playtime of 4:50**. Counts are gameplays that fired the event. New and returning players are mixed: tutorial and `catch-1..10` events fire only for new players.

**Funnel:**

| Step | Gameplays | Of loaded |
|---|---|---|
| Loading started | 589 | |
| Loaded (26 left while loading) | 562 | 100% |
| Started a trip down the lane | 480 | 85% |
| Grabbed the first egg (`tutorial-grab`) | 344 | 61% |
| First animal shown (`catch-1`) | 254 | 45% |
| Third animal (`catch-3`) | 168 | 30% |
| Playtime gift claimed | 311 | 55% |
| Forest unlocked | 188 | 33% |
| Went into the forest (`expedition-forest`) | 92 | 16% |
| Fifth animal | 113 | 20% |
| Tenth animal | 32 | 6% |
| Jungle unlocked | 69 | 12% |
| Rebirth | 3 | 0.5% |

**Findings:**
- **The biggest leak is the first egg:** 344 players grabbed their first egg, but only 254 (74%) ever saw an animal from it. A quarter of new players leave between the first grab and the first reveal, which should take 20 s. Causes to check:
  - a catch or lava on the first trip;
  - the incubation step: the egg goes into the pen and you have to come back to hatch it, so the first reveal isn't immediate.
- **Trips fail far more than the sim assumes:** of the trips that ended, 31% ended in a catch in the meadow, 33% in the forest and 35% in the jungle. `egg-caught` fired 1,253 times across 197 gameplays, 6.4 a player who got caught. The sim's `ASSUME` gives about 4 to 17% a trip, so its pacing is too optimistic.
- **Super eggs mostly fail:** 163 made it home and 457 were lost (26%). 107 of the 110 players who picked one up lost one.
- **Lava in the forest:** 117 gameplays hit forest lava (19 in the jungle).
- **The forest is unlocked but not visited:** 188 unlocked it, but only 92 went in and 66 finished its tutorial step.
- **The first chase works:** 234 got the intro chase and 223 escaped (95%). 105 met a rage chase.
- **The shop and training are found:** shop tutorial 136, first training 130, the treadmill's second tier 115, gear 103, pen 102.
- **Cosmetics:** outfit changed in 199 gameplays and the wardrobe opened in 102. About 80 shoe and 40 aura purchases.
- **Ads are barely watched:** rewarded ads ran in 9 gameplays (1.5%).
- **Trips left halfway:** 40 gameplays quit in the middle of a meadow trip.

**Next (proposed, not done):**
1. The first egg to first animal step: no catch and no lava on the first 2 or 3 trips, and the first egg hatching as soon as it's home.
2. Lower the catch odds in the meadow and on the forest's first trips. Then put the real odds into the sim's `ASSUME` so it matches the field.
3. Make super eggs fairer (a grace period, or a reward even when caught).
4. After the forest unlocks, guide the player into it.
5. Put a rewarded offer where players already stop: the shop, a full pen, a failed super egg.

## 2026-12-09: more animals and colours, unstuck NPCs, loader, top row

The owner asked for many more animals by colour and size, 8 in the first biome and 12 after (rows of four), a loading screen like the other games, NPCs that stop stuck near the start, and a better place for the coins a second.

- [x] **32 species (was 21):** meadow 8, forest 12, jungle 12. New models: penguin, crab, polar bear, elephant, lion (all in the character package already; the fish can't walk). New recolours, taller the rarer: Ember Fox, Frost Deer, Queen Bee, Sunset Parrot, Candy Elephant, Fire Lion. Milestones: 24 species, then all 32.
- [x] **Colour variants:** every species has 4 colourings (its own plus 3 themes; panda, King Panda, penguin and polar bear only 1), rolled at 60 / 25 / 11 / 4%, earning × 1 to 2.5. That's 116 colourings (28 × 4 + 4); × 4 looks × 4 sizes. The colour is in the name.
- [x] **Stuck NPCs:** the cause was the detour round obstacles: the stairs' blocks touch, and the meadow pillars stand closer than two pads, so each corner was inside the next box and NPCs went round and round; all took the same waypoints, so they piled up in one spot. Touching boxes are now one, the box a nest is in isn't gone round, each NPC's waypoints have noise and it has its own pace. A watchdog sends any NPC back to the hub after 5 s without getting nearer (`unstuck` in debugState).
- [x] **Loader:** the core HtmlLoader, as the other games; Eggs boots from its own `start()` (from the character package demo), so it never had one.
- [x] **Top row:** coins, then the coins a second in its own small pill, then power, all on one line.
- [x] **WASD hint:** bottom left (where a phone's stick is), not over the character.
- [x] **Lighter load:** before the first frame only the UI atlases, font, nature, character and save. Font TTF 420 kB → woff2 96 kB (the character package's, every game on it gains). Egg Run's treats, all guardians, the body choice (and gsap) and the dev overlay come after. Main script 542 → 497 kB gzipped.
- **Sim:** baseline active player's first rebirth at 37:52 (50/100 by 40 min), was 37:31: more species doesn't change pacing.
- Unit tests: 27 pass (new: species per biome, colour variants, the merged detour). Build passes. Not played in the browser.

## 2026-12-09: auras and trails, pen fix, shop circle

The owner asked for the references' aura and trail shop, said the pen upgrade did nothing, the shop wouldn't open, the vendor changed every load, and the Index needed rarity colours.

- [x] **Auras:** an Auras tab in the shop selling the character package's own auras (its trails, sparkles, embers, confetti, glow; the wardrobe's items, drawn by its `Aura` as in lava) for coins, 500 to 1.5M, +3% to +30% speed for the one worn. Bought through the wardrobe (as the shoe stands), so ownership is the wardrobe's. The wardrobe's own Aura tab is hidden in Eggs, so they're in one place. A first version had its own trail and aura code; the owner asked for the package's system instead, so it was removed.
- [x] **Pen fix:** buying a pen only added an empty spot; with animals in storage nothing showed. Now the best stored animal moves in at once, and the card says "Holds N animals".
- [x] **Upgrades:** two more, Faster eggs (hatch × 0.88 a level, 8 levels) and Coin boost (+10% income a level, 10 levels); both reset on rebirth. The rows are drawn as dig's (level bar) and all five fit without scrolling. The pen sign showed spots out of the most (8/30), read as animals: it now shows animals out of spots (2/8).
- [x] **Colourful animals:** every species has its own bright colours (ANIMALS.colors), by the package's palette recolour (faces moved to other swatches, no tint). The eyes' cells (3,2 white, 15,3 dark, the same in every model) are never touched, so the panda keeps its look and the bee its black. Rare and up have a pulsing rim of light (fresnel) in the rarity's colour: blue, purple, gold, red (`rarityGlow`); not on rainbow animals.
- [x] **Lava gaps between biomes:** each biome starts 1.4 m after the last ends, and the gap between is lava, to jump (the gate at its near edge); a 2.2 m stone bridge along the right wall for colossal (no jump) and giant (65% jump) eggs. Stepping in sends you home as a pool does. The made-up players hop it; it's kept out of the walk-round obstacles (its corners are in the ravine walls). The lava's single quad sank under the bent grass over 28 m: now subdivided. RUN.gap.
- [x] **Each biome longer and laid out differently (`BIOME_PLANS`):** 40, 48, 56 m; per biome its own nests, steps side, jump course, tower and pools. The sim and the layout tests read each biome's plan.
- **Sim after the longer biomes (simulated, assumed chase odds; compare, don't quote):** trips are longer, so the first rebirth comes later; e.g. the baseline preset's active player: rebirth 1 at 37:31, 54/100 within 40 min (was about 30 min, 99/100). Expected with bigger areas; tune with the long-term progression plan.
- [x] **Fix:** the biome name signs stood beside the lane, inside the ravine's walls in Egg Run (a dark plate poking out of the cliff); they hang over the lane now.
- [x] **Pen full: SELL button.** In your full pen the big button is a red SELL that opens the Animals panel in sell mode, with a toast once per visit.
- [x] **Shop:** a collider on the stall and a green floor circle that opens the shop; the vendor's look is fixed by a seed.
- [x] **Index:** every card framed in its rarity's colour.
- Unit tests: 23 pass (new: pen fill, the two upgrades). Build passes. Not played in the browser.
- **To watch:** whether the prices fit real earning (no playtest data on them yet), and whether the auras read on phones.

## 2026-12-08 (night): stone climbing, lava to the ends

The owner played the towers. A pickup on top broke the pose. They said the towers should be stone, the obstacles were boring and some should need more jumps, some other players stood still, and a guardian got stuck on the big middle pool. Lava should go near the ends of biomes, or wait for later biomes (the `inferno` pack in library3d). From far, a player should see some height: an idea of how many eggs there are.

- [x] **Fix:** no pickup while hanging or pulling up. Before, the climbing pose overrode the carrying pose. If climbing ends with an egg in hand, the arms go back round it.
- [x] **Stone:** every block is stone with a grass top. Hay, stump and ruin are gone.
- [x] **Jump course** in every biome: four pillars, each a jump higher, up to 3.6 to 4 m, with an egg on top. A **tower** with a hop block (jump from the block, grab, pull up), 3.4 to 3.7 m, with an egg on top. Both are seen from the hub. Nests per biome: 8 plus the super egg.
- [x] **Lava** only near the far ends: none in the meadow, one small pool in the forest, two in the jungle. The middle pool is gone.
- [x] **Guardians** steer round blocks and pools by the nearest corner instead of pushing against them.
- [x] **Other players** add at most 3 corners per stop, and move in the same frame they turn: none stands still going between corners.
- [x] Unit tests 20/20: the course is jumpable pillar to pillar, the tower is reachable from its block, lava is near the end, and every climb nest sits on a block.
- [ ] **Inferno biome** with the `inferno` pack and lots of lava: proposed for phase 3, with the shallow-water biome.

## 2026-12-08 (evening): layouts: climbing and lava

The owner asked for more interesting biomes: verticality to jump to and hang from (like the lava game, but on this game's theme), lava holes using the lava game's lava, which send you back, and a shallow-water biome later. They also said the beam was too strong, the other players walked over obstacles, and some obstacles had no colliders.

- [x] **A climb tower in every biome** (hay bales, a tree stump, a stone ruin; 2.5, 2.7, 2.9 m). Its edges are grabbable (the character package's `FreeController`, as the lava game uses it) and you pull up on your own. A new climb nest is on top. Hanging needs empty hands.
- [x] **Two lava pools in every biome** (the lava game's `createLava`, with the world's bend put into its shader). Stepping in works like a catch, measured as `expedition <biome> lava`. Every pool is jumpable and has a way round on foot.
- [x] **The guide's arrows, the other players and the guardians** go round lava, steps and towers (`game/world/Detour.ts`; guardians are pushed out).
- [x] **No colliderless obstacles in the lane:** the rocks and big plants that stood in it now only line the sides.
- [x] **Beam toned down:** soft gold, see-through, narrower, 16 m tall (was a 26 m white column).
- [x] **Unit test:** no nest in or touching lava or a tower; pools jumpable with a way round; towers grabbable. 20/20 pass.
- [ ] **The browser test's routes** walk straight down the middle and would now step in the middle pool. They need detours before the next run.
- [ ] **The plan's own 2B shapes:** the forest's two routes with a jump-log shortcut, the jungle's bridges and raised treasure nest. These would come next.
- [ ] **Shallow-water biome:** the owner wants one (it's fun). Proposed as the next new biome (phase 3).

## 2026-12-08 (later): phase 2b: more eggs, super eggs, abilities, other players

The owner played phase 2 and said the game didn't feel different yet. They asked for:
- more eggs
- a super special egg, bigger, different and hard to get, with a crown
- a gentle first enemy
- other players who fetch eggs (they were throwing treats, as in Launch), and who sometimes fail
- no look-alike eggs side by side
- a smaller pickup reach
- a bin to throw an egg away, with a confirm
- a higher SHOES sign
- hats that sit on the animals' heads

### Done (preset `phase2b`, the default; `phase2` kept as the rollback)
- [x] **Six nests a biome** (were three), all off the lane's middle line. Pickup reach is down to 1.2 m from 1.7.
- [x] **Super egg**, one per biome at its far end (EGG-RUN.md section 3):
  - always one of the biome's 3 rarest species, always golden, crystal or rainbow, always colossal
  - ×1.6 size, a crown, a beam of light, sparkles
  - taking it enrages the guardian (0.25 s reaction, ×1.1 speed, 8 s)
  - pays +40 power on top of the heavy egg's reward
- [x] **Gentler first chase:** until it's done, the cow keeps to the meadow's far quarter. That chase runs at 3 m/s, reacts in 1.2 s and gives up after 7 s.
- [x] **2C abilities:** the deer charges (arrow warning) and the tiger pounces (circle warning). Each is committed before it goes, so a sidestep beats it (`guardianAbilities` switch).
- [x] **Other players:** they walk to a ground nest, take a real egg and carry it to the pen. About a third are caught on the way home: they vanish and come back to the hub empty-handed. They never take the super egg, the tutorial eggs, or an egg near you.
- [x] **No look-alike eggs:**
  - Each species now has its own accent colour on the shell, so the commons of a biome no longer all look the same.
  - A nest rerolls, up to 12 times, rather than show an egg already showing in its biome.
  - Side effect: slightly more uncommon eggs show. The sim doesn't model this yet.
- [x] **Bin** past the pen's front corner, off the walk home (moved: it was in the way): two presses (THROW EGG, then SURE?), and the egg goes back to its nest.
- [x] **Hats** (character package, shared): they sit on the head's flat top (the highest big upward face). Antlers, horns and ears are ignored, so the deer's helmet now sits between its antlers.
- [x] **SHOES sign** raised from 3.6 m to 6.2 m.
- [x] **More room:** biomes are 30 × 40 m (were 16 × 26). Nests, climbing and lava were re-spaced to fit, and a floor collider now covers the whole lane.
- [x] **Ravine walls** in place of the side fences: earth terraces of uneven height in each biome's colours, grass on top, trees and bushes standing on them. The first build flickered (overlapping boxes). Fixed.
- [x] **RUN sign** moved right above the treadmill.
- [x] **A second longer on a new animal:** after a full hatch, the camera stays on the animal and the card stays up 1 s longer (`RUN.revealLinger`). Quick repeats are unchanged.
- [x] **Landscape UI:** on wide screens, the top bar is ×0.68, the bottom bars ×0.72 (the shared HUD's wide layout, as in the lava game), and the game's own bottom controls ×0.78 (`WIDE` in EggsConfig). Before, a short, wide window showed the top bar at nearly full size.
- [x] **Eggs hatch on a timer** (`incubate`, version `eggrun-phase2b-2`): a delivered egg waits on a spot in the pen (6 to 25 s by size, 40 s for a super egg, 3 s for the first egg) and the player comes back to hatch it. The timer is saved. New metrics: `hatches`, milestone `first-hatch`; analytics `egg <normal|super> hatch`. Unit test added (21/21).
- [x] **Rivals** (`rivals`): 4 stay-all-visit rivals with their own pens and big animals, a speed score that makes them faster, a live TOP SPEED scoreboard against the player, and auras for the top three (EGG-RUN.md section 12). Not in the Egg Run sim.
- [x] **Bigger hub for the rivals:** all five pens alike (15 × 18 m) down both sides of a middle aisle: yours and two rivals' on one side, the shop and two rivals' on the other. The shoes moved to the aisle, and a giant TOP SPEED scoreboard stands at the back.
- [x] **Shoes moved** to the open field beside the shop and treadmill.
- [x] **UI language, from the references** (`games/eggs/references`: similar games played by the target audience):
  - Messages and goals are short and friendly in normal case ("Bring it home!", "Egg ready! Go hatch it!", "Caught! Try another way!"). Before, everything was ALL CAPS. Button words and world signs stay in capitals, as in those games.
  - The side buttons have a word under them: Shop, Animals, Index (was Book), Skins, Rebirth.
  - Ready eggs say "Egg Ready!" over them, in place of the ring.
  - A new animal floats its rarity, name and coins a second over it for 3.6 s (`hatchTag`).
  - New effect switches: `hatchTag`, and `rivalAuras` (missing before).

### Tests
- **Unit tests:** 20/20 pass (19, plus the climbing layout test). New ones cover phase2b's settings, the super egg's contents and power, and the nest layout (off the middle line, clear of the steps, apart from each other, the super egg off the way through).
- **Browser run** (`tests/output/2026-12-08T19-23-54/`): 70/75, before the reach and layout fixes. What failed, and what was done:
  - The bot picked up the new middle nest on its way to other nests (2 scenarios). Fixed: reach 1.2, new nests moved to x 5.5.
  - The look-alike check counted the super egg. Fixed: super eggs are left out (they're unmistakable).
  - The deer's charge was never seen: the test stood beside the deer. Fixed in the test (it starts 9 m off).
  - The bot couldn't reach the jungle: with dodging off, the cow caught it repeatedly. Fixed in the test.
  - Seen working in that run: super eggs in all three biomes, with crowns; the SUPER label from more than 6 m; the cow enraged on pickup; other players carrying eggs home.
- Not run again after the fixes. The owner asked for browser runs only when they ask, or after a fundamental change.

### Open
- Browser tests not run for the timed hatch and rivals. The test's deliveries expect an instant hatch, so they need updating along with the routes.
- The browser test's routes still use the old 16 × 26 positions. They need updating before the next browser run.
- Whether guardians should ignore players who carry no egg and are only passing through (still unanswered).
- Jungle pacing (sim: 7:52 against a 4 to 5 min target).
- 2B layouts for the forest and jungle.

## 2026-12-08: tests, and phase 2A

### Tests (the owner said to run them)
- [x] **Unit tests:** `tests/rules.test.ts`, 15 tests, all pass. They cover U01–U04, U06–U09, U13, U14, U19 and U20, plus the prices and the treadmill rate.
- [x] **Browser tests:** `tests/browser/egg-run.e2e.mjs`, 7 scenarios. The bot reads the game through a `?dev`-only, read-only hook and moves with W/A/S/D and Space. It steers away from a chasing guardian, as a player would.
  - The scenarios: first session, caught and retry, heavy routes, save lifecycle, old save, Launch unchanged, touch boot.
  - It runs headless on the GPU (D3D11), at about 150 fps. Software WebGL ran at 7 fps, too slow for the game's clock.
  - The only fixtures arranged:
    - the boy/girl pick, skipped
    - an old save, for the migration test
    - a forced egg size, for the heavy routes
- [ ] Not covered yet:
  - driving the touch joystick (touch is only checked for booting)
  - the forest's and jungle's heavy routes (meadow only)
  - pause and ad flows (U18)
  - full collection in the browser (U06 is checked in the rules only)
  - Book and mastery (phase 4)

**Results:**
- Unit tests: 15/15 pass.
- Browser, last full run (`games/eggs/tests/output/2026-12-08T17-58-22/`): **72/72 checks pass** across all 7 scenarios. Two earlier full runs were 54/57 and 65/66. Their failures were bot steering (walking straight into guardians), fixed in the bot, not the game.
- Measured in that run:

| Measure | Result |
|---|---|
| First chase | 18.7 active s (target 30–40 s for a novice) |
| Every egg labelled before it was in reach | at 4.9 to 5.9 m |
| Treadmill, tier 1 | 3.00 power/s |
| Frame time, headless desktop GPU | 6.1 ms average, 67 ms worst, over 18,550 frames |
| Bot's tries to escape the gentle first chase (meadow middle egg) | 1, 2 and 3 in different runs |

- **Heavy routes:** colossal eggs from all three meadow nests and a giant from the top all came home on foot. Jump was 0 for colossal, 0.65 for giant and full for tiny, and back to normal after delivery. The cow caught the bot once with a colossal egg from the middle nest and once from the top, before it got them home.
- **Not changed, for your decision:**
  - The gentle first chase sometimes catches the bot (the cow can be patrolling right beside the middle nest at pickup). Possible fixes: keep the cow at the far end of its round until the pickup, or a longer reaction for this chase.
  - Guardians also chase and catch players with no egg who are passing through to a later biome. A run in which the bot dodged badly was caught 5 times in the meadow on its way to the forest. Should a guardian ignore players without an egg once the next biome is open?

**What the tests found and fixed:**
- **The meadow's plain egg was picked up on every trip to the forest.** Its nest sat on the lane's middle line, and pickup is automatic. The nest moved to x −3.5.
- **Swerving past the middle nest can still pick up its egg.** This stays as a design point. The 2A labels make the egg readable from 6 m, but pickup is still automatic.
- **No key closed a panel.** Escape now closes the open panel.
- **The first chase showed "RUN! TO THE PEN" twice** (the banner and a toast). The toast is gone.
- **A failed trip counts every catch**, with or without an egg. The metrics count both kinds as failures.
- **The test server got 403s from Vite.** Its file allow list compares paths case-sensitively, so a lower-case `d:` path broke it. The runner now normalises the drive letter. The same could happen when running `npm --prefix games/eggs run dev` from a lower-case path; the root `npm run dev` is unaffected.

### Phase 2A: egg choices (preset `phase2`, the default)
- [x] An egg label shows before pickup, from 6 m away. It names that egg: rarity (colour and word), look, size, income, and for slow eggs the carry speed and jump. It reads the rolled egg; nothing is re-rolled. The `eggLabels` switch turns it off.
- [x] Carry by size: tiny ×0.98, normal ×0.92, giant ×0.78, colossal ×0.65. Jump: giant ×0.65 (about 0.8 m, still one step at a time), colossal none. Both go back to normal on every end: delivery, catch, reload.
- [x] Nest odds and the welcome bonus are unchanged. The mastery nest waits for phase 4.
- [x] Walkable return routes checked in the meadow by the browser test (below).

**Sim** (phase2 vs phase1, guided medians): jungle 7:52 vs 7:57, first rebirth 36:10 vs 36:59. Nearly the same, as expected: heavy eggs are about 10% of rolls, and the sim's catch odds are assumptions.

## 2026-12-08: phases 0 and 1

### Phase 0: audit and baseline
- [x] Located the real files. The documented paths were right:
  - `game/EggsConfig.ts`, `simulator/config/balance.ts`, `simulator/domain/Sanctuary.ts`, `game/EggRun.ts`, `game/world/World.ts`, `game/world/EggDesign.ts`, `simulator/variants/registry.ts`
  - save: `simulator/application/Session.ts`, key `eggs.eggrun.v1`
  - analytics: `measure()` in `index.ts` → `PlatformHandler.measure`
  - warm-up: `warmUp()` and `prepare()` in `index.ts`
- [x] Traced a pickup from start to finish:
  - The nest shows a pre-rolled egg (`Sanctuary.previewCatch`).
  - The pickup reserves an attempt (`beginCatch`; only one at a time, refused when the collection holds 60).
  - Entering the pen settles exactly that egg (`settleCatch` with a preset): this is the **transaction boundary**.
  - Then come the delivery rewards, `Launch.deliver` (presentation only) and the hatch.
  - Caught before the pen: `cancelCatch`, and the same egg goes back to its nest.
  - The refill (4 s) starts at delivery, not at pickup. This already matched the plan.
- [x] Checked the numbers against the code. Discrepancies:
  - Tier 4 at 13.3/s needs about 83 s for 1,100 power, not "2.5 min". EGG-RUN.md is now corrected.
  - There is no separate tiny-egg carry factor: tiny eggs use the normal ×0.92.
  - Starting coins are 0.
  - In the baseline, the guide went to the treadmill right after the first egg.
- [x] Presets with a dev selector: `simulator/variants/eggrunPresets.ts`, with `baseline` (the control) and `phase1`.
  - Resolved once per session, in order: BALANCE → Egg Run overrides → preset.
  - `eggRunBalance()` returns a copy, so Launch and the shared BALANCE are untouched.
  - The **Egg Run preset** dev panel switches presets (`?preset=`, honoured only with `?dev`).
- [x] Instrumented the missing events without changing mechanics: expedition start/complete/fail, chase start/escape, pickup with size, training start/end, locked gate, sanctuary full. The full list is in EGG-RUN.md section 15.
- [x] Session funnel in active seconds (`game/RunMetrics.ts`, dev only). It is never saved or sent, and is tagged with the preset version.
- [x] Egg Run sim scaffold: `tools/sim-eggrun.ts`, run with `npm --prefix games/eggs run sim:eggrun`.
  - Uses the real rules and nest rolls.
  - Runs 4 player types over the same 100 seeds for each preset.
  - Chase and catch odds are explicit assumptions (`ASSUME`).
- [ ] Baseline browser runs, screenshots and save fixtures. **Blocked:** the standing rule is no headless or Playwright checks unless the owner asks. Waiting for that decision. Nothing here has been played in a browser.
- [ ] Unit tests U01–U20. The repo has no test runner for eggs. The plain node checks run so far were the sim and the typecheck.

### Phase 1: first chase and pacing (preset `phase1`)
- [x] The first meadow egg is still a guaranteed normal Bunny, with the cow asleep for that delivery.
- [x] The guardian wakes after the first delivery (`wakeAfter` 1, was 3).
- [x] The guide's next step is the middle meadow nest.
  - Its egg is decided before it shows and is never heavy during the intro.
  - The pickup wakes the cow.
- [x] The one-time gentle chase: 3.4 m/s, 0.8 s reaction, up to 8 s, no ability.
  - Every meadow chase uses it until the first escape.
  - Caught: the same egg goes back to its nest, with no reward and no farming.
  - Saved as `run.chaseIntro = 'done'` on the first escaped delivery.
- [x] Normal chases still give up after 5.5 s.
- [x] The power ledger replaces the flat +2 per catch. It is paid only at a committed delivery and multiplied by rebirths:
  - +5 per normal egg, or +10 total for a heavy one
  - +3 when the egg was chased and got home
  - +10 for a new species
  - +15 once, for the first escape
- [x] Treadmill tier 1 pays 3/s: 1 then 2 power on alternating steps at 2 steps/s. Tier 2 and up are unchanged (tier 2 is 4.5/s, still better).
- [x] Forest stays at 100. The jungle opens at 400 instead of 1,200. Already-open biomes never re-lock, and rebirth is unchanged.
- [x] First prices:
  - luck 100 (unchanged)
  - treadmill 150 (was 300)
  - pen 100 (was 150)
  - shoes 200 (was 300)
  - first animal milestone 50 (was 30)

  All later prices are unchanged.
- [x] Guide order: first egg → pen → middle egg / chase → pen → BUY AN UPGRADE (once, when affordable) → SPEED FOR FOREST (eggs; the treadmill only when it needs 20 s or less, with the seconds shown) → forest egg → next biome.
- [x] Quick repeats: a known species in normal look at tiny or normal size gets a 0.35 s drop, a 0.35 s hatch and a 0.6 s card, so the camera is back after 1.3 s. New species and special eggs get the full reveal.
- [x] No new popups during a chase. A toast reads "RUN! TO THE PEN".
- [x] Old saves:
  - The optional `run` field is added once.
  - A save with 2 or more eggs is marked `chaseIntro: 'skipped'`, with no bonus.
  - Unknown values are dropped.
  - Coins, animals, shoes and unlocks are untouched.
- [ ] Unit and browser tests. Blocked, as above.

**Changed files:**
- `simulator/variants/eggrunPresets.ts` (new), `game/RunMetrics.ts` (new), `tools/sim-eggrun.ts` (new)
- `simulator/domain/Sanctuary.ts`: `run` progress, `earnPower`, the `trainRep` bonus
- `simulator/application/Session.ts`: reading the `run` field
- `simulator/variants/registry.ts`: Egg Run is the default
- `game/EggRun.ts`, `game/Launch.ts` (the delivery timing), `game/ui/EggsUi.ts` (the card time)
- `index.ts`
- `package.json` (`sim:eggrun`)
- `EGG-RUN.md`

**Checks run:**
- Typecheck for eggs and lava: pass.
- Eggs production build: pass.
- `sim:eggrun` with 100 seeds × 40 min: below.
- Not run: browser, Playwright, screenshots or real players.

**Rollback:** set `DEFAULT_RUN_PRESET = 'baseline'` in `eggrunPresets.ts`. Every phase 1 change is in the preset. To make Launch the default again, set `DEFAULT_TYPE = 'launch'`.

### Metrics: Egg Run sim, baseline vs phase1 (simulated active time, assumed chase odds)

Medians, with p10–p90 in brackets:

| Milestone | baseline guided | phase1 guided | phase1 cautious | phase1 active | phase1 novice |
|---|---|---|---|---|---|
| First egg home | 0:12 | 0:12 | 0:12 | 0:10 | 0:17 |
| First chase | 1:28 (1:28–2:13) | **0:25** | 1:42 (1:06–3:58) | 0:26 (0:26–2:32) | 0:35 |
| First upgrade | 1:12 | 1:02 | 0:52 | 1:04 | 1:16 |
| Forest open | 1:09 | **0:59** (0:59–1:20) | 0:49 | 1:22 | 1:12 (1:12–2:00) |
| First forest egg | 1:44 | 1:35 | 1:19 | 2:01 | 2:24 |
| Jungle open | 14:34 (11:57–16:57) | **7:57** (5:57–9:17) | 4:41 (3:42–5:21) | 6:44 (5:30–7:45) | 10:16 (7:56–12:18) |
| First rebirth (reached by 40 min) | 37:50 (15/100) | 36:59 (38/100) | 38:52 (4/100) | 29:51 (99/100) | 37:09 (3/100) |
| Treadmill, first 2 min | 41% | **14%** | 24% | 12% | 14% |
| Per 10 min: home / caught / chases | 15.7 / 1.6 / 12.0 | 15.5 / 1.8 / 12.1 | 17.4 / 0.4 / 6.2 | 14.8 / 0.7 / 7.6 | 10.1 / 3.3 / 9.4 |

Baseline for the other player types: cautious forest 2:16 and jungle 16:11; active forest 2:09, jungle 14:42 and first rebirth 33:30.

**Against the phase 1 targets:**

| Target | Result (sim) |
|---|---|
| First chase within 30–40 s | Met for guided and active players (0:25–0:35). |
| Forest in about 1–2 min | Met (0:49–1:22). |
| No long idle treadmill wait | Met: 41% → 14% of the first 2 minutes. |
| Jungle in about 4–5 min | Missed by guided players (about 8 min). Met by cautious players (4:41), who train more. |

**Next experiment (proposed):**
- Let the guide send players to the treadmill when it needs 40 s or less (now 20 s), or set the jungle gate to 300.
- Re-run the sim, then playtest with RunMetrics and replace `ASSUME` with the measured escape rate and trip times.
