// RaceScene.ts
//
// Races, one after another: each a stretch of the endless track (RACE: short, longer as they go), the player rolling off
// at the back of five rivals; past them to the chequered arch; the end screen (the place and the coins it paid, at once):
// the garage (the car wash's scene, no dirt: upgrade the car, paint it, give it details) or the next race (a white flash).
// The garage button under the coins leaves a race at any time (nothing paid; a new start after).
// On the road: nitro cans (they fill the nitro bar; the button, or space / up / W, burns it: faster, the view wider),
// coins (paid with the race), and boost pads (a burst of speed). The player's car is theirs: its look from the garage. The first races can't be lost (RACE.unlosable: the rivals slower, easing off near
// the finish while they're ahead). Rivals keep to lanes, slow a little in bends; driving into one slows the player.
// Every car drives on its own ratings (CarStats: speed, acceleration, handling, weight), the player's with its upgrades
// on them; in a bump the heavier car shoves the lighter one more and is moved less.
//
// The look: the race's map (MapStyles: synthwave, the sunny coast; the races take them in turn): its sky (a picture, or
// drawn: stars and the striped sun), its haze the fog's colour, mountains far off all round, the road and the ground in its
// colours (a neon grid), palms along the road.
//
// The track: An endless road made as it's driven (TrackGenerator: straights, sweeps, tight
// bends, S's, hairpins, hills, rollers, bends over crests; wilder the further it goes), drawn a chunk at a time (TrackMesh)
// with palms, trees and lamps beside it. The car drives itself forward, faster and faster to its top speed; the player steers it
// across the road (no fixed lanes: anywhere between the kerbs), dragging left and right or with the arrow keys / A D. A
// bend pushes it to its outside (the faster, the more); the kerbs and grass slow it. The camera chases it low behind, along
// the road, leaning with its banks, its field widening with the speed.
//
// The route (TrackGenerator's ROUTE, the debug's Map panel): the road runs over floating islands, and between them over
// links: a loop (the car stays on its track all the way round; the camera turns over with it), a wind tunnel (no road:
// every car floats through it faster), a bridge. Off a road's land the steering's kept between the walls.

import { SHUFFLE } from '../ui/OfferCards';
import { UPGRADE_TIERS } from '../data/CarStats';
import { START_WORDS } from '../ui/RaceHud';
import { RESULT } from '../ui/RaceResult';
import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { ThreeScene } from 'core/scene/ThreeScene';
import ModelLoaderManager from 'core/three/ModelLoaderManager';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { ROUTE, TRACK, TrackGenerator, type LinkKind, type Sample } from '../track/TrackGenerator';
import { groundTexture, insideLimit, ISLAND, landLift, TRACK_MESH, TrackMesh, type Chunk } from '../track/TrackMesh';
import { MAPS, MAP_PICK, mapFor, type DrawnSky, type MapStyle } from '../track/MapStyles';
import { RaceHud } from '../ui/RaceHud';
import { RaceProgress } from '../data/RaceProgress';
import { CleanProgress } from '../data/CleanProgress';
import { CarCollection } from '../data/CarCollection';
import { MY_CARS, MyCars } from '../data/MyCars';
import { CleanAudio } from '../audio/CleanAudio';
import { SettingsPanel } from '../ui/Settings';
import { RaceAnalytics } from '../analytics/RaceAnalytics';
import { JOURNEY, journeyNext, takeOffer, type CarOffer } from '../data/CarJourney';
import { LEVELS, levelPlan, levelSeed, themedMap, type LevelPlan } from '../data/Levels';
import { Gameplay } from '../data/Gameplay';
import { SYNTH, SynthAudio } from '../audio/SynthAudio';
import SetupThree from 'core/scene/SetupThree';
import { CAR, CAR_LOOK, DirtyCar, applyCarLook, carLookOn, type CarStyle } from '../car/DirtyCar';
import { DOOR_FX } from '../ui/DoorTransition';
import { NITRO_CALL, PICKUP_UI } from '../ui/RaceHud';
import { SPARKLES, Sparkles } from '../fx/Sparkles';
import { CAR_FX, SkidMarks, SpeedLines, WheelTrails } from '../fx/CarFx';
import { LISTED_CARS, MADE_LOOKS, NICE, RIVAL_GRADES, gradeOf, looksOf, pickRivals, rivalAim } from '../data/RaceCars';
import { STAT_KEYS, STAT_PHYSICS, UPGRADE, baseStats, handlingOf, type CarStats, type Handling } from '../data/CarStats';

const MODELS = './race/models/';
/** The kit's car is 5.91 long: the cars and the scenery at this scale (a car 3.4 long). */
const KIT_SCALE = 3.4 / 5.91;
/** The palms are made in centimetres: to the road's units (as the kit's metres are). */
const PALM_SCALE = 0.01 * KIT_SCALE;

/**
 * The driving, whatever the car (its top speed, acceleration, steering and grip are its own: CarStats): off the road, its
 * top speed's share; how far a drag across the whole screen moves it (units); how hard a bend pushes it out (times its
 * turn and speed squared, over its grip); how far it may go past the kerbs (units, onto the grass); its lean into its
 * steering (radians); every car's speed (times: all slower or faster at once).
 */
export const DRIVE = { offRoad: 0.55, dragSpan: 16, push: 0.3, grassReach: 2.2, lean: 0.25, pace: 1 };
/**
 * The camera: how far behind, how high, how far ahead it looks and at what height; how quickly it catches up along the
 * road (higher: tighter) and across; how much of the car's steering it follows across, and its look; its field (degrees)
 * standing and at top speed. It has a weight of its own: its speed follows the car's (`inertia`: higher, sooner), so a
 * hit that slows the car lets the camera glide in close and settle back, never stop dead; it comes no nearer than a
 * share of `behind` (`closest`); its field eases to the speed's (`fovEase`: higher, sooner), no pop when the speed drops.
 */
export const CAM = {
    behind: 6.8, height: 2.7, lookAhead: 12, lookHeight: 1.1, along: 2.5, follow: 5, side: 0.6, lookSide: 0.4, fov: 58, fovFast: 74,
    inertia: 3, closest: 0.55, fovEase: 3,
};
/**
 * The camera round a loop (eased in as the loop comes, out after): how far behind, how high (towards the loop's middle),
 * how far ahead it looks and at what height (near the car: the loop's far side would take it out of the picture).
 */
export const LOOP_CAM = { behind: 8, height: 4.2, lookAhead: 2.5, lookHeight: 0.6 };
/**
 * The camera on a narrow screen (portrait), so the road's edges stay in view: it sees at least this wide across (degrees,
 * the field widened up and down to keep it); and, the narrower the screen (all of it at `narrow` width over height, none
 * at 1), this much further behind and higher, looking this much further ahead.
 */
export const PORTRAIT_CAM = { minWide: 54, narrow: 0.56, behind: 3, height: 1.6, lookAhead: 4 };
/** A test of a link: a new race with only that kind of link, the first this far in (units). */
export const LINK_TEST = { at: 80 };
/** The player's car: its size (times a car's in the car wash: 3.4 long). */
export const PLAYER = { size: 1 };
/** How the player's car is seen to work out its paint (the car wash's camera on it). */
const PAINT_VIEW = { fov: 40, distance: 9, tilt: 20, targetY: 0.6 };
/**
 * The nitro: how full a race starts, a can's worth, how fast it burns and fills by itself (a second); how quick it gets to
 * its top speed (the car's boost rating's: times its own), the view's widening (degrees).
 */
export const NITRO = { start: 0.34, perCan: 0.34, burn: 0.4, refill: 0.015, accel: 30, fov: 12 };
/**
 * A wind tunnel: the top speed in it (times, every car), the view's widening (degrees); the cars float in it (how high,
 * bobbing so much); how far ahead the car feels a link coming (its steering kept to the road from there).
 */
export const TUBE = { boost: 1.5, fov: 10, float: 0.45, bob: 0.12, feel: 8 };
/**
 * The magnet: how long it pulls (s); how far ahead (and behind) it pulls coins and cans in (units); its size on the road;
 * how much longer a far one takes to fly in (s a unit). Offered at a race's start (the badge to tap, for the first
 * `offerFor` units): taken, it pulls the whole race and none lie on the road.
 */
export const MAGNET = { seconds: 8, reach: 45, behind: 4, size: 1.3, farther: 0.012, offerFor: 90 };
/**
 * Fuel (its tank: the car's fuel rating, STAT_PHYSICS.tank: how far it goes): on; a fuel can every so far (a share of a
 * full tank each); the nitro burning it this many times faster; run dry, the car coasts down (units a second, each second)
 * and once it's stopped the race is lost (last); the first races (that can't be lost) never let it run dry, kept this
 * full at least (a share).
 */
export const FUEL = { on: true, canEvery: 260, row: 4, gap: 3.2, perCan: 0.14, nitroBurn: 1.6, coast: 7, easyReserve: 0.12, size: 1.4 };
/** A boost pad: the top speed over it (times), for how long (s), the view's widening (degrees); its colours (the garage's green: its back, its chevrons). */
/** The race's sound (SynthAudio's SYNTH has the rest): the low-gas alarm below this share of the tank. */
export const SOUND = { lowFuel: 0.22 };
export const PAD = { boost: 1.45, seconds: 1.1, fov: 8, back: '#0fae55', chevron: '#9dffc0' };
/**
 * Ramps (a debug switch: on, next race): one every so far, a lane wide, this long, this high at its lip; the jump after
 * it (along the road: how far, how high over the lip at its top); a burst of speed on it (s: the pad's); the car can't
 * steer from the ramp till it lands; leaning nose up and down with the arc (times its slope). In the air, along the
 * arc: coins (how many, bigger: easy to see) with a nitro can at the top, taken only in the air (how near in height).
 * Its look: the top magenta with cyan chevrons, its sides dark.
 */
export const RAMP = {
    on: true, every: 320, width: 3.4, length: 7, height: 1.4, flight: 34, peak: 3.2, seconds: 1.4, lockSteer: true, tilt: 0.55,
    coins: 6, can: true, airSize: 1.35, catch: 1.6,
    top: '#ff2ec7', chevron: '#8df3ff', side: 0x2a0d45,
};

/** How high over the road a car is, `x` along from a ramp's foot: up the ramp, then the arc down to the road (0 off it). */
function rampLift(x: number): number {
    const { length, height, flight, peak } = RAMP;
    if (x <= 0) return 0;
    if (x <= length) return (height * x) / length;
    const t = (x - length) / flight;
    if (t >= 1) return 0;
    return height * (1 - t) + 4 * peak * t * (1 - t);
}
/**
 * What's on the road: on, from how far into a race, a nitro can every so far, a row of coins every so far (how many, how
 * far apart, each worth), a boost pad every so far; how near counts as picked up (along, across). The can and the coin are
 * the energy and coin icons made thick (tools/models/icon-to-mesh.mjs): their size, how high they float, how fast they spin.
 */
export const ITEMS = {
    on: true, firstAt: 70, canEvery: 120, coinEvery: 95, coinRow: 7, coinGap: 3.2, coinWorth: 2, padEvery: 200, magnetEvery: 1500,
    reach: 1.7, side: 1.3, padLength: 5, padWidth: 3.2,
    canSize: 1.5, coinSize: 1.2, float: 1.1, spin: 2.5,
};
/**
 * A coin or a can picked up: on (off: taken at once, as before); sparkles where it was (their colours); it flies into the
 * car (s; how high on it), then its icon on the HUD flies to the coins or the nitro bar (RaceHud's PICKUP_UI).
 */
/** Things on the road kept apart: the gap along a lane between two (units), the shifts along tried when every lane is taken. */
/** The tap to start: on (off: a race goes at once). */
export const START_TAP = { on: true };
/** Every map's lights times this (a debug switch on how bright the game is; 1: the map's own). */
export const LIGHT = { times: 1 };
export const ITEMS_APART = { along: 3, shifts: [0, 14, -14, 28] };
/**
 * The finish kept clear of the rest of the road (a bend coming back by it): no other stretch of road this near (units),
 * counting only road this far along from it either way.
 */
export const FINISH_CLEAR = { distance: 34, apart: 70 };
export const PICKUP_FX = { on: true, sparkles: true, withCar: true, coinColor: 0xffd23c, canColor: 0x40d8ff, snap: 0.16, carHeight: 0.8 };
/**
 * The rivals in their cars' variations (data/cars.json: the editor's); off: as the models come. Testing: only in
 * variations (not their own looks); the car test's next car (every vehicle listed, five a race, in order; -1: off).
 */
export const RIVAL_LOOKS = { on: true, variationsOnly: false, testFrom: -1 };
/** The marker over the car in first place (while it's ahead of the player): on, how high over it, its size. */
export const LEADER = { on: true, height: 2.4, size: 0.9, within: 70, behind: 0, you: false, after: 4 };
/** The leader's badge picture: its width over its height. */
const PLACE_BUBBLE = { width: 300, height: 240 };
const LEADER_BADGE = { aspect: PLACE_BUBBLE.width / PLACE_BUBBLE.height };
/** How much track is kept made: ahead of the car (units: the fog hides where it ends) and behind. */
const VIEW = { ahead: 360, behind: 40 };
/** The scenery each chunk (how many: the map's, times these): trees and lamps, how far out they stand from the road's edge (units); palms, how far out, their size. */
const SCENERY = { trees: 1, lamps: 1, near: 3, far: 26, palms: 1, palmNear: 1.2, palmFar: 14, palmSize: 1.7 };
/**
 * A race: its length (units) at first, longer each race, at most; where the player starts; the rivals (how many, how far
 * ahead the first, the gap between them); the player's start speed (a share of the top: a rolling start); the first races
 * that can't be lost, and from how far through them (a share) the rivals ahead ease off; the rivals' speed (a share of
 * their own car's top) while it can't be lost and after, and how much faster they get each race; the coins by place, and for
 * each car passed; how long after the finish the next race starts (s).
 */
export const RACE = {
    length: 900, longer: 40, longest: 1800, startAt: 20, rivals: 5, firstAhead: 18, gap: 16, rolling: 0.6,
    unlosable: 6, sureWin: 6, holdBack: 12, easeFrom: 0.55, easy: [0.74, 0.88], hard: [0.88, 1.02], faster: 0.004, pay: [100, 70, 50, 35, 25, 15],
    perPass: 5,
};
/** A car's size on the road (for bumping): its length and width (units). */
const BODY = { length: 3.6, width: 1.7 };
/**
 * Bumps, the cars' weights deciding who gives way, and nothing jumps: cars that overlap are eased apart (so much of the
 * overlap a second), a knock sends them sliding apart, slowing (how quickly). From the side: each moves by the other's
 * share of their weight together, then the player slides out (`bounce` units) and the rival is shoved over (`shove`
 * units: more the heavier the other is); each keeps most of its speed (the lighter less). From behind: the one behind
 * gives the one ahead a push (a share of its speed, times how much heavier it is) and drops to a share of the one ahead's.
 * How far weight sways it all (0: not at all, 1: by their ratio).
 */
/**
 * The rivals in traffic: they never slow below a share of their own speed (ease-offs, bumps); the easy races' ease-off
 * only once they're this far ahead of the player (else it and the bump from behind slowed each other to a stop); a car
 * this close ahead (units) in their lane and slower makes them change lane (to the freest), checked so often (s); how
 * firmly two rivals overlapping are eased apart (a second).
 */
export const TRAFFIC = { floor: 0.55, easeGap: 15, lookAhead: 14, laneCheck: 0.3, separate: 10 };
export const BUMP = { bounce: 0.9, shove: 1.6, sideKeep: 0.97, rearPush: 0.25, rearKeep: 0.9, weight: 1, separate: 10, slide: 4, brake: 12 };

interface Item {
    kind: 'can' | 'coin' | 'pad' | 'magnet' | 'fuel' | 'ramp';
    s: number;
    across: number;
    /** How high over the road (a coin in a ramp's jump: taken only in the air). */
    lift: number;
    group: THREE.Group;
    /** What spins (a can, a coin). */
    spin: THREE.Object3D | null;
    taken: boolean;
}

interface Rival {
    /** Its vehicle (the model's name). */
    name: string;
    /** When it next looks for a car in its way (TRAFFIC.laneCheck). */
    checkAt: number;
    /** Its car in a variation (painted: the garage's car), or null (the model as it comes). */
    car: DirtyCar | null;
    /** Its car's driving (its ratings'). */
    drive: Handling;
    /** Sliding sideways after a knock (units a second). */
    slide: number;
    s: number;
    across: number;
    aim: number;
    speed: number;
    base: number;
    /** Jumping off a ramp: its foot (along), or null; how high it is now. */
    jumpFrom?: number | null;
    lift?: number;
    laneAt: number;
    group: THREE.Group;
}

/** The ground under it all: its size, how far under the lowest road in view, its colour. */
const GROUND = { radius: 700, under: 6, color: 0x5cc94a };
/**
 * The sky, whatever the map (its colours are the map's): the fog's distances (times the map's); the mountains all round:
 * on, how far off (a far range, a near one), how high (units), how thick their ridge's neon line (pixels of 256).
 */
export const SKY = { fogNear: 1, fogFar: 1, mountains: true, far: 318, near: 296, farHeight: 46, nearHeight: 30, edge: 5 };

