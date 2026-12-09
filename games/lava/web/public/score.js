// score.js: how hard a lava room is (0 easy to 10 very hard), from its layout alone, and the curve the house should
// follow. Plain data in, no three.js: the editor shows it, the room generator (next) can aim at it (node imports it too).
//
// What makes a room hard (points, added up, then eased onto 0-10 so a pile of hazards doesn't run off the top):
//  - its jumps: each by how near the base jump's reach it comes (gap and rise), a jump past the reach (a trampoline's,
//    a mover's timing, a ledge grab) a lot more;
//  - timing: moving blocks on the route (one off the route, a special item's, barely counts);
//  - hazards: arrows, swinging axes, stompers, spinners each; a boulder ramp the most;
//  - small blocks (a narrow landing), and the route's length (more to get through in one go).
// A room that's a run with a few movers for a gem off to the side scores easy; a detour's trampoline or spinner (off the
// way, to the key) counts a quarter.

/** The base jump's reach (gen-chunks' MAX_GAP and MAX_RISE). */
export const REACH = { gap: 2.3, rise: 1 };

/** Points each thing is worth. */
export const SCORE_POINTS = {
    jump: 1.2,          // x (how near the reach)^2, each jump
    pastReach: 3,       // a jump past the base jump's reach (needs a trampoline, a mover, a ledge)
    mover: 1,           // a moving block on the route
    moverOff: 0.2,      // one off it (a special item's)
    narrow: 0.35,       // a landing under 1 m across
    step: 0.12,         // each step of the route
    arrows: 1.4, axes: 1.5, stompers: 1.2, spinners: 1.6, boulders: 3.5, trampolines: 0.6,
};
/** A detour's piece (off the way, optional): this much of one on the way. */
const SIDE_WEIGHT = 0.25;
/** points -> 0..10: 10 * (1 - e^(-points / soft)). */
const SOFT = 14;

export const HOUSE_CURVE = { rooms: 70, every: 5, from: 1.5, to: 8.2, wave: [-1.1, -0.5, 0.1, 0.7, 1.2], easy: { rooms: 10, from: 0.8, to: 2.4 } };

/**
 * The curve the house aims at, room `n` (1 to `rooms`): the first `easy.rooms` gentle (from `easy.from` to `easy.to`, a
 * small wave: a new player's warm-up), then up overall, and in each stretch between teleporters (5 rooms) a ramp
 * to a peak just before the teleporter, then eased back down at the next stretch's start (a breather), never back to
 * where the last one started. The last room (the tower's top) the hardest.
 */
export function targetScore(n, curve = HOUSE_CURVE) {
    if (n >= curve.rooms) return Math.min(10, curve.to + curve.wave.at(-1) + 0.6);
    const wave = curve.wave[(n - 1) % curve.every];
    const easy = curve.easy;
    if (easy && n <= easy.rooms) return Math.max(0.5, easy.from + (easy.to - easy.from) * (n - 1) / Math.max(1, easy.rooms - 1) + wave * 0.3);
    const first = easy ? easy.rooms + 1 : 1, from = easy ? easy.to : curve.from;
    const t = (n - first) / Math.max(1, curve.rooms - first);
    return Math.max(0.5, Math.min(10, from + (curve.to - from) * t + wave));
}

/** A collider record's box (frame), by its list. */
export function colliderBox(list, record) {
    if (list === 'floors') return { x: record.x, z: record.d / 2, w: record.w, d: record.d, y0: 0, y1: record.top };
    if (list === 'props') return { x: record.x, z: record.z, w: 0.8, d: 0.8, y0: record.y, y1: record.y + 0.8 };
    if (list === 'toys') return { x: record.x, z: record.z, w: record.w, d: record.d, y0: record.base ?? 0, y1: record.top };
    return { x: record.x, z: record.z, w: record.w, d: record.d, y0: record.base ?? 0, y1: (record.base ?? 0) + record.h };
}

