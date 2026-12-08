# Playable scene catalogue

All scenes share the same domain systems, species catalogue, HUD components, upgrade semantics, analytics and persistence contracts. The unique content is world layout, acquisition interaction, camera/animation, equipment visuals and optional per-variant tuning. Each is a standalone playable experiment, not a minigame required inside another scene.

![Variant overview](../images/variants.png)

| ID | Scene | Main input | Priority |
|---|---|---|---|
| launch | [Launch & Collect](launch.md) | tap timing | P0 |
| fishing | [Fish for Creatures](fishing.md) | cast and reel | P1 |
| mining | [Dig for Animals](mining.md) | hold/drill | P1 |
| safari | [Safari Discovery](safari.md) | aim/photo | P2 |
| flight | [Fly for Animals](flight.md) | launch/glide | P2 |
| ufo | [UFO Sanctuary](ufo.md) | steer/attract | P2 |
| rescue | [Rescue & Wash](rescue.md) | drag cleaning | P2 |

Dev launcher: thumbnails, title, readiness, start fresh/continue, seed selection and optional config override, accessible only in development. Scene registration must not force loading every scene. Production build includes one variant and its required shared assets. Each scene implements identical tutorial milestone events, including first acquisition and training. To compare fairly, target similar average acquisition cycle lengths and income schedules; measure actual differences.
