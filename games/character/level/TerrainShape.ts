// TerrainShape.ts: a level's terrains (LevelTypes `terrains`): rolling hills and mountains as a height grid, plain data
// (no THREE): the game builds it into a mesh it walks and drives on (MeshCollision, as the ramps), the level editor draws
// the same.
//
// A terrain is `w` x `d` round (`x`, `z`), on the ground: seeded value noise (`seed`: the same seed, the same hills),
// its features about `scale` m across, up to `height` m. Low ground stays flat (meadows to ride across), higher ground
// rises into mountains, `detail` roughens them. It falls to the ground over its last `edge` m all round, so it meets
// the flat level. No slope steeper than `maxSlope` degrees along x or z (peaks are cut down to it: a vehicle can always
// climb it; across a cell's diagonal up to ~1.4x as steep, under MeshCollision's walkable 48 at the default).

import type { LevelTerrain } from './LevelTypes';

export const TERRAIN_DEFAULTS = {
    height: 7, scale: 22, detail: 0.35, cell: 1, edge: 8, maxSlope: 30, seed: 1,
    color: '#7fa86a', rock: '#8f877c', peak: '#eef2f4',
} as const;

/** A terrain sampled: (cols + 1) x (rows + 1) heights, a `cell` apart, from (x0, z0); row by row along x. */
export interface TerrainGrid { cols: number; rows: number; x0: number; z0: number; cell: number; heights: Float32Array }

/** A seeded hash of a lattice point, 0..1. */
function hash(ix: number, iz: number, seed: number): number {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. */
function noise(x: number, z: number, seed: number): number {
    const [ix, iz] = [Math.floor(x), Math.floor(z)];
    const [fx, fz] = [x - ix, z - iz];
    // (Quintic easing: no creases along the lattice lines.)
    const [u, v] = [fx * fx * fx * (fx * (fx * 6 - 15) + 10), fz * fz * fz * (fz * (fz * 6 - 15) + 10)];
    const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed), c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise (`octaves` layers, each twice as fine and half as strong), 0..1. */
function fbm(x: number, z: number, seed: number, octaves: number): number {
    let [sum, amplitude, total, frequency] = [0, 1, 0, 1];
    for (let o = 0; o < octaves; o++) {
        sum += noise(x * frequency, z * frequency, seed + o * 101) * amplitude;
        total += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    return sum / total;
}

const smoothstep = (a: number, b: number, t: number) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * (3 - 2 * k);
};

/** The terrain's heights (see the top of this file). */
export function terrainGrid(terrain: LevelTerrain): TerrainGrid {
    const t = { ...TERRAIN_DEFAULTS, ...terrain };
    const cell = Math.max(0.25, t.cell);
    const cols = Math.max(1, Math.round(t.w / cell));
    const rows = Math.max(1, Math.round(t.d / cell));
    const [x0, z0] = [t.x - (cols * cell) / 2, t.z - (rows * cell) / 2];
    const heights = new Float32Array((cols + 1) * (rows + 1));
    const scale = Math.max(1, t.scale);
    for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
            const [x, z] = [x0 + c * cell, z0 + r * cell];
            // (The big shapes: low ground flat, higher ground rising into mountains.)
            const shape = smoothstep(0.38, 0.78, fbm(x / scale, z / scale, t.seed, 3));
            // (Roughness, stronger up high.)
            const rough = (fbm(x / (scale * 0.25), z / (scale * 0.25), t.seed + 977, 2) - 0.5) * t.detail * (0.3 + shape);
            const fromEdge = Math.min(c * cell, (cols - c) * cell, r * cell, (rows - r) * cell);
            const fall = smoothstep(0, Math.max(1e-3, t.edge), fromEdge);
            heights[r * (cols + 1) + c] = Math.max(0, (shape + rough) * t.height * fall);
        }
    }
    limitSlope(heights, cols, rows, cell * Math.tan((Math.min(60, Math.max(5, t.maxSlope)) * Math.PI) / 180));
    return { cols, rows, x0, z0, cell, heights };
}

