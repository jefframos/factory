// The world outside the garage door (library3d/files/City2): a straight road tile, a tree, a lamppost. Each
// joined into one mesh, its colour map's colours baked into its vertices (no texture ships), each face its own vertices
// so its colour stays flat; quantized, small (as build-cars does for the cars).
// node games/clean/tools/build-world.mjs, then `npm run models` (GAME=clean).
//
// Out: raw-assets/models/world{m}/<name>.glb, in the kit's own units (the game sizes and places them). Prints each one's
// size, and a kit car's (for the scale).
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, unweld } from '@gltf-transform/functions';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const KIT = `${repo}/library3d/files/City2`;
const out = `${here}/../raw-assets/models/world{m}`;
/** What's outside: its kit name, its file. */
const PIECES = [
    { name: 'road_009', file: 'road' },
    { name: 'Tree_01', file: 'tree' },
    { name: 'Lamppost_01', file: 'lamp' },
];
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(out, { recursive: true });

const car = await io.read(`${KIT}/Car_01.glb`);
const carBox = getBounds(car.getRoot().listScenes()[0]);
console.log(`(Car_01: ${(carBox.max[0] - carBox.min[0]).toFixed(2)} x ${(carBox.max[2] - carBox.min[2]).toFixed(2)})`);

for (const { name, file } of PIECES) {
    const doc = await io.read(`${KIT}/${name}.glb`);
    const root = doc.getRoot();
    root.listAnimations().forEach((animation) => animation.dispose());
    await doc.transform(unweld());
    const buffer = root.listBuffers()[0];
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
        const material = primitive.getMaterial();
        const texture = material?.getBaseColorTexture() ?? material?.getEmissiveTexture();
        const factor = material?.getBaseColorFactor() ?? [1, 1, 1, 1];
        const uv = primitive.getAttribute('TEXCOORD_0');
        const count = primitive.getAttribute('POSITION').getCount();
        const colors = new Float32Array(count * 3);
        if (texture && uv) {
            const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            for (let i = 0; i < count; i += 3) {
                let u = 0;
                let v = 0;
                for (let k = 0; k < 3; k++) {
                    const [a, b] = uv.getElement(i + k, []);
                    u += a / 3;
                    v += b / 3;
                }
                const x = Math.min(info.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * info.width)));
                const y = Math.min(info.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * info.height)));
                for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) colors[(i + k) * 3 + c] = linear(data[(y * info.width + x) * 4 + c] / 255) * factor[c];
            }
        } else for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) colors[i * 3 + c] = factor[c];
        primitive.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(colors).setBuffer(buffer));
        for (const semantic of primitive.listSemantics()) if (!['POSITION', 'NORMAL', 'COLOR_0'].includes(semantic)) primitive.setAttribute(semantic, null);
    }
    const plain = doc.createMaterial('world').setRoughnessFactor(0.85).setMetallicFactor(0);
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) primitive.setMaterial(plain);
    root.listTextures().forEach((texture) => texture.dispose());
    await doc.transform(dedup(), flatten(), join({ keepNamed: false, keepMeshes: false }), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, pattern: /^(POSITION|NORMAL|COLOR_0)$/ }));
    await io.write(`${out}/${file}.glb`, doc);
    const box = getBounds(root.listScenes()[0]);
    const size = box.max.map((v, k) => (v - box.min[k]).toFixed(2)).join(' x ');
    console.log(`${file}: ${size}, min y ${box.min[1].toFixed(2)}, ${(fs.statSync(`${out}/${file}.glb`).size / 1024).toFixed(0)} KB`);
}
