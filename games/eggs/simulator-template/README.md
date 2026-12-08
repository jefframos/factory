# Foxx Jett | Modular Collection Simulator Template

**Implementation brief for coding agents** | Browser-first, single-player, TypeScript | v1.0

## Mission
Build one reusable 3D collection simulator and multiple independently playable scenes. React rapidly to the Roblox action-to-collect trend without copying its assets, branding, maps or proprietary content. Reuse the existing character controller, animations, engine, asset library and Pixi HUD. Target Poki, CrazyGames and YouTube Playables; support desktop and touch. Do not assume Roblox retention transfers to web.

## Read order
1. [Game design](design/GAME_DESIGN.md): world, loop, onboarding, progression, economy, UI and monetization.
2. [Reference research](design/REFERENCE_RESEARCH.md): original Roblox patterns, uncertainty and validation.
3. [Architecture](technical/ARCHITECTURE.md): contracts, scenes, saves, integration and content pipeline.
4. [Implementation and testing](technical/IMPLEMENTATION.md): staged tasks and acceptance criteria.
5. [Variants](variants/README.md): throwing, fishing, mining, safari, flight, UFO and rescue scenes.
6. [Balancing configuration](config/balance.json): proposed initial values; not production-balanced.
7. [Visual reference index](images/README.md): original schematic PNGs, not screenshots of Roblox.

## Non-negotiable requirements
- Do not create a new engine or replace working character/animation/input/asset systems. Inspect repository and existing games first. Use actual exports and aliases; do not invent imports.
- Shared domain logic must not depend on rendering, physics, SDK or a particular acquisition mechanic.
- Each gameplay variant is a separate registered scene, selectable from an internal development launcher. Ship only the selected variant in a portal build. No requirement for a public multi-game menu.
- Default to independent saves per variant and common species definitions. Shared saves are an explicit experiment, off by default.
- Every acquisition scene must support a complete cycle: start, act, resolve, reveal, place, earn, upgrade, repeat, save, reload.
- No multiplayer, trading, paid random rewards, forced ads, premium currency or rebirth in MVP.
- All mechanics and rewards must be accessible without ads. Follow current portal policy and SDK documentation before publishing.
- Keep existing working games untouched. Create a new template package or game folder following repository conventions.
- Provide an approved implementation checklist before coding. For each task specify files, dependencies, validation, and whether automated or visual tests are required. Never claim a test passed without running it.

## First release decision
Start with Launch & Collect (throwing), then prototype fishing and mining using identical economy and animals. Compare acquisition completion, time to first reward, repeat actions and session retention. Other variants are optional. Development estimates are hypotheses: 7–10 working days for the first template if the existing tech is ready; 2–4 days per subsequent simple variant excluding new art. Verify against repo before committing.

## Success criteria
First meaningful input within 10 s; first animal within 20 s; first placed animal within 35 s; first upgrade within 60 s; next biome by ~2 min. Aim for 5–6+ minute web average playtime, not a guarantee. No tutorial locks, loss of saves, or acquisition dead ends. Test touch and keyboard/mouse on every variant. Measure actual results with the same event schema.
