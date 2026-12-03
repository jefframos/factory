// CarStats.ts
//
// Each car's ratings (1 to 10), the garage's (an arcade racer's five): its speed (its top speed), its acceleration, its
// handling (how quickly it answers the steering, and how well it holds a bend), its fuel (how far a full tank takes it)
// and its boost (how hard the nitro pushes). The rival cars race on theirs; the player's own car is upgraded, a level at a
// time, each a step more. And each its weight, unseen and never upgraded (a heavy car shoves a light one aside in a bump,
// and is hardly moved by it). STAT_PHYSICS is how a rating becomes the driving's numbers.
//
// The 45 cars' speed, acceleration, handling and weight came from their shapes (low: fast, quick and grippy; big: heavy,
// slow to get going; long: faster, less nimble), by hand from there; their fuel from their size (a big car, a big tank),
// their boost from how quick they are (fuelOf, boostOf). The start car (car-17) is kept middling: the upgrades are where it
// gets good.

import { gradeOf } from './RaceCars';

/** A rating's name (the garage's, upgraded). */
export type StatKey = 'speed' | 'accel' | 'handling' | 'fuel' | 'boost';
export const STAT_KEYS: StatKey[] = ['speed', 'accel', 'handling', 'fuel', 'boost'];

/** A car's ratings, and its weight (1 to 10 too: unseen, never upgraded). */
export type CarStats = Record<StatKey, number> & { weight: number };

/** The ratings the cars were measured with (their fuel and boost from these). */
type Measured = { speed: number; accel: number; handling: number; weight: number };

/** The ratings' range. */
export const STAT_RANGE = { min: 1, max: 10 };

/**
 * A rating made the driving's numbers: each [at 1, at 10], in between in a straight line. Speed: the top speed (units a
 * second). Acceleration: units a second, each second. Handling: how quickly the car follows the steering (higher:
 * snappier), how fast the keys steer (units a second), its grip in a bend (a bend's push outward is divided by it).
 * Fuel: how far a full tank goes (units). Boost: the nitro's top speed (times). Weight: its mass (a bump's push shared by
 * the masses).
 */
export const STAT_PHYSICS = {
    top: [26, 42],
    accel: [4, 12],
    follow: [5, 13],
    keySpeed: [9, 16],
    grip: [0.6, 1.5],
    tank: [450, 1300],
    boost: [1.25, 1.65],
    mass: [0.7, 1.9],
};

/** The upgrades: levels a rating has, how much each adds, what each level costs (coins). */
export const UPGRADE = { levels: 5, step: 0.6, cost: [60, 120, 220, 360, 550] };

/**
 * The upgrade cards' levels: past the garage's 5 they go on, 15 in all, in three tiers of 5 (orange, purple, red); each
 * tier's level a smaller step up the rating (it's clamped at the top too).
 */
export const UPGRADE_TIERS = { per: 5, most: 15, steps: [0.6, 0.4, 0.3] };

/** What `level` upgrade levels add to a rating (each tier's levels its own step). */
export function upgradeBonus(level: number): number {
    let bonus = 0;
    for (let k = 0; k < level; k++) bonus += UPGRADE_TIERS.steps[Math.min(UPGRADE_TIERS.steps.length - 1, Math.floor(k / UPGRADE_TIERS.per))];
    return bonus;
}

