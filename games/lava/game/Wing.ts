// Wing.ts
//
// The house is a spiral of rooms round a closed courtyard: runs (long lava rooms, entered at one end and left through a
// doorway in the far end wall, straight on) and safe rooms between them (the only place the way turns: out through a side
// wall, an L). Every room is laid out in its own frame (x across, -HALF to HALF; z along, 0 at the way in to `length` at
// the end wall; y up from the lava), and WingKit puts it in the world: the frame's origin (the middle of the way in) and
// its quarter turns. Quarter turns keep every collider box axis-aligned, as the physics needs.
//
// The way in to a room after a turn is always across x -5.95 to -1.35 (its middle at ENTRY_X); after a straight exit, at
// the end wall doorway's x. A right turn's way out is in the +x wall from z length - 6.5 to length - 1.9 (DOOR), a left
// turn's in the -x wall near the way in (LEFT_DOOR).

import * as THREE from 'three';
import type { Collider } from '../../character/game/Physics';
import type { MovingPlatform, Parkour, PropBox } from '../../character/game/Parkour';
import { DOOR_HEIGHT, doorFrameMaterial, dressDoor } from './DoorLook';
import { LAVA_FX } from './LavaConfig';
import { themeOf, wallMaterial, type WallTheme } from './WallThemes';

/**
 * How a wing's coins are laid out (WingKit.autoCoins): a grid over each top, `spacing` apart, `inset` from its edges, at
 * most `perSide` a side, none over a top bigger than `biggest` (m², floors); an arc over each jump, a coin every `arcStep`
 * of it (2 to 5), its curve `lift` over the higher end; never two closer than `near`, none within `clear` of a trophy.
 */
export const COIN_LAYOUT = { spacing: 0.9, inset: 0.5, perSide: 2, biggest: 24, arcStep: 0.75, lift: 1, near: 0.85, gemNear: 1.1, clear: 2.2 };

/** Half a wing's width (inside the walls), the walls' thickness, the ceiling's height. */
export const HALF = 7.85;
export const WALL = 0.3;
export const CEILING_HEIGHT = 14;
/** How far a wing's walls reach under its floor (not to the ground: rooms may stack over others; the editor's the same). */
export const WALLS_BELOW = 3;
/** The ceilings' object name (the debug map view hides them). */
export const CEILING = 'house-ceiling';
/** The way out, back from the end wall: from `from` to `to` (metres before the end). */
export const DOOR = { from: 6.5, to: 1.9 };
/** The middle of the way in, across (where the previous wing's way out arrives). */
export const ENTRY_X = -3.65;

export const COLORS = { wall: '#e8d6b8', wainscot: '#b98c5f', floor: '#9c6b43', ceiling: '#f4ede0', partition: '#d8c4a4', door: '#8a5a36' };
/** The toy blocks' colours: bright, never lava's reds. */
export const TOYS = { blue: '#3a86ff', green: '#2ec27e', purple: '#8f5bff', yellow: '#ffc93c', pink: '#ff5fa2', teal: '#1fc8d6' };

/** The solid parts of the furniture with a shape (their own space: backs to -Z, measured from the models). */
export const BOXES: Record<string, readonly PropBox[]> = {
    couch: [
        { min: [-1.5, 0, -0.75], max: [1.5, 0.5, 0.85] }, { min: [-1.5, 0, -0.75], max: [1.5, 1.2, -0.25] },
        { min: [-1.5, 0, -0.25], max: [-1, 1, 0.85] }, { min: [1, 0, -0.25], max: [1.5, 1, 0.85] },
    ],
    armchair: [
        { min: [-0.9, 0, -0.75], max: [0.9, 0.5, 0.85] }, { min: [-0.9, 0, -0.75], max: [0.9, 1.2, -0.25] },
        { min: [-0.9, 0, -0.25], max: [-0.5, 1, 0.85] }, { min: [0.5, 0, -0.25], max: [0.9, 1, 0.85] },
    ],
    bed_double_A: [{ min: [-1.55, 0, -1.5], max: [1.55, 0.5, 1.5] }, { min: [-1.55, 0, -1.5], max: [1.55, 1, -1] }],
};

/** A hazard's hit (world): where it puts you back, and the shove it gave (the ragdoll's kick). */
export interface HazardHit { back: THREE.Vector3; push: THREE.Vector3 }

