// MowScene.ts
//
// Mow Town's scene: the town (Town, from levels/town.json: park, plaza, road, the fenced Residential Street, the
// ATMs) with the grass over its districts (GrassField), the player with their tool (MowPlayer), automatic mowing while
// moving (MowingSystem), the HUD (MowHud) and the floor arrows (ArrowGuide).
//
// The loop: mow -> the container fills -> stand on any ATM's pad (the clippings are tossed into it, cash counts up,
// and the shop opens: tools and upgrades) -> mow faster. A wardrobe's pad opens Dig's wardrobe (colours, faces, hats):
// the first one appears with the second sale, the arrows lead to it, and its first hat is a must (updateStations). A district reaching its restoration goal clears its last
// stragglers, brightens, blooms with flowers, pays its bonus and opens the next one (its fence sinks, its ATMs pop
// in, and with `onUnlock.pan` the camera glides over to show it).
//
// Treasures hide in the grass (GrassField.placeTreasures): a beam rises from one within reach (TreasureBeacons), cutting
// its cell pops it out into the player and it lands in the Trophies panel (claimed there); an area restored with some
// still hidden hands them over.
//
// Cut grass doesn't grow back — except when the player is stuck (updateRelief()): nothing left in the open district
// their mower can cut, and the next mower still out of reach with the bag sold. Then just enough grass they can cut
// grows back to earn the difference.
//
// The guide (no text, just the arrows): a full bag -> the nearest ATM; the first mower or the first upgrade
// affordable -> the nearest ATM (and the hand on the shop's BUY button); a newly opened district -> its grass.
//
// Modes (GameMode, ?mode=calm|rush): both get the path stripes (GrassField), a pop at each quarter of a section
// (updateDistrictBar) and the restored banner (MowHud.celebrate); rush adds the combo meter (Combo): mowing on
// without a break raises a multiplier, and the extra money it piled up is paid when the run ends.
//
// Camera: dig's follow camera — a fixed yaw / pitch orbit around a smoothed follow point.

import * as THREE from 'three';
import * as PIXI from 'pixi.js';
import { Game } from 'core/Game';
import { RadialTransition } from '../ui/RadialTransition';
import { ThreeScene } from 'core/scene/ThreeScene';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import gsap from 'gsap';
import World from '../ecs/World';
import RigidBody from '../physics/RigidBody';
import { Layers } from '../physics/PhysicsConstants';
import { BendService } from '../services/BendService';
import MowPlayer, { playerScale } from '../player/MowPlayer';
import { Backpack } from '../player/Backpack';
import { UpgradePads } from '../world/UpgradePads';
import { ChickenDen } from '../world/ChickenDen';
import { CowDen } from '../world/CowDen';
import { CropFarm } from '../world/CropFarm';
import { Growth } from '../world/Growth';
import { AreaUnlocks } from '../world/AreaUnlocks';
import { LevelBadge } from '../ui/LevelBadge';
import { SellX2Button } from '../ui/SellX2Button';
import { TractorOffer } from '../ui/TractorOffer';
import type { TractorKind } from '../data/TractorSkins';
import { watchRewardedVideo } from '../ads/RewardedVideo';
import { Interstitial, INTERSTITIAL } from '../ads/Interstitial';
import { FortuneWheel, FORTUNE, CHEST, type FortunePrize } from '../ui/FortuneWheel';
import { LuckyWheel } from 'core/ui/wheel/LuckyWheel';
import { RewardChest, REWARD_CHEST } from 'core/ui/chest/RewardChest';
import { REWARDED_LEVELS } from '../ui/MowHud';
import { LockedChestButton, LockedChestPanel } from '../ui/LockedChests';
import { EdgeArrow } from '../ui/EdgeArrow';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { SaveStorage } from 'core/platforms/SaveStorage';
import SetupThree from 'core/scene/SetupThree';
import { MOW_CAMERA, cameraDistance, screenToWorld } from '../config/CameraConfig';
import { addTownLights } from '../world/TownLight';
import { burnDebugTime, updateQuality } from '../config/Quality';
import { farmItem, preloadFarmModels } from '../farm/FarmModels';
import { GrassField } from '../world/GrassField';
import { Town } from '../world/Town';
import { TractorRide } from '../player/TractorRide';
import { ArrowGuide } from '../world/ArrowGuide';
import type { Box } from '../world/GuidePath';
import { MowingSystem } from '../mowing/MowingSystem';
import { Combo } from '../mowing/Combo';
import { isRush } from '../data/GameMode';
import { MowHud, ShopHint, CELEBRATION_SEC } from '../ui/MowHud';
import { RARITY_COLORS } from '../ui/TrophiesPanel';
import { MowEffects } from '../vfx/MowEffects';
import { CITIES, CITY, CityDef, MOW, NEXT_CITY, TOWN, goalCount, goalSection, partName, sectionOpen, SecretDef, TreasureDef, firstToolFor, bladesFor, bladeCount, SECRET_CHEST_MODEL, farmTest, worthPerClipping, shortMoney, UpgradePadDef } from '../data/MowConfig';
import { bladeLook } from '../player/MowerBlades';
import { TreasureBeacons } from '../world/TreasureBeacons';
import { SecretPatches } from '../world/SecretPatches';
import ModelLoaderManager from 'core/three/ModelLoaderManager';
import { MowProgress, PadKind } from '../data/MowProgress';
import { Gameplay } from '../data/Gameplay';
import { CUT_SETS, MowAudio } from '../audio/MowAudio';
import { EngineSound, TRACTOR_LEVEL, MowerVoice } from '../audio/EngineSound';
import { SpatialAudio } from '../audio/SpatialAudio';
import { GrassLocks } from '../world/GrassLocks';
import { Traffic } from '../world/Traffic';
import { GameAnalytics } from '../analytics/GameAnalytics';
import { t, names, Localization } from '../i18n/Localization';

/** Mowing (the farm test): the camera goes this much further out per unit of cut width past the first mower's. */
const ZOOM_PER_WIDTH = 0.17;
/**
 * Grass near the player (refreshNearGrass): checked every `everySec`; on foot the mower comes out once cuttable grass
 * is within its reach + `take`; out, it stays while some is within its reach + `keep` (world units).
 */
const NEAR_GRASS = { everySec: 0.2, take: 0.5, keep: 3.5 };
/** An area opening without the camera's trip is told this soon (seconds), over the celebration. */
const QUIET_UNLOCK_SEC = 1.1;
/** The frame rate told is the average of the play between these (seconds: the first few still load). */
const FPS_FROM_SEC = 5;
const FPS_AFTER_SEC = 30;
/** SELL x2 shows from this mower on (the Lawn Tractor: the first upgrades come first). */
const SELL_X2_TOOL_LEVEL = 1;
/**
 * A tractor skin offered for a video while driving (seconds of play with its menu there): first the gift (free, this soon,
 * till it's taken), then how long each stays, the wait before the next, and the wait after the gift.
 */
const TRACTOR_OFFER = { gift: 4, stays: 35, wait: 75, afterGift: 40 };
/** Around the player, this much is never cut by the camera's near plane (world units: the tall trees, the buildings). */
const NEAR_ROOM = 20;
const REFERENCE_ASPECT = Game.DESIGN_WIDTH / Game.DESIGN_HEIGHT;
const MAX_FRAME_SEC = 0.1;
/** Metres walked per footstep sound. */
const STEP_DISTANCE = 0.9;
const FLOOR_HALF_THICKNESS = 0.5;
/** The floor collider reaches this far from the middle at least, and this much past the level's edge. */
const FLOOR_MIN_HALF = 80;
const FLOOR_MARGIN = 20;
/** Selling: at most this many clumps are tossed into the bin. */
const SELL_TOSSES = 12;
const SELL_TOSS_INTERVAL = 0.07;
const CLIPPING_COLOR = new THREE.Color(0x7cc95a);
/** The move hint goes once the player has walked this far. */
const MOVE_HINT_DISTANCE = 2.5;
/** The yard this far mowed: the first purchases at the latest (they come when the starting bag fills, before this). */
const FIRST_BUY_AT = 0.6;
/** The town's blown-up miniature closes once the player moves more than this in a frame (world units). */
const MINIATURE_CLOSE_STEP = 0.005;
/** Occlusion looks at the torso, not the feet: what a tree in front actually hides. */
const OCCLUSION_HEIGHT = 0.9;
/** A newly opened section (onUnlock.pan, after the celebration): the camera glides over, holds, glides back (seconds). */
const PAN = { delay: 0.4, glide: 0.9, hold: 1.4 };
/** An area's lock comes off the goal's timeline this long before its celebration ends (the pan to the goal follows it). */
const GOAL_LOCK_LEAD_SEC = 1.1;
/**
 * Wandering: further than FAR units from the section being worked on (its rect), the arrows lead back into it, until
 * the player is back inside (BACK units in from its edge counts).
 */
const WANDER = { far: 7, back: 1.5, inset: 1.2 };
/** How often the scene checks whether the player is stuck (updateRelief()). */
const STUCK_CHECK_SEC = 1;
/** Stuck: grass grown back to earn this much more than the next mower is short of, over about RELIEF_SEC. */
const RELIEF_MARGIN = 1.25;
const RELIEF_SEC = 3;
/** At least this many cells grow back a second while relief is under way. */
const RELIEF_MIN_RATE = 8;
/** Confetti over a restored section: chip colours. */
/** Flower clumps per square unit of a restored section. */
const FLOWER_DENSITY = 0.04;
/** A secret patch's twinkle and its toast's colour (its chest's model: SECRET_CHEST_MODEL). */
const SECRET_GLINT = new THREE.Color(0xffe27a);
const CONFETTI = [0xff5a6e, 0xffd23f, 0x4fc3ff, 0x9cff6a, 0xc36bff, 0xffffff].map((c) => new THREE.Color(c));

function cameraOffset(camera: THREE.PerspectiveCamera, zoom: number): THREE.Vector3 {
    const yaw = THREE.MathUtils.degToRad(MOW_CAMERA.yawDeg);
    const pitch = THREE.MathUtils.degToRad(MOW_CAMERA.pitchDeg);
    const distance = cameraDistance() * zoom * Math.max(1, REFERENCE_ASPECT / camera.aspect);
    const horizontal = distance * Math.cos(pitch);
    return new THREE.Vector3(horizontal * Math.sin(yaw), distance * Math.sin(pitch), horizontal * Math.cos(yaw));
}

/** This city's treasures (trophies are per city): in its areas, not the ones done from the start. */
function cityTreasures(): typeof MOW.treasures.items {
    const areas = new Set(MOW.districts.filter((district) => !district.startRestored).map((district) => district.id));
    return MOW.treasures.items.filter((item) => areas.has(item.area));
}

/**
 * Spots for a restored district's flowers: a seeded scatter over its rect (the same every time), kept to `isLawn` (where
 * its grass grew: not on a road tile, the deck or the sea the rect reaches over).
 */
export function flowerSpots(district: (typeof MOW.districts)[number], isLawn: (x: number, z: number) => boolean): THREE.Vector3[] {
    const spots: THREE.Vector3[] = [];
    let seed = district.x * 31 + district.z * 17 + 7;
    const random = () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
    };
    // Sparse: a sprinkle of colour over the lawn, not a flower bed.
    const count = Math.round(district.width * district.depth * FLOWER_DENSITY);
    for (let i = 0; i < count; i++) {
        const x = district.x + (random() - 0.5) * district.width;
        const z = district.z + (random() - 0.5) * district.depth;
        if (isLawn(x, z)) spots.push(new THREE.Vector3(x, 0, z));
    }
    return spots;
}

/** The player's level bar (LevelBadge): how far under the top buttons' middle line, and the badge's half width (its origin is the badge's middle). */
/** A frame's step this long (world units) counts as the player moving (gameplay starts). */
const GAMEPLAY_MOVE = 0.002;
const LEVEL_DROP = 6;
/** The tractor's footprint must have this much room round it to be mounted. */
const MOUNT_CLEARANCE = 0.1;
/** How often the player's stable position is saved (s), and the clear ground round them it takes (no grass too tough). */
const POSITION_SAVE_SEC = 2;
const POSITION_CLEAR = 0.6;
/** The level bar grows to fill the room at the top, up to this. */
const LEVEL_MAX_SCALE = 1.1;

/** Interstitials wait for the player's level (the first minutes free of them). */
const INTERSTITIAL_FROM = { level: 3 };
/** How long after a level's fanfare, an area's celebration, the interstitial's asked for (s). */
const INTERSTITIAL_DELAY = { level: 1.6, area: 1.5 };

