// Floor is Lava: an obstacle course over lava, on the character package (games/character): its Studio Humanoid,
// FreeController, CameraRig, PlayHud, wardrobe, economy, shop, lucky wheel and reward feedback, used as they are.
// Only moving and jumping (running is always on; no grab button, ladders or roll): a jump at a toy block too tall to
// land on grabs its top and climbs up by itself. Coins on the course level the
// player up at once (faster, higher jumps); the four checkpoints give trophies. Saves under lava.*.

import * as THREE from 'three';
import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FreeController } from '../character/game/FreeController';
import { CameraRig } from '../character/game/CameraRig';
import { PhysicsWorld } from '../character/game/Physics';
import { PlayerInput } from '../character/game/PlayerInput';
import { PlayHud } from '../character/game/PlayHud';
import { MOVEMENT_INPUT, usesTouchControls } from '../character/game/Controls';
import { createCustomizationDemo } from '../character/game/CustomizationDemo';
import { loadControlsAtlas, loadEconomyAtlas, loadUiAtlas } from '../character/customization/assets';
import { WardrobeParts } from '../character/customization/parts';
import { LavaTransition } from './game/LavaTransition';
import { FRAMES, HUB_SPAWN, KEY_ROOMS, PLAN_ROOMS, ROOM_COUNT, ROOM_DIFFICULTIES, ROOM_NUMBER, SUMMIT_TROPHY, TROPHY_NUMBER, WINGS } from './game/House';
import { HubShop, type DrawIcon, type StandPrompt } from './game/HubShop';
import { RoomSigns } from './game/RoomSigns';
import { PORTAL_WINGS, Portals, type PortalPrompt } from './game/Portals';
import { BodyChoice } from './game/BodyChoice';
import { MovementTutorial } from './game/MovementTutorial';
import { LavaGuide } from './game/LavaGuide';
import { WayArrows } from './game/WayArrows';
import keyIcon from './assets/images/key.png?url';
import { IconButton, MapViewer, type MapSpot } from './game/MapSnapshot';
import { Runners } from './game/Runners';
import { Ragdoll } from '../character/game/Ragdoll';
import { Aura } from '../character/customization/Aura';
import type { CustomizationPopup } from '../character/customization/Popup';
import { createStoredEconomy } from '../character/economy/demo';
import type { Economy } from '../character/economy/Economy';
import { EconomyShop } from '../character/economy/EconomyShop';
import { RewardWheel } from '../character/economy/RewardWheel';
import { RewardFeedback } from '../character/economy/RewardFeedback';
import { ChestOpening } from '../character/economy/ChestOpening';
import { disposeObject } from '../character/packs/runtime';
import type { CharacterInstance, CharacterLook, CharacterMetrics, HoldPose } from '../character/packs/types';
import blockPack from '../character/packs/block';
import PlatformHandler, { type AdMobConfig, type IapConfig } from 'core/platforms/PlatformHandler';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import { GameplaySession } from 'core/platforms/GameplaySession';
import { SaveStorage } from 'core/platforms/SaveStorage';
import { AudioChannels } from 'core/audio/AudioChannels';
import SoundManager from 'core/audio/SoundManager';
import music from '../character/assets/audio/music.mp3?url';
import click from '../character/assets/audio/click.ogg?url';
import reward from '../character/assets/audio/reward.ogg?url';
// (Jump and land: made from the footsteps (ffmpeg), the same floor: a push-off; both feet coming down.)
import jump from './assets/audio/jump.ogg?url';
import coinSound from './assets/audio/coin.ogg?url';
import levelSound from './assets/audio/level.ogg?url';
import winSound from './assets/audio/win.ogg?url';
import burnSound from './assets/audio/burn.ogg?url';
import sizzleSound from './assets/audio/sizzle.ogg?url';
import landSound from './assets/audio/land.ogg?url';
import grabSound from './assets/audio/grab.ogg?url';
import whooshSound from './assets/audio/whoosh.ogg?url';
import popSound from './assets/audio/pop.ogg?url';
import step0 from './assets/audio/step-0.ogg?url';
import step1 from './assets/audio/step-1.ogg?url';
import step2 from './assets/audio/step-2.ogg?url';
import step3 from './assets/audio/step-3.ogg?url';
import step4 from './assets/audio/step-4.ogg?url';
import { MoveSounds } from '../character/game/MoveSounds';
import mapIcon from './assets/images/map.png?url';
import handIcon from './assets/images/tutorial_hand.png?url';
import shopIcon from './assets/images/shop.png?url';
import { RewardChest } from 'core/ui/chest/RewardChest';
import platformConfig from './platforms.config.json';
import { LavaCourse, preloadCourse } from './game/LavaCourse';
import { LavaProgress, PROGRESS_KEY } from './game/LavaProgress';
import { ANALYTICS_KEY, LavaAnalytics } from './game/LavaAnalytics';
import { ECONOMY_KEY, LAVA_ECONOMY } from './game/LavaEconomy';
import { CAMERA, CHEST, COINS, SKY_HUB, FORGIVING, GAMEPLAY, GEMS, GUIDE_ON, HUD_LANDSCAPE, BUY_FINGER, KEYS, LAVA, LAVA_FX, LEVELS, TROPHIES } from './game/LavaConfig';
import { themeOf, themeStarts } from './game/WallThemes';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { CornerCamera } from '../character/game/PlayOptions';
import { LevelBurst, LevelFx, RespawnFx } from './game/LevelFx';
import './style.css';

