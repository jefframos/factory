// recolor.ts: recolours a palette-textured model in the browser, the way tools/models/recolor-palette.mjs does on
// disk: faces are moved to other swatches of the palette (their UVs shifted a whole cell), and a colour the palette
// hasn't got is painted into a free cell, keeping the source swatch's shading. Never a tint: a pink sheep's wool is a
// pink swatch in its own texture. Works on any flat-colour palette model (the library animals, KayKit, Kenney):
// one base-colour texture, a grid of swatches (the animals': 32 x 128 px cells on 512 x 512).
//
// A map's keys: 'body' (the swatch most vertices use), 'accent' (the second), a cell 'column,row', or a colour
// '#rrggbb' (the used swatch nearest it). Values: a colour '#rrggbb' (an existing flat swatch that colour is reused, else
// one is painted) or a cell 'column,row'.

import * as THREE from 'three';

export type ColorMap = Readonly<Record<string, string>>;

/** The palette's swatch size (px) and how near a colour must be to reuse a swatch instead of painting one. */
export const PALETTE = { cell: [32, 128] as [number, number], same: 10 };

type Rgb = [number, number, number];
const luminance = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function parseHex(text: string): Rgb {
    const m = /^#?([0-9a-f]{6})$/i.exec(text.trim());
    if (!m) throw new Error(`Not a colour: ${text}`);
    return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
}
function parseCell(text: string): [number, number] | undefined {
    const m = /^(\d+),(\d+)$/.exec(text.trim());
    return m ? [Number(m[1]), Number(m[2])] : undefined;
}

interface Palette { canvas: HTMLCanvasElement; pixels: ImageData; width: number; height: number }

function readPalette(texture: THREE.Texture): Palette {
    const image = texture.image as CanvasImageSource & { width: number; height: number };
    if (!image?.width) throw new Error('Recolour: the palette texture has no image yet');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Recolour: no 2D canvas');
    // (glTF textures aren't flipped: the image's top row is v = 0, as the UVs read it.)
    context.drawImage(image, 0, 0);
    return { canvas, pixels: context.getImageData(0, 0, canvas.width, canvas.height), width: canvas.width, height: canvas.height };
}

function cellStats(p: Palette, column: number, row: number, cell: [number, number]): { rgb: Rgb; empty: boolean; spread: number } {
    let r = 0, g = 0, b = 0, lit = 0, min = Infinity, max = -Infinity;
    const n = cell[0] * cell[1];
    for (let y = row * cell[1]; y < (row + 1) * cell[1]; y++) {
        for (let x = column * cell[0]; x < (column + 1) * cell[0]; x++) {
            const i = (y * p.width + x) * 4, d = p.pixels.data;
            r += d[i]; g += d[i + 1]; b += d[i + 2];
            if (d[i + 3] > 8 && d[i] + d[i + 1] + d[i + 2] > 12) lit++;
            const l = luminance([d[i], d[i + 1], d[i + 2]]);
            min = Math.min(min, l);
            max = Math.max(max, l);
        }
    }
    return { rgb: [r / n, g / n, b / n], empty: lit === 0, spread: max - min };
}

/** Paints `to` in `colour`, each pixel as light relative to `colour` as `from`'s pixel is to `from`'s average. */
function paint(p: Palette, from: [number, number], to: [number, number], cell: [number, number], colour: Rgb, average: Rgb): void {
    const base = Math.max(1, luminance(average));
    const d = p.pixels.data;
    for (let y = 0; y < cell[1]; y++) {
        for (let x = 0; x < cell[0]; x++) {
            const s = ((from[1] * cell[1] + y) * p.width + from[0] * cell[0] + x) * 4;
            const t = ((to[1] * cell[1] + y) * p.width + to[0] * cell[0] + x) * 4;
            const shade = luminance([d[s], d[s + 1], d[s + 2]]) / base;
            for (let k = 0; k < 3; k++) d[t + k] = Math.max(0, Math.min(255, Math.round(colour[k] * shade)));
            d[t + 3] = d[s + 3];
        }
    }
}

/** The swatches a model uses, most vertices first: [{ cell: 'c,r', colour: '#rrggbb', vertices }]. */
export function listSwatches(model: THREE.Object3D, cell = PALETTE.cell): { cell: string; colour: string; vertices: number }[] {
    const { palette, meshes } = gather(model);
    const p = readPalette(palette);
    const counts = countCells(meshes, p, cell);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([key, vertices]) => {
        const [c, r] = key.split(',').map(Number);
        const rgb = cellStats(p, c, r, cell).rgb;
        return { cell: key, colour: `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`, vertices };
    });
}

function gather(model: THREE.Object3D): { palette: THREE.Texture; meshes: THREE.Mesh[] } {
    const meshes: THREE.Mesh[] = [];
    const textures = new Set<THREE.Texture>();
    model.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        meshes.push(mesh);
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
            const map = (m as THREE.MeshStandardMaterial).map;
            if (map) textures.add(map);
        }
    });
    if (textures.size !== 1) throw new Error(`Recolour: expected one palette texture, found ${textures.size}`);
    return { palette: [...textures][0], meshes };
}

