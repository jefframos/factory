// build-assets.mjs: eggs' own art, from the shared libraries (nothing drawn here).
//   UI: Layer Lab sprites (library3d/2d/ResourcesData/Sprites, see tools/ui-kit/README.md) → raw-assets/images/eggs{tps}/
//       → one atlas, assets/ui/eggs.webp(.json), as the
//       character package builds its own (the same AssetPack pipeline). Frame names = file names without extension.
//   3D: the scenery (KayKit Forest Nature pack trees/bushes/rocks/grass, Quaternius' jungle) → one assets/models/nature.glb,
//       one node per model named as in NATURE, each texture once; the treats (the pizza game's food models, one per
//       treat tier) → assets/models/foods.glb the same way.
// (The animals are the character package's (games/character/animals, npm --prefix games/character run assets:animals).)
// The character package's atlases (controls: buttons, joystick, coin, slider...) are loaded too: only what they lack is here.
//   node games/eggs/tools/build-assets.mjs        (npm --prefix games/eggs run assets)

import { AssetPack } from '@assetpack/core';
import { pixiPipes } from '@assetpack/core/pixi';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir, readFile, readdir, rm, unlink } from 'node:fs/promises';
import { globSync } from 'glob';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, mergeDocuments, prune, textureCompress, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(root, '../..');
const sprites = resolve(repo, 'library3d/2d/ResourcesData/Sprites');
const catalog = JSON.parse(await readFile(resolve(repo, 'tools/ui-kit/sprites.json'), 'utf8'));

/** Layer Lab sprites by file name (the catalog knows each one's folder). */
const UI = [
    // Buttons and frames.
    'Button01_l_Green', 'Button01_l_Yellow', 'Button01_l_Blue', 'Button01_l_Gray', 'Button01_l_Red', 'Button01_l_Purple',
    'Button01_s_Gray', 'Button_Round03_Dark',
    'CardFrame03_n_Bg', 'CardFrame03_n_InnerBg', 'PanelFrame03_Bg', 'ResourceBar_Single_Bg',
    'Title_Ribbon01_Green', 'Title_Ribbon01_Orange', 'Title_Ribbon01_Blue',
    'ItemFrame02_Single_Gray', 'ItemFrame02_Single_Blue', 'ItemFrame02_Single_Green', 'ItemFrame02_Single_Purple',
    'ItemFrame02_Single_Yellow', 'ItemFrame02_Single_Red',
    // Full-colour icons.
    'ItemIcon_Shop', 'ItemIcon_Meat', 'ItemIcon_Book_1_Purple', 'ItemIcon_Energy_Blue', 'ItemIcon_Money_Coin',
    'ItemIcon_Gift_Green', 'ItemIcon_Star_Gold', 'ItemIcon_Gear_Boots', 'ItemIcon_Gear_Hat_Witch', 'ItemIcon_Video', 'Icon_Castle', 'Icon_Coin',
    'Icon_Lock03', 'Icon_Lock01_l', 'Icon_Check03_l', 'GradeIcon_Star_s_Yellow', 'Icon_Star_Off', 'Icon_Exclamation',
    'RoleIcon_Lightning', 'Icon_Timer',
    // White pictos, on coloured buttons only.
    'PictoIcon_Paw', 'PictoIcon_Food', 'PictoIcon_Power_1', 'PictoIcon_Refresh_1', 'PictoIcon_Delete', 'PictoIcon_Wing',
    // The tutorial pointer.
    'tutorial_hand_1',
];


const raw = resolve(root, 'raw-assets/images/eggs{tps}');
await rm(raw, { recursive: true, force: true });
await mkdir(raw, { recursive: true });
const byName = new Map();
for (const key of Object.keys(catalog)) byName.set(basename(key).replace(/\.png$/i, ''), key);
const missing = [];
for (const name of UI) {
    const key = byName.get(name);
    if (!key) { missing.push(name); continue; }
    await copyFile(resolve(sprites, key), resolve(raw, `${name}.png`));
}
if (missing.length) throw new Error(`Not in tools/ui-kit/sprites.json: ${missing.join(', ')}`);