/** The cars' ratings (their sizes, length x width x height, after: what they came from). */
export const CAR_STATS: Record<string, Measured> = {
    'car-01': { speed: 3.5, accel: 2.5, handling: 3, weight: 7 }, // 5.91 x 2.53 x 2.36
    'car-02': { speed: 6, accel: 5, handling: 4.5, weight: 5 }, // 5.48 x 2.37 x 1.77
    'car-03': { speed: 5.5, accel: 5, handling: 5, weight: 5.5 }, // 5.36 x 2.55 x 1.78
    'car-04': { speed: 4.5, accel: 3.5, handling: 3.5, weight: 6 }, // 5.99 x 2.53 x 2.05
    'car-05': { speed: 5.5, accel: 4.5, handling: 5, weight: 5.5 }, // 5.49 x 2.55 x 1.88
    'car-06': { speed: 6, accel: 7.5, handling: 6, weight: 2.5 }, // 4.13 x 2.05 x 1.51
    'car-07': { speed: 3, accel: 2, handling: 3.5, weight: 8 }, // 5.79 x 2.99 x 2.61
    'car-08': { speed: 5, accel: 5.5, handling: 5, weight: 4 }, // 4.66 x 2.26 x 1.81
    'car-09': { speed: 5, accel: 5, handling: 5, weight: 5 }, // 4.66 x 2.62 x 1.81
    'car-10': { speed: 4.5, accel: 5, handling: 4, weight: 5 }, // 5.21 x 2.17 x 1.97
    'car-11': { speed: 6, accel: 7.5, handling: 6.5, weight: 2 }, // 3.70 x 2.05 x 1.51
    'car-12': { speed: 4.5, accel: 5, handling: 5.5, weight: 4.5 }, // 4.57 x 2.43 x 1.88
    'car-13': { speed: 4.5, accel: 5, handling: 5, weight: 5 }, // 4.57 x 2.43 x 1.88
    'car-14': { speed: 4.5, accel: 5.5, handling: 5, weight: 4.5 }, // 4.57 x 2.43 x 1.88
    'car-15': { speed: 2.5, accel: 3, handling: 4, weight: 6 }, // 4.57 x 2.43 x 2.56
    'car-16': { speed: 4.5, accel: 5, handling: 4, weight: 4.5 }, // 4.79 x 2.17 x 1.93
    'car-17': { speed: 5, accel: 5, handling: 5, weight: 4 }, // 4.85 x 2.39 x 1.37 (the start car: middling)
    'car-18': { speed: 5, accel: 5, handling: 6, weight: 4.5 }, // 4.53 x 2.65 x 1.77
    'car-19': { speed: 5.5, accel: 5.5, handling: 6, weight: 4.5 }, // 4.52 x 2.65 x 1.73
    'car-20': { speed: 3, accel: 4, handling: 4.5, weight: 6 }, // 4.46 x 2.74 x 2.14
    'car-21': { speed: 6, accel: 5, handling: 4.5, weight: 5.5 }, // 5.90 x 2.53 x 1.78
    'car-22': { speed: 4.5, accel: 5, handling: 5, weight: 4.5 }, // 4.47 x 2.38 x 1.93
    'car-23': { speed: 3.5, accel: 4.5, handling: 4, weight: 5 }, // 4.47 x 2.38 x 2.14
    'car-24': { speed: 5.5, accel: 4.5, handling: 4.5, weight: 6 }, // 5.90 x 2.53 x 1.81
    'car-25': { speed: 5.5, accel: 4.5, handling: 5, weight: 5.5 }, // 5.50 x 2.62 x 1.81
    'car-26': { speed: 5.5, accel: 5, handling: 5.5, weight: 5.5 }, // 5.22 x 2.62 x 1.80
    'car-27': { speed: 5.5, accel: 5, handling: 4.5, weight: 6 }, // 5.89 x 2.53 x 1.78
    'car-28': { speed: 5.5, accel: 5.5, handling: 5, weight: 4.5 }, // 5.17 x 2.44 x 1.70
    'car-29': { speed: 5.5, accel: 5, handling: 5.5, weight: 4.5 }, // 4.87 x 2.49 x 1.76
    'car-30': { speed: 6.5, accel: 6.5, handling: 5.5, weight: 4 }, // 4.83 x 2.41 x 1.52
    'car-31': { speed: 5, accel: 5.5, handling: 5, weight: 5 }, // 4.87 x 2.49 x 1.74
    'car-32': { speed: 6.5, accel: 6, handling: 6, weight: 3.5 }, // 4.83 x 2.41 x 1.52
    'car-33': { speed: 6.5, accel: 6, handling: 5.5, weight: 4 }, // 4.98 x 2.23 x 1.61
    'car-34': { speed: 3.5, accel: 4.5, handling: 4.5, weight: 5 }, // 4.46 x 2.49 x 2.01
    'car-35': { speed: 6, accel: 6.5, handling: 6, weight: 4 }, // 4.74 x 2.49 x 1.61
    'car-36': { speed: 6.5, accel: 6.5, handling: 6, weight: 4 }, // 4.83 x 2.41 x 1.52
    'car-37': { speed: 6.5, accel: 6.5, handling: 5.5, weight: 4 }, // 4.83 x 2.41 x 1.52
    'car-38': { speed: 6.5, accel: 6.5, handling: 5.5, weight: 4.5 }, // 5.06 x 2.41 x 1.51
    'car-39': { speed: 6, accel: 5.5, handling: 5.5, weight: 4.5 }, // 4.90 x 2.44 x 1.67
    'car-40': { speed: 7, accel: 6.5, handling: 6.5, weight: 3.5 }, // 4.91 x 2.39 x 1.44
    'car-41': { speed: 5, accel: 6, handling: 5.5, weight: 4 }, // 4.50 x 2.26 x 1.68
    'car-42': { speed: 4.5, accel: 6, handling: 5.5, weight: 3.5 }, // 4.26 x 2.30 x 1.79
    'car-43': { speed: 6, accel: 3.5, handling: 4, weight: 6.5 }, // 7.13 x 2.53 x 1.85
    'car-44': { speed: 5.5, accel: 5.5, handling: 5.5, weight: 4.5 }, // 4.53 x 2.49 x 1.75
    'car-45': { speed: 3, accel: 2.5, handling: 4, weight: 8 }, // 5.29 x 2.99 x 2.61
};

