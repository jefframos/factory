// Eggs: a collection game on the character package (games/character, imported as lava does: nothing copied). The game
// type is picked by ?type= (simulator/variants/registry.ts; the dev panel's Game section switches): Launch is the first.
// Launch: throw a treat down the lane, an egg pops out where it lands and bounces home, it hatches into an animal that
// lives in a pen and earns coins; better treats (luck), training (power: reach, new biomes), more pens. The rules are
// in simulator/ (no 3D there), the world in game/world, the HUD in game/ui (Layer Lab parts, as lava's). Saves under
// eggs.<type>.v1.

import * as THREE from 'three';
import * as PIXI from 'pixi.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FreeController } from '../character/game/FreeController';
import { CameraRig } from '../character/game/CameraRig';
import { PhysicsWorld } from '../character/game/Physics';
import { PlayerInput } from '../character/game/PlayerInput';
import { PlayHud } from '../character/game/PlayHud';
import { MOVEMENT_INPUT, usesTouchControls } from '../character/game/Controls';
import { MoveSounds } from '../character/game/MoveSounds';
import { loadControlsAtlas } from '../character/customization/assets';
import { WardrobeParts } from '../character/customization/parts';
import { disposeObject } from '../character/packs/runtime';
import type { CharacterInstance, CharacterLook } from '../character/packs/types';
import { createCustomizationDemo } from '../character/game/CustomizationDemo';
import type { BodyChoice } from '../character/game/BodyChoice';
import type { CustomizationPopup } from '../character/customization/Popup';
import { createStoredEconomy } from '../character/economy/demo';
import blockPack from '../character/packs/block';
import PlatformHandler, { type AdMobConfig, type IapConfig } from 'core/platforms/PlatformHandler';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import { GameplaySession } from 'core/platforms/GameplaySession';
import HtmlLoader from 'core/loader/HtmlLoader';
import loaderConfig from './loader.config';
import { SaveStorage } from 'core/platforms/SaveStorage';
import { AudioChannels } from 'core/audio/AudioChannels';
import SoundManager from 'core/audio/SoundManager';
// (The shared lofi loop: tools/audio/render-lofi.mjs.)
import music from '../character/assets/audio/music-lofi.mp3?url';
/** Ms after the game is loaded before the music is fetched (it waits for the first tap too). */
const MUSIC_AFTER = 3000;
import click from '../character/assets/audio/click.ogg?url';
import jump from './assets/audio/jump.ogg?url';
import land from './assets/audio/land.ogg?url';
import whoosh from './assets/audio/whoosh.ogg?url';
import pop from './assets/audio/pop.ogg?url';
import coin from './assets/audio/coin.ogg?url';
import level from './assets/audio/level.ogg?url';
import win from './assets/audio/win.ogg?url';
import step0 from './assets/audio/step-0.ogg?url';
import step1 from './assets/audio/step-1.ogg?url';
import step2 from './assets/audio/step-2.ogg?url';
import step3 from './assets/audio/step-3.ogg?url';
import step4 from './assets/audio/step-4.ogg?url';
import platformConfig from './platforms.config.json';
import { ADS, ANIMALS, AURA_SHOP, BEND, CAMERA, EGGS_FX, FAKE_PLAYERS, GROUND, HATS, HUB, LAUNCH, RIVALS, RUN, SHOES, SPAWN, TRAINING, WIDE, auraSpeed, runSpeed, treatFor } from './game/EggsConfig';
import { Aura } from '../character/customization/Aura';
import { cosmeticThumbnail, type AuraId, type Cosmetic } from '../character/customization/catalog';
import { EggRun } from './game/EggRun';
import type { DrawIcon } from '../character/customization/StandShop';
import { thumbnailUrl } from '../character/customization/assets';
import { WingShop } from './game/WingShop';
import { randomLook } from '../character/customization/randomLook';
import type { Collider } from '../character/game/Physics';
import type { CharacterMetrics, HoldPose } from '../character/packs/types';
import type { BiomeStrip } from './game/world/World';
import { Followers } from './game/world/Followers';
import { FakePlayers } from './game/world/FakePlayers';
import { PlaytimeGifts } from './simulator/domain/Gifts';
import type { Creature } from './simulator/domain/Sanctuary';
import { seeded } from './simulator/domain/resolve';
import type { Appearance, Rarity, Size } from './simulator/config/balance';
import { formatBalance } from '../character/economy/WalletHud';
import { bendScene, updateBend } from './game/world/Bend';
import { World, foodMesh, loadFoods, loadNature, treadmillMesh } from './game/world/World';
import natureMoreUrl from './assets/models/nature-more.glb?url';
import { PenAnimals, Portraits, createAnimal, disposeEgg, eggMesh, preloadAnimal, updateLooks, type AnimalView } from './game/world/Animals';
import { eggDesignFor, eggTexture } from './game/world/EggDesign';
import { Launch } from './game/Launch';
import { EGG_PICTURE, RARITY_COLOR, TREADMILL_PICTURE, type StandLabel, type CardTab, type ShopCard, EggsUi, creatureName, formatIncome, type ActionKind, type Objective } from './game/ui/EggsUi';
import { disposeLabel, worldLabel } from './game/world/WorldLabel';
import { WalkHint } from './game/ui/WalkHint';
import { loadEggsAtlas } from './game/ui/atlas';
import { Session, saveKey } from './simulator/application/Session';
import { VARIANTS, chosenType } from './simulator/variants/registry';
import { RUN_PRESETS, carryFor, chosenRunPreset, eggRunBalance, runProgressFor, treadmillBonus } from './simulator/variants/eggrunPresets';
import { BALANCE } from './simulator/config/balance';
import { RunMetrics } from './game/RunMetrics';
import './style.css';

const NAMESPACE = 'eggs';
/**
 * The wardrobe's economy: only its entitlements are used (what you've unlocked). Locked clothes come for a rewarded
 * ad; the free ones are free. Eggs' coins stay in the sanctuary (they buy treats, pens, training).
 */
