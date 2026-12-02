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
import { BRUSH, CAR, CRUST, DirtyCar, type CarStyle, REACH, LOOK, PARTS, SMOOTH, STUFF, WELL, partDoneAt, setShine } from '../car/DirtyCar';
import { BURST, Burst } from '../car/Burst';
import { CarMap, MAP } from '../ui/CarMap';
import { FOAM, PADS, SPONGE, Sponge } from '../car/Sponge';
import { WASHER, Washer } from '../car/Washer';
import { SprayCan } from '../car/SprayCan';
import { PUDDLE, WetFloor } from '../car/WetFloor';
import { JOBS_DEBUG, PAINTS, SECTIONS, STYLE_FROM, TOOLS, TOOL_INFO, jobsFor, newToolFor, toolsFor, type Jobs, type Layer, type Tool } from '../data/CarJobs';
import { CleanAudio } from '../audio/CleanAudio';
import { openCarLibrary } from '../ui/CarLibrary';
import { CheckList } from '../ui/CheckList';
import { SettingsPanel } from '../ui/Settings';
import { Coach } from '../ui/Coach';
import { SKEW, baked, glyph, icon, slice, toolPicture } from '../ui/hudArt';
import { DetailPanel, type Stripe } from '../ui/DetailPanel';
import { ToolBar, drawIcon } from '../ui/ToolBar';
import { CleanProgress } from '../data/CleanProgress';
import { MyCars } from '../data/MyCars';
import { CarCollection } from '../data/CarCollection';
import { COMMON, FINISH_ODDS, finishFor, type Finish } from '../data/Finishes';
import { GarageWall } from '../ui/GarageWall';
import { ToolGift } from '../ui/ToolGift';
import { openMyCars } from '../ui/MyCarsList';
import { CleanHud } from '../ui/CleanHud';
import { sprite } from '../ui/parts';
import { CleanAnalytics } from '../analytics/CleanAnalytics';
import { GARAGE_LAYOUT, GaragePanel, type GarageTab } from '../ui/GaragePanel';
import type { CustomizeContent } from '../ui/CustomizePanel';
import { tabBack } from '../ui/synthKit';
import { RaceProgress, modelOf } from '../data/RaceProgress';
import { SHOP_COLORS } from '../data/Shop';

/** The cars, in turn (tools/build-cars.mjs: City2's Car_01 to Car_45). */
const CARS = Array.from({ length: 45 }, (_, i) => `car-${String(i + 1).padStart(2, '0')}`);
/** The trucks (tools/build-cars.mjs: City2's trucks): at their true size against the cars (TRUCK). */
const TRUCKS = Array.from({ length: 7 }, (_, i) => `truck-${String(i + 1).padStart(2, '0')}`);
/**
 * The trucks at their true size against the cars (not shrunk to a car's length: bigger jobs; the camera stands back for
 * them): each one's real length (City2's units), and the scale the cars come out at (a car's ~5 units: CAR.length 3.4).
 */
const TRUCK = { scale: 0.7, real: [7.29, 5.28, 7.51, 7.51, 8.91, 6.49, 7.39] };
/** Every vehicle, in the order they come: the first five cars, then a truck after every five cars (the rest at the end). */
/** The first truck comes after this many cars (the cars first: simpler to clean); then one every five. */
const TRUCK_FROM = 10;
const VEHICLES: string[] = (() => {
    const list: string[] = [];
    let truck = 0;
    CARS.forEach((car, i) => {
        list.push(car);
        if (i >= TRUCK_FROM - 1 && (i - (TRUCK_FROM - 1)) % 5 === 0 && truck < TRUCKS.length) list.push(TRUCKS[truck++]);
    });
    while (truck < TRUCKS.length) list.push(TRUCKS[truck++]);
    return list;
})();
/** A vehicle's length (a truck's is longer). */
const lengthOf = (name: string): number => {
    const truck = TRUCKS.indexOf(name);
    return truck >= 0 ? (TRUCK.real[truck] ?? 7) * TRUCK.scale : CAR.length;
};
const CAR_MODELS = './race/models/cars/';
/** What's outside the door (tools/build-world.mjs). */
const WORLD_MODELS = './race/models/world/';
/**
 * Outside: the kit's pieces scaled to the cars (a kit car's 5.91 long, ours CAR.length); a road tile's size (kit units);
 * how far from the door the road's near edge is; how far each way the road runs (tiles); the lamps' turn (radians).
 */
const WORLD = { scale: CAR.length / 5.91, tile: 15, drive: 1.6, tiles: 5, lampTurn: Math.PI / 2 };
const TILE = WORLD.tile * WORLD.scale;
/**
 * In through the door at the back and out the same way: where it waits outside (z), how long each way (s); parked, the
 * turntable turns it this far (degrees: a three-quarter view) over this long (s).
 */
/**
 * The garage's car arriving: it's there at once, dropped from a little above the turntable (on: off, it's just there),
 * how high (units), after how long (s, the door going up), how long the fall (s); then its springs: how far it sinks,
 * its nose dipping and its sides rolling (radians), how long they take to settle (s). An upgrade bounces it again, this
 * much as hard.
 */
/**
 * The garage's camera: the car's whole length across the screen and this much room besides (times), and its height in
 * the space left between the ratings (top) and the panels at the foot (a share of the car's length that must fit up and
 * down); the car's middle in the middle of that space; a tab's change eased over this long (s).
 */
export const GARAGE_VIEW = { across: 1.12, tall: 0.42, ease: 0.35 };
/** The editor's pictures of a car (snapshot): its shine (1: as it is in the garage). */
export const PHOTO = { shine: 0.25 };
export const GARAGE_DROP = { on: true, height: 1.4, delay: 0.3, fall: 0.36, squash: 0.07, pitch: 0.05, roll: 0.03, settle: 1.2, upgrade: 0.55 };
const DRIVE = { from: -15, inSeconds: 3.6, outSeconds: 3.4, parkTurn: 25, parkSeconds: 0.9, far: 34, turn: 2.6, nextAt: 0.6 };
/** The roll-up door in the back wall: where the wall is (z), the opening's size, how long it takes to roll (s). */
const DOOR = { z: -5, width: 4.2, height: 3.4, seconds: 0.8 };
/** The road (along x, outside the door): its middle, and the near lane's (the cars drive on the right: in from the left, out to the right). */
const ROAD_Z = DOOR.z - WORLD.drive - TILE / 2;
const LANE_Z = ROAD_Z + TILE * 0.125;
/** The camera button's spots: times closer, looking down at a side / the roof (deg), how long the move takes (s). */
const FOCUS = { near: 2.4, tilt: 16, roofTilt: 62, seconds: 0.55, step: 0.3, stepSeconds: 0.3, stepTilt: 12, stepYaw: 14, mostYaw: 70 };
/** Changing a picked detail: a turn's step (radians), a size step (times), its least and most size (world units). */
const DECAL_EDIT = { turn: Math.PI / 12, grow: 1.2, least: 0.08, most: 0.6 };
/** Close to a spot, dragging off the car: degrees a pixel, how far round (each way), lowest and highest tilt (deg). */
const ORBIT = { perPixel: 0.3, yaw: 85, lowest: -5, highest: 80 };
/** The zoom buttons: a tap's step (times as far), the nearest and furthest (times the view's own), how long it eases (s). */
const ZOOM = { step: 0.8, near: 0.35, far: 1.2, seconds: 0.3 };
/** The sponge's reach (world units), and how much dirt a unit rubbed takes off at its middle. */
const SCRUB = { radius: 0.2, rate: 2.4, most: 0.5 };
/** The other tools: their reach (world units) and how much they do (the washer: a second held; the others: a unit rubbed). */
const TOOL = {
    washer: { radius: 0.2, rate: 60 }, cloth: { radius: 0.24, rate: 2.6 }, wax: { radius: 0.24, rate: 1.7 }, spray: { radius: 0.24, rate: 3 },
    /** A detail's size (half across, world units). */
    detail: { radius: 0.22, rate: 0 },
    /** The paint bucket: the whole car at a tap (no reach of its own). */
    bucket: { radius: 0.3, rate: 0 },
};
/**
 * Something in the way of the tool in hand: the tool that's needed is called for (its icon where the finger is, its button
 * bounces), at most `every` s the first time, `again` s after; a soft "no" only the first time a car; and not at all once the
 * needed tool's job on this car is `enough` done (the player knows it by then).
 */
const BLOCKED = { every: 2.2, again: 4.5, enough: 0.5 };
/** Clean enough: the rest washes off (s), and a moment shining before it goes. */
const DONE = { at: 0.96, wash: 0.7, shine: 0.9, snap: 0.93 };
/**
 * The turntable: radians a pixel dragged, how its spin dies away (a second's share kept); let go after the finger's been
 * still this long (s), or slower than `flick` (radians a second), it just stops (only a quick flick keeps it turning).
 */
const TURN = { perPixel: 0.011, keep: 0.04, still: 0.08, flick: 3 };
/** Cash: a part of a car done, and the whole car. */
const CASH = { part: 5, car: 20 };
/** What's left of the job in hand shows up (pulsing) once it's this far done, this strongly. */
const REVEAL = { from: 0.75, strength: 0.85, always: false, picked: 1.8, pickedFor: 1.4, hint: 2.4, hintFor: 3 };
/** The camera: its field, how high it looks from (degrees), the room kept round the car, where it looks. */
const VIEW = { fov: 40, tilt: 26, room: 1.25, across: 0.8, target: new THREE.Vector3(0, 0.55, 0) };
/** The garage's reflection: the cube's size (pixels a side), and how high it's seen from. */
const MIRROR = { size: 128, height: 1.1 };
/**
 * The light (more contrast, as the mockup: less light all round, a warm key light, a cool light from behind for an edge):
 * the sky and ground's colours and strength, the key light's colour and strength, the back light's.
 */
const LIGHTS = { sky: '#c4d8ff', ground: '#141c29', ambient: 1.05, key: '#fff2dc', keyStrength: 2.3, back: '#6fa8ff', backStrength: 0.9 };
/**
 * The race's garage, the synthwave racer's (themeGarage): on; the background; the light (sky, ground, how much; the key
 * light and how strong; the back light and how strong); the room's colour every surface is drawn towards and how far;
 * the turntable's ring, the ceiling's neon bars, the sky outside.
 */
export const GARAGE_THEME = {
    on: true, background: 0x0b0420, sky: '#9a7cff', ground: '#1a0a2a', ambient: 0.95, key: '#ffd6f4', keyStrength: 1.9,
    back: '#00e5ff', backStrength: 1.7, room: 0x1a0b36, darken: 0.62, rim: 0xff2ec7, neonA: 0x00e5ff, neonB: 0xff2ec7, outsideSky: 0x3a0d6b,
};
const COLORS = {
    background: 0x18212f, floor: '#3a4557', grout: '#283140', wall: 0x8796ae, trim: 0x35c7ff, table: 0x262f3c, rim: 0xffc21f,
    door: '#c9d2db', slat: '#98a3b0', frame: 0xffc21f, outside: 0x9aa1aa, sky: 0x8fd0ff, drive: 0x3a3e45, grass: 0x6fb85a,
};

type Phase = 'waiting' | 'entering' | 'cleaning' | 'finishing' | 'choosing' | 'styling' | 'leaving';
/** Debug (Progression): a car brought for a test: its jobs, what's already done when it parks, the tool in hand, every tool. */
/** A car for a test: its jobs, what's done already, the tool in hand; this vehicle (not the next one's), with this look. */
type TestCar = { jobs: Jobs; done: Layer[]; tool: Tool; vehicle?: string; style?: CarStyle };
/** Debug (Progression): these tools do the whole car in one touch (one full pass; what's in the way still in the way). */
const WHOLE: Record<Tool, boolean> = { sponge: false, washer: false, cloth: false, wax: false, spray: false, detail: false, bucket: false };
/** A spot the camera button can get close to (the car's own frame: front +x): where, which way it faces. */
type Spot = { local: THREE.Vector3; normal: THREE.Vector3; roof: boolean };
/** Where the camera looks, from how far, looking down how much and from how far round to the right (deg). */
type View = { x: number; y: number; z: number; distance: number; tilt: number; yaw: number };

/** The jobs in the order they're done (the stage strip's). */
const STAGES: Tool[] = ['washer', 'sponge', 'cloth', 'wax', 'spray'];

/** The arrow buttons close to a spot (off: the drag round the spot does it). */
const ARROWS = { shown: false };

/**
 * The sounds: the rub's loudness for a unit rubbed (a frame's), the sponge's bubbles (a chance for a unit rubbed; at most
 * this often, s), what's come off to be heard (the clean gained), and how often a chunk's heard (s).
 */
const SOUND = { rub: 18, bubbles: 6, bubbleEvery: 0.09, gained: 0.0004, chunkEvery: 0.18 };

/** The first car's camera lesson: once it's been cleaned this long (s) and is this clean. */
const LESSON = { cameraAfter: 20, cameraFrom: 0.35 };

/** The paint gun's brushes: precise (draws fine lines) and wide (covers): their reach, strength, the spray's cone at the paint. */
const BRUSHES = [
    { radius: 0.09, rate: 8, cone: 0.07 },
    { radius: 0.24, rate: 3, cone: 0.17 },
];

/** A new vehicle in (a truck's longer): the camera eases back or in over this long, never a cut. */
const CAMERA_EASE = { seconds: 1.2 };

