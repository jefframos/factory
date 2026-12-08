# Validation and experiment plan

## Baseline first

Use the existing launch commands discovered in the repo. Run `?type=eggrun` and `?type=launch` with isolated fresh saves. Record actual version, platform, device class, input mode, config and seed. Keep the initial current behavior as control. The existing Launch economy simulation cannot validate Egg Run. Never report simulated results as actual retention.

## Headless economy simulation

Reuse domain logic for income, rewards, upgrades, egg rolling and save. Simulate elapsed active time with travel distances, pickup/return, chase reaction, success/failure probabilities, reveal duration, training, shop travel, storage management and nest refill. Use actual scene measurements where possible. Do not claim a headless model can predict real collision or player skill. Calibrate success probabilities from browser/player observations, expose assumptions and run sensitivity cases.

Policies: cautious (plain nests, avoids heavy, buys cheap treadmill), active (medium/top when affordable risk, minimal training), collector (new species priority), optimizer (best expected income per active minute), novice (navigation delays, failed chases, missed shops). Test no ads and no offline earnings by default; separate resumed-save cases. At least 100 deterministic seeds per policy initially, same seeds across presets. Output median, p10/p90, completion fraction and censored runs at 10, 30, 60 minutes. Use simulated active seconds, not wall-clock runtime.

For each policy report: time to first chase/upgrade, Forest/Jungle/Desert/Frozen, first heavy delivery, first full pen, first expansion, first rebirth, second rebirth, time spent training vs running, income distribution, failed trips, capacity block and unspent cash. Stop if no reachable action; log deadlock. Inspect any strategy where treadmill idle dominates, a nest dominates all others, or income inflation makes later content instant. Validate deterministic replay; record seed and config with outputs.

## Unit / integration checklist

| ID | Scenario | Required outcome |
|---|---|---|
| U01 | First egg seeded | Same normal Bunny; no duplicate on reload |
| U02 | Pickup repeats overlaps | One reservation, one carried instance |
| U03 | Catch before delivery | Same egg returns; no income or power reward |
| U04 | Pen entry twice / catch same frame | Exactly one terminal outcome; documented ordering |
| U05 | Hub entry only | Safe, still carrying, no reward |
| U06 | Full inventory | Pickup rejected without loss; management prompt |
| U07 | Delivery rewards | Normal/heavy totals correct; no old +2 stacking |
| U08 | First species/escape flags | Persist once across reload and rebirth |
| U09 | Carry factors and jumps | Correct values; restored on failure, delivery and destroy |
| U10 | Biome exit | Guardian stops; no cross-boundary catch |
| U11 | Ability windup/commit | Telegraph, fixed target, avoidable path, recovery |
| U12 | Nest refill | Four seconds after delivery; fail restores original |
| U13 | Luck tables | Normalized valid weights; no empty rarity selection |
| U14 | Old saves | Idempotent migration; no lost animals, coins, shoes |
| U15 | Auto place | Protected/follower rules, no automatic sale |
| U16 | Book/mastery | Once-only rewards, stable IDs, rebirth policy |
| U17 | Travel | Reject carry, locked destination, pending hatch |
| U18 | Ads | Pause/resume, no-fill/failure, no random paid reward |
| U19 | Offline income | Existing 25% and 2h cap preserved |
| U20 | Variant isolation | Launch unchanged, separate config and saves |

## Browser gameplay scripts (Playwright)

Implement via existing project test harness. Use real keyboard/touch gameplay input for end-to-end paths; dev helpers may arrange fixtures, not replace the action under test. Expose read-only dev state for deterministic assertions if existing debug hooks insufficient. No production cheats. Capture screenshots or short video on failure. Record actual commands/results.

