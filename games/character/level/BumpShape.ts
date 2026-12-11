// BumpShape.ts: a level's speed bumps (LevelTypes `bumps`) as triangles, plain data: the game builds them into meshes it
// walks and drives on (MeshCollision, as the ramps), the level editor draws the same.
//
// A bump is a rounded hump `w` across, `length` along the way over it (toward `turns`, quarter turns: 0 along z),
// `height` high in its middle, its profile a smooth cos² (no step at either foot). (`x`, `z`) is its middle, on the
// ground (or `base` up).

import type { LevelBump } from './LevelTypes';

export const BUMP_DEFAULTS = { w: 4, length: 2.4, height: 0.35, turns: 0, color: '#f2c14e' } as const;
/** Points along its profile (more: rounder). */
const SEGMENTS = 14;

/** Its footprint (for the editor's selection and the game's checks). */
export function bumpFootprint(bump: LevelBump): { long: number; across: number; angle: number } {
    return { long: bump.length, across: bump.w, angle: (bump.turns ?? 0) * Math.PI / 2 };
}

/** Its height over its floor `u` m along it from its middle (0 past its ends). */
export function bumpProfile(bump: LevelBump, u: number): number {
    const half = bump.length / 2;
    if (Math.abs(u) >= half) return 0;
    const c = Math.cos(Math.PI * u / bump.length);
    return bump.height * c * c;
}

/** The bump's triangles in the world (x, y, z per corner, three corners a triangle), each facing out. */
export function bumpTriangles(bump: LevelBump): number[] {
    const { long, across, angle } = bumpFootprint(bump);
    const base = bump.base ?? 0;
    const half = across / 2;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    // (Local: v across (+ its left), u along its way over; world: turned by `angle` (u along (sin, cos)), at x, z.)
    const at = (v: number, u: number, y: number): [number, number, number] => [bump.x + v * cos + u * sin, base + y, bump.z - v * sin + u * cos];
    const side: [number, number][] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
        const u = -long / 2 + long * i / SEGMENTS;
        side.push([u, bumpProfile(bump, u)]);
    }
    const out: number[] = [];
    /** A triangle (local corners), turned to face `toward` (a world direction). */
    const face = (corners: [number, number, number][], toward: [number, number, number]) => {
        const [a, b, c] = corners.map(([v, u, y]) => at(v, u, y));
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const normal = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const facing = normal[0] * toward[0] + normal[1] * toward[1] + normal[2] * toward[2] >= 0;
        for (const corner of facing ? [a, b, c] : [c, b, a]) out.push(...corner);
    };
    // The top: the profile swept across, facing up.
    for (let i = 0; i < SEGMENTS; i++) {
        const [ua, ya] = side[i];
        const [ub, yb] = side[i + 1];
        face([[-half, ua, ya], [half, ua, ya], [half, ub, yb]], [0, 1, 0]);
        face([[-half, ua, ya], [half, ub, yb], [-half, ub, yb]], [0, 1, 0]);
    }
    // The two sides: down to its floor, facing out across.
    for (const v of [-half, half]) {
        const outward: [number, number, number] = [Math.sign(v) * cos, 0, -Math.sign(v) * sin];
        for (let i = 0; i < SEGMENTS; i++) {
            const [ua, ya] = side[i];
            const [ub, yb] = side[i + 1];
            if (ya > 1e-6 || yb > 1e-6) {
                face([[v, ua, 0], [v, ub, 0], [v, ub, yb]], outward);
                if (ya > 1e-6) face([[v, ua, 0], [v, ub, yb], [v, ua, ya]], outward);
            }
        }
    }
    return out;
}
