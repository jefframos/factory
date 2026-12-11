// LevelGeometry.ts: a scene level's solid shapes as plain boxes, the same for the game (LevelBuilder.ts: meshes and
// colliders) and the level editor (web/public/editor.js imports this file as it is). No THREE, only type imports.
//
// The track (rooms and corridors, LevelTypes' LevelTrack) is solved here: each piece's frame from the one before's way
// out, its floor, walls (cut round its doorways), the stairs up to a raised way out, the threshold under each doorway.
// Where two pieces meet there's one wall: the earlier piece's (its doorway cut once); the later piece builds only what
// of its near wall that one doesn't cover. So doorways always line up and no two walls sit on each other (no
// z-fighting).

import type { RoadKit } from 'core/roads/RoadGrid';
import type { LevelBlock, LevelStairs, LevelTrack, SceneLevel, TrackExit, TrackPiece } from './LevelTypes';

export type Vec3 = [number, number, number];
export type BoxKind = 'block' | 'stair' | 'floor' | 'wall' | 'landing' | 'threshold' | 'ceiling';

/** A solid box (world): what to draw and collide with. `ledge`: grabbable top edges. `source`: what made it (the editor
 * selects that): a block or stairs' index, or a track piece's. */
export interface LevelBox {
    min: Vec3;
    max: Vec3;
    color: string;
    kind: BoxKind;
    ledge: boolean;
    /** Its edges rounded (m), a block's `round`. */
    round?: number;
    source: { list: 'blocks' | 'stairs' | 'track'; index: number };
}

/** A frame: where (x, y, z) and which way (quarter turns: 0 faces +Z, 1 +X, 2 -Z, 3 -X). */
export interface Frame { x: number; y: number; z: number; turns: number }

const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/** A frame's local (x, z) in the world. Local +x is the left (facing along local +z). */
export function toWorld(frame: Frame, x: number, z: number): [number, number] {
    const angle = frame.turns * Math.PI / 2;
    const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));
    return [round(frame.x + x * c + z * s), round(frame.z - x * s + z * c)];
}

/** The world's (x, z) in a frame. */
export function toLocal(frame: Frame, x: number, z: number): [number, number] {
    const angle = frame.turns * Math.PI / 2;
    const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));
    const dx = x - frame.x, dz = z - frame.z;
    return [round(dx * c - dz * s), round(dx * s + dz * c)];
}

/** A box in a frame (x0..x1 across, y0..y1 up from the world, z0..z1 along) in the world. */
function frameBox(frame: Frame, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): { min: Vec3; max: Vec3 } {
    const [ax, az] = toWorld(frame, x0, z0), [bx, bz] = toWorld(frame, x1, z1);
    return { min: [Math.min(ax, bx), y0, Math.min(az, bz)], max: [Math.max(ax, bx), y1, Math.max(az, bz)] };
}

// ---------------------------------------------------------------- blocks, stairs

export function blockBox(block: LevelBlock): { min: Vec3; max: Vec3 } {
    const base = block.base ?? 0;
    return { min: [block.x - block.w / 2, base, block.z - block.d / 2], max: [block.x + block.w / 2, base + block.h, block.z + block.d / 2] };
}

/** Each step of a flight of stairs (solid from its base up). */
export function stairBoxes(stairs: LevelStairs): { min: Vec3; max: Vec3 }[] {
    const frame: Frame = { x: stairs.x, y: 0, z: stairs.z, turns: stairs.turns };
    const base = stairs.base ?? 0;
    const boxes: { min: Vec3; max: Vec3 }[] = [];
    for (let i = 0; i < stairs.count; i++) {
        boxes.push(frameBox(frame, -stairs.width / 2, stairs.width / 2, base, base + stairs.rise * (i + 1), stairs.run * i, stairs.run * (i + 1)));
    }
    return boxes;
}

// ---------------------------------------------------------------- the track

/** A way out, solved: where (world, the doorway's middle at its floor) and which way it faces, the frame a piece built
 * on it starts at, and what it leads to: `child`, the piece built on it; `join`, the piece it opens into (a branch
 * meeting the track again); neither: open. */
export interface SolvedExit {
    index: number;
    side: 'end' | 'left' | 'right';
    at: Vec3;
    turns: number;
    next: Frame;
    child?: string;
    join?: string;
}

