// check-paint.mjs: how much of each vehicle's body (not its wheels) is paint, glass, chrome, rubber, plastic, light
// (its _MAT, from tools/build-cars.mjs), by area, in percent. A car with little paint can hardly be repainted.
// node games/race/tools/check-paint.mjs (from the repo's root).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import fs from 'node:fs';
const dir = 'public/race/models/cars';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const names = ['paint', 'glass', 'chrome', 'rubber', 'plastic', 'light'];
const rows = [];
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) {
    const doc = await io.read(`${dir}/${file}`);
    await doc.transform(dequantize());
    const area = new Array(6).fill(0);
    for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION'), mat = p.getAttribute('_MAT'), wheel = p.getAttribute('_WHEEL');
        const idx = p.getIndices();
        const n = idx ? idx.getCount() : pos.getCount();
        const at = (i) => (idx ? idx.getScalar(i) : i);
        for (let i = 0; i < n; i += 3) {
            const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
            if (wheel && wheel.getScalar(a) > 0) continue;
            const A = pos.getElement(a, []), B = pos.getElement(b, []), C = pos.getElement(c, []);
            const u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]);
            const x = u[1] * w[2] - u[2] * w[1], y = u[2] * w[0] - u[0] * w[2], z = u[0] * w[1] - u[1] * w[0];
            area[Math.round(mat.getScalar(a))] += Math.hypot(x, y, z) / 2;
        }
    }
    const total = area.reduce((s, v) => s + v, 0);
    rows.push([file.replace('.glb', ''), ...area.map((v) => Math.round((v / total) * 100))]);
}
console.log('car       ' + names.map((n) => n.padStart(7)).join(''));
for (const r of rows) console.log(r[0].padEnd(10) + r.slice(1).map((v) => String(v).padStart(7)).join('') + (r[1] < 35 ? '   <-- little paint' : ''));
