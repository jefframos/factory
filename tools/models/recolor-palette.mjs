// Recolours a palette-textured model (flat-colour low poly: every face's UVs sit in one swatch of a small colour-grid
// texture, as the library's animals, KayKit and Kenney packs do) by pointing faces at other swatches, never by tinting
// the material. The output is a proper model: a pink sheep's wool is a pink swatch in its texture.
//
//   node tools/models/recolor-palette.mjs <in.glb> --list
//       the swatches the model uses: cell (column,row), its colour, how many vertices use it
//   node tools/models/recolor-palette.mjs <in.glb> <out.glb> --map "#f2f2f2=#ff9fd6" [--map "5,2=3,1" ...] [--cell 32x128]
//       each --map moves every vertex on one swatch to another colour
//
// A map's left side: a cell ("5,2") or a colour ("#f2f2f2": the used swatch nearest to it). Its right side: a cell, or a
// colour: a swatch already that colour (near enough) is reused, else one is painted into a free cell (all black or
// see-through, used by no vertex), keeping the source swatch's shading (its light-to-dark run, scaled to the new colour).
// The new texture goes inside the GLB (PNG). Cell size: the grid's swatch size in pixels (default 32x128, the library
// animals' colormap.png; Kenney's 4x4-style grids differ).
//
// Or from another script:
//   import { listSwatches, recolorDocument, recolorGlb } from 'tools/models/recolor-palette.mjs';
//   await recolorGlb('in.glb', 'out.glb', { '#f2f2f2': '#ff9fd6' });
//   // or on a gltf-transform Document you already hold: await recolorDocument(document, map, options)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const PALETTE = { cell: [32, 128], same: 10 };

