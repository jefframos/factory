// bake-pickups.mjs: the lava course's pickups, the UI icons (Layer Lab, library3d) made thick 3D pieces
// (tools/models/icon-to-mesh.mjs): the coin, the gem, the three checkpoint trophies and the locked doors' padlock, into games/lava/assets/models.
// node games/lava/tools/bake-pickups.mjs

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconToGlb } from '../../../tools/models/icon-to-mesh.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const icons = path.join(here, '..', '..', '..', 'library3d', '2d', 'ResourcesData', 'Sprites', 'Components', 'Icon_ItemIcons', '512');
const out = path.join(here, '..', 'assets', 'models');

/** Icon, GLB, how thick. */
const PICKUPS = [
    ['ItemIcon_Money_Coin.Png', 'coin.glb', 0.22],
    ['ItemIcon_Gem_Diamond_Purple.Png', 'gem.glb', 0.3],
    ['ItemIcon_Trophy_Bronze.Png', 'trophy-bronze.glb', 0.2],
    ['ItemIcon_Trophy_Silver.Png', 'trophy-silver.glb', 0.2],
    ['ItemIcon_Trophy_Gold.Png', 'trophy-gold.glb', 0.2],
    // (The locked doors' padlock: the gold lock icon, thick, so it shows through both faces of the door.)
    ['../../IconMisc/Icon_Lock03.png', 'lock.glb', 0.5],
];
/** `--only lock.glb`: just that one. */
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : undefined;

fs.mkdirSync(out, { recursive: true });
for (const [from, to, thick] of PICKUPS) {
    if (only && to !== only) continue;
    const small = path.join(out, `_${to}.png`);
    await sharp(path.join(icons, from)).resize(512, 512, { fit: 'inside' }).png().toFile(small);
    await iconToGlb(small, path.join(out, to), { size: 1, thick, texture: 256 });
    fs.rmSync(small);
    console.log(`pickup: ${to}`);
}
