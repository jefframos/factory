# Technical integration contract

## Locate existing implementation

| Documented path | Responsibility | Proposed work |
|---|---|---|
| game/EggsConfig.ts | RUN, HUB, SHOES, LAUNCH, FOLLOW, FAKE_PLAYERS, EGGS_FX | Egg Run overrides only; do not alter Launch tuning |
| simulator/config/balance.ts | BALANCE | Keep shared defaults; resolve per-variant tuning explicitly |
| simulator/domain/Sanctuary.ts | Shared rules | Add optional hooks for placement/milestones with backwards compatibility |
| game/EggRun.ts | Variant orchestration | Expedition state, guardian rules, tutorial and telemetry |
| game/world/World.ts | World geometry | Data-driven biome layouts and gates; preserve existing scene lifecycle |
| game/world/EggDesign.ts | Egg appearance | Preview label and consistent visual metadata |
| simulator/variants/registry.ts | Default variant | Keep launch until approved release |

Paths are copied from the supplied design, not verified on disk. Find actual types and call sites before implementing. Never invent imports, duplicate engine functionality, or create another persistent economy service. Use existing event buses, update/fixedUpdate rules and object pools where applicable.

## Config resolution and experiment isolation

Define typed Egg Run-specific overrides using the repo's existing configuration style. Resolve once per session in a documented order: existing defaults -> explicit variant overrides -> approved experiment preset -> developer-only overrides. Do not mutate global BALANCE. Log config version with every experiment; freeze it for the session. Query parameters for developer presets must not bypass release checks. Production feature flags default to baseline until approved. Record dependency constraints: phase 2 route changes are required before heavy-jump restrictions change; phase 3 speed curves require movement QA; mastery requires collection milestones; rebirth changes require save migrations.

## Expedition state contract

Use a single authoritative state machine (names illustrative): Idle -> Carrying -> Secured/Delivering -> Hatching -> Completed -> Idle, with Failed/Cancelled terminal paths. Guardian state is independent. Only one carried egg is allowed. On pickup, reserve a collection slot and lock the pre-rolled egg identity. Auto pickup must check current scene, distance, elevation, capacity and not already carrying. Reserve atomically; do not award until pen entry. Use a unique expedition ID and terminal transaction guard. A guardian catch before delivery releases reservation, restores movement and returns the same egg to its nest. Delivery is authoritative before camera/animation starts; once secured, no guardian or repeated overlap may revoke/duplicate the award. A save during reveal must persist the reward exactly once. On scene unload, cancel pending unsaved carries and release timers; if delivery already committed, finish or skip only presentation. Existing 4s refill starts on successful delivery, not pickup. Failure returns original egg, not a reroll. Rebirth/reset while carrying should require safe hub/no pending delivery or explicitly cancel without reward. Pause and visibility semantics follow platform lifecycle.

### Guardian state contract

Sleeping, Patrol, Alert, Chase, AbilityWindup, AbilityActive, Recover, Returning. Each biome owns a guardian with stable ID and bounds. Pickup guarantees alert for its own active guardian; the introductory exception is explicitly keyed by tutorial state. Other guardians continue their existing detection semantics; no cross-biome pursuit. No simultaneous attacks during tutorial chase. Chase duration counted from pursuit start, not alert. Give up on biome exit or timeout. Ability has clear ground/animation/audio telegraph and cooldown, cannot retarget after commit. Catch logic must use actual collision/position (not just a telegraph overlap), respect safe surfaces, and reset once. Determine whether catch should apply during windup; proposal: ordinary collision only during Chase/AbilityActive, not Sleeping/Return. No unavoidable catch from spawn, pickup overlap or doorway. Use deterministic seeded AI tests and bounded pathfinding; prevent pathing through solid obstacles or getting stuck. Never rely on a frame-rate-dependent timer.

### Carrying and movement