const hex = (rgb) => `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
const parseHex = (text) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(text.trim());
    if (!m) throw new Error(`Not a colour: ${text}`);
    return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
};
const parseCell = (text) => {
    const m = /^(\d+),(\d+)$/.exec(text.trim());
    return m ? [Number(m[1]), Number(m[2])] : undefined;
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The one palette texture the model's materials use (refuses models with none, or with several). */
function paletteTexture(document) {
    const textures = new Set(document.getRoot().listMaterials().map(m => m.getBaseColorTexture()).filter(Boolean));
    if (textures.size !== 1) throw new Error(`Expected one palette texture, found ${textures.size}`);
    return [...textures][0];
}

async function decode(texture) {
    const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
}

/** Every vertex's cell, per primitive: [{ primitive, uv: Float32Array copy, cells: Int32Array (column, row pairs) }]. */
function vertexCells(document, image, cell) {
    const out = [];
    for (const mesh of document.getRoot().listMeshes()) {
        for (const primitive of mesh.listPrimitives()) {
            const accessor = primitive.getAttribute('TEXCOORD_0');
            if (!accessor) continue;
            const uv = new Float32Array(accessor.getCount() * 2);
            const element = [];
            const cells = new Int32Array(accessor.getCount() * 2);
            for (let i = 0; i < accessor.getCount(); i++) {
                accessor.getElement(i, element);
                uv[i * 2] = element[0];
                uv[i * 2 + 1] = element[1];
                // (glTF's UV origin is the image's top left; a UV on a cell's edge belongs to the cell it opens.)
                const x = Math.min(image.width - 1, Math.max(0, Math.floor(element[0] * image.width + 1e-4)));
                const y = Math.min(image.height - 1, Math.max(0, Math.floor(element[1] * image.height + 1e-4)));
                cells[i * 2] = Math.floor(x / cell[0]);
                cells[i * 2 + 1] = Math.floor(y / cell[1]);
            }
            out.push({ primitive, accessor, uv, cells });
        }
    }
    return out;
}

/** A cell's average colour (RGBA over its pixels) and whether it's empty (all black or see-through). */
function cellColour(image, column, row, cell) {
    let r = 0, g = 0, b = 0, a = 0, lit = 0;
    const n = cell[0] * cell[1];
    for (let y = row * cell[1]; y < (row + 1) * cell[1]; y++) {
        for (let x = column * cell[0]; x < (column + 1) * cell[0]; x++) {
            const i = (y * image.width + x) * 4;
            r += image.data[i]; g += image.data[i + 1]; b += image.data[i + 2]; a += image.data[i + 3];
            if (image.data[i + 3] > 8 && image.data[i] + image.data[i + 1] + image.data[i + 2] > 12) lit++;
        }
    }
    return { rgb: [r / n, g / n, b / n], alpha: a / n, empty: lit === 0 };
}

/** The swatches a document's model uses: [{ cell: 'c,r', column, row, colour: '#rrggbb', vertices }]. */
export async function listSwatches(document, options = {}) {
    const cell = options.cell ?? PALETTE.cell;
    const image = await decode(paletteTexture(document));
    const counts = new Map();
    for (const { cells } of vertexCells(document, image, cell)) {
        for (let i = 0; i < cells.length; i += 2) {
            const key = `${cells[i]},${cells[i + 1]}`;
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    return [...counts].map(([key, vertices]) => {
        const [column, row] = key.split(',').map(Number);
        return { cell: key, column, row, colour: hex(cellColour(image, column, row, cell).rgb), vertices };
    }).sort((a, b) => b.vertices - a.vertices);
}

/**
 * Recolours a gltf-transform Document in place. `map`: { from: to } (see the top). Returns what it did:
 * [{ from: 'c,r', to: 'c,r', painted: boolean, vertices }].
 */
export async function recolorDocument(document, map, options = {}) {
    const cell = options.cell ?? PALETTE.cell;
    const texture = paletteTexture(document);
    const image = await decode(texture);
    const columns = Math.floor(image.width / cell[0]), rows = Math.floor(image.height / cell[1]);
    const perPrimitive = vertexCells(document, image, cell);
    const used = new Set();
    for (const { cells } of perPrimitive) for (let i = 0; i < cells.length; i += 2) used.add(`${cells[i]},${cells[i + 1]}`);
    const colours = new Map();
    const colourOf = (column, row) => {
        const key = `${column},${row}`;
        if (!colours.has(key)) colours.set(key, cellColour(image, column, row, cell));
        return colours.get(key);
    };
    const taken = new Set(used);
    const results = [];
    for (const [fromText, toText] of Object.entries(map)) {
        // ---- the swatch to move off ----
        let from = parseCell(fromText);
        if (!from) {
            const want = parseHex(fromText);
            let best;
            for (const key of used) {
                const [c, r] = key.split(',').map(Number);
                const d = distance(colourOf(c, r).rgb, want);
                if (!best || d < best.d) best = { d, cell: [c, r] };
            }
            if (!best) throw new Error('The model uses no swatch');
            from = best.cell;
        }
        if (!used.has(`${from[0]},${from[1]}`)) throw new Error(`The model doesn't use cell ${from.join(',')}`);
        // ---- the swatch to move onto: a cell, a swatch already that colour, or a newly painted one ----
        let to = parseCell(toText);
        let painted = false;
        if (!to) {
            const want = parseHex(toText);
            const source = colourOf(from[0], from[1]);
            for (let r = 0; r < rows && !to; r++) {
                for (let c = 0; c < columns && !to; c++) {
                    const swatch = colourOf(c, r);
                    // (Only a flat swatch counts as "already that colour": a shaded one would change the look.)
                    if (!swatch.empty && distance(swatch.rgb, want) <= (options.same ?? PALETTE.same) && flatness(image, c, r, cell) < 6
                        && flatness(image, from[0], from[1], cell) < 6) to = [c, r];
                }
            }
            if (!to) {
                for (let r = 0; r < rows && !to; r++) {
                    for (let c = 0; c < columns && !to; c++) {
                        if (!taken.has(`${c},${r}`) && colourOf(c, r).empty) to = [c, r];
                    }
                }
                if (!to) throw new Error(`No free cell left in the palette for ${toText}`);
                paint(image, from, to, cell, want, source.rgb);
                colours.delete(`${to[0]},${to[1]}`);
                painted = true;
            }
        }
        taken.add(`${to[0]},${to[1]}`);
        // ---- every vertex on `from` shifted onto `to` (its place inside the cell kept: the shading run too) ----
        const du = (to[0] - from[0]) * cell[0] / image.width, dv = (to[1] - from[1]) * cell[1] / image.height;
        let vertices = 0;
        for (const entry of perPrimitive) {
            for (let i = 0; i < entry.cells.length; i += 2) {
                if (entry.cells[i] !== from[0] || entry.cells[i + 1] !== from[1]) continue;
                entry.uv[i] += du;
                entry.uv[i + 1] += dv;
                entry.cells[i] = to[0];
                entry.cells[i + 1] = to[1];
                entry.changed = true;
                vertices++;
            }
        }
        results.push({ from: from.join(','), to: to.join(','), painted, vertices });
    }
    // ---- the UVs written back (an accessor shared with an untouched primitive is copied first) ----
    for (const entry of perPrimitive) {
        if (!entry.changed) continue;
        let accessor = entry.accessor;
        if (accessor.listParents().filter(p => p.propertyType === 'Primitive').length > 1) {
            accessor = accessor.clone();
            entry.primitive.setAttribute('TEXCOORD_0', accessor);
        }
        accessor.setArray(entry.uv);
    }
    const png = await sharp(image.data, { raw: { width: image.width, height: image.height, channels: 4 } }).png().toBuffer();
    texture.setImage(new Uint8Array(png)).setMimeType('image/png').setURI('');
    return results;
}