const ECONOMY_KEY = `${NAMESPACE}.economy.v1`;
/** Boy or girl, once picked (the first thing a new player does): 'boy' | 'girl'. */
const BODY_KEY = `${NAMESPACE}.body`;
const WARDROBE_ECONOMY = {
    currencies: [{ id: 'coins', label: 'Coins', icon: 'Economy_Coin', color: 0xffd23f, initial: 0 }], items: [], lanes: [],
};
/** Standing at the counter this long (s) opens the shop. */
const SHOP_DWELL = 0.35;

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing element: ${id}`);
    return found;
}

/** Logged; on screen too with ?debug, or when the game couldn't start (a phone has no console). */
function reportError(error: unknown, fatal = false): void {
    console.error('Eggs:', error);
    if (!fatal && !new URLSearchParams(location.search).has('debug')) return;
    let box = document.getElementById('error');
    if (!box) {
        box = document.createElement('div');
        box.id = 'error';
        document.body.append(box);
    }
    box.textContent = error instanceof Error ? error.message : String(error);
}

const measure = (category: string, what: string | number, action: string) => {
    try { PlatformHandler.instance.measure(category, what, action); } catch (error) { reportError(error); }
};

/** When each loading step was reached (ms since the page started): logged with ?dev. */
const loadMarks: [string, number][] = [];
/** The loading screen (as the other games'), up from the first line; each step moves its bar, `ready` hides it. */
const loader = new HtmlLoader(loaderConfig);
const LOAD_STEPS: Record<string, number> = { start: 0.05, platform: 0.2, assets: 0.45, character: 0.8 };
const mark = (name: string) => {
    loadMarks.push([name, Math.round(performance.now())]);
    if (name === 'ready') loader.hide();
    else if (LOAD_STEPS[name] !== undefined) loader.updateLoader(LOAD_STEPS[name]);
};

async function start(): Promise<() => void> {
    const type = chosenType();
    /** Egg Run: walk down the lane for the eggs (no throw pad); else Launch. */
    const running = type.id === 'eggrun';
    mark('start');
    // (Everything the first frame needs that waits on nothing else, fetched now and side by side, before the platform's
    // SDK is up; awaited where it's used, a failure reported there.)
    const early = <T,>(promise: Promise<T>): Promise<T> => { promise.catch(() => undefined); return promise; };
    const loads = {
        controls: early(loadControlsAtlas()), eggsAtlas: early(loadEggsAtlas()),
        // (The treats: Launch throws them, so it waits for them; Egg Run only pictures one in the shop: after the first frame.)
        nature: early(loadNature()), foods: running ? undefined : early(loadFoods()),
        // (Egg Run's phase4 biomes' scenery, side by side with the rest; used only when the preset has them.)
        natureMore: running ? early(loadNature(natureMoreUrl)) : undefined,
        // (The pack's default look, every field at its default.)
        character: early(blockPack.create(Object.fromEntries(blockPack.fields.map(field => [field.id, field.default])))),
    };
    // ---- the platform (its SDK, loading milestones, ads) ----
    const platformName = import.meta.env.VITE_PLATFORM || 'local';
    const configurations: Record<string, { gameId?: string; enableAds?: boolean; admob?: AdMobConfig; iap?: IapConfig }> = platformConfig;
    const configuration = configurations[platformName];
    PlatformHandler.GAME_ID = configuration?.gameId ?? '';
    PlatformHandler.ENABLE_VIDEO_ADS = configuration?.enableAds ?? true;
    PlatformHandler.ADMOB = configuration?.admob;
    PlatformHandler.IAP = configuration?.iap;
    SoundManager.STORAGE_ID = `${NAMESPACE}.`;
    const handler = PlatformHandler.instance;
    await handler.initialize(await getPlatformInstance(platformName));
    const platform = handler.platform;
    await platform.startLoad();
    mark('platform');
    const [, controls, eggsAtlas, nature, foods] = await Promise.all([
        SaveStorage.load([`${NAMESPACE}.audio.music`, `${NAMESPACE}.audio.sfx`, saveKey(type.id), BODY_KEY]),
        loads.controls, loads.eggsAtlas, loads.nature, loads.foods ?? Promise.resolve(new Map<string, THREE.Object3D>()),
    ]);
    let foodsLoading: Promise<void> | undefined = running ? undefined : Promise.resolve();
    /** The treats there (Egg Run: fetched the first time they're wanted). */
    const foodsReady = () => foodsLoading ??= loadFoods().then(loaded => { for (const [id, model] of loaded) foods.set(id, model); })
        .catch((error: unknown) => { foodsLoading = undefined; throw error; });
    mark('assets');
    // (The music (1.35 MB) is fetched only after the game is loaded and has been up a few seconds (MUSIC_AFTER), never
    // while it loads, even if the player taps the loading screen; a muted player never fetches it.)
    let musicGo = () => {};
    const musicAfter = new Promise<void>(resolve => { musicGo = resolve; });
    const audio = new AudioChannels({
        storage: SaveStorage, storageKey: `${NAMESPACE}.audio`, report: reportError,
        music: { src: music, volume: 0.18 }, musicAfter,
        sounds: {
            click: { src: click, volume: 0.35 }, jump: { src: jump, volume: 0.2 }, land: { src: land, volume: 0.22 },
            whoosh: { src: whoosh, volume: 0.35 }, pop: { src: pop, volume: 0.4 }, coin: { src: coin, volume: 0.3 },
            level: { src: level, volume: 0.45 }, win: { src: win, volume: 0.4 },
            ...Object.fromEntries([step0, step1, step2, step3, step4].map((src, i) => [`step-${i}`, { src, volume: 0.14 }])),
        },
    });
    // (?dev=1 as the other games, or ?debug: the full settings and the dev panels.)
    const params = new URLSearchParams(location.search);
    const dev = Boolean(params.get('dev') || params.get('debug') || params.has('debug'));

    // ---- the rules and the save ----
    // (Egg Run's tunings: a preset over the shared balance, egg-plan's experiments; ?dev can pick one with ?preset=.)
    const preset = running ? chosenRunPreset(location.search, dev) : undefined;
    const session = new Session(type.id, SaveStorage, preset ? eggRunBalance(BALANCE, preset) : BALANCE);
    const sanctuary = session.sanctuary;
    // (A save from before Egg Run's one-time steps: past its first eggs, the gentle first chase is skipped, no bonus.
    // Once only: from then on the save has its `run`.)
    const migrated = running ? runProgressFor(sanctuary.save) : undefined;
    if (migrated) sanctuary.setRunProgress(migrated);
    /** Egg Run's session funnel (active seconds; dev panel, never saved). */
    const metrics = preset ? new RunMetrics(preset.version, type.id) : undefined;
    /** The next reveal card's time (a quick repeat sets it; the hatch uses it once). */
    let cardSeconds: number | undefined;
    /** The first egg set down to hatch on a timer this session was explained (once). */
    let incubateTold = false;
    /**
     * Egg Run's hatch: the egg drops from `at` to `home` and hatches there, then the reveal; a repeat quickly (the camera's
     * back sooner), a full hatch a second longer to see the animal (the camera and the card both).
     */
    const reveal = (creature: Creature, isNew: boolean, egg: THREE.Group, at: THREE.Vector3, home: THREE.Vector3) => {
        const q = preset?.quickReveal;
        const repeat = !!q && !isNew && creature.appearance === 'normal' && (creature.size === 'normal' || creature.size === 'tiny');
        cardSeconds = repeat ? q.card : LAUNCH.revealTime + RUN.revealLinger;
        launch.deliver(creature, isNew, egg, at, home, repeat ? { drop: q.drop, hatch: q.hatch, show: q.card }
            : { drop: LAUNCH.returnTime, hatch: LAUNCH.hatch, show: LAUNCH.show + RUN.revealLinger });
    };
    /** The egg in the arms is a heavy one (for the failure count). */
    let carryingSuper = false;
    /** Hanging from or pulling up onto an edge (the hands posed on it). */
    let climbing = false;
    /** Egg Run: carrying an egg at the bin; seconds left to confirm throwing it away (0: not asked yet). */
    let atBin = false;
    let binArmed = 0;
    /** Egg Run: in the pen with every spot taken (the big button sells), and its toast told this visit. */
    let sellHere = false;
    let penFullTold = false;
    let superAnnounced = false;
    let carryingHeavy = false;

    // ---- the 3D world ----
    const canvas = element('world', HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#5cb4ff');
    // (The sky's horizon colour (Sky.ts SKY.horizon), so the far ground melts into it.)
    scene.fog = new THREE.Fog('#9fd4ff', 60, 190);
    scene.add(new THREE.HemisphereLight('#ffffff', '#6f9a4f', 2.4));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.castShadow = true;
    // (Phones: a smaller shadow map, a quarter of the fill.)
    const shadowSize = usesTouchControls() ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 70 });
    sun.shadow.normalBias = 0.025;
    scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 400);
    /**
     * Gets something ready to draw before anyone sees it, so it never hitches a frame when it appears: its textures
     * uploaded and its shaders compiled (in parallel where the browser can, bent as the world is), hidden parts too.
     */
    const prepare = async (root: THREE.Object3D): Promise<void> => {
        bendScene(root);
        const hidden: THREE.Object3D[] = [];
        root.traverse(o => {
            if (!o.visible) { hidden.push(o); o.visible = true; }
            const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
            for (const m of material ? (Array.isArray(material) ? material : [material]) : []) {
                for (const value of Object.values(m)) if (value instanceof THREE.Texture) renderer.initTexture(value);
            }
        });
        root.updateMatrixWorld(true);
        let compiled: Promise<unknown> = Promise.resolve();
        try { compiled = renderer.compileAsync(root, camera, scene); } finally { for (const o of hidden) o.visible = false; }
        await compiled;
    };
    const physics = new PhysicsWorld();
    physics.addStatic(new THREE.Vector3(-GROUND.half, -1, -GROUND.half), new THREE.Vector3(GROUND.half, 0, GROUND.half), false);
    // (The signs in the world draw the HUD's own icons, from the same atlases.)
    const signIcon = (name: string) => {
        const texture = eggsAtlas[name] ?? controls[name];
        if (!texture) throw new Error(`Missing sign icon: ${name}`);
        const source = (texture.baseTexture.resource as { source?: CanvasImageSource }).source;
        if (!source) throw new Error(`Sign icon has no image: ${name}`);
        return { image: source, x: texture.frame.x, y: texture.frame.y, w: texture.frame.width, h: texture.frame.height };
    };
    const rivalCount = running && preset?.rivals ? RIVALS.skills.length : 0;
    // (Not there (a failed fetch): the new biomes go bare rather than the game not starting.)
    if (preset?.moreBiomes && loads.natureMore) for (const [name, model] of await loads.natureMore.catch((error: unknown) => { reportError(error); return new Map(); })) nature.set(name, model);
    const world = new World(sanctuary.balance.biomes, nature, foods, signIcon, running ? 'run' : 'launch', !!preset?.extraNests, rivalCount);
    for (const wall of world.walls) physics.addStatic(wall.min, wall.max, !!wall.ledge);
    // (Egg Run's lane runs past the field's edge (GROUND.half): a floor under all of it.)
    if (running) {
        const lane = world.lane, end = world.strips[world.strips.length - 1].end + 5;
        physics.addStatic(new THREE.Vector3(-lane.width, -1, lane.start - 2), new THREE.Vector3(lane.width, 0, end), false);
    }
    /** The dev panel's Cheats (dev only, never saved): every area open without its power, no catch or lava, flying. */
    const CHEATS = { openAll: false, god: false, fly: false, flySpeed: 14 };
    /** The biomes shown open: the save's, or (CHEATS.openAll) all. */
    const openBiomes = () => CHEATS.openAll ? world.strips.map(strip => strip.biome.id) : sanctuary.save.unlocked;
    /** Egg Run: a solid gate across each locked biome (gone when it opens). */
    const gates = new Map<BiomeStrip, Collider>();
    const syncGates = () => {
        if (!running) return;
        for (const strip of world.strips) {
            const locked = !openBiomes().includes(strip.biome.id);
            const gate = gates.get(strip);
            if (locked && !gate) gates.set(strip, physics.addStatic(strip.block.min, strip.block.max, false));
            else if (!locked && gate) {
                physics.statics.splice(physics.statics.indexOf(gate), 1);
                gates.delete(strip);
            }
        }
    };
    syncGates();
    scene.add(world.group);
    const penAnimals = new PenAnimals(i => world.penCentre(i), () => world.penArea(), reportError);
    scene.add(penAnimals.group);
    const portraits = new Portraits(renderer);

    const controller = new FreeController({}, { ledges: false, ladders: false, roll: false });
    const baseSpeed = controller.settings.speed;
    const moveSounds = new MoveSounds(controller, (name, rate) => audio.play(name, rate),
        { steps: ['step-0', 'step-1', 'step-2', 'step-3', 'step-4'], jump: 'jump', land: 'land' });

    // ---- state shared by the callbacks ----
    let character: CharacterInstance | undefined;
    let gameplay: GameplaySession | undefined;
    let platformPaused = false;
    let pagePaused = false;
    let disposed = false;
    let ui: EggsUi | undefined;
    let wardrobePopup: CustomizationPopup | undefined;
    let sky: import('./game/world/Sky').Sky | undefined;
    /** Animals hatched with no pen free, shown a moment beside the pad, then shrinking away (to the bag). */
    const bagShows: { view: AnimalView; age: number }[] = [];
    const updateBagShows = (delta: number) => {
        for (let i = bagShows.length - 1; i >= 0; i--) {
            const show = bagShows[i];
            show.age += delta;
            show.view.mixer.update(delta);
            const out = show.age - LAUNCH.show;
            if (out > 0) show.view.root.scale.setScalar(Math.max(0.001, 1 - out / 0.35));
            if (out >= 0.35) { scene.remove(show.view.root); bagShows.splice(i, 1); }
        }
    };
    /**
     * A new animal's tag, floating over it a few seconds after its hatch (EGGS_FX.hatchTag): its rarity in the rarity's
     * colour, its name, and the coins a second it earns, rising slowly, then fading.
     */
    const hatchTags: { sprite: THREE.Sprite; age: number; y: number }[] = [];
    const HATCH_TAG = { seconds: 3.6, fade: 0.8, rise: 0.25 };
    const hatchTag = (creature: Creature, at: THREE.Vector3) => {
        const species = sanctuary.species(creature.species);
        if (!EGGS_FX.hatchTag || !species) return;
        const rarity = species.rarity;
        const sprite = worldLabel([
            { text: rarity[0].toUpperCase() + rarity.slice(1), color: `#${RARITY_COLOR[rarity].toString(16).padStart(6, '0')}`, size: 50 },
            { text: creatureName(species, creature.variant), size: 62 },
            { text: `+${formatIncome(sanctuary.incomeOf(creature))}/s`, color: '#7dff6a', size: 58, icon: signIcon('Economy_Coin') },
        ], 1.7);
        const y = (ANIMALS.height[creature.size] ?? 0.8) * (species.scale ?? 1) + 1.3;
        sprite.position.set(at.x, y, at.z);
        scene.add(sprite);
        hatchTags.push({ sprite, age: 0, y });
    };
    const updateHatchTags = (delta: number) => {
        for (let i = hatchTags.length - 1; i >= 0; i--) {
            const tag = hatchTags[i];
            tag.age += delta;
            tag.sprite.position.y = tag.sprite.userData.bendBaseY = tag.y + tag.age * HATCH_TAG.rise;
            tag.sprite.material.opacity = Math.min(1, (HATCH_TAG.seconds - tag.age) / HATCH_TAG.fade);
            if (tag.age >= HATCH_TAG.seconds) { disposeLabel(tag.sprite); hatchTags.splice(i, 1); }
        }
    };
    let bodyChoice: BodyChoice | undefined;
    const paused = () => platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!wardrobePopup?.blocksGameplay
        || !!bodyChoice?.isOpen;

    // ---- the action (the big button, or Space): throw on the pad, train at the bar ----
    let action: ActionKind;
    let trainHeld = false;
    let repClock = -1;
    /**
     * Egg Run's treadmill: stopping on it puts the player on the belt, out of the physics (no falling, no ground checks:
     * the run clip on the spot), a step every RUN.treadmill.step s (each a rep). A push on the stick, a jump, a panel or
     * a hatch steps off: the physics carries on from the belt's spot.
     */
    let treading = false;
    let treadClock = 0;
    const treadSpot = new THREE.Vector3(HUB.training.x, 0, HUB.training.z);
    const treadAt = new THREE.Vector3();
    const leaveTreadmill = () => {
        if (!treading) return;
        treading = false;
        treadClock = 0;
        controller.teleport(treadAt.clone(), 0);
    };
    const pressAction = (down: boolean) => {
        if (!down) { trainHeld = false; if (action === 'jump') controller.releaseJump(); return; }
        if (paused() || ui?.panelOpen) return;
        if (action === 'jump') { leaveTreadmill(); controller.jump(); return; }
        if (action === 'stand' && atBin) {
            // (The bin: the first press asks (SURE?), the second, within RUN.bin.confirm s, throws the egg away.)
            if (binArmed > 0) { binArmed = 0; eggRun?.discard(); } else { binArmed = RUN.bin.confirm; audio.play('pop', 0.8); }
            return;
        }
        if (action === 'stand' && sellHere) { audio.play('click'); ui?.openSell(); return; }
        if (action === 'stand') { buyAtStand(); return; }
        if (action === 'throw') launch.press();
        else if (action === 'train') { trainHeld = true; if (repClock < 0) repClock = 0; }
    };

    // ---- the HUD (PIXI, over the world): stick, settings, and eggs' own ----
    const hud = new PlayHud({
        move: (x, y) => input.setAnalog(x, y),
        jump: () => pressAction(true),
        jumpRelease: () => pressAction(false),
        grab: () => undefined, attack: () => undefined, throw: () => undefined, roll: () => undefined, toggleRun: () => undefined,
        customize: () => undefined,
        cycleCamera: () => undefined,
        toggleMouseCapture: () => toggleMouseCapture(),
        releaseMouse: () => cameraRig.releaseMouse(),
        settingsToggled: (_open, commercial) => syncModals(commercial),
        report: reportError,
    }, controls, { jump: 'Green', grab: 'Yellow', attack: 'Red', throw: 'Purple', customize: 'Blue' }, audio,
    { grab: false, run: false, jump: false, settings: dev ? 'all' : 'sound' });
    hud.allowCustomize(false);
    hud.landscape = WIDE.hud;
    // (The first time: boy or girl. The two portraits are drawn now, alongside the rest of the load; the cards show once
    // it's done. Picking wears that body's free starter look (the wardrobe's body item, saved with the outfit).)
    /** The first visit's boy-or-girl choice: its code and both bodies fetched after the first frame, not before it. */
    const showBodyChoice = async (): Promise<void> => {
        const { BodyChoice } = await import('../character/game/BodyChoice');
        const choice = await BodyChoice.create(blockPack, () => hud.app.screen, async body => {
            const wardrobe = wardrobePopup!.wardrobe;
            const item = wardrobe.items.find(item => item.section === 'body' && item.look.body === body && !item.hidden);
            if (item && !wardrobe.wearing(item)) await wardrobe.equip(item);
            SaveStorage.setItem(BODY_KEY, body);
            audio.play('pop');
            measure('body', body, 'pick');
        }, reportError);
        if (disposed) { choice.destroy(); return; }
        bodyChoice = choice;
        hud.app.stage.addChild(choice.view);
        choice.update();
        syncModals();
    };
    const parts = new WardrobeParts({ ...controls, ...eggsAtlas });
    const hudCanvas = hud.app.view as HTMLCanvasElement;
    const orbit = new OrbitControls(camera, hudCanvas);
    orbit.enabled = false;
    const cameraRig = new CameraRig(camera, hudCanvas, orbit, (event) => paused() || !!ui?.panelOpen
        || !!event && (hud.containsPoint(event.clientX, event.clientY) || !!ui?.containsPoint(event.clientX, event.clientY)));
    cameraRig.yaw = 0;
    cameraRig.distance = CAMERA.distance;
    cameraRig.pitch = CAMERA.pitch;
    camera.fov = CAMERA.fov;
    const toggleMouseCapture = () => {
        if (usesTouchControls()) return;
        void cameraRig.toggleMouseCapture().catch(reportError);
    };
    const input = new PlayerInput(element('stick', HTMLDivElement), element('knob', HTMLDivElement),
        element('jump', HTMLButtonElement), element('grab', HTMLButtonElement), {
            jump: () => pressAction(true), jumpRelease: () => pressAction(false), interact: () => undefined, throw: () => undefined,
            cycleCamera: () => undefined, customize: () => undefined, toggleMouseCapture, showControls: () => hud.toggleControls(),
        });

    /** A world point on the HUD's screen. */
    const toScreen = (point: THREE.Vector3): PIXI.Point => {
        const p = point.clone().project(camera);
        return new PIXI.Point((p.x + 1) / 2 * hud.app.screen.width, (1 - p.y) / 2 * hud.app.screen.height);
    };

    // ---- the throw ----
    const launch = new Launch(scene, world, sanctuary, {
        player: () => ({ position: controller.position, heading: controller.heading }),
        lure: () => foodMesh(foods, treatFor(sanctuary.save.gearTier).id, 0.55),
        windup: () => {
            controller.teleport(controller.position.clone(), 0);
            try { character?.playAction('slash', 1.4); } catch { /* (mid-air or busy: no swing) */ }
        },
        refused: reason => {
            ui?.toast(reason === 'full' ? 'Bag full: sell some animals' : 'Wait…');
            if (reason === 'full') ui?.pointAt('animals');
        },
        landed: (_creature, at, perfect) => {
            if (perfect) ui?.floatText('Perfect!', 0xffd23f, toScreen(at.clone().setY(2)));
            // (Every catch is a little power: throwing alone opens the forest, training is the fast way.)
            const per = sanctuary.balance.powerPerCatch;
            if (per > 0) ui?.floatText(`+${per}`, 0x7fd3ff, toScreen(at.clone().setY(3.2)), 'ItemIcon_Energy_Blue');
            if (step === 'train' && ++trainStepThrows % 5 === 0) {
                ui?.toast('Train: power 5x faster!');
                lastTip = performance.now();
            }
            const strip = world.stripAt(at.z);
            if (step === 'forest' && strip.biome === biomes[0]) tip('Stop it higher to throw far!');
            else if ((step === 'train' || step === 'done') && sanctuary.nextBiome && launch.power >= 0.75) tip('Train for longer throws!');
        },
        hatched: (creature, at, isNew, placed) => {
            if (placed) penAnimals.arriveAt(creature.id, at);
            hatchTag(creature, at);
            // (No pen free: it hatches beside the pad and shows there, then goes to the bag.)
            const species = sanctuary.species(creature.species);
            if (!placed && species) {
                void createAnimal(species, creature.appearance, creature.size, creature.variant).then(view => {
                    if (disposed) return;
                    view.root.position.copy(at);
                    view.root.rotation.y = Math.PI;
                    view.play('dance');
                    scene.add(view.root);
                    bagShows.push({ view, age: 0 });
                }).catch(reportError);
            }
            ui?.showReveal(creature, isNew, placed, cardSeconds);
            cardSeconds = undefined;
            if (isNew) audio.play('win');
            if (sanctuary.save.catches <= 10) measure('catch', sanctuary.save.catches, 'complete');
            session.save();
        },
        sound: name => audio.play(name === 'throw' ? 'whoosh' : name === 'hatch' ? 'pop' : name === 'land' ? 'land' : 'pop', name === 'hatch' ? 1.4 : 1),
    });

    // ---- Egg Run: the nests, the guardians, carrying home (the egg then hatches through the launch's steps) ----
    const flash = document.createElement('div');
    flash.style.cssText = 'position:fixed;inset:0;background:#ff3b3b;opacity:0;pointer-events:none;transition:opacity 0.45s;z-index:5';
    if (running) document.body.append(flash);
    const eggRun = running ? new EggRun(world, sanctuary, {
        player: () => controller.position,
        character: () => character,
        refused: reason => {
            ui?.toast(reason === 'full' ? 'Bag full: sell some animals' : 'Wait…');
            if (reason === 'full') { ui?.pointAt('animals'); measure('sanctuary', 'full', 'block'); metrics?.note('sanctuary-full'); }
        },
        grabbed: (rolled, isSuper) => {
            audio.play('pop', 1.2);
            carryingHeavy = rolled.size === 'giant' || rolled.size === 'colossal';
            carryingSuper = isSuper;
            if (isSuper) {
                ui?.toast('Super egg! Run!');
                audio.play('win', 1.2);
                measure('egg', 'super', 'pickup');
                if (metrics) { metrics.counts.superPickups++; metrics.first('first-super-pickup'); }
            } else if (carryingHeavy) ui?.toast('Heavy egg! Run home!');
            measure('egg', rolled.appearance, 'grab');
            measure('egg', `${rolled.size}-${rolled.appearance}`, 'pickup');
            if (metrics) { metrics.counts.pickups++; if (carryingHeavy) metrics.counts.heavyPickups++; metrics.note('pickup', rolled.size); }
        },
        chase: (biome, phase, intro, rage) => {
            if (phase === 'start') {
                measure('chase', biome, intro ? 'start-intro' : rage ? 'start-rage' : 'start');
                if (metrics) { metrics.counts.chases++; metrics.first('first-chase'); metrics.note('chase', biome); }
            } else {
                measure('chase', biome, 'escape');
                if (metrics) { metrics.counts.escapes++; metrics.note('escape', biome); }
            }
        },
        discarded: rolled => {
            carryingHeavy = carryingSuper = false;
            audio.play('land', 0.6);
            ui?.toast('Egg thrown away');
            measure('egg', `${rolled.size}-${rolled.appearance}`, 'discard');
            if (metrics) { metrics.counts.discards++; metrics.note('discard', rolled.size); }
        },
        ability: (biome, kind) => {
            audio.play('whoosh', 0.8);
            measure('guardian', biome, kind);
            if (metrics) { metrics.counts.abilities++; metrics.note('ability', `${biome}:${kind}`); }
        },
        caught: (biome, carrying, by) => {
            measure('expedition', biome, by === 'lava' ? 'lava' : 'fail');
            if (carrying && carryingSuper) measure('egg', 'super', 'fail');
            if (metrics) {
                metrics.counts.fails++;
                if (carrying && carryingHeavy) metrics.counts.heavyFails++;
                if (carrying && carryingSuper) metrics.counts.superFails++;
                metrics.first('first-fail');
            }
            carryingHeavy = carryingSuper = false;
            if (EGGS_FX.caughtFlash) {
                flash.style.background = by === 'lava' ? '#ff8a1c' : '#ff3b3b';
                flash.style.transition = 'none';
                flash.style.opacity = '0.55';
                void flash.offsetWidth;
                flash.style.transition = 'opacity 0.45s';
                flash.style.opacity = '0';
            }
            audio.play('land', 0.7);
            ui?.toast(by === 'lava' ? 'Too hot! Watch the lava!' : 'Caught! Try another way!');
            if (by === 'lava' && metrics) metrics.counts.lava++;
            controller.drop();
            controller.teleport(new THREE.Vector3(...SPAWN.at), SPAWN.heading);
            measure('egg', 'caught', 'fail');
        },
        spared: (biome, by, back) => {
            // (Safe while learning (the preset's safeStart): no catch; lava puts you back beside it. Measured, to see it used.)
            measure('expedition', biome, by === 'lava' ? 'spared-lava' : 'spared');
            audio.play(by === 'lava' ? 'land' : 'whoosh', 0.7);
            ui?.toast(by === 'lava' ? 'Hot! Jump over the lava!' : 'Phew! Run home!');
            if (back) controller.teleport(back, controller.heading);
        },
        consoled: power => {
            if (power > 0) ui?.floatText(`+${power}`, 0x7fd3ff, toScreen(controller.position.clone().setY(2.6)), 'ItemIcon_Energy_Blue');
        },
        delivered: (creature, isNew, egg, at, run) => {
            carryingHeavy = carryingSuper = false;
            // (Power: the preset's delivery rewards, or the old flat power per catch.)
            const power = run.power || sanctuary.boosted(sanctuary.balance.powerPerCatch);
            if (power > 0) ui?.floatText(`+${power}`, 0x7fd3ff, toScreen(at.clone().setY(2.6)), 'ItemIcon_Energy_Blue');
            if (run.firstEscape) ui?.toast('Escaped! Bonus speed!');
            if (run.super) { ui?.toast('Super egg home!'); measure('egg', 'super', 'complete'); }
            measure('expedition', run.biome, 'complete');
            if (metrics) {
                metrics.counts.deliveries++;
                metrics.first('first-delivery');
                if (run.heavy) metrics.first('first-heavy');
                if (run.firstEscape) metrics.first('first-escape');
                if (run.super) { metrics.counts.superDeliveries++; metrics.first('first-super'); }
                if (run.biome === 'forest') metrics.first('first-forest-egg');
                if (run.biome === 'jungle') metrics.first('first-jungle-egg');
                metrics.note('delivery', `${run.biome}:${run.level}:${run.size}:${Math.round(run.seconds)}s:+${run.power}`);
            }
            // (On a timer: set down in the pen; the hatch comes when the player's back to it. Else: it hatches now.)
            if (!creature) {
                audio.play('coin', 0.8);
                if (!incubateTold) { incubateTold = true; ui?.toast('Egg hatching… come back soon!'); }
                return;
            }
            reveal(creature, isNew, egg, at, world.penMiddle);
        },
        hatch: (creature, isNew, egg, at, isSuper) => {
            if (metrics) { metrics.counts.hatches++; metrics.first('first-hatch'); }
            measure('egg', isSuper ? 'super' : 'normal', 'hatch');
            reveal(creature, isNew, egg, at, at);
        },
        spotted: () => audio.play('whoosh', 1.3),
        // (Not while hanging from an edge or pulling up: the hands are on the edge.)
        canGrab: () => !launch.busy && !ui?.panelOpen && controller.mode !== 'hang' && controller.mode !== 'climb',
        prepare,
    }, reportError, preset ?? RUN_PRESETS.baseline) : undefined;
    if (eggRun) scene.add(eggRun.group);

    sanctuary.on(event => {
        if (event.type === 'caught' && !event.placed) metrics?.first('pen-full');
        if (event.type === 'milestone' && event.coins > 0) {
            if (EGGS_FX.coinPops) ui?.floatText(`+${event.coins}`, 0xffd23f, ui.coinTarget, 'Economy_Coin');
            audio.play('coin');
        } else if (event.type === 'unlocked') {
            ui?.toast(running && sanctuary.balance.biomes.indexOf(event.biome) > 0 ? `${event.biome.name} open! Follow the path!` : `${event.biome.name} open!`);
            audio.play('level');
            measure('biome', event.biome.id, 'unlock');
            if (event.biome.id === 'forest' || event.biome.id === 'jungle' || event.biome.id === 'lagoon' || event.biome.id === 'desert' || event.biome.id === 'glacier' || event.biome.id === 'volcano') metrics?.first(event.biome.id);
            void warmUp();
            // (Never inside the tutorial: the first biome after the meadow ends it.)
            if (ADS.breakOnUnlock && sanctuary.balance.biomes.indexOf(event.biome) >= 2) window.setTimeout(() => void gameplay?.commercialBreak(), 2500);
        } else if (event.type === 'bought') {
            audio.play('level', 1.3);
            measure('upgrade', `${event.what}-${event.tier}`, 'complete');
            metrics?.first('first-upgrade');
            metrics?.note('bought', `${event.what}-${event.tier}`);
        } else if (event.type === 'rebirth') {
            ui?.toast(`Rebirth ${event.rebirths}! Coins x${Math.round(sanctuary.rebirthIncome * 100) / 100}`);
            audio.play('win');
            measure('rebirth', event.rebirths, 'complete');
            session.save();
            // (Egg Run: the biomes past the meadow lock again; never shut the player in behind a gate.)
            if (running && controller.position.z > HUB.bounds.front) controller.teleport(new THREE.Vector3(...SPAWN.at), SPAWN.heading);
            // (A natural break: the player starts again from here.)
            if (ADS.breakOnUnlock) window.setTimeout(() => void gameplay?.commercialBreak(), 2500);
        } else if (event.type === 'gift') {
            audio.play('coin');
            measure('gift', event.source === 'daily' ? `day-${event.day ?? 1}` : 'playtime', 'claim');
        }
    });

    // ---- the page and the platform: audio after the first touch, pauses, ads, the back button ----
    const abort = new AbortController();
    const options = { signal: abort.signal };
    for (const name of ['contextmenu', 'selectstart', 'dragstart'] as const) {
        window.addEventListener(name, event => event.preventDefault(), options);
    }
    let firstInput = false;
    const startAudio = () => {
        audio.start();
        gameplay?.begin();
        if (!firstInput) { firstInput = true; measure('game', 'first-input', 'interact'); }
    };
    window.addEventListener('pointerdown', startAudio, { ...options, capture: true });
    window.addEventListener('keydown', startAudio, { ...options, capture: true });
    // (Escape closes an open panel, as it does the settings.)
    window.addEventListener('keydown', event => { if (event.code === 'Escape' && ui?.panelOpen) ui.close(); }, options);
    hudCanvas.addEventListener('pointerup', event => { if (hud.containsPoint(event.clientX, event.clientY)) audio.play('click'); }, options);

    const applyModals = () => {
        const blocked = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!ui?.panelOpen || !!wardrobePopup?.blocksGameplay
            || !!bodyChoice?.isOpen;
        input.enabled = !blocked;
        hud.setModal(blocked, false);
        if (blocked) { character?.cancelAction(); trainHeld = false; launch.cancelAim(); }
    };
    const syncModals = (settingsCommercial = true) => {
        gameplay?.setPopup('settings', hud.controlsOpen, settingsCommercial);
        gameplay?.setPopup('wardrobe', !!wardrobePopup?.isOpen);
        applyModals();
    };
    gameplay = new GameplaySession({
        platform, adsEnabled: () => PlatformHandler.ENABLE_VIDEO_ADS,
        changed: () => { if (gameplay?.adPlaying) cameraRig.releaseMouse(); applyModals(); },
        activeChanged: active => { handler.isGameplayActive = active; },
        hush: blocked => audio.setBlocked('ad', blocked), report: reportError,
    });
    const visibilityChanged = () => {
        if (platform.usesPageVisibilityApi === false) return;
        pagePaused = document.hidden;
        audio.setBlocked('hidden', pagePaused);
        gameplay?.setBlocked('hidden', pagePaused);
        applyModals();
    };
    document.addEventListener('visibilitychange', visibilityChanged, options);
    const pause = () => { platformPaused = true; cameraRig.releaseMouse(); audio.setBlocked('platform', true); gameplay!.setBlocked('platform', true); applyModals(); };
    const resume = () => { platformPaused = false; audio.setBlocked('platform', false); gameplay!.setBlocked('platform', false); applyModals(); };
    const mute = () => audio.setBlocked('platform-muted', SoundManager.instance.isMuted);
    handler.onPause.add(pause);
    handler.onResume.add(resume);
    SoundManager.instance.onMuteChange.add(mute);
    mute();
    PlatformHandler.backButton = () => {
        if (ui?.panelOpen) { ui.close(); return true; }
        if (wardrobePopup?.isOpen) { wardrobePopup.close(); return true; }
        if (!hud.controlsOpen) return false;
        hud.toggleControls();
        return true;
    };
    SaveStorage.saveOnLeave(() => session.save());

    // ---- eggs' HUD ----
    ui = new EggsUi(hud, parts, sanctuary, {
        action: pressAction,
        portrait: (species, variant) => portraits.get(species, variant ?? 0),
        // (Tilted: a tall thin treat, the carrot, fills its square on the diagonal.)
        treatPortrait: tier => tier === TREADMILL_PICTURE ? portraits.object('treadmill', () => { const t = treadmillMesh().group; t.rotation.y = -0.7; return t; }) : tier === EGG_PICTURE ? portraits.object('egg', () => eggMesh('normal', 'normal', eggDesignFor(sanctuary.balance, sanctuary.balance.guarantees.first.species))) : foodsReady().then(() => portraits.object(`treat:${tier}`, () => {
            const treat = foodMesh(foods, treatFor(tier).id, 1);
            treat.rotation.z = -0.55;
            return treat;
        })),
        click: () => audio.play('click'),
        report: reportError,
        gear: running ? 'run' : 'treats',
        wardrobe: () => { void openWardrobe(); },
        cards: shopCards,
        card: actCard,
        panelChanged: open => { gameplay?.setPopup('panel', open, false); applyModals(); if (!open) session.save(); },
    });
    hud.app.stage.addChildAt(ui.root, hud.app.stage.getChildIndex(hud.progression) + 1);
    if (session.offlineCoins > 0) window.setTimeout(() => ui?.floatText(`+${session.offlineCoins}`, 0xffd23f, ui.coinTarget, 'Economy_Coin'), 600);
    // (The daily reward: paid at once on the first start of a day after the first day played, shown a moment in.)
    const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const daily = sanctuary.claimDaily(dayKey(new Date()), dayKey(yesterday));
    if (daily) {
        session.save();
        window.setTimeout(() => {
            ui?.toast(`Day ${daily.day} gift!`);
            ui?.floatText(`+${formatBalance(daily.coins)}`, 0xffd23f, ui.coinTarget, 'Economy_Coin');
        }, 1400);
    }
    // (The playtime gifts: their clock runs only while the game does.)
    const gifts = new PlaytimeGifts(sanctuary.balance.gifts);

    // ---- pets: the player's (following them), and the made-up players' (after the first frame) ----
    const pets = new Followers(reportError, 'PlayerPets');
    scene.add(pets.group);
    let petsKey = '';
    const petOwner = new THREE.Vector3();
    const touch = usesTouchControls();
    let fakePlayers: FakePlayers | undefined;
    /** A made-up player's pet: any animal (some the player hasn't found yet: something to want), rarer ones less often. */
    const fakePet = () => {
        const b = sanctuary.balance;
        const weighted = b.species.map(sp => [sp, b.rarityWeights[sp.rarity] / b.species.filter(x => x.rarity === sp.rarity).length] as const);
        const total = weighted.reduce((sum, [, w]) => sum + w, 0);
        let roll = Math.random() * total;
        const species = (weighted.find(([, w]) => (roll -= w) < 0) ?? weighted[0])[0];
        const r = Math.random();
        const look: Appearance = r < 0.02 ? 'rainbow' : r < 0.07 ? 'crystal' : r < 0.2 ? 'golden' : 'normal';
        const size: Size = Math.random() < 0.12 ? 'giant' : 'normal';
        return { species, look, size };
    };

    /** A rival's big animal (RIVALS): any species, giant or colossal (likelier for a better rival), special looks likelier too. */
    const rivalAnimal = (skill: number) => {
        const pet = fakePet();
        const r = Math.random() / skill;
        const look: Appearance = r < 0.04 ? 'rainbow' : r < 0.1 ? 'crystal' : r < 0.25 ? 'golden' : 'normal';
        const size: Size = Math.random() < RIVALS.animals.colossal * skill ? 'colossal' : 'giant';
        // (Their colours as the player's eggs roll them, leaning rarer with skill.)
        const variant = (ANIMALS.variants[pet.species.id]?.length ?? 0) ? Math.min(3, Math.floor(Math.random() ** (1.6 / skill) * 4)) : 0;
        return { species: pet.species, look, size, variant };
    };
    /** The scoreboard's last place for the player (a toast when they climb). */
    let lastPlace = -1;
    let boardIn = 0;

    // ---- the character (started at the top) ----
    character = await loads.character;
    mark('character');
    controller.configure(character.metrics);
    scene.add(character.root);
    controller.teleport(new THREE.Vector3(...SPAWN.at), SPAWN.heading);
    cameraRig.update(controller.position, controller.heading, 0, physics.statics, true);

    // ---- the aura the player wears (the character package's, as lava's: the wardrobe's aura, bought in the shop) ----
    const aura = new Aura(scene);
    /** The aura worn (its id: speed, the shop's tab). */
    let auraWorn: AuraId = 'none';

    // ---- the wardrobe (the character package's, as lava's): the side button opens it ----
    const look: CharacterLook = {};
    let loadToken = 0;
    /** The character again in `look` (the latest call wins). */
    const rebuild = async (): Promise<boolean> => {
        const token = ++loadToken;
        try {
            const next = await blockPack.create({ ...look });
            if (disposed || token !== loadToken) { next.dispose(); return false; }
            if (character) { scene.remove(character.root); character.dispose(); }
            character = next;
            controller.configure(next.metrics);
            scene.add(next.root);
            return true;
        } catch (error) {
            reportError(error);
            return false;
        }
    };
    const economy = await createStoredEconomy(WARDROBE_ECONOMY, ECONOMY_KEY,
        { rewarded: placement => gameplay!.watchRewarded(placement), report: reportError }, platform);
    wardrobePopup = await createCustomizationDemo(blockPack, economy, async saved => {
        aura.set(auraWorn = saved.aura);
        // (Only the aura changed: the character stays as it is.)
        if (JSON.stringify({ ...look, ...saved.look }) === JSON.stringify(look)) return;
        Object.assign(look, saved.look);
        if (!await rebuild()) throw new Error('Could not apply the outfit');
        measure('wardrobe', 'outfit', 'change');
    }, () => syncModals(), reportError, { masterColor: '#3aa55d', pattern: 'stars' },
    { stage: hud.app.stage, screen: () => hud.app.screen }, dev, platform, NAMESPACE, item => shopPrice(item));
    // (A saved outfit: the default character, started early, swapped for it.)
    aura.set(auraWorn = wardrobePopup.wardrobe.snapshot().aura);
    const savedLook = wardrobePopup.wardrobe.snapshot().look;
    Object.assign(look, savedLook);
    const defaultLook = Object.fromEntries(blockPack.fields.map(field => [field.id, field.default]));
    if (Object.entries(savedLook).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(defaultLook[key]))) await rebuild();
    // ---- the wing stands at the back, where the shoe stands were (game/WingShop.ts; paid in the sanctuary's coins) ----
    const drawIcon: DrawIcon = (context, name, x, y, size) => {
        const icon = signIcon(name);
        context.drawImage(icon.image, icon.x, icon.y, icon.w, icon.h, x, y + (size - size * icon.h / icon.w) / 2, size, size * icon.h / icon.w);
    };
    const wingShop = new WingShop(sanctuary, drawIcon, reportError, !!rivalCount);
    wingShop.onEnter = () => audio.play('pop');
    scene.add(wingShop.view);

    // ---- the shop's Shoes, Hats and Auras tabs: the wardrobe's own items, paid in the sanctuary's coins ----
    const packKey = (key: string) => `${blockPack.id}:${key}:`;
    /** The designer shoes the Shoes tab sells, in the wardrobe's order (SHOES.prices long). */
    const shoeItems = () => wardrobePopup!.wardrobe.items.filter(item => item.id.startsWith(packKey('shoeDesign')) && !item.free && !item.hidden
        && item.price !== undefined).slice(0, SHOES.prices.length);
    /** The hats the Hats tab sells: HATS.first, the pack's order, HATS.last at the end. */
    const hatItems = () => {
        const hats = wardrobePopup!.wardrobe.items.filter(item => item.id.startsWith(packKey('hat')) && !item.free && !item.hidden && item.price !== undefined);
        const name = (item: Cosmetic) => item.id.slice(packKey('hat').length);
        const rank = (item: Cosmetic) => HATS.first.includes(name(item)) ? HATS.first.indexOf(name(item)) - 100
            : HATS.last.includes(name(item)) ? 100 + HATS.last.indexOf(name(item)) : 0;
        return hats.map((item, i) => ({ item, i })).sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i).map(({ item }) => item);
    };
    const hatPrice = (i: number) => HATS.prices[i] ?? HATS.prices[HATS.prices.length - 1] * 2 ** (i - HATS.prices.length + 1);
    const shoePrice = (i: number) => i === 0 && preset ? preset.firstPrices.shoes : SHOES.prices[i];
    /** The shop's price of a wardrobe item (undefined: not one the shop sells). */
    function shopPrice(item: Cosmetic): { currency: string; amount: number } | undefined {
        const sold = AURA_SHOP.find(a => a.id === item.aura && item.section === 'aura');
        if (sold) return { currency: 'coins', amount: sold.price };
        if (!wardrobePopup) return undefined;
        const shoe = shoeItems().indexOf(item);
        if (shoe >= 0) return { currency: 'coins', amount: shoePrice(shoe) };
        const hat = hatItems().indexOf(item);
        return hat >= 0 ? { currency: 'coins', amount: hatPrice(hat) } : undefined;
    }
    const RARITY_LADDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
    /** A card's rarity frame from its place in its list (`of` long). */
    const rankRarity = (i: number, of: number) => RARITY_LADDER[Math.min(RARITY_LADDER.length - 1, Math.floor(i / Math.max(1, of) * RARITY_LADDER.length))];
    function shopCards(tab: CardTab): ShopCard[] {
        const wardrobe = wardrobePopup?.wardrobe;
        if (!wardrobe) return [];
        if (tab === 'auras') {
            return AURA_SHOP.flatMap(sold => {
                const item = wardrobe.items.find(i => i.aura === sold.id);
                return item ? [{ id: sold.id, label: item.label, colors: item.colors ?? [], price: sold.price, rarity: sold.rarity,
                    perk: `+${Math.round(sold.speed * 100)}% speed`, owned: wardrobe.owns(item), worn: auraWorn === sold.id }] : [];
            });
        }
        const body = wardrobe.snapshot().look.body;
        const items = tab === 'shoes' ? shoeItems() : hatItems();
        return items.map((item, i) => {
            const thumb = cosmeticThumbnail(item, body);
            return { id: item.id, label: item.label, picture: thumb ? thumbnailUrl(thumb) : undefined, colors: [item.color ?? '#ffffff'],
                price: tab === 'shoes' ? shoePrice(i) : hatPrice(i), rarity: rankRarity(i, items.length),
                perk: tab === 'shoes' ? `+${Math.round(SHOES.speed * 100)}% speed` : undefined,
                owned: wardrobe.owns(item), worn: wardrobe.wearing(item) };
        });
    }
    /** Buys (with coins), wears, or (worn: an aura, a hat) takes off a shop item. */
    async function actCard(tab: CardTab, id: string): Promise<'done' | 'poor' | 'busy' | 'cancelled'> {
        const wardrobe = wardrobePopup?.wardrobe;
        if (!wardrobe) return 'cancelled';
        let item: Cosmetic | undefined;
        if (tab === 'auras') item = wardrobe.items.find(i => i.section === 'aura' && i.aura === (auraWorn === id ? 'none' : id));
        else {
            item = wardrobe.items.find(i => i.id === id);
            // (A hat worn: off (the pack's no-hat). Shoes worn stay on.)
            if (item && wardrobe.owns(item) && wardrobe.wearing(item)) item = tab === 'hats' ? wardrobe.items.find(i => i.id === `${packKey('hat')}none`) : undefined;
        }
        if (!item) return 'cancelled';
        if (wardrobe.busy) return 'busy';
        const before = shoesOwned();
        try {
            if (wardrobe.owns(item)) { await wardrobe.equip(item); return 'done'; }
            const price = shopPrice(item)?.amount;
            if (price === undefined) return 'cancelled';
            if (!sanctuary.spendCoins(price)) return 'poor';
            // (The coins move into the wardrobe's economy just for this purchase; back if it doesn't go through.)
            let done = false;
            try {
                await economy.earn({ currencies: { coins: price } });
                done = await wardrobe.acquire(item, 'currency');
            } finally { if (!done) sanctuary.grant(price); }
            if (done) {
                audio.play('level', 1.3);
                measure(tab === 'auras' ? 'aura' : tab === 'shoes' ? 'shoes' : 'hat', tab === 'auras' ? id : item.id, 'buy');
                if (tab === 'shoes' && shoesOwned() > before) metrics?.first('first-shoes');
                metrics?.first('first-upgrade');
                session.save();
            }
            return done ? 'done' : 'cancelled';
        } catch (error) {
            reportError(error);
            return 'cancelled';
        }
    }
    /** Designer shoes owned (each a little faster). */
    const shoesOwned = () => wardrobePopup!.wardrobe.items.filter(item => item.id.startsWith(packKey('shoeDesign')) && !item.free && wardrobePopup!.wardrobe.owns(item)).length;
    /** On a wing stand: buy (and wear) or wear. */
    function buyAtStand(): void {
        const prompt = wingShop.active;
        const result = wingShop.act();
        if (result === 'poor') { ui?.toast('Not enough coins'); return; }
        if (result === 'none' || !prompt) return;
        audio.play('level', 1.3);
        if (result === 'bought') {
            ui?.toast(`${prompt.design.label}! ${prompt.design.jumps} jumps: jump again in the air`);
            measure('wings', prompt.design.id, 'buy');
            metrics?.first('first-wings');
            metrics?.first('first-upgrade');
        }
        session.save();
    }
    /** The button on a wing stand: buy (price), wear, or none when worn. */
    const standLabel = (): StandLabel | undefined => {
        const prompt = wingShop.active;
        if (!prompt || prompt.action === 'wearing') return undefined;
        const detail = `${prompt.design.label}: ${prompt.design.jumps} JUMPS`;
        if (prompt.action === 'wear') return { text: 'WEAR', color: 'Blue', detail };
        return { icon: 'Economy_Coin', text: formatBalance(prompt.price), color: prompt.affordable ? 'Green' : 'Gray', detail };
    };

    // ---- the shop's vendor: someone behind the counter, the same every visit (HUB.shop.vendorSeed) ----
    let vendor: CharacterInstance | undefined;
    void blockPack.create(randomLook(blockPack, seeded(HUB.shop.vendorSeed))).then(made => {
        if (disposed) { made.dispose(); return; }
        vendor = made;
        made.root.position.set(HUB.shop.x + 1, 0, HUB.shop.z);
        made.root.rotation.y = -Math.PI / 2;
        scene.add(made.root);
    }).catch(reportError);

    let opening = false;
    /** Free clothes free, the rest for a rewarded ad each (no coin prices: coins are the sanctuary's). */
    async function openWardrobe(): Promise<void> {
        if (opening || !wardrobePopup || paused() || launch.busy) return;
        opening = true;
        ui?.close();
        cameraRig.releaseMouse();
        measure('panel', 'wardrobe', 'open');
        const wardrobe = wardrobePopup.wardrobe;
        try {
            // (No auras here, and the shoes and hats the shop sells only once owned: those are the shop's, for coins.)
            const sold = new Set([...shoeItems(), ...hatItems()]);
            // (A build without ads (crazygames-no-ads): only the free clothes, no ad-locked ones that can't be had.)
            const ads = PlatformHandler.ENABLE_VIDEO_ADS;
            await wardrobePopup.open({ dev, visible: item => item.section !== 'aura' && (wardrobe.owns(item) || (!sold.has(item) && (item.free || (ads && !!item.rewarded)))),
                methods: item => item.free ? [] : ['rewarded'] });
        } catch (error) { reportError(error); }
        finally { opening = false; syncModals(); }
    }

    const resize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize, options);
    resize();
    visibilityChanged();
    world.setOpen(openBiomes());
    world.setPens(sanctuary.save.placed.length, sanctuary.save.pens);
    renderer.render(scene, camera);
    await platform.firstFrameReady();
    await platform.loadFinished();
    gameplay.ready();
    mark('ready');
    setTimeout(musicGo, MUSIC_AFTER);
    // (The sky and its clouds: its own small chunk, after the first frame; the flat blue stands in till then.)
    void import('./game/world/Sky').then(({ Sky }) => {
        if (disposed) return;
        sky = new Sky();
        scene.add(sky.mesh);
    }).catch(reportError);
    fakePlayers = new FakePlayers(blockPack, fakePet, reportError, touch ? FAKE_PLAYERS.touch : FAKE_PLAYERS, running ? world.treadTop : undefined, prepare,
        eggRun ? { nests: p => eggRun.fakeNests(p), take: (at, p) => eggRun.takeForFake(at, p), gate: world.penGate, middle: world.penMiddle, obstacles: world.obstacles, gaps: world.gaps } : undefined,
        rivalCount ? {
            pens: Array.from({ length: rivalCount }, (_, i) => world.rivalPen(i)),
            playerPower: () => sanctuary.power,
            pickAnimal: rivalAnimal,
            named: (i, name, count) => world.nameRivalPen(i, name, count),
            maxAnimals: touch ? RIVALS.animals.touchMax : RIVALS.animals.max,
        } : undefined);
    scene.add(fakePlayers.group);
    // (Should the player's own loads be slow: the others come anyway after a while.)
    window.setTimeout(() => fakePlayers?.begin(), FAKE_PLAYERS.beginBy * 1000);
    if (dev) { void devPanels().catch(reportError); exposeTestState(); console.info('Eggs load (ms):', loadMarks.map(([name, at]) => `${name} ${at}`).join(', ')); }
    // (The first catch is always the meadow's bunny: fetched now, so its hatch doesn't wait. The rest of the meadow's
    // animals after a moment, one by one.)
    let warming = Promise.resolve();
    void warmUp();

    /**
     * Everything a catch can show, made ahead in the background, a piece at a time (never all in one frame): for the
     * open biomes and the next one, each animal's model, its card picture (drawn from the model: a GPU read, a stall if
     * done at the reveal), its egg's textures; one egg of each look, compiled. Again when a biome opens.
     */
    function warmUp(): Promise<void> {
        warming = warming.then(async () => {
            const pause = (ms: number) => new Promise<void>(done => window.setTimeout(done, ms));
            const b = sanctuary.balance;
            const reach = b.biomes.slice(0, sanctuary.save.unlocked.length + 1).map(biome => biome.id);
            const species = b.species.filter(sp => reach.includes(sp.biome));
            // (The first catch's animal, then the guardians of the open biomes and the next (the first chase), then the rest.)
            if (species[0]) await preloadAnimal(species[0]).catch(reportError);
            if (disposed) return;
            await eggRun?.loadGuardians().catch(reportError);
            // (The player's needs loaded: the others may come now, one by one.)
            fakePlayers?.begin();
            for (const sp of species) { if (disposed) return; await preloadAnimal(sp).catch(reportError); await pause(120); }
            for (const sp of species) {
                if (disposed) return;
                const design = eggDesignFor(b, sp.id);
                for (const texture of [eggTexture(design), eggTexture({ ...design, base: '#ffffff', accent: '#ffe3f6' })]) renderer.initTexture(texture);
                await portraits.get(sp).catch(reportError);
                await pause(250);
            }
            for (const look of ['normal', 'golden', 'crystal', 'rainbow'] as const) {
                if (disposed) return;
                const egg = eggMesh(look, 'normal', eggDesignFor(b, species[0]?.id ?? ''));
                await prepare(egg).catch(reportError);
                disposeEgg(egg);
            }
        });
        return warming;
    }

    // ---- the guide: the next thing to do, from the save (so a reload resumes it) ----
    // throw (the first catches, saving up) → shop (walk to the stand, buy a better treat) → train (walk to the bar, hold
    // TRAIN: power) → forest (power opened it: throw into it) → done (the next biome's power, on the banner). Each step
    // shows a goal banner; the ones a walk away draw a path on the grass, and a walk hint if the player stands still.
    let step = '';
    const biomes = sanctuary.balance.biomes;
    const tutorial = (): string => {
        const s = sanctuary.save;
        // (After a rebirth the player knows the way: only the next biome's power on the banner.)
        if (s.rebirths > 0) return 'done';
        const first = running ? 'grab' : 'throw';
        if (s.catches === 0) return first;
        // (Egg Run: the gentle first chase (a preset with one), a first upgrade when one is affordable, then speed opens
        // the forest: eggs and, near the end, the treadmill.)
        if (running) {
            const forest = biomes[1];
            if (eggRun?.introPending) return 'chase';
            const fresh = s.gearTier === 1 && s.trainingTier === 1 && s.pens === sanctuary.balance.pens.start;
            const cheapest = Math.min(sanctuary.gearCost ?? Infinity, sanctuary.trainingCost ?? Infinity, sanctuary.penCost ?? Infinity);
            if (preset?.tutorialChase && fresh && forest && !s.unlocked.includes(forest.id) && sanctuary.coins >= cheapest) return 'shop';
            if (forest && !s.unlocked.includes(forest.id)) return 'train';
            if (forest && !s.discovered.some(id => sanctuary.species(id)?.biome === forest.id)) return 'forest';
            return 'done';
        }
        if (s.gearTier === 1) return sanctuary.coins >= (sanctuary.gearCost ?? Infinity) ? 'shop' : first;
        const forest = biomes[1];
        if (forest && !s.unlocked.includes(forest.id)) return 'train';
        if (forest && !s.discovered.some(id => sanctuary.species(id)?.biome === forest.id)) return 'forest';
        return 'done';
    };
    const walkHint = new WalkHint(parts, hud);
    hud.app.stage.addChild(walkHint.view);
    /** The next biome's power, as the banner's count. */
    const powerGoal = () => {
        const next = sanctuary.nextBiome;
        return next ? { value: sanctuary.power, max: next.power, name: next.name } : undefined;
    };
    let lastTip = -Infinity;
    /** Throws while the guide says train (every 5th: a nudge to the bar). */
    let trainStepThrows = 0;
    /** A tip as a toast, not more than one every few seconds. */
    const tip = (text: string) => {
        if (performance.now() - lastTip < 12000) return;
        lastTip = performance.now();
        ui?.toast(text);
    };
    const guide = (delta: number, onPad: boolean, atBar: boolean, atShop: boolean, blocked: boolean) => {
        const next = tutorial();
        if (next !== step) {
            if (step) measure('tutorial', step, 'complete');
            step = next;
            sanctuary.setTutorial(next);
        }
        const busy = launch.busy;
        let objective: Objective | undefined;
        let goal: THREE.Vector3 | undefined;
        let hand: 'action' | 'shop' | 'animals' | undefined;
        const nearNest = !!eggRun?.nestNear(controller.position);
        // (A super egg showing for the first time this visit: said once, the beam shows where.)
        if (eggRun?.superWaiting && !superAnnounced && !busy) { superAnnounced = true; ui?.toast('A super egg appeared! Follow the light!'); }
        if (eggRun?.carrying) {
            objective = { icon: 'egg', text: eggRun.carryingSuper ? 'Super egg! Run home!' : eggRun.chased ? 'Run! Get to your pen!' : 'Bring it home!' };
            goal = eggRun.homeSpot;
        } else if (running && eggRun?.readyEgg) {
            // (An egg waiting in the pen is ready: hatch it first, the animal's what it was all for.)
            objective = { icon: 'egg', text: 'Egg ready! Go hatch it!' };
            goal = busy ? undefined : eggRun.readyEgg;
        } else if (running && next === 'chase') {
            objective = { icon: 'egg', text: 'Grab the middle egg' };
            goal = busy || nearNest ? undefined : eggRun?.introNest ?? eggRun?.nestIn(biomes[0].id);
        } else if (running && next === 'shop') {
            objective = { icon: 'ItemIcon_Shop', text: 'Buy an upgrade' };
            goal = atShop || busy ? undefined : world.shopSpot;
        } else if (running && next === 'train' && preset?.rewards) {
            // (Eggs pay speed now: the treadmill only when it's a short run to the goal, with its time.)
            const power = powerGoal();
            const left = power ? Math.max(0, power.max - power.value) : 0;
            const pace = 1 + RUN.treadmill.perTier * (sanctuary.save.trainingTier - 1);
            const perSecond = (sanctuary.powerPerRep + (sanctuary.save.trainingTier === 1 && preset.treadmillTier1PerSecond ? 0.5 : 0)) * pace / RUN.treadmill.step;
            const seconds = Math.ceil(left / Math.max(0.1, perSecond));
            const tread = seconds <= 20;
            objective = { icon: 'ItemIcon_Energy_Blue', text: treading ? 'Keep running!' : tread ? `Treadmill: ${seconds}s to ${power?.name ?? ''}` : `Bring eggs: speed for ${power?.name ?? ''}`,
                value: power?.value, max: power?.max };
            goal = treading || busy ? undefined : tread ? (atBar ? undefined : world.trainingSpot) : nearNest ? undefined : eggRun?.nestIn(biomes[0].id);
        } else if (running && next === 'grab') {
            objective = { icon: 'egg', text: 'Grab an egg' };
            goal = busy || nearNest ? undefined : eggRun?.nestIn(biomes[0].id);
        } else if (running && next === 'train') {
            const power = powerGoal();
            objective = { icon: 'ItemIcon_Energy_Blue', text: treading ? 'Keep running!' : `TREADMILL: SPEED FOR ${power?.name ?? ''}`, value: power?.value, max: power?.max };
            goal = treading || atBar || busy ? undefined : world.trainingSpot;
        } else if (running && next === 'forest') {
            objective = { icon: 'egg', text: `New! Grab a ${biomes[1].name} egg` };
            goal = busy || nearNest ? undefined : eggRun?.nestIn(biomes[1].id);
        } else if (next === 'throw') {
            const saving = sanctuary.save.catches > 0;
            objective = !onPad && !busy ? { icon: 'treat', text: 'Go to the pad' }
                : saving ? { icon: 'Economy_Coin', text: 'Better treat', value: sanctuary.coins, max: sanctuary.gearCost ?? 0 }
                    : { icon: 'treat', text: 'Throw a treat' };
            goal = onPad || busy ? undefined : world.padCentre;
            hand = onPad ? 'action' : undefined;
        } else if (next === 'shop') {
            objective = { icon: 'ItemIcon_Shop', text: 'Buy a better treat' };
            goal = atShop || busy ? undefined : world.shopSpot;
        } else if (next === 'train') {
            const power = powerGoal();
            objective = { icon: 'ItemIcon_Energy_Blue', text: atBar ? 'HOLD TRAIN' : `TRAIN TO REACH ${power?.name ?? ''}`, value: power?.value, max: power?.max };
            goal = atBar || busy ? undefined : world.trainingSpot;
            hand = atBar ? 'action' : undefined;
        } else if (next === 'forest') {
            objective = { icon: 'treat', text: onPad || busy ? `Throw far: ${biomes[1].name}` : 'Go to the pad' };
            goal = onPad || busy ? undefined : world.padCentre;
            hand = onPad && !busy ? 'action' : undefined;
        } else {
            const power = powerGoal();
            objective = power && !busy ? { icon: 'ItemIcon_Energy_Blue', text: `${running ? 'Speed' : 'Train'} for ${power.name}`, value: power.value, max: power.max } : undefined;
        }
        ui?.setObjective(objective);
        ui?.pointAt(busy && hand === 'action' && launch.phase !== 'aim' ? undefined : hand);
        world.pointAt(goal);
        world.guidePath(controller.position, goal);
        const moving = controller.grounded && Math.hypot(controller.velocity.x, controller.velocity.z) > 0.5;
        walkHint.update(delta, !!goal, moving, blocked || busy);
    };

    // ---- the loop (the package's fixed step) ----
    let last = performance.now();
    let accumulator = 0;
    /** The controller's double jumps counted so far (a new one: the wings flap). */
    let airJumpsSeen = controller.airJumps;
    const fixedDelta = 1 / 120;
    const renderPosition = new THREE.Vector3();
    const bendOrigin = new THREE.Vector3(...SPAWN.at).setY(0), bendTarget = new THREE.Vector3();
    const direction = new THREE.Vector2();
    /** The dev panel's fly mode: up (Space, E) and down (Shift, Q) held. */
    const flyKeys = { up: 0, down: 0 };
    const flyKey = (event: KeyboardEvent, held: number) => {
        if (event.code === 'Space' || event.code === 'KeyE') flyKeys.up = held;
        else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.code === 'KeyQ') flyKeys.down = held;
    };
    if (dev) {
        window.addEventListener('keydown', event => flyKey(event, 1), options);
        window.addEventListener('keyup', event => flyKey(event, 0), options);
        window.addEventListener('blur', () => { flyKeys.up = flyKeys.down = 0; }, options);
    }
    const idle = new THREE.Vector2();
    let frame = 0;
    let penKey = '';
    /** How long the player has stood at the counter; `shopOpened`: it opened for this visit (leaving re-arms it). */
    let shopDwell = 0;
    let shopOpened = false;
    let pensShown = '';
    let shownBar = '';
    const tick = (now: number) => {
        if (disposed) return;
        const raw = (now - last) / 1000;
        const delta = Math.min(raw, 0.05);
        last = now;
        if (dev) { frames++; frameTime += raw; worstFrame = Math.max(worstFrame, raw); }
        const stopped = paused();
        const repping = repClock >= 0;
        const shoeBoost = 1 + SHOES.speed * shoesOwned();
        const auraBoost = eggRun ? auraSpeed(auraWorn) : 1;
        // (Egg Run: wading through the lagoon's shallow water, slower: RUN.water.)
        const wading = eggRun && world.inWater(controller.position) ? RUN.water.slow : 1;
        controller.settings.speed = baseSpeed * shoeBoost * auraBoost * wading * (eggRun ? runSpeed(sanctuary.power) * eggRun.speedScale : 1);
        if (!stopped) {
            accumulator += delta;
            // (Running always; still while throwing or training.)
            direction.copy(input.read()).multiplyScalar(MOVEMENT_INPUT.run);
            // (The treadmill takes over when the player stops on it; a push on the stick steps off.)
            const free = running && !launch.busy && !ui?.panelOpen && !eggRun?.carrying && direction.lengthSq() < 0.01;
            if (treading && !free) {
                leaveTreadmill();
                measure('training', sanctuary.save.trainingTier, 'end');
                metrics?.note('training-end');
            } else if (!treading && free && controller.grounded && world.onTreadmill(controller.position)) {
                treading = true;
                treadAt.copy(controller.position).setY(0);
                measure('training', sanctuary.save.trainingTier, 'start');
                metrics?.note('training-start');
            }
            // (The funnel's clock: active time only, from the first touch, no panel open.)
            if (metrics && firstInput && !ui?.panelOpen) { metrics.tick(delta, treading); metrics.sample(); }
            if (running) trackTrips();
            const still = launch.busy || repping || !!ui?.panelOpen;
            // (Egg Run's climb towers: edges grabbed with empty hands only (an egg takes both arms).)
            controller.abilities.ledges = !!preset?.extraNests && !eggRun?.carrying;
            while (accumulator >= fixedDelta) {
                // (On the belt: no physics at all.)
                // (The dev panel's fly mode: no gravity or walls, up and down on keys.)
                if (CHEATS.fly) controller.fly(fixedDelta, still ? idle : direction, cameraRig.heading, flyKeys.up - flyKeys.down, CHEATS.flySpeed);
                else if (character && !treading) controller.step(fixedDelta, character.movementLocked || still ? idle : direction, cameraRig.heading, physics.colliders());
                // (Hanging from an edge: up it goes (once the hang's settled), as in the lava game; no room on top: let go.)
                if (controller.mode === 'hang') { if (controller.canClimb) controller.jump(); else controller.drop(); }
                accumulator -= fixedDelta;
            }
            session.update(delta);
            launch.update(delta);
            eggRun?.update(delta);
        }
        moveSounds.update(delta, !stopped);
        let heading = controller.heading;
        if (!stopped) heading = controller.sampleRenderPose(accumulator / fixedDelta, renderPosition);
        else renderPosition.copy(controller.position);
        if (controller.position.y < GROUND.fallOut) controller.teleport(new THREE.Vector3(...SPAWN.at), SPAWN.heading);

        // (Where the player stands decides the big button.)
        const onPad = !running && world.onPad(controller.position);
        const atBar = world.nearTraining(controller.position);
        if (!onPad) launch.cancelAim();
        // (Egg Run: eggs are picked up by walking into them; the button only trains.)
        // (On a wing stand: buy, wear. Anywhere else the button jumps; not mid-hatch, not hugging a giant egg.)
        wingShop.update(delta, controller.position, !stopped && !launch.busy && !ui?.panelOpen, character);
        // (Wings worn: the pair's jumps before landing, each in the air its height; a flap with each.)
        const wings = wingShop.wearing;
        controller.settings.maxJumps = wings ? wings.jumps : 1;
        if (wings) controller.settings.airJumpScale = wings.lift;
        if (controller.airJumps !== airJumpsSeen) { if (controller.airJumps > airJumpsSeen) wingShop.flapNow(); airJumpsSeen = controller.airJumps; }
        atBin = !!eggRun?.atBin(controller.position) && !launch.busy && !stopped;
        binArmed = atBin ? Math.max(0, binArmed - delta) : 0;
        // (Egg Run: in the pen with every spot taken, the big button sells: the Animals panel, in sell mode.)
        const penFull = sanctuary.save.placed.length >= sanctuary.save.pens;
        const inOwnPen = running && world.inPen(controller.position) && !stopped && !launch.busy;
        sellHere = inOwnPen && penFull && !eggRun?.carrying;
        if (inOwnPen && penFull && !penFullTold) { penFullTold = true; ui?.toast('Pen full! Sell animals or buy more room'); }
        if (!inOwnPen) penFullTold = false;
        const stand: StandLabel | undefined = atBin
            ? binArmed > 0 ? { icon: 'Icon_Check03_l', text: 'SURE?', color: 'Red' } : { icon: 'PictoIcon_Delete', text: 'THROW EGG', color: 'Red' }
            : sellHere ? { icon: 'Economy_Coin', text: 'SELL', color: 'Red' } : standLabel();
        if (stand) action = 'stand';
        else if (running) action = launch.busy || (eggRun && eggRun.jumpScale <= 0) ? undefined : 'jump';
        else action = launch.busy || onPad ? 'throw' : atBar || repping ? 'train' : 'jump';
        controller.jumpScale = eggRun ? eggRun.jumpScale : 1;
        // (The JUMP button is for touch screens only: on a keyboard, Space jumps.)
        ui?.setAction(action === 'jump' && !usesTouchControls() ? undefined : action, launch.busy && launch.phase !== 'aim', stand);
        ui?.setMeter(launch.phase === 'aim' ? launch.meter : undefined);
        // (The shop opens after a moment in its green circle, walking or not; once per visit to the circle.)
        const nearShop = world.nearShop(controller.position);
        shopDwell = nearShop && !stopped ? shopDwell + delta : 0;
        world.setShopRing(nearShop, delta);
        if (!nearShop) shopOpened = false;
        if (shopDwell >= SHOP_DWELL && !shopOpened && !launch.busy) { shopOpened = true; ui?.openShop(); }

        // (Training: a rep lifts the player towards the bar and back; holding chains them.)
        let lift = 0;
        if (repClock >= 0 && !stopped) {
            repClock += delta;
            const t = repClock / TRAINING.rep;
            lift = Math.sin(Math.min(1, t) * Math.PI) * 0.55;
            if (t >= 1) {
                const gained = sanctuary.trainRep();
                ui?.floatText(`+${gained}`, 0x7fd3ff, toScreen(renderPosition.clone().setY(2.4)), 'ItemIcon_Energy_Blue');
                audio.play('pop', 0.8 + Math.random() * 0.2);
                repClock = trainHeld && atBar ? 0 : -1;
            }
        }

        // (On the treadmill: drawn onto the belt's middle, facing down the lane, running; a step at a time pays.)
        const pace = 1 + RUN.treadmill.perTier * (sanctuary.save.trainingTier - 1);
        // (A jump off the belt: in the air, the treadmill lets go.)
        if (treading && !stopped) {
            treadAt.lerp(treadSpot, 1 - Math.exp(-delta * 10));
            renderPosition.copy(treadAt);
            heading = 0;
            lift = world.treadTop;
            treadClock += delta * pace;
            if (treadClock >= RUN.treadmill.step) {
                treadClock = 0;
                // (The preset can make the first tier pay more: whole numbers, every other step.)
                const tier = sanctuary.save.trainingTier;
                const gained = sanctuary.trainRep(preset ? treadmillBonus(preset, tier, sanctuary.save.reps, sanctuary.powerPerRep, pace / RUN.treadmill.step) : 0);
                ui?.floatText(`+${gained}`, 0x7fd3ff, toScreen(renderPosition.clone().setY(2.4)), 'ItemIcon_Energy_Blue');
                audio.play('pop', 0.8 + Math.random() * 0.2);
            }
        } else if (treading) {
            renderPosition.copy(treadAt);
            heading = 0;
            lift = world.treadTop;
        } else treadClock = 0;
        world.setBelt(treading && !stopped ? RUN.treadmill.belt * pace : 0);
        if (character) {
            character.root.position.copy(renderPosition);
            character.root.position.y += lift;
            character.root.rotation.y = heading;
            aura.root.visible = EGGS_FX.playerAura;
            if (!stopped) aura.follow(delta, character, treading || controller.movement > 0.05);
            if (!stopped) {
                if (treading) character.update(delta * pace, MOVEMENT_INPUT.run, true, 0);
                else character.update(delta, controller.movement, controller.grounded, controller.verticalVelocity);
            }
            // (Hanging and pulling up: hands on the edge, as the lava game poses it.)
            const ledge = controller.ledge;
            if (ledge && (controller.mode === 'hang' || controller.mode === 'climb')) { character.setHold(climbPose(character.metrics, ledge, controller)); climbing = true; }
            else if (climbing) {
                // (Off the edge: hands free again, or back round the egg if one was taken meanwhile.)
                if (eggRun?.carrying) eggRun.rehold(); else character.setHold({ kind: 'none' });
                climbing = false;
            }
        }
        if (!stopped) eggRun?.sync();
        // (Egg Run: the nearest egg's label, over it, so walking into it is a choice.)
        const labelled = eggRun && !launch.busy ? eggRun.labelNear(controller.position) : undefined;
        const labelSpecies = labelled ? sanctuary.species(labelled.rolled.species) : undefined;
        if (labelled && labelSpecies && EGGS_FX.eggLabels) {
            const b = sanctuary.balance;
            const carry = carryFor(preset ?? RUN_PRESETS.baseline, labelled.rolled.size, RUN.carry);
            ui?.setEggLabel({
                rarity: labelSpecies.rarity, appearance: labelled.rolled.appearance, size: labelled.rolled.size,
                income: labelSpecies.income * b.appearanceIncome[labelled.rolled.appearance] * b.sizeIncome[labelled.rolled.size] * sanctuary.incomeMultiplier,
                carry: carry.speed, jump: carry.jump, super: labelled.isSuper,
            }, toScreen(labelled.top));
            shownLabel = { species: labelled.rolled.species, size: labelled.rolled.size, rarity: labelSpecies.rarity, carry: carry.speed, jump: carry.jump, super: labelled.isSuper };
        } else { ui?.setEggLabel(undefined); shownLabel = undefined; }
        // (The vendor: idle behind the counter, turned to the player when they're near.)
        if (vendor && !stopped) {
            const near = world.nearShop(controller.position) || Math.hypot(controller.position.x - HUB.shop.x, controller.position.z - HUB.shop.z) < 5;
            const face = near ? Math.atan2(controller.position.x - vendor.root.position.x, controller.position.z - vendor.root.position.z) : -Math.PI / 2;
            vendor.root.rotation.y += Math.atan2(Math.sin(face - vendor.root.rotation.y), Math.cos(face - vendor.root.rotation.y)) * Math.min(1, delta * 6);
            vendor.update(delta, 0, true, 0);
        }

        // (The pens and their animals; the egg on its way stays out until it hatches.)
        if (`${sanctuary.save.placed.length}/${sanctuary.save.pens}` !== pensShown) {
            pensShown = `${sanctuary.save.placed.length}/${sanctuary.save.pens}`;
            world.setPens(sanctuary.save.placed.length, sanctuary.save.pens);
        }
        world.setStandTreat(sanctuary.save.gearTier);
        world.setOpen(openBiomes());
        syncGates();
        const incoming = launch.incoming;
        const placed = sanctuary.save.placed.filter(id => id !== incoming);
        const key = placed.join(',') + `|${sanctuary.save.placed.length}`;
        if (key !== penKey) {
            penKey = key;
            penAnimals.sync(sanctuary.save.placed.map(id => {
                if (id === incoming) return undefined;
                const c = sanctuary.creature(id)!;
                return { id, species: sanctuary.species(c.species)!, look: c.appearance, size: c.size, variant: c.variant };
            }).filter(<T>(x: T | undefined): x is T => !!x));
        }
        guide(delta, onPad, atBar, nearShop, stopped || !!ui?.panelOpen);
        // (Gifts: time played counts only while the game runs, from the first touch.)
        if (!stopped && firstInput) {
            for (const index of gifts.update(delta)) ui?.giftPaid(sanctuary.claimGift(index));
        }
        ui?.setGift(gifts.upcoming?.remaining);
        // (The pets: the ones following now, behind the player.)
        const following = sanctuary.save.following;
        const followKey = following.join(',');
        if (followKey !== petsKey) {
            petsKey = followKey;
            pets.sync(following.map(id => {
                const c = sanctuary.creature(id)!;
                return { id, species: sanctuary.species(c.species)!, look: c.appearance, size: c.size, variant: c.variant };
            }), renderPosition);
        }
        pets.group.visible = EGGS_FX.pets;
        // (On the ground behind the player: a jump doesn't lift them.)
        if (!stopped && EGGS_FX.pets) pets.update(delta, petOwner.copy(renderPosition).setY(0), heading);
        if (!stopped) fakePlayers?.update(delta, renderPosition, EGGS_FX.fakePlayers);
        // (The scoreboard, twice a second; a toast when the player climbs a place.)
        if (rivalCount && (boardIn -= delta) <= 0) {
            boardIn = 0.5;
            const rows = EGGS_FX.fakePlayers ? fakePlayers?.standings() : undefined;
            ui?.setStandings(rows);
            if (rows) world.setBoard(rows);
            const place = rows?.findIndex(r => r.you) ?? -1;
            if (place >= 0 && lastPlace >= 0 && place < lastPlace && rows!.length > 1) ui?.toast(place === 0 ? "You're the fastest!" : `You're #${place + 1}!`);
            if (rows && rows.length > 1) lastPlace = place;
        }
        if (!stopped) { penAnimals.update(delta); world.update(delta); updateLooks(delta); updateBagShows(delta); updateHatchTags(delta); }

        // (The camera: on the treat and the egg while they fly, else on the player.)
        sun.position.set(renderPosition.x + 8, renderPosition.y + 15, renderPosition.z - 4);
        sun.target.position.copy(renderPosition);
        if (!stopped) {
            const rate = 1 - Math.exp(-delta * 3);
            if (launch.focusing) {
                // (Out wide for the flight; in close for the hatch and the new animal.)
                const close = launch.phase === 'hatch' || launch.phase === 'show';
                cameraRig.distance += ((close ? CAMERA.revealDistance : CAMERA.flightDistance) - cameraRig.distance) * rate;
                cameraRig.pitch += ((close ? CAMERA.revealPitch : CAMERA.flightPitch) - cameraRig.pitch) * rate;
                cameraRig.yaw += Math.atan2(Math.sin(-cameraRig.yaw), Math.cos(cameraRig.yaw)) * rate;
                // (No walls for the camera here: it follows the treat over the fence and down the lane.)
                cameraRig.update(launch.focus, 0, delta, [], false, true);
            } else {
                cameraRig.distance += (CAMERA.distance - cameraRig.distance) * rate;
                cameraRig.update(renderPosition, heading, delta, physics.statics, false, controller.mode !== 'air');
            }
        }
        // (The bend: around the camera's focus, eased so it never jumps.)
        bendTarget.copy(launch.focusing ? launch.focus : renderPosition).setY(0);
        bendOrigin.lerp(bendTarget, 1 - Math.exp(-delta * 6));
        updateBend(bendOrigin, EGGS_FX.worldBend ? BEND.strength : 0);
        bendScene(scene);
        if (sky) { sky.mesh.visible = EGGS_FX.sky; sky.update(delta, camera); }
        renderer.render(scene, camera);
        const bar = progressBar();
        const barKey = `${bar.label}|${bar.value}|${bar.max}`;
        if (barKey !== shownBar) {
            hud.progression.set('main', bar, shownBar !== '');
            if (!shownBar) hud.progression.set('secondary', { value: 0, max: 1, label: '', visible: false }, false);
            shownBar = barKey;
        }
        hud.update('', false, undefined, false, '', {
            camera: cameraRig.mode, canCaptureMouse: !usesTouchControls() && cameraRig.canCaptureMouse,
            mouseCaptured: cameraRig.mouseCaptured, canRoll: false, running: true,
        }, delta);
        ui?.update(delta);
        if (bodyChoice && !bodyChoice.isOpen) { bodyChoice = undefined; syncModals(); }
        bodyChoice?.update();
        // (The wardrobe draws on the HUD's stage: its preview and card pictures need this tick.)
        wardrobePopup?.update();
        frame = requestAnimationFrame(tick);
    };

    /**
     * Egg Run's trips, for the analytics: one start each time the player walks from the hub into the lane without an
     * egg (the biome they enter), and one locked-gate bump per approach to a closed biome.
     */
    let onTrip = false;
    let bumped: string | undefined;
    function trackTrips(): void {
        const p = controller.position;
        if (!onTrip && p.z > HUB.lane.start && !eggRun?.carrying) {
            onTrip = true;
            measure('expedition', world.stripAt(p.z).biome.id, 'start');
            metrics?.note('trip');
        } else if (onTrip && p.z < HUB.bounds.front) onTrip = false;
        const gate = world.strips.find(strip => !sanctuary.save.unlocked.includes(strip.biome.id) && Math.abs(p.z - strip.start) < 1.6);
        if (gate && gate.biome.id !== bumped) {
            bumped = gate.biome.id;
            measure('gate', gate.biome.id, 'locked');
            if (metrics) { metrics.counts.gateBumps++; metrics.note('gate-locked', gate.biome.id); }
        } else if (!gate) bumped = undefined;
    }

    /** The bottom bar: power towards the next biome. */
    const progressBar = () => {
        const next = sanctuary.nextBiome;
        if (!next) return { value: 1, max: 1, label: 'All open!', visible: true };
        const biomes = sanctuary.balance.biomes;
        const previous = biomes[biomes.indexOf(next) - 1]?.power ?? 0;
        return { value: Math.max(0, sanctuary.power - previous), max: next.power - previous, label: `${running ? 'Speed' : 'Power'} for ${next.name}`, visible: true };
    };
    if (!SaveStorage.getItem(BODY_KEY)) void showBodyChoice().catch(reportError);
    frame = requestAnimationFrame(tick);

    /**
     * ?dev only: a read-only window into the game for the browser tests (games/eggs/tests/browser). The tests move with
     * real keys; this only reports (and counts frames for the frame-time check).
     */
    let frames = 0, frameTime = 0, worstFrame = 0;
    /** The egg label on screen now (tests read it). */
    let shownLabel: { species: string; size: string; rarity: string; carry: number; jump: number; super: boolean } | undefined;
    function exposeTestState(): void {
        const round = (x: number) => Math.round(x * 100) / 100;
        (window as unknown as { __eggsTest: unknown }).__eggsTest = {
            state: () => {
                const s = sanctuary.save;
                return {
                    variant: type.id, preset: preset?.id, ready: true,
                    player: { x: round(controller.position.x), y: round(controller.position.y), z: round(controller.position.z), grounded: controller.grounded },
                    cameraHeading: cameraRig.heading, treading, step, launchPhase: launch.phase, panelOpen: !!ui?.panelOpen,
                    bodyChoiceOpen: !!bodyChoice?.isOpen, paused: paused(),
                    coins: sanctuary.coins, power: s.power, catches: s.catches, creatures: s.creatures.length, placed: s.placed.length,
                    discovered: [...s.discovered], unlocked: [...s.unlocked], run: s.run ? { ...s.run } : null, reps: s.reps,
                    trainingTier: s.trainingTier, gearTier: s.gearTier, pens: s.pens,
                    prices: { luck: sanctuary.gearCost, treadmill: sanctuary.trainingCost, pen: sanctuary.penCost },
                    speed: controller.settings.speed, jumpScale: controller.jumpScale,
                    eggRun: eggRun?.debugState() ?? null, eggLabel: shownLabel ?? null, others: fakePlayers?.debugState() ?? null,
                    metrics: metrics?.summary() ?? null,
                    frames: { count: frames, average: frames ? round(frameTime / frames * 1000) : 0, worst: round(worstFrame * 1000) },
                    spots: { pen: world.penGate, shop: world.shopSpot, treadmill: world.trainingSpot, spawn: SPAWN.at, laneStart: HUB.lane.start, front: HUB.bounds.front },
                };
            },
            /** Frame times from now on (the performance check's window). */
            resetFrames: () => { frames = 0; frameTime = 0; worstFrame = 0; },
            /** A fixture: the egg in a nest becomes this size (the heavy-route checks). */
            forceEgg: (biome: string, level: number, size: Size) => eggRun?.debugForceSize(biome, level, size) ?? false,
            /** A fixture: this biome's guardian sees the player now. */
            alertGuardian: (biome: string) => eggRun?.debugAlert(biome) ?? false,
            /** An effect switch (as the dev panel's): the made-up players off for the route checks. */
            setFx: (key: keyof typeof EGGS_FX, on: boolean) => { if (key in EGGS_FX) EGGS_FX[key] = on; },
        };
    }

    // ---- dev panels (?dev): the game type switch, grants, effects ----
    async function devPanels(): Promise<void> {
        // (Its own chunk: only ?dev fetches the overlay.)
        const { DebugOverlay } = await import('core/debug/DebugOverlay');
        if (disposed) return;
        DebugOverlay.instance.initialize(true, NAMESPACE);
        const game = DebugOverlay.instance.panel('Game', { id: 'eggs.game' });
        for (const v of VARIANTS) {
            game.button(`${v.id === type.id ? '▶ ' : ''}${v.title} (${v.controls})${v.ready ? '' : ': later'}`, () => {
                if (!v.ready) { DebugOverlay.instance.toast(`${v.title} isn't built yet`); return; }
                if (v.id === type.id) return;
                session.save();
                const url = new URL(location.href);
                url.searchParams.set('type', v.id);
                location.href = url.toString();
            });
        }
        if (running && preset) {
            // (Egg Run's tunings, one per row: reloads with ?preset=. The save stays: reset it for a clean test.)
            const tuning = DebugOverlay.instance.panel('Egg Run preset', { id: 'eggs.preset' });
            for (const id of Object.keys(RUN_PRESETS)) {
                tuning.button(`${id === preset.id ? '▶ ' : ''}${id}`, () => {
                    if (id === preset.id) return;
                    session.save();
                    const url = new URL(location.href);
                    url.searchParams.set('preset', id);
                    location.href = url.toString();
                });
            }
            tuning.monitor('Run', () => metrics?.line() ?? '');
            tuning.monitor('Trips', () => metrics ? `${metrics.counts.deliveries} home, ${metrics.counts.fails} caught, ${metrics.counts.escapes}/${metrics.counts.chases} escaped` : '');
            tuning.button('Print run metrics (console)', () => {
                console.info('Egg Run metrics', JSON.stringify(metrics?.summary(), null, 1), metrics?.events);
                DebugOverlay.instance.toast('Run metrics in the console');
            });
        }
        const panel = DebugOverlay.instance.panel('Dev', { id: 'eggs.dev' });
        panel.button('+1000 coins', () => sanctuary.grant(1000));
        panel.button('+25 power', () => sanctuary.grant(0, 25));
        panel.button('+1M coins', () => sanctuary.grant(1_000_000));
        panel.button('Open every biome', () => sanctuary.grant(0, Math.max(0, (sanctuary.balance.biomes.at(-1)?.power ?? 0) - sanctuary.power)));
        panel.button('Next gift now', () => { const next = gifts.upcoming; if (next) for (const i of gifts.update(next.remaining + 0.01)) ui?.giftPaid(sanctuary.claimGift(i)); });
        panel.button('Reset this save (reloads)', () => { session.reset(); SaveStorage.removeItem(BODY_KEY); location.reload(); });
        panel.monitor('Coins', () => `${sanctuary.coins} (+${formatIncome(sanctuary.incomePerSecond)}/s)`);
        panel.monitor('Power', () => `${sanctuary.power}, ${sanctuary.save.unlocked.join(', ')}`);
        panel.monitor('Catches', () => `${sanctuary.save.catches}, ${sanctuary.save.discovered.length} species`);
        panel.monitor('Guide', () => step);
        panel.monitor('Rebirth', () => `${sanctuary.save.rebirths}, next ${formatBalance(sanctuary.rebirthCost)}, x${sanctuary.incomeMultiplier.toFixed(2)}`);
        panel.monitor('Pets', () => `${sanctuary.save.following.length}/${sanctuary.followSlots} +${Math.round(sanctuary.followBonus * 100)}%`);
        // (Cheats, to look round the game: never saved, off on reload.)
        if (running) {
            const cheats = DebugOverlay.instance.panel('Cheats', { id: 'eggs.cheats' });
            cheats.toggle(CHEATS, 'openAll', { label: 'Open all areas (no power needed)', persist: false, onChange: on => {
                if (eggRun) { eggRun.cheats.openAll = on; if (on) eggRun.loadGuardians().catch(reportError); }
                world.setOpen(openBiomes());
                syncGates();
            } });
            cheats.toggle(CHEATS, 'god', { label: 'God mode (no catch, no lava)', persist: false, onChange: on => { if (eggRun) eggRun.cheats.god = on; } });
            cheats.toggle(CHEATS, 'fly', { label: 'Fly (Space/E up, Shift/Q down)', persist: false, onChange: on => {
                // (Off: falls from where it is.)
                if (!on) controller.teleport(controller.position.clone(), controller.heading);
            } });
            cheats.number(CHEATS, 'flySpeed', { label: 'Fly speed (m/s)', min: 4, max: 60, step: 1, persist: false });
            cheats.button('Go home', () => controller.teleport(new THREE.Vector3(...SPAWN.at), SPAWN.heading));
            // (Down the lane: the start of each biome, facing in, a little up when flying.)
            for (const strip of world.strips) {
                cheats.button(`Go to ${strip.biome.name}`, () => controller.teleport(new THREE.Vector3(0, CHEATS.fly ? 4 : 0.5, strip.start + 2), 0));
            }
        }
        const fx = DebugOverlay.instance.panel('Effects', { id: 'eggs.effects' });
        for (const key of Object.keys(EGGS_FX) as (keyof typeof EGGS_FX)[]) fx.toggle(EGGS_FX, key, { label: key });
    }

    return () => {
        disposed = true;
        cancelAnimationFrame(frame);
        session.save();
        abort.abort();
        input.dispose();
        gameplay?.dispose();
        handler.onPause.remove(pause);
        handler.onResume.remove(resume);
        SoundManager.instance.onMuteChange.remove(mute);
        PlatformHandler.backButton = null;
        cameraRig.dispose();
        orbit.dispose();
        launch.dispose();
        eggRun?.dispose();
        wingShop.dispose();
        vendor?.dispose();
        flash.remove();
        penAnimals.dispose();
        aura.dispose();
        pets.dispose();
        fakePlayers?.dispose();
        portraits.dispose();
        sky?.dispose();
        bodyChoice?.destroy();
        character?.dispose();
        disposeObject(scene);
        renderer.dispose();
        walkHint.dispose();
        hud.dispose();
        audio.dispose();
    };
}

