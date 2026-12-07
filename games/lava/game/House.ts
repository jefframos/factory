// House.ts
//
// The house the floor-is-lava course runs through, furnished with library3d's KayKit bits (tools/bake-house.mjs): the
// hallway at the start (the safe floor, the wardrobe), then the runs (long lava rooms, each left through its end wall,
// straight on) with a safe room after each (a trophy, a checkpoint, stairs up: the way turns only there). Round a closed
// courtyard and climbing: the living room, the kitchen, the bedroom with its arrow gallery, the playroom with its boulder
// ramp; up the big stairs, the attic, the tower with the summit, and the sky hub. Only the hallway and the first room are
// built at the start; each next one (its code, its models) is loaded when you get into the one before it (LavaCourse).

import * as THREE from 'three';
import { loader } from '../../character/packs/runtime';
import { COLORS, CEILING, CEILING_HEIGHT, HALF, TOYS, WALL, frameAfter, wingRect, type Exit, type Frame, type WingKit, type WingResult } from './Wing';
import { SAFE_LENGTH, type SafeRoomDef } from './wings/SafeRoomDef';
import { SKY_FLOOR } from './wings/SkyHub';
import { CHUNKS } from './chunks';

const urls = import.meta.glob<string>('../assets/models/house/*.glb', { query: '?url', import: 'default' });
const cache = new Map<string, Promise<THREE.Object3D>>();

/** These house models (by name: the GLB's file name), each loaded once. */
export async function loadModels(names: readonly string[]): Promise<Record<string, THREE.Object3D>> {
    const entries = await Promise.all(names.map(async (name) => {
        let model = cache.get(name);
        if (!model) {
            const url = urls[`../assets/models/house/${name}.glb`];
            if (!url) throw new Error(`House model missing: ${name} (run node games/lava/tools/bake-house.mjs)`);
            model = url().then(async (href) => (await loader.loadAsync(href)).scene);
            cache.set(name, model);
        }
        return [name, await model] as const;
    }));
    return Object.fromEntries(entries);
}

/** A wing (a room): its name, length (metres), the models it uses and its builder (loaded when it's wanted); `y` its
 * floor's height (its lava's, world); `exit` how the next one leads on from it (Wing's Exit); `safe`: a safe room (its
 * trophy, a checkpoint). `frame` overrides its place (default: from the room before's by that one's exit). */
export interface WingDef {
    name: string;
    length: number;
    models: readonly string[];
    load(): Promise<{ build(kit: WingKit): WingResult }>;
    y: number;
    exit: Exit;
    safe?: boolean;
    frame?(previous: Frame): Frame;
}

/** Where each run's way out is across its end wall (x, the doorway's middle; DOOR wide): where its last top is. */
export const EXITS = { living: 3.65, kitchen: 4.75, bedroom: 5.5, playroom: 3.8, attic: 5.5, tower: -1.2 };
const LIVING_EXIT = EXITS.living, KITCHEN_EXIT = EXITS.kitchen, BEDROOM_EXIT = EXITS.bedroom, PLAYROOM_EXIT = EXITS.playroom,
    ATTIC_EXIT = EXITS.attic, TOWER_EXIT = EXITS.tower;

/** How far each safe room after a generated run climbs. */
const CHUNK_RISE = 2;

const SAFE_MODELS = ['rug_rectangle_A', 'lamp_standing', 'pictureframe_large_A'];
/** A safe room (SafeRoom.ts) at floor height `y`: its floor `floor` up (the room before's last top), stairs `rise` up. */
function safe(y: number, def: SafeRoomDef): WingDef {
    return { name: 'SAFE ROOM', length: SAFE_LENGTH, models: SAFE_MODELS, y, exit: def.turn === 'none' ? 'right' : def.turn === 'straight' ? { end: 0 } : def.turn, safe: true,
        load: async () => { const room = await import('./wings/SafeRoom'); return { build: kit => room.build(kit, def) }; } };
}

/**
 * The rooms in order. Each run ends opposite where it starts (out through its end wall, `exit: { end: x }`); the way only
 * turns in a safe room (an L). Heights: each room's floor (`y`) is set so its way in meets the room before's way out:
 * a safe room's floor is the run before's last top, its stairs climb, and the next run's floor is the landing less the
 * height that run starts at (living 0.5, kitchen 1, bedroom 3, playroom 4.8, attic 0.5, tower 4.4).
 */
