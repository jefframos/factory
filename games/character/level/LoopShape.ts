// LoopShape.ts: a level's loops and boost pads (LevelTypes `loops`, `boosts`) as plain data. The game builds the meshes
// and rides vehicles round the loops (game/GymVehicles.ts); the level editor draws the same shapes.
//
// A loop (the race game's kind, games/race TrackGenerator.makeLoop): its way in starts on the ground at (`x`, `z`) heading
// toward `turns` (quarter turns: 0 toward +z, 1 toward +x...), goes all the way round a circle standing up ahead (its
// middle `radius` up), drifting sideways as it goes, so its way out comes down `shift` beside its way in (+: to the
// rider's right), heading on the same way. `w` wide, low rails along both edges.
//
// A boost pad: `w` wide, `length` long, centred at (`x`, `z`), its arrows pointing toward `turns`. A vehicle driving over
// it the way it points is pushed up to `speed` (m/s), past its own top speed, fading back after.

import type { LevelBoost, LevelLoop } from './LevelTypes';

export const LOOP_DEFAULTS = { radius: 8, w: 4, shift: 5, turns: 0, color: '#3f8fe0' } as const;
export const BOOST_DEFAULTS = { w: 3, length: 3, turns: 0, speed: 32 } as const;
/** The speed a vehicle needs going into a loop this big to get round (m/s; `gravity` m/s²): over its top it must still
 *  press on the track (v² / r >= g there), losing 2r of height's worth on the way up: v² >= 5 g r. */
export function loopEntrySpeed(radius: number, gravity = 20): number { return Math.sqrt(5 * gravity * radius); }

/**
 * The boost pad built in at a loop's way in (its `boost`: the pad's speed; 0: none; unset: enough to get round, with
 * some to spare), as wide as its track, 3 m long, ending where the loop starts.
 */
export function loopPad(loop: LevelLoop): LevelBoost | undefined {
    const speed = loop.boost ?? Math.ceil(loopEntrySpeed(loop.radius) * 1.06 + 2);
    if (!(speed > 0)) return undefined;
    const { heading } = loopAxes(loop);
    return { x: loop.x - heading[0] * 1.6, z: loop.z - heading[2] * 1.6, w: loop.w, length: 3, turns: loop.turns ?? 0, speed, ...(loop.base ? { base: loop.base } : {}) };
}

/** The loop's rails (m high) and its track's thickness. */
const RAIL = 0.5;
const THICK = 0.5;

export interface LoopSample {
    /** Where its track's middle is, its way along (unit), toward its middle (unit), and across (unit, the rider's right). */
    pos: [number, number, number];
    ahead: [number, number, number];
    up: [number, number, number];
    right: [number, number, number];
    /** How far along it is (m). */
    s: number;
}

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Its heading (way in), and the rider's right on the way in. */
export function loopAxes(loop: LevelLoop): { heading: V3; side: V3 } {
    const angle = (loop.turns ?? 0) * Math.PI / 2;
    const heading: V3 = [Math.sin(angle), 0, Math.cos(angle)];
    // (The rider's right, facing along `heading`: heading x up.)
    return { heading, side: cross(heading, [0, 1, 0]) };
}

/** The loop's path, a sample every `step` m along it (the first at its way in, the last at its way out). */
export function loopPath(loop: LevelLoop, step = 0.25): LoopSample[] {
    const R = loop.radius;
    const shift = loop.shift ?? LOOP_DEFAULTS.shift;
    const { heading, side } = loopAxes(loop);
    const start: V3 = [loop.x, loop.base ?? 0, loop.z];
    const drift = (theta: number) => shift * (theta - Math.sin(theta)) / (Math.PI * 2);
    const point = (theta: number): V3 => add(add(add(start, heading, R * Math.sin(theta)), [0, 1, 0], R * (1 - Math.cos(theta))), side, drift(theta));
    // (Its length measured finely, then a sample each `step` along it.)
    const fine = 2400;
    const lengths = [0];
    let previous = point(0);
    for (let k = 1; k <= fine; k++) {
        const next = point(k / fine * Math.PI * 2);
        lengths.push(lengths[k - 1] + Math.hypot(...sub(next, previous)));
        previous = next;
    }
    const total = lengths[fine];
    const count = Math.max(16, Math.round(total / step));
    const out: LoopSample[] = [];
    let k = 0;
    for (let m = 0; m <= count; m++) {
        const want = m / count * total;
        while (k < fine - 1 && lengths[k + 1] < want) k++;
        const t = (want - lengths[k]) / Math.max(1e-9, lengths[k + 1] - lengths[k]);
        const theta = (k + t) / fine * Math.PI * 2;
        const pos = point(theta);
        // (The path's derivative: along the heading, up, and the drift sideways.)
        const ahead = unit(add(add([0, R * Math.sin(theta), 0], heading, R * Math.cos(theta)), side, shift * (1 - Math.cos(theta)) / (Math.PI * 2)));
        const middle = add(add(start, [0, 1, 0], R), side, drift(theta));
        let up = sub(middle, pos);
        up = unit(add(up, ahead, -dot(up, ahead)));
        out.push({ pos, ahead, up, right: unit(cross(ahead, up)), s: want });
    }
    // (Its ends exactly level, heading on the way it came in.)
    for (const end of [out[0], out[out.length - 1]]) { end.ahead = [...heading]; end.up = [0, 1, 0]; end.right = [...side]; }
    return out;
}