const output = resolve(root, 'assets/ui');
await rm(output, { recursive: true, force: true });
const compression = { jpg: false, png: false, webp: { quality: 88, alphaQuality: 100 }, avif: false };
// (No cache: the output is emptied first, and a cache that saw no change would write nothing back.)
await new AssetPack({
    entry: resolve(root, 'raw-assets/images'), output, cache: false,
    pipes: pixiPipes({
        cacheBust: false, resolutions: { default: 1 },
        formats: [{ identifier: 'webp', encoder: 'webp' }],
        compression,
        texturePacker: {
            texturePacker: { nameStyle: 'short', removeFileExtension: true, allowTrim: false, allowRotation: false, padding: 4 },
            formats: [{ identifier: 'webp', encoder: 'webp' }], compression,
        },
    }),
}).run();
for (const png of globSync('**/*.png', { cwd: output, absolute: true })) await unlink(png);

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
/** Smaller downloads: quantized, meshopt-packed geometry (the game's GLTFLoaders have the decoder) and WebP textures. */
const pack = (texture) => [
    textureCompress({ encoder: sharp, targetFormat: 'webp', ...(texture ? { resize: [texture, texture] } : {}) }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
];
// ---- the scenery: one GLB, one node per model (the game instances them by name) ----
const kaykit = resolve(repo, 'library3d/files/KayKit_Forest_Nature_Pack_1.0_FREE (1)/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf');
const quaternius = resolve(repo, 'library3d/files/Ultimate Nature Pack by Quaternius/OBJ');
const NATURE = {
    ...Object.fromEntries(['Tree_1_A', 'Tree_1_B', 'Tree_2_A', 'Tree_2_C', 'Tree_3_A', 'Tree_3_B', 'Tree_4_A', 'Tree_4_B',
        'Tree_Bare_1_A', 'Bush_1_A', 'Bush_2_A', 'Bush_3_A', 'Bush_4_A', 'Rock_1_A', 'Rock_2_A', 'Rock_3_A', 'Grass_1_A', 'Grass_2_A']
        .map(name => [name, resolve(kaykit, `${name}_Color1.gltf`)])),
    // (The jungle: Quaternius' low-poly palms and plants, flat colours like KayKit's.)
    ...Object.fromEntries(['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4', 'Plant_1', 'Plant_3', 'Plant_4', 'Plant_5',
        'Flowers', 'Rock_Moss_1', 'Rock_Moss_2', 'WoodLog_Moss', 'TreeStump_Moss'].map(name => [name, resolve(quaternius, `${name}.obj`)])),
};

/**
 * The Quaternius OBJs' colours, by material name: their own come out dull, these sit with KayKit's palette (sRGB hex).
 * A material missing here fails the build.
 */
const OBJ_COLORS = {
    Green: '#4fb23c', DarkGreen: '#2f8530', Wood: '#8a5a34', Coconuts: '#6b4426', Pink: '#ff6fae', Yellow: '#ffd23f',
    Cyan: '#3fd6e6', Rock: '#9aa3ad', Mushroom_Top: '#d0503e', Mushroom_Bottom: '#f1e1c6',
    // (phase4's biomes: cactus flowers, snow.)
    LightOrange: '#ffb35c', Snow: '#f4f9ff',
};
const linear = (hex) => [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
/** An OBJ (Blender's: v, vn, usemtl, faces as v//vn) as a glTF document: one primitive per material, flat normals. */
async function readObj(file, colors = OBJ_COLORS) {
    const { Document } = await import('@gltf-transform/core');
    const document = new Document();
    const buffer = document.createBuffer();
    const positions = [], normals = [];
    const groups = new Map();
    let current;
    for (const line of (await readFile(file, 'utf8')).split(/\r?\n/)) {
        const [kind, ...rest] = line.trim().split(/\s+/);
        if (kind === 'v') positions.push(rest.map(Number));
        else if (kind === 'vn') normals.push(rest.map(Number));
        else if (kind === 'usemtl') {
            const name = rest[0].replace(/\.\d+$/, '');
            if (!colors[name]) throw new Error(`${basename(file)}: no colour for material ${name} (OBJ_COLORS)`);
            current = groups.get(name) ?? { p: [], n: [] };
            groups.set(name, current);
        } else if (kind === 'f') {
            if (!current) throw new Error(`${basename(file)}: a face before any material`);
            const corners = rest.map(c => c.split('/').map(Number));
            for (let i = 1; i < corners.length - 1; i++) {
                for (const [vi, , ni] of [corners[0], corners[i], corners[i + 1]]) {
                    current.p.push(...positions[vi - 1]);
                    current.n.push(...normals[ni - 1]);
                }
            }
        }
    }
    const mesh = document.createMesh(basename(file, '.obj'));
    for (const [name, { p, n }] of groups) {
        const material = document.createMaterial(name).setBaseColorFactor([...linear(colors[name]), 1]).setRoughnessFactor(1).setMetallicFactor(0);
        mesh.addPrimitive(document.createPrimitive().setMaterial(material)
            .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(new Float32Array(p)).setBuffer(buffer))
            .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(new Float32Array(n)).setBuffer(buffer)));
    }
    const scene = document.createScene();
    scene.addChild(document.createNode(basename(file, '.obj')).setMesh(mesh));
    await document.transform(weld());
    return document;
}
/** Many models → one GLB: one node per model (named), at the origin, textures shared and shrunk to `texture` px. */
async function mergeModels(models, out, texture, prepare = async () => undefined) {
    const merged = new (await import('@gltf-transform/core')).Document();
    merged.createBuffer();
    const scene = merged.createScene('models');
    for (const [name, entry] of Object.entries(models)) {
        // (An entry: a file, or an OBJ with its own colours over OBJ_COLORS ({ file, colors }).)
        const file = typeof entry === 'string' ? entry : entry.file;
        const part = file.endsWith('.obj') ? await readObj(file, typeof entry === 'string' ? OBJ_COLORS : { ...OBJ_COLORS, ...entry.colors }) : await io.read(file);
        await prepare(name, part);
        const map = mergeDocuments(merged, part);
        const holder = merged.createNode(name);
        for (const partScene of part.getRoot().listScenes()) {
            const copy = map.get(partScene);
            for (const child of copy.listChildren()) holder.addChild(child);
            copy.dispose();
        }
        scene.addChild(holder);
    }
    merged.getRoot().setDefaultScene(scene);
    await merged.transform(unpartition(), dedup(), prune(), ...pack(texture));
    await io.write(out, merged);
    console.log(`Eggs: ${basename(out)} (${Object.keys(models).length} models, ${merged.getRoot().listTextures().length} textures)`);
}

