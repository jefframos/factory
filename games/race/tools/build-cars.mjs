// The cars and trucks (library3d/files/City2: Car_01 to Car_45, and its trucks as truck-01 ...): body and wheels joined into one mesh, the colour map's colours baked
// into the vertices (no texture ships; its lights' too, from their own map), each face its own vertices so its colour stays
// flat; quantized, small. Each vertex says which wheel it's of (_WHEEL: 0 the body), for the wheels to roll; and what
// each face is made of (_MAT: paint, glass, chrome, rubber, plastic, light), for the game's materials.
// node games/race/tools/build-cars.mjs [Car_24 Car_38 ...: only those], then `npm run models` (GAME=race).
// A car whose paint the rule gets wrong (a grey car: its body in the grey columns the rule calls plastic and chrome) has
// its own cells (CELLS_BY_CAR); tools/car-cells.mjs shows a car's cells, how high each sits, how much is roof.
//
// Out: raw-assets/models/cars{m}/<name>.glb, in the kit's own units (the game sizes and places them).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, unweld } from '@gltf-transform/functions';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const KIT = `${repo}/library3d/files/City2`;
const out = `${here}/../raw-assets/models/cars{m}`;
/** The cars that come in to be cleaned. */
const CARS = Array.from({ length: 45 }, (_, i) => `Car_${String(i + 1).padStart(2, '0')}`);
/** The trucks (City2's, the same style and colour map), as truck-01 ... in this order. */
const TRUCKS = ['Truck_01', 'Truck_02', 'Truck_03', 'Container_Truck_01', 'Firetruck_01', 'Police_Truck_01', 'Tow_Truck_01'];
/** Every vehicle: its kit name, its file (car-NN, truck-NN). */
const VEHICLES = [
    ...CARS.map((name) => ({ name, file: name.toLowerCase().replace('_', '-') })),
    ...TRUCKS.map((name, i) => ({ name, file: `truck-${String(i + 1).padStart(2, '0')}` })),
];
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** What each face is made of (_MAT; the game's look for each): paint, glass, chrome, rubber, plastic, light. */
const MAT = { paint: 0, glass: 1, chrome: 2, rubber: 3, plastic: 4, light: 5 };
/**
 * A face's stuff, from where it sits on the kit's colour grid (Textures1.png, 32 cells a side: every car uses the same cells
 * for the same things, the paint's the only colour that changes): the Emissive material's faces are lights; on a wheel, the
 * darkest grey's the tyre and the rest is the rim; on the body, the light blues (column 10) are glass, the cool greys (column
 * 28) chrome when light and plastic when dark, the warm greys (column 27) plastic; anything else is paint.
 */
function stuffOf(cx, cy, emissive, wheel) {
    if (emissive) return MAT.light;
    if (wheel) return cx === 28 && cy >= 28 ? MAT.rubber : MAT.chrome;
    // (The light blues are glass: column 10, and column 11 on some (the trucks' windows, a few cars').)
    if ((cx === 10 || cx === 11) && cy >= 17 && cy <= 26) return MAT.glass;
    // (Its lightest greys are white paint: a roof, a van's body.)
    if (cx === 28) return cy >= 26 ? MAT.plastic : cy >= 22 ? MAT.chrome : MAT.paint;
    if (cx === 27) return MAT.plastic;
    return MAT.paint;
}
const CELLS = 32;
/**
 * The cars the rule gets wrong, their cells by hand ("column,row" of the grid): what each is (the rest by the rule). Their
 * bodies are greys (the rule's plastic and chrome): those cells paint; their glass in a column the rule doesn't know;
 * their number plates (white, low) plastic, not paint.
 */
const CELLS_BY_CAR = {
    Car_24: { paint: ['28,23', '28,24', '28,25'], glass: ['9,20', '9,21', '9,22'], plastic: ['28,18'] },
    Car_38: { paint: ['28,25', '28,26', '28,29'] },
    Car_40: { paint: ['27,26', '27,27', '27,28'] },
    Car_43: { paint: ['28,27', '28,28', '28,29'], plastic: ['28,18', '28,19'] },
};
/** A face's stuff on this car: its own cells first, then the rule. */
function stuffFor(car, cx, cy, emissive, wheel) {
    if (!emissive && !wheel) {
        const own = CELLS_BY_CAR[car];
        for (const [stuff, cells] of Object.entries(own ?? {})) if (cells.includes(`${cx},${cy}`)) return MAT[stuff];
    }
    return stuffOf(cx, cy, emissive, wheel);
}
/** Only these (the command line's kit names), or all. */
const ONLY = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(out, { recursive: true });

for (const { name, file } of VEHICLES.filter((vehicle) => !ONLY.length || ONLY.includes(vehicle.name))) {
    const doc = await io.read(`${KIT}/${name}.glb`);
    const root = doc.getRoot();
    root.listAnimations().forEach((animation) => animation.dispose());
    // (Each face its own corners first: a corner shared by two colours would blend them.)
    await doc.transform(unweld());
    const buffer = root.listBuffers()[0];
    // Which wheel each vertex is of (1, 2 ...; 0: the body), so the game can roll them: from the kit's Wheel_* nodes.
    const wheelOf = new Map();
    root.listNodes().filter((node) => node.getMesh() && /wheel/i.test(node.getName())).forEach((node, i) => wheelOf.set(node.getMesh(), i + 1));
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
        const material = primitive.getMaterial();
        const texture = material?.getBaseColorTexture() ?? material?.getEmissiveTexture();
        const factor = material?.getBaseColorFactor() ?? [1, 1, 1, 1];
        const uv = primitive.getAttribute('TEXCOORD_0');
        const count = primitive.getAttribute('POSITION').getCount();
        const colors = new Float32Array(count * 3);
        const stuff = new Float32Array(count);
        const emissive = /emissive/i.test(material?.getName() ?? '') || (!material?.getBaseColorTexture() && !!material?.getEmissiveTexture());
        if (texture && uv) {
            const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            // A face's colour: its middle's (its corners may sit on a swatch's edge).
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
                const kind = stuffFor(name, Math.floor((u - Math.floor(u)) * CELLS), Math.floor((v - Math.floor(v)) * CELLS), emissive, wheelOf.has(mesh));
                stuff.fill(kind, i, i + 3);
            }
        } else for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) colors[i * 3 + c] = factor[c];
        primitive.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(colors).setBuffer(buffer));
        primitive.setAttribute('_WHEEL', doc.createAccessor().setType('SCALAR').setArray(new Float32Array(count).fill(wheelOf.get(mesh) ?? 0)).setBuffer(buffer));
        primitive.setAttribute('_MAT', doc.createAccessor().setType('SCALAR').setArray(stuff).setBuffer(buffer));
        for (const semantic of primitive.listSemantics()) if (!['POSITION', 'NORMAL', 'COLOR_0', '_WHEEL', '_MAT'].includes(semantic)) primitive.setAttribute(semantic, null);
    }
    const plain = doc.createMaterial('car').setRoughnessFactor(0.6).setMetallicFactor(0);
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) primitive.setMaterial(plain);
    root.listTextures().forEach((texture) => texture.dispose());
    await doc.transform(dedup(), flatten(), join({ keepNamed: false, keepMeshes: false }), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, pattern: /^(POSITION|NORMAL|COLOR_0)$/ }));
    await io.write(`${out}/${file}.glb`, doc);
    let tris = 0;
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) tris += primitive.getAttribute('POSITION').getCount() / 3;
    console.log(`${file}: ${tris} triangles, ${(fs.statSync(`${out}/${file}.glb`).size / 1024).toFixed(0)} KB`);
}
