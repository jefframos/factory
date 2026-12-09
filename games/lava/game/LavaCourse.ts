// LavaCourse.ts
//
// The floor is lava, in a house (House.ts, Wing.ts: library3d's KayKit furniture): the hallway at the start (safe floor,
// the wardrobe's pad and its mannequin), then runs spiralling round and up, each into a safe room with a checkpoint and a
// trophy (bronze first, silver, the sky hub's gold: the icons made thick, tools/bake-pickups.mjs). Built with the character package's Parkour
// kit. Only the hallway and the first wing are built at the start; walking into a wing loads and builds the next one (its
// code and models, its own lava), and opens the door to it. Coins all along the way (taken on touch, back after a while).
// Standing on the lava sinks you back to the last checkpoint; boulders and arrows knock you back a bit.

import * as THREE from 'three';
import { loader, disposeObject } from '../../character/packs/runtime';
import type { CharacterInstance } from '../../character/packs/types';
import type { FreeController } from '../../character/game/FreeController';
import type { Collider, PhysicsWorld } from '../../character/game/Physics';
import { Parkour } from '../../character/game/Parkour';
import { FocusShopArea } from '../../character/customization/FocusShopArea';
import coinUrl from '../assets/models/coin.glb?url';
import gemUrl from '../assets/models/gem.glb?url';
import bronzeUrl from '../assets/models/trophy-bronze.glb?url';
import silverUrl from '../assets/models/trophy-silver.glb?url';
import goldUrl from '../assets/models/trophy-gold.glb?url';
import lockUrl from '../assets/models/lock.glb?url';
import { boxesDistance } from 'core/three/ShoreSea';
import { createLava } from './LavaSurface';
import { loadEconomyModel } from '../../character/economy/EconomyModels';
import { COINS, DOOR_SLIDE, GAMEPLAY, GEMS, KNOCK, LAVA, LAVA_FX, TROPHIES } from './LavaConfig';
import { FRAMES, HUB_AREAS, HUB_MODELS, HUB_SPAWN, ROOMS, ROOM_SPANS, STAGES, SUMMIT_TROPHY, TROPHY_NUMBER, WARDROBE, WINGS, buildHub, loadModels } from './House';
import { dressDoor, DOOR_HEIGHT, pulseDoorFrames } from './DoorLook';
import gsap from 'gsap';
import { themeOf } from './WallThemes';
import { COIN_LAYOUT, ENTRY_X, WingKit, type Door, centreOf, toLocal, toWorld, topOf, type Hazard, type RouteStep, type WingResult, type WingSink } from './Wing';
import { SAFE_LENGTH } from './wings/SafeRoomDef';

export interface LavaCourseHost {
    /** Whether the locked door after room `room` (every fifth) has been opened (for good). Missing: every door open. */
    gateOpen?(room: number): boolean;
    /** A door started sliding open, there (world): a sound, if near. */
    doorOpened?(at: THREE.Vector3): void;
    scene: THREE.Scene;
    physics: PhysicsWorld;
    controller: FreeController;
    character(): CharacterInstance | undefined;
    /** A coin (or a gem) taken, where it was. */
    coin(at: THREE.Vector3, gem: boolean): void;
    /** A checkpoint's trophy taken (1 to STAGES: the last is the summit). */
    trophy(stage: number, at: THREE.Vector3): void;
    /** Into the lava: sinking now, back at the checkpoint after LAVA.sink. */
    burned(): void;
    /** Hit by a boulder or an arrow, shoved `push` (world): limp now (with LAVA_FX.ragdoll), back after KNOCK.ragdoll. */
    knocked(push: THREE.Vector3): void;
    /** Back at a checkpoint (after the lava, or home through the portal). */
    respawned(): void;
    /** The sky hub's been reached before (the hallway's teleporter up works). */
    hubUnlocked(): boolean;
    /** Into the sky hub (once a run): save it as reached. */
    hubReached(): void;
    /** On the wardrobe's pad (and off it). */
    wardrobe(): void;
    leftWardrobe(): void;
    /** Off by a teleporter pad or the portal home (a whoosh, say). */
    teleported?(): void;
    /** Wing `index` (a run) has a key to find: its receipt (undefined: none, or it's been found). Its last gem becomes it. */
    keyIn?(index: number): string | undefined;
    /** A key found (its receipt), where it was. */
    key?(receipt: string, at: THREE.Vector3): void;
    canShop(): boolean;
    report(error: unknown): void;
}

const COLORS = { wardrobe: '#b990f4' };

interface Coin { view: THREE.Object3D; home: THREE.Vector3; away: number; pop: number; gem: boolean; key?: string }
interface Trophy { view: THREE.Object3D; glow: THREE.Mesh; at: THREE.Vector3; taken: boolean; gate?: THREE.Box3; gateView?: THREE.Box3Helper }
/** A wing once built: its checkpoint, its lava, its hazards, its way out's door (shut till the next wing's built). */
interface BuiltWing { result: WingResult; lava: THREE.Mesh; hazards: Hazard[]; door?: Door }

