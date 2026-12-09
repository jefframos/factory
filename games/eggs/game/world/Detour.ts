// Detour.ts: the way round a box on the ground (Egg Run's lava pools, steps and climb towers). A straight line from A to
// B that crosses one goes by one of its corners instead: the nearest way round. The guide's arrows (World.guidePath) and
// the made-up players (FakePlayers) use it; the player and the guardians have their own collisions.

import * as THREE from 'three';

/** A box on the ground, x and z. */
export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** Whether the segment from a to b crosses the rect grown by `pad` (Liang-Barsky). */
export function crosses(ax: number, az: number, bx: number, bz: number, r: Rect, pad: number): boolean {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dz = bz - az;
    const clip = (p: number, q: number) => {
        if (Math.abs(p) < 1e-9) return q >= 0;
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
        return true;
    };
    return clip(-dx, ax - (r.x0 - pad)) && clip(dx, (r.x1 + pad) - ax) && clip(-dz, az - (r.z0 - pad)) && clip(dz, (r.z1 + pad) - az) && t0 < t1;
}

/**
 * Where to head first, going from `from` to `to` round the boxes: the corner of the first box in the way (grown by
 * `pad`, a little more so the corner itself is clear), the one making the shortest way that reaches it without crossing
 * the box; undefined when the way is clear.
 */
export function detour(from: THREE.Vector3, to: THREE.Vector3, rects: readonly Rect[], pad: number): THREE.Vector3 | undefined {
    let first: Rect | undefined, nearest = Infinity;
    const inside = (p: THREE.Vector3, r: Rect) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.z > r.z0 - pad && p.z < r.z1 + pad;
    for (const r of rects) {
        if (!crosses(from.x, from.z, to.x, to.z, r, pad)) continue;
        // (Inside it already, or going into it: no way round.)
        if (inside(from, r) || inside(to, r)) continue;
        const d = Math.hypot((r.x0 + r.x1) / 2 - from.x, (r.z0 + r.z1) / 2 - from.z);
        if (d < nearest) { nearest = d; first = r; }
    }
    if (!first) return undefined;
    const g = pad + 0.25;
    let best: THREE.Vector3 | undefined, bestLength = Infinity;
    for (const [x, z] of [[first.x0 - g, first.z0 - g], [first.x1 + g, first.z0 - g], [first.x0 - g, first.z1 + g], [first.x1 + g, first.z1 + g]]) {
        if (crosses(from.x, from.z, x, z, first, pad)) continue;
        const length = Math.hypot(x - from.x, z - from.z) + Math.hypot(to.x - x, to.z - z);
        if (length < bestLength) { bestLength = length; best = new THREE.Vector3(x, 0, z); }
    }
    return best;
}

/**
 * Boxes that touch once grown by `pad` (the steps' blocks side by side, a course's pillars closer than two pads), as one
 * box round each group: going round one of them never ends at a corner inside the next (round and round, stuck).
 */
export function merged(rects: readonly Rect[], pad: number): Rect[] {
    const out = rects.map(r => ({ ...r }));
    const touch = (a: Rect, b: Rect) => a.x0 - pad < b.x1 + pad && b.x0 - pad < a.x1 + pad && a.z0 - pad < b.z1 + pad && b.z0 - pad < a.z1 + pad;
    for (let joined = true; joined;) {
        joined = false;
        for (let i = 0; i < out.length && !joined; i++) {
            for (let j = i + 1; j < out.length; j++) {
                if (!touch(out[i], out[j])) continue;
                const a = out[i], b = out.splice(j, 1)[0];
                out[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
                joined = true;
                break;
            }
        }
    }
    return out;
}
