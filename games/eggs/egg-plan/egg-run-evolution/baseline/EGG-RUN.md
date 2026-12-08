# Egg Run: game design (as built)

Egg Run is one of the Eggs game types (`?type=eggrun`). It shares the sanctuary, economy, pets, gifts, rebirth and wardrobe with Launch and has its own save. This document describes what the game does today, with the real numbers. Where a number comes from code, the file is named so it can be changed in one place.

- Tunables: `game/EggsConfig.ts` (`RUN`, `HUB`, `SHOES`, `LAUNCH`, `FOLLOW`, `FAKE_PLAYERS`, `EGGS_FX`)
- Economy: `simulator/config/balance.ts` (`BALANCE`)
- Rules: `simulator/domain/Sanctuary.ts`
- Egg Run itself: `game/EggRun.ts`; world: `game/world/World.ts`; egg looks: `game/world/EggDesign.ts`

## 1. The pitch

Run out of a safe hub into a lane of wild biomes, pick up an egg from a nest, and carry it back into your pen before the biome's guardian catches you. The egg hatches into an animal that earns coins forever. Coins buy luck, a faster treadmill, more pen space and shoes. Running on the treadmill makes you faster, and speed opens the next biome. Further and higher nests hold better eggs. Rebirth starts the run again with permanent multipliers.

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
| Jump | Space | JUMP button (touch only) |
| Grab an egg | Walk into the nest (automatic) | Same |
| Buy at a shoe stand | Space, or the stand button | Stand button |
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
- **Shoe row:** at the back, two rows of 5 stands at z −13 and −17.5, starting at x −1 with 3.5 m between stands. A "SHOES" sign hangs over it.

### Lane
- Each biome is 30 m long and 18 m wide, fenced on both sides. A wall closes the far end of the last biome.

| Biome | z | Speed needed | Guardian |
|---|---|---|---|
| Meadow | 12 to 42 | 0 (open) | Cow |
| Forest | 42 to 72 | 100 | Deer |
| Jungle | 72 to 102 | 1,200 | Tiger |

- **Locked biome:** a solid, unjumpable gate (4 m high) sits across its start, with a sign showing the speed needed. The ground is greyed out. The gate disappears the moment the biome opens.

### Nests (3 per biome)
| Nest | Position in biome | x | Height | Colour | Extra luck |
|---|---|---|---|---|---|
| Plain | 18% in (meadow z 17.4) | 0 | ground | straw | +0 |
| Middle | 50% in (meadow z 27) | −5 | ground | silver | +0.4 |
| Top | 80% in (meadow z 36) | 6 | 2.25 m, on the steps | gold | +1.0 |

- **New biome welcome:** until you own an animal from a biome, all its nests get +0.6 extra luck.
- **Refill:** a taken egg's nest refills 4 s after its egg is delivered.
- **Pick-up range:** 1.7 m across the ground, and within 1 m in height (so the top nest can only be taken from the top step).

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

## 4. Eggs

### What an egg shows
An egg's contents are rolled when it appears in the nest, and you get exactly that animal.
- **Shell colour = rarity:** common green, uncommon blue, rare purple, epic orange, legendary gold, mythical pink.
- **Pattern = biome:** meadow has spots or hearts, forest zigzag or stripes, jungle stars or diamonds. Each species always has the same pattern.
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
- The meadow's guardian sleeps until 3 eggs are in the pen, so the first eggs are free.

### Carrying
- **Hold:** the egg is hugged in both arms using the character package's hold rig. Eggs bigger than 0.46 m across are shown smaller while carried.
- **Speed:** a normal egg slows you to ×0.92. A giant or colossal egg slows you to ×0.7, and you can't jump while carrying it.
- **Delivery:** stepping into the pen delivers the egg; only the pen counts, so walking into the hub isn't enough.
  1. The egg drops to the pen's middle (1.05 s).
  2. It wobbles and hatches (0.55 s).
  3. The camera stays on the animal (1.7 s) while the reveal card shows (2.2 s).
  4. The animal then wanders off with the rest.
- **What a catch gives:** each catch also gives +2 speed (power).
- **Full collection:** if you already own 60 animals, a nest won't let you pick up its egg, and the game says "Bag full", at most once every 3 s.

