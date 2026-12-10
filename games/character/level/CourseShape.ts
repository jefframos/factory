// CourseShape.ts: the boulder course's pieces worked out from the level's `course` (LevelTypes: a path of points and
// a width), as plain numbers (no THREE), so the level editor draws exactly what the game (game/BoulderCourse) builds:
// where you start (just before the foot, facing up it), the summit platform past the top, the boulders' arch over the
// top, the trophy and the return portal on the summit, and which way it all faces.
//
// New courses start as a simple straight slope (simpleSlope); old levels' `features.boulders` turn into the gym's
// original course (GYM_COURSE) when loaded (courseOf).

import type { CoursePoint, LevelCourse, SceneLevel } from './LevelTypes';

/** The gym's original course: a winding ramp north of it, up 13 m. */
export const GYM_COURSE: LevelCourse = {
    path: [{ x: 0, y: 0, z: 20 }, { x: 0, y: 0, z: 24 }, { x: -1.3, y: 3.5, z: 35 }, { x: 1.3, y: 8, z: 48 }, { x: 0, y: 13, z: 62 }, { x: 0, y: 13, z: 64 }],
    width: 9,
    summit: { w: 12, d: 9 },
    boulders: { interval: 2.4, max: 9 },
};

export const COURSE_DEFAULTS = { summit: { w: 12, d: 9 }, boulders: { interval: 2.4, max: 9 } };

/** A new course: a straight slope from (x, z) along +z, 24 m long, 8 m up, 8 m wide. */
export function simpleSlope(x: number, z: number): LevelCourse {
    return { path: [{ x, y: 0, z }, { x, y: 0, z: z + 3 }, { x, y: 8, z: z + 24 }, { x, y: 8, z: z + 27 }], width: 8,
        summit: { ...COURSE_DEFAULTS.summit }, boulders: { ...COURSE_DEFAULTS.boulders } };
}

/** The level's course (an old level's `features.boulders`: the gym's original). */
export function courseOf(level: SceneLevel): LevelCourse | undefined {
    return level.course ?? (level.features?.boulders ? structuredClone(GYM_COURSE) : undefined);
}

type Vec3 = [number, number, number];

export interface CourseLayout {
    /** Where you start (and a fall sends you back): just before the foot; facing up it (rad, 0: +z). */
    start: Vec3; heading: number;
    /** The way it runs at the top (unit x, z), and across it there (its right). */
    along: [number, number]; across: [number, number];
    /** The summit platform: middle and size (a box: its sides along x and z). */
    summit: { center: Vec3; size: Vec3 };
    /** The arch the boulders come from: its posts' middles, its beam's middle and length (across), its height. */
    arch: { posts: [Vec3, Vec3]; beam: Vec3; span: number; top: number };
    trophy: Vec3; portal: Vec3;
}

const flat = (a: CoursePoint, b: CoursePoint): [number, number] => {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const length = Math.hypot(dx, dz) || 1;
    return [dx / length, dz / length];
};

/** The course's pieces from its path (at least 2 points). */
export function courseLayout(course: LevelCourse): CourseLayout {
    const path = course.path;
    if (path.length < 2) throw new Error('A boulder course needs at least 2 points');
    const [foot, next] = [path[0], path[1]];
    const [top, before] = [path[path.length - 1], path[path.length - 2]];
    const first = flat(foot, next);
    const along = flat(before, top);
    const across: [number, number] = [along[1], -along[0]];
    const summit = course.summit ?? COURSE_DEFAULTS.summit;
    // (The platform runs on past the top, overlapping the ramp's end by a metre; its sides along x and z.)
    const reach = summit.d / 2 - 1;
    const alongX = Math.abs(along[0]) > Math.abs(along[1]);
    const at = (out: number, on: number, y: number): Vec3 => [top.x + across[0] * out + along[0] * on, y, top.z + across[1] * out + along[1] * on];
    const half = course.width / 2 + 0.1;
    return {
        start: [foot.x - first[0] * 2, foot.y + 0.02, foot.z - first[1] * 2],
        heading: Math.atan2(first[0], first[1]),
        along, across,
        summit: { center: at(0, reach, top.y - 0.5), size: alongX ? [summit.d, 1, summit.w] : [summit.w, 1, summit.d] },
        arch: { posts: [at(-half, -1, top.y + 1.5), at(half, -1, top.y + 1.5)], beam: at(0, -1, top.y + 3), span: course.width + 1, top: top.y + 3 },
        trophy: at(-3.2, 4, top.y),
        portal: at(3.2, 4, top.y),
    };
}

/** How far up the course a spot is (0: the foot, 1: the top), along the straight line between them. */
export function courseProgress(course: LevelCourse, x: number, z: number): number {
    const [foot, top] = [course.path[0], course.path[course.path.length - 1]];
    const [dx, dz] = [top.x - foot.x, top.z - foot.z];
    const length = dx * dx + dz * dz || 1;
    return Math.min(1, Math.max(0, ((x - foot.x) * dx + (z - foot.z) * dz) / length));
}