/** How many stages (each a run, ending in a safe room with its trophy). */
export { STAGES };

/** The locked doors' gold padlock (tools/bake-pickups.mjs): fetched the first time a locked door's built. */
let lockModel: Promise<THREE.Object3D> | undefined;
const loadLock = () => lockModel ??= loader.loadAsync(lockUrl).then(gltf => gltf.scene);

let prefetched: ReturnType<typeof fetchCourse> | undefined;
function fetchCourse() {
    // (The first wing's code and models too: create() builds it, and they're cached for then.)
    void Promise.all([WINGS[0].load(), loadModels(WINGS[0].models)]).catch(() => undefined);
    return Promise.all([loadModels(HUB_MODELS),
        Promise.all([coinUrl, gemUrl, bronzeUrl, silverUrl, goldUrl].map(url => loader.loadAsync(url))), loadEconomyModel('key', 0.9)] as const);
}
/** The hub's and pickups' models and the first wing's, fetched (call as early as can be: create() waits for the same). */
export function preloadCourse(): ReturnType<typeof fetchCourse> { return prefetched ??= fetchCourse(); }

export class LavaCourse {
    public readonly view = new THREE.Group();
    public readonly parkour: Parkour;
    /** The toy blocks: the only edges a jump grabs (and climbs). */
    public readonly climbable = new Set<Collider>();
    /** The way, start to summit, as far as it's built (the made-up runners follow it). */
    public readonly route: RouteStep[] = [];
    /** The last checkpoint reached (0: the hub; STAGES: the summit). */
    public checkpoint = 0;
    public burning = 0;
    /** Knocked out by a hazard: seconds till back at `knockBack`. */
    public knocked = 0;
    private readonly knockBack = new THREE.Vector3();
    /** Sinking or knocked out: the controller holds still. */
    public get frozen(): boolean { return this.burning > 0 || this.knocked > 0; }
    /** Fires when a wing's been built (its index). */
    public onWing?: (index: number) => void;
    private readonly sink: WingSink;
    private readonly wings: (BuiltWing | undefined)[] = [];
    /** Wings on their way (index: its build). */
    private readonly loading = new Map<number, Promise<void>>();
    private readonly failed = new Set<number>();
    /** The teleporters (the hallway's up, the sky hub's down), the sky hub's wing (-1: not built yet). */
    private readonly pads: { view: THREE.Group; ring: THREE.Mesh; material: THREE.MeshStandardMaterial; at: THREE.Vector3; up: boolean }[] = [];
    private hubWing = -1;
    private teleporting = false;
    private padRest = 0;
    /** The upstairs lava's floors (not somewhere to stand: the debug map leaves them out). */
    public readonly lavaFloors = new Set<Collider>();
    private readonly coins: Coin[] = [];
    private readonly trophies: (Trophy | undefined)[] = [];
    private readonly embers: THREE.Points;
    private readonly emberSpeed: number[] = [];
    private readonly portal = new THREE.Group();
    private portalAt?: THREE.Vector3;
    private readonly shop: FocusShopArea;
    private mannequin?: CharacterInstance;
    private clock = 0;
    private disposed = false;
    private readonly chest = new THREE.Vector3();

    /** Loads the pickups' and the hallway's models, builds the hallway and the first wing. */
    public static async create(host: LavaCourseHost): Promise<LavaCourse> {
        const [hub, [coin, gem, bronze, silver, gold], key] = await preloadCourse();
        // (Used: the next game (a restart) fetches its own.)
        prefetched = undefined;
        // (Bronze first, silver on the way, gold the summit's.)
        // (By the safe rooms' order: the first bronze, the sky hub's (the summit's) and the very last gold, silver between.)
        const trophies = WINGS.map((_wing, i) => TROPHY_NUMBER[i] === 1 ? bronze.scene
            : TROPHY_NUMBER[i] === SUMMIT_TROPHY || TROPHY_NUMBER[i] === STAGES ? gold.scene : silver.scene);
        const course = new LavaCourse(host, hub, coin.scene, gem.scene, trophies, key);
        await course.load(0);
        return course;
    }

    private constructor(private readonly host: LavaCourseHost, hub: Record<string, THREE.Object3D>, private readonly coinModel: THREE.Object3D,
        private readonly gemModel: THREE.Object3D, private readonly trophyModels: THREE.Object3D[], private readonly keyModel: THREE.Object3D) {
        this.view.name = 'LavaCourse';
        host.scene.add(this.view);
        this.parkour = new Parkour(host.scene, host.physics, { lipFrom: Infinity });
        this.sink = { route: this.route, coins: [], gems: [], climbable: [] };
        // (The lava: a floor to stand on, which burns.)
        host.physics.addStatic(new THREE.Vector3(-80, -2, -80), new THREE.Vector3(80, LAVA.top, 80), false);
        this.embers = this.makeEmbers();
        this.view.add(this.embers);
        buildHub(new WingKit(this.parkour, { x: 0, z: 0, turns: 0 }, hub, this.sink, 0));
        this.takeBuilt();
        this.buildPortal();
        this.shop = new FocusShopArea(new THREE.Box3(new THREE.Vector3(WARDROBE.x - 1.5, 0.5, WARDROBE.z - 1.5),
            new THREE.Vector3(WARDROBE.x + 1.5, 2.5, WARDROBE.z + 1.5)), 'hats',
            () => host.wardrobe(), () => host.leftWardrobe());
    }