export default class MowScene extends ThreeScene {
    private readonly world = new World();
    private player!: MowPlayer;
    private town!: Town;
    private grass!: GrassField;
    private effects!: MowEffects;
    private mowing!: MowingSystem;
    private guide!: ArrowGuide;
    private hud!: MowHud;
    private tractor!: TractorRide;
    private readonly engine = new EngineSound();
    /** The sea and the cars, heard from where the player is (updateSpatialAudio()). */
    private spatial?: SpatialAudio;
    private readonly cameraForward = new THREE.Vector3();
    /** Distance walked since the last footstep (updateFootsteps()). */
    private stepDistance = 0;
    private characterReady: Promise<void> = Promise.resolve();
    private sceneDestroyed = false;
    private readonly followTarget = new THREE.Vector3();
    /** The camera distance's multiplier, easing to the section being worked on's `zoom` (cameraZoomGoal()). */
    private zoom = 1;
    private readonly lastPosition = new THREE.Vector3();
    /** Districts that opened this session and haven't been mowed yet (the guide leads there). */
    private readonly fresh = new Set<number>();
    /** Leading a wandering player back to the section being worked on (updateGuide()). */
    private wandering = false;
    /** The ATM the player stands on (-1: none). */
    private onAtm = -1;
    /** Beams over the treasures still hidden near the player. */
    private beacons!: TreasureBeacons;
    /** Secret patches round town, each hiding a chest. */
    private secrets!: SecretPatches;
    /** Padlocks (with the mower it takes) over grass the mower can't cut. */
    private locks!: GrassLocks;
    /** A few cars on the roads. */
    private traffic!: Traffic;
    /** Each treasure's model, fitted to its size (loaded behind the game: treasureModels()). */
    private readonly treasureModels = new Map<string, THREE.Object3D>();
    /** The wardrobe whose pad the player stands on, or -1. */
    private onWardrobe = -1;
    /** The tutorial's first hat is being forced (the player is held on the wardrobe's pad until it's bought). */
    private hatForced = false;
    /** The first purchases once the yard's done (firstBuys()): the mower, then the bag; null when not running. */
    private firstBuy: ShopHint = null;
    private moveHintActive = false;
    /** updateRelief(): seconds to the next stuck check; while grass grows back, the district, clippings still to grow and cells a second. */
    private stuckCheck = STUCK_CHECK_SEC;
    private relief = { district: -1, clippings: 0, rate: 0, carry: 0 };
    private walked = 0;
    /** Where the player was last frame, for the move hint (the engine keeps its own: lastPosition). */
    private readonly hintLast = new THREE.Vector3();
    /** Where the player was last frame, for closing the town's blown-up miniature once they move. */
    private readonly miniatureLast = new THREE.Vector3();
    private readonly occlusionTarget = new THREE.Vector3();
    /** A camera pan to a newly opened section: where to, and how far through it (seconds); the player waits. */
    private pan: { to: THREE.Vector3; time: number } | null = null;
    /** Per section: the quarters of it already celebrated (updateDistrictBar). */
    private milestones: number[] = [];
    /** Rush mode's combo meter (null in calm mode). */
    private combo: Combo | null = null;
    /** The farm test (TOWN.farm): the upgrade pads fed with grass, the dens to find, the bag's grass on the back. */
    private pads?: UpgradePads;
    /** The squares that open the next areas (bought with money and a level: DistrictDef.unlock). */
    private areaUnlocks?: AreaUnlocks;
    /** The farm's shops: the chicken den, the cow barn. */
    private readonly dens: (ChickenDen | CowDen | CropFarm)[] = [];
    /** Bushes and trees (what grows past grass). */
    private growth?: Growth;
    /** The boarded gates of dens below their level (blockers while they stand). */
    private readonly denGates = new Map<ChickenDen | CowDen | CropFarm, Box>();
    private backpack?: Backpack;
    private levelBadge?: LevelBadge;
    /** The dig game's SELL x2: the full bag sold right here at double (a rewarded video, after the free ones). */
    private sellX2?: SellX2Button;
    private sellX2Busy = false;
    /** The wheel of fortune (its button and window), once its art's in. */
    private fortune?: FortuneWheel;
    /** The window open last frame (its closing: an interstitial). */
    private lastWindow: string | null = null;
    /** A paint or a part for the tractor, for a video: the card, the seconds till it comes or goes, what's next. */
    private tractorOffer?: TractorOffer;
    private tractorOfferTimer = TRACTOR_OFFER.gift;
    private tractorOfferKind: TractorKind = 'paints';
    private tractorOfferBusy = false;
    /** Locked chests: the HUD's chest button (how many wait) and the panel opening one (a rewarded video). */
    private lockedChestButton?: LockedChestButton;
    private lockedChestPanel?: LockedChestPanel;
    private chestBusy = false;
    /** The edge-of-screen arrow to the first station. */
    private edgeArrow?: EdgeArrow;
    /** Areas told they still have growth standing (said once each). */
    private readonly growthTold = new Set<number>();
    /** Clippings mowed toward the next XP point. */
    private mowedForXp = 0;
    /** When the last poured clump's sound played (they're many: not every one). */
    private pourSoundAt = 0;
    private readonly heading = new THREE.Vector3();
    private readonly toolPoint = new THREE.Vector3();

    /** `restart`: swaps this scene for a fresh one (another city: MowGame.restart()), resolving once it's playable. */
    public constructor(game: Game, private readonly restart: () => Promise<void>) {
        super(game);
    }

    /**
     * Resolves once the scene can be played (the character, the town's models round the player — the far ones keep
     * coming in behind — and the grass): the loading screen waits.
     */
    public get ready(): Promise<void> {
        return Promise.all([this.characterReady, this.town?.readyNear, this.grass?.ready]).then(() => undefined);
    }

    public build(): void {
        // The world's curve (ui/mow.json `bend`; 0: flat, nothing pops in at the edges, labels sit on their things).
        BendService.uniforms.uBendStrength.value = MOW.bend ?? 0.002;
        this.buildLights();
        const open = (d: number) => sectionOpen(d, (id) => MowProgress.isRestored(id), (id) => MowProgress.areaBought(id), MowProgress.level);
        this.town = new Town(this.threeScene, open, (d) => MowProgress.isRestored(MOW.districts[d].id));
        this.traffic = new Traffic(this.threeScene, this.town.readyNear);
        this.town.movingBlockers = () => this.traffic.blockers();
        // The farm test: its pads' stands and its dens' fences are solid, their squares and floors bare (before the grass).
        const farm = farmTest();
        if (farm) {
            const cows = farm.cowDen ? [CowDen.boxes(farm.cowDen)] : [];
            const crops = (farm.cropFarms ?? []).map((def) => CropFarm.boxes(def));
            for (const boxes of [UpgradePads.boxes(farm.pads), ...farm.dens.map((den) => ChickenDen.boxes(den, farm.eggs)), ...cows, ...crops]) {
                this.town.extraSolids.push(...boxes.solid);
                this.town.extraBare.push(...boxes.bare);
            }
        }
        this.grass = new GrassField(this.threeScene, (x, z) => this.town.isBlocked(x, z), MowProgress.savedCut);
        MowProgress.setCutProvider(() => this.grass.save());
        // What grows past grass (bushes, trees): solid until cleared (walked round like the cars).
        this.growth = new Growth(this.threeScene, (x, z) => this.town.isBlocked(x, z), (id) => MowProgress.isGrowthCleared(id),
            (d) => MowProgress.isRestored(MOW.districts[d].id), (d) => this.town.isOpen(d));
        const growth = this.growth;
        this.town.movingBlockers = () => [...this.traffic.blockers(), ...growth.blockers()];
        // Districts restored in an earlier session look restored again (all mowed, even if the level's grass changed);
        // a treasure of theirs not found then (a save from before treasures) is handed over: its reward waits in the panel.
        MOW.districts.forEach((district, d) => {
            if (!MowProgress.isRestored(district.id)) return;
            this.grass.cutAll(d);
            this.grass.setRestored(d);
            this.town.bloom(flowerSpots(district, (x, z) => this.grass.isLawn(x, z, d)));
            // (Not an area done from the start: the tutorial's, nothing was found there in this city.)
            if (district.startRestored) return;
            for (const item of MOW.treasures.items) if (item.area === district.id && MowProgress.findTreasure(item.id)) GameAnalytics.treasureFound(item.id);
        });
        this.milestones = MOW.districts.map((_, d) => Math.floor(this.grass.progress(d) * 4));
        this.grass.placeTreasures((id) => MowProgress.treasureFound(id));
        this.beacons = new TreasureBeacons(this.threeScene, this.grass, (id) => !MowProgress.treasureFound(id));
        this.secrets = new SecretPatches(this.threeScene, (id) => MowProgress.secretFound(id));

        this.player = this.world.add(new MowPlayer(this, this.threeScene));
        // Back where they last stood (once past the tutorial: savePosition()), else the level's start.
        const last = MowProgress.isRestored(MOW.districts[0].id) ? MowProgress.lastPosition : undefined;
        this.player.transform.position.set(last?.x ?? MOW.start.x, 0, last?.z ?? MOW.start.z);
        this.characterReady = this.player.loadCharacter().catch((error) => console.error('[MowScene] character failed to load', error));
        // Things picked up fly into the backpack (the farm test), else to the player.
        this.effects = new MowEffects(this.threeScene, 0.5, () => (this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3())));
        // Ridden everywhere once owned (paths, restored sections, the ATMs' pads): it's the reward, not just a mowing tool.
        // (Not in a den: the player walks in there.)
        // Ridden everywhere but in the dens and the no-mower areas, and mounted only where it fits (never wedged at a gate).
        this.tractor = new TractorRide(this.threeScene, this.player, this.effects, (x, z) => this.mowableAt(x, z),
            (x, z) => this.town.fits(x, z, MOW.tractor.bodyRadius + MOUNT_CLEARANCE));
        this.player.ridePoint = (out) => this.tractor.cutPoint(out);
        // On pavement: what's drawn there (a road piece's sidewalks stand higher than its asphalt).
        this.player.groundAt = (x, z) => (this.town.surfaceAt(x, z).kind === 'pavement' ? this.town.topAt(x, z) : 0);
        this.guide = new ArrowGuide(this.threeScene, () => this.town.blockers, () => this.town.unstandable(),
            (x, z) => this.town.topAt(x, z));
        this.hud = this.createHud();
        if (farm) this.buildFarm();
        Localization.onLocaleChange.add(this.onLocaleChange, this);
        if (isRush) this.combo = this.createCombo();
        this.locks = new GrassLocks(this.threeScene, this.grass, (d) => this.town.isOpen(d));
        this.mowing = new MowingSystem(this.grass, this.player, this.effects, (d) => this.town.isOpen(d), () => {
            this.combo?.end();
            // (The farm test has no ATMs: the grass goes into the upgrade stations.)
            // The farm game: just "BAG FULL!" (the "!" on the bag, the stations and the den say the rest).
            this.hud.say(farmTest() ? t('bagFullFloat') : t('bagFull'), 0xff8a7a);
            this.hud.flashBag();
            if (!farmTest()) this.effects.floatText(this.player.pickupPoint(new THREE.Vector3()).setY(2.4), t('bagFullFloat'), '#ff8a7a');
            GameAnalytics.bagFull();
            GameAnalytics.tutorialStep('bag-full');
            // The first ATM waits for this (appearsWhenFull): it pops up now, and the arrows lead to it.
            this.town.revealStations();
        }, (grass) => {
            GameAnalytics.blocked(grass.id);
            // The cutting power is the blades' (README_PROGRESSION.md): the blades it takes, else the mower.
            const blades = bladesFor(grass, MowProgress.tool.power);
            if (blades !== undefined) {
                const look = bladeLook(blades);
                const count = bladeCount(look);
                const size = look.size;
                const what = count > 1 ? `${count} BLADES` : size >= 1 ? 'A BIG BLADE' : 'A BLADE';
                const at = (this.mowing.wall ?? this.player.transform.position).clone().setY(2.2);
                this.effects.floatText(at, `NEEDS ${what}`, '#ff8a7a');
                this.hud.say(`${names.grass(grass)} needs ${what.toLowerCase()}: feed the Blades station`, 0xffd9a8);
                return;
            }
            const tool = firstToolFor(grass);
            if (tool) {
                const at = (this.mowing.wall ?? this.player.transform.position).clone().setY(2.2);
                this.effects.floatText(at, t('needsToolShort', { tool: names.tool(tool) }).toUpperCase(), '#ff8a7a');
            }
            this.hud.say(tool ? t('needsTool', { grass: names.grass(grass), tool: names.tool(tool) }) : t('needsPower', { grass: names.grass(grass) }), 0xffd9a8);
        }, (_cells, clippings) => {
            this.combo?.cut(clippings * MOW.clippingPrice * (1 + MowProgress.moneyBonus));
            this.mowXp(clippings);
            GameAnalytics.tutorialStep('cut');
            this.fresh.forEach((d) => {
                if (this.grass.progress(d) > 0.02) this.fresh.delete(d);
            });
        }, (treasure, at) => this.findTreasure(treasure, at), this.secrets, (secret, at) => this.findSecret(secret, at));
        this.mowing.growth = this.growth;