function cellOf(u: number, v: number, p: Palette, cell: [number, number]): [number, number] {
    const x = Math.min(p.width - 1, Math.max(0, Math.floor(u * p.width + 1e-4)));
    const y = Math.min(p.height - 1, Math.max(0, Math.floor(v * p.height + 1e-4)));
    return [Math.floor(x / cell[0]), Math.floor(y / cell[1])];
}

function countCells(meshes: THREE.Mesh[], p: Palette, cell: [number, number]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const mesh of meshes) {
        const uv = mesh.geometry.getAttribute('uv');
        if (!uv) continue;
        for (let i = 0; i < uv.count; i++) {
            const key = cellOf(uv.getX(i), uv.getY(i), p, cell).join(',');
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    return counts;
}

/**
 * Recolours `model` in place: its meshes get their own geometry (UVs moved) and materials with a new palette texture
 * (the source's settings). Run it on a template, then clone that for each instance (they share both). Returns what
 * moved where: [{ from: 'c,r', to: 'c,r', painted }].
 */
export function recolorModel(model: THREE.Object3D, map: ColorMap, cell = PALETTE.cell): { from: string; to: string; painted: boolean }[] {
    const entries = Object.entries(map);
    if (!entries.length) return [];
    const { palette, meshes } = gather(model);
    const p = readPalette(palette);
    const columns = Math.floor(p.width / cell[0]), rows = Math.floor(p.height / cell[1]);
    const counts = countCells(meshes, p, cell);
    const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([key]) => key.split(',').map(Number) as [number, number]);
    const taken = new Set(counts.keys());
    const moves: { from: [number, number]; to: [number, number]; painted: boolean }[] = [];
    for (const [key, value] of entries) {
        let from: [number, number] | undefined = key === 'body' ? ranked[0] : key === 'accent' ? ranked[1] : parseCell(key);
        if (!from && key.startsWith('#')) {
            const want = parseHex(key);
            from = ranked.reduce<[number, number] | undefined>((best, c) => !best
                || distance(cellStats(p, ...c, cell).rgb, want) < distance(cellStats(p, ...best, cell).rgb, want) ? c : best, undefined);
        }
        if (!from) continue; // (No accent on a one-colour model: nothing to move.)
        let to = parseCell(value);
        let painted = false;
        if (!to) {
            const want = parseHex(value);
            const source = cellStats(p, from[0], from[1], cell);
            // (Only a flat swatch counts as "already that colour", and only for a flat source: shading must match.)
            for (let r = 0; r < rows && !to; r++) {
                for (let c = 0; c < columns && !to; c++) {
                    const s = cellStats(p, c, r, cell);
                    if (!s.empty && s.spread < 6 && source.spread < 6 && distance(s.rgb, want) <= PALETTE.same) to = [c, r];
                }
            }
            for (let r = 0; r < rows && !to; r++) {
                for (let c = 0; c < columns && !to; c++) if (!taken.has(`${c},${r}`) && cellStats(p, c, r, cell).empty) to = [c, r];
            }
            if (!to) throw new Error(`Recolour: no free cell left in the palette for ${value}`);
            if (!sameCell(to, from)) { paint(p, from, to, cell, want, source.rgb); painted = true; }
        }
        taken.add(`${to[0]},${to[1]}`);
        moves.push({ from, to, painted });
    }
    // ---- the UVs: every vertex on a moved swatch shifted to its new one (where in the cell kept) ----
    for (const mesh of meshes) {
        const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
        if (!uv) continue;
        let geometry: THREE.BufferGeometry | undefined;
        let next: THREE.BufferAttribute | undefined;
        for (let i = 0; i < uv.count; i++) {
            const at = cellOf(uv.getX(i), uv.getY(i), p, cell);
            const move = moves.find(m => sameCell(m.from, at));
            if (!move) continue;
            if (!next) {
                geometry = mesh.geometry.clone();
                next = geometry.getAttribute('uv') as THREE.BufferAttribute;
            }
            next.setXY(i, uv.getX(i) + (move.to[0] - move.from[0]) * cell[0] / p.width,
                uv.getY(i) + (move.to[1] - move.from[1]) * cell[1] / p.height);
        }
        if (geometry && next) { next.needsUpdate = true; mesh.geometry = geometry; }
    }
    // ---- the new palette, on copies of the materials ----
    p.canvas.getContext('2d')!.putImageData(p.pixels, 0, 0);
    const texture = new THREE.CanvasTexture(p.canvas);
    for (const key of ['flipY', 'colorSpace', 'magFilter', 'minFilter', 'wrapS', 'wrapT', 'anisotropy', 'generateMipmaps', 'offset', 'repeat', 'rotation', 'center', 'channel'] as const) {
        const value = palette[key];
        if (value instanceof THREE.Vector2) (texture[key] as THREE.Vector2).copy(value);
        else (texture as unknown as Record<string, unknown>)[key] = value;
    }
    texture.needsUpdate = true;
    const copies = new Map<THREE.Material, THREE.Material>();
    const swap = (m: THREE.Material) => {
        let copy = copies.get(m);
        if (!copy) {
            copy = m.clone();
            (copy as THREE.MeshStandardMaterial).map = texture;
            copies.set(m, copy);
        }
        return copy;
    };
    for (const mesh of meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    return moves.map(m => ({ from: m.from.join(','), to: m.to.join(','), painted: m.painted }));
}

const sameCell = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
