// House.ts
//
// The house the floor-is-lava course runs through, furnished with library3d's KayKit bits (tools/bake-house.mjs): the
// hallway at the start (the safe floor, the wardrobe), then four wings in a spiral round a closed courtyard (Wing.ts),
// each turning right into the next and climbing: the living room, the kitchen, the bedroom with its arrow gallery, the
// playroom with its boulder ramp. Then upstairs: a doorway high in the playroom's outer wall, a corridor and stairs up to
// the next floor (UPSTAIRS), its own lava higher up: the attic, and the tower with the summit. Only the hallway and the
// first wing are built at the start; each next wing (its code, its models) is loaded when you get into the one before it
// (LavaCourse).

import * as THREE from 'three';
import { loader } from '../../character/packs/runtime';
import { COLORS, CEILING, CEILING_HEIGHT, HALF, TOYS, WALL, nextFrame, toWorld, wingRect, type Frame, type WingKit, type WingResult } from './Wing';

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

/** A wing: its name, length (metres), the models it uses and its builder (loaded when it's wanted); `frame`: its place
 * from the wing before's (default: on through that one's way out, a quarter turn right, on the same floor). */
export interface WingDef {
    name: string;
    length: number;
    models: readonly string[];
    load(): Promise<{ build(kit: WingKit): WingResult }>;
    frame?(previous: Frame): Frame;
}

/**
 * The way upstairs, out of the playroom (its frame): a doorway in its -x wall (`hole`: along z, its sill at the summit's
 * height, `height` tall), the corridor beyond it (`length` out from the wall's far side) with `steps` stairs (`run` each)
 * up to `landing` (its top); the next floor's lava (world) `floor` below that.
 */
export const UPSTAIRS = { hole: { z: 31.4, width: 3.6, sill: 5.5, height: 4 }, length: 12, flat: 2, steps: 10, run: 0.8, landing: 9, floor: 8.5 };

export const WINGS: readonly WingDef[] = [
    { name: 'LIVING ROOM', length: 26, load: () => import('./wings/Living'),
        models: ['couch', 'table_low', 'armchair', 'cabinet_medium', 'cabinet_medium_decorated', 'table_medium', 'table_medium_long',
            'table_small', 'lamp_standing', 'pictureframe_large_A', 'cactus_medium_A'] },
    { name: 'KITCHEN', length: 26, load: () => import('./wings/Kitchen'),
        models: ['chair_stool', 'table_medium_long', 'kitchencounter_straight_A', 'kitchencounter_sink', 'stove_multi_countertop', 'pot_A',
            'pan_A', 'oven', 'fridge_A', 'lamp_standing', 'pictureframe_large_A'] },
    { name: 'BEDROOM', length: 42.3, load: () => import('./wings/Bedroom'),
        models: ['bed_double_A', 'bed_single_A', 'cabinet_small', 'desk', 'crate', 'shelf_A_big', 'lamp_standing', 'book_set', 'arrow_A',
            'pictureframe_large_A'] },
    { name: 'PLAYROOM', length: 36, load: () => import('./wings/Playroom'),
        models: ['lamp_standing', 'pictureframe_large_A'] },
    // (Up the playroom's stairs: on from the corridor's end, out the way it went (a quarter turn left), a floor up.)
    { name: 'ATTIC', length: 30, load: () => import('./wings/Attic'),
        models: ['crate', 'lamp_standing', 'pictureframe_large_A'],
        frame: (playroom) => {
            const at = toWorld(playroom, -HALF - WALL - UPSTAIRS.length, UPSTAIRS.hole.z);
            return { x: at.x, z: at.y, turns: (playroom.turns + 3) % 4, y: UPSTAIRS.floor };
        } },
    { name: 'TOWER', length: 34, load: () => import('./wings/Tower'),
        models: ['arrow_A', 'crate', 'lamp_standing', 'pictureframe_large_A'] },
    // (Out of the tower's door, level with its summit: the second hub, a save point.)
    { name: 'SKY HUB', length: 20, load: () => import('./wings/SkyHub'),
        models: ['rug_rectangle_A', 'armchair', 'table_low', 'lamp_standing', 'cactus_medium_A', 'pictureframe_large_A'] },
];