        this.moveHintActive = MowProgress.cellsCut === 0 && MowProgress.toolLevel === 0;
        if (this.moveHintActive) this.hud.moveHint.show();
        this.lastPosition.copy(this.player.transform.position);
        this.hintLast.copy(this.player.transform.position);
        this.followTarget.copy(this.player.transform.position);
        this.zoom = this.cameraZoomGoal();
        this.placeCamera();
        this.buildDebug();
        // Gameplay starts on the first input, once the game is loaded (and the big downloads wait for it: afterFirstInput()).
        void this.ready.then(() => {
            if (this.sceneDestroyed) return;
            if (!CITY.keepGear && MowProgress.completedCities.includes(CITY.id)) this.showNewCity();
            window.addEventListener('pointerdown', this.onFirstInput, true);
            window.addEventListener('keydown', this.onFirstInput, true);
        });
    }

    private buildLights(): void {
        this.threeScene.background = new THREE.Color(0x9fd4f2);
        addTownLights(this.threeScene);
        // A floor collider under the whole town (the character stands on it), as far as the level's ground and shore go.
        const { ground: area, island } = TOWN;
        const reachX = Math.max(FLOOR_MIN_HALF, Math.abs(area.x) + area.width / 2, ...(island?.outline ?? []).map((point) => Math.abs(point.x)));
        const reachZ = Math.max(FLOOR_MIN_HALF, Math.abs(area.z) + area.depth / 2, ...(island?.outline ?? []).map((point) => Math.abs(point.z)));
        const ground = this.world.spawn();
        ground.addComponent(new RigidBody({
            halfExtents: new THREE.Vector3(reachX + FLOOR_MARGIN, FLOOR_HALF_THICKNESS, reachZ + FLOOR_MARGIN),
            centerOffset: new THREE.Vector3(0, -FLOOR_HALF_THICKNESS, 0),
            isStatic: true,
            layer: Layers.Environment,
        }));
    }

    /** Rush mode's combo: a chime and sparkles as it climbs, its pot paid (and shown) when it ends. */
    private createCombo(): Combo {
        return new Combo(MOW.combo, {
            onStep: () => {
                MowAudio.play('item');
                const at = this.player.pickupPoint(new THREE.Vector3());
                for (let i = 0; i < 4; i++) this.effects.sparkle(at, new THREE.Color(0xffe27a), 0.45);
            },
            onEnd: (pot, multiplier) => {
                if (pot <= 0 || this.sceneDestroyed) return;
                MowProgress.addMoney(pot);
                this.hud.comboPaid(pot, multiplier);
                MowAudio.play('coins');
                this.effects.floatText(this.player.pickupPoint(new THREE.Vector3()).setY(2.6), `+${shortMoney(pot)}`, '#ffe27a');
            },
        });
    }

    private createHud(): MowHud {
        const hud = new MowHud(() => this.onBought(), () => this.player.applyLook(MowProgress.look), (d) => this.town.isOpen(d));
        hud.onTravel = (city) => this.travel(city);
        // The farm test: the player's level is the progress (no town meter).
        if (farmTest()) hud.hideTownMeter();
        this.game.uiLayer.addChild(hud);
        return hud;
    }

    /** A new language: rebuild the HUD (its text is read when built) and keep the language list open. */
    private onLocaleChange(): void {
        this.hud.destroy();
        this.hud = this.createHud();
        this.hud.openLanguage();
        this.resize();
    }

    /** Debug: whether the mower can cut where the player stands, or what's stopping it. */
    private mowingStatus(): string {
        if (MowProgress.full) return 'NO: bag full';
        if (MowProgress.tool.ride && !this.player.riding) return 'NO: on foot with a ridden mower';
        const { x, z } = this.player.transform.position;
        const d = MOW.districts.findIndex((district) => Math.abs(x - district.x) <= district.width / 2 && Math.abs(z - district.z) <= district.depth / 2);
        if (d < 0) return 'NO: not in an area';
        if (!this.town.isOpen(d)) return `NO: ${MOW.districts[d].name} is locked`;
        if (MowProgress.isRestored(MOW.districts[d].id)) return `${MOW.districts[d].name} is done`;
        return `yes: ${MOW.districts[d].name}, power ${MowProgress.power}`;
    }

    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Mow', { id: 'mow.progress' });
        panel.monitor('Money', () => MowProgress.money);
        panel.monitor('Bag', () => `${Math.floor(MowProgress.clippings)}/${MowProgress.capacity}`);
        panel.monitor('Tool', () => MowProgress.tool.name);
        panel.monitor('Park', () => `${Math.floor(this.grass.progress(0) * 100)}%`);
        panel.monitor('Mowing', () => this.mowingStatus());
        panel.button('ADD $100', () => MowProgress.addMoney(100));
        panel.button('ADD $1000', () => MowProgress.addMoney(1000));
        panel.button('FILL BAG', () => MowProgress.addClippings(MowProgress.capacity - MowProgress.clippings));
        // The player's level (the farm test: it unlocks the egg production, the hens, the truck dock...): the XP the next one takes.
        panel.monitor('Level', () => {
            const level = MowProgress.levelFor(MowProgress.xp);
            return `${level.level} (${Math.floor(level.into)}/${level.need} XP)`;
        });
        panel.button('LEVEL UP', () => {
            const level = MowProgress.levelFor(MowProgress.xp);
            MowProgress.addXp(Math.max(1, Math.ceil(level.need - level.into)));
        });
        // Session only: a goal locked by its count (restoring areas opens it for good).
        panel.button('OPEN ALL AREAS HERE', () => {
            MOW.districts.forEach((_, d) => {
                if (!this.town.isOpen(d)) this.town.unlock(d);
            });
        });
        panel.button('RESET MAP', () => {
            if (!window.confirm('Reset the map (its money, gear and grass)?')) return;
            MowProgress.resetCity();
            void this.restart();
        });
        panel.button('RESTORE CURRENT DISTRICT', () => {
            const d = this.currentDistrict();
            for (const { treasure, at } of this.grass.takeTreasures(d)) this.findTreasure(treasure, at);
            this.grass.cutAll(d);
            this.checkRestoration();
        });
        panel.button('RESET SAVE', () => {
            if (window.confirm('Reset all Mow Town progress?')) MowProgress.reset();
        });

        // The ads: interstitials at the pauses, the wheel of fortune, the shop's video levels.
        const ads = DebugOverlay.instance.panel('Ads', { id: 'mow.ads' });
        ads.toggle(INTERSTITIAL, 'on', { label: 'Interstitials' });
        ads.toggle(INTERSTITIAL, 'onClose', { label: 'Interstitial: a window closed' });
        ads.toggle(INTERSTITIAL, 'onLevel', { label: 'Interstitial: a level reached' });
        ads.toggle(INTERSTITIAL, 'onArea', { label: 'Interstitial: an area restored' });
        ads.slider(INTERSTITIAL_FROM, 'level', 1, 20, 1, 'Interstitials from player level');
        ads.slider(INTERSTITIAL, 'minGap', 0, 180, 5, 'Least seconds between interstitials (0: none)');
        ads.monitor('Interstitials asked', () => Interstitial.asked);
        ads.toggle(FORTUNE, 'on', { label: 'Lucky wheel' });
        ads.slider(FORTUNE, 'fromLevel', 1, 20, 1, 'Lucky wheel from player level');
        ads.slider(FORTUNE, 'freeEvery', 10, 1800, 10, 'Free spin every (s)');
        ads.monitor('Next free spin', () => `${Math.ceil(MowProgress.wheelFreeIn)} s`);
        ads.button('FREE SPIN NOW', () => MowProgress.useWheelFree(0));
        ads.button('OPEN THE WHEEL', () => this.fortune?.popup.show());
        ads.toggle(CHEST, 'on', { label: 'Rewarded chest' });
        ads.slider(REWARD_CHEST, 'charge', 5, 300, 5, 'Rewarded chest: charges for (s)');
        ads.slider(CHEST, 'bags', 0.5, 10, 0.5, 'Rewarded chest: full bags of cash');
        ads.button('CHEST READY NOW', () => this.fortune?.chest.chargeNow());
        ads.toggle(REWARDED_LEVELS, 'on', { label: 'Shop: a level for a video (no cash)' });

        // Trying sounds out while playing (nothing's kept: the editor's Mowers tab saves each grass's sound, the volume and the pitch).
        const sounds = DebugOverlay.instance.panel('Sounds', { id: 'mow.sounds', persist: false });
        const BY_GRASS = 'by grass';
        const trying = {
            set: BY_GRASS,
            volume: (MOW.cutSound.volume[0] + MOW.cutSound.volume[1]) / 2,
            pitch: (MOW.cutSound.pitch[0] + MOW.cutSound.pitch[1]) / 2,
        };
        sounds.select(trying, 'set', [BY_GRASS, ...Object.keys(CUT_SETS)], { label: 'Cut Sound', style: 'dropdown', onChange: () => void MowAudio.tryCutSet(trying.set === BY_GRASS ? undefined : trying.set) });
        const spread = (range: [number, number], middle: number, by: number) => {
            range[0] = middle * (1 - by);
            range[1] = middle * (1 + by);
        };
        sounds.slider(trying, 'volume', 0.02, 1, 0.01, 'Cut Volume').onChange(() => spread(MOW.cutSound.volume, trying.volume, 0.15));
        sounds.slider(trying, 'pitch', 0.4, 2, 0.02, 'Cut Pitch').onChange(() => spread(MOW.cutSound.pitch, trying.pitch, 0.1));
        sounds.slider(TRACTOR_LEVEL, 'volume', 0, 4, 0.05, 'Tractor Volume');

        // The mowing progression (README_PROGRESSION.md): each button is that station's next upgrade, free, with its fanfare.
        const upgrades = DebugOverlay.instance.panel('Upgrades', { id: 'mow.upgrades' });
        upgrades.monitor('Mower', () => `${MowProgress.toolLevel + 1}/${MOW.tools.length} ${MowProgress.tool.name}`);
        upgrades.monitor('Blades', () => `level ${MowProgress.bladesLevel} (power ${MowProgress.power})`);
        upgrades.monitor('Bag', () => `level ${MowProgress.upgradeLevel('capacity')} (${MowProgress.capacity})`);
        const grant = (kind: PadKind) => {
            if (!MowProgress.grant(kind)) return;
            this.padUpgraded(kind, this.player.transform.position.clone().setY(1));
        };
        upgrades.button('MOWER: NEXT', () => grant('tool'));
        upgrades.button('BLADES: NEXT', () => grant('blades'));
        upgrades.button('BAG: NEXT', () => grant('capacity'));
    }

    // ---------------------------------------------------------------- frame

    /** The frames counted for the frame-rate event (measureFps()): how many, over how long; sent once. */
    private readonly fps = { last: 0, frames: 0, ms: 0, sent: false };

    /** The average frame rate over the play between FPS_FROM_SEC and FPS_AFTER_SEC, told once (GameAnalytics.performance()). */
    private measureFps(): void {
        const fps = this.fps;
        const now = performance.now();
        const ms = now - fps.last;
        fps.last = now;
        // (Not a load, a hidden tab, nor the menus.)
        if (fps.sent || !Gameplay.active || ms <= 0 || ms > 250) return;
        fps.ms += ms;
        if (fps.ms < FPS_FROM_SEC * 1000) return;
        fps.frames++;
        if (fps.ms < FPS_AFTER_SEC * 1000) return;
        fps.sent = true;
        GameAnalytics.performance(fps.frames / (FPS_AFTER_SEC - FPS_FROM_SEC), SetupThree.adaptive?.scale ?? 1);
    }

    public update(delta: number): void {
        this.measureFps();
        updateQuality(this.game);
        burnDebugTime();
        delta = Math.min(delta, MAX_FRAME_SEC);
        if (Gameplay.active) GameAnalytics.playTime(delta);
        this.world.update(delta);
        this.world.lateUpdate(delta);
        this.updateGameplay();
        this.player.syncTool();
        this.refreshNearGrass(delta);
        this.tractor.update(delta);
        this.town.bodyRadius = this.tractor.isRiding ? MOW.tractor.bodyRadius : 0.35;
        // The grass parts round the player and in front of the mower (not a parked one, nor a ridden mower on foot).
        const mowing = !this.player.onFoot && (!MowProgress.tool.ride || this.player.riding);
        this.grass.update(this.player.transform.position, mowing ? this.player.cutPoint(this.toolPoint) : undefined, MowProgress.width / 2);
        this.growth?.update(delta);
        this.savePosition(delta);
        this.beacons.update(delta, this.player.transform.position);
        this.secrets.update(delta, this.player.transform.position, (at) => this.effects.sparkle(at, SECRET_GLINT, 0.4));
        if (this.mowing.wall) this.locks.bump(this.mowing.wall);
        this.locks.update(delta, this.player.transform.position, MowProgress.power);
        this.traffic.update(delta, this.player.transform.position, this.town.bodyRadius);
        this.effects.update(delta);
        this.updateEngine(delta);
        this.updateSpatialAudio(delta);
        this.updateGuide(delta);
        this.updateMoveHint();
        this.updateMiniatureClose();
        this.updateFarm(delta);
        this.updateTractorOffer(delta);
        this.fortune?.tick(delta);
        this.updateInterstitials();
        // The starting mower's small bag full in the yard (about half way: FIRST_BUY_AT as a backstop), or a save past
        // the yard without a mower: the first purchases (firstBuys()) — a better mower, then the bag it needed.
        const yardDone = MowProgress.isRestored(MOW.districts[0].id);
        if (CITY.keepGear && !farmTest() && !this.firstBuy && MowProgress.toolLevel === 0 && (MowProgress.full || this.grass.progress(0) >= FIRST_BUY_AT || yardDone)) {
            this.firstBuys();
        }
        BendService.updateTime(delta);
        super.update(delta);
    }

    public fixedUpdate(delta: number): void {
        this.world.fixedUpdate(delta);
        this.mowing.fixedUpdate(delta);
        if (this.combo) {
            this.combo.update(delta);
            this.hud.setCombo(this.combo.multiplier, this.combo.pot, this.combo.timeShare);
        }
        this.updateRelief(delta);
        this.updateStations();
        this.pads?.update(delta, this.player.transform.position);
        this.areaUnlocks?.update(delta, this.player.transform.position);
        this.checkRestoration();
        this.updateDistrictBar();
        const position = this.player.transform.position;
        this.followTarget.lerp(this.cameraGoal(delta, position), 1 - Math.exp(-MOW_CAMERA.followSpeed * delta));
        this.zoom += (this.cameraZoomGoal() - this.zoom) * (1 - Math.exp(-MOW_CAMERA.zoomSpeed * delta));
        this.placeCamera();
        BendService.updateOrigin(this.followTarget);
        BendService.updateCameraPosition(this.threeCamera.position);
        BendService.updateOcclusionTarget(this.occlusionTarget.copy(position).setY(position.y + OCCLUSION_HEIGHT));
    }

    /** What the camera follows: the player, or a newly opened section while a pan runs (the player waits meanwhile). */
    private cameraGoal(delta: number, position: THREE.Vector3): THREE.Vector3 {
        const pan = this.pan;
        if (!pan) return this.shiftedGoal(position);
        pan.time += delta;
        const controller = this.player.movementController;
        const showing = pan.time >= PAN.delay && pan.time < PAN.delay + PAN.glide + PAN.hold;
        if (controller) controller.enabled = !showing;
        if (pan.time >= PAN.delay + PAN.glide * 2 + PAN.hold) this.pan = null;
        return showing ? pan.to : position;
    }

    private readonly shifted = new THREE.Vector3();

    /** What to look at so the player's where the HUD wants them (hud.viewShift(): beside an open wardrobe), else the player. */
    private shiftedGoal(position: THREE.Vector3): THREE.Vector3 {
        const shift = this.hud.viewShift();
        if (!shift.x && !shift.y) return position;
        // The world the screen spans round the player, in height; on the ground, a way up or down the screen is longer.
        const span = 2 * cameraOffset(this.threeCamera, this.zoom).length() * Math.tan(THREE.MathUtils.degToRad(this.threeCamera.fov / 2));
        const { x, z } = screenToWorld(-shift.x * span * this.threeCamera.aspect, (-shift.y * span) / Math.sin(THREE.MathUtils.degToRad(MOW_CAMERA.pitchDeg)));
        return this.shifted.set(position.x + x, position.y, position.z + z);
    }

    /** The first section not restored yet sets the zoom (the small Front Yard is seen closer), even while selling. */
    private cameraZoomGoal(): number {
        const base = MOW.districts.find((d) => !MowProgress.isRestored(d.id))?.zoom ?? 1;
        // The farm test: in a den (or any no-mower area) the standard view, there's a lot to see up close; mowing, the
        // bigger the mower the further out, so every upgrade shows more of the map being cleared.
        if (!farmTest() || this.player.onFoot) return base;
        return base * this.mowerZoom();
    }

    /** How far out the camera goes for the mower in use: its own `cameraZoom`, else by its cutting width. */
    private mowerZoom(): number {
        const tool = MowProgress.tool;
        if (tool.cameraZoom) return tool.cameraZoom;
        return 1 + Math.max(0, tool.width - MOW.tools[0].width) * ZOOM_PER_WIDTH;
    }

    private placeCamera(): void {
        const offset = cameraOffset(this.threeCamera, this.zoom);
        // Far away (a narrow field of view), nothing's near it: a near plane further out keeps the depth fine enough for
        // the floor's layers not to flicker.
        const near = Math.max(0.1, (offset.length() - NEAR_ROOM) / 2);
        if (this.threeCamera.fov !== MOW_CAMERA.fovDeg || Math.abs(this.threeCamera.near - near) > near * 0.05) {
            this.threeCamera.fov = MOW_CAMERA.fovDeg;
            this.threeCamera.near = near;
            this.threeCamera.updateProjectionMatrix();
        }
        this.threeCamera.position.copy(this.followTarget).add(offset);
        this.threeCamera.lookAt(this.followTarget);
    }

    /**
     * The mower's sound by kind (EngineSound): the reel mowers click, the walked engine mowers hum, the ride-ons chug
     * (only while ridden: on foot the hands are free). It follows the walking speed. Then the footsteps.
     */
    private updateEngine(delta: number): void {
        const tool = MowProgress.tool;
        const voice: MowerVoice | null = this.player.onFoot ? null : tool.reel ? 'reel' : tool.ride ? (this.tractor.isRiding ? 'tractor' : null) : tool.engine ? 'electric' : null;
        if (voice) this.engine.start(voice);
        else this.engine.stop();
        if (delta <= 0) return;
        const position = this.player.transform.position;
        const moved = Math.hypot(position.x - this.lastPosition.x, position.z - this.lastPosition.z);
        this.lastPosition.copy(position);
        if (voice) this.engine.update(moved / delta / Math.max(1, MowProgress.speed), delta);
        this.updateFootsteps(moved);
    }

    /** The sound zones (the sea) and the cars nearby, heard from the player facing up the screen. */
    private updateSpatialAudio(delta: number): void {
        if (!this.spatial) return;
        const position = this.player.transform.position;
        const forward = this.threeCamera.getWorldDirection(this.cameraForward).setY(0);
        if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
        forward.normalize();
        this.spatial.update(position.x, position.z, forward.x,         forward.z, this.traffic.carSounds(), delta);
    }

    /** A step sound every STEP_DISTANCE walked, by what's underfoot (none while riding; a teleport doesn't count). */
    private updateFootsteps(moved: number): void {
        if (this.tractor.isRiding || moved > 3) {
            this.stepDistance = 0;
            return;
        }
        this.stepDistance += moved;
        if (this.stepDistance < STEP_DISTANCE) return;
        this.stepDistance = 0;
        const position = this.player.transform.position;
        const kind = this.town.surfaceAt(position.x, position.z).kind;
        MowAudio.play(kind === 'pavement' ? 'stepStone' : kind === 'deck' ? 'stepWood' : 'stepGrass');
    }

    /** The town's miniature, blown up by a tap on it, goes back to its corner as soon as the player moves. */
    private updateMiniatureClose(): void {
        const position = this.player.transform.position;
        const moved = position.distanceToSquared(this.miniatureLast) > MINIATURE_CLOSE_STEP * MINIATURE_CLOSE_STEP;
        this.miniatureLast.copy(position);
        if (moved) this.hud.closeMiniature();
    }

    /** "Drag to move" until the player has walked a little (a brand-new game only). */
    private updateMoveHint(): void {
        if (!this.moveHintActive) return;
        const position = this.player.transform.position;
        this.walked += Math.min(1, Math.hypot(position.x - this.hintLast.x, position.z - this.hintLast.z));
        this.hintLast.copy(position);
        if (this.walked < MOVE_HINT_DISTANCE) return;
        this.moveHintActive = false;
        this.hud.moveHint.hide();
        GameAnalytics.tutorialStep('move');
    }

    // ---------------------------------------------------------------- ATMs

    /** Standing on any ATM's pad sells the bag (clippings tossed into it) and opens the shop. */
    private updateStations(): void {
        // The first ATM waits for a full bag (appearsWhenFull): out as soon as it is, wherever it filled.
        if (MowProgress.full) this.town.revealStations();
        const position = this.player.transform.position;
        const atm = this.town.atmAt(position.x, position.z);
        if (atm >= 0 && MowProgress.clippings > 0) this.sell(atm);
        if (atm !== this.onAtm) {
            this.onAtm = atm;
            // (The farm test has no shop: its ATMs only turn the grass into money.)
            this.hud.setShopOpen(atm >= 0 && !farmTest());
        }
        // A wardrobe's pad opens the wardrobe (Dig's); its "!" while something new there is affordable.
        const wardrobe = this.town.wardrobeAt(position.x, position.z);
        if (wardrobe !== this.onWardrobe) {
            this.onWardrobe = wardrobe;
            this.hud.setWardrobeOpen(wardrobe >= 0);
        }
        this.updateForcedHat(wardrobe >= 0);
        this.town.setWardrobeAttention(wardrobe < 0 && MowProgress.wardrobeHasNews);
    }

    /**
     * Every POSITION_SAVE_SEC: once the tutorial's done (the first area restored) and the player's out of it, where they
     * stand is remembered if it's stable — clear ground (nothing solid, no grass too tough for the mower round them),
     * not mid-teleport. The next session starts there.
     */
    private savePosition(delta: number): void {
        this.positionTimer -= delta;
        if (this.positionTimer > 0) return;
        this.positionTimer = POSITION_SAVE_SEC;
        const first = MOW.districts[0];
        if (!first || !MowProgress.isRestored(first.id)) return;
        const { x, z } = this.player.transform.position;
        if (Math.abs(x - first.x) <= first.width / 2 && Math.abs(z - first.z) <= first.depth / 2) return;
        if (this.town.isBlocked(x, z) || this.grass.toughAt(x, z, POSITION_CLEAR, MowProgress.power, (d) => this.town.isOpen(d))) return;
        MowProgress.setLastPosition(x, z);
    }

    private positionTimer = 0;

    /**
     * The wardrobe has no tutorial (no first hat forced, no arrows to it): it's just there to visit. Kept as a hook for
     * the analytics' hat step.
     */
    private updateForcedHat(_onWardrobe: boolean): void {
        const forced = false;
        if (forced === this.hatForced) return;
        this.hatForced = forced;
        const controller = this.player.movementController;
        if (MowProgress.boughtFirstHat) GameAnalytics.tutorialStep('hat');
        this.hud.setWardrobeForced(undefined);
        if (controller) controller.enabled = !forced;
    }

    /** Was in a den last frame (walking in sells the bag). */
    private wasInDen = false;

    /** Sells the bag now (so the save is right), then plays it out: clippings tossed into the ATM, cash landing. */
    private sell(atm: number): void {
        this.sellInto(this.town.atmModelAt(atm));
    }

    /** Sells the bag, the clippings tossed into `bin` (an ATM, or over the player's head walking into a den). */
    private sellInto(bin: THREE.Vector3): void {
        const earned = MowProgress.sell();
        if (earned <= 0) return;
        GameAnalytics.sold(MowProgress.timesSold);
        GameAnalytics.tutorialStep('sell');
        // A station waiting for this many sales pops in (the first wardrobe, with the second).
        this.town.revealStations();
        this.hud.holdSale(earned);
        let paid = 0;
        for (let k = 0; k < SELL_TOSSES; k++) {
            const share = k === SELL_TOSSES - 1 ? earned - paid : Math.floor(earned / SELL_TOSSES);
            paid += share;
            this.effects.toss(this.player.pickupPoint(new THREE.Vector3()), bin, CLIPPING_COLOR, k * SELL_TOSS_INTERVAL, () => {
                this.hud.releaseSale(share);
                MowAudio.play('coins');
                if (k === SELL_TOSSES - 1) this.effects.floatText(bin.clone().setY(3), `+${shortMoney(earned)}`, '#ffe27a');
            });
        }
        this.hud.say(t('sold', { amount: earned }), 0x9cff9c);
    }

    /** After any purchase: the tool cube follows (MowPlayer), the first-session steps are counted. */
    private onBought(): void {
        // The first purchases: whatever's still missing of the two (bought in either order — the bag first leaves the
        // mower to buy, its money topped up again), then the player's free.
        if (this.firstBuy) {
            this.setFirstBuy(MowProgress.toolLevel === 0 ? 'tool' : MowProgress.upgradeLevel('capacity') === 0 ? 'capacity' : null);
        }
        if (MowProgress.toolLevel > 0) GameAnalytics.tutorialStep('first-mower');
        if (MOW.upgrades.some((u) => MowProgress.upgradeLevel(u.id) > 0)) GameAnalytics.tutorialStep('first-upgrade');
        this.effects.smoke(this.player.transform.position.clone().setY(0.4), 6, 0.8, new THREE.Color(0xffffff), 0.8);
    }

    /**
     * Half the yard mowed (FIRST_BUY_AT): the shop pops up where the player stands and walks them through the first
     * mower (power 2: the park's grass goes down without a stop), then the first bag upgrade (the hand on each, no closing it, the player held there), any money short
     * quietly added (there's no ATM in the yard), like the first hat. Then they're free to finish the yard with the new
     * mower, and leave the tutorial with a mower worth having and a bag for the park.
     */
    private firstBuys(): void {
        if (this.sceneDestroyed || this.firstBuy || MowProgress.toolLevel > 0) return;
        this.setFirstBuy('tool');
    }

    private setFirstBuy(step: ShopHint): void {
        this.firstBuy = step;
        const capacity = MOW.upgrades.find((u) => u.id === 'capacity');
        const price = step === 'tool' ? MowProgress.nextTool?.price : step === 'capacity' && capacity ? MowProgress.upgradePrice(capacity) : undefined;
        if (price !== undefined && MowProgress.money < price) MowProgress.addMoney(price - MowProgress.money);
        const controller = this.player.movementController;
        if (controller) controller.enabled = step === null;
        this.hud.setShopHint(step);
        this.hud.setShopForced(step !== null);
    }

    // ---------------------------------------------------------------- districts

    /** The district the player is in, else the first one not restored (shown on the HUD's bar). */
    private currentDistrict(): number {
        const p = this.player.transform.position;
        const inside = MOW.districts.findIndex((d) => Math.abs(p.x - d.x) <= d.width / 2 && Math.abs(p.z - d.z) <= d.depth / 2);
        if (inside >= 0) return inside;
        const pending = MOW.districts.findIndex((d) => !MowProgress.isRestored(d.id));
        return pending >= 0 ? pending : MOW.districts.length - 1;
    }

    /**
     * A treasure's cell was cut (or its area restored): it pops out of the grass with a burst and hops into the player
     * (MowEffects.reveal, Dig's), then counts as found — the HUD names it in a toast and it flies from the player into
     * the Trophies button, where its reward waits to be claimed.
     */
    private findTreasure(treasure: TreasureDef, at: THREE.Vector3): void {
        if (MowProgress.treasureFound(treasure.id)) return;
        const model = this.treasureModels.get(treasure.id)?.clone(true);
        MowAudio.play('sparkle');
        this.effects.reveal(at.clone().setY(0.6), () => {
            if (!MowProgress.findTreasure(treasure.id)) return;
            GameAnalytics.treasureFound(treasure.id);
            const find = {
                title: t('treasureFoundTitle'),
                color: RARITY_COLORS[treasure.rarity],
                name: names.treasure(treasure).toUpperCase(),
                model: `./mow/models/${treasure.model}`,
            };
            // The farm game: a locked chest waits on the HUD for a video to open it.
            if (farmTest() && treasure.locked) {
                MowProgress.addLockedChest(treasure.id, treasure.reward);
                GameAnalytics.chest('found', treasure.id);
                this.hud.say('LOCKED CHEST FOUND! OPEN IT ON THE LEFT', 0xffe27a);
                MowAudio.play('reveal');
                return;
            }
            // The farm game: a trophy pays at once (no Trophies panel to claim it in).
            if (farmTest()) this.hud.secretFound({ ...find, title: 'TROPHY!' }, treasure.reward, () => {
                GameAnalytics.treasureClaimed(treasure.id);
                return MowProgress.claimTreasure(treasure.id);
            }, this.playerOnScreen());
            else this.hud.treasureFound(find, this.playerOnScreen());
        }, model);
    }

    /** A secret patch mowed through: its chest pops out and pays at once (a toast, coins flying from the player). */
    private findSecret(secret: SecretDef, at: THREE.Vector3): void {
        const chest = MOW.treasures.items.find((item) => item.model === SECRET_CHEST_MODEL);
        const model = chest ? this.treasureModels.get(chest.id)?.clone(true) : undefined;
        MowAudio.play('sparkle');
        this.effects.reveal(at.clone().setY(0.6), () => {
            if (MowProgress.secretFound(secret.id)) return;
            this.hud.secretFound({
                title: t('secretFoundTitle'),
                color: SECRET_GLINT.getHex(),
                name: t('secretChest'),
                model: `./mow/models/${SECRET_CHEST_MODEL}`,
            }, secret.reward, () => {
                const paid = MowProgress.claimSecret(secret.id, secret.reward);
                if (paid > 0) GameAnalytics.secretFound(secret.id);
                return paid;
            }, this.playerOnScreen());
        }, model);
    }

    /** Where the player is on screen (PIXI global coordinates), for HUD flights from them. */
    private playerOnScreen(): PIXI.Point {
        const at = this.player.pickupPoint(new THREE.Vector3()).project(this.threeCamera);
        const screen = Game.renderer.screen;
        return new PIXI.Point(((at.x + 1) / 2) * screen.width, ((1 - at.y) / 2) * screen.height);
    }

    /** The treasures' models, fitted to their size, for the pop-out (loaded behind the game; one missing just flies a cube). */
    private loadTreasureModels(): void {
        for (const treasure of MOW.treasures.items) {
            void ModelLoaderManager.instance.loadModel(`./mow/models/${treasure.model}`).then((object) => {
                if (!object || this.sceneDestroyed) return;
                const box = new THREE.Box3().setFromObject(object);
                const size = box.getSize(new THREE.Vector3());
                object.position.sub(box.getCenter(new THREE.Vector3()));
                const holder = new THREE.Group();
                holder.add(object);
                holder.scale.setScalar(treasure.size / Math.max(size.x, size.y, size.z, 1e-4));
                holder.traverse((child) => {
                    if (!(child instanceof THREE.Mesh)) return;
                    child.material = (child.material as THREE.Material).clone();
                    BendService.applyBend(child.material as THREE.Material);
                });
                this.treasureModels.set(treasure.id, holder);
            }).catch((error) => console.warn('[MowScene] treasure model', treasure.model, error));
        }
    }

    /**
     * The only way cut grass comes back: the player is stuck. Checked every STUCK_CHECK_SEC — the open districts not
     * restored yet hold nothing their mower can cut (or chew), and the next mower costs more than their money plus the
     * bag sold. Then the newest such district grows back grass their mower cuts at once, enough clippings to earn the
     * shortfall (x RELIEF_MARGIN), over about RELIEF_SEC, and the HUD says so. Otherwise nothing ever grows back.
     */
    private updateRelief(delta: number): void {
        this.updateRegrow(delta);
        const relief = this.relief;
        if (relief.clippings > 0) {
            relief.carry += relief.rate * delta;
            const cells = Math.floor(relief.carry);
            if (cells <= 0) return;
            relief.carry -= cells;
            const grown = this.grass.regrow(relief.district, cells, MowProgress.power);
            // Nothing left to grow back there: done.
            relief.clippings = grown > 0 ? relief.clippings - grown : 0;
            return;
        }
        this.stuckCheck -= delta;
        if (this.stuckCheck > 0) return;
        this.stuckCheck = STUCK_CHECK_SEC;
        const next = MowProgress.nextTool;
        if (!next) return;
        // (The farm test's pads take the bag at its value plus the money carried.)
        const farm = !!farmTest();
        const open = MOW.districts.map((_, d) => d).filter((d) => this.town.isOpen(d) && !MowProgress.isRestored(MOW.districts[d].id));
        const regrowIn = open[open.length - 1] ?? 0;
        const perClipping = (farm ? worthPerClipping(regrowIn) : MOW.clippingPrice) * (1 + MowProgress.moneyBonus);
        const shortfall = farm ? UpgradePads.left('tool') - MowProgress.pourable
            : next.price - MowProgress.money - Math.round(MowProgress.clippings * MOW.clippingPrice * (1 + MowProgress.moneyBonus));
        if (shortfall <= 0) return;
        if (!open.length || open.some((d) => this.grass.cuttableLeft(d, MowProgress.power, 1) > 0)) return;
        // Stuck. Clippings to grow, and a pace (cells a second) that gets them back in about RELIEF_SEC.
        const clippings = Math.ceil((shortfall / perClipping) * RELIEF_MARGIN);
        const cuttable = MOW.grass.filter((g) => g.resistance <= MowProgress.power);
        const perCell = cuttable.length ? cuttable.reduce((sum, g) => sum + g.value, 0) / cuttable.length : 1;
        this.relief = { district: open[open.length - 1], clippings, rate: Math.max(RELIEF_MIN_RATE, clippings / perCell / RELIEF_SEC), carry: 0 };
        this.hud.say(t('grassRegrows'), 0x9cff9c);
    }

    /**
     * The farm test: every TOWN.farm.regrow.everySec of play, each restored area grows `share` of its grass back (at its
     * own value): a field worth coming back to, never the whole thing (cleaning up stays cleaning up).
     */
    private updateRegrow(delta: number): void {
        const regrow = farmTest()?.regrow;
        if (!regrow || !MowProgress.regrowDue(delta, regrow.everySec)) return;
        let grown = 0;
        MOW.districts.forEach((district, d) => {
            if (MowProgress.isRestored(district.id)) grown += this.grass.regrowShare(d, regrow.share);
        });
        if (grown > 0) this.hud.say(t('grassRegrows'), 0x9cff9c);
    }

    /**
     * The bar at the top, and a pop each time the section shown passes another quarter (25 / 50 / 75%); and the town
     * map: every section's share, which are open / restored, the one being worked on, and the player's dot.
     */
    private updateDistrictBar(): void {
        const restoredFlags = MOW.districts.map((district) => MowProgress.isRestored(district.id));
        const openFlags = MOW.districts.map((_, i) => this.town.isOpen(i));
        const shares = MOW.districts.map((_, i) => (restoredFlags[i] ? 1 : openFlags[i] ? this.grass.progress(i) : 0));
        const working = MOW.districts.findIndex((_, i) => openFlags[i] && !restoredFlags[i]);
        this.hud.setTownMap(shares, openFlags, restoredFlags, working);
        this.hud.setMapStations(this.town.stationsOut('atm'), this.town.stationsOut('wardrobe'));
        const at = this.player.transform.position;
        this.hud.setMapPlayer(at.x, at.z);

        const d = this.currentDistrict();
        const restored = MowProgress.isRestored(MOW.districts[d].id);
        const share = restored ? 1 : this.grass.progress(d);
        this.hud.setDistrict(d, share);
        const quarter = Math.min(3, Math.floor(share * 4));
        if (restored || !this.town.isOpen(d) || quarter <= this.milestones[d]) return;
        this.milestones[d] = quarter;
        this.hud.milestone(quarter * 25);
        MowAudio.play('quest');
    }

    /** A district at its goal: the stragglers go, it brightens and blooms, its bonus is paid, the next one opens. */
    private checkRestoration(): void {
        MOW.districts.forEach((district, d) => {
            if (!this.town.isOpen(d) || MowProgress.isRestored(district.id)) return;
            if (this.grass.progress(d) < district.completeAt) return;
            // Its bushes, trees and rocks too (the blades it takes are the gate: README_PROGRESSION.md). Said once.
            const standing = this.growth?.standingIn(d) ?? 0;
            if (standing > 0) {
                if (!this.growthTold.has(d)) {
                    this.growthTold.add(d);
                    this.hud.say(`${standing} MORE TO CLEAR: BUSHES, TREES, ROCKS`, 0xffd9a8);
                }
                return;
            }
            // Nothing is lost with the stragglers: treasures still hidden there pop out too.
            for (const { treasure, at } of this.grass.takeTreasures(d)) this.findTreasure(treasure, at);
            this.grass.cutAll(d);
            this.growth?.clearSection(d, true);
            MowProgress.grassChanged();
            this.grass.setRestored(d);
            this.town.bloom(flowerSpots(district, (x, z) => this.grass.isLawn(x, z, d)), true);
            MowProgress.restore(district.id, district.bonus);
            this.town.releasePen(d);
            GameAnalytics.districtRestored(district.id);
            if (d === 0 && CITY.keepGear) GameAnalytics.tutorialStep('yard-restored');
            if (district.id === 'park') GameAnalytics.tutorialStep('park-restored');
            const goal = goalSection();
            if (goal === district) this.hud.goalDone();
            else if (goal?.opensAfter) {
                const count = goalCount((id) => MowProgress.isRestored(id));
                if (count <= goal.opensAfter) {
                    GameAnalytics.goalProgress(count);
                    gsap.delayedCall(Math.max(0, CELEBRATION_SEC - GOAL_LOCK_LEAD_SEC), () => {
                        if (this.sceneDestroyed) return;
                        this.hud.goalStep();
                        MowAudio.play('quest');
                        MowAudio.play('sparkle');
                    });
                }
            }
            // One thing at a time: the banner, a cheer, a puff of confetti; a level gained with it and what opens come after.
            MowAudio.play('cheer');
            this.hud.celebrate(names.district(district).toUpperCase(), district.bonus, d);
            gsap.delayedCall(CELEBRATION_SEC + INTERSTITIAL_DELAY.area, () => {
                if (!this.sceneDestroyed && this.adsFromLevel()) void Interstitial.show('area', district.id);
            });
            MowAudio.play('complete');
            this.giveXp(farmTest()?.levels.xp.areaRestored ?? 0);
            for (let i = 0; i < 4; i++) {
                const at = new THREE.Vector3(district.x + (Math.random() - 0.5) * district.width, 0.5, district.z + (Math.random() - 0.5) * district.depth);
                this.effects.smoke(at, 3, 1, new THREE.Color(0xfff2a0), 0.8);
            }
            const player = this.player.transform.position;
            CONFETTI.forEach((color) => this.effects.burst(new THREE.Vector3(player.x + (Math.random() - 0.5) * 3, 0, player.z + (Math.random() - 0.5) * 3), color, 3, 4));
            // Whatever this opens: the next area, or (its part done) every area of the next part at once.
            this.openSections(CELEBRATION_SEC + 0.2);
            // The goal (or, a city without one, the last one): the city's done (its next unlocked), told after its celebration
            // — the tutorial's with the cities panel (only on from there), a city's with NEW CITY AVAILABLE over the town
            // icon (play on, go when ready).
            if (!farmTest() && (goal ? goal === district : MOW.districts.every((other) => MowProgress.isRestored(other.id)))) {
                MowProgress.completeCity();
                GameAnalytics.cityCompleted(CITY.id);
                gsap.delayedCall(CELEBRATION_SEC + 0.4, () => {
                    if (this.sceneDestroyed) return;
                    if (CITY.keepGear) this.hud.openCities('complete');
                    else this.showNewCity();
                });
            }
        });
    }

    /**
     * Opens every area now open by the rules (the part before restored, or its openLevel reached: sectionOpen()): its
     * fence sinks, and after `delay` (a celebration first) it's said, the camera gliding over to show it.
     */
    private openSections(delay: number): void {
        const opened = MOW.districts.map((_, e) => e).filter((e) => !this.town.isOpen(e)
            && sectionOpen(e, (id) => MowProgress.isRestored(id), (id) => MowProgress.areaBought(id), MowProgress.level));
        new Set(opened.filter((e) => MOW.districts[e].part).map((e) => MOW.districts[e].part!)).forEach((part) => GameAnalytics.partOpened(part));
        if (!opened.length) return;
        for (const e of opened) {
            this.town.unlock(e);
            this.fresh.add(e);
        }
        const nextDistrict = MOW.districts[opened[0]];
        const name = nextDistrict.part ? partName(nextDistrict.part) : names.district(nextDistrict);
        // The farm test shows every new area (the camera glides over and back), but not the first ones after the yard
        // (the start keeps its pace: said at once, while the banner's still up) nor one that says not to; elsewhere when
        // it asks.
        const quiet = opened.some((e) => MOW.districts[e].part === 'after-yard' || MOW.districts[e].onUnlock?.pan === false);
        gsap.delayedCall(farmTest() && quiet ? Math.min(delay, QUIET_UNLOCK_SEC) : delay, () => {
            if (this.sceneDestroyed) return;
            if (nextDistrict.onUnlock?.pan || (farmTest() && !quiet)) this.pan = { to: this.town.sectionCentre(nextDistrict), time: 0 };
            this.hud.say(t('districtUnlocked', { name: name.toUpperCase() }), 0x8fe3ff);
            // Uplifting: the victory fanfare with a shimmer (dig's "reveal" read as an error here); just the shimmer while an
            // area's being celebrated.
            if (!this.hud.celebrating) MowAudio.play('buyFanfare');
            MowAudio.play('sparkle');
        });
    }

    // ---------------------------------------------------------------- guide

    /** Where the arrows lead now (see the file's header), and the hand in the shop. */
    private updateGuide(delta: number): void {
        let target: THREE.Vector3 | null = null;
        let area: Box | undefined;
        let hint: ShopHint = null;
        if (this.firstBuy) {
            // The first purchases are on screen: nothing to lead to, the hand's on what to buy.
            this.hud.setShopHint(this.firstBuy);
            this.guide.update(delta, this.player.transform.position, null);
            return;
        }
        const atmAt = this.town.nearestAtm(this.player.transform.position);
        const next = MowProgress.nextTool;
        const firstUpgrade = MOW.upgrades.every((u) => MowProgress.upgradeLevel(u.id) === 0);
        // The first upgrade the guide points at is the bag (on the GEAR tab, where the shop opens).
        const capacity = MOW.upgrades.find((u) => u.id === 'capacity')!;
        const affordableUpgrade = MowProgress.money >= (MowProgress.upgradePrice(capacity) ?? Infinity) ? capacity : undefined;
        const here = this.player.transform.position;
        if (this.pads && (MowProgress.full || (MowProgress.toolLevel === 0 && MowProgress.pourable >= UpgradePads.left('tool')))) {
            // The farm test: a full bag -> the nearest pad with something left to buy; the first mower's grass in the
            // bag -> the mower pad.
            if (MowProgress.full) {
                // The nearest place to empty it: a pad with something left to buy, or an ATM (money).
                const pad = this.pads.nearest(here);
                const atm = atmAt?.clone() ?? null;
                target = !pad ? atm : !atm ? pad : here.distanceTo(pad) <= here.distanceTo(atm) ? pad : atm;
            } else {
                target = this.pads.nearest(here, 'tool');
            }
        } else if (this.pads && this.bladesWanted()) {
            // The area's grass is too tough for the blades, and the bag pays for the next ones: to the Blades station.
            target = this.pads.nearest(here, 'blades');
        } else if (this.pads) {
            // (No ATMs, no shop: the rest of the guide as usual.)
            target = this.guideOn();
            if (!target) {
                area = this.wanderArea();
                if (area) target = new THREE.Vector3(area.x, 0, area.z);
            }
        } else if (MowProgress.full) {
            target = atmAt;
        } else if (MowProgress.toolLevel === 0 && next && MowProgress.money >= next.price) {
            target = atmAt;
            hint = 'tool';
        } else if (MowProgress.toolLevel > 0 && firstUpgrade && affordableUpgrade) {
            target = atmAt;
            hint = 'capacity';
        } else if (this.fresh.size) {
            // The nearest of the newly opened areas.
            const p = this.player.transform.position;
            const d = [...this.fresh].sort((a, b) => Math.hypot(MOW.districts[a].x - p.x, MOW.districts[a].z - p.z) - Math.hypot(MOW.districts[b].x - p.x, MOW.districts[b].z - p.z))[0];
            const district = MOW.districts[d];
            target = new THREE.Vector3(district.x, 0, district.z + district.depth / 2 - 1.5);
        } else {
            area = this.wanderArea();
            if (area) target = new THREE.Vector3(area.x, 0, area.z);
        }
        this.hud.setShopHint(hint);
        // A city without the arrows (CityDef.guide: by then the player knows the way round), or (the farm test) a player
        // past the level the arrows guide to (LevelsDef.guideUntil).
        const guideUntil = farmTest()?.levels.guideUntil;
        if (CITY.guide === false || (guideUntil !== undefined && MowProgress.level > guideUntil)) target = null;
        this.guide.update(delta, this.player.transform.position, target, target ? area : undefined);
    }

    /**
     * Whether the area being worked on grows grass tougher than the cutting power (its `maxGrass`: the grid's areas get
     * one grass type tougher each, README_PROGRESSION.md) and the bag holds what the next blades take.
     */
    private bladesWanted(): boolean {
        const district = MOW.districts[this.currentDistrict()];
        const grass = district?.maxGrass ? MOW.grass.find((g) => g.id === district.maxGrass) : undefined;
        return !!grass && grass.resistance >= MowProgress.power && MowProgress.pourable >= UpgradePads.left('blades');
    }

    /** The guide's later steps (the first hat, a newly opened area), or null. */
    private guideOn(): THREE.Vector3 | null {
        // (No arrows to the wardrobe: it has no tutorial.)
        if (!this.fresh.size) return null;
        const p = this.player.transform.position;
        const d = [...this.fresh].sort((a, b) => Math.hypot(MOW.districts[a].x - p.x, MOW.districts[a].z - p.z) - Math.hypot(MOW.districts[b].x - p.x, MOW.districts[b].z - p.z))[0];
        const district = MOW.districts[d];
        return new THREE.Vector3(district.x, 0, district.z + district.depth / 2 - 1.5);
    }

    // ---------------------------------------------------------------- farm test

    /** The upgrade pads, the dens, the backpack and the level badge. */
    private buildFarm(): void {
        const farm = farmTest()!;
        // The farm goods' models (milk carton, cheese, strawberry, jam jar): drawn shapes stand in until they're in.
        void preloadFarmModels();
        const sectionOpenById = (id: string) => {
            const d = MOW.districts.findIndex((district) => district.id === id);
            return d < 0 || this.town.isOpen(d);
        };
        this.backpack = new Backpack(this.threeScene, this.player);
        this.pads = new UpgradePads(this.threeScene, farm.pads, sectionOpenById,
            (to) => this.pour(to), (kind, at) => this.padUpgraded(kind, at), (def, at) => this.padAppeared(def, at));
        this.areaUnlocks = new AreaUnlocks(this.threeScene, {
            restored: (id) => MowProgress.isRestored(id),
            onBought: (d) => this.areaBought(d),
            say: (text, color) => this.hud.say(text, color),
            pour: (to) => this.effects.toss(this.backpack?.top(new THREE.Vector3()) ?? this.player.pickupPoint(new THREE.Vector3()), to, new THREE.Color(0x5fc85a), 0, () => MowAudio.play('coins'), farmItem('cash')),
        });
        const xp = farm.levels.xp;
        for (const den of farm.dens) {
            this.dens.push(new ChickenDen(this.threeScene, den, farm.eggs, MowProgress.denFound(den.id), {
                effects: this.effects,
                carryPoint: () => (this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3())),
                say: (text, color) => this.hud.say(text, color),
                xp: (kind) => this.giveXp(xp[kind]),
                // Its level reached: the camera glides over to show it opening, then back to the player.
                showUnlock: (at) => {
                    this.pan = { to: at.clone(), time: 0 };
                    return PAN.delay + PAN.glide;
                },
            }, farm.trucks, farm.truckPath));
        }
        if (farm.cowDen) {
            this.dens.push(new CowDen(this.threeScene, farm.cowDen, MowProgress.denFound(farm.cowDen.id), {
                effects: this.effects,
                carryPoint: () => (this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3())),
                say: (text, color) => this.hud.say(text, color),
                xp: (kind) => this.giveXp(xp[kind]),
                showUnlock: (at) => {
                    this.pan = { to: at.clone(), time: 0 };
                    return PAN.delay + PAN.glide;
                },
            }));
        }
        for (const def of farm.cropFarms ?? []) {
            this.dens.push(new CropFarm(this.threeScene, def, MowProgress.denFound(def.id), {
                effects: this.effects,
                carryPoint: () => (this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3())),
                say: (text, color) => this.hud.say(text, color),
                xp: (kind) => this.giveXp(xp[kind]),
            }));
        }
        // A den below its level: its boarded gate keeps the player out (until the level: updateFarm()).
        for (const den of this.dens) {
            if (!den.levelLocked) continue;
            const box = den.gateBox();
            this.town.extraSolids.push(box);
            this.denGates.set(den, box);
        }
        this.levelBadge = new LevelBadge();
        this.game.uiLayer.addChild(this.levelBadge);
        this.sellX2 = new SellX2Button(() => void this.sellDouble());
        // Behind the HUD (its panels open over it).
        this.game.uiLayer.addChildAt(this.sellX2, this.game.uiLayer.getChildIndex(this.hud));
        this.tractorOffer = new TractorOffer(() => void this.takeTractorOffer());
        this.game.uiLayer.addChildAt(this.tractorOffer, this.game.uiLayer.getChildIndex(this.hud));
        this.lockedChestButton = new LockedChestButton(() => this.showLockedChest());
        this.lockedChestPanel = new LockedChestPanel(() => void this.openLockedChest(), () => this.lockedChestPanel?.hide());
        this.edgeArrow = new EdgeArrow();
        this.game.uiLayer.addChildAt(this.edgeArrow, this.game.uiLayer.getChildIndex(this.hud));
        this.game.uiLayer.addChildAt(this.lockedChestButton, this.game.uiLayer.getChildIndex(this.hud));
        this.game.uiLayer.addChild(this.lockedChestPanel);
        // The wheel of fortune (its art first): its button on the right, its window over everything.
        void Promise.all([LuckyWheel.load(), RewardChest.load()]).then(() => {
            if (this.sceneDestroyed) return;
            this.fortune = new FortuneWheel((prize) => this.fortunePrize(prize), () => this.hud.panelOpen || this.hud.celebrating || !!this.lockedChestPanel?.visible, {
                at: () => this.hud.moneyPoint(),
                hold: (amount) => this.hud.holdSale(amount),
                release: (amount) => this.hud.releaseSale(amount),
            });
            this.game.uiLayer.addChild(this.fortune);
        });
        this.hud.setUnderLevel(true);
        MowProgress.levelUpListeners.push(this.onLevelUp);
        this.resize();
    }

    /** XP for the farm test (nothing elsewhere). */
    private giveXp(amount: number): void {
        if (farmTest()) MowProgress.addXp(amount);
    }

    /** Mowing earns XP: a point per `clippingsPerXp` clippings. */
    private mowXp(clippings: number): void {
        const per = farmTest()?.levels.xp.clippingsPerXp;
        if (!per) return;
        this.mowedForXp += clippings;
        const points = Math.floor(this.mowedForXp / per);
        if (points <= 0) return;
        this.mowedForXp -= points * per;
        this.giveXp(points);
    }

    /** A new level: said big, a fanfare, confetti round the player. */
    private readonly onLevelUp = (level: number): void => {
        if (this.sceneDestroyed) return;
        GameAnalytics.levelReached(level);
        // With an area done: its banner's enough (the level badge shows it), and what opens is shown after it.
        if (this.hud.celebrating) {
            this.openSections(CELEBRATION_SEC + 0.2);
            return;
        }
        MowAudio.play('buyFanfare');
        MowAudio.play('cheer');
        this.hud.say(`LEVEL ${level}!`, 0xffe27a);
        // (A natural pause: an interstitial once the fanfare's had its moment.)
        gsap.delayedCall(INTERSTITIAL_DELAY.level, () => {
            if (!this.sceneDestroyed && this.adsFromLevel()) void Interstitial.show('level', `${level}`);
        });
        const at = this.player.transform.position;
        this.effects.floatText(at.clone().setY(2.6), `LEVEL ${level}!`, '#ffe27a');
        CONFETTI.forEach((color) => this.effects.burst(new THREE.Vector3(at.x, 0.2, at.z), color, 6, 5));
        // An area opening at this level (openLevel) opens now, shown after the level's own fanfare.
        this.openSections(1.2);
    };

    /**
     * Where the mower's used (the tractor ridden, a walked mower pushed): over an open area that still has grass to
     * cut (not restored, or grown back), a margin past its edge so crossing between two areas doesn't hop off and on;
     * never in a den or a no-mower area. Everywhere else (restored lawns, the harbour, paths, decks) the player walks.
     */
    private mowableAt(x: number, z: number): boolean {
        if (this.inDen(x, z) || this.inFootArea(x, z)) return false;
        // (A walked mower stays in the hands: only a driven one is left behind where there's nothing to cut.)
        if (!farmTest() || !MowProgress.tool.ride) return true;
        return this.nearGrass;
    }

    /** Whether there's grass to mow near the player (refreshNearGrass(): with the mower out, a bit further). */
    private nearGrass = true;
    private nearGrassTimer = 0;

    /**
     * A few times a second: is there grass (or a bush, tree, rock) the mower can cut near the player? With the mower out
     * it stays out while some is within NEAR_GRASS.keep past its reach; on foot it comes out once some is within its
     * reach (+ NEAR_GRASS.take): a gap between the two so it doesn't flicker at the edge. Only cells near the player are
     * looked at (GrassField.mowableNear).
     */
    private refreshNearGrass(delta: number): void {
        if (!farmTest()) return;
        this.nearGrassTimer -= delta;
        if (this.nearGrassTimer > 0) return;
        this.nearGrassTimer = NEAR_GRASS.everySec;
        const at = this.player.transform.position;
        const power = MowProgress.power;
        const reach = MowProgress.width / 2 + (MowProgress.tool.ride ? MOW.tractor.cutAhead * (MowProgress.tool.rideScale ?? 1) : 1);
        const radius = reach + (this.nearGrass ? NEAR_GRASS.keep : NEAR_GRASS.take);
        const open = (d: number) => this.town.isOpen(d);
        this.nearGrass = this.grass.mowableNear(at.x, at.z, radius, power, open) || !!this.growth?.mowableNear(at.x, at.z, radius, power, open);
    }

    /** The first station is out (the Push Mower can be paid): said, with a fanfare, a puff and confetti where it stands. */
    private padAppeared(def: UpgradePadDef, at: THREE.Vector3): void {
        if (!def.appearsWhenFull || MowProgress.toolLevel > 0) return;
        const next = MowProgress.nextTool;
        if (!next) return;
        this.hud.say(`${names.tool(next).toUpperCase()} READY!`, 0xffe27a);
        MowAudio.play('quest');
        MowAudio.play('sparkle');
        this.effects.smoke(at.clone().setY(0.6), 8, 1, new THREE.Color(0xfff2a0), 0.8);
        CONFETTI.forEach((color) => this.effects.burst(at.clone().setY(0.4), color, 4, 4));
    }

    /** The arrow at the screen's edge to the first station, while it waits out of view. */
    private updateEdgeArrow(): void {
        const arrow = this.edgeArrow;
        const screen = Game.overlayScreenData;
        if (!arrow || !screen) return;
        const at = this.pads?.firstStation() ?? null;
        const area = { x: screen.topLeft.x, y: screen.topLeft.y, width: screen.width, height: screen.height };
        if (!at) {
            arrow.point(null, area);
            return;
        }
        const seen = at.project(this.threeCamera);
        const view = Game.renderer.screen;
        // (Behind the camera the projection is mirrored.)
        const side = seen.z > 1 ? -1 : 1;
        arrow.point(this.game.uiLayer.toLocal(new PIXI.Point(((seen.x * side + 1) / 2) * view.width, ((1 - seen.y * side) / 2) * view.height)), area);
    }

    /** Whether (x, z) is inside a den (on foot there). */
    private inDen(x: number, z: number): boolean {
        return this.dens.some((den) => den.inside(x, z));
    }

    /** In one of the level's no-mower areas (TownLevel.footAreas: the mower's parked there, as in a den). */
    private inFootArea(x: number, z: number): boolean {
        return (TOWN.footAreas ?? []).some((a) => Math.abs(x - a.x) <= a.width / 2 && Math.abs(z - a.z) <= a.depth / 2);
    }

    /** An area's unlock square paid in full: it opens (its fence goes, the camera may pan), with a fanfare. */
    private areaBought(d: number): void {
        const district = MOW.districts[d];
        if (!this.town.isOpen(d)) this.town.unlock(d);
        this.fresh.add(d);
        MowAudio.play('buyFanfare');
        MowAudio.play('sparkle');
        this.hud.say(t('districtUnlocked', { name: names.district(district).toUpperCase() }), 0x8fe3ff);
        if (district.onUnlock?.pan) this.pan = { to: this.town.sectionCentre(district), time: 0 };
        this.giveXp(farmTest()?.levels.xp.upgrade ?? 0);
    }

    /** Each frame: the backpack follows the player, the dens run, a den mowed up to opens, the mower parks in a den. */
    private updateFarm(delta: number): void {
        if (!this.pads) return;
        const position = this.player.transform.position;
        const fill = MowProgress.capacity > 0 ? MowProgress.clippings / MowProgress.capacity : 0;
        const goods = MowProgress.goods;
        this.backpack?.update(delta, fill, goods.eggs, goods.trays, playerScale(), this.player.riding, MowProgress.tool.rideScale ?? 1, goods.goldTrays ?? 0,
            { milk: goods.milk ?? 0, butter: goods.butter ?? 0, cheese: goods.cheese ?? 0 }, MowProgress.carriedCrops);
        const level = MowProgress.levelFor(MowProgress.xp);
        this.levelBadge?.set(level.level, level.into, level.need);
        // SELL x2: while the bag's full, from the Lawn Tractor on (the first upgrades come first), not during its video.
        this.sellX2?.setShown(MowProgress.full && MowProgress.toolLevel >= SELL_X2_TOOL_LEVEL && !this.sellX2Busy,
            MowProgress.freeSellsLeft > 0, MowProgress.firstFreeSell);
        this.lockedChestButton?.setWaiting(MowProgress.lockedChests.length);
        this.updateEdgeArrow();
        // A pad visit counts as a sale: the first wardrobe pops in after one (appearsAfterSales).
        this.town.revealStations();
        for (const den of this.dens) {
            den.update(delta, position);
            // Its boarded gate (below its level) keeps the player out; at the level it's gone.
            const box = this.denGates.get(den);
            if (box && !den.levelLocked) {
                this.town.extraSolids.splice(this.town.extraSolids.indexOf(box) >>> 0, 1);
                this.denGates.delete(den);
            }
            if (!den.isOpen && den.reached(position.x, position.z)) this.denFound(den);
        }
        // Walking into a den with grass in the bag: it's turned into money there and then.
        const inDen = this.inDen(position.x, position.z);
        if (inDen && !this.wasInDen && MowProgress.clippings > 0) this.sellInto(position.clone().setY(1.2));
        this.wasInDen = inDen;
        // On foot off the mowable ground (mowableAt(): the tractor follows the same rule).
        const onFoot = !this.mowableAt(position.x, position.z);
        if (onFoot !== this.player.onFoot) {
            this.player.onFoot = onFoot;
            // A puff where the mower is left (or picked up again).
            this.effects.smoke(this.player.cutPoint(new THREE.Vector3()).setY(0.3), 4, 0.6, new THREE.Color(0xffffff), 0.6);
            MowAudio.play('whoosh');
        }
    }

    /** The tractor's skins offered while driving it, once its menu's there (TRACTOR_OFFER): a paint, then a part, and so on, one at a time. */
    private updateTractorOffer(delta: number): void {
        const card = this.tractorOffer;
        if (!card || this.tractorOfferBusy || !Gameplay.active || !this.hud.tractorMenu) return;
        const offered = card.offered;
        // Got meanwhile (in the tractor's panel): not offered any more.
        if (offered && MowProgress.ownsTractor(offered.kind, offered.item)) this.tractorOfferTimer = 0;
        else if (this.hud.panelOpen || (!offered && !this.tractor.isRiding)) return;
        this.tractorOfferTimer -= delta;
        if (this.tractorOfferTimer > 0) return;
        const gift = MowProgress.tractorGift();
        if (offered) {
            // (A gift waits for them.)
            if (offered.item === gift?.item) return;
            card.hide();
            this.tractorOfferTimer = offered.item.free ? TRACTOR_OFFER.afterGift : TRACTOR_OFFER.wait;
            return;
        }
        if (gift) {
            card.offer(gift.kind, gift.item);
            GameAnalytics.tractorOffer(gift.kind, gift.item.id, 'visible');
            return;
        }
        const first = this.tractorOfferKind;
        const other: TractorKind = first === 'paints' ? 'parts' : 'paints';
        this.tractorOfferKind = other;
        this.tractorOfferTimer = TRACTOR_OFFER.stays;
        for (const kind of [first, other]) {
            const item = MowProgress.tractorToOffer(kind);
            if (!item) continue;
            card.offer(kind, item);
            GameAnalytics.tractorOffer(kind, item.id, 'visible');
            return;
        }
    }

    /** The offered skin tapped: its video, then it's the player's and on the tractor. */
    private async takeTractorOffer(): Promise<void> {
        const offered = this.tractorOffer?.offered;
        if (!offered || this.tractorOfferBusy) return;
        const { kind, item } = offered;
        this.tractorOfferBusy = true;
        GameAnalytics.tractorOffer(kind, item.id, 'interact');
        const watched = !!item.free || (await watchRewardedVideo(`tractor ${item.id}`));
        this.tractorOfferBusy = false;
        if (this.sceneDestroyed) return;
        GameAnalytics.tractorOffer(kind, item.id, item.free ? 'gift' : watched ? 'unlocked' : 'no-video');
        if (!watched) {
            this.hud.say('NO VIDEO RIGHT NOW', 0xff9a8a);
            return;
        }
        this.tractorOffer?.hide();
        this.tractorOfferTimer = item.free ? TRACTOR_OFFER.afterGift : TRACTOR_OFFER.wait;
        MowProgress.unlockTractor(kind, item);
        this.hud.say(`${item.name.toUpperCase()} UNLOCKED!`, 0x9cff9c);
        MowAudio.play('buyStar');
        MowAudio.play('buyFanfare');
        const at = this.player.transform.position.clone().setY(1);
        CONFETTI.forEach((color) => this.effects.burst(at.clone(), color, 5, 5));
        for (let i = 0; i < 12; i++) {
            this.effects.sparkle(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2)), new THREE.Color(0xfff2a0), 0.5);
        }
    }

    /**
     * SELL x2: the whole bag sold right here at double. The first MowProgress.freeSellsLeft are free; after that a
     * rewarded video first (gameplay stops for it). A closed or failed video sells nothing; the button comes back.
     */
    private async sellDouble(): Promise<void> {
        if (this.sellX2Busy || MowProgress.clippings <= 0) return;
        if (MowProgress.freeSellsLeft > 0) {
            GameAnalytics.sellDouble('free');
            MowProgress.useFreeSell();
            this.sellHere(2);
            return;
        }
        this.sellX2Busy = true;
        let watched = true;
        if (PlatformHandler.ENABLE_VIDEO_ADS) {
            try {
                Gameplay.stop();
                watched = (await PlatformHandler.instance.platform.showRewardedVideo()) !== false;
            } catch (error) {
                console.warn('[MowScene] SELL x2 rewarded video failed', error);
                watched = false;
            }
        }
        this.sellX2Busy = false;
        if (this.sceneDestroyed) return;
        GameAnalytics.sellDouble(watched ? 'video' : 'no-video');
        if (watched) this.sellHere(2);
        else this.hud.say('NO VIDEO RIGHT NOW', 0xff9a8a);
    }

    /** The chest panel for the first waiting chest. */
    private showLockedChest(): void {
        const chest = MowProgress.lockedChests[0];
        if (chest) this.lockedChestPanel?.show(Math.round(chest.reward * (1 + MowProgress.moneyBonus) * (1 + MowProgress.prestige)));
    }

    /**
     * OPEN on the chest panel: a rewarded video first (gameplay stops for it); watched, the chest pays (coins, the
     * money counts up) and the next one shows, if any. A closed or failed video opens nothing.
     */
    private async openLockedChest(): Promise<void> {
        if (this.chestBusy || !MowProgress.lockedChests.length) return;
        this.chestBusy = true;
        this.lockedChestPanel?.setBusy(true);
        let watched = true;
        if (PlatformHandler.ENABLE_VIDEO_ADS) {
            try {
                Gameplay.stop();
                watched = (await PlatformHandler.instance.platform.showRewardedVideo()) !== false;
            } catch (error) {
                console.warn('[MowScene] locked chest rewarded video failed', error);
                watched = false;
            }
        }
        this.chestBusy = false;
        if (this.sceneDestroyed) return;
        this.lockedChestPanel?.setBusy(false);
        const chestId = MowProgress.lockedChests[0]?.id ?? 'chest';
        if (!watched) {
            GameAnalytics.chest('no-video', chestId);
            this.hud.say('NO VIDEO RIGHT NOW', 0xff9a8a);
            return;
        }
        GameAnalytics.chest('opened', chestId);
        const paid = MowProgress.openLockedChest();
        // The chest bursts (the panel), then its cash rains in round the player and flies into their backpack.
        this.lockedChestPanel?.playOpen(() => {
            if (this.sceneDestroyed) return;
            if (MowProgress.lockedChests.length) this.showLockedChest();
            else this.lockedChestPanel?.hide();
            this.cashToPlayer(paid);
        });
    }

    /** A wheel of fortune's prize, shown: its cash flying in, or the power-up's level said with a fanfare. */
    private fortunePrize(prize: FortunePrize): void {
        if ('cash' in prize) {
            this.cashToPlayer(prize.cash, prize.words ?? 'LUCKY WHEEL!');
            return;
        }
        if (prize.levels <= 0) return;
        this.hud.say(`${names.upgrade(prize.boost).toUpperCase()} +${prize.levels} LV!`, 0x9cff9c);
        MowAudio.play('buyFanfare');
        MowAudio.play('cheer');
        this.onBought();
    }

    /** Interstitials only once the player's this far in (the first minutes left alone). */
    private adsFromLevel(): boolean {
        return MowProgress.level >= INTERSTITIAL_FROM.level;
    }

    /** A window closed (the shop, the wardrobe, the map, the wheel, a chest...): an interstitial. */
    private updateInterstitials(): void {
        const now = this.hud.openPanel ?? (this.fortune?.open ? 'wheel' : this.lockedChestPanel?.visible ? 'chest' : null);
        if (this.lastWindow && !now && this.adsFromLevel()) void Interstitial.show('close', this.lastWindow);
        this.lastWindow = now;
    }

    /** Cash raining in round the player and flying into them (a chest's money), then what it was worth. */
    private cashToPlayer(paid: number, words = 'CHEST OPENED!'): void {
        const at = this.player.transform.position;
        const into = this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3());
        for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
            const r = 2.2 + Math.random() * 1.4;
            const from = new THREE.Vector3(at.x + Math.cos(a) * r, 2.2 + Math.random() * 1.6, at.z + Math.sin(a) * r);
            this.effects.toss(from, into, new THREE.Color(0x5fc85a), i * 0.04, () => MowAudio.play('coins'), farmItem('cash'));
        }
        gsap.delayedCall(0.9, () => {
            if (this.sceneDestroyed) return;
            const now = this.player.transform.position;
            this.effects.floatText(now.clone().setY(2.6), `+${shortMoney(paid)}`, '#ffe27a');
            CONFETTI.forEach((color) => this.effects.burst(new THREE.Vector3(now.x, 0.3, now.z), color, 6, 5));
            this.hud.say(`${words} +${shortMoney(paid)}`, 0x9cff9c);
            MowAudio.play('cheer');
        });
    }

    /** The bag sold where the player stands, at `multiplier`: bales fly up off the backpack, the money counts up. */
    private sellHere(multiplier: number): void {
        const earned = MowProgress.sell(multiplier);
        if (earned <= 0) return;
        GameAnalytics.sold(MowProgress.timesSold);
        const from = this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3());
        for (let k = 0; k < 10; k++) {
            const bale = farmItem('bale');
            bale.scale.setScalar(0.8 * playerScale());
            const up = from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 1.5, (Math.random() - 0.5) * 2));
            this.effects.toss(from, up, CLIPPING_COLOR, k * 0.05, () => MowAudio.play('coins'), bale);
        }
        this.effects.floatText(from.clone().setY(from.y + 2), `+${shortMoney(earned)}`, '#ffe27a');
        this.hud.say(`SOLD x${multiplier}! +${shortMoney(earned)}`, 0x9cff9c);
        MowAudio.play('buyCash');
        this.town.revealStations();
    }

    /** A bale's worth of grass flies from the backpack onto a pad's stand. */
    private pour(to: THREE.Vector3): void {
        const from = this.backpack ? this.backpack.top(new THREE.Vector3()) : this.player.pickupPoint(new THREE.Vector3());
        const bale = farmItem('bale');
        bale.scale.setScalar(0.8 * playerScale());
        this.effects.toss(from, to, CLIPPING_COLOR, 0, () => {
            const now = performance.now();
            if (now - this.pourSoundAt < 110) return;
            this.pourSoundAt = now;
            MowAudio.play('item');
        }, bale);
        GameAnalytics.tutorialStep('sell');
    }

    /** A pad paid in full: the upgrade's in, with a fanfare over its stand. */
    private padUpgraded(kind: PadKind, at: THREE.Vector3): void {
        MowAudio.play('buyFanfare');
        MowAudio.play('buyShine');
        const text = kind === 'tool' ? `${MowProgress.tool.name.toUpperCase()}!` : kind === 'blades' ? 'SHARPER BLADES!' : 'BIGGER BAG!';
        this.effects.floatText(at.clone().setY(at.y + 2.2), text, '#ffe27a');
        this.hud.say(text, 0x9cff9c);
        this.effects.smoke(at.clone(), 8, 1, new THREE.Color(0xfff2a0), 0.8);
        CONFETTI.forEach((color) => this.effects.burst(at.clone(), color, 5, 5));
        this.onBought();
        if (kind === 'tool') GameAnalytics.toolBought(MowProgress.toolLevel, MowProgress.tool.id);
        else GameAnalytics.upgradeBought(kind, MowProgress.upgradeLevel(kind));
        this.giveXp(farmTest()?.levels.xp.upgrade ?? 0);
        // Things waiting on a sale (the first wardrobe) come out now.
        this.town.revealStations();
    }

    /** Mowed up to a den's gate: it opens, with a fanfare. */
    private denFound(den: ChickenDen | CowDen | CropFarm): void {
        den.open();
        this.town.revealStations();
        if (!MowProgress.findDen(den.def.id)) return;
        GameAnalytics.den(den.def.id, 'found');
        this.giveXp(farmTest()?.levels.xp.denFound ?? 0);
        MowAudio.play('buyFanfare');
        MowAudio.play('sparkle');
        MowAudio.play('cheer');
        const gate = den.gate(new THREE.Vector3());
        const name = `${den.def.name.toUpperCase()} FOUND!`;
        this.effects.floatText(gate.clone().setY(3.2), name, '#9cff6a');
        this.hud.say(name, 0x9cff6a);
        for (let wave = 0; wave < 3; wave++) {
            gsap.delayedCall(wave * 0.2, () => {
                if (this.sceneDestroyed) return;
                CONFETTI.forEach((color) => this.effects.burst(new THREE.Vector3(gate.x + (Math.random() - 0.5) * 4, 0, gate.z - Math.random() * 3), color, 4, 5));
            });
        }
    }

    /**
     * The section being worked on (the first open one not restored), as the arrows' goal while the player has wandered
     * off from it (WANDER); undefined when they're there, or all is restored.
     */
    private wanderArea(): Box | undefined {
        // The nearest open area not restored yet (a part's areas are open together: whichever is closest).
        const here = this.player.transform.position;
        const d = MOW.districts.map((_, i) => i).filter((i) => this.town.isOpen(i) && !MowProgress.isRestored(MOW.districts[i].id))
            .sort((a, b) => Math.hypot(MOW.districts[a].x - here.x, MOW.districts[a].z - here.z) - Math.hypot(MOW.districts[b].x - here.x, MOW.districts[b].z - here.z))[0] ?? -1;
        if (d < 0) {
            this.wandering = false;
            return undefined;
        }
        const district = MOW.districts[d];
        const p = this.player.transform.position;
        const outX = Math.max(0, Math.abs(p.x - district.x) - district.width / 2);
        const outZ = Math.max(0, Math.abs(p.z - district.z) - district.depth / 2);
        const away = Math.hypot(outX, outZ);
        if (away > WANDER.far) this.wandering = true;
        const inside = Math.abs(p.x - district.x) <= district.width / 2 - WANDER.back && Math.abs(p.z - district.z) <= district.depth / 2 - WANDER.back;
        if (inside) this.wandering = false;
        if (!this.wandering) return undefined;
        return { x: district.x, z: district.z, halfX: district.width / 2 - WANDER.inset, halfZ: district.depth / 2 - WANDER.inset };
    }

    // ---------------------------------------------------------------- lifecycle

    /** The next city is open (this one's done): NEW CITY AVAILABLE over the town icon. */
    private showNewCity(): void {
        const next = NEXT_CITY;
        if (!next || next.comingSoon || !MowProgress.cityUnlocked(next)) return;
        this.hud.setNewCity(!MowProgress.completedCities.includes(next.id) && !this.visited(next.id));
        if (MowProgress.once(`new-city-${next.id}`)) this.hud.say(t('newCityAvailable'), 0xffe27a);
    }

    /** Whether `city` has been played (it has a save). */
    private visited(city: string): boolean {
        return SaveStorage.getItem(`mow.save.${city}`) !== null;
    }

    /**
     * A city's PLAY (the cities panel): the screen transition covers the game (RadialTransition), the save moves there
     * (MowProgress.travel(): the city's config and save swapped in place), a fresh scene is built behind the cover, and
     * the cover opens on it.
     */
    private travel(city: CityDef): void {
        if (city.id === CITY.id) return;
        GameAnalytics.cityTravel(CITY.id, city.id);
        MowAudio.play('whoosh');
        // Numbered from the first real city (the tutorial isn't one).
        const index = CITIES.filter((other) => !other.keepGear).indexOf(city) + 1;
        const transition = new RadialTransition(this.game);
        void transition.cover(city.name.toUpperCase(), index > 0 ? t('cityNumber', { n: index }) : '').then(async () => {
            MowProgress.travel(city);
            await this.restart();
            await transition.reveal();
            transition.destroy();
        });
    }

    private readonly onFirstInput = (): void => {
        window.removeEventListener('pointerdown', this.onFirstInput, true);
        window.removeEventListener('keydown', this.onFirstInput, true);
        this.afterFirstInput();
        // Every city's first play (one travelled to mid-session too: the session's already started).
        GameAnalytics.cityStarted(CITY.id);
        // (Gameplay itself starts on the first move: updateGameplay().)
        this.inputSeen = true;
    };

    /** The first input happened (before it, nothing the player does moves them). */
    private inputSeen = false;
    /** Where the player was last frame (updateGameplay()); NaN: not yet. */
    private readonly gameplayLast = new THREE.Vector3(NaN, 0, 0);

    /**
     * The platform's gameplay: on with the player's first move (the session starts then), off while a panel that stops
     * play is open (MowHud: the map, Trophies, the language, the cities), on again with the next move once it's closed.
     */
    private updateGameplay(): void {
        const position = this.player.transform.position;
        const moved = Number.isFinite(this.gameplayLast.x) && this.gameplayLast.distanceToSquared(position) > GAMEPLAY_MOVE * GAMEPLAY_MOVE;
        this.gameplayLast.copy(position);
        if (Gameplay.active || !moved || !this.inputSeen || this.hud.playStopped) return;
        if (!Gameplay.started) GameAnalytics.sessionStart(MowProgress.once('first-session'));
        Gameplay.start();
    }

    /**
     * What waits for the first input, kept out of the initial download: the soundtrack, the ambience loops (SpatialAudio)
     * and the treasures' models (only needed when one is found). The browser lets audio start then anyway.
     */
    private afterFirstInput(): void {
        if (this.sceneDestroyed || this.spatial) return;
        this.spatial = new SpatialAudio();
        // (The music, over 2 MB, after the cut's sounds: they're what the first seconds are about.)
        void MowAudio.essentials().then(() => {
            if (!this.sceneDestroyed) MowAudio.startMusic();
        });
        this.loadTreasureModels();
    }

    public resize(): void {
        this.hud?.reposition();
        // The level: top-left, under the sound and language buttons.
        const screen = Game.overlayScreenData;
        // The player's level: at the very top, between the buttons and the money, as big as fits there (the area's bar
        // sits under it, smaller: MowHud).
        if (this.levelBadge && screen) {
        // SELL x2: bottom right, clear of the corner.
        if (this.sellX2 && screen) this.sellX2.position.set(screen.topLeft.x + screen.width - 108, screen.topLeft.y + screen.height - 112);
        // A tractor skin offered: over SELL x2.
        if (this.tractorOffer && screen) this.tractorOffer.position.set(screen.topLeft.x + screen.width - 100, screen.topLeft.y + screen.height - 310);
        // Locked chests: their button on the left under the corner; their panel over the whole screen.
        if (this.lockedChestButton && screen) this.lockedChestButton.position.set(screen.topLeft.x + 70, screen.topLeft.y + 330);
        if (this.lockedChestPanel && screen) {
            this.lockedChestPanel.position.set(screen.topLeft.x + screen.width / 2, screen.topLeft.y + screen.height / 2);
            this.lockedChestPanel.layout(screen.width, screen.height);
        }
            const slot = this.hud.levelSlot();
            const scale = Math.min(LEVEL_MAX_SCALE, (slot.right - slot.left) / LevelBadge.width);
            this.levelBadge.scale.set(scale);
            this.levelBadge.position.set((slot.left + slot.right) / 2 - (LevelBadge.width / 2 - LevelBadge.badgeHalf) * scale, slot.y + LEVEL_DROP);
            // The area's bar lines up under the level bar, as wide as it.
            const span = LevelBadge.barSpan;
            this.hud.alignUnderLevel({ left: this.levelBadge.x + span.from * scale, right: this.levelBadge.x + span.to * scale, y: this.levelBadge.y + span.y * scale, covered: span.covered });
        }
    }

    public destroy(): void {
        this.sceneDestroyed = true;
        window.removeEventListener('pointerdown', this.onFirstInput, true);
        window.removeEventListener('keydown', this.onFirstInput, true);
        MowProgress.saveNow();
        DebugOverlay.instance.removePanel('mow.progress');
        DebugOverlay.instance.removePanel('mow.upgrades');
        DebugOverlay.instance.removePanel('mow.sounds');
        DebugOverlay.instance.removePanel('mow.ads');
        Localization.onLocaleChange.remove(this.onLocaleChange, this);
        this.engine.stop();
        this.spatial?.destroy();
        this.hud?.destroy();
        this.guide?.destroy();
        this.effects?.destroy();
        this.beacons?.destroy();
        this.secrets?.destroy();
        this.locks?.destroy();
        this.traffic?.destroy();
        this.grass?.destroy();
        this.growth?.destroy();
        this.town?.destroy();
        this.tractor?.destroy();
        this.pads?.destroy();
        this.areaUnlocks?.destroy();
        this.dens.forEach((den) => den.destroy());
        this.backpack?.destroy();
        this.levelBadge?.destroy();
        this.sellX2?.destroy();
        this.tractorOffer?.destroy();
        this.edgeArrow?.destroy();
        this.lockedChestButton?.destroy();
        this.lockedChestPanel?.destroy();
        MowProgress.levelUpListeners.splice(MowProgress.levelUpListeners.indexOf(this.onLevelUp) >>> 0, 1);
        this.player?.destroy();
        super.destroy();
    }
}
