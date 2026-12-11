// build-economy-models.mjs: the economy's 3D pack (assets/models/economy/*.glb; economy/EconomyModels.ts lists and
// loads them). Two kinds:
//  - pickups: the UI's own item icons (Layer Lab, the same pictures as the HUD's Economy_* sprites) made thick 3D
//    pieces with tools/models/icon-to-mesh.mjs: coins, bills, gems, trophies, keys (gold from the library, silver and
//    bronze recoloured from it), energy, chests, stars. Centred on the origin, facing +z, 1 m across (the longer side).
//  - props: library3d's real models of money: the casino pack's cash (bundles, a stack, a roll) and the inferno gold
//    piles. Their textures capped at 512 px, each scaled to 1 m (its longest side), centred, standing on y 0.
//
//   node games/character/tools/build-economy-models.mjs              (all)
//   node games/character/tools/build-economy-models.mjs lock medal-gold (only these)
//   node games/character/tools/build-economy-models.mjs --collect   (the pickups' icons only, tints applied, into
//       raw-assets/economy-icons/<stroke>/ (black, body: the chests), each folder's options in its icons.json: rebake
//       them with `npm run bake:economy` (tools/models/bake-icons.mjs), other options after `--` to compare)
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds, prune } from '@gltf-transform/functions';
import { iconToGlb } from '../../../tools/models/icon-to-mesh.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIBRARY = path.resolve(ROOT, '../../library3d');
const COMPONENTS = path.join(LIBRARY, '2d/ResourcesData/Sprites/Components');
const ICONS = path.join(COMPONENTS, 'Icon_ItemIcons/Original');
const OUT = path.join(ROOT, 'assets/models/economy');
const MAX_TEXTURE = 512;

/** Pickups: [name, icon (Icon_ItemIcons/Original; with a slash: from Sprites/Components), options (icon-to-mesh's;
 * `tint`: a sharp modulate for a recolour; `stroke`: their sides, PICKUP_STROKE unless given)]. */
/** The pickups' sides: black, as the icons' outline (the chests keep their body colour: `stroke: 'body'`). */
const PICKUP_STROKE = 'black';
const PICKUPS = [
    ['coin', 'ItemIcon_Money_Coin', { thick: 0.16 }],
    ['cash', 'ItemIcon_Money_Bill', { thick: 0.1 }],
    ['gem', 'ItemIcon_Gem_Diamond_Purple', { thick: 0.22 }],
    ['gem-red', 'ItemIcon_Gem_Ellipse_Red', { thick: 0.22 }],
    ['gem-blue', 'ItemIcon_Gem_Star_Blue', { thick: 0.22 }],
    ['gem-circle', 'ItemIcon_Gem_Circle', { thick: 0.22 }],
    ['trophy', 'ItemIcon_Trophy_Gold', { thick: 0.2 }],
    ['trophy-silver', 'ItemIcon_Trophy_Silver', { thick: 0.2 }],
    ['trophy-bronze', 'ItemIcon_Trophy_Bronze', { thick: 0.2 }],
    ['key', 'ItemIcon_Key_Gold', { thick: 0.1 }],
    ['key-silver', 'ItemIcon_Key_Gold', { thick: 0.1, tint: { saturation: 0.08, brightness: 0.9 } }],
    ['key-bronze', 'ItemIcon_Key_Gold', { thick: 0.1, tint: { hue: -28, saturation: 0.55, brightness: 0.62 } }],
    ['energy', 'ItemIcon_Energy_Blue', { thick: 0.14 }],
    ['chest', 'ItemIcon_Chest_Gold', { thick: 0.3, stroke: 'body' }],
    ['chest-wood', 'ItemIcon_Chest_Wood', { thick: 0.3, stroke: 'body' }],
    ['chest-premium', 'ItemIcon_Chest_Premium', { thick: 0.3, stroke: 'body' }],
    ['chest-gem', 'ItemIcon_Chest_Gem', { thick: 0.3, stroke: 'body' }],
    ['star', 'ItemIcon_Star_Gold', { thick: 0.14 }],
    ['lock', 'IconMisc/Icon_Lock03', { thick: 0.22 }],
    ['lock-silver', 'IconMisc/Icon_Lock03', { thick: 0.22, tint: { saturation: 0.08, brightness: 0.9 } }],
    ['lock-open', 'IconMisc/Icon_Lock02', { thick: 0.18 }],
    ['clover', 'ItemIcon_Clover_Green', { thick: 0.12 }],
    ['clover-gold', 'ItemIcon_Clover_Gold', { thick: 0.12 }],
    ['medal-gold', 'ItemIcon_Medal_Gold_2', { thick: 0.12 }],
    ['medal-silver', 'ItemIcon_Medal_Silver_2', { thick: 0.12 }],
    ['medal-bronze', 'ItemIcon_Medal_Bronze_2', { thick: 0.12 }],
];