export const WINGS: readonly WingDef[] = [
    { name: 'LIVING ROOM', length: 26, y: 0, exit: { end: LIVING_EXIT }, load: () => import('./wings/Living'),
        models: ['couch', 'table_low', 'armchair', 'cabinet_medium', 'cabinet_medium_decorated', 'table_small', 'lamp_standing',
            'pictureframe_large_A', 'cactus_medium_A'] },
    safe(0, { entryX: LIVING_EXIT, floor: 1, rise: 2, turn: 'right' }),
    { name: 'KITCHEN', length: 26, y: 2, exit: { end: KITCHEN_EXIT }, load: () => import('./wings/Kitchen'),
        models: ['kitchencounter_straight_A', 'kitchencounter_sink', 'stove_multi_countertop', 'pan_A', 'fridge_A', 'lamp_standing',
            'pictureframe_large_A'] },
    safe(2, { entryX: KITCHEN_EXIT, floor: 3, rise: 2, turn: 'right' }),
    { name: 'BEDROOM', length: 42.3, y: 4, exit: { end: BEDROOM_EXIT }, load: () => import('./wings/Bedroom'),
        models: ['bed_double_A', 'bed_single_A', 'cabinet_small', 'desk', 'crate', 'lamp_standing', 'book_set', 'arrow_A',
            'pictureframe_large_A'] },
    safe(4, { entryX: BEDROOM_EXIT, floor: 4.8, rise: 2, turn: 'right' }),
    { name: 'PLAYROOM', length: 36, y: 6, exit: { end: PLAYROOM_EXIT }, load: () => import('./wings/Playroom'),
        models: ['lamp_standing', 'pictureframe_large_A'] },
    // (Up the big stairs, and round to the left: upstairs.)
    safe(6, { entryX: PLAYROOM_EXIT, floor: 5.5, rise: 3, turn: 'left' }),
    { name: 'ATTIC', length: 30, y: 14, exit: { end: ATTIC_EXIT }, load: () => import('./wings/Attic'),
        models: ['crate', 'lamp_standing', 'pictureframe_large_A'] },
    safe(14, { entryX: ATTIC_EXIT, floor: 4.4, rise: 2, turn: 'right' }),
    { name: 'TOWER', length: 34, y: 16, exit: { end: TOWER_EXIT }, load: () => import('./wings/Tower'),
        models: ['arrow_A', 'crate', 'lamp_standing', 'pictureframe_large_A'] },
    // (Straight on out of the tower's end, level with its summit: the second hub, a save point, the gold trophy. On out
    // of its left wall: the generated runs.)
    { name: 'SKY HUB', length: 20, y: 16, exit: 'left', safe: true, load: () => import('./wings/SkyHub'),
        models: ['rug_rectangle_A', 'armchair', 'table_low', 'lamp_standing', 'cactus_medium_A', 'pictureframe_large_A'] },
    ...chunkRooms(16 + SKY_FLOOR),
];

/**
 * The generated runs (game/chunks.ts, tools/gen-chunks.mjs), easy to hard, each into a safe room (stairs CHUNK_RISE up)
 * turning right, left, right... (a zigzag out away from the house: never back over it); the last safe room the end.
 * `from`: the sky hub's floor (world).
 */
function chunkRooms(from: number): WingDef[] {
    const rooms: WingDef[] = [];
    let landing = from;
    CHUNKS.forEach((chunk, i) => {
        const y = landing - chunk.start;
        rooms.push({ name: chunk.name, length: chunk.length, y, exit: { end: chunk.exitX }, models: ['lamp_standing', 'pictureframe_large_A'],
            load: async () => { const room = await import('./wings/Chunk'); return { build: kit => room.build(kit, chunk) }; } });
        const turn = i === CHUNKS.length - 1 ? 'none' : i % 2 === 0 ? 'right' : 'left';
        rooms.push(safe(y, { entryX: chunk.exitX, floor: chunk.end, rise: CHUNK_RISE, turn }));
        landing = y + chunk.end + CHUNK_RISE;
    });
    return rooms;
}

/** Each wing's place: the first runs on from the hallway (+Z), each next one on from the one before by its exit. */
export const FRAMES: readonly Frame[] = WINGS.reduce<Frame[]>((frames, _wing, i) => {
    const def = WINGS[i];
    frames.push(i === 0 ? { x: 0, z: 0, turns: 0, y: def.y }
        : def.frame ? def.frame(frames[i - 1]) : frameAfter(frames[i - 1], WINGS[i - 1].length, WINGS[i - 1].exit, def.y));
    return frames;
}, []);

