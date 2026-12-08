# Phase 5 — release and optional late content

- [ ] Evaluate Volcano, Prehistoric and Cosmic only after earlier retention and performance data. Proposed gates 4,000 / 7,500 / 15,000; unique hazards and species required; no gate to empty terrain. Keep original 21 species plus new content.
- [ ] Verify platform-specific requirements for Poki, CrazyGames and YouTube before release; use existing adapters, not a new SDK. Commercial breaks only natural boundaries; existing Jungle unlock ad may move too early after tuning, so test disabling or delaying until later milestone and ensure never interrupt chase/tutorial/reveal. Rewarded ads optional, fixed outcomes, no paid random outcomes. Verify failure/timeout/no-fill resumes gameplay without granting reward unless completion confirmed. Do not expand ad placements without approval.
- [ ] Test save migration, offline income 25% capped at 2h, pause/resume, orientation, touch/desktop, keyboard controls, audio, performance, loading and asset budgets. Clear experimental overrides in production.
- [ ] Label NPC visitors honestly and verify they never take eggs or collide. Do not add multiplayer for initial release.
- [ ] Run browser tests in clean build and actual platform sandbox when available. Verify Launch still builds and plays. Set default Egg Run only after explicit approval in simulator/variants/registry.ts; keep direct variant links for tests.
- [ ] Prepare covers illustrating giant guardian pursuit and egg carrying; original identity, no copied Roblox assets or branding. Use existing export pipeline.
- [ ] Record version, flags, analytics schema, build hashes, known limitations, rollback steps and platform approval. Compare retention and average playtime with baseline; do not ship merely because a target is met in simulation.

**Acceptance:** owner approves release, no critical regressions, all required tests actually executed or blockers disclosed, platform rules verified, no production save overwrite. Retain baseline build and safe migration/rollback strategy.