1. Fresh desktop: spawn, first nest, carry, pen, hatch, first income. Assert one animal and no guardian chase on first trip. Second trip must trigger visible chase; escape and verify power. Check timeline and tutorial progression.
2. Failure/retry: use deterministic guardian placement or heavy egg fixture, deliberately get caught, verify red feedback, spawn, no reward, same egg restored and normal speed; repeat successful run. Check no permanent loss.
3. Training: enter belt, stop, gain expected Power over measured active time, step off/jump, no gain while paused. Buy first upgrade, check price and actual rate, then unlock Forest at threshold. Continue Jungle.
4. Heavy route matrix: each biome, each nest, each egg size, minimum eligible power/no shoes. Prove path by real inputs; include elevated nests and walkable descent. Test giant reduced jump and colossal no jump. Verify camera and safe boundaries.
5. Guardian ability: approach deer/tiger, record telegraph, dodge, trigger failure intentionally, retry. Verify no attack in hub, no stuck AI, no simultaneous unfair attacks. Repeat on mobile touch emulation.
6. Collection: hatch duplicates and new species, full pen, auto place enabled/disabled, protect and sell confirmation, followers, inventory limit, book claim and reload. Check visual capacity milestones.
7. Save lifecycle: reload before pickup, while carrying, during hatch presentation, after reward, at unlocked biome, after rebirth. Ensure exact once delivery and migration. Test rollback fixture and variant switching.
8. Performance: test desktop and representative low-end mobile settings; monitor frame times, memory, first biome streaming, reveal hitches, repeated scene transitions; compare to baseline rather than invent hardware performance guarantees. Resize and rotate during safe moments and chase. No input lock on returning from pause/ad.
9. Platform: test ad adapter with mocks and actual sandbox if available; no-fill, cancel, completed rewarded ad, commercial break, paused game, resume. Test game playable with ads disabled. Production default remains unchanged until release approval.

## Telemetry contract

Keep existing events for historical comparison; add names in existing naming convention after audit. Suggested logical events: expedition_start (leaving safe hub with active intent), nest_approach (once per encounter), egg_pickup, guardian_chase_start, guardian_chase_escape (actual chase ended without catch), expedition_complete (delivery committed), expedition_failed, training_start/end, gate_approach_locked, sanctuary_full, session_progress. Attach session ID, expedition ID where relevant, variant, config version, active seconds, biome ID, nest ID, egg rarity/size/look, power, effective speed, guardian type, outcome and duration. Avoid personal identifiers or unnecessary player data. No duplicate events from update loop. Escape event is not necessarily a delivered egg; delivery reward requires successful delivery. Track abandonment separately from explicit failures; do not infer failure from missing terminal event without marking censored.

## Experiment decision sheet

| Metric | Baseline | Candidate | Decision |
|---|---|---|---|
| First input -> first delivery median | collect | collect | lower, without confusion |
| First chase before exit | collect | collect | higher |
| Second-run success rate | collect | collect | forgiving, not guaranteed by invisible cheats |
| Active training share first 2 min | collect | collect | lower |
| Forest unlock before 2 min | collect | collect | higher |
| Jungle unlock before 5 min | collect | collect | monitor |
| 1/3/5 min retention | collect | collect | primary improvement |
| Mean and median active session | collect | collect | primary improvement |
| Failure/quit after heavy pickup | collect | collect | fairness guardrail |
| Frame time and error rate | collect | collect | no material regression |

Compare same platform/device/acquisition mix and build timing; ideally random assignment if portal allows. Predeclare sample size with observed baseline variance, not arbitrary statistical claims. Do not compare different portals as if randomized. Include session counts, missing telemetry, confidence intervals where possible and whether means are censored. A 500-play test is directional unless adequately powered. Avoid repeatedly changing multiple unrelated features in one build. Ship only after owner reviews evidence. If retention falls, inspect funnel and recorded sessions; isolate chase timing, training and reveal flags before adding more content.

## Agent completion report template

Phase/preset; exact changed files; baseline differences; test commands and pass/fail counts; actual gameplay screenshots; simulation assumptions and outputs; performance observations; save migration and rollback; outstanding risks; recommended next test. No fabricated tests or metrics.