/** The checkpoints with a trophy (the safe rooms), in order: a wing's index to its trophy's number (1 to STAGES). */
export const TROPHY_NUMBER: readonly number[] = WINGS.map((wing, i) => wing.safe ? WINGS.slice(0, i + 1).filter(w => w.safe).length : 0);
export const STAGES = WINGS.filter(wing => wing.safe).length;
/** The sky hub's trophy's number: the gold one (the summit's). */
export const SUMMIT_TROPHY = TROPHY_NUMBER[WINGS.findIndex(wing => wing.name === 'SKY HUB')];



/**
 * The hub (safe floor), three parts (floor rectangles), every floor's top at `top`:
 *  - the front: across the way into the living room (it opens off its middle), where you start;
 *  - the shop hall: deep, back off its left end (the cosmetics' stands in the front's left, the wardrobe and the hats
 *    down the hall, the dearest hats along its back wall: well away from the start's camera);
 *  - the portal hall: forward off its right end, into the courtyard (the teleporters down both its sides).
 * (It can't go deeper in the middle: the playroom runs behind it.)
 */
export const HUB = { back: -15.85, top: 0.5, left: -56, right: 30, shopRight: -20, shopBack: -46, portalLeft: 10, portalFar: 24 };
export const HUB_AREAS: readonly THREE.Box2[] = [
    new THREE.Box2(new THREE.Vector2(HUB.left, HUB.back), new THREE.Vector2(HUB.right, 0)),
    new THREE.Box2(new THREE.Vector2(HUB.left, HUB.shopBack), new THREE.Vector2(HUB.shopRight, HUB.back)),
    new THREE.Box2(new THREE.Vector2(HUB.portalLeft, 0), new THREE.Vector2(HUB.right, HUB.portalFar)),
];
export const HUB_SPAWN = new THREE.Vector3(1.5, HUB.top, -10);
/** The wardrobe's pad (its middle): down the shop hall (shown once the first thing's bought); its mannequin past it. */
export const WARDROBE = { x: -38, z: -26 };
/** The portal hall's teleporters: five down each side, facing in (`facing`: the way the ring faces, radians about y). */
export const PORTAL_SLOTS: readonly { at: THREE.Vector3; facing: number }[] = [0, 1].flatMap(side => [3.5, 7.5, 11.5, 15.5, 19.5].map(z => ({
    at: new THREE.Vector3(side === 0 ? HUB.portalLeft + 2.2 : HUB.right - 2.2, HUB.top, z),
    facing: side === 0 ? Math.PI / 2 : -Math.PI / 2,
})));
/** The key stands, down the portal hall's middle: keys for cash, a key for an ad. */
export const KEY_STANDS = { cash: new THREE.Vector3(20, HUB.top, 4), ad: new THREE.Vector3(20, HUB.top, 9) };

/** Each wing's room number (the runs, 1 on; 0: a safe room). */
export const ROOM_NUMBER: readonly number[] = WINGS.map((wing, i) => wing.safe ? 0 : WINGS.slice(0, i + 1).filter(w => !w.safe).length);
export const ROOM_COUNT = WINGS.filter(wing => !wing.safe).length;

/** Every room's floor (the hub's front, then each wing's), world. (The hub's other parts: HUB_AREAS.) */
export const ROOMS: readonly THREE.Box2[] = [
    HUB_AREAS[0],
    ...WINGS.map((wing, i) => wingRect(FRAMES[i], wing.length)),
];

// (Rooms must never overlap (the walls reach the ground, the rooms are found by their floor plan): say so at once.)
const PLAN = [...ROOMS, HUB_AREAS[1], HUB_AREAS[2]];
for (let i = 1; i < PLAN.length; i++) for (let j = i + 1; j < PLAN.length; j++) {
    const overlap = PLAN[i].clone().intersect(PLAN[j]);
    if (!overlap.isEmpty() && overlap.getSize(new THREE.Vector2()).x > 0.05 && overlap.getSize(new THREE.Vector2()).y > 0.05) {
        console.error(`Lava house: rooms ${i} and ${j} overlap (${WINGS[j - 1]?.name ?? 'hub'}): change the turns or lengths`);
    }
}

/** The whole house from above (the debug map). */
export const MAP_BOUNDS = PLAN.reduce((all, room) => all.union(room), new THREE.Box2()).expandByScalar(WALL);

/** The hub's models. */
export const HUB_MODELS = ['rug_rectangle_A', 'cabinet_medium_decorated', 'lamp_standing', 'cactus_medium_A', 'pictureframe_large_A'];

