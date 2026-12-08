# Dig for Animals

**Scene ID:** `mining`

![Scene concept](../images/mining.png)

## World
Existing voxel mine with depth bands and egg pockets; hub at entrance.

## Acquisition sequence
Hold drill near block or use existing mining controls; break blocks to expose an egg; return/reveal automatically or at hatch point.

## Reward and progression mapping
Power gates hardness/depth; equipment affects break speed and quality. Guaranteed egg within bounded block count; no unreachable egg.

## Equipment and training
Drill tiers and training station; reuse voxel destruction, pooling and material effects.

## Reuse and unique assets
Voxel chunking, block collision, egg reveal, route back; reuse existing Dig & Discover technology.

## First session
Use shared tutorial: first action by 10s, creature by 20s, place by 35s, upgrade by 60s, next biome around 2min. Adjust action duration and milestone grants in configuration; never force ads. Target a short repeatable cycle, with skip for repeat reveal.

## Acceptance criteria
No permanent trapping, no lost egg on exit, bounded excavation time, low-end performance test; reset mine safely without erasing collection. Complete shared end-to-end flow, save/reload, income and upgrade tests. Compare against launch baseline using same economy and analytics.
