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
    for (const r of rects) {
        if (!crosses(from.x, from.z, to.x, to.z, r, pad)) continue;
        // (Inside it already: no way round from here.)
        if (from.x > r.x0 - pad && from.x < r.x1 + pad && from.z > r.z0 - pad && from.z < r.z1 + pad) continue;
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