/** The hub: walls round its three parts, their wooden floors (safe), the wardrobe's dresser, toy blocks to climb. */
export function buildHub(kit: WingKit): void {
    const { back, top, left, right, shopRight, shopBack, portalLeft, portalFar } = HUB;
    /** A wall from (x1, z1) to (x2, z2) (its footprint's corners). */
    const wall = (x1: number, z1: number, x2: number, z2: number) =>
        kit.shell((x1 + x2) / 2, (z1 + z2) / 2, x2 - x1, z2 - z1, CEILING_HEIGHT, COLORS.wall);
    // (Each wall's footprint ends where the next begins: no two overlap, so no face is drawn over another.)
    wall(left - WALL, 0, -HALF - WALL, WALL);                    // the front, left of the living room
    wall(HALF + WALL, 0, portalLeft - WALL, WALL);               // the front, between it and the portal hall
    wall(portalLeft - WALL, 0, portalLeft, portalFar);           // the portal hall's left
    wall(portalLeft - WALL, portalFar, right + WALL, portalFar + WALL); // its far end
    wall(right, back, right + WALL, portalFar);                  // the right, all along
    wall(shopRight + WALL, back - WALL, right + WALL, back);      // the front's back, right of the shop hall
    wall(shopRight, shopBack, shopRight + WALL, back);           // the shop hall's right
    wall(left - WALL, shopBack - WALL, shopRight + WALL, shopBack); // its back
    wall(left - WALL, shopBack, left, 0);                        // the left, all along
    /** The wainscot along a wall's inside face at `at` (x for one along z), facing `into` (+1/-1), `from` to `to`. */
    const wainscot = (alongZ: boolean, at: number, into: number, from: number, to: number) => {
        const length = to - from - 0.2, middle = (from + to) / 2, across = at + into * 0.02;
        if (alongZ) kit.shell(across, middle, 0.06, length, 1.4, COLORS.wainscot);
        else kit.shell(middle, across, length, 0.06, 1.4, COLORS.wainscot);
    };
    wainscot(true, left, 1, shopBack, 0);
    wainscot(false, shopBack, 1, left, shopRight);
    wainscot(true, shopRight, -1, shopBack, back);
    wainscot(false, back, 1, shopRight + WALL, right);
    wainscot(true, right, -1, back, portalFar);
    wainscot(false, portalFar, -1, portalLeft, right);
    wainscot(true, portalLeft, 1, 0, portalFar);
    wainscot(false, 0, -1, left, -HALF - WALL);
    // (The ceilings: the front's ends where the living room's starts (z 0); none over another.)
    const ceiling = (x1: number, z1: number, x2: number, z2: number) =>
        kit.shell((x1 + x2) / 2, (z1 + z2) / 2, x2 - x1, z2 - z1, 0.3, COLORS.ceiling, CEILING_HEIGHT).name = CEILING;
    ceiling(left - WALL, back - WALL, right + WALL, 0);
    ceiling(left - WALL, shopBack - WALL, shopRight + WALL, back - WALL);
    ceiling(portalLeft - WALL, 0, right + WALL, portalFar + WALL);
    // (Only the front is a step of the way (the runners'): the three parts' union would reach over the living room's
    // lava (the portal hall runs alongside it), and they'd run across it.)
    const floors = HUB_AREAS.map(area => {
        const size = area.getSize(new THREE.Vector2()), centre = area.getCenter(new THREE.Vector2());
        return kit.block(centre.x, centre.y, size.x, size.y, top, COLORS.floor);
    });
    kit.path([floors[0]], top);
    kit.decor('rug_rectangle_A', 2, top, -8, 1, false);
    kit.decor('cabinet_medium_decorated', WARDROBE.x - 2.6, top, WARDROBE.z - 2.2, 0);
    kit.decor('lamp_standing', HALF + 1, top, -1);
    kit.decor('lamp_standing', -HALF - 1, top, -1);
    kit.decor('lamp_standing', shopRight - 1, top, shopBack + 1);
    kit.decor('cactus_medium_A', left + 0.8, top, shopBack + 0.8, 0, false);
    kit.decor('pictureframe_large_A', -HALF - 4, 3.6, -0.05, 2, false);
    kit.decor('pictureframe_large_A', right - 0.05, 3, -8, 3, false);
    kit.decor('pictureframe_large_A', left + 0.05, 3, -8, 1, false);
    kit.decor('pictureframe_large_A', left + 0.05, 3, -30, 1, false);
    // (Toy blocks on the safe floor: a step, then one too tall to jump on: jump at it, grab, climb. Coins on top to show
    // the way up: the hallway's only ones.)
    kit.toy(-2.6, -4.6, 1.8, 1.8, 1.2, TOYS.yellow, top);
    kit.toy(-2.6, -1.9, 2, 2, 2.9, TOYS.blue, top);
    kit.cluster(-2.6, 2.9, -1.9, 3);
}