const MIDDLING: Measured = { speed: 5, accel: 5, handling: 5, weight: 5 };

/** To the nearest half, within the range. */
const half = (rating: number) => Math.max(STAT_RANGE.min, Math.min(STAT_RANGE.max, Math.round(rating * 2) / 2));
/** A car's fuel: its size (a heavy car carries a big tank). */
const fuelOf = (car: Measured) => half(1.5 + car.weight * 0.75);
/** A car's boost: how quick it is (a fast, quick car's nitro pushes harder). */
const boostOf = (car: Measured) => half(1 + (car.speed + car.accel) * 0.4);

/**
 * The ratings by how cool a car is (the editor's grade, 1 to 5): each grade's level (a plain car's ratings low, a cool
 * one's high: a wide gap), and how much of its measured character shows round that level (its shape: a light car quick,
 * a big one slow off the line; 0: every car of a grade alike).
 */
export const GRADE_STATS = { levels: [2.5, 4, 5.5, 7, 8.5], character: 0.45 };

/** A car's own ratings: its grade's level, its character round it (one not listed: middling); its weight as measured. */
export function baseStats(vehicle: string): CarStats {
    const car = CAR_STATS[vehicle] ?? MIDDLING;
    const grade = Math.max(1, Math.min(5, Math.round(gradeOf(vehicle))));
    const level = GRADE_STATS.levels[grade - 1];
    const around = (rating: number) => half(level + (rating - 5) * GRADE_STATS.character);
    return {
        speed: around(car.speed), accel: around(car.accel), handling: around(car.handling),
        fuel: around(fuelOf(car)), boost: around(boostOf(car)), weight: car.weight,
    };
}

/** A car's ratings with its upgrade levels on them (never past the top). */
export function statsWith(vehicle: string, levels: Partial<CarStats>): CarStats {
    const stats = baseStats(vehicle);
    for (const key of STAT_KEYS) stats[key] = Math.min(STAT_RANGE.max, stats[key] + upgradeBonus(levels[key] ?? 0));
    return stats;
}

/** The driving's numbers for these ratings. */
export interface Handling {
    top: number;
    accel: number;
    follow: number;
    keySpeed: number;
    grip: number;
    /** How far a full tank goes (units); the nitro's top speed (times). */
    tank: number;
    boost: number;
    mass: number;
}

export function handlingOf(stats: CarStats): Handling {
    const at = ([low, high]: number[], rating: number) => low + ((high - low) * (rating - STAT_RANGE.min)) / (STAT_RANGE.max - STAT_RANGE.min);
    return {
        top: at(STAT_PHYSICS.top, stats.speed),
        accel: at(STAT_PHYSICS.accel, stats.accel),
        follow: at(STAT_PHYSICS.follow, stats.handling),
        keySpeed: at(STAT_PHYSICS.keySpeed, stats.handling),
        grip: at(STAT_PHYSICS.grip, stats.handling),
        tank: at(STAT_PHYSICS.tank, stats.fuel),
        boost: at(STAT_PHYSICS.boost, stats.boost),
        mass: at(STAT_PHYSICS.mass, stats.weight),
    };
}

/** What the next level of a rating costs (undefined: it's at the top). */
export function upgradeCost(level: number): number | undefined {
    return level < UPGRADE.levels ? UPGRADE.cost[level] : undefined;
}
