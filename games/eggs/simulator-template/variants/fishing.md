# Fish for Creatures

**Scene ID:** `fishing`

![Scene concept](../images/fishing.png)

## World
Lake with visible shallow, deep, reef, frozen and mythical water bands; dock at hub.

## Acquisition sequence
Tap cast meter, line travels to unlocked water band; short bite cue then tap/hold reel. Allow forgiving early input.

## Reward and progression mapping
Cast reach uses power; reel performance gives quality bonus. Starter catch guaranteed; no long idle wait.

## Equipment and training
Rod tiers; train at dock using existing exercise animations.

## Reuse and unique assets
Line visual, bobber, splash, creature emergence; no expensive water simulation needed.

## First session
Use shared tutorial: first action by 10s, creature by 20s, place by 35s, upgrade by 60s, next biome around 2min. Adjust action duration and milestone grants in configuration; never force ads. Target a short repeatable cycle, with skip for repeat reveal.

## Acceptance criteria
Line clears on cancel; missed cue recoverable; no endless waiting; touch input does not move character while reeling. Complete shared end-to-end flow, save/reload, income and upgrade tests. Compare against launch baseline using same economy and analytics.
