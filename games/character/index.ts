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
import { DEMO_BEND, DEMO_CAMERA, DEMO_HUD, DEMO_OCCLUSION, DEMO_PLAY } from './game/DemoConfig';
import { BendService } from 'core/services/BendService';
import { CameraOcclusion } from 'core/three/effects/CameraOcclusion';
import { RAIL_GRIND, RailGrind } from './game/RailGrind';
import { RAGDOLL, RagdollWorld } from './game/Ragdoll';
import { RESPAWN_DROP, RespawnDrop } from './game/RespawnDrop';
import { DEATH, DeathSkull } from './game/DeathSkull';
import { SmokePuff } from './game/SmokePuff';
import { findHumanoidBones } from 'core/three/physics/HumanoidRig';
import { RAIL_POSE, railStance } from './game/RailPose';
import { CornerCamera, addPlayDebug, afterStep, applyCameraSetup, applyPlayOptions, moveScale } from './game/PlayOptions';
import { CHARACTER_SOUNDS, createCharacterAudio, pick } from './game/CharacterAudio';
import { MoveSounds } from './game/MoveSounds';
import { EngineSound, type EngineVoice } from './game/audio/EngineSound';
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
import { BOOST_FX, loadLevel } from './level/LevelBuilder';
import { DEADLY_POOLS } from './level/LevelTypes';
import { SHARKS } from './game/SharkPool';
import { WardrobeParts } from './customization/parts';
import { GymShowcase } from './game/GymShowcase';
import { CHASE_TILT, GymVehicles, SLOPE_SPEED, VEHICLE_FX, VEHICLE_GRIND, VEHICLE_RAIL, VEHICLE_REVERSE } from './game/GymVehicles';
import { GRASS_FX, GymGrass } from './game/GymGrass';
import { MeshCollision } from './game/MeshCollision';
import { PICKUP_FX } from './economy/PickupSparkle';
import HtmlLoader from 'core/loader/HtmlLoader';
import loaderConfig from './loader.config';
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

/** The loading screen (as the other games'), up from the first line; each step moves its bar, `ready` hides it. */
const loader = new HtmlLoader(loaderConfig);
const LOAD_STEPS: Record<string, number> = { start: 0.05, platform: 0.2, assets: 0.4, scene: 0.6, character: 0.9 };
const mark = (name: string) => {
    if (name === 'ready') { document.documentElement.classList.remove('booting'); loader.hide(); }
    else if (LOAD_STEPS[name] !== undefined) loader.updateLoader(LOAD_STEPS[name]);
};
/** The music waits this long after loading (ms), so its download never competes with the first seconds of play. */
const MUSIC_AFTER = 3000;