let stopped = false;
let stop: (() => void) | undefined;
const dispose = () => { stopped = true; stop?.(); };
import.meta.hot?.dispose(dispose);
window.addEventListener('pagehide', (event) => { if (!event.persisted) dispose(); }, { once: true });
void start().then((cleanup) => {
    if (stopped) cleanup();
    else stop = cleanup;
}).catch((error: unknown) => { loader.hide(); reportError(error, true); });

/** Hands on the edge while hanging and pulling up, feet against the wall (the lava game's pose, as there). */
function climbPose(metrics: CharacterMetrics, ledge: NonNullable<FreeController['ledge']>, controller: FreeController): HoldPose {
    const heading = controller.heading;
    const right = new THREE.Vector3(-Math.cos(heading), 0, Math.sin(heading));
    const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const grip = ledge.point.clone().addScaledVector(ledge.normal, -0.04);
    grip.y += 0.03;
    const width = metrics.shoulderWidth * 0.55 + 0.05;
    const position = controller.position;
    const foot = (sign: number) => {
        const up = controller.mode === 'climb' && controller.climbProgress > 0.5;
        return position.clone().addScaledVector(right, sign * metrics.hipWidth / 2)
            .addScaledVector(forward, up ? 0 : 0.2).setY(position.y + metrics.ankle + (up ? 0 : 0.1));
    };
    return { kind: 'ledge', right: grip.clone().addScaledVector(right, width), left: grip.clone().addScaledVector(right, -width),
        rightFoot: foot(1), leftFoot: foot(-1) };
}
