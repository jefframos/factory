// Bike Up: a climbing game on a motorbike (a Going Up-style climb), on the character package (games/character,
// imported as eggs and lava do: nothing copied). You're on the bike from the first frame to the last: ride from the
// hub up the mountain, then up the tower of floating decks (ramps, speed bumps, kickers, trampolines, rails, loops),
// checkpoint to checkpoint, to space (the finish).
//
// A fall loses the height you fell, as in Going Up, but never past the last checkpoint reached: land more than
// CLIMB.floor under it and you're put back on it. Hard landings and wall hits crash (the bike falls apart, the rider
// ragdolls) and you're back on the bike where it stopped (or on the last stable ground, or the checkpoint).
//
// The level is levels/climb.json (made by tools/build-climb.mjs, edited in the level editor: `npm run editor` with
// GAME=bike); ?level=<name> plays another. The save (bike.progress): the checkpoint held, the best height, climbs done.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FreeController } from '../character/game/FreeController';
import { CameraRig } from '../character/game/CameraRig';
import { PhysicsWorld } from '../character/game/Physics';
import { PlayerInput } from '../character/game/PlayerInput';
import { PlayHud } from '../character/game/PlayHud';
import { usesTouchControls } from '../character/game/Controls';
import { MeshCollision } from '../character/game/MeshCollision';
import { RespawnDrop } from '../character/game/RespawnDrop';
import { DEATH, DeathSkull } from '../character/game/DeathSkull';
import { GymVehicles } from '../character/game/GymVehicles';
import { buildGymTraps } from '../character/game/GymTraps';
import { RagdollWorld } from '../character/game/Ragdoll';
import { createCharacterAudio } from '../character/game/CharacterAudio';
import { EngineSound } from '../character/game/audio/EngineSound';
import { loadControlsAtlas } from '../character/customization/assets';
import { randomLook } from '../character/customization/randomLook';
import { disposeObject } from '../character/packs/runtime';
import blockPack from '../character/packs/block';
import type { CharacterInstance } from '../character/packs/types';
import { LevelScene } from '../character/level/LevelBuilder';
import type { SceneLevel } from '../character/level/LevelTypes';
import { CameraOcclusion, STRUCTURE_OCCLUSION } from 'core/three/effects/CameraOcclusion';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import { GameplaySession } from 'core/platforms/GameplaySession';
import { SaveStorage } from 'core/platforms/SaveStorage';
import SoundManager from 'core/audio/SoundManager';
import HtmlLoader from 'core/loader/HtmlLoader';
import loaderConfig from './loader.config';
import platformConfig from './platforms.config.json';
import { CAMERA, CLIMB, JUMP, RIDE } from './game/BikeConfig';
import { JumpFx } from './game/JumpFx';
import { Scenery } from './game/Scenery';
import { Gates } from './game/Gates';
import { Sky } from './game/Sky';
import './style.css';

const NAMESPACE = 'bike';
const PROGRESS_KEY = `${NAMESPACE}.progress`;
/** The save: the checkpoint held (its index in the gates; -1 none: the hub), the best height (m), climbs to the top. */
interface Progress { checkpoint: number; best: number; climbs: number }
/** The music waits this long after loading (ms), so its download never competes with the first seconds of play. */
const MUSIC_AFTER = 3000;