/** The colours' bar, up the left (the tasks folded away while it's up): how far down its top may start (under the buttons). */
const COLOR_BAR = { top: 150 };

/** Debug: the steps to replay from (the car, 0 first, that brings each). */
const STEPS = [
    { label: 'Washer', car: 1 },
    { label: 'Cloth + gold', car: 2 },
    { label: 'Wax', car: 3 },
    { label: 'Paint gun', car: STYLE_FROM.spray },
    { label: 'Stickers', car: STYLE_FROM.detail },
    { label: 'Free styling', car: STYLE_FROM.detail + 1 },
];

/** Clean, with the styling got: offer the brush beside the flag (on); how far apart they sit (px). */
const STYLE_CHOICE = { on: true, apart: 80, up: 110, top: 110 };

/** A new tool given as its car rolls in (its card, then into the dock): on; how far down (px) its card sits. */
const GIFT_ON = { on: true };
const GIFT_AT = 168;

/** The before/after when a car's finished: on, how long the wipe takes. */
const FLIP = { on: true, seconds: 1.6 };
/** A rare finish showing through: gleams (on) once it's this clean, then every so often (s) while it's cleaned. */
const RARE_GLEAM = { on: true, at: 0.25, every: 5 };

/** Debug: custom mode (paint and stickers on any vehicle, the styling's tools on the dock). */
const CUSTOM = { on: false };
/**
 * The race's garage: this scene with no dirt and no wash, the player's race car driven in to be painted and given details
 * (the paint gun and the detail tool only), the flag sending it back to race with its look. `onRace` gets the vehicle and
 * its look.
 */
export const GARAGE = {
    on: false,
    /** The tab it opens on (and was left on). */
    tab: 'paint' as GarageTab,
    vehicle: 'car-17',
    /** The car on show (its id: its model, or its model ~ a variation: the car shop sells those as cars of their own). */
    car: '',
    style: null as CarStyle | null,
    onRace: null as ((vehicle: string, style: CarStyle) => void) | null,
};