// (Small textures: the KayKit one is a colour palette; the Quaternius models have none.)
await mergeModels(NATURE, resolve(root, 'assets/models/nature.glb'), 256);

// ---- phase4's biomes (desert, glacier, volcano): Quaternius' cacti, snowy pines and rocks, burnt trees, ash rocks →
// assets/models/nature-more.glb, loaded only with them (nature.glb stays as it was) ----
const obj = (name) => resolve(quaternius, `${name}.obj`);
const NATURE_MORE = {
    // (The lighter models only: phones. No Cactus_4, CactusFlowers_4, PineTree_Snow_3 or the snowy dead tree.)
    ...Object.fromEntries(['Cactus_1', 'Cactus_2', 'Cactus_3', 'Cactus_5', 'CactusFlowers_2', 'CactusFlowers_3',
        'PineTree_Snow_1', 'PineTree_Snow_2', 'PineTree_Snow_4', 'Rock_Snow_1', 'Rock_Snow_2', 'Rock_Snow_3',
        'Bush_Snow_1', 'Bush_Snow_2', 'TreeStump_Snow', 'WoodLog_Snow'].map(name => [name, obj(name)])),
    ...Object.fromEntries([1, 2, 3].map(i => [`Rock_Sand_${i}`, { file: obj(`Rock_${i}`), colors: { Rock: '#d9a066' } }])),
    Dead_Tree_3: obj('CommonTree_Dead_3'),
    ...Object.fromEntries([1, 3].map(i => [`Burnt_Tree_${i}`, { file: obj(`CommonTree_Dead_${i}`), colors: { Wood: '#3a2a24' } }])),
    ...Object.fromEntries([4, 5, 6].map(i => [`Rock_Ash_${i}`, { file: obj(`Rock_${i}`), colors: { Rock: '#4a3f3c' } }])),
    ...Object.fromEntries([1, 2].map(i => [`Rock_Ember_${i}`, { file: obj(`Rock_${i}`), colors: { Rock: '#e0552a' } }])),
};
await mergeModels(NATURE_MORE, resolve(root, 'assets/models/nature-more.glb'), 256);

// ---- the treats: one food per treat tier (the pizza game's food models), thrown and shown on the stand ----
const food = resolve(repo, 'games/pizza/raw-assets/models/food{m}');
export const TREATS = ['carrot', 'apple', 'corn', 'broccoli', 'banana', 'strawberry', 'pineapple', 'watermelon', 'cake', 'cake-birthday'];
await mergeModels(Object.fromEntries(TREATS.map(name => [name, resolve(food, `${name}.glb`)])), resolve(root, 'assets/models/foods.glb'), 256);
console.log(`Eggs: ${UI.length} UI sprites → assets/ui.`);