/** Each route step: its boxes, its reach as one box (a mover's over all its travel) and its top's range, where it shows. */
export function routeSteps(room) {
    return room.route.map((step, i) => {
        let boxes = [], reach, key;
        if (step.kind === 'hop') {
            boxes = [{ x: step.x, z: step.z, w: step.w, d: step.d, y0: 0, y1: step.top }];
            key = `route:${i}`;
        } else if (step.kind === 'path') {
            boxes = step.colliders.map(c => colliderBox(c.list, room[c.list][c.index]));
            key = step.colliders[0] ? `${step.colliders[0].list}:${step.colliders[0].index}` : undefined;
        } else if (step.kind === 'step') {
            const prop = room.props[step.prop];
            boxes = [{ x: prop.x, z: prop.z, w: 1.2, d: 1.2, y0: prop.y, y1: step.top }];
            key = `props:${step.prop}`;
        } else if (step.kind === 'mover') {
            const m = room.movers[step.index];
            boxes = [{ x: m.x, z: m.z, w: m.w, d: m.d, y0: m.y - m.h / 2, y1: m.y + m.h / 2 }];
            const a = m.amount;
            reach = {
                minX: m.x - m.w / 2 - (m.axis === 'x' ? a : 0), maxX: m.x + m.w / 2 + (m.axis === 'x' ? a : 0),
                minZ: m.z - m.d / 2 - (m.axis === 'z' ? a : 0), maxZ: m.z + m.d / 2 + (m.axis === 'z' ? a : 0),
                low: m.y + m.h / 2 - (m.axis === 'y' ? a : 0), high: m.y + m.h / 2 + (m.axis === 'y' ? a : 0),
            };
            key = `movers:${step.index}`;
        }
        if (!boxes.length) boxes = [{ x: 0, z: 0, w: 0, d: 0, y0: 0, y1: 0 }];
        reach ??= {
            minX: Math.min(...boxes.map(b => b.x - b.w / 2)), maxX: Math.max(...boxes.map(b => b.x + b.w / 2)),
            minZ: Math.min(...boxes.map(b => b.z - b.d / 2)), maxZ: Math.max(...boxes.map(b => b.z + b.d / 2)),
            low: Math.max(...boxes.map(b => b.y1)), high: Math.max(...boxes.map(b => b.y1)),
        };
        const last = boxes.at(-1);
        const at = step.kind === 'path' && boxes.length > 1 ? [last.x, last.y1, last.z]
            : [(reach.minX + reach.maxX) / 2, reach.high, (reach.minZ + reach.maxZ) / 2];
        return { number: i + 1, index: i, step, boxes, reach, at, key };
    });
}

/** From one step to the next, at best (a mover where it helps most): the gap edge to edge, the rise top to top. */
export function jump(a, b) {
    const gx = Math.max(0, b.reach.minX - a.reach.maxX, a.reach.minX - b.reach.maxX);
    const gz = Math.max(0, b.reach.minZ - a.reach.maxZ, a.reach.minZ - b.reach.maxZ);
    const gap = Math.hypot(gx, gz);
    const rise = b.reach.low - a.reach.high;
    const near = Math.max(gap / REACH.gap, rise / REACH.rise);
    return { gap, rise, near, past: gap > REACH.gap || rise > REACH.rise };
}

/** A room's score (0-10) and what made it (each part's points, and counts). */
export function scoreRoom(room) {
    const P = SCORE_POINTS;
    const steps = routeSteps(room);
    const parts = [];
    const add = (label, points, detail = '') => { if (points > 0.01) parts.push({ label, points, detail }); };

    let jumpPoints = 0, past = 0, hardest = 0;
    for (let i = 1; i < steps.length; i++) {
        const j = jump(steps[i - 1], steps[i]);
        if (j.past) past++;
        else jumpPoints += P.jump * Math.max(0, j.near) ** 2;
        hardest = Math.max(hardest, j.near);
    }
    add('Jumps', jumpPoints, `${steps.length - 1} jumps, the hardest ${Math.round(hardest * 100)}% of the reach`);
    add('Past the base jump', past * P.pastReach, `${past} (a trampoline, a mover or a ledge)`);

    const onRoute = new Set(room.route.filter(s => s.kind === 'mover').map(s => s.index));
    const offRoute = room.movers.length - onRoute.size;
    add('Moving blocks', onRoute.size * P.mover, `${onRoute.size} on the route`);
    add('Moving blocks (side)', offRoute * P.moverOff, `${offRoute} off the route`);

    const narrow = steps.filter(s => s.step.kind === 'hop' && Math.min(s.step.w, s.step.d) < 1).length;
    add('Narrow landings', narrow * P.narrow, `${narrow} under 1 m`);
    add('Route length', steps.length * P.step, `${steps.length} steps`);

    // (A detour's pieces (`side`) are optional: a quarter as hard. The key's up there, the way doesn't need it.)
    const counts = {}, sides = {};
    for (const hazard of room.hazards) {
        for (const def of hazard.defs ?? [hazard]) {
            counts[hazard.kind] = (counts[hazard.kind] ?? 0) + 1;
            if (def.side) sides[hazard.kind] = (sides[hazard.kind] ?? 0) + 1;
        }
    }
    const NAMES = { arrows: 'Arrow traps', axes: 'Swinging axes', stompers: 'Stompers', spinners: 'Spinners', boulders: 'Boulders', trampolines: 'Trampolines' };
    for (const [kind, count] of Object.entries(counts)) {
        const side = sides[kind] ?? 0;
        add(NAMES[kind] ?? kind, (count - side + side * SIDE_WEIGHT) * (P[kind] ?? 1), side ? `${count} (${side} on a detour)` : `${count}`);
    }

    const points = parts.reduce((sum, part) => sum + part.points, 0);
    const score = Math.round(100 * 10 * (1 - Math.exp(-points / SOFT))) / 100;
    return { score, points, parts, steps, hazards: counts, past };
}