/** The body a hazard can move (the controller): a trampoline launches it, a spinner throws it. */
export interface HazardBody {
    readonly position: THREE.Vector3;
    readonly grounded: boolean;
    readonly holdingJump: boolean;
    readonly height: number;
    readonly settings: { readonly bodyRadius: number };
    launch(velocity: Readonly<THREE.Vector3>): void;
}

/** Something in a wing that knocks you back (boulders, arrows): `hits` gives where to and how hard (world), if it hit.
 * Or moves you and play goes on (a trampoline, a spinner): `act`, each frame after the hits. */
export interface Hazard {
    readonly view: THREE.Object3D;
    update(delta: number): void;
    hits(feet: THREE.Vector3, height: number, radius: number): HazardHit | undefined;
    act?(delta: number, body: HazardBody): void;
    dispose(): void;
}

/** What a wing's builder gives back (world): its checkpoint's trophy, where it puts you back and facing which way. */
export interface WingResult {
    /** Its checkpoint's trophy (a hub has none). */
    trophy?: THREE.Vector3;
    /** Its checkpoint's area (world): stepping in anywhere takes the trophy and saves there (GAMEPLAY.checkpointGate). */
    gate?: THREE.Box3;
    spawn: THREE.Vector3;
    heading: number;
    hazards?: Hazard[];
    /** The last wing's: the way home. */
    portal?: THREE.Vector3;
    /** Spots for the shop's stands (world, on the floor): the safe rooms' (HubShop's course stands). */
    stands?: THREE.Vector3[];
    /** A hub (safe, a save point): its teleporter's pad (world). */
    hub?: { pad: THREE.Vector3 };
    /** Its own way out, shut till the next wing's built (default: a door in the DOOR gap, for all but the last). */
    door?: Door;
}

/** A gap in a wall: `from` to `to` along it, `bottom` to `top` up (the wing's frame). */
export interface WallGap { from: number; to: number; bottom: number; top: number }

/** A wing's place: its origin (the middle of its way in), how many quarter turns from facing +Z, and its floor's height
 * (its lava's; 0 the ground floor): everything in it is laid out up from there. */
export interface Frame { x: number; z: number; turns: number; y?: number }

export function angleOf(frame: Frame): number { return frame.turns * Math.PI / 2; }

/** A frame's (x, z) in the world. */
export function toWorld(frame: Frame, x: number, z: number): THREE.Vector2 {
    const angle = angleOf(frame);
    const cos = Math.round(Math.cos(angle)), sin = Math.round(Math.sin(angle));
    return new THREE.Vector2(frame.x + x * cos + z * sin, frame.z - x * sin + z * cos);
}

/** A frame's direction (x, z, y up) in the world. */
export function directionToWorld(frame: Frame, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const origin = toWorld(frame, 0, 0), tip = toWorld(frame, x, z);
    return out.set(tip.x - origin.x, y, tip.y - origin.y);
}

/** The world's (x, z) in a frame. */
export function toLocal(frame: Frame, x: number, z: number, out = new THREE.Vector2()): THREE.Vector2 {
    const angle = angleOf(frame);
    const cos = Math.round(Math.cos(angle)), sin = Math.round(Math.sin(angle));
    const dx = x - frame.x, dz = z - frame.z;
    return out.set(dx * cos - dz * sin, dx * sin + dz * cos);
}

/** The next wing's frame: its way in is this wing's way out, a quarter turn on. */
export function nextFrame(frame: Frame, length: number): Frame {
    const origin = toWorld(frame, HALF, length - HALF);
    return { x: origin.x, z: origin.y, turns: (frame.turns + 1) % 4, y: frame.y };
}

/**
 * How a room's way out leads on: 'right' (the +x wall at the far end: DOOR), 'left' (the -x wall at the near end, mirrored:
 * z LEFT_DOOR), or straight on through the end wall ({ end: x }: the doorway's middle across x, DOOR wide). Only a safe room
 * turns (the rule: a room ends opposite where it starts; the way changes direction only where you're safe).
 */
export type Exit = 'right' | 'left' | { end: number };
/** The left turn's doorway along z (its next room's way in lands at ENTRY_X, as a right turn's does). */
export const LEFT_DOOR = { from: HALF + ENTRY_X - (DOOR.from - DOOR.to) / 2, to: HALF + ENTRY_X + (DOOR.from - DOOR.to) / 2 };