    /** The wardrobe's pad, its sign and its mannequin: only once the player owns something to wear (HubShop). */
    public showWardrobe(): void {
        if (this.wardrobeShown) return;
        this.wardrobeShown = true;
        this.buildWardrobe();
        void this.spawnMannequin().catch(this.host.report);
    }
    private wardrobeShown = false;

    /** Where wing `index`'s way in is (world): over the doorway, at its first step's height. */
    public entryOf(index: number): THREE.Vector3 {
        const at = toWorld(FRAMES[index], ENTRY_X, 0.6);
        const step = this.route.find(step => step.wing === index + 1);
        return new THREE.Vector3(at.x, step ? step.top : FRAMES[index].y ?? 0, at.y);
    }

    /** Where the last checkpoint puts you back, and facing which way. */
    public get spawn(): THREE.Vector3 { return this.checkpoint === 0 ? HUB_SPAWN : this.wings[this.checkpoint - 1]!.result.spawn; }
    /** Every checkpoint so far built (world): the hub's spawn, each wing's. */
    public get checkpoints(): THREE.Vector3[] {
        return [HUB_SPAWN, ...this.wings.flatMap(wing => wing ? [wing.result.spawn] : [])];
    }
    /** The sky hub for the runners (once built): its floor's step of the way, its teleporter. */
    public get runnerHub(): { step: RouteStep; pad: THREE.Vector3 } | undefined {
        const hub = this.wings[this.hubWing]?.result.hub;
        const step = this.route.find(step => step.wing === this.hubWing + 1);
        return hub && step ? { step, pad: hub.pad } : undefined;
    }
    /** Where each section starts (world): the hub's spawn, then each built wing's first step of the way (its top's middle). */
    public get sectionStarts(): THREE.Vector3[] {
        const starts = [HUB_SPAWN.clone()];
        const seen = new Set([0]);
        for (const step of this.route) {
            if (seen.has(step.wing) || step.moving) continue;
            seen.add(step.wing);
            const centre = centreOf(step);
            starts.push(new THREE.Vector3(centre.x, topOf(step, centre.x, centre.y), centre.y));
        }
        return starts;
    }
    public get spawnHeading(): number { return this.checkpoint === 0 ? 0 : this.wings[this.checkpoint - 1]!.result.heading; }

    /** The room (0: the hub, 1..: the wings) these feet are in; -1: none. */
    /** The lava's height under (x, z): its room's floor (the ground's outside the rooms: the corridor's well over it). */
    public lavaAt(x: number, z: number, y?: number): number {
        const room = this.roomAt(x, z, y);
        return LAVA.top + (room > 0 ? FRAMES[room - 1].y ?? 0 : 0);
    }

    /** `y`: the height looked at (rooms may sit over others; default: the player's). */
    public roomAt(x: number, z: number, y = this.host.controller.position.y): number {
        const at = new THREE.Vector2(x, z);
        // (Every room under (x, z); of those, the one whose heights hold y (the highest floor under y, if more), else the nearest.)
        let best = -1, bestCost = Infinity;
        const consider = (room: number, inside: boolean) => {
            if (!inside) return;
            const span = ROOM_SPANS[room];
            const cost = y < span.low ? span.low - y + 1000 : y > span.high ? y - span.high + 1000 : -span.low;
            if (cost < bestCost) { best = room; bestCost = cost; }
        };
        consider(0, HUB_AREAS.some(area => area.containsPoint(at)));
        for (let room = 1; room < ROOMS.length; room++) consider(room, ROOMS[room].containsPoint(at));
        return best;
    }

    /** How far along the whole course (0 to 1): the wings done, and how far into this one. */
    public get progress(): number {
        const feet = this.host.controller.position;
        const room = this.roomAt(feet.x, feet.z);
        if (room <= 0) return 0;
        const along = toLocal(FRAMES[room - 1], feet.x, feet.z).y / WINGS[room - 1].length;
        return THREE.MathUtils.clamp((room - 1 + THREE.MathUtils.clamp(along, 0, 1)) / WINGS.length, 0, 1);
    }

    /** The stage being run (1 to STAGES). */
    public get stage(): number {
        return Math.min(STAGES, (this.checkpoint > 0 ? TROPHY_NUMBER[this.checkpoint - 1] : 0) + 1);
    }
    public get won(): boolean { return this.checkpoint >= WINGS.length; }

    // ---- the wings, built as they're wanted ----