/** Names given on the command line: only those are built. */
const COLLECT = process.argv.includes('--collect');
const ONLY = new Set(process.argv.slice(2).filter((arg) => arg !== '--collect'));
const ICON_FOLDER = path.join(ROOT, 'raw-assets/economy-icons');
const wanted = (name) => !ONLY.size || ONLY.has(name);

/** Props: [name, model (library3d/files)]. */
const PROPS = [
    ['cash-bill', 'Casino_Free_glb/Casino_Free_Assets_glb/Cash_01.glb'],
    ['cash-bills', 'Casino_Free_glb/Casino_Free_Assets_glb/Cash_02.glb'],
    ['cash-bundle', 'Casino_Free_glb/Casino_Free_Assets_glb/Cash_07.glb'],
    ['cash-stack', 'Casino_Free_glb/Casino_Free_Assets_glb/Cash_10.glb'],
    ['cash-roll', 'Casino_Free_glb/Casino_Free_Assets_glb/Cash_11.glb'],
    ['gold-pile', 'inferno/GoldPileBig_001.glb'],
    ['gold-pile-small', 'inferno/GoldPileSmall_001.glb'],
];

if (COLLECT) {
    /** Each stroke's folder's icons.json: "*" (its stroke), then each icon's options. */
    const folders = new Map();
    for (const [name, icon, { tint, stroke = PICKUP_STROKE, ...rest }] of PICKUPS) {
        if (!wanted(name)) continue;
        const folder = path.join(ICON_FOLDER, stroke);
        if (!folders.has(folder)) {
            await fs.mkdir(folder, { recursive: true });
            const before = await fs.readFile(path.join(folder, 'icons.json'), 'utf8').then(JSON.parse, () => ({}));
            folders.set(folder, { ...before, '*': { stroke } });
        }
        // (Only in its own stroke's folder: bake-icons refuses two of a name.)
        for (const other of new Set(PICKUPS.map(([, , o]) => o.stroke ?? PICKUP_STROKE))) {
            if (other !== stroke) await fs.rm(path.join(ICON_FOLDER, other, `${name}.png`), { force: true });
        }
        const png = icon.includes('/') ? path.join(COMPONENTS, `${icon}.png`) : path.join(ICONS, `${icon}.png`);
        const target = path.join(folder, `${name}.png`);
        if (tint) await sharp(png).ensureAlpha().modulate(tint).png().toFile(target);
        else await fs.copyFile(png, target);
        folders.get(folder)[name] = { size: 1, ...rest };
    }
    for (const [folder, settings] of folders) {
        await fs.writeFile(path.join(folder, 'icons.json'), `${JSON.stringify(settings, null, 4)}\n`);
        console.log(`${Object.keys(settings).length - 1} icons in ${folder}`);
    }
    process.exit(0);
}

await fs.mkdir(OUT, { recursive: true });
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'economy-'));

for (const [name, icon, { tint, ...options }] of PICKUPS) {
    if (!wanted(name)) continue;
    let png = icon.includes('/') ? path.join(COMPONENTS, `${icon}.png`) : path.join(ICONS, `${icon}.png`);
    if (tint) {
        const tinted = path.join(temp, `${name}.png`);
        await sharp(png).ensureAlpha().modulate(tint).png().toFile(tinted);
        png = tinted;
    }
    await iconToGlb(png, path.join(OUT, `${name}.glb`), { size: 1, stroke: PICKUP_STROKE, ...options });
    console.log('pickup', name);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, file] of PROPS) {
    if (!wanted(name)) continue;
    const document = await io.read(path.join(LIBRARY, 'files', file));
    const root = document.getRoot();
    // (Textures capped: the casino's are 1024 px each.)
    for (const texture of root.listTextures()) {
        const image = texture.getImage();
        if (!image) continue;
        const meta = await sharp(image).metadata();
        if (Math.max(meta.width, meta.height) <= MAX_TEXTURE) continue;
        texture.setImage(new Uint8Array(await sharp(image).resize(MAX_TEXTURE, MAX_TEXTURE, { fit: 'inside' }).png({ palette: true }).toBuffer()));
        texture.setMimeType('image/png');
    }
    // (1 m across its longest side, centred, standing on y 0: one node over what was there.)
    const scene = root.getDefaultScene() ?? root.listScenes()[0];
    const { min, max } = getBounds(scene);
    const scale = 1 / Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    const holder = document.createNode(name).setScale([scale, scale, scale])
        .setTranslation([-(min[0] + max[0]) / 2 * scale, -min[1] * scale, -(min[2] + max[2]) / 2 * scale]);
    for (const child of scene.listChildren()) { scene.removeChild(child); holder.addChild(child); }
    scene.addChild(holder);
    await document.transform(prune());
    await io.write(path.join(OUT, `${name}.glb`), document);
    console.log('prop', name);
}
await fs.rm(temp, { recursive: true, force: true });