/** The frame after a room `length` long leaving by `exit`, its floor at `y`. */
export function frameAfter(frame: Frame, length: number, exit: Exit, y: number): Frame {
    if (exit === 'right') return { ...nextFrame(frame, length), y };
    if (exit === 'left') {
        const origin = toWorld(frame, -HALF, HALF);
        return { x: origin.x, z: origin.y, turns: (frame.turns + 3) % 4, y };
    }
    const origin = toWorld(frame, 0, length);
    return { x: origin.x, z: origin.y, turns: frame.turns, y };
}

/** A wing's floor in the world (its inside). */
export function wingRect(frame: Frame, length: number): THREE.Box2 {
    return new THREE.Box2().setFromPoints([toWorld(frame, -HALF, 0), toWorld(frame, HALF, length)]);
}

/** A spot on the way (world): its footprint, its top (or how the top goes: a ramp, a moving platform). */
export interface RouteStep {
    min: THREE.Vector2;
    max: THREE.Vector2;
    top: number;
    topAt?: (x: number, z: number) => number;
    moving?: MovingPlatform;
    /** The wing it's in (0: the hub). */
    wing: number;
    /** Its lava's height (world) under it. */
    lava?: number;
}

/** A step's footprint now (a moving one's goes with it). */
export function footprint(step: RouteStep): { min: THREE.Vector2; max: THREE.Vector2 } {
    if (!step.moving) return step;
    const { min, max } = step.moving.collider;
    return { min: new THREE.Vector2(min.x, min.z), max: new THREE.Vector2(max.x, max.z) };
}

/** A step's top at (x, z), now. */
export function topOf(step: RouteStep, x: number, z: number): number {
    if (step.moving) return step.moving.collider.max.y;
    return step.topAt ? step.topAt(x, z) : step.top;
}

/** Where on `from` (its footprint, `margin` in from the edges) the way toward `to` leaves it. */
function edge(from: RouteStep, to: THREE.Vector2, margin: number): THREE.Vector2 {
    const { min, max } = footprint(from);
    const lo = new THREE.Vector2(Math.min(min.x + margin, (min.x + max.x) / 2), Math.min(min.y + margin, (min.y + max.y) / 2));
    const hi = new THREE.Vector2(Math.max(max.x - margin, (min.x + max.x) / 2), Math.max(max.y - margin, (min.y + max.y) / 2));
    const centre = new THREE.Vector2().addVectors(min, max).multiplyScalar(0.5);
    const direction = to.clone().sub(centre);
    let t = 1;
    if (direction.x > 1e-6) t = Math.min(t, (hi.x - centre.x) / direction.x);
    if (direction.x < -1e-6) t = Math.min(t, (lo.x - centre.x) / direction.x);
    if (direction.y > 1e-6) t = Math.min(t, (hi.y - centre.y) / direction.y);
    if (direction.y < -1e-6) t = Math.min(t, (lo.y - centre.y) / direction.y);
    return centre.addScaledVector(direction, Math.max(0, t));
}

export function centreOf(step: RouteStep): THREE.Vector2 {
    const { min, max } = footprint(step);
    return new THREE.Vector2().addVectors(min, max).multiplyScalar(0.5);
}

/** From step `a` to step `b`: where you leave `a`, where you land on `b` (both with their tops), and the gap between. */
export function hop(a: RouteStep, b: RouteStep, margin = 0.3): { from: THREE.Vector3; to: THREE.Vector3; gap: number } {
    const exit = edge(a, centreOf(b), margin);
    const entry = edge(b, centreOf(a), margin);
    const rawExit = edge(a, centreOf(b), 0);
    const rawEntry = edge(b, centreOf(a), 0);
    return {
        from: new THREE.Vector3(exit.x, topOf(a, exit.x, exit.y), exit.y),
        to: new THREE.Vector3(entry.x, topOf(b, entry.x, entry.y), entry.y),
        gap: rawExit.distanceTo(rawEntry),
    };
}

/** A wing's way-out door: its mesh, its collider, and (world) how far it slides to open (into the wall beside it). */
export interface Door { mesh: THREE.Object3D; collider: Collider; slide?: THREE.Vector3 }