/** Where the TASKS and COVERAGE title tabs sit (down from the top of the safe area, under the stages). */
const PANELS_AT = 204;
/** The COVERAGE map's size, against the TASKS list's. */
const MAP_SIZE = 0.78;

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
    /** The race's garage: the ratings, the tabs (upgrades, customize), the race button. */
    private garagePanel: GaragePanel | null = null;
    /** The race garage's customizing (the dock's Paint and Stickers sections); the paint tool last taken up (the bucket or the gun). */
    private get customize(): CustomizeContent | null {
        return this.garagePanel?.customize ?? null;
    }
    private paintTool: Tool = 'bucket';
    private readonly zone = new PIXI.Container();
    private readonly turntable = new THREE.Group();
    /** The pads rubbed on the car (the tool in hand's), and the power washer. */
    private readonly pads = { sponge: new Sponge(PADS.sponge), cloth: new Sponge(PADS.cloth), wax: new Sponge(PADS.wax) };
    private readonly washer = new Washer();
    /** The paint gun (held like the washer: it sprays the new colour as long as it's held). */
    private readonly sprayer = new SprayCan();
    /** The paint and detail panel (over the toolbar with the paint gun or the detail tool in hand), its colour, the stripes on. */
    private readonly detailPanel = new DetailPanel({
        color: (color) => {
            this.setPaintColor(color);
            if (this.picked >= 0) this.car?.colorDecal(this.picked, color);
        },
        shape: () => undefined,
        stripe: (kind) => this.toggleStripe(kind),
        undo: () => this.car?.undoDecal(),
        turn: (dir) => this.car?.turnDecal(this.picked, dir * DECAL_EDIT.turn),
        size: (dir) => this.car?.sizeDecal(this.picked, dir > 0 ? DECAL_EDIT.grow : 1 / DECAL_EDIT.grow, DECAL_EDIT.least, DECAL_EDIT.most),
        remove: () => {
            this.car?.removeDecal(this.picked);
            this.pickDecal(-1);
        },
        done: () => this.pickDecal(-1),
        brush: (kind) => this.setBrush(kind),
    });
    /** The detail picked on the car to change (-1: none). */
    private picked = -1;
    private paintColor = PAINTS[0];
    private readonly stripes: Record<Stripe, number | null> = { racing: null, side: null };
    /** Done, being styled: the button that sends it off, and what it's waiting on. */
    private readonly goButton = new PIXI.Container();
    /** Clean: style it (a brush, beside the flag); what it chooses; where the two sit. */
    private readonly styleButton = new PIXI.Container();
    private styleChosen: (() => void) | null = null;
    private goAt = 0;
    private choiceY = 0;
    private styleTopY = 0;
    /** What this car needs (the sticker it asks for, its colour). */
    private carJobs: Jobs = { caked: false, grime: false, wax: false };
    /** Top left: settings (a gear). */
    private readonly settingsButton = new PIXI.Container();
    /** Under the cash: a hint (a bulb): where's left of the job in hand flashes, the camera goes to the part with most left. */
    private readonly hintButton = new PIXI.Container();
    /** The settings popup (the gear opens it): the music and the sounds. */
    private readonly settings = new SettingsPanel();
    /** The collection (top left, under the settings): the garage wall; a red dot on its button when there's something new. */
    private readonly garage = new GarageWall(VEHICLES, (name) => ModelLoaderManager.instance.loadModel(`${CAR_MODELS}${name}.glb`));
    private readonly garageButton = new PIXI.Container();
    private garageDot!: PIXI.Sprite;
    /** A new tool, given as the car that brings it rolls in (top middle), then flown into the dock. */
    private readonly gift = new ToolGift();
    /** The dock's tools shown for the section (the finish's one at a time). */
    private sectionShown = '';
    /** What's under this car's dirt; whether a rare one's shown through yet, and when it last gleamed. */
    private finish: Finish = COMMON[0];
    private revealed = false;
    private gleamedAt = 0;
    private hintAt = -10;
    private go: (() => void) | null = null;
    private tool: Tool = 'sponge';
    private readonly toolbar = new ToolBar((tool) => this.pickTool(tool, true));
    /** What this car needs, as a list (top left): tapping a line takes up its tool. */
    private readonly checklist = new CheckList(
        (tool) => this.pickTool(tool, true),
        () => this.callFinish(),
    );
    /** A tool this car brings for the first time: its hint shows till its job's under way. */
    private teaching: Tool | null = null;
    /** Its NEW card is held until the tool's section is available. */
    private giftGiven = false;
    private toastAt = -10;
    /** The vehicle in the garage: its model's name, its length (a car's, or a truck's: longer). */
    private vehicleName = VEHICLES[0];
    private vehicleLength = CAR.length;
    /** This car's new tool's hint shown yet. */
    private taught = false;
    /** A line from the selected decal to its floating confirm/delete controls. */
    private readonly editLine = new PIXI.Graphics();
    /** This car's had its soft "no" (a tool held up). */
    private warned = false;
    /** When the tool in hand was picked up (its job's places flash then). */
    private pickedAt = -10;
    /** When a bubble last popped, and a chunk came off (sounds, not too often). */
    private bubbledAt = -10;
    private chunkAt = -10;
    /** The section the dock's showing (null: none yet, this car). */
    private section: 'wash' | 'finish' | 'style' | null = null;
    /** The tools on the toolbar now. */
    private tools: Tool[] = ['sponge'];
    private readonly raycaster = new THREE.Raycaster();
    private readonly pointer = new THREE.Vector2();
    private car?: DirtyCar;
    private phase: Phase = 'waiting';
    private next?: Promise<THREE.Object3D>;
    /** The finger: which, scrubbing the car or turning the table, its last spot. */
    private touch: { id: number; mode: 'scrub' | 'turn' | 'orbit'; x: number; y: number; sx: number; sy: number; last?: THREE.Vector3; movedAt?: number; decal?: number } | null = null;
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
    /** The garage: the space the car's seen in (a share of the screen's height) and how far its middle's moved down from the screen's (units). */
    private band = { share: 1, shift: 0, shiftX: 0, across: 1 };
    private shown = { shift: 0, shiftX: 0 };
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
    /** The garage's lights (Tuning changes them as it's played). */
    private lights!: { sky: THREE.HemisphereLight; sun: THREE.DirectionalLight; back: THREE.DirectionalLight };
    /** Curved arrows on the floor either side of the car: it can be turned. */
    private readonly floorArrows: THREE.Mesh[] = [];
    /** The roll-up door. */
    private door!: THREE.Mesh;
    private spin = 0;
    private turned = 0;
    private time = 0;
    private hinted: 'scrub' | 'turn' | 'camera' | 'spot' | 'none' = 'scrub';
    /**
     * The first car (its lessons): nothing on screen but the car (no dock, tasks, coverage, cash); the progress shows once
     * it's being scrubbed, the camera button once it's been a while (its lesson then).
     */
    private ftue = false;
    private progressShown = true;
    private cameraShown = true;
    /** How long this car's been cleaned (s). */
    private cleaningTime = 0;
    /** The first car's lessons, shown not told: the sponge over the car, a hand swiping beside it. */
    private readonly coach = new Coach();
    /** Debug: the repaint as set in Tuning (each new car gets it too). */
    private repaint: () => void = () => undefined;

    public constructor(game: Game) {
        super(game);
        this.ready = new Promise((resolve) => (this.markReady = resolve));
    }

    public build(): void {
        this.threeScene.background = new THREE.Color(COLORS.background);
        this.threeCamera.fov = VIEW.fov;
        const sky = new THREE.HemisphereLight(LIGHTS.sky, LIGHTS.ground, LIGHTS.ambient);
        const sun = new THREE.DirectionalLight(LIGHTS.key, LIGHTS.keyStrength);
        sun.position.set(3, 7, 5);
        const back = new THREE.DirectionalLight(LIGHTS.back, LIGHTS.backStrength);
        back.position.set(-4, 4, -6);
        this.threeScene.add(sky, sun, back);
        this.lights = { sky, sun, back };
        this.buildGarage();
        if (GARAGE.on) this.themeGarage();
        this.mirrorGarage();
        this.threeScene.add(this.turntable, this.washer.group, this.washer.sprayMesh, this.sprayer.group);
        for (const pad of Object.values(this.pads)) this.threeScene.add(pad.group, pad.foamMesh);
        // Input: everything under the HUD.
        this.zone.eventMode = 'static';
        this.zone.on('pointerdown', this.onDown, this);
        this.zone.on('globalpointermove', this.onMove, this);
        window.addEventListener('pointerdown', this.onFirstTouch, true);
        window.addEventListener('pointerup', this.onUp, true);
        window.addEventListener('pointercancel', this.onUp, true);
        this.buildButton();
        this.threeScene.add(this.burst.mesh);
        this.game.uiLayer.addChild(this.zone, this.hud, this.checklist, this.map, this.toolbar, this.marks, this.button, this.upButton, this.downButton, this.leftButton, this.rightButton, this.zoomIn, this.zoomOut, this.detailPanel, this.goButton, this.styleButton, this.settingsButton, this.garageButton, this.hintButton, this.coach, this.gift, this.hud.front, this.settings, this.garage);
        this.buildGoButton();
        this.buildSettingsButton();
        this.buildGarageButton();
        this.buildStyleButton();
        this.game.uiLayer.addChild(this.detailPanel.colors, this.editLine, this.detailPanel.editActions);
        this.editLine.eventMode = 'none';
        this.editLine.visible = false;
        this.buildHintButton();
        this.detailPanel.visible = false;
        this.threeScene.add(this.wetFloor.mesh);
        this.hud.setCash(CleanProgress.cash);
        this.hud.setCar(CleanProgress.cars + 1);
        this.resize();
        this.buildDebug();
        this.buildProgression();
        if (GARAGE.on) {
            // (The race's garage: opened by the game, behind its door, each visit.)
            const panel = new GaragePanel(
                {
                    tool: (tool) => this.pickTool(tool, true),
                    color: (color) => {
                        this.setPaintColor(color);
                        if (this.picked >= 0) this.car?.colorDecal(this.picked, color);
                    },
                    shape: (kind) => this.detailPanel.chooseShape(kind),
                    stripe: (kind) => this.toggleStripe(kind),
                    undo: () => this.car?.undoDecal(),
                    turn: (dir) => this.car?.turnDecal(this.picked, dir * DECAL_EDIT.turn),
                    size: (dir) => this.car?.sizeDecal(this.picked, dir > 0 ? DECAL_EDIT.grow : 1 / DECAL_EDIT.grow, DECAL_EDIT.least, DECAL_EDIT.most),
                    brush: (kind) => this.setBrush(kind),
                    bought: () => this.garagePanel?.refresh(),
                },
                {
                    show: (vehicle) => this.showVehicle(vehicle),
                    drive: (vehicle) => {
                        RaceProgress.drive(vehicle);
                        this.showVehicle(vehicle);
                        this.garagePanel?.refresh();
                    },
                    bought: () => this.garagePanel?.refresh(),
                },
            );
            panel.onTab = (tab) => this.setGarageTab(tab);
            panel.onRace = () => this.raceFromGarage();
            panel.onUpgrade = () => this.jiggle(GARAGE_DROP.upgrade);
            this.garagePanel = panel;
            // The car wash's dock and paint panel still there for what they hold (the tool, the colour, the shape), never seen
            // or touched: the dock's sections do it.
            for (const hidden of [this.toolbar, this.detailPanel, this.detailPanel.colors]) {
                hidden.renderable = false;
                hidden.eventMode = 'none';
                hidden.interactiveChildren = false;
            }
            this.setPaintColor(SHOP_COLORS[0].color);
            // (Under the settings, over the rest.)
            this.game.uiLayer.addChildAt(panel, this.game.uiLayer.getChildIndex(this.settings));
            this.resize();
        } else void this.bringCar();
    }

    /**
     * The race's garage: the player's race car on the turntable (clean, its look on it), at once, falling onto it on its
     * springs; the tab it was left on. Resolved once it's there (the door can go up).
     */
    /** The car in the garage now (the variation maker paints its body and saves its look). */
    public get garageCar(): DirtyCar | undefined {
        return this.car;
    }

    /**
     * A picture of the garage now (the car as it's seen; no UI), `width` by `height`, as a PNG data URL: the car's shine
     * turned down (PHOTO.shine: a shine washes a small picture out white), no sparkles over it.
     */
    public snapshot(width: number, height: number): string {
        const renderer = SetupThree.renderer;
        const sparkles = this.burst.mesh.visible;
        this.burst.mesh.visible = false;
        this.car?.allDone();
        setShine(PHOTO.shine);
        renderer.render(this.threeScene, this.threeCamera);
        setShine(1);
        this.burst.mesh.visible = sparkles;
        const source = renderer.domElement;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        // (The middle of the picture, cut to this shape.)
        const scale = Math.min(source.width / width, source.height / height) * 0.8;
        const w = width * scale;
        const h = height * scale;
        canvas.getContext('2d')!.drawImage(source, (source.width - w) / 2, (source.height - h) / 2, w, h, 0, 0, width, height);
        return canvas.toDataURL('image/png');
    }

    public async openGarage(): Promise<void> {
        CUSTOM.on = true;
        const test: TestCar = {
            jobs: { caked: false, grime: false, wax: false },
            done: ['dirt', 'caked', 'grime', 'bare', 'coat'],
            tool: 'spray',
            vehicle: GARAGE.vehicle,
            style: GARAGE.style ?? undefined,
        };
        const old = this.car;
        if (old) {
            this.go = this.styleChosen = null;
            this.release();
            this.unfocus();
            gsap.killTweensOf([old.group.position, old.group.rotation]);
            old.group.removeFromParent();
            old.dispose();
            this.car = undefined;
            this.next = undefined;
        }
        if (this.garagePanel) {
            this.garagePanel.vehicle = GARAGE.vehicle;
            this.garagePanel.showTab(GARAGE.tab, true);
        }
        await this.bringCar(test);
    }

    /** The garage's car parked on the turntable (no drive in): a little above it, then falling onto its springs. */
    private parkInGarage(car: DirtyCar): void {
        this.turntable.rotation.y = THREE.MathUtils.degToRad(DRIVE.parkTurn);
        this.turntable.add(car.group);
        car.group.position.set(0, GARAGE_DROP.on ? GARAGE_DROP.height : 0, 0);
        car.group.rotation.set(0, 0, 0);
        car.settle({ renderer: SetupThree.renderer, view: this.carView });
        // (It comes in clean: no part flashing white and sparkling as if just done.)
        car.allDone();
        this.phase = 'cleaning';
        this.markReady();
        this.setCustom(true);
        this.hud.setHint('');
        this.setGarageTab(GARAGE.tab, false);
        if (!GARAGE_DROP.on) return;
        gsap.to(car.group.position, {
            y: 0, duration: GARAGE_DROP.fall, delay: GARAGE_DROP.delay, ease: 'power2.in',
            onComplete: () => {
                CleanAudio.play('pop', 0.8, 0.6);
                this.jiggle(1);
            },
        });
    }

    /** The car bounced on its springs: it sinks and comes back up, its nose and sides rocking, settling (`strength`: how hard). */
    private jiggle(strength: number): void {
        const car = this.car;
        if (!car || !GARAGE_DROP.on) return;
        const group = car.group;
        gsap.killTweensOf(group.rotation);
        gsap.killTweensOf(group.position, 'y');
        const side = Math.random() < 0.5 ? -1 : 1;
        // (Its front is +x: a nose dip turns it round z, a roll round x.)
        gsap.fromTo(group.position, { y: -GARAGE_DROP.squash * strength }, { y: 0, duration: GARAGE_DROP.settle, ease: 'elastic.out(1.2, 0.3)' });
        gsap.fromTo(group.rotation, { z: -GARAGE_DROP.pitch * strength, x: GARAGE_DROP.roll * strength * side }, { z: 0, x: 0, duration: GARAGE_DROP.settle * 1.15, ease: 'elastic.out(1, 0.22)' });
    }

    /**
     * The car on the turntable: this one (the car shop's: one of the player's in its own look, one to buy as it comes),
     * brought in; nothing if it's there already.
     */
    private showVehicle(id: string): void {
        if (id === (GARAGE.car || GARAGE.vehicle) && this.car) return;
        GARAGE.car = id;
        GARAGE.vehicle = modelOf(id);
        // (The player's: its look as left; a variation in the shop: its own look; a model: as it comes.)
        GARAGE.style = RaceProgress.lookOf(id);
        void this.openGarage();
    }

    /**
     * The garage's dock's section: the customizing (the bucket or the gun in hand: Paint; the stickers: Stickers), or not
     * (Cars, Upgrades: nothing in hand, the car only turns). Away from the cars with one not the player's shown: theirs back.
     */
    private setGarageTab(tab: GarageTab, ease = true): void {
        GARAGE.tab = tab;
        if (!this.car || !this.working) return;
        if (tab !== 'cars' && !RaceProgress.hasCar(GARAGE.car || GARAGE.vehicle)) {
            this.showVehicle(RaceProgress.car);
            return;
        }
        if (tab === 'paint') this.pickTool(this.paintTool);
        else if (tab === 'stickers') this.pickTool('detail');
        else {
            this.release();
            this.unfocus();
            this.pickDecal(-1);
            this.detailPanel.visible = false;
        }
        this.placeToolbar();
        this.placePanel();
        this.fitGarage(ease);
    }

    /** The garage's dock isn't on Paint or Stickers: the car's only turned, nothing's painted. */
    private get upgrading(): boolean {
        return GARAGE.on && GARAGE.tab !== 'paint' && GARAGE.tab !== 'stickers';
    }

    /** The garage's flag: the look kept, back to the race. */
    private raceFromGarage(): void {
        const car = this.car;
        if (!car) return;
        this.release();
        this.unfocus();
        this.pickDecal(-1);
        // (A car not the player's on show (the shop's): they race their own.)
        if (!RaceProgress.hasCar(GARAGE.car || GARAGE.vehicle)) {
            CleanAudio.play('engine', 1, 1.1);
            GARAGE.onRace?.(RaceProgress.vehicle, RaceProgress.style ?? car.exportStyle());
            return;
        }
        // (One of the player's on show, not the one driven: driven now, as it is.)
        if (GARAGE.car && GARAGE.car !== RaceProgress.car) RaceProgress.drive(GARAGE.car);
        GARAGE.style = car.exportStyle();
        this.jiggle(0.6);
        CleanAudio.play('engine', 1, 1.1);
        GARAGE.onRace?.(GARAGE.vehicle, GARAGE.style);
    }

    /**
     * Debug (?debug=1): Tuning, every number that makes the cleaning feel as it does, changed as it's played (kept in the
     * browser); COPY gives them all. The car's shape (smoothing, detail) comes with the next car, or Rebuild car.
     */
    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Tuning', { id: 'race.tuning' });
        panel.button('COPY (all of it)', () => {
            const text = JSON.stringify({ SCRUB, DONE, TURN, DRIVE, DOOR, FOCUS, VIEW: { fov: VIEW.fov, tilt: VIEW.tilt, room: VIEW.room, across: VIEW.across }, LOOK, STUFF, SMOOTH, CAR, FOAM, SPONGE, TOOL, WASHER, CRUST, CASH, REVEAL, BURST, WELL }, null, 2);
            console.log('[Tuning]', text);
            void navigator.clipboard?.writeText(text).catch(() => undefined);
        });
        panel.buttons([
            { label: 'Skip car', action: () => (this.phase === 'styling' || this.phase === 'choosing' ? this.go?.() : void this.finishCar()) },
            { label: 'Dirty again', action: () => this.car?.dirtyAgain() },
            { label: 'Rebuild car', action: () => this.rebuildCar() },
        ]);
        panel.monitor('Clean', () => `${((this.car?.clean ?? 0) * 100).toFixed(1)}%`);
        const drop = panel.folder('Garage: the car dropping in');
        drop.toggle(GARAGE_DROP, 'on', { id: 'drop-on', label: 'Drops in and bounces (off: just there)' });
        drop.number(GARAGE_DROP, 'height', { id: 'drop-height', label: 'From this high', min: 0, max: 5, step: 0.05 });
        drop.number(GARAGE_DROP, 'delay', { id: 'drop-delay', label: 'After (s)', min: 0, max: 2, step: 0.05 });
        drop.number(GARAGE_DROP, 'fall', { id: 'drop-fall', label: 'Fall (s)', min: 0.1, max: 2, step: 0.02 });
        drop.number(GARAGE_DROP, 'squash', { id: 'drop-squash', label: 'Sinks on its springs', min: 0, max: 0.4, step: 0.01 });
        drop.number(GARAGE_DROP, 'pitch', { id: 'drop-pitch', label: 'Nose dips (rad)', min: 0, max: 0.3, step: 0.005 });
        drop.number(GARAGE_DROP, 'roll', { id: 'drop-roll', label: 'Rolls (rad)', min: 0, max: 0.3, step: 0.005 });
        drop.number(GARAGE_DROP, 'settle', { id: 'drop-settle', label: 'Settles in (s)', min: 0.2, max: 4, step: 0.05 });
        drop.number(GARAGE_DROP, 'upgrade', { id: 'drop-upgrade', label: 'An upgrade bounces it (times)', min: 0, max: 2, step: 0.05 });
        drop.button('BOUNCE', () => this.jiggle(1));
        drop.number(GARAGE_VIEW, 'across', { id: 'garage-across', label: 'Camera: room round the car (times its length)', min: 0.6, max: 2, step: 0.02, onChange: () => this.fitGarage(false) });
        drop.number(GARAGE_VIEW, 'tall', { id: 'garage-tall', label: 'Camera: room up and down (share of its length)', min: 0.1, max: 1, step: 0.02, onChange: () => this.fitGarage(false) });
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
        tools.number(TOOL.washer, 'rate', { id: 'washer-rate', label: 'Washer: strength (a second; 60: at once)', min: 0.2, max: 100, step: 0.5 });
        tools.number(TOOL.cloth, 'radius', { id: 'cloth-radius', label: 'Glass cloth: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.cloth, 'rate', { id: 'cloth-rate', label: 'Glass cloth: strength', min: 0.3, max: 8, step: 0.1 });
        tools.number(TOOL.wax, 'radius', { id: 'wax-radius', label: 'Wax: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.wax, 'rate', { id: 'wax-rate', label: 'Wax: strength', min: 0.3, max: 8, step: 0.1 });
        tools.number(TOOL.spray, 'radius', { id: 'spray-radius', label: 'Paint gun: reach', min: 0.08, max: 0.6, step: 0.01 });
        tools.number(TOOL.spray, 'rate', { id: 'spray-rate', label: 'Paint gun: strength (a second)', min: 0.3, max: 10, step: 0.1 });
        tools.number(BRUSH.spray!, 'coat', { id: 'spray-spot', label: 'Paint gun: spot (share of reach)', min: 0.1, max: 1, step: 0.01 });
        tools.number(WASHER, 'perSecond', { id: 'washer-spray', label: 'Washer: spray drops a second', min: 0, max: 300, step: 5 });
        tools.number(WASHER, 'screenX', { id: 'washer-x', label: 'Washer: held across the screen (-1 to 1)', min: -1, max: 1, step: 0.01 });
        tools.number(WASHER, 'screenY', { id: 'washer-y', label: 'Washer: held up the screen (-1 to 1)', min: -1, max: 1, step: 0.01 });
        tools.number(WASHER, 'hold', { id: 'washer-hold', label: 'Washer: held this far in front', min: 0.4, max: 3, step: 0.05 });
        tools.number(WASHER, 'jet', { id: 'washer-jet', label: 'Washer: jet width at the car', min: 0.005, max: 0.12, step: 0.005 });
        tools.number(WASHER, 'streamPerSecond', { id: 'washer-stream', label: 'Washer: drops along the jet a second', min: 0, max: 200, step: 5 });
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
        const apply = () => (repaint.on ? this.car?.paint(repaint.color) : this.car?.setFinish(this.finish));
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
        play.number(REVEAL, 'picked', { id: 'reveal-picked', label: 'A tool picked up: its places flash (bright)', min: 0, max: 4, step: 0.05 });
        play.number(REVEAL, 'pickedFor', { id: 'reveal-picked-for', label: 'A tool picked up: flash lasts (s)', min: 0, max: 4, step: 0.05 });
        play.number(CASH, 'part', { id: 'cash-part', label: 'Cash: a part done', min: 0, max: 100, step: 1 });
        play.number(CASH, 'car', { id: 'cash-car', label: 'Cash: a car done', min: 0, max: 500, step: 1 });
        play.number(DONE, 'snap', { id: 'done-snap', label: 'A job this done: the rest cleans itself', min: 0.5, max: 1, step: 0.005 });
        play.number(REACH, 'facing', { id: 'reach-facing', label: 'Tools reach round edges (-1: all; 0.15: strict)', min: -1, max: 0.5, step: 0.05 });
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
        const light = panel.folder('Light (contrast)');
        const relight = () => {
            this.lights.sky.color.set(LIGHTS.sky);
            this.lights.sky.groundColor.set(LIGHTS.ground);
            this.lights.sky.intensity = LIGHTS.ambient;
            this.lights.sun.color.set(LIGHTS.key);
            this.lights.sun.intensity = LIGHTS.keyStrength;
            this.lights.back.color.set(LIGHTS.back);
            this.lights.back.intensity = LIGHTS.backStrength;
        };
        light.number(LIGHTS, 'ambient', { id: 'light-ambient', label: 'All round (lower: more contrast)', min: 0, max: 3, step: 0.05, onChange: relight });
        light.color(LIGHTS, 'sky', { id: 'light-sky', label: 'All round: from above', onChange: relight });
        light.color(LIGHTS, 'ground', { id: 'light-ground', label: 'All round: from below', onChange: relight });
        light.number(LIGHTS, 'keyStrength', { id: 'light-key', label: 'Key light', min: 0, max: 5, step: 0.05, onChange: relight });
        light.color(LIGHTS, 'key', { id: 'light-key-color', label: 'Key light: colour', onChange: relight });
        light.number(LIGHTS, 'backStrength', { id: 'light-back', label: 'Back light (edges)', min: 0, max: 3, step: 0.05, onChange: relight });
        light.color(LIGHTS, 'back', { id: 'light-back-color', label: 'Back light: colour', onChange: relight });
        relight();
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
        const panel = DebugOverlay.instance.panel('Progression', { id: 'race.progression' });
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
        panel.button('START OVER (first car, its lessons)', () => this.startOver());
        // Replay from a step (the car that brings it: its NEW card, its lesson).
        panel.buttons(STEPS.map((step) => ({
            label: step.label,
            action: () => {
                CUSTOM.on = false;
                CleanProgress.setCars(step.car);
                this.rebuildCar(undefined, true);
            },
        })));
        // Custom mode: paint and stickers on any vehicle, to test them (the styling's not open in the game yet).
        panel.toggle(CUSTOM, 'on', { id: 'custom-mode', label: 'Custom mode (paint & stickers on this vehicle)', onChange: () => this.setCustom(CUSTOM.on) });
        // Every car the game has, as thumbnails (tap one: it's brought in).
        panel.button('CAR LIBRARY', () => openCarLibrary(VEHICLES, (name) => ModelLoaderManager.instance.loadModel(`${CAR_MODELS}${name}.glb`), (index) => {
            CleanProgress.setCars(index);
            this.rebuildCar();
        }));
        // The player's own cars, kept (load one: it comes in clean, its look on it, to style more).
        panel.button('MY CARS', () => openMyCars((slot) => this.loadMyCar(slot)));
        // The collection: what's under the dirt, the before/after, the wall.
        panel.toggle(FINISH_ODDS, 'allRare', { id: 'all-rare', label: 'Every car rare (next car)' });
        panel.toggle(RARE_GLEAM, 'on', { id: 'reveal-gleam', label: 'Rare: gleam as it shows through' });
        panel.toggle(STYLE_CHOICE, 'on', { id: 'style-choice', label: 'Clean: offer styling (brush beside the flag)' });
        panel.toggle(GIFT_ON, 'on', { id: 'tool-gift', label: 'New tool: card as its car rolls in' });
        panel.toggle(FLIP, 'on', { id: 'before-after', label: 'Before/after wipe when finished' });
        panel.number(FLIP, 'seconds', { id: 'before-after-seconds', label: 'Before/after: seconds', min: 0.5, max: 4, step: 0.1 });
        panel.buttons([
            { label: 'GARAGE WALL', action: () => this.garage.setOpen(true) },
            { label: 'Clear collection', action: () => CarCollection.clear() },
        ]);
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

    /** A kept car in (clean, its look on it), the styling's tools in hand. */
    private loadMyCar(slot: number): void {
        const kept = MyCars.list[slot];
        if (!kept) return;
        CUSTOM.on = true;
        this.rebuildCar({ jobs: { caked: false, grime: false, wax: false }, done: ['dirt', 'caked', 'grime', 'bare', 'coat'], tool: 'spray', vehicle: kept.vehicle, style: kept.style });
    }

    /** Debug: this car again (its shape as tuned now), dirty; or a car for a test. */
    private rebuildCar(test?: TestCar, anyPhase = false): void {
        const car = this.car;
        if (!car || (!this.working && !anyPhase)) return;
        this.go = this.styleChosen = null;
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
        this.threeScene.add(floor);
        this.buildOutside();
        this.buildWall();
        this.buildFloorArrows();
        for (const x of [-6, -2, 2, 6]) {
            const light = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: 0xfaffff }));
            light.name = 'garage-light';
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
        rim.name = 'garage-rim';
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.004;
        this.threeScene.add(drain, table, rim);
        this.turntable.position.y = 0;
    }

    /**
     * The race's garage in the synthwave racer's look (GARAGE_THEME): the room dark indigo (every surface's colour drawn
     * towards it, its detail kept), violet light from above, a pink-white key light, a strong cyan light from behind; the
     * turntable's ring glowing magenta, the ceiling's lights neon bars (cyan, magenta); outside, the sky violet. Once a
     * surface (anything made later, the outside's models, too: called again then); never the cars.
     */
    private themeGarage(): void {
        const theme = GARAGE_THEME;
        if (!theme.on) return;
        this.threeScene.background = new THREE.Color(theme.background);
        if (this.lights) {
            this.lights.sky.color.set(theme.sky);
            this.lights.sky.groundColor.set(theme.ground);
            this.lights.sky.intensity = theme.ambient;
            this.lights.sun.color.set(theme.key);
            this.lights.sun.intensity = theme.keyStrength;
            this.lights.back.color.set(theme.back);
            this.lights.back.intensity = theme.backStrength;
        }
        const tint = new THREE.Color(theme.room);
        let neon = 0;
        this.threeScene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh || this.turntable === mesh.parent || mesh.parent?.parent === this.turntable) return;
            // (Not a car's, nor what's on the turntable.)
            let inCar = false;
            mesh.traverseAncestors((up) => (inCar ||= up === this.turntable));
            if (inCar) return;
            if (mesh.name === 'garage-rim') {
                mesh.material = new THREE.MeshBasicMaterial({ color: theme.rim });
                return;
            }
            if (mesh.name === 'garage-light') {
                mesh.material = new THREE.MeshBasicMaterial({ color: neon++ % 2 ? theme.neonB : theme.neonA });
                return;
            }
            if (mesh.name === 'garage-sky') {
                (mesh.material as THREE.MeshBasicMaterial).color.set(theme.outsideSky);
                return;
            }
            for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
                if (material.userData.themed || !('color' in material)) continue;
                material.userData.themed = true;
                (material as THREE.MeshLambertMaterial).color.lerp(tint, theme.darken);
            }
        });
    }

    /**
     * Outside the door: a road along it (the kit's tiles, end to end), a drive from the door across the pavement to it, a
     * kerb's worth of ground either side, grass beyond the far pavement with trees and lamps, and the sky. Seen through the
     * door as the cars come and go.
     */
    private buildOutside(): void {
        const flat = (width: number, depth: number, color: number, x: number, y: number, z: number) => {
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshLambertMaterial({ color }));
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(x, y, z);
            this.threeScene.add(mesh);
            return mesh;
        };
        const length = TILE * (WORLD.tiles * 2 + 1);
        const farEdge = ROAD_Z - TILE / 2;
        // (Under it all, paving; the drive over the near pavement, the door to the road's edge.)
        flat(length, 60, COLORS.outside, 0, -0.14, DOOR.z - 30);
        const kerb = ROAD_Z + TILE * 0.25;
        flat(DOOR.width, DOOR.z - kerb, COLORS.drive, 0, 0.004, (DOOR.z + kerb) / 2);
        flat(length, 50, COLORS.grass, 0, -0.06, farEdge - 25);
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.MeshBasicMaterial({ color: COLORS.sky }));
        sky.name = 'garage-sky';
        sky.position.set(0, 30, DOOR.z - 70);
        this.threeScene.add(sky);
        const load = (name: string) => ModelLoaderManager.instance.loadModel(`${WORLD_MODELS}${name}.glb`);
        void Promise.all([load('road'), load('tree'), load('lamp')]).then(([road, tree, lamp]) => {
            // The road: tiles end to end along x (the kit's run along z), its pavements level with the garage floor.
            for (let k = -WORLD.tiles; k <= WORLD.tiles; k++) {
                const tile = road.clone(true);
                tile.scale.setScalar(WORLD.scale);
                tile.rotation.y = Math.PI / 2;
                tile.position.set(k * TILE, -0.1 * WORLD.scale, ROAD_Z);
                this.threeScene.add(tile);
            }
            // Trees and lamps on the far pavement and the grass behind it (none in line with the door: the view's open).
            const pavement = ROAD_Z - TILE * 0.375;
            for (const [x, z] of [[-13, pavement], [-5.5, pavement - 0.2], [8, pavement], [16, pavement - 0.2], [-9, farEdge - 4], [3.5, farEdge - 6], [12, farEdge - 3.5], [-18, farEdge - 5]]) {
                const made = tree.clone(true);
                made.scale.setScalar(WORLD.scale * (0.85 + ((x * 7.3) % 1 + 1) % 1 * 0.3));
                made.rotation.y = x;
                made.position.set(x, 0, z);
                this.threeScene.add(made);
            }
            for (const x of [-9.5, 2.5, 12]) {
                const made = lamp.clone(true);
                made.scale.setScalar(WORLD.scale);
                made.rotation.y = WORLD.lampTurn;
                made.position.set(x, 0, pavement + 0.4);
                this.threeScene.add(made);
            }
            if (GARAGE.on) this.themeGarage();
        });
    }

    /** A drive along the ground through these points: straight, a quarter turn (radius DRIVE.turn) at each corner. */
    private roadPath(points: THREE.Vector3[]): THREE.CurvePath<THREE.Vector3> {
        const path = new THREE.CurvePath<THREE.Vector3>();
        let from = points[0].clone();
        for (let i = 1; i < points.length - 1; i++) {
            const corner = points[i];
            const into = corner.clone().sub(points[i - 1]).normalize();
            const out = points[i + 1].clone().sub(corner).normalize();
            const a = corner.clone().addScaledVector(into, -DRIVE.turn);
            const b = corner.clone().addScaledVector(out, DRIVE.turn);
            path.add(new THREE.LineCurve3(from, a));
            path.add(new THREE.QuadraticBezierCurve3(a, corner.clone(), b));
            from = b;
        }
        path.add(new THREE.LineCurve3(from, points[points.length - 1].clone()));
        return path;
    }

    /**
     * A car driven along a path (`seconds`, `ease`), facing the way it goes, its wheels rolling as far as it's gone; `step`
     * each frame with how far along (0 to 1).
     */
    private drive(car: DirtyCar, path: THREE.CurvePath<THREE.Vector3>, seconds: number, ease: string, step?: (u: number) => void): Promise<void> {
        const length = path.getLength();
        const state = { u: 0 };
        const tangent = new THREE.Vector3();
        const place = () => {
            car.group.position.copy(path.getPointAt(state.u));
            path.getTangentAt(state.u, tangent);
            car.group.rotation.y = Math.atan2(-tangent.z, tangent.x);
            car.setRoll(state.u * length);
        };
        place();
        return new Promise((done) => {
            gsap.to(state, {
                u: 1, duration: seconds, ease,
                onUpdate: () => {
                    place();
                    step?.(state.u);
                },
                onComplete: () => done(),
            });
        });
    }

    /**
     * Two curved arrows painted on the turntable either side of the car (turning round it: it can be turned), white with
     * a soft shadow, drawn once on a canvas (smooth), lying flat.
     */
    private buildFloorArrows(): void {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const g = canvas.getContext('2d')!;
        const draw = (color: string, dx: number, dy: number) => {
            g.save();
            g.translate(dx, dy);
            g.strokeStyle = color;
            g.fillStyle = color;
            g.lineWidth = 26;
            g.lineCap = 'round';
            g.beginPath();
            g.arc(size * 0.62, size * 0.5, size * 0.36, Math.PI * 0.72, Math.PI * 1.28);
            g.stroke();
            // Its head, at the top end, pointing on round.
            const a = Math.PI * 1.28;
            const hx = size * 0.62 + Math.cos(a) * size * 0.36;
            const hy = size * 0.5 + Math.sin(a) * size * 0.36;
            g.beginPath();
            g.moveTo(hx + 34, hy - 30);
            g.lineTo(hx - 30, hy - 18);
            g.lineTo(hx + 8, hy + 34);
            g.closePath();
            g.fill();
            g.restore();
        };
        g.filter = 'blur(6px)';
        draw('rgba(0,0,0,0.45)', 0, 8);
        g.filter = 'none';
        draw('#ffffff', 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        for (const side of [-1, 1]) {
            const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.55 }));
            arrow.rotation.x = -Math.PI / 2;
            // (The right one turned half round: the left's head points up, the right's down, one turn round the car.)
            if (side > 0) arrow.rotation.z = Math.PI;
            arrow.position.set(side * 1.5, 0.012, -0.2);
            arrow.renderOrder = 2;
            this.threeScene.add(arrow);
            this.floorArrows.push(arrow);
        }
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
        CleanAudio.play('doorRoll', 1, open ? 1.05 : 0.95);
        return new Promise((resolve) =>
            gsap.to(this.door.position, {
                y, duration: DOOR.seconds, ease: 'power2.inOut',
                onComplete: () => {
                    if (!open) CleanAudio.play('doorShut');
                    resolve();
                },
            }));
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
        return ModelLoaderManager.instance.loadModel(`${CAR_MODELS}${VEHICLES[n % VEHICLES.length]}.glb`);
    }

    /** The next dirty car: the door rolls up, it drives in towards the player onto the turntable, the door rolls down. */
    private async bringCar(test?: TestCar): Promise<void> {
        const n = CleanProgress.cars;
        // (A kept car: its own vehicle; otherwise the next one's.)
        const name = test?.vehicle ?? VEHICLES[n % VEHICLES.length];
        const model = await (test?.vehicle ? ModelLoaderManager.instance.loadModel(`${CAR_MODELS}${name}.glb`) : this.next ?? this.loadCar(n));
        // (The one after, got while this one's cleaned.)
        if (!GARAGE.on) this.next = this.loadCar(n + 1);
        // (Dirty only where the player can see it, worked out before it comes in: drawn from the camera all round the table.)
        const jobs = test?.jobs ?? jobsFor(n);
        // (Its length (a truck's longer): the camera stands back for it, before what it can see is worked out.)
        this.vehicleName = name;
        this.finish = test ? COMMON[0] : finishFor(n);
        this.revealed = false;
        // (The car that brings the paint gun asks for its colour: what's under its dirt's its own. A rare finish is never
        // painted over.)
        if (jobs.paint !== undefined && n === STYLE_FROM.spray) this.finish = COMMON[0];
        else if (this.finish.rare) jobs.paint = undefined;
        this.carJobs = jobs;
        this.vehicleLength = lengthOf(name);
        this.sizeView();
        gsap.killTweensOf(this.view);
        this.focused = null;
        this.cameraIcon.visible = true;
        this.backIcon.visible = false;
        this.moveView(this.wholeView(), CAMERA_EASE.seconds);
        const car = new DirtyCar(model.clone(true), SCRUB.radius, { renderer: SetupThree.renderer, view: this.carView }, jobs, this.vehicleLength);
        // (A test car comes in with what's done for it already done.)
        if (test) car.cleanOut(test.done);
        // Its tools: those the player has (a new one popping in), the sponge in hand.
        const fresh = test ? null : newToolFor(n);
        this.giftGiven = false;
        this.teaching = fresh;
        this.ftue = !test && n === 0;
        this.progressShown = this.cameraShown = !this.ftue;
        // (The lessons are the first car's only.)
        if (!this.ftue) this.hinted = 'none';
        this.cleaningTime = 0;
        this.tools = test ? [...TOOLS] : toolsFor(n);
        this.section = null;
        this.taught = false;
        this.warned = false;
        this.checklist.setJobs((key) => (key === 'decal' ? jobs.decal !== undefined : car.has(key)), jobs.paint, jobs.decal);
        this.hud.stages.setStages(SECTIONS.map((section) => ({ icon: section.icon, tools: section.tools.filter((tool) => needs(car, tool) && TOOL_INFO[tool].layer) })));
        this.car = car;
        this.detailPanel.setRequested(jobs.paint);
        this.detailPanel.setRequestedShape(jobs.decal);
        this.setPaintColor(jobs.paint ?? this.paintColor);
        this.stripes.racing = this.stripes.side = null;
        this.pickDecal(-1);
        this.detailPanel.setStripes(false, false);
        this.customize?.setStripes(false, false);
        // A kept car: its look back on (its paint drawn again, its details, its stripes).
        if (test?.style) {
            car.importStyle(test.style);
            this.stripes.racing = test.style.racing;
            this.stripes.side = test.style.side;
            this.detailPanel.setStripes(test.style.racing !== null, test.style.side !== null);
            this.customize?.setStripes(test.style.racing !== null, test.style.side !== null);
        }
        this.map.reset();
        this.showSection(car);
        this.car = car;
        this.repaint();
        // (A kept look's body paint over the finish's colour the repaint put on.)
        if (test?.style?.body !== undefined) car.paint(test.style.body);
        this.turntable.rotation.y = 0;
        this.spin = 0;
        if (GARAGE.on) {
            gsap.killTweensOf(this.view);
            Object.assign(this.view, this.wholeView());
            this.placeCamera();
            this.parkInGarage(car);
            return;
        }
        // (Down the road from the left, a right turn, up the drive: its front, +x, towards the player once it's in.)
        const comeIn = this.roadPath([new THREE.Vector3(-DRIVE.far, 0, LANE_Z), new THREE.Vector3(0, 0, LANE_Z), new THREE.Vector3(0, 0, 0)]);
        car.group.position.copy(comeIn.getPointAt(0));
        car.group.rotation.y = 0;
        this.threeScene.add(car.group);
        this.hud.setCar(n + 1);
        this.hud.setClean(0);
        this.unzoom();
        this.phase = 'entering';
        this.markReady();
        await this.moveDoor(true);
        if (this.car !== car) return;
        let closing = false;
        CleanAudio.play('engine');
        void this.drive(car, comeIn, DRIVE.inSeconds, 'power2.out', () => {
            // (The door down once it's all inside.)
            if (!closing && car.group.position.z - this.vehicleLength / 2 > DOOR.z + 0.3) {
                closing = true;
                void this.moveDoor(false);
            }
        }).then(() => {
            {
                CleanAudio.play('drops');
                // Parked: its wheels kept where they stopped.
                car.settle({ renderer: SetupThree.renderer, view: this.carView });
                // On the turntable now: it turns with it.
                this.turntable.attach(car.group);
                car.group.position.set(0, 0, 0);
                this.phase = 'cleaning';
                // A little turn for a nicer view (a finger turning it takes over).
                gsap.to(this.turntable.rotation, { y: THREE.MathUtils.degToRad(DRIVE.parkTurn), duration: DRIVE.parkSeconds, ease: 'power2.inOut' });
                if (CUSTOM.on) {
                    this.setCustom(true);
                    this.hud.setHint('');
                } else if (test) {
                    // (A test: its tool in hand, no hints.)
                    this.pickTool(test.tool);
                    this.hud.setHint('');
                } else if (this.teaching) this.teachIfDue();
                else if (this.hinted === 'scrub') this.coach.show('scrub');
            }
        });
    }

    /** Clean enough: the last of it washed off, a moment shining, turned to face the door, and out through it. */
    private async finishCar(): Promise<void> {
        const car = this.car;
        if (!car || this.phase !== 'cleaning') return;
        this.phase = 'finishing';
        this.release();
        this.hud.setHint('');
        this.coach.hide();
        this.teaching = null;
        this.unfocus();
        await car.finish(DONE.wash);
        // The before/after: the dirt it came in with back for a moment, wiped off along it.
        if (FLIP.on) {
            CleanAudio.play('whoosh', 1, 0.9);
            gsap.delayedCall(FLIP.seconds * 0.5, () => CleanAudio.play('sparkle', 0.8, 1.1));
            await car.beforeAfter(FLIP.seconds);
            if (this.finish.rare) car.gleam();
        }
        this.partsDone(car, car.takeDone(true));
        this.payAt(CASH.car, car.group.getWorldPosition(new THREE.Vector3()).setY(1.2));
        this.hud.setClean(1);
        this.hud.announce('SPOTLESS!');
        CleanAudio.play('win');
        CleanAudio.play('cash');
        if (!CUSTOM.on) CleanAnalytics.carDone(CleanProgress.cars + 1, this.cleaningTime, {
            paint: this.carJobs.paint !== undefined,
            sticker: this.carJobs.decal !== undefined,
        });
        CleanProgress.carDone();
        // Into the collection (a custom test car isn't a find): something new, the garage button pops with its dot.
        if (!CUSTOM.on) {
            const found = CarCollection.add(this.vehicleName, this.finish.id);
            CleanAnalytics.collection(CarCollection.count);
            if (found.newFinish) {
                gsap.delayedCall(0.6, () => {
                    this.garageButton.visible = true;
                    gsap.fromTo(this.garageButton.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(3)' });
                    CleanAudio.play(this.finish.rare ? 'complete' : 'pop', 0.8, 1.1);
                });
            }
        }
        await new Promise((resolve) => gsap.delayedCall(DONE.shine, resolve));
        // Clean, with the styling got: the brush (style it: paint, stickers, as the player likes; the flag sends it off) or
        // the flag (off as it is).
        if (STYLE_CHOICE.on && (this.tools.includes('spray') || this.tools.includes('detail')) && this.car === car && !CUSTOM.on) {
            this.phase = 'choosing';
            const choice = await new Promise<'go' | 'style'>((resolve) => {
                this.go = () => resolve('go');
                this.styleChosen = () => resolve('style');
            });
            this.go = this.styleChosen = null;
            if (this.car !== car) return;
            CleanAnalytics.style(choice === 'style' ? 'brush' : 'flag');
            if (choice === 'style') {
                this.phase = 'styling';
                this.section = null;
                this.showSection(car, 'style');
                this.pickTool(this.tools.includes('spray') ? 'spray' : 'detail');
                await new Promise<void>((resolve) => (this.go = resolve));
                if (this.car !== car) return;
                this.release();
                this.unfocus();
                this.pickDecal(-1);
                this.detailPanel.visible = false;
            }
            this.phase = 'finishing';
        }
        // Round to face the door (its front, +x, towards -z: the table at a half turn), the door up, and off.
        const yaw = this.turntable.rotation.y;
        await new Promise((resolve) => gsap.to(this.turntable.rotation, { y: yaw + wrap(Math.PI - yaw), duration: 0.8, ease: 'power2.inOut', onComplete: resolve }));
        this.threeScene.attach(car.group);
        this.phase = 'leaving';
        CleanAudio.play('engine', 1, 1.08);
        await this.moveDoor(true);
        const goOut = this.roadPath([car.group.position.clone().setY(0), new THREE.Vector3(0, 0, LANE_Z), new THREE.Vector3(DRIVE.far, 0, LANE_Z)]);
        let next = false;
        void this.drive(car, goOut, DRIVE.outSeconds, 'power2.in', (u) => {
            // (Once it's out on the road, the next one comes.)
            if (!next && u >= DRIVE.nextAt) {
                next = true;
                if (this.car === car) this.car = undefined;
                void this.bringCar();
            }
        }).then(() => {
            {
                this.threeScene.remove(car.group);
                car.dispose();
                if (this.car === car) this.car = undefined;
                if (!next) void this.bringCar();
            }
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

    private readonly onFirstTouch = (): void => {
        // (The race's: the session begins on the first touch anywhere (index.ts); the garage is never gameplay.)
    };

    private onDown(event: PIXI.FederatedPointerEvent): void {
        CleanAudio.startMusic();
        if (this.touch || !this.turning) return;
        // (The spots, if shown, go: the finger's for the car.)
        this.showSpots(false);
        // (Choosing: only a turn, nothing on the car.)
        const on = this.working && !this.upgrading ? this.hitCar(event.global.x, event.global.y) : null;
        // (Close to a spot, the table stays put.)
        // (Close to a spot, a drag off the car moves the camera round the spot instead of turning the table.)
        const mode = on ? 'scrub' : this.focused ? 'orbit' : 'turn';
        this.touch = { id: event.pointerId, mode, x: event.global.x, y: event.global.y, sx: event.global.x, sy: event.global.y };
        // (The washer sprays as long as it's held: each frame.)
        if (on && this.tool === 'bucket') this.bucketAt(on);
        else if (on && this.tool === 'detail') this.detailAt(on, this.touch);
        else if (on && !this.held) this.scrubAt(on, 0);
    }

    private onMove(event: PIXI.FederatedPointerEvent): void {
        const touch = this.touch;
        if (!touch || touch.id !== event.pointerId || !this.turning) return;
        touch.sx = event.global.x;
        touch.sy = event.global.y;
        // A picked detail dragged across the paint.
        if (touch.mode === 'scrub' && touch.decal !== undefined && this.car) {
            const on = this.hitCar(event.global.x, event.global.y);
            if (on) {
                const local = this.toCar(on);
                this.car.moveDecal(touch.decal, local.point, local.normal);
            }
            return;
        }
        if (touch.mode === 'scrub' && (this.held || this.tool === 'detail' || this.tool === 'bucket')) return;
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

    /** The table can be turned (working, or clean and choosing what's next: a look round it). */
    private get turning(): boolean {
        return this.working || this.phase === 'choosing';
    }

    /** The pad in hand (none: the washer, the paint gun, the detail tool). */
    private get pad(): Sponge | null {
        return this.tool === 'sponge' || this.tool === 'cloth' || this.tool === 'wax' ? this.pads[this.tool] : null;
    }

    /** The colour in hand (the paint gun's, the details'). */
    private setPaintColor(color: number): void {
        this.paintColor = color;
        this.detailPanel.setColor(color);
        this.customize?.setColor(color);
        this.sprayer.setColor(color);
        this.toolbar.setPaint(color);
        this.car?.setSprayColor(color);
    }

    /**
     * The paint bucket: a tap on the car paints its whole paint layer in the colour in hand (its shades kept: a two-tone car
     * stays two-tone; the paint gun's strokes, the stickers and stripes stay on over it), a burst of sparkles where it's
     * tapped.
     */
    private bucketAt(hit: { point: THREE.Vector3 }): void {
        const car = this.car;
        if (!car) return;
        car.paint(this.paintColor);
        this.burst.at(Array.from({ length: 10 }, () => hit.point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6))));
        CleanAudio.play('pop', 0.9, 0.85);
        CleanAudio.play('sparkle', 0.7, 1.1);
    }

    /** The paint gun's brush: precise (a fine line, to draw with: its reach small, its paint going on at once) or wide. */
    private setBrush(kind: 0 | 1): void {
        const brush = BRUSHES[kind];
        TOOL.spray.radius = brush.radius;
        TOOL.spray.rate = brush.rate;
        this.sprayer.setWidth(brush.cone);
        this.detailPanel.setBrush(kind);
    }

    /** A stripe on in the colour in hand, or off (on already in it). */
    private toggleStripe(kind: Stripe): void {
        const car = this.car;
        if (!car || !this.working) return;
        this.stripes[kind] = this.stripes[kind] === this.paintColor ? null : this.paintColor;
        car.setStripe(kind, this.stripes[kind]);
        this.detailPanel.setStripes(this.stripes.racing !== null, this.stripes.side !== null);
        this.customize?.setStripes(this.stripes.racing !== null, this.stripes.side !== null);
    }

    /** A point on the car (world) in the car's own space. */
    private toCar(on: { point: THREE.Vector3; normal: THREE.Vector3 }): { point: THREE.Vector3; normal: THREE.Vector3 } {
        const car = this.car!;
        const inverse = new THREE.Matrix4().copy(car.collider.matrixWorld).invert();
        return { point: car.collider.worldToLocal(on.point.clone()), normal: on.normal.clone().transformDirection(inverse) };
    }

    /**
     * The detail tool on the car: on a detail, it's picked (and dragging moves it); off one with one picked, it's let go;
     * else a new detail's put on.
     */
    private detailAt(on: { point: THREE.Vector3; normal: THREE.Vector3 }, touch: { decal?: number } | null): void {
        const car = this.car!;
        const local = this.toCar(on);
        const hit = car.decalAt(local.point, local.normal);
        if (hit >= 0) {
            this.pickDecal(hit);
            if (touch) touch.decal = hit;
        } else if (this.picked >= 0) this.pickDecal(-1);
        else this.placeDecal(on);
    }

    /** A detail picked to change (it glows; the panel's row turns to changing it), or none (-1). */
    private pickDecal(index: number): void {
        this.picked = index;
        this.car?.pickDecal(index);
        this.detailPanel.setEditing(index >= 0);
        this.customize?.setEditing(index >= 0);
        this.garagePanel?.relayout();
        this.placePanel();
    }

    /** A detail put on the car there (the shape and colour in hand), with a little sparkle. */
    private placeDecal(on: { point: THREE.Vector3; normal: THREE.Vector3 }): void {
        const car = this.car!;
        const { point: local, normal } = this.toCar(on);
        CleanAudio.play('pop', 1, 1.1);
        car.addDecal(this.detailPanel.shapeKind, local, normal, TOOL.detail.radius, this.paintColor);
        if (this.teaching === 'detail') {
            this.teaching = null;
            this.hud.setHint('');
        }
        CleanAnalytics.toolUsed('detail');
        const points = Array.from({ length: 10 }, () => on.point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)));
        this.burst.at(points);
    }

    /** The button that sends a styled car off: green, a chequered flag. */
    private buildGoButton(): void {
        const back = slice('btn_green', 132, 116, 0.9);
        const flag = icon('flag', 82);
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

    /** Top left: the settings button (a gear on a navy button): it opens the settings (the music, the sounds). */
    private buildSettingsButton(): void {
        // (The synthwave HUD's glass tab.)
        const back = GARAGE.on ? tabBack(false, 60) : slice('btn_idle', 62, 56, 0.6);
        const gear = sprite('Icon_Setting', 40);
        this.settingsButton.addChild(back, gear);
        this.settingsButton.eventMode = 'static';
        this.settingsButton.cursor = 'pointer';
        this.settingsButton.on('pointerdown', () => {
            gsap.fromTo(this.settingsButton.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            this.release();
            this.settings.setOpen(true);
            gsap.fromTo(gear, { rotation: 0 }, { rotation: Math.PI / 3, duration: 0.35, ease: 'power2.out' });
        });
    }

    /** Under the settings: the garage wall's button (a garage, its door half up, on a blue button; a red dot: something new). */
    private buildGarageButton(): void {
        const back = slice('btn_blue', 62, 56, 0.6);
        const house = glyph('hud_icon_garage', 40);
        this.garageDot = baked(new PIXI.Graphics().lineStyle(3, 0xffffff).beginFill(0xe8343c).drawCircle(0, 0, 9).endFill());
        this.garageDot.position.set(24, -20);
        this.garageButton.addChild(back, house, this.garageDot);
        this.garageButton.eventMode = 'static';
        this.garageButton.cursor = 'pointer';
        this.garageButton.on('pointerdown', () => {
            gsap.fromTo(this.garageButton.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            this.release();
            this.garage.setOpen(true);
        });
    }

    /** The sticker this car asks for isn't on it yet. */
    private decalPending(car: DirtyCar): boolean {
        return this.carJobs.decal !== undefined && !car.hasDecal(this.carJobs.decal);
    }

    /** Clean, with the styling got: a brush beside the flag (style it, or send it off as it is). */
    private buildStyleButton(): void {
        const back = slice('btn_blue', 132, 116, 0.9);
        const brush = toolPicture('spray', 78, (t) => drawIcon(t));
        brush.y = -4;
        this.styleButton.addChild(back, brush);
        this.styleButton.eventMode = 'static';
        this.styleButton.cursor = 'pointer';
        this.styleButton.visible = false;
        this.styleButton.on('pointerdown', () => {
            const chosen = this.styleChosen;
            this.styleChosen = null;
            CleanAudio.play('tap');
            chosen?.();
        });
    }

    /** Where a tool's slot is on the dock (the UI's space); the dock's middle if it's not on it now. */
    private toolSpot(tool: Tool): PIXI.Point {
        const parent = this.gift.parent ?? this.game.uiLayer;
        const spot = this.toolbar.has(tool) ? this.toolbar.toGlobal(this.toolbar.spotOf(tool)) : this.toolbar.toGlobal(new PIXI.Point(0, 0));
        return parent.toLocal(spot);
    }

    /** Under the cash: the hint button (a bulb on a yellow button). */
    private buildHintButton(): void {
        const back = slice('btn_yellow', 62, 56, 0.6);
        const bulb = glyph('hud_icon_bulb', 38);
        this.hintButton.addChild(back, bulb);
        this.hintButton.eventMode = 'static';
        this.hintButton.cursor = 'pointer';
        this.hintButton.visible = false;
        this.hintButton.on('pointerdown', () => {
            gsap.fromTo(this.hintButton.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            CleanAudio.play('sparkle', 0.7, 1.2);
            CleanAnalytics.hint(CleanProgress.cars + 1);
            this.useHint();
        });
    }

    /** A hint: what's left of the job in hand flashes (bright, a while), and the camera goes to the part with most left. */
    private useHint(): void {
        const car = this.car;
        if (!car || this.phase !== 'cleaning') return;
        this.hintAt = this.time;
        let worst = -1;
        let least = Infinity;
        PARTS.forEach((_, k) => {
            if (!car.partHas(k)) return;
            const done = car.partProgress(k);
            if (done < partDoneAt(k) && done < least) {
                least = done;
                worst = k;
            }
        });
        if (worst >= 0) this.focusOn(this.spotForPart(worst));
    }

    /** The paint and detail panel over the toolbar (smaller if it must be). */
    private placePanel(): void {
        const safe = Game.safeScreenData ?? Game.overlayScreenData;
        if (!safe) return;
        const colors = this.detailPanel.colors;
        const bar = colors.getLocalBounds();
        const top = GARAGE.on ? GARAGE_LAYOUT.top : safe.topLeft.y + COLOR_BAR.top;
        const bottom = this.toolbar.y - 70 * this.toolbar.scale.y - 10;
        const colorFit = Math.min(1, (bottom - top) / Math.max(1, bar.height));
        colors.scale.set(colorFit);
        colors.position.set(safe.topLeft.x + 10 + (bar.width / 2) * colorFit, (top + bottom) / 2);
        const box = this.detailPanel.getLocalBounds();
        const detail = this.tool === 'detail';
        const availableHeight = detail ? bottom - top : safe.height;
        const scale = Math.min(1, detail ? availableHeight / Math.max(1, box.height) : (safe.width - 24) / Math.max(1, box.width));
        this.detailPanel.scale.set(scale);
        if (detail && this.picked < 0) {
            this.detailPanel.position.set(colors.x + (bar.width / 2) * colorFit + (box.width / 2) * scale + 2, (top + bottom) / 2);
        } else if (detail) {
            this.detailPanel.position.set(safe.topLeft.x + safe.width / 2, this.toolbar.y - 60 * this.toolbar.scale.y - (box.height / 2) * scale - 4);
        } else {
            this.detailPanel.position.set(safe.topLeft.x + safe.width / 2, this.toolbar.y - 70 * this.toolbar.scale.y - (box.height / 2) * scale - 6);
        }
        this.goButton.position.set(safe.topLeft.x + safe.width / 2, safe.topLeft.y + 260);
        this.goAt = safe.topLeft.x + safe.width / 2;
        this.choiceY = safe.topLeft.y + safe.height - STYLE_CHOICE.up;
        this.styleTopY = safe.topLeft.y + STYLE_CHOICE.top;
        this.styleButton.position.set(this.goAt - STYLE_CHOICE.apart, this.choiceY);
        this.settingsButton.position.set(safe.topLeft.x + 14 + 36, safe.topLeft.y + 44);
        this.garageButton.position.set(safe.topLeft.x + 14 + 36, safe.topLeft.y + 112);
        // (The new tool's card: top middle, between the buttons and the tabs; not moved while it's flying.)
        if (!this.gift.showing) {
            this.gift.position.set(safe.topLeft.x + safe.width / 2, safe.topLeft.y + GIFT_AT);
            this.gift.scale.set(Math.min(1, (safe.width - 260) / 200));
        }
        this.hintButton.position.set(safe.topLeft.x + safe.width - 14 - 36, safe.topLeft.y + 112);
    }

    /** Keep the selected sticker's actions close, joined to the exact point being edited. */
    private positionEditActions(): void {
        if (!this.editLine.visible || !this.car) return;
        const world = this.car.decalWorldPoint(this.picked);
        if (!world) {
            this.editLine.visible = this.detailPanel.editActions.visible = false;
            return;
        }
        this.threeCamera.updateMatrixWorld();
        const ndc = world.clone().project(this.threeCamera);
        const screenPoint = new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight);
        const parent = this.detailPanel.editActions.parent ?? this.game.uiLayer;
        const point = parent.toLocal(screenPoint);
        const safe = Game.safeScreenData ?? Game.overlayScreenData;
        const minX = safe ? safe.topLeft.x + 76 : 76;
        const maxX = safe ? safe.topLeft.x + safe.width - 76 : window.innerWidth - 76;
        const minY = safe ? safe.topLeft.y + 72 : 72;
        const x = Math.max(minX, Math.min(maxX, point.x));
        const y = Math.max(minY, point.y - 82);
        this.detailPanel.editActions.position.set(x, y);
        this.editLine.clear().lineStyle(3, 0xffd23c, 0.95).moveTo(point.x, point.y - 6).lineTo(x, y + 27);
        this.editLine.lineStyle(0).beginFill(0xffd23c).drawCircle(point.x, point.y, 5).endFill();
    }

    /** The tool in hand if it's held on to work (the washer, the paint gun), not rubbed. */
    private get held(): Washer | SprayCan | null {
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
        CleanAudio.loop('rub', moved * SOUND.rub);
        if (this.tool === 'sponge' && this.time - this.bubbledAt > SOUND.bubbleEvery && Math.random() < moved * SOUND.bubbles) {
            this.bubbledAt = this.time;
            CleanAudio.play('bubble');
        }
        this.workAt(on, moved * this.reachOf(this.tool).rate);
    }

    /** The tool in hand at work on the car there, `amount` of it; what's in the way said. */
    private workAt(on: { point: THREE.Vector3; normal: THREE.Vector3 }, amount: number): void {
        const car = this.car!;
        if (WHOLE[this.tool]) {
            car.workAll(this.tool);
            CleanAnalytics.toolUsed(this.tool);
            return;
        }
        const local = car.collider.worldToLocal(on.point.clone());
        const inverse = new THREE.Matrix4().copy(car.collider.matrixWorld).invert();
        const normal = on.normal.clone().transformDirection(inverse);
        const { gained, blocked } = car.work(this.tool, local, normal, this.reachOf(this.tool).radius, amount);
        if (gained > 0) CleanAnalytics.toolUsed(this.tool);
        if (gained > SOUND.gained && this.time - this.chunkAt > SOUND.chunkEvery) {
            if (this.tool === 'washer') {
                // (Crust coming off: the hiss swells and rises a little, a moment.)
                this.chunkAt = this.time;
            } else if (this.tool === 'cloth') {
                this.chunkAt = this.time;
                CleanAudio.play('glass');
            }
        }
        if (gained <= 1e-6 && blocked > 0 && this.time - this.toastAt > (this.warned ? BLOCKED.again : BLOCKED.every)) {
            const needed = this.neededFor(this.tool);
            const layer = TOOL_INFO[needed].layer;
            const known = !!layer && car.has(layer) && car.progress(layer) >= BLOCKED.enough;
            if (!known) {
                this.toastAt = this.time;
                if (!this.warned) CleanAudio.play('error');
                this.warned = true;
                this.toolbar.callFor(needed);
                this.popTool(needed, on.point);
                CleanAnalytics.blocked(needed, CleanProgress.cars + 1);
            }
        }
    }

    /** The tool that's needed, its picture popping up where the finger is on the car (rising, fading). */
    private popTool(tool: Tool, world: THREE.Vector3): void {
        this.threeCamera.updateMatrixWorld();
        const ndc = world.clone().project(this.threeCamera);
        const layer = this.hud.front;
        const at = layer.toLocal(new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight));
        const pop = new PIXI.Container();
        // (On a soft dark disc, so it reads over any paint.)
        const disc = baked(new PIXI.Graphics().beginFill(0x0b1628, 0.55).drawCircle(0, 0, 40).endFill());
        pop.addChild(disc, toolPicture(tool, 64, (t) => drawIcon(t)));
        pop.position.set(at.x, at.y - 30);
        layer.addChild(pop);
        const timeline = gsap.timeline({ onComplete: () => pop.destroy({ children: true }) });
        timeline.fromTo(pop.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
        timeline.to(pop, { y: at.y - 80, duration: 1.1, ease: 'power1.out' }, 0);
        timeline.to(pop, { alpha: 0, duration: 0.3 }, 0.85);
    }

    /** What's needed first where this tool's held up: crust (the washer), else dirt (the sponge). */
    private neededFor(tool: Tool): Tool {
        const car = this.car;
        if (tool === 'sponge' || !car) return 'washer';
        return car.has('caked') && car.progress('caked') < DONE.at ? 'washer' : 'sponge';
    }

    /** A tool in hand (the toolbar). */
    private pickTool(tool: Tool, interacted = false): void {
        if (interacted) CleanAnalytics.toolPicked(tool);
        if (tool === this.tool && this.toolbar) {
            this.toolbar.select(tool);
            return;
        }
        this.release();
        this.tool = tool;
        this.toolbar.select(tool);
        this.pickDecal(-1);
        // (Where it's needed on the car flashes.)
        this.pickedAt = this.time;
        CleanAudio.play('tap');
        // The paint gun and the detail tool: the panel (just the colours for the gun).
        this.detailPanel.visible = tool === 'spray' || tool === 'detail' || tool === 'bucket';
        this.detailPanel.setMode(tool === 'detail' ? 'detail' : 'paint');
        this.customize?.setTool(tool);
        if (tool === 'bucket' || tool === 'spray') this.paintTool = tool;
        this.garagePanel?.relayout();
        this.placePanel();
    }

    /** The wash done: the first finisher this car needs is called for. */
    private callFinish(): void {
        const car = this.car;
        if (!car) return;
        const tool = car.has('grime') ? 'cloth' : car.has('bare') ? 'wax' : car.has('coat') ? 'spray' : null;
        if (tool) this.toolbar.callFor(tool);
    }

    /**
     * The dock shows only the section being done (the wash, then the finish, then the styling): the tools of it this car
     * needs. A new section's tools pop in and its first is taken up. `force`: this section, whatever's left.
     */
    private showSection(car: DirtyCar, force?: 'wash' | 'finish' | 'style'): void {
        const left = (tool: Tool) => {
            if (tool === 'detail') return this.decalPending(car);
            const layer = TOOL_INFO[tool].layer;
            return !!layer && car.has(layer) && car.progress(layer) < DONE.at;
        };
        const section =
            SECTIONS.find((s) => s.id === force) ??
            SECTIONS.find((s) => s.tools.some((tool) => this.tools.includes(tool) && left(tool))) ??
            SECTIONS[SECTIONS.length - 1];
        const owned = section.tools.filter((tool) => this.tools.includes(tool) && (section.id !== 'finish' || needs(car, tool)));
        const next = section.id === 'finish' ? owned.filter(left).slice(0, 1) : [];
        const only = next.length ? next : owned;
        if (section.id === this.section && only.join() === this.sectionShown) return;
        const first = this.section !== null;
        // (The section just done: its last specks gone, so nothing of it stands in the next one's way.)
        const before = SECTIONS.find((s) => s.id === this.section);
        if (before && before.id !== section.id && !force) car.cleanOut(before.tools.map((tool) => TOOL_INFO[tool].layer).filter((layer): layer is Layer => !!layer));
        this.section = section.id;
        this.sectionShown = only.join();
        this.toolbar.setTools(this.tools, (tool) => needs(car, tool) || (tool === 'washer' && car.has('dirt')), null, only);
        this.placeToolbar();
        this.placePanel();
        const pick = only.find(left) ?? only[0];
        if (pick) {
            this.pickTool(pick);
            if (first) {
                this.toolbar.callFor(pick);
                CleanAudio.play('complete');
            }
        }
        this.teachIfDue();
    }

    /**
     * A tool this car brings for the first time: its "NEW" and its hint, once it's time to use it (its section on the
     * dock), not before; once a car.
     */
    private teachIfDue(): void {
        const tool = this.teaching;
        if (!tool || this.phase !== 'cleaning' || !this.toolbar.has(tool)) return;
        if (!this.giftGiven) {
            this.giftGiven = true;
            if (GIFT_ON.on) {
                CleanAnalytics.gift(tool);
                this.gift.give(tool, () => this.toolSpot(tool), () => this.toolbar.callFor(tool));
            }
        }
        if (this.taught) return;
        this.taught = true;
        if (!GIFT_ON.on) this.hud.announce(`NEW: ${TOOL_INFO[tool].name}!`, 1.4);
        this.hud.setHint(TOOL_INFO[tool].hint);
        this.toolbar.callFor(tool);
    }

    /** A job nearly done (DONE.snap): what's left of it's cleaned off, sparkling (the last specks never hold it up). */
    private snapJobs(car: DirtyCar): void {
        for (const layer of ['caked', 'dirt', 'grime', 'bare', 'coat'] as Layer[]) {
            if (!car.has(layer)) continue;
            const done = car.progress(layer);
            if (done < DONE.snap || done >= 1) continue;
            car.cleanOut([layer]);
            this.burst.at(Array.from({ length: 14 }, () => car.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3((Math.random() - 0.5) * 2.6, 0.3 + Math.random() * 1.1, (Math.random() - 0.5) * 2.6))));
        }
    }

    /** The toolbar at the foot, beside the camera button (smaller if it must be). */
    private placeToolbar(): void {
        const safe = Game.safeScreenData ?? Game.overlayScreenData;
        if (!safe) return;
        // (It leans: its foot reaches out to the left; kept clear of the edge. Its panel's edge round its slots: 48.)
        const room = safe.width - 150;
        this.toolbar.scale.set(Math.min(1, room / Math.max(1, this.toolbar.across + 48)));
        const lean = Math.abs(Math.tan(SKEW)) * 70 * this.toolbar.scale.y;
        this.toolbar.position.set(safe.topLeft.x + 16 + lean + room / 2, safe.topLeft.y + safe.height - 84);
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
            CleanAudio.play('sparkle', 1, 0.95 + Math.random() * 0.15);
            this.payAt(CASH.part, car.partMiddleWorld(part));
        }
    }

    /** Cash paid, its coin popping up where `world` is on screen. */
    private payAt(amount: number, world: THREE.Vector3): void {
        // (The race's garage pays nothing: styling the car will cost, later, as part of the race's economy.)
        if (amount <= 0 || GARAGE.on) return;
        CleanProgress.pay(amount);
        CleanAudio.play('coins');
        if (this.ftue) {
            this.hud.setCash(CleanProgress.cash);
            return;
        }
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
        const back = slice('btn_green', 84, 76, 0.7);
        const camera = this.cameraIcon;
        camera.addChild(glyph('PictoIcon_Camera', 44));
        const out = this.backIcon;
        out.addChild(glyph('PictoIcon_Zoom_Out', 42));
        out.visible = false;
        camera.y = out.y = -3;
        this.button.addChild(back, camera, out);
        this.button.eventMode = 'static';
        this.button.cursor = 'pointer';
        this.button.visible = false;
        this.button.on('pointerdown', () => {
            gsap.fromTo(this.button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            CleanAudio.play('tap');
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
            const glass = glyph(sign > 0 ? 'PictoIcon_Zoom_In' : 'PictoIcon_Zoom_Out', 42);
            glass.y = -1;
            button.addChild(slice('btn_blue', 66, 60, 0.7), glass);
            button.eventMode = 'static';
            button.cursor = 'pointer';
            button.visible = false;
            button.on('pointerdown', () => {
                gsap.fromTo(button.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                CleanAudio.play('tap', 0.8, sign > 0 ? 1.1 : 0.9);
                this.zoomBy(sign);
            });
        }
        for (const [button, angle, act] of arrows) {
            const arrow = baked(new PIXI.Graphics().beginFill(0xffffff).drawPolygon([-13, 8, 13, 8, 0, -10]).endFill());
            arrow.rotation = angle;
            arrow.y = -2;
            button.addChild(slice('btn_blue', 72, 64, 0.7), arrow);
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

    /** The spots on this car (its own frame, from its size): its front, back, roof, and each side at its front wheel, its middle and its back wheel. */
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
            for (const along of [0.22, 0, -0.22]) {
                spots.push({ local: new THREE.Vector3(middle.x + size.x * along, low, s > 0 ? box.max.z : box.min.z), normal: new THREE.Vector3(0, 0, s), roof: false });
            }
        }
        return spots;
    }

    /** The markers on the car's spots, shown (one each, tap to get close) or gone. */
    private showSpots(on: boolean): void {
        if (on === this.marks.visible) return;
        this.marks.visible = on;
        if (on) CleanAudio.play('pop');
        if (!on || !this.car) return;
        this.spots = this.spotsOf(this.car);
        while (this.marks.children.length < this.spots.length) {
            const mark = new PIXI.Container();
            const shadow = baked(new PIXI.Graphics().beginFill(0x000000, 0.35).drawCircle(0, 5, 32).endFill());
            const disc = baked(new PIXI.Graphics().lineStyle(5, 0x071a3c).beginFill(0xffffff).drawCircle(0, 0, 30).endFill()
                .lineStyle(0).beginFill(0x2f86f0).drawCircle(0, 0, 24).endFill().beginFill(0x56b8ff).drawEllipse(0, -8, 18, 12).endFill());
            mark.addChild(shadow, disc, glyph('PictoIcon_Search', 34));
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
        CleanAudio.play('whoosh');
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
        this.car?.endStroke();
    }

    // ---------------------------------------------------------------- each frame

    public update(delta: number): void {
        this.time += delta;
        CleanAudio.update(delta);
        // The turntable's spin dying away (when no finger's turning it).
        if (this.touch?.mode !== 'turn' && this.turning && !this.focused) {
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
                held.aim(on.point, on.normal, this.threeCamera);
                // (On the car: the hiss, swelling and rising a little as something comes off.)
                const biting = this.time - this.chunkAt < 0.25;
                CleanAudio.loop('spray', biting ? 1.25 : 1, biting ? 1.08 : 1);
                this.workAt(on, this.reachOf(this.tool).rate * delta);
            } else if (ground) {
                // Off the car: still spraying, the floor wet where it lands.
                held.aim(ground, this.floor.normal, this.threeCamera);
                CleanAudio.loop('spray', 0.75, 0.9);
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
        this.toolbar.visible = (this.working || this.phase === 'entering') && !this.ftue && !this.upgrading;
        this.checklist.visible = (this.toolbar.visible || this.phase === 'finishing') && !this.ftue && !this.detailPanel.visible && !GARAGE.on;
        this.garagePanel?.tick(delta);
        // (Styling: the progress done with; the flag and the keep heart there instead.)
        this.hud.showParts(this.progressShown && this.phase !== 'styling' && !CUSTOM.on, !this.ftue && !GARAGE.on);
        const choosing = this.phase === 'choosing';
        const styling = this.phase === 'styling';
        this.goButton.visible = styling || choosing;
        // (Choosing: brush and flag at the foot, where the dock was. Styling: the flag and the keep heart at the top, where the
        // progress was: the dock and the paint panel at the foot.)
        this.goButton.position.set(choosing ? this.goAt + STYLE_CHOICE.apart : this.goAt + STYLE_CHOICE.apart * 0.55, choosing ? this.choiceY : this.styleTopY);
        if (this.goButton.visible) this.goButton.scale.set((choosing ? 0.9 : 0.62) * (1 + Math.sin(this.time * 5) * 0.05));
        this.styleButton.visible = choosing;
        if (choosing) this.styleButton.scale.set(0.9 * (1 + Math.sin(this.time * 5 + 1.5) * 0.05));
        if (choosing || this.upgrading) this.detailPanel.visible = false;
        this.detailPanel.colors.visible = this.detailPanel.visible;
        this.detailPanel.editActions.visible = this.detailPanel.visible && this.picked >= 0;
        this.editLine.visible = this.detailPanel.editActions.visible;
        this.positionEditActions();
        if (this.car && this.checklist.visible) {
            const car = this.car;
            const after = this.phase === 'finishing' || this.phase === 'choosing' || this.phase === 'styling';
            this.checklist.update(delta, (key) => (after ? 1 : key === 'decal' ? (this.decalPending(car) ? 0 : 1) : car.progress(key)));
            this.hud.stages.update(delta, (tool) => (after ? 1 : car.progress(TOOL_INFO[tool].layer!)));
        }
        if (this.car) for (const tool of this.tools) {
            const layer = TOOL_INFO[tool].layer;
            this.toolbar.setDone(tool, !!layer && this.car.has(layer) && this.car.progress(layer) >= DONE.at);
        }
        if (this.car && this.phase === 'cleaning' && this.finish.rare && RARE_GLEAM.on) {
            const car = this.car;
            if (!this.revealed && car.clean >= RARE_GLEAM.at) {
                this.revealed = true;
                this.gleamedAt = this.time;
                CleanAnalytics.rare(this.finish.id);
                car.gleam();
                CleanAudio.play('sparkle', 1, 1.25);
                CleanAudio.play('glass', 0.8, 1.4);
            } else if (this.revealed && this.time - this.gleamedAt > RARE_GLEAM.every) {
                this.gleamedAt = this.time;
                car.gleam();
            }
        }
        this.garageButton.visible = CarCollection.count > 0 && !this.ftue && !GARAGE.on;
        this.garageDot.visible = CarCollection.unseen;
        if (this.car && this.phase === 'cleaning' && !CUSTOM.on) {
            this.snapJobs(this.car);
            this.showSection(this.car);
            this.cleaningTime += delta;
        }
        // A new tool's hint, till its job's under way.
        if (this.teaching && this.car) {
            const layer = TOOL_INFO[this.teaching].layer;
            if (layer && this.car.progress(layer) > 0.35) {
                this.teaching = null;
                this.hud.setHint('');
            }
        }
        // (The camera's modes: not in the race's garage, it's all the car's look and its upgrades.)
        this.button.visible = this.working && this.cameraShown && !GARAGE.on;
        this.hintButton.visible = this.phase === 'cleaning' && this.cameraShown && !GARAGE.on;
        // (The arrow buttons: hidden. Close to a spot, dragging off the car moves the camera round it instead; ARROWS brings them back.)
        this.upButton.visible = this.downButton.visible = this.leftButton.visible = this.rightButton.visible = ARROWS.shown && this.button.visible && !!this.focused;
        this.zoomIn.visible = this.zoomOut.visible = this.button.visible;
        // The parts: the map, those done flashing and paying; what's left of the job in hand glowing near the end.
        this.map.visible = this.checklist.visible;
        if (this.car && this.phase === 'cleaning') {
            const car = this.car;
            this.map.update(delta, (part) => car.partProgress(part), (part) => car.partHas(part), partDoneAt);
            this.partsDone(car, car.takeDone());
            const layer = TOOL_INFO[this.tool].layer;
            const glow = !!layer && car.has(layer) && (REVEAL.always || car.progress(layer) >= REVEAL.from);
            // (Just picked up: where it's needed flashes bright, fading.)
            const since = this.time - this.pickedAt;
            const hinted = this.time - this.hintAt;
            const flash = Math.max(
                since < REVEAL.pickedFor ? REVEAL.picked * (1 - since / REVEAL.pickedFor) : 0,
                hinted < REVEAL.hintFor ? REVEAL.hint * (1 - hinted / REVEAL.hintFor) : 0,
            );
            car.reveal(layer, Math.max(glow ? REVEAL.strength : 0, flash));
        } else this.car?.reveal(null, 0);
        this.burst.update(delta, this.threeCamera.quaternion);
        if (this.coach.showing) {
            const { car, side } = this.coachSpots();
            this.coach.update(delta, car, side, this.tapSpot());
        }
        // The floor arrows: while it's there to turn (and the whole car's in view), softly pulsing.
        const arrowsOn = this.turning && !this.focused;
        for (const arrow of this.floorArrows) {
            arrow.visible = arrowsOn;
            // (Brighter while the hand shows the turn.)
            const bright = this.coach.showing === 'turn' ? 0.3 : 0;
            (arrow.material as THREE.MeshBasicMaterial).opacity = 0.45 + bright + Math.sin(this.time * 3) * 0.15;
        }
        if (this.marks.visible) this.placeSpots();
        if (this.car && this.phase === 'cleaning' && !GARAGE.on) {
            const clean = this.car.clean;
            this.hud.setClean(clean);
            this.hint(clean);
            if (clean >= DONE.at && !this.decalPending(this.car)) void this.finishCar();
        }
        super.update(delta);
    }

    /** The first car's lessons, shown: scrub it (the sponge over it), then turn it (a hand swiping beside it). */
    private hint(clean: number): void {
        if (this.teaching) return;
        if (this.hinted === 'scrub' && clean > 0.03) {
            this.hinted = 'turn';
            this.coach.hide();
            // (Scrubbing: now there's progress to show.)
            this.progressShown = true;
        }
        if (this.hinted === 'turn' && clean > 0.3) {
            if (this.turned > 0.8) {
                this.hinted = this.ftue ? 'camera' : 'none';
                this.coach.hide();
            } else this.coach.show('turn');
        }
        // The camera, once it's been a while: its button pops in, a hand taps it; then a hand taps a spot; close up, done.
        if (this.hinted === 'camera' && !this.cameraShown && this.cleaningTime > LESSON.cameraAfter && clean > LESSON.cameraFrom) {
            this.cameraShown = true;
            for (const button of [this.button, this.zoomIn, this.zoomOut]) gsap.fromTo(button.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.5)' });
        }
        if (this.hinted === 'camera' && this.cameraShown) {
            if (this.marks.visible) this.hinted = 'spot';
            else this.coach.show('tap');
        }
        if (this.hinted === 'spot') {
            if (this.focused) {
                this.hinted = 'none';
                this.coach.hide();
            } else if (!this.marks.visible) this.hinted = 'camera';
            else this.coach.show('tap');
        }
    }

    /** Where the coach shows its moves: over the car's middle, and on the floor in front of it, under it on screen (this frame's screen). */
    private coachSpots(): { car: PIXI.Point; side: PIXI.Point } {
        const toScreen = (world: THREE.Vector3) => {
            const ndc = world.project(this.threeCamera);
            return this.coach.toLocal(new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight));
        };
        return { car: toScreen(new THREE.Vector3(0, 0.75, 0.3)), side: toScreen(new THREE.Vector3(0, 0.02, 2.05)) };
    }

    /** Where the coach's hand taps: the camera button (its lesson), then a spot on the car (shown). */
    private tapSpot(): PIXI.IPointData | undefined {
        if (this.hinted === 'camera') return this.coach.toLocal(this.button.getGlobalPosition());
        if (this.hinted === 'spot') {
            const mark = this.marks.children.find((child) => child.visible);
            return mark ? this.coach.toLocal(mark.getGlobalPosition()) : undefined;
        }
        return undefined;
    }

    /**
     * Debug (Progression's custom mode): on, the vehicle's cleaned at once (paint only takes on clean paint) and the dock's
     * the paint gun and the detail tool (their panel: colours, stickers, stripes); off, the dock's back to cleaning.
     */
    private setCustom(on: boolean): void {
        const car = this.car;
        if (!car || !this.working) return;
        this.section = null;
        if (!on) {
            this.tools = toolsFor(CleanProgress.cars);
            this.showSection(car);
            return;
        }
        this.tools = GARAGE.on ? (['bucket', 'spray', 'detail'] as Tool[]) : [...new Set([...this.tools, ...(['spray', 'detail'] as Tool[])])];
        car.cleanOut(['dirt', 'caked', 'grime']);
        this.coach.hide();
        this.teaching = null;
        this.showSection(car, 'style');
        this.pickTool(GARAGE.on ? 'bucket' : 'spray');
    }

    /** Debug (Progression): start over (no cars cleaned, no cash), the first car's lessons again. */
    private startOver(): void {
        CleanProgress.reset();
        this.hinted = 'scrub';
        this.turned = 0;
        this.hud.setCash(0);
        this.coach.hide();
        this.rebuildCar();
    }

    // ---------------------------------------------------------------- the frame

    /** How the camera sees the car (for what can be reached on it): as resize places it. */
    private carView = { fov: VIEW.fov, distance: 10, tilt: VIEW.tilt, targetY: VIEW.target.y };

    /** The camera far enough back to see the car whichever way it's turned, looking down at it a little. */
    /** How far back the camera stands for the vehicle in (and the screen's shape): the whole view's distance, the car's view. */
    private sizeView(): void {
        const camera = this.threeCamera;
        camera.fov = VIEW.fov;
        const vertical = THREE.MathUtils.degToRad(camera.fov);
        const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
        // (Portrait: the car faces the player as it comes in, so not all its length need fit across; turned, its ends may
        // go past the edges a little.)
        const length = this.vehicleLength * VIEW.room;
        // (The race's garage: all of it across, whichever way it's turned, and up and down in the space the panels leave.)
        const distance = GARAGE.on
            ? Math.max((length * GARAGE_VIEW.across) / 2 / Math.tan(horizontal / 2) / this.band.across, (length * GARAGE_VIEW.tall) / Math.tan(vertical / 2) / Math.max(0.2, this.band.share))
            : Math.max((length * VIEW.across) / 2 / Math.tan(horizontal / 2), (length * 0.55) / Math.tan(vertical / 2));
        this.baseDistance = distance;
        this.carView = { fov: camera.fov, distance, tilt: VIEW.tilt, targetY: VIEW.target.y };
        camera.updateProjectionMatrix();
    }

    public resize(): void {
        this.sizeView();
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
            const right = safe.topLeft.x + safe.width;
            this.button.position.set(right - 58, safe.topLeft.y + safe.height - 84);
            // (Zoom: a column above the camera button. The arrows: a cross to its left.)
            this.zoomIn.position.set(right - 50, this.button.y - 166);
            this.zoomOut.position.set(right - 50, this.button.y - 94);
            const cx = right - 230;
            const cy = this.button.y - 322;
            this.upButton.position.set(cx, cy - 72);
            this.downButton.position.set(cx, cy + 72);
            this.leftButton.position.set(cx - 80, cy);
            this.rightButton.position.set(cx + 80, cy);
            // TASKS (left) and COVERAGE (right): flush to their sides, their title tabs on one line, the same size.
            const panels = Math.min(1, safe.width / 640);
            const tabs = safe.topLeft.y + PANELS_AT;
            // (The map smaller than the list: a glance, not a panel to read.)
            const map = panels * MAP_SIZE;
            this.map.scale.set(map);
            this.map.fitTitle(MAP_SIZE);
            this.map.position.set(safe.topLeft.x + safe.width - 14 - (MAP.width / 2) * map, tabs + (MAP.height / 2) * map);
            this.checklist.scale.set(panels);
            this.checklist.position.set(safe.topLeft.x + 14, tabs);
            // The hint sits below the panel tabs, spanning the screen so instructions wrap naturally instead of breaking
            // almost every word. The panels remain readable while the new-tool lesson is showing.
            const middle = safe.topLeft.x + safe.width / 2;
            this.hud.setHintRoom(middle, tabs + 94, safe.width - 80);
        }
        this.placeToolbar();
        this.placePanel();
        if (safe) {

        }
        this.hud.reposition();
        this.settings.reposition();
        this.garage.reposition();
        this.garagePanel?.reposition();
        this.fitGarage(false);
    }

    /**
     * The race's garage: the space between the ratings and the panels at the foot (the upgrades page, or the dock and the
     * paint panel over it) measured; the camera stood back for the car to fit it, its picture moved down into it (the
     * view's offset). Eased (a tab changed) or at once.
     */
    private fitGarage(ease: boolean): void {
        const camera = this.threeCamera;
        const screen = Game.overlayScreenData;
        const safe = Game.safeScreenData ?? screen;
        if (!GARAGE.on || !screen || !safe) {
            camera.clearViewOffset();
            return;
        }
        // (The room: under the ratings' card, over the tab bar (the upgrades) or the customizing's sheet; right of its belt.
        // The card and the sheet laid out first: where they end now.)
        this.garagePanel?.reposition();
        const { top, bottom, left, right } = GARAGE_LAYOUT;
        const height = Math.max(60, bottom - top);
        const band = {
            share: height / screen.height,
            shift: (top + bottom) / 2 - (screen.topLeft.y + screen.height / 2),
            shiftX: (left + right) / 2 - (screen.topLeft.x + screen.width / 2),
            across: Math.max(0.2, (right - left) / screen.width),
        };
        this.band = band;
        this.sizeView();
        const apply = () => camera.setViewOffset(screen.width, screen.height, -this.shown.shiftX, -this.shown.shift, screen.width, screen.height);
        gsap.killTweensOf(this.shown);
        gsap.killTweensOf(this.view);
        if (ease) {
            gsap.to(this.shown, { shift: band.shift, shiftX: band.shiftX, duration: GARAGE_VIEW.ease, ease: 'power2.inOut', onUpdate: apply });
            this.moveView(this.wholeView(), GARAGE_VIEW.ease);
        } else {
            this.shown.shift = band.shift;
            this.shown.shiftX = band.shiftX;
            apply();
            Object.assign(this.view, this.wholeView());
            this.placeCamera();
        }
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
        window.removeEventListener('pointerdown', this.onFirstTouch, true);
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
        this.detailPanel.editActions.destroy({ children: true });
        this.editLine.destroy();
        this.goButton.destroy({ children: true });
        this.styleButton.destroy({ children: true });
        this.coach.destroy();
        this.settingsButton.destroy({ children: true });
        this.hintButton.destroy({ children: true });
        this.settings.destroy({ children: true });
        this.garage.destroy();
        this.gift.destroy();
        this.garageButton.destroy({ children: true });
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