    /** Builds wing `index` (0: the first) if it isn't, or isn't on its way; the ones before it first. */
    public want(index: number): void {
        if (index >= WINGS.length || this.wings[index] || this.loading.has(index) || this.failed.has(index)) return;
        if (index > 0 && !this.wings[index - 1]) return;
        // (A wing that failed to build isn't tried again: every try would leave half a wing behind, every frame.)
        this.loading.set(index, this.load(index).catch((error: unknown) => {
            this.failed.add(index);
            this.host.report(error);
        }).finally(() => this.loading.delete(index)));
    }

    /** Every wing built (the debug map's whole house), in order. */
    public async buildAll(): Promise<void> {
        for (let index = 0; index < WINGS.length; index++) {
            if (this.disposed) return;
            if (!this.wings[index] && !this.loading.has(index)) this.want(index);
            await this.loading.get(index);
        }
    }

    private async load(index: number): Promise<void> {
        const def = WINGS[index];
        const [module, models] = await Promise.all([def.load(), loadModels(def.models)]);
        if (this.disposed) return;
        const before = this.parkour.colliders.length;
        const platforms = this.parkour.platforms.length;
        const kit = new WingKit(this.parkour, FRAMES[index], models, this.sink, index + 1);
        const result = module.build(kit);
        // (A run with a key to find: its last gem's spot holds the key instead.)
        const keyReceipt = this.host.keyIn?.(index);
        const keySpot = keyReceipt ? this.sink.gems.pop() : undefined;
        if (keyReceipt && keySpot) this.addPickup(this.keyModel, 0.9, ...keySpot, false, keyReceipt);
        // (No coin over an item: the trophy, the pads, the stands, the key (taken off the gems' list, so name it here).)
        const items = [result.trophy, result.hub?.pad, result.portal, ...(result.stands ?? []),
            keyReceipt && keySpot ? new THREE.Vector3(...keySpot) : undefined];
        const clear = items.filter((spot): spot is THREE.Vector3 => !!spot);
        kit.autoCoins(clear);
        // (The room file's own coins too: none on an item or a gem.)
        const taken = [...clear, ...this.sink.gems.map(([x, y, z]) => new THREE.Vector3(x, y, z))];
        const free = this.sink.coins.filter(([x, y, z]) => !taken.some(spot => Math.hypot(spot.x - x, spot.z - z) < COIN_LAYOUT.gemNear && Math.abs(spot.y - y) < 2));
        this.sink.coins.length = 0;
        this.sink.coins.push(...free);
        const door = result.door ?? (index < WINGS.length - 1 ? kit.exitDoor(def.length) : undefined);
        // (Its lava: its floor, bright round its own blocks and walls.)
        const moving = new Set(this.parkour.platforms.slice(platforms).map(platform => platform.collider));
        const shore = this.parkour.colliders.slice(before).filter(collider => !moving.has(collider));
        const lava = this.buildLava(ROOMS[index + 1], shore, kit.base);
        const hazards = result.hazards ?? [];
        for (const hazard of hazards) this.view.add(hazard.view);
        this.wings[index] = { result, lava, hazards, door };
        if (result.trophy) this.addTrophy(this.trophyModels[index], result.trophy, index, result.gate);
        if (result.hub) {
            this.hubWing = index;
            this.addPad(result.hub.pad, false, result.heading);
        }
        if (result.portal) { this.portalAt = result.portal; this.portal.rotation.y = result.heading; }
        this.takeBuilt();
        // (The door into it, open now.)
        const previous = this.wings[index - 1];
        const gate = WINGS[index - 1]?.gate;
        // (Unless it's a locked one (every fifth room's corridor): gold, a key over it, till it's opened.)
        if (previous?.door && gate !== undefined && this.host.gateOpen && !this.host.gateOpen(gate)) this.lockGate(index - 1, gate, previous.door);
        else if (previous?.door) { this.openDoor(previous.door); previous.door = undefined; }
        this.onWing?.(index);
    }

    /** The locked doors (by the room before's number): the corridor's door, its key over it. */
    private readonly gates = new Map<number, { wing: number; key: THREE.Object3D; lock?: THREE.Object3D; at: THREE.Vector3; centre: THREE.Vector3 }>();

