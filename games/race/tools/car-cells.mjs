// car-cells.mjs: which cells of the kit's colour grid (Textures1.png, 32 a side) a car's body uses, by area, with each
// cell's colour and what tools/build-cars.mjs makes of it (paint, glass, chrome, plastic...): for fixing a car whose
// paint layer is wrong. node games/race/tools/car-cells.mjs Car_24 [Car_38 ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { unweld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const KIT = path.resolve(here, '../../../library3d/files/City2');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const CELLS = 32;
function stuffOf(cx, cy) {
    if ((cx === 10 || cx === 11) && cy >= 17 && cy <= 26) return 'glass';
    if (cx === 28) return cy >= 26 ? 'plastic' : cy >= 22 ? 'chrome' : 'paint';
    if (cx === 27) return 'plastic';
    return 'paint';
}
for (const name of process.argv.slice(2)) {
    const doc = await io.read(`${KIT}/${name}.glb`);
    await doc.transform(unweld());
    const root = doc.getRoot();
    const wheels = new Set(root.listNodes().filter((n) => n.getMesh() && /wheel/i.test(n.getName())).map((n) => n.getMesh()));
    const cells = new Map();
    let total = 0;
    // (The body's height, to say how high each cell sits: 0 the bottom, 1 the top.)
    let low = Infinity, high = -Infinity;
    for (const mesh of root.listMeshes()) if (!wheels.has(mesh)) for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION');
        for (let i = 0; i < pos.getCount(); i++) { const y = pos.getElement(i, [])[1]; low = Math.min(low, y); high = Math.max(high, y); }
    }
    for (const mesh of root.listMeshes()) {
        if (wheels.has(mesh)) continue;
        for (const p of mesh.listPrimitives()) {
            const material = p.getMaterial();
            if (/emissive/i.test(material?.getName() ?? '')) continue;
            const texture = material?.getBaseColorTexture();
            const uv = p.getAttribute('TEXCOORD_0');
            const pos = p.getAttribute('POSITION');
            if (!texture || !uv) continue;
            const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            for (let i = 0; i < pos.getCount(); i += 3) {
                let u = 0, v = 0;
                for (let k = 0; k < 3; k++) { const [a, b] = uv.getElement(i + k, []); u += a / 3; v += b / 3; }
                u -= Math.floor(u); v -= Math.floor(v);
                const A = pos.getElement(i, []), B = pos.getElement(i + 1, []), C = pos.getElement(i + 2, []);
                const e = B.map((x, k) => x - A[k]), f = C.map((x, k) => x - A[k]);
                const nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0];
                const area = Math.hypot(nx, ny, nz) / 2;
                const up = area > 0 ? Math.abs(ny) / (area * 2) : 0;
                const height = ((A[1] + B[1] + C[1]) / 3 - low) / Math.max(1e-6, high - low);
                const cx = Math.floor(u * CELLS), cy = Math.floor(v * CELLS);
                const x = Math.min(info.width - 1, Math.floor(u * info.width)), y = Math.min(info.height - 1, Math.floor(v * info.height));
                const key = `${cx},${cy}`;
                const cell = cells.get(key) ?? { cx, cy, area: 0, y: 0, top: 0, rgb: [...data.slice((y * info.width + x) * 4, (y * info.width + x) * 4 + 3)] };
                cell.area += area;
                cell.y += height * area;
                if (up > 0.7 && height > 0.6) cell.top += area;
                cells.set(key, cell);
                total += area;
            }
        }
    }
    console.log(`\n${name}`);
    for (const c of [...cells.values()].sort((a, b) => b.area - a.area).slice(0, 14)) {
        const hex = c.rgb.map((n) => n.toString(16).padStart(2, '0')).join('');
        console.log(`  cell ${String(c.cx).padStart(2)},${String(c.cy).padStart(2)}  ${String(Math.round((c.area / total) * 100)).padStart(3)}%  #${hex}  -> ${stuffOf(c.cx, c.cy).padEnd(8)} height ${(c.y / c.area).toFixed(2)}  roof/bonnet ${String(Math.round((c.top / c.area) * 100)).padStart(3)}%`);
    }
}
