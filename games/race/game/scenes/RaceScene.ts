// RaceScene.ts
//
// Races, one after another: each a stretch of the endless track (RACE: short, longer as they go), the player rolling off
// at the back of five rivals; past them to the chequered arch; the end screen (the place and the coins it paid, at once):
// the garage (the car wash's scene, no dirt: paint the car, give it details) or the next race (a white flash).
// On the road: nitro cans (they fill the nitro bar; the button, or space / up / W, burns it: faster, the view wider),
// coins (paid with the race), and boost pads (a burst of speed). The player's car is theirs: its look from the garage. The first races can't be lost (RACE.unlosable: the rivals slower, easing off near
// the finish while they're ahead). Rivals keep to lanes, slow a little in bends; driving into one slows the player.
//
// The track: An endless road made as it's driven (TrackGenerator: straights, sweeps, tight
// bends, S's, hairpins, hills, rollers, bends over crests; wilder the further it goes), drawn a chunk at a time (TrackMesh)
// with trees and lamps beside it. The car drives itself forward, faster and faster to its top speed; the player steers it
// across the road (no fixed lanes: anywhere between the kerbs), dragging left and right or with the arrow keys / A D. A
// bend pushes it to its outside (the faster, the more); the kerbs and grass slow it. The camera chases it low behind, along
// the road, leaning with its banks, its field widening with the speed.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { ThreeScene } from 'core/scene/ThreeScene';
import ModelLoaderManager from 'core/three/ModelLoaderManager';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { TRACK, TrackGenerator, type Sample } from '../track/TrackGenerator';
import { insideLimit, TRACK_MESH, TrackMesh, type Chunk } from '../track/TrackMesh';
import { RaceHud } from '../ui/RaceHud';
import { RaceProgress } from '../data/RaceProgress';
import { CleanAudio } from '../audio/CleanAudio';
import SetupThree from 'core/scene/SetupThree';
import { CAR, DirtyCar, type CarStyle } from '../car/DirtyCar';

const MODELS = './race/models/';
/** The kit's car is 5.91 long: the cars and the scenery at this scale (a car 3.4 long). */
const KIT_SCALE = 3.4 / 5.91;

/**
 * The car: its top speed and how quick it gets there (units a second); off the road, its top speed's share; how far a
 * drag across the whole screen moves it (units), how fast the keys steer (units a second) and how quickly it follows
 * (higher: snappier); how hard a bend pushes it out (times its turn and speed squared); how far it may go past the kerbs
 * (units, onto the grass); its lean into its steering (radians).
 */
export const DRIVE = { top: 46, accel: 9, offRoad: 0.55, dragSpan: 16, keySpeed: 13, follow: 10, push: 0.3, grassReach: 2.2, lean: 0.25 };
/**
 * The camera: how far behind, how high, how far ahead it looks and at what height; how quickly it catches up along the
 * road after a hit (higher: tighter; it moves with the car's speed, so a hit never lurches it) and across; how much of the
 * car's steering it follows across, and its look; its field (degrees) standing and at top speed.
 */
export const CAM = {
    behind: 6.8, height: 2.7, lookAhead: 12, lookHeight: 1.1, along: 2.5, follow: 5, side: 0.6, lookSide: 0.4, fov: 58, fovFast: 74,
};
/** The player's car: its size (times a car's in the car wash: 3.4 long). */
export const PLAYER = { size: 1 };
/** How the player's car is seen to work out its paint (the car wash's camera on it). */
const PAINT_VIEW = { fov: 40, distance: 9, tilt: 20, targetY: 0.6 };
/**
 * The nitro: how full a race starts, a can's worth, how fast it burns and fills by itself (a second); the top speed while
 * it burns (times), how quick it gets there, the view's widening (degrees).
 */
export const NITRO = { start: 0.34, perCan: 0.34, burn: 0.4, refill: 0.015, boost: 1.4, accel: 30, fov: 12 };
/** A boost pad: the top speed over it (times), for how long (s), the view's widening (degrees). */
export const PAD = { boost: 1.45, seconds: 1.1, fov: 8 };
/**
 * What's on the road: on, from how far into a race, a nitro can every so far, a row of coins every so far (how many, how
 * far apart, each worth), a boost pad every so far; how near counts as picked up (along, across). The can and the coin are
 * the energy and coin icons made thick (tools/models/icon-to-mesh.mjs): their size, how high they float, how fast they spin.
 */
