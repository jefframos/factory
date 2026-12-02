// The race's look beyond the road: the sky and the palms.
//
//  - The sky: Poly Haven's "Kloofendal 48d Partly Cloudy (Pure Sky)" (CC0, polyhaven.com), its tonemapped JPG downloaded
//    once (kept in the system's temp folder), its sky half kept, a little more vivid; below the horizon filled with the
//    horizon's own colour (the fog's: printed, for SKY.fog in RaceScene). Out: world{m}/sky.jpg, an equirectangular picture.
//  - The palms: Quaternius' Ultimate Nature Pack (CC0) PalmTree_1 to 4 (library3d), their materials' colours baked into
//    their vertices, each joined into one mesh. Out: world{m}/palm-1.glb to palm-4.glb, in their own units (printed).
//
// node games/race/tools/build-scenery.mjs, then copy world{m} to public/race/models/world (or `npm run models`, GAME=race).
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, unweld } from '@gltf-transform/functions';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { convertFbxMeshToGlb } from '../../../tools/models/fbx-mesh-to-glb.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const out = `${here}/../raw-assets/models/world{m}`;
fs.mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------- the sky

const SKY = {
    name: 'kloofendal_48d_partly_cloudy_puresky',
    width: 2048,
    /** More vivid (saturation, times), a touch brighter. */
    saturation: 1.35,
    brightness: 1.04,
    /** Where the horizon is (a share down the picture: its middle, its clouds' bottom just over it), and the haze there (the fog's colour: a light sunny blue). */
    horizon: 0.47,
    haze: [196, 220, 244],
    /** How far over the horizon the sky fades into the haze (a share of the picture). */
    fade: 0.07,
};
const source = path.join(os.tmpdir(), `${SKY.name}.jpg`);
if (!fs.existsSync(source)) {
    const url = `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${SKY.name}.jpg`;
    console.log(`downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    fs.writeFileSync(source, Buffer.from(await response.arrayBuffer()));
}
const width = SKY.width;
const height = width / 2;
const { data, info } = await sharp(source, { limitInputPixels: false })
    .resize(width, height)
    .modulate({ saturation: SKY.saturation, brightness: SKY.brightness })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
const row = Math.floor(height * SKY.horizon);
const horizon = SKY.haze;
// (From the horizon down: the haze, the sky above it fading into it.)
const blend = Math.floor(height * SKY.fade);
for (let y = row - blend; y < height; y++) {
    const t = Math.min(1, (y - (row - blend)) / blend) ** 1.6;
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
        const i = (y * width + x) * info.channels + c;
        data[i] = Math.round(data[i] * (1 - t) + horizon[c] * t);
    }
}
await sharp(data, { raw: { width, height, channels: info.channels } }).jpeg({ quality: 82 }).toFile(`${out}/sky.jpg`);
const hex = horizon.map((c) => c.toString(16).padStart(2, '0')).join('');
console.log(`sky.jpg: ${width} x ${height}, ${(fs.statSync(`${out}/sky.jpg`).size / 1024).toFixed(0)} KB, the haze (SKY.fog) 0x${hex}`);

// ---------------------------------------------------------------- the palms

const NATURE = `${repo}/library3d/files/Ultimate Nature Pack by Quaternius/FBX`;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
/** The palms' colours by their material (the pack's own are very dark): bright, sunny. */
const PALM_COLORS = { Wood: 0xa8743f, Green: 0x4cc43c, DarkGreen: 0x2f9a35, Coconuts: 0x6e4a26 };
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
for (let k = 1; k <= 4; k++) {
    const made = await convertFbxMeshToGlb(fs.readFileSync(`${NATURE}/PalmTree_${k}.fbx`), { dropAttributes: ['color', 'uv'], keepMaterials: true });
    const doc = await io.readBinary(new Uint8Array(made.glb));
    const root = doc.getRoot();
    await doc.transform(unweld());
    const buffer = root.listBuffers()[0] ?? doc.createBuffer();
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
        const name = primitive.getMaterial()?.getName() ?? '';
        const color = PALM_COLORS[name] ?? PALM_COLORS.Green;
        const factor = [16, 8, 0].map((shift) => linear(((color >> shift) & 255) / 255));
        const count = primitive.getAttribute('POSITION').getCount();
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) colors[i * 3 + c] = factor[c];
        primitive.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(colors).setBuffer(buffer));
        for (const semantic of primitive.listSemantics()) if (!['POSITION', 'NORMAL', 'COLOR_0'].includes(semantic)) primitive.setAttribute(semantic, null);
    }
    const plain = doc.createMaterial('palm').setRoughnessFactor(0.9).setMetallicFactor(0);
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) primitive.setMaterial(plain);
    root.listTextures().forEach((texture) => texture.dispose());
    await doc.transform(dedup(), flatten(), join({ keepNamed: false, keepMeshes: false }), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, pattern: /^(POSITION|NORMAL|COLOR_0)$/ }));
    await io.write(`${out}/palm-${k}.glb`, doc);
    const box = getBounds(root.listScenes()[0]);
    const size = box.max.map((v, i) => (v - box.min[i]).toFixed(2)).join(' x ');
    console.log(`palm-${k}: ${size}, min y ${box.min[1].toFixed(2)}, ${(fs.statSync(`${out}/palm-${k}.glb`).size / 1024).toFixed(0)} KB`);
}
