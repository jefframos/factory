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
import { BRUSH, CAR, CRUST, DirtyCar, LOOK, PARTS, SMOOTH, STUFF, WELL, partDoneAt } from '../car/DirtyCar';
import { BURST, Burst } from '../car/Burst';
import { CarMap, MAP } from '../ui/CarMap';
import { FOAM, PADS, SPONGE, Sponge } from '../car/Sponge';
import { WASHER, Washer } from '../car/Washer';
import { PUDDLE, WetFloor } from '../car/WetFloor';
import { JOBS_DEBUG, PAINTS, TOOLS, TOOL_INFO, jobsFor, newToolFor, toolsFor, type Jobs, type Layer, type Tool } from '../data/CarJobs';
import { CheckList } from '../ui/CheckList';
import { DetailPanel, type Stripe } from '../ui/DetailPanel';
import { ToolBar } from '../ui/ToolBar';
import { CleanProgress } from '../data/CleanProgress';
import { CleanHud } from '../ui/CleanHud';
import { sprite } from '../ui/parts';

/** The cars, in turn (tools/build-cars.mjs: City2's Car_01 to Car_45). */
const CARS = Array.from({ length: 45 }, (_, i) => `car-${String(i + 1).padStart(2, '0')}`);
const CAR_MODELS = './clean/models/cars/';
/**
 * In through the door at the back and out the same way: where it waits outside (z), how long each way (s); parked, the
 * turntable turns it this far (degrees: a three-quarter view) over this long (s).
 */
const DRIVE = { from: -15, inSeconds: 2.6, outSeconds: 2, parkTurn: 25, parkSeconds: 0.9 };
/** The roll-up door in the back wall: where the wall is (z), the opening's size, how long it takes to roll (s). */
const DOOR = { z: -5, width: 3.2, height: 2.5, seconds: 0.8 };
/** The camera button's spots: times closer, looking down at a side / the roof (deg), how long the move takes (s). */
const FOCUS = { near: 2.4, tilt: 16, roofTilt: 62, seconds: 0.55, step: 0.3, stepSeconds: 0.3, stepTilt: 12, stepYaw: 14, mostYaw: 70 };
/** Close to a spot, dragging off the car: degrees a pixel, how far round (each way), lowest and highest tilt (deg). */
const ORBIT = { perPixel: 0.3, yaw: 85, lowest: -5, highest: 80 };
/** The zoom buttons: a tap's step (times as far), the nearest and furthest (times the view's own), how long it eases (s). */
const ZOOM = { step: 0.8, near: 0.35, far: 1.2, seconds: 0.3 };
/** The sponge's reach (world units), and how much dirt a unit rubbed takes off at its middle. */
const SCRUB = { radius: 0.2, rate: 2.4, most: 0.5 };
/** The other tools: their reach (world units) and how much they do (the washer: a second held; the others: a unit rubbed). */
const TOOL = {
    washer: { radius: 0.2, rate: 4 }, cloth: { radius: 0.24, rate: 2.6 }, wax: { radius: 0.24, rate: 1.7 }, spray: { radius: 0.24, rate: 3 },
    /** A detail's size (half across, world units). */
    detail: { radius: 0.22, rate: 0 },
};
/** Something in the way of the tool in hand: the tool that's needed is called for (at most this often, s). */
const BLOCKED = { every: 2.2 };
/** Clean enough: the rest washes off (s), and a moment shining before it goes. */
const DONE = { at: 0.96, wash: 0.7, shine: 0.9 };
/**
 * The turntable: radians a pixel dragged, how its spin dies away (a second's share kept); let go after the finger's been
 * still this long (s), or slower than `flick` (radians a second), it just stops (only a quick flick keeps it turning).
 */
const TURN = { perPixel: 0.011, keep: 0.04, still: 0.08, flick: 3 };
/** Cash: a part of a car done, and the whole car. */
const CASH = { part: 5, car: 20 };
/** What's left of the job in hand shows up (pulsing) once it's this far done, this strongly. */
const REVEAL = { from: 0.75, strength: 0.85, always: false };
/** The camera: its field, how high it looks from (degrees), the room kept round the car, where it looks. */
const VIEW = { fov: 40, tilt: 26, room: 1.25, across: 0.8, target: new THREE.Vector3(0, 0.55, 0) };
/** The garage's reflection: the cube's size (pixels a side), and how high it's seen from. */
const MIRROR = { size: 128, height: 1.1 };
const COLORS = {
    background: 0x2b3846, floor: '#56606c', grout: '#454e59', wall: 0xd9e2ea, trim: 0x35c7ff, table: 0x3a424d, rim: 0xffc21f,
    door: '#c9d2db', slat: '#98a3b0', frame: 0xffc21f, outside: 0x3b4048, sky: 0xbfe3ff,
};

type Phase = 'waiting' | 'entering' | 'cleaning' | 'finishing' | 'styling' | 'leaving';
/** Debug (Progression): a car brought for a test: its jobs, what's already done when it parks, the tool in hand, every tool. */
type TestCar = { jobs: Jobs; done: Layer[]; tool: Tool };
/** Debug (Progression): these tools do the whole car in one touch (one full pass; what's in the way still in the way). */
const WHOLE: Record<Tool, boolean> = { sponge: false, washer: false, cloth: false, wax: false, spray: false, detail: false };
/** A spot the camera button can get close to (the car's own frame: front +x): where, which way it faces. */
type Spot = { local: THREE.Vector3; normal: THREE.Vector3; roof: boolean };
/** Where the camera looks, from how far, looking down how much and from how far round to the right (deg). */
type View = { x: number; y: number; z: number; distance: number; tilt: number; yaw: number };

/** Whether a car needs this tool (the detailing: always there to use). */
const needs = (car: DirtyCar, tool: Tool): boolean => {
    const layer = TOOL_INFO[tool].layer;
    return layer ? car.has(layer) : true;
};

/** An angle brought into -pi..pi. */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));