export const ITEMS = {
    on: true, firstAt: 70, canEvery: 120, coinEvery: 150, coinRow: 5, coinGap: 3.2, coinWorth: 2, padEvery: 200,
    reach: 1.7, side: 1.3, padLength: 5, padWidth: 3.2,
    canSize: 1.5, coinSize: 1.2, float: 1.1, spin: 2.5,
};
/** The marker over the car in first place (while it's ahead of the player): on, how high over it, its size. */
export const LEADER = { on: true, height: 3.4, size: 0.7 };
/** How much track is kept made: ahead of the car (units: the fog hides where it ends) and behind. */
const VIEW = { ahead: 360, behind: 40 };
/** The scenery: trees and lamps each chunk, how far out they stand from the road's edge (units). */
const SCENERY = { trees: 7, lamps: 1, near: 3, far: 26 };
/**
 * A race: its length (units) at first, longer each race, at most; where the player starts; the rivals (how many, how far
 * ahead the first, the gap between them); the player's start speed (a share of the top: a rolling start); the first races
 * that can't be lost, and from how far through them (a share) the rivals ahead ease off; the rivals' speed (a share of the
 * player's top) while it can't be lost and after, and how much faster they get each race; the coins by place, and for
 * each car passed; how long after the finish the next race starts (s).
 */
export const RACE = {
    length: 900, longer: 40, longest: 1800, startAt: 20, rivals: 5, firstAhead: 18, gap: 16, rolling: 0.6,
    unlosable: 5, easeFrom: 0.55, easy: [0.66, 0.8], hard: [0.78, 0.93], faster: 0.004, pay: [100, 70, 50, 35, 25, 15],
    perPass: 5,
};
/** A car's size on the road (for bumping): its length and width (units). */
const BODY = { length: 3.6, width: 1.7 };
/**
 * Bumps. From the side: both cars pushed apart (the player's share of it), then the player bounced out a little more and
 * the rival shoved over; each keeps most of its speed. From behind: the one behind gives the one ahead a push (a share of
 * its speed) and drops to a share of the one ahead's.
 */
export const BUMP = { playerShare: 0.5, bounce: 0.9, shove: 1.6, sideKeep: 0.97, rearPush: 0.25, rearKeep: 0.9 };

interface Item {
    kind: 'can' | 'coin' | 'pad';
    s: number;
    across: number;
    group: THREE.Group;
    /** What spins (a can, a coin). */
    spin: THREE.Object3D | null;
    taken: boolean;
}

interface Rival {
    s: number;
    across: number;
    aim: number;
    speed: number;
    base: number;
    laneAt: number;
    group: THREE.Group;
}

/** The sky and its fog. */
/** The ground under it all: its size, how far under the lowest road in view, its colour. */
const GROUND = { radius: 700, under: 6, color: 0x4fa83e };
const SKY = { color: 0x9ed8ff, fogNear: 90, fogFar: 330 };

