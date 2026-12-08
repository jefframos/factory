# UFO Sanctuary

**Scene ID:** `ufo`

![Scene concept](../images/ufo.png)

## World
Small planets or habitats with creatures visible from above, docking station near hub.

## Acquisition sequence
Steer UFO and hold friendly transport beam near target, then return or auto-dock.

## Reward and progression mapping
Power gates habitat range; equipment affects beam speed and quality. Explicitly match visible creature with discovery result.

## Equipment and training
Beam tiers; training station remains available in hub.

## Reuse and unique assets
Reuse UFO movement, beam VFX, creature approach and docking.

## First session
Use shared tutorial: first action by 10s, creature by 20s, place by 35s, upgrade by 60s, next biome around 2min. Adjust action duration and milestone grants in configuration; never force ads. Target a short repeatable cycle, with skip for repeat reveal.

## Acceptance criteria
No creature clipping or loss during docking; timer bounded; mobile steering and beam controls tested. Complete shared end-to-end flow, save/reload, income and upgrade tests. Compare against launch baseline using same economy and analytics.
