# Design and progression

## Baseline and diagnosis

The supplied EGG-RUN.md documents a 30 x 18 m biome lane, Meadow/Forest/Jungle, 21 species, automatic nest pickup, four animal sizes, three nests per biome, a shared sanctuary, shoes, luck, eight treadmill tiers, followers and rebirth. The current first three eggs are safe; Forest is gated at 100 Power, Jungle at 1,200. The starting treadmill yields 2 Power/s and a catch gives +2. A guardian stops chasing after 5.5 s or biome exit. These are source facts, not observations from a playable build.

The risks are hypotheses: delayed first chase, extended idle training, near-identical biome layouts, weak guardians at higher player speeds, full-pen friction and long empty outbound journeys. Verify with baseline telemetry. Do not remove established content merely because it is not part of this proposal.

## Core loop

![Loop](visuals/loop.png)

1. Read the world-space egg label and choose a nest. Small nearby eggs provide reliable income; distant and heavy eggs provide greater potential income.
2. Approach the nest. Automatically acquire only when within the existing horizontal and vertical pickup limits, with a free inventory reservation.
3. Guardian visibly alerts, then chases. The player chooses a route, dodges or jumps. The egg modifies movement. No combat or health bar needed.
4. Reach the sanctuary gate and deliver. Hub remains safe but crossing its threshold alone does not award the egg. Keep the current pen delivery semantics.
5. Hatch the pre-rolled instance exactly once. Show new species, variants and income. Shorten repeated normal reveals; never hide a genuinely new discovery.
6. Spend coins or train. See progress toward a new biome. Return for another run. Failure costs only the current egg and travel time; retained income and collection remain safe.

## First-session target

| Active elapsed | Target milestone | Design response if not reached |
|---|---|---|
| 0–20 s | First guaranteed Bunny in pen | Check spawn orientation, guide, camera, touch and pen path |
| 20–45 s | First real but forgiving guardian chase | Guide to a nearby second nest, use one-time easy chase |
| 45–75 s | First meaningful upgrade, third egg | Show affordable treadmill or pen, not five competing menus |
| 75–120 s | Forest unlocked | Reward active catches; short optional training |
| 2–3 min | Forest animal, first dodge | Introduce charge telegraph only after basic chase understood |
| 3–4 min | Pen expansion, visible growth | Highlight capacity and Auto Place Best |
| 4–5 min | Jungle unlock | Phase 1 tuning target; phase 2 adds pounce/layout |
| 5–7 min | Collection goal, premium expedition | Show attainable next milestone |
| 7–10 min | Desert unlock | Only after new biome actually exists |

Targets are not forced timers. Pausing, ads and hidden tabs do not count as active time. The tutorial must be resumable and skippable where appropriate. Do not grant phantom biome unlocks in a build with only three biomes.

## Four progress tracks

Character: power improves real running speed and eventually carrying strength. Training should be optional acceleration, not a mandatory idle bottleneck. World: unlock environments with distinct silhouettes, hazards, routes and guardian behaviour. Collection: species, finishes and sizes retain existing meaning; mastery is achievable without every rare variant. Base: visibly expand the sanctuary and its decorative landmarks; no new currency needed.

## World progression

![World ladder](visuals/world.png)

| Biome | Proposed Power gate | Guardian | New challenge | Candidate species (new content only) |
|---|---:|---|---|---|
| Meadow | 0 | Cow | Basic chase and elevated nest | Keep existing 7 |
| Forest | 100 | Deer | Telegraph charge, alternate routes | Keep existing 7 |
| Jungle | 400 | Tiger | Pounce, bridges and vertical routes | Keep existing 7 |
| Desert | 1,200 | Scorpion | Ambush and sand | Lizard, meerkat, camel, fox, cobra, scorpion, royal camel |
| Frozen Lands | 2,500 | Polar bear | Slippery shortcut, slam | Penguin, seal, arctic fox, hare, walrus, polar bear, royal penguin |
| Volcano | 4,000 | Dragon | Timed lava, safe bridges | Optional late content, original catalogue TBD |
| Prehistoric | 7,500 | Dinosaur | Stomp and large eggs | Optional, asset audit first |
| Cosmic | 15,000 | Alien beast | Low gravity, telegraphed teleport | Optional, asset audit first |

