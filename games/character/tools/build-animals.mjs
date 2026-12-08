// build-animals.mjs: library3d's animal pack (library3d/files/animals/models: animal-<id>.glb, animated: idle, walk,
// run, eat, dance...) into the character package's animals/assets/<id>.glb, ready for any game:
//   - the palette texture (Textures/colormap.png, outside the GLBs) put inside each one (PNG: the swatches stay exact;
//     animals/recolor.ts reads and repaints them at run time);
//   - geometry meshopt-packed, positions and normals quantized, UVs left as floats (a recolour moves UVs to other
//     swatches: quantized UVs would be clamped to their box).
// The game side needs a GLTFLoader with the meshopt decoder (animals/animals.ts has one).
//
//   npm --prefix games/character run assets:animals
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, '../../library3d/files/animals/models');
const output = resolve(root, 'animals/assets');

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const ids = (await readdir(source)).filter(f => /^animal-.*\.glb$/.test(f)).map(f => f.slice(7, -4)).sort();
if (!ids.length) throw new Error(`No animals in ${source} (git submodule update --init library3d)`);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const attributes = /^(POSITION|NORMAL|JOINTS|WEIGHTS|COLOR)(_\d+)?$/;
for (const id of ids) {
    const document = await io.read(resolve(source, `animal-${id}.glb`));
    for (const texture of document.getRoot().listTextures()) {
        if (!texture.getImage()) throw new Error(`animal-${id}.glb: texture ${texture.getURI()} not found`);
        texture.setURI('');
    }
    await document.transform(prune(), reorder({ encoder: MeshoptEncoder, target: 'size' }),
        quantize({ pattern: attributes, patternTargets: attributes }));
    document.createExtension(EXTMeshoptCompression).setRequired(true)
        .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    await io.write(resolve(output, `${id}.glb`), document);
}
console.log(`Animals: ${ids.length} → animals/assets (${ids.join(', ')})`);
