// VehicleTypes.ts: the vehicles' data (vehicles/vehicles.json, set up in the Tool Studio's Vehicles mode): which model,
// how big, and how a rider sits in it, the camera behind it and how it drives. Plain data, no THREE: the game, the
// studio and the tests share it.
//
// Every point is in the vehicle's own frame once fitted: metres, the origin on the ground under its middle, +z its front,
// +x its left (the rider faces +z). `hands` (and `feet`) are the left ones; the right mirror them (-x). The legs are the
// pack's sitting clip's, or on `feet` (a bike's pegs) when given.
//
// Its moving parts are found by name in the model (tools/build-vehicle-models.mjs makes them so): WheelFront / WheelBack
// (or any `wheel`), SteerPivot (steers; the hands follow it), ForkSlider and Swingarm (the suspension), Part_* (fly off
// in a crash).

export interface VehiclePoint { x: number; y: number; z: number }

/** What kind of vehicle it is: its chase camera is its kind's (the catalog's `cameras`), shared by every one of them. */
export type VehicleKind = 'car' | 'bike' | 'mower';
export const VEHICLE_KINDS: readonly VehicleKind[] = ['car', 'bike', 'mower'];

/** The chase camera: how far behind, how high (m). */
export interface VehicleCamera { distance: number; height: number }

/** Each kind's chase camera, when the catalog doesn't say. */
export const CAMERA_DEFAULTS: Record<VehicleKind, VehicleCamera> = {
    car: { distance: 12, height: 4.6 },
    bike: { distance: 7.5, height: 3.1 },
    mower: { distance: 8.5, height: 3.7 },
};

export interface VehicleDrive {
    /** Top speed forward, and backward (m/s). */
    speed: number;
    reverse: number;
    /** Speeding up, and slowing down or braking (m/s a second). */
    accel: number;
    brake: number;
    /** Turning at full lock and speed (radians a second); slower than `turnFrom` m/s turns less (none standing still). */
    turn: number;
    turnFrom: number;
    /** Leaning into a turn at full lock and speed (radians; 0: it doesn't lean, a tractor). */
    lean: number;
    /** A hop off the ground (jump; m/s up; 0: none). */
    hop: number;
    /** A car's body on its springs (radians; 0: none): it rolls out of turns, squats speeding up and dives braking. */
    bodyRoll: number;
    /** A car's handbrake (SPACE held; 0: none, 1: loose): its back steps out, it slides round on less grip. */
    drift: number;
}

/** The springs (when the model has a ForkSlider or a Swingarm): how far they give (m), how stiff, how damped. */
export interface VehicleSuspension { travel: number; stiffness: number; damping: number }

/** Crashing: into something at `speed` m/s or more, or landing at `landing` m/s or more down (0: never). The rider
 * ragdolls and its Part_* pieces fly apart, then it's put back together where it stopped. */
export interface VehicleCrash { speed: number; landing: number }

/** A mower's blade (Mow's saw): its middle (x across, y up, z along), its radius (m). Driven over grass, it cuts all of
 *  it from the vehicle's middle out to the blade, the blade's width across (game/GymGrass.ts). */
export interface VehicleBlade { x: number; y: number; z: number; radius: number }

export interface VehicleDef {
    id: string;
    label: string;
    /** Its kind (its chase camera's the kind's). Unsaid: a bike with pegs, a mower with a blade, else a car. */
    kind: VehicleKind;
    /** The model: assets/models/vehicles/<model>.glb. */
    model: string;
    /** Fitted this tall (m), turned this much (radians) so its front is +z. */
    height: number;
    rotationY: number;
    /** Where the rider's hips go (the seat cushion). */
    seat: VehiclePoint;
    /** The left hand on the wheel or bars; the right mirrors it. */
    hands: VehiclePoint;
    /** The left foot on its peg (a bike); none: the sitting clip's legs. */
    feet?: VehiclePoint;
    /** Where the rider steps off (the left side; the right mirrored, then behind, when that's blocked). */
    exit: { x: number; z: number };
    drive: VehicleDrive;
    suspension: VehicleSuspension;
    crash: VehicleCrash;
    /** It cuts grass (a mower): its blade (none: it doesn't). */
    blade?: VehicleBlade;
    /** It grinds rails (game/RailGrind): jumped onto one it slides along it on its frame, posed for it. */
    grind?: boolean;
}