## 5. Guardians (one per biome)

- **Model:** a colossal version of one of the biome's animals, ×1.35 (about 2.6 m tall).
- **Look:** a red outline (`guardianOutline`), a "!" over its head when it sees you, and "Zzz" while asleep (`guardianMarks`).

| | Meadow (Cow) | Forest (Deer) | Jungle (Tiger) |
|---|---|---|---|
| Chase speed | 3.8 m/s | 4.4 m/s | 5.2 m/s |

**Shared values:**
- Patrol: 1.4 m/s between its nests, pausing 1 to 2.5 s at each.
- Sight: 7 m, or 10 m when you carry an egg from its biome.
- Reaction: 0.6 s after seeing you ("!"), then it chases.
- Gives up: after 5.5 s of chasing, or the moment you leave its biome. It then walks back and ignores you for 3 s.
- Catches you: within 1.1 m while you're below 0.9 m (you're safe on the steps).
- It never enters the hub, leaves its biome, or walks into the steps.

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
| Cost | free | 300 | 1.8K | 7.5K | 28K | 100K | 380K | 1.3M |
| Power per step | 1 | 2 | 3 | 5 | 8 | 12 | 18 | 25 |
| Power per second | 2 | 4.5 | 7.4 | 13.3 | 23 | 38 | 61 | 92 |

Rebirths multiply power gains by 1 + 0.25 per rebirth.

Time to open the forest at tier 1 is about 50 s on the treadmill, less with the +2 per catch. The jungle needs about 1,100 more power, about 2.5 min at tier 4 or 50 s at tier 5.

## 7. Coins and upgrades

