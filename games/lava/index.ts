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
import { loadControlsAtlas } from '../character/customization/assets';
import { WardrobeParts } from '../character/customization/parts';
import { LavaTransition } from './game/LavaTransition';
import { FRAMES } from './game/House';
import { IconButton, MapViewer, snapshotMap, type MapSpot } from './game/MapSnapshot';
import { Runners } from './game/Runners';
import { Ragdoll } from '../character/game/Ragdoll';
import { Aura } from '../character/customization/Aura';
import type { CustomizationPopup } from '../character/customization/Popup';
import { createStoredEconomy } from '../character/economy/demo';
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
import jump from '../character/assets/audio/jump.ogg?url';
import coinSound from './assets/audio/coin.ogg?url';
import levelSound from './assets/audio/level.ogg?url';
import winSound from './assets/audio/win.ogg?url';
import burnSound from './assets/audio/burn.ogg?url';
import mapIcon from './assets/images/map.png?url';
import shopIcon from './assets/images/shop.png?url';
import { RewardChest } from 'core/ui/chest/RewardChest';
import platformConfig from './platforms.config.json';
import { LavaCourse, STAGES } from './game/LavaCourse';
import { LavaProgress, PROGRESS_KEY } from './game/LavaProgress';
import { ECONOMY_KEY, LAVA_ECONOMY } from './game/LavaEconomy';
import { CAMERA, CHEST, COINS, SKY_HUB, FORGIVING, GEMS, LAVA, LAVA_FX, LEVELS, TROPHIES } from './game/LavaConfig';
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
function loaded(share: number): void {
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
    await SaveStorage.load([`${NAMESPACE}.audio.music`, `${NAMESPACE}.audio.sfx`, PROGRESS_KEY]);
    const controls = await loadControlsAtlas();
    loaded(0.3);
    const audio = new AudioChannels({
        storage: SaveStorage, storageKey: `${NAMESPACE}.audio`, report: reportError,
        music: { src: music, volume: 0.18 },
        sounds: {
            click: { src: click, volume: 0.35 }, reward: { src: reward, volume: 0.45 }, jump: { src: jump, volume: 0.25 },
            coin: { src: coinSound, volume: 0.3 }, level: { src: levelSound, volume: 0.5 }, win: { src: winSound, volume: 0.5 },
            burn: { src: burnSound, volume: 0.45 },
        },
    });
    const progress = new LavaProgress();
    const dev = new URLSearchParams(location.search).has('debug');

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
    const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 140);
    const physics = new PhysicsWorld();
    // (Ledges on, but only the toy blocks' (each frame: everything else's ledge flag off).)
    const controller = new FreeController({}, { ledges: true, ladders: false, roll: false });
    const applyLevel = () => Object.assign(controller.settings, progress.movement(), FORGIVING);
    applyLevel();

    // ---- state shared by the callbacks ----
    /** Into a new wing: the camera eases round to look down it (LAVA_FX.cornerCamera). */
    /** The camera easing round (into a new wing, after a respawn) to `to`; `set`: the yaw it left last frame (moved since:
     * the player's dragging it, so the easing stops and leaves it to them). */
    const cornerTurn: { room: number; to?: number; set?: number } = { room: 0 };
    let character: CharacterInstance | undefined;
    let wardrobePopup: CustomizationPopup | undefined;
    let economyShop: EconomyShop | undefined;
    let rewardWheel: RewardWheel | undefined;
    let chestOpening: ChestOpening | undefined;
    let gameplay: GameplaySession | undefined;
    let course: LavaCourse | undefined;
    let platformPaused = false;
    let mapOpen = false;
    /** The MAP button, once there (a press on it doesn't turn the camera). */
    const hudExtras: PIXI.Container[] = [];
    let pagePaused = false;
    let disposed = false;
    const look: CharacterLook = {};
    const aura = new Aura(scene);
    const popupOpen = () => !!wardrobePopup?.isOpen || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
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
    }, controls, { jump: 'Green', grab: 'Yellow', attack: 'Red', throw: 'Purple', customize: 'Blue' }, audio, { grab: false, run: false });
    const parts = new WardrobeParts(controls);
    // (Over everything till the game's drawing: the HUD would show unplaced meanwhile.)
    transition = new LavaTransition(hud.app, parts);
    transition.progress(loadShare);
    const hudCanvas = hud.app.view as HTMLCanvasElement;
    const orbit = new OrbitControls(camera, hudCanvas);
    orbit.enabled = false;
    const cameraRig = new CameraRig(camera, hudCanvas, orbit, (event) => paused() || !!event && (hud.containsPoint(event.clientX, event.clientY)
        || hudExtras.some(extra => extra.worldVisible && extra.getBounds().contains(event.clientX, event.clientY))));
    cameraRig.yaw = 0;
    cameraRig.distance = CAMERA.distance;
    cameraRig.pitch = CAMERA.pitch;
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
    const startAudio = () => { audio.start(); gameplay?.begin(); };
    window.addEventListener('pointerdown', startAudio, { ...options, capture: true });
    window.addEventListener('keydown', startAudio, { ...options, capture: true });
    hudCanvas.addEventListener('pointerup', event => { if (hud.containsPoint(event.clientX, event.clientY)) audio.play('click'); }, options);

    const applyModals = () => {
        const blocked = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!wardrobePopup?.blocksGameplay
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
        { rewarded: placement => gameplay!.watchRewarded(placement), report: reportError }, platform);
    economyShop = new EconomyShop(economy, mount, {
        toggled: () => syncModals(),
        displayBalance: id => hud.wallet?.displayBalance(id) ?? economy.balance(id),
        blocked: () => !!chestOpening?.isOpen,
        useItem: async () => undefined,
    });
    hud.attachEconomy(economy, (currency, lane) => {
        if (wardrobePopup?.isOpen || rewardWheel?.isOpen) return;
        cameraRig.releaseMouse();
        void economyShop!.open(currency, lane).catch(reportError);
    }, { chests: false });
    hud.attachItemCounter(economy, 'trophies');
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
    wardrobePopup = await createCustomizationDemo(blockPack, economy, async (saved) => {
        Object.assign(look, saved.look);
        if (!await rebuild()) throw new Error('Could not apply the outfit');
        aura.set(saved.aura);
    }, () => syncModals(), reportError, { masterColor: '#e0662f', pattern: 'diamonds' }, mount, dev, platform, NAMESPACE);
    const saved = wardrobePopup.wardrobe.snapshot();
    Object.assign(look, saved.look);
    aura.set(saved.aura);
    if (!await rebuild()) throw new Error('Could not build the character');
    let opening = false;
    async function openWardrobe(): Promise<void> {
        if (opening || !wardrobePopup || paused()) return;
        opening = true;
        cameraRig.releaseMouse();
        try { await wardrobePopup.open({ dev }); } catch (error) { reportError(error); }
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
                    if (LAVA_FX.coinFly) flyCoin(middle, amount, 140, 0.45 + i * 0.07);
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
            for (const level of progress.collect(gem ? GEMS.xp : 1)) levelUp(level);
        },
        trophy: (stage) => {
            // (The last stage is the sky hub (no trophy): the tower's before it is the summit's gold.)
            const summit = stage === STAGES - 1;
            audio.play(summit ? 'win' : 'reward');
            earn(() => economy.earn({ currencies: { coins: TROPHIES.reward[stage - 1], cash: TROPHIES.cash[stage - 1] }, items: { trophies: 1 } }, {
                title: summit ? 'SUMMIT! GOLD TROPHY' : `CHECKPOINT ${stage}!`, icon: 'Economy_Trophy', confetti: true }));
        },
        knocked: (push) => {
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
            audio.play('burn');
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
            // (No snap round: it eases to face the way on, and a drag stops that at once.)
            cornerTurn.room = course?.roomAt(controller.position.x, controller.position.z) ?? 0;
            cornerTurn.to = LAVA_FX.cornerCamera ? controller.heading : undefined;
            cornerTurn.set = undefined;
            cameraRig.update(controller.position, controller.heading, 0, physics.statics, true);
        },
        hubUnlocked: () => progress.skyHub,
        hubReached: () => {
            audio.play('win');
            progress.finishRun();
            // (Saved now: the hallway's teleporter up here unlocked. The first time, a prize.)
            if (!progress.reachSkyHub()) return;
            earn(() => economy.earn({ currencies: { coins: SKY_HUB.coins, cash: SKY_HUB.cash } }, {
                title: 'SKY HUB UNLOCKED!', icon: 'Economy_Trophy', confetti: true }));
        },
        wardrobe: () => { void openWardrobe(); },
        leftWardrobe: () => undefined,
        canShop: () => input.enabled && controller.grounded && !popupOpen() && !paused(),
        report: reportError,
    });
    course.respawn();
    // (The made-up other runners, on the way as far as it's built.)
    // (Their own sparkles for turning up on a checkpoint.)
    const runnerFx = new RespawnFx();
    scene.add(runnerFx.view);
    const runners = new Runners(blockPack, course.route, () => controller.settings.speed, reportError,
        () => course!.checkpoints, at => runnerFx.play(at), () => course!.runnerHub);
    scene.add(runners.view);
    hud.progression.set('main', { value: progress.xp, max: progress.needed, label: `LEVEL ${progress.level}` }, false);
    hud.progression.set('secondary', { value: 0, max: 100, label: 'STAGE 1' }, false);
    if (dev) debugPanel(progress, (count) => { for (const level of progress.collect(count)) levelUp(level); });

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

    // ---- debug (for now, always shown): a picture of the whole house from above, to drag round ----
    // (On the HUD's stage, over the HUD: the MAP button down the left, the viewer over everything.)
    const mapViewer = new MapViewer(parts, hud.app.screen);
    mapViewer.onClose = () => { mapOpen = false; };
    mapViewer.teleport = (at) => course!.placeAt(at, controller.heading);
    // (One spot per section: where each starts.)
    const mapSpots = (): MapSpot[] => course!.sectionStarts.map(at => ({ at }));
    let mapBusy = false;
    // (The map icon (merge1's), under the trophy counter.)
    const mapButton = new IconButton(await PIXI.Assets.load<PIXI.Texture>(mapIcon), () => {
        if (mapBusy || mapOpen) return;
        mapBusy = true;
        mapButton.alpha = 0.5;
        // (Every wing built first: the whole house in the picture.)
        void course!.buildAll().then(() => {
            if (disposed) return;
            const { picture } = snapshotMap(renderer, scene, controller.position);
            renderer.render(scene, camera);
            mapOpen = true;
            mapViewer.open(picture, mapSpots());
        }).catch(reportError).finally(() => { mapBusy = false; mapButton.alpha = 1; });
    });
    hud.app.stage.addChild(mapButton, mapViewer);
    // (The shop, under the map.)
    const shopButton = new IconButton(await PIXI.Assets.load<PIXI.Texture>(shopIcon), () => {
        if (popupOpen() || mapOpen || paused()) return;
        cameraRig.releaseMouse();
        void economyShop!.open().catch(reportError);
    });
    // (The timed chest (core's, as in mow and dig), under the wheel: charged, a video opens it, coins.)
    await RewardChest.load();
    const chestHolder = new PIXI.Container();
    let chestCoins = 0;
    const rewardChest = new RewardChest({
        size: CHEST.size, font: 'CharacterWardrobe',
        watch: async () => (await gameplay!.watchRewarded('reward chest')) === 'completed',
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
    hud.app.stage.addChild(shopButton, chestHolder);
    hud.app.stage.addChild(mapViewer);
    hudExtras.push(mapButton, shopButton, chestHolder);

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
        const wasGrounded = controller.grounded;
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
            if (wasGrounded && !controller.grounded && controller.verticalVelocity > 0) audio.play('jump');
        }
        let heading = controller.heading;
        if (!stopped && !burning) heading = controller.sampleRenderPose(accumulator / fixedDelta, renderPosition);
        else renderPosition.copy(controller.position);
        if (!stopped) course!.update(delta);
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
        if (room > 0 && room !== cornerTurn.room) {
            cornerTurn.room = room;
            cornerTurn.to = LAVA_FX.cornerCamera ? FRAMES[room - 1].turns * Math.PI / 2 : undefined;
        }
        // (The player turned the camera since last frame: theirs now, no more easing.)
        if (cornerTurn.set !== undefined && Math.abs(cameraRig.yaw - cornerTurn.set) > 1e-4) cornerTurn.to = undefined;
        if (cornerTurn.to !== undefined && !stopped) {
            const turn = Math.atan2(Math.sin(cornerTurn.to - cameraRig.yaw), Math.cos(cornerTurn.to - cameraRig.yaw));
            if (Math.abs(turn) < 0.01) cornerTurn.to = undefined;
            else cameraRig.yaw += turn * Math.min(1, delta * CAMERA.turnRate);
        }
        if (!stopped) cameraRig.update(renderPosition, heading, delta, physics.statics, false, controller.mode !== 'air');
        cornerTurn.set = cameraRig.yaw;
        renderer.render(scene, camera);
        hud.progression.set('main', { value: progress.xp, max: progress.needed, label: `LEVEL ${progress.level}` });
        hud.progression.set('secondary', { value: Math.round(course!.progress * 100), max: 100,
            label: course!.won ? 'SKY HUB' : `STAGE ${course!.stage}` });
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
            const scale = Math.min(width / 720, height / 600, 0.85);
            const trophy = hud.rewardTarget(undefined, 'trophies');
            mapButton.size = shopButton.size = 76 * scale;
            mapButton.position.set(trophy.x, trophy.y + 130 * scale);
            shopButton.position.set(trophy.x, trophy.y + 230 * scale);
            const wheel = rewardWheel!.button.toGlobal(new PIXI.Point());
            chestHolder.scale.set(scale / 0.85);
            chestHolder.position.set(wheel.x, wheel.y + 150 * scale);
            rewardChest.show(rewardWheel!.button.visible && !popupOpen());
            if (!stopped) rewardChest.tick(delta);
            shopButton.visible = mapButton.visible;
        }
        mapButton.visible = !popupOpen();
        mapViewer.update();
        transition?.update();
        if (++frames === 2) void transition?.reveal().then(() => { transition = undefined; });
        frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
        disposed = true;
        ++loadToken;
        cancelAnimationFrame(frame);
        mapButton.destroy({ children: true });
        mapViewer.destroy();
        transition?.destroy();
        transition = undefined;
        abort.abort();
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

function debugPanel(progress: LavaProgress, collect: (count: number) => void): void {
    const panel = document.createElement('div');
    panel.id = 'debug';
    for (const key of Object.keys(LAVA_FX) as (keyof typeof LAVA_FX)[]) {
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = LAVA_FX[key];
        box.addEventListener('change', () => { LAVA_FX[key] = box.checked; });
        label.append(box, key);
        panel.append(label);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '+10 coins collected (levels)';
    button.addEventListener('click', () => { collect(10); button.blur(); });
    const level = document.createElement('div');
    const show = () => { level.textContent = `level ${progress.level}, ${progress.xp}/${progress.needed}`; };
    button.addEventListener('click', show);
    show();
    panel.append(button, level);
    document.body.append(panel);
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