/** Where the coins, gems and grabbable edges go as the wings are built (world). */
export interface WingSink {
    route: RouteStep[];
    coins: [number, number, number][];
    gems: [number, number, number][];
    climbable: Collider[];
}

/** Lays a wing out in its own frame (see the top), into the course's Parkour kit. */
export class WingKit {
    /** Seen-only things in the wing's own frame (slabs, rails, legs...). */
    public readonly group = new THREE.Group();
    private readonly angle: number;
    private readonly odd: boolean;
    /** The frame's floor height (world): every y here is up from it. */
    public readonly base: number;
    public static readonly FLOAT = 0.95;
    /** The toy blocks laid (their colliders), and where this wing's steps of the way and gems start in the sink. */
    private readonly toys: Collider[] = [];
    private readonly firstStep: number;
    private readonly firstGem: number;
    /** This wing's look (its walls' pattern and colours): WallThemes. */
    public readonly theme: WallTheme;
    /** The way out the walls were built with (exitDoor fills it). */
    private exit: Exit = 'right';
    /** The floor's top at the way out (frame): the door stands on it (the run's last top, the safe room's landing). */
    public sill = 0;

    public constructor(public readonly kit: Parkour, public readonly frame: Frame, private readonly models: Record<string, THREE.Object3D>,
        public readonly sink: WingSink, public readonly wing: number) {
        this.angle = angleOf(frame);
        this.odd = frame.turns % 2 === 1;
        this.base = frame.y ?? 0;
        this.theme = themeOf(wing - 1);
        this.firstStep = sink.route.length;
        this.firstGem = sink.gems.length;
        this.group.position.set(frame.x, this.base, frame.z);
        this.group.rotation.y = this.angle;
        kit.group.add(this.group);
    }

    public world(x: number, y: number, z: number): THREE.Vector3 {
        const at = toWorld(this.frame, x, z);
        return new THREE.Vector3(at.x, y + this.base, at.y);
    }

    public local(x: number, z: number): THREE.Vector2 { return toLocal(this.frame, x, z); }

    /** A heading in the frame (0: along +z, the way through) in the world's. */
    public heading(local = 0): number { return this.angle + local; }

    public model(name: string): THREE.Object3D {
        const found = this.models[name];
        if (!found) throw new Error(`House model missing: ${name} (run node games/lava/tools/bake-house.mjs)`);
        return found;
    }

    /** A box: (x, z) its middle, `width` across x, `depth` along z, `height` up from `base`. */
    public block(x: number, z: number, width: number, depth: number, height: number, color: string, base = 0, ledge = false): Collider {
        const at = toWorld(this.frame, x, z);
        const [w, d] = this.odd ? [depth, width] : [width, depth];
        const collider = this.kit.block(at.x, at.y, w, d, height, color, base + this.base, ledge);
        this.jitter(this.last(), true);
        return collider;
    }

    private last(): THREE.Object3D { return this.kit.group.children[this.kit.group.children.length - 1]; }

    /**
     * A box's mesh made a few millimetres bigger, by a different bit each way (seen only; the collider's as laid out):
     * walls, floors and blocks that meet or overlap never share a face, so they don't flicker (z-fighting).
     */
    private jitter(mesh: THREE.Object3D, unit: boolean): void {
        const grow = () => 0.004 + Math.random() * 0.012;
        if (unit) mesh.scale.set(mesh.scale.x + grow(), mesh.scale.y + grow(), mesh.scale.z + grow());
        else {
            const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
            mesh.scale.set(1 + grow() / Math.max(size.x, 0.01), 1 + grow() / Math.max(size.y, 0.01), 1 + grow() / Math.max(size.z, 0.01));
        }
        mesh.position.y += (Math.random() - 0.5) * 0.004;
    }

    /**
     * A floor from the way in: `width` across at `x`, `depth` along from z 0, its top `top`. The wall before stands in the
     * first WALL of this wing (its inner face on z 0): the floor starts past it, and only the doorway's opening (its
     * middle `entryX`, DOOR wide) gets floor in that first WALL, so no face of it lies on the wall's (which flickers).
     */
    public entryFloor(x: number, width: number, depth: number, top: number, entryX: number, color = COLORS.floor): Collider[] {
        const colliders = [this.block(x, (WALL + depth) / 2, width, depth - WALL, top, color)];
        const half = (DOOR.from - DOOR.to) / 2;
        const from = Math.max(x - width / 2, entryX - half), to = Math.min(x + width / 2, entryX + half);
        if (to - from > 0.05) colliders.push(this.block((from + to) / 2, WALL / 2, to - from, WALL, top, color));
        return colliders;
    }