    private lockGate(wing: number, room: number, door: { mesh: THREE.Object3D }): void {
        const mesh = door.mesh as THREE.Mesh;
        // (Locked: chains across it and a gold padlock in its middle (DoorLook).)
        dressDoor(mesh, true, themeOf(wing).wall);
        const box = new THREE.Box3().setFromObject(mesh);
        const centre = box.getCenter(new THREE.Vector3());
        // (The key: in front of the door, on the corridor's side, at head height over its landing.)
        const middle = toWorld(FRAMES[wing], 0, SAFE_LENGTH / 2);
        const inward = new THREE.Vector2(middle.x - centre.x, middle.y - centre.z).normalize().multiplyScalar(0.7);
        const landing = Math.max(...this.route.filter(step => step.wing === wing + 1).map(step => step.top), FRAMES[wing].y ?? 0);
        const at = new THREE.Vector3(centre.x + inward.x, landing, centre.z + inward.y);
        const key = this.keyModel.clone(true);
        // (Over the door (the padlock is in its middle), so both read: locked, a key opens it.)
        key.position.set(at.x, box.max.y + 0.9, at.z);
        key.scale.multiplyScalar(1.6);
        this.view.add(key);
        // (The door's middle, half way up the door itself: where its OPEN button goes on screen.)
        const doorMiddle = new THREE.Vector3(centre.x, box.min.y + DOOR_HEIGHT / 2, centre.z);
        const gate: { wing: number; key: THREE.Object3D; lock?: THREE.Object3D; at: THREE.Vector3; centre: THREE.Vector3 } = { wing, key, at, centre: doorMiddle };
        this.gates.set(room, gate);
        // (The gold padlock, 3D, in the door's middle: thicker than the door, so it shows on both faces.)
        void loadLock().then(model => {
            if (this.disposed || this.gates.get(room) !== gate) return;
            const lock = model.clone(true);
            lock.scale.setScalar(1.7);
            lock.position.copy(doorMiddle);
            // (Its face (+z) along the door's thin side: facing the corridor and the room past it.)
            const size = box.getSize(new THREE.Vector3());
            lock.rotation.y = size.x < size.z ? Math.PI / 2 : 0;
            this.view.add(lock);
            gate.lock = lock;
        }).catch(error => this.host.report(error));
    }

    /** The locked door the player's at (within `reach` of it, about its landing's height): its room's number. */
    public gateNear(feet: THREE.Vector3, reach = 7): number | undefined {
        for (const [room, gate] of this.gates) {
            if (Math.hypot(feet.x - gate.at.x, feet.z - gate.at.z) < reach && Math.abs(feet.y - gate.at.y) < 3) return room;
        }
        return undefined;
    }

    /** Locked door `room`'s middle (world), for its button on screen. */
    public gateCentre(room: number): THREE.Vector3 | undefined { return this.gates.get(room)?.centre; }

    /** The locked door after room `room` opened (paid for): gone, the way on clear. */
    public openGate(room: number): void {
        const gate = this.gates.get(room);
        if (!gate) return;
        this.gates.delete(room);
        gate.key.removeFromParent();
        gate.lock?.removeFromParent();
        const built = this.wings[gate.wing];
        if (built?.door) { this.openDoor(built.door); built.door = undefined; }
    }

