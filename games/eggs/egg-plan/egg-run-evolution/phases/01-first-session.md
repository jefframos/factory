# Phase 1 — first chase and pacing

**Scope:** existing three biomes only; no new guardian abilities, layouts, species, carry curve, rebirth or monetization changes. Test this as a bundled first-session candidate, with independent flags for diagnosis.

## 1. First chase
- [ ] Keep first Meadow plain egg a normal Bunny and sleeping guardian for that delivery.
- [ ] Wake guardian after first successful delivery (not pickup). Guide player to a nearby available nest; guarantee an appropriate normal egg for the second tutorial run only if needed. Do not replace an existing rolled egg invisibly; seed the tutorial nest before it is visible.
- [ ] One-time forgiving chase config: starting proposal guardian speed 3.4m/s, alert 0.8s, duration up to 8s or exit, no ability. Ensure actual pursuit is visible and safe escape feasible at base speed. The normal Meadow speed remains 3.8 outside intro.
- [ ] On failure, restore egg and allow retry; show clear feedback. No reward farming by failed attempts. On successful delivery, mark first chase complete.
- [ ] Keep normal chase duration 5.5s for phase1, except tutorial; test longer standard chase separately in phase2.

## 2. Power and prices
- [ ] Create variant-only preset from config file. Replace +2 catch with +5 standard / +10 heavy, +3 escaped chase, +10 first species, +15 first successful chase once. Award only at committed delivery. Maintain rebirth semantics.
- [ ] Tier1 treadmill 3/s (use 1.5 per step or adjust step interval; choose representation compatible with integer power and animation, preferably 3 integer power per second via alternating 1/2 steps). Preserve tier2+ existing rates and verify tier2 is still better.
- [ ] Forest stays 100, Jungle test 400 instead of 1,200. Existing unlocked zones preserved. Keep rebirth price and unlock requirement unchanged for this experiment.
- [ ] First animal coin reward 50, first treadmill upgrade 150, first pen expansion 100, first shoes 200. Keep all subsequent prices, first luck 100 and other coin sources unchanged. Ensure shoes and treadmill costs do not mutate Launch.
- [ ] Simulate cautious and active players; verify first upgrade affordable and Forest unlock reachable by normal catches without prolonged treadmill.

## 3. Guide and reveal
- [ ] Guide first egg -> pen -> second egg/chase -> pen -> affordable upgrade/Forest goal -> first Forest egg -> next biome. Avoid sending player straight to 50s idle training.
- [ ] Only show treadmill guidance when useful; show remaining power and estimate, permit immediate cancel. Add optional active route to goal.
- [ ] Preserve full first/new discovery reveal. For repeat normal species/size/finish, try 0.35s drop + 0.35s hatch + 0.6s card, camera release by 1.3s; maintain readability and skip safety. Verify current timeline overlap before implementation.
- [ ] Add primary goal and compact next upgrade/biome indicators. No panel popups during chase.

## 4. Test and decision
- [ ] Unit tests for reward stacking, one-time flags, old saves, thresholds and cancellation.
- [ ] Browser tests: first two runs, first failure/retry, first upgrade, treadmill, Forest/Jungle, reload, touch, Launch unaffected.
- [ ] Run seeded simulator with baseline and phase1, capture time distributions and training share. Compare first chase before exit, first 1/3/5-minute retention, Forest and Jungle unlocks, failures and playtime. See VALIDATION.md.

**Acceptance:** first chase possible and readable within target 30–40s for typical novice, no unavoidable catch, first Forest reachable in ~1–2 min target, Jungle ~4–5 min target, no mandatory long idle wait, no reward duplication. Treat target misses as tuning data, not test success. Roll back by selecting baseline config and disabling new tutorial/reveal flags. Do not publish until owner reviews results.
