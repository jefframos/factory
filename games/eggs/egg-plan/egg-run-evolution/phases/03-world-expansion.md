# Phase 3 — Desert and Frozen Lands

**Prerequisite:** proven first-session loop and stable guardian/route architecture. Add one biome at a time, not all eight.

- [ ] Extend biome registry with Desert at 1,200 Power and Frozen Lands at 2,500. Preserve existing IDs/gates. Add seven distinct species each after asset audit; use existing animations/material variants where available. Proposed baseline income multiplier ~5x prior biome is NOT automatic: simulate inflation first, test 3x vs 5x and adjust to match upgrade pacing.
- [ ] Desert: wide safe return path, optional sand shortcut (e.g. 0.8 movement factor, clearly marked), Scorpion ambush with 1s warning circle, 0.4s emerge, 1.2s recover, 6s cooldown. No unavoidable pop-up under stationary player without warning.
- [ ] Frozen: normal traction safe path, slippery alternate shortcut, Polar Bear telegraphed slam (0.9s warning, visible expanding wave, 1.5s recover, 6s cooldown). Ensure non-jump route for colossal eggs. Use existing physics and no global friction edits.
- [ ] Add biome-specific nests and book entries, spawn/refill, guardian bounds, previews, unlock effects, next goal and asset warm-up. No mythical weights unless valid mythical species exists.
- [ ] Implement optional speed curve anchors from config, separately test old curve and new curve. Validate shoes cap, collisions, camera, FPS and scene transitions. Keep training tiers and costs until simulator supports expansion; then adjust using actual progression distributions.
- [ ] Add outbound-only portal or launch pad unlocked after first successful delivery in that biome. Select unlocked destinations in hub. No travel while carrying or delivering; validate destination clear, no collision, no reward. Return remains physical. Consider additional return shortcut only if it preserves a skill challenge.
- [ ] Measure empty outbound vs loaded return time. If return exceeds roughly 30–45s too often, shorten lane geometry or add safe skill route rather than increasing speed endlessly.
- [ ] Stage asset bundles, test streaming and first visit hitching. No models created synchronously during chase. Verify lower-end device memory and frame budgets.

**Acceptance:** new zones offer original challenges, targets Desert 7–10 min and Frozen 12–18 min are plausible in sim/playtest, existing zones remain playable, all sizes have viable paths, saves retain collection and unlocks, no forced ad or unreachable goal. Roll back new biome exposure independently; preserve owned new species in saves rather than deleting them.
