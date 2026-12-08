# Phase 2 — risk, routes and guardian variety

**Prerequisite:** phase1 approved after playtest. Split into 2A risk/labels, 2B layouts, 2C abilities; measure each independently where feasible.

## 2A egg choices
- [ ] Add visible pre-pickup label: rarity, finish, size, expected income/range, carrying factor. Use current rolled data, not new random draw. Display text and colour. Show from outside pickup radius so automatic pickup remains a choice.
- [ ] Keep three nest odds and welcome bonus initially. Add optional fourth mastery nest after five deliveries only once phase4 milestones are ready.
- [ ] Differentiate tiny .98, normal .92, giant .78, colossal .65 carry factors. Giant reduced jump height; colossal no jump. Apply only once layout tests prove walkable return routes. Restore modifiers on every terminal path.
- [ ] Keep current income multipliers. Track net income per minute by nest, size and skill; adjust risk rather than secretly changing odds.

## 2B layouts
- [ ] Meadow remains tutorial-friendly: retain existing steps and three nest positions, add visual escape route markers if needed. Verify heavy egg can walk/drop down without jumping.
- [ ] Forest: add central obstruction and two routes; one longer walkable route, one optional jump-log shortcut. Place nests so pickup and guardian patrol are legible. Keep 30x18 footprint.
- [ ] Jungle: bridges or ruins, raised treasure nest, walkable return ramp or drop. Avoid mandatory jumping when carrying colossal. Use existing collision geometry and avoid occluded camera.
- [ ] Validate path reachability for every nest with every size, minimum eligible power, no shoes. If a heavy egg is intended to be challenging, prove an actual feasible dodge route. Guardian should not stand permanently on exit.

## 2C guardian abilities
- [ ] Expand existing state machine with optional ability strategy; Cow unchanged except configurable duration (test 8/10/12s vs baseline 5.5s).
- [ ] Deer charge: proposed windup 0.7s, fixed direction at commit, 0.65s charge, recovery 1.2s, cooldown 5s; collision must be avoidable by sidestep. Initial charge speed 1.6x baseline. No tracking after commit.
- [ ] Tiger pounce: 0.85s visible target circle, commit landing point before leap, 0.45s travel, 1.4s recovery, cooldown 6s. Clamp landing to biome, avoid unreachable surfaces. Use existing animation if available; fallback telegraphed dash if not.
- [ ] Pickup guaranteed alert for own guardian, unless tutorial exception. Keep reaction 0.6s, catch radius 1.1m and recovery 3s initially. Stop at biome boundary. Do not stack attacks from several guardians on same player.
- [ ] Tune difficulty using real success rates, not raw speed comparison alone. Old biomes should become easier as character grows. Avoid hidden scaling to player speed.

**Acceptance:** all nests reachable and escapable; guardian cues readable on touch; no stuck AI or camera; heavier eggs offer meaningful risk; no collection or movement bugs; compare attempts/success, run duration, abandonment, 5-minute retention and perceived fairness. Rollback flags per subsection.
