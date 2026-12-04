// bake-house.mjs: the house the lava course runs through, from library3d's KayKit Furniture Bits and Restaurant Bits
// (glTF with a shared small texture), and the arrow traps' arrow (KayKit Fantasy Weapons Bits, bundle 2) into games/lava/assets/models/house/<name>.glb, and each one's size
// (house/sizes.json: its bounds' min and max, metres) for laying out the jumps.
// node games/lava/tools/bake-house.mjs

import { NodeIO } from '@gltf-transform/core';
import { getBounds, prune, dedup } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = path.join(here, '..', '..', '..', 'library3d', 'files');
const bundle1 = path.join(files, 'KayKit_Bits_Bundle1_1.1');
const bundle2 = path.join(files, 'KayKit_Bits_Bundle2_1.0', 'KayKit_Bits_Bundle2_1.0');
const out = path.join(here, '..', 'assets', 'models', 'house');

/** Each pack (its folder) and the models taken from it. */
const MODELS = {
    [path.join(bundle1, 'Furniture Bits')]: ['armchair', 'bed_double_A', 'bed_single_A', 'book_set', 'cabinet_medium', 'cabinet_medium_decorated',
        'cabinet_small', 'chair_desk_A', 'couch', 'desk', 'lamp_standing', 'rug_rectangle_A', 'shelf_A_big', 'table_low',
        'table_medium', 'table_medium_long', 'table_small', 'pictureframe_large_A', 'cactus_medium_A'],
    [path.join(bundle1, 'Restaurant Bits')]: ['kitchencounter_straight_A', 'kitchencounter_sink', 'fridge_A', 'oven', 'stove_multi_countertop',
        'chair_stool', 'crate', 'pot_A', 'pan_A'],
    [path.join(bundle2, 'KayKit Fantasy Weapons Bits 1.0')]: ['arrow_A'],
};

const io = new NodeIO();
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const sizes = {};
for (const [pack, names] of Object.entries(MODELS)) {
    for (const name of names) {
        const document = await io.read(path.join(pack, 'Assets', 'gltf', `${name}.gltf`));
        await document.transform(prune(), dedup());
        const { min, max } = getBounds(document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]);
        sizes[name] = { min: min.map(v => +v.toFixed(3)), max: max.map(v => +v.toFixed(3)) };
        await io.write(path.join(out, `${name}.glb`), document);
    }
}
fs.writeFileSync(path.join(out, 'sizes.json'), JSON.stringify(sizes, null, 1) + '\n');
console.log(`${Object.keys(sizes).length} models`);
