// RailShape.ts: a level's grind rails (LevelTypes `rails`), plain data (no THREE): the path a rider slides along
// (game/RailGrind: on foot, and vehicles that can grind), and the posts it stands on. The game draws it as a pipe along
// railPath()'s samples, the level editor the same.
//
// A rail runs through its `points` (x, y, z: its middle line, y its height), rounded smoothly between them (a
// Catmull-Rom curve through each: two points, a straight bar), `radius` thick. Riders slide on its top (y + radius).

import type { LevelRail } from './LevelTypes';

export const RAIL_DEFAULTS = { radius: 0.07, color: '#d9dde3', postColor: '#5d6670', posts: true, postSpacing: 4 } as const;

/** One sample of a rail's middle line: where (`pos`), which way along it (`ahead`, unit), how far along (`s`, m). */
export interface RailSample { pos: [number, number, number]; ahead: [number, number, number]; s: number }

/** The rail's middle line, sampled about every `step` m along it (first to last point). */
export function railPath(rail: LevelRail, step = 0.25): RailSample[] {
    const points = rail.points.map((p) => [p.x, p.y, p.z] as [number, number, number]);
    if (points.length < 2) return [];
    const raw: [number, number, number][] = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
        const span = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
        const count = Math.max(1, Math.ceil(span / step));
        for (let k = 0; k < count; k++) raw.push(catmullRom(p0, p1, p2, p3, k / count));
    }
    raw.push(points[points.length - 1]);
    const samples: RailSample[] = [];
    let s = 0;
    raw.forEach((pos, i) => {
        if (i > 0) s += Math.hypot(pos[0] - raw[i - 1][0], pos[1] - raw[i - 1][1], pos[2] - raw[i - 1][2]);
        const [a, b] = [raw[Math.max(0, i - 1)], raw[Math.min(raw.length - 1, i + 1)]];
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const length = Math.hypot(d[0], d[1], d[2]) || 1;
        samples.push({ pos, ahead: [d[0] / length, d[1] / length, d[2] / length], s });
    });
    return samples;
}

/** Centripetal Catmull-Rom between p1 and p2 at t (0..1): no loops or overshoot where points bunch up. */
function catmullRom(p0: number[], p1: number[], p2: number[], p3: number[], t: number): [number, number, number] {
    const knot = (a: number[], b: number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const u = t1 + (t2 - t1) * t;
    const lerp = (a: number[], b: number[], ta: number, tb: number) => a.map((v, k) => (tb - u) / (tb - ta) * v + (u - ta) / (tb - ta) * b[k]);
    const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
    const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3);
    const c = lerp(b1, b2, t1, t2);
    return [c[0], c[1], c[2]];
}

/** The rail at `s` m along it (clamped to its ends): its middle and its way along, between samples. */
export function railAt(path: readonly RailSample[], s: number): { pos: [number, number, number]; ahead: [number, number, number] } {
    const total = path[path.length - 1].s;
    const at = Math.min(total, Math.max(0, s));
    let lo = 0, hi = path.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (path[mid].s <= at) lo = mid; else hi = mid;
    }
    const [a, b] = [path[lo], path[hi]];
    const k = b.s > a.s ? (at - a.s) / (b.s - a.s) : 0;
    const mix = (u: number[], v: number[]) => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k] as [number, number, number];
    const ahead = mix(a.ahead, b.ahead);
    const length = Math.hypot(...ahead) || 1;
    return { pos: mix(a.pos, b.pos), ahead: [ahead[0] / length, ahead[1] / length, ahead[2] / length] };
}

/** The point of the rail's middle line nearest (x, y, z): how far along (`s`), and how far off it is across (flat) and
 *  above it (`up`: + over the line). */
export function closestOnRail(path: readonly RailSample[], x: number, y: number, z: number): { s: number; flat: number; up: number } {
    let best = { s: 0, flat: Infinity, up: 0, distance: Infinity };
    for (let i = 0; i < path.length - 1; i++) {
        const [a, b] = [path[i].pos, path[i + 1].pos];
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const lengthSq = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
        const t = Math.min(1, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / lengthSq));
        const [px, py, pz] = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
        const distance = Math.hypot(x - px, y - py, z - pz);
        if (distance < best.distance) best = { s: path[i].s + (path[i + 1].s - path[i].s) * t, flat: Math.hypot(x - px, z - pz), up: y - py, distance };
    }
    return { s: best.s, flat: best.flat, up: best.up };
}

/** Where its posts stand (x, z, from the ground y `floor` up to the rail's underside `top`): one at each end and about
 *  every `postSpacing` m between, where it's at least 0.3 m up. */
export function railPosts(rail: LevelRail, path = railPath(rail), floor = 0): { x: number; z: number; top: number }[] {
    if ((rail.posts ?? RAIL_DEFAULTS.posts) === false || path.length < 2) return [];
    const total = path[path.length - 1].s;
    const count = Math.max(1, Math.round(total / (rail.postSpacing ?? RAIL_DEFAULTS.postSpacing)));
    const radius = rail.radius ?? RAIL_DEFAULTS.radius;
    const posts: { x: number; z: number; top: number }[] = [];
    for (let i = 0; i <= count; i++) {
        // (Just in from the ends, so the post is under the rail, not past it.)
        const s = Math.min(total - 0.15, Math.max(0.15, (total * i) / count));
        const { pos } = railAt(path, s);
        if (pos[1] - radius - floor >= 0.3) posts.push({ x: pos[0], z: pos[2], top: pos[1] - radius });
    }
    return posts;
}
