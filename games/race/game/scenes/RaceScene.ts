// RaceScene.ts
//
// Races, one after another: each a stretch of the endless track (RACE: short, longer as they go), the player rolling off
// at the back of five rivals; past them to the chequered arch; the place and the coins it pays (at once), and the next
// race straight after (a white flash). The first races can't be lost (RACE.unlosable: the rivals slower, easing off near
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
import { TRACK_MESH, TrackMesh, type Chunk } from '../track/TrackMesh';
import { RaceHud } from '../ui/RaceHud';
import { RaceProgress } from '../data/RaceProgress';
import { CleanAudio } from '../audio/CleanAudio';

const MODELS = './race/models/';
/** The kit's car is 5.91 long: the cars and the scenery at this scale (a car 3.4 long). */
const KIT_SCALE = 3.4 / 5.91;

/**
 * The car: its top speed and how quick it gets there (units a second); off the road, its top speed's share; how far a
 * drag across the whole screen moves it (units), how fast the keys steer (units a second) and how quickly it follows
 * (higher: snappier); how hard a bend pushes it out (times its turn and speed squared); how far it may go past the kerbs
 * (units, onto the grass); its lean into its steering (radians).
 */
export const DRIVE = { top: 46, accel: 9, offRoad: 0.55, dragSpan: 16, keySpeed: 13, follow: 10, push: 0.55, grassReach: 2.2, lean: 0.25 };
/**
 * The camera: how far behind, how high, how far ahead it looks and at what height; how quickly it follows (higher:
 * tighter); its field (degrees) standing and at top speed.
 */
export const CAM = { behind: 9.5, height: 3.6, lookAhead: 14, lookHeight: 1.2, follow: 7, fov: 58, fovFast: 74 };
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
    perPass: 5, nextAfter: 2.4,
};
/** A car's size on the road (for bumping): its length and width (units). */
const BODY = { length: 3.6, width: 1.7 };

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
        this.threeScene.add(sky, sun, this.mesh.group, this.car);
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
        this.buildDebug();
        void this.load();
        this.resize();
    }

    private async load(): Promise<void> {
        const load = (path: string) => ModelLoaderManager.instance.loadModel(`${MODELS}${path}.glb`);
        const [car, tree, lamp] = await Promise.all([load('cars/car-01'), load('world/tree'), load('world/lamp')]);
        // (The kit's cars face +x: turned to face along the road, -z in the car's own space.)
        this.carBody.add(this.carModel(car));
        this.tree = tree;
        this.lamp = lamp;
        await this.startRace();
        this.markReady();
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
        race.number(RACE, 'nextAfter', { id: 'race-next', label: 'Next race after (s)', min: 0.5, max: 6, step: 0.1 });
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
        cam.number(CAM, 'follow', { id: 'cam-follow', label: 'Follow', min: 1, max: 20, step: 0.5 });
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
        while (names.size < RACE.rivals) names.add(`car-${String(2 + Math.floor(random() * 44)).padStart(2, '0')}`);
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
        if (box.max.x - box.min.x > box.max.z - box.min.z) body.rotation.y = Math.PI / 2;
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
            // (Bumping: the one behind held back to the other's tail.)
            const gap = rival.s - this.s;
            if (Math.abs(gap) < BODY.length && Math.abs(rival.across - this.across) < BODY.width) {
                if (gap > 0) {
                    this.s = rival.s - BODY.length;
                    this.speed = Math.min(this.speed, rival.speed * 0.92);
                    this.aim += Math.sign(this.across - rival.across || 1) * 0.5;
                    this.clampAim();
                    if (this.time - this.bumpAt > 0.4) {
                        this.bumpAt = this.time;
                        CleanAudio.play('pop', 0.8, 0.7);
                    }
                } else {
                    rival.s = this.s - BODY.length;
                    rival.speed = Math.min(rival.speed, this.speed * 0.95);
                }
            }
            rival.group.visible = rival.s > this.s - VIEW.behind + 6;
            if (rival.group.visible) this.placeOn(rival.group, rival.s, rival.across);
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
        const coins = (RACE.pay[place - 1] ?? 10) + this.passes * RACE.perPass;
        RaceProgress.finish(place, coins);
        this.hud.showResult(place, coins, RaceProgress.coins);
        CleanAudio.play(place === 1 ? 'win' : 'complete');
        gsap.delayedCall(0.4, () => CleanAudio.play('cash'));
        gsap.delayedCall(RACE.nextAfter, () => this.hud.flashOver(() => void this.startRace()));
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
        const top = DRIVE.top * (onRoad ? 1 : DRIVE.offRoad) * (this.phase === 'finished' ? 0.7 : 1);
        this.speed += Math.sign(top - this.speed) * Math.min(Math.abs(top - this.speed), DRIVE.accel * dt * (this.speed > top ? 2.5 : 1));
        this.s += this.speed * dt;
        // Steering: the keys move the aim; the car follows it; a bend pushes it (and the aim) to its outside.
        const keys = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
        this.aim += keys * DRIVE.keySpeed * dt;
        const push = -this.here.turn * this.speed * this.speed * DRIVE.push * dt * 0.05;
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
        // Track made ahead, dropped behind; the rivals; the place; the finish.
        this.mesh.update(this.s, VIEW.behind, VIEW.ahead);
        if (!this.starting) {
            this.updateRivals(dt);
            const place = this.updatePlace();
            if (this.phase === 'racing' && this.s >= this.raceLength) this.finish(place);
        }
        this.placeCamera(dt);
        super.update(delta);
    }

    /** The camera: behind and above the car along the road (its frame there), looking ahead along it; eased. */
    private placeCamera(dt: number): void {
        const track = this.track;
        track.at(Math.max(0, this.s - CAM.behind), this.there);
        const want = this.there.pos.clone().addScaledVector(this.there.right, this.across * 0.7).addScaledVector(this.there.up, CAM.height);
        track.at(this.s + CAM.lookAhead, this.there);
        const look = this.there.pos.clone().addScaledVector(this.there.right, this.across * 0.5).addScaledVector(this.there.up, CAM.lookHeight);
        const up = this.here.up.clone().lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
        if (!this.camPlaced) {
            this.camPos.copy(want);
            this.camLook.copy(look);
            this.camPlaced = true;
        }
        const ease = 1 - Math.exp(-CAM.follow * dt);
        this.camPos.lerp(want, ease);
        this.camLook.lerp(look, ease);
        const camera = this.threeCamera;
        camera.position.copy(this.camPos);
        camera.up.copy(up);
        camera.lookAt(this.camLook);
        const fov = CAM.fov + (CAM.fovFast - CAM.fov) * Math.min(1, this.speed / Math.max(1, DRIVE.top));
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
        super.destroy();
    }
}