Use stable unique species IDs even if names overlap with existing species. New species lists are proposals subject to asset availability. No mythical probability should be advertised until an eligible species exists. The eight-biome catalogue is a future goal, not an MVP dependency. Existing 21 species remain intact.

## Risk/reward and route design

Each biome starts with a nearby ground nest, deeper premium nest and elevated treasure nest. Keep the existing luck formula and depth bonuses for the first experiment. Later, add a fourth mastery nest after five successful deliveries in that biome, with a deterministic enhanced characteristic (e.g. guaranteed giant normal egg) and clearly displayed risk. One mastery reward per defined milestone; no timed pressure, purchase or ad unlock. A giant/colossal egg must always have a walkable escape route even if jumping is unavailable. Avoid placing mandatory jumps in the only return route.

![Biome layouts](visuals/routes.png)

The current Meadow average income from 4,000 rolls is 2.4/s plain, 3.6/s middle, 6.3/s top, 9.9/s welcome top. Compare income per active minute including failed attempts, hatch time and travel. Premium nests should be attractive but not dominate every player's optimal strategy. Egg labels show rarity, finish, size, exact income if safe to derive without revealing species, and current carry speed. Use a rarity colour AND text/icon for accessibility. If preview exposes species through exact income, accept that tradeoff or show an income range.

## Carry and speed proposals

| Size | Existing carry | Phase 2 test | Jump | Existing income |
|---|---:|---:|---|---:|
| Tiny | 0.92 (verify) | .98 | Full | .75x |
| Normal | .92 | .92 | Full | 1x |
| Giant | .70 | .78 | Reduced (0.65x height target) | 2x |
| Colossal | .70 | .65 | None | 4x |

Current document specifies normal and heavy factors but not a separate tiny rule; inspect code. Reduced jump height means initial vertical velocity scaled by sqrt(height factor), if the existing ballistic model is used. Do not change the global character controller. Apply Egg Run modifiers only. Restore movement/jump on catch, deliver, cancel, scene exit or reset.

For expanded worlds, test a piecewise interpolation for unladen movement from power/speed anchors (0,4.5), (100,5.15), (400,5.8), (1200,6.75), (2500,7.7), (4800,9), (15000,10.5). Clamp above 15,000. Keep shoe multiplier as documented; validate maximum ~14.6 m/s with 13 pairs against collision, camera, touch and streaming. Optionally ease heavy penalty toward a maximum 0.88 at high Power; do not increase normal/tiny beyond 1.0. This is a separate experiment, not part of early-session changes.

## Sanctuary and collection

Four visual capacity milestones: 4 starter pen, 8 garden, 15 sanctuary, 30 animal paradise. Spawn decorations rather than rebuilding the fence initially. Keep the gate and pathfinding clear. Auto Place Best is opt-in; on hatch, place into an empty slot first, otherwise replace the lowest eligible earner only if the new animal improves income. Never sell automatically or move protected/favourite animals without explicit rules. Followers and pen are mutually exclusive. Show delta income, provide undo when practical. At full 60 collection capacity, explain storage and offer a management panel BEFORE the player runs out; never delete animals silently.

Book per biome: 3/7 species coin reward, 5/7 small configurable biome-specific income bonus, 7/7 cosmetic decoration. Add stable claimed milestone IDs. No requirement to complete all 16 size/finish combinations. Preserve already discovered species across migration. Favourite pedestal is cosmetic only and should display a reference to an existing instance, not duplicate it.

## Rebirth and monetisation

Current first rebirth: Jungle open and 1.5M coins, retains animals, pen, pets, Book, shoes and clothes; resets money, Power, luck, treadmill and biome access. Multipliers +0.5 income, +0.25 training, +1 pet slot capped at 6. Keep this in early tests. Later simulate retained income, time to reopen each biome, and the next rebirth. Target 20–35 minutes for first rebirth as a hypothesis, not a guaranteed result. The current 22-minute sim is for Launch only. A rebirth cosmetic or optional mastery nest may provide a tangible goal; no new required grind.

Keep existing optional wardrobe ads. Review ad-only shoes with permanent speed bonuses; ensure equivalent progression remains available without ads. Consider cosmetic-only reward or coin alternative. Commercial breaks at natural boundaries only, with platform capability checks. No interruption before the first successful chase or during acquisition. No forced ads, paid random outcomes or ads tied to failure. Preserve no-ad mode.
