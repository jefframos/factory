# Game design specification

## Player fantasy and core loop
Become an increasingly capable explorer with a growing collection of cute, unusual and enormous creatures. Perform an accessible action, discover a creature, see its value and physical appearance, place it in a sanctuary, earn coins, upgrade equipment or train, unlock a biome, repeat. The player sees their accomplishments in the world, not just a counter. No cruelty is required: use attracting, photographing, rescuing, magical transport or excavation of eggs.

![Core loop](../images/core-loop.png)

## World and camera
A compact hub at the start of a visible progression lane. Spawn facing the action station. Put sanctuary, shop, training and collection book within roughly 3–5 seconds of walking from spawn. Use the existing third-person character camera, with a contextual acquisition camera and a guaranteed return to player control. On touch use existing joystick and camera controls; one large contextual action button. Keep interaction prompts visible and prevent overlapping station triggers. Each variant can replace the lane with lake, mine, islands or safari tracks. Zones are configurable, not hardcoded scene geometry. Preserve readable silhouettes and lightweight mobile assets.

![World schematic](../images/world-layout.png)

## First session (targets, not verified timings)
| Time | Event | Guidance / fallback |
|---|---|---|
| 0–10s | First action | Spawn at action station; show one pointer; no modal tutorial |
| 10–20s | Guaranteed starter rabbit | Reveal with name and income; skip animation after first reveal |
| 20–35s | Place first animal | One-tap placement in first free slot; guide to plot |
| 35–60s | First equipment upgrade | Milestone grant tops up coins if necessary; no ads |
| 60–90s | Training | One short session, power progress and clear next biome requirement |
| 90–120s | Jungle access | Guided action shows new environment and species |
| 2–3min | Fill some slots | Introduce Equip Best and inventory |
| 3–4min | Guaranteed giant milestone | Visible size transformation, not lucky-only progression |
| 4–5min | Next objective | Desert access or plot expansion within reach |

Tutorial is a resumable state machine driven by successful domain events, not timers. Every objective has a pointer, clear action text and skip/recovery path. Rejoining should continue at the correct step. Do not introduce ads during tutorial.

## Progression layers
- Power: controls reachable biome. Training awards XP on completed animation reps; initial rate 1 power/rep, upgraded station multiplier. Short 5–10s interactions. Cancel instantly; no XP from unfinished rep. Milestones can grant power to meet tutorial targets. Power threshold alone unlocks zones; equipment never blocks biome access.
- Equipment: controls acquisition quality and/or speed, never power threshold. Buy sequential tiers with coins. Each module maps equipment to its own gameplay; keep normalized quality multiplier for reward resolver.
- Collection: unique species index plus individual instances. A creature can exist in inventory or a productive slot, never both productive and sold. Six starting slots, expand to 20. Stored creatures generate no income. Equip Best picks highest income, ties by stable ID, respecting protected animals. Selling requires confirmation for protected or last-of-species animals. Index remains discovered after sale.
- Milestones: discover species, reach new biomes, fill plot, complete collection. Fixed rewards and visible next objective. No required rare random result. Avoid prestige/rebirth until retention data justifies it.

## Creatures and reward resolution
30 proposed species, six per biome: Meadow (rabbit, frog, cat, dog, sheep, cow); Jungle (monkey, tiger, parrot, gorilla, snake, chameleon); Desert (camel, scorpion, meerkat, fennec fox, lizard, cobra); Frozen (penguin, seal, polar bear, arctic fox, walrus, mammoth); Mythical (unicorn, dragon, phoenix, griffin, slime, yeti). MVP can ship 18 across three biomes. Use existing licensed meshes and consistent stylized materials, idle animations, scaled instances. Four appearances (normal, golden, crystal, rainbow) and four sizes (tiny, normal, giant, colossal) yield 480 combinations for 30 species. Scale colliders and visual bounds separately; giant animals must not block player navigation.

![Creature variants](../images/creature-variants.png)

Default rarity weights 50/27/15/6/1.8/0.2 for common through mythical; these are illustrative. Within the reached biome, normalize weights over eligible species; if a rarity has no species, redistribute across eligible entries. Equipment and performance modify weights through bounded, documented multipliers. Separate seeded rolls for species, appearance and size. Guarantee starter and milestone rewards outside random resolution. Show rarity and income in reveal; allow skip and rapid repeat. No purchased or ad-funded chance rolls. Do not imply odds or skill effects that do not exist.

## Economy
One soft currency. Income = sum of placed animals' base income × appearance multiplier × size multiplier. Track fractional income in fixed-point units; round display only. Credit at a fixed tick or elapsed-time calculation, independent of framerate. Sell price derived from species config and variants, checked against exploit loops. Transactions atomic; validate sufficient funds, ownership, caps and unlocked tier. No negative or nonfinite values. Offline income optional: 25% of saved productive income, cap 2h, nonnegative elapsed time, claim exactly once; local-clock manipulation cannot be fully prevented offline. Save before/after claim atomically. No push reminders.

Suggested equipment costs: 0, 50, 150, 400, 1000, 2500, 6000, 15000, 40000, 100000. Training costs: 0,75,200,500,1250,3000,7500,18000 (eight tiers). Zone thresholds 0,40,120,350,1000. Starting rabbit earns 2 coins/s. Initial values are hypotheses: simulate active play with realistic action times, ensure first upgrade achievable by 60s, avoid excessive idle waits and runaway inflation. Adjust configuration rather than hardcoded systems.

## HUD and screens
![HUD](../images/hud.png)
- Top left: coins and income/s, power. Top center: next biome progress. Right: Shop, Index, Animals. Bottom: contextual action, joystick on touch and optional jump if existing movement needs it.
- Reveal card: species, rarity, appearance, size, income/s, new discovery, Place/Keep. First animal auto-guided; subsequent acquisition may auto-store. Full inventory: show replace/sell choice before next action; never silently discard.
- Animal manager: grid, sort income, filter rarity/species, protected toggle, equip best, place/withdraw/sell. Show plot capacity and total income.
- Shop: current/next effect, cost, clear affordance when unaffordable, no fake discounts. Training station shows power gain and progress.
- Index: silhouettes, discovered count, biome tabs, fixed milestone rewards. Settings: audio, graphics, accessibility, reset with confirmation.
- Respect safe areas, portrait and landscape where target portal requires; minimum touch target ~44 CSS px; readable contrast; reduced motion for reveals and camera effects.

## Monetization
Roblox reference games monetize power, income, equipment and chance rewards via Robux. Do not copy this model to browser games. Use platform adapter with capability flags and ads disabled in dev/test. Optional rewarded ads may grant a disclosed fixed coin amount or double an already-earned fixed reward; no random rolls, no mandatory ads, no progression gates. Interstitials only at approved natural breaks, never mid-action/reveal/tutorial, with SDK rules enforced. On ad pause, suspend gameplay/audio and resume safely; cancellation/failure grants nothing, completed reward grants once. Verify current portal rules, child-directed requirements, privacy and eligibility before enabling. No purchases unless explicitly approved by platform and separately designed.

## Art and audio
Original brand and models, no Roblox logos or borrowed thumbnails. Low-poly, matte colorful surfaces, readable biomes, funny idles, distinct silhouettes. Pool VFX, use instancing where supported, load later biomes lazily, minimize animation rigs and material variants. Audio: action feedback, reveal, coin tick throttled, upgrade, biome unlock, ambience; mute persists. Cover: character + action + giant creature, readable at thumbnail size; prepare square, portrait and landscape compositions.
