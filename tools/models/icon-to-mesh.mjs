// A 2D icon (a PNG with a transparent background) made a thick 3D piece, as a GLB any game can load: the picture on its
// front and back (the back the front seen through, as a solid's is), cut out along its outline, and a side wall all round it, coloured by
// the picture just inside its outline (past the black line: the body's colour), a little darker. One mesh, one material
// (the picture, its faces cut to the outline as geometry), unlit by default so it looks just as the icon does. The 3D take on the wall game's thick
// pictures (layers of a cut-out), but a real solid with its sides closed.
//
//   node tools/models/icon-to-mesh.mjs <icon.png> <out.glb> [--size 1] [--thick 0.18] [--res 96] [--inset 0.05]
//                                      [--shade 0.75] [--texture 256] [--stroke body|black|edge] [--lit] [--single]
//
//   size     how wide (or tall, the longer) it is, in metres
//   thick    how thick, in metres
//   res      how finely the outline is traced (cells across the longer side)
//   inset    how far in from the outline the sides take their colour (a share of the size; past the black line)
//   shade    how much darker the sides are than that colour (1: not at all)
//   stroke   the sides' colour: body (default: the colour past the black line, as above), black (pure black, as the
//            icons' outline: the piece reads as outlined from any angle; shade and inset unused), edge (the outline's
//            own colour, picked on the line itself, times shade)
//   texture  the picture's size in the GLB (the longer side, pixels)
//   lit      lit by the scene (a standard material) instead of unlit
//   single   faces drawn from their front only (cheaper; the default draws both sides, so no angle shows a hole)
//
// Or from another script: import { iconToGlb } from 'tools/models/icon-to-mesh.mjs' and await iconToGlb(png, glb, options).
// The piece faces +z (its front), y up, its middle at the origin.
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMaterialsUnlit } from '@gltf-transform/extensions';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ShapeUtils, Vector2 } from 'three';

export const ICON_MESH = { size: 1, thick: 0.18, res: 96, inset: 0.05, shade: 0.75, texture: 256, lit: false, cut: 0.5, single: false, stroke: 'body' };
const STROKES = ['body', 'black', 'edge'];

