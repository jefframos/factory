# Eggs: game types, to-do list and MVP path

**First game: Launch, see [FIRST-GAME.md](FIRST-GAME.md).** Egg Run second.

Source: `simulator-template/` (design pack). Eggs is a single game made of swappable **game types**. Every type shares the same loop and differs only in how you catch a creature:

> act → creature revealed → place in sanctuary → passive coins → upgrade gear / train power → next biome → repeat

One build ships one type. In `?dev`, a **Game** row in the debug panel swaps between all of them live, one button per row. Each type keeps its own save (`eggs.<type>.v1`), so switching never mixes coins or creatures.

---

## 1. The types, simplest to deepest

| Type | Controls | What the player does | Feel | Tech we already have | Size |
|---|---|---|---|---|---|
| **Launch** | 2 taps | Tap to start the power meter, tap to lock it; a lure flies in an arc down the lane and lands in a biome | Simplest, very hyper-casual | Arc flight and camera follow are new but small | S |
| **Flight** | 2 taps + optional tilt | Same meter, but *you* fly off a ramp to islands and steer a bit in the air | Simple, more spectacle | `wall` (launch/camera feel) | S–M |
| **Fishing** | Tap cast + tap/hold reel | Cast into a lake band (shallow → deep → reef …), wait briefly for the bite, reel in | Simple, slight timing skill | None (line, bobber, splash are simple) | M |
| **Egg Run** | Move + grab | Run out to a guarded nest, grab an egg, carry it home while its guardian chases you; caught = respawn at the hub, egg back in the nest | Action, chase tension | **`character`**: one/two-hand carry (gym eggs), giant egg = walk pace + no jump, run speed setting | M |
| **Rescue** | Drag | Pick a muddy creature and scrub it clean with a sponge to reveal it | Relaxing, tactile | **`clean`**: sponge and dirt-mask cleaning | M |
| **Safari** | Aim + tap | Frame a moving animal in the camera view and take its photo | Mid skill | Camera zoom; moving animals are new | M |
| **UFO** | Steer + hold | Fly a saucer over habitats and hold the beam on a creature to lift it, then dock | More "into it", active | **`ufo`**: saucer movement and beam | M–L |
| **Mining** | Hold to dig | Dig down through voxel layers to find an egg pocket, then bring it up to hatch | Deepest, exploration | **`dig`**: voxel engine, chunks, mining | L |

### The egg idea (recommended, ties the name in)
Whatever the type, the catch arrives as an **egg** that hatches at the reveal: a crack, a pop, then the creature with its name, rarity, look and size. This gives every type one shared reveal, one shared "moment", and a reason the game is called Eggs. Mining finds eggs naturally; for the others the lure, photo, beam or scrub produces one.

---

## 2. Shared core (built once, every type needs it)

The core is the real MVP. A type is only "its catch action + its world strip" on top of it.

- [ ] **C1. Config**: species (18: meadow, jungle, desert × 6), costs, biome power thresholds, rarity, look and size weights, from `simulator-template/config/balance.json`, with startup validation. Files: `simulator/config/`.
- [ ] **C2. Rules (no 3D)**: seeded rolls, creature resolver (biome + quality → species/look/size), inventory (60), plot slots (6 → 20), Equip Best, income per second, sell, gear tiers, training reps → power, biome unlock, milestones. Files: `simulator/domain/`. Check: node tests.
- [ ] **C3. Session and save**: commands (place, sell, buy, train), versioned save per type, offline income (25 %, max 2 h). Files: `simulator/application/`. Check: node tests.
- [ ] **C4. Economy sim**: a node script that plays the first 5 minutes with a realistic action rhythm; tune until first upgrade ≤ 60 s and jungle ≈ 2 min. Files: `tools/sim-economy.mjs`.
- [ ] **C5. Type registry and swap**: `VariantDefinition` (id, title, build world, catch action, config overrides). `?type=launch` picks one, the dev panel's **Game** row swaps live (tear down the scene, load the next). Release build bakes in a single type. Files: `simulator/variants/registry.ts`, `index.ts`.
- [ ] **C6. Hub**: spawn facing the action spot; sanctuary (6 pens) visible; shop, training and collection book within a few seconds' walk. Positions come from config, not hand-placed. Files: `simulator/world/hub`.
- [ ] **C7. Creatures in 3D**: models (library3d or icon-to-mesh), 4 looks by material (normal, gold, crystal, rainbow), 4 sizes by scale, idle bob; placed ones walk in their pen. Files: `simulator/world/creatures`.
- [ ] **C8. HUD and screens** (icons and bars, no claim popups):
  - coins and income per second, power, next biome bar;
  - one big action button;
  - egg reveal card;
  - animal manager (place, sell, protect, Equip Best);
  - shop, collection book.

  Files: `simulator/ui/`.
