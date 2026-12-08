# Fly for Animals

**Scene ID:** `flight`

![Scene concept](../images/flight.png)

## World
Launch ramp and increasingly distant islands, each with distinct habitat.

## Acquisition sequence
Tap launch meter, optionally steer briefly during flight, land and reveal.

## Reward and progression mapping
Power sets maximum distance, glider equipment quality/speed; steering bonus bounded. No inaccessible landing.

## Equipment and training
Glider/rocket tiers; training at launch station.

## Reuse and unique assets
Arc flight, island markers, camera tracking, landing VFX.

## First session
Use shared tutorial: first action by 10s, creature by 20s, place by 35s, upgrade by 60s, next biome around 2min. Adjust action duration and milestone grants in configuration; never force ads. Target a short repeatable cycle, with skip for repeat reveal.

## Acceptance criteria
Landing always resolves or returns safely; skip flight; low frame rate does not alter result. Complete shared end-to-end flow, save/reload, income and upgrade tests. Compare against launch baseline using same economy and analytics.