export default class RaceScene extends ThreeScene {
    private track = new TrackGenerator(Math.floor(Math.random() * 1e6) + 1);
    private readonly mesh: TrackMesh;
    private readonly here: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };
    private readonly there: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };
    private readonly car = new THREE.Group();
    private readonly carBody = new THREE.Group();
    /** Along the track (units), across it (units right of the middle), its speed, where steering wants it. */
    private s = 0;
    private across = 0;
    private speed = 0;
    private aim = 0;
    private steerVelocity = 0;
    /** The player sliding sideways after a knock (units a second); this frame's time (the bumps ease by it). */
    private slide = 0;
    private frameDt = 1 / 60;
    /** Floating in a wind tunnel (0 to 1, eased); the camera's up following the road's (0.5: half the world's; 1 round a loop). */
    private fly = 0;
    private camUpShare = 0.5;
    /** The next race a test of this kind of link (the debug's test buttons). */
    private linkTest: LinkKind | null = null;
    /** Where the mountains stand: under the lowest road in view (on one land, the ground; over the islands' void, the same height). */
    private mountainY = 0;
    private readonly ahead: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };
    private readonly keys = { left: false, right: false };
    private drag: { id: number; x: number; aim: number } | null = null;
    private readonly zone = new PIXI.Graphics();
    private readonly camPos = new THREE.Vector3();
    private readonly camLook = new THREE.Vector3();
    private camPlaced = false;
    /** The camera's own place along the road and across it (eased: hits don't jolt it). */
    private camS = 0;
    private camAcross = 0;
    /** The camera's own speed along the road; its field, eased. */
    private camSpeed = 0;
    private camFov = CAM.fov;
    private readonly camFrame: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };
    /** The leader's badge: 1ST on gold, a magenta glow, pointing down at the car; facing the camera, over everything. */
    /** The place bubbles: one over each car (the rivals', then the player's: the last); their pictures by place. */
    private readonly bubbles: THREE.Sprite[] = [];
    private readonly bubbleLooks = new Map<string, THREE.CanvasTexture>();
    private readonly bubbleGroup = new THREE.Group();
    /** The player's car: its vehicle (car-17) and the car wash's car, its look on it. */
    private playerVehicle = '';
    private playerCar: DirtyCar | null = null;
    private carLoad = 0;
    /** The garage's button on the end screen (the game opens the garage scene). */
    public onGarage: (() => void) | null = null;
    /** What's on the road this race; the nitro (0 to 1), burning or not; a boost pad's burst till then; coins picked up. */
    private readonly items: Item[] = [];
    /** Pickups flying into the car (from where they were, how far along); the sparkles; the coins shown arrived on the HUD. */
    private readonly snaps: { item: Item; from: THREE.Vector3; t: number; seconds: number }[] = [];
    /** The fuel in the tank (units it'll still go), the tank's size. */
    private fuel = 1;
    private fuelMax = 1;
    /** The magnet pulling till then (s, the race's clock; Infinity: the whole race, taken at its start); offered now. */
    private magnetUntil = -1;
    private magnetOffered = false;
    private readonly sparkles = new Sparkles();
    /** The cars' effects: the player's wheel trails (the turbo boosting), every car's skid marks, the speed lines. */
    private readonly trails = new WheelTrails(this.car);
    private readonly skids = new SkidMarks();
    private readonly speedLines = new SpeedLines();
    private shownRoadCoins = 0;
    private nitro = 0;
    private burning = false;
    /** Paused: its menu (the settings, resume, the garage). */
    private paused = false;
    /** What the end screen's card got (said at the next start), or null. */
    private reward: string | null = null;
    /** This race can't be lost to a rival (the first RACE.sureWin): the player wins it. */
    private sureWin = false;
    /** This race's number (the player's nth) and when it got under way (its time measured). */
    private raceNumber = 1;
    private raceStartedAt = 0;
    /** Waiting for the tap to start. */
    private waiting = false;
    private readonly pauseMenu = new SettingsPanel();
    /** In a wind tunnel last frame (its gust as it's entered). */
    private wasInTube = false;
    private padUntil = -1;
    /** The end screen had cards (a NEXT with none taken: measured as skipped). */
    private cardsShown = false;
    /** This level's plan (what it has: Levels.ts). */
    private plan: LevelPlan = levelPlan(0);
    /** The last race won: the next starts a new level (held at its start, its name shown). */
    private newLevel = false;
    /** Jumping off a ramp: its foot (along the road), or null; how high the car is now (over the road). */
    private jumpFrom: number | null = null;
    private lift = 0;
    private roadCoins = 0;
    private fovBoost = 0;
    private readonly shapes = makeItemShapes();
    private bumpAt = -10;
    private tree: THREE.Object3D | null = null;
    private lamp: THREE.Object3D | null = null;
    private palms: THREE.Object3D[] = [];
    /** The player's car's ratings (its upgrades on them) and its driving from them (each frame: the debug can change it). */
    private stats: CarStats = baseStats('car-17');
    private drive: Handling = handlingOf(this.stats);
    private readonly mountains = new THREE.Group();
    /** The map this race is on; its lights; the skies made (by map); the palms' materials (tinted by the map). */
    private map: MapStyle = MAPS[0];
    private readonly hemi = new THREE.HemisphereLight();
    private readonly sunLight = new THREE.DirectionalLight();
    private readonly skies = new Map<string, THREE.Texture>();
    private palmLooks: THREE.MeshStandardMaterial[] = [];
    private time = 0;
    private readonly hud = new RaceHud();
    private readonly rivals: Rival[] = [];
    /** The rivals' painted cars, kept to race again (by car and variation): building one is slow. */
    private readonly rivalCars = new Map<string, DirtyCar[]>();
    /** Racing (to the finish), or finished (the result up, the next on its way); the race's length; cars passed. */
    private phase: 'racing' | 'finished' = 'racing';
    private raceLength = RACE.length;
    private passes = 0;
    private lastPlace = RACE.rivals + 1;
    private easy = true;
    private finishArch: THREE.Group | null = null;
    private starting = false;
    private readonly ground = new THREE.Mesh(new THREE.CircleGeometry(GROUND.radius, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND.color }));
    public ready: Promise<void>;
    private markReady!: () => void;

    public constructor(game: Game) {
        super(game);
        this.ready = new Promise((resolve) => (this.markReady = resolve));
        this.mesh = new TrackMesh(this.track, (chunk, samples, from) => this.dress(chunk, samples, from));
    }

    public build(): void {
        this.threeScene.fog = new THREE.Fog(0xffffff, 100, 300);
        this.threeCamera.near = 0.3;
        this.sunLight.position.set(0.4, 1, 0.3);
        this.applyMap(themedMap(mapFor(RaceProgress.level), RaceProgress.level));
        this.threeScene.add(this.hemi, this.sunLight, this.mesh.group, this.car, this.ground, this.bubbleGroup, this.mountains, this.sparkles.group, this.trails.group, this.skids.mesh, this.speedLines.group);
        this.car.add(this.carBody);
        // Input: drag anywhere; the keys.
        this.zone.eventMode = 'static';
        this.zone.on('pointerdown', this.onDown, this);
        this.zone.on('globalpointermove', this.onMove, this);
        window.addEventListener('pointerup', this.onUp, true);
        window.addEventListener('pointercancel', this.onUp, true);
        window.addEventListener('keydown', this.onKey, true);
        window.addEventListener('keyup', this.onKey, true);
        this.game.uiLayer.addChild(this.zone, this.hud);
        this.hud.setCoins(RaceProgress.coins);
        this.hud.onGarage = () => {
            if (this.phase !== 'finished') return;
            CleanAudio.play('tap');
            this.onGarage?.();
        };
        this.hud.onNext = () => {
            if (this.phase !== 'finished' || this.starting) return;
            CleanAudio.play('tap');
            // (The next race from the end screen: an ad break first, if the platform wants one; that tap was the start.)
            this.starting = true;
            void Gameplay.commercialBreak().then(() => {
                this.starting = false;
                // (A card taken: the race held for the tap, what it got said over TAP TO START.)
                const reward = this.reward;
                this.reward = null;
                if (this.cardsShown && !reward) RaceAnalytics.cardsSkipped();
                this.cardsShown = false;
                if (reward) CleanAudio.play('sparkle', 0.8, 1.2);
                // (A new level: held at the start too, its name (and what it brings) over TAP TO START.)
                const fresh = this.newLevel;
                this.newLevel = false;
                this.hud.flashOver(() => void this.startRace(!!reward || fresh, reward));
            });
        };
        // (MY CARS: another car driven, or its colours changed: the player's car as it is now.)
        this.hud.myCars.onChange = () => {
            RaceAnalytics.myCars('change');
            void this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style);
        };
        this.hud.onNitro = () => this.fireNitro();
        // (The magnet taken at the start: the whole race, and no magnets on the road.)
        this.hud.onMagnet = () => {
            if (!this.magnetOffered || this.phase !== 'racing') return;
            RaceAnalytics.magnetOffer('interact');
            this.magnetOffered = false;
            this.hud.offerMagnet(false);
            this.magnetUntil = Infinity;
            for (const item of this.items) if (item.kind === 'magnet' && !item.taken) {
                item.taken = true;
                item.group.visible = false;
            }
            SynthAudio.play('magnet');
        };
        // (The pause: the race stops; its menu the settings, resume, or the garage (the race left part way: nothing paid;
        // back from the garage, a new start).)
        this.hud.onLeave = () => this.setPaused(true);
        this.game.uiLayer.addChild(this.pauseMenu);
        this.buildDebug();
        applyCarLook();
        void this.load();
        this.resize();
    }

    private async load(): Promise<void> {
        const load = (path: string) => ModelLoaderManager.instance.loadModel(`${MODELS}${path}.glb`);
        // (The player's car made while the rest loads: one wait, not two, before the first race.)
        const car = this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style);
        const [tree, lamp, nitro, coin, magnet, gascan, ...palms] = await Promise.all([
            load('world/tree'), load('world/lamp'), load('items/energy'), load('items/coin'), load('items/magnet'), load('items/gascan'),
            load('world/palm-1'), load('world/palm-2'), load('world/palm-3'), load('world/palm-4'),
        ]);
        await car;
        this.shapes.setModels(nitro, coin, magnet, gascan);
        this.palms = palms;
        this.palmLooks = [];
        for (const palm of palms) palm.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh) this.palmLooks.push(...([] as THREE.Material[]).concat(mesh.material).filter((m): m is THREE.MeshStandardMaterial => 'color' in m));
        });
        for (const look of this.palmLooks) look.color.setHex(this.map.scenery.palmTint);
        this.tree = tree;
        this.lamp = lamp;
        await this.startRace();
        this.markReady();
    }

    /**
     * The player drives this car with this look: the car wash's car (clean, its paint, details and stripes on it), turned
     * from its +x front to the race's -z.
     */
    private async setPlayerCar(vehicle: string, style: CarStyle | null): Promise<void> {
        const load = ++this.carLoad;
        const model = await ModelLoaderManager.instance.loadModel(`${MODELS}cars/${vehicle}.glb`);
        if (load !== this.carLoad) return;
        const car = new DirtyCar(model.clone(true), 0.3, { renderer: SetupThree.renderer, view: PAINT_VIEW }, { caked: false, grime: false, wax: false }, CAR.length * PLAYER.size);
        car.cleanOut(['dirt', 'caked', 'grime', 'bare', 'coat']);
        if (style) car.importStyle(style);
        car.group.rotation.y = Math.PI / 2;
        this.playerCar?.group.removeFromParent();
        this.playerCar?.dispose();
        for (const child of [...this.carBody.children]) this.carBody.remove(child);
        this.playerCar = car;
        this.playerVehicle = vehicle;
        this.stats = RaceProgress.stats(vehicle);
        this.carBody.add(car.group);
    }

    /**
     * The end screen's car cards (CarJourney): a new car and a change on the player's own. One taken: it's done now (the
     * car changed under the end screen), what it got said at the next start (held for the tap); none: RACE goes on.
     */
    private offerCards(): { offers: CarOffer[]; pick: (offer: CarOffer) => boolean; shuffle: () => CarOffer[] } {
        const next = journeyNext();
        const number = RaceProgress.races + 1;
        this.reward = null;
        this.cardsShown = !!next?.offers.length;
        if (!next) return { offers: [], pick: () => false, shuffle: () => [] };
        RaceAnalytics.carChoice('visible');
        return {
            offers: next.offers,
            // (The shuffle: a new deal of cards.)
            shuffle: () => {
                RaceAnalytics.shuffle();
                return journeyNext()?.offers ?? [];
            },
            pick: (offer) => {
                // (Its kind measured: the tier from the level it's going up to.)
                const tier = offer.stat ? Math.min(3, Math.floor(RaceProgress.levels(RaceProgress.vehicle)[offer.stat] / UPGRADE_TIERS.per) + 1) : 0;
                if (!takeOffer(offer)) return false;
                RaceAnalytics.cardPick(offer.stat ? `upgrade-t${tier}` : offer.own ? (offer.step ?? 'look') : 'car');
                this.hud.setCoins(RaceProgress.coins);
                if (offer.own && offer.step) RaceAnalytics.look(number, offer.step);
                if (offer.stat) RaceAnalytics.upgrade(offer.stat, RaceProgress.levels(RaceProgress.vehicle)[offer.stat]);
                RaceAnalytics.carChoice('interact', offer.own ? undefined : offer.id);
                this.reward = offer.stat ? `+ ${offer.words}!` : `${offer.words}!`;
                void this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style);
                return true;
            },
        };
    }

    /** Back from the garage: the car with its new look, and the next race. */
    public async fromGarage(): Promise<void> {
        this.keys.left = this.keys.right = false;
        this.drag = null;
        await this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style);
        await this.startRace();
    }

    /** A chunk's scenery: trees and a lamp beside the road, either side, on the land (falling with it; none on a link, none past the land's edge). */
    private dress(chunk: Chunk, samples: Sample[], from: number): void {
        if (!this.tree || !this.lamp) return;
        let seed = (chunk.index * 9301 + 49297) % 233280;
        const random = () => {
            seed = (seed * 9301 + 49297) % 233280;
            return seed / 233280;
        };
        const place = (model: THREE.Object3D, count: number, near: number, far: number, scale: number) => {
            for (let k = 0; k < count; k++) {
                const sample = samples[Math.floor(random() * (samples.length - 1))];
                const side = random() < 0.5 ? -1 : 1;
                const out = near + random() * (far - near);
                const across = side * (TRACK_MESH.width / 2 + TRACK_MESH.kerb + out);
                // (Not past the inside of a bend: it would stand on the road's other side.)
                if (sample.kind !== 'road' || insideLimit(sample, across) !== across) continue;
                // (The land falls away from the road: on it, as far down as it is there; not near its edge.)
                const islands = this.track.route.islands;
                const lift = landLift(sample, across, islands);
                if (lift === null || landLift(sample, across + Math.sign(across) * 1.5, islands) === null) continue;
                const drop = -lift;
                const made = model.clone(true);
                made.scale.setScalar(scale * (0.85 + random() * 0.35));
                made.position.copy(sample.pos).addScaledVector(sample.right, across).addScaledVector(sample.up, -drop);
                made.rotation.y = random() * Math.PI * 2;
                made.traverse((child) => (child.userData.ownGeometry = false));
                chunk.group.add(made);
            }
        };
        const scenery = this.map.scenery;
        place(this.tree, Math.round(scenery.trees * SCENERY.trees), SCENERY.near, SCENERY.far, KIT_SCALE * 1.4);
        // (Palms along the road, close to it: a few of each kind.)
        for (let k = 0; k < Math.round(scenery.palms * SCENERY.palms) && this.palms.length; k++) place(this.palms[k % this.palms.length], 1, SCENERY.palmNear, SCENERY.palmFar, PALM_SCALE * SCENERY.palmSize);
        // (A lamp at the road's edge, facing it.)
        for (let k = 0; k < Math.round(scenery.lamps * SCENERY.lamps); k++) {
            const i = Math.floor(random() * (samples.length - 1));
            const sample = samples[i];
            const side = (chunk.index + k) % 2 ? 1 : -1;
            if (sample.kind !== 'road' || (sample.land?.taper ?? 1) < 0.5) continue;
            const made = this.lamp.clone(true);
            made.scale.setScalar(KIT_SCALE * 1.3);
            made.position.copy(sample.pos).addScaledVector(sample.right, side * (TRACK_MESH.width / 2 + TRACK_MESH.kerb + 0.8));
            made.lookAt(made.position.clone().addScaledVector(sample.right, -side));
            made.traverse((child) => (child.userData.ownGeometry = false));
            chunk.group.add(made);
        }
        void from;
    }

    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Race', { id: 'race.track' });
        const track = panel.folder('Track (new track to see)');
        track.number(TRACK, 'wild', { id: 'track-wild', label: 'Wild at the start (0-1)', min: 0, max: 1, step: 0.05 });
        track.number(TRACK, 'wilder', { id: 'track-wilder', label: 'Wilder each 1000 units', min: 0, max: 0.5, step: 0.01 });
        track.number(TRACK, 'maxTurn', { id: 'track-turn', label: 'Tightest turn (rad a unit)', min: 0.02, max: 0.15, step: 0.005 });
        track.number(TRACK, 'maxPitch', { id: 'track-pitch', label: 'Steepest slope (rad)', min: 0, max: 0.6, step: 0.01 });
        track.number(TRACK, 'easeTurn', { id: 'track-ease-turn', label: 'Turn ease (a unit)', min: 0.01, max: 0.2, step: 0.005 });
        track.number(TRACK, 'easePitch', { id: 'track-ease-pitch', label: 'Slope ease (a unit)', min: 0.01, max: 0.2, step: 0.005 });
        track.number(TRACK, 'bank', { id: 'track-bank', label: 'Bank into turns', min: 0, max: 15, step: 0.5 });
        track.number(TRACK, 'maxBank', { id: 'track-max-bank', label: 'Most bank (rad)', min: 0, max: 0.8, step: 0.01 });
        track.number(TRACK, 'wander', { id: 'track-wander', label: 'Wander from its heading (rad)', min: 0.3, max: 1.55, step: 0.05 });
        track.button('NEW RACE', () => void this.startRace());
        const race = panel.folder('Races');
        race.number(RACE, 'length', { id: 'race-length', label: 'First race length', min: 200, max: 3000, step: 50 });
        race.number(RACE, 'longer', { id: 'race-longer', label: 'Longer each race', min: 0, max: 200, step: 5 });
        race.number(RACE, 'unlosable', { id: 'race-unlosable', label: 'Races that cannot be lost', min: 0, max: 20, step: 1 });
        race.number(RACE, 'sureWin', { id: 'race-sure-win', label: 'Races the player always wins (next race)', min: 0, max: 20, step: 1 });
        race.monitor('Progression: its own tab', () => 'Progression (reset, race jumps, coins)');
        const drive = panel.folder('Driving');
        drive.number(DRIVE, 'pace', { id: 'drive-pace', label: 'Every car speed (times)', min: 0.4, max: 2, step: 0.05 });
        drive.number(DRIVE, 'push', { id: 'drive-push', label: 'Bends push out', min: 0, max: 2, step: 0.05 });
        drive.number(DRIVE, 'dragSpan', { id: 'drive-drag', label: 'Drag across the screen (units)', min: 4, max: 40, step: 0.5 });
        // (A rating made the driving: at rating 1, at rating 10.)
        const range = (label: string, key: keyof typeof STAT_PHYSICS, max: number, step: number) => {
            const pair = { low: STAT_PHYSICS[key][0], high: STAT_PHYSICS[key][1] };
            const set = () => (STAT_PHYSICS[key] = [pair.low, pair.high]);
            drive.number(pair, 'low', { id: `stat-${key}-low`, label: `${label} at rating 1`, min: 0, max, step, onChange: set });
            drive.number(pair, 'high', { id: `stat-${key}-high`, label: `${label} at rating 10`, min: 0, max, step, onChange: set });
            set();
        };
        range('Top speed', 'top', 120, 1);
        range('Acceleration', 'accel', 40, 0.5);
        range('Steering follow', 'follow', 30, 0.5);
        range('Keys steer', 'keySpeed', 40, 0.5);
        range('Grip in bends', 'grip', 3, 0.05);
        range('Weight', 'mass', 4, 0.05);
        range('Fuel: a full tank goes (units)', 'tank', 4000, 10);
        range('Boost: nitro top speed (times)', 'boost', 3, 0.05);
        const cam = panel.folder('Camera');
        cam.number(CAM, 'behind', { id: 'cam-behind', label: 'Behind', min: 3, max: 25, step: 0.1 });
        cam.number(CAM, 'height', { id: 'cam-height', label: 'Height', min: 0.5, max: 12, step: 0.1 });
        cam.number(CAM, 'lookAhead', { id: 'cam-ahead', label: 'Looks ahead', min: 2, max: 40, step: 0.5 });
        cam.number(CAM, 'lookHeight', { id: 'cam-look-height', label: 'Looks at height', min: 0, max: 6, step: 0.1 });
        cam.number(CAM, 'inertia', { id: 'cam-inertia', label: 'Its speed follows the car (higher: sooner)', min: 0.3, max: 20, step: 0.1 });
        cam.number(CAM, 'closest', { id: 'cam-closest', label: 'Comes in closest (share of behind)', min: 0.1, max: 1, step: 0.05 });
        cam.number(CAM, 'fovEase', { id: 'cam-fov-ease', label: 'Field eases (higher: sooner)', min: 0.5, max: 20, step: 0.1 });
        cam.number(CAM, 'along', { id: 'cam-along', label: 'Catch up after hits (higher: tighter)', min: 0.2, max: 20, step: 0.1 });
        cam.number(CAM, 'follow', { id: 'cam-follow', label: 'Follow across', min: 1, max: 20, step: 0.5 });
        cam.number(CAM, 'side', { id: 'cam-side', label: 'Moves across with the car (share)', min: 0, max: 1, step: 0.05 });
        cam.number(CAM, 'lookSide', { id: 'cam-look-side', label: 'Looks across with the car (share)', min: 0, max: 1, step: 0.05 });
        const bump = panel.folder('Bumps');
        bump.number(TRAFFIC, 'floor', { id: 'traffic-floor', label: 'Rivals: slowest (share of their speed)', min: 0, max: 1, step: 0.05 });
        bump.number(TRAFFIC, 'easeGap', { id: 'traffic-ease-gap', label: 'Easy races: ease off only this far ahead', min: 0, max: 60, step: 1 });
        bump.number(TRAFFIC, 'lookAhead', { id: 'traffic-look', label: 'Rivals: change lane for a slower car this close', min: 0, max: 40, step: 1 });
        bump.number(TRAFFIC, 'separate', { id: 'traffic-separate', label: 'Rivals: eased apart (a second)', min: 1, max: 60, step: 1 });
        bump.number(BUMP, 'separate', { id: 'bump-separate', label: 'Overlap eased apart (a second; higher: firmer)', min: 1, max: 60, step: 1 });
        bump.number(BUMP, 'brake', { id: 'bump-brake', label: 'Behind: slows to the one ahead (higher: sooner)', min: 1, max: 60, step: 1 });
        bump.number(BUMP, 'slide', { id: 'bump-slide', label: 'Knock slide slows (higher: shorter, sharper)', min: 1, max: 20, step: 0.5 });
        bump.number(BUMP, 'weight', { id: 'bump-weight', label: 'Weight decides (0: not at all)', min: 0, max: 2, step: 0.05 });
        bump.number(BUMP, 'bounce', { id: 'bump-bounce', label: 'Side: player bounces out', min: 0, max: 4, step: 0.1 });
        bump.number(BUMP, 'shove', { id: 'bump-shove', label: 'Side: rival shoved over', min: 0, max: 5, step: 0.1 });
        bump.number(BUMP, 'sideKeep', { id: 'bump-side-keep', label: 'Side: speed kept', min: 0.5, max: 1, step: 0.01 });
        bump.number(BUMP, 'rearPush', { id: 'bump-rear-push', label: 'Behind: pushes the one ahead', min: 0, max: 1, step: 0.05 });
        bump.number(BUMP, 'rearKeep', { id: 'bump-rear-keep', label: 'Behind: speed kept (of the one ahead)', min: 0.5, max: 1, step: 0.01 });
        const player = panel.folder('Player car');
        const pick = { car: Number(RaceProgress.vehicle.slice(4)) || 17 };
        player.number(pick, 'car', { id: 'player-car', label: 'Car (1-45: its look cleared)', min: 1, max: 45, step: 1, persist: false, onChange: (n: number) => {
            RaceProgress.setCar(`car-${String(Math.round(n)).padStart(2, '0')}`, null);
            void this.setPlayerCar(RaceProgress.vehicle, null);
        } });
        player.number(PLAYER, 'size', { id: 'player-size', label: 'Size', min: 0.6, max: 2, step: 0.05, onChange: () => void this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style) });
        player.button('GARAGE', () => this.onGarage?.());
        // (Upgrades, free here; their levels, the ratings with them on.)
        for (const key of STAT_KEYS) player.button(`UPGRADE ${key.toUpperCase()} (free)`, () => {
            RaceProgress.upgrade(key, RaceProgress.vehicle, true);
            this.stats = RaceProgress.stats(this.playerVehicle);
        });
        player.button('CLEAR UPGRADES', () => {
            RaceProgress.clearUpgrades(RaceProgress.vehicle);
            this.stats = RaceProgress.stats(this.playerVehicle);
        });
        player.number(UPGRADE, 'step', { id: 'upgrade-step', label: 'An upgrade adds (rating)', min: 0.1, max: 2, step: 0.1, onChange: () => (this.stats = RaceProgress.stats(this.playerVehicle)) });
        player.monitor('Ratings: speed accel handling fuel boost', () => STAT_KEYS.map((key) => this.stats[key].toFixed(1)).join(' · '));
        player.monitor('Levels', () => STAT_KEYS.map((key) => RaceProgress.levels(this.playerVehicle)[key]).join(' · '));
        player.monitor('Top · accel · grip · mass', () => `${this.drive.top.toFixed(1)} · ${this.drive.accel.toFixed(1)} · ${this.drive.grip.toFixed(2)} · ${this.drive.mass.toFixed(2)}`);
        const look = panel.folder('Look');
        look.toggle(DOOR_FX, 'on', { id: 'door-on', label: 'Garage door between screens' });
        look.number(DOOR_FX, 'down', { id: 'door-down', label: 'Door comes down (s)', min: 0.1, max: 2, step: 0.02 });
        look.number(DOOR_FX, 'up', { id: 'door-up', label: 'Door goes up (s)', min: 0.1, max: 2, step: 0.02 });
        look.number(DOOR_FX, 'frames', { id: 'door-frames', label: 'Door stays down for frames (the scene settling)', min: 0, max: 30, step: 1 });
        look.toggle(SKY, 'mountains', { id: 'sky-mountains', label: 'Mountains' });
        look.number(SKY, 'edge', { id: 'sky-edge', label: 'Mountains: neon line', min: 0, max: 20, step: 1, onChange: () => this.buildMountains() });
        look.number(SKY, 'fogNear', { id: 'sky-fog-near-x', label: 'Fog from (times the map\'s)', min: 0.1, max: 3, step: 0.05, onChange: () => this.setFog() });
        look.number(SKY, 'fogFar', { id: 'sky-fog-far-x', label: 'Fog to (times the map\'s)', min: 0.3, max: 2, step: 0.05, onChange: () => this.setFog() });
        look.number(SCENERY, 'palms', { id: 'scenery-palms-x', label: 'Palms (times the map\'s, new track)', min: 0, max: 4, step: 0.1 });
        look.number(SCENERY, 'trees', { id: 'scenery-trees-x', label: 'Trees (times the map\'s, new track)', min: 0, max: 4, step: 0.1 });
        look.number(SCENERY, 'palmSize', { id: 'scenery-palm-size', label: 'Palm size (new track)', min: 0.5, max: 4, step: 0.1 });
        const items = panel.folder('Nitro and the road');
        items.toggle(ITEMS, 'on', { id: 'items-on', label: 'Cans, coins and pads (next race)' });
        items.number(ITEMS, 'canEvery', { id: 'items-can', label: 'Nitro can every', min: 30, max: 400, step: 5 });
        items.number(ITEMS, 'coinEvery', { id: 'items-coin', label: 'Coin row every', min: 30, max: 400, step: 5 });
        items.number(ITEMS, 'padEvery', { id: 'items-pad', label: 'Boost pad every', min: 40, max: 600, step: 5 });
        items.number(NITRO, 'start', { id: 'nitro-start', label: 'Nitro at the start', min: 0, max: 1, step: 0.01 });
        items.number(NITRO, 'perCan', { id: 'nitro-can', label: 'Nitro a can', min: 0.05, max: 1, step: 0.01 });
        items.number(NITRO, 'burn', { id: 'nitro-burn', label: 'Burns a second', min: 0.05, max: 2, step: 0.01 });
        items.number(NITRO, 'refill', { id: 'nitro-refill', label: 'Fills by itself a second', min: 0, max: 0.2, step: 0.005 });
        items.number(NITRO, 'fov', { id: 'nitro-fov', label: 'Nitro widens the view (deg)', min: 0, max: 30, step: 0.5 });
        items.number(PAD, 'boost', { id: 'pad-boost', label: 'Pad top speed (times)', min: 1, max: 2.5, step: 0.05 });
        items.number(PAD, 'seconds', { id: 'pad-seconds', label: 'Pad lasts (s)', min: 0.2, max: 4, step: 0.1 });
        items.number(PAD, 'fov', { id: 'pad-fov', label: 'Pad widens the view (deg)', min: 0, max: 30, step: 0.5 });
        items.number(ITEMS, 'canSize', { id: 'items-can-size', label: 'Bolt size (next race)', min: 0.4, max: 4, step: 0.05 });
        items.number(ITEMS, 'coinSize', { id: 'items-coin-size', label: 'Coin size (next race)', min: 0.4, max: 4, step: 0.05 });
        items.number(ITEMS, 'float', { id: 'items-float', label: 'Float height', min: 0.3, max: 4, step: 0.05 });
        items.number(ITEMS, 'spin', { id: 'items-spin', label: 'Spin speed', min: 0, max: 10, step: 0.1 });
        items.button('FILL NITRO', () => (this.nitro = 1));
        const fuel = panel.folder('Fuel');
        fuel.toggle(FUEL, 'on', { id: 'fuel-on', label: 'Fuel (the tank drains; dry: the race lost)' });
        fuel.number(FUEL, 'canEvery', { id: 'fuel-can', label: 'Fuel can every (next race)', min: 60, max: 1500, step: 10 });
        fuel.number(FUEL, 'row', { id: 'fuel-row', label: 'Gas cans in a row (next race)', min: 1, max: 8, step: 1 });
        fuel.number(FUEL, 'perCan', { id: 'fuel-per-can', label: 'A can fills (share of the tank)', min: 0.02, max: 1, step: 0.01 });
        fuel.number(FUEL, 'nitroBurn', { id: 'fuel-nitro', label: 'Nitro burns it (times faster)', min: 1, max: 5, step: 0.1 });
        fuel.number(FUEL, 'size', { id: 'fuel-size', label: 'Gas can size (next race)', min: 0.4, max: 4, step: 0.05 });
        fuel.number(FUEL, 'coast', { id: 'fuel-coast', label: 'Dry: slows down (a second)', min: 1, max: 40, step: 0.5 });
        fuel.number(FUEL, 'easyReserve', { id: 'fuel-easy', label: 'Races that cannot be lost: never below (share)', min: 0, max: 1, step: 0.01 });
        fuel.monitor('Tank', () => `${Math.round(this.fuel)} of ${Math.round(this.fuelMax)} units`);
        fuel.button('FILL THE TANK', () => (this.fuel = this.fuelMax));
        fuel.button('EMPTY THE TANK (see it run dry)', () => (this.fuel = 1));
        items.button('GIVE A MAGNET', () => (this.magnetUntil = this.time + MAGNET.seconds));
        items.toggle(RAMP, 'on', { id: 'ramp-on', label: 'Ramps (next race)' });
        items.number(RAMP, 'every', { id: 'ramp-every', label: 'Ramp every (next race)', min: 100, max: 1000, step: 10 });
        items.number(RAMP, 'flight', { id: 'ramp-flight', label: 'Jump length (along)', min: 10, max: 80, step: 1 });
        items.number(RAMP, 'peak', { id: 'ramp-peak', label: 'Jump height', min: 0.5, max: 10, step: 0.1 });
        items.number(RAMP, 'tilt', { id: 'ramp-tilt', label: 'Car tilts with the jump (times)', min: 0, max: 1.5, step: 0.05 });
        items.toggle(RAMP, 'lockSteer', { id: 'ramp-lock', label: 'No steering while jumping' });
        items.toggle(RAMP, 'can', { id: 'ramp-can', label: 'Nitro can at the top of a jump (next race)' });
        items.number(ITEMS, 'magnetEvery', { id: 'items-magnet', label: 'Magnet every (next race)', min: 60, max: 2000, step: 10 });
        items.number(MAGNET, 'seconds', { id: 'magnet-seconds', label: 'Magnet pulls for (s)', min: 1, max: 30, step: 0.5 });
        items.number(MAGNET, 'reach', { id: 'magnet-reach', label: 'Magnet pulls from this far ahead', min: 5, max: 150, step: 1 });
        items.number(MAGNET, 'offerFor', { id: 'magnet-offer', label: 'Magnet offered at the start for (units)', min: 0, max: 400, step: 5 });
        items.number(MAGNET, 'size', { id: 'magnet-size', label: 'Magnet size (next race)', min: 0.4, max: 4, step: 0.05 });
        panel.folder('Nitro button').toggle(NITRO_CALL, 'on', { id: 'nitro-call', label: 'Neon green button from half full (calls for a tap)' });
        panel.folder('Start').toggle(START_TAP, 'on', { id: 'start-tap', label: 'Tap to start (the hand showing how to steer)' });
        const levels = panel.folder('Levels');
        const levelPick = { level: 1 };
        levels.toggle(LEVELS, 'on', { id: 'levels-on', label: 'Levels (one thing more each, their skies; next race)' });
        levels.monitor('Level now', () => `${RaceProgress.level + 1}: ${levelPlan(RaceProgress.level).brings ?? 'everything'}`);
        levels.number(levelPick, 'level', { id: 'levels-pick', label: 'Level to play', min: 1, max: 60, step: 1 });
        levels.button('PLAY THAT LEVEL', () => {
            RaceProgress.setLevel(levelPick.level - 1);
            void this.startRace();
        });
        levels.button('NEXT LEVEL', () => {
            RaceProgress.levelUp();
            void this.startRace();
        });
        const journey = panel.folder('Car journey');
        journey.toggle(SHUFFLE, 'on', { id: 'shuffle-on', label: 'Shuffle button under the cards' });
        journey.number(SHUFFLE, 'uses', { id: 'shuffle-uses', label: 'Shuffles per end screen', min: 1, max: 5, step: 1 });
        journey.number(RESULT, 'speed', { id: 'result-speed', label: 'End screen speed (1: slow, more: quicker)', min: 0.5, max: 3, step: 0.1 });
        journey.button('UPGRADES: ALL TO 0', () => RaceProgress.clearUpgrades());
        journey.toggle(NICE, 'on', { id: 'nice-on', label: 'Only nice cars (picks, rivals; next race)' });
        journey.number(NICE, 'grade', { id: 'nice-grade', label: 'Nice: graded at least', min: 1, max: 5, step: 1 });
        journey.toggle(MADE_LOOKS, 'on', { id: 'made-looks', label: 'Cars in made colours and stripes (rivals)' });
        journey.toggle(JOURNEY, 'on', { id: 'journey-on', label: 'New car picks and free looks between races' });
        journey.toggle(JOURNEY, 'garage', { id: 'journey-garage', label: 'Garage buttons (end screen, pause)', onChange: () => this.hud.showGarage(JOURNEY.garage) });
        journey.monitor('Car, steps done', () => `${RaceProgress.car} · ${RaceProgress.stageOf()}`);
        // (Testing the cards between races: a race won at once, or the car put just before the finish, ahead of all.)
        journey.button('WIN THE RACE NOW', () => {
            if (this.waiting) this.go();
            if (this.phase === 'racing' && !this.starting) this.finish(1);
        });
        journey.button('LOSE THE RACE NOW (LAST)', () => {
            if (this.waiting) this.go();
            if (this.phase === 'racing' && !this.starting) this.finish(RACE.rivals + 1);
        });
        journey.button('TELEPORT TO THE FINISH (1ST)', () => {
            if (this.waiting) this.go();
            if (this.phase !== 'racing' || this.starting) return;
            this.s = Math.max(this.s, this.raceLength - 60);
            for (const rival of this.rivals) rival.s = Math.min(rival.s, this.s - 20 - Math.random() * 40);
        });
        const sound = panel.folder('Sound');
        sound.toggle(SYNTH, 'on', { id: 'synth-on', label: 'Synth sounds (off: the old files)', onChange: () => SynthAudio.applySettings() });
        sound.toggle(SYNTH, 'music', { id: 'synth-music', label: 'Synth music', onChange: () => SynthAudio.applySettings() });
        sound.toggle(SYNTH, 'engine', { id: 'synth-engine', label: 'Engine' });
        sound.toggle(SYNTH, 'skid', { id: 'synth-skid', label: 'Tyre squeal' });
        sound.toggle(SYNTH, 'alarm', { id: 'synth-alarm', label: 'Low gas alarm' });
        sound.toggle(SYNTH, 'tunnel', { id: 'synth-tunnel', label: 'Wind tunnel wind' });
        sound.number(SYNTH, 'tunnelVolume', { id: 'synth-tunnel-volume', label: 'Wind tunnel loudness', min: 0, max: 1, step: 0.02 });
        sound.number(SOUND, 'lowFuel', { id: 'synth-low-fuel', label: 'Alarm below (share of the tank)', min: 0.05, max: 0.6, step: 0.01 });
        sound.number(SYNTH, 'musicVolume', { id: 'synth-music-volume', label: 'Music volume', min: 0, max: 1, step: 0.02, onChange: () => SynthAudio.applySettings() });
        sound.number(SYNTH, 'sfxVolume', { id: 'synth-sfx-volume', label: 'Effects volume', min: 0, max: 1.5, step: 0.02, onChange: () => SynthAudio.applySettings() });
        sound.number(SYNTH, 'engineVolume', { id: 'synth-engine-volume', label: 'Engine volume', min: 0, max: 1.5, step: 0.02, onChange: () => SynthAudio.applySettings() });
        const fx = panel.folder('Car effects');
        fx.number(LIGHT, 'times', { id: 'light-times', label: 'Lights (times the map ones)', min: 0.3, max: 3, step: 0.05, onChange: () => this.applyMap(this.map) });
        fx.number(CAR_LOOK, 'light', { id: 'car-look-light', label: 'Cars lighter (times)', min: 0.5, max: 2.5, step: 0.05, onChange: () => applyCarLook() });
        fx.number(CAR_LOOK, 'vivid', { id: 'car-look-vivid', label: 'Cars more vivid (1: as they are)', min: 0, max: 2.5, step: 0.05, onChange: () => applyCarLook() });
        fx.toggle(CAR_FX, 'trails', { id: 'fx-trails', label: 'Wheel trails' });
        fx.toggle(CAR_FX, 'flames', { id: 'fx-flames', label: 'Exhaust glow boosting' });
        fx.toggle(CAR_FX, 'skids', { id: 'fx-skids', label: 'Skid marks (every car)' });
        fx.toggle(CAR_FX, 'speedLines', { id: 'fx-lines', label: 'Speed lines boosting' });
        fx.number(CAR_FX, 'trailWidth', { id: 'fx-trail-width', label: 'Trail width', min: 0.02, max: 1, step: 0.01 });
        fx.number(CAR_FX, 'trailLength', { id: 'fx-trail-length', label: 'Trail length', min: 0.5, max: 30, step: 0.5 });
        fx.number(CAR_FX, 'trailAlpha', { id: 'fx-trail-alpha', label: 'Trail brightness', min: 0, max: 1, step: 0.05 });
        fx.number(CAR_FX, 'nitroWidth', { id: 'fx-nitro-width', label: 'Turbo trail width', min: 0.02, max: 2, step: 0.01 });
        fx.number(CAR_FX, 'nitroLength', { id: 'fx-nitro-length', label: 'Turbo trail length', min: 1, max: 60, step: 0.5 });
        fx.number(CAR_FX, 'nitroAlpha', { id: 'fx-nitro-alpha', label: 'Turbo trail brightness', min: 0, max: 2, step: 0.05 });
        fx.number(CAR_FX, 'flameSize', { id: 'fx-flame-size', label: 'Exhaust glow size', min: 0.1, max: 4, step: 0.05 });
        fx.number(CAR_FX, 'wheelBack', { id: 'fx-wheel-back', label: 'Back wheels: behind the middle', min: 0, max: 3, step: 0.05 });
        fx.number(CAR_FX, 'wheelApart', { id: 'fx-wheel-apart', label: 'Back wheels: out from the middle', min: 0.2, max: 1.5, step: 0.02 });
        fx.number(CAR_FX, 'skidFrom', { id: 'fx-skid-from', label: 'Skids from a bend this hard', min: 5, max: 120, step: 1 });
        fx.number(CAR_FX, 'steerSkid', { id: 'fx-skid-steer', label: 'Skids from a swerve this quick', min: 1, max: 40, step: 0.5 });
        fx.number(CAR_FX, 'skidLife', { id: 'fx-skid-life', label: 'Skid marks last (s)', min: 0.3, max: 15, step: 0.1 });
        fx.number(CAR_FX, 'skidAlpha', { id: 'fx-skid-alpha', label: 'Skid mark strength', min: 0, max: 1, step: 0.05 });
        fx.number(CAR_FX, 'lineCount', { id: 'fx-line-count', label: 'Speed lines', min: 0, max: 200, step: 1 });
        fx.number(CAR_FX, 'lineSpeed', { id: 'fx-line-speed', label: 'Speed lines rush', min: 10, max: 400, step: 5 });
        fx.number(CAR_FX, 'lineLength', { id: 'fx-line-length', label: 'Speed line length', min: 0.5, max: 30, step: 0.5 });
        fx.number(CAR_FX, 'lineWidth', { id: 'fx-line-width', label: 'Speed line width', min: 0.005, max: 0.3, step: 0.005 });
        fx.number(CAR_FX, 'lineInner', { id: 'fx-line-inner', label: 'Speed lines: nearest the middle', min: 0.5, max: 10, step: 0.1 });
        const pickups = panel.folder('Pickups: sparkles and the fly to the HUD');
        pickups.toggle(PICKUP_FX, 'on', { id: 'pickup-on', label: 'Fly into the car, then to the HUD' });
        pickups.toggle(PICKUP_FX, 'sparkles', { id: 'pickup-sparkles', label: 'Sparkles' });
        pickups.toggle(PICKUP_FX, 'withCar', { id: 'pickup-sparkles-car', label: 'Sparkles move with the car' });
        pickups.number(PICKUP_FX, 'snap', { id: 'pickup-snap', label: 'Into the car (s)', min: 0.03, max: 1, step: 0.01 });
        pickups.number(SPARKLES, 'count', { id: 'sparkle-count', label: 'Sparkles a burst', min: 1, max: 60, step: 1 });
        pickups.number(SPARKLES, 'speed', { id: 'sparkle-speed', label: 'Sparkles fly (speed)', min: 0.5, max: 25, step: 0.5 });
        pickups.number(SPARKLES, 'life', { id: 'sparkle-life', label: 'Sparkles last (s)', min: 0.1, max: 2, step: 0.05 });
        pickups.number(SPARKLES, 'size', { id: 'sparkle-size', label: 'Sparkle size', min: 0.1, max: 3, step: 0.05 });
        pickups.number(PICKUP_UI, 'size', { id: 'pickup-ui-size', label: 'HUD icon size', min: 24, max: 160, step: 2 });
        pickups.number(PICKUP_UI, 'pop', { id: 'pickup-ui-pop', label: 'HUD icon pops (s)', min: 0.02, max: 0.6, step: 0.01 });
        pickups.number(PICKUP_UI, 'fly', { id: 'pickup-ui-fly', label: 'HUD icon flies (s)', min: 0.1, max: 1.5, step: 0.02 });
        pickups.number(PICKUP_UI, 'arc', { id: 'pickup-ui-arc', label: 'HUD icon arcs up (px)', min: 0, max: 400, step: 5 });
        player.toggle(RIVAL_LOOKS, 'on', { id: 'rival-looks', label: 'Rivals in their variations (next race)' });
        player.toggle(RIVAL_LOOKS, 'variationsOnly', { id: 'rival-variations-only', label: 'Testing: rivals only in variations, never their own look' });
        player.button('TEST NEXT 5 CARS (every vehicle in turn, in its variation)', () => {
            RIVAL_LOOKS.testFrom = RIVAL_LOOKS.testFrom < 0 ? 0 : (RIVAL_LOOKS.testFrom + RACE.rivals) % LISTED_CARS.length;
            void this.startRace();
        });
        player.button('CAR TEST OFF', () => {
            RIVAL_LOOKS.testFrom = -1;
            void this.startRace();
        });
        const grades = panel.folder('Rivals by how cool (the editor\'s grades)');
        grades.number(RIVAL_GRADES, 'start', { id: 'grades-start', label: 'Rivals at first: grades over the player car', min: -3, max: 3, step: 0.1 });
        grades.number(RIVAL_GRADES, 'most', { id: 'grades-most', label: 'Rivals later: grades over the player car', min: -3, max: 3, step: 0.1 });
        grades.number(RIVAL_GRADES, 'racesToTop', { id: 'grades-races', label: 'Races till then', min: 1, max: 100, step: 1 });
        grades.number(RIVAL_GRADES, 'keep', { id: 'grades-keep', label: 'Keep to the race\'s grade (0: any car)', min: 0, max: 5, step: 0.1 });
        grades.number(RIVAL_GRADES, 'ungraded', { id: 'grades-ungraded', label: 'A car not graded counts as', min: 1, max: 5, step: 1 });
        grades.monitor('This race aims at grade', () => rivalAim(this.playerVehicle || RaceProgress.vehicle, RaceProgress.level).toFixed(1));
        grades.monitor('Rivals\' grades, front to back', () => [...this.rivals].sort((a, b) => b.s - a.s).map((rival) => gradeOf(rival.name)).join(' · '));
        player.monitor('Rivals, front to back', () => [...this.rivals].sort((a, b) => b.s - a.s).map((rival) => rival.name).join(' · '));
        player.toggle(LEADER, 'on', { id: 'leader-on', label: 'Place bubbles over the cars' });
        player.number(LEADER, 'after', { id: 'leader-after', label: 'Place bubbles from this long after the start (s)', min: 0, max: 15, step: 0.5 });
        player.toggle(START_WORDS, 'brings', { id: 'start-brings', label: 'Start: say what the level brings (NEW: ...)' });
        player.toggle(START_WORDS, 'hint', { id: 'start-hint', label: 'Start: SLIDE TO STEER' });
        player.toggle(LEADER, 'you', { id: 'leader-you', label: 'Place bubble over the player too' });
        player.number(LEADER, 'behind', { id: 'leader-behind', label: 'Bubbles on cars this far behind (units)', min: 0, max: 60, step: 1 });
        player.number(LEADER, 'height', { id: 'leader-height', label: 'Marker height', min: 1, max: 8, step: 0.1 });
        player.number(LEADER, 'size', { id: 'leader-size', label: 'Marker size', min: 0.2, max: 2, step: 0.05 });
        player.number(LEADER, 'within', { id: 'leader-within', label: 'Bubbles only this close ahead (units)', min: 10, max: 300, step: 5 });
        cam.number(CAM, 'fov', { id: 'cam-fov', label: 'Field standing', min: 30, max: 90, step: 1 });
        cam.number(PORTRAIT_CAM, 'minWide', { id: 'cam-portrait-wide', label: 'Portrait: sees at least this wide (deg)', min: 20, max: 110, step: 1 });
        cam.number(PORTRAIT_CAM, 'behind', { id: 'cam-portrait-behind', label: 'Portrait: further behind', min: 0, max: 15, step: 0.1 });
        cam.number(PORTRAIT_CAM, 'height', { id: 'cam-portrait-height', label: 'Portrait: higher', min: 0, max: 10, step: 0.1 });
        cam.number(PORTRAIT_CAM, 'lookAhead', { id: 'cam-portrait-ahead', label: 'Portrait: looks further ahead', min: 0, max: 20, step: 0.5 });
        cam.monitor('Screen width over height', () => this.threeCamera.aspect.toFixed(2));
        cam.number(CAM, 'fovFast', { id: 'cam-fov-fast', label: 'Field at top speed', min: 30, max: 110, step: 1 });
        panel.monitor('Speed / along / across', () => `${this.speed.toFixed(1)} · ${this.s.toFixed(0)} · ${this.across.toFixed(2)}`);
        this.buildMapDebug();
        this.buildProgressionDebug();
    }

    /**
     * The progression's own tab: where the player is (races, wins, coins, the car, its upgrades), everything reset (a
     * new player: the race's save, the car wash's the garage shares, the kept cars, the collection), a jump to a race,
     * coins.
     */
    private buildProgressionDebug(): void {
        const panel = DebugOverlay.instance.panel('Progression', { id: 'race.progression' });
        panel.monitor('Races run', () => RaceProgress.races);
        panel.monitor('Races won', () => RaceProgress.wins);
        panel.monitor('Coins', () => RaceProgress.coins);
        panel.monitor('Car', () => RaceProgress.vehicle);
        panel.monitor('Its upgrade levels: speed accel handling weight', () => STAT_KEYS.map((key) => RaceProgress.levels()[key]).join(' · '));
        panel.button('RESET ALL PROGRESSION (a new player)', () => {
            if (!window.confirm('Reset all progression? Races, wins, coins, the car and its look, every upgrade: as a new player.')) return;
            RaceProgress.reset();
            CleanProgress.reset();
            CarCollection.clear();
            for (let slot = 0; slot < MY_CARS.slots; slot++) MyCars.remove(slot);
            this.hud.setCoins(RaceProgress.coins);
            // (The starter car, as it comes, and a first race.)
            void this.setPlayerCar(RaceProgress.vehicle, null).then(() => this.startRace());
        }, { variant: 'danger' });
        const jump = panel.folder('Jump to a race');
        for (const n of [1, 3, 6, 10, 20]) jump.button(`RACE ${n}`, () => {
            RaceProgress.setRaces(n - 1);
            void this.startRace();
        });
        const coins = panel.folder('Coins');
        for (const amount of [100, 500, 2000]) coins.button(`+${amount} COINS`, () => {
            RaceProgress.addCoins(amount);
            this.hud.setCoins(RaceProgress.coins);
        });
        coins.button('NO COINS', () => {
            RaceProgress.addCoins(-RaceProgress.coins);
            this.hud.setCoins(RaceProgress.coins);
        });
    }

    /** The map's settings (their own panel): its look, the route (islands, loops, wind tunnels, bridges), each one's sizes. */
    private buildMapDebug(): void {
        const panel = DebugOverlay.instance.panel('Map', { id: 'race.map' });
        const restart = () => void this.startRace();
        panel.button('NEW RACE (number changes show on a new race)', restart);
        panel.button('JUMP TO THE NEXT LINK', () => this.jumpToLink());
        const test = panel.folder('Test (a new race, only that, the first close by)');
        for (const [kind, label] of [['loop', 'TEST LOOP'], ['tube', 'TEST WIND TUNNEL'], ['bridge', 'TEST BRIDGE']] as const) test.button(label, () => {
            this.linkTest = kind;
            restart();
        });
        test.number(LINK_TEST, 'at', { id: 'test-at', label: 'First one at (units)', min: 30, max: 400, step: 5 });
        const loopCam = panel.folder('Loops: the camera');
        loopCam.number(LOOP_CAM, 'behind', { id: 'loop-cam-behind', label: 'Behind', min: 2, max: 20, step: 0.1 });
        loopCam.number(LOOP_CAM, 'height', { id: 'loop-cam-height', label: 'Height (towards the middle)', min: 0.5, max: 10, step: 0.1 });
        loopCam.number(LOOP_CAM, 'lookAhead', { id: 'loop-cam-ahead', label: 'Looks ahead', min: 0, max: 15, step: 0.1 });
        loopCam.number(LOOP_CAM, 'lookHeight', { id: 'loop-cam-look-height', label: 'Looks at height', min: 0, max: 4, step: 0.1 });
        panel.monitor('Under the car', () => this.here.kind);
        const look = panel.folder('Look');
        for (const { id, label } of [{ id: 'auto', label: 'TAKE TURNS' }, ...MAPS.map((map) => ({ id: map.id, label: map.id.toUpperCase() }))]) look.button(label, () => {
            MAP_PICK.map = id;
            restart();
        });
        look.monitor('Map', () => `${this.map.id}${MAP_PICK.map === 'auto' ? ' (taking turns)' : ''}`);
        const route = panel.folder('Route (a switch starts a new race)');
        route.toggle(ROUTE, 'islands', { id: 'route-islands', label: 'Floating islands (gaps between them)', onChange: restart });
        route.toggle(ROUTE, 'loops', { id: 'route-loops', label: 'Loops', onChange: restart });
        route.toggle(ROUTE, 'tubes', { id: 'route-tubes', label: 'Wind tunnels (on islands)', onChange: restart });
        route.toggle(ROUTE, 'bridges', { id: 'route-bridges', label: 'Bridges (on islands)', onChange: restart });
        route.toggle(TRACK_MESH, 'clear', { id: 'route-clear', label: 'Land kept off other roads', onChange: restart });
        route.number(ROUTE, 'first', { id: 'route-first', label: 'First link at (units)', min: 80, max: 1000, step: 10 });
        route.number(ROUTE, 'islandMin', { id: 'route-island-min', label: 'Island length, shortest', min: 80, max: 1200, step: 10 });
        route.number(ROUTE, 'islandMax', { id: 'route-island-max', label: 'Island length, longest', min: 80, max: 1600, step: 10 });
        route.number(ROUTE, 'approach', { id: 'route-approach', label: 'Straight before a link', min: 10, max: 120, step: 5 });
        const loops = panel.folder('Loops');
        loops.number(ROUTE, 'loopRadius', { id: 'loop-radius', label: 'Radius', min: 7, max: 30, step: 0.5 });
        loops.number(ROUTE, 'loopShift', { id: 'loop-shift', label: 'Way out beside the way in (units)', min: 0, max: 30, step: 0.5 });
        loops.number(ROUTE, 'deck', { id: 'loop-deck', label: 'Track in and out over the gap', min: 0, max: 60, step: 1 });
        const tubes = panel.folder('Wind tunnels');
        tubes.number(ROUTE, 'tubeMin', { id: 'tube-min', label: 'Length, shortest', min: 30, max: 400, step: 5 });
        tubes.number(ROUTE, 'tubeMax', { id: 'tube-max', label: 'Length, longest', min: 30, max: 400, step: 5 });
        tubes.number(ROUTE, 'tubeRise', { id: 'tube-rise', label: 'Rises and falls (rad)', min: 0, max: 0.3, step: 0.01 });
        tubes.number(TUBE, 'boost', { id: 'tube-boost', label: 'Top speed in it (times)', min: 1, max: 3, step: 0.05 });
        tubes.number(TUBE, 'fov', { id: 'tube-fov', label: 'Widens the view (deg)', min: 0, max: 30, step: 0.5 });
        tubes.number(TUBE, 'float', { id: 'tube-float', label: 'Car floats up', min: 0, max: 2, step: 0.05 });
        tubes.number(ISLAND, 'tubeRadius', { id: 'tube-radius', label: 'Radius (new chunks)', min: 5, max: 16, step: 0.1 });
        tubes.number(ISLAND, 'flow', { id: 'tube-flow', label: 'Wind flow', min: 0, max: 6, step: 0.1 });
        const islands = panel.folder('Islands');
        islands.number(ISLAND, 'depth', { id: 'island-depth', label: 'Depth under the road (new chunks)', min: 4, max: 80, step: 1 });
        islands.number(ISLAND, 'tip', { id: 'island-tip', label: 'Narrows over its last (units)', min: 4, max: 80, step: 1 });
        islands.number(ISLAND, 'tipShare', { id: 'island-tip-share', label: 'Tip width (share)', min: 0.02, max: 1, step: 0.01 });
        islands.number(ISLAND, 'below', { id: 'island-below', label: 'Floating over what is below', min: 10, max: 200, step: 5 });
    }

    /** Testing: the car put just before the next link (a loop, a wind tunnel, a bridge); the rivals moved on ahead of it. */
    private jumpToLink(): void {
        for (let s = this.s + 80; s < this.s + 3000; s += 2) {
            if (this.track.at(s, this.there).kind === 'road') continue;
            this.s = Math.max(this.s, s - 70);
            this.camPlaced = false;
            for (const rival of this.rivals) if (rival.s < this.s) rival.s = this.s + 20 + Math.random() * 60;
            return;
        }
    }

    /**
     * The next race: its own track (seeded by its number: the same race, the same track), its length, the player rolling
     * off at the back, five rivals ahead (new cars each race), the chequered arch at its end.
     */
    /** A new race; `wait`: held still till a tap (the tap to start, the hand showing how to steer). */
    private async startRace(wait = true, reward: string | null = null): Promise<void> {
        if (this.starting) return;
        this.starting = true;
        // (The level: its seed makes the track, its things, its rivals: played again, the same race. Its plan: what it has.)
        const n = RaceProgress.level;
        this.plan = levelPlan(n);
        this.hud.setLevel(n + 1, this.plan.brings);
        // (A test: only that kind of link, the first close by; wind tunnels and bridges need the islands.)
        const test = this.linkTest;
        this.linkTest = null;
        this.track = new TrackGenerator(levelSeed(n), test ? { only: test, first: LINK_TEST.at, islands: test === 'loop' ? ROUTE.islands : true } : this.plan.route);
        this.applyMap(themedMap(mapFor(n), n));
        this.mesh.setTrack(this.track);
        this.raceLength = Math.min(RACE.longest, RACE.length + n * (RACE.longer + (LEVELS.on ? LEVELS.longer : 0)));
        // (The finish on land, clear of a link.)
        const onLand = (at: number) => [-8, 0, 8].every((d) => this.track.at(at + d, this.there).kind === 'road');
        // (And clear of the road elsewhere: no bend coming back past it, through which it could be crossed the wrong way.)
        const other: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };
        const clear = (at: number) => {
            const here = this.track.at(at, this.there).pos.clone();
            for (let s = Math.max(0, RACE.startAt - 20); s < at + 300; s += 3) {
                if (Math.abs(s - at) < FINISH_CLEAR.apart) continue;
                if (this.track.at(s, other).pos.distanceTo(here) < FINISH_CLEAR.distance) return false;
            }
            return true;
        };
        for (let tries = 0; tries < 400 && !(onLand(this.raceLength) && clear(this.raceLength)); tries++) this.raceLength += 4;
        this.easy = n < RACE.unlosable;
        this.sureWin = n < RACE.sureWin;
        this.s = RACE.startAt;
        this.across = this.aim = 0;
        this.stats = RaceProgress.stats(this.playerVehicle || RaceProgress.vehicle);
        this.drive = handlingOf(this.stats);
        this.speed = this.drive.top * DRIVE.pace * RACE.rolling;
        this.fuelMax = this.fuel = this.drive.tank;
        this.slide = 0;
        this.fly = 0;
        this.camPlaced = false;
        this.nitro = NITRO.start;
        this.burning = false;
        this.padUntil = -1;
        this.jumpFrom = null;
        this.lift = 0;
        this.roadCoins = 0;
        this.shownRoadCoins = 0;
        this.snaps.length = 0;
        this.magnetUntil = -1;
        this.magnetOffered = true;
        this.hud.offerMagnet(true);
        RaceAnalytics.magnetOffer('visible');
        this.sparkles.clear();
        this.skids.clear();
        this.trails.clear();
        this.hud.clearFlyers();
        this.hud.setCoins(RaceProgress.coins);
        this.placeItems();
        this.phase = 'racing';
        this.passes = 0;
        this.lastPlace = RACE.rivals + 1;
        this.hud.hideResult();
        for (const rival of this.rivals) rival.group.removeFromParent();
        this.rivals.length = 0;
        // (Five cars, not the player's, different each race.)
        let seed = n * 104729 + 7;
        const random = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };
        // (From the cars picked in the editor: data/cars.json.)
        // (The car test: the next five of every vehicle listed, in order.)
        const testing = RIVAL_LOOKS.testFrom >= 0;
        const names = testing
            ? Array.from({ length: RACE.rivals }, (_, k) => LISTED_CARS[(RIVAL_LOOKS.testFrom + k) % LISTED_CARS.length])
            : pickRivals(RACE.rivals, this.playerVehicle, random, n);
        const models = await Promise.all(names.map((name) => ModelLoaderManager.instance.loadModel(`${MODELS}cars/${name}.glb`)));
        // (Each in one of its looks: the model as it comes, or a variation, painted.)
        const used = new Set<DirtyCar>();
        const bodies = names.map((name, k) => {
            const all = looksOf(name, testing);
            const painted = all.filter((one) => one.style);
            const looks = (RIVAL_LOOKS.variationsOnly || testing) && painted.length ? painted : all;
            const look = RIVAL_LOOKS.on ? looks[Math.floor(random() * looks.length)] : { id: 'own', style: null };
            return look.style ? this.rivalCar(name, look.id, look.style, models[k], used) : null;
        });
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        const [low, high] = this.easy ? RACE.easy : RACE.hard;
        const faster = this.easy ? 0 : Math.min(0.06, n * RACE.faster);
        models.forEach((model, k) => {
            const group = new THREE.Group();
            const car = bodies[k];
            group.add(car ? car.group : this.carModel(model));
            const lane = lanes[(k + 1) % 3];
            const drive = handlingOf(baseStats(names[k]));
            this.rivals.push({
                name: names[k], checkAt: 0, car, drive, slide: 0, s: RACE.startAt + RACE.firstAhead + k * RACE.gap, across: lane, aim: lane,
                speed: 0, base: drive.top * (low + random() * (high - low) + faster), laneAt: this.time + 2 + random() * 3, group,
            });
            this.threeScene.add(group);
        });
        for (const rival of this.rivals) rival.speed = rival.base;
        this.placeFinish();
        this.hud.setPlace(RACE.rivals + 1, RACE.rivals + 1);
        this.waiting = wait && START_TAP.on;
        this.hud.showStart(this.waiting, reward);
        this.hud.showGarage(JOURNEY.garage);
        Gameplay.setBlocked('result', false);
        Gameplay.setBlocked('pause', false);
        Gameplay.setBlocked('waiting', this.waiting);
        if (!this.waiting) this.underWay();
        this.starting = false;
    }

    /**
     * A rival's car in a variation: the garage's car (clean, the look on it), turned from its +x front to the race's -z,
     * at the model's own size; one kept from an earlier race if there's one not in this race (`used`), else made.
     */
    private rivalCar(name: string, id: string, style: CarStyle, model: THREE.Object3D, used: Set<DirtyCar>): DirtyCar {
        const key = `${name}#${id}`;
        const kept = this.rivalCars.get(key) ?? [];
        this.rivalCars.set(key, kept);
        let car = kept.find((made) => !used.has(made));
        if (!car) {
            const box = new THREE.Box3().setFromObject(model);
            const length = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * KIT_SCALE;
            car = new DirtyCar(model.clone(true), 0.3, { renderer: SetupThree.renderer, view: PAINT_VIEW }, { caked: false, grime: false, wax: false }, length);
            car.cleanOut(['dirt', 'caked', 'grime', 'bare', 'coat']);
            car.group.rotation.y = Math.PI / 2;
            kept.push(car);
        }
        car.importStyle(style);
        used.add(car);
        return car;
    }

    /** A car's model at the race's scale, facing along the road (-z in its own space). */
    private carModel(source: THREE.Object3D): THREE.Object3D {
        const body = source.clone(true);
        body.scale.setScalar(KIT_SCALE);
        // (Lighter and more vivid, as the painted cars are: CAR_LOOK.)
        carLookOn(body);
        const box = new THREE.Box3().setFromObject(body);
        // (The kit's cars face +z (as made; +x once turned, as the car wash does): turned to face -z.)
        body.rotation.y = box.max.x - box.min.x > box.max.z - box.min.z ? Math.PI / 2 : Math.PI;
        return body;
    }

    /** The fog (its distances changed in the debug); the camera's far end just past it. */
    private setFog(): void {
        const fog = this.threeScene.fog as THREE.Fog;
        fog.color.setHex(this.map.fog);
        fog.near = this.map.fogNear * SKY.fogNear;
        fog.far = this.map.fogFar * SKY.fogFar;
        this.threeCamera.far = fog.far + 20;
        this.threeCamera.updateProjectionMatrix();
    }

    /**
     * A map's look on everything: the sky (its picture loaded, or drawn; once each), the fog, the lights, the ground, the
     * mountains, the palms' colour, the road's (TrackMesh). Its scenery comes with the chunks made after.
     */
    private applyMap(map: MapStyle): void {
        this.map = map;
        const sky = this.skies.get(map.id);
        if (sky) this.threeScene.background = sky;
        else {
            this.threeScene.background = new THREE.Color(map.fog);
            if ('drawn' in map.sky) {
                const drawn = drawSky(map.sky.drawn, map.fog);
                this.skies.set(map.id, drawn);
                this.threeScene.background = drawn;
            } else {
                new THREE.TextureLoader().load(`${MODELS}${map.sky.picture}`, (texture) => {
                    texture.mapping = THREE.EquirectangularReflectionMapping;
                    texture.colorSpace = THREE.SRGBColorSpace;
                    this.skies.set(map.id, texture);
                    if (this.map === map) this.threeScene.background = texture;
                });
            }
        }
        this.setFog();
        this.hemi.color.setHex(map.hemi[0]);
        this.hemi.groundColor.setHex(map.hemi[1]);
        this.hemi.intensity = map.hemi[2] * LIGHT.times;
        this.sunLight.color.setHex(map.sun[0]);
        this.sunLight.intensity = map.sun[1] * LIGHT.times;
        // (The ground far under the road: the map's colour, its grid if it has one, lined up with the world as it moves.)
        const ground = this.ground.material as THREE.MeshLambertMaterial;
        ground.map?.dispose();
        ground.map = null;
        ground.emissiveMap = null;
        ground.emissive.setScalar(0);
        // (Under islands, what's far below them: the sea, the void.)
        const below = this.track.route.islands ? map.links.below : map.ground;
        ground.color.setHex(map.road.grid ? 0xffffff : below);
        if (map.road.grid) {
            const texture = groundTexture({ ...map.road, grass: below, grassDark: below });
            texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set((GROUND.radius * 2) / map.road.gridTile, (GROUND.radius * 2) / map.road.gridTile);
            ground.map = texture;
            ground.emissiveMap = texture;
            ground.emissive.setScalar(map.road.glow);
        }
        ground.needsUpdate = true;
        for (const look of this.palmLooks) look.color.setHex(map.scenery.palmTint);
        this.mesh.setLook(map);
        this.trails.setLook(map.fx);
        this.skids.setLook(map.fx);
        this.speedLines.setLook(map.fx);
        this.buildMountains();
    }

    /**
     * The mountains far off all round: two rings of ridges (a far, paler one, a nearer one), each a silhouette drawn on a
     * canvas wrapped inside a cylinder round the camera. Not fogged (they're the haze's own colour, lighter at their foot).
     */
    private buildMountains(): void {
        for (const child of [...this.mountains.children]) {
            const mesh = child as THREE.Mesh;
            mesh.geometry.dispose();
            const material = mesh.material as THREE.MeshBasicMaterial;
            material.map?.dispose();
            material.dispose();
            this.mountains.remove(mesh);
        }
        const ring = (radius: number, height: number, color: number, edge: string | null, seed: number, peaks: number) => {
            const canvas = document.createElement('canvas');
            canvas.width = 2048;
            canvas.height = 256;
            const g = canvas.getContext('2d')!;
            let n = seed;
            const random = () => {
                n = (n * 16807) % 2147483647;
                return (n - 1) / 2147483646;
            };
            // (The ridge: a few big waves and smaller ones on them, wrapping round end to end.)
            const waves = Array.from({ length: 5 }, (_, k) => ({ f: Math.round(peaks * (0.5 + k * 0.6)), a: 1 / (1 + k * 1.3), p: random() * Math.PI * 2 }));
            const top = (x: number) => {
                let y = 0;
                let sum = 0;
                for (const w of waves) {
                    y += Math.sin((x / canvas.width) * Math.PI * 2 * w.f + w.p) * w.a;
                    sum += w.a;
                }
                return canvas.height * (0.12 + 0.88 * (1 - (y / sum + 1) / 2));
            };
            const base = new THREE.Color(color);
            const haze = new THREE.Color(this.map.fog);
            const gradient = g.createLinearGradient(0, 0, 0, canvas.height);
            gradient.addColorStop(0, `#${base.getHexString()}`);
            gradient.addColorStop(1, `#${base.clone().lerp(haze, 0.65).getHexString()}`);
            g.fillStyle = gradient;
            g.beginPath();
            g.moveTo(0, canvas.height);
            for (let x = 0; x <= canvas.width; x += 4) g.lineTo(x, top(x));
            g.lineTo(canvas.width, canvas.height);
            g.closePath();
            g.fill();
            // (Its ridge in neon, if the map has it: a soft glow, the line on it.)
            if (edge) {
                g.strokeStyle = edge;
                g.lineJoin = 'round';
                for (const [width, alpha] of [[SKY.edge * 3, 0.3], [SKY.edge, 1]] as const) {
                    g.globalAlpha = alpha;
                    g.lineWidth = width;
                    g.beginPath();
                    for (let x = 0; x <= canvas.width; x += 4) (x === 0 ? g.moveTo : g.lineTo).call(g, x, top(x) + SKY.edge / 2);
                    g.stroke();
                }
                g.globalAlpha = 1;
            }
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            const material = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5, side: THREE.BackSide, fog: false });
            const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 64, 1, true), material);
            mesh.position.y = height / 2 - 2;
            this.mountains.add(mesh);
        };
        const { far, near, edge, edgeNear } = this.map.mountains;
        ring(SKY.far, SKY.farHeight, far, edge, 7, 3);
        ring(SKY.near, SKY.nearHeight, near, edgeNear, 91, 4);
    }

    /** The chequered arch over the road at the race's end (a post each side, a banner across). */
    private placeFinish(): void {
        if (this.finishArch) {
            this.finishArch.traverse((child) => {
                const mesh = child as THREE.Mesh;
                if (!mesh.isMesh) return;
                mesh.geometry.dispose();
                (mesh.material as THREE.Material).dispose();
            });
            this.finishArch.removeFromParent();
        }
        const arch = new THREE.Group();
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 32;
        const g = canvas.getContext('2d')!;
        for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
            g.fillStyle = (x + y) % 2 ? '#1b1e24' : '#ffffff';
            g.fillRect(x * 8, y * 8, 8, 8);
        }
        const checks = new THREE.CanvasTexture(canvas);
        checks.colorSpace = THREE.SRGBColorSpace;
        const span = TRACK_MESH.width + TRACK_MESH.kerb * 2 + 1.6;
        const banner = new THREE.Mesh(new THREE.BoxGeometry(span, 1.3, 0.3), new THREE.MeshLambertMaterial({ map: checks }));
        banner.position.y = 5.2;
        const post = new THREE.MeshLambertMaterial({ color: 0xe2322f });
        for (const side of [-1, 1]) {
            const pole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.9, 0.45), post);
            pole.position.set((side * span) / 2, 2.95, 0);
            arch.add(pole);
        }
        const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_MESH.width, 1.2), new THREE.MeshLambertMaterial({ map: checks.clone() }));
        line.rotation.x = -Math.PI / 2;
        line.position.y = 0.03;
        arch.add(banner, line);
        const at = this.track.at(this.raceLength, this.there);
        arch.position.copy(at.pos);
        arch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(at.right, at.up, at.ahead.clone().negate()));
        this.threeScene.add(arch);
        this.finishArch = arch;
    }

    /** A rival on the road: at `s`, `across`, facing along it. */
    private placeOn(group: THREE.Object3D, s: number, across: number, lift = 0): void {
        const at = this.track.at(s, this.there);
        group.position.copy(at.pos).addScaledVector(at.right, across).addScaledVector(at.up, lift);
        group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(at.right, at.up, at.ahead.clone().negate()));
    }

    /**
     * The rivals, each frame: their speed (slower in bends; easing off near the end while the race can't be lost and
     * they're ahead), a lane now and then, bumping with the player (the one behind held back).
     */
    private updateRivals(dt: number): void {
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        this.separateRivals(dt);
        for (const rival of this.rivals) {
            const at = this.track.at(rival.s, this.there);
            let want = rival.base * DRIVE.pace * (1 - Math.min(0.25, (Math.abs(at.turn) * 3) / rival.drive.grip)) * (at.kind === 'tube' ? TUBE.boost : 1);
            // (The easy races: easing off near the end, only when well ahead: not when it's in the player's way.)
            if (this.easy && this.phase === 'racing' && rival.s > this.s + TRAFFIC.easeGap && this.s > this.raceLength * RACE.easeFrom) want = Math.min(want, this.speed * 0.8);
            want = Math.max(want, rival.base * DRIVE.pace * TRAFFIC.floor);
            // (The first races are won: from the ease point on, every rival ahead goes slower than the player, however far
            // ahead; and none crosses the line before the player (held short of it, out of the player's lane).)
            const sure = this.sureWin && this.phase === 'racing';
            if (sure && rival.s > this.s - 2 && this.s > this.raceLength * RACE.easeFrom) want = Math.min(want, this.speed * 0.85);
            rival.speed += (want - rival.speed) * Math.min(1, dt * 2);
            rival.s += rival.speed * dt;
            if (sure && rival.s > this.raceLength - RACE.holdBack) {
                rival.s = this.raceLength - RACE.holdBack;
                rival.speed = Math.min(rival.speed, this.speed * 0.6);
                const away = lanes.reduce((best, lane) => (Math.abs(lane - this.across) > Math.abs(best - this.across) ? lane : best), lanes[0]);
                rival.aim = away;
                rival.laneAt = this.time + 3;
            }
            if (this.time > rival.laneAt) {
                rival.aim = lanes[Math.floor(Math.random() * lanes.length)];
                rival.laneAt = this.time + 2.5 + Math.random() * 3;
            }
            this.avoid(rival, lanes);
            rival.across += (rival.aim - rival.across) * (1 - Math.exp(-1.8 * dt));
            // (A knock's slide: the car and where it's heading both carried over, slowing.)
            if (rival.slide !== 0) {
                const most = TRACK_MESH.width / 2;
                const step = rival.slide * dt;
                rival.across = Math.max(-most, Math.min(most, rival.across + step));
                rival.aim = Math.max(-most, Math.min(most, rival.aim + step));
                rival.slide *= Math.exp(-BUMP.slide * dt);
                if (Math.abs(rival.slide) < 0.02) rival.slide = 0;
            }
            this.bump(rival);
            this.skids.mark(rival, this.track, rival.s, rival.across, this.skidAmount(Math.abs(at.turn) * rival.speed * rival.speed / rival.drive.grip, 0, Math.abs(rival.slide)));
            rival.group.visible = rival.s > this.s - VIEW.behind + 6;
            rival.car?.setRoll(rival.s);
            rival.lift = this.rivalLift(rival);
            if (rival.group.visible) this.placeOn(rival.group, rival.s, rival.across, rival.lift);
        }
    }

    /** A rival's height over the road: up a ramp in its lane (its foot crossed in it), then the jump; else 0. */
    private rivalLift(rival: Rival): number {
        if (rival.jumpFrom === null || rival.jumpFrom === undefined) {
            for (const ramp of this.items) {
                if (ramp.kind !== 'ramp') continue;
                const x = rival.s - (ramp.s - RAMP.length / 2);
                if (x > 0 && x < RAMP.length && Math.abs(rival.across - ramp.across) < RAMP.width / 2) rival.jumpFrom = ramp.s - RAMP.length / 2;
            }
        }
        if (rival.jumpFrom === null || rival.jumpFrom === undefined) return 0;
        const x = rival.s - rival.jumpFrom;
        if (x >= RAMP.length + RAMP.flight) {
            rival.jumpFrom = null;
            return 0;
        }
        return rampLift(x);
    }

    /** How narrow the screen is (0: as wide as tall or wider, 1: PORTRAIT_CAM.narrow or narrower). */
    private narrowShare(): number {
        const aspect = this.threeCamera.aspect;
        return THREE.MathUtils.clamp((1 - aspect) / Math.max(0.05, 1 - PORTRAIT_CAM.narrow), 0, 1);
    }

    /** How hard a car slides (0: not, to 1): its push out of a bend (over its grip), its steering's speed, a knock's slide, past where they mark the road. */
    private skidAmount(bend: number, steer: number, slide: number): number {
        const over = (value: number, from: number) => Math.max(0, (value - from) / Math.max(1e-4, from));
        return Math.min(1, over(bend, CAR_FX.skidFrom) + over(steer, CAR_FX.steerSkid) + over(slide, CAR_FX.slideSkid));
    }

    /**
     * A rival coming up behind a slower car (a rival or the player) in its lane: over to the freest lane (the one with the
     * most room ahead), not into the back of it. Checked every TRAFFIC.laneCheck seconds.
     */
    private avoid(rival: Rival, lanes: number[]): void {
        if (this.time < rival.checkAt) return;
        rival.checkAt = this.time + TRAFFIC.laneCheck;
        const others = [...this.rivals.filter((other) => other !== rival).map((other) => ({ s: other.s, across: other.across, speed: other.speed })), { s: this.s, across: this.across, speed: this.speed }];
        const roomIn = (lane: number) => {
            let room = Infinity;
            for (const other of others) {
                const gap = other.s - rival.s;
                if (gap > -BODY.length && gap < TRAFFIC.lookAhead * 2 && Math.abs(other.across - lane) < BODY.width * 1.1) room = Math.min(room, gap);
            }
            return room;
        };
        const blocked = others.some((other) => {
            const gap = other.s - rival.s;
            return gap > 0 && gap < TRAFFIC.lookAhead && Math.abs(other.across - rival.aim) < BODY.width * 1.1 && other.speed < rival.speed;
        });
        if (!blocked) return;
        let best = rival.aim;
        let most = roomIn(rival.aim);
        for (const lane of lanes) {
            const room = roomIn(lane);
            if (room > most + 1) {
                most = room;
                best = lane;
            }
        }
        rival.aim = best;
        rival.laneAt = Math.max(rival.laneAt, this.time + 2);
    }

    /**
     * Rivals touching each other: from the side, eased apart across the road; from behind, the one behind held back to the
     * one ahead's tail and speed. Nothing goes through anything.
     */
    private separateRivals(dt: number): void {
        const ease = Math.min(1, TRAFFIC.separate * dt);
        const most = TRACK_MESH.width / 2;
        for (let i = 0; i < this.rivals.length; i++) {
            for (let j = i + 1; j < this.rivals.length; j++) {
                const a = this.rivals[i];
                const b = this.rivals[j];
                const along = BODY.length - Math.abs(b.s - a.s);
                const across = BODY.width - Math.abs(b.across - a.across);
                if (along <= 0 || across <= 0) continue;
                if (across / BODY.width < along / BODY.length) {
                    const away = Math.sign(b.across - a.across) || 1;
                    const apart = (across * ease) / 2;
                    a.across = Math.max(-most, Math.min(most, a.across - away * apart));
                    b.across = Math.max(-most, Math.min(most, b.across + away * apart));
                    a.aim = Math.max(-most, Math.min(most, a.aim - away * apart));
                    b.aim = Math.max(-most, Math.min(most, b.aim + away * apart));
                    continue;
                }
                const [front, back] = a.s > b.s ? [a, b] : [b, a];
                back.s -= along * ease;
                back.speed = Math.min(back.speed, front.speed);
            }
        }
    }

    /** A place's bubble picture (made once each). */
    private bubbleLook(place: number, you: boolean): THREE.CanvasTexture {
        const key = `${place}${you ? 'y' : ''}`;
        let look = this.bubbleLooks.get(key);
        if (!look) {
            look = placeBubble(place, you);
            this.bubbleLooks.set(key, look);
        }
        return look;
    }

    /**
     * The place bubbles: over each car near enough to see (ahead within LEADER.within, a little behind), its place in
     * the race (the player's too, outlined green); bobbing, those far ahead bigger to be read.
     */
    private placeLeader(): void {
        const cars = [...this.rivals.map((rival) => ({ s: rival.s, across: rival.across, shown: rival.group.visible, you: false })), { s: this.s, across: this.across, shown: LEADER.you, you: true }];
        const order = [...cars].sort((a, b) => b.s - a.s);
        while (this.bubbles.length < cars.length) {
            const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, depthTest: false, depthWrite: false, transparent: true }));
            bubble.center.set(0.5, 0);
            bubble.renderOrder = 10;
            this.bubbles.push(bubble);
            this.bubbleGroup.add(bubble);
        }
        cars.forEach((car, k) => {
            const bubble = this.bubbles[k];
            const gap = car.s - this.s;
            bubble.visible = LEADER.on && this.phase === 'racing' && !this.waiting && this.time - this.raceStartedAt > LEADER.after && car.shown && (car.you ? LEADER.you : gap > -LEADER.behind) && gap < Math.min(LEADER.within, VIEW.ahead * 0.8);
            if (!bubble.visible) return;
            const place = order.indexOf(car) + 1;
            const look = this.bubbleLook(place, car.you);
            if (bubble.material.map !== look) {
                bubble.material.map = look;
                bubble.material.needsUpdate = true;
            }
            const at = this.track.at(car.s, this.there);
            const bob = Math.sin(this.time * 4 + k) * 0.2;
            bubble.position.copy(at.pos).addScaledVector(at.right, car.across).addScaledVector(at.up, LEADER.height + bob);
            const size = LEADER.size * Math.max(1, gap / 40);
            bubble.scale.set(size * LEADER_BADGE.aspect * 2.4, size * 2.4, 1);
        });
        for (let k = cars.length; k < this.bubbles.length; k++) this.bubbles[k].visible = false;
    }

    /**
     * The player and a rival touching: from the side (the sideways overlap is the smaller share), pushed apart sideways,
     * the player bouncing off and the rival shoved over, little speed lost; from behind, the one behind pushes the one
     * ahead on and slows to it, held to its tail.
     */
    private bump(rival: Rival): void {
        // (One in the air over the other: no knock.)
        if (Math.abs((rival.lift ?? 0) - this.lift) > 1.2) return;
        const gap = rival.s - this.s;
        const side = rival.across - this.across;
        const along = BODY.length - Math.abs(gap);
        const across = BODY.width - Math.abs(side);
        if (along <= 0 || across <= 0) return;
        const loud = this.time - this.bumpAt > 0.4;
        if (loud) this.bumpAt = this.time;
        // (The weights: the player's and the rival's, swayed by BUMP.weight; how much heavier each is than the other.)
        const mine = 1 + (this.drive.mass - 1) * BUMP.weight;
        const theirs = 1 + (rival.drive.mass - 1) * BUMP.weight;
        const playerShare = theirs / (mine + theirs);
        const heavier = mine / theirs;
        // (So much of the overlap undone this frame: eased apart, not snapped.)
        const ease = Math.min(1, BUMP.separate * this.frameDt);
        if (across / BODY.width < along / BODY.length) {
            // From the side: the lighter car moves more, and loses more speed; a knock sets both sliding apart.
            const away = Math.sign(side) || 1;
            const apart = across * ease;
            this.across -= away * apart * playerShare;
            this.nudge(-away * apart * playerShare);
            const most = TRACK_MESH.width / 2;
            rival.across = Math.max(-most, Math.min(most, rival.across + away * apart * (1 - playerShare)));
            if (loud) {
                // (A slide that goes this far in all: its speed times how long it takes to slow.)
                this.slide = -away * BUMP.bounce * Math.min(2.5, 1 / heavier) * BUMP.slide;
                rival.slide = away * BUMP.shove * Math.min(2.5, heavier) * BUMP.slide;
                const lose = 1 - BUMP.sideKeep;
                this.speed *= 1 - lose * 2 * playerShare;
                rival.speed *= 1 - lose * 2 * (1 - playerShare);
                SynthAudio.play('knock', 0.9, 0.9 + Math.random() * 0.2);
            }
            return;
        }
        // From behind: a heavy car shoves the one ahead harder.
        if (gap > 0) {
            this.s -= along * ease;
            if (loud) rival.speed = Math.max(rival.speed, rival.speed + ((this.speed - rival.speed) * BUMP.rearPush + this.speed * 0.05) * Math.min(2.5, heavier));
            // (Slowed to the one ahead's over a moment, not in one frame.)
            const cap = rival.speed * BUMP.rearKeep;
            if (this.speed > cap) this.speed += (cap - this.speed) * Math.min(1, BUMP.brake * this.frameDt);
            if (loud) SynthAudio.play('crash', 1, 0.9 + Math.random() * 0.2);
        } else {
            rival.s -= along * ease;
            if (heavier > 1) this.speed = Math.max(this.speed, this.speed + (rival.speed - this.speed) * BUMP.rearPush / heavier);
            rival.speed = Math.min(rival.speed, this.speed * BUMP.rearKeep);
        }
    }

    /** The steering's aim moved (a bounce): a drag in progress moves with it, so it isn't undone. */
    private nudge(by: number): void {
        this.aim += by;
        if (this.drag) this.drag.aim += by;
        this.clampAim();
    }

    /** The nitro fired (the button, the keys): it burns till it's gone. */
    private fireNitro(): void {
        if (this.phase !== 'racing' || this.starting || this.burning || this.nitro < 0.02) return;
        this.burning = true;
        SynthAudio.play('nitro');
        RaceAnalytics.step('first-nitro');
    }

    /** This race's cans, coin rows and pads, along it (seeded: the same race, the same road), in the lanes. */
    private placeItems(): void {
        for (const item of this.items) item.group.removeFromParent();
        this.items.length = 0;
        if (!ITEMS.on) return;
        let seed = RaceProgress.level * 48271 + 11;
        const random = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        const end = this.raceLength - 40;
        const add = (kind: Item['kind'], s: number, across: number, lift = 0) => {
            // (A pad only on a road: not round a loop or in a wind tunnel.)
            const under = this.track.at(s, this.there).kind;
            if ((kind === 'pad' || kind === 'ramp') && under !== 'road' && under !== 'bridge') return;
            const { group, spin } = this.shapes.make(kind);
            // (Up in a jump: bigger, to be seen.)
            if (lift > 0) spin?.scale.setScalar(RAMP.airSize);
            this.placeOn(group, s, across, lift);
            this.threeScene.add(group);
            this.items.push({ kind, s, across, lift, group, spin, taken: false });
        };
        // (A ramp's whole jump on plain road: no loop, tunnel or island link under it.)
        const plain = (from: number, to: number) => {
            for (let s = from; s <= to; s += 4) {
                const kind = this.track.at(s, this.there).kind;
                if (kind !== 'road' && kind !== 'bridge') return false;
            }
            return true;
        };
        // (Nothing on anything else: each thing, or row of things, takes a stretch of its lane (a pad its width); one that
        // would land on another tries the other lanes, then a little further on or back, else isn't put down.)
        const laneWidth = TRACK_MESH.width / TRACK_MESH.lanes;
        const used: { from: number; to: number; across: number; half: number }[] = [];
        const put = (kind: Item['kind'], s: number, count = 1, gap = 0): { s: number; across: number } | null => {
            const half = kind === 'pad' ? ITEMS.padWidth / 2 : kind === 'ramp' ? RAMP.width / 2 : laneWidth * 0.4;
            const long = kind === 'pad' ? ITEMS.padLength / 2 : kind === 'ramp' ? RAMP.length / 2 : 1;
            // (A ramp's lane kept clear through its jump too: nothing under the arc.)
            const after = kind === 'ramp' ? RAMP.flight : 0;
            const shuffled = [...lanes].sort(() => random() - 0.5);
            for (const shift of ITEMS_APART.shifts) {
                for (const across of shuffled) {
                    const from = s + shift - long - ITEMS_APART.along;
                    const to = s + shift + (count - 1) * gap + long + after + ITEMS_APART.along;
                    if (to > end) continue;
                    if (kind === 'ramp' && !plain(from, to)) continue;
                    if (used.some((u) => u.from < to && u.to > from && Math.abs(u.across - across) < u.half + half)) continue;
                    used.push({ from, to, across, half });
                    for (let k = 0; k < count; k++) add(kind, s + shift + k * gap, across);
                    return { s: s + shift, across };
                }
            }
            return null;
        };
        // (Ramps first, each with its coins up along the jump and a nitro can at its top.)
        if (RAMP.on && this.plan.ramps > 0) for (let s = ITEMS.firstAt + 140; s < end; s += RAMP.every * this.plan.ramps * (0.8 + random() * 0.4)) {
            const ramp = put('ramp', s);
            if (!ramp) continue;
            const foot = ramp.s - RAMP.length / 2;
            for (let k = 0; k < RAMP.coins; k++) {
                const x = RAMP.length + RAMP.flight * (0.12 + (0.76 * k) / Math.max(1, RAMP.coins - 1));
                const top = RAMP.can && k === Math.floor(RAMP.coins / 2);
                add(top ? 'can' : 'coin', foot + x, ramp.across, rampLift(x) + 0.2);
            }
        }
        // (The rarest first: they get their places; the coins fit round them.)
        // (The magnet a treat: rare, and only from the level that brings it in; pads from theirs.)
        if (this.plan.magnet) for (let s = ITEMS.firstAt + 400 + random() * 300; s < end; s += ITEMS.magnetEvery * (0.8 + random() * 0.4)) put('magnet', s);
        if (this.plan.pads) for (let s = ITEMS.firstAt + 90; s < end; s += ITEMS.padEvery * (0.8 + random() * 0.4)) put('pad', s);
        // (Gas cans in a row, like the coins: a run of them, not one alone.)
        if (FUEL.on) for (let s = ITEMS.firstAt + 120; s < end; s += FUEL.canEvery * (0.8 + random() * 0.4)) put('fuel', s, FUEL.row, FUEL.gap);
        for (let s = ITEMS.firstAt; s < end; s += ITEMS.canEvery * (0.8 + random() * 0.4)) put('can', s);
        for (let s = ITEMS.firstAt + 45; s < end; s += ITEMS.coinEvery * (0.8 + random() * 0.4)) put('coin', s, ITEMS.coinRow, ITEMS.coinGap);
    }

    /** The road's things, each frame: spinning; picked up when the car's over one. */
    private updateItems(dt: number): void {
        for (const item of this.items) {
            if (item.taken) continue;
            const ahead = item.s - this.s;
            item.group.visible = ahead > -6 && ahead < VIEW.ahead;
            if (!item.group.visible) continue;
            if (item.spin) {
                item.spin.rotation.y += dt * ITEMS.spin;
                item.spin.position.y = ITEMS.float + Math.sin(this.time * 3 + item.s) * 0.12;
            }
            // (A ramp: crossed in its lane, the car's off up it.)
            if (item.kind === 'ramp') {
                if (this.phase === 'racing' && this.jumpFrom === null && Math.abs(ahead) < RAMP.length / 2 && Math.abs(item.across - this.across) < RAMP.width / 2 + 0.3) {
                    item.taken = true;
                    this.jumpFrom = item.s - RAMP.length / 2;
                    this.padUntil = this.time + RAMP.seconds;
                    SynthAudio.play('boost');
                }
                continue;
            }
            // (Up in a jump: only taken by a car up there too.)
            if (item.lift > 0 && Math.abs(item.lift - this.lift) > RAMP.catch && !(this.time < this.magnetUntil)) continue;
            const pad = item.kind === 'pad';
            const along = pad ? ITEMS.padLength / 2 + 1 : ITEMS.reach;
            const side = pad ? ITEMS.padWidth / 2 + 0.5 : ITEMS.side;
            // (The magnet pulling: every coin and can near enough ahead comes, wherever across the road.)
            const pulled = this.time < this.magnetUntil && (item.kind === 'coin' || item.kind === 'can' || item.kind === 'fuel') && ahead > -MAGNET.behind && ahead < MAGNET.reach;
            if (this.phase !== 'racing' || (!pulled && (Math.abs(ahead) > along || Math.abs(item.across - this.across) > side))) continue;
            item.taken = true;
            if (item.kind === 'pad') {
                this.padUntil = this.time + PAD.seconds;
                SynthAudio.play('boost');
                continue;
            }
            if (item.kind === 'magnet') {
                this.magnetUntil = this.time + MAGNET.seconds;
                SynthAudio.play('magnet');
                const at = (item.spin ?? item.group).getWorldPosition(new THREE.Vector3());
                if (PICKUP_FX.sparkles) this.burstSparkles(at, 0xff3a5a);
                const group = item.group;
                gsap.to(group.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2, ease: 'back.in(2)', onComplete: () => void (group.visible = false) });
                continue;
            }
            // (Its worth at once: the HUD shows it when its icon gets there.)
            if (item.kind === 'can') {
                this.nitro = Math.min(1, this.nitro + NITRO.perCan);
                SynthAudio.play('nitroCan');
            } else if (item.kind === 'fuel') {
                this.fuel = Math.min(this.fuelMax, this.fuel + this.fuelMax * FUEL.perCan);
                SynthAudio.play('fuel');
            } else {
                this.roadCoins += ITEMS.coinWorth;
                SynthAudio.play('coin');
            }
            if (PICKUP_FX.on) {
                const at = (item.spin ?? item.group).getWorldPosition(new THREE.Vector3());
                if (PICKUP_FX.sparkles) this.burstSparkles(at, item.kind === 'coin' ? PICKUP_FX.coinColor : item.kind === 'fuel' ? 0xff5a4a : PICKUP_FX.canColor);
                // (A far one pulled by the magnet takes a little longer.)
                this.snaps.push({ item, from: item.group.position.clone(), t: 0, seconds: PICKUP_FX.snap + Math.max(0, Math.abs(ahead) - ITEMS.reach) * MAGNET.farther });
                continue;
            }
            this.arrive(item.kind);
            const group = item.group;
            gsap.to(group.scale, { x: 1.8, y: 1.8, z: 1.8, duration: 0.15, ease: 'power1.out', onComplete: () => void (group.visible = false) });
        }
        this.updateSnaps(dt);
        // (The offer gone once the race is under way.)
        if (this.magnetOffered && (this.phase !== 'racing' || this.s > RACE.startAt + MAGNET.offerFor)) {
            this.magnetOffered = false;
            this.hud.offerMagnet(false);
        }
        this.hud.setMagnet(this.phase === 'racing' ? Math.min(1, Math.max(0, this.magnetUntil - this.time) / MAGNET.seconds) : 0);
    }

    /**
     * Pickups flying into the car: from where they were to the car (it's moving: wherever it is now), quicker as they go,
     * shrinking, spinning faster; there, gone, and their icon flies on the HUD from the car's place on the screen.
     */
    private updateSnaps(dt: number): void {
        const target = this.car.position.clone().addScaledVector(this.here.up, PICKUP_FX.carHeight);
        for (let k = this.snaps.length - 1; k >= 0; k--) {
            const snap = this.snaps[k];
            snap.t = Math.min(1, snap.t + dt / Math.max(0.01, snap.seconds));
            const t = snap.t * snap.t;
            const group = snap.item.group;
            group.position.lerpVectors(snap.from, target, t);
            group.scale.setScalar(1 - t * 0.7);
            if (snap.item.spin) snap.item.spin.rotation.y += dt * ITEMS.spin * 4;
            if (snap.t < 1) continue;
            group.visible = false;
            this.snaps.splice(k, 1);
            const kind = snap.item.kind as 'coin' | 'can' | 'fuel';
            this.hud.flyIn(kind, this.screenPoint(target), () => this.arrive(kind));
        }
    }

    /** A pickup's icon got to the HUD (or, the effects off, at once): the coins shown counted on; the nitro bar pops. */
    private arrive(kind: Item['kind']): void {
        if (this.phase !== 'racing') return;
        if (kind === 'coin') {
            this.shownRoadCoins = Math.min(this.roadCoins, this.shownRoadCoins + ITEMS.coinWorth);
            this.hud.setCoins(RaceProgress.coins + this.shownRoadCoins);
        } else if (!PICKUP_FX.on) {
            if (kind === 'fuel') this.hud.popFuel();
            else this.hud.popNitro();
        }
    }

    /**
     * Sparkles at `at` (the world): carried along with the car (in its own space: they fly out round it as it drives on),
     * or left in the world where the pickup was (PICKUP_FX.withCar off). A change of which moves them, the live ones gone.
     */
    private burstSparkles(at: THREE.Vector3, color: number): void {
        const parent = PICKUP_FX.withCar ? this.car : this.threeScene;
        if (this.sparkles.group.parent !== parent) {
            this.sparkles.clear();
            parent.add(this.sparkles.group);
        }
        if (PICKUP_FX.withCar) {
            this.car.updateMatrixWorld();
            this.car.worldToLocal(at);
        }
        this.sparkles.burst(at, color);
    }

    /** Where a point in the world is on the HUD (its space). */
    private screenPoint(world: THREE.Vector3): PIXI.Point {
        this.threeCamera.updateMatrixWorld();
        const ndc = world.clone().project(this.threeCamera);
        return this.hud.toLocal(new PIXI.Point(((ndc.x + 1) / 2) * window.innerWidth, ((1 - ndc.y) / 2) * window.innerHeight));
    }

    /** The player's place (1: ahead of them all); passing one pops it. The timeline. */
    private updatePlace(): number {
        const place = 1 + this.rivals.filter((rival) => rival.s > this.s).length;
        if (place < this.lastPlace && this.phase === 'racing') {
            this.passes += this.lastPlace - place;
            SynthAudio.play('pass');
        }
        this.lastPlace = place;
        this.hud.setPlace(place, RACE.rivals + 1);
        this.hud.setLine(this.rivals.map((rival) => rival.s / this.raceLength), this.s / this.raceLength);
        return place;
    }

    /** Past the line: the place and its coins (paid at once), and the next race on its way. */
    private finish(place: number, dry = false): void {
        this.phase = 'finished';
        const placeCoins = RACE.pay[place - 1] ?? 10;
        const passCoins = this.passes * RACE.perPass;
        const coins = placeCoins + passCoins + this.roadCoins;
        RaceProgress.finish(place, coins);
        // (Won in 1st: the next level; else this one again (its seed: the same race).)
        const won = place === 1 && !dry;
        RaceAnalytics.level(RaceProgress.level + 1, won);
        if (won) RaceProgress.levelUp();
        this.newLevel = won;
        // (Gameplay stops for the result screen; the race measured.)
        Gameplay.setBlocked('result', true);
        RaceAnalytics.raceEnd(this.raceNumber, place, dry, this.time - this.raceStartedAt);
        const cards = this.offerCards();
        this.hud.showResult({ place, of: RACE.rivals + 1, dry, placeCoins, passes: this.passes, passCoins, roadCoins: this.roadCoins, total: coins }, RaceProgress.coins, cards.offers, cards.pick, won ? 'NEXT' : 'RETRY', cards.shuffle);
        this.burning = false;
        CleanAudio.play(place === 1 && !dry ? 'win' : 'complete');
    }

    // ---------------------------------------------------------------- input

    /** The race let go (the tap to start). */
    private go(): void {
        if (!this.waiting) return;
        this.waiting = false;
        this.hud.showStart(false);
        SynthAudio.play('boost');
        Gameplay.setBlocked('waiting', false);
        this.underWay();
    }

    /** The race under way: gameplay on, its start measured, its clock started. */
    private underWay(): void {
        Gameplay.begin();
        this.raceNumber = RaceProgress.races + 1;
        this.raceStartedAt = this.time;
        RaceAnalytics.raceStart(this.raceNumber);
    }

    private onDown(event: PIXI.FederatedPointerEvent): void {
        this.go();
        if (this.drag) return;
        this.drag = { id: event.pointerId, x: event.global.x, aim: this.aim };
    }

    private onMove(event: PIXI.FederatedPointerEvent): void {
        const drag = this.drag;
        if (!drag || drag.id !== event.pointerId) return;
        const screen = Game.overlayScreenData;
        const width = screen?.width ?? window.innerWidth;
        if (RAMP.lockSteer && this.jumpFrom !== null) {
            drag.x = event.global.x;
            drag.aim = this.aim;
            return;
        }
        this.aim = drag.aim + ((event.global.x - drag.x) / width) * DRIVE.dragSpan;
        this.clampAim();
    }

    private readonly onUp = (event: PointerEvent): void => {
        if (this.drag?.id === event.pointerId) this.drag = null;
    };

    /** Paused (its menu open) or going again. */
    private setPaused(on: boolean): void {
        if (on === this.paused) return;
        if (on && (this.starting || this.phase !== 'racing')) return;
        this.paused = on;
        this.keys.left = this.keys.right = false;
        Gameplay.setBlocked('pause', on);
        if (!on) return;
        RaceAnalytics.button('pause');
        this.pauseMenu.setOpen(true, {
            resume: () => {
                this.paused = false;
                Gameplay.setBlocked('pause', false);
            },
            garage: JOURNEY.garage ? () => {
                this.paused = false;
                Gameplay.setBlocked('pause', false);
                RaceAnalytics.raceLeft(this.raceNumber);
                this.burning = false;
                this.onGarage?.();
            } : undefined,
        });
    }

    private readonly onKey = (event: KeyboardEvent): void => {
        const down = event.type === 'keydown';
        // (Escape or P: paused, or going again.)
        if (down && !event.repeat && (event.key === 'Escape' || event.key === 'p' || event.key === 'P')) {
            if (this.paused) this.pauseMenu.close();
            else this.setPaused(true);
            return;
        }
        if (this.paused) return;
        if (down && !event.repeat) this.go();
        if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') this.keys.left = down;
        if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') this.keys.right = down;
        if (down && !event.repeat && (event.key === ' ' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W' || event.key === 'Shift')) this.fireNitro();
    };

    /** The steering kept to the road, onto the grass a little on land; on a link (or one just ahead) between its walls. */
    private clampAim(): void {
        const link = this.here.kind !== 'road' || this.ahead.kind !== 'road';
        const most = link ? TRACK_MESH.width / 2 - 0.7 : TRACK_MESH.width / 2 + TRACK_MESH.kerb + DRIVE.grassReach;
        this.aim = Math.max(-most, Math.min(most, this.aim));
    }

    // ---------------------------------------------------------------- each frame

    public update(delta: number): void {
        // (Paused: nothing moves; the engine, no longer asked for, fades. Waiting for the tap to start: all held still.)
        if (this.paused) return;
        if (Gameplay.active) RaceAnalytics.racingFrame(delta);
        const dt = this.waiting ? 0 : Math.min(0.05, delta);
        this.frameDt = dt;
        this.time += dt;
        const track = this.track;
        track.at(this.s, this.here);
        track.at(this.s + TUBE.feel, this.ahead);
        const inTube = this.here.kind === 'tube';
        // Speed: up to the top (less off the road).
        const half = TRACK_MESH.width / 2;
        const onRoad = Math.abs(this.across) <= half + 0.2;
        // (The nitro burning, a boost pad's burst: a higher top, got to quicker.)
        if (this.burning) {
            this.nitro = Math.max(0, this.nitro - NITRO.burn * dt);
            if (this.nitro <= 0 || this.phase !== 'racing') this.burning = false;
        } else if (this.phase === 'racing') this.nitro = Math.min(1, this.nitro + NITRO.refill * dt);
        const padding = this.time < this.padUntil;
        const drive = (this.drive = handlingOf(this.stats));
        const boost = Math.max(this.burning ? drive.boost : 1, padding ? PAD.boost : 1) * (inTube ? TUBE.boost : 1);
        const top = drive.top * DRIVE.pace * (onRoad ? 1 : DRIVE.offRoad) * (this.phase === 'finished' ? 0.7 : 1) * boost;
        const accel = boost > 1 ? Math.max(NITRO.accel, drive.accel) : drive.accel;
        // (The tank: down as it goes, faster on nitro; never dry in a race that can't be lost.)
        if (FUEL.on && this.phase === 'racing') {
            this.fuel = Math.max(0, this.fuel - this.speed * dt * (this.burning ? FUEL.nitroBurn : 1));
            if (this.easy) this.fuel = Math.max(this.fuel, this.fuelMax * FUEL.easyReserve);
        }
        const dry = FUEL.on && this.fuel <= 0 && this.phase === 'racing';
        if (dry) {
            // (Run dry: no nitro, coasting down; stopped, the race lost.)
            this.burning = false;
            this.speed = Math.max(0, this.speed - FUEL.coast * dt);
            if (this.speed < 1.5 && !this.starting) this.finish(RACE.rivals + 1, true);
        } else this.speed += Math.sign(top - this.speed) * Math.min(Math.abs(top - this.speed), accel * dt * (this.speed > top ? 2.5 : 1));
        this.hud.setFuel(FUEL.on ? this.fuel / Math.max(1, this.fuelMax) : 1);
        // (The low-gas alarm: a quarter of the tank or less, racing, not yet dry.)
        SynthAudio.lowFuel(FUEL.on && this.phase === 'racing' && !dry && !this.easy && this.fuel / Math.max(1, this.fuelMax) < SOUND.lowFuel);
        this.hud.setSpeed(this.speed, drive.top * DRIVE.pace);
        this.fovBoost += ((this.burning ? NITRO.fov : 0) + (padding ? PAD.fov : 0) + (inTube ? TUBE.fov : 0) - this.fovBoost) * (1 - Math.exp(-4 * dt));
        this.hud.setNitro(this.nitro, this.burning);
        this.hud.tick(dt);
        this.s += this.speed * dt;
        // (Off a ramp: its height along the jump; landed, a thump.)
        let slope = 0;
        if (this.jumpFrom !== null) {
            const x = this.s - this.jumpFrom;
            if (x >= RAMP.length + RAMP.flight) {
                this.jumpFrom = null;
                SynthAudio.play('knock', 0.6, 0.8);
            } else slope = rampLift(x + 0.5) - rampLift(x - 0.5);
        }
        this.lift = this.jumpFrom === null ? 0 : rampLift(this.s - this.jumpFrom);
        const held = RAMP.lockSteer && this.jumpFrom !== null;
        // Steering: the keys move the aim; the car follows it; a bend pushes it (and the aim) to its outside. (Jumping:
        // none of it: the car flies straight.)
        const keys = held ? 0 : (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
        this.aim += keys * drive.keySpeed * dt;
        let push = held ? 0 : (-this.here.turn * this.speed * this.speed * DRIVE.push * dt * 0.05) / drive.grip;
        // (The push fades towards the road's edge: a bend leans the car out, it doesn't throw it onto the grass.)
        if (Math.sign(push) === Math.sign(this.aim)) push *= Math.max(0, 1 - Math.abs(this.aim) / half);
        this.aim += push;
        // (A knock's slide: the car and its aim carried over together, slowing.)
        if (this.slide !== 0) {
            const step = this.slide * dt;
            this.across += step;
            this.nudge(step);
            this.slide *= Math.exp(-BUMP.slide * dt);
            if (Math.abs(this.slide) < 0.02) this.slide = 0;
        }
        this.clampAim();
        const before = this.across;
        if (held) this.aim = this.across;
        else this.across += (this.aim - this.across) * (1 - Math.exp(-drive.follow * dt));
        this.steerVelocity = (this.across - before) / Math.max(1e-4, dt);
        // The car: on the road there, facing along it, leaning into its steering.
        track.at(this.s, this.here);
        const outside = Math.max(0, Math.abs(this.across) - half - TRACK_MESH.kerb);
        this.car.position.copy(this.here.pos).addScaledVector(this.here.right, this.across).addScaledVector(this.here.up, -Math.min(0.4, outside * 0.2) + this.lift);
        const basis = new THREE.Matrix4().makeBasis(this.here.right, this.here.up, this.here.ahead.clone().negate());
        this.car.quaternion.setFromRotationMatrix(basis);
        const steer = THREE.MathUtils.clamp(this.steerVelocity / 12, -1, 1);
        // (Up a ramp and over the jump: nose up, then down, with the arc.)
        this.carBody.rotation.set(Math.atan(slope) * RAMP.tilt, -steer * DRIVE.lean, -steer * DRIVE.lean * 0.3);
        // (A little shake off the road; floating, bobbing, in a wind tunnel.)
        this.fly += ((inTube ? 1 : 0) - this.fly) * (1 - Math.exp(-4 * dt));
        this.carBody.position.y = (onRoad ? 0 : Math.sin(this.time * 40) * 0.03) + this.fly * (TUBE.float + Math.sin(this.time * 3) * TUBE.bob);
        // (Its trails (the turbo, boosting); its skid marks, sliding: a bend taken hard, a quick swerve, a knock.)
        const boosting = boost > 1 && this.phase === 'racing';
        this.trails.update(track, this.s, this.across, boosting, this.fly * TUBE.float + this.lift, dt);
        const skid = this.lift > 0.05 ? 0 : this.skidAmount(Math.abs(this.here.turn) * this.speed * this.speed / drive.grip, Math.abs(this.steerVelocity), Math.abs(this.slide));
        this.skids.mark(this, track, this.s, this.across, skid);
        // (The engine: its speed against its top, the nitro; the squeal as it skids.)
        SynthAudio.engine(this.speed / Math.max(1, drive.top * DRIVE.pace), this.burning, this.phase === 'racing' ? skid : 0, inTube);
        // (Into a wind tunnel: a gust.)
        if (inTube && !this.wasInTube && SYNTH.tunnel) SynthAudio.play('tunnel');
        this.wasInTube = inTube;
        this.skids.update(dt);
        if (this.playerCar) {
            this.playerCar.setRoll(this.s);
            this.playerCar.update();
        }
        // Track made ahead, dropped behind; the rivals; the place; the finish.
        this.mesh.update(this.s, VIEW.behind, VIEW.ahead);
        this.mesh.tick(dt);
        this.sparkles.update(dt);
        // (The ground: under the car, below the lowest road in view, so the track's grass falls away onto it.)
        let low = Infinity;
        for (const sample of track.samples) low = Math.min(low, sample.pos.y);
        const under = this.track.route.islands ? ISLAND.below : TRACK_MESH.fall + GROUND.under;
        this.mountainY = (Number.isFinite(low) ? low : 0) - TRACK_MESH.fall - GROUND.under;
        this.ground.position.set(this.car.position.x, (Number.isFinite(low) ? low : 0) - under, this.car.position.z);
        // (Its grid lined up with the world: the disc moves with the car, its picture doesn't.)
        const groundMap = (this.ground.material as THREE.MeshLambertMaterial).map;
        if (groundMap) {
            const tile = this.map.road.gridTile;
            groundMap.offset.set((this.ground.position.x - GROUND.radius) / tile, (-this.ground.position.z - GROUND.radius) / tile);
        }
        // (The mountains: round the camera, standing on the ground.)
        this.mountains.visible = SKY.mountains;
        if (!this.starting) {
            this.updateRivals(dt);
            this.updateItems(dt);
            this.placeLeader();
            const place = this.updatePlace();
            if (this.phase === 'racing' && this.s >= this.raceLength) this.finish(place);
        }
        this.placeCamera(dt);
        super.update(delta);
    }

    /** The camera: behind and above the car along the road (its frame there), looking ahead along it; eased. */
    private placeCamera(dt: number): void {
        const track = this.track;
        if (!this.camPlaced) {
            this.camS = this.s;
            this.camAcross = this.across;
            this.camSpeed = this.speed;
            this.camFov = CAM.fov + (CAM.fovFast - CAM.fov) * Math.min(1, this.speed / Math.max(1, this.drive.top * DRIVE.pace)) + this.fovBoost;
            this.camPlaced = true;
        }
        // (Along: at its own speed, which follows the car's; pulled towards the car; never closer than `closest`. Across: eased.)
        this.camSpeed += (this.speed - this.camSpeed) * (1 - Math.exp(-CAM.inertia * dt));
        this.camS += this.camSpeed * dt;
        this.camS += (this.s - this.camS) * (1 - Math.exp(-CAM.along * dt));
        const nearest = this.s + CAM.behind * (1 - CAM.closest);
        if (this.camS > nearest) {
            this.camS = nearest;
            this.camSpeed = Math.min(this.camSpeed, this.speed);
        }
        this.camAcross += (this.across - this.camAcross) * (1 - Math.exp(-CAM.follow * dt));
        // (Round a loop, or one coming: its up all the road's (eased in before it), so it turns over with the car; nearer
        // it, looking at the car, not up the loop.)
        const looping = [CAM.lookAhead + 10, 0, -CAM.behind].some((d) => track.at(Math.max(0, this.camS + d), this.there).kind === 'loop');
        this.camUpShare += ((looping ? 1 : 0.5) - this.camUpShare) * (1 - Math.exp(-3 * dt));
        const loop = (this.camUpShare - 0.5) * 2;
        const mix = (a: number, b: number) => a + (b - a) * loop;
        // (A narrow screen: further back, higher, looking further on.)
        const narrow = this.narrowShare();
        track.at(Math.max(0, this.camS - mix(CAM.behind + PORTRAIT_CAM.behind * narrow, LOOP_CAM.behind)), this.there);
        this.camPos.copy(this.there.pos).addScaledVector(this.there.right, this.camAcross * CAM.side).addScaledVector(this.there.up, mix(CAM.height + PORTRAIT_CAM.height * narrow, LOOP_CAM.height));
        track.at(this.camS + mix(CAM.lookAhead + PORTRAIT_CAM.lookAhead * narrow, LOOP_CAM.lookAhead), this.there);
        this.camLook.copy(this.there.pos).addScaledVector(this.there.right, this.camAcross * CAM.lookSide).addScaledVector(this.there.up, mix(CAM.lookHeight, LOOP_CAM.lookHeight));
        track.at(this.camS, this.camFrame);
        const up = this.camFrame.up.clone().lerp(new THREE.Vector3(0, 1, 0), 1 - this.camUpShare);
        if (up.lengthSq() < 0.01) up.copy(this.camFrame.up);
        up.normalize();
        const camera = this.threeCamera;
        camera.position.copy(this.camPos);
        camera.up.copy(up);
        camera.lookAt(this.camLook);
        camera.updateMatrixWorld();
        this.speedLines.update(camera, this.phase === 'racing' && (this.burning || this.time < this.padUntil || this.here.kind === 'tube'), dt);
        this.mountains.position.set(camera.position.x, this.mountainY, camera.position.z);
        const want = CAM.fov + (CAM.fovFast - CAM.fov) * Math.min(1, this.camSpeed / Math.max(1, this.drive.top * DRIVE.pace)) + this.fovBoost;
        this.camFov += (want - this.camFov) * (1 - Math.exp(-CAM.fovEase * dt));
        // (Never narrower across than PORTRAIT_CAM.minWide: the field up and down widened for a narrow screen.)
        const wide = THREE.MathUtils.degToRad(PORTRAIT_CAM.minWide + this.camFov - CAM.fov);
        const tall = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(wide / 2) / Math.max(0.1, camera.aspect)));
        const fov = Math.min(110, Math.max(this.camFov, tall));
        if (Math.abs(camera.fov - fov) > 0.05) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
        }
    }

    public resize(): void {
        const screen = Game.overlayScreenData;
        if (screen) this.zone.clear().beginFill(0xffffff, 0.001).drawRect(screen.topLeft.x - 400, screen.topLeft.y - 400, screen.width + 800, screen.height + 800).endFill();
        this.hud.reposition();
        this.pauseMenu.reposition();
        this.threeCamera.updateProjectionMatrix();
    }

    public destroy(): void {
        window.removeEventListener('pointerup', this.onUp, true);
        window.removeEventListener('pointercancel', this.onUp, true);
        window.removeEventListener('keydown', this.onKey, true);
        window.removeEventListener('keyup', this.onKey, true);
        this.zone.destroy();
        this.hud.destroy();
        this.pauseMenu.destroy({ children: true });
        this.mesh.destroy();
        this.ground.geometry.dispose();
        this.shapes.dispose();
        this.sparkles.dispose();
        this.trails.dispose();
        this.skids.dispose();
        this.speedLines.dispose();
        this.mountains.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            const material = mesh.material as THREE.MeshBasicMaterial;
            material.map?.dispose();
            material.dispose();
        });
        this.playerCar?.dispose();
        for (const kept of this.rivalCars.values()) for (const car of kept) car.dispose();
        for (const look of this.bubbleLooks.values()) look.dispose();
        for (const bubble of this.bubbles) bubble.material.dispose();
        (this.ground.material as THREE.Material).dispose();
        super.destroy();
    }
}

