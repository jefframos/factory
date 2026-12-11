// RampShape.ts: a level's ramps (LevelTypes `ramps`) as triangles, plain data: the game builds them into meshes it walks
// and drives on (MeshCollision: the slope is ground, the sides and back are walls), the level editor draws the same.
//
// A ramp is `w` wide and rises `height` over `length` toward `turns` (quarter turns: 0 up toward +z, 1 toward +x...),
// then runs flat for `top` (a table top; 0 a kicker, its back a wall). (`x`, `z`) is the middle of its whole footprint
// (`length` + `top` long), on the ground (or `base` up).

import type { LevelRamp } from './LevelTypes';

export const RAMP_DEFAULTS = { w: 3, length: 4, height: 1.2, top: 0, turns: 0, color: '#c7a26b' } as const;

/** Its footprint's corners and size along its way up (for the editor's selection and the game's checks). */
export function rampFootprint(ramp: LevelRamp): { long: number; across: number; angle: number } {
    return { long: ramp.length + (ramp.top ?? 0), across: ramp.w, angle: (ramp.turns ?? 0) * Math.PI / 2 };
}

/** The ramp's triangles in the world (x, y, z per corner, three corners a triangle), each facing out. */
export function rampTriangles(ramp: LevelRamp): number[] {
    const { long, across, angle } = rampFootprint(ramp);
    const base = ramp.base ?? 0;
    const h = ramp.height;
    const half = across / 2;
    const u0 = -long / 2;
    const u1 = u0 + ramp.length;
    const u2 = long / 2;
    // Its outline from the side (along its way up, height): the slope, the flat top, down the back.
    const side: [number, number][] = [[u0, 0], [u1, h], ...(u2 > u1 + 1e-6 ? [[u2, h] as [number, number]] : []), [u2, 0]];
    // (Local: v across (+ its left), u along its way up; world: turned by `angle` (u along (sin, cos)), at x, z.)
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const at = (v: number, u: number, y: number): [number, number, number] => [ramp.x + v * cos + u * sin, base + y, ramp.z - v * sin + u * cos];
    const local: [number, number, number][][] = [];
    const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]) => {
        local.push([a, b, c], [a, c, d]);
    };
    // The top surfaces and the back: each outline edge swept across (no back: the last edge, the way down, left out).
    const edges = ramp.back === false ? side.length - 2 : side.length - 1;
    for (let i = 0; i < edges; i++) {
        const [ua, ya] = side[i];
        const [ub, yb] = side[i + 1];
        quad([-half, ua, ya], [half, ua, ya], [half, ub, yb], [-half, ub, yb]);
    }
    // The two sides: the outline as a fan, each side.
    for (const v of [-half, half]) {
        for (let i = 1; i + 1 < side.length; i++) local.push([[v, ...side[0]], [v, ...side[i]], [v, ...side[i + 1]]]);
    }
    // (Each triangle turned to face out: away from the middle of the shape (it's convex).)
    const middle = [0, (u0 + u2) / 2, h / 3];
    const out: number[] = [];
    for (const triangle of local) {
        const [a, b, c] = triangle.map(([v, u, y]) => [v, u, y]);
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        // (Local axes v, u, y are a left-handed set against world x, z, y; the cross product (v, u, y) points out when
        // positive against the centroid offset, and its corner order then flips in the world: so test, then swap.)
        const normal = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const centre = [(a[0] + b[0] + c[0]) / 3 - middle[0], (a[1] + b[1] + c[1]) / 3 - middle[1], (a[2] + b[2] + c[2]) / 3 - middle[2]];
        const facesOut = normal[0] * centre[0] + normal[1] * centre[1] + normal[2] * centre[2] > 0;
        const corners = facesOut ? [c, b, a] : [a, b, c];
        for (const [v, u, y] of corners) out.push(...at(v, u, y));
    }
    return out;
}