export interface SolvedPiece {
    piece: TrackPiece;
    /** The piece it leads on from (its id), and by which way out (none: the track's start). */
    parent?: { id: string; exit: number };
    /** Its frame: origin at the way in (the doorway's middle, on the inside of the near wall), its floor's height. */
    frame: Frame;
    /** Inside it (local): across x0..x1, along 0..length (a fit corridor's: worked out). */
    x0: number;
    x1: number;
    length: number;
    /** Its walls' top (world). */
    top: number;
    /** The way in (world, the doorway's middle at floor level). */
    entry: Vec3;
    /** Its ways out (the first is `piece.exit`, then its branches), solved. */
    exits: SolvedExit[];
    /** The first way out (if it has one) and the frame after it: the plain chain's. */
    exit?: { at: Vec3; turns: number };
    next: Frame;
    /** Its whole footprint with the walls (world): for overlaps, and for picking it in the editor. */
    bounds: { min: Vec3; max: Vec3 };
}

/** Steps no higher than this (the controller walks up 0.36). */
const STEP = 0.3;
const STEP_RUN = 0.6;
const LANDING = 1.4;
const SLAB = 0.3;
/** The most a way out may be short of a piece's wall and still open into it (a short passage built between). */
const JOIN_REACH = 1.5;
/** The most a doorway may be under the floor it opens onto (a step up). */
const STEP_UP = 0.36;

interface Gap { from: number; to: number; bottom: number; top: number }
type Box = { min: Vec3; max: Vec3 };

/** A wall along `alongX` (else along z), `fixed` its thickness across, `from`..`to` along, `bottom`..`top` up, cut
 * round `gaps`, in a frame: its boxes. */
function wall(frame: Frame, alongX: boolean, fixed: [number, number], from: number, to: number, bottom: number, top: number,
    gaps: Gap[], out: Box[]): void {
    const piece = (a: number, b: number, y0: number, y1: number) => {
        if (b - a < 0.005 || y1 - y0 < 0.005) return;
        out.push(alongX ? frameBox(frame, a, b, y0, y1, fixed[0], fixed[1]) : frameBox(frame, fixed[0], fixed[1], y0, y1, a, b));
    };
    let at = from;
    for (const gap of [...gaps].sort((a, b) => a.from - b.from)) {
        const g0 = Math.max(at, gap.from), g1 = Math.min(to, gap.to);
        if (g1 <= g0) continue;
        piece(at, g0, bottom, top);
        piece(g0, g1, bottom, Math.min(top, gap.bottom));
        piece(g0, g1, Math.max(bottom, gap.top), top);
        at = Math.max(at, g1);
    }
    piece(at, to, bottom, top);
}

/** `box` less `hole`: the (up to six) boxes of it outside the hole. */
function subtract(box: Box, hole: Box): Box[] {
    const overlaps = [0, 1, 2].every((k) => Math.min(box.max[k], hole.max[k]) - Math.max(box.min[k], hole.min[k]) > 1e-4);
    if (!overlaps) return [box];
    const out: Box[] = [];
    const rest: Box = { min: [...box.min], max: [...box.max] };
    for (const k of [1, 0, 2]) {
        if (hole.min[k] > rest.min[k]) {
            const below: Box = { min: [...rest.min], max: [...rest.max] };
            below.max[k] = hole.min[k];
            out.push(below);
            rest.min[k] = hole.min[k];
        }
        if (hole.max[k] < rest.max[k]) {
            const above: Box = { min: [...rest.min], max: [...rest.max] };
            above.min[k] = hole.max[k];
            out.push(above);
            rest.max[k] = hole.max[k];
        }
    }
    return out.filter((part) => [0, 1, 2].every((k) => part.max[k] - part.min[k] > 0.005));
}

/** A piece's ways out: its exit, then its branches. */
export function pieceExits(piece: TrackPiece): TrackExit[] {
    return [piece.exit, ...(piece.branches ?? [])];
}

/** Where a way out is (local), clamped so its doorway fits its wall. */
function exitPlace(exit: TrackExit, length: number, x0: number, x1: number, door: number): number {
    if (exit.side === 'end') {
        const middle = (x0 + x1) / 2;
        const room = Math.max(0, (x1 - x0) / 2 - door / 2);
        return Math.min(middle + room, Math.max(middle - room, middle + exit.offset));
    }
    return Math.min(length - door / 2, Math.max(door / 2, exit.offset));
}