/** Cuts peaks down until no two neighbours (along x or z) differ by more than `rise` (never raises: edges stay 0). */
function limitSlope(heights: Float32Array, cols: number, rows: number, rise: number): void {
    const at = (c: number, r: number) => r * (cols + 1) + c;
    for (let pass = 0; pass < 200; pass++) {
        let changed = false;
        for (let r = 0; r <= rows; r++) {
            for (let c = 0; c <= cols; c++) {
                const i = at(c, r);
                for (const j of [c < cols ? at(c + 1, r) : -1, r < rows ? at(c, r + 1) : -1]) {
                    if (j < 0) continue;
                    if (heights[i] - heights[j] > rise) { heights[i] = heights[j] + rise; changed = true; }
                    else if (heights[j] - heights[i] > rise) { heights[j] = heights[i] + rise; changed = true; }
                }
            }
        }
        if (!changed) return;
    }
}

/** The height at (x, z) on a terrain's grid (between its points: as its triangles have it, near enough); off it: 0. */
export function terrainHeightAt(grid: TerrainGrid, x: number, z: number): number {
    const [u, v] = [(x - grid.x0) / grid.cell, (z - grid.z0) / grid.cell];
    if (u < 0 || v < 0 || u > grid.cols || v > grid.rows) return 0;
    const [c, r] = [Math.min(grid.cols - 1, Math.floor(u)), Math.min(grid.rows - 1, Math.floor(v))];
    const [fu, fv] = [u - c, v - r];
    const h = (cc: number, rr: number) => grid.heights[rr * (grid.cols + 1) + cc];
    return (h(c, r) * (1 - fu) + h(c + 1, r) * fu) * (1 - fv) + (h(c, r + 1) * (1 - fu) + h(c + 1, r + 1) * fu) * fv;
}

/**
 * The terrain's triangles in the world (x, y, z per corner, three corners a triangle, facing up), unshared (a low-poly
 * look: each triangle its own colour), and each corner's colour (r, g, b, 0..1): grass, rock where steep, snow up high.
 */
export function terrainTriangles(terrain: LevelTerrain, grid = terrainGrid(terrain)): { positions: number[]; colors: number[] } {
    const t = { ...TERRAIN_DEFAULTS, ...terrain };
    const { cols, rows, x0, z0, cell, heights } = grid;
    const [grass, rock, peak] = [rgb(t.color), rgb(t.rock), rgb(t.peak)];
    const positions: number[] = [];
    const colors: number[] = [];
    const point = (c: number, r: number): [number, number, number] => [x0 + c * cell, heights[r * (cols + 1) + c], z0 + r * cell];
    const triangle = (a: [number, number, number], b: [number, number, number], d: [number, number, number]) => {
        positions.push(...a, ...b, ...d);
        // (Its colour: by how steep it is (its normal's y) and how high its middle is; a little speckle so it isn't flat.)
        const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const [vx, vy, vz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const up = Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
        const high = (a[1] + b[1] + d[1]) / 3 / Math.max(1e-3, t.height);
        const steep = smoothstep(0.93, 0.8, up);
        const snow = smoothstep(0.62, 0.8, high) * (1 - steep * 0.7);
        const speckle = 0.94 + hash(Math.round(a[0] * 7), Math.round(a[2] * 7), t.seed) * 0.12;
        const color = [0, 1, 2].map((k) => ((grass[k] * (1 - steep) + rock[k] * steep) * (1 - snow) + peak[k] * snow) * speckle);
        for (let corner = 0; corner < 3; corner++) colors.push(...color);
    };
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const [p00, p10, p01, p11] = [point(c, r), point(c + 1, r), point(c, r + 1), point(c + 1, r + 1)];
            // (The diagonal alternating, so the hills don't all lean one way. Wound counter-clockwise seen from above.)
            if ((c + r) % 2 === 0) { triangle(p00, p01, p11); triangle(p00, p11, p10); }
            else { triangle(p00, p01, p10); triangle(p10, p01, p11); }
        }
    }
    return { positions, colors };
}

/** '#rrggbb' (sRGB, as colours are written) as linear 0..1: three reads vertex colours as linear. */
function rgb(hex: string): [number, number, number] {
    const n = parseInt(hex.replace('#', ''), 16);
    const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return [linear((n >> 16 & 255) / 255), linear((n >> 8 & 255) / 255), linear((n & 255) / 255)];
}
