// CleanScene.ts
//
// The garage: the door at the back rolls up, a dirty car drives in towards the player onto the turntable, and the door
// closes. The player scrubs it with the sponge (a finger on the car) and turns the turntable to reach its other side (a
// drag beside it); the camera button shows spots on the car to get close to, and takes the camera back. How clean it is
// fills the bar; nearly clean, the rest washes off, it shines, turns round and drives out through the door; the next one
// comes in.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { ThreeScene } from 'core/scene/ThreeScene';
import SetupThree from 'core/scene/SetupThree';
import ModelLoaderManager from 'core/three/ModelLoaderManager';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { CAR, DirtyCar, LOOK, SMOOTH, STUFF } from '../car/DirtyCar';
import { FOAM, SPONGE, Sponge } from '../car/Sponge';
import { CleanProgress } from '../data/CleanProgress';
import { CleanHud } from '../ui/CleanHud';
import { sprite } from '../ui/parts';

/** The cars, in turn (tools/build-cars.mjs: City2's Car_01 to Car_45). */
const CARS = Array.from({ length: 45 }, (_, i) => `car-${String(i + 1).padStart(2, '0')}`);
const CAR_MODELS = './clean/models/cars/';
/** In through the door at the back and out the same way: where it waits outside (z), how long each way (s). */
const DRIVE = { from: -15, inSeconds: 2.6, outSeconds: 2 };
/** The roll-up door in the back wall: where the wall is (z), the opening's size, how long it takes to roll (s). */
const DOOR = { z: -5, width: 3.2, height: 2.5, seconds: 0.8 };
/** The camera button's spots: times closer, looking down at a side / the roof (deg), how long the move takes (s). */
const FOCUS = { near: 2.4, tilt: 16, roofTilt: 62, seconds: 0.55, step: 0.3, stepSeconds: 0.3, stepTilt: 12 };
/** The sponge's reach (world units), and how much dirt a unit rubbed takes off at its middle. */
const SCRUB = { radius: 0.2, rate: 2.4, most: 0.5 };
/** Clean enough: the rest washes off (s), and a moment shining before it goes. */
const DONE = { at: 0.96, wash: 0.7, shine: 0.9 };
/** The turntable: radians a pixel dragged, and how its spin dies away (a second's share kept). */
const TURN = { perPixel: 0.011, keep: 0.04 };
/** The camera: its field, how high it looks from (degrees), the room kept round the car, where it looks. */
const VIEW = { fov: 40, tilt: 26, room: 1.25, across: 0.8, target: new THREE.Vector3(0, 0.55, 0) };
/** The garage's reflection: the cube's size (pixels a side), and how high it's seen from. */
const MIRROR = { size: 128, height: 1.1 };
const COLORS = {
    background: 0x2b3846, floor: '#56606c', grout: '#454e59', wall: 0xd9e2ea, trim: 0x35c7ff, table: 0x3a424d, rim: 0xffc21f,
    door: '#c9d2db', slat: '#98a3b0', frame: 0xffc21f, outside: 0x3b4048, sky: 0xbfe3ff,
};

type Phase = 'waiting' | 'entering' | 'cleaning' | 'finishing' | 'leaving';
/** A spot the camera button can get close to (the car's own frame: front +x): where, which way it faces. */
type Spot = { local: THREE.Vector3; normal: THREE.Vector3; roof: boolean };
/** Where the camera looks, from how far, looking down how much (deg). */
type View = { x: number; y: number; z: number; distance: number; tilt: number };

/** An angle brought into -pi..pi. */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));


export default class CleanScene extends ThreeScene {
    /** The first car's in (the loading screen waits for it). */
    public readonly ready: Promise<void>;
    private markReady!: () => void;
    private readonly hud = new CleanHud();
    private readonly zone = new PIXI.Container();
    private readonly turntable = new THREE.Group();
    private readonly sponge = new Sponge();
    private readonly raycaster = new THREE.Raycaster();
    private readonly pointer = new THREE.Vector2();
    private car?: DirtyCar;
    private phase: Phase = 'waiting';
    private next?: Promise<THREE.Object3D>;
    /** The finger: which, scrubbing the car or turning the table, its last spot. */
    private touch: { id: number; mode: 'scrub' | 'turn'; x: number; last?: THREE.Vector3 } | null = null;
    /** The camera now (tweened between the whole car and a spot), how far back the whole car needs it. */
    private readonly view: View = { x: VIEW.target.x, y: VIEW.target.y, z: VIEW.target.z, distance: 10, tilt: VIEW.tilt };
    private baseDistance = 10;
    /** The spot the camera's close to (null: the whole car). */
    private focused: Spot | null = null;
    /** The camera button, and the spots it shows on the car (one marker each). */
    private readonly button = new PIXI.Container();
    private readonly cameraIcon = new PIXI.Graphics();
    private readonly backIcon = new PIXI.Graphics();
    private readonly marks = new PIXI.Container();
    private spots: Spot[] = [];
    /** Close to a spot: buttons that move the camera up and down a little (along the car, on the roof), how far it may go. */
    private readonly upButton = new PIXI.Container();
    private readonly downButton = new PIXI.Container();
    private reach: { axis: 'y' | 'z'; min: number; max: number } | null = null;
    /** Where the camera's headed, close to a spot (the arrows move it). */
    private readonly aim: View = { x: 0, y: 0, z: 0, distance: 1, tilt: 0 };
    /** The roll-up door. */
    private door!: THREE.Mesh;
    private spin = 0;
    private turned = 0;
    private time = 0;
    private hinted: 'scrub' | 'turn' | 'none' = 'scrub';
    /** Debug: the repaint as set in Tuning (each new car gets it too). */
    private repaint: () => void = () => undefined;