/** A piece's inside (world): its floor's slab up to its walls' top. */
function innerBox(p: SolvedPiece): Box {
    return frameBox(p.frame, p.x0, p.x1, p.frame.y - SLAB, p.top, 0, p.length);
}

/** The first piece straight ahead of a frame (along its +z, across `half` either side of its x 0): which, and how far
 * to its inside (its inner wall face). */
function ahead(frame: Frame, half: number, pieces: SolvedPiece[]): { piece: SolvedPiece; distance: number } | undefined {
    let best: { piece: SolvedPiece; distance: number } | undefined;
    for (const other of pieces) {
        const box = innerBox(other);
        const a = toLocal(frame, box.min[0], box.min[2]), b = toLocal(frame, box.max[0], box.max[2]);
        const lx0 = Math.min(a[0], b[0]), lx1 = Math.max(a[0], b[0]), lz0 = Math.min(a[1], b[1]);
        if (lx0 > -half + 0.01 || lx1 < half - 0.01 || lz0 < -0.05) continue;
        if (!best || lz0 < best.distance) best = { piece: other, distance: lz0 };
    }
    return best;
}

/** A piece being built: its walls apart (joins cut doorways in them later), its other boxes, each way out's whole wall. */
interface Built {
    solved: SolvedPiece; index: number; walls: Box[]; exitWalls: Box[][]; wallColor: string; floorColor: string;
    boxes: { kind: BoxKind; color: string; box: Box }[];
}

/**
 * The track: each piece's place, its boxes, and what's wrong (overlapping pieces...). Pieces branch: each leads on from
 * a way out of an earlier one (`from`; default the piece before's first), and a piece may have more ways out than one
 * (`branches`). Branches meet again: a way out with nothing built on it that opens onto another piece's wall (straight
 * ahead, no more than JOIN_REACH short of it) opens into it (a doorway cut, a short passage if there's a gap); a `fit`
 * corridor runs on till it meets the first piece ahead and opens into that.
 */