export default class CleanScene extends ThreeScene {
    /** The first car's in (the loading screen waits for it). */
    public readonly ready: Promise<void>;
    private markReady!: () => void;
    private readonly hud = new CleanHud();
    private readonly zone = new PIXI.Container();
    private readonly turntable = new THREE.Group();
    /** The pads rubbed on the car (the tool in hand's), and the power washer. */
    private readonly pads = { sponge: new Sponge(PADS.sponge), cloth: new Sponge(PADS.cloth), wax: new Sponge(PADS.wax) };
    private readonly washer = new Washer();
    /** The paint gun (held like the washer: it sprays the new colour as long as it's held). */
    private readonly sprayer = new Washer({ body: 0xe5e7eb, jet: 0xd8242a, drop: 0xd8242a });
    /** The paint and detail panel (over the toolbar with the paint gun or the detail tool in hand), its colour, the stripes on. */
    private readonly detailPanel = new DetailPanel({
        color: (color) => this.setPaintColor(color),
        shape: () => undefined,
        stripe: (kind) => this.toggleStripe(kind),
        undo: () => this.car?.undoDecal(),
    });
    private paintColor = PAINTS[0];
    private readonly stripes: Record<Stripe, number | null> = { racing: null, side: null };
    /** Done, being styled: the button that sends it off, and what it's waiting on. */
    private readonly goButton = new PIXI.Container();
    private go: (() => void) | null = null;
    private tool: Tool = 'sponge';
    private readonly toolbar = new ToolBar((tool) => this.pickTool(tool));
    /** What this car needs, as a list (top left): tapping a line takes up its tool. */
    private readonly checklist = new CheckList(
        (tool) => this.pickTool(tool),
        () => this.callFinish(),
    );
    /** A tool this car brings for the first time: its hint shows till its job's under way. */
    private teaching: Tool | null = null;
    private toastAt = -10;
    /** The tools on the toolbar now. */
    private tools: Tool[] = ['sponge'];
    private readonly raycaster = new THREE.Raycaster();
    private readonly pointer = new THREE.Vector2();
    private car?: DirtyCar;
    private phase: Phase = 'waiting';
    private next?: Promise<THREE.Object3D>;
    /** The finger: which, scrubbing the car or turning the table, its last spot. */
    private touch: { id: number; mode: 'scrub' | 'turn' | 'orbit'; x: number; y: number; sx: number; sy: number; last?: THREE.Vector3; movedAt?: number } | null = null;
    /** The car's parts, seen from above (top right): tapping one takes the camera to it. */
    private readonly map = new CarMap((part) => this.focusOn(this.spotForPart(part)));
    /** Sparkles over a part when it's done. */
    private readonly burst = new Burst();
    /** The camera now (tweened between the whole car and a spot), how far back the whole car needs it. */
    private readonly view: View = { x: VIEW.target.x, y: VIEW.target.y, z: VIEW.target.z, distance: 10, tilt: VIEW.tilt, yaw: 0 };
    /** The zoom buttons' zoom (times the view's distance), and the buttons. */
    private readonly lens = { zoom: 1 };
    private readonly zoomIn = new PIXI.Container();
    private readonly zoomOut = new PIXI.Container();
    /** Water on the floor, where the washer's sprayed off the car. */
    private readonly wetFloor = new WetFloor();
    private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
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
    private readonly leftButton = new PIXI.Container();
    private readonly rightButton = new PIXI.Container();
    private reach: { axis: 'y' | 'z'; min: number; max: number } | null = null;
    /** How far the side arrows may move it (world x). */
    private side: { min: number; max: number } | null = null;
    /** Where the camera's headed, close to a spot (the arrows move it). */
    private readonly aim: View = { x: 0, y: 0, z: 0, distance: 1, tilt: 0, yaw: 0 };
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
        this.threeScene.add(this.turntable, this.washer.group, this.washer.sprayMesh, this.sprayer.group, this.sprayer.sprayMesh);
        for (const pad of Object.values(this.pads)) this.threeScene.add(pad.group, pad.foamMesh);
        // Input: everything under the HUD.
        this.zone.eventMode = 'static';
        this.zone.on('pointerdown', this.onDown, this);
        this.zone.on('globalpointermove', this.onMove, this);
        window.addEventListener('pointerup', this.onUp, true);
        window.addEventListener('pointercancel', this.onUp, true);
        this.buildButton();
        this.threeScene.add(this.burst.mesh);
        this.game.uiLayer.addChild(this.zone, this.hud, this.checklist, this.map, this.toolbar, this.marks, this.button, this.upButton, this.downButton, this.leftButton, this.rightButton, this.zoomIn, this.zoomOut, this.detailPanel, this.goButton);
        this.buildGoButton();
        this.detailPanel.visible = false;
        this.threeScene.add(this.wetFloor.mesh);
        this.hud.setCash(CleanProgress.cash);
        this.hud.setCar(CleanProgress.cars + 1);
        this.resize();
        this.buildDebug();
        this.buildProgression();
        void this.bringCar();
    }

    /**
     * Debug (?debug=1): Tuning, every number that makes the cleaning feel as it does, changed as it's played (kept in the
     * browser); COPY gives them all. The car's shape (smoothing, detail) comes with the next car, or Rebuild car.
     */
    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Tuning', { id: 'clean.tuning' });
        panel.button('COPY (all of it)', () => {
            const text = JSON.stringify({ SCRUB, DONE, TURN, DRIVE, DOOR, FOCUS, VIEW: { fov: VIEW.fov, tilt: VIEW.tilt, room: VIEW.room, across: VIEW.across }, LOOK, STUFF, SMOOTH, CAR, FOAM, SPONGE, TOOL, WASHER, CRUST, CASH, REVEAL, BURST, WELL }, null, 2);
            console.log('[Tuning]', text);
            void navigator.clipboard?.writeText(text).catch(() => undefined);
        });
        panel.buttons([
            { label: 'Skip car', action: () => (this.phase === 'styling' ? this.go?.() : void this.finishCar()) },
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
        const tools = panel.folder('Tools');
        tools.toggle(JOBS_DEBUG, 'all', { id: 'jobs-all', label: 'Every job on every car (next car)' });
        tools.number(TOOL.washer, 'radius', { id: 'washer-radius', label: 'Washer: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(BRUSH.washer!, 'caked', { id: 'washer-spot-crust', label: 'Washer: spot on crust (share of reach)', min: 0.05, max: 1, step: 0.01 });
        tools.number(BRUSH.washer!, 'dirt', { id: 'washer-spot-dirt', label: 'Washer: spot on dirt (share of reach)', min: 0.05, max: 1, step: 0.01 });
        tools.number(TOOL.washer, 'rate', { id: 'washer-rate', label: 'Washer: strength (a second)', min: 0.2, max: 6, step: 0.1 });
        tools.number(TOOL.cloth, 'radius', { id: 'cloth-radius', label: 'Glass cloth: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.cloth, 'rate', { id: 'cloth-rate', label: 'Glass cloth: strength', min: 0.3, max: 8, step: 0.1 });
        tools.number(TOOL.wax, 'radius', { id: 'wax-radius', label: 'Wax: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.wax, 'rate', { id: 'wax-rate', label: 'Wax: strength', min: 0.3, max: 8, step: 0.1 });
        tools.number(TOOL.spray, 'radius', { id: 'spray-radius', label: 'Paint gun: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.spray, 'rate', { id: 'spray-rate', label: 'Paint gun: strength (a second)', min: 0.3, max: 10, step: 0.1 });
        tools.number(BRUSH.spray!, 'coat', { id: 'spray-spot', label: 'Paint gun: spot (share of reach)', min: 0.1, max: 1, step: 0.01 });
        tools.number(WASHER, 'perSecond', { id: 'washer-spray', label: 'Washer: spray drops a second', min: 0, max: 300, step: 5 });
        tools.number(CRUST, 'over', { id: 'crust-over', label: 'Crust: less of it (next car)', min: 0.3, max: 1.2, step: 0.01 });
        tools.number(CRUST, 'low', { id: 'crust-low', label: 'Crust: low down (next car)', min: 0, max: 1.5, step: 0.01 });
        tools.number(WELL, 'reach', { id: 'well-reach', label: 'Wheel arch: how far round the wheel (next car)', min: 1, max: 2.5, step: 0.05 });
        tools.number(WELL, 'side', { id: 'well-side', label: 'Wheel arch: how far in (next car)', min: 0.3, max: 3, step: 0.05 });
        tools.number(WELL, 'facing', { id: 'well-facing', label: 'Wheel arch: facing the wheel at least (next car)', min: -1, max: 1, step: 0.05 });
        const looks = panel.folder('Crust, grime, wax look');
        looks.color(LOOK, 'crustLight', { id: 'crust-light', label: 'Crust colour' });
        looks.color(LOOK, 'crustDark', { id: 'crust-dark', label: 'Crust colour, dark' });
        looks.number(LOOK, 'crustScale', { id: 'crust-scale', label: 'Crust grain', min: 2, max: 40, step: 0.5 });
        looks.number(LOOK, 'crustCracks', { id: 'crust-cracks', label: 'Crust cracks', min: 0, max: 1, step: 0.01 });
        looks.color(LOOK, 'grime', { id: 'grime-color', label: 'Grime colour' });
        looks.number(LOOK, 'grimeAmount', { id: 'grime-amount', label: 'Grime: thick', min: 0, max: 1, step: 0.01 });
        looks.number(LOOK, 'grimeScale', { id: 'grime-scale', label: 'Grime: spots', min: 1, max: 30, step: 0.5 });
        looks.number(LOOK, 'waxRefl', { id: 'wax-refl', label: 'Waxed: mirrors', min: 0, max: 1, step: 0.01 });
        looks.number(LOOK, 'waxSpec', { id: 'wax-spec', label: 'Waxed: highlight', min: 0, max: 4, step: 0.05 });
        looks.number(LOOK, 'waxDull', { id: 'wax-dull', label: 'Unwaxed: duller', min: 0, max: 1, step: 0.01 });
        looks.number(LOOK, 'waxHaze', { id: 'wax-haze', label: 'Wax haze while rubbing', min: 0, max: 1, step: 0.01 });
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
        play.number(TURN, 'flick', { id: 'turn-flick', label: 'Keeps turning only if faster than (rad/s)', min: 0, max: 15, step: 0.1 });
        play.number(TURN, 'still', { id: 'turn-still', label: 'Held still this long: stops (s)', min: 0.02, max: 0.4, step: 0.01 });
        play.number(REVEAL, 'from', { id: 'reveal-from', label: 'What is left glows from (share done)', min: 0, max: 1, step: 0.01 });
        play.number(REVEAL, 'strength', { id: 'reveal-strength', label: 'What is left: glow', min: 0, max: 2, step: 0.05 });
        play.toggle(REVEAL, 'always', { id: 'reveal-always', label: 'What is left always glows' });
        play.number(CASH, 'part', { id: 'cash-part', label: 'Cash: a part done', min: 0, max: 100, step: 1 });
        play.number(CASH, 'car', { id: 'cash-car', label: 'Cash: a car done', min: 0, max: 500, step: 1 });
        play.number(DONE, 'at', { id: 'done-at', label: 'Done at (share clean)', min: 0.5, max: 1, step: 0.005 });
        play.number(DONE, 'wash', { id: 'done-wash', label: 'Last of it washed off in (s)', min: 0.1, max: 3, step: 0.05 });
        play.number(DRIVE, 'inSeconds', { id: 'drive-in', label: 'Drives in (s)', min: 0.5, max: 6, step: 0.1 });
        play.number(DRIVE, 'parkTurn', { id: 'drive-park-turn', label: 'Parked: turned (deg)', min: -60, max: 60, step: 1 });
        play.number(DRIVE, 'outSeconds', { id: 'drive-out', label: 'Drives out (s)', min: 0.5, max: 6, step: 0.1 });
        play.number(DOOR, 'seconds', { id: 'door-seconds', label: 'Door rolls in (s)', min: 0.2, max: 3, step: 0.05 });
        const focus = panel.folder('Camera button (spots)');
        focus.number(FOCUS, 'near', { id: 'focus-near', label: 'Closer (times)', min: 1.2, max: 5, step: 0.1 });
        focus.number(FOCUS, 'tilt', { id: 'focus-tilt', label: 'Looking down at a side (deg)', min: 0, max: 60, step: 1 });
        focus.number(FOCUS, 'roofTilt', { id: 'focus-roof', label: 'Looking down at the roof (deg)', min: 30, max: 89, step: 1 });
        focus.number(FOCUS, 'seconds', { id: 'focus-seconds', label: 'Moves in (s)', min: 0.1, max: 2, step: 0.05 });
        focus.number(FOCUS, 'step', { id: 'focus-step', label: 'Up / down: a tap moves', min: 0.05, max: 1, step: 0.01 });
        focus.number(FOCUS, 'stepYaw', { id: 'focus-step-yaw', label: 'Left / right: a tap turns (deg)', min: 0, max: 40, step: 1 });
        focus.number(ZOOM, 'step', { id: 'zoom-step', label: 'Zoom: a tap (times as far)', min: 0.5, max: 0.95, step: 0.01 });
        focus.number(ZOOM, 'near', { id: 'zoom-near', label: 'Zoom: nearest', min: 0.1, max: 1, step: 0.01 });
        focus.number(PUDDLE, 'dry', { id: 'puddle-dry', label: 'Floor: dries a second', min: 0.01, max: 1, step: 0.01 });
        focus.number(PUDDLE, 'opacity', { id: 'puddle-opacity', label: 'Floor: water darkness', min: 0, max: 1, step: 0.01 });
        focus.number(ORBIT, 'perPixel', { id: 'orbit-per', label: 'Drag round a spot: deg a pixel', min: 0.05, max: 1, step: 0.01 });
        focus.number(FOCUS, 'stepTilt', { id: 'focus-step-tilt', label: 'Up / down: a tap tilts (deg)', min: 0, max: 30, step: 1 });
        focus.number(FOCUS, 'stepSeconds', { id: 'focus-step-seconds', label: 'Up / down: takes (s)', min: 0.05, max: 1, step: 0.01 });
        const view = panel.folder('Camera');
        const onChange = () => this.resize();
        view.number(VIEW, 'fov', { id: 'view-fov', label: 'Field of view', min: 20, max: 70, step: 1, onChange });
        view.number(VIEW, 'tilt', { id: 'view-tilt', label: 'Looking down (deg)', min: 0, max: 70, step: 1, onChange });
        view.number(VIEW, 'room', { id: 'view-room', label: 'Room round the car', min: 0.8, max: 2, step: 0.01, onChange });
        view.number(VIEW, 'across', { id: 'view-across', label: 'Car lengths fitted across (portrait)', min: 0.4, max: 1.5, step: 0.01, onChange });
    }

    /**
     * Debug (?debug=1): Progression, the quick way to a car to test: any car number (its tools and jobs as a player would have
     * them), a wax test (a car that wants only wax, parked clean, the wax in hand), and this car's jobs done at once.
     */
    private buildProgression(): void {
        const panel = DebugOverlay.instance.panel('Progression', { id: 'clean.progression' });
        panel.monitor('Car', () => `#${CleanProgress.cars + 1} · ${this.tools.join(', ')}`);
        panel.monitor('Jobs', () => {
            const car = this.car;
            if (!car) return '-';
            const parts = TOOLS.filter((tool) => TOOL_INFO[tool].layer && car.has(TOOL_INFO[tool].layer!)).map((tool) => `${tool} ${Math.round(car.progress(TOOL_INFO[tool].layer!) * 100)}%`);
            return parts.join(' · ');
        });
        panel.toggle(WHOLE, 'sponge', { id: 'whole-sponge', label: 'Sponge cleans the whole car in one touch' });
        panel.toggle(WHOLE, 'washer', { id: 'whole-washer', label: 'Power washer blasts the whole car in one touch' });
        panel.buttons([1, 2, 3, 4, 5].map((k) => ({
            label: `Car ${k}`,
            action: () => {
                CleanProgress.setCars(k - 1);
                this.rebuildCar();
            },
        })));
        panel.button('PAINT TEST (clean car, paint only)', () =>
            this.rebuildCar({ jobs: { caked: false, grime: false, wax: false, paint: PAINTS[Math.floor(Math.random() * PAINTS.length)] }, done: ['dirt'], tool: 'spray' }));
        panel.button('WAX TEST (clean car, wax only)', () => this.rebuildCar({ jobs: { caked: false, grime: false, wax: true }, done: ['dirt'], tool: 'wax' }));
        panel.button('All jobs, all clean but the wax', () => this.rebuildCar({ jobs: { caked: true, grime: true, wax: true }, done: ['dirt', 'caked', 'grime'], tool: 'wax' }));
        panel.button('All jobs (dirty)', () => this.rebuildCar({ jobs: { caked: true, grime: true, wax: true }, done: [], tool: 'sponge' }));
        panel.buttons([
            { label: 'Clean all but wax', action: () => this.car?.cleanOut(['dirt', 'caked', 'grime']) },
            { label: 'Finish car', action: () => void this.finishCar() },
        ]);
    }

    /** Debug: this car again (its shape as tuned now), dirty; or a car for a test. */
    private rebuildCar(test?: TestCar): void {
        const car = this.car;
        if (!car || !this.working) return;
        this.release();
        this.unfocus();
        gsap.killTweensOf(car.group.position);
        car.group.removeFromParent();
        car.dispose();
        this.car = undefined;
        this.next = undefined;
        void this.bringCar(test);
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
    private async bringCar(test?: TestCar): Promise<void> {
        const n = CleanProgress.cars;
        const model = await (this.next ?? this.loadCar(n));
        // (The one after, got while this one's cleaned.)
        this.next = this.loadCar(n + 1);
        // (Dirty only where the player can see it, worked out before it comes in: drawn from the camera all round the table.)
        const jobs = test?.jobs ?? jobsFor(n);
        const car = new DirtyCar(model.clone(true), SCRUB.radius, { renderer: SetupThree.renderer, view: this.carView }, jobs);
        // (A test car comes in with what's done for it already done.)
        if (test) car.cleanOut(test.done);
        // Its tools: those the player has (a new one popping in), the sponge in hand.
        const fresh = test ? null : newToolFor(n);
        this.tools = test ? [...TOOLS] : toolsFor(n);
        this.toolbar.setTools(this.tools, (tool) => needs(car, tool), fresh);
        this.checklist.setJobs((layer) => car.has(layer), jobs.paint);
        this.car = car;
        this.detailPanel.setRequested(jobs.paint);
        this.setPaintColor(jobs.paint ?? this.paintColor);
        this.stripes.racing = this.stripes.side = null;
        this.detailPanel.setStripes(false, false);
        this.map.reset();
        this.pickTool('sponge');
        this.placeToolbar();
        this.teaching = fresh && needs(car, fresh) && TOOL_INFO[fresh].layer ? fresh : null;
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
        this.unzoom();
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
                // A little turn for a nicer view (a finger turning it takes over).
                gsap.to(this.turntable.rotation, { y: THREE.MathUtils.degToRad(DRIVE.parkTurn), duration: DRIVE.parkSeconds, ease: 'power2.inOut' });
                if (test) {
                    // (A test: its tool in hand, no hints.)
                    this.pickTool(test.tool);
                    this.hud.setHint('');
                } else if (this.teaching) {
                    this.hud.announce(`NEW: ${TOOL_INFO[this.teaching].name}!`, 1.4);
                    this.hud.setHint(TOOL_INFO[this.teaching].hint);
                } else if (this.hinted === 'scrub') this.hud.setHint('SCRUB THE DIRT OFF!');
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
        this.teaching = null;
        this.unfocus();
        await car.finish(DONE.wash);
        this.partsDone(car, car.takeDone(true));
        this.payAt(CASH.car, car.group.getWorldPosition(new THREE.Vector3()).setY(1.2));
        this.hud.setClean(1);
        this.hud.announce('SPOTLESS!');
        CleanProgress.carDone();
        await new Promise((resolve) => gsap.delayedCall(DONE.shine, resolve));
        // Styling: paint it, detail it, as the player likes; the flag sends it off.
        if (this.tools.includes('detail') && this.car === car) {
            this.phase = 'styling';
            this.pickTool('detail');
            await new Promise<void>((resolve) => (this.go = resolve));
            if (this.car !== car) return;
            this.release();
            this.unfocus();
            this.detailPanel.visible = false;
            this.phase = 'finishing';
        }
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

    /** The garage floor under a screen point (inside: up to the back wall), if it's there. */
    private hitFloor(x: number, y: number): THREE.Vector3 | null {
        this.pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
        this.raycaster.setFromCamera(this.pointer, this.threeCamera);
        const at = this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3());
        if (!at || at.z < DOOR.z + 0.2 || Math.abs(at.x) > PUDDLE.size / 2 || at.z > PUDDLE.size / 2) return null;
        return at;
    }

    private onDown(event: PIXI.FederatedPointerEvent): void {
        if (this.touch || !this.working) return;
        // (The spots, if shown, go: the finger's for the car.)
        this.showSpots(false);
        const on = this.hitCar(event.global.x, event.global.y);
        // (Close to a spot, the table stays put.)
        // (Close to a spot, a drag off the car moves the camera round the spot instead of turning the table.)
        const mode = on ? 'scrub' : this.focused ? 'orbit' : 'turn';
        this.touch = { id: event.pointerId, mode, x: event.global.x, y: event.global.y, sx: event.global.x, sy: event.global.y };
        // (The washer sprays as long as it's held: each frame.)
        if (on && this.tool === 'detail') this.placeDecal(on);
        else if (on && !this.held) this.scrubAt(on, 0);
    }

    private onMove(event: PIXI.FederatedPointerEvent): void {
        const touch = this.touch;
        if (!touch || touch.id !== event.pointerId || !this.working) return;
        touch.sx = event.global.x;
        touch.sy = event.global.y;
        if (touch.mode === 'scrub' && (this.held || this.tool === 'detail')) return;
        if (touch.mode === 'orbit') {
            // Round the spot: across turns it, up and down tilts it (the world dragged with the finger).
            const dx = event.global.x - touch.x;
            const dy = event.global.y - touch.y;
            touch.x = event.global.x;
            touch.y = event.global.y;
            this.aim.yaw = Math.max(-ORBIT.yaw, Math.min(ORBIT.yaw, this.aim.yaw - dx * ORBIT.perPixel));
            this.aim.tilt = Math.max(ORBIT.lowest, Math.min(ORBIT.highest, this.aim.tilt + dy * ORBIT.perPixel));
            gsap.killTweensOf(this.view, 'yaw,tilt');
            this.view.yaw = this.aim.yaw;
            this.view.tilt = this.aim.tilt;
            this.placeCamera();
            return;
        }
        if (touch.mode === 'turn') {
            gsap.killTweensOf(this.turntable.rotation);
            const dx = event.global.x - touch.x;
            touch.x = event.global.x;
            this.turntable.rotation.y += dx * TURN.perPixel;
            // (How fast, from the time since the last move: smoothed.)
            const now = performance.now();
            const seconds = Math.max(1 / 240, (now - (touch.movedAt ?? now - 16)) / 1000);
            touch.movedAt = now;
            this.spin = this.spin * 0.5 + ((dx * TURN.perPixel) / seconds) * 0.5;
            this.turned += Math.abs(dx * TURN.perPixel);
            return;
        }
        const on = this.hitCar(event.global.x, event.global.y);
        if (!on) {
            touch.last = undefined;
            this.pad?.lift();
            return;
        }
        this.scrubAt(on, touch.last ? Math.min(SCRUB.most, on.point.distanceTo(touch.last)) : 0);
    }

    /** The player can work on the car: cleaning it, or styling it once it's clean. */
    private get working(): boolean {
        return this.phase === 'cleaning' || this.phase === 'styling';
    }

    /** The pad in hand (none: the washer, the paint gun, the detail tool). */
    private get pad(): Sponge | null {
        return this.tool === 'sponge' || this.tool === 'cloth' || this.tool === 'wax' ? this.pads[this.tool] : null;
    }

    /** The colour in hand (the paint gun's, the details'). */
    private setPaintColor(color: number): void {
        this.paintColor = color;
        this.detailPanel.setColor(color);
        this.sprayer.setColor(color);
        this.toolbar.setPaint(color);
        this.car?.setSprayColor(color);
    }

    /** A stripe on in the colour in hand, or off (on already in it). */
    private toggleStripe(kind: Stripe): void {
        const car = this.car;
        if (!car || !this.working) return;
        this.stripes[kind] = this.stripes[kind] === this.paintColor ? null : this.paintColor;
        car.setStripe(kind, this.stripes[kind]);
        this.detailPanel.setStripes(this.stripes.racing !== null, this.stripes.side !== null);
    }

    /** A detail put on the car there (the shape and colour in hand), with a little sparkle. */
    private placeDecal(on: { point: THREE.Vector3; normal: THREE.Vector3 }): void {
        const car = this.car!;
        const local = car.collider.worldToLocal(on.point.clone());
        const inverse = new THREE.Matrix4().copy(car.collider.matrixWorld).invert();
        const normal = on.normal.clone().transformDirection(inverse);
        car.addDecal(this.detailPanel.shapeKind, local, normal, TOOL.detail.radius, this.paintColor);
        const points = Array.from({ length: 10 }, () => on.point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)));
        this.burst.at(points);
    }

    /** The button that sends a styled car off: green, a chequered flag. */
    private buildGoButton(): void {
        const back = sprite('Button01_s_Green', 128);
        const flag = new PIXI.Graphics();
        flag.beginFill(0xffffff).drawRect(-20, -24, 5, 48).endFill();
        for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) flag.beginFill((x + y) % 2 ? 0x1b1e24 : 0xffffff).drawRect(-15 + x * 9, -24 + y * 9, 9, 9).endFill();
        flag.y = -4;
        this.goButton.addChild(back, flag);
        this.goButton.eventMode = 'static';
        this.goButton.cursor = 'pointer';
        this.goButton.visible = false;
        this.goButton.on('pointerdown', () => {
            const go = this.go;
            this.go = null;
            go?.();
        });
    }

    /** The paint and detail panel over the toolbar (smaller if it must be). */
    private placePanel(): void {
        const safe = Game.safeScreenData ?? Game.overlayScreenData;
        if (!safe) return;
        const box = this.detailPanel.getLocalBounds();
        const scale = Math.min(1, (safe.width - 24) / Math.max(1, box.width));
        this.detailPanel.scale.set(scale);
        this.detailPanel.position.set(safe.topLeft.x + safe.width / 2, this.toolbar.y - 70 * this.toolbar.scale.y - (box.height / 2) * scale - 6);
        this.goButton.position.set(safe.topLeft.x + safe.width / 2, safe.topLeft.y + 190);
    }

    /** The tool in hand if it's held on to work (the washer, the paint gun), not rubbed. */
    private get held(): Washer | null {
        return this.tool === 'washer' ? this.washer : this.tool === 'spray' ? this.sprayer : null;
    }

    /** The tool in hand's reach and strength. */
    private reachOf(tool: Tool): { radius: number; rate: number } {
        return tool === 'sponge' ? SCRUB : TOOL[tool];
    }

    /** The pad in hand on the car there, rubbed `moved` (world units) since the last. */
    private scrubAt(on: { point: THREE.Vector3; normal: THREE.Vector3 }, moved: number): void {
        this.pad?.place(on.point, on.normal, moved);
        if (this.touch) this.touch.last = on.point;
        if (moved <= 0) return;
        this.workAt(on, moved * this.reachOf(this.tool).rate);
    }

    /** The tool in hand at work on the car there, `amount` of it; what's in the way said. */
    private workAt(on: { point: THREE.Vector3; normal: THREE.Vector3 }, amount: number): void {
        const car = this.car!;
        if (WHOLE[this.tool]) {
            car.workAll(this.tool);
            return;
        }
        const local = car.collider.worldToLocal(on.point.clone());
        const inverse = new THREE.Matrix4().copy(car.collider.matrixWorld).invert();
        const normal = on.normal.clone().transformDirection(inverse);
        const { gained, blocked } = car.work(this.tool, local, normal, this.reachOf(this.tool).radius, amount);
        if (gained <= 1e-6 && blocked > 0 && this.time - this.toastAt > BLOCKED.every) {
            this.toastAt = this.time;
            this.toolbar.callFor(this.neededFor(this.tool));
        }
    }

    /** What's needed first where this tool's held up: crust (the washer), else dirt (the sponge). */
    private neededFor(tool: Tool): Tool {
        const car = this.car;
        if (tool === 'sponge' || !car) return 'washer';
        return car.has('caked') && car.progress('caked') < DONE.at ? 'washer' : 'sponge';
    }

    /** A tool in hand (the toolbar). */
    private pickTool(tool: Tool): void {
        if (tool === this.tool && this.toolbar) {
            this.toolbar.select(tool);
            return;
        }
        this.release();
        this.tool = tool;
        this.toolbar.select(tool);
        // The paint gun and the detail tool: the panel (just the colours for the gun).
        this.detailPanel.visible = tool === 'spray' || tool === 'detail';
        this.detailPanel.setMode(tool === 'detail' ? 'detail' : 'paint');
        this.placePanel();
    }

    /** The wash done: the first finisher this car needs is called for. */
    private callFinish(): void {
        const car = this.car;
        if (!car) return;
        const tool = car.has('grime') ? 'cloth' : car.has('bare') ? 'wax' : car.has('coat') ? 'spray' : null;
        if (tool) this.toolbar.callFor(tool);
    }

    /** The toolbar at the foot, beside the camera button (smaller if it must be). */
    private placeToolbar(): void {
        const safe = Game.safeScreenData ?? Game.overlayScreenData;
        if (!safe) return;
        const room = safe.width - 190;
        this.toolbar.scale.set(Math.min(1, room / Math.max(1, this.toolbar.across)));
        this.toolbar.position.set(safe.topLeft.x + 16 + room / 2, safe.topLeft.y + safe.height - 84);
    }

    private readonly onUp = (event: PointerEvent): void => {
        const touch = this.touch;
        if (!touch || event.pointerId !== touch.id) return;
        // Let go of the table: still, or slow, it just stops; only a quick flick keeps it going.
        if (touch.mode === 'turn') {
            const still = touch.movedAt === undefined || (performance.now() - touch.movedAt) / 1000 > TURN.still;
            if (still || Math.abs(this.spin) < TURN.flick) this.spin = 0;
        }
        this.release();
    };

    /** A part done (each): it flashes on the car and the map, sparkles, and pays. */
    private partsDone(car: DirtyCar, parts: number[]): void {
        for (const part of parts) {
            this.map.flash(part);
            this.burst.at(car.partPoints(part, 26));
            this.payAt(CASH.part, car.partMiddleWorld(part));
        }
    }

    /** Cash paid, its coin popping up where `world` is on screen. */
    private payAt(amount: number, world: THREE.Vector3): void {
        if (amount <= 0) return;
        CleanProgress.pay(amount);
        this.threeCamera.updateMatrixWorld();
        const ndc = world.clone().project(this.threeCamera);
        const at = this.hud.toLocal(new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight));
        this.hud.pay(amount, at, CleanProgress.cash);
    }

    /** Where the camera goes for a part on the map: its middle, from its side (the top from above). */
    private spotForPart(part: number): Spot | undefined {
        const car = this.car;
        if (!car) return undefined;
        const geometry = car.collider.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const middle = car.partMiddleLocal(part);
        const name = PARTS[part];
        if (name === 'front') return { local: new THREE.Vector3(box.max.x, middle.y, middle.z), normal: new THREE.Vector3(1, 0, 0), roof: false };
        if (name === 'back') return { local: new THREE.Vector3(box.min.x, middle.y, middle.z), normal: new THREE.Vector3(-1, 0, 0), roof: false };
        if (name === 'top') return { local: new THREE.Vector3(middle.x, box.max.y, middle.z), normal: new THREE.Vector3(0, 1, 0), roof: true };
        // The sides and the wheels: from their side (right is +z).
        const right = name === 'right' || name === 'wheelFR' || name === 'wheelBR';
        return { local: new THREE.Vector3(middle.x, middle.y, right ? box.max.z : box.min.z), normal: new THREE.Vector3(0, 0, right ? 1 : -1), roof: false };
    }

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
            if (!this.working) return;
            if (this.focused) this.unfocus();
            else this.showSpots(!this.marks.visible);
        });
        this.marks.visible = false;
        // Up, down, left, right (close to a spot): arrows above it, a cross.
        const arrows: [PIXI.Container, number, () => void][] = [
            [this.upButton, 0, () => this.nudge(1)],
            [this.downButton, Math.PI, () => this.nudge(-1)],
            [this.leftButton, -Math.PI / 2, () => this.nudgeSide(-1)],
            [this.rightButton, Math.PI / 2, () => this.nudgeSide(1)],
        ];
        // Zoom in and out: magnifying glasses, a plus and a minus.
        for (const [button, sign] of [[this.zoomIn, 1], [this.zoomOut, -1]] as const) {
            const glass = new PIXI.Graphics();
            glass.lineStyle(6, 0xffffff).drawCircle(-5, -5, 15).moveTo(6, 6).lineTo(18, 18);
            glass.moveTo(-13, -5).lineTo(3, -5);
            if (sign > 0) glass.moveTo(-5, -13).lineTo(-5, 3);
            glass.y = -3;
            button.addChild(sprite('Button01_s_Blue', 88), glass);
            button.eventMode = 'static';
            button.cursor = 'pointer';
            button.visible = false;
            button.on('pointerdown', () => {
                gsap.fromTo(button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                this.zoomBy(sign);
            });
        }
        for (const [button, angle, act] of arrows) {
            const arrow = new PIXI.Graphics();
            arrow.beginFill(0xffffff).drawPolygon([-16, 9, 16, 9, 0, -11]).endFill();
            arrow.rotation = angle;
            arrow.y = -3;
            button.addChild(sprite('Button01_s_Green', 88), arrow);
            button.eventMode = 'static';
            button.cursor = 'pointer';
            button.visible = false;
            button.on('pointerdown', () => {
                gsap.fromTo(button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                act();
            });
        }
    }

    /** The zoom buttons: nearer (1) or further (-1), a step, eased. */
    private zoomBy(sign: 1 | -1): void {
        if (!this.working) return;
        const to = Math.max(ZOOM.near, Math.min(ZOOM.far, this.lens.zoom * (sign > 0 ? ZOOM.step : 1 / ZOOM.step)));
        gsap.killTweensOf(this.lens);
        gsap.to(this.lens, { zoom: to, duration: ZOOM.seconds, ease: 'power2.out', onUpdate: () => this.placeCamera() });
    }

    /** The zoom back to as it was. */
    private unzoom(): void {
        gsap.killTweensOf(this.lens);
        gsap.to(this.lens, { zoom: 1, duration: FOCUS.seconds, ease: 'power2.inOut', onUpdate: () => this.placeCamera() });
    }

    /** Close to a spot: the camera a step to the side (screen left or right) and turned with it, kept on the car. */
    private nudgeSide(dir: 1 | -1): void {
        const side = this.side;
        if (!this.focused || !side || !this.working) return;
        const was = this.aim.x;
        this.aim.x = Math.max(side.min, Math.min(side.max, was + dir * FOCUS.step));
        // (And turned to look back along it, as far as it moved: round its corners.)
        const moved = (this.aim.x - was) / FOCUS.step;
        this.aim.yaw = Math.max(-FOCUS.mostYaw, Math.min(FOCUS.mostYaw, this.aim.yaw + moved * FOCUS.stepYaw));
        this.moveView({ ...this.aim }, FOCUS.stepSeconds);
    }

    /** Close to a spot: the camera a step up or down (on the roof: further along the car or nearer), kept on the car. */
    private nudge(dir: 1 | -1): void {
        const reach = this.reach;
        if (!this.focused || !reach || !this.working) return;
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
        if (!car || !spot || !this.working) return;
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
        // How far it may go to the side: as wide as the car is across the screen once turned (world x).
        {
            const y = new THREE.Vector3(0, 1, 0);
            const along = new THREE.Vector3(1, 0, 0).transformDirection(car.collider.matrixWorld).applyAxisAngle(y, turn);
            const across = new THREE.Vector3(0, 0, 1).transformDirection(car.collider.matrixWorld).applyAxisAngle(y, turn);
            const centre = car.collider.localToWorld(box.getCenter(new THREE.Vector3())).applyAxisAngle(y, turn);
            const half = ((size.x / 2) * Math.abs(along.x) + (size.z / 2) * Math.abs(across.x)) * 0.85;
            this.side = { min: Math.min(point.x, centre.x - half), max: Math.max(point.x, centre.x + half) };
        }
        Object.assign(this.aim, { x: point.x, y: point.y, z: point.z, distance: this.baseDistance / FOCUS.near, tilt: spot.roof ? FOCUS.roofTilt : FOCUS.tilt, yaw: 0 });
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
        return { x: VIEW.target.x, y: VIEW.target.y, z: VIEW.target.z, distance: this.baseDistance, tilt: VIEW.tilt, yaw: 0 };
    }

    /** The camera eased to a view. */
    private moveView(to: View, seconds = FOCUS.seconds): void {
        gsap.killTweensOf(this.view);
        gsap.to(this.view, { ...to, duration: seconds, ease: 'power2.inOut', onUpdate: () => this.placeCamera() });
    }

    private release(): void {
        this.touch = null;
        for (const pad of Object.values(this.pads)) pad.lift();
        this.washer.stop();
        this.sprayer.stop();
    }

    // ---------------------------------------------------------------- each frame

    public update(delta: number): void {
        this.time += delta;
        // The turntable's spin dying away (when no finger's turning it).
        if (this.touch?.mode !== 'turn' && this.working && !this.focused) {
            this.turntable.rotation.y += this.spin * delta;
            this.spin *= Math.pow(TURN.keep, delta);
        }
        // The washer: spraying where the finger is, as long as it's held.
        const touch = this.touch;
        const held = this.held;
        if (touch?.mode === 'scrub' && held && this.car && this.working) {
            const on = this.hitCar(touch.sx, touch.sy);
            // (Only water goes on the floor.)
            const ground = on || held !== this.washer ? null : this.hitFloor(touch.sx, touch.sy);
            if (on) {
                held.aim(on.point, on.normal, this.threeCamera.position);
                this.workAt(on, this.reachOf(this.tool).rate * delta);
            } else if (ground) {
                // Off the car: still spraying, the floor wet where it lands.
                held.aim(ground, this.floor.normal, this.threeCamera.position);
                this.wetFloor.spray(ground, delta);
            } else held.idle();
        }
        this.wetFloor.update(delta);
        this.pads.sponge.setReach(SCRUB.radius);
        this.pads.cloth.setReach(TOOL.cloth.radius);
        this.pads.wax.setReach(TOOL.wax.radius);
        for (const pad of Object.values(this.pads)) pad.update(delta, this.threeCamera.quaternion);
        this.washer.update(delta);
        this.sprayer.update(delta);
        this.car?.update();
        this.toolbar.visible = this.working || this.phase === 'entering';
        this.checklist.visible = this.toolbar.visible || this.phase === 'finishing';
        this.goButton.visible = this.phase === 'styling';
        if (this.goButton.visible) this.goButton.scale.set(1 + Math.sin(this.time * 5) * 0.05);
        if (this.car && this.checklist.visible) {
            const car = this.car;
            this.checklist.update(delta, (layer) => (this.phase !== 'cleaning' ? 1 : car.progress(layer)));
        }
        if (this.car) for (const tool of this.tools) {
            const layer = TOOL_INFO[tool].layer;
            this.toolbar.setDone(tool, !!layer && this.car.has(layer) && this.car.progress(layer) >= DONE.at);
        }
        // A new tool's hint, till its job's under way.
        if (this.teaching && this.car && this.car.progress(TOOL_INFO[this.teaching].layer!) > 0.35) {
            this.teaching = null;
            this.hud.setHint('');
        }
        this.button.visible = this.working;
        this.upButton.visible = this.downButton.visible = this.leftButton.visible = this.rightButton.visible = this.button.visible && !!this.focused;
        this.zoomIn.visible = this.zoomOut.visible = this.button.visible;
        // The parts: the map, those done flashing and paying; what's left of the job in hand glowing near the end.
        this.map.visible = this.checklist.visible;
        if (this.car && this.phase === 'cleaning') {
            const car = this.car;
            this.map.update(delta, (part) => car.partProgress(part), (part) => car.partHas(part), partDoneAt);
            this.partsDone(car, car.takeDone());
            const layer = TOOL_INFO[this.tool].layer;
            const glow = !!layer && car.has(layer) && (REVEAL.always || car.progress(layer) >= REVEAL.from);
            car.reveal(layer, glow ? REVEAL.strength : 0);
        } else this.car?.reveal(null, 0);
        this.burst.update(delta, this.threeCamera.quaternion);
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
        if (this.teaching) return;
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
            // (Zoom: a column above the camera button. The arrows: a cross to its left.)
            this.zoomIn.position.set(this.button.x, this.button.y - 206);
            this.zoomOut.position.set(this.button.x, this.button.y - 112);
            const cx = this.button.x - 196;
            const cy = this.button.y - 206;
            this.upButton.position.set(cx, cy - 92);
            this.downButton.position.set(cx, cy + 92);
            this.leftButton.position.set(cx - 92, cy);
            this.rightButton.position.set(cx + 92, cy);
            const mapScale = Math.min(1, (safe.width * 0.3) / MAP.width);
            this.map.scale.set(mapScale);
            this.map.position.set(safe.topLeft.x + safe.width - 14 - (MAP.width / 2) * mapScale, safe.topLeft.y + 84 + (MAP.height / 2) * mapScale);
        }
        this.placeToolbar();
        this.placePanel();
        if (safe) {
            this.checklist.scale.set(Math.min(1, (safe.width * 0.5) / 318));
            this.checklist.position.set(safe.topLeft.x + 14, safe.topLeft.y + 128);
        }
        this.hud.reposition();
    }

    /** The camera where the view says: looking at its point, from its distance (zoomed), down at its tilt, round by its yaw. */
    private placeCamera(): void {
        const v = this.view;
        const tilt = THREE.MathUtils.degToRad(v.tilt);
        const yaw = THREE.MathUtils.degToRad(v.yaw);
        const distance = v.distance * this.lens.zoom;
        const flat = Math.cos(tilt) * distance;
        this.threeCamera.position.set(v.x + Math.sin(yaw) * flat, v.y + Math.sin(tilt) * distance, v.z + Math.cos(yaw) * flat);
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
        this.leftButton.destroy({ children: true });
        this.rightButton.destroy({ children: true });
        this.zoomIn.destroy({ children: true });
        this.detailPanel.destroy();
        this.goButton.destroy({ children: true });
        this.zoomOut.destroy({ children: true });
        gsap.killTweensOf(this.lens);
        this.wetFloor.dispose();
        this.map.destroy();
        this.burst.dispose();
        gsap.killTweensOf([this.view, this.door.position, this.turntable.rotation]);
        this.car?.dispose();
        for (const pad of Object.values(this.pads)) pad.dispose();
        this.washer.dispose();
        this.sprayer.dispose();
        this.toolbar.destroy();
        this.checklist.destroy();
        super.destroy();
    }
}
