# Car Cleanup — Game Progression & New Features

## 1. Objective

Expand the existing car-cleaning game into an accessible car restoration business simulator. Preserve the satisfying direct manipulation of the vehicle. Add meaningful reasons to complete another car, earn money, improve equipment and unlock more desirable vehicles.

Target: browser-first casual gameplay, with touch and mouse support. Prioritize short time to first reward, fast transitions and minimal menus. The first five minutes should demonstrate the economy and multiple meaningful unlocks. Timing targets are hypotheses to validate, not guaranteed retention improvements.

## 2. Existing gameplay and scope

Build on the existing garage, rotating vehicle, cleaning HUD, coverage map, tool selection, camera and zoom controls. The intended tool set is sponge, pressure washer, drying cloth, polishing pad, paintbrush and stickers/detailing. Inspect the repository to confirm which mechanics are implemented before modifying them. Reuse existing vehicle meshes, materials, cleaning masks, UI assets and input systems. Do not replace working gameplay or introduce a second engine.

## 3. Main game loop

```mermaid
flowchart TD
    A[Choose a vehicle] --> B[Purchase vehicle]
    B --> C[Scrub, rinse and dry]
    C --> D{Ready to sell?}
    D -->|Sell| F[Before and after results]
    D -->|More work| E[Polish, paint, apply decals]
    E --> D
    F --> G[Receive sale proceeds]
    G --> H[Upgrade tools or buy better vehicles]
    H --> A
```

The first vehicle is free. Subsequent vehicles are bought with earned coins. Only one active restoration is required for MVP. The player owns the vehicle until it is sold; restoration progress persists when opening menus or leaving the game.

Mandatory work: scrub, rinse and dry where required by the vehicle's condition and unlocked mechanics. Optional work: polish, paint and decals. The tutorial may simplify or omit stages. A vehicle is sellable after all mandatory requirements are satisfied, without requiring optional customization.

## 4. Vehicle marketplace

After selling a vehicle, open the marketplace directly, with a workshop shortcut available. Show three offers: affordable/easy, balanced, and aspirational. All offers show a dirty vehicle preview, name, purchase cost, potential sale value, estimated net profit range, and approximate work/difficulty. Locked offers show their unlock requirement. Unaffordable offers are disabled, not hidden.

- Generate offers from the unlocked vehicle catalogue using a stable offer ID and persisted seed.
- Always provide at least one affordable, unlocked offer. If the balance is too low even for the cheapest normal vehicle, provide a free starter/salvage job with a positive payout.
- Do not require paid refreshes, waiting timers, auctions or negotiations in MVP.
- Refresh offers after a sale, not whenever the player reopens the screen.
- Purchase confirmation must debit coins exactly once, create the active vehicle, initialize its dirt and customization state and enter the garage. Disable repeated taps during transition.
- No second purchase while a vehicle is active. Returning from the marketplace or workshop resumes the active restoration.

### Initial vehicle economy (illustrative)

| Vehicle tier | Purchase | Max gross sale | Gross profit before materials |
|---|---:|---:|---:|
| Hatchback | 50 | 150 | 100 |
| Sedan | 150 | 400 | 250 |
| SUV | 300 | 900 | 600 |
| Pickup | 600 | 1,500 | 900 |
| Muscle car | 1,200 | 3,000 | 1,800 |
| Sports car | 2,500 | 6,000 | 3,500 |
| Supercar | 5,000 | 12,000 | 7,000 |

These are tuning placeholders. Use available assets, and allow multiple condition variants per mesh. The free tutorial car is a separate offer, not an ordinary 50-coin hatchback purchase. Tier access is gated by completed restorations, not just wallet balance. Balance profits per minute as well as profits per vehicle; larger cars should generally require more work but not feel disproportionately slow.

## 5. Restoration and valuation

Every meaningful stage adds value to the vehicle. Show the current estimated sale value in the HUD, updating smoothly as the player works. This is not spendable money until the vehicle is sold.

Example SUV:

| Stage | Incremental value | Cumulative value |
|---|---:|---:|
| Purchase | — | 300 |
| Scrub | +80 | 380 |
| Rinse | +120 | 500 |
| Dry | +50 | 550 |
| Polish (optional) | +100 | 650 |
| Paint (optional) | +150 | 800 |
| Decals (optional) | +100 | 900 |

Suggested calculation:

```ts
saleValue = baseResaleValue + sum(stageMaxValue * stageProgress);
netProfit = saleValue - actualPurchasePrice - totalMaterialSpend;
```

Clamp each stage progress to [0, 1], derive value from authoritative progress rather than accumulating money on pointer events, and round to integer coins. Base resale value is a configurable vehicle property; in the example it equals the purchase price. A free tutorial car can still have a positive base resale value. Stage weights must sum to the configured maximum valuation minus base resale value. Unavailable or inapplicable stages contribute zero. Only count eligible, completed/applied optional improvements; do not reward repeatedly applying the same paint or decal. Replacing or removing a cosmetic must recalculate its contribution. Prevent repeated washing of already-clean areas from generating value.

### Stage behavior

| Tool | Action | Progress source | Upgrade effect |
|---|---|---|---|
| Sponge | Remove/loosen dirt | Existing dirt or scrub coverage | Radius, strength |
| Washer | Rinse dirt/soap | Existing rinse coverage | Spray width, pressure |
| Cloth | Remove water | Existing wetness/drying coverage | Radius, absorption |
| Polisher | Improve finish | Polish coverage | Radius, speed |
| Paintbrush | Apply new paint | Valid paint coverage/application | Coverage speed, finish unlocks |
| Decals | Add detailing | Valid applied design | Design unlocks |

Use existing masks and surface coverage as the source of truth. Track required coverage per stage, not per input event. Avoid making players hunt for tiny remaining pixels: proposed auto-completion at 98% coverage per relevant section, subject to playtesting. Do not auto-complete inaccessible or untouched large areas. The level's required stages must be explicit. Optional stages remain available after the Sell button appears.

## 6. Customization

Paint and stickers should provide both visual satisfaction and optional economic value. Start with free basic colours and a small decal catalogue. Unlock premium finishes and patterns gradually. Paint should retain the vehicle geometry and existing shading. Decals should follow the existing supported vehicle surfaces, with previews before commitment.

MVP recommendation: free standard materials; premium paint costs 50 coins and premium decals 25 coins in the SUV example. These values are illustrative and can be disabled through config. Previewing or changing selection must not charge coins. Charge only when confirming a paid material; show cost and added resale value first. Reuse the purchased material on the same vehicle without charging again unless the UI explicitly indicates a new purchase. Track cumulative actual spend, including replaced paid options. Do not grant extra value for stacking duplicate designs. Free alternatives must always remain available. Never block selling because the player cannot afford optional materials.

With all SUV improvements: 900 gross proceeds - 300 purchase - 75 materials = 525 net profit. Basic clean-only sale: 550 - 300 = 250 net profit. Optional work must improve profit in typical play but should not be necessary for progression. Measure incremental profit per minute to avoid one dominant strategy.

## 7. Sell and results screen

Once mandatory cleaning is complete, display a prominent green Sell button and an optional continue-customizing action. Keep the camera/photo feature available.

Results screen:
- Before/after preview of the same vehicle, captured with consistent camera framing or reconstructed from initial/final state.
- Purchase price, restoration value added, material spending, gross sale price, net profit.
- Sell for X coins CTA; Continue Customizing returns without changing state.
- On confirmation, credit gross sale proceeds once (purchase and materials were already debited), increment completed restorations, record the result, clear the active vehicle and open the marketplace.
- Never credit net profit instead of gross proceeds, or subtract costs twice.

Use an idempotent sale transaction keyed by vehicle instance ID. Save wallet and sold state together before allowing another purchase. Add a satisfying coin animation and completion sound; skip or shorten animations on repeated play.

## 8. Workshop and tool upgrades

Permanent upgrades apply to all subsequent vehicles and persist across sessions. Start with five levels per cleaning tool (level 1 baseline, four purchases). Show current level, next benefit and cost. All numerical values are relative to level 1, not compounded per purchase.

| Level | Radius multiplier | Strength/speed multiplier |
|---|---:|---:|
| 1 | 1.00 | 1.00 |
| 2 | 1.15 | 1.15 |
| 3 | 1.30 | 1.35 |
| 4 | 1.50 | 1.60 |
| 5 | 1.75 | 2.00 |

| Tool | L1→2 | L2→3 | L3→4 | L4→5 |
|---|---:|---:|---:|---:|
| Sponge | 50 | 150 | 400 | 900 |
| Washer | 60 | 180 | 450 | 1,000 |
| Cloth | 50 | 150 | 350 | 800 |
| Polisher | 80 | 220 | 500 | 1,200 |