    /** A wall or ceiling piece: casts no shadow (the light's from above). */
    public shell(x: number, z: number, width: number, depth: number, height: number, color: string, base = 0): THREE.Object3D {
        this.block(x, z, width, depth, height, color, base);
        const mesh = this.last();
        mesh.castShadow = false;
        return mesh;
    }

    /** Solid but not seen (under a ramp's slab, a mannequin's body). */
    public hidden(x: number, z: number, width: number, depth: number, height: number, base = 0): Collider {
        const collider = this.block(x, z, width, depth, height, COLORS.floor, base);
        this.last().visible = false;
        return collider;
    }

    /**
     * A toy block (rounded, bright): `top` its height. The tall ones (top 2.5 up) are climbable: their edges are grabbed on
     * a jump. (Hanging off a low one, the feet would be in the lava.)
     */
    public toy(x: number, z: number, width: number, depth: number, top: number, color: string, base = 0): Collider {
        const at = toWorld(this.frame, x, z);
        const [w, d] = this.odd ? [depth, width] : [width, depth];
        const collider = this.kit.rounded(at.x, at.y, w, d, top - base, color, base + this.base, 0.22);
        this.jitter(this.last(), false);
        if (top >= 2.5) this.sink.climbable.push(collider);
        this.toys.push(collider);
        return collider;
    }

    /** A model, solid (`boxes` its own space's solid parts; default its bounds), turned `turns` quarter turns in the frame. */
    public prop(name: string, x: number, y: number, z: number, turns = 0, boxes?: readonly PropBox[]): Collider[] {
        const at = toWorld(this.frame, x, z);
        return this.kit.prop(this.model(name), at.x, y + this.base, at.y, turns + this.frame.turns, boxes);
    }

    /** A model to look at: solid (default) or not. */
    public decor(name: string, x: number, y: number, z: number, turns = 0, solid = true): void {
        if (solid) { this.prop(name, x, y, z, turns); return; }
        const view = this.model(name).clone(true);
        view.position.set(x, y, z);
        view.rotation.y = turns * Math.PI / 2;
        this.group.add(view);
    }

    /** A step of the way over these colliders' footprint (their union), its top `top` (and `topAt`: the frame's heights). */
    public path(colliders: readonly Collider[], top: number, topAt?: (x: number, z: number) => number): RouteStep {
        const base = this.base;
        const min = new THREE.Vector2(Infinity, Infinity), max = new THREE.Vector2(-Infinity, -Infinity);
        for (const collider of colliders) {
            min.min(new THREE.Vector2(collider.min.x, collider.min.z));
            max.max(new THREE.Vector2(collider.max.x, collider.max.z));
        }
        const step: RouteStep = { min, max, top: top + base, topAt: topAt && ((x, z) => topAt(x, z) + base), wing: this.wing, lava: base };
        this.sink.route.push(step);
        return step;
    }

    /** Furniture on the way: placed, and its top a step of the way. */
    public step(name: string, x: number, z: number, top: number, turns = 0, y = 0, boxes?: readonly PropBox[]): RouteStep {
        return this.path(this.prop(name, x, y, z, turns, boxes), top);
    }

    /** A toy block on the way. */
    public hop(x: number, z: number, width: number, depth: number, top: number, color: string): RouteStep {
        return this.path([this.toy(x, z, width, depth, top, color)], top);
    }

    /** `count` steps up along +z from (x, z), each `rise` higher and `run` long: low enough to walk up (0.36 at most). */
    public stairs(x: number, z: number, count: number, width: number, rise: number, run: number, color: string, base = 0): void {
        for (let i = 0; i < count; i++) {
            const top = base + rise * (i + 1);
            this.path([this.block(x, z + run * (i + 0.5), width, run, top, color)], top);
        }
    }