    /** A door opening: the way clear at once, the door sliding into the wall beside it (or sinking), then gone. */
    private openDoor(door: Door): void {
        this.removeCollider(door.collider);
        const mesh = door.mesh;
        if (!LAVA_FX.doorSlide || !mesh.parent) { mesh.removeFromParent(); return; }
        const to = door.slide ?? new THREE.Vector3(0, -new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).y, 0);
        gsap.to(mesh.position, { x: mesh.position.x + to.x, y: mesh.position.y + to.y, z: mesh.position.z + to.z,
            duration: DOOR_SLIDE.seconds, ease: 'power2.inOut', onComplete: () => { mesh.removeFromParent(); } });
        this.host.doorOpened?.(mesh.getWorldPosition(new THREE.Vector3()));
    }

    private removeCollider(collider: Collider): void {
        for (const list of [this.host.physics.statics, this.parkour.colliders]) {
            const at = list.indexOf(collider);
            if (at >= 0) list.splice(at, 1);
        }
    }

    /** The coins, gems and grabbable edges the last build left in the sink. */
    private takeBuilt(): void {
        for (const [x, y, z] of this.sink.coins) this.addPickup(this.coinModel, COINS.size, x, y, z, false);
        for (const [x, y, z] of this.sink.gems) this.addPickup(this.gemModel, GEMS.size, x, y, z, true);
        for (const collider of this.sink.climbable) this.climbable.add(collider);
        this.sink.coins.length = this.sink.gems.length = this.sink.climbable.length = 0;
    }

    /** The wardrobe's pad in the hallway (the mannequin stands past it). */
    private buildWardrobe(): void {
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({
            color: COLORS.wardrobe, transparent: true, opacity: 0.75, roughness: 1 }));
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(WARDROBE.x, 0.515, WARDROBE.z);
        this.view.add(pad);
        // (You come down the shop hall from the front (+z): the mannequin and its sign stand past the pad, facing you.)
        this.parkour.sign('WARDROBE', WARDROBE.x, 3.4, WARDROBE.z - 2.4, 0, 2.6);
    }

    /**
     * A wing's lava (core/three/ShoreSea, the UFO sea's lava look): bright and rimmed in yellow round every block standing in
     * it, cooling to dark crust further out. The moving platforms don't count as shore.
     */
    /** A wing's lava, at its floor's height (`base`); upstairs, a floor under it to land on (and burn). */
    private buildLava(room: THREE.Box2, shore: readonly Collider[], base: number): THREE.Mesh {
        const size = room.getSize(new THREE.Vector2());
        const centre = room.getCenter(new THREE.Vector2());
        const lava = createLava(size.x, size.y, centre.x, centre.y, boxesDistance(shore));
        lava.position.y = LAVA.top + base - 0.02;
        if (base > 0) {
            this.lavaFloors.add(this.host.physics.addStatic(new THREE.Vector3(room.min.x, LAVA.top + base - 1, room.min.y),
                new THREE.Vector3(room.max.x, LAVA.top + base, room.max.y), false));
        }
        this.view.add(lava);
        return lava;
    }

    private addPickup(source: THREE.Object3D, size: number, x: number, y: number, z: number, gem: boolean, key?: string): void {
        const view = new THREE.Group();
        const copy = source.clone(true);
        copy.scale.setScalar(size);
        view.add(copy);
        view.position.set(x, y, z);
        view.rotation.y = (x + z) * 0.7;
        this.view.add(view);
        this.coins.push({ view, home: new THREE.Vector3(x, y, z), away: 0, pop: 0, gem, key });
    }

    private addTrophy(model: THREE.Object3D, at: THREE.Vector3, index: number, gate?: THREE.Box3): void {
        const view = new THREE.Group();
        const copy = model.clone(true);
        copy.scale.setScalar(TROPHIES.size);
        copy.position.y = TROPHIES.size * 0.5 + 0.35;
        view.add(copy);
        view.position.copy(at);
        const glow = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 40), new THREE.MeshBasicMaterial({
            color: '#ffe27a', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
        glow.rotation.x = -Math.PI / 2;
        glow.position.copy(at).y += 0.03;
        this.view.add(view, glow);
        const gateView = gate ? new THREE.Box3Helper(gate, 0xffd84a) : undefined;
        if (gateView) { gateView.visible = false; this.view.add(gateView); }
        this.trophies[index] = { view, glow, at: at.clone(), taken: this.checkpoint > index, gate, gateView };
    }

    /** A teleporter: up (the hallway's, to the sky hub; locked till it's reached) or down (the sky hub's, home). */
    /** `facing`: the way its ring faces (radians about y; the way on from there). */
    private addPad(at: THREE.Vector3, up: boolean, facing = 0): void {
        const material = new THREE.MeshStandardMaterial({ color: '#68dbef', emissive: '#268ebf', emissiveIntensity: 1 });
        const view = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 12, 40), material);
        ring.position.y = 1.25;
        ring.name = 'ring';
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.12, 32), material);
        pad.position.y = 0.06;
        view.add(ring, pad);
        view.position.copy(at);
        view.rotation.y = facing;
        this.view.add(view);
        this.pads.push({ view, ring, material, at: at.clone(), up });
    }

    private buildPortal(): void {
        const material = new THREE.MeshStandardMaterial({ color: '#68dbef', emissive: '#268ebf', emissiveIntensity: 1 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 12, 40), material);
        ring.position.y = 1.25;
        ring.name = 'ring';
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.12, 32), material);
        pad.position.y = 0.06;
        this.portal.add(ring, pad);
        this.portal.visible = false;
        this.view.add(this.portal);
    }

    private async spawnMannequin(): Promise<void> {
        const [{ default: pack }, { defaults }] = await Promise.all([
            import('../../character/packs/block'), import('../../character/customization/catalog')]);
        const hat = pack.fields.find(field => field.id === 'hat')?.options?.find(option => option.value !== 'none');
        const npc = await pack.create({ ...defaults(pack), shirt: '#9b5ce5', topPattern: 'stars', ...(hat ? { hat: hat.value } : {}) });
        if (this.disposed) { npc.dispose(); return; }
        this.mannequin = npc;
        npc.root.position.set(WARDROBE.x, 0.5, WARDROBE.z - 2.2);
        npc.root.rotation.y = 0;
        this.view.add(npc.root);
        this.parkour.block(WARDROBE.x, WARDROBE.z - 2.2, 0.8, 0.7, 0.5 + npc.metrics.height, COLORS.wardrobe, 0, false);
        // (The block is the mannequin's collider: hidden.)
        const hidden = this.parkour.group.children[this.parkour.group.children.length - 1];
        hidden.visible = false;
    }

    private makeEmbers(): THREE.Points {
        const count = 140;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions.set([(Math.random() - 0.5) * 30, Math.random() * 6, (Math.random() - 0.5) * 30], i * 3);
            this.emberSpeed.push(0.6 + Math.random() * 1.4);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const points = new THREE.Points(geometry, new THREE.PointsMaterial({
            color: '#ffb347', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
        points.frustumCulled = false;
        return points;
    }

    // ---- each frame ----

    /** Fixed step: the moving platforms, before the controller's step. */
    public fixedUpdate(delta: number): void { this.parkour.fixedUpdate(delta); }

    /** After the controller: the next wing, lava, hazards, coins, trophies, portal, the wardrobe's pad; the effects. */
    public update(delta: number): void {
        this.clock += delta;
        for (const gate of this.gates.values()) gate.key.rotation.y = this.clock * 1.6;
        pulseDoorFrames(this.clock);
        const controller = this.host.controller;
        const feet = controller.position;
        // (In a room: the wing after it wanted (the hallway: the first's built already).)
        this.want(Math.max(0, this.roomAt(feet.x, feet.z)));
        for (const wing of this.wings) {
            if (!wing) continue;
            (wing.lava.userData.setMoving as (on: boolean) => void)(LAVA_FX.flow);
            for (const hazard of wing.hazards) hazard.update(delta);
        }
        this.embers.position.y = this.lavaAt(feet.x, feet.z);
        this.updateEmbers(delta, feet);
        this.mannequin?.update(delta, 0, true, 0);
        if (this.burning > 0) {
            this.burning -= delta;
            feet.y -= delta * 1.6;
            if (this.burning <= 0) this.respawn();
            return;
        }
        if (this.knocked > 0) {
            this.knocked -= delta;
            if (this.knocked <= 0) this.backAt(this.knockBack, controller.heading);
            return;
        }
        const lavaTop = this.lavaAt(feet.x, feet.z);
        if (controller.grounded && feet.y <= lavaTop + 0.05 || feet.y < lavaTop - 1) {
            this.burning = LAVA.sink;
            this.host.burned();
            return;
        }
        for (const wing of this.wings) {
            for (const hazard of wing?.hazards ?? []) {
                const hit = hazard.hits(feet, controller.height, controller.settings.bodyRadius);
                if (!hit) continue;
                this.host.knocked(hit.push);
                if (LAVA_FX.ragdoll) {
                    this.knocked = KNOCK.ragdoll;
                    this.knockBack.copy(hit.back);
                } else this.backAt(hit.back, controller.heading);
                return;
            }
        }
        // (The ones that move you and play on: trampolines, spinners.)
        for (const wing of this.wings) for (const hazard of wing?.hazards ?? []) hazard.act?.(delta, controller);
        this.chest.copy(feet).y += 0.9;
        for (const coin of this.coins) {
            if (coin.away > 0) {
                coin.away -= delta;
                if (coin.away <= 0) { coin.view.visible = true; coin.pop = 0.35; }
                continue;
            }
            coin.view.rotation.y += delta * (coin.gem ? GEMS.spin : COINS.spin);
            coin.view.position.y = coin.home.y + Math.sin(this.clock * 2.4 + coin.home.z) * COINS.bob;
            if (coin.pop > 0) {
                coin.pop = Math.max(0, coin.pop - delta);
                coin.view.scale.setScalar(LAVA_FX.coinPop ? 1 - coin.pop / 0.35 : 1);
            }
            if (coin.view.position.distanceTo(this.chest) < COINS.reach) {
                coin.view.visible = false;
                // (A key: once, ever (never back).)
                if (coin.key) { coin.away = Infinity; this.host.key?.(coin.key, coin.view.position.clone()); continue; }
                coin.away = coin.gem ? GEMS.respawn : COINS.respawn;
                coin.view.scale.setScalar(1);
                this.host.coin(coin.view.position, coin.gem);
            }
        }
        this.trophies.forEach((trophy, i) => {
            if (!trophy) return;
            if (trophy.gateView) trophy.gateView.visible = GAMEPLAY.showGates;
            trophy.view.visible = !trophy.taken;
            trophy.glow.visible = !trophy.taken && LAVA_FX.trophyGlow;
            if (trophy.taken) return;
            trophy.view.rotation.y += delta * 1.2;
            trophy.view.position.y = trophy.at.y + Math.sin(this.clock * 2) * 0.1;
            (trophy.glow.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.3 * Math.sin(this.clock * 4);
            const touched = Math.hypot(feet.x - trophy.at.x, feet.z - trophy.at.z) < TROPHIES.reach && Math.abs(feet.y - trophy.at.y) < 1.5;
            if (touched || (GAMEPLAY.checkpointGate && trophy.gate?.containsPoint(feet))) {
                trophy.taken = true;
                this.checkpoint = Math.max(this.checkpoint, i + 1);
                this.host.trophy(TROPHY_NUMBER[i], trophy.view.position.clone().setY(trophy.at.y + 1.2));
            }
        });
        // (Into the sky hub: reached (once a run): it's the checkpoint now, and saved.)
        if (this.hubWing >= 0 && this.roomAt(feet.x, feet.z) === this.hubWing + 1 && this.checkpoint < this.hubWing + 1) {
            this.checkpoint = this.hubWing + 1;
            this.host.hubReached();
        }
        this.updatePads(delta, feet);
        const portal = this.portalAt;
        this.portal.visible = this.won && !!portal;
        if (portal && this.won) {
            this.portal.position.copy(portal);
            this.portal.getObjectByName('ring')!.rotation.z += delta * 0.6;
            if (controller.grounded && Math.hypot(feet.x - portal.x, feet.z - portal.z) < 1.2 && Math.abs(feet.y - portal.y) < 0.6) { this.host.teleported?.(); this.goHome(); }
        }
        this.shop.update(feet, controller.settings.bodyRadius, controller.height, this.wardrobeShown && this.host.canShop());
    }

    private updateEmbers(delta: number, around: THREE.Vector3): void {
        this.embers.visible = LAVA_FX.embers;
        if (!LAVA_FX.embers) return;
        const positions = this.embers.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < positions.count; i++) {
            let y = positions.getY(i) + this.emberSpeed[i] * delta;
            let x = positions.getX(i), z = positions.getZ(i);
            if (y > 6 || Math.abs(x - around.x) > 16 || Math.abs(z - around.z) > 16) {
                y = 0;
                x = around.x + (Math.random() - 0.5) * 30;
                z = around.z + (Math.random() - 0.5) * 30;
            }
            positions.setXYZ(i, x + Math.sin(this.clock * 2 + i) * delta * 0.3, y, z);
        }
        positions.needsUpdate = true;
    }

    /** Back at the last checkpoint. */
    public respawn(): void { this.backAt(this.spawn, this.spawnHeading); }

    /** Put down at `at` (world), facing `heading` (the debug map's jumps; out of the lava or a knock first). */
    public placeAt(at: THREE.Vector3, heading: number): void { this.backAt(at, heading); }

    private backAt(at: THREE.Vector3, heading: number): void {
        this.burning = this.knocked = 0;
        this.host.controller.teleport(at, heading);
        this.host.respawned();
    }

    /** The teleporters: the up one grey and still while locked; stood on (grounded, in the ring), away. */
    private updatePads(delta: number, feet: THREE.Vector3): void {
        this.padRest = Math.max(0, this.padRest - delta);
        const unlocked = this.host.hubUnlocked();
        for (const pad of this.pads) {
            const open = !pad.up || unlocked;
            pad.material.color.set(open ? '#68dbef' : '#7a7f88');
            pad.material.emissive.set(open ? '#268ebf' : '#000000');
            if (open) pad.ring.rotation.z += delta * 0.6;
            if (!open || this.teleporting || this.padRest > 0 || !this.host.controller.grounded) continue;
            if (Math.hypot(feet.x - pad.at.x, feet.z - pad.at.z) > 1.1 || Math.abs(feet.y - pad.at.y) > 0.6) continue;
            this.padRest = 1;
            this.host.teleported?.();
            if (pad.up) void this.goUp().catch(this.host.report);
            else this.goHome();
        }
    }

    /**
     * A portal in the hub: every wing built up to safe room `index` (a checkpoint), then there (its checkpoint now, the
     * trophies before it taken). False: it couldn't be built.
     */
    public async goTo(index: number): Promise<boolean> {
        if (this.teleporting || !WINGS[index]?.safe) return false;
        this.teleporting = true;
        try {
            for (let i = 0; i <= index; i++) {
                if (this.disposed) return false;
                if (!this.wings[i] && !this.loading.has(i)) this.want(i);
                await this.loading.get(i);
            }
            const wing = this.wings[index];
            if (this.disposed || !wing) return false;
            this.checkpoint = index + 1;
            this.trophies.forEach((trophy, i) => { if (trophy && i <= index) trophy.taken = true; });
            this.placeAt(wing.result.spawn, wing.result.heading);
            return true;
        } finally {
            this.teleporting = false;
            this.padRest = 1;
        }
    }

    /** Wing `index`'s spots for the shop's stands (once it's built). */
    public standSpots(index: number): THREE.Vector3[] | undefined { return this.wings[index]?.result.stands; }

    /** The next trophy to take from where you are (the guide's target): its spot (world). */
    public nextTrophy(): THREE.Vector3 | undefined {
        const feet = this.host.controller.position;
        const from = Math.max(0, this.roomAt(feet.x, feet.z) - 1);
        for (let i = from; i < this.trophies.length; i++) {
            const trophy = this.trophies[i];
            if (trophy && !trophy.taken) return trophy.view.position;
        }
        return undefined;
    }

    /** The hallway's teleporter: every wing built up to the sky hub, then there (its checkpoint now). */
    private async goUp(): Promise<void> {
        this.teleporting = true;
        try {
            await this.buildAll();
            const hub = this.wings[this.hubWing];
            if (this.disposed || !hub) return;
            this.checkpoint = this.hubWing + 1;
            this.placeAt(hub.result.spawn, hub.result.heading);
        } finally {
            this.teleporting = false;
            this.padRest = 1;
        }
    }

    /** Through the portal (or the sky hub's teleporter): home to the hub, a new run (the trophies back). */
    public goHome(): void {
        this.checkpoint = 0;
        for (const trophy of this.trophies) if (trophy) trophy.taken = false;
        this.respawn();
    }

    public dispose(): void {
        this.disposed = true;
        this.mannequin?.dispose();
        this.parkour.dispose();
        for (const wing of this.wings) {
            if (!wing) continue;
            (wing.lava.userData.free as () => void)();
            for (const hazard of wing.hazards) hazard.dispose();
        }
        disposeObject(this.view);
        this.view.removeFromParent();
    }
}
