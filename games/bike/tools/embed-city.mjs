// embed-city.mjs: Kenney's city models reference Textures/colormap.png beside them; a built game serves each glb from a
// hashed URL, so that path breaks. This copies ours afresh from the library3d kits, the texture inside each:
//   assets/models/city    the commercial kit's buildings (whatever's in the folder: add one by copying it in)
//   assets/models/roads   the roads kit's road tiles (game/roads.json: the editor's road tool lays them)
//   assets/models/street  the roads kit's street things (lights, cones, signs: props for the editor)
//
//   node games/bike/tools/embed-city.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(HERE, '..', 'assets', 'models');
const LIBRARY = path.join(HERE, '..', '..', '..', 'library3d', 'files');
const COMMERCIAL = path.join(LIBRARY, 'kenney_city-kit-commercial_2.1', 'Models', 'GLB format');
const ROADS = path.join(LIBRARY, 'kenney_city-kit-roads', 'Models', 'GLB format');
const SETS = [
    { dir: 'city', kit: COMMERCIAL },
    { dir: 'roads', kit: ROADS, names: ['road-straight', 'road-crossing', 'road-bend', 'road-intersection', 'road-crossroad', 'road-crossroad-line',
        'road-end', 'road-end-round', 'road-square'] },
    { dir: 'street', kit: ROADS, names: ['light-square', 'light-square-double', 'light-curved', 'traffic-light', 'construction-cone',
        'construction-barrier', 'road-sign-stop', 'road-sign-warning', 'dumpster', 'sign-highway'] },
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const { dir, kit, names } of SETS) {
    const out = path.join(MODELS, dir);
    fs.mkdirSync(out, { recursive: true });
    const files = names ? names.map((name) => `${name}.glb`) : fs.readdirSync(out).filter((name) => name.endsWith('.glb'));
    for (const file of files) {
        const document = await io.read(path.join(kit, file));
        // (Read in, the texture's image is in the document: written as a .glb, it goes in its binary chunk.)
        for (const texture of document.getRoot().listTextures()) texture.setURI('');
        await io.write(path.join(out, file), document);
        console.log(`embedded: ${dir}/${file}`);
    }
}