    /** A moving box (`size` in the frame), `path` its middle at a time (in the frame), seen as `model`; a step of the way. */
    public moving(size: THREE.Vector3, path: (time: number, out: THREE.Vector3) => void, model?: THREE.Object3D, turns = 0): MovingPlatform {
        const worldSize = this.odd ? new THREE.Vector3(size.z, size.y, size.x) : size.clone();
        const local = new THREE.Vector3();
        const platform = this.kit.moving(worldSize, TOYS.teal, (time, out) => {
            path(time, local);
            const at = toWorld(this.frame, local.x, local.z);
            out.set(at.x, local.y + this.base, at.y);
        }, model, turns + this.frame.turns);
        this.sink.route.push({ min: new THREE.Vector2(), max: new THREE.Vector2(), top: 0, moving: platform, wing: this.wing, lava: this.base });
        return platform;
    }

    /** A sign facing +z in the frame (turned by `rotation`). */
    public sign(text: string, x: number, y: number, z: number, rotation = 0, width = 2.4): void {
        const at = toWorld(this.frame, x, z);
        this.kit.sign(text, at.x, y + this.base, at.y, rotation + this.angle, width);
    }

    public coin(x: number, y: number, z: number): void {
        const at = this.world(x, y, z);
        this.sink.coins.push([at.x, at.y, at.z]);
    }

    public gem(x: number, y: number, z: number): void {
        const at = this.world(x, y, z);
        this.sink.gems.push([at.x, at.y, at.z]);
    }

    /** Coins standing on a top (a little row along x or z). */
    public cluster(x: number, top: number, z: number, count: number, alongX = true): void {
        for (let i = 0; i < count; i++) {
            const offset = (i - (count - 1) / 2) * 0.6;
            this.coin(x + (alongX ? offset : 0), top + WingKit.FLOAT, z + (alongX ? 0 : offset));
        }
    }

    /**
     * The wing's coins, laid out from what's built (call once it's all laid): a neat grid over every block's top (up to
     * 2 by 2, COIN_LAYOUT.spacing apart, in from the edges) and an arc over every jump along the way, following the jump's
     * curve (up over the higher end). None where there's one (or a gem) already: never two in the same place. Not over
     * floors (big tops), ramps, moving things or climbs, and none within `clear` of these spots (world: a trophy, a pad).
     */
    public autoCoins(keepClear: readonly THREE.Vector3[] = []): void {
        const { spacing, inset, perSide, near, gemNear, arcStep, lift, biggest, clear } = COIN_LAYOUT;
        const gems = this.sink.gems.slice(this.firstGem).map(([x, y, z]) => new THREE.Vector3(x, y, z));
        const placed: THREE.Vector3[] = [];
        const add = (x: number, y: number, z: number) => {
            const at = new THREE.Vector3(x, y, z);
            // (A gem is bigger than a coin: kept further off.)
            if (gems.some(gem => gem.distanceTo(at) < gemNear) || placed.some(other => other.distanceTo(at) < near)) return;
            if (keepClear.some(spot => Math.hypot(spot.x - x, spot.z - z) < clear && Math.abs(spot.y - y) < 2.5)) return;
            placed.push(at);
            this.sink.coins.push([x, y, z]);
        };
        const along = (from: number, to: number) => {
            const count = THREE.MathUtils.clamp(Math.floor((to - from - inset * 2) / spacing) + 1, 1, perSide);
            if (count === 1) return [(from + to) / 2];
            const middle = (from + to) / 2, half = Math.min(spacing * (count - 1), to - from - inset * 2) / 2;
            return Array.from({ length: count }, (_, i) => middle - half + (half * 2 * i) / (count - 1));
        };
        const grid = (minX: number, minZ: number, maxX: number, maxZ: number, top: number) => {
            if ((maxX - minX) * (maxZ - minZ) > biggest) return;
            // (A small or narrow top (a stone, a stair, a beam): one coin, in its middle; a big island: a few.)
            if (Math.min(maxX - minX, maxZ - minZ) < 2.6) { add((minX + maxX) / 2, top + WingKit.FLOAT, (minZ + maxZ) / 2); return; }
            for (const x of along(minX, maxX)) for (const z of along(minZ, maxZ)) add(x, top + WingKit.FLOAT, z);
        };
        const route = this.sink.route.slice(this.firstStep);
        // (The arcs first: the grids fill in round them.)
        for (let i = 1; i < route.length; i++) {
            const a = route[i - 1], b = route[i];
            if (a.moving || b.moving) continue;
            const { from, to, gap } = hop(a, b, 0);
            const rise = to.y - from.y;
            // (Not over a step you walk or hop up (stairs: a coin line on them is enough), nor up a climb.)
            if (gap < 0.4 && Math.abs(rise) <= 0.7 || rise > 1.25) continue;
            const count = THREE.MathUtils.clamp(Math.round(from.distanceTo(to) / arcStep), 2, 5);
            const peak = Math.max(from.y, to.y) + lift;
            for (let k = 1; k <= count; k++) {
                const t = k / (count + 1);
                const base = THREE.MathUtils.lerp(from.y, to.y, t);
                add(THREE.MathUtils.lerp(from.x, to.x, t), base + WingKit.FLOAT + (peak - (from.y + to.y) / 2) * 4 * t * (1 - t),
                    THREE.MathUtils.lerp(from.z, to.z, t));
            }
        }
        for (const step of route) if (!step.moving && !step.topAt) grid(step.min.x, step.min.y, step.max.x, step.max.y, step.top);
        for (const toy of this.toys) grid(toy.min.x, toy.min.z, toy.max.x, toy.max.z, toy.max.y);
    }