export function solveTrack(track: LevelTrack): { pieces: SolvedPiece[]; boxes: LevelBox[]; problems: string[] } {
    const problems: string[] = [];
    const t = track.wall.thickness;
    const door = track.door;
    const half = door.width / 2;
    const built: Built[] = [];
    const byId = new Map<string, Built>();

    track.pieces.forEach((piece, index) => {
        // (Which way out of which piece it leads on from.)
        let parent: Built | undefined;
        let exitIndex = 0;
        if (piece.from) {
            parent = byId.get(piece.from.piece);
            exitIndex = piece.from.exit ?? 0;
            if (!parent) problems.push(`${piece.id}: comes from ${piece.from.piece}, which isn't before it in the list`);
        } else if (index > 0) parent = built[index - 1];
        const parentExit = parent?.solved.exits.find((exit) => exit.index === exitIndex);
        if (parent && !parentExit) problems.push(`${piece.id}: ${parent.solved.piece.id} has no way out ${exitIndex + 1}`);
        if (parentExit?.child) problems.push(`${piece.id} and ${parentExit.child} both lead on from ${parent!.solved.piece.id}'s way out ${exitIndex + 1}`);
        else if (parentExit) parentExit.child = piece.id;
        const frame: Frame = parentExit ? { ...parentExit.next } : { ...track.start };

        const w = Math.max(door.width + 0.4, piece.width);
        const entry = Math.min(w / 2 - half, Math.max(-(w / 2 - half), piece.entry));
        const x0 = -entry - w / 2, x1 = -entry + w / 2;
        const y = frame.y;
        // (A fit corridor: its length to the first piece ahead (its far wall against that one's), up to its floor.)
        let length = Math.max(1, piece.length);
        let exits: TrackExit[] = pieceExits(piece);
        if (piece.fit) {
            const target = ahead(frame, half, built.map((b) => b.solved).filter((b) => b !== parent?.solved));
            if (target && target.distance - 2 * t >= 0.5) {
                length = target.distance - 2 * t;
                exits = [{ side: 'end', offset: entry, rise: Math.max(0, target.piece.frame.y - y) }];
            } else {
                problems.push(`${piece.id}: nothing ahead to reach (it reaches only pieces before it in the list)`);
                exits = [piece.exit];
            }
        }
        const rises = exits.map((exit) => (exit.side === 'none' ? 0 : Math.max(0, exit.rise)));
        const height = Math.max(piece.height ?? track.wall.height, ...rises.map((rise) => rise + door.height + 0.5));
        const bottom = y - SLAB, top = y + height;
        const floorColor = piece.floorColor ?? track.floorColor, wallColor = piece.wallColor ?? track.wall.color;
        const boxes: { kind: BoxKind; color: string; box: Box }[] = [];
        const add = (kind: BoxKind, color: string, list: Box[]) => { for (const box of list) boxes.push({ kind, color, box }); };
        if (!piece.noFloor) add('floor', floorColor, [frameBox(frame, x0, x1, bottom, y, 0, length)]);
        if (piece.ceiling) add('ceiling', wallColor, [frameBox(frame, x0 - t, x1 + t, top, top + SLAB, -t, length + t)]);

        // (Each way out: its doorway in its wall, the stairs up to it, its threshold, the frame after it.)
        const gaps: Record<'end' | 'left' | 'right', Gap[]> = { end: [], left: [], right: [] };
        const solvedExits: SolvedExit[] = [];
        const exitWalls: Box[][] = [];
        exits.forEach((exit, k) => {
            if (exit.side === 'none') return;
            const side = exit.side;
            const rise = rises[k];
            const along = exitPlace(exit, length, x0, x1, door.width);
            gaps[side].push({ from: along - half, to: along + half, bottom: y + rise, top: y + rise + door.height });
            const count = Math.ceil(rise / STEP - 1e-6);
            const stepTop = (i: number) => y + rise * (i + 1) / (count + 1);
            const stairs: Box[] = [], landing: Box[] = [], exitWall: Box[] = [];
            let next: Frame, at: Vec3;
            if (side === 'end') {
                const band = Math.min(door.width + 0.6, w);
                const sx0 = Math.max(x0, along - band / 2), sx1 = Math.min(x1, sx0 + band);
                if (count > 0) {
                    const run = Math.max(0.25, Math.min(STEP_RUN, (length - LANDING - 0.4) / count));
                    landing.push(frameBox(frame, sx0, sx1, y, y + rise, length - LANDING, length));
                    for (let i = 0; i < count; i++) {
                        stairs.push(frameBox(frame, sx0, sx1, y, stepTop(i), length - LANDING - (count - i) * run, length - LANDING - (count - i - 1) * run));
                    }
                }
                add('threshold', floorColor, [frameBox(frame, along - half, along + half, y + rise - SLAB, y + rise, length, length + t)]);
                wall(frame, true, [length, length + t], x0 - t, x1 + t, bottom, top, [], exitWall);
                const [nx, nz] = toWorld(frame, along, length + t);
                next = { x: nx, y: y + rise, z: nz, turns: frame.turns };
                const [ex, ez] = toWorld(frame, along, length);
                at = [ex, y + rise, ez];
            } else {
                const sign = side === 'left' ? 1 : -1;
                const wallX = side === 'left' ? x1 : x0;
                const depth = Math.min(door.width + 0.6, w);
                const [ax, bx] = side === 'left' ? [wallX - depth, wallX] : [wallX, wallX + depth];
                if (count > 0) {
                    const lz0 = Math.max(0, along - half - 0.3), lz1 = Math.min(length, along + half + 0.3);
                    landing.push(frameBox(frame, ax, bx, y, y + rise, lz0, lz1));
                    const before = lz0, after = length - lz1;
                    const run = Math.max(0.25, Math.min(STEP_RUN, (Math.max(before, after) - 0.4) / count));
                    const back = before >= after;
                    for (let i = 0; i < count; i++) {
                        const far = (count - i) * run, near = (count - i - 1) * run;
                        stairs.push(back ? frameBox(frame, ax, bx, y, stepTop(i), lz0 - far, lz0 - near)
                            : frameBox(frame, ax, bx, y, stepTop(i), lz1 + near, lz1 + far));
                    }
                }
                const outside: [number, number] = side === 'left' ? [x1, x1 + t] : [x0 - t, x0];
                add('threshold', floorColor, [frameBox(frame, outside[0], outside[1], y + rise - SLAB, y + rise, along - half, along + half)]);
                wall(frame, false, outside, 0, length, bottom, top, [], exitWall);
                const [nx, nz] = toWorld(frame, wallX + sign * t, along);
                next = { x: nx, y: y + rise, z: nz, turns: (frame.turns + (side === 'left' ? 1 : 3)) % 4 };
                const [ex, ez] = toWorld(frame, wallX, along);
                at = [ex, y + rise, ez];
            }
            add('stair', track.stairColor, stairs);
            add('landing', track.stairColor, landing);
            solvedExits.push({ index: k, side, at, turns: next.turns, next });
            exitWalls[k] = exitWall;
        });

        // (The walls, cut round the doorways.)
        const walls: Box[] = [];
        wall(frame, false, [x1, x1 + t], 0, length, bottom, top, gaps.left, walls);
        wall(frame, false, [x0 - t, x0], 0, length, bottom, top, gaps.right, walls);
        wall(frame, true, [length, length + t], x0 - t, x1 + t, bottom, top, gaps.end, walls);
        // (The near wall: the first piece's own, its doorway open to the world; later ones only round the walls they came
        // through (the piece before's way out's wall, and the corners by it).)
        const entryGap: Gap = { from: -half, to: half, bottom: y, top: y + door.height };
        if (!parent || !parentExit) wall(frame, true, [-t, 0], x0 - t, x1 + t, bottom, top, [entryGap], walls);
        else {
            const before = [...(parent.exitWalls[exitIndex] ?? []), ...parent.walls];
            const spans = before.map((box) => {
                const a = toLocal(frame, box.min[0], box.min[2]), b = toLocal(frame, box.max[0], box.max[2]);
                const z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
                return { from: Math.min(a[0], b[0]), to: Math.max(a[0], b[0]), bottom: box.min[1], top: box.max[1], on: Math.min(z1, 0) - Math.max(z0, -t) > 0.01 };
            }).filter((span) => span.on);
            const covered = spans.length ? { from: Math.min(...spans.map(s => s.from)), to: Math.max(...spans.map(s => s.to)) } : undefined;
            const low = covered ? Math.min(...spans.map(s => s.bottom)) : 0, high = covered ? Math.max(...spans.map(s => s.top)) : 0;
            wall(frame, true, [-t, 0], x0 - t, x1 + t, bottom, top, covered ? [{ ...covered, bottom: low, top: high }] : [], walls);
        }

        const [ix, iz] = toWorld(frame, 0, 0);
        const first = solvedExits.find((exit) => exit.index === 0);
        const solved: SolvedPiece = {
            piece, parent: parent && parentExit ? { id: parent.solved.piece.id, exit: exitIndex } : undefined,
            frame: { ...frame }, x0, x1, length, top, entry: [ix, y, iz], exits: solvedExits,
            exit: first && { at: first.at, turns: first.turns }, next: first?.next ?? { ...frame },
            bounds: frameBox(frame, x0 - t, x1 + t, bottom, top, -t, length + t),
        };
        const item: Built = { solved, index, walls, exitWalls, wallColor, floorColor, boxes };
        built.push(item);
        if (byId.has(piece.id)) problems.push(`Two pieces are called ${piece.id}`);
        byId.set(piece.id, item);
    });

    // (Branches meeting again: each open way out straight onto another piece's wall opens into it.)
    const extra: LevelBox[] = [];
    for (const item of built) {
        for (const exit of item.solved.exits) {
            if (exit.child) continue;
            const found = ahead(exit.next, half, built.map((b) => b.solved).filter((b) => b !== item.solved));
            if (!found || found.distance > t + JOIN_REACH) continue;
            const target = byId.get(found.piece.piece.id)!;
            exit.join = found.piece.piece.id;
            const n = exit.next, d = found.distance;
            const floorY = found.piece.frame.y, doorY = exit.at[1];
            if (floorY - doorY > STEP_UP) {
                problems.push(`${item.solved.piece.id} opens into ${exit.join} ${Math.round((floorY - doorY) * 100) / 100} m under its floor: raise that way out`);
            }
            const holeBottom = Math.max(doorY, floorY), holeTop = holeBottom + door.height;
            // (The walls overlap (pieces back to back): the target's gives way to the way out's wall.)
            let walls = target.walls;
            if (d < t - 0.02) for (const box of item.exitWalls[exit.index] ?? []) walls = walls.flatMap((part) => subtract(part, box));
            // (The doorway through its wall.)
            const hole = frameBox(n, -half, half, holeBottom, holeTop, Math.min(-t, d - t) - 0.01, d + 0.01);
            walls = walls.flatMap((part) => subtract(part, hole));
            target.walls = walls;
            // (A gap between the two walls: a short passage, its floor and sides.)
            const gap = d - t;
            if (gap > 0.02) {
                const source = { list: 'track' as const, index: item.index };
                const passage = (box: Box, kind: BoxKind, color: string) => extra.push({ ...box, kind, color, ledge: false, source });
                passage(frameBox(n, -half, half, doorY - SLAB, doorY, 0, gap), 'threshold', item.floorColor);
                const jambTop = Math.min(item.solved.top, found.piece.top);
                passage(frameBox(n, -half - t, -half, doorY - SLAB, jambTop, 0, gap), 'wall', item.wallColor);
                passage(frameBox(n, half, half + t, doorY - SLAB, jambTop, 0, gap), 'wall', item.wallColor);
                passage(frameBox(n, -half, half, doorY + door.height, jambTop, 0, gap), 'wall', item.wallColor);
            }
        }
    }

    // (Pieces side by side (no doorway between): one wall where theirs would sit on each other, the earlier piece's.)
    for (let j = 1; j < built.length; j++) {
        const earlier = built.slice(0, j).flatMap((item) => item.walls);
        let walls = built[j].walls;
        for (const box of earlier) walls = walls.flatMap((part) => subtract(part, box));
        built[j].walls = walls;
    }

    const boxes: LevelBox[] = [];
    for (const item of built) {
        const source = { list: 'track' as const, index: item.index };
        for (const { kind, color, box } of item.boxes) {
            boxes.push({ ...box, kind, color, ledge: kind === 'stair' || kind === 'landing', source });
        }
        for (const box of item.walls) boxes.push({ ...box, kind: 'wall', color: item.wallColor, ledge: false, source });
    }
    boxes.push(...extra);

    // (Pieces mustn't overlap (the ones joined by a doorway share a wall: not counted).)
    const pieces = built.map((item) => item.solved);
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
        const a = innerBox(pieces[i]), b = innerBox(pieces[j]);
        const over = [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.05);
        if (over) problems.push(`${pieces[i].piece.id} and ${pieces[j].piece.id} overlap`);
    }
    return { pieces, boxes, problems };
}