- [ ] **C9. Tutorial**: event-driven pointer (go to spot → act → place → buy → train), guaranteed starter rabbit, resumes after reload, no ads during it.
- [ ] **C10. Analytics**: `first_input`, `first_animal`, `first_place`, `first_upgrade`, `biome_unlocked` … through `PlatformHandler.measure`.
- [ ] **C11. Dev panel**: the Game row (C5), seed, "+1000 coins / +power" (dev only, never shipped), reset save per type.

---

## 3. MVP per type (on top of the core)

Each type's MVP is just its catch action wired to the core, plus its world strip. All types share the same acceptance check: fresh start → first creature → place → coins tick → buy upgrade → train → unlock jungle → reload → still there.

### Launch (first to build: proves the core)
- [ ] Platform at the hub, lane of 3 coloured biome strips (5 later) with distance markers.
- [ ] Meter: tap starts, tap locks. Distance = power reach × timing, capped at the highest unlocked biome; a perfect tap improves quality, never reach.
- [ ] Lure arcs out, the camera follows, an egg drops where it lands, the reveal plays, the camera returns. Skip button after the first catch.
- [ ] A mistimed tap still reaches meadow; double taps resolve once.

### Flight
- [ ] Ramp at the hub; islands at growing distances (one per biome).
- [ ] Same meter as Launch (shared code); the player character glides; small left/right steer.
- [ ] Always lands on an island, or returns safely to the ramp; skip flight.

### Fishing
- [ ] Dock at the hub; lake split into coloured bands (shallow, deep, reef).
- [ ] Cast meter → bobber lands in the furthest unlocked band → bite cue within 1–3 s → tap/hold to reel; a late reel still catches (forgiving).
- [ ] Line clears on cancel; the stick doesn't move the character while reeling.

### Egg Run
- [ ] Nests out in each biome along the lane, further = rarer; each guarded by that biome's guardian creature (patrols, `!` when it spots you, chases, gives up at its biome's edge).
- [ ] Grab with the character package's carry: normal eggs one-handed; **giant/colossal eggs two-handed = walking pace, no jump** (worth far more, much riskier). The egg's look and size are visible on the nest before you take it.
- [ ] Carry it into the sanctuary = hatch and reveal. Caught = short fade, respawn at the hub, egg back in its nest; nothing else lost.
- [ ] Gear = **shoes**: run speed per tier (outrun later guardians); guardians get faster per biome. Training power still opens the biomes, as in every type.
- [ ] Fair: first nest's guardian sleeps (tutorial), the hub is always safe, guardian speed is shown, never instantly unescapable.

### Rescue
- [ ] Rescue bay beside the sanctuary; muddy creature silhouettes per biome.
- [ ] Reuse `clean`'s dirt mask: drag to scrub, auto-complete at about 85 %, then the reveal.
- [ ] Sponge tier = bigger brush and faster scrubbing. Generous on touch.

### Safari
- [ ] Viewing platform; animals walk loops at near, mid and far distances (one per biome).
- [ ] Aim mode: drag to pan, a frame turns ready when an animal is centred (aim assist on touch), tap for the photo; the animal in the photo *is* the reward.
- [ ] Lens tier = more zoom and a wider ready-zone.

### UFO
- [ ] Bring `ufo`'s saucer controls in; small floating habitats around the hub (one per biome).
- [ ] Steer over a creature, hold the beam to lift it (beam tier = faster), auto-dock back at the hub.
- [ ] Bounded timer, so no endless hunting.

### Mining
- [ ] Bring in `dig`'s voxel mine; depth bands = biomes; harder blocks deeper (power gates depth).
- [ ] An egg pocket is guaranteed within N blocks; the egg auto-returns to the hatch point.
- [ ] No trapping (an exit or teleport is always available); the mine resets without touching the collection.
- [ ] Heaviest on phones: profile before shipping.

---

## 4. Order to get there

1. **Core C1–C4** (rules, save, economy sim): no visuals, fast, everything else rests on it.
2. **C5 registry + dev Game row**, with an empty "test" type that just grants an egg on button press. This proves the swap works.
3. **C6–C9** hub, creatures, HUD, tutorial, played with the test type.
4. **Launch MVP**: first real playable; tune the first 5 minutes.
5. **Egg Run** (the character's own controls, the user's pick), **Flight** (reuses Launch's meter, cheap), then **Fishing**: the "simple" set done.
6. **Rescue** (from `clean`), **Safari**: the "medium" set.
7. **UFO** (from `ufo`), **Mining** (from `dig`): the "deep" set.

After 4, any type can be built in any order. Pick by which control style the playtests favour.

## Rules carried over from the design pack
- No paid or ad-funded random rolls, no forced ads, no ads in the tutorial, no rebirth.
- Rewarded ads only for a shown, fixed amount of coins (or to double a fixed reward).
- Equipment never blocks biome access; power alone does.
- Selling a protected creature, or the last of its species, asks with an in-game confirm (never a browser dialog).
