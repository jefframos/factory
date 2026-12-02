// bake-icons-race.mjs: the race's own icons (games/race/icons: big, full colour) into the game:
//  - the UI atlas (raw-assets/images/ui{tps}): race_nitro, race_magnet, race_gascan (the HUD's), hud_tool_bucket and hud_tool_bucket_s
//    (the garage's paint bucket tool, big and small), sized down;
//  - the road's pickups (raw-assets/models/items{m} and public/race/models/items): nitro.glb, magnet.glb and gascan.glb, the icons
//    made thick (tools/models/icon-to-mesh.mjs).
// node games/race/tools/bake-icons-race.mjs, then rebuild the atlas (GAME=race: tools/image/build-image.mjs).

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconToGlb } from '../../../tools/models/icon-to-mesh.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const icons = path.join(here, '..', 'icons');
const atlas = path.join(here, '..', 'raw-assets', 'images', 'ui{tps}');
const models = path.join(here, '..', 'raw-assets', 'models', 'items{m}');
const published = path.join(here, '..', '..', '..', 'public', 'race', 'models', 'items');

/** Into the atlas: these icons at this size (the longer side, pixels). */
const UI = [
    ['nitro.png', 'race_nitro.png', 256],
    ['magnet.png', 'race_magnet.png', 256],
    ['gascan.png', 'race_gascan.png', 128],
    ['paintbucket.png', 'hud_tool_bucket.png', 192],
    ['paintbucket.png', 'hud_tool_bucket_s.png', 96],
];
/** Made thick for the road. */
const PICKUPS = [
    ['nitro.png', 'nitro.glb'],
    ['magnet.png', 'magnet.glb'],
    ['gascan.png', 'gascan.glb'],
];

for (const [from, to, size] of UI) {
    await sharp(path.join(icons, from)).trim({ threshold: 1 }).resize(size, size, { fit: 'inside' }).png().toFile(path.join(atlas, to));
    console.log(`atlas: ${to}`);
}
fs.mkdirSync(models, { recursive: true });
fs.mkdirSync(published, { recursive: true });
for (const [from, to] of PICKUPS) {
    // (From a smaller copy: the trace is as fine either way, and quicker.)
    const small = path.join(models, `_${from}`);
    await sharp(path.join(icons, from)).resize(512, 512, { fit: 'inside' }).png().toFile(small);
    await iconToGlb(small, path.join(models, to), { size: 1, thick: 0.2 });
    fs.rmSync(small);
    fs.copyFileSync(path.join(models, to), path.join(published, to));
    console.log(`pickup: ${to}`);
}