    /** Something seen only, placed in the frame. */
    public visual(object: THREE.Object3D): THREE.Object3D {
        this.group.add(object);
        return object;
    }

    /**
     * The wing's walls (a darker panel low down), end wall and ceiling; a way out in the +x wall (DOOR) when `exit`.
     * No wall at the way in (the previous wing's, or the hallway's open end) unless `entry`: a wall there with that gap
     * (along x). `hole`: a gap in the -x wall (along z). An upper floor's walls go all the way down to the ground.
     * `open`: out in the open (the tower's top, the roof): the walls only up to that height (the frame's), no ceiling.
     */
    public walls(length: number, exit: boolean | Exit, _name: string, options: { entry?: WallGap; hole?: WallGap; open?: number } = {}): void {
        const way: Exit | undefined = exit === true ? 'right' : exit === false ? undefined : exit;
        if (way) this.exit = way;
        const top = options.open ?? CEILING_HEIGHT;
        this.wallTop = top;
        const bottom = -Math.min(this.base, WALLS_BELOW);
        // (Every wing after the living room comes in through the wall of the one before (its end or side wall, WALL
        // thick, the first WALL of this one's length): its own walls, wainscot and ceiling start past it, so no two
        // wings' boxes overlap (they'd flicker where they did: z-fighting).)
        const start = this.wing >= 2 ? WALL : 0;
        // (A wall piece from `from` to `to` (along it), `low` to `high` up; across x (the ends) or along z (the sides).)
        const piece = (across: boolean, at: number, from: number, to: number, low: number, high: number) => {
            if (to - from < 0.01 || high - low < 0.01) return;
            const mesh = across ? this.shell((from + to) / 2, at, to - from, WALL, high - low, this.theme.wall, low)
                : this.shell(at, (from + to) / 2, WALL, to - from, high - low, this.theme.wall, low);
            (mesh as THREE.Mesh).material = wallMaterial(this.theme);
        };
        const wall = (across: boolean, at: number, from: number, to: number, gap?: WallGap) => {
            if (!gap) { piece(across, at, from, to, bottom, top); return; }
            piece(across, at, from, gap.from, bottom, top);
            piece(across, at, gap.to, to, bottom, top);
            piece(across, at, gap.from, gap.to, bottom, gap.bottom);
            piece(across, at, gap.from, gap.to, gap.top, top);
        };
        const side = (sign: number, from: number, to: number, gap?: WallGap) => {
            if (to - from < 0.01) return;
            wall(false, sign * (HALF + WALL / 2), from, to, gap);
            // (The wainscot's ends kept off the walls across them.)
            const a = Math.max(from, start) + 0.02, b = to - 0.02;
            if (b - a > 0.05) this.shell(sign * (HALF - 0.02), (a + b) / 2, 0.06, b - a, 1.4, this.theme.wainscot);
        };
        const full = { bottom, top };
        if (way === 'left') {
            side(-1, start, LEFT_DOOR.from);
            side(-1, LEFT_DOOR.to, length);
        } else side(-1, start, length, options.hole);
        if (way === 'right') {
            side(1, start, length - DOOR.from);
            side(1, length - DOOR.to, length);
        } else side(1, start, length);
        const half = (DOOR.from - DOOR.to) / 2;
        wall(true, length + WALL / 2, -HALF - WALL, HALF + WALL,
            typeof way === 'object' ? { from: way.end - half, to: way.end + half, ...full } : undefined);
        if (options.entry) wall(true, -WALL / 2, -HALF - WALL, HALF + WALL, options.entry);
        if (options.open === undefined) this.shell(0, (start + length + WALL) / 2, HALF * 2 + WALL * 2, length + WALL - start, 0.3, this.theme.ceiling, top).name = CEILING;
    }
    /** How high the walls go (the frame's; an open wing's are low). */
    private wallTop = CEILING_HEIGHT;