export default class RaceScene extends ThreeScene {
    private track = new TrackGenerator(Math.floor(Math.random() * 1e6) + 1);
    private readonly mesh: TrackMesh;
    private readonly here: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0 };
    private readonly there: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0 };
    private readonly car = new THREE.Group();
    private readonly carBody = new THREE.Group();
    /** Along the track (units), across it (units right of the middle), its speed, where steering wants it. */
    private s = 0;
    private across = 0;
    private speed = 0;
    private aim = 0;
    private steerVelocity = 0;
    private readonly keys = { left: false, right: false };
    private drag: { id: number; x: number; aim: number } | null = null;
    private readonly zone = new PIXI.Graphics();
    private readonly camPos = new THREE.Vector3();
    private readonly camLook = new THREE.Vector3();
    private camPlaced = false;
    /** The camera's own place along the road and across it (eased: hits don't jolt it). */
    private camS = 0;
    private camAcross = 0;
    private readonly camFrame: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0 };
    private readonly leader = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 20).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffc93a, fog: false }));
    /** The player's car: its vehicle (car-17) and the car wash's car, its look on it. */
    private playerVehicle = '';
    private playerCar: DirtyCar | null = null;
    private carLoad = 0;
    /** The garage's button on the end screen (the game opens the garage scene). */
    public onGarage: (() => void) | null = null;
    /** What's on the road this race; the nitro (0 to 1), burning or not; a boost pad's burst till then; coins picked up. */
    private readonly items: Item[] = [];
    private nitro = 0;
    private burning = false;
    private padUntil = -1;
    private roadCoins = 0;
    private fovBoost = 0;
    private readonly shapes = makeItemShapes();
    private bumpAt = -10;
    private tree: THREE.Object3D | null = null;
    private lamp: THREE.Object3D | null = null;
    private time = 0;
    private readonly hud = new RaceHud();
    private readonly rivals: Rival[] = [];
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
        this.threeScene.background = new THREE.Color(SKY.color);
        this.threeScene.fog = new THREE.Fog(SKY.color, SKY.fogNear, SKY.fogFar);
        this.threeCamera.near = 0.3;
        this.threeCamera.far = SKY.fogFar + 20;
        const sky = new THREE.HemisphereLight(0xdff1ff, 0x4a6a3a, 1.5);
        const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
        sun.position.set(0.4, 1, 0.3);
        this.threeScene.add(sky, sun, this.mesh.group, this.car, this.ground, this.leader);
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
            this.hud.flashOver(() => void this.startRace());
        };
        this.hud.onNitro = () => this.fireNitro();
        this.buildDebug();
        void this.load();
        this.resize();
    }

    private async load(): Promise<void> {
        const load = (path: string) => ModelLoaderManager.instance.loadModel(`${MODELS}${path}.glb`);
        const [tree, lamp, energy, coin] = await Promise.all([load('world/tree'), load('world/lamp'), load('items/energy'), load('items/coin'), this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style)]);
        this.shapes.setModels(energy, coin);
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
        this.carBody.add(car.group);
    }

    /** Back from the garage: the car with its new look, and the next race. */
    public fromGarage(): void {
        this.keys.left = this.keys.right = false;
        this.drag = null;
        void this.setPlayerCar(RaceProgress.vehicle, RaceProgress.style);
        this.hud.flashOver(() => void this.startRace());
    }

    /** A chunk's scenery: trees and a lamp beside the road, either side, on the grass (falling with it). */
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
                if (insideLimit(sample, across) !== across) continue;
                // (The grass falls away from the road: on it, as far down as it is there.)
                const drop = Math.min(1, out / (TRACK_MESH.grass * 0.3)) * 0.4 + Math.max(0, (out - TRACK_MESH.grass * 0.3) / (TRACK_MESH.grass * 0.7)) * (TRACK_MESH.fall - 0.4);
                const made = model.clone(true);
                made.scale.setScalar(scale * (0.85 + random() * 0.35));
                made.position.copy(sample.pos).addScaledVector(sample.right, across).addScaledVector(sample.up, -drop);
                made.rotation.y = random() * Math.PI * 2;
                made.traverse((child) => (child.userData.ownGeometry = false));
                chunk.group.add(made);
            }
        };
        place(this.tree, SCENERY.trees, SCENERY.near, SCENERY.far, KIT_SCALE * 1.4);
        // (A lamp at the road's edge, facing it.)
        for (let k = 0; k < SCENERY.lamps; k++) {
            const i = Math.floor(random() * (samples.length - 1));
            const sample = samples[i];
            const side = (chunk.index + k) % 2 ? 1 : -1;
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
        race.buttons([1, 3, 6, 10, 20].map((n) => ({ label: `Race ${n}`, action: () => {
            RaceProgress.setRaces(n - 1);
            void this.startRace();
        } })));
        race.button('START OVER', () => {
            RaceProgress.reset();
            this.hud.setCoins(0);
            void this.startRace();
        });
        const drive = panel.folder('Driving');
        drive.number(DRIVE, 'top', { id: 'drive-top', label: 'Top speed', min: 10, max: 120, step: 1 });
        drive.number(DRIVE, 'accel', { id: 'drive-accel', label: 'Acceleration', min: 1, max: 40, step: 0.5 });
        drive.number(DRIVE, 'push', { id: 'drive-push', label: 'Bends push out', min: 0, max: 2, step: 0.05 });
        drive.number(DRIVE, 'dragSpan', { id: 'drive-drag', label: 'Drag across the screen (units)', min: 4, max: 40, step: 0.5 });
        drive.number(DRIVE, 'follow', { id: 'drive-follow', label: 'Steering follow', min: 1, max: 30, step: 0.5 });
        const cam = panel.folder('Camera');
        cam.number(CAM, 'behind', { id: 'cam-behind', label: 'Behind', min: 3, max: 25, step: 0.1 });
        cam.number(CAM, 'height', { id: 'cam-height', label: 'Height', min: 0.5, max: 12, step: 0.1 });
        cam.number(CAM, 'lookAhead', { id: 'cam-ahead', label: 'Looks ahead', min: 2, max: 40, step: 0.5 });
        cam.number(CAM, 'lookHeight', { id: 'cam-look-height', label: 'Looks at height', min: 0, max: 6, step: 0.1 });
        cam.number(CAM, 'along', { id: 'cam-along', label: 'Catch up after hits (higher: tighter)', min: 0.2, max: 20, step: 0.1 });
        cam.number(CAM, 'follow', { id: 'cam-follow', label: 'Follow across', min: 1, max: 20, step: 0.5 });
        cam.number(CAM, 'side', { id: 'cam-side', label: 'Moves across with the car (share)', min: 0, max: 1, step: 0.05 });
        cam.number(CAM, 'lookSide', { id: 'cam-look-side', label: 'Looks across with the car (share)', min: 0, max: 1, step: 0.05 });
        const bump = panel.folder('Bumps');
        bump.number(BUMP, 'playerShare', { id: 'bump-share', label: 'Side: player takes (share)', min: 0, max: 1, step: 0.05 });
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
        const items = panel.folder('Nitro and the road');
        items.toggle(ITEMS, 'on', { id: 'items-on', label: 'Cans, coins and pads (next race)' });
        items.number(ITEMS, 'canEvery', { id: 'items-can', label: 'Nitro can every', min: 30, max: 400, step: 5 });
        items.number(ITEMS, 'coinEvery', { id: 'items-coin', label: 'Coin row every', min: 30, max: 400, step: 5 });
        items.number(ITEMS, 'padEvery', { id: 'items-pad', label: 'Boost pad every', min: 40, max: 600, step: 5 });
        items.number(NITRO, 'start', { id: 'nitro-start', label: 'Nitro at the start', min: 0, max: 1, step: 0.01 });
        items.number(NITRO, 'perCan', { id: 'nitro-can', label: 'Nitro a can', min: 0.05, max: 1, step: 0.01 });
        items.number(NITRO, 'burn', { id: 'nitro-burn', label: 'Burns a second', min: 0.05, max: 2, step: 0.01 });
        items.number(NITRO, 'refill', { id: 'nitro-refill', label: 'Fills by itself a second', min: 0, max: 0.2, step: 0.005 });
        items.number(NITRO, 'boost', { id: 'nitro-boost', label: 'Nitro top speed (times)', min: 1, max: 2.5, step: 0.05 });
        items.number(NITRO, 'fov', { id: 'nitro-fov', label: 'Nitro widens the view (deg)', min: 0, max: 30, step: 0.5 });
        items.number(PAD, 'boost', { id: 'pad-boost', label: 'Pad top speed (times)', min: 1, max: 2.5, step: 0.05 });
        items.number(PAD, 'seconds', { id: 'pad-seconds', label: 'Pad lasts (s)', min: 0.2, max: 4, step: 0.1 });
        items.number(PAD, 'fov', { id: 'pad-fov', label: 'Pad widens the view (deg)', min: 0, max: 30, step: 0.5 });
        items.number(ITEMS, 'canSize', { id: 'items-can-size', label: 'Bolt size (next race)', min: 0.4, max: 4, step: 0.05 });
        items.number(ITEMS, 'coinSize', { id: 'items-coin-size', label: 'Coin size (next race)', min: 0.4, max: 4, step: 0.05 });
        items.number(ITEMS, 'float', { id: 'items-float', label: 'Float height', min: 0.3, max: 4, step: 0.05 });
        items.number(ITEMS, 'spin', { id: 'items-spin', label: 'Spin speed', min: 0, max: 10, step: 0.1 });
        items.button('FILL NITRO', () => (this.nitro = 1));
        player.toggle(LEADER, 'on', { id: 'leader-on', label: 'Marker over the leader' });
        player.number(LEADER, 'height', { id: 'leader-height', label: 'Marker height', min: 1, max: 8, step: 0.1 });
        player.number(LEADER, 'size', { id: 'leader-size', label: 'Marker size', min: 0.2, max: 2, step: 0.05 });
        cam.number(CAM, 'fov', { id: 'cam-fov', label: 'Field standing', min: 30, max: 90, step: 1 });
        cam.number(CAM, 'fovFast', { id: 'cam-fov-fast', label: 'Field at top speed', min: 30, max: 110, step: 1 });
        panel.monitor('Speed / along / across', () => `${this.speed.toFixed(1)} · ${this.s.toFixed(0)} · ${this.across.toFixed(2)}`);
    }

    /**
     * The next race: its own track (seeded by its number: the same race, the same track), its length, the player rolling
     * off at the back, five rivals ahead (new cars each race), the chequered arch at its end.
     */
    private async startRace(): Promise<void> {
        if (this.starting) return;
        this.starting = true;
        const n = RaceProgress.races;
        this.track = new TrackGenerator(n * 7919 + 13);
        this.mesh.setTrack(this.track);
        this.raceLength = Math.min(RACE.longest, RACE.length + n * RACE.longer);
        this.easy = n < RACE.unlosable;
        this.s = RACE.startAt;
        this.across = this.aim = 0;
        this.speed = DRIVE.top * RACE.rolling;
        this.camPlaced = false;
        this.nitro = NITRO.start;
        this.burning = false;
        this.padUntil = -1;
        this.roadCoins = 0;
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
        const names = new Set<string>();
        while (names.size < RACE.rivals) {
            const pick = 1 + Math.floor(random() * 45);
            const name = `car-${String(pick).padStart(2, '0')}`;
            if (name !== this.playerVehicle) names.add(name);
        }
        const models = await Promise.all([...names].map((name) => ModelLoaderManager.instance.loadModel(`${MODELS}cars/${name}.glb`)));
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        const [low, high] = this.easy ? RACE.easy : RACE.hard;
        const faster = this.easy ? 0 : Math.min(0.06, n * RACE.faster);
        models.forEach((model, k) => {
            const group = new THREE.Group();
            group.add(this.carModel(model));
            const lane = lanes[(k + 1) % 3];
            this.rivals.push({
                s: RACE.startAt + RACE.firstAhead + k * RACE.gap, across: lane, aim: lane,
                speed: 0, base: DRIVE.top * (low + random() * (high - low) + faster), laneAt: this.time + 2 + random() * 3, group,
            });
            this.threeScene.add(group);
        });
        for (const rival of this.rivals) rival.speed = rival.base;
        this.placeFinish();
        this.hud.setPlace(RACE.rivals + 1, RACE.rivals + 1);
        this.starting = false;
    }

    /** A car's model at the race's scale, facing along the road (-z in its own space). */
    private carModel(source: THREE.Object3D): THREE.Object3D {
        const body = source.clone(true);
        body.scale.setScalar(KIT_SCALE);
        const box = new THREE.Box3().setFromObject(body);
        // (The kit's cars face +z (as made; +x once turned, as the car wash does): turned to face -z.)
        body.rotation.y = box.max.x - box.min.x > box.max.z - box.min.z ? Math.PI / 2 : Math.PI;
        return body;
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
    private placeOn(group: THREE.Object3D, s: number, across: number): void {
        const at = this.track.at(s, this.there);
        group.position.copy(at.pos).addScaledVector(at.right, across);
        group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(at.right, at.up, at.ahead.clone().negate()));
    }

    /**
     * The rivals, each frame: their speed (slower in bends; easing off near the end while the race can't be lost and
     * they're ahead), a lane now and then, bumping with the player (the one behind held back).
     */
    private updateRivals(dt: number): void {
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        for (const rival of this.rivals) {
            const at = this.track.at(rival.s, this.there);
            let want = rival.base * (1 - Math.min(0.25, Math.abs(at.turn) * 3));
            if (this.easy && this.phase === 'racing' && rival.s > this.s && this.s > this.raceLength * RACE.easeFrom) want = Math.min(want, this.speed * 0.8);
            rival.speed += (want - rival.speed) * Math.min(1, dt * 2);
            rival.s += rival.speed * dt;
            if (this.time > rival.laneAt) {
                rival.aim = lanes[Math.floor(Math.random() * lanes.length)];
                rival.laneAt = this.time + 2.5 + Math.random() * 3;
            }
            rival.across += (rival.aim - rival.across) * (1 - Math.exp(-1.8 * dt));
            this.bump(rival);
            rival.group.visible = rival.s > this.s - VIEW.behind + 6;
            if (rival.group.visible) this.placeOn(rival.group, rival.s, rival.across);
        }
    }

    /** The marker over the car in first place: only while it's ahead of the player and in view; bigger far off. */
    private placeLeader(): void {
        let first: Rival | null = null;
        for (const rival of this.rivals) if (!first || rival.s > first.s) first = rival;
        const gap = first ? first.s - this.s : 0;
        this.leader.visible = LEADER.on && !!first && gap > 0 && gap < VIEW.ahead * 0.8 && first.group.visible && this.phase === 'racing';
        if (!this.leader.visible || !first) return;
        const at = this.track.at(first.s, this.there);
        const bob = Math.sin(this.time * 4) * 0.25;
        this.leader.position.copy(at.pos).addScaledVector(at.right, first.across).addScaledVector(at.up, LEADER.height + bob);
        this.leader.scale.setScalar(LEADER.size * Math.max(1, gap / 50));
        this.leader.rotation.y = this.time * 2;
    }

    /**
     * The player and a rival touching: from the side (the sideways overlap is the smaller share), pushed apart sideways,
     * the player bouncing off and the rival shoved over, little speed lost; from behind, the one behind pushes the one
     * ahead on and slows to it, held to its tail.
     */
    private bump(rival: Rival): void {
        const gap = rival.s - this.s;
        const side = rival.across - this.across;
        const along = BODY.length - Math.abs(gap);
        const across = BODY.width - Math.abs(side);
        if (along <= 0 || across <= 0) return;
        const loud = this.time - this.bumpAt > 0.4;
        if (loud) this.bumpAt = this.time;
        if (across / BODY.width < along / BODY.length) {
            // From the side.
            const away = Math.sign(side) || 1;
            this.across -= away * across * BUMP.playerShare;
            this.nudge(-away * (across * BUMP.playerShare + BUMP.bounce));
            const most = TRACK_MESH.width / 2;
            rival.across = Math.max(-most, Math.min(most, rival.across + away * across * (1 - BUMP.playerShare)));
            rival.aim = Math.max(-most, Math.min(most, rival.across + away * BUMP.shove));
            if (loud) {
                this.speed *= BUMP.sideKeep;
                rival.speed *= BUMP.sideKeep;
                CleanAudio.play('pop', 0.6, 0.9);
            }
            return;
        }
        // From behind.
        if (gap > 0) {
            this.s = rival.s - BODY.length;
            if (loud) rival.speed = Math.max(rival.speed, rival.speed + (this.speed - rival.speed) * BUMP.rearPush + this.speed * 0.05);
            this.speed = Math.min(this.speed, rival.speed * BUMP.rearKeep);
            if (loud) CleanAudio.play('pop', 0.8, 0.7);
        } else {
            rival.s = this.s - BODY.length;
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
        CleanAudio.play('whoosh', 1, 0.8);
    }

    /** This race's cans, coin rows and pads, along it (seeded: the same race, the same road), in the lanes. */
    private placeItems(): void {
        for (const item of this.items) item.group.removeFromParent();
        this.items.length = 0;
        if (!ITEMS.on) return;
        let seed = RaceProgress.races * 48271 + 11;
        const random = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };
        const lanes = [-1, 0, 1].map((k) => (k * TRACK_MESH.width) / TRACK_MESH.lanes);
        const lane = () => lanes[Math.floor(random() * lanes.length)];
        const end = this.raceLength - 40;
        const add = (kind: Item['kind'], s: number, across: number) => {
            const { group, spin } = this.shapes.make(kind);
            this.placeOn(group, s, across);
            this.threeScene.add(group);
            this.items.push({ kind, s, across, group, spin, taken: false });
        };
        for (let s = ITEMS.firstAt; s < end; s += ITEMS.canEvery * (0.8 + random() * 0.4)) add('can', s, lane());
        for (let s = ITEMS.firstAt + 45; s < end; s += ITEMS.coinEvery * (0.8 + random() * 0.4)) {
            const across = lane();
            for (let k = 0; k < ITEMS.coinRow; k++) add('coin', s + k * ITEMS.coinGap, across);
        }
        for (let s = ITEMS.firstAt + 90; s < end; s += ITEMS.padEvery * (0.8 + random() * 0.4)) add('pad', s, lane());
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
            const pad = item.kind === 'pad';
            const along = pad ? ITEMS.padLength / 2 + 1 : ITEMS.reach;
            const side = pad ? ITEMS.padWidth / 2 + 0.5 : ITEMS.side;
            if (this.phase !== 'racing' || Math.abs(ahead) > along || Math.abs(item.across - this.across) > side) continue;
            item.taken = true;
            if (item.kind === 'can') {
                this.nitro = Math.min(1, this.nitro + NITRO.perCan);
                this.hud.popNitro();
                CleanAudio.play('pop', 0.9, 1.3);
            } else if (item.kind === 'coin') {
                this.roadCoins += ITEMS.coinWorth;
                this.hud.setCoins(RaceProgress.coins + this.roadCoins);
                CleanAudio.play('cash', 0.5, 1.4);
            } else {
                this.padUntil = this.time + PAD.seconds;
                CleanAudio.play('whoosh', 1, 1.2);
                continue;
            }
            const group = item.group;
            gsap.to(group.scale, { x: 1.8, y: 1.8, z: 1.8, duration: 0.15, ease: 'power1.out', onComplete: () => void (group.visible = false) });
        }
    }

    /** The player's place (1: ahead of them all); passing one pops it. The timeline. */
    private updatePlace(): number {
        const place = 1 + this.rivals.filter((rival) => rival.s > this.s).length;
        if (place < this.lastPlace && this.phase === 'racing') {
            this.passes += this.lastPlace - place;
            CleanAudio.play('whoosh', 0.8, 1.15);
        }
        this.lastPlace = place;
        this.hud.setPlace(place, RACE.rivals + 1);
        this.hud.setLine(this.rivals.map((rival) => rival.s / this.raceLength), this.s / this.raceLength);
        return place;
    }

    /** Past the line: the place and its coins (paid at once), and the next race on its way. */
    private finish(place: number): void {
        this.phase = 'finished';
        const coins = (RACE.pay[place - 1] ?? 10) + this.passes * RACE.perPass + this.roadCoins;
        RaceProgress.finish(place, coins);
        this.hud.showResult(place, coins, RaceProgress.coins);
        this.burning = false;
        CleanAudio.play(place === 1 ? 'win' : 'complete');
        gsap.delayedCall(0.4, () => CleanAudio.play('cash'));
    }

    // ---------------------------------------------------------------- input

    private onDown(event: PIXI.FederatedPointerEvent): void {
        if (this.drag) return;
        this.drag = { id: event.pointerId, x: event.global.x, aim: this.aim };
    }

    private onMove(event: PIXI.FederatedPointerEvent): void {
        const drag = this.drag;
        if (!drag || drag.id !== event.pointerId) return;
        const screen = Game.overlayScreenData;
        const width = screen?.width ?? window.innerWidth;
        this.aim = drag.aim + ((event.global.x - drag.x) / width) * DRIVE.dragSpan;
        this.clampAim();
    }

    private readonly onUp = (event: PointerEvent): void => {
        if (this.drag?.id === event.pointerId) this.drag = null;
    };

    private readonly onKey = (event: KeyboardEvent): void => {
        const down = event.type === 'keydown';
        if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') this.keys.left = down;
        if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') this.keys.right = down;
        if (down && !event.repeat && (event.key === ' ' || event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W' || event.key === 'Shift')) this.fireNitro();
    };

    private clampAim(): void {
        const most = TRACK_MESH.width / 2 + TRACK_MESH.kerb + DRIVE.grassReach;
        this.aim = Math.max(-most, Math.min(most, this.aim));
    }

    // ---------------------------------------------------------------- each frame

    public update(delta: number): void {
        const dt = Math.min(0.05, delta);
        this.time += dt;
        const track = this.track;
        track.at(this.s, this.here);
        // Speed: up to the top (less off the road).
        const half = TRACK_MESH.width / 2;
        const onRoad = Math.abs(this.across) <= half + 0.2;
        // (The nitro burning, a boost pad's burst: a higher top, got to quicker.)
        if (this.burning) {
            this.nitro = Math.max(0, this.nitro - NITRO.burn * dt);
            if (this.nitro <= 0 || this.phase !== 'racing') this.burning = false;
        } else if (this.phase === 'racing') this.nitro = Math.min(1, this.nitro + NITRO.refill * dt);
        const padding = this.time < this.padUntil;
        const boost = Math.max(this.burning ? NITRO.boost : 1, padding ? PAD.boost : 1);
        const top = DRIVE.top * (onRoad ? 1 : DRIVE.offRoad) * (this.phase === 'finished' ? 0.7 : 1) * boost;
        const accel = boost > 1 ? NITRO.accel : DRIVE.accel;
        this.speed += Math.sign(top - this.speed) * Math.min(Math.abs(top - this.speed), accel * dt * (this.speed > top ? 2.5 : 1));
        this.fovBoost += ((this.burning ? NITRO.fov : 0) + (padding ? PAD.fov : 0) - this.fovBoost) * (1 - Math.exp(-4 * dt));
        this.hud.setNitro(this.nitro, this.burning);
        this.hud.tick(dt);
        this.s += this.speed * dt;
        // Steering: the keys move the aim; the car follows it; a bend pushes it (and the aim) to its outside.
        const keys = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
        this.aim += keys * DRIVE.keySpeed * dt;
        let push = -this.here.turn * this.speed * this.speed * DRIVE.push * dt * 0.05;
        // (The push fades towards the road's edge: a bend leans the car out, it doesn't throw it onto the grass.)
        if (Math.sign(push) === Math.sign(this.aim)) push *= Math.max(0, 1 - Math.abs(this.aim) / half);
        this.aim += push;
        this.clampAim();
        const before = this.across;
        this.across += (this.aim - this.across) * (1 - Math.exp(-DRIVE.follow * dt));
        this.steerVelocity = (this.across - before) / Math.max(1e-4, dt);
        // The car: on the road there, facing along it, leaning into its steering.
        track.at(this.s, this.here);
        const outside = Math.max(0, Math.abs(this.across) - half - TRACK_MESH.kerb);
        this.car.position.copy(this.here.pos).addScaledVector(this.here.right, this.across).addScaledVector(this.here.up, -Math.min(0.4, outside * 0.2));
        const basis = new THREE.Matrix4().makeBasis(this.here.right, this.here.up, this.here.ahead.clone().negate());
        this.car.quaternion.setFromRotationMatrix(basis);
        const steer = THREE.MathUtils.clamp(this.steerVelocity / 12, -1, 1);
        this.carBody.rotation.set(0, -steer * DRIVE.lean, -steer * DRIVE.lean * 0.3);
        // (A little shake off the road.)
        this.carBody.position.y = onRoad ? 0 : Math.sin(this.time * 40) * 0.03;
        if (this.playerCar) {
            this.playerCar.setRoll(this.s);
            this.playerCar.update();
        }
        // Track made ahead, dropped behind; the rivals; the place; the finish.
        this.mesh.update(this.s, VIEW.behind, VIEW.ahead);
        // (The ground: under the car, below the lowest road in view, so the track's grass falls away onto it.)
        let low = Infinity;
        for (const sample of track.samples) low = Math.min(low, sample.pos.y);
        this.ground.position.set(this.car.position.x, (Number.isFinite(low) ? low : 0) - TRACK_MESH.fall - GROUND.under, this.car.position.z);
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
            this.camPlaced = true;
        }
        // (Along: moving at the car's speed, easing out what a hit snapped; across: eased.)
        this.camS += this.speed * dt;
        this.camS += (this.s - this.camS) * (1 - Math.exp(-CAM.along * dt));
        this.camAcross += (this.across - this.camAcross) * (1 - Math.exp(-CAM.follow * dt));
        track.at(Math.max(0, this.camS - CAM.behind), this.there);
        this.camPos.copy(this.there.pos).addScaledVector(this.there.right, this.camAcross * CAM.side).addScaledVector(this.there.up, CAM.height);
        track.at(this.camS + CAM.lookAhead, this.there);
        this.camLook.copy(this.there.pos).addScaledVector(this.there.right, this.camAcross * CAM.lookSide).addScaledVector(this.there.up, CAM.lookHeight);
        track.at(this.camS, this.camFrame);
        const up = this.camFrame.up.clone().lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
        const camera = this.threeCamera;
        camera.position.copy(this.camPos);
        camera.up.copy(up);
        camera.lookAt(this.camLook);
        const fov = CAM.fov + (CAM.fovFast - CAM.fov) * Math.min(1, this.speed / Math.max(1, DRIVE.top)) + this.fovBoost;
        if (Math.abs(camera.fov - fov) > 0.05) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
        }
    }

    public resize(): void {
        const screen = Game.overlayScreenData;
        if (screen) this.zone.clear().beginFill(0xffffff, 0.001).drawRect(screen.topLeft.x - 400, screen.topLeft.y - 400, screen.width + 800, screen.height + 800).endFill();
        this.hud.reposition();
        this.threeCamera.updateProjectionMatrix();
    }

    public destroy(): void {
        window.removeEventListener('pointerup', this.onUp, true);
        window.removeEventListener('pointercancel', this.onUp, true);
        window.removeEventListener('keydown', this.onKey, true);
        window.removeEventListener('keyup', this.onKey, true);
        this.zone.destroy();
        this.hud.destroy();
        this.mesh.destroy();
        this.ground.geometry.dispose();
        this.leader.geometry.dispose();
        this.shapes.dispose();
        this.playerCar?.dispose();
        (this.leader.material as THREE.Material).dispose();
        (this.ground.material as THREE.Material).dispose();
        super.destroy();
    }
}

