# Eggs, first game: Launch (for Poki)

The first game type to build and ship. The others in [PLAN.md](PLAN.md) come later, on the same core.

## Why Launch first
| | Launch | Egg Run | Fishing | Others |
|---|---|---|---|---|
| Controls | **one button, two taps** (Space / click / big touch button) | move + grab + escape | cast + timed reel | drag / aim / steer / dig |
| Learn time | about 2 s, no tutorial text | about 10 s | about 5 s | longer |
| Watching it (Poki thumbnails, first 10 s) | a big arc down a coloured lane, an egg flying back | a chase, good | a splash | varies |
| New tech | meter, arc, camera follow | enemy AI, chase tuning, respawn | line, bite timing | big (voxel, UFO, cleaning) |
| Risk | lowest | medium (fairness of the chase) | low to medium | high |

Poki rewards games that are fun in the first seconds, play the same with keyboard, mouse and touch, load fast, and are easy to understand from a thumbnail. Launch is the simplest of the eight types and the cheapest to tune. **Egg Run** goes second: it's the most action-packed, and the character package already does most of it.

## The game in one line
Throw a treat down the lane. Wherever it lands, an egg pops out of that biome and bounces back home. It hatches into an animal that lives in your sanctuary and makes coins. Buy better treats, train to throw further, and reach new biomes.

## A loop of about 5 seconds
1. You stand on the throw pad (spawn faces the lane). One big button.
2. **Tap:** the power meter sweeps. **Tap again:** it locks.
3. **Throw:** windup (the character's swing), the treat flies in an arc, and the camera follows it.
   - **Distance** = reach from power × timing. A weak tap still reaches the meadow, and the throw never goes past the furthest open biome.
   - A **perfect** tap leans the dice towards rarer animals. It never adds distance past what's open.
4. **Landing:** an egg pops up in that biome. Its shell already shows the look (gold, crystal, rainbow) and the size, so you see it's special before it hatches.
5. The egg bounces back down the lane into a free pen, cracks, and the animal comes out: name, rarity, coins per second, NEW tag. The camera returns. After the first catch you can skip by tapping.
6. If every pen is full, the egg goes to storage. Nothing is ever thrown away.

## Around the throw pad (all within 3–5 s of walking)
- **Sanctuary**: 6 pens to start, up to 20. Animals idle, walk and dance in them, and bigger sizes are visibly big.
- **Treat stand** (gear): 10 tiers, carrot → … → golden cake. Each tier makes rarer animals, looks and sizes likelier (capped, and the shop shows the effect).
- **Training bar**: tap or hold for reps. Each finished rep adds power, which throws further and opens biomes.
- **Collection book**: silhouettes per biome, a found count, and the fixed coin rewards for each milestone.

## Biomes (3 for the first version, each from library3d)
| Biome | Power | Animals (library3d `animal-*.glb`) | Scenery |
|---|---|---|---|
| Meadow | 0 | bunny, chick, cat, dog, pig, cow | grass, flowers (Ultimate Nature) |
| Forest | 40 | caterpillar, bee, beaver, hog, fox, deer | KayKit Forest pack |
| Jungle | 120 | parrot, monkey, koala, panda, tiger, giraffe | Ultimate Nature palms |

Later, with no new animal models needed: **Savanna** (lion, elephant, giraffe) and **Frozen** (penguin, polar bear, plus crab and fish on a beach).

## First 2 minutes (targets, to be checked by the economy sim, then playtests)
| When | What happens |
|---|---|
| 0–5 s | First tap, with a pulsing hand on the button |
| 5–15 s | First egg: always a normal bunny, auto-placed |
| 15–40 s | A few more throws; the first milestone (30 coins) arrives |
| 40–60 s | First treat upgrade (50 coins), guided by a pointer |
| 60–90 s | Training: walk to the bar, do reps |
| about 2 min | Forest opens: a longer throw and new animals |
| about 3–4 min | Guaranteed giant on the 10th egg |

## Screens (icons and bars, almost no words)
- **Top left:** coins with +income/s, power.
- **Top centre:** bar to the next biome.
- **Right:** shop, book and animals buttons.
- **Bottom right:** the big throw button.
- **Walking:** the character package's stick on touch; WASD on desktop.

## Poki checklist
- The platform layer already wraps the SDK: gameplay start and stop, ad breaks, pause, mute.
- Ads: an ad break only at a natural pause, for example after a biome opens. Never during the tutorial, a throw or a reveal.
- Rewarded ad: only for a fixed amount of coins that the button shows.
- No dice bought with ads or money.
- Small first download: load only the meadow's animals at start, the rest lazily.
- Desktop and phone, with a 60-fps target on mid-range phones (see the Mow phone numbers).
- Save locally: `eggs.launch.v1`.

## Assets: what we have, what's missing
**Have:**
- Player and controls: the character package (the Studio Humanoid, stick, camera, HUD).
- Animals: library3d `files/animals/models`, 23 animals, animated.
- Eggs:
  - pizza `raw-assets/models/food/egg.glb` and an egg icon;
  - the egg shape from the character gym, which recolours easily (gold, crystal, rainbow).
- Scenery: library3d's KayKit Forest, Ultimate Nature, desert plants and survival kit (fences for pens).
- Sounds: jump, land and step sounds (copied from lava), lava's music, click.

**To make or find:**
- Sounds: throw whoosh, landing pop, egg crack, coin tick, upgrade, unlock jingle.
- A cover image (Poki thumbnail): character, throw, giant egg.
- A game name for the store page.

## Build order (Launch MVP)
1. **Core rules and save**, with node tests and the economy sim. Rules written (`simulator/`); tests and sim next.
2. **Debug panel Game row** (`?dev`) and `?type=`: the game-type switch, with only Launch in it for now.
3. **Hub**: throw pad, lane with three biome strips, sanctuary pens, treat stand, training bar.
4. **Throw**: meter, arc, camera follow, egg back, hatch.
5. **Animals in pens**: lazily loaded models, look tints, size scale, idle and wander.
6. **HUD and screens**: coins, power bar, reveal card, shop, animals list, book.
7. **Tutorial pointer**, analytics, Poki ad breaks.
8. Tune with the sim, then real phones. Build, then Poki QA.