/** How much a cell's colour varies (0: one flat colour). */
function flatness(image, column, row, cell) {
    let min = Infinity, max = -Infinity;
    for (let y = row * cell[1]; y < (row + 1) * cell[1]; y += 4) {
        for (let x = column * cell[0]; x < (column + 1) * cell[0]; x += 4) {
            const i = (y * image.width + x) * 4;
            const l = luminance([image.data[i], image.data[i + 1], image.data[i + 2]]);
            min = Math.min(min, l);
            max = Math.max(max, l);
        }
    }
    return max - min;
}

/** Paints cell `to` in `colour`, each pixel as light relative to `colour` as the source's pixel is to its average. */
function paint(image, from, to, cell, colour, average) {
    const base = Math.max(1, luminance(average));
    for (let y = 0; y < cell[1]; y++) {
        for (let x = 0; x < cell[0]; x++) {
            const s = ((from[1] * cell[1] + y) * image.width + from[0] * cell[0] + x) * 4;
            const d = ((to[1] * cell[1] + y) * image.width + to[0] * cell[0] + x) * 4;
            const shade = luminance([image.data[s], image.data[s + 1], image.data[s + 2]]) / base;
            for (let k = 0; k < 3; k++) image.data[d + k] = Math.max(0, Math.min(255, Math.round(colour[k] * shade)));
            image.data[d + 3] = image.data[s + 3];
        }
    }
}

function io() { return new NodeIO().registerExtensions(ALL_EXTENSIONS); }

/** File to file: reads `input`, recolours (`map`), writes `output`. Returns recolorDocument's report. */
export async function recolorGlb(input, output, map, options = {}) {
    const document = await io().read(input);
    const results = await recolorDocument(document, map, options);
    await io().write(output, document);
    return results;
}

// ---- command line ----
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const take = (name) => { const found = []; for (let i = 0; i < args.length; i++) if (args[i] === name) found.push(args.splice(i--, 2)[1]); return found; };
    const cellText = take('--cell')[0];
    const options = cellText ? { cell: cellText.split('x').map(Number) } : {};
    const list = args.includes('--list');
    const maps = take('--map');
    const [input, output] = args.filter(a => a !== '--list');
    if (!input || (!list && (!output || !maps.length))) {
        console.error('Usage: recolor-palette.mjs <in.glb> --list | <in.glb> <out.glb> --map "from=to" [--map ...] [--cell 32x128]');
        process.exit(1);
    }
    if (list) {
        for (const s of await listSwatches(await io().read(input), options)) console.log(`${s.cell.padEnd(6)} ${s.colour}  ${s.vertices} vertices`);
    } else {
        const map = Object.fromEntries(maps.map(m => { const at = m.indexOf('='); return [m.slice(0, at), m.slice(at + 1)]; }));
        for (const r of await recolorGlb(input, output, map, options)) console.log(`${r.from} → ${r.to}${r.painted ? ' (painted)' : ''}: ${r.vertices} vertices`);
    }
}
