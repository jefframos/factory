// RoomJson.ts: builds a room from its data (games/lava/rooms/<id>.json: the room editor's, tools/bake-rooms.mjs's format,
// `version: 1`), through the same WingKit calls the hand-made builders make: what the editor shows is what's played.
// Stairs are built from their blocks (each a step of the way already); a boulder ramp's steps, slab and rails are its
// hidden blocks and visuals, the Boulders over them; a moving block's swing is a sine on its axis.

import * as THREE from 'three';
import type { Collider } from '../../../character/game/Physics';
import { ArrowTraps, type ArrowTrapDef } from '../ArrowTraps';
import { Boulders, type Ramp } from '../Boulders';
import { axes, spinners, stompers, trampolines, type AxeDef, type SpinnerDef, type StomperDef, type TrampolineDef } from '../Traps';
import { entryLanding } from '../../web/public/score.js';
import { DOOR, HALF, TOYS, type Exit, type Hazard, type WingKit, type WingResult } from '../Wing';

type V3 = [number, number, number];
interface Box { x: number; z: number; w: number; d: number }
type Ref = { list: 'toys' | 'blocks' | 'hidden' | 'floors' | 'props'; index: number };
type RouteEntry =
    | ({ kind: 'hop'; top: number; color: string } & Box)
    | { kind: 'path'; top: number; colliders: Ref[] }
    | { kind: 'mover'; index: number }
    | { kind: 'step'; prop: number; top: number };

export type RoomHazard =
    | { kind: 'arrows'; defs: (Omit<ArrowTrapDef, 'back'> & { back: V3 })[] }
    | { kind: 'boulders'; ramp: Ramp; foot: V3 }
    | { kind: 'axes'; defs: AxeDef[] }
    | { kind: 'stompers'; defs: StomperDef[] }
    | { kind: 'trampolines'; defs: TrampolineDef[] }
    | { kind: 'spinners'; defs: SpinnerDef[] };

/** An open room's walls: this far over its highest top (chest high: you see out over them). */
export const PARAPET = 1.1;

export interface RoomData {
    version: number;
    id: string;
    name: string;
    length: number;
    exit?: 'end' | 'right' | 'left' | 'none';
    exitX: number;
    /** The way in's height (where the landing before meets it); default: the first step's top. */
    start?: number;
    /** A run with a detour to its key (the last gem). */
    detour?: string | null;
    spawn: V3;
    heading: number;
    route: RouteEntry[];
    toys: (Box & { top: number; color: string; base?: number })[];
    blocks: (Box & { h: number; color: string; base?: number; ledge?: boolean })[];
    hidden: (Box & { h: number; base?: number })[];
    floors: { x: number; w: number; d: number; top: number; entryX: number; color?: string | null }[];
    props: { name: string; x: number; y: number; z: number; turns?: number; top?: number }[];
    decor: { name: string; x: number; y: number; z: number; turns?: number; solid?: boolean }[];
    movers: { x: number; y: number; z: number; w: number; h: number; d: number; axis: 'x' | 'y' | 'z'; amount: number; speed: number; model?: string | null; turns?: number }[];
    gems: V3[];
    coins: V3[];
    clusters: { x: number; top: number; z: number; count: number; alongX?: boolean }[];
    signs: { text: string; x: number; y: number; z: number; rotation?: number; width?: number }[];
    visuals: { x: number; y: number; z: number; w: number; h: number; d: number; rx?: number; ry?: number; rz?: number; color: string }[];
    hazards: RoomHazard[];
}

/** A room's way out as the house's Exit (none: a wall all round). */
export function roomExit(room: RoomData): Exit | undefined {
    if (room.exit === 'right' || room.exit === 'left') return room.exit;
    if (room.exit === 'none') return undefined;
    return { end: room.exitX };
}

/** The heights the way comes in at and leaves at (the room's frame): its `start` (or first step's top), its last step's. */
export function roomHeights(room: RoomData): { start: number; end: number } {
    const topOf = (entry: RouteEntry | undefined): number => {
        if (!entry) return 0.5;
        if (entry.kind === 'mover') { const m = room.movers[entry.index]; return m ? m.y + m.h / 2 : 0.5; }
        return entry.top;
    };
    return { start: room.start ?? topOf(room.route[0]), end: topOf(room.route.at(-1)) };
}

/** The house models a room uses (loaded before it's built). */
export function roomModels(room: RoomData): string[] {
    const names = new Set<string>([...room.props.map(p => p.name), ...room.decor.map(d => d.name)]);
    for (const mover of room.movers) if (mover.model) names.add(mover.model);
    if (room.hazards.some(h => h.kind === 'arrows')) names.add('arrow_A');
    return [...names];
}

/**
 * `open`: out in the open (the summit: the tower's top): low walls (a parapet over its highest top), no ceiling.
 * `entryX`: where the way in is across x (the corridor before's doorway): a safe platform there if it opens onto lava.
 */