// ---------------------------------------------------------------- everything

/** Every solid box in a level: its blocks, stairs and track. */
export function levelBoxes(level: SceneLevel): { boxes: LevelBox[]; track?: ReturnType<typeof solveTrack> } {
    const boxes: LevelBox[] = [];
    level.blocks.forEach((block, index) => boxes.push({ ...blockBox(block), color: block.color, kind: 'block', ledge: block.ledge !== false,
        ...(block.round ? { round: block.round } : {}),
        source: { list: 'blocks', index } }));
    level.stairs.forEach((stairs, index) => {
        for (const box of stairBoxes(stairs)) boxes.push({ ...box, color: stairs.color, kind: 'stair', ledge: true, source: { list: 'stairs', index } });
    });
    const track = level.track && level.track.pieces.length ? solveTrack(level.track) : undefined;
    if (track) boxes.push(...track.boxes);
    return { boxes, track };
}

/** A new track piece's defaults. */
export function newPiece(kind: TrackPiece['kind'], id: string): TrackPiece {
    return kind === 'room'
        ? { id, kind, width: 10, length: 12, entry: 0, exit: { side: 'end', offset: 0, rise: 0 } }
        : { id, kind, width: 3.2, length: 8, entry: 0, exit: { side: 'end', offset: 0, rise: 0 } };
}

/** The road kit (core/roads/RoadGrid's RoadKit): the town pieces (mow's), in assets/models/roads/. */
export const ROAD_KIT: RoadKit & { elevation: number } = {
    tile: 15,
    // (The tiles are 0.2 thick round their middle: sunk so their top is just over the ground.)
    elevation: -0.07,
    pieces: [
        { open: ['n', 'e', 's', 'w'], models: ['city2-road-012'] },
        { open: ['n', 's', 'w'], models: ['city2-road-011'] },
        { open: ['n', 's'], models: ['city2-road-009'] },
        { open: ['n', 'w'], models: ['city2-road-013'] },
        { open: ['s'], models: ['city2-road-025'] },
    ],
};