    public constructor(game: Game) {
        super(game);
        this.ready = new Promise((resolve) => (this.markReady = resolve));
    }

    public build(): void {
        this.threeScene.background = new THREE.Color(COLORS.background);
        this.threeCamera.fov = VIEW.fov;
        this.threeScene.add(new THREE.HemisphereLight(0xffffff, 0x3a4654, 1.7));
        const sun = new THREE.DirectionalLight(0xffffff, 1.5);
        sun.position.set(3, 7, 5);
        this.threeScene.add(sun);
        this.buildGarage();
        this.mirrorGarage();
        this.threeScene.add(this.turntable, this.sponge.group, this.sponge.foamMesh);
        // Input: everything under the HUD.
        this.zone.eventMode = 'static';
        this.zone.on('pointerdown', this.onDown, this);
        this.zone.on('globalpointermove', this.onMove, this);
        window.addEventListener('pointerup', this.onUp, true);
        window.addEventListener('pointercancel', this.onUp, true);
        this.buildButton();
        this.game.uiLayer.addChild(this.zone, this.hud, this.marks, this.button, this.upButton, this.downButton);
        this.hud.setCar(CleanProgress.cars + 1);
        this.resize();
        this.buildDebug();
        void this.bringCar();
    }

    /**
     * Debug (?debug=1): Tuning, every number that makes the cleaning feel as it does, changed as it's played (kept in the
     * browser); COPY gives them all. The car's shape (smoothing, detail) comes with the next car, or Rebuild car.
     */
    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Tuning', { id: 'clean.tuning' });
        panel.button('COPY (all of it)', () => {
            const text = JSON.stringify({ SCRUB, DONE, TURN, DRIVE, DOOR, FOCUS, VIEW: { fov: VIEW.fov, tilt: VIEW.tilt, room: VIEW.room, across: VIEW.across }, LOOK, STUFF, SMOOTH, CAR, FOAM, SPONGE }, null, 2);
            console.log('[Tuning]', text);
            void navigator.clipboard?.writeText(text).catch(() => undefined);
        });
        panel.buttons([
            { label: 'Skip car', action: () => void this.finishCar() },
            { label: 'Dirty again', action: () => this.car?.dirtyAgain() },
            { label: 'Rebuild car', action: () => this.rebuildCar() },
        ]);
        panel.monitor('Clean', () => `${((this.car?.clean ?? 0) * 100).toFixed(1)}%`);
        const sponge = panel.folder('Sponge');
        sponge.number(SCRUB, 'radius', { id: 'scrub-radius', label: 'Size (reach)', min: 0.15, max: 0.9, step: 0.01 });
        sponge.number(SCRUB, 'rate', { id: 'scrub-rate', label: 'Strength (dirt off a unit rubbed)', min: 0.3, max: 8, step: 0.1 });
        sponge.number(SCRUB, 'most', { id: 'scrub-most', label: 'Longest rub counted at once', min: 0.1, max: 1.5, step: 0.05 });
        sponge.number(SPONGE, 'follow', { id: 'sponge-follow', label: 'Follows the finger (lower: smoother)', min: 2, max: 60, step: 1 });
        sponge.number(SPONGE, 'turn', { id: 'sponge-turn', label: 'Turns to the paint (lower: smoother)', min: 1, max: 40, step: 0.5 });
        sponge.number(FOAM, 'perUnit', { id: 'foam-per', label: 'Foam: bubbles a unit', min: 0, max: 80, step: 1 });
        sponge.number(FOAM, 'size', { id: 'foam-size', label: 'Foam: size', min: 0.02, max: 0.2, step: 0.005 });
        sponge.number(FOAM, 'life', { id: 'foam-life', label: 'Foam: lasts (s)', min: 0.2, max: 3, step: 0.05 });
        const wet = panel.folder('Wet');
        wet.number(LOOK, 'wetDry', { id: 'wet-dry', label: 'Dries in (s)', min: 0.2, max: 8, step: 0.1 });
        wet.number(LOOK, 'wetDarken', { id: 'wet-darken', label: 'Darker', min: 0, max: 0.6, step: 0.01 });
        wet.number(LOOK, 'wetShine', { id: 'wet-shine', label: 'Shine', min: 0, max: 2, step: 0.01 });
        wet.number(LOOK, 'wetTight', { id: 'wet-tight', label: 'Shine: how tight', min: 4, max: 120, step: 1 });
        wet.number(LOOK, 'wetSheen', { id: 'wet-sheen', label: 'Sheen at the edges', min: 0, max: 1, step: 0.01 });
        const mud = panel.folder('Mud');
        mud.color(LOOK, 'mudLight', { id: 'mud-light', label: 'Colour' });
        mud.color(LOOK, 'mudDark', { id: 'mud-dark', label: 'Colour, its depths' });
        mud.number(LOOK, 'mudScale', { id: 'mud-scale', label: 'Patches: size (smaller: bigger)', min: 0.5, max: 12, step: 0.1 });
        mud.number(LOOK, 'mudFine', { id: 'mud-fine', label: 'Patches: grain', min: 1, max: 30, step: 0.5 });
        mud.number(LOOK, 'mudDim', { id: 'mud-dim', label: 'Paint darkened under it', min: 0, max: 0.8, step: 0.01 });
        const stuff = panel.folder('Materials');
        for (const [name, look] of Object.entries(STUFF)) {
            stuff.number(look, 'refl', { id: `stuff-${name}-refl`, label: `${name}: mirrors`, min: 0, max: 1, step: 0.01 });
            stuff.number(look, 'rough', { id: `stuff-${name}-rough`, label: `${name}: rough`, min: 0, max: 1, step: 0.01 });
            stuff.number(look, 'spec', { id: `stuff-${name}-spec`, label: `${name}: highlight`, min: 0, max: 3, step: 0.05 });
            stuff.number(look, 'base', { id: `stuff-${name}-base`, label: `${name}: own colour`, min: 0, max: 1.5, step: 0.01 });
        }
        stuff.number(STUFF.light, 'glow', { id: 'stuff-light-glow', label: 'light: glow', min: 0, max: 2, step: 0.05 });
        wet.color(LOOK, 'wetTint', { id: 'wet-tint', label: 'Tint (deep blue)' });
        wet.number(LOOK, 'wetTintAmount', { id: 'wet-tint-amount', label: 'Tint: how much', min: 0, max: 1, step: 0.01 });
        const paint = panel.folder('Repaint (paint only)');
        const repaint = { color: '#d8242a', on: false };
        const apply = () => this.car?.paint(repaint.on ? repaint.color : null);
        paint.toggle(repaint, 'on', { id: 'paint-on', label: 'Repainted', onChange: apply });
        paint.color(repaint, 'color', { id: 'paint-color', label: 'Colour', onChange: apply });
        this.repaint = apply;
        const shape = panel.folder('Car shape (next car, or Rebuild car)');
        shape.number(SMOOTH, 'passes', { id: 'smooth-passes', label: 'Smoothing passes (0: as made)', min: 0, max: 30, step: 1 });
        shape.number(SMOOTH, 'crease', { id: 'smooth-crease', label: 'Hard edge sharper than (deg)', min: 5, max: 180, step: 1 });
        shape.number(CAR, 'finer', { id: 'car-finer', label: 'Detail (each: x4 faces)', min: 0, max: 3, step: 1 });
        const play = panel.folder('Turning, finishing, driving');
        play.number(TURN, 'perPixel', { id: 'turn-per', label: 'Turn a pixel dragged (rad)', min: 0.002, max: 0.03, step: 0.001 });
        play.number(TURN, 'keep', { id: 'turn-keep', label: 'Spin kept a second (0-1)', min: 0.001, max: 0.9, step: 0.001 });
        play.number(DONE, 'at', { id: 'done-at', label: 'Done at (share clean)', min: 0.5, max: 1, step: 0.005 });
        play.number(DONE, 'wash', { id: 'done-wash', label: 'Last of it washed off in (s)', min: 0.1, max: 3, step: 0.05 });
        play.number(DRIVE, 'inSeconds', { id: 'drive-in', label: 'Drives in (s)', min: 0.5, max: 6, step: 0.1 });
        play.number(DRIVE, 'outSeconds', { id: 'drive-out', label: 'Drives out (s)', min: 0.5, max: 6, step: 0.1 });
        play.number(DOOR, 'seconds', { id: 'door-seconds', label: 'Door rolls in (s)', min: 0.2, max: 3, step: 0.05 });
        const focus = panel.folder('Camera button (spots)');
        focus.number(FOCUS, 'near', { id: 'focus-near', label: 'Closer (times)', min: 1.2, max: 5, step: 0.1 });
        focus.number(FOCUS, 'tilt', { id: 'focus-tilt', label: 'Looking down at a side (deg)', min: 0, max: 60, step: 1 });
        focus.number(FOCUS, 'roofTilt', { id: 'focus-roof', label: 'Looking down at the roof (deg)', min: 30, max: 89, step: 1 });
        focus.number(FOCUS, 'seconds', { id: 'focus-seconds', label: 'Moves in (s)', min: 0.1, max: 2, step: 0.05 });
        focus.number(FOCUS, 'step', { id: 'focus-step', label: 'Up / down: a tap moves', min: 0.05, max: 1, step: 0.01 });
        focus.number(FOCUS, 'stepTilt', { id: 'focus-step-tilt', label: 'Up / down: a tap tilts (deg)', min: 0, max: 30, step: 1 });
        focus.number(FOCUS, 'stepSeconds', { id: 'focus-step-seconds', label: 'Up / down: takes (s)', min: 0.05, max: 1, step: 0.01 });
        const view = panel.folder('Camera');
        const onChange = () => this.resize();
        view.number(VIEW, 'fov', { id: 'view-fov', label: 'Field of view', min: 20, max: 70, step: 1, onChange });
        view.number(VIEW, 'tilt', { id: 'view-tilt', label: 'Looking down (deg)', min: 0, max: 70, step: 1, onChange });
        view.number(VIEW, 'room', { id: 'view-room', label: 'Room round the car', min: 0.8, max: 2, step: 0.01, onChange });
        view.number(VIEW, 'across', { id: 'view-across', label: 'Car lengths fitted across (portrait)', min: 0.4, max: 1.5, step: 0.01, onChange });
    }

    /** Debug: this car again (its shape as tuned now), dirty. */
    private rebuildCar(): void {
        const car = this.car;
        if (!car || this.phase !== 'cleaning') return;
        this.release();
        this.unfocus();
        gsap.killTweensOf(car.group.position);
        car.group.removeFromParent();
        car.dispose();
        this.car = undefined;
        this.next = undefined;
        void this.bringCar();
    }

    /** The garage: a tiled floor, a back wall with a stripe, lights along it, and the turntable. */
    private buildGarage(): void {
        const tiles = document.createElement('canvas');
        tiles.width = tiles.height = 128;
        const g = tiles.getContext('2d')!;
        g.fillStyle = COLORS.grout;
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = COLORS.floor;
        g.fillRect(3, 3, 122, 122);
        const texture = new THREE.CanvasTexture(tiles);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        // (Inside: from the back wall forward. Outside, through the door: the drive, and daylight.)
        const inside = 16 - DOOR.z;
        texture.repeat.set(16, inside / 2);
        texture.anisotropy = 4;
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, inside), new THREE.MeshLambertMaterial({ map: texture }));
        floor.rotation.x = -Math.PI / 2;
        floor.position.z = DOOR.z + inside / 2;
        const drive = new THREE.Mesh(new THREE.PlaneGeometry(32, 20), new THREE.MeshLambertMaterial({ color: COLORS.outside }));
        drive.rotation.x = -Math.PI / 2;
        drive.position.z = DOOR.z - 10;
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 30), new THREE.MeshBasicMaterial({ color: COLORS.sky }));
        sky.position.set(0, 8, DOOR.z - 20);
        this.threeScene.add(floor, drive, sky);
        this.buildWall();
        for (const x of [-6, -2, 2, 6]) {
            const light = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: 0xfaffff }));
            light.position.set(x, 5.2, DOOR.z + 0.05);
            this.threeScene.add(light);
        }
        // A drain in the floor, and the turntable the car stands on.
        const drain = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshLambertMaterial({ color: 0x23282f }));
        drain.rotation.x = -Math.PI / 2;
        drain.position.set(0, 0.006, 2.9);
        // (Flush with the floor: the car never changes height, and its shadow lies on the same plane.)
        const table = new THREE.Mesh(new THREE.CircleGeometry(2.3, 64), new THREE.MeshLambertMaterial({ color: COLORS.table }));
        table.rotation.x = -Math.PI / 2;
        table.position.y = 0.003;
        const rim = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.4, 72), new THREE.MeshLambertMaterial({ color: COLORS.rim }));
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.004;
        this.threeScene.add(drain, table, rim);
        this.turntable.position.y = 0;
    }

    /** The back wall, a door-sized hole in it, its frame, and the roll-up door (it slides up behind the wall). */
    private buildWall(): void {
        const wall = new THREE.MeshLambertMaterial({ color: COLORS.wall });
        const trim = new THREE.MeshBasicMaterial({ color: COLORS.trim });
        const side = (32 - DOOR.width) / 2;
        for (const s of [-1, 1]) {
            const piece = new THREE.Mesh(new THREE.PlaneGeometry(side, 9), wall);
            piece.position.set(s * (DOOR.width / 2 + side / 2), 4.5, DOOR.z);
            const stripe = new THREE.Mesh(new THREE.PlaneGeometry(side, 0.35), trim);
            stripe.position.set(piece.position.x, 1.4, DOOR.z + 0.02);
            this.threeScene.add(piece, stripe);
        }
        const above = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.width, 9 - DOOR.height), wall);
        above.position.set(0, DOOR.height + (9 - DOOR.height) / 2, DOOR.z);
        this.threeScene.add(above);
        // Its frame.
        const frame = new THREE.MeshLambertMaterial({ color: COLORS.frame });
        const post = new THREE.BoxGeometry(0.18, DOOR.height + 0.18, 0.12);
        for (const s of [-1, 1]) {
            const mesh = new THREE.Mesh(post, frame);
            mesh.position.set(s * (DOOR.width / 2 + 0.09), (DOOR.height + 0.18) / 2, DOOR.z + 0.04);
            this.threeScene.add(mesh);
        }
        const header = new THREE.Mesh(new THREE.BoxGeometry(DOOR.width + 0.36, 0.18, 0.12), frame);
        header.position.set(0, DOOR.height + 0.09, DOOR.z + 0.04);
        this.threeScene.add(header);
        // The door: slats.
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 128;
        const g = canvas.getContext('2d')!;
        g.fillStyle = COLORS.door;
        g.fillRect(0, 0, 64, 128);
        g.fillStyle = COLORS.slat;
        for (let y = 0; y < 128; y += 16) g.fillRect(0, y, 64, 3);
        const slats = new THREE.CanvasTexture(canvas);
        slats.colorSpace = THREE.SRGBColorSpace;
        this.door = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.width, DOOR.height), new THREE.MeshLambertMaterial({ map: slats }));
        this.door.position.set(0, DOOR.height / 2, DOOR.z - 0.06);
        this.threeScene.add(this.door);
    }

    /** The door rolled up (open) or down; done when it's there. */
    private moveDoor(open: boolean): Promise<void> {
        const y = open ? DOOR.height * 1.5 : DOOR.height / 2;
        gsap.killTweensOf(this.door.position);
        if (Math.abs(this.door.position.y - y) < 1e-3) return Promise.resolve();
        return new Promise((resolve) => gsap.to(this.door.position, { y, duration: DOOR.seconds, ease: 'power2.inOut', onComplete: () => resolve() }));
    }

    /**
     * What the cars mirror: the garage (walls, lights, floor, turntable) seen from where a car stands, rendered once into a
     * small cube (its mip levels for the rougher stuff). Every car samples it: real reflections for one texture read.
     */
    private mirrorGarage(): void {
        const target = new THREE.WebGLCubeRenderTarget(MIRROR.size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
        const camera = new THREE.CubeCamera(0.1, 60, target);
        camera.position.set(0, MIRROR.height, 0);
        camera.update(SetupThree.renderer, this.threeScene);
        DirtyCar.setEnvironment(target.texture, Math.log2(MIRROR.size));
    }

    // ---------------------------------------------------------------- the cars

    private loadCar(n: number): Promise<THREE.Object3D> {
        return ModelLoaderManager.instance.loadModel(`${CAR_MODELS}${CARS[n % CARS.length]}.glb`);
    }

    /** The next dirty car: the door rolls up, it drives in towards the player onto the turntable, the door rolls down. */
    private async bringCar(): Promise<void> {
        const n = CleanProgress.cars;
        const model = await (this.next ?? this.loadCar(n));
        // (The one after, got while this one's cleaned.)
        this.next = this.loadCar(n + 1);
        // (Dirty only where the player can see it, worked out before it comes in: drawn from the camera all round the table.)
        const car = new DirtyCar(model.clone(true), SCRUB.radius, { renderer: SetupThree.renderer, view: this.carView });
        this.car = car;
        this.repaint();
        this.turntable.rotation.y = 0;
        this.spin = 0;
        // (Its front, +x, towards the player.)
        car.group.rotation.y = -Math.PI / 2;
        car.group.position.set(0, 0, DRIVE.from);
        this.threeScene.add(car.group);
        this.hud.setCar(n + 1);
        this.hud.setClean(0);
        this.phase = 'entering';
        this.markReady();
        await this.moveDoor(true);
        if (this.car !== car) return;
        let closing = false;
        gsap.to(car.group.position, {
            z: 0, duration: DRIVE.inSeconds, ease: 'power2.out',
            onUpdate: () => {
                // (Its wheels rolling as far as it's come; the door down once it's all inside.)
                car.setRoll(car.group.position.z - DRIVE.from);
                if (!closing && car.group.position.z - CAR.length / 2 > DOOR.z + 0.3) {
                    closing = true;
                    void this.moveDoor(false);
                }
            },
            onComplete: () => {
                // Parked: its wheels kept where they stopped.
                car.settle({ renderer: SetupThree.renderer, view: this.carView });
                // On the turntable now: it turns with it.
                this.turntable.attach(car.group);
                car.group.position.set(0, 0, 0);
                this.phase = 'cleaning';
                if (this.hinted === 'scrub') this.hud.setHint('SCRUB THE DIRT OFF!');
            },
        });
    }

    /** Clean enough: the last of it washed off, a moment shining, turned to face the door, and out through it. */
    private async finishCar(): Promise<void> {
        const car = this.car;
        if (!car || this.phase !== 'cleaning') return;
        this.phase = 'finishing';
        this.release();
        this.hud.setHint('');
        this.unfocus();
        await car.finish(DONE.wash);
        this.hud.setClean(1);
        this.hud.announce('SPOTLESS!');
        CleanProgress.carDone();
        await new Promise((resolve) => gsap.delayedCall(DONE.shine, resolve));
        // Round to face the door (its front, +x, towards -z: the table at a half turn), the door up, and off.
        const yaw = this.turntable.rotation.y;
        await new Promise((resolve) => gsap.to(this.turntable.rotation, { y: yaw + wrap(Math.PI - yaw), duration: 0.8, ease: 'power2.inOut', onComplete: resolve }));
        this.threeScene.attach(car.group);
        this.phase = 'leaving';
        await this.moveDoor(true);
        const from = car.group.position.z;
        gsap.to(car.group.position, {
            z: DRIVE.from, duration: DRIVE.outSeconds, ease: 'power2.in',
            onUpdate: () => car.setRoll(from - car.group.position.z),
            onComplete: () => {
                this.threeScene.remove(car.group);
                car.dispose();
                if (this.car === car) this.car = undefined;
                void this.bringCar();
            },
        });
    }

    // ---------------------------------------------------------------- the finger

    /** The car under a screen point: where, and which way its face there looks (world). */
    private hitCar(x: number, y: number): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
        if (!this.car) return null;
        this.pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
        this.threeCamera.updateMatrixWorld();
        this.raycaster.setFromCamera(this.pointer, this.threeCamera);
        const hit = this.raycaster.intersectObject(this.car.collider, false)[0];
        if (!hit?.face) return null;
        const normal = hit.face.normal.clone().transformDirection(this.car.collider.matrixWorld);
        // (Its back side: the ray came from inside, it's not a face the sponge can reach.)
        if (normal.dot(this.raycaster.ray.direction) > 0) return null;
        return { point: hit.point.clone(), normal };
    }

    private onDown(event: PIXI.FederatedPointerEvent): void {
        if (this.touch || this.phase !== 'cleaning') return;
        // (The spots, if shown, go: the finger's for the car.)
        this.showSpots(false);
        const on = this.hitCar(event.global.x, event.global.y);
        // (Close to a spot, the table stays put.)
        if (!on && this.focused) return;
        this.touch = { id: event.pointerId, mode: on ? 'scrub' : 'turn', x: event.global.x };
        if (on) this.scrubAt(on, 0);
    }

    private onMove(event: PIXI.FederatedPointerEvent): void {
        const touch = this.touch;
        if (!touch || touch.id !== event.pointerId || this.phase !== 'cleaning') return;
        if (touch.mode === 'turn') {
            const dx = event.global.x - touch.x;
            touch.x = event.global.x;
            this.turntable.rotation.y += dx * TURN.perPixel;
            this.spin = (dx * TURN.perPixel) / Math.max(1 / 120, Game.deltaTime || 1 / 60);
            this.turned += Math.abs(dx * TURN.perPixel);
            return;
        }
        const on = this.hitCar(event.global.x, event.global.y);
        if (!on) {
            touch.last = undefined;
            this.sponge.lift();
            return;
        }
        this.scrubAt(on, touch.last ? Math.min(SCRUB.most, on.point.distanceTo(touch.last)) : 0);
    }

    /** The sponge on the car there, rubbed `moved` (world units) since the last. */
    private scrubAt(on: { point: THREE.Vector3; normal: THREE.Vector3 }, moved: number): void {
        const car = this.car!;
        this.sponge.place(on.point, on.normal, moved);
        if (this.touch) this.touch.last = on.point;
        if (moved <= 0) return;
        const local = car.collider.worldToLocal(on.point.clone());
        const inverse = new THREE.Matrix4().copy(car.collider.matrixWorld).invert();
        const normal = on.normal.clone().transformDirection(inverse);
        car.scrub(local, normal, SCRUB.radius, moved * SCRUB.rate);
    }

    private readonly onUp = (event: PointerEvent): void => {
        if (this.touch && event.pointerId === this.touch.id) this.release();
    };

    // ---------------------------------------------------------------- the camera button

    /** Bottom right: a camera (shows the spots to get close to) that's a way back out when close to one. */
    private buildButton(): void {
        const back = sprite('Button01_s_Green', 116);
        const camera = this.cameraIcon;
        camera.beginFill(0xffffff).drawRoundedRect(-24, -13, 48, 32, 8).drawRect(-9, -19, 18, 8).endFill();
        camera.beginFill(0x2f7d23).drawCircle(0, 3, 10).endFill();
        camera.beginFill(0xffffff).drawCircle(0, 3, 5).endFill();
        const out = this.backIcon;
        out.lineStyle(6, 0xffffff).drawCircle(-5, -5, 14).moveTo(5, 5).lineTo(17, 17).moveTo(-12, -5).lineTo(2, -5);
        out.visible = false;
        camera.y = out.y = -4;
        this.button.addChild(back, camera, out);
        this.button.eventMode = 'static';
        this.button.cursor = 'pointer';
        this.button.visible = false;
        this.button.on('pointerdown', () => {
            gsap.fromTo(this.button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            if (this.phase !== 'cleaning') return;
            if (this.focused) this.unfocus();
            else this.showSpots(!this.marks.visible);
        });
        this.marks.visible = false;
        // Up and down (close to a spot): arrows above it.
        for (const [button, dir] of [[this.upButton, 1], [this.downButton, -1]] as const) {
            const arrow = new PIXI.Graphics();
            arrow.beginFill(0xffffff).drawPolygon([-16, 9 * dir, 16, 9 * dir, 0, -11 * dir]).endFill();
            arrow.y = -3;
            button.addChild(sprite('Button01_s_Green', 92), arrow);
            button.eventMode = 'static';
            button.cursor = 'pointer';
            button.visible = false;
            button.on('pointerdown', () => {
                gsap.fromTo(button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                this.nudge(dir);
            });
        }
    }

    /** Close to a spot: the camera a step up or down (on the roof: further along the car or nearer), kept on the car. */
    private nudge(dir: 1 | -1): void {
        const reach = this.reach;
        if (!this.focused || !reach || this.phase !== 'cleaning') return;
        // (Up the screen on the roof is away from the camera: -z.)
        const step = reach.axis === 'y' ? dir * FOCUS.step : -dir * FOCUS.step;
        const was = this.aim[reach.axis];
        this.aim[reach.axis] = Math.max(reach.min, Math.min(reach.max, was + step));
        // (A side: up is also looking down at it more, down looking along it more; as far as it moved.)
        const moved = (this.aim[reach.axis] - was) / FOCUS.step;
        if (reach.axis === 'y') this.aim.tilt = Math.max(-10, Math.min(75, this.aim.tilt + moved * FOCUS.stepTilt));
        this.moveView({ ...this.aim }, FOCUS.stepSeconds);
    }

    /** The spots on this car (its own frame, from its size): its front, back, roof, and the front and back of each side. */
    private spotsOf(car: DirtyCar): Spot[] {
        const geometry = car.collider.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const middle = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const low = box.min.y + size.y * 0.4;
        const spots: Spot[] = [
            { local: new THREE.Vector3(box.max.x, low, middle.z), normal: new THREE.Vector3(1, 0, 0), roof: false },
            { local: new THREE.Vector3(box.min.x, low, middle.z), normal: new THREE.Vector3(-1, 0, 0), roof: false },
            { local: new THREE.Vector3(middle.x, box.max.y, middle.z), normal: new THREE.Vector3(0, 1, 0), roof: true },
        ];
        for (const s of [1, -1]) {
            for (const along of [0.22, -0.22]) {
                spots.push({ local: new THREE.Vector3(middle.x + size.x * along, low, s > 0 ? box.max.z : box.min.z), normal: new THREE.Vector3(0, 0, s), roof: false });
            }
        }
        return spots;
    }

    /** The markers on the car's spots, shown (one each, tap to get close) or gone. */
    private showSpots(on: boolean): void {
        if (on === this.marks.visible) return;
        this.marks.visible = on;
        if (!on || !this.car) return;
        this.spots = this.spotsOf(this.car);
        while (this.marks.children.length < this.spots.length) {
            const mark = new PIXI.Container();
            const disc = new PIXI.Graphics();
            disc.beginFill(0xffffff, 0.95).lineStyle(6, COLORS.trim).drawCircle(0, 0, 32).endFill();
            disc.lineStyle(5, 0x1f49a8).drawCircle(-4, -4, 11).moveTo(4, 4).lineTo(13, 13);
            mark.addChild(disc);
            mark.eventMode = 'static';
            mark.cursor = 'pointer';
            const index = this.marks.children.length;
            mark.on('pointerdown', () => this.focusOn(this.spots[index]));
            this.marks.addChild(mark);
        }
        this.placeSpots();
    }

    /** Each marker where its spot is on screen (and only the spots facing the camera). */
    private placeSpots(): void {
        const car = this.car;
        if (!car) return;
        car.group.updateWorldMatrix(true, true);
        this.threeCamera.updateMatrixWorld();
        const eye = this.threeCamera.position;
        const pulse = 1 + Math.sin(this.time * 5) * 0.06;
        this.marks.children.forEach((child, i) => {
            const mark = child as PIXI.Container;
            const spot = this.spots[i];
            if (!spot) {
                mark.visible = false;
                return;
            }
            const point = car.collider.localToWorld(spot.local.clone());
            const normal = spot.normal.clone().transformDirection(car.collider.matrixWorld);
            mark.visible = normal.dot(eye.clone().sub(point)) > 0;
            if (!mark.visible) return;
            const ndc = point.clone().project(this.threeCamera);
            const at = this.marks.toLocal(new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight));
            mark.position.copyFrom(at);
            mark.scale.set(pulse);
        });
    }

    /** Close to a spot: the table turned so it faces the camera (the roof: as it is), the camera eased in to it. */
    private focusOn(spot: Spot | undefined): void {
        const car = this.car;
        if (!car || !spot || this.phase !== 'cleaning') return;
        this.release();
        this.showSpots(false);
        car.group.updateWorldMatrix(true, true);
        const point = car.collider.localToWorld(spot.local.clone());
        const normal = spot.normal.clone().transformDirection(car.collider.matrixWorld);
        const turn = spot.roof ? 0 : -Math.atan2(normal.x, normal.z);
        point.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        this.spin = 0;
        this.focused = spot;
        gsap.killTweensOf(this.turntable.rotation);
        gsap.to(this.turntable.rotation, { y: this.turntable.rotation.y + turn, duration: FOCUS.seconds, ease: 'power2.inOut' });
        // How far the arrows may move it: a side, from near the sill to near the roof; the roof, as long as the car is
        // along the screen (world z, as the car stands once turned).
        const box = car.collider.geometry.boundingBox!;
        const size = box.getSize(new THREE.Vector3());
        const bottom = car.collider.localToWorld(new THREE.Vector3(0, box.min.y, 0)).y;
        const top = car.collider.localToWorld(new THREE.Vector3(0, box.max.y, 0)).y;
        if (spot.roof) {
            const along = new THREE.Vector3(1, 0, 0).transformDirection(car.collider.matrixWorld);
            const across = new THREE.Vector3(0, 0, 1).transformDirection(car.collider.matrixWorld);
            const half = ((size.x / 2) * Math.abs(along.z) + (size.z / 2) * Math.abs(across.z)) * 0.75;
            this.reach = { axis: 'z', min: point.z - half, max: point.z + half };
        } else this.reach = { axis: 'y', min: bottom + 0.15, max: Math.max(bottom + 0.15, top - 0.1) };
        Object.assign(this.aim, { x: point.x, y: point.y, z: point.z, distance: this.baseDistance / FOCUS.near, tilt: spot.roof ? FOCUS.roofTilt : FOCUS.tilt });
        this.moveView({ ...this.aim });
        this.cameraIcon.visible = false;
        this.backIcon.visible = true;
    }

    /** The whole car in view again. */
    private unfocus(): void {
        this.showSpots(false);
        this.cameraIcon.visible = true;
        this.backIcon.visible = false;
        if (!this.focused) return;
        this.focused = null;
        this.moveView(this.wholeView());
    }

    private wholeView(): View {
        return { x: VIEW.target.x, y: VIEW.target.y, z: VIEW.target.z, distance: this.baseDistance, tilt: VIEW.tilt };
    }

    /** The camera eased to a view. */
    private moveView(to: View, seconds = FOCUS.seconds): void {
        gsap.killTweensOf(this.view);
        gsap.to(this.view, { ...to, duration: seconds, ease: 'power2.inOut', onUpdate: () => this.placeCamera() });
    }

    private release(): void {
        this.touch = null;
        this.sponge.lift();
    }

    // ---------------------------------------------------------------- each frame

    public update(delta: number): void {
        this.time += delta;
        // The turntable's spin dying away (when no finger's turning it).
        if (this.touch?.mode !== 'turn' && this.phase === 'cleaning' && !this.focused) {
            this.turntable.rotation.y += this.spin * delta;
            this.spin *= Math.pow(TURN.keep, delta);
        }
        this.sponge.setReach(SCRUB.radius);
        this.sponge.update(delta);
        this.car?.update();
        this.button.visible = this.phase === 'cleaning';
        this.upButton.visible = this.downButton.visible = this.button.visible && !!this.focused;
        if (this.marks.visible) this.placeSpots();
        if (this.car && this.phase === 'cleaning') {
            const clean = this.car.clean;
            this.hud.setClean(clean);
            this.hint(clean);
            if (clean >= DONE.at) void this.finishCar();
        }
        super.update(delta);
    }

    /** The first car's hints: scrub it, then turn it. */
    private hint(clean: number): void {
        if (this.hinted === 'scrub' && clean > 0.05) {
            this.hinted = 'turn';
            this.hud.setHint('');
        }
        if (this.hinted === 'turn' && clean > 0.3) {
            if (this.turned > 0.8) {
                this.hinted = 'none';
                this.hud.setHint('');
            } else this.hud.setHint('DRAG BESIDE THE CAR TO TURN IT');
        }
    }

    // ---------------------------------------------------------------- the frame

    /** How the camera sees the car (for what can be reached on it): as resize places it. */
    private carView = { fov: VIEW.fov, distance: 10, tilt: VIEW.tilt, targetY: VIEW.target.y };

    /** The camera far enough back to see the car whichever way it's turned, looking down at it a little. */
    public resize(): void {
        const camera = this.threeCamera;
        camera.fov = VIEW.fov;
        const vertical = THREE.MathUtils.degToRad(camera.fov);
        const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
        // (Portrait: the car faces the player as it comes in, so not all its length need fit across; turned, its ends may
        // go past the edges a little.)
        const length = CAR.length * VIEW.room;
        const distance = Math.max((length * VIEW.across) / 2 / Math.tan(horizontal / 2), (length * 0.55) / Math.tan(vertical / 2));
        this.baseDistance = distance;
        this.carView = { fov: camera.fov, distance, tilt: VIEW.tilt, targetY: VIEW.target.y };
        camera.updateProjectionMatrix();
        // (Close to a spot when it changed: back to the whole car, at once.)
        gsap.killTweensOf(this.view);
        this.focused = null;
        this.cameraIcon.visible = true;
        this.backIcon.visible = false;
        Object.assign(this.view, this.wholeView());
        this.placeCamera();
        const screen = Game.overlayScreenData;
        if (screen) this.zone.hitArea = new PIXI.Rectangle(screen.topLeft.x - 400, screen.topLeft.y - 400, screen.width + 800, screen.height + 800);
        const safe = Game.safeScreenData ?? screen;
        if (safe) {
            this.button.position.set(safe.topLeft.x + safe.width - 84, safe.topLeft.y + safe.height - 84);
            this.downButton.position.set(this.button.x, this.button.y - 116);
            this.upButton.position.set(this.button.x, this.button.y - 216);
        }
        this.hud.reposition();
    }

    /** The camera where the view says: looking at its point, from its distance, down at its tilt. */
    private placeCamera(): void {
        const v = this.view;
        const tilt = THREE.MathUtils.degToRad(v.tilt);
        this.threeCamera.position.set(v.x, v.y + Math.sin(tilt) * v.distance, v.z + Math.cos(tilt) * v.distance);
        this.threeCamera.lookAt(v.x, v.y, v.z);
    }

    public destroy(): void {
        window.removeEventListener('pointerup', this.onUp, true);
        window.removeEventListener('pointercancel', this.onUp, true);
        this.zone.destroy();
        this.hud.destroy();
        this.marks.destroy({ children: true });
        this.button.destroy({ children: true });
        this.upButton.destroy({ children: true });
        this.downButton.destroy({ children: true });
        gsap.killTweensOf([this.view, this.door.position, this.turntable.rotation]);
        this.car?.dispose();
        this.sponge.dispose();
        super.destroy();
    }
}