async function start(): Promise<() => void> {
    mark('start');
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
    // (Rapier for the ragdolls: loading alongside the rest; Verlet ragdolls until it's in.)
    void RagdollWorld.init();
    mark('platform');
    await SaveStorage.load(['character.audio.music', 'character.audio.sfx']);
    const controls = await loadControlsAtlas();
    mark('assets');
    let musicGo = () => {};
    const musicAfter = new Promise<void>(resolve => { musicGo = resolve; });
    const audio = createCharacterAudio(reportError, undefined, musicAfter);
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
    // (Segmented, as the grid below, so they follow the world bend (DEMO_BEND) when it's on.)
    const groundSegments = BendService.segmentsForSpan(groundSize);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize, groundSegments, groundSegments),
        new THREE.MeshStandardMaterial({ color: level.ground.color, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(level.ground.x ?? 0, 0, level.ground.z ?? 0);
    ground.receiveShadow = true;
    scene.add(ground);
    // (The sun's shadows cover a box round the player (it follows them): the gym's bigger than one box.)
    const sunOffset = sun.position.clone();
    scene.add(sun.target);
    if (level.ground.grid) {
        const grid = bendableGrid(groundSize, '#5e8271', '#789b80');
        grid.position.set(level.ground.x ?? 0, 0.005, level.ground.z ?? 0);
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
    let vehicles: GymVehicles | undefined;
    // (Set up with the scene, below; read by the jump handlers, so declared before them.)
    let respawnDrop: RespawnDrop | undefined;
    /** Dead, about to be put back (lava, a fall; not a ragdoll's: those are the course's and the vehicles'): frozen meanwhile. */
    let dying: { kind: 'lava' | 'poison' | 'shark' | 'fall'; remaining: number; then: () => void } | undefined;
    const hud = new PlayHud({
        move: (x, y) => input.setAnalog(x, y),
        jump: () => { if (input.enabled && !equipment.frozen && !character?.busy && !gym.heavy && !respawnDrop?.locked && !dying) {
            controller.jump();
            if (vehicles) vehicles.handbrake = true;
        } },
        jumpRelease: () => { controller.releaseJump(); if (vehicles) vehicles.handbrake = false; },
        grab: () => { if (input.enabled && !equipment.frozen && !vehicles?.interact()) gym.interact(); },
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
            jump: () => { if (input.enabled && !equipment.frozen && !character?.busy && !gym.heavy && !respawnDrop?.locked && !dying) {
                controller.jump();
                if (vehicles) vehicles.handbrake = true;
            } },
            jumpRelease: () => { controller.releaseJump(); if (vehicles) vehicles.handbrake = false; },
            interact: () => { if (input.enabled && !equipment.frozen && !vehicles?.interact()) gym.interact(); },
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
        canAct: (): boolean => input.enabled && !vehicles?.riding && !gym.gripping && !gym.heavy && !economyShop?.isOpen && !rewardWheel?.isOpen && !gameplay?.adPlaying,
        attacked: (item) => gym.attack(item),
        report: reportError,
        status: (message) => { status.classList.remove('error'); status.value = message; },
    });
    const setStatus = (message: string) => { status.classList.remove('error'); status.value = message; };
    const gym: Gym = new Gym({
        level,
        scene, controller, equipment, character: () => character, status: setStatus, report: reportError,
        riding: () => !!vehicles?.riding,
        canShop: () => input.enabled && controller.grounded && controller.mode === 'ground'
            && !equipment.frozen && !customizeButton.disabled && !wardrobePopup?.isOpen && !economyShop?.isOpen && !rewardWheel?.isOpen && !gameplay?.adPlaying,
        openShop: (section) => openCustomization({ section, modal: false }),
        closeShop: () => {
            ++shopRequest;
            if (wardrobePopup?.isOpen && !wardrobePopup.blocksGameplay) wardrobePopup.close();
        },
    });
    // (The showcase: the wing stand, water and lava, the treadmill, the fly pad, pickups and the guide's arrows: where
    // the level's markers and pools put them.)
    // (Put back (lava, off the world, a respawn): dropped in over the spot in a beam of light, no controls till just
    // after landing: game/RespawnDrop.ts.)
    // (Dropped back in: a body landing softly.)
    const drop = new RespawnDrop(scene, controller, () => audio.play('land', 1, 0.7));
    respawnDrop = drop;
    // (A death: a skull pops over the head (game/DeathSkull.ts), a moment, then put back (the drop above). Lava and
    // falls: frozen where it happened (in lava, sinking); a ragdoll (a boulder, a trap, a crash): it tumbles meanwhile.)
    const skull = new DeathSkull(scene);
    // (Lava: gone in a puff of smoke, the body hidden till it's put back.)
    const smoke = new SmokePuff(scene);
    const die = (kind: 'lava' | 'poison' | 'shark' | 'fall', then: () => void) => {
        if (dying) return;
        dying = { kind, remaining: DEATH.wait, then };
        skull.show(0.08);
        footRails.reset();
        if (kind === 'lava' || kind === 'poison') smoke.burst(controller.position, controller.height, kind);
        // (Lava: a burn and a hiss; poison: a splash into acid. A shark's and a fall's are their own.)
        if (kind === 'lava') { audio.play('burn'); audio.play('sizzle'); }
        else if (kind === 'poison') { audio.play('splash-small', 0.8); audio.play('sizzle', 0.75); }
    };
    const heads = new WeakMap<object, THREE.Object3D | undefined>();
    /** Over the character's head (its head bone; none: its height over its feet). */
    const headOf = (out: THREE.Vector3): THREE.Vector3 | undefined => {
        if (!character) return undefined;
        if (!heads.has(character)) heads.set(character, findHumanoidBones(character.root).head);
        const head = heads.get(character);
        return head ? head.getWorldPosition(out) : out.copy(character.root.position).setY(character.root.position.y + controller.height * 0.9);
    };
    const skullAt = new THREE.Vector3();
    const ragdollFocus = new THREE.Vector3();
    const cameraFocus = new THREE.Vector3();
    let followingRagdoll = false;
    let wasKnockedOut = false;
    const showcase = new GymShowcase({
        scene, level: gym.scene, physics: gym.physics, controller, character: () => character,
        status: setStatus, report: reportError, sound: (name) => audio.play(name),
        baseJumps: () => DEMO_PLAY.maxJumps, home: () => respawn(),
        dropIn: (position, heading, cause) => die(cause, () => drop.start(position, heading)),
        dying: () => !!dying,
    });
    // (The player starts on the level's spawn marker, facing its way (else the track's start and way; else 0, 0 facing +Z).)
    // (The level's vehicles: F gets in and drives; game/GymVehicles.ts.)
    vehicles = new GymVehicles({
        scene, level: gym.scene, physics: gym.physics, controller, camera: cameraRig, character: () => character,
        place: (position, heading) => drop.start(position, heading),
        report: reportError, sound: (name) => audio.play(name), stow: (stowed) => equipment.setStowed(stowed),
        ground: (x, z, maxY) => groundAt(x, z, maxY),
        stable: (position, reach) => stableGround(position, reach),
        safeSpot: () => (showcase.safe.known ? { position: showcase.safe.position, heading: showcase.safe.heading } : undefined),
    });
    // (Stable ground, where the player is put back (a crash, a fall): level under its whole footprint (`reach` m round
    // it, at least its body), not on a loop or in lava. The safe spot keeps the last such place it stood.)
    const loopAreas = gym.scene.loops.map(({ def, path }) => {
        const xs = path.map((p) => p.pos[0]);
        const zs = path.map((p) => p.pos[2]);
        const pad = def.w / 2 + 3.5;
        return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, z0: Math.min(...zs) - pad, z1: Math.max(...zs) + pad };
    });
    const groundAt = (x: number, z: number, maxY: number): number => {
        let height = controller.surfaces?.ground(x, z, maxY) ?? -Infinity;
        for (const box of gym.physics.colliders()) {
            if (x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z && box.max.y <= maxY) height = Math.max(height, box.max.y);
        }
        return height;
    };
    const stableGround = (p: THREE.Vector3, reach: number): boolean => {
        if (loopAreas.some((a) => p.x >= a.x0 && p.x <= a.x1 && p.z >= a.z0 && p.z <= a.z1)) return false;
        const r = Math.max(controller.settings.bodyRadius, reach) + 0.25;
        if (gym.scene.poolAt(p.x, p.y, p.z, r, DEADLY_POOLS)) return false;
        for (const [dx, dz] of [[0, 0], [r, r], [r, -r], [-r, r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]]) {
            if (Math.abs(groundAt(p.x + dx, p.z + dz, p.y + 0.3) - p.y) > 0.12) return false;
        }
        return true;
    };
    showcase.safe.stable = (p) => stableGround(p, vehicles?.riding ? vehicles.reach : 0);
    const spawnMarker = gym.scene.marker('spawn');
    const trackStart = level.track?.start;
    const spawnPoint = spawnMarker ? new THREE.Vector3(spawnMarker.x, spawnMarker.y, spawnMarker.z)
        : trackStart ? new THREE.Vector3(trackStart.x, trackStart.y, trackStart.z) : new THREE.Vector3();
    const spawnHeading = ((spawnMarker ? spawnMarker.turns : trackStart?.turns) ?? 0) * Math.PI / 2;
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
    // (In sections, each folded until opened.)
    const section = (title: string, add: (fx: ReturnType<typeof effects.folder>) => void) => add(effects.folder(title, { collapsed: true }));
    section('Dust', (fx) => {
        fx.select(dust.options, 'style', DUST_STYLES, { label: 'Style' });
        fx.toggle(dust.options, 'steps', { label: 'Footsteps' });
        fx.toggle(dust.options, 'jumps', { label: 'Jumps' });
        fx.toggle(dust.options, 'airJumps', { label: 'Double jumps' });
        fx.toggle(dust.options, 'landings', { label: 'Landings' });
    });
    section('Showcase', (fx) => {
        fx.toggle(showcase.fx, 'guide', { label: 'Guide arrows' });
        fx.toggle(showcase.fx, 'wingFlutter', { label: 'Wings: flutter' });
        fx.toggle(showcase.fx, 'wingFlap', { label: 'Wings: flap on air jumps' });
        fx.toggle(showcase.fx, 'poolMotion', { label: 'Pools: flowing' });
        fx.toggle(showcase.fx, 'belt', { label: 'Treadmill: belt runs' });
        fx.toggle(showcase.fx, 'pads', { label: 'Pads: beams and spinning' });
    });
    section('Vehicles', (fx) => {
        fx.toggle(VEHICLE_FX, 'lean', { label: 'Bikes: lean and pitch' });
        fx.toggle(VEHICLE_FX, 'suspension', { label: 'Bikes: suspension' });
        fx.toggle(VEHICLE_FX, 'steerBars', { label: 'Bikes: bars turn' });
        fx.toggle(VEHICLE_FX, 'breakApart', { label: 'Bikes: fall apart in a crash' });
        fx.toggle(VEHICLE_FX, 'bodyRoll', { label: 'Cars: body roll and pitch' });
        fx.toggle(VEHICLE_FX, 'drift', { label: 'Cars: handbrake drift' });
        fx.toggle(VEHICLE_FX, 'followGround', { label: 'Tilt with the ground' });
        fx.number(VEHICLE_REVERSE, 'delay', { min: 0, max: 1.5, step: 0.05, label: 'Reverse after stopped (s)' });
        fx.number(VEHICLE_REVERSE, 'accel', { min: 0.1, max: 2, step: 0.05, label: 'Reverse acceleration (x gas)' });
        fx.number(SLOPE_SPEED, 'downhillTop', { min: 0, max: 3, step: 0.1, label: 'Downhill top speed gain' });
        fx.number(SLOPE_SPEED, 'gravity', { min: 0, max: 2, step: 0.05, label: 'Downhill pull (x g)' });
        fx.number(SLOPE_SPEED, 'carryFade', { min: 0.5, max: 12, step: 0.25, label: 'Momentum fade (m/s each s)' });
        fx.number(SLOPE_SPEED, 'uphillTop', { min: 0, max: 1.5, step: 0.05, label: 'Uphill top speed loss' });
        fx.toggle(BOOST_FX, 'scroll', { label: 'Boost pads: arrows scroll' });
    });
    section('Chase camera', (fx) => {
        fx.number(CHASE_TILT, 'amount', { min: 0, max: 1, step: 0.05, label: 'Tilt with slope (share)' });
        fx.number(CHASE_TILT, 'span', { min: 0.5, max: 8, step: 0.25, label: 'Slope measured over (m)' });
        fx.number(CHASE_TILT, 'rate', { min: 0.5, max: 12, step: 0.25, label: 'Tilt easing' });
    });
    section('Rails: on foot', (fx) => {
        fx.number(RAIL_GRIND, 'minSpeed', { min: 2, max: 20, step: 0.5, label: 'Least speed (m/s)' });
        fx.number(RAIL_GRIND, 'maxSpeed', { min: 8, max: 40, step: 1, label: 'Top speed (m/s)' });
        fx.number(RAIL_GRIND, 'slope', { min: 0, max: 2, step: 0.05, label: 'Slope pull (x g)' });
        fx.number(RAIL_GRIND, 'jump', { min: 3, max: 14, step: 0.25, label: 'Jump off (m/s up)' });
        fx.number(RAIL_GRIND, 'capture', { min: 0.2, max: 1.5, step: 0.05, label: 'Catch reach (m)' });
        fx.number(RAIL_GRIND, 'transferRange', { min: 2, max: 14, step: 0.5, label: 'Rails: jump across reach (m)' });
        fx.number(RAIL_GRIND, 'transferTime', { min: 0.2, max: 1.2, step: 0.05, label: 'Rails: jump across time (s)' });
        fx.number(RAIL_GRIND, 'transferArc', { min: 0, max: 3, step: 0.1, label: 'Rails: jump across arc (m)' });
        fx.number(RAIL_POSE, 'crouch', { min: 0, max: 0.4, step: 0.01, label: 'Crouch' });
        fx.number(RAIL_POSE, 'reach', { min: 0, max: 1.5, step: 0.05, label: 'Arms out' });
        fx.number(RAIL_POSE, 'sway', { min: 0, max: 0.2, step: 0.01, label: 'Sway' });
    });
    section('Rails: bike', (fx) => {
        fx.number(VEHICLE_RAIL, 'minSpeed', { min: 2, max: 20, step: 0.5, label: 'Least speed (m/s)' });
        fx.number(VEHICLE_RAIL, 'maxSpeed', { min: 8, max: 40, step: 1, label: 'Top speed (m/s)' });
        fx.number(VEHICLE_RAIL, 'jump', { min: 3, max: 14, step: 0.25, label: 'Jump off (m/s up)' });
        fx.number(VEHICLE_GRIND, 'yaw', { min: -1, max: 1, step: 0.02, label: 'Turned off the rail (rad)' });
        fx.number(VEHICLE_GRIND, 'lean', { min: -0.6, max: 0.6, step: 0.02, label: 'Lean (rad)' });
        fx.number(VEHICLE_GRIND, 'snap', { min: 2, max: 40, step: 1, label: 'Onto the rail easing (higher: quicker)' });
        fx.number(VEHICLE_GRIND, 'drop', { min: 0, max: 1, step: 0.05, label: 'Sits down on it' });
    });
    section('Ragdoll', (fx) => {
        fx.toggle(RAGDOLL, 'selfCollide', { label: 'Parts collide with each other (next one)' });
        fx.number(RAGDOLL, 'stiffness', { min: 0, max: 1500, step: 10, label: 'Joints hold their pose (0 limp)' });
        fx.number(RAGDOLL, 'jointDamping', { min: 0, max: 80, step: 1, label: 'Joint damping' });
        fx.number(RAGDOLL, 'spin', { min: 0, max: 20, step: 0.5, label: 'Random spin on a knock (rad/s)' });
        fx.number(RAGDOLL, 'thickness', { min: 0.5, max: 2, step: 0.05, label: 'Body thickness (next one)' });
    });
    section('Shark water', (fx) => {
        fx.number(SHARKS, 'speed', { min: 0.3, max: 5, step: 0.1, label: 'Fins: speed (m/s)' });
        fx.number(SHARKS, 'turn', { min: 0.3, max: 5, step: 0.1, label: 'Fins: turning (rad/s)' });
        fx.number(SHARKS, 'margin', { min: 0.2, max: 2, step: 0.05, label: 'Fins: keep off edges and blocks (m)' });
        fx.number(SHARKS, 'apart', { min: 0.5, max: 5, step: 0.1, label: 'Fins: keep apart (m)' });
        fx.number(SHARKS, 'perArea', { min: 10, max: 200, step: 5, label: 'Fins: one per (m²)' });
        fx.number(SHARKS, 'grace', { min: 0, max: 3, step: 0.05, label: 'Hunt: grace before it charges (s)' });
        fx.number(SHARKS, 'chase', { min: 1, max: 10, step: 0.1, label: 'Hunt: charge speed (m/s)' });
        fx.number(SHARKS, 'reach', { min: 0.3, max: 2, step: 0.05, label: 'Hunt: bites within (m)' });
        fx.number(SHARKS, 'maxHunt', { min: 1, max: 15, step: 0.5, label: 'Hunt: gets you anyway after (s)' });
        fx.number(SHARKS, 'leap', { min: 6, max: 20, step: 0.5, label: 'Breach: leap (m/s up)' });
        fx.number(SHARKS, 'size', { min: 0.6, max: 2, step: 0.05, label: 'Shark size (x)' });
    });
    section('Death and respawn', (fx) => {
        fx.number(DEATH, 'wait', { min: 0.2, max: 4, step: 0.1, label: 'Death: back after (s; lava, falls)' });
        fx.number(RESPAWN_DROP, 'height', { min: 0, max: 10, step: 0.25, label: 'Respawn: dropped in from (m)' });
        fx.number(RESPAWN_DROP, 'settle', { min: 0, max: 1.5, step: 0.05, label: 'Respawn: controls back after landing (s)' });
    });
    section('World', (fx) => {
        fx.toggle(DEMO_BEND, 'enabled', { label: 'World bend' });
        fx.number(DEMO_BEND, 'strength', { min: 0, max: 0.008, step: 0.0001, label: 'World bend: strength' });
        fx.toggle(GRASS_FX, 'sway', { label: 'Grass: sways in the wind' });
        fx.toggle(GRASS_FX, 'chips', { label: 'Grass: chips when cut' });
        fx.toggle(GRASS_FX, 'grow', { label: 'Grass: grows back rising' });
        fx.toggle(PICKUP_FX, 'halo', { label: 'Special pickups: halo' });
        fx.toggle(PICKUP_FX, 'sparkles', { label: 'Special pickups: sparkles' });
    });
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
    // (The level's ramps: walked and driven on as mesh ground (the course, if any, takes them in with its own).)
    // (The loops too: their track is ground where it's level enough, walls and a ceiling where it isn't.)
    // (The terrains too: hills and mountains, ground where gentle, walls where steep.)
    const surfaceMeshes = [...gym.scene.ramps, ...gym.scene.terrains, ...gym.scene.loops.map((loop) => loop.mesh)];
    // (The ragdolls fall on the level's solids: its boxes and these surfaces (game/Ragdoll.ts).)
    RagdollWorld.setLevel(() => gym.physics.statics, surfaceMeshes);
    const levelSurfaces = surfaceMeshes.length ? new MeshCollision() : undefined;
    // (The level's grass (Mow's): a mower's blade cuts it; it grows back once it's all cut.)
    // (Cut: Mow's rustle of grass, not a chime.)
    const grass = level.grass?.length ? new GymGrass(level.grass, () => audio.play(pick(CHARACTER_SOUNDS.cut), 0.92 + Math.random() * 0.16)) : undefined;
    if (grass) scene.add(grass.group);
    for (const mesh of surfaceMeshes) levelSurfaces!.add(mesh);
    if (levelSurfaces) controller.surfaces = levelSurfaces;
    // (The level's rails, on foot: jumped onto from the air, slid along (game/RailGrind); the vehicles that grind have their own.)
    const footRails = new RailGrind(gym.scene.rails, RAIL_GRIND);
    const railSide = new THREE.Vector3();
    const railFrom = new THREE.Vector3();
    const railAhead = new THREE.Vector3();
    let railTime = 0;
    /** On a rail (or jumping across to one): the rail moves the player instead of the controller's own step. */
    const stepFootRail = (delta: number, stick: Readonly<THREE.Vector2>, cameraHeading: number): boolean => {
        footRails.tick(delta);
        if (!footRails.active) return false;
        // (The stick's push, flat in the world (as the controller reads it): a jump with it jumps across to a rail that way.)
        railSide.set(-Math.cos(cameraHeading) * stick.x - Math.sin(cameraHeading) * stick.y, 0, Math.sin(cameraHeading) * stick.x - Math.cos(cameraHeading) * stick.y);
        const result = footRails.step(delta, controller.takeJump(), railSide);
        controller.carry(result.position, result.heading, delta);
        if (result.landed) audio.play('rail');
        if (result.left) {
            controller.launch(result.left.velocity);
            if (result.left.jumped) audio.play('jump');
        }
        return true;
    };
    /** After a step in the air: onto a rail it passed over or fell onto. */
    const catchFootRail = () => {
        if (controller.mode !== 'air' || gym.heavy) return;
        if (!footRails.capture(controller.position, railFrom, controller.velocity, controller.verticalVelocity, controller.heading)) return;
        const result = footRails.step(1e-4, false);
        controller.carry(result.position, result.heading, 1e-4);
        audio.play('rail');
    };
    // Sounds that follow the player each frame: their footsteps and jumps, the engine of what they're driving, a rail's
    // grind, the hiss and lap of a pool nearby.
    const moveSounds = new MoveSounds(controller, (name, rate, volume) => audio.play(name, rate, volume), {
        steps: () => showcase.inWater ? CHARACTER_SOUNDS.stepWater
            : controller.position.y > 0.05 && controller.supportCollider ? CHARACTER_SOUNDS.stepStone : CHARACTER_SOUNDS.step,
        jump: 'jump', airJump: () => (showcase.wings.design ? 'wings' : undefined), land: 'land', landHard: 'land-hard',
    });
    const engine = new EngineSound();
    const railGrind = new EngineSound();
    const ENGINE_VOICES: Record<string, EngineVoice> = { car: 'car', bike: 'bike', mower: 'tractor' };
    /** A pool's sound heard from up to this far from its edge (m). */
    const POOL_HEARD = 9;
    const POOL_LOOPS = { water: 'loop-water', shark: 'loop-water', lava: 'loop-lava', poison: 'loop-poison' } as const;
    const updateLoops = (paused: boolean) => {
        const p = controller.position;
        // (The engine: its voice by the vehicle's kind, revving with its speed.)
        const running = !paused ? vehicles?.engine : undefined;
        if (running) { engine.start(ENGINE_VOICES[running.kind] ?? 'car'); engine.update(running.load, 1 / 60); }
        else engine.stop();
        // (A rail ground along, on foot or on the bike.)
        const grinding = !paused && (footRails.active || !!vehicles?.grinding);
        if (grinding) { railGrind.start('grind'); railGrind.update(Math.min(1, Math.hypot(controller.velocity.x, controller.velocity.z) / 12), 1 / 60); }
        else railGrind.stop();
        // (Each kind of pool: the nearest one's, louder closer.)
        const levels: Record<string, number> = { 'loop-water': 0, 'loop-lava': 0, 'loop-poison': 0 };
        if (!paused) for (const { def } of gym.scene.pools) {
            const dx = Math.max(0, Math.abs(p.x - def.x) - def.w / 2), dz = Math.max(0, Math.abs(p.z - def.z) - def.d / 2);
            const near = Math.max(0, 1 - Math.hypot(dx, dz, Math.max(0, p.y - 1)) / POOL_HEARD);
            const loop = POOL_LOOPS[def.kind];
            levels[loop] = Math.max(levels[loop], near * near);
        }
        for (const [loop, level] of Object.entries(levels)) audio.setLoop(loop, level, loop === 'loop-poison' ? 0.7 : 1);
    };
    // (Pizza's camera cutout: a tall block or platform between the camera and the player dithers out of the way, and
    // the camera doesn't pull in for it. The ones too short to ever fade still pull it in (game/DemoConfig.ts).)
    const occlusion = new CameraOcclusion(DEMO_OCCLUSION);
    const occluding = gym.scene.occluders.filter(({ collider }) => collider.max.y - collider.min.y >= occlusion.config.minOccluderHeight);
    for (const { objects, collider } of occluding) occlusion.add(objects, new THREE.Box3(collider.min, collider.max));
    const seeThrough = new Set(occluding.map(({ collider }) => collider));
    const occlusionTarget = new THREE.Vector3();
    const updateOcclusion = (delta: number) => {
        occlusion.enabled = DEMO_OCCLUSION.enabled;
        cameraRig.seeThrough = occlusion.enabled ? seeThrough : undefined;
        occlusion.update(camera.position, occlusionTarget.copy(controller.position).setY(controller.position.y + DEMO_OCCLUSION.targetHeight), delta);
    };
    updateOcclusion(0);
    /** The world bend round the player (DEMO_BEND): each frame, before rendering (what's new in the scene bent too). */
    const updateBend = (origin: THREE.Vector3) => {
        BendService.setStrength(DEMO_BEND.strength);
        BendService.setEnabled(DEMO_BEND.enabled);
        if (!DEMO_BEND.enabled) return;
        BendService.applyBendToObject(scene);
        BendService.updateOrigin(origin);
    };
    updateBend(controller.position);
    if (level.course) course = new BoulderCourse({
        course: level.course,
        scene, physics: gym.physics, controller, character: () => character,
        trophies: () => economy.snapshot().inventory.trophies ?? 0,
        trophy: async () => {
            const next = (economy.snapshot().inventory.trophies ?? 0) + 1;
            await economy.grant(`boulder-summit:${next}`, { items: { trophies: 1 } },
                { title: 'SUMMIT TROPHY!', icon: 'Economy_Trophy', confetti: true });
        },
        status: setStatus, report: reportError,
        place: (position, heading) => drop.start(position, heading),
        interrupted: () => { vehicles?.interrupt(); gym.interrupt(); showcase.interrupt(); cameraRig.releaseMouse(); input.enabled = false; },
        respawned: () => {
            cameraRig.yaw = 0;
            cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
            applyModals();
        },
    });
    // (The trap lane and the party pieces: every core trap on the boulder course's knockout; the trampolines stepped here.)
    let trampolines: Trampoline[] = [];
    if (course && level.traps?.length) {
        const lane = new THREE.Group();
        lane.name = 'GymTraps';
        course.view.add(lane);
        const built = buildGymTraps(level.traps, lane, gym.physics, reportError);
        course.addTraps(built.traps);
        trampolines = built.trampolines;
    }
    const bounce = new THREE.Vector3();
    cameraRig.surfaces = course?.surfaces ?? levelSurfaces;
    if (!course) {
        hud.progression.set('main', { value: 0, max: 100, label: '', visible: false }, false);
        hud.progression.set('secondary', { value: 0, max: 1, label: '', visible: false }, false);
    }
    /** Back to the start: the level's spawn (no spawn marker: the boulder course's foot). The course's own knockouts
     * and falls still go back to its foot or before its traps. */
    /** Back to the spawn: dropped in (RespawnDrop), or just put there (`drop` false: the game's start). */
    const respawn = (dropIn = true) => {
        dying = undefined;
        skull.hide();
        if (course && !spawnMarker) { course.respawn(); return; }
        course?.cancelRagdoll();
        vehicles?.interrupt();
        gym.interrupt();
        showcase.interrupt();
        cameraRig.releaseMouse();
        if (dropIn) drop.start(spawnPoint, spawnHeading);
        else { drop.stop(); controller.teleport(spawnPoint, spawnHeading); }
        footRails.reset();
        cameraRig.yaw = spawnHeading;
        corner.reset(gym.scene.pieceAt(spawnPoint.x, spawnPoint.y, spawnPoint.z)?.piece.id, spawnHeading, DEMO_PLAY);
        cameraRig.update(controller.position, controller.heading, 0, gym.physics.statics, true);
        course?.teleported();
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
    // (Tools are fitted and baked in the Tool Studio (tools.html, the level editor's Tools tab): the gym only uses them.)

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
    mark('scene');
    await selectPack();
    mark('character');
    if (!character || !displayedPack) throw new Error('Cannot finish loading without a character');
    respawn(false);
    updateOcclusion(0);
    updateBend(controller.position);
    renderer.render(scene, camera);
    await platform.firstFrameReady();
    await platform.loadFinished();
    mark('ready');
    const musicTimer = window.setTimeout(musicGo, MUSIC_AFTER);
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
        // (Carrying the giant egg: both arms full: slower, and no grabbing ledges.)
        if (gym.heavy) controller.speedModifiers.set('carry', 0.6);
        else controller.speedModifiers.delete('carry');
        controller.abilities.ledges = !gym.heavy && !vehicles?.riding;
        // (Driving on touch: the HUD's steer and pedal buttons instead of the stick.)
        const driving = !!vehicles?.riding;
        hud.setDriving(driving, !!vehicles?.canHop || !!vehicles?.canDrift);
        if (driving && usesTouchControls()) direction.set(hud.driveInput.steer, -hud.driveInput.throttle);
        const movementHeading = cameraRig.heading;
        const paused = platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen || !!wardrobePopup?.blocksGameplay || !!economyShop?.isOpen || !!rewardWheel?.isOpen || !!chestOpening?.isOpen;
        const advancing = !!character && !!activePack && (input.enabled || !!course?.knockedOut) && !equipment.frozen && !paused;
        while (accumulator >= fixedDelta) {
            if (advancing && character) {
                const stepInput = character.movementLocked || drop.locked ? idleDirection : direction;
                // (On a treadmill or flying: the showcase moves the player instead.)
                if (!dying && !course?.knockedOut && !vehicles?.stepInstead(fixedDelta, drop.locked ? idleDirection : direction) && !stepFootRail(fixedDelta, stepInput, movementHeading)
                    && !showcase.stepInstead(fixedDelta, stepInput, movementHeading)) {
                    railFrom.copy(controller.position);
                    controller.step(fixedDelta, stepInput, movementHeading, gym.physics.colliders());
                    catchFootRail();
                    // (The rails' pipes: walked into, not through (jumped onto, caught above).)
                    if (!footRails.active) footRails.pushOut(controller.position, controller.settings.bodyRadius, controller.height);
                }
                afterStep(controller, DEMO_PLAY);
                gym.fixedUpdate(fixedDelta);
                if (!course?.knockedOut) showcase.fixedUpdate(fixedDelta);
                course?.step(fixedDelta);
                for (const trampoline of trampolines) {
                    const up = course?.knockedOut ? undefined
                        : trampoline.step(fixedDelta, controller.position, controller.grounded, controller.holdingJump);
                    if (up) { controller.launch(bounce.set(0, up, 0)); audio.play('bounce', 0.9 + Math.random() * 0.1); }
                }
                // (A mower's blade over the grass: it cuts from the mower's middle out to the blade.)
                const blade = vehicles?.blade;
                if (grass && blade && grass.cut(blade.from.x, blade.from.z, blade.to.x, blade.to.z, blade.radius, blade.from.y)) vehicles!.cut();
                // (Fell off the world (no course to catch it): back to the start.)
                // (On foot: back on the last stable ground if there's one.)
                if (!course && !dying && controller.position.y < -8) {
                    die('fall', () => {
                        if (vehicles?.riding || !showcase.safe.known) respawn();
                        else drop.start(showcase.safe.position, showcase.safe.heading);
                    });
                }
                if (dying && (dying.remaining -= fixedDelta) <= 0) {
                    const { then } = dying;
                    dying = undefined;
                    skull.hide();
                    then();
                }
                drop.fixedUpdate(fixedDelta);
            }
            accumulator -= fixedDelta;
        }
        RagdollWorld.alpha = accumulator / fixedDelta;
        // (On foot: footsteps (by what's underfoot), the jump, a double jump (wings: their beat), landings. Driving, on a
        // rail, flying, dying, knocked out: their own sounds.)
        moveSounds.update(simulationDelta, advancing && !dying && !vehicles?.riding && !footRails.active && !course?.knockedOut && !showcase.isFlying);
        updateLoops(paused);
        let renderHeading = controller.heading;
        const treadmill = showcase.treading;
        // (Dead: frozen, not stepped: drawn where it stopped, not between its last two steps over and over.)
        if (advancing && !course?.knockedOut && !dying) renderHeading = controller.sampleRenderPose(accumulator / fixedDelta, renderPosition);
        else renderPosition.copy(controller.position);
        // (On a treadmill: drawn on its belt, facing along it, running in place.)
        if (treadmill) { renderPosition.copy(treadmill.spot); renderHeading = 0; }
        // (Driving: the vehicle's heading, the rider in its seat (placed by vehicles.update, before the animation).)
        if (driving) renderHeading = vehicles!.heading;
        // (On a rail on foot: side-on to it, crouched, the arms out (game/RailPose).)
        const footGrinding = footRails.grinding && !driving && !!character;
        if (footGrinding) railTime += simulationDelta;
        const stance = footGrinding ? railStance(character!.metrics, renderPosition, footRails.ahead(railAhead), renderHeading, railTime) : undefined;
        if (character) {
            character.root.position.copy(renderPosition);
            character.root.rotation.y = renderHeading;
            if (stance) { character.root.rotation.y = stance.yaw; character.root.position.y -= stance.drop; }
            // (Dead in lava: gone (in the smoke).)
            // (Taken by a shark: there till its jaws shut.)
            character.root.visible = !dying || dying.kind === 'fall' || (dying.kind === 'shark' && !showcase.swallowed);
            if (!equipment.frozen && !paused && !course?.knockedOut) {
                gym.update(simulationDelta);
                // (After the gym's update, which sets the hands' hold each frame: the seat's wins.)
                vehicles?.update(renderPosition, accumulator / fixedDelta, simulationDelta);
                // (After the gym's, which sets the hands each frame: the rail stance wins while on one.)
                if (stance) character.setHold(stance.pose);
                if (treadmill) character.update(simulationDelta, 1, true, 0);
                // (Crashed: the ragdoll has the body (GymVehicles renders it).)
                else if (vehicles?.knockedOut) { /* the ragdoll */ }
                else if (driving) character.update(simulationDelta, 0, true, 0);
                // (Dead (frozen where it happened): standing still, not stuck mid-stride.)
                else if (dying) character.update(simulationDelta, 0, true, 0);
                else character.update(simulationDelta, footGrinding ? 0 : controller.movement, controller.grounded, controller.verticalVelocity);
            }
            // (Knocked out: the camera on the ragdoll as it tumbles, eased (its bounces and settling don't shake the view).)
            if (course?.knockedOut) {
                course.render();
                if (!course.ragdollFocus(ragdollFocus)) ragdollFocus.copy(character.root.position);
            } else if (vehicles?.knockedOut) vehicles.ragdollFocus(ragdollFocus);
            if (course?.knockedOut || vehicles?.knockedOut) {
                if (!followingRagdoll) cameraFocus.copy(renderPosition);
                followingRagdoll = true;
                cameraFocus.lerp(ragdollFocus, 1 - Math.exp(-RAGDOLL.cameraEase * delta));
                renderPosition.copy(cameraFocus);
            } else followingRagdoll = false;
            canvas.dataset.animation = character.state;
        }
        gym.sync(equipment.frozen || paused ? 0 : simulationDelta);
        showcase.update(paused ? 0 : simulationDelta, renderPosition);
        drop.update(paused ? 0 : simulationDelta);
        // (A ragdoll's death: the skull a moment after the hit, gone as they're put back.)
        const knockedOut = !!course?.knockedOut || !!vehicles?.knockedOut;
        // (Knocked down (a boulder, a trap): the body hitting the ground.)
        if (knockedOut && !wasKnockedOut) { skull.show(DEATH.ragdollSkull); if (course?.knockedOut) { audio.play('body'); audio.play('land-hard', 0.9, 0.7); } }
        else if (!knockedOut && wasKnockedOut && !dying) skull.hide();
        wasKnockedOut = knockedOut;
        smoke.update(paused ? 0 : simulationDelta);
        // (In lava the body's gone: the skull over where its head was.)
        skull.update(paused ? 0 : simulationDelta, dying && dying.kind !== 'fall'
            ? skullAt.copy(controller.position).setY(controller.position.y + controller.height * 0.9) : headOf(skullAt));
        if (grass) {
            // (Parted round the player, and round a mower's blade.)
            const blade = vehicles?.blade;
            grass.setPushers(renderPosition, 0.6, blade?.to, (blade?.radius ?? 0) + 0.35);
            grass.update(paused ? 0 : simulationDelta);
        }
        sun.target.position.copy(renderPosition);
        sun.position.copy(renderPosition).add(sunOffset);
        equipment.update(paused || course?.knockedOut ? 0 : simulationDelta);
        if (character) aura?.follow(delta, character, advancing && controller.movement > 0.05);
        // (Knocked out (the ragdoll): none from the feet.)
        if (!paused && !course?.knockedOut) dust.update(delta, controller);
        // (Into a new room or corridor of the level's track: the camera eases round to look down it.)
        const piece = gym.scene.pieceAt(renderPosition.x, renderPosition.y, renderPosition.z);
        if (piece) corner.enter(piece.piece.id, piece.frame.turns * Math.PI / 2, DEMO_PLAY);
        if (!equipment.dragging && !paused) {
            corner.update(cameraRig, delta, DEMO_PLAY);
            // (Round a loop: its own track isn't a wall to the camera (it'd pull it in close over the top).)
            cameraRig.surfaces = vehicles?.onLoop ? undefined : course?.surfaces ?? levelSurfaces;
            // (On a rail: as on the ground, for the camera's height (it follows the rail's rise, not a jump's).)
            cameraRig.update(renderPosition, renderHeading, delta, gym.physics.statics, false, controller.mode !== 'air' || footRails.grinding || !!vehicles?.grinding);
            // (Round a loop: the camera follows its track, turning over with it.)
            vehicles?.loopCamera(camera, delta);
        }
        corner.settle(cameraRig);
        // (Driving on touch: no line, the car buttons say it.)
        const activePrompt = course?.prompt || (driving ? (usesTouchControls() ? '' : vehicles!.prompt)
            : vehicles?.prompt || showcase.prompt || gym.promptText);
        if (prompt.textContent !== activePrompt) prompt.textContent = activePrompt;
        prompt.hidden = !activePrompt;
        const label = vehicles?.buttonLabel ?? (gym.gripping ? 'LET GO' : 'GRAB');
        if (label !== grabLabel) {
            grabLabel = label;
            grabButton.textContent = label;
            grabButton.classList.toggle('release', gym.gripping);
        }
        canvas.dataset.mode = controller.mode;
        canvas.dataset.grounded = String(controller.grounded);
        canvas.dataset.position = controller.position.toArray().map((value) => value.toFixed(3)).join(',');
        canvas.dataset.mouseCaptured = String(cameraRig.mouseCaptured);
        updateOcclusion(delta);
        updateBend(renderPosition);
        renderer.render(scene, camera);
        if (course) {
            hud.progression.set('main', { value: Math.round(course.progress * 100), max: 100, label: 'SUMMIT' });
            hud.progression.set('secondary', { value: course.spawner.options.interval - course.spawner.nextSpawn,
                max: course.spawner.options.interval, label: 'NEXT BOULDER' });
        }
        hud.update(activePrompt, gym.gripping, gym.gripping || driving ? undefined : equipment.actionLabel, gym.canThrow && !driving, status.value, {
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
        showcase.dispose();
        drop.dispose();
        skull.dispose();
        smoke.dispose();
        vehicles?.dispose();
        grass?.dispose();
        economyShop?.dispose();
        wardrobePopup?.dispose();
        debugGui.dispose();
        aura?.dispose();
        dust.dispose();
        cameraRig.dispose();
        orbit.dispose();
        occlusion.dispose();
        gym.dispose();
        equipment.dispose();
        character?.dispose();
        disposeObject(scene);
        window.clearTimeout(musicTimer);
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
}).catch((error: unknown) => { document.documentElement.classList.remove('booting'); loader.hide(); reportError(error); });

/**
 * The ground's grid (as THREE.GridHelper: a line a metre, the middle ones darker), each line cut into 1 m pieces so it
 * follows the world bend (a GridHelper's lines are straight end to end: they'd cut through the curved ground).
 */
function bendableGrid(size: number, center: THREE.ColorRepresentation, line: THREE.ColorRepresentation): THREE.LineSegments {
    const half = size / 2;
    const divisions = Math.round(size);
    const step = size / divisions;
    const positions: number[] = [];
    const colors: number[] = [];
    const [middle, other] = [new THREE.Color(center), new THREE.Color(line)];
    for (let i = 0; i <= divisions; i++) {
        const k = -half + i * step;
        const color = i === divisions / 2 ? middle : other;
        for (let j = 0; j < divisions; j++) {
            const [a, b] = [-half + j * step, -half + (j + 1) * step];
            positions.push(a, 0, k, b, 0, k, k, 0, a, k, 0, b);
            for (let v = 0; v < 4; v++) colors.push(color.r, color.g, color.b);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false }));
}