/** How far off the curve: 'on' (within 1), 'near' (within 2), 'off'. */
export function fit(score, target) {
    const off = Math.abs(score - target);
    return off <= 1 ? 'on' : off <= 2 ? 'near' : 'off';
}

/** What a room has, as short tags (to spread them over the house): each with a letter and a colour. */
export const FEATURES = {
    arrows: { name: 'arrows', letter: 'A', color: '#ff6b5e' },
    axes: { name: 'axe', letter: 'X', color: '#ff9f43' },
    stompers: { name: 'stomper', letter: 'S', color: '#f368e0' },
    spinners: { name: 'spinner', letter: 'P', color: '#feca57' },
    boulders: { name: 'boulders', letter: 'B', color: '#c8a27a' },
    trampolines: { name: 'trampoline', letter: 'T', color: '#48dbfb' },
    movers: { name: 'movers', letter: 'M', color: '#1fc8d6' },
    jumps: { name: 'big jumps', letter: 'J', color: '#a29bfe' },
};
export function features(room) {
    if (!room) return [];
    const result = scoreRoom(room);
    const kinds = Object.keys(result.hazards).filter(kind => FEATURES[kind]);
    if (room.route.some(s => s.kind === 'mover')) kinds.push('movers');
    if (result.past > 0) kinds.push('jumps');
    return kinds;
}

/**
 * The safe platform just inside a room's way in (the game adds it, RoomJson.ts; check-house reviews with it): where the
 * doorway at `entryX` (across x: ENTRY_X after a turn, the middle after a straight corridor) opens onto lava, a block
 * the doorway's width, 2.2 deep, at the way in's height (smaller, down to 2.4 by 1.2, to stay off the room's own blocks).
 * Undefined when something already stands there (or nothing that small fits).
 */
export function entryLanding(room, entryX) {
    const HALF = 7.85, WALL = 0.3, WIDE = 4.6, DEEP = 2.2;
    entryX ??= 0;
    const px = entryX, pz = WALL + 0.8;
    const over = (x, z, w, d) => Math.abs(px - x) <= w / 2 && Math.abs(pz - z) <= d / 2;
    const covered = room.route.some(s => s.kind === 'hop' && over(s.x, s.z, s.w, s.d))
        || room.toys.some(t => over(t.x, t.z, t.w, t.d)) || room.blocks.some(b => over(b.x, b.z, b.w, b.d))
        || room.hidden.some(b => over(b.x, b.z, b.w, b.d)) || room.floors.some(f => over(f.x, f.d / 2, f.w, f.d));
    if (covered) return undefined;
    const first = room.route[0];
    const start = room.start ?? (first && first.kind !== 'mover' ? first.top : 0.5);
    const boxes = [...room.route.filter(s => s.kind === 'hop'), ...room.toys, ...room.blocks, ...room.hidden];
    for (const [w, d] of [[WIDE, DEEP], [WIDE, 1.6], [WIDE, 1.2], [3.4, 1.2], [2.4, 1.2]]) {
        const edge = HALF - w / 2 - 0.05;
        const box = { x: Math.round(Math.max(-edge, Math.min(edge, entryX)) * 100) / 100, z: WALL + d / 2, w, d, top: start };
        if (boxes.every(b => Math.abs(b.x - box.x) >= (b.w + w) / 2 + 0.05 || Math.abs(b.z - box.z) >= (b.d + d) / 2 + 0.05)) return box;
    }
    return undefined;
}