const LEVELS = import.meta.glob<SceneLevel>('./levels/*.json', { eager: true, import: 'default' });

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing element: ${id}`);
    return found;
}

/** Logged; on screen too with ?debug, or when the game couldn't start (a phone has no console). */
function reportError(error: unknown, fatal = false): void {
    console.error('Bike Up:', error);
    if (!fatal && !new URLSearchParams(location.search).has('debug')) return;
    let box = document.getElementById('error');
    if (!box) {
        box = document.createElement('div');
        box.id = 'error';
        document.body.append(box);
    }
    box.textContent = error instanceof Error ? error.message : String(error);
}

const loader = new HtmlLoader(loaderConfig);
const LOAD_STEPS: Record<string, number> = { start: 0.05, platform: 0.2, assets: 0.4, scene: 0.65, bike: 0.9 };
const mark = (name: string) => {
    if (name === 'ready') loader.hide();
    else if (LOAD_STEPS[name] !== undefined) loader.updateLoader(LOAD_STEPS[name]);
};

async function start(): Promise<() => void> {
    mark('start');
    const params = new URLSearchParams(location.search);
    const dev = Boolean(params.get('dev') || params.get('debug') || params.has('debug'));
    // ---- the platform ----
    const platformName = import.meta.env.VITE_PLATFORM || 'local';
    const configuration = (platformConfig as Record<string, { gameId?: string; enableAds?: boolean }>)[platformName];
    PlatformHandler.GAME_ID = configuration?.gameId ?? '';
    PlatformHandler.ENABLE_VIDEO_ADS = configuration?.enableAds ?? true;
    SoundManager.STORAGE_ID = `${NAMESPACE}.`;
    const handler = PlatformHandler.instance;
    await handler.initialize(await getPlatformInstance(platformName));
    const platform = handler.platform;
    await platform.startLoad();
    // (Rapier for the crash ragdoll: loading alongside the rest.)
    void RagdollWorld.init();
    mark('platform');
    const [controls] = await Promise.all([
        loadControlsAtlas(),
        SaveStorage.load([`${NAMESPACE}.audio.music`, `${NAMESPACE}.audio.sfx`, PROGRESS_KEY]),
    ]);
    mark('assets');
    let musicGo = () => {};
    const musicAfter = new Promise<void>((resolve) => { musicGo = resolve; });
    const audio = createCharacterAudio(reportError, `${NAMESPACE}.audio`, musicAfter);

    // ---- the save ----
    const progress: Progress = { checkpoint: -1, best: 0, climbs: 0 };
    try { Object.assign(progress, JSON.parse(SaveStorage.getItem(PROGRESS_KEY) ?? '{}')); } catch { /* a new climb */ }
    const save = () => SaveStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));

    // ---- the world ----
    const levelName = params.get('level') ?? 'climb';
    const source = LEVELS[`./levels/${levelName}.json`];
    if (!source) throw new Error(`Unknown level: ${levelName} (games/bike/levels/${levelName}.json)`);
    const level = structuredClone(source);
    const canvas = element('world', HTMLCanvasElement);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#eef7ff', '#6f8a5a', 2.4));
    const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
    sun.castShadow = true;
    const shadowSize = usesTouchControls() ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, far: 90 });
    sun.shadow.normalBias = 0.03;
    const sunOffset = new THREE.Vector3(14, 30, 10);
    scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, CAMERA.far);

    const physics = new PhysicsWorld();
    // (Its roads: the city kit's, laid with the scenery.)
    const built = new LevelScene(level, physics, { roads: false });
    scene.add(built.group);
    void built.roads.catch(reportError);
    const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(level.ground.size, level.ground.size),
        new THREE.MeshStandardMaterial({ color: level.ground.color, roughness: 1 }));
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(level.ground.x ?? 0, 0, level.ground.z ?? 0);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    // (The city: the tower the first area winds round, the buildings about; solid. Loaded before play.)
    const scenery = new Scenery(physics);
    await scenery.build(level.props ?? [], level.roads, reportError);
    scene.add(scenery.group);
    // (The ramps, bumps, terrain and loops: driven on as mesh ground.)
    const surfaceMeshes = [...built.ramps, ...built.terrains, ...built.loops.map((loop) => loop.mesh)];
    const surfaces = new MeshCollision();
    for (const mesh of surfaceMeshes) surfaces.add(mesh);
    RagdollWorld.setLevel(() => physics.statics, surfaceMeshes);
    // (Only trampolines: the other traps knock you down on the character package's boulder course, not here.)
    const trapGroup = new THREE.Group();
    scene.add(trapGroup);
    const { trampolines } = buildGymTraps((level.traps ?? []).filter((trap) => trap.kind === 'trampoline'), trapGroup, physics, reportError);

    // The gates: the checkpoints (in order up) and the finish.
    const gates = new Gates(level.markers);
    scene.add(gates.group);
    const spawnMarker = built.marker('spawn');
    const spawn = { position: new THREE.Vector3(spawnMarker?.x ?? 0, spawnMarker?.y ?? 0, spawnMarker?.z ?? 0), heading: (spawnMarker?.turns ?? 0) * Math.PI / 2 };
    /** The climb's top: the finish's height (else the highest checkpoint's, else 100 m). */
    const top = Math.max(10, gates.finish?.position.y ?? gates.list[gates.list.length - 1]?.position.y ?? 100);
    const sky = new Sky(scene, top);
    if (progress.checkpoint >= gates.checkpoints) progress.checkpoint = -1;
    gates.show(progress.checkpoint);

    // ---- the rider and the bike ----
    // (A double jump on the bike: JUMP; GymVehicles keeps the rider's maxJumps while riding.)
    const controller = new FreeController({ maxJumps: JUMP.maxJumps, airJumpScale: JUMP.air }, { ledges: false, ladders: false, roll: false });
    controller.surfaces = surfaces;
    let character: CharacterInstance | undefined;
    let platformPaused = false;
    let pagePaused = false;
    let disposed = false;
    let gameplay: GameplaySession | undefined;
    const idle = new THREE.Vector2();

    const hud = new PlayHud({
        move: (x, y) => input.setAnalog(x, y),
        jump: () => hop(true), jumpRelease: () => hop(false),
        grab: () => undefined, attack: () => undefined, throw: () => undefined, roll: () => undefined, toggleRun: () => undefined,
        customize: () => undefined, cycleCamera: () => undefined,
        toggleMouseCapture: () => undefined, releaseMouse: () => cameraRig.releaseMouse(),
        settingsToggled: (_open, commercial) => syncModals(commercial),
        report: reportError,
    }, controls, undefined, audio, { grab: false, run: false, settings: dev ? 'all' : 'sound' });
    hud.allowCustomize(false);
    const hudCanvas = hud.app.view as HTMLCanvasElement;
    const orbit = new OrbitControls(camera, hudCanvas);
    orbit.enabled = false;
    const cameraRig = new CameraRig(camera, hudCanvas, orbit, (event) => paused() || hud.controlsOpen
        || !!event && hud.containsPoint(event.clientX, event.clientY));
    cameraRig.surfaces = surfaces;
    cameraRig.limits.groundReach = CAMERA.groundReach;
    const input = new PlayerInput(element('stick', HTMLDivElement), element('knob', HTMLDivElement),
        element('jump', HTMLButtonElement), element('grab', HTMLButtonElement), {
            jump: () => hop(true), jumpRelease: () => hop(false), interact: () => undefined, throw: () => undefined,
            cycleCamera: () => undefined, customize: () => undefined, toggleMouseCapture: () => undefined, showControls: () => hud.toggleControls(),
        });

    // (Put back: dropped in over the spot in a beam of light, the controls back just after it lands.)
    const drop = new RespawnDrop(scene, controller, () => audio.play('land', 1, 0.7));
    const skull = new DeathSkull(scene);
    /** Fell too far (under the checkpoint): a moment frozen with the skull up, then put back. */
    let dying: { remaining: number; then: () => void } | undefined;

    /** The last stable ground ridden on (a crash off a deck's edge puts the bike back there). */
    const safe = { known: false, position: new THREE.Vector3(), heading: 0, clock: 0 };
    const groundAt = (x: number, z: number, maxY: number): number => {
        let height = surfaces.ground(x, z, maxY) ?? -Infinity;
        for (const box of physics.colliders()) {
            if (x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z && box.max.y <= maxY) height = Math.max(height, box.max.y);
        }
        return height;
    };
    const loopAreas = built.loops.map(({ def, path }) => {
        const xs = path.map((p) => p.pos[0]), zs = path.map((p) => p.pos[2]);
        const pad = def.w / 2 + 3.5;
        return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, z0: Math.min(...zs) - pad, z1: Math.max(...zs) + pad };
    });
    const stableGround = (p: THREE.Vector3, reach: number): boolean => {
        if (loopAreas.some((a) => p.x >= a.x0 && p.x <= a.x1 && p.z >= a.z0 && p.z <= a.z1)) return false;
        const r = Math.max(controller.settings.bodyRadius, reach) + 0.25;
        for (const [dx, dz] of [[0, 0], [r, r], [r, -r], [-r, r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]]) {
            if (Math.abs(groundAt(p.x + dx, p.z + dz, p.y + 0.3) - p.y) > 0.12) return false;
        }
        return true;
    };

    /** Where a fall puts you back: the checkpoint held (none: the hub). */
    const checkpoint = () => progress.checkpoint >= 0 ? gates.list[progress.checkpoint] : undefined;
    const floor = () => (checkpoint()?.position.y ?? 0) - CLIMB.floor;
    /** Put back at a spot (dropped in, the bike stopped, facing `heading`). */
    const putBack = (position: THREE.Vector3, heading: number) => {
        dying = undefined;
        skull.hide();
        vehicles.interrupt();
        drop.start(position, heading);
        vehicles.faceTo(heading);
        safe.known = false;
        cameraRig.yaw = heading;
        cameraRig.update(controller.position, heading, 0, physics.statics, true);
    };
    const toCheckpoint = () => {
        const gate = checkpoint();
        putBack(gate ? gate.position.clone().setY(gate.position.y + 0.05) : spawn.position, gate?.heading ?? spawn.heading);
    };
    /** Restart (the HUD's top right button, R): back to the start, a new climb (the checkpoints from none; the best kept). */
    const restart = () => {
        if (paused() || hud.controlsOpen) return;
        dying = undefined;
        finished = 0;
        progress.checkpoint = -1;
        gates.show(-1);
        save();
        putBack(spawn.position, spawn.heading);
        audio.play('click');
    };
    hud.attachCornerButton('PictoIcon_Again_1', 'Yellow', restart, 'R');
    const vehicles = new GymVehicles({
        scene, level: built, physics, controller, camera: cameraRig, character: () => character,
        // (After a crash: back where it stopped, if that's not under the checkpoint; else on the checkpoint.)
        place: (position, heading) => {
            if (position.y < floor()) toCheckpoint();
            else drop.start(position, heading);
        },
        report: reportError, sound: (name, rate, volume) => audio.play(name, rate, volume), stow: () => undefined,
        ground: groundAt, stable: stableGround,
        safeSpot: () => (safe.known ? { position: safe.position, heading: safe.heading } : undefined),
    });
    vehicles.locked = true;
    vehicles.hopSpeed = JUMP.hop;
    vehicles.topSpeed = RIDE.top;
    const jumpFx = new JumpFx(scene);
    let jumpsSeen = 0, airJumpsSeen = 0;
    const hop = (down: boolean) => {
        if (down) { if (input.enabled && !drop.locked && !dying) controller.jump(); }
        else controller.releaseJump();
    };

    // ---- the platform's lifecycle ----
    const paused = () => platformPaused || pagePaused || !!gameplay?.adPlaying || hud.controlsOpen;
    const applyModals = () => {
        const blocked = paused();
        input.enabled = !blocked;
        hud.setModal(blocked, false);
    };
    const syncModals = (settingsCommercial = true) => {
        gameplay?.setPopup('settings', hud.controlsOpen, settingsCommercial);
        applyModals();
    };
    gameplay = new GameplaySession({
        platform, adsEnabled: () => PlatformHandler.ENABLE_VIDEO_ADS,
        changed: () => { if (gameplay?.adPlaying) cameraRig.releaseMouse(); applyModals(); },
        activeChanged: (active) => { handler.isGameplayActive = active; },
        hush: (blocked) => audio.setBlocked('ad', blocked), report: reportError,
    });
    const abort = new AbortController();
    const options = { signal: abort.signal };
    // (R: restart, as the HUD's corner button.)
    window.addEventListener('keydown', (event) => {
        if (event.code === 'KeyR' && !event.repeat && !event.ctrlKey && !event.metaKey) restart();
    }, options);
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
    const pause = () => { platformPaused = true; cameraRig.releaseMouse(); audio.setBlocked('platform', true); gameplay!.setBlocked('platform', true); applyModals(); };
    const resume = () => { platformPaused = false; audio.setBlocked('platform', false); gameplay!.setBlocked('platform', false); applyModals(); };
    const mute = () => audio.setBlocked('platform-muted', SoundManager.instance.isMuted);
    handler.onPause.add(pause);
    handler.onResume.add(resume);
    SoundManager.instance.onMuteChange.add(mute);
    mute();
    visibilityChanged();
    PlatformHandler.backButton = () => {
        if (!hud.controlsOpen) return false;
        hud.toggleControls();
        return true;
    };
    SaveStorage.saveOnLeave(save);

    // ---- the camera's view through decks in the way, the debug panel ----
    const occlusion = new CameraOcclusion(STRUCTURE_OCCLUSION);
    const occluding = built.occluders.filter(({ collider }) => collider.max.y - collider.min.y >= occlusion.config.minOccluderHeight);
    for (const { objects, collider } of occluding) occlusion.add(objects, new THREE.Box3(collider.min, collider.max));
    cameraRig.seeThrough = new Set(occluding.map(({ collider }) => collider));
    const occlusionTarget = new THREE.Vector3();
    DebugOverlay.instance.initialize(dev, NAMESPACE);
    if (dev) {
        const cheats = { checkpoint: Math.max(0, progress.checkpoint) };
        const panel = DebugOverlay.instance.panel('Climb', { id: 'bike.climb' });
        panel.number(cheats, 'checkpoint', { min: 0, max: Math.max(0, gates.list.length - 1), step: 1, label: 'Checkpoint' });
        panel.button('Go there', () => { progress.checkpoint = Math.min(cheats.checkpoint, gates.checkpoints - 1); gates.show(progress.checkpoint); toCheckpoint(); });
        panel.button('Back to the hub (new climb)', restart);
        panel.button('Reset the save', () => { Object.assign(progress, { checkpoint: -1, best: 0, climbs: 0 }); gates.show(-1); save(); putBack(spawn.position, spawn.heading); });
    }

    // ---- the rider, on the bike ----
    mark('scene');
    const rider = await blockPack.create(randomLook(blockPack));
    if (disposed) { rider.dispose(); throw new Error('Stopped while loading'); }
    character = rider;
    controller.configure(rider.metrics);
    scene.add(rider.root);
    const start = checkpoint();
    controller.teleport(start ? start.position.clone().setY(start.position.y + 0.05) : spawn.position.clone(), start?.heading ?? spawn.heading);
    await vehicles.ready;
    if (!vehicles.mount()) throw new Error('The level has no vehicle marker to ride (a stunt-bike)');
    cameraRig.yaw = controller.heading;
    mark('bike');

    const resize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize, options);
    resize();
    cameraRig.update(controller.position, controller.heading, 0, physics.statics, true);
    sky.update(camera);
    renderer.render(scene, camera);
    await platform.firstFrameReady();
    // (On the bike, the controls live: ready to play.)
    await platform.loadFinished();
    mark('ready');
    const musicTimer = window.setTimeout(musicGo, MUSIC_AFTER);
    gameplay.ready();

    // ---- sounds that follow the ride ----
    const engine = new EngineSound();
    const grind = new EngineSound();

    // ---- the messages ----
    let toast = '';
    let toastTime = 0;
    const say = (text: string) => { toast = text; toastTime = CLIMB.toastTime; };
    let helpTime = CLIMB.helpTime;
    /** The finish reached: its moment (s left), then a new climb from the hub. */
    let finished = 0;
    if (start) say(`CHECKPOINT ${progress.checkpoint + 1}`);

    const reach = (index: number) => {
        const gate = gates.list[index];
        if (gate.finish) {
            if (finished > 0) return;
            finished = CLIMB.finishHold;
            progress.climbs++;
            progress.checkpoint = -1;
            save();
            say('YOU MADE IT TO SPACE!');
            audio.play('reward');
            PlatformHandler.instance.measure('climb', progress.climbs, 'finish');
            return;
        }
        if (index <= progress.checkpoint) return;
        progress.checkpoint = index;
        gates.show(index);
        save();
        say(`CHECKPOINT ${index + 1} / ${gates.checkpoints}`);
        audio.play('reward');
        PlatformHandler.instance.measure('checkpoint', index + 1, 'reach');
    };

    // ---- the loop ----
    let last = performance.now();
    let accumulator = 0;
    const fixedDelta = 1 / 120;
    const renderPosition = new THREE.Vector3();
    const from = new THREE.Vector3();
    const bounce = new THREE.Vector3();
    const direction = new THREE.Vector2();
    let wasKnockedOut = false;
    let shownBar = '';
    let frame = 0;
    const tick = (now: number) => {
        if (disposed) return;
        const delta = Math.min((now - last) / 1000, 0.05);
        last = now;
        const stopped = paused();
        if (!stopped) accumulator += delta;
        direction.copy(input.read());
        if (usesTouchControls()) direction.set(hud.driveInput.steer, -hud.driveInput.throttle);
        hud.setDriving(true, true);
        while (accumulator >= fixedDelta) {
            from.copy(controller.position);
            if (!dying) vehicles.stepInstead(fixedDelta, drop.locked ? idle : direction);
            built.fixedUpdate(fixedDelta);
            for (const trampoline of trampolines) {
                const up = vehicles.knockedOut || dying ? undefined : trampoline.step(fixedDelta, controller.position, controller.grounded, controller.holdingJump);
                if (up) { controller.launch(bounce.set(0, up, 0)); audio.play('bounce', 0.9 + Math.random() * 0.1); }
            }
            if (!dying && !vehicles.knockedOut && !drop.locked) {
                const passed = gates.crossed(from, controller.position);
                if (passed !== undefined) reach(passed);
                const p = controller.position;
                if (controller.grounded) {
                    // (Height climbed: the ground ridden on, the best kept.)
                    if (p.y > progress.best + 0.5) { progress.best = Math.floor(p.y); save(); }
                    // (Stable ground: where a crash off an edge puts the bike back.)
                    if ((safe.clock -= fixedDelta) <= 0 && !vehicles.onLoop && stableGround(p, vehicles.reach)) {
                        safe.known = true;
                        safe.position.copy(p);
                        safe.heading = vehicles.heading;
                        safe.clock = CLIMB.safeEvery;
                    }
                }
                // (Down under the checkpoint (landed there, or fell off the world): the skull, then back on it.)
                if ((controller.grounded && p.y < floor() && !vehicles.onLoop) || p.y < CLIMB.void) {
                    dying = { remaining: DEATH.wait, then: toCheckpoint };
                    skull.show(0.08);
                    audio.play('land-hard', 0.9, 0.8);
                }
            }
            if (dying && (dying.remaining -= fixedDelta) <= 0) {
                const { then } = dying;
                dying = undefined;
                skull.hide();
                then();
            }
            drop.fixedUpdate(fixedDelta);
            accumulator -= fixedDelta;
        }
        RagdollWorld.alpha = accumulator / fixedDelta;
        const alpha = accumulator / fixedDelta;
        if (!dying && !vehicles.knockedOut) controller.sampleRenderPose(alpha, renderPosition);
        else renderPosition.copy(controller.position);
        rider.root.position.copy(renderPosition);
        rider.root.rotation.y = vehicles.heading;
        // (A jump off the ground or a double in the air: its ring, and the double's flip and whoosh.)
        if (controller.jumps !== jumpsSeen) {
            const air = controller.airJumps !== airJumpsSeen;
            if (!vehicles.knockedOut && !vehicles.grinding) {
                jumpFx.jump(renderPosition, air);
                if (air) audio.play('jump', 1.35, 0.8);
            }
            jumpsSeen = controller.jumps;
            airJumpsSeen = controller.airJumps;
        }
        if (controller.mode === 'ground' || vehicles.knockedOut || vehicles.onLoop || vehicles.grinding) jumpFx.land();
        jumpFx.update(stopped ? 0 : delta);
        vehicles.trick = jumpFx.pitch;
        if (!stopped) {
            vehicles.update(renderPosition, alpha, delta);
            if (!vehicles.knockedOut) rider.update(delta, 0, true, 0);
        }
        // (Crashed: the camera on the ragdoll as it tumbles.)
        const focus = vehicles.knockedOut ? (vehicles.ragdollFocus(new THREE.Vector3()) ?? renderPosition) : renderPosition;
        const knockedOut = vehicles.knockedOut;
        if (knockedOut && !wasKnockedOut) skull.show(DEATH.ragdollSkull);
        else if (!knockedOut && wasKnockedOut && !dying) skull.hide();
        wasKnockedOut = knockedOut;
        skull.update(stopped ? 0 : delta, focus.clone().setY(focus.y + controller.height));
        drop.update(stopped ? 0 : delta);
        gates.update(delta);
        // (The finish's moment over: a new climb, from the hub.)
        if (finished > 0 && !stopped && (finished -= delta) <= 0) {
            gates.show(-1);
            putBack(spawn.position, spawn.heading);
        }
        if (!stopped) {
            cameraRig.surfaces = vehicles.onLoop ? undefined : surfaces;
            cameraRig.update(focus, vehicles.heading, delta, physics.statics, false, controller.mode !== 'air' || vehicles.grinding);
            vehicles.loopCamera(camera, delta);
        }
        occlusion.update(camera.position, occlusionTarget.copy(renderPosition).setY(renderPosition.y + 1), delta);
        sun.target.position.copy(renderPosition);
        sun.position.copy(renderPosition).add(sunOffset);
        sky.update(camera);
        // (The engine revving with the speed; a rail's grind.)
        const running = !stopped ? vehicles.engine : undefined;
        if (running) { engine.start('bike'); engine.update(running.load, delta); } else engine.stop();
        if (!stopped && vehicles.grinding) { grind.start('grind'); grind.update(Math.min(1, Math.hypot(controller.velocity.x, controller.velocity.z) / 12), delta); }
        else grind.stop();
        renderer.render(scene, camera);
        // (The bar: the height now, out of the climb's top: space.)
        const height = Math.max(0, Math.round(renderPosition.y));
        const barKey = `${height}|${progress.best}`;
        if (barKey !== shownBar) {
            hud.progression.set('main', { value: Math.min(height, top), max: Math.round(top), label: `${height} m  ·  BEST ${progress.best} m  ·  SPACE ${Math.round(top)} m`, visible: true }, shownBar !== '');
            if (!shownBar) hud.progression.set('secondary', { value: 0, max: 1, label: '', visible: false }, false);
            shownBar = barKey;
        }
        if (!stopped) { toastTime = Math.max(0, toastTime - delta); helpTime = Math.max(0, helpTime - delta); }
        const prompt = toastTime > 0 ? toast : helpTime > 0 && !usesTouchControls() ? 'W gas · S brake · A D steer · SPACE jump (again in the air: double jump)' : vehicles.knockedOut ? 'Crashed!' : '';
        hud.update(prompt, false, undefined, false, '', {
            camera: cameraRig.mode, canCaptureMouse: false, mouseCaptured: false, canRoll: false, running: true,
        }, delta);
        frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // (?dev only: a window into the climb for browser tests: where the bike is, what's held; go to a checkpoint.)
    if (dev) Object.assign(window, { __bike: {
        get state() {
            return { position: controller.position.toArray(), mode: controller.mode, riding: vehicles.riding, crashed: vehicles.knockedOut,
                grinding: vehicles.grinding, loop: vehicles.onLoop, checkpoint: progress.checkpoint, best: progress.best, dying: !!dying, locked: drop.locked, heading: vehicles.heading,
                camera: camera.position.toArray(), cameraDir: camera.getWorldDirection(new THREE.Vector3()).toArray(), fov: camera.fov, cameraMode: cameraRig.mode, speed: Math.hypot(controller.velocity.x, controller.velocity.z),
                drive: (vehicles as unknown as { speed: number }).speed, vertical: controller.verticalVelocity };
        },
        gates: gates.list.map((g) => ({ position: g.position.toArray(), heading: g.heading, finish: g.finish })),
        scene, renderer, scenery: scenery.group, sun, cameraRig,
        teleport: (x: number, y: number, z: number, heading: number) => putBack(new THREE.Vector3(x, y, z), heading),
        goTo: (index: number) => { progress.checkpoint = index; gates.show(index); toCheckpoint(); },
    } });

    return () => {
        disposed = true;
        cancelAnimationFrame(frame);
        abort.abort();
        window.clearTimeout(musicTimer);
        handler.onPause.remove(pause);
        handler.onResume.remove(resume);
        SoundManager.instance.onMuteChange.remove(mute);
        PlatformHandler.backButton = null;
        engine.stop();
        grind.stop();
        input.dispose();
        gameplay?.dispose();
        vehicles.dispose();
        drop.dispose();
        skull.dispose();
        gates.dispose();
        sky.dispose();
        for (const trampoline of trampolines) trampoline.dispose();
        occlusion.dispose();
        jumpFx.dispose();
        scenery.dispose();
        cameraRig.dispose();
        orbit.dispose();
        built.dispose();
        rider.dispose();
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
}).catch((error: unknown) => { loader.hide(); reportError(error, true); });
