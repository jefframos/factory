import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FreeController } from './game/FreeController';
import { CAMERA_MODES, CameraRig, type CameraMode } from './game/CameraRig';
import { Gym } from './game/Gym';
import { buildGymTraps } from './game/GymTraps';
import { DUST_STYLES, MovementDust } from 'core/three/effects/MovementDust';
import type { Trampoline } from 'core/three/traps/Trampoline';
import { PlayerInput } from './game/PlayerInput';
import { disposeObject } from './packs/runtime';
import type { CharacterInstance, CharacterLook, CharacterPack } from './packs/types';
import { ItemEditor } from './weapons/ItemEditor';
import type { CustomizationPopup, CustomizationTheme, CustomizationOptions } from './customization/Popup';
import type { Aura } from './customization/Aura';
import { HAIR_PRESETS } from './customization/hair-presets';
import { bodyChange, bodyDefaults } from './packs/block/defaults';
import { PlayHud } from './game/PlayHud';
import { PlaygroundGui } from './game/PlaygroundGui';
import { loadControlsAtlas } from './customization/assets';
import { usesTouchControls } from './game/Controls';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { DEMO_CAMERA, DEMO_HUD, DEMO_PLAY } from './game/DemoConfig';
import { CornerCamera, addPlayDebug, afterStep, applyCameraSetup, applyPlayOptions, moveScale } from './game/PlayOptions';
import { createCharacterAudio } from './game/CharacterAudio';
import PlatformHandler, { type AdMobConfig, type IapConfig } from 'core/platforms/PlatformHandler';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import { GameplaySession } from 'core/platforms/GameplaySession';
import { SaveStorage } from 'core/platforms/SaveStorage';
import SoundManager from 'core/audio/SoundManager';
import platformConfig from './platforms.config.json';
import { hiddenFace } from './customization/catalog';
import { createDemoEconomy } from './economy/demo';
import { EconomyShop } from './economy/EconomyShop';
import { RewardWheel } from './economy/RewardWheel';
import { RewardFeedback } from './economy/RewardFeedback';
import { ChestOpening } from './economy/ChestOpening';
import { BoulderCourse } from './game/BoulderCourse';
import { loadLevel } from './level/LevelBuilder';
import { WardrobeParts } from './customization/parts';
import './style.css';

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing playground element: ${id}`);
    return found;
}

const status = element('status', HTMLOutputElement);
function reportError(error: unknown): void {
    console.error('Character playground:', error);
    status.classList.add('error');
    status.value = error instanceof Error ? error.message : String(error);
}

async function start(): Promise<() => void> {
    const platformName = import.meta.env.VITE_PLATFORM || 'local';
    const configurations: Record<string, { gameId?: string; enableAds?: boolean; admob?: AdMobConfig; iap?: IapConfig }> = platformConfig;
    const configuration = configurations[platformName];
    PlatformHandler.GAME_ID = configuration?.gameId ?? '';
    PlatformHandler.ENABLE_VIDEO_ADS = configuration?.enableAds ?? true;
    PlatformHandler.ADMOB = configuration?.admob;
    PlatformHandler.IAP = configuration?.iap;
    SoundManager.STORAGE_ID = 'character.';
    const handler = PlatformHandler.instance;
    await handler.initialize(await getPlatformInstance(platformName));
    const platform = handler.platform;
    await platform.startLoad();
    await SaveStorage.load(['character.audio.music', 'character.audio.sfx']);
    const controls = await loadControlsAtlas();
    const audio = createCharacterAudio(reportError);
    const canvas = element('world', HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#a9cce0');
    scene.fog = new THREE.Fog('#a9cce0', 28, 65);
    scene.add(new THREE.HemisphereLight('#e5f4ff', '#7b8560', 2.5));
    const sun = new THREE.DirectionalLight('#fff0d9', 3);
    sun.position.set(8, 15, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, far: 60 });
    sun.shadow.normalBias = 0.025;
    scene.add(sun);
    // (The scene: levels/gym.json (or ?level=), made in the level editor: `npm run editor` with GAME=character.)
    const level = loadLevel();
    const groundSize = level.ground.size;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), new THREE.MeshStandardMaterial({ color: level.ground.color, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    if (level.ground.grid) {
        const grid = new THREE.GridHelper(groundSize, groundSize, '#5e8271', '#789b80');
        grid.position.y = 0.005;
        scene.add(grid);
    }

    const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 100);
    const controller = new FreeController();
    // (The play options: auto snap, forgiving jumps, the corner camera... (game/DemoConfig.ts; ?debug tunes them).)
    applyPlayOptions(controller, DEMO_PLAY);
    const corner = new CornerCamera();
    let course: BoulderCourse | undefined;
    let wardrobePopup: CustomizationPopup | undefined;
    let economyShop: EconomyShop | undefined;
    let rewardWheel: RewardWheel | undefined;
    let chestOpening: ChestOpening | undefined;
    let feedback: RewardFeedback | undefined;
    let gameplay: GameplaySession | undefined;
    let platformPaused = false;
    let pagePaused = false;
    let shopRequest = 0;
    let aura: Aura | undefined;
    const hud = new PlayHud({
        move: (x, y) => input.setAnalog(x, y),
        jump: () => { if (input.enabled && !equipment.frozen && !character?.busy && !gym.heavy) {
            controller.jump();
        } },
        grab: () => { if (input.enabled && !equipment.frozen) gym.interact(); },
        attack: () => { if (input.enabled && !equipment.frozen) equipment.attack(); },
        throw: () => { if (input.enabled && !equipment.frozen) gym.throwHeld(); },
        customize: () => element('open-customization', HTMLButtonElement).click(),
        roll: () => { if (input.enabled && !equipment.frozen) equipment.rollAction(); },
        cycleCamera: () => cycleCamera(),
        toggleMouseCapture: () => toggleMouseCapture(),
        releaseMouse: () => cameraRig.releaseMouse(),
        toggleRun: () => input.toggleRunning(),
        settingsToggled: (_open, commercial) => syncModals(commercial),
        report: reportError,
    }, controls, undefined, audio);
    hud.progression.set('main', { value: 0, max: 100, label: 'SUMMIT' }, false);
    hud.progression.set('secondary', { value: 0, max: 2.4, label: 'NEXT BOULDER' }, false);
    const hudCanvas = hud.app.view;
    if (!(hudCanvas instanceof HTMLCanvasElement)) throw new Error('HUD canvas is unavailable');
    const orbit = new OrbitControls(camera, hudCanvas);
    orbit.enabled = false;
    orbit.enablePan = false;
    orbit.minDistance = 0.6;
    orbit.maxDistance = 15;
    orbit.maxPolarAngle = Math.PI / 2;
    const cameraRig = new CameraRig(camera, hudCanvas, orbit, (event) => equipment.dragging
        || !!wardrobePopup?.isOpen || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen || platformPaused || pagePaused || !!gameplay?.adPlaying
        || hud.controlsOpen || !!event && hud.containsPoint(event.clientX, event.clientY));
    applyCameraSetup(DEMO_CAMERA, cameraRig, camera);
    hud.landscape = DEMO_HUD;
    const cameraSelect = element('camera-mode', HTMLSelectElement);
    for (const mode of CAMERA_MODES) cameraSelect.add(new Option(mode.label, mode.id));
    cameraSelect.value = cameraRig.mode;
    const setCamera = (mode: CameraMode) => {
        cameraSelect.value = mode;
        cameraRig.setMode(mode, controller.position, controller.heading);
        element('orbit-help', HTMLParagraphElement).hidden = mode !== 'orbit';
        element('third-help', HTMLParagraphElement).hidden = mode !== 'third';
        element('distance', HTMLInputElement).disabled = mode !== 'third' && mode !== 'rear';
        element('height', HTMLInputElement).disabled = mode !== 'third' && mode !== 'rear';
        canvas.dataset.camera = mode;
        syncModals();
    };
    const grabButton = element('grab', HTMLButtonElement);
    const cycleCamera = () => {
        const index = CAMERA_MODES.findIndex((mode) => mode.id === cameraRig.mode);
        setCamera(CAMERA_MODES[(index + 1) % CAMERA_MODES.length].id);
    };
    const toggleMouseCapture = () => {
        if (usesTouchControls()) return;
        if (wardrobePopup?.isOpen || economyShop?.isOpen || rewardWheel?.isOpen || gameplay?.adPlaying) { setStatus('Close the shop before locking the mouse.'); return; }
        if (hud.controlsOpen) hud.toggleControls();
        void cameraRig.toggleMouseCapture().catch(reportError);
    };
    const input = new PlayerInput(element('stick', HTMLDivElement), element('knob', HTMLDivElement), element('jump', HTMLButtonElement),
        grabButton, {
            jump: () => { if (input.enabled && !equipment.frozen && !character?.busy && !gym.heavy) {
                controller.jump();
            } },
            interact: () => { if (input.enabled && !equipment.frozen) gym.interact(); },
            throw: () => { if (input.enabled && !equipment.frozen) gym.throwHeld(); },
            cycleCamera,
            customize: () => customizeButton.click(),
            toggleMouseCapture,
            showControls: () => hud.toggleControls(),
        });
    const packSelect = element('pack', HTMLSelectElement);
    const customization = element('customization', HTMLDivElement);
    const abort = new AbortController();
    const options = { signal: abort.signal };
    const startAudio = () => { audio.start(); gameplay?.begin(); };
    window.addEventListener('pointerdown', startAudio, { ...options, capture: true });
    window.addEventListener('keydown', startAudio, { ...options, capture: true });
    const visibilityChanged = () => {
        if (platform.usesPageVisibilityApi === false) return;
        pagePaused = document.hidden;
        audio.setBlocked('hidden', pagePaused);
        gameplay?.setBlocked('hidden', pagePaused);
        applyModals();
    };
    document.addEventListener('visibilitychange', visibilityChanged, options);
    hudCanvas.addEventListener('pointerup', event => {
        if (hud.containsPoint(event.clientX, event.clientY)) audio.play('click');
    }, options);
    document.addEventListener('pointerlockerror', () => {
        reportError(new Error('Mouse capture was denied by the browser. Drag to look, or try LOCK again.'));
    }, options);
    const looks = new Map<string, CharacterLook>();
    let activePack: CharacterPack | undefined;
    let displayedPack: CharacterPack | undefined;
    let character: CharacterInstance | undefined;
    let loadToken = 0;
    let packToken = 0;
    let disposed = false;
    const equipment: ItemEditor = new ItemEditor({
        scene, camera, canvas, interactionCanvas: hudCanvas, orbit,
        character: () => character, pack: () => displayedPack, grounded: () => controller.grounded,
        canRoll: () => controller.abilities.roll,
        canAct: (): boolean => input.enabled && !gym.gripping && !gym.heavy && !economyShop?.isOpen && !rewardWheel?.isOpen && !gameplay?.adPlaying,
        attacked: (item) => gym.attack(item),
        report: reportError,
        status: (message) => { status.classList.remove('error'); status.value = message; },
    });
    const setStatus = (message: string) => { status.classList.remove('error'); status.value = message; };
    const gym: Gym = new Gym({
        level,
        scene, controller, equipment, character: () => character, status: setStatus, report: reportError,
        canShop: () => input.enabled && controller.grounded && controller.mode === 'ground'
            && !equipment.frozen && !customizeButton.disabled && !wardrobePopup?.isOpen && !economyShop?.isOpen && !rewardWheel?.isOpen && !gameplay?.adPlaying,
        openShop: (section) => openCustomization({ section, modal: false }),
        closeShop: () => {
            ++shopRequest;
            if (wardrobePopup?.isOpen && !wardrobePopup.blocksGameplay) wardrobePopup.close();
        },
    });
    // (The player starts on the level's spawn marker (else the track's start), facing the track's way (else +Z).)
    const spawnMarker = gym.scene.marker('spawn');
    const trackStart = level.track?.start;
    const spawnPoint = spawnMarker ? new THREE.Vector3(spawnMarker.x, spawnMarker.y, spawnMarker.z)
        : trackStart ? new THREE.Vector3(trackStart.x, trackStart.y, trackStart.z) : new THREE.Vector3();
    const spawnHeading = (trackStart?.turns ?? 0) * Math.PI / 2;
    controller.teleport(spawnPoint, spawnHeading);
    const debugGui = new PlaygroundGui((visible) => equipment.setVisible(visible));
    let hudPointer: number | undefined;
    const canUseOrbit = () => cameraRig.mode === 'orbit' && !equipment.dragging && !hud.controlsOpen
        && !wardrobePopup?.isOpen && !economyShop?.isOpen && !rewardWheel?.isOpen && !chestOpening?.isOpen && !gameplay?.adPlaying && !platformPaused && !pagePaused;
    hudCanvas.addEventListener('pointerdown', (event) => {
        if (cameraRig.mouseCaptured && !usesTouchControls()) {
            if (event.button === 0 && input.enabled && !equipment.frozen) equipment.attack();
            return;
        }
        if (!(hud.containsPoint(event.clientX, event.clientY) || wardrobePopup?.containsPoint(event.clientX, event.clientY)) || hudPointer !== undefined) return;
        hudPointer = event.pointerId;
        orbit.enabled = false;
        equipment.setPointerBlocked(true);
    }, { capture: true, signal: abort.signal });
    const releaseHud = (event: PointerEvent) => {
        if (event.pointerId !== hudPointer) return;
        hudPointer = undefined;
        orbit.enabled = canUseOrbit();
        equipment.setPointerBlocked(false);
    };
    window.addEventListener('pointerup', releaseHud, { signal: abort.signal });
    window.addEventListener('pointercancel', releaseHud, { signal: abort.signal });
    const customizeButton = element('open-customization', HTMLButtonElement);
    const themeColor = element('wardrobe-color', HTMLInputElement);
    const themePattern = element('wardrobe-pattern', HTMLSelectElement);
    const theme = (): Partial<CustomizationTheme> => {
        const pattern = themePattern.value;
        if (pattern !== 'stars' && pattern !== 'diamonds' && pattern !== 'dots' && pattern !== 'none') throw new Error('Unknown popup pattern');
        return { masterColor: themeColor.value, pattern };
    };
    for (const control of [themeColor, themePattern]) control.addEventListener('input', () => {
        wardrobePopup?.setTheme(theme());
        hud.setTheme(theme());
    }, options);
    hud.setTheme(theme());
    const dev = Boolean(new URLSearchParams(location.search).get('dev') || new URLSearchParams(location.search).get('debug'));
    // (The debug overlay (core's, ?debug): the camera, the play options, the landscape HUD.)
    DebugOverlay.instance.initialize(dev, 'character');
    // (Smoke from the feet: steps, jumps, double jumps, landings; each switchable (Effects).)
    // (Soft smoke by default; Effects: cartoon, both or none.)
    const dust = new MovementDust({ style: 'soft' });
    scene.add(dust.view);
    const effects = DebugOverlay.instance.panel('Effects', { id: 'character.effects' });
    effects.select(dust.options, 'style', DUST_STYLES, { label: 'Dust: style' });
    effects.toggle(dust.options, 'steps', { label: 'Dust: footsteps' });
    effects.toggle(dust.options, 'jumps', { label: 'Dust: jumps' });
    effects.toggle(dust.options, 'airJumps', { label: 'Dust: double jumps' });
    effects.toggle(dust.options, 'landings', { label: 'Dust: landings' });
    addPlayDebug({ id: 'character', rig: cameraRig, camera, cameraSetup: DEMO_CAMERA, options: DEMO_PLAY,
        apply: () => applyPlayOptions(controller, DEMO_PLAY), hud, landscape: DEMO_HUD });
    const applyModals = () => {
        const blocked = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!wardrobePopup?.blocksGameplay || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
        input.enabled = !blocked && !course?.knockedOut;
        hud.setModal(blocked, !!chestOpening?.revealing && !rewardWheel?.isOpen && !economyShop?.isOpen && !wardrobePopup?.isOpen);
        const effectPaused = platformPaused || pagePaused || !!gameplay?.adPlaying;
        feedback?.setPaused(effectPaused);
        chestOpening?.setPaused(effectPaused);
        const open = blocked || !!wardrobePopup?.isOpen;
        debugGui.setVisible(!open);
        orbit.enabled = hudPointer === undefined && canUseOrbit();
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
    const pause = () => {
        platformPaused = true;
        cameraRig.releaseMouse();
        audio.setBlocked('platform', true);
        gameplay!.setBlocked('platform', true);
        applyModals();
    };
    const resume = () => {
        platformPaused = false;
        audio.setBlocked('platform', false);
        gameplay!.setBlocked('platform', false);
        applyModals();
    };
    const mute = () => audio.setBlocked('platform-muted', SoundManager.instance.isMuted);
    handler.onPause.add(pause);
    handler.onResume.add(resume);
    SoundManager.instance.onMuteChange.add(mute);
    mute();
    visibilityChanged();
    const mount = { stage: hud.app.stage, screen: () => hud.app.screen };
    const economy = await createDemoEconomy({ rewarded: placement => gameplay!.watchRewarded(placement), report: reportError }, platform);
    economyShop = new EconomyShop(economy, mount, {
        toggled: () => syncModals(),
        displayBalance: id => hud.wallet?.displayBalance(id) ?? economy.balance(id),
        blocked: () => !!chestOpening?.isOpen,
        async useItem(id) {
            if (!economy.owns(id)) throw new Error('Unlock this gear before using it');
            if (!await equipment.equipItem(id)) throw new Error('Could not equip purchased gear');
        },
    });
    hud.attachEconomy(economy, (currency, lane) => {
        if (wardrobePopup?.isOpen || rewardWheel?.isOpen) return;
        cameraRig.releaseMouse();
        void economyShop!.open(currency, lane).catch(reportError);
    });
    hud.attachItemCounter(economy, 'trophies');
    const rewardFeedback = feedback = new RewardFeedback(economy, new WardrobeParts(controls), {
        screen: mount.screen,
        target: (currency, item) => rewardWheel?.isOpen ? rewardWheel.target(currency)
            : economyShop?.isOpen ? economyShop.target(currency) : hud.rewardTarget(currency, item),
        hold: (id, amount) => hud.wallet!.hold(id, amount),
        release: (id, amount) => hud.wallet!.release(id, amount),
        sound: () => audio.play('reward'),
    });
    mount.stage.addChild(rewardFeedback.view);
    chestOpening = new ChestOpening(mount, new WardrobeParts(controls), () => { cameraRig.releaseMouse(); syncModals(); }, () => audio.play('click'));
    let wheelReveal: ((origin?: import('pixi.js').Point) => void) | undefined;
    const unsubscribeRewards = economy.onReward(event => {
        const reveal = rewardFeedback.prepare(event);
        const present = (origin?: import('pixi.js').Point) => {
            if (event.chest) chestOpening!.present(event, reveal);
            else reveal(origin);
        };
        if (event.source === 'wheel') wheelReveal = present;
        else present();
    });
    if (economy.config.wheel) {
        rewardWheel = await RewardWheel.create(economy, mount, new WardrobeParts(controls), {
            toggled: () => { cameraRig.releaseMouse(); syncModals(); },
            canOpen: () => !wardrobePopup?.isOpen && !economyShop?.isOpen && !hud.controlsOpen
                && !chestOpening?.isOpen && !gameplay?.adPlaying && !platformPaused && !pagePaused,
            blocked: () => !!chestOpening?.isOpen,
            displayBalance: id => hud.wallet!.displayBalance(id),
            reveal: origin => { wheelReveal?.(origin); wheelReveal = undefined; },
            tap: () => audio.play('click'),
        });
        hud.attachWheel(rewardWheel.button);
    }
    const backButton = () => {
        if (chestOpening?.isOpen) chestOpening.open();
        else if (rewardWheel?.isOpen) rewardWheel.close();
        else if (economyShop?.isOpen) economyShop.close();
        else if (wardrobePopup?.isOpen) wardrobePopup.close();
        else if (hud.controlsOpen) hud.toggleControls();
        else return false;
        return true;
    };
    PlatformHandler.backButton = backButton;
    if (level.features?.boulders) course = new BoulderCourse({
        scene, physics: gym.physics, controller, character: () => character,
        trophies: () => economy.snapshot().inventory.trophies ?? 0,
        trophy: async () => {
            const next = (economy.snapshot().inventory.trophies ?? 0) + 1;
            await economy.grant(`boulder-summit:${next}`, { items: { trophies: 1 } },
                { title: 'SUMMIT TROPHY!', icon: 'Economy_Trophy', confetti: true });
        },
        status: setStatus, report: reportError,
        interrupted: () => { gym.interrupt(); cameraRig.releaseMouse(); input.enabled = false; },
        respawned: () => {
            cameraRig.yaw = 0;
            cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
            applyModals();
        },
    });
    // (The trap lane and the party pieces: every core trap on the boulder course's knockout; the trampolines stepped here.)
    let trampolines: Trampoline[] = [];
    if (course && level.features?.traps) {
        const lane = new THREE.Group();
        lane.name = 'GymTraps';
        course.view.add(lane);
        const built = buildGymTraps(lane, gym.physics, reportError);
        course.addTraps(built.traps);
        trampolines = built.trampolines;
    }
    const bounce = new THREE.Vector3();
    cameraRig.surfaces = course?.surfaces;
    if (!course) {
        hud.progression.set('main', { value: 0, max: 100, label: '', visible: false }, false);
        hud.progression.set('secondary', { value: 0, max: 1, label: '', visible: false }, false);
    }
    /** Back to the start: the boulder course's foot (its level), else the level's spawn. */
    const respawn = () => {
        if (course) { course.respawn(); return; }
        gym.interrupt();
        cameraRig.releaseMouse();
        controller.teleport(spawnPoint, spawnHeading);
        cameraRig.yaw = spawnHeading;
        corner.reset(gym.scene.pieceAt(spawnPoint.x, spawnPoint.y, spawnPoint.z)?.piece.id, spawnHeading, DEMO_PLAY);
        cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
        applyModals();
    };
    async function openCustomization(shop: CustomizationOptions = {}): Promise<void> {
        if (!displayedPack || customizeButton.disabled || course?.knockedOut || wardrobePopup?.isOpen || economyShop?.isOpen || rewardWheel?.isOpen || chestOpening?.isOpen || gameplay?.adPlaying || hud.controlsOpen || platformPaused || pagePaused) return;
        cameraRig.releaseMouse();
        const pack = displayedPack;
        const request = ++shopRequest;
        customizeButton.disabled = true;
        input.enabled = false;
        try {
            if (!wardrobePopup || wardrobePopup.wardrobe.pack !== pack) throw new Error('The character wardrobe is not ready');
            const saved = wardrobePopup.wardrobe.snapshot();
            looks.set(pack.id, { ...saved.look });
            if (!await rebuild(pack)) throw new Error('Could not restore wardrobe appearance');
            if (request !== shopRequest) return;
            aura!.set(saved.aura);
            await wardrobePopup.open({ ...shop, dev });
        } catch (error) { reportError(error); }
        finally {
            customizeButton.disabled = false;
            if (!wardrobePopup?.isOpen) syncModals();
        }
    }
    customizeButton.addEventListener('click', () => { void openCustomization(); }, options);
    const prompt = element('prompt', HTMLDivElement);
    const panel = element('panel', HTMLElement);
    const panelToggle = element('panel-toggle', HTMLButtonElement);
    const setPanelCollapsed = (collapsed: boolean) => {
        panel.classList.toggle('collapsed', collapsed);
        panelToggle.textContent = collapsed ? '+' : '\u2212';
        panelToggle.setAttribute('aria-expanded', String(!collapsed));
        panelToggle.setAttribute('aria-label', collapsed ? 'Expand panel' : 'Collapse panel');
    };
    // Phones start collapsed so the play area and touch controls stay clear.
    setPanelCollapsed(window.matchMedia('(max-width: 600px), (pointer: coarse)').matches);
    panelToggle.addEventListener('click', () => {
        setPanelCollapsed(!panel.classList.contains('collapsed'));
        // Keep Space for jumping instead of re-toggling the focused button.
        panelToggle.blur();
    }, options);
    let grabLabel = '';
    const idleDirection = new THREE.Vector2();
    const moveDirection = new THREE.Vector2();
    const tabs = [element('appearance-tab', HTMLButtonElement), element('weapons-tab', HTMLButtonElement)];
    const panels = [element('appearance-panel', HTMLElement), element('weapons-panel', HTMLElement)];
    function selectTab(index: number): void {
        equipment.setVisible(index === 1);
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
    }
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => selectTab(i), options);
        tab.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (i + 1) % tabs.length;
            selectTab(next);
            tabs[next].focus();
        }, options);
    });

    async function rebuild(pack: CharacterPack): Promise<boolean> {
        const token = ++loadToken;
        status.classList.remove('error');
        status.value = `Loading ${pack.label}...`;
        try {
            const look = looks.get(pack.id);
            if (!look) throw new Error(`No appearance configured for ${pack.id}`);
            const next = await pack.create({ ...look });
            if (disposed || token !== loadToken) {
                next.dispose();
                return false;
            }
            equipment.detach();
            character?.dispose();
            character = next;
            displayedPack = pack;
            if (activePack === pack) {
                for (const field of pack.fields) {
                    const control = document.getElementById(`look-${field.id}`);
                    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) control.value = look[field.id];
                }
            }
            controller.configure(next.metrics);
            scene.add(next.root);
            status.value = `${pack.label} ready`;
            canvas.dataset.pack = pack.id;
            await equipment.equip();
            return true;
        } catch (error) {
            if (!disposed && token === loadToken) reportError(error);
            else console.error('Superseded character load failed:', error);
            return false;
        }
    }

    async function selectPack(): Promise<void> {
        wardrobePopup?.dispose();
        wardrobePopup = undefined;
        aura?.set('none');
        const token = ++packToken;
        ++loadToken;
        customization.replaceChildren();
        activePack = undefined;
        customizeButton.disabled = true;
        const id = packSelect.value;
        try {
            const pack = id === 'dig' ? (await import('./packs/dig')).default
                : id === 'restaurant' ? (await import('./packs/restaurant')).default
                : id === 'block' ? (await import('./packs/block')).default : undefined;
            if (!pack) throw new Error(`Unknown character pack: ${id}`);
            if (disposed || token !== packToken) return;
            activePack = pack;
            const [{ createCustomizationDemo }, { Aura }] = await Promise.all([
                import('./game/CustomizationDemo'), import('./customization/Aura'),
            ]);
            if (disposed || token !== packToken) return;
            aura ??= new Aura(scene);
            const popup = await createCustomizationDemo(pack, economy, async (saved) => {
                looks.set(pack.id, { ...saved.look });
                if (!await rebuild(pack)) throw new Error('Could not apply equipped appearance');
                aura!.set(saved.aura);
            }, () => syncModals(), reportError, theme(), mount, dev, platform);
            if (disposed || token !== packToken) { popup.dispose(); return; }
            wardrobePopup = popup;
            const saved = wardrobePopup.wardrobe.snapshot();
            looks.set(pack.id, { ...saved.look });
            aura.set(saved.aura);
            const look = looks.get(pack.id)!;
            for (const field of pack.fields) {
                if (pack.id === 'block' && ['eyes', 'mouth', 'eyeSpacing', 'eyeHeight', 'eyeSize', 'mouthHeight', 'mouthSize'].includes(field.id)) continue;
                const label = document.createElement('label');
                label.textContent = field.label;
                let control: HTMLSelectElement | HTMLInputElement;
                if (field.options) {
                    control = document.createElement('select');
                    for (const choice of field.options) {
                        if ((field.id === 'expression' || field.id === 'face') && hiddenFace(choice.value)) continue;
                        control.add(new Option(choice.label, choice.value));
                    }
                } else {
                    control = document.createElement('input');
                    control.type = field.range ? 'range' : 'color';
                    if (field.range) {
                        control.min = String(field.range.min);
                        control.max = String(field.range.max);
                        control.step = String(field.range.step);
                    }
                }
                control.id = `look-${field.id}`;
                control.value = look[field.id];
                control.addEventListener('change', () => {
                    const current = looks.get(pack.id)!;
                    if (pack.id === 'block' && field.id === 'body') Object.assign(current, bodyChange(current, control.value));
                    current[field.id] = control.value;
                    void rebuild(pack);
                });
                label.append(control);
                customization.append(label);
            }
            const resetOutfit = document.createElement('button');
            resetOutfit.id = 'reset-saved-outfit';
            resetOutfit.type = 'button';
            resetOutfit.textContent = 'Reset saved outfit to starter';
            resetOutfit.addEventListener('click', () => {
                if (!dev) { reportError(new Error('Outfit reset is available only in dev mode')); return; }
                if (!wardrobePopup || wardrobePopup.wardrobe.pack !== pack) {
                    reportError(new Error('The character wardrobe is not ready'));
                    return;
                }
                void wardrobePopup.wardrobe.resetAppearance().catch(reportError);
            });
            customization.append(resetOutfit);
            if (pack.id === 'block') {
                const lab = document.createElement('fieldset');
                lab.className = 'hair-lab';
                const legend = document.createElement('legend');
                legend.textContent = 'Hair lab (debug only)';
                const hint = document.createElement('p');
                hint.textContent = 'Choose a preset, then mix the front and back below. Orbit lets you inspect every side. Copy the result for a new default.';
                const presets = document.createElement('select');
                presets.setAttribute('aria-label', 'Hair lab preset');
                presets.add(new Option('Try a hair preset...', ''));
                for (const preset of HAIR_PRESETS) presets.add(new Option(preset.label, preset.id));
                presets.addEventListener('change', () => {
                    const preset = HAIR_PRESETS.find((entry) => entry.id === presets.value);
                    if (!preset) return;
                    Object.assign(looks.get(pack.id)!, { hair: preset.front, hairBack: preset.back, hairScale: String(preset.scale) });
                    void rebuild(pack);
                });
                const output = document.createElement('textarea');
                output.readOnly = true;
                output.rows = 5;
                output.hidden = true;
                output.setAttribute('aria-label', 'Hair preset JSON');
                const button = (text: string, run: () => void) => {
                    const control = document.createElement('button');
                    control.type = 'button';
                    control.textContent = text;
                    control.addEventListener('click', run);
                    return control;
                };
                const random = button('Try random combination', () => {
                    const current = looks.get(pack.id)!;
                    for (const key of ['hair', 'hairBack']) {
                        const choices = pack.fields.find((field) => field.id === key)!.options!.filter((option) => option.value !== 'none');
                        current[key] = choices[Math.floor(Math.random() * choices.length)].value;
                    }
                    presets.value = '';
                    void rebuild(pack);
                });
                const copy = button('Show / copy hair preset', () => {
                    const current = looks.get(pack.id)!;
                    output.hidden = false;
                    output.value = JSON.stringify({
                        id: 'my-default', label: 'My default', front: current.hair, back: current.hairBack,
                        scale: Number(current.hairScale), color: current.hairColor,
                    }, null, 2);
                    output.focus();
                    output.select();
                    void navigator.clipboard.writeText(output.value).then(
                        () => setStatus('Hair preset copied to clipboard.'),
                        (error: unknown) => reportError(error),
                    );
                });
                const inspect = button('Orbit / inspect hair', () => setCamera('orbit'));
                lab.append(legend, hint, presets);
                for (const key of ['hair', 'hairBack', 'hairColor', 'hairScale']) {
                    const label = document.getElementById(`look-${key}`)?.parentElement;
                    if (label) lab.append(label);
                }
                lab.append(random, inspect, copy, output);
                for (const body of ['boy', 'girl']) {
                    lab.append(button(`Try ${body} starter look`, () => {
                        Object.assign(looks.get(pack.id)!, bodyDefaults(body));
                        presets.value = body === 'girl' ? 'pony' : 'quick-crop';
                        void rebuild(pack);
                    }));
                }
                customization.prepend(lab);
            }
            await rebuild(pack);
        } catch (error) {
            if (!disposed && token === packToken) reportError(error);
            else console.error('Superseded pack load failed:', error);
        } finally { if (!disposed && token === packToken) customizeButton.disabled = false; }
    }

    packSelect.addEventListener('change', () => { void selectPack(); }, options);
    cameraSelect.addEventListener('change', () => setCamera(cameraSelect.value as CameraMode), options);
    element('distance', HTMLInputElement).addEventListener('input', (event) => {
        if (event.target instanceof HTMLInputElement) cameraRig.distance = Number(event.target.value);
    }, options);
    element('height', HTMLInputElement).addEventListener('input', (event) => {
        if (event.target instanceof HTMLInputElement) cameraRig.height = Number(event.target.value);
    }, options);
    element('reset', HTMLButtonElement).addEventListener('click', () => {
        respawn();
        cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
    }, options);
    const resize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize, options);
    resize();
    cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
    setCamera(cameraRig.mode);
    await selectPack();
    if (!character || !displayedPack) throw new Error('Cannot finish loading without a character');
    respawn();
    renderer.render(scene, camera);
    await platform.firstFrameReady();
    await platform.loadFinished();
    gameplay.ready();

    let last = performance.now();
    let accumulator = 0;
    const fixedDelta = 1 / 120;
    const renderPosition = new THREE.Vector3();
    let frame = 0;
    const tick = (now: number) => {
        if (disposed) return;
        const delta = Math.min((now - last) / 1000, 0.05);
        const simulationDelta = delta * equipment.playbackRate;
        last = now;
        accumulator += simulationDelta;
        const direction = moveDirection.copy(input.read());
        if (controller.mode === 'ground' || controller.mode === 'air') direction.multiplyScalar(moveScale(DEMO_PLAY, input.running));
        if (gym.heavy) direction.clampLength(0, 0.6);
        const movementHeading = cameraRig.heading;
        const wasGrounded = controller.grounded;
        const airJumps = controller.airJumps;
        const paused = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!wardrobePopup?.blocksGameplay || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
        const advancing = !!character && !!activePack && (input.enabled || !!course?.knockedOut) && !equipment.frozen && !paused;
        while (accumulator >= fixedDelta) {
            if (advancing && character) {
                if (!course?.knockedOut) controller.step(fixedDelta, character.movementLocked ? idleDirection : direction, movementHeading, gym.physics.colliders());
                afterStep(controller, DEMO_PLAY);
                gym.fixedUpdate(fixedDelta);
                course?.step(fixedDelta);
                for (const trampoline of trampolines) {
                    const up = course?.knockedOut ? undefined
                        : trampoline.step(fixedDelta, controller.position, controller.grounded, controller.holdingJump);
                    if (up) controller.launch(bounce.set(0, up, 0));
                }
                // (Fell off the world (no course to catch it): back to the start.)
                if (!course && controller.position.y < -8) respawn();
            }
            accumulator -= fixedDelta;
        }
        if (advancing && wasGrounded && !controller.grounded && controller.verticalVelocity > 0) audio.play('jump');
        // (A double jump (and on): its sound too.)
        else if (advancing && controller.airJumps !== airJumps) audio.play('jump');
        let renderHeading = controller.heading;
        if (advancing && !course?.knockedOut) renderHeading = controller.sampleRenderPose(accumulator / fixedDelta, renderPosition);
        else renderPosition.copy(controller.position);
        if (character) {
            character.root.position.copy(renderPosition);
            character.root.rotation.y = renderHeading;
            if (!equipment.frozen && !paused && !course?.knockedOut) {
                gym.update(simulationDelta);
                character.update(simulationDelta, controller.movement, controller.grounded, controller.verticalVelocity);
            }
            if (course?.knockedOut) {
                course.render();
                renderPosition.copy(character.root.position);
            }
            canvas.dataset.animation = character.state;
        }
        gym.sync(equipment.frozen || paused ? 0 : simulationDelta);
        equipment.update(paused || course?.knockedOut ? 0 : simulationDelta);
        if (character) aura?.follow(delta, character, advancing && controller.movement > 0.05);
        // (Knocked out (the ragdoll): none from the feet.)
        if (!paused && !course?.knockedOut) dust.update(delta, controller);
        // (Into a new room or corridor of the level's track: the camera eases round to look down it.)
        const piece = gym.scene.pieceAt(renderPosition.x, renderPosition.y, renderPosition.z);
        if (piece) corner.enter(piece.piece.id, piece.frame.turns * Math.PI / 2, DEMO_PLAY);
        if (!equipment.dragging && !paused) {
            corner.update(cameraRig, delta, DEMO_PLAY);
            cameraRig.update(renderPosition, renderHeading, delta, gym.physics.statics, false, controller.mode !== 'air');
        }
        corner.settle(cameraRig);
        const activePrompt = course?.prompt || gym.promptText;
        if (prompt.textContent !== activePrompt) prompt.textContent = activePrompt;
        prompt.hidden = !activePrompt;
        const label = gym.gripping ? 'LET GO' : 'GRAB';
        if (label !== grabLabel) {
            grabLabel = label;
            grabButton.textContent = label;
            grabButton.classList.toggle('release', gym.gripping);
        }
        canvas.dataset.mode = controller.mode;
        canvas.dataset.grounded = String(controller.grounded);
        canvas.dataset.position = controller.position.toArray().map((value) => value.toFixed(3)).join(',');
        canvas.dataset.mouseCaptured = String(cameraRig.mouseCaptured);
        renderer.render(scene, camera);
        if (course) {
            hud.progression.set('main', { value: Math.round(course.progress * 100), max: 100, label: 'SUMMIT' });
            hud.progression.set('secondary', { value: course.spawner.options.interval - course.spawner.nextSpawn,
                max: course.spawner.options.interval, label: 'NEXT BOULDER' });
        }
        hud.update(activePrompt, gym.gripping, gym.gripping ? undefined : equipment.actionLabel, gym.canThrow, status.value, {
            camera: cameraRig.mode, canCaptureMouse: !usesTouchControls() && cameraRig.canCaptureMouse && !wardrobePopup?.isOpen && !economyShop?.isOpen && !rewardWheel?.isOpen && !gameplay?.adPlaying,
            mouseCaptured: cameraRig.mouseCaptured, canRoll: controller.abilities.roll, running: DEMO_PLAY.autoRun || input.running,
        }, delta);
        wardrobePopup?.update();
        economyShop?.update();
        rewardWheel?.update(delta);
        chestOpening?.update(delta);
        frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
        disposed = true;
        ++loadToken;
        ++packToken;
        cancelAnimationFrame(frame);
        abort.abort();
        input.dispose();
        gameplay?.dispose();
        handler.onPause.remove(pause);
        handler.onResume.remove(resume);
        SoundManager.instance.onMuteChange.remove(mute);
        if (PlatformHandler.backButton === backButton) PlatformHandler.backButton = null;
        unsubscribeRewards();
        rewardFeedback.dispose();
        chestOpening?.dispose();
        rewardWheel?.dispose();
        course?.dispose();
        economyShop?.dispose();
        wardrobePopup?.dispose();
        debugGui.dispose();
        aura?.dispose();
        dust.dispose();
        cameraRig.dispose();
        orbit.dispose();
        gym.dispose();
        equipment.dispose();
        character?.dispose();
        disposeObject(scene);
        renderer.dispose();
        hud.dispose();
        audio.dispose();
    };
}

let disposed = false;
let stop: (() => void) | undefined;
const dispose = () => { disposed = true; stop?.(); };
import.meta.hot?.dispose(dispose);
window.addEventListener('pagehide', (event) => { if (!event.persisted) dispose(); }, { once: true });
void start().then((cleanup) => {
    if (disposed) cleanup();
    else stop = cleanup;
}).catch(reportError);