/** The icon at `png` written to `glb` as a thick piece (see the top of this file for the options). */
export async function iconToGlb(png, glb, options = {}) {
    const o = { ...ICON_MESH, ...options };
    if (!STROKES.includes(o.stroke)) throw new Error(`stroke: ${o.stroke} (one of ${STROKES.join(', ')})`);
    // The picture, trimmed to what's there (a pixel's margin kept, for the cut to close), at its size for the GLB.
    const source = sharp(png).ensureAlpha();
    const { data: full, info } = await source.clone().raw().toBuffer({ resolveWithObject: true });
    let [x0, y0, x1, y1] = [info.width, info.height, -1, -1];
    for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
            if (full[(y * info.width + x) * 4 + 3] < 8) continue;
            x0 = Math.min(x0, x);
            y0 = Math.min(y0, y);
            x1 = Math.max(x1, x);
            y1 = Math.max(y1, y);
        }
    }
    if (x1 < 0) throw new Error(`${png}: nothing in it (all transparent)`);
    const pad = Math.ceil(Math.max(x1 - x0, y1 - y0) * 0.02) + 1;
    const crop = { left: Math.max(0, x0 - pad), top: Math.max(0, y0 - pad) };
    crop.width = Math.min(info.width, x1 + pad + 1) - crop.left;
    crop.height = Math.min(info.height, y1 + pad + 1) - crop.top;
    const long = Math.max(crop.width, crop.height);
    const W = Math.max(1, Math.round((crop.width / long) * o.texture));
    const H = Math.max(1, Math.round((crop.height / long) * o.texture));
    const picture = await sharp(png).ensureAlpha().extract(crop).resize(W, H, { fit: 'fill' }).png().toBuffer();
    const pixels = await sharp(picture).raw().toBuffer();
    // The outline's grid: the picture at `res` across its longer side, a transparent cell all round.
    const gw = Math.max(2, Math.round((crop.width / long) * o.res));
    const gh = Math.max(2, Math.round((crop.height / long) * o.res));
    const small = await sharp(picture).resize(gw, gh, { fit: 'fill' }).raw().toBuffer();
    const alpha = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? 0 : small[(y * gw + x) * 4 + 3] / 255);
    // (Between the cells' middles, smoothly: for which way is out.)
    const smooth = (x, y) => {
        const [fx, fy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
        const [tx, ty] = [x - 0.5 - fx, y - 0.5 - fy];
        const top = alpha(fx, fy) * (1 - tx) + alpha(fx + 1, fy) * tx;
        const bottom = alpha(fx, fy + 1) * (1 - tx) + alpha(fx + 1, fy + 1) * tx;
        return top * (1 - ty) + bottom * ty;
    };
    // Marching squares, over the cells' middles: each crossing of the cut is a short piece of the outline (in the
    // picture's shares, 0 to 1 across and down).
    const segments = [];
    const at = (ax, ay, va, bx, by, vb) => {
        const t = (o.cut - va) / (vb - va);
        return [(ax + (bx - ax) * t + 0.5) / gw, (ay + (by - ay) * t + 0.5) / gh];
    };
    for (let y = -1; y < gh; y++) {
        for (let x = -1; x < gw; x++) {
            const v = [alpha(x, y), alpha(x + 1, y), alpha(x + 1, y + 1), alpha(x, y + 1)];
            const inside = v.map((a) => a >= o.cut);
            const code = (inside[0] ? 1 : 0) | (inside[1] ? 2 : 0) | (inside[2] ? 4 : 0) | (inside[3] ? 8 : 0);
            if (code === 0 || code === 15) continue;
            const edge = [
                () => at(x, y, v[0], x + 1, y, v[1]),
                () => at(x + 1, y, v[1], x + 1, y + 1, v[2]),
                () => at(x, y + 1, v[3], x + 1, y + 1, v[2]),
                () => at(x, y, v[0], x, y + 1, v[3]),
            ];
            const middle = (v[0] + v[1] + v[2] + v[3]) / 4 >= o.cut;
            const pairs = {
                1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]],
                9: [[0, 2]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]],
                5: middle ? [[3, 2], [0, 1]] : [[3, 0], [1, 2]],
                10: middle ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]],
            }[code];
            for (const [a, b] of pairs) segments.push([edge[a](), edge[b]()]);
        }
    }
    // Each piece's way out (toward the transparent side), and each end's, the pieces meeting there averaged (smooth sides).
    const key = ([u, v]) => `${Math.round(u * 1e5)},${Math.round(v * 1e5)}`;
    const ends = new Map();
    const outOf = [];
    for (const [p, q] of segments) {
        let n = [q[1] - p[1], -(q[0] - p[0])];
        const l = Math.hypot(...n) || 1;
        n = [n[0] / l, n[1] / l];
        const mid = [((p[0] + q[0]) / 2) * gw, ((p[1] + q[1]) / 2) * gh];
        if (smooth(mid[0] + n[0] * 0.5, mid[1] + n[1] * 0.5) > smooth(mid[0] - n[0] * 0.5, mid[1] - n[1] * 0.5)) n = [-n[0], -n[1]];
        outOf.push(n);
        for (const end of [p, q]) {
            const sum = ends.get(key(end)) ?? [0, 0];
            ends.set(key(end), [sum[0] + n[0], sum[1] + n[1]]);
        }
    }
    const normalAt = (end) => {
        const [nx, ny] = ends.get(key(end));
        const l = Math.hypot(nx, ny) || 1;
        return [nx / l, ny / l];
    };
    // In metres: the longer side `size`, the middle at the origin, y up.
    const sx = (o.size * crop.width) / long;
    const sy = (o.size * crop.height) / long;
    const place = ([u, v], z) => [(u - 0.5) * sx, (0.5 - v) * sy, z];
    const half = o.thick / 2;
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const index = [];
    const vertex = (p, n, uv, shade) => {
        positions.push(...p);
        normals.push(...n);
        uvs.push(...uv);
        colors.push(shade, shade, shade);
        return positions.length / 3 - 1;
    };
    // The front and the back: the outline itself, filled (the pieces chained into loops, the loops triangulated; one
    // inside another is a hole), so the picture's edge is the sides' edge from any angle, no alpha cut to wear away. The
    // back is the front seen through (mirrored, as a solid's back is).
    const chain = new Map();
    segments.forEach(([p, q], s) => {
        for (const end of [p, q]) chain.set(key(end), [...(chain.get(key(end)) ?? []), s]);
    });
    const used = new Set();
    const loops = [];
    segments.forEach((_, first) => {
        if (used.has(first)) return;
        const loop = [];
        let s = first;
        let end = segments[first][0];
        while (s !== undefined && !used.has(s)) {
            used.add(s);
            const [p, q] = segments[s];
            const next = key(p) === key(end) ? q : p;
            loop.push(end);
            end = next;
            s = (chain.get(key(end)) ?? []).find((t) => !used.has(t));
        }
        if (loop.length >= 3) loops.push(loop);
    });
    const area = (loop) => loop.reduce((sum, [u, v], k) => {
        const [u2, v2] = loop[(k + 1) % loop.length];
        return sum + (u * v2 - u2 * v);
    }, 0) / 2;
    const contains = (loop, [u, v]) => {
        let inside = false;
        for (let k = 0, m = loop.length - 1; k < loop.length; m = k++) {
            const [ui, vi] = loop[k];
            const [um, vm] = loop[m];
            if (vi > v !== vm > v && u < ((um - ui) * (v - vi)) / (vm - vi) + ui) inside = !inside;
        }
        return inside;
    };
    // (A loop inside an odd number of others is a hole, in the smallest of them.)
    const depth = loops.map((loop) => loops.filter((other) => other !== loop && contains(other, loop[0])).length);
    const outers = loops.filter((_, k) => depth[k] % 2 === 0);
    for (const outer of outers) {
        const holes = loops.filter((loop, k) => depth[k] % 2 === 1 && contains(outer, loop[0]) && !outers.some((other) => other !== outer && Math.abs(area(other)) < Math.abs(area(outer)) && contains(other, loop[0])));
        const points = [outer, ...holes].flat();
        const triangles = ShapeUtils.triangulateShape(outer.map(([u, v]) => new Vector2(u, v)), holes.map((hole) => hole.map(([u, v]) => new Vector2(u, v))));
        for (const [z, n] of [[half, 1], [-half, -1]]) {
            const first = positions.length / 3;
            for (const point of points) vertex(place(point, z), [0, 0, n], point, 1);
            for (const [a, b, c] of triangles) {
                const [A, B, C] = [a, b, c].map((k) => place(points[k], z));
                const facing = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
                if (facing * n >= 0) index.push(first + a, first + b, first + c);
                else index.push(first + a, first + c, first + b);
            }
        }
    }
    const deep = o.inset / o.size;
    const inward = (end) => {
        const [nx, ny] = normalAt(end);
        const u = end[0] - (nx * deep * long) / crop.width;
        const v = end[1] - (ny * deep * long) / crop.height;
        return [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))];
    };
    // (A side's colour picked from the picture there, so a thin part that's all outline still takes some colour: the
    // first opaque, non-dark pixel walking in.)
    const sideUv = (end) => {
        for (let step = 1; step <= 3; step++) {
            const [u, v] = inward(end).map((c, k) => end[k] + (c - end[k]) * step);
            if (u < 0 || v < 0 || u > 1 || v > 1) break;
            const px = Math.min(W - 1, Math.floor(u * W));
            const py = Math.min(H - 1, Math.floor(v * H));
            const i = (py * W + px) * 4;
            if (pixels[i + 3] > 200 && pixels[i] + pixels[i + 1] + pixels[i + 2] > 120) return [u, v];
        }
        return inward(end);
    };
    // (`edge`: the outline's own colour: the first opaque pixel walking in from the cut, a texel at a time.)
    const edgeUv = (end) => {
        const [nx, ny] = normalAt(end);
        for (let step = 0; step <= 6; step++) {
            const u = Math.min(1, Math.max(0, end[0] - (nx * step) / W));
            const v = Math.min(1, Math.max(0, end[1] - (ny * step) / H));
            const i = (Math.min(H - 1, Math.floor(v * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4;
            if (pixels[i + 3] > 200) return [u, v];
        }
        return end;
    };
    const sideOf = { body: [sideUv, o.shade], black: [edgeUv, 0], edge: [edgeUv, o.shade] }[o.stroke];
    const [sideAt, sideShade] = sideOf;
    segments.forEach(([p, q], s) => {
        const [np, nq] = [normalAt(p), normalAt(q)];
        const n3 = (n) => [n[0], -n[1], 0];
        const [up, uq] = [sideAt(p), sideAt(q)];
        const a = vertex(place(p, half), n3(np), up, sideShade);
        const b = vertex(place(q, half), n3(nq), uq, sideShade);
        const c = vertex(place(p, -half), n3(np), up, sideShade);
        const d = vertex(place(q, -half), n3(nq), uq, sideShade);
        // (Wound to face out.)
        const P = place(p, half);
        const Q = place(q, half);
        const along = [Q[0] - P[0], Q[1] - P[1]];
        // (Triangle a, c, b faces (0, 0, -1) × along = (along.y, -along.x).)
        const cross = [along[1], -along[0]];
        const out = n3(outOf[s]);
        if (cross[0] * out[0] + cross[1] * out[1] >= 0) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
    });
    // The GLB.
    const doc = new Document();
    const buffer = doc.createBuffer();
    const attribute = (array, type) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const texture = doc.createTexture('icon').setImage(new Uint8Array(picture)).setMimeType('image/png');
    const material = doc.createMaterial(path.basename(glb, '.glb'))
        .setBaseColorTexture(texture)
        .setMetallicFactor(0)
        .setRoughnessFactor(0.7)
        // (Both sides of every face drawn: a thin or sharp part of the outline never shows a hole, from any angle.)
        .setDoubleSided(!o.single);
    if (!o.lit) material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
    const primitive = doc.createPrimitive()
        .setAttribute('POSITION', attribute(new Float32Array(positions), 'VEC3'))
        .setAttribute('NORMAL', attribute(new Float32Array(normals), 'VEC3'))
        .setAttribute('TEXCOORD_0', attribute(new Float32Array(uvs), 'VEC2'))
        .setAttribute('COLOR_0', attribute(new Float32Array(colors), 'VEC3'))
        .setIndices(attribute(positions.length / 3 > 65535 ? new Uint32Array(index) : new Uint16Array(index), 'SCALAR'))
        .setMaterial(material);
    const name = path.basename(glb, '.glb');
    const mesh = doc.createMesh(name).addPrimitive(primitive);
    const node = doc.createNode(name).setMesh(mesh);
    doc.createScene(name).addChild(node);
    fs.mkdirSync(path.dirname(glb), { recursive: true });
    await new NodeIO().registerExtensions([KHRMaterialsUnlit]).write(glb, doc);
    return { segments: segments.length, triangles: index.length / 3, width: sx, height: sy };
}

/** A command-line option's value: a number when it reads as one, else the text (--stroke black). */
export function parseOption(value) {
    return value !== undefined && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value;
}

// From the command line.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const files = [];
    const options = {};
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--lit') options.lit = true;
        else if (arg === '--single') options.single = true;
        else if (arg.startsWith('--')) options[arg.slice(2)] = parseOption(args[++i]);
        else files.push(arg);
    }
    if (files.length !== 2) {
        console.log('node tools/models/icon-to-mesh.mjs <icon.png> <out.glb> [--size 1] [--thick 0.18] [--res 96] [--inset 0.05] [--shade 0.75] [--texture 256] [--stroke body|black|edge] [--lit] [--single]');
        process.exit(1);
    }
    const made = await iconToGlb(files[0], files[1], options);
    console.log(`${files[1]}: ${made.width.toFixed(2)} x ${made.height.toFixed(2)} m, ${made.segments} outline pieces, ${made.triangles} triangles`);
}