/**
 * The road's things, their shapes and looks made once: a nitro can (blue, a white cap, standing over the road), a coin
 * (gold, on its edge), a boost pad (green chevrons flat on the road, pointing on).
 */
function makeItemShapes() {
    const pad = new THREE.PlaneGeometry(ITEMS.padWidth, ITEMS.padLength).rotateX(-Math.PI / 2);
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const g = canvas.getContext('2d')!;
    g.fillStyle = PAD.back;
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = PAD.chevron;
    for (let k = 0; k < 3; k++) {
        const y = 14 + k * 38;
        g.beginPath();
        g.moveTo(32, y);
        g.lineTo(60, y + 26);
        g.lineTo(48, y + 34);
        g.lineTo(32, y + 18);
        g.lineTo(16, y + 34);
        g.lineTo(4, y + 26);
        g.closePath();
        g.fill();
    }
    const chevrons = new THREE.CanvasTexture(canvas);
    chevrons.colorSpace = THREE.SRGBColorSpace;
    const padLook = new THREE.MeshBasicMaterial({ map: chevrons, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // A ramp: a wedge a lane wide, rising along the road (its foot at +z, its lip at -z: the road's way), its top magenta
    // with cyan chevrons pointing up it, its sides dark; lit of its own.
    const ramp = rampGeometry(RAMP.width, RAMP.length, RAMP.height);
    const rampCanvas = document.createElement('canvas');
    rampCanvas.width = 64;
    rampCanvas.height = 128;
    const rg = rampCanvas.getContext('2d')!;
    rg.fillStyle = RAMP.top;
    rg.fillRect(0, 0, 64, 128);
    rg.fillStyle = RAMP.chevron;
    for (let k = 0; k < 3; k++) {
        const y = 14 + k * 38;
        rg.beginPath();
        rg.moveTo(32, y);
        rg.lineTo(60, y + 26);
        rg.lineTo(48, y + 26);
        rg.lineTo(32, y + 12);
        rg.lineTo(16, y + 26);
        rg.lineTo(4, y + 26);
        rg.closePath();
        rg.fill();
    }
    rg.fillStyle = '#ffffff';
    rg.fillRect(0, 0, 4, 128);
    rg.fillRect(60, 0, 4, 128);
    const rampChevrons = new THREE.CanvasTexture(rampCanvas);
    rampChevrons.colorSpace = THREE.SRGBColorSpace;
    const rampTop = new THREE.MeshBasicMaterial({ map: rampChevrons });
    const rampSide = new THREE.MeshBasicMaterial({ color: RAMP.side });
    // The magnet: a horseshoe (red, standing up, its arc on top), white tips; lit of its own (seen at night). Shared parts.
    const magnetRed = new THREE.MeshBasicMaterial({ color: 0xff3a5a });
    const magnetTip = new THREE.MeshBasicMaterial({ color: 0xf2f4f8 });
    const arc = new THREE.TorusGeometry(0.42, 0.15, 10, 24, Math.PI);
    const leg = new THREE.CylinderGeometry(0.15, 0.15, 0.34, 12);
    const tip = new THREE.CylinderGeometry(0.155, 0.155, 0.22, 12);
    const magnet = new THREE.Group();
    magnet.add(new THREE.Mesh(arc, magnetRed));
    for (const x of [-0.42, 0.42]) {
        const body = new THREE.Mesh(leg, magnetRed);
        body.position.set(x, -0.17, 0);
        const end = new THREE.Mesh(tip, magnetTip);
        end.position.set(x, -0.45, 0);
        magnet.add(body, end);
    }
    magnet.position.y = 0.25;
    magnet.traverse((child) => (child.userData.ownGeometry = false));
    // A fuel can: a red jerry can (lit of its own), its handle, a yellow spout.
    const jerryRed = new THREE.MeshBasicMaterial({ color: 0xff3a3a });
    const jerryDark = new THREE.MeshBasicMaterial({ color: 0x9c1c26 });
    const jerryCap = new THREE.MeshBasicMaterial({ color: 0xffd23c });
    const jerryBody = new THREE.BoxGeometry(0.8, 1, 0.36);
    const jerryHandle = new THREE.BoxGeometry(0.38, 0.12, 0.2);
    const jerrySpout = new THREE.CylinderGeometry(0.08, 0.1, 0.26, 10);
    const jerry = new THREE.Group();
    jerry.add(new THREE.Mesh(jerryBody, jerryRed));
    const handle = new THREE.Mesh(jerryHandle, jerryDark);
    handle.position.set(-0.14, 0.56, 0);
    const spout = new THREE.Mesh(jerrySpout, jerryCap);
    spout.position.set(0.26, 0.6, 0);
    spout.rotation.z = -0.5;
    jerry.add(handle, spout);
    jerry.scale.setScalar(1.25);
    jerry.traverse((child) => (child.userData.ownGeometry = false));
    // (The nitro, coin and magnet icons made thick (tools/bake-icons-race.mjs, icon-to-mesh): loaded with the race, shared
    // by every copy, the loader's to keep. The magnet drawn above till its model's there.)
    const models: { can: THREE.Object3D | null; coin: THREE.Object3D | null; magnet: THREE.Object3D | null; fuel: THREE.Object3D | null } = { can: null, coin: null, magnet: null, fuel: null };
    return {
        setModels(nitro: THREE.Object3D, coin: THREE.Object3D, magnetModel: THREE.Object3D, gascan: THREE.Object3D): void {
            models.can = nitro;
            models.coin = coin;
            models.magnet = magnetModel;
            models.fuel = gascan;
        },
        make(kind: 'can' | 'coin' | 'pad' | 'magnet' | 'fuel' | 'ramp'): { group: THREE.Group; spin: THREE.Object3D | null } {
            const group = new THREE.Group();
            if (kind === 'ramp') {
                group.add(new THREE.Mesh(ramp, [rampTop, rampSide]));
                return { group, spin: null };
            }
            if (kind === 'pad') {
                const mesh = new THREE.Mesh(pad, padLook);
                mesh.position.y = 0.04;
                group.add(mesh);
                return { group, spin: null };
            }
            const spin = new THREE.Group();
            spin.position.y = ITEMS.float;
            if (kind === 'fuel') {
                // (The gas can icon made thick; the drawn one till it's loaded.)
                const made = models.fuel ? models.fuel.clone(true) : jerry.clone(true);
                if (models.fuel) made.scale.setScalar(FUEL.size);
                spin.add(made);
                group.add(spin);
                return { group, spin };
            }
            if (kind === 'magnet') {
                const made = (models.magnet ?? magnet).clone(true);
                made.scale.setScalar(MAGNET.size);
                spin.add(made);
                group.add(spin);
                return { group, spin };
            }
            const model = models[kind];
            if (model) {
                const copy = model.clone(true);
                copy.scale.setScalar(kind === 'can' ? ITEMS.canSize : ITEMS.coinSize);
                spin.add(copy);
            }
            group.add(spin);
            return { group, spin };
        },
        dispose(): void {
            for (const made of [arc, leg, tip, magnetRed, magnetTip, jerryRed, jerryDark, jerryCap, jerryBody, jerryHandle, jerrySpout]) made.dispose();
            pad.dispose();
            padLook.dispose();
            chevrons.dispose();
            ramp.dispose();
            rampTop.dispose();
            rampSide.dispose();
            rampChevrons.dispose();
        },
    };
}

/**
 * A drawn sky, as an equirectangular picture: its colours from the top down to the horizon (its middle), stars in its
 * dark top, the sun sitting on the horizon (towards -z, ahead at the start), striped in its lower half, a glow round it;
 * below the horizon the fog's colour.
 */
function drawSky(sky: DrawnSky, fog: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    const g = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;
    const horizon = h / 2;
    const gradient = g.createLinearGradient(0, 0, 0, horizon);
    for (const [at, color] of sky.stops) gradient.addColorStop(Math.min(1, at * 2), color);
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, horizon);
    g.fillStyle = `#${new THREE.Color(fog).getHexString()}`;
    g.fillRect(0, horizon, w, h - horizon);
    // (The stars: the higher, the more and the brighter.)
    let seed = 12345;
    const random = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    for (let k = 0; k < sky.stars; k++) {
        const y = horizon * 0.7 * random() ** 1.6;
        g.globalAlpha = 0.35 + 0.65 * (1 - y / (horizon * 0.7)) * random();
        g.fillStyle = '#ffffff';
        const size = random() < 0.08 ? 2.5 : 1.4;
        g.fillRect(random() * w, y, size, size);
    }
    g.globalAlpha = 1;
    // (Where -z is in an equirectangular picture as three.js reads it: a quarter across.)
    const sun = sky.sun;
    if (sun) {
        const x = w * 0.25;
        const perDegree = h / 180;
        const r = sun.radius * perDegree;
        const y = horizon - sun.up * perDegree;
        const glow = g.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6);
        glow.addColorStop(0, sun.glow);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = glow;
        g.fillRect(x - r * 3, y - r * 3, r * 6, Math.min(r * 6, horizon - (y - r * 3)));
        g.save();
        g.beginPath();
        g.rect(0, 0, w, horizon);
        g.clip();
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        const fill = g.createLinearGradient(0, y - r, 0, y + r);
        fill.addColorStop(0, sun.top);
        fill.addColorStop(1, sun.bottom);
        g.fillStyle = fill;
        g.fill();
        // (The stripes cut out of its lower half: thicker lower down.)
        g.globalCompositeOperation = 'destination-out';
        for (let k = 0; k < sun.stripes; k++) {
            const t = (k + 0.5) / sun.stripes;
            const stripeY = y + r * 0.05 + t * r;
            g.fillRect(x - r - 2, stripeY, r * 2 + 4, 1 + t * r * 0.12);
        }
        g.restore();
        // (The haze back under the cut stripes: the sky's colour there.)
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = gradient;
        g.fillRect(0, 0, w, horizon);
        g.globalCompositeOperation = 'source-over';
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** The leader's badge: a white speech bubble, a black stroke, its point down (towards the car); 1st in it, black, leaning. */
/**
 * A ramp's wedge: `width` across, `length` along (its foot at +z on the road, its lip at -z, `height` up), its top (group
 * 0: uv 0 at the foot, 1 at the lip) and its sides and back (group 1).
 */
function rampGeometry(width: number, length: number, height: number): THREE.BufferGeometry {
    const w = width / 2;
    const l = length / 2;
    // (Corners: foot left, foot right, lip left, lip right (top), lip left, lip right (on the road).)
    const fl = [-w, 0, l], fr = [w, 0, l], tl = [-w, height, -l], tr = [w, height, -l], bl = [-w, 0, -l], br = [w, 0, -l];
    const top = [fl, fr, tr, fl, tr, tl];
    const topUv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    const sides = [fl, tl, bl, fr, br, tr, bl, tl, tr, bl, tr, br];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...top, ...sides].flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([...topUv, ...new Array(sides.length * 2).fill(0)], 2));
    geometry.addGroup(0, top.length, 0);
    geometry.addGroup(top.length, sides.length, 1);
    geometry.computeVertexNormals();
    return geometry;
}

