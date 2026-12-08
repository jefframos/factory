# Architecture and integration contracts

## Repository discovery first
Locate existing GameScene/ThreeScene, ScreenManager, scene registration, asset loader, character controller, animation state machine, interaction triggers, fixed update loop, Pixi HUD, input services, persistence, portal adapters and test harness. Produce a reuse map with actual paths and exports. Follow engine conventions; the following names are proposed, not mandated. Do not import from guessed paths. Do not change unrelated games. Use a separate branch.

## Layers
`config -> domain -> application controllers -> scene/UI adapters -> platform adapters`. Domain is plain TypeScript with no scene dependency. Dependency injection for RNG, clock, storage, input, analytics and platform SDK. Scene owns visual objects and subscriptions; shared session owns authoritative state. No global singleton mutable state across scenes. Dispose resources, listeners, animation callbacks, timers and input on scene exit. Respect existing fixedUpdate/update semantics; use seconds consistently.

![Architecture](../images/architecture.png)

Suggested folders: `simulator/domain/{collection,economy,progression,rewards,training,save}`, `simulator/application/{session,acquisition,tutorial,transactions}`, `simulator/world/{hub,plot,stations,biomes}`, `simulator/ui`, `simulator/variants`, `simulator/platform`, `simulator/config`, `simulator/tests`. Each variant registers ID, scene factory, asset manifest, localized action labels, progression mapping, biome layout, config overrides and feature flags. Build selects variant by existing game registry/build config; development launcher supports all registered variants. Lazy load scene assets; common assets cached through existing loader. Separate scene roots for world, effects and UI.

## Domain types (adapt names to repo)
```ts
type Rarity = 'common'|'uncommon'|'rare'|'epic'|'legendary'|'mythical';
interface Species { id:string; name:string; biomeId:string; rarity:Rarity; modelId:string; baseIncome:number; baseSellValue:number; weight:number; }
interface Creature { id:string; speciesId:string; appearanceId:string; sizeId:string; acquiredAt:number; protected:boolean; }
interface AcquisitionContext { attemptId:string; power:number; equipmentLevel:number; unlockedBiomeIds:readonly string[]; seed:number; }
interface AcquisitionResult { attemptId:string; biomeId:string; performance:number; distance?:number; outcome:'success'|'cancelled'|'failed'; }
interface AcquisitionMechanic {
  initialize():Promise<void>;
  start(context:AcquisitionContext, signal:AbortSignal):Promise<AcquisitionResult>;
  update(dtSeconds:number):void;
  cancel():void;
  destroy():void;
}
interface VariantDefinition { id:string; title:string; actionLabel:string; configId:string; sceneId:string; assetManifestId:string; }
interface SaveData { version:number; variantId:string; coinsMilli:number; power:number; trainingXP:number; equipmentLevel:number; trainingLevel:number; sanctuaryCapacity:number; inventory:Creature[]; placedAnimalIds:string[]; discoveredSpeciesIds:string[]; unlockedBiomeIds:string[]; completedMilestoneIds:string[]; tutorialStep:string; lastSavedAt:number; lastOfflineClaimAt:number; }
```
Acquisition returns performance/biome only; central resolver chooses animal. Validate attempt ID, biome against allowed context, finite performance clamped 0..1. Seeded random streams per attempt; no frame-rate-dependent RNG. Reserve inventory capacity before launching; settle once per attempt. Cancelled/failed attempt produces no creature, but avoid mandatory failed attempts for casual MVP. Guarantee first attempt success via tutorial policy; no silent rigging of displayed odds.

## State flow
Explore -> StationReady -> Acquiring -> Resolving -> Reveal -> Placement/Inventory -> Explore. On pause, preserve state; on cancel, abort and restore character/camera/UI; on scene exit invalidate outstanding async results. Lock duplicate input during settlement. For training, Explore -> Training -> Explore; animation completion emits rep events, not render ticks. All purchases, placement and selling go through session commands with validation and events. UI subscribes to read-only view models. Save after meaningful transactions and at safe periodic checkpoints; atomic write or transactional adapter with recovery copy. Version migration tests; unknown version rejected safely; corrupt save never silently overwrites backup. Variant save key `studio.simulator.<variantId>.v1` (adapt to portal storage requirements). Shared save experiments require explicit migration and compatible configuration.

## Config and content
Use typed schema validation at startup; unique IDs, positive finite values, valid model references, monotone costs and thresholds, normalized weights, at least one eligible species per enabled biome, inventory >= plot capacity. Balance JSON is an illustrative seed, not a full shipping catalogue. Generate validated full species table with actual asset IDs. Use material overrides and size scale config, not duplicated meshes. Avoid loading assets for disabled variants. Keep tuning separate per scene with base config plus explicit override. No code fork for variant economies.

## Platform and analytics
Adapter exposes capability flags, `load/save`, `gameplayStart/Stop`, `requestRewarded`, `requestInterstitial`, `reportEvent`; use actual SDK signatures from existing adapters. No SDK call in domain. Dev adapter has controllable success/failure/cancel results. Pause input/audio during ads and ensure lifecycle is idempotent. No credentials in client. Analytics payload: variantId, buildId, sessionId, elapsedMs, biomeId, equipmentLevel, power, attemptId where relevant; no personal identifiers beyond allowed ephemeral session keys. Use platform-approved telemetry only. Events: first_input, acquisition_started/completed/cancelled, first_animal_discovered, animal_discovered, first_animal_placed, animal_placed, first_upgrade_purchased, upgrade_purchased, training_started/completed, biome_unlocked, sanctuary_expanded, collection_milestone, rewarded_ad_completed, session_ended. First events once per save or session as documented; distinguish returning players. Session end best effort, not guaranteed.