export function build(w: WingKit, room: RoomData, { open = false, entryX }: { open?: boolean; entryX?: number } = {}): WingResult {
    const exit = roomExit(room);
    const highest = Math.max(roomHeights(room).end, ...room.route.map(entry => entry.kind === 'mover' ? 0 : entry.top));
    w.walls(room.length, exit ?? false, room.name, open ? { open: highest + PARAPET } : {});
    // (The way out's door stands on the last top (the corridor's floor beyond).)
    w.sill = roomHeights(room).end;
    // (Everything a step of the way can stand on, first: the steps find them by list and index.)
    const toys = room.toys.map(t => [w.toy(t.x, t.z, t.w, t.d, t.top, t.color, t.base ?? 0)]);
    const blocks = room.blocks.map(b => [w.block(b.x, b.z, b.w, b.d, b.h, b.color, b.base ?? 0, b.ledge ?? false)]);
    const hidden = room.hidden.map(b => [w.hidden(b.x, b.z, b.w, b.d, b.h, b.base ?? 0)]);
    const floors = room.floors.map(f => w.entryFloor(f.x, f.w, f.d, f.top, f.entryX, f.color ?? undefined));
    // (Furniture: a step of the way (its `top`) is built by its route entry; the rest here.)
    // (Nothing in front of the way out's door: a picture or a lamp there (laid out before the doors were big) is left out.)
    const inDoorway = (x: number, z: number) => typeof exit === 'object'
        ? Math.abs(x - exit.end) < (DOOR.from - DOOR.to) / 2 + 1 && z > room.length - 1.6
        : exit === 'right' && x > HALF - 1.6 && z > room.length - DOOR.from - 1 && z < room.length - DOOR.to + 1;
    const props: Collider[][] = room.props.map(p => p.top === undefined && !inDoorway(p.x, p.z) ? w.prop(p.name, p.x, p.y, p.z, p.turns ?? 0) : []);
    const lists = { toys, blocks, hidden, floors, props };
    const built = new Set<number>();
    const mover = (index: number) => {
        const m = room.movers[index];
        if (!m || built.has(index)) return;
        built.add(index);
        w.moving(new THREE.Vector3(m.w, m.h, m.d), (t, out) => {
            const swing = Math.sin(t * m.speed) * m.amount;
            out.set(m.x + (m.axis === 'x' ? swing : 0), m.y + (m.axis === 'y' ? swing : 0), m.z + (m.axis === 'z' ? swing : 0));
        }, m.model ? w.model(m.model) : undefined, m.turns ?? 0);
    };
    // (In through the door onto something safe: the way's first step, if nothing stands there.)
    const landing = entryX === undefined ? undefined : entryLanding(room, entryX);
    if (landing) w.hop(landing.x, landing.z, landing.w, landing.d, landing.top, TOYS.teal);
    for (const entry of room.route) {
        if (entry.kind === 'hop') w.hop(entry.x, entry.z, entry.w, entry.d, entry.top, entry.color);
        else if (entry.kind === 'mover') mover(entry.index);
        else if (entry.kind === 'step') {
            const p = room.props[entry.prop];
            if (p) w.step(p.name, p.x, p.z, entry.top, p.turns ?? 0, p.y);
        } else {
            const colliders = entry.colliders.flatMap(ref => lists[ref.list]?.[ref.index] ?? []);
            if (!colliders.length) continue;
            // (Over many (a ramp's steps): the height where you are is the top of the one under you.)
            const topAt = colliders.length > 1 ? (x: number, z: number) => {
                const under = colliders.find(c => x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z);
                return (under?.max.y ?? entry.top + w.base) - w.base;
            } : undefined;
            w.path(colliders, entry.top, topAt && ((x, z) => topAt(x, z)));
        }
    }
    room.movers.forEach((_m, index) => mover(index));
    for (const d of room.decor) if (!inDoorway(d.x, d.z)) w.decor(d.name, d.x, d.y, d.z, d.turns ?? 0, d.solid ?? true);
    for (const [x, y, z] of room.gems) w.gem(x, y, z);
    for (const [x, y, z] of room.coins) w.coin(x, y, z);
    for (const c of room.clusters) w.cluster(c.x, c.top, c.z, c.count, c.alongX ?? true);
    for (const s of room.signs) w.sign(s.text, s.x, s.y, s.z, s.rotation ?? 0, s.width ?? 2.4);
    for (const v of room.visuals) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(v.w, v.h, v.d), w.kit.material(v.color));
        mesh.position.set(v.x, v.y, v.z);
        mesh.rotation.set(v.rx ?? 0, v.ry ?? 0, v.rz ?? 0);
        mesh.castShadow = mesh.receiveShadow = true;
        w.visual(mesh);
    }
    const hazards: Hazard[] = [];
    for (const hazard of room.hazards) {
        switch (hazard.kind) {
            case 'arrows':
                hazards.push(new ArrowTraps(w.frame, hazard.defs.map(d => ({ ...d, back: w.world(...d.back) })), w.model('arrow_A')));
                break;
            case 'boulders': hazards.push(new Boulders(hazard.ramp, w.frame, w.world(...hazard.foot))); break;
            case 'axes': hazards.push(axes(w, hazard.defs)); break;
            case 'stompers': hazards.push(stompers(w, hazard.defs)); break;
            case 'trampolines': hazards.push(trampolines(w, hazard.defs)); break;
            case 'spinners': hazards.push(spinners(w, hazard.defs)); break;
        }
    }
    return { spawn: w.world(...room.spawn), heading: w.heading(room.heading), hazards };
}