Proposed starting tuning, not validated. Radius and strength affect different aspects of gameplay; avoid multiplying both blindly if this makes effective throughput excessive. Keep the early upgrade immediately noticeable, and do not scale dirt resistance at the same pace as upgrades. Clamp max level and disable unavailable or unaffordable purchases. Paint and decal catalogues are separate unlocks, not required to share the five-level tool system.

## 9. Early progression and unlock plan

Use completed restorations as the primary unlock counter. Keep player level separate from the tool level. Initial sequence:

| Restoration | New experience | Unlock timing |
|---|---|---|
| 1 | Free starter car, sponge and washer | Sponge immediately, washer during tutorial |
| 2 | First purchased vehicle | Marketplace after first sale |
| 3 | Faster cleaning | Workshop introduced before third restoration |
| 4 | Drying and optional polish | Before restoration 4 |
| 5 | Paint colour selection | Before restoration 5 |
| 6 | Stickers and racing stripes | Before restoration 6 |
| 7 | Rare/high-value offers | Before restoration 7 |
| 8+ | More vehicle tiers and upgrades | Configurable milestones |

Before drying is introduced, the tutorial and early cars do not require it. Unlocks must never create an impossible required stage on an existing active car. Persist unlock state, and avoid replaying tutorials after reload.

### First five minutes (design targets)

| Elapsed time | Milestone |
|---|---|
| 0–15 s | Player starts scrubbing immediately |
| 15–40 s | Washer introduced |
| 40–60 s | First sale and reward |
| 60–120 s | First purchase and second restoration |
| 120–180 s | First upgrade and noticeable power increase |
| 180–300 s | More vehicle variety and introduction of later tools if pace permits |

The detailed unlock order is authoritative for initial implementation; timing is an analytics target, not a hard timer. Tune vehicle size and dirt coverage to achieve fast early jobs rather than forcing unlocks on time. If the first five minutes do not reach painting or decals, test accelerating the milestone schedule separately.

## 10. HUD and screen requirements

Reuse the existing navy/blue/yellow HUD styling, separated transparent icons and scalable nine-slice panels. Keep the vehicle unobstructed. Use existing UI framework (PixiJS if confirmed in repository) and existing 3D scene. Avoid a full UI rewrite.

### Garage HUD

- Top: player level, cleaning progress, spendable wallet, current vehicle sale value.
- Task panel: active stages, progress, mandatory/optional distinction, completed state.
- Coverage map: dirty/remaining regions, updated from current stage masks.
- Bottom toolbar: sponge, washer, cloth, polisher, paintbrush, decals; selected, idle, locked and disabled states. If six tools do not fit, use adaptive spacing or a secondary customization group rather than tiny targets.
- Contextual hint: current action, displayed only when useful.
- Camera and zoom controls: maintain existing behavior.
- Sell action: prominent when eligible, with current gross sale price; never overlap vehicle input or tool controls.
- Wallet and vehicle value must be visually distinct and labelled; value animations must not imply money has already been paid.

### Marketplace

Three cards with preview, price, potential sale value and purchase CTA. On narrow portrait screens use vertical cards or horizontal paging with clear affordances. Show workshop shortcut and current coins. Keep menus quick; return to garage immediately after purchase.

### Workshop

Tool rows/cards with icon, level indicator, next stat benefit, upgrade price and button. Show MAX at cap. Include back/resume and marketplace navigation as appropriate. Avoid mandatory shop visits after every car.

### Customization

Compact paint swatches and decal selection UI; preview, cost, resale impact and apply action. Keep the vehicle visible and interactive where possible. Cancel restores previous confirmed state.

### Responsive/input rules

Support portrait and landscape; respect safe areas and existing resolution scaling. Use at least approximately 44 CSS px touch targets where feasible. UI pointer events must not propagate to cleaning or rotation. Handle pointer cancellation, multitouch/zoom and modal blocking using existing input conventions. Nine-slice insets must come from actual texture metadata; do not guess them. Labels and icons are separate from backgrounds.

## 11. Suggested technical architecture

Inspect current architecture and adapt names/interfaces to it. These are conceptual responsibilities, not a mandate to introduce duplicate controllers.

