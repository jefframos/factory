# Egg Run — evolution plan

**Purpose:** evolve the existing playable Egg Run variant into a compelling browser collection/extraction simulator without rebuilding the shared Eggs framework. This is an implementation specification, not a replacement engine or a claim that any change has already been coded.

## Start here

1. Read [the original as-built specification](baseline/EGG-RUN.md) in full. It is the source of truth for the documented baseline, but verify against the current repository before editing.
2. Read [design and progression](DESIGN.md), [integration contracts](TECHNICAL.md) and [experiment plan](tests/VALIDATION.md).
3. Inspect the existing implementation, prepare an actual file-level checklist and get the owner to approve it. Do not implement every phase at once.
4. Implement the audit/baseline phase, then the early-session experiment. Preserve Launch and all other variants.
5. Use the phase documents in order. Each phase is a separate testable change set with a rollback switch.

## Product target

The player sees a desirable egg, chooses a risk, steals it, escapes a giant guardian, hatches an animal, earns income and becomes more capable. Every new environment introduces a readable challenge, rather than simply a higher price. The collection is visible proof of achievement. The first chase should be experienced within approximately 30–40 seconds by an engaged novice; aim to increase actual first-five-minute retention rather than forcing a timed script. Target 6+ minutes average playtime as a product aspiration, not a guaranteed outcome.

## Non-negotiables

- Reuse the existing character controller, hold rig, animation package, scene lifecycle, UI, save and platform adapters. No new engine, physics library or parallel simulator framework.
- Existing variant is `?type=eggrun`; current default is `launch`. Never change the production default without explicit release approval.
- Keep current Egg Run save `eggs.eggrun.v1` readable. Preserve player-owned animals, pen, cosmetics, shoes and book. Inspect how shared state actually works; do not infer it from the save key.
- Preserve current IDs, public event contracts and existing assets. New IDs are additive. No automatic sale of animals.
- All ad integrations must remain optional for normal progression, predictable in reward, and platform compliant. No ads during a chase or reveal; no paid/ad-funded random rolls. Do not introduce purchases for a child-directed audience.
- Keep experimental data separate from production telemetry and saves. Use deterministic seeds and isolated test profiles. No hidden adaptive difficulty or simulated human players presented as actual online users.
- Every required test must be actually run; report blocked tests as blocked, not passed. Successful compilation is insufficient.

## Delivery map

| Phase | Goal | Release decision |
|---|---|---|
| 0 | Audit repository, baseline metrics, build test harness | Required before changes |
| 1 | First chase, active progression, tutorial and economy pacing | First playtest candidate |
| 2 | Risk/reward, carrying, guardian behaviours and existing layouts | Second test candidate |
| 3 | Desert/Frozen content, speed curve and travel | Only after phase 2 validated |
| 4 | Sanctuary, book, mastery and rebirth | Validate long-session economy |
| 5 | Late content and publishing | Optional after evidence |

## Package map

- [DESIGN.md](DESIGN.md): intended player experience, tuning rationale, progression map and game rules.
- [TECHNICAL.md](TECHNICAL.md): integration contracts, lifecycle, saves and configuration.
- [phases/00-audit.md](phases/00-audit.md), [01-first-session.md](phases/01-first-session.md), [02-risk-and-guardians.md](phases/02-risk-and-guardians.md), [03-world-expansion.md](phases/03-world-expansion.md), [04-collection-and-rebirth.md](phases/04-collection-and-rebirth.md), [05-release.md](phases/05-release.md): implementation checklists and gates.
- [config/proposed-presets.json](config/proposed-presets.json): proposed overrides, not drop-in source code.
- [tests/VALIDATION.md](tests/VALIDATION.md): simulation, Playwright and analytics requirements.
- [visuals/README.md](visuals/README.md): original diagrams, not gameplay screenshots.

## Agent handoff prompt

Read every file in this folder and inspect the diagrams. Audit the existing repository first, identify exact paths and reusable APIs, and return a task/subtask checklist with test toggles for approval. Show current vs proposed behavior, affected variants, save impact and rollback. Start with phase 0, then phase 1 only. Do not change unrelated features. After each approved phase, run type checks, unit tests, economy simulation and real browser gameplay tests. Provide screenshots and results, commit/change summary, unresolved issues, and the next recommended experiment. Do not claim a target has been met without data.