/** The loop's triangles (x, y, z per corner, three a triangle), each facing out: the track (its inside and outside),
 *  its two edges, and a rail along each side. */
export function loopTriangles(loop: LevelLoop, path = loopPath(loop)): number[] {
    const half = loop.w / 2;
    const out: number[] = [];
    const tri = (a: V3, b: V3, c: V3) => out.push(...a, ...b, ...c);
    // (A strip between two edges along the path: `edge(sample)` gives a corner; `flip` turns its faces the other way.)
    const strip = (a: (p: LoopSample) => V3, b: (p: LoopSample) => V3, flip = false) => {
        for (let i = 0; i + 1 < path.length; i++) {
            const [p, q] = [path[i], path[i + 1]];
            const [a0, b0, a1, b1] = [a(p), b(p), a(q), b(q)];
            if (flip) { tri(a0, a1, b1); tri(a0, b1, b0); } else { tri(a0, b0, b1); tri(a0, b1, a1); }
        }
    };
    const at = (p: LoopSample, across: number, lift: number): V3 => add(add(p.pos, p.right, across), p.up, lift);
    // The track: its inside (driven on, facing toward the middle), its outside, its edges.
    strip((p) => at(p, -half, 0), (p) => at(p, half, 0));
    strip((p) => at(p, -half, -THICK), (p) => at(p, half, -THICK), true);
    strip((p) => at(p, -half, -THICK), (p) => at(p, -half, 0));
    strip((p) => at(p, half, -THICK), (p) => at(p, half, 0), true);
    // The rails: a thin wall along each edge, both faces.
    for (const across of [-half, half]) {
        strip((p) => at(p, across, 0), (p) => at(p, across, RAIL));
        strip((p) => at(p, across, 0), (p) => at(p, across, RAIL), true);
    }
    return out;
}

/** A boost pad's corners (x, z) and its way (unit x, z). */
export function boostFrame(boost: LevelBoost): { forward: [number, number]; corners: [number, number][] } {
    const angle = (boost.turns ?? 0) * Math.PI / 2;
    const forward: [number, number] = [Math.sin(angle), Math.cos(angle)];
    const across: [number, number] = [forward[1], -forward[0]];
    const [hl, hw] = [boost.length / 2, boost.w / 2];
    const corner = (u: number, v: number): [number, number] => [boost.x + forward[0] * u + across[0] * v, boost.z + forward[1] * u + across[1] * v];
    return { forward, corners: [corner(-hl, -hw), corner(-hl, hw), corner(hl, hw), corner(hl, -hw)] };
}

/** Whether (x, z) is on the pad. */
/** How far over or under a boost pad's `base` it still pushes (m): a bump or a deck's edge, not the floor above or below. */
export const BOOST_REACH = 0.6;

export function onBoost(boost: LevelBoost, x: number, z: number, y?: number): boolean {
    if (y !== undefined && Math.abs(y - (boost.base ?? 0)) > BOOST_REACH) return false;
    const { forward } = boostFrame(boost);
    const dx = x - boost.x;
    const dz = z - boost.z;
    const u = dx * forward[0] + dz * forward[1];
    const v = dx * forward[1] - dz * forward[0];
    return Math.abs(u) <= boost.length / 2 && Math.abs(v) <= boost.w / 2;
}

/**
 * Riding round a loop (m along it, m/s along it): gravity along the track slows it up the way and speeds it down; too
 * slow over the top (its grip on the track: the speed's pull outward less than gravity's away from it) it falls off.
 * `gravity` m/s², `radius` the loop's. Returns the new state, and whether it fell.
 */
export function rideLoop(state: { s: number; speed: number }, path: readonly LoopSample[], radius: number, gravity: number, delta: number): { fell: boolean } {
    const here = sampleAt(path, state.s);
    // (Gravity along the track; a little rolling drag.)
    state.speed -= (gravity * here.ahead[1] + 0.15 * Math.sign(state.speed)) * delta;
    state.s += state.speed * delta;
    const now = sampleAt(path, state.s);
    // (Upside down enough that gravity pulls it off the track, faster than the turn presses it on.)
    return { fell: now.up[1] < 0 && state.speed * state.speed / radius < -gravity * now.up[1] };
}

/** The path at `s` m along it (between its samples), clamped to its ends. */
export function sampleAt(path: readonly LoopSample[], s: number): LoopSample {
    const total = path[path.length - 1].s;
    const clamped = Math.min(Math.max(s, 0), total);
    let low = 0;
    let high = path.length - 1;
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (path[middle].s <= clamped) low = middle; else high = middle;
    }
    const [a, b] = [path[low], path[high]];
    const t = b.s > a.s ? (clamped - a.s) / (b.s - a.s) : 0;
    const mix = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const ahead = unit(mix(a.ahead, b.ahead));
    const up = unit(mix(a.up, b.up));
    return { pos: mix(a.pos, b.pos), ahead, up, right: unit(cross(ahead, up)), s: clamped };
}