    /**
     * A door (shut till the next wing's built): `width` across x, `depth` along z, `height` up from `base`; `slide` (frame,
     * x and z) how far it moves to open, into the wall beside it (none: it sinks).
     */
    public door(x: number, z: number, width: number, depth: number, height: number, base = 0, slide?: [number, number]): Door {
        // (The door itself: DOOR_HEIGHT (or the walls' height, if lower), a real door (DoorLook). Only it opens.)
        const high = Math.min(height, DOOR_HEIGHT);
        const collider = this.block(x, z, width, depth, high, COLORS.door, base);
        const mesh = this.last() as THREE.Mesh;
        dressDoor(mesh, false, this.theme.wall);
        // (Over it, up to the top: wall, solid, the room's pattern; it stays.)
        const thinX = width < depth;
        // (Under it, down to the frame's floor: wall too (the doorway's cut the walls' whole height).)
        if (base > 0.05) {
            const below = this.shell(x, z, thinX ? WALL : width, thinX ? depth : WALL, base, this.theme.wall, 0);
            (below as THREE.Mesh).material = wallMaterial(this.theme);
        }
        if (height > high + 0.05) {
            const above = this.shell(x, z, thinX ? WALL : width, thinX ? depth : WALL, height - high, this.theme.wall, base + high);
            (above as THREE.Mesh).material = wallMaterial(this.theme);
        }
        // (A glowing frame round it, both faces: the way on, seen from across the room.)
        if (LAVA_FX.doorGlow) {
            const post = 0.32, out = WALL + 0.16, span = thinX ? depth : width;
            const frame = (along: number, up: number, size: number, tall: number) => {
                // (In the wing's own group: frame coordinates as they are, y up from its floor.)
                const piece = new THREE.Mesh(new THREE.BoxGeometry(thinX ? out : size, tall, thinX ? size : out), doorFrameMaterial());
                piece.position.set(thinX ? x : x + along, base + up + tall / 2, thinX ? z + along : z);
                this.visual(piece);
            };
            frame(-span / 2 - post / 2, 0, post, high + post);
            frame(span / 2 + post / 2, 0, post, high + post);
            frame(0, high, span + post * 2, post);
        }
        const to = slide ? this.world(x + slide[0], 0, z + slide[1]).sub(this.world(x, 0, z)) : undefined;
        return { mesh, collider, slide: to };
    }

    /** The way out, shut (until the next wing's built): a door filling it. */
    public exitDoor(length: number): Door {
        const wide = DOOR.from - DOOR.to;
        const exit = this.exit;
        // (Standing on the floor at the way out, up to the walls' top.)
        const base = Math.max(0, Math.min(this.sill, this.wallTop - 2));
        const high = this.wallTop - base;
        // (Each slides along its wall, the way there's the most wall to hide in.)
        if (exit === 'left') return this.door(-HALF - WALL / 2, (LEFT_DOOR.from + LEFT_DOOR.to) / 2, WALL * 0.8, wide, high, base, [0, wide]);
        if (typeof exit === 'object') return this.door(exit.end, length + WALL / 2, wide, WALL * 0.8, high, base, [exit.end > 0 ? -wide : wide, 0]);
        return this.door(HALF + WALL / 2, length - (DOOR.from + DOOR.to) / 2, WALL * 0.8, wide, high, base, [0, -wide]);
    }
}