/** A sprite frame of the UI's atlas (a medal) drawn onto a canvas at (x, y), `size` across. */
function drawAtlasFrame(g: CanvasRenderingContext2D, name: string, x: number, y: number, size: number): void {
    const texture = PIXI.Texture.from(name);
    const source = (texture.baseTexture.resource as { source?: CanvasImageSource } | null)?.source;
    if (!source) return;
    const k = texture.baseTexture.resolution;
    const f = texture.frame;
    g.drawImage(source, f.x * k, f.y * k, f.width * k, f.height * k, x, y, size, (size * f.height) / Math.max(1, f.width));
}

const PLACE_SUFFIX = (n: number) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
/** The first three places' medals (the 2D library's). */
const MEDALS = ['ItemIcon_Medal_Gold_1', 'ItemIcon_Medal_Silver_1', 'ItemIcon_Medal_Bronze_1'];

/**
 * A place's bubble: a dark rounded bubble with its point down (outlined white; the player's: green), the place in bold
 * white with a black stroke; the first three with their medal on the left.
 */
function placeBubble(place: number, you: boolean): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = PLACE_BUBBLE.width;
    canvas.height = PLACE_BUBBLE.height;
    const g = canvas.getContext('2d')!;
    const x = 22;
    const y = 30;
    const w = PLACE_BUBBLE.width - 44;
    const h = 140;
    const r = 46;
    const mid = PLACE_BUBBLE.width / 2;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.lineTo(mid + 24, y + h);
    g.lineTo(mid, y + h + 52);
    g.lineTo(mid - 24, y + h);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    g.fillStyle = 'rgba(20, 10, 48, 0.9)';
    g.fill();
    g.lineWidth = 10;
    g.lineJoin = 'round';
    g.strokeStyle = you ? '#39ff6a' : '#ffffff';
    g.stroke();
    // (The first three: the medal on the left, the place to its right.)
    const medal = place <= 3;
    if (medal) drawAtlasFrame(g, MEDALS[place - 1], x + 10, y + 14, 108);
    g.save();
    g.translate(medal ? x + 10 + 108 + (w - 118) / 2 - 4 : mid, y + h / 2 + 4);
    g.transform(1, 0, -0.2, 1, 0, 0);
    g.font = `italic 900 ${medal ? 70 : 82}px Arial Black, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const words = `${place}${PLACE_SUFFIX(place)}`;
    g.lineWidth = 16;
    g.strokeStyle = '#000000';
    g.strokeText(words, 0, 0);
    g.fillStyle = '#ffffff';
    g.fillText(words, 0, 0);
    g.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