export interface VehicleCatalog { version: 1; vehicles: VehicleDef[]; cameras: Record<VehicleKind, VehicleCamera> }

export const VEHICLE_DEFAULTS: Omit<VehicleDef, 'id' | 'label' | 'model' | 'kind'> = {
    height: 1.25,
    rotationY: 0,
    seat: { x: 0, y: 0.62, z: -0.42 },
    hands: { x: 0.17, y: 1.08, z: 0.05 },
    exit: { x: 1.3, z: -0.3 },
    drive: { speed: 7, reverse: 3, accel: 6, brake: 12, turn: 2.2, turnFrom: 2.5, lean: 0, hop: 0, bodyRoll: 0, drift: 0 },
    suspension: { travel: 0.12, stiffness: 140, damping: 14 },
    crash: { speed: 0, landing: 0 },
};

/** A new blade (the studio's "Cuts grass"): under its front. */
export const BLADE_DEFAULTS: VehicleBlade = { x: 0, y: 0.1, z: 0.6, radius: 0.5 };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const point = (value: unknown, fallback: VehiclePoint): VehiclePoint => {
    const p = isObject(value) ? value : {};
    return { x: number(p.x, fallback.x), y: number(p.y, fallback.y), z: number(p.z, fallback.z) };
};

/** A vehicle from JSON, its missing or broken fields the defaults. Throws without an id or model. */
export function parseVehicle(value: unknown): VehicleDef {
    if (!isObject(value)) throw new Error('A vehicle must be an object');
    const { id, label, model } = value;
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new Error(`Bad vehicle id: ${String(id)}`);
    if (typeof model !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(model)) throw new Error(`Vehicle ${id}: bad model ${String(model)}`);
    const d = VEHICLE_DEFAULTS;
    const exit = isObject(value.exit) ? value.exit : {};
    const drive = isObject(value.drive) ? value.drive : {};
    const numbers = <T extends object>(from: Record<string, unknown>, fallback: T): T =>
        Object.fromEntries(Object.entries(fallback).map(([key, base]) => [key, Math.max(0, number(from[key], base as number))])) as T;
    return {
        id, model,
        label: typeof label === 'string' && label ? label : id,
        kind: VEHICLE_KINDS.includes(value.kind as VehicleKind) ? value.kind as VehicleKind
            : isObject(value.feet) ? 'bike' : isObject(value.blade) ? 'mower' : 'car',
        height: Math.max(0.1, number(value.height, d.height)),
        rotationY: number(value.rotationY, d.rotationY),
        seat: point(value.seat, d.seat),
        hands: point(value.hands, d.hands),
        ...(isObject(value.feet) ? { feet: point(value.feet, { x: 0.2, y: 0.4, z: 0 }) } : {}),
        exit: { x: number(exit.x, d.exit.x), z: number(exit.z, d.exit.z) },
        drive: numbers(drive, d.drive),
        suspension: numbers(isObject(value.suspension) ? value.suspension : {}, d.suspension),
        crash: numbers(isObject(value.crash) ? value.crash : {}, d.crash),
        ...(value.grind === true ? { grind: true } : {}),
        ...(isObject(value.blade) ? { blade: { ...point(value.blade, BLADE_DEFAULTS), radius: Math.max(0.05, number(value.blade.radius, BLADE_DEFAULTS.radius)) } } : {}),
    };
}

export function parseVehicleCatalog(value: unknown): VehicleCatalog {
    if (!isObject(value) || value.version !== 1 || !Array.isArray(value.vehicles)) throw new Error('Not a version 1 vehicle catalog');
    const vehicles = value.vehicles.map(parseVehicle);
    const ids = new Set<string>();
    for (const vehicle of vehicles) {
        if (ids.has(vehicle.id)) throw new Error(`Two vehicles share the id ${vehicle.id}`);
        ids.add(vehicle.id);
    }
    const cameras = isObject(value.cameras) ? value.cameras : {};
    const camera = (kind: VehicleKind): VehicleCamera => {
        const c = isObject(cameras[kind]) ? cameras[kind] as Record<string, unknown> : {};
        return { distance: Math.max(1, number(c.distance, CAMERA_DEFAULTS[kind].distance)), height: number(c.height, CAMERA_DEFAULTS[kind].height) };
    };
    return { version: 1, vehicles, cameras: { car: camera('car'), bike: camera('bike'), mower: camera('mower') } };
}