### Income
- **Per animal in the pen:** species income × look (normal 1, golden 2, crystal 3, rainbow 5) × size (tiny 0.75, normal 1, giant 2, colossal 4).
- **Multiplier:** income is × (1 + 0.5 per rebirth) × (1 + the pets' bonus).
- **Offline:** while away you earn 25% of your income, for up to 2 hours.
- **Selling:** an animal sells for 5 × its income × look × size. The last one of a species asks for confirmation; protected animals can't be sold.

| Meadow | /s | Forest | /s | Jungle | /s |
|---|---|---|---|---|---|
| Bunny (common) | 1 | Caterpillar (common) | 5 | Parrot (common) | 25 |
| Chick (common) | 1 | Bee (common) | 5 | Monkey (common) | 25 |
| Cat (uncommon) | 1.5 | Beaver (uncommon) | 7.5 | Koala (uncommon) | 38 |
| Dog (uncommon) | 1.5 | Hog (uncommon) | 7.5 | Panda (uncommon) | 38 |
| Pig (rare) | 2.5 | Fox (rare) | 12 | Tiger (rare) | 60 |
| Cow (epic) | 4 | Deer (epic) | 20 | Giraffe (epic) | 100 |
| Royal Bunny (legendary) | 7 | Pirate Hog (legendary) | 35 | King Panda (legendary) | 175 |

There are 21 species, and the rarer ones wear hats. Each biome earns about 5 times more than the one before.

### Shop (SHOP stand)
| Row | What | Costs |
|---|---|---|
| LUCK | +0.08 luck per tier (gear tier) | 100, 500, 2K, 7K, 25K, 90K, 320K, 1.1M, 3.5M (tiers 2 to 10) |
| TREADMILL | see section 6 | see section 6 |
| PEN | +1 spot: 4 to start, 30 at most | 150, 350, 800, 1.8K, 4K, 8K, 16K, 32K, 65K, 130K, 250K, 450K, 800K, 1.4M, 2.4M, 4M, 6M, 9M, 13M, 19M, 27M, 38M, 52M, 70M, 95M, 125M |

- **Collection limit:** you can own 60 animals in all. Those that don't fit in the pen wait in storage, and the Animals panel moves them.

### Shoe stands (back of the hub)
- **Paid stands:** 9 designer pairs at 300, 600, 1.2K, 2.5K, 5K, 10K, 20K, 40K and 80K coins. The pads glow by rarity: common, then rare, epic and legendary.
- **Ad stand:** the 10th stand cycles the remaining designs, free for an ad.
- **Buying:** stand on a pad and the button shows the price (green when you can afford it), FREE, or WEAR. You put the shoes on at once.
- **Each pair owned: +3% run speed, permanently** (rebirths included). There are up to 13 pairs, so +39% at most.

### Wardrobe
Clothes come from the character package: the free items are free, the rest cost one rewarded ad each. Coins don't buy clothes, except the shoes on the stands.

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

- **When:** available once the jungle is open, for 1.5M coins. Each rebirth after that costs 3 times more (4.5M, 13.5M, and so on).
- **Resets:** coins, power (speed), luck tier, treadmill tier and the opened biomes.
- **Keeps:** all animals, pen spots, pets, the Book, shoes and clothes.
- **Gives:** +0.5 to the coin multiplier, +0.25 to the power multiplier, and +1 pet slot.
- **After a rebirth:** you return to the spawn point if you were in the lane, and the guide only shows the next biome's speed.
- **Pacing:** with the economy sim's ideal player, the first rebirth comes at about 22 minutes. The sim models Launch, not Egg Run, so Egg Run's times will differ.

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
| First animal placed | 30 |
| 5 catches | 40 |
| 3 species | 60 |
| 6 species | 150 |
| Forest open | 100 |
| 12 species | 1,500 |
| Jungle open | 1,000 |
| All 21 species | 20,000 |

## 11. Guide (tutorial)

The guide resumes from the save. Each step shows a banner, and the steps that need a walk also draw an arrow path on the ground.
1. **GRAB AN EGG:** the path leads to the meadow's plain nest.
2. **BRING IT TO THE PEN:** the path leads to the pen gate. This shows whenever you carry an egg.
3. **TREADMILL: SPEED FOR FOREST:** the path leads to the treadmill, with a speed counter (e.g. 13/100). On the belt it reads **KEEP RUNNING!**.
4. **GRAB A FOREST EGG:** the path leads to the forest's first nest.
5. **Done:** the banner shows the next biome's speed target. After any rebirth the guide goes straight to this step.

## 12. The world around you

- **Fake players:** up to 3 at once (2 on phones). One arrives every 4 to 12 s and stays 60 to 150 s.
  - **Look:** random outfits, a name tag (visible within 22 m), and 1 to 3 pets (1 to 2 on phones), sometimes golden or giant.
  - **What they do:** they visit the shop, the treadmill (where they run on it), and the pen. They never collide with you or take anything.
- **Vendor:** stands behind the SHOP counter.
- **Ads:**
  - **Commercial breaks:** only at natural breaks, 2.5 s after the jungle (or a later biome) opens and after a rebirth. Never in the tutorial or a reveal.
  - **Rewarded ads:** only when you choose one (wardrobe items, the ad shoe stand).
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

The dev panel can also add coins (+1,000 or +1M) and power (+25), open every biome, give the next gift now, reset the save, and switch the game type.

## 14. Loading and smoothness

The first frame needs only the hub, the character and the meadow. Everything else is prepared in the background, a piece at a time, so nothing is built mid-play:
- **Animals:** the models for every species in the open biomes and the next one.
- **Reveal pictures:** each species' card picture, drawn ahead because drawing it reads back from the GPU and would stall the reveal.
- **Eggs:** each species' egg textures, and one egg of each look with its shaders compiled.
- **When a biome opens:** the warm-up runs again for the biome after it.
- **Guardians:** all are made at the start, hidden until their biome opens, with their textures uploaded and shaders compiled. The red outline uses one shader for all guardians.
- **Fake players:** each one is fully prepared before they walk in.

## 15. Analytics events

| Event | When |
|---|---|
| `game first-input` | The first tap or key |
| `body <boy\|girl> pick` | The boy or girl choice |
| `tutorial <step> complete` | Each guide step finished |
| `catch <n> complete` | Each of the first 10 catches |
| `egg <look> grab` | An egg picked up |
| `egg caught fail` | Caught by a guardian |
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
- A release build still plays Launch: `DEFAULT_TYPE` in `simulator/variants/registry.ts` is `'launch'`.
- The economy sim (`npm --prefix games/eggs run sim`) models Launch, not Egg Run's running and carrying times.