/**
 * The road's things, their shapes and looks made once: a nitro can (blue, a white cap, standing over the road), a coin
 * (gold, on its edge), a boost pad (yellow chevrons flat on the road, pointing on).
 */
function makeItemShapes() {
    const pad = new THREE.PlaneGeometry(ITEMS.padWidth, ITEMS.padLength).rotateX(-Math.PI / 2);
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#ff7a1a';
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = '#ffe14a';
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
    // (The energy and coin icons made thick: loaded with the race, shared by every copy, the loader's to keep.)
    const models: { can: THREE.Object3D | null; coin: THREE.Object3D | null } = { can: null, coin: null };
    return {
        setModels(energy: THREE.Object3D, coin: THREE.Object3D): void {
            models.can = energy;
            models.coin = coin;
        },
        make(kind: 'can' | 'coin' | 'pad'): { group: THREE.Group; spin: THREE.Object3D | null } {
            const group = new THREE.Group();
            if (kind === 'pad') {
                const mesh = new THREE.Mesh(pad, padLook);
                mesh.position.y = 0.04;
                group.add(mesh);
                return { group, spin: null };
            }
            const spin = new THREE.Group();
            spin.position.y = ITEMS.float;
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
            pad.dispose();
            padLook.dispose();
            chevrons.dispose();
        },
    };
}
