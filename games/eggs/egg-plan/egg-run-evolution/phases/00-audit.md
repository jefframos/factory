# Phase 0 — baseline and audit

**Goal:** establish a reproducible baseline before any tuning.

- [ ] Locate all documented files and actual variant registry, character modifier APIs, camera, save adapters, analytics, tests, asset warm-up, shop and tutorial.
- [ ] Trace a pickup from nest roll through hold rig, guardian, pen overlap, hatching, income and save; identify exact transaction boundary.
- [ ] Verify all current numbers against code. Record discrepancies: tier 4 at 13.3/s gives 1,100 in ~83s, not 2.5 min; tiny carry factor unspecified; exact starting money unspecified; actual tutorial gating after first catch unknown.
- [ ] Run baseline `?type=eggrun` and Launch; record build commands and routes. Capture screenshots at spawn, nest, carrying, caught, reveal, shop, treadmill and each unlocked biome.
- [ ] Capture fresh and progressed save fixtures (no personal data), including rebirth and max inventory. Isolate test namespace.
- [ ] Add developer preset selector (baseline, phase1, phase2, phase3) using existing dev panel, plus seed, reset test save, simulated clock/telemetry capture where appropriate.
- [ ] Instrument missing events without altering mechanics. Define event ordering, session IDs, config versions, active time, privacy and export.
- [ ] Build Egg Run-specific simulation scaffold and baseline browser automation using actual project commands. Existing `npm --prefix games/eggs run sim` models Launch; do not treat it as proof for Egg Run.

**Acceptance:** baseline rules match source or documented discrepancies; baseline/Launch smoke tests pass; existing saves load; no production tuning changes; reproducible recording and test fixtures; owner approves phase 1 checklist.