| Component | Responsibility |
|---|---|
| ProgressionService | Completed jobs, milestone unlocks, player level |
| EconomyService | Wallet, validated transactions, purchase/upgrade/sale |
| VehicleCatalog | Vehicle assets, tiers, condition presets, values |
| MarketplaceService | Generate and persist offers, affordability fallback |
| RestorationSession | Active vehicle, stage coverage, material purchases |
| ValuationService | Pure calculation of current sale value and profit |
| ToolUpgradeService | Tool levels, costs, effective stats |
| CustomizationService | Preview/apply paint and decals, validation |
| SaveService | Versioned persistent state and migration |
| HUD/Screen controllers | Bind state to UI; no economic mutation in rendering |
| Analytics adapter | Emit existing platform-compatible gameplay events |

Suggested state flow:

```
BOOT -> RESTORE_SAVED_SESSION or TUTORIAL or MARKETPLACE
MARKETPLACE -> PURCHASE -> GARAGE
GARAGE <-> WORKSHOP / CUSTOMIZATION
GARAGE -> RESULTS -> SELL_CONFIRM -> MARKETPLACE
RESULTS -> GARAGE (continue customization)
```

Store configuration separately from mutable state. Use the project's existing event/signals conventions. Avoid updating layout or calculating expensive coverage on every pointer event; throttle visual updates where appropriate, while preserving authoritative gameplay progress. Persist at purchases, upgrades, unlocks, confirmed cosmetic changes and sales, plus debounced restoration checkpoints. Use existing repository imports, asset aliases and scene lifecycle patterns.

### Example TypeScript contracts

```ts
type StageId = 'scrub' | 'rinse' | 'dry' | 'polish' | 'paint' | 'decals';
type CleaningToolId = 'sponge' | 'washer' | 'cloth' | 'polisher';

interface VehicleDefinition {
  id: string;
  assetId: string;
  unlockAfterSales: number;
  purchasePrice: number;
  baseResaleValue: number;
  stageMaxValue: Partial<Record<StageId, number>>;
  conditionPresetIds: string[];
}

interface MarketOffer {
  id: string;
  vehicleId: string;
  conditionPresetId: string;
  seed: number;
  price: number;
}

interface ActiveRestoration {
  instanceId: string;
  vehicleId: string;
  conditionPresetId: string;
  seed: number;
  purchasePrice: number;
  baseResaleValue: number;
  stageMaxValue: Partial<Record<StageId, number>>;
  requiredStages: StageId[];
  progress: Record<StageId, number>;
  materialSpend: number;
  purchasedMaterialIds: string[];
  paintId: string | null;
  decals: { id: string; surfaceId: string; transform: number[] }[];
  coverageSaveKey: string;
}

interface ProgressionSave {
  version: number;
  coins: number;
  completedRestorations: number;
  toolLevels: Record<CleaningToolId, number>;
  unlockedIds: string[];
  tutorialFlags: string[];
  marketOffers: MarketOffer[];
  activeRestoration: ActiveRestoration | null;
  lastSaleId: string | null;
}
```

Persist actual coverage masks or a compact equivalent alongside the session, not merely scalar percentages. The save key must reference valid persisted coverage data. Snapshot valuation terms when purchasing so changes to balance config do not unexpectedly change an active job. Use the existing persistence mechanism where possible; handle corrupt/old saves and storage failures without silently losing a valid wallet. No backend is required for the MVP unless the project already requires one.

## 12. Analytics and balancing

Reuse the game's existing analytics abstraction. Do not add duplicate platform integrations. Emit events on meaningful transitions, not per frame or per cleaned pixel.

| Event | Key properties |
|---|---|
| tutorial_started / tutorial_completed | session, elapsed time |
| stage_started / stage_completed | vehicle, stage, duration, tool level |
| market_viewed | offer tiers, wallet |
| vehicle_purchased | offer, vehicle, cost, wallet before/after |
| sell_unlocked | vehicle, elapsed time, current value |
| vehicle_sold | gross value, purchase cost, materials, net profit, duration, optional stages |
| upgrade_purchased | tool, old/new level, cost, wallet |
| customization_applied | type, item, cost, value added |
| unlock_granted | unlock ID, completed jobs |
| recovery_offer_used | wallet, completed jobs |

Measure time to first interaction, first sale, first purchase and first upgrade; share of players reaching each milestone; jobs per session; optional stage adoption; profit per minute per vehicle; market exit rate; idle time in menus; repeat sessions where available; average active playtime and retention at 30/60/120/300 seconds. Compare with the current build using equivalent traffic and measurement definitions. Avoid introducing several major tuning changes simultaneously when trying to attribute playtime changes.