const NAMESPACE = 'lava';

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing element: ${id}`);
    return found;
}

/** Logged; on screen too with ?debug, or when the game couldn't start (a phone has no console). */
function reportError(error: unknown, fatal = false): void {
    console.error('Lava:', error);
    if (!fatal && !new URLSearchParams(location.search).has('debug')) return;
    let box = document.getElementById('error');
    if (!box) {
        box = document.createElement('div');
        box.id = 'error';
        document.body.append(box);
    }
    box.textContent = error instanceof Error ? error.message : String(error);
}

/** The loading cover (PIXI, made once the HUD's there); how far loading's got, for it. */
let transition: LavaTransition | undefined;
let loadShare = 0.04;
/** When each loading step was reached (ms since the page started): ?dev logs them when the cover opens. */
const loadMarks: [number, number][] = [];
function loaded(share: number): void {
    loadMarks.push([share, performance.now()]);
    loadShare = share;
    transition?.progress(share);
}

async function start(): Promise<() => void> {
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
    loaded(0.15);
    // (Everything later steps need that waits on nothing else: fetched now, side by side (one after another, each waited
    // for, made the load slow). Awaited where it's used; a failure is reported there.)
    const early = <T,>(promise: Promise<T>): Promise<T> => { promise.catch(() => undefined); return promise; };
    const later = {
        map: early(PIXI.Assets.load<PIXI.Texture>(mapIcon)), shop: early(PIXI.Assets.load<PIXI.Texture>(shopIcon)),
        hand: early(PIXI.Assets.load<PIXI.Texture>(handIcon)), chest: early(RewardChest.load()), course: early(preloadCourse()),
    };
    const [, controls, economyIcons, keyTexture, uiAtlas] = await Promise.all([
        SaveStorage.load([`${NAMESPACE}.audio.music`, `${NAMESPACE}.audio.sfx`, PROGRESS_KEY, ANALYTICS_KEY]),
        loadControlsAtlas(), loadEconomyAtlas(), PIXI.Assets.load<PIXI.Texture>(keyIcon), loadUiAtlas(),
    ]);
    // (The hub's stands: the HUD's own coin, gem and video icons, on their price tags and on the stand's button.)
    // (The keys' icon (the library's gold key) into both atlases: the wallet's and the shop's.)
    controls.Economy_Key = economyIcons.Economy_Key = keyTexture;
    // (The wardrobe's atlas first: the only one with the grey button (a locked portal, too dear to buy).)
    const icons = { ...uiAtlas, ...controls, ...economyIcons };
    const drawIcon: DrawIcon = (context, name, x, y, size) => {
        const texture = icons[name];
        const source = (texture?.baseTexture.resource as { source?: CanvasImageSource } | undefined)?.source;
        if (!texture || !source) return;
        const { frame } = texture;
        context.drawImage(source, frame.x, frame.y, frame.width, frame.height, x, y + (size - size * frame.height / frame.width) / 2,
            size, size * frame.height / frame.width);
    };
    loaded(0.3);
    const audio = new AudioChannels({
        storage: SaveStorage, storageKey: `${NAMESPACE}.audio`, report: reportError,
        music: { src: music, volume: 0.18 },
        sounds: {
            click: { src: click, volume: 0.35 }, reward: { src: reward, volume: 0.45 }, jump: { src: jump, volume: 0.2 },
            coin: { src: coinSound, volume: 0.3 }, level: { src: levelSound, volume: 0.5 }, win: { src: winSound, volume: 0.5 },
            burn: { src: burnSound, volume: 0.45 }, sizzle: { src: sizzleSound, volume: 0.6 }, land: { src: landSound, volume: 0.22 },
            grab: { src: grabSound, volume: 0.3 }, whoosh: { src: whooshSound, volume: 0.3 }, pop: { src: popSound, volume: 0.2 },
            ...Object.fromEntries([step0, step1, step2, step3, step4].map((src, i) => [`step-${i}`, { src, volume: 0.14 }])),
        },
    });
    const progress = new LavaProgress();
    // (?dev=1 as the other games, or ?debug: the debug panels, the map, the wardrobe's dev bits.)
    const params = new URLSearchParams(location.search);
    const dev = Boolean(params.get('dev') || params.get('debug') || params.has('debug'));

    // ---- the 3D world ----
    const canvas = element('world', HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    // (Indoors: warm light from above, the lava's glow from below, a warm haze down the long rooms.)
    scene.background = new THREE.Color('#4a2214');
    scene.fog = new THREE.Fog('#7a1c0c', 26, 70);
    scene.add(new THREE.HemisphereLight('#fff1dc', '#ff6a2a', 2.7));
    const sun = new THREE.DirectionalLight('#fff0d9', 2.1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, far: 60 });
    sun.shadow.normalBias = 0.025;
    scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, 140);
    // (Out in the open (the tower's top, the sky hub's roof: House's `open` wings): the haze eases to a blue sky, the view
    // reaches far, the land far below. Indoors as ever. LAVA_FX.openSky off: indoors' look everywhere.)
    const SKY = {
        indoor: { background: new THREE.Color('#4a2214'), fog: new THREE.Color('#7a1c0c'), near: 26, far: 70, view: 140 },
        outdoor: { background: new THREE.Color('#8fd0ff'), fog: new THREE.Color('#cdeaff'), near: 70, far: 520, view: 700 },
        ease: 1.5,
    };
    let skyShare = 0;
    const land = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#79b85a', roughness: 1 }));
    land.position.y = -0.6;
    land.visible = false;
    scene.add(land);
    const updateSky = (delta: number) => {
        const wing = (course?.roomAt(controller.position.x, controller.position.z) ?? 0) - 1;
        const target = LAVA_FX.openSky && WINGS[wing]?.open ? 1 : 0;
        if (target === skyShare) return;
        skyShare = target > skyShare ? Math.min(1, skyShare + delta * SKY.ease) : Math.max(0, skyShare - delta * SKY.ease);
        const { indoor, outdoor } = SKY;
        (scene.background as THREE.Color).copy(indoor.background).lerp(outdoor.background, skyShare);
        const fog = scene.fog as THREE.Fog;
        fog.color.copy(indoor.fog).lerp(outdoor.fog, skyShare);
        fog.near = THREE.MathUtils.lerp(indoor.near, outdoor.near, skyShare);
        fog.far = THREE.MathUtils.lerp(indoor.far, outdoor.far, skyShare);
        camera.far = THREE.MathUtils.lerp(indoor.view, outdoor.view, skyShare);
        camera.updateProjectionMatrix();
        land.visible = skyShare > 0;
    };
    const physics = new PhysicsWorld();
    // (Ledges on, but only the toy blocks' (each frame: everything else's ledge flag off).)
    const controller = new FreeController({}, { ledges: true, ladders: false, roll: false });
    const moveSounds = new MoveSounds(controller, (name, rate) => audio.play(name, rate),
        { steps: ['step-0', 'step-1', 'step-2', 'step-3', 'step-4'], jump: 'jump', land: 'land', grab: 'grab' });
    // (The landing assist from the Gameplay options: on, it reaches GAMEPLAY.snapReach.)
    const applyLevel = () => Object.assign(controller.settings, progress.movement(), FORGIVING, {
        landAssist: GAMEPLAY.autoSnap ? GAMEPLAY.snapReach : 0, landAssistSpeed: GAMEPLAY.snapSpeed,
        landAssistAngle: GAMEPLAY.snapAngle, landAssistInset: GAMEPLAY.snapInset });
    applyLevel();

    // ---- state shared by the callbacks ----
    /** Into a new wing (or after a respawn): the camera eases round to look down it, till the player turns it (the
     * character package's corner camera; on with LAVA_FX.cornerCamera, CAMERA.turnRate a second). */
    const corner = new CornerCamera();
    const cornerOptions = { get cornerCamera() { return LAVA_FX.cornerCamera; }, get cornerRate() { return CAMERA.turnRate; } };
    let character: CharacterInstance | undefined;
    let wardrobePopup: CustomizationPopup | undefined;
    /** The first time: boy or girl (over everything till picked). */
    let bodyChoice: BodyChoice | undefined;
    let economyShop: EconomyShop | undefined;
    let rewardWheel: RewardWheel | undefined;
    let chestOpening: ChestOpening | undefined;
    let gameplay: GameplaySession | undefined;
    let course: LavaCourse | undefined;
    let hubShop: HubShop | undefined;
    let platformPaused = false;
    let mapOpen = false;
    /** The MAP button, once there (a press on it doesn't turn the camera). */
    const hudExtras: PIXI.Container[] = [];
    let onWardrobePad = false;
    /** Into the lava or knocked out: the respawn coming keeps the camera as it was. */
    let died = false;
    /** The room you're in (its number; 0: the hub, a safe room's between, or none): for analytics. */
    const roomNumberHere = (): number => {
        const wing = course?.roomAt(controller.position.x, controller.position.z) ?? -1;
        return wing > 0 ? ROOM_NUMBER[wing - 1] ?? 0 : 0;
    };
    /** The furthest room the camera's turned round for this run: going back into one you've been in (after a death)
     * never turns it again. A portal or home: from there. */
    let turnedFor = 0;
    let pagePaused = false;
    let disposed = false;
    const look: CharacterLook = {};
    const aura = new Aura(scene);
    const popupOpen = () => !!bodyChoice?.isOpen || !!wardrobePopup?.isOpen || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
    const paused = () => mapOpen || platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || popupOpen();

    const tryJump = () => { if (input.enabled && !character?.busy && !course?.frozen) controller.jump(); };
    // (Let go: a jump still rising is cut short (JUMP.cut): a tap hops, a hold jumps full.)
    const releaseJump = () => controller.releaseJump();
    const hud = new PlayHud({
        move: (x, y) => input.setAnalog(x, y),
        jump: tryJump,
        jumpRelease: releaseJump,
        grab: () => undefined, attack: () => undefined, throw: () => undefined, roll: () => undefined, toggleRun: () => undefined,
        customize: () => { void openWardrobe(); },
        cycleCamera: () => undefined,
        toggleMouseCapture: () => toggleMouseCapture(),
        releaseMouse: () => cameraRig.releaseMouse(),
        settingsToggled: (_open, commercial) => syncModals(commercial),
        report: reportError,
    }, controls, { jump: 'Green', grab: 'Yellow', attack: 'Red', throw: 'Purple', customize: 'Blue' }, audio, { grab: false, run: false, settings: dev ? 'all' : 'sound' });
    hud.landscape = HUD_LANDSCAPE;
    const parts = new WardrobeParts(controls);
    // (Over everything till the game's drawing: the HUD would show unplaced meanwhile.)
    transition = new LavaTransition(hud.app, parts);
    transition.progress(loadShare);
    // (The first time's boy-or-girl portraits: made now, alongside the rest of the load (shown once it's done).)
    const bodyChoiceReady = progress.body ? undefined : early(BodyChoice.create(blockPack, () => hud.app.screen, async body => {
        const wardrobe = wardrobePopup!.wardrobe;
        const item = wardrobe.items.find(item => item.section === 'body' && item.look.body === body && !item.hidden);
        if (item && !wardrobe.wearing(item)) await wardrobe.equip(item);
        progress.chooseBody(body);
        if (LAVA_FX.interactSounds) audio.play('pop');
    }, reportError));
    const hudCanvas = hud.app.view as HTMLCanvasElement;
    const orbit = new OrbitControls(camera, hudCanvas);
    orbit.enabled = false;
    const cameraRig = new CameraRig(camera, hudCanvas, orbit, (event) => paused() || !!event && (hud.containsPoint(event.clientX, event.clientY)
        || hudExtras.some(extra => extra.worldVisible && extra.getBounds().contains(event.clientX, event.clientY))));
    cameraRig.yaw = 0;
    cameraRig.distance = CAMERA.distance;
    cameraRig.pitch = CAMERA.pitch;
    Object.assign(cameraRig.limits, CAMERA.limits);
    const toggleMouseCapture = () => {
        if (usesTouchControls() || popupOpen()) return;
        void cameraRig.toggleMouseCapture().catch(reportError);
    };
    const input = new PlayerInput(element('stick', HTMLDivElement), element('knob', HTMLDivElement),
        element('jump', HTMLButtonElement), element('grab', HTMLButtonElement), {
            jump: tryJump, jumpRelease: releaseJump, interact: () => undefined, throw: () => undefined, cycleCamera: () => undefined,
            customize: () => { void openWardrobe(); }, toggleMouseCapture, showControls: () => hud.toggleControls(),
        });

    const abort = new AbortController();
    const options = { signal: abort.signal };
    // (A long press: no context menu, no selection, no drag-out ghost image.)
    for (const name of ['contextmenu', 'selectstart', 'dragstart'] as const) {
        window.addEventListener(name, event => event.preventDefault(), options);
    }
    const startAudio = () => { audio.start(); gameplay?.begin(); LavaAnalytics.touched(); };
    window.addEventListener('pointerdown', startAudio, { ...options, capture: true });
    window.addEventListener('keydown', startAudio, { ...options, capture: true });
    hudCanvas.addEventListener('pointerup', event => { if (hud.containsPoint(event.clientX, event.clientY)) audio.play('click'); }, options);

    const applyModals = () => {
        const blocked = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!bodyChoice?.isOpen || !!wardrobePopup?.blocksGameplay
            || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
        input.enabled = !blocked;
        hud.setModal(blocked, !!chestOpening?.revealing && !rewardWheel?.isOpen && !economyShop?.isOpen && !wardrobePopup?.isOpen);
        const effectsPaused = platformPaused || pagePaused || !!gameplay?.adPlaying;
        feedback.setPaused(effectsPaused);
        chestOpening?.setPaused(effectsPaused);
        if (blocked) character?.cancelAction();
    };
    const syncModals = (settingsCommercial = true) => {
        gameplay?.setPopup('settings', hud.controlsOpen, settingsCommercial);
        gameplay?.setPopup('wardrobe', !!wardrobePopup?.isOpen);
        gameplay?.setPopup('economy', !!economyShop?.isOpen);
        gameplay?.setPopup('wheel', !!rewardWheel?.isOpen);
        gameplay?.setPopup('chest-opening', !!chestOpening?.isOpen);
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

    // ---- economy, shop, wheel, reward feedback (the package's) ----
    const mount = { stage: hud.app.stage, screen: () => hud.app.screen };
    loaded(0.4);
    const economy = await createStoredEconomy(LAVA_ECONOMY, ECONOMY_KEY,
        { rewarded: async placement => { const result = await gameplay!.watchRewarded(placement); LavaAnalytics.adOffer(placement, result); return result; }, report: reportError }, platform);
    economyShop = new EconomyShop(economy, mount, {
        toggled: () => syncModals(),
        displayBalance: id => hud.wallet?.displayBalance(id) ?? economy.balance(id),
        blocked: () => !!chestOpening?.isOpen,
        useItem: async () => undefined,
    });
    hud.attachEconomy(economy, (currency, lane) => {
        if (wardrobePopup?.isOpen || rewardWheel?.isOpen) return;
        cameraRig.releaseMouse();
        LavaAnalytics.panel('shop');
        void economyShop!.open(currency, lane).catch(reportError);
    }, { chests: false, hidden: ['keys'] });
    // (Down the right: the trophies, then the keys (its +: the keys' shop).)
    hud.attachItemCounter(economy, 'trophies');
    hud.attachCounter(economy, 'keys', { kind: 'currency', plus: () => {
        if (wardrobePopup?.isOpen || rewardWheel?.isOpen) return;
        audio.play('click');
        cameraRig.releaseMouse();
        LavaAnalytics.panel('keys');
        void economyShop!.open('keys').catch(reportError);
    } });
    const feedback = new RewardFeedback(economy, parts, {
        screen: mount.screen,
        target: (currency, item) => rewardWheel?.isOpen ? rewardWheel.target(currency)
            : economyShop?.isOpen ? economyShop.target(currency) : hud.rewardTarget(currency, item),
        hold: (id, amount) => hud.wallet!.hold(id, amount),
        release: (id, amount) => hud.wallet!.release(id, amount),
        sound: () => audio.play('reward'),
    });
    chestOpening = new ChestOpening(mount, parts, () => { cameraRig.releaseMouse(); syncModals(); }, () => audio.play('click'));
    let wheelReveal: ((origin?: PIXI.Point) => void) | undefined;
    const unsubscribeRewards = economy.onReward(event => {
        const reveal = feedback.prepare(event);
        const present = (origin?: PIXI.Point) => { if (event.chest) chestOpening!.present(event, reveal); else reveal(origin); };
        if (event.source === 'wheel') wheelReveal = present;
        else present();
    });
    rewardWheel = await RewardWheel.create(economy, mount, parts, {
        toggled: () => { cameraRig.releaseMouse(); syncModals(); },
        canOpen: () => !paused(),
        blocked: () => !!chestOpening?.isOpen,
        displayBalance: id => hud.wallet!.displayBalance(id),
        reveal: origin => { wheelReveal?.(origin); wheelReveal = undefined; },
        tap: () => audio.play('click'),
    });
    hud.attachWheel(rewardWheel.button);
    mount.stage.addChild(feedback.view);
    const flyLayer = new PIXI.Container();
    flyLayer.eventMode = 'none';
    const flash = new PIXI.Graphics();
    flash.eventMode = 'none';
    flash.alpha = 0;
    mount.stage.addChild(flyLayer, flash);
    PlatformHandler.backButton = () => {
        if (chestOpening?.isOpen) chestOpening.open();
        else if (rewardWheel?.isOpen) rewardWheel.close();
        else if (economyShop?.isOpen) economyShop.close();
        else if (wardrobePopup?.isOpen) wardrobePopup.close();
        else if (hud.controlsOpen) hud.toggleControls();
        else return false;
        return true;
    };

    // ---- the character and its wardrobe ----
    let loadToken = 0;
    async function rebuild(): Promise<boolean> {
        const token = ++loadToken;
        try {
            const next = await blockPack.create({ ...look });
            if (disposed || token !== loadToken) { next.dispose(); return false; }
            character?.dispose();
            character = next;
            controller.configure(next.metrics);
            scene.add(next.root);
            return true;
        } catch (error) {
            reportError(error);
            return false;
        }
    }
    loaded(0.5);
    let knownCosmetics = new Set<string>();
    wardrobePopup = await createCustomizationDemo(blockPack, economy, async (saved) => {
        if (!wardrobePopup?.isOpen && saved.owned.some(id => !knownCosmetics.has(id))) hud.setCustomizeNotice(true);
        knownCosmetics = new Set(saved.owned);
        Object.assign(look, saved.look);
        if (!await rebuild()) throw new Error('Could not apply the outfit');
        aura.set(saved.aura);
    }, () => syncModals(), reportError, { masterColor: '#e0662f', pattern: 'diamonds' }, mount, dev, platform, NAMESPACE,
        item => hubShop?.priceOf(item));
    const saved = wardrobePopup.wardrobe.snapshot();
    knownCosmetics = new Set(saved.owned);
    Object.assign(look, saved.look);
    aura.set(saved.aura);
    if (!await rebuild()) throw new Error('Could not build the character');
    let opening = false;
    /**
     * The wardrobe (shown once something's been bought at the hub's stands): only what you own, and one item to get for
     * an ad (a different one each day; never one a stand's showing). Buying is the stands' job.
     */
    async function openWardrobe(): Promise<void> {
        if (opening || !wardrobePopup || paused() || !hubShop?.ownsAny) return;
        opening = true;
        LavaAnalytics.panel('wardrobe');
        cameraRig.releaseMouse();
        const wardrobe = wardrobePopup.wardrobe;
        const candidates = wardrobe.items.filter(item => !item.free && !item.hidden && item.rewarded && !wardrobe.owns(item)
            && !hubShop!.showing(item) && (!!item.thumbnail || !!item.thumbnailsByBody || !!item.aura));
        const ad = candidates[Math.floor(Date.now() / 86400000) % Math.max(1, candidates.length)];
        try {
            await wardrobePopup.open({ dev, visible: item => wardrobe.owns(item) || item === ad,
                methods: item => item === ad ? ['rewarded'] : [] });
            hud.setCustomizeNotice(false);
        } catch (error) { reportError(error); }
        finally { opening = false; syncModals(); }
    }

    // ---- coins, levels, trophies ----
    const projected = new THREE.Vector3();
    const toScreen = (at: THREE.Vector3): PIXI.Point => {
        projected.copy(at).project(camera);
        return new PIXI.Point((projected.x + 1) / 2 * hud.app.screen.width, (1 - projected.y) / 2 * hud.app.screen.height);
    };
    /**
     * A coin's worth flies from where it was to the wallet, counted in as it lands. `scatter`: first thrown out that far
     * (px, a random way) instead of lifted; `delay` before it goes (s).
     */
    const FLY_ICONS: Record<string, string> = { coins: 'Economy_Coin', cash: 'Economy_Cash', gems: 'Economy_Gem' };
    const flyCoin = (from: PIXI.Point, amount: number, scatter = 0, delay = 0, currency = 'coins') => {
        const wallet = hud.wallet;
        if (!wallet || !LAVA_FX.coinFly) return;
        wallet.hold(currency, amount);
        const icon = parts.sprite(FLY_ICONS[currency] ?? FLY_ICONS.coins, scatter ? 56 : 46);
        icon.position.copyFrom(from);
        flyLayer.addChild(icon);
        const to = hud.rewardTarget(currency);
        const angle = Math.random() * Math.PI * 2;
        const out = scatter
            ? { x: from.x + Math.cos(angle) * scatter, y: from.y + Math.sin(angle) * scatter * 0.6, duration: 0.3, ease: 'power2.out' }
            : { y: Math.max(40, from.y - 120), duration: 0.16, ease: 'power2.out' };
        icon.visible = !delay;
        gsap.timeline({ delay, onStart: () => { icon.visible = true; }, onComplete: () => {
            icon.destroy();
            wallet.release(currency, amount);
            if (scatter) audio.play('coin', 1.3);
        } })
            .to(icon, out)
            .to(icon, { x: to.x, y: to.y, duration: 0.42, ease: 'power2.in' })
            .to(icon.scale, { x: icon.scale.x * 0.6, y: icon.scale.y * 0.6, duration: 0.42 }, '<');
    };
    let earning = Promise.resolve();
    /** Queued, so a run of coins saves in order. */
    const earn = (work: () => Promise<void>) => { earning = earning.then(work).catch(reportError); };
    const levelFx = new LevelFx(parts, () => hud.app.screen);
    // (Over the banner: the coins pouring from it, then the lava's flash.)
    mount.stage.addChild(levelFx.view, flyLayer, flash);
    const burst = new LevelBurst();
    scene.add(burst.view);
    const respawnFx = new RespawnFx();
    scene.add(respawnFx.view);
    /** Knocked out by a hazard: limp till the course puts you back. */
    let ragdoll: { body: Ragdoll; character: CharacterInstance } | undefined;
    // (The ragdoll's floor: the highest top under (x, z) no higher than maxY; else the lava.)
    const groundAt = (x: number, z: number, maxY: number) => {
        let top = LAVA.top;
        for (const box of physics.colliders()) {
            if (x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z && box.max.y <= maxY) top = Math.max(top, box.max.y);
        }
        return top;
    };
    const endRagdoll = () => {
        ragdoll?.body.restore();
        ragdoll = undefined;
    };
    /** A level up, at once: faster and higher now, the banner, the burst, and its bonus coins pouring from the banner. */
    const levelUp = (level: number) => {
        LavaAnalytics.levelUp(level);
        applyLevel();
        audio.play('level');
        burst.play(controller.position);
        const bonus = LEVELS.bonus(level);
        levelFx.banner(level, (middle) => {
            earn(async () => {
                await economy.earn({ currencies: { coins: bonus } });
                // (In ten pieces, one after another; the last takes what's left.)
                const pieces = Math.min(10, bonus);
                const each = Math.floor(bonus / pieces);
                for (let i = 0; i < pieces; i++) {
                    const amount = i === pieces - 1 ? bonus - each * (pieces - 1) : each;
                    if (LAVA_FX.coinFly) flyCoin(middle, amount, 32, 0.45 + i * 0.07);
                }
            });
        });
    };
    /** A streak: pickups close together climb in pitch and their "+N" grows. */
    let streak = 0;
    let lastPickup = -Infinity;
    loaded(0.65);
    course = await LavaCourse.create({
        scene, physics, controller, character: () => character,
        coin: (at, gem) => {
            const now = performance.now() / 1000;
            streak = now - lastPickup < COINS.streak ? streak + 1 : 0;
            lastPickup = now;
            const value = gem ? GEMS.value : COINS.value(progress.level);
            const from = toScreen(at);
            const step = Math.min(streak, COINS.pitchMax);
            audio.play(gem ? 'reward' : 'coin', LAVA_FX.streakPitch ? 1 + step * COINS.pitch : 1);
            levelFx.pop(from, `+${value}`, gem ? 46 : 28 + Math.min(streak, 10) * 2.4, gem ? 0xe6a8ff : 0xffd84a);
            earn(async () => {
                await economy.earn({ currencies: gem ? { gems: value } : { coins: value } });
                flyCoin(from, value, gem ? 70 : 0, 0, gem ? 'gems' : 'coins');
            });
            LavaAnalytics.pickup(gem);
            for (const level of progress.collect(gem ? GEMS.xp : 1)) levelUp(level);
        },
        trophy: (stage) => {
            // (The sky hub's is the summit's gold. Past the table's end (the generated runs), its last prize again.)
            const summit = stage === SUMMIT_TROPHY;
            LavaAnalytics.trophy(stage, summit);
            audio.play(summit ? 'win' : 'reward');
            const prize = Math.min(stage, TROPHIES.reward.length) - 1;
            earn(() => economy.earn({ currencies: { coins: TROPHIES.reward[prize], cash: TROPHIES.cash[prize] }, items: { trophies: 1 } }, {
                title: summit ? 'SUMMIT! GOLD TROPHY' : `CHECKPOINT ${stage}!`, icon: 'Economy_Trophy', confetti: true }));
        },
        knocked: (push) => {
            if (!died) LavaAnalytics.died(roomNumberHere(), 'trap');
            died = true;
            audio.play('burn');
            character?.cancelAction();
            endRagdoll();
            if (character && LAVA_FX.ragdoll) {
                character.setHold({ kind: 'none' });
                holding = false;
                try {
                    ragdoll = { body: new Ragdoll(character.root, push, groundAt), character };
                } catch (error) { reportError(error); }
            }
            if (!LAVA_FX.flash) return;
            const { width, height } = hud.app.screen;
            flash.clear().beginFill(0xffffff).drawRect(0, 0, width, height).endFill();
            gsap.killTweensOf(flash);
            gsap.fromTo(flash, { alpha: 0.5 }, { alpha: 0, duration: 0.5, ease: 'power2.out' });
        },
        burned: () => {
            if (!died) LavaAnalytics.died(roomNumberHere(), 'lava');
            died = true;
            audio.play('burn');
            if (LAVA_FX.sizzle) audio.play('sizzle');
            character?.cancelAction();
            if (!LAVA_FX.flash) return;
            const { width, height } = hud.app.screen;
            flash.clear().beginFill(0xff3b10).drawRect(0, 0, width, height).endFill();
            gsap.killTweensOf(flash);
            gsap.fromTo(flash, { alpha: 0.55 }, { alpha: 0, duration: 0.7, ease: 'power2.out' });
        },
        respawned: () => {
            endRagdoll();
            respawnFx.play(controller.position);
            const room = course?.roomAt(controller.position.x, controller.position.z) ?? 0;
            if (died) LavaAnalytics.respawned(roomNumberHere());
            if (!died || !GAMEPLAY.keepCameraOnDeath) turnedFor = room;
            if (died && GAMEPLAY.keepCameraOnDeath) {
                // (Back after the lava or a knock: the camera keeps looking the way it was (a turn each time lost you);
                // you face that way too.)
                controller.teleport(controller.position.clone(), cameraRig.yaw);
                corner.reset(room, undefined, cornerOptions);
            } else {
                // (Somewhere new (a portal, home): no snap round, it eases to face the way on; a drag stops that at once.)
                corner.reset(room, controller.heading, cornerOptions);
            }
            died = false;
            cameraRig.update(controller.position, controller.heading, 0, physics.statics, true);
        },
        hubUnlocked: () => progress.skyHub,
        gateOpen: room => economy.hasEntitlement(`gate:${room}`),
        // (A door sliding open near you: a whoosh.)
        doorOpened: at => { if (at.distanceTo(controller.position) < 14) audio.play('whoosh'); },
        hubReached: () => {
            audio.play('win');
            progress.finishRun();
            // (Saved now: the hallway's teleporter up here unlocked. The first time, a prize.)
            LavaAnalytics.skyHub();
            if (!progress.reachSkyHub()) return;
            earn(() => economy.earn({ currencies: { coins: SKY_HUB.coins, cash: SKY_HUB.cash } }, {
                title: 'SKY HUB UNLOCKED!', icon: 'Economy_Trophy', confetti: true }));
        },
        // (On the pad: a button to open it (it never opens by itself: a screen suddenly covered puzzles players).)
        wardrobe: () => { onWardrobePad = true; if (LAVA_FX.interactSounds) audio.play('pop'); },
        teleported: () => { LavaAnalytics.teleported(false); if (LAVA_FX.interactSounds) audio.play('whoosh'); },
        // (A key to find in some runs, the first time: its receipt, so it's only ever found once.)
        keyIn: index => {
            const receipt = `key-room-${ROOM_NUMBER[index]}`;
            return KEY_ROOMS.includes(ROOM_NUMBER[index]) && !economy.hasEntitlement(`grant:${receipt}`) ? receipt : undefined;
        },
        key: (receipt) => {
            LavaAnalytics.key(receipt);
            audio.play('reward');
            earn(() => economy.grant(receipt, { currencies: { keys: 1 } }, { title: 'KEY FOUND!', icon: 'Economy_Key' }));
        },
        leftWardrobe: () => { onWardrobePad = false; },
        canShop: () => input.enabled && controller.grounded && !popupOpen() && !paused(),
        report: reportError,
    });
    course.respawn();
    // (The hub's stands; the wardrobe once there's something of yours to wear.)
    hubShop = new HubShop(wardrobePopup.wardrobe, economy, drawIcon, reportError);
    hubShop.onEnter = () => { if (LAVA_FX.interactSounds) audio.play('pop'); };
    scene.add(hubShop.view);
    if (hubShop.ownsAny) course.showWardrobe();
    hud.allowCustomize(hubShop.ownsAny);
    // (Room numbers over the runs' doorways, the best gold, the hub's board.)
    const roomSigns = new RoomSigns(new THREE.Vector3(0, 5.6, -0.6));
    scene.add(roomSigns.view);
    const addRoomSign = (wing: number) => roomSigns.add(wing, ROOM_NUMBER[wing], course!.entryOf(wing).add(new THREE.Vector3(0, 3.4, 0)));
    // (Every safe room: two stands on its landing (coins, an ad).)
    const addCourseStands = (wing: number) => {
        const spots = course!.standSpots(wing);
        if (spots) hubShop!.addCourseStands(wing, TROPHY_NUMBER[wing], spots);
    };
    // (The way signs: >>> on the runs' walls to the way out; at the start, to the shops and the portals.)
    const wayArrows = new WayArrows(reportError);
    scene.add(wayArrows.view);
    course.onWing = wing => { addRoomSign(wing); addCourseStands(wing); wayArrows.addWing(wing, course!.route); };
    addRoomSign(0);
    wayArrows.addWing(0, course.route);
    // (The portal hall: ten portals up the house, a key each; the key stands.)
    const portals = new Portals({
        economy, bestRoom: () => progress.bestRoom, skyHub: () => progress.skyHub, drawIcon, report: reportError,
        go: async wing => {
            if (LAVA_FX.interactSounds) audio.play('whoosh');
            const went = await course!.goTo(wing);
            if (went && LAVA_FX.respawnFx) respawnFx.play(controller.position);
            return went;
        },
    });
    portals.onEnter = () => { if (LAVA_FX.interactSounds) audio.play('pop'); };
    scene.add(portals.view);
    // (The first rooms: arrows to the trophy.)
    const guide = new LavaGuide();
    scene.add(guide.view);
    roomSigns.setBest(progress.bestRoom);
    let lastRoom = -1;
    /** The HUD's second bar's label: the room you're in (a safe room: the one you came out of), or the hub. */
    let roomLabel = 'HUB';
    let roomNumber = 0;
    // (The landing assist aims only for things standing up out of the lava: never the floor under it.)
    controller.landTargets = box => box.max.y > course!.lavaAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, box.max.y) + 0.1;
    // (The made-up other runners, on the way as far as it's built.)
    // (Their own sparkles for turning up on a checkpoint.)
    const runnerFx = new RespawnFx();
    scene.add(runnerFx.view);
    const runners = new Runners(blockPack, course.route, () => controller.settings.speed, reportError,
        () => course!.checkpoints, at => runnerFx.play(at), () => course!.runnerHub);
    scene.add(runners.view);
    hud.progression.set('main', { value: progress.xp, max: progress.needed, label: `LEVEL ${progress.level}` }, false);
    hud.progression.set('secondary', { value: roomNumber, max: ROOM_COUNT, label: roomLabel }, false);
    DebugOverlay.instance.initialize(dev, 'lava');
    buildDebug({ cameraRig, camera, hud, applyLevel, progress, collect: (count) => { for (const level of progress.collect(count)) levelUp(level); } });
    buildDevPanel({
        economy, progress, report: reportError,
        portal: async wing => {
            const went = await course!.goTo(wing);
            if (went && LAVA_FX.respawnFx) respawnFx.play(controller.position);
        },
        resetCamera: () => {
            cameraRig.distance = CAMERA.distance;
            cameraRig.pitch = CAMERA.pitch;
            corner.reset(course?.roomAt(controller.position.x, controller.position.z) ?? 0, controller.heading, cornerOptions);
            cameraRig.update(controller.position, controller.heading, 0, physics.statics, true);
        },
        saves: [ECONOMY_KEY, PROGRESS_KEY, ANALYTICS_KEY, `${NAMESPACE}.wardrobe.v1.${blockPack.id}`],
    });

    const resize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize, options);
    resize();
    visibilityChanged();
    renderer.render(scene, camera);
    await platform.firstFrameReady();
    await platform.loadFinished();
    gameplay.ready();
    loaded(0.95);

    // Debug teleport destinations use the house plan's level numbers and layout difficulty scores.
    const mapViewer = new MapViewer(parts, hud.app.screen);
    mapViewer.onClose = () => { mapOpen = false; };
    mapViewer.teleport = (at) => course!.placeAt(at, controller.heading);
    const mapSpots = (): MapSpot[] => [
        { at: HUB_SPAWN, label: 'HUB' },
        // (Level 1: its way in (built from the start); the rest: the corridor before it (goTo builds the way there).)
        ...PLAN_ROOMS.map((room, index) => ({
            label: `LEVEL ${room.n}`, difficulty: ROOM_DIFFICULTIES[index],
            ...(index === 0 ? { at: course!.entryOf(0) } : { go: () => { void course!.goTo(index * 2 - 1).catch(reportError); } }),
        })),
        { label: 'SKY HUB', go: () => { void course!.goTo(WINGS.length - 1).catch(reportError); } },
    ];
    // (The map icon (merge1's), under the trophy counter.)
    const mapButton = new IconButton(await later.map, () => {
        // (A list of levels: nothing to build first (each teleport builds its own way).)
        if (mapOpen) return;
        mapOpen = true;
        mapViewer.open(mapSpots());
    });
    // (The HUD's own extras (map, shop, chest, wardrobe) sit with the HUD, under every popup (settings, shop, wheel,
    // wardrobe, the map): just over the HUD's bars.)
    const extrasLayer = new PIXI.Container();
    hud.app.stage.addChildAt(extrasLayer, hud.app.stage.getChildIndex(hud.progression) + 1);
    extrasLayer.addChild(mapButton);
    hud.app.stage.addChild(mapViewer);
    // (The shop, under the map.)
    const shopButton = new IconButton(await later.shop, () => {
        if (popupOpen() || mapOpen || paused()) return;
        cameraRig.releaseMouse();
        LavaAnalytics.panel('shop');
        void economyShop!.open().catch(reportError);
    });
    // (The timed chest (core's, as in mow and dig), under the wheel: charged, a video opens it, coins.)
    await later.chest;
    const chestHolder = new PIXI.Container();
    let chestCoins = 0;
    const rewardChest = new RewardChest({
        size: CHEST.size, font: 'CharacterWardrobe',
        watch: async () => { const result = await gameplay!.watchRewarded('reward chest'); LavaAnalytics.adOffer('reward chest', result); return result === 'completed'; },
        give: () => {
            chestCoins = CHEST.coins(progress.level);
            hud.wallet?.hold('coins', chestCoins);
            earn(() => economy.earn({ currencies: { coins: chestCoins } }));
            return `+${chestCoins}`;
        },
        screen: () => {
            const scale = chestHolder.scale.x || 1;
            const { width, height } = hud.app.screen;
            return { x: -chestHolder.x / scale, y: -chestHolder.y / scale, width: width / scale, height: height / scale };
        },
        moneyAt: () => hud.rewardTarget('coins'),
        coin: parts.texture('Economy_Coin'),
        onCoin: (index, count) => {
            const share = index === count - 1 ? chestCoins - Math.floor(chestCoins / count) * (count - 1) : Math.floor(chestCoins / count);
            hud.wallet?.release('coins', share);
            audio.play('coin');
        },
        sound: { wait: () => audio.play('click'), open: () => audio.play('win'), ready: () => audio.play('reward') },
    });
    chestHolder.addChild(rewardChest);
    // (The wardrobe's button, shown while standing on its pad.)
    const wardrobeButton = new PIXI.Container();
    {
        const face = parts.button('Purple', 300, 92);
        const icon = parts.sprite('PictoIcon_Clothes', 52);
        icon.position.set(-104, -3);
        const label = parts.text('WARDROBE', 32);
        label.position.set(26, -3);
        wardrobeButton.addChild(face, icon, label);
        wardrobeButton.eventMode = 'static';
        wardrobeButton.cursor = 'pointer';
        wardrobeButton.hitArea = new PIXI.Rectangle(-158, -54, 316, 108);
        wardrobeButton.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); face.alpha = 0.8; });
        for (const name of ['pointerup', 'pointerupoutside', 'pointerout'] as const) wardrobeButton.on(name, () => { face.alpha = 1; });
        wardrobeButton.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            audio.play('click');
            void openWardrobe();
        });
        wardrobeButton.visible = false;
    }
    // (The pad you're on's button: a stand's price (coins, gems), FREE for an ad, WEAR, WEARING; a portal's OPEN (a key),
    // GO, LOCKED; a key stand's price.)
    const standButton = new PIXI.Container();
    const standParts = new WardrobeParts(icons);
    let standKey = '';
    let standBusy = false;
    type ButtonColor = Parameters<WardrobeParts['button']>[0];
    const buttonOf = (shop: StandPrompt | undefined, portal: PortalPrompt | undefined): { color: ButtonColor; icon?: string; label: string } | undefined => {
        if (shop) {
            const buying = shop.action === 'buy', ad = shop.action === 'ad';
            return { color: shop.action === 'wearing' ? 'DarkGray' : shop.action === 'equip' ? 'Green' : ad ? 'Pink' : shop.affordable ? 'Yellow' : 'DarkGray',
                icon: buying ? (shop.pay === 'gems' ? 'Economy_Gem' : 'Economy_Coin') : ad ? 'ItemIcon_Video' : 'PictoIcon_Clothes',
                label: buying ? `${shop.price}` : ad ? 'FREE' : shop.action === 'equip' ? 'WEAR' : 'WEARING' };
        }
        if (!portal) return undefined;
        switch (portal.kind) {
            case 'locked': return { color: 'DarkGray', label: 'LOCKED' };
            case 'open': return { color: portal.affordable ? 'Yellow' : 'DarkGray', icon: 'Economy_Key', label: 'OPEN' };
            case 'go': return { color: 'Blue', label: 'GO!' };
            case 'key-cash': return { color: portal.affordable ? 'Yellow' : 'DarkGray', icon: 'Economy_Cash', label: `${portal.price}` };
            case 'key-ad': return { color: 'Pink', icon: 'ItemIcon_Video', label: 'FREE' };
        }
    };
    const drawStandButton = (view: { color: ButtonColor; icon?: string; label: string }) => {
        const key = `${view.color}|${view.icon}|${view.label}`;
        if (key === standKey) return;
        standKey = key;
        for (const child of standButton.removeChildren()) child.destroy();
        const face = standParts.button(view.color, 300, 92);
        const label = standParts.text(view.label, 36);
        standButton.addChild(face, label);
        if (view.icon) {
            const icon = standParts.sprite(view.icon, 56);
            icon.position.set(-100, -3);
            label.position.set(26, -3);
            standButton.addChild(icon);
        } else label.position.set(0, -3);
    };
    standButton.eventMode = 'static';
    standButton.cursor = 'pointer';
    standButton.hitArea = new PIXI.Rectangle(-158, -54, 316, 108);
    standButton.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); standButton.alpha = 0.8; });
    for (const name of ['pointerup', 'pointerupoutside', 'pointerout'] as const) standButton.on(name, () => { standButton.alpha = 1; });
    standButton.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
        event.stopPropagation();
        void useStand();
    });
    standButton.visible = false;
    /** A buy or ad button (a stand's price or FREE; a portal's OPEN, a key's price or FREE): what the glove points at. */
    const buyKind = (shop: StandPrompt | undefined, portal: PortalPrompt | undefined): string | undefined => {
        if (shop) return shop.action === 'buy' || shop.action === 'ad' ? `stand-${shop.action}` : undefined;
        return portal?.kind === 'open' ? 'portal-open' : portal?.kind === 'key-cash' || portal?.kind === 'key-ad' ? portal.kind : undefined;
    };
    // (The glove: over the button's right, pointing down at it, tapping, till BUY_FINGER.taps taps on one (saved).)
    const movementTutorial = new MovementTutorial(parts, await later.hand, hud, controller, cameraRig, progress);
    hud.app.stage.addChild(movementTutorial.view);
    const finger = new PIXI.Container();
    const hand = new PIXI.Sprite(await later.hand);
    hand.anchor.set(0.18, 0.14);
    // (The glove points up-left: a quarter turn back, it points down-left at the button, the right way round.)
    hand.scale.set(0.55);
    hand.rotation = -Math.PI / 2;
    finger.addChild(hand);
    finger.eventMode = 'none';
    finger.visible = false;
    gsap.to(hand.position, { x: 12, y: -12, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    /** The locked door you're at (every fifth room's corridor; no stand or portal pad under you): its room, and whether
     * a key opens it (else an ad). */
    const gateHere = (): { room: number; key: boolean } | undefined => {
        if (hubShop?.active || portals.active) return undefined;
        const room = course?.gateNear(controller.position);
        return room === undefined ? undefined : { room, key: economy.balance('keys') > 0 };
    };
    const gateButton = (gate: { key: boolean } | undefined): { color: ButtonColor; icon?: string; label: string } | undefined =>
        !gate ? undefined : gate.key ? { color: 'Yellow', icon: 'Economy_Key', label: 'OPEN' } : { color: 'Pink', icon: 'ItemIcon_Video', label: 'FREE' };
    /** The locked door: a key opens it, or (none) an ad; for good either way. */
    async function useGate(gate: { room: number; key: boolean }): Promise<void> {
        if (standBusy || paused()) return;
        const kind = gate.key ? 'gate-key' : 'gate-ad';
        countBuyTap();
        LavaAnalytics.buyTapped(kind);
        standBusy = true;
        audio.play('click');
        try {
            const result = await economy.acquireEntitlement(`gate:${gate.room}`, gate.key ? { currency: 'keys', amount: 1 } : 'rewarded');
            LavaAnalytics.purchase(`gate-${gate.room}`, result === 'granted' ? 'done' : 'cancelled');
            if (result === 'granted') {
                course?.openGate(gate.room);
                audio.play('reward');
                if (LAVA_FX.respawnFx) respawnFx.play(controller.position);
            }
        } catch (error) { reportError(error); }
        finally { standBusy = false; syncModals(); }
    }
    /** A tap on a buy or ad button: counted (the glove's taps). */
    const countBuyTap = () => { progress.tapBuy(); };
    /** The stand you're on: buy it (too dear: the shop for more), the ad for it, or wear it. Bought: the wardrobe shows. */
    async function useStand(): Promise<void> {
        const prompt = hubShop?.active;
        if (!prompt && portals.active) { await usePortal(portals.active); return; }
        const gate = gateHere();
        if (!prompt && gate) { await useGate(gate); return; }
        if (!prompt || standBusy || paused() || prompt.action === 'wearing') return;
        const kind = buyKind(prompt, undefined);
        if (kind) { countBuyTap(); LavaAnalytics.buyTapped(kind); }
        standBusy = true;
        audio.play('click');
        try {
            const result = await hubShop!.act();
            if (kind) LavaAnalytics.purchase(prompt.item.id, result);
            if (result === 'poor') void economyShop!.open(prompt.pay).catch(reportError);
            else if (result === 'done' && prompt.action !== 'equip') {
                audio.play('reward');
                if (LAVA_FX.respawnFx) respawnFx.play(controller.position);
                if (hubShop!.ownsAny) { course?.showWardrobe(); hud.allowCustomize(true); }
            }
        } catch (error) { reportError(error); }
        finally { standBusy = false; syncModals(); }
    }
    /** A portal's pad: open it with a key (none: the keys' shop), go; a key stand's: a key (too poor: the cash shop). */
    async function usePortal(prompt: PortalPrompt): Promise<void> {
        if (standBusy || paused() || prompt.kind === 'locked') return;
        const kind = buyKind(undefined, prompt);
        if (kind) { countBuyTap(); LavaAnalytics.buyTapped(kind); }
        standBusy = true;
        audio.play('click');
        try {
            const result = await portals.act();
            if (kind) LavaAnalytics.purchase(prompt.kind === 'open' ? `portal-${prompt.room}` : 'key', result);
            if (result === 'poor') void economyShop!.open(prompt.kind === 'open' ? 'keys' : 'cash').catch(reportError);
            else if (result === 'done') audio.play('reward');
        } catch (error) { reportError(error); }
        finally { standBusy = false; syncModals(); }
    }
    // (Into a run: its number, big, a moment (and a new best, or the best so far).)
    const roomBanner = new PIXI.Container();
    const roomInner = new PIXI.Container();
    const roomTitle = standParts.text('ROOM 1', 88);
    const roomSub = standParts.text('', 38, 0xffd84a);
    roomSub.position.y = 72;
    roomInner.addChild(roomTitle, roomSub);
    roomBanner.addChild(roomInner);
    roomBanner.visible = false;
    roomBanner.eventMode = 'none';
    function showRoom(number: number, newBest: boolean, theme?: string): void {
        if (!LAVA_FX.roomBanner) return;
        roomTitle.text = `ROOM ${number}`;
        // (Into a new look's first room: its name under the number, instead of the best.)
        roomSub.text = theme ?? (newBest ? 'NEW BEST!' : progress.bestRoom > number ? `BEST: ROOM ${progress.bestRoom}` : '');
        roomSub.style.fill = theme ? 0x9be7ff : newBest ? 0xffd84a : 0xffffff;
        gsap.killTweensOf(roomInner);
        gsap.killTweensOf(roomInner.scale);
        roomBanner.visible = true;
        roomInner.alpha = 0;
        roomInner.scale.set(0.6);
        gsap.to(roomInner.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2)' });
        gsap.to(roomInner, { alpha: 1, duration: 0.2 });
        gsap.to(roomInner, { alpha: 0, duration: 0.5, delay: 1.8, onComplete: () => { roomBanner.visible = false; } });
    }
    extrasLayer.addChild(shopButton, chestHolder, wardrobeButton, standButton, finger, roomBanner);
    hud.app.stage.addChild(mapViewer);
    hudExtras.push(mapButton, shopButton, chestHolder, wardrobeButton, standButton);

    // ---- the loop (the package's fixed step) ----
    let last = performance.now();
    let accumulator = 0;
    const fixedDelta = 1 / 120;
    const renderPosition = new THREE.Vector3();
    const direction = new THREE.Vector2();
    const idle = new THREE.Vector2();
    let frame = 0;
    let frames = 0;
    let holding = false;
    const tick = (now: number) => {
        if (disposed) return;
        const delta = Math.min((now - last) / 1000, 0.05);
        last = now;
        const stopped = paused();
        if (!stopped && handler.isGameplayActive) LavaAnalytics.playTime(delta);
        const burning = !!course?.frozen;
        if (!stopped) {
            accumulator += delta;
            // (Running always: the stick's or the keys' full reach.)
            direction.copy(input.read()).multiplyScalar(MOVEMENT_INPUT.run);
            for (const collider of physics.statics) collider.ledge = course!.climbable.has(collider);
            while (accumulator >= fixedDelta) {
                course!.fixedUpdate(fixedDelta);
                if (character && !burning) controller.step(fixedDelta, character.movementLocked ? idle : direction, cameraRig.heading, physics.colliders());
                // (Grabbed a toy block's edge: up it goes (jump climbs once the hang's settled); no room on top: let go.)
                if (controller.mode === 'hang') {
                    if (controller.canClimb) controller.jump();
                    else controller.drop();
                }
                accumulator -= fixedDelta;
            }
        }
        // (Steps, jumps (every one), landings, ledge grabs: from the controller's counters.)
        moveSounds.update(delta, !stopped && !burning && LAVA_FX.moveSounds);
        let heading = controller.heading;
        if (!stopped && !burning) heading = controller.sampleRenderPose(accumulator / fixedDelta, renderPosition);
        else renderPosition.copy(controller.position);
        if (!stopped) course!.update(delta);
        updateSky(delta);
        hubShop!.beams = LAVA_FX.shopBeams;
        hubShop!.update(delta, controller.position, !stopped && !burning && !popupOpen());
        portals.update(delta, controller.position, !stopped && !burning && !popupOpen());
        wayArrows.view.visible = LAVA_FX.wayArrows;
        if (LAVA_FX.wayArrows && !stopped) wayArrows.update(delta);
        if (LAVA_FX.guide && !stopped && course!.stage <= GUIDE_ON.stages && progress.bestRoom <= GUIDE_ON.until) {
            // (In the hub (the first room's trophy isn't built yet): the way into the first room.)
            const inHub = course!.roomAt(controller.position.x, controller.position.z) === 0;
            guide.update(delta, controller.position, course!.nextTrophy() ?? (inHub ? course!.entryOf(0) : undefined));
        } else guide.hide();
        roomSigns.view.visible = LAVA_FX.roomSigns;
        {
            // (Into a run: its number (and a new best, saved).)
            const room = course!.roomAt(controller.position.x, controller.position.z);
            if (room >= 0 && room !== lastRoom) {
                lastRoom = room;
                if (room === 0) { roomLabel = 'HUB'; roomNumber = 0; }
                // (Into a safe room: its stands pick something new.)
                if (room > 0 && WINGS[room - 1]?.safe) hubShop?.rerollCourse(room - 1);
                const number = room > 0 ? ROOM_NUMBER[room - 1] : 0;
                if (number > 0) {
                    roomNumber = number;
                    roomLabel = `ROOM ${number}`;
                    const before = progress.bestRoom;
                    LavaAnalytics.enterRoom(number);
                    const best = progress.reachRoom(number);
                    if (best) LavaAnalytics.bestRoom(number);
                    roomSigns.setBest(progress.bestRoom);
                    showRoom(number, best && before > 0, themeStarts(room - 1) ? themeOf(room - 1).name : undefined);
                }
            }
        }
        if (!stopped) runners.update(delta, renderPosition);
        if (course!.frozen) renderPosition.copy(controller.position);
        if (character) {
            character.root.position.copy(renderPosition);
            character.root.rotation.y = heading;
            if (!stopped) character.update(delta, course!.frozen ? 0 : controller.movement, controller.grounded, controller.verticalVelocity);
            // (Limp: the ragdoll's bones over the animation.)
            if (ragdoll && ragdoll.character !== character) endRagdoll();
            if (ragdoll) {
                if (!stopped) ragdoll.body.step(delta);
                ragdoll.body.render();
            }
            const ledge = controller.ledge;
            if (ledge && (controller.mode === 'hang' || controller.mode === 'climb')) {
                character.setHold(climbPose(character.metrics, ledge, controller));
                holding = true;
            } else if (holding) {
                character.setHold({ kind: 'none' });
                holding = false;
            }
            aura.follow(delta, character, !stopped && controller.movement > 0.05);
        }
        burst.update(delta, renderPosition);
        if (!stopped) { respawnFx.update(delta); runnerFx.update(delta); }
        sun.position.set(renderPosition.x + 8, renderPosition.y + 15, renderPosition.z - 4);
        sun.target.position.copy(renderPosition);
        // (Into a new wing: the camera eases round to look down it.)
        const room = course!.roomAt(renderPosition.x, renderPosition.z);
        // (Only a room further on than any yet this run: back into one after a death, the camera stays yours.)
        if (room > turnedFor) {
            turnedFor = room;
            corner.enter(room, FRAMES[room - 1].turns * Math.PI / 2, cornerOptions);
        }
        if (!stopped) {
            corner.update(cameraRig, delta, cornerOptions);
            cameraRig.update(renderPosition, heading, delta, physics.statics, false, controller.mode !== 'air');
        }
        corner.settle(cameraRig);
        renderer.render(scene, camera);
        hud.progression.set('main', { value: progress.xp, max: progress.needed, label: `LEVEL ${progress.level}` });
        hud.progression.set('secondary', { value: roomNumber, max: ROOM_COUNT,
            label: roomLabel });
        hud.update('', false, undefined, false, '', {
            camera: cameraRig.mode, canCaptureMouse: !usesTouchControls() && cameraRig.canCaptureMouse && !popupOpen(),
            mouseCaptured: cameraRig.mouseCaptured, canRoll: false, running: true,
        }, delta);
        wardrobePopup?.update();
        economyShop?.update();
        rewardWheel?.update(delta);
        chestOpening?.update(delta);
        // (The cover stays on top; after the first full frame (world drawn, HUD placed) it opens.)
        {
            // (Under the trophy counter, the toolbar's size (as PlayHud scales it).)
            const { width, height } = hud.app.screen;
            const scale = hud.toolbarScale;
            const trophy = hud.rewardTarget(undefined, 'trophies');
            mapButton.size = shopButton.size = 76 * scale;
            if (width > height) {
                // (Landscape: in a row left of the trophy, clear of the jump button under it.)
                mapButton.position.set(trophy.x - 110 * scale, trophy.y + 8 * scale);
                shopButton.position.set(trophy.x - (dev ? 200 : 110) * scale, trophy.y + 8 * scale);
            } else {
                // (Under the side counters (the trophies, the keys), right aligned with them; the map (dev only) first.)
                const stack = hud.countersBottom();
                const x = stack.x - mapButton.size / 2;
                mapButton.position.set(x, stack.y + 52 * scale);
                shopButton.position.set(x, stack.y + (dev ? 140 : 52) * scale);
            }
            // (Bottom middle, over the bars.)
            const buttonScale = Math.min(width / 720, height / 600, 0.85) * (width > height ? HUD_LANDSCAPE.toolbar : 1);
            wardrobeButton.scale.set(buttonScale);
            wardrobeButton.position.set(width / 2, height - hud.progression.bottomInset - 70 * buttonScale);
            wardrobeButton.visible = onWardrobePad && !paused();
            standButton.scale.set(buttonScale);
            standButton.position.copyFrom(wardrobeButton.position);
            const gate = gateHere();
            const standView = buttonOf(hubShop!.active, portals.active);
            const view = standView ?? gateButton(gate);
            standButton.visible = !!view && !paused() && !wardrobeButton.visible;
            if (view) drawStandButton(view);
            // (A locked door's button: on the door's middle (clamped on screen), bigger and pulsing, so it reads as the door's.)
            const doorMiddle = !standView && gate && LAVA_FX.doorButton ? course?.gateCentre(gate.room) : undefined;
            if (doorMiddle) {
                const at = toScreen(doorMiddle);
                if (projected.z < 1) {
                    const big = buttonScale * 1.5 * (1 + 0.06 * Math.sin(performance.now() / 160));
                    const marginX = 170 * big, top = 70 * big, bottom = hud.progression.bottomInset + 70 * big;
                    standButton.scale.set(big);
                    standButton.position.set(Math.min(Math.max(at.x, marginX), width - marginX), Math.min(Math.max(at.y, top), height - bottom));
                }
            }
            const buying = standButton.visible ? buyKind(hubShop!.active, portals.active) ?? (gate ? (gate.key ? 'gate-key' : 'gate-ad') : undefined) : undefined;
            LavaAnalytics.buyButton(buying);
            finger.visible = !!buying && LAVA_FX.buyFinger && progress.buyTaps < BUY_FINGER.taps;
            finger.scale.set(standButton.scale.x);
            finger.position.set(standButton.x + 70 * standButton.scale.x, standButton.y - 8 * standButton.scale.x);
            roomBanner.scale.set(buttonScale);
            roomBanner.position.set(width / 2, height * 0.24);
            const wheel = rewardWheel!.button.toGlobal(new PIXI.Point());
            chestHolder.scale.set(scale / 0.85);
            chestHolder.position.set(wheel.x, wheel.y + 150 * scale);
            rewardChest.show(rewardWheel!.button.visible && !popupOpen());
            if (!stopped) rewardChest.tick(delta);
            shopButton.visible = !popupOpen();
        }
        // (Any popup open (the settings too): the extras hide, the popup alone on top.)
        extrasLayer.visible = !popupOpen() && !hud.controlsOpen && !mapOpen;
        // (The map (it jumps you about): dev only.)
        mapButton.visible = dev && !popupOpen();
        mapViewer.update();
        if (bodyChoice && !bodyChoice.isOpen) { bodyChoice = undefined; syncModals(); }
        bodyChoice?.update();
        movementTutorial.update(delta, !paused() && !course?.frozen && !!progress.body && !transition);
        transition?.update();
        if (++frames === 2) {
            if (dev) {
                const steps = [...loadMarks, [1, performance.now()] as [number, number]];
                console.info(`[lava] load ${Math.round(steps.at(-1)![1])} ms from page start: ${steps.map(([share, at], i) =>
                    `${Math.round(share * 100)}% at ${Math.round(at)} (+${Math.round(at - (steps[i - 1]?.[1] ?? 0))})`).join(', ')}`);
            }
            void transition?.reveal().then(() => { transition = undefined; });
        }
        frame = requestAnimationFrame(tick);
    };
    // (The first time: boy or girl. Picking wears that body's free starter look (the wardrobe's body item: saved
    // with the outfit), and it's never asked again.)
    if (bodyChoiceReady) {
        bodyChoice = await bodyChoiceReady;
        hud.app.stage.addChild(bodyChoice.view);
        bodyChoice.update();
        syncModals();
    }
    frame = requestAnimationFrame(tick);

    return () => {
        disposed = true;
        ++loadToken;
        cancelAnimationFrame(frame);
        mapButton.destroy({ children: true });
        mapViewer.destroy();
        transition?.destroy();
        transition = undefined;
        bodyChoice?.destroy();
        movementTutorial.dispose();
        abort.abort();
        gsap.killTweensOf(hand.position);
        input.dispose();
        gameplay?.dispose();
        handler.onPause.remove(pause);
        handler.onResume.remove(resume);
        SoundManager.instance.onMuteChange.remove(mute);
        PlatformHandler.backButton = null;
        unsubscribeRewards();
        feedback.dispose();
        chestOpening?.dispose();
        rewardWheel?.dispose();
        economyShop?.dispose();
        wardrobePopup?.dispose();
        runners.dispose();
        course?.dispose();
        levelFx.dispose();
        burst.dispose();
        respawnFx.dispose();
        runnerFx.dispose();
        aura.dispose();
        cameraRig.dispose();
        orbit.dispose();
        character?.dispose();
        disposeObject(scene);
        renderer.dispose();
        hud.dispose();
        audio.dispose();
    };
}

/**
 * ?dev=1 (or ?debug): the Dev panel first: money (each currency up), progress (rooms reached: the portals; levels),
 * a portal to each checkpoint, the camera back to the start's, and every save wiped (a fresh player; the page reloads).
 */
function buildDevPanel(on: {
    economy: Economy; progress: LavaProgress; report(error: unknown): void;
    portal(wing: number): Promise<void>; resetCamera(): void; saves: readonly string[];
}): void {
    const { economy, progress } = on;
    const panel = DebugOverlay.instance.panel('Dev', { id: 'lava.dev' });
    let receipt = 0;
    const give = (currencies: Record<string, number>) =>
        void economy.grant(`dev-${Date.now()}-${receipt++}`, { currencies }).catch(on.report);

    const money = panel.folder('Economy');
    money.monitor('Balance', () => ['coins', 'cash', 'gems', 'keys'].map(id => `${id} ${economy.balance(id)}`).join(', '));
    money.button('+1000 coins', () => give({ coins: 1000 }));
    money.button('+100 cash', () => give({ cash: 100 }));
    money.button('+50 gems', () => give({ gems: 50 }));
    money.button('+5 keys', () => give({ keys: 5 }));
    money.button('Lots of everything', () => give({ coins: 100000, cash: 10000, gems: 5000, keys: 50 }));

    const run = panel.folder('Progress');
    run.monitor('Now', () => `best room ${progress.bestRoom}/${ROOM_COUNT}, level ${progress.level}, runs ${progress.runs}`);
    run.button('Every room reached (all portals can open)', () => { progress.reachRoom(ROOM_COUNT); });

    const travel = panel.folder('Portal to', { collapsed: true });
    for (const wing of PORTAL_WINGS) {
        travel.button(`Before room ${ROOM_NUMBER[wing + 1]}`, () => void on.portal(wing).catch(on.report));
    }

    const view = panel.folder('Camera');
    view.toggle(GAMEPLAY, 'keepCameraOnDeath', { label: 'Keep the camera on a death' });
    view.toggle(LAVA_FX, 'cornerCamera', { label: 'Turn with the rooms' });
    view.button('Camera back to the start (distance, pitch)', () => on.resetCamera());

    const saves = panel.folder('Saves');
    saves.button('Wipe all saves (economy, progress, wardrobe) and reload', () => {
        for (const key of on.saves) {
            SaveStorage.removeItem(key);
            localStorage.removeItem(key);
        }
        // (A beat for the platform's own storage to take the removals.)
        window.setTimeout(() => location.reload(), 400);
    });
}

/** ?debug: every effect's switch (one per row), and coins to test the levels. */
/** Hands on a grabbed edge, feet braced on the block, then (climbing) stepping onto its top. */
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

/** The debug overlay (core's, as the wall game's; ?debug): Camera, Gameplay and Effects panels, kept in the browser. */
function buildDebug(on: {
    cameraRig: CameraRig; camera: THREE.PerspectiveCamera; hud: PlayHud; applyLevel(): void; progress: LavaProgress; collect(count: number): void;
}): void {
    const { cameraRig, camera, progress } = on;
    const copy = (name: string, value: unknown) => {
        const text = JSON.stringify(value);
        console.log(`[${name}]`, text);
        void navigator.clipboard?.writeText(text).catch(() => undefined);
    };

    const view = DebugOverlay.instance.panel('Camera', { id: 'lava.camera' });
    view.button('COPY (CAMERA in LavaConfig.ts)', () => copy('Camera', { ...CAMERA, limits: cameraRig.limits }));
    view.monitor('Now', () => `distance ${cameraRig.distance.toFixed(2)}, pitch ${cameraRig.pitch.toFixed(2)}, yaw ${cameraRig.yaw.toFixed(2)}`);
    const start = view.folder('Start');
    start.number(CAMERA, 'distance', { label: 'Distance', min: 2, max: 14, step: 0.1, onChange: v => { cameraRig.distance = v; } });
    start.number(CAMERA, 'pitch', { label: 'Pitch (looking down)', min: -0.4, max: 1.3, step: 0.01, onChange: v => { cameraRig.pitch = v; } });
    start.number(CAMERA, 'fov', { label: 'Field of view', min: 30, max: 90, step: 1,
        onChange: v => { camera.fov = v; camera.updateProjectionMatrix(); } });
    start.number(CAMERA, 'turnRate', { label: 'Corner ease (per second)', min: 0.2, max: 6, step: 0.1 });
    start.number(cameraRig, 'height', { label: 'Height (raises the look)', min: 0, max: 6, step: 0.05 });
    start.number(CAMERA, 'near', { label: 'Near plane (m; higher: less flicker)', min: 0.02, max: 0.5, step: 0.01,
        onChange: v => { camera.near = v; camera.updateProjectionMatrix(); } });
    const limits = view.folder('Limits');
    const l = cameraRig.limits;
    limits.number(l, 'minPitch', { label: 'Lowest pitch', min: -0.5, max: 1, step: 0.01 });
    limits.number(l, 'maxPitch', { label: 'Highest pitch', min: 0.2, max: 1.5, step: 0.01 });
    limits.number(l, 'minDistance', { label: 'Closest zoom', min: 1, max: 10, step: 0.1 });
    limits.number(l, 'maxDistance', { label: 'Farthest zoom', min: 4, max: 20, step: 0.1 });
    const follow = view.folder('Follow');
    follow.number(l, 'followBelow', { label: 'Jump: rise before it follows', min: 0, max: 4, step: 0.05 });
    follow.number(l, 'followAbove', { label: 'Fall: drop before it follows', min: 0, max: 4, step: 0.05 });
    follow.number(l, 'frameBelow', { label: 'Most it lags below', min: 0.2, max: 4, step: 0.05 });
    follow.number(l, 'frameAbove', { label: 'Most it lags above', min: 0.2, max: 4, step: 0.05 });
    follow.number(l, 'followRate', { label: 'Position ease', min: 1, max: 40, step: 0.5 });
    follow.number(l, 'lookRate', { label: 'Look ease', min: 1, max: 40, step: 0.5 });
    const framing = view.folder('Framing');
    framing.number(l, 'shoulder', { label: 'Shoulder offset', min: -1.5, max: 1.5, step: 0.05 });
    framing.number(l, 'lookHeight', { label: 'Look-at height', min: 0, max: 3, step: 0.05 });
    framing.number(l, 'yawSpeed', { label: 'Drag: turn speed', min: 0.001, max: 0.02, step: 0.0005 });
    framing.number(l, 'pitchSpeed', { label: 'Drag: tilt speed', min: 0.001, max: 0.02, step: 0.0005 });

    const play = DebugOverlay.instance.panel('Gameplay', { id: 'lava.gameplay' });
    play.button('COPY (GAMEPLAY, FORGIVING)', () => copy('Gameplay', { GAMEPLAY, FORGIVING }));
    const snap = play.folder('Auto snap on platforms');
    const apply = () => on.applyLevel();
    snap.toggle(GAMEPLAY, 'autoSnap', { label: 'On', onChange: apply });
    snap.number(GAMEPLAY, 'snapReach', { label: 'Reach (m)', min: 0.2, max: 4, step: 0.05, onChange: apply });
    snap.number(GAMEPLAY, 'snapSpeed', { label: 'Pull (m/s)', min: 0.5, max: 10, step: 0.1, onChange: apply });
    snap.number(GAMEPLAY, 'snapAngle', { label: 'Facing cone (rad)', min: 0.1, max: 1.6, step: 0.05, onChange: apply });
    snap.number(GAMEPLAY, 'snapInset', { label: 'Aim in from edge (m)', min: 0, max: 1.2, step: 0.05, onChange: apply });
    const gates = play.folder('Checkpoints');
    gates.toggle(GAMEPLAY, 'checkpointGate', { label: 'Whole landing saves' });
    gates.toggle(GAMEPLAY, 'showGates', { label: 'Show the areas' });
    const jump = play.folder('Jump');
    jump.number(FORGIVING, 'coyoteTime', { label: 'Coyote time (s)', min: 0, max: 0.5, step: 0.01, onChange: apply });
    jump.number(FORGIVING, 'jumpBuffer', { label: 'Jump buffer (s)', min: 0, max: 0.5, step: 0.01, onChange: apply });
    jump.number(FORGIVING, 'jumpCut', { label: 'Jump cut (1 = off)', min: 0.1, max: 1, step: 0.05, onChange: apply });
    play.button('+10 coins collected (levels)', () => on.collect(10));
    play.monitor('Level', () => `level ${progress.level}, ${progress.xp}/${progress.needed}`);

    const hudPanel = DebugOverlay.instance.panel('HUD (landscape)', { id: 'lava.hud' });
    hudPanel.button('COPY (HUD_LANDSCAPE in LavaConfig.ts)', () => copy('HUD', HUD_LANDSCAPE));
    const relayout = () => on.hud.relayout();
    const sizes = hudPanel.folder('Sizes');
    sizes.number(HUD_LANDSCAPE, 'toolbar', { label: 'Top bar scale', min: 0.3, max: 1.5, step: 0.01, onChange: relayout });
    sizes.number(HUD_LANDSCAPE, 'bars', { label: 'Level bars scale', min: 0.3, max: 1.5, step: 0.01, onChange: relayout });
    const jumpButton = hudPanel.folder('Jump button (shares of the height)');
    jumpButton.number(HUD_LANDSCAPE.jump, 'size', { id: 'jump-size', label: 'Size', min: 0.1, max: 0.6, step: 0.01, onChange: relayout });
    jumpButton.number(HUD_LANDSCAPE.jump, 'up', { id: 'jump-up', label: 'Up from bottom', min: 0.1, max: 0.9, step: 0.01, onChange: relayout });
    jumpButton.number(HUD_LANDSCAPE.jump, 'in', { id: 'jump-in', label: 'In from right', min: 0.05, max: 0.8, step: 0.01, onChange: relayout });
    const stick = hudPanel.folder('Stick');
    stick.number(HUD_LANDSCAPE.stick, 'scale', { id: 'stick-scale', label: 'Scale', min: 0.5, max: 2, step: 0.05, onChange: relayout });
    stick.number(HUD_LANDSCAPE.stick, 'up', { id: 'stick-up', label: 'Up from bottom', min: 0.1, max: 0.9, step: 0.01, onChange: relayout });
    stick.number(HUD_LANDSCAPE.stick, 'in', { id: 'stick-in', label: 'In from left', min: 0.05, max: 0.8, step: 0.01, onChange: relayout });

    const fx = DebugOverlay.instance.panel('Effects', { id: 'lava.effects' });
    for (const key of Object.keys(LAVA_FX) as (keyof typeof LAVA_FX)[]) fx.toggle(LAVA_FX, key, { label: key });

    // (Values kept from before are in the configs now: on into the rig, the camera and the controller.)
    cameraRig.distance = CAMERA.distance;
    cameraRig.pitch = CAMERA.pitch;
    camera.fov = CAMERA.fov;
    camera.updateProjectionMatrix();
    on.applyLevel();
    on.hud.relayout();
}

let stopped = false;
let stop: (() => void) | undefined;
const dispose = () => { stopped = true; stop?.(); };
import.meta.hot?.dispose(dispose);
window.addEventListener('pagehide', (event) => { if (!event.persisted) dispose(); }, { once: true });
void start().then((cleanup) => {
    if (stopped) cleanup();
    else stop = cleanup;
}).catch((error: unknown) => reportError(error, true));