/** Each wing's place: the first runs on from the hallway (+Z), each next one a quarter turn on from the one before. */
export const FRAMES: readonly Frame[] = WINGS.reduce<Frame[]>((frames, _wing, i) => {
    const def = WINGS[i];
    frames.push(i === 0 ? { x: 0, z: 0, turns: 0, y: 0 }
        : def.frame ? def.frame(frames[i - 1]) : nextFrame(frames[i - 1], WINGS[i - 1].length));
    return frames;
}, []);

/** The hallway (the hub: safe floor), its back wall at `back`, its floor's top at `top`; it opens onto the living room. */
export const HUB = { back: -15.85, top: 0.5 };
export const HUB_SPAWN = new THREE.Vector3(1.5, HUB.top, -10);
/** The wardrobe's pad in the hallway (its middle). */
export const WARDROBE = { x: -5, z: -6 };
/** The hallway's teleporter up to the sky hub (locked till it's been reached). */
export const HUB_PAD = new THREE.Vector3(4.6, HUB.top, -4.2);

/** Every room's floor (the hub's, then each wing's), world. */
export const ROOMS: readonly THREE.Box2[] = [
    new THREE.Box2(new THREE.Vector2(-HALF, HUB.back), new THREE.Vector2(HALF, 0)),
    ...WINGS.map((wing, i) => wingRect(FRAMES[i], wing.length)),
];

/** The whole house from above (the debug map). */
export const MAP_BOUNDS = ROOMS.reduce((all, room) => all.union(room), new THREE.Box2()).expandByScalar(WALL);

/** The hub's models. */
export const HUB_MODELS = ['rug_rectangle_A', 'cabinet_medium_decorated', 'lamp_standing', 'armchair', 'table_low', 'book_set',
    'cactus_medium_A', 'pictureframe_large_A'];

/** The hallway: walls, its wooden floor (safe), the wardrobe's dresser, toy blocks to learn climbing on (coins on top). */
export function buildHub(kit: WingKit): void {
    const back = HUB.back, top = HUB.top;
    const length = -back;
    const middle = back / 2;
    for (const sign of [-1, 1]) {
        kit.shell(sign * (HALF + WALL / 2), middle, WALL, length, CEILING_HEIGHT, COLORS.wall);
        kit.shell(sign * (HALF - 0.02), middle, 0.06, length, 1.4, COLORS.wainscot);
    }
    kit.shell(0, back - WALL / 2, HALF * 2 + WALL * 2, WALL, CEILING_HEIGHT, COLORS.wall);
    kit.shell(0, middle, HALF * 2 + WALL * 2, length + WALL, 0.3, COLORS.ceiling, CEILING_HEIGHT).name = CEILING;
    kit.path([kit.block(0, middle, HALF * 2, length, top, COLORS.floor)], top);
    kit.decor('rug_rectangle_A', 2, top, -8, 1, false);
    kit.decor('cabinet_medium_decorated', -7.3, top, WARDROBE.z, 1);
    kit.decor('lamp_standing', 6.8, top, -15);
    kit.decor('lamp_standing', -6.8, top, -1);
    kit.decor('armchair', 5.5, top, -12.5, 3);
    kit.decor('table_low', 5.5, top, -9.5, 1);
    kit.decor('book_set', 5.5, top + 0.75, -9.5, 1, false);
    kit.decor('cactus_medium_A', -6.8, top, -14.6, 0, false);
    kit.decor('pictureframe_large_A', 0, 3, back + 0.05, 0, false);
    kit.decor('pictureframe_large_A', HALF - 0.05, 3, -8, 3, false);
    // (Toy blocks on the safe floor: a step, then one too tall to jump on: jump at it, grab, climb. Coins on top to show
    // the way up: the hallway's only ones.)
    kit.toy(-2.6, -4.6, 1.8, 1.8, 1.2, TOYS.yellow, top);
    kit.toy(-2.6, -1.9, 2, 2, 2.9, TOYS.blue, top);
    kit.cluster(-2.6, 2.9, -1.9, 3);
}