## 13. Implementation checklist

Agent instructions: inspect the existing repository and produce a concrete file-level implementation checklist before editing. Identify reusable systems and missing mechanics. Mark which tasks require automated or browser tests. Obtain approval if the existing agent workflow requires it. Do not invent import paths or assume a feature exists without inspecting it.

### Phase 1 — Core economy and restoration
- [ ] Audit current game state, assets, UI, input and save systems.
- [ ] Add configurable vehicle catalogue and wallet transaction logic.
- [ ] Add free starter vehicle and three-offer marketplace with affordability fallback.
- [ ] Connect existing cleaning coverage to stage valuation.
- [ ] Implement sell eligibility, current value HUD and results screen.
- [ ] Persist active vehicle and wallet; prevent duplicate purchase/sale.
- [ ] Test full buy → clean → sell → next purchase loop.

### Phase 2 — Permanent progression
- [ ] Add milestone unlock configuration and tutorial sequence.
- [ ] Add four upgradeable cleaning tools, five levels each.
- [ ] Connect tool stats to actual gameplay and workshop UI.
- [ ] Add vehicle tier progression and condition variants using existing meshes.
- [ ] Test affordability, max levels, unlock persistence and measurable upgrade effects.

### Phase 3 — Customization
- [ ] Integrate paint and decal tools, or implement missing functionality using existing material architecture.
- [ ] Add optional polishing, painting and decal sale bonuses.
- [ ] Add free/premium catalogues, preview, confirmation and expense tracking.
- [ ] Add consistent before/after visual result.
- [ ] Test clean-only sales, full restoration and repeat/replaced cosmetic valuation.

### Phase 4 — Polish, analytics and playtesting
- [ ] Complete responsive HUD and menus, animations and sounds.
- [ ] Add progression analytics and tune early jobs.
- [ ] Run repository typecheck, lint, unit tests and production build using existing commands.
- [ ] Run browser gameplay tests (Playwright if available), both touch/portrait and mouse/landscape.
- [ ] Report actual test outcomes, screenshots, unresolved issues and tuning changes. Do not claim unexecuted tests passed.

## 14. Acceptance criteria / test matrix

| Scenario | Expected result |
|---|---|
| Fresh save | Free car starts immediately; no unnecessary market tutorial before gameplay |
| Finish starter | Sale succeeds, wallet increases, at least one next offer affordable |
| Buy SUV for 300 | Wallet debited exactly 300 once; active vehicle starts dirty |
| Repeat scrub on clean area | No extra progress/value |
| Complete mandatory stages | Sell enabled; optional stages remain available |
| SUV clean-only sale | Gross 550, net 250 in example configuration |
| SUV all options | Gross 900, materials 75, net 525 in example configuration |
| Cancel results | Active restoration and wallet unchanged |
| Double tap sell/reload | No duplicate payment or completed job count |
| Upgrade purchase | One debit; correct stats applied; cap enforced |
| Zero wallet | Free recovery offer exists if no active vehicle; active car remains finishable |
| Reload mid-job | Same vehicle, masks, cosmetic state, offers and wallet restored |
| Locked tools | No access before unlock; no impossible mandatory stage |
| Paid cosmetic preview/cancel | No debit; confirmed state preserved |
| Replace decal/paint | Correct recalculated value; no duplicate value farming |
| UI interaction | No accidental cleaning/rotation when tapping controls |
| Mobile and desktop | Controls readable, no overlapping panels, gameplay remains responsive |

## 15. Deferred features

Do not implement complex auctions, bidding AI, real-time market prices, consumable water/soap, multiple simultaneous cars, bankruptcy, employee automation or physical garage expansion in the first release. Later additions may include a collectible showroom, keeping favourite cars, rare vehicle events, customer-specific restoration requests and temporary super-powered tools. These should be evaluated after the core loop demonstrates improved engagement.

## 16. Design decisions and open tuning

The specification chooses a single active car, deterministic sale pricing, optional premium material costs, three market offers, five tool levels and sale-count-based unlocks. These are proposed defaults based on the design discussion, not observed characteristics of the existing repository. Validate all asset availability, stage requirements, persistence and UI integration before implementation. Prices, unlock thresholds, auto-completion threshold, tier catalogue and timing targets must be adjustable. No game code or existing repository files have been changed by this document.