Inject factors through the existing character API and clear them on all terminal paths. A giant's target 65% jump height is not 65% velocity; verify existing physics. If controller is shared, implement scoped modifier lifecycle with disposal. Clamp power and ensure finite numbers; verify speed units and delta semantics. Do not make movement speed vary with frame rate. Test maximum shoes+power at low FPS, touch and camera drag. Preserve same egg instance while visually scaling hold rig.

### Tutorial and goals

Persist completed semantic milestones, not just mutable numeric step index. Map old steps to observed progress (owned first animal, catch count, biome unlock); do not re-run first-egg rewards for an existing player. Use a priority selector: carrying -> pen delivery; no first delivery -> first nest; first chase pending -> second nest; affordable upgrade/short training -> forest; next biome goal. Only one main path arrow; secondary goals display compactly. New player guaranteed rewards are one-time and saved. Do not teach multiple systems via simultaneous popups. A failed tutorial chase can repeat with the same forgiving config but not duplicate bonuses. Keep manual camera controls and allow skip/close on nonessential panels.

### Progression reward ledger

At delivery, award base power (5 proposed, 10 total for heavy), +3 for an actual chase escaped, +10 for first species, +15 once for first successful chase. First Bunny counts toward species bonus if enabled; a chase bonus is granted only after actual chase start and successful delivery, not merely alert. Rebirth multiplier applied once to total power if consistent with existing rules; define rounding explicitly. Existing +2 is replaced, not stacked. Failed run gives no delivery reward. Existing coin income, gift timers, luck, offline and milestones remain unchanged except named preset overrides. First animal milestone 50 replaces 30. Existing species and catch milestones continue; avoid duplicate milestone IDs.

## Save compatibility

Inspect real schema and version handling. Keep baseline backups in test fixtures. Add only optional fields with defaults: firstChaseRewardClaimed, tutorialMilestones, masteredNestClaims, autoPlaceBest, favouriteAnimalId, biomeBookClaims, configVersion (names illustrative). Migration is idempotent, validates references, never resets money or progress, and does not re-award previously completed milestones. Existing unlocked Jungle remains open if threshold decreases; future thresholds changing upward must not re-lock already open content outside rebirth. Preserve inventory and pen/follower exclusivity. New biome IDs additive. Unknown or missing assets must not destroy stored animals. Save data only through existing platform adapters; never store test profiles under production keys. Verify existing shared wardrobe/economy semantics from code. Test old save -> new save -> reload, and define rollback compatibility before enabling schema changes. If old binaries cannot preserve new fields, rollback via preserved backup/test cohort, not silent overwrite.

## World and asset pipeline

Create biome data descriptors for bounds, entry/exit, nests, guardian spawn/patrol, obstacles, safe surfaces and walkable heavy routes. Keep 30x18 footprint for initial revisions, allow explicit size later. Verify horizontal pickup 1.7m and height tolerance 1m. Keep gate collision and visuals aligned. Avoid layout changes that strand saved players; spawn at hub on load if existing behavior allows. Stream assets for next biome using existing warm-up system; compile guardian/egg shaders and reveal portraits before use. Unload transient objects and timers; do not rebuild world on every hatch. Measure baseline frame time, draw calls and memory; test on a low-end mobile profile. Add effects switches for new visual effects and avoid full-screen flashing.

## UI

Extend existing Pixi HUD: coin/income, power, one primary objective, small next biome/upgrade goal, contextual egg label. Reuse existing panel primitives, fonts and nine-slice assets; avoid DOM overlays in gameplay. Labels should not obscure controls or guardian warning. Support portrait/landscape and safe areas; test touch target sizing. Keep hatch presentation for new species/variants and shorten duplicates through configurable timings, with no double input or locked camera. Add chase warning and clear safe hub cue. NPC visitors should be visibly NPCs, not deceptive online players.

## Release gates

No dependency additions without approval. No new SDK or default game changes until platform integration phase. Provide actual changed paths, diff summary, test commands/results and screenshots. Use existing repository lint/typecheck/build conventions. Resolve all import aliases by inspecting neighboring files. Do not create unrelated refactors or overwrite current working games.
