# Implementation plan and QA

Before modifying files, show an editable checklist of tasks/subtasks with paths, dependencies, risk, test required (yes/no) and acceptance criteria. Await approval in the coding workflow. Update checklist with actual results, not assumptions. Reuse existing imports, verify typecheck and build. No unrelated refactors.

## Phase 0 — inspect
- [ ] Map engine systems, scene lifecycle, controller, asset IDs, UI and portal adapters. Identify gaps and report blockers.
- [ ] Locate a working game and document how to run, build and drive it with Playwright. Capture baseline performance.
- [ ] Agree variant registry, save isolation and testing conventions.

## Phase 1 — headless shared domain
- [ ] Implement typed config, validation, seeded RNG, reward resolution.
- [ ] Implement inventory, plot slots, protected items, equip best, income, sell/buy, training, unlocks and milestones.
- [ ] Implement versioned save, offline claim, transactional commands and analytics events.
- [ ] Add deterministic tests: same seed same result, no rewards twice, no negative coins, capacity bounds, invalid IDs rejected, equip best tie-break, protected sale, migration, offline cap and clock rollback.
- [ ] Run headless progression simulation using configurable action cadence, training duration and purchase policies. Record median and p10/p90 time to upgrade/biome, income curve and idle ratio; test low luck and no ads. Balance until tutorial targets are plausible.

## Phase 2 — common scene shell
- [ ] Integrate existing character controller and animation states; keyboard/mouse and touch.
- [ ] Hub, plot, interaction zones, training station, shop, camera handoff.
- [ ] HUD, reveal, manager, index, tutorial and save restore.
- [ ] Validate scene transitions, cleanup, device rotation, UI safe area and input priority.

## Phase 3 — first scene
- [ ] Launch & Collect: timing meter, projectile flight, destination, reveal and placement; three biomes.
- [ ] Wire animation events and skip; tune first five minutes. Implement dev-only seeded test controls and scene picker.
- [ ] Playwright: fresh start -> first creature -> place -> income -> upgrade -> train -> unlock -> reload -> continue. Test early cancel, fast double-click, full inventory, ad mock, background/foreground and low frame rate.

## Phase 4 — alternatives
- [ ] Fishing scene using same domain, config and tutorial events; separate save.
- [ ] Excavation scene using existing voxel library; separate save. No rewrite of voxel engine.
- [ ] Optional variants individually after first three pass. Confirm scene switch unloads previous listeners, assets and timers; no save or income cross-contamination.

## Phase 5 — ship and learn
- [ ] Profile mobile performance, loading bytes, frame time, draw calls and memory; budget after baseline on target devices. Verify no steady-state memory growth over repeated actions and scene transitions.
- [ ] Verify current SDK policies; test ad success/cancel/error and no-ad flow; verify audio/focus and platform lifecycle.
- [ ] Create original marketing assets in required dimensions, check build excludes unused variant assets.
- [ ] Test each standalone portal build, save persistence and analytics acceptance. Document commands, evidence and known issues.

## Test protocol
Use actual project scripts; do not invent `npm run` commands before reading package.json. Agents must be able to launch the game in a browser, exercise real inputs and capture screenshots. Dev-only test hooks may expose deterministic seeds, domain read-only state and scene selection; never ship hooks granting coins or altering progress. Browser tests should assert visible outcomes and domain invariants, not rely on arbitrary sleeps. Test desktop keyboard, mouse and touch emulation; verify on real mobile if available. Every test report includes command, build hash, pass/fail and evidence. If a test is blocked, say why and list manual steps.

## Experiment plan
Compare variants with the same species, economy, starting conditions, tutorial reward schedule and art quality; change only the acquisition mechanic first. Separate build IDs and save keys. Record acquisition duration, first input, first reward, placement and upgrade funnel, repeat actions per minute, time spent training vs playing, 1/3/5 minute survival, average and median session length, and returning sessions where permitted. Segment device and traffic source; use comparable portal tests. Do not claim causal differences from tiny or non-comparable samples. If retention is weak, inspect funnel before adding features. If first reward is slow, shorten action or reveal; if placement fails, improve guidance; if second biome is rarely reached, rebalance power. Test one major change at a time.
