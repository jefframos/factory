// GymVehicles.ts: the level's vehicles (`vehicle` markers; the marker's `model` is the vehicle's id in vehicles.json,
// `turns` the way it faces). Walk up to one and press F (GRAB) to get in: the rider sits (Vehicle.seat), the camera
// becomes a chase camera behind it, and the move keys drive it: W / S (stick up / down) throttle and reverse, A / D
// steer. F again gets out beside it (the left side, else the right, else behind).
//
// Driving moves the player's controller (so walls, steps, slopes and water work as on foot): each step the vehicle's
// speed along its heading becomes the controller's input, its body as wide as the vehicle. A parked vehicle is a solid
// box; ridden, it isn't (the rider's controller is its body).
//
// A bike (its def's `lean`, `hop`, `suspension`, `crash`; its model's named parts): it leans into turns, its bars turn,
// it pitches up accelerating and down braking (and with the jump in the air), its springs give on landings, braking
// (the fork dives) and accelerating (the back squats), SPACE hops it. Into a wall too fast, or landing too hard, it
// crashes: the rider ragdolls, its parts fly apart (VEHICLE_FX.breakApart), and a moment later it's put back together
// with the rider back on it: where it stopped if that's stable ground for it, else on the last stable ground (the
// host's safeSpot: level under its whole length, not a loop). Each effect has its switch (VEHICLE_FX: the Effects panel).
//
// Boost pads (the level's `boosts`) push a vehicle driven over them their way up to their speed, past its own top speed;
// it fades back after (BOOST_FADE). Loops (the level's `loops`, level/LoopShape.ts): driving into one's way in, the
// vehicle rides its track all the way round (gravity slows it up and speeds it down: rideLoop), out beside where it went
// in. Its engine pushes along the track on gas: too slow, it climbs as steep as that holds and stays (let go: it rolls
// back out). Stalling higher by its own speed it loses balance (a crash); too slow over the top it falls off.
//
// A car (its def's `bodyRoll`, `drift`; a race car's wheels split off its mesh, Vehicle.splitWheels): its front wheels
// steer, its body rolls out of turns, squats speeding up and dives braking. SPACE held is its handbrake: the back steps
// out and it slides, its way of going lagging its nose (DRIFT), scrubbing speed; let go, the tyres grip and it goes where
// it points again. Each its switch (VEHICLE_FX.bodyRoll, VEHICLE_FX.drift).

import * as THREE from 'three';
import type { CharacterInstance } from '../packs/types';
import type { FreeController } from './FreeController';
import type { Collider, PhysicsWorld } from './Physics';
import type { BuiltLoop, LevelScene } from '../level/LevelBuilder';
import { loopAxes, onBoost, rideLoop, sampleAt, type LoopSample } from '../level/LoopShape';
import type { CameraMode, CameraRig } from './CameraRig';
import { Ragdoll } from './Ragdoll';
import { RAIL_GRIND, RailGrind } from './RailGrind';
import { Vehicle } from '../vehicles/Vehicle';
import { vehicleCamera, vehicleDef } from '../vehicles/catalog';
import type { VehicleKind } from '../vehicles/VehicleTypes';

/** How near (m, past its side) the player gets in. */
const REACH = 1.1;
/** A crash: how long the ragdoll and the flying parts last (s). */
const CRASH_SECONDS = 2.6;
/** Getting in or out: the camera eases from where it was to its new place over this long (s). */
const CAMERA_TRANSITION = 0.9;
/** Boosted past its top speed: how fast it fades back (m/s each second) while not braking. */
const BOOST_FADE = 8;
/** Stalled on a loop this steep (its track's slope, sin of the angle) or more: it loses balance and falls off. */
const LOOP_BALANCE = 0.55;
/** Its engine on a loop's track: this share of its acceleration (so on gas it climbs only so steep: there it holds). */
const LOOP_ENGINE = 0.8;
/** Stopped or slow, steering still turns it, shuffled round on the spot: this share of its turn rate (none at speed). */
const STANDING_TURN = 0.4;
/** A loop takes a vehicle on its track anywhere this far past its way in (m) (not only crossing it). */
const LOOP_CATCH = 1.5;
/** Steering round a loop: it moves across its track this fast (m/s at full lock, once going `turnFrom`), between its rails. */
const LOOP_STEER = 3.5;
/**
 * The handbrake (a car's `drift`, 0..1): how fast its way of going swings round to its nose gripping (/s) and on the
 * handbrake (/s, less the looser it is); how much faster it turns sliding; the most its way lags its nose (radians); the
 * speed it scrubs off sliding sideways (a share of it each second, at a right angle); slower than this it doesn't slide.
 */
const DRIFT = { grip: 18, slide: 2.5, turn: 0.9, maxSlip: 1.0, scrub: 0.7, from: 4 };
/**
 * The camera round a loop (the race game's LOOP_CAM): this far behind along the track, this high toward its middle,
 * looking this far ahead at this height; its up the track's. Eased in on the loop (`easeIn` /s) and out after.
 */
export const LOOP_CAM = { behind: 8, height: 4.2, lookAhead: 2.5, lookHeight: 0.6, easeIn: 4, easeOut: 2.5 };

/** The vehicles' effects, each with its switch (the Effects panel). */
/**
 * The chase camera tilted with the slope ridden (CameraRig.rearPitch): uphill it drops behind and looks up the hill,
 * downhill it rises and looks down it. `amount`: the share of the slope it takes (0: always level, 1: all of it);
 * `span`: how far ahead and behind (m) the slope is measured (longer: smoother over bumps); `rate`: its easing (/s) on
 * the ground, `airRate` in the air (back toward level).
 */
/**
 * Slopes and speed: downhill gravity pulls the ride on past its top speed. Its top speed there is `downhillTop` x the
 * slope's steepness (its sine) more (1: half again on a 30 degree descent); past its usual top only gravity speeds it up,
 * `gravity` x g x that sine (m/s each second): momentum building, not the engine. Coasting down (no throttle) gravity
 * alone takes it on toward that top (no braking). Back on the level it keeps that momentum, fading `carryFade` m/s each second. `uphillTop`: its top
 * speed that much less up a slope (0: climbs at full speed, as before).
 */
export const SLOPE_SPEED = { downhillTop: 1, gravity: 1, carryFade: 3.5, uphillTop: 0 };

/**
 * A vehicle grinding a rail (VehicleDef.grind; game/RailGrind): its look on it: turned `yaw` (radians) off the rail's
 * line, leaned `lean` (radians) over it, its pegs (its feet's height: VehicleDef.feet) on the rail's top (else `drop` of
 * its height). Its ride: the rails' own (RAIL_GRIND), a little faster at least.
 */
export const VEHICLE_GRIND = { yaw: 0.32, lean: 0.14, drop: 0.35, ease: 14, snap: 12 };
/** A grinding vehicle's rail settings (RailGrind's, as on foot's but wheels: caught a little further out, and faster on it). */
export const VEHICLE_RAIL = { ...RAIL_GRIND, capture: 0.8, above: 1.1, below: 0.55, minSpeed: 9 };

export const CHASE_TILT = { amount: 0.6, span: 5, rate: 2, airRate: 0.8 };
/** In the air into an edge: how far over the controller's step height (m) its top can be and still be ridden up onto. */
const STEP_UP = 0.15;

/**
 * Brake / reverse (S, the back pedal): going forward it brakes to a stop; held on, stopped for `delay` (s), it backs up
 * at `accel` x its acceleration.
 */
export const VEHICLE_REVERSE = { delay: 0.35, accel: 0.7 };
export const VEHICLE_FX = { lean: true, suspension: true, steerBars: true, breakApart: true, bodyRoll: true, drift: true, followGround: true };

export interface VehicleHost {
    /** Put back at a spot after a crash (the game's respawn: dropped in); none: a plain teleport. */
    place?(position: THREE.Vector3, heading: number): void;
    scene: THREE.Scene;
    level: LevelScene;
    physics: PhysicsWorld;
    controller: FreeController;
    camera: CameraRig;
    character: () => CharacterInstance | undefined;
    report: (error: unknown) => void;
    /** A sound by name (game/CharacterAudio.ts's), at `rate` and `volume` (x). */
    sound: (name: string, rate?: number, volume?: number) => void;
    /** The held tool put away while driving (true), back in hand (false). */
    stow: (stowed: boolean) => void;
    /** The ground's height at (x, z) at or under `maxY` (the level's surfaces and boxes; none: -Infinity). */
    ground: (x: number, z: number, maxY: number) => number;
    /** Whether a spot is stable ground for a footprint `reach` m round it (level, whole, not a hazard or a loop). */
    stable: (position: THREE.Vector3, reach: number) => boolean;
    /** The last stable ground stood on (none yet: undefined). */
    safeSpot: () => { position: THREE.Vector3; heading: number } | undefined;
}

interface Parked { vehicle: Vehicle; collider: Collider; heading: number }

export class GymVehicles {
    private readonly parked: Parked[] = [];
    private ride?: Parked;
    private near?: Parked;
    private speed = 0;
    private readonly stick = new THREE.Vector2();
    private before?: { bodyRadius: number; jump: boolean; ladders: boolean; maxJumps: number; jumpScale: number; mode: CameraMode; distance: number; height: number };
    /** The ride's look: the bars (radians), lean and pitch (radians), the springs (m compressed, and their speed). */
    private steer = 0;
    private bars = 0;
    private roll = 0;
    private pitch = 0;
    private accel = 0;
    /** How fast it was climbing (m/s up, on the ground): a ramp's lip launches it at that. */
    private climb = 0;
    /** Its tilt to the ground under its wheels (radians): nose down (pitch), its left side up (roll; four wheels only). */
    private slopePitch = 0;
    /** Riding the level's rails (a vehicle that grinds). */
    private readonly grind: RailGrind;
    /** The grind pose's weight (0 riding, 1 on a rail), eased: it turns onto the rail and back. */
    private grindPose = 0;
    /** Past its top speed: how fast that fades back (m/s each second): a boost pad's, or the slope's momentum's (slower). */
    private overspeedFade = BOOST_FADE;
    /** The ground's slope along the ride, measured long (CHASE_TILT.span) and eased: the chase camera's tilt (nose up +). */
    private chasePitch = 0;
    private slopeRoll = 0;
    /** How long brake / reverse has been held stopped (or backing up) (s): past VEHICLE_REVERSE.delay it backs up. */
    private reverseHeld = 0;
    /** The handbrake held (SPACE / the jump button, a car's: index.ts). */
    public handbrake = false;
    /** Its way of going (radians, as the heading): its heading, but for a slide (the handbrake: DRIFT). */
    private travel = 0;
    private readonly spring = { front: 0, rear: 0, frontSpeed: 0, rearSpeed: 0 };
    /** A crash: its time left, the rider's ragdoll, where the rider stands up after (off a loop: before its way in). */
    private crash?: { remaining: number; ragdoll?: Ragdoll };
    /** The loop camera: how far in (0 off .. 1 all), the loop it follows, how far along it (m; past its ends: straight on). */
    private camBlend = 0;
    private camLoop?: BuiltLoop;
    private camS = 0;
    private readonly cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), rigLook: new THREE.Vector3(), dir: new THREE.Vector3() };
    /** Round a loop: which, how far along it (m), how fast (m/s along it; less than 0 rolling back). */
    private looping?: { loop: BuiltLoop; s: number; speed: number; previous: number; across: number; previousAcross: number };
    /** Where it's drawn across the loop's track (m, + the rider's right), the frame's blend; the loop camera's. */
    private renderAcross = 0;
    private camAcross = 0;
    /** Where it's drawn round the loop (between the fixed steps' `previous` and `s`, at the frame's blend). */
    private renderS = 0;
    /** The boost pad it's on (its sound once, getting on it). */
    private boostedBy?: object;
    private readonly basis = new THREE.Matrix4();
    private disposed = false;
    /**
     * Riding for good (a game played on the vehicle: games/bike): F never gets out, and a respawn (interrupt()) keeps
     * the rider on it, stopped, rather than getting out.
     */
    public locked = false;
    /** A game's own hop speed for what it rides (m/s; unset: each vehicle's def's `hop`). Applied getting on. */
    public hopSpeed?: number;
    /** A game's own top speed for what it rides (m/s; unset: each vehicle's def's `speed`). */
    public topSpeed?: number;
    /** A trick's turn (radians about its own x, round its middle): the ridden view only, the game's (a flip). */
    public trick = 0;
    /** The level's vehicles all loaded (each in its place, parked). */
    public readonly ready: Promise<void>;

    public constructor(private readonly host: VehicleHost) {
        this.grind = new RailGrind(host.level.rails, VEHICLE_RAIL);
        const loading: Promise<void>[] = [];
        for (const marker of host.level.markers('vehicle')) {
            const def = vehicleDef(marker.model);
            if (!def) { host.report(new Error(`No vehicle ${marker.model} (vehicles/vehicles.json)`)); continue; }
            const heading = (marker.turns ?? 0) * Math.PI / 2;
            loading.push(Vehicle.create(def).then((vehicle) => {
                if (this.disposed) return;
                vehicle.view.position.set(marker.x, marker.y, marker.z);
                vehicle.view.rotation.y = heading;
                host.scene.add(vehicle.view);
                const collider = host.physics.addStatic(new THREE.Vector3(), new THREE.Vector3(), false);
                const parked = { vehicle, collider, heading };
                this.park(parked);
                this.parked.push(parked);
            }).catch(host.report));
        }
        this.ready = Promise.all(loading).then(() => undefined);
    }

    /** Gets on the first of the level's vehicles (loaded: `ready`), wherever the controller is. False: none there. */
    public mount(): boolean {
        if (this.ride) return true;
        const first = this.parked[0];
        if (!first || !this.host.character()) return false;
        first.vehicle.view.position.copy(this.host.controller.position);
        first.heading = this.host.controller.heading;
        this.getIn(first);
        return true;
    }

    public get riding(): boolean { return !!this.ride; }
    /** A mower's blade cut grass lately (its spin, fast while it does: seconds left). */
    private cutting = 0;
    private readonly bladeFrom = new THREE.Vector3();
    private readonly bladeTo = new THREE.Vector3();

    /**
     * The ridden vehicle's blade, if it has one and it's on the ground driving (not crashed or round a loop): the capsule
     * it cuts, from its middle out to the blade's middle, the blade's radius across (game/GymGrass.ts).
     */
    public get blade(): { from: THREE.Vector3; to: THREE.Vector3; radius: number } | undefined {
        const parked = this.ride;
        const blade = parked?.vehicle.def.blade;
        if (!parked || !blade || this.crash || this.looping || this.host.controller.mode !== 'ground') return undefined;
        const p = this.host.controller.position;
        const [sin, cos] = [Math.sin(parked.heading), Math.cos(parked.heading)];
        // (Its frame: +z its front (sin, cos), +x its left (cos, -sin).)
        this.bladeFrom.copy(p);
        this.bladeTo.set(p.x + sin * blade.z + cos * blade.x, p.y, p.z + cos * blade.z - sin * blade.x);
        return { from: this.bladeFrom, to: this.bladeTo, radius: blade.radius };
    }

    /** Its blade cut something this step (it spins up). */
    public cut(): void { this.cutting = 0.3; }

    /** Riding round a loop (the camera lets its track through). */
    public get onLoop(): boolean { return !!this.looping; }
    /** On a rail (or jumping across to one). */
    public get grinding(): boolean { return this.grind.active; }
    /** The engine running (riding, not crashed): its kind and how hard it's working (its speed's share of its top, 0..1.3). */
    public get engine(): { kind: VehicleKind; load: number } | undefined {
        if (!this.ride || this.crash) return undefined;
        return { kind: this.ride.vehicle.def.kind, load: Math.min(1.3, Math.abs(this.speed) / Math.max(0.1, this.topSpeed ?? this.ride.vehicle.def.drive.speed)) };
    }
    /** Crashed (the rider a ragdoll): no controls, the game skips the character's animation. */
    public get knockedOut(): boolean { return !!this.crash; }
    /** Crashed: where the camera looks (the rider's ragdoll's). */
    public ragdollFocus(out: THREE.Vector3): THREE.Vector3 | undefined { return this.crash?.ragdoll?.focus(out); }
    /** The vehicle ridden can hop (the jump button shows on touch). */
    public get canHop(): boolean { return (this.ride?.vehicle.def.drive.hop ?? 0) > 0; }
    /** The vehicle ridden has a handbrake (a car: the jump button shows on touch, held to slide). */
    public get canDrift(): boolean { return (this.ride?.vehicle.def.drive.drift ?? 0) > 0; }
    /** Sliding on the handbrake (its way of going well off its nose). */
    public get drifting(): boolean { return !!this.ride && Math.abs(angleTo(this.ride.heading, this.travel)) > 0.15; }
    /** The vehicle ridden's heading (the render's, the camera's). */
    public get heading(): number { return this.ride?.heading ?? 0; }
    /** The HUD's GRAB button label, and the prompt line. */
    public get buttonLabel(): string | undefined { return this.ride ? (this.locked ? undefined : 'GET OUT') : this.near ? 'DRIVE' : undefined; }
    public get prompt(): string {
        if (this.crash) return 'Crashed!';
        if (this.ride) return `W gas · S brake / reverse · A D steer${this.canHop ? ' · SPACE hop' : this.canDrift ? ' · SPACE handbrake' : ''}${this.locked ? '' : ' · F get out'}`;
        return this.near ? `F drive the ${this.near.vehicle.def.label.toLowerCase()}` : '';
    }

    /** Its solid box where it stands (a box round its turned footprint). */
    private park(parked: Parked): void {
        const { vehicle, collider } = parked;
        const p = vehicle.view.position;
        const c = Math.abs(Math.cos(parked.heading));
        const s = Math.abs(Math.sin(parked.heading));
        const hx = vehicle.half.x * c + vehicle.half.z * s;
        const hz = vehicle.half.x * s + vehicle.half.z * c;
        collider.min.set(p.x - hx, p.y, p.z - hz);
        collider.max.set(p.x + hx, p.y + vehicle.half.y * 0.75, p.z + hz);
    }

    /** F / GRAB: in, or out. False when there's nothing to do here (the gym's own grab goes on). */
    public interact(): boolean {
        if (this.crash || this.looping || this.grind.active) return true;
        if (this.ride) { if (!this.locked) this.getOut(); return true; }
        if (this.near && this.host.controller.mode === 'ground' && this.host.character()) { this.getIn(this.near); return true; }
        return false;
    }

    private getIn(parked: Parked): void {
        const { controller, camera } = this.host;
        this.ride = parked;
        this.near = undefined;
        this.speed = this.steer = this.bars = this.roll = this.pitch = this.accel = 0;
        this.slopePitch = parked.vehicle.view.rotation.x;
        this.slopeRoll = parked.vehicle.view.rotation.z;
        this.chasePitch = 0;
        this.grind.reset();
        this.grindPose = this.railSnapYaw = 0;
        this.railSnap.set(0, 0, 0);
        this.travel = parked.heading;
        this.handbrake = false;
        this.reverseHeld = 0;
        Object.assign(this.spring, { front: 0, rear: 0, frontSpeed: 0, rearSpeed: 0 });
        // (Not solid now: the controller is its body, as wide as it is.)
        parked.collider.min.set(0, -1e4, 0);
        parked.collider.max.set(0, -1e4, 0);
        this.before = {
            bodyRadius: controller.settings.bodyRadius, jump: controller.abilities.jump, ladders: controller.abilities.ladders,
            maxJumps: controller.settings.maxJumps, jumpScale: controller.jumpScale,
            mode: camera.mode, distance: camera.distance, height: camera.height,
        };
        controller.settings.bodyRadius = parked.vehicle.half.x;
        // (A hop: one, at its speed.)
        const hop = parked.vehicle.def.drive.hop > 0 ? this.hopSpeed ?? parked.vehicle.def.drive.hop : 0;
        controller.abilities.jump = hop > 0;
        controller.jumpScale = hop > 0 ? (hop / controller.settings.jumpSpeed) ** 2 : 1;
        controller.abilities.ladders = false;
        controller.teleport(parked.vehicle.view.position, parked.heading);
        this.host.stow(true);
        if (camera.mode === 'third' || camera.mode === 'rear') {
            camera.setMode('rear', controller.position, parked.heading);
            const chase = vehicleCamera(parked.vehicle.def.kind);
            camera.distance = chase.distance;
            camera.height = chase.height;
        }
        // (Eased from where the camera was to the chase camera behind it.)
        camera.transition(CAMERA_TRANSITION);
        this.host.sound('click');
    }

    private getOut(): void {
        const parked = this.ride;
        if (!parked) return;
        const { controller, camera, character } = this.host;
        const before = this.before!;
        this.ride = undefined;
        this.before = undefined;
        this.speed = 0;
        controller.speedModifiers.delete('vehicle');
        controller.settings.bodyRadius = before.bodyRadius;
        controller.abilities.jump = before.jump;
        controller.abilities.ladders = before.ladders;
        controller.settings.maxJumps = before.maxJumps;
        controller.jumpScale = before.jumpScale;
        const rider = character();
        if (rider) parked.vehicle.unseat(rider);
        this.host.stow(false);
        // (Parked where it stopped, upright, its springs and bars at rest; the rider beside it.)
        parked.vehicle.view.position.copy(controller.position);
        // (Still on the slope it stopped on.)
        parked.vehicle.view.rotation.set(this.slopePitch, parked.heading, this.slopeRoll, 'YXZ');
        this.slopePitch = this.slopeRoll = this.chasePitch = 0;
        camera.rearPitch = 0;
        this.grind.reset();
        this.grindPose = this.railSnapYaw = 0;
        this.railSnap.set(0, 0, 0);
        parked.vehicle.steer(0);
        parked.vehicle.suspend(0, 0);
        this.park(parked);
        controller.teleport(this.stepOff(parked), parked.heading);
        if (camera.mode === 'rear') {
            camera.setMode(before.mode, controller.position, parked.heading);
            camera.distance = before.distance;
            camera.height = before.height;
        }
        // (Eased back from the chase camera to the one on foot.)
        camera.transition(CAMERA_TRANSITION);
        this.host.sound('click');
    }

    /** Where the rider stands getting out: the left side, else the right, else behind, else on it. */
    private stepOff(parked: Parked): THREE.Vector3 {
        const { exit } = parked.vehicle.def;
        const view = parked.vehicle.view;
        view.updateWorldMatrix(true, false);
        const radius = this.host.controller.settings.bodyRadius;
        const free = (spot: THREE.Vector3) => !this.host.physics.colliders().some((box) =>
            spot.x + radius > box.min.x && spot.x - radius < box.max.x && spot.z + radius > box.min.z && spot.z - radius < box.max.z
            && spot.y + 1.6 > box.min.y && spot.y + 0.3 < box.max.y);
        for (const [x, z] of [[exit.x, exit.z], [-exit.x, exit.z], [0, -(parked.vehicle.half.z + 0.6)]]) {
            const spot = new THREE.Vector3(x, 0, z).applyMatrix4(view.matrixWorld);
            // (On a ramp: on its slope there, not in it; where it's much higher than the vehicle, a wall of it.)
            const top = this.host.camera.surfaces?.ground(spot.x, spot.z, view.position.y + 1.5) ?? -Infinity;
            if (top > view.position.y + 0.5) continue;
            spot.y = Math.max(view.position.y, top);
            if (free(spot)) return spot;
        }
        return view.position.clone().setY(view.position.y + parked.vehicle.half.y);
    }

    /**
     * Instead of the controller's step while riding: the throttle and steering move the vehicle (through the controller).
     * `input`: the move input (x right, y back).
     */
    public stepInstead(delta: number, input: Readonly<THREE.Vector2>): boolean {
        const parked = this.ride;
        if (!parked) return false;
        const { controller, physics } = this.host;
        if (this.crash || this.looping) this.travel = parked.heading;
        if (this.crash) { this.stepCrash(delta); return true; }
        if (this.looping) { this.stepLoop(parked, delta, THREE.MathUtils.clamp(-input.y, -1, 1), THREE.MathUtils.clamp(input.x, -1, 1)); return true; }
        this.grind.tick(delta);
        if (this.grind.active) { this.stepGrind(parked, delta, THREE.MathUtils.clamp(input.x, -1, 1)); return true; }
        const { crash, suspension } = parked.vehicle.def;
        const drive = this.topSpeed ? { ...parked.vehicle.def.drive, speed: this.topSpeed } : parked.vehicle.def.drive;
        // (Its hops: as many as the rider's jumps (wings worn: a double jump on the bike too).)
        controller.settings.maxJumps = this.before?.maxJumps ?? 1;
        const before = this.speed;
        const throttle = THREE.MathUtils.clamp(-input.y, -1, 1);
        // (Brake / reverse held: braking to a stop going forward; stopped (or backing up) and held on, it backs up.)
        this.reverseHeld = throttle < 0 && this.speed <= 0.05 ? this.reverseHeld + delta : 0;
        const backing = throttle < 0 && this.reverseHeld >= VEHICLE_REVERSE.delay;
        const steer = THREE.MathUtils.clamp(input.x, -1, 1);
        // (The slope it's going along (sine; + up): from how fast it's been climbing for its speed, on the ground going forward.)
        const grade = controller.mode === 'ground' && this.speed > 0.5 ? THREE.MathUtils.clamp(this.climb / Math.hypot(this.climb, this.speed), -1, 1) : 0;
        const [down, up] = [Math.max(0, -grade), Math.max(0, grade)];
        // (Its top speed here: more downhill, less uphill (SLOPE_SPEED); gravity's pull down it.)
        const top = drive.speed * Math.max(0.2, 1 + SLOPE_SPEED.downhillTop * down - SLOPE_SPEED.uphillTop * up);
        const pull = SLOPE_SPEED.gravity * 9.81 * down;
        // (Coasting down a slope: gravity alone takes it on toward the slope's top speed.)
        const target = throttle > 0 ? throttle * top : throttle < 0 ? (backing ? throttle * drive.reverse : 0) : down > 0.02 ? top : 0;
        // (Speeding up the way it's going: its acceleration; slowing or turning back: its brakes.)
        const speeding = Math.abs(target) > Math.abs(this.speed) && (this.speed === 0 || Math.sign(target) === Math.sign(this.speed));
        // (Past its usual top down a slope, only gravity speeds it up (momentum); below it, the engine and gravity.)
        const speedUp = (throttle > 0 && this.speed < drive.speed ? drive.accel : backing ? drive.accel * VEHICLE_REVERSE.accel : 0) + pull;
        if (pull > 0 && speeding && this.speed >= drive.speed) this.overspeedFade = SLOPE_SPEED.carryFade;
        // Speeding up: that. Past its top here, not braking (a boost pad, a hill's momentum): fading back slowly.
        // Coasting down a hill: rolling, slowing only as its momentum fades. Else (braking, coasting on the level): brakes.
        const rate = (speeding ? speedUp
            : throttle >= 0 && this.speed > top ? this.overspeedFade
            : throttle === 0 && down > 0.02 ? SLOPE_SPEED.carryFade
            : drive.brake) * delta;
        this.speed += THREE.MathUtils.clamp(target - this.speed, -rate, rate);
        if (this.speed <= drive.speed) this.overspeedFade = BOOST_FADE;
        const grip = THREE.MathUtils.clamp(Math.abs(this.speed) / Math.max(0.1, drive.turnFrom), 0, 1);
        // (Right is a smaller heading; reversing turns the other way, like a car. Stopped or slow it still turns a little,
        // shuffled round on the spot, so it can be lined up before going: that fades out as the steering grips.)
        const rolling = this.speed < -0.05 ? -1 : 1;
        // (The handbrake, a car's, on the ground going forward: its back steps out, it turns faster and slides.)
        const loose = THREE.MathUtils.clamp(drive.drift, 0, 1);
        const sliding = VEHICLE_FX.drift && loose > 0 && this.handbrake && controller.mode === 'ground' && this.speed > DRIFT.from;
        parked.heading -= steer * drive.turn * (grip * rolling + (1 - grip) * STANDING_TURN) * (sliding ? 1 + DRIFT.turn * loose : 1) * delta;
        // (A car's way of going swings round to its nose: at once gripping (in the air too, as the race game's: steering
        // off a ramp still moves it sideways), slowly sliding. Anything else goes where it points.)
        const swing = sliding ? DRIFT.slide * (1 - 0.6 * loose) : DRIFT.grip;
        if (loose > 0 && VEHICLE_FX.drift) this.travel += angleTo(this.travel, parked.heading) * (1 - Math.exp(-swing * delta));
        else this.travel = parked.heading;
        const slip = THREE.MathUtils.clamp(angleTo(parked.heading, this.travel), -DRIFT.maxSlip, DRIFT.maxSlip);
        this.travel = parked.heading + slip;
        // (Sideways the tyres scrub its speed off; braking with the handbrake too.)
        if (slip !== 0) this.speed -= this.speed * Math.abs(Math.sin(slip)) * DRIFT.scrub * delta;
        if (sliding && throttle <= 0) this.speed = Math.max(0, this.speed - drive.brake * 0.35 * delta);
        const moving = Math.abs(this.speed) > 0.02;
        this.stick.set(0, moving ? -Math.sign(this.speed) : 0);
        controller.speedModifiers.set('vehicle', Math.abs(this.speed) / controller.settings.speed);
        const landings = controller.landings;
        const hops = controller.jumps;
        const wasGrounded = controller.mode === 'ground';
        const y = controller.position.y;
        this.from.copy(controller.position);
        controller.step(delta, this.stick, this.travel, physics.colliders());
        // (Up a ramp and off its lip: it flies on up at the rate it was climbing, as a jump off it.)
        if (wasGrounded) this.climb += ((controller.position.y - y) / delta - this.climb) * (1 - Math.exp(-20 * delta));
        if (wasGrounded && controller.mode === 'air' && this.climb > 0.5) controller.verticalVelocity = Math.max(controller.verticalVelocity, this.climb);
        if (controller.mode !== 'ground') this.climb = 0;
        // (Into a wall: stopped by it, not pushing on at full speed. Too fast: a crash.)
        // (Its nose and tail kept out of walls too: the controller is only as wide as it is, not as long.)
        this.keepEnds(parked);
        // (The rails' pipes: driven into, not through (on top of one, a vehicle that grinds is caught below).)
        this.grind.pushOut(controller.position, Math.max(controller.settings.bodyRadius, parked.vehicle.half.x), parked.vehicle.half.y * 2);
        controller.velocity.set((controller.position.x - this.from.x) / delta, 0, (controller.position.z - this.from.z) / delta);
        const made = controller.velocity.length();
        const hitAt = Math.abs(this.speed);
        if (moving && made < hitAt) this.speed = Math.sign(this.speed) * Math.max(made, hitAt - drive.brake * delta);
        const landed = controller.landings !== landings;
        // (A hop: the tyres pushing off; down again: a thump, harder the harder it lands.)
        if (controller.jumps !== hops) this.host.sound('bounce', 1.15, 0.6);
        if (landed) this.host.sound('bounce', 0.85, Math.min(1, 0.25 + controller.landingSpeed / 14));
        // (In the air into an edge just over the wheels (up a ramp's lip into the deck after it): up onto it, not a crash.)
        if (controller.mode === 'air' && moving && made < hitAt * 0.35 && this.ontoEdge(parked, hitAt * delta)) return true;
        if (crash.speed > 0 && hitAt >= crash.speed && made < hitAt * 0.35) { this.crashOut(parked, hitAt); return true; }
        if (landed && crash.landing > 0 && controller.landingSpeed >= crash.landing) { this.crashOut(parked, hitAt); return true; }
        this.boostOn(parked);
        if (this.enterLoop(parked)) return true;
        // (In the air over a rail, a vehicle that grinds: onto it.)
        if (parked.vehicle.def.grind && controller.mode === 'air'
            && this.grind.capture(controller.position, this.from, controller.velocity, controller.verticalVelocity, parked.heading)) {
            this.ontoRail(parked);
            return true;
        }
        // The look: the bars, the lean, the pitch, the springs.
        this.accel += ((this.speed - before) / delta - this.accel) * (1 - Math.exp(-8 * delta));
        this.steer = steer;
        const ease = (rate: number) => 1 - Math.exp(-rate * delta);
        const fast = THREE.MathUtils.clamp(Math.abs(this.speed) / Math.max(1, drive.speed), 0, 1);
        this.bars += (-steer * (0.55 - 0.35 * fast) - this.bars) * ease(10);
        // (A bike leans into the turn; a car's body rolls out of it, the more the faster, and more sliding.)
        const body = VEHICLE_FX.bodyRoll ? drive.bodyRoll : 0;
        const rollOut = body * fast * (1 + 0.5 * Math.min(1, Math.abs(slip) * 2));
        this.roll += (steer * grip * Math.sign(this.speed || 1) * (drive.lean - rollOut) - this.roll) * ease(5);
        const airborne = controller.mode === 'air';
        const pitchTo = airborne ? -THREE.MathUtils.clamp(controller.verticalVelocity * 0.035, -0.35, 0.35)
            : drive.lean > 0 ? -THREE.MathUtils.clamp(this.accel * 0.012, -0.08, 0.12)
            // (A car: the nose up speeding up, down braking.)
            : body > 0 ? -THREE.MathUtils.clamp(this.accel * body * 0.12, -body, body * 0.7) : 0;
        this.pitch += (pitchTo - this.pitch) * ease(airborne ? 3 : 6);
        this.followGround(parked, airborne, ease);
        if (landed) {
            // (Landing: both springs take it.)
            const hit = Math.min(controller.landingSpeed, 14) * 0.35;
            this.spring.frontSpeed += hit;
            this.spring.rearSpeed += hit;
        }
        const s = this.spring;
        const { travel, stiffness, damping } = suspension;
        // (Braking, the fork dives; speeding up, the back squats.)
        const frontLoad = THREE.MathUtils.clamp(-this.accel * 0.006, -travel * 0.3, travel * 0.6);
        const rearLoad = THREE.MathUtils.clamp(this.accel * 0.005, -travel * 0.3, travel * 0.6);
        s.frontSpeed += (-stiffness * (s.front - frontLoad) - damping * s.frontSpeed) * delta;
        s.rearSpeed += (-stiffness * (s.rear - rearLoad) - damping * s.rearSpeed) * delta;
        s.front = THREE.MathUtils.clamp(s.front + s.frontSpeed * delta, -travel * 0.3, travel);
        s.rear = THREE.MathUtils.clamp(s.rear + s.rearSpeed * delta, -travel * 0.3, travel);
        return true;
    }

    /**
     * Tilted to the ground under it: its height under the front and back wheels (and, on four wheels, the left and right
     * sides) gives its pitch (and roll), eased. Off an edge or against a wall (nothing under a wheel, or steeper than 45
     * degrees), that side's taken as level with its middle. In the air it eases back toward level.
     */
    private followGround(parked: Parked, airborne: boolean, ease: (rate: number) => number): void {
        const { vehicle } = parked;
        const p = this.host.controller.position;
        let pitch = 0;
        let roll = 0;
        if (!airborne && VEHICLE_FX.followGround) {
            const [sin, cos] = [Math.sin(parked.heading), Math.cos(parked.heading)];
            const along = Math.max(0.3, vehicle.half.z * 0.75);
            const across = Math.max(0.2, vehicle.half.x * 0.75);
            // (Looked for from as high over its middle as a slope of 45 degrees gets that far out: a steep ramp's face under
            // its nose found, not the floor under the ramp. Steeper than that (a wall, a box's top) or nothing there: level.)
            const height = (forward: number, left: number) => {
                const reach = Math.abs(forward) + Math.abs(left);
                const y = this.host.ground(p.x + sin * forward + cos * left, p.z + cos * forward - sin * left, p.y + reach + 0.2);
                return Number.isFinite(y) && Math.abs(y - p.y) <= reach ? y : p.y;
            };
            pitch = Math.atan2(height(-along, 0) - height(along, 0), 2 * along);
            // (A bike stays upright across a slope: only four wheels roll with it.)
            if (vehicle.def.drive.lean === 0) roll = Math.atan2(height(0, across) - height(0, -across), 2 * across);
        }
        this.slopePitch += (pitch - this.slopePitch) * ease(airborne ? 2 : 12);
        this.slopeRoll += (roll - this.slopeRoll) * ease(airborne ? 2 : 12);
        this.followSlopeWithCamera(parked, airborne, ease);
    }

    /**
     * The chase camera's tilt (CHASE_TILT): the ground's slope along the way it faces, from its height `span` m ahead and
     * behind (not under the wheels, as its own tilt: over a long reach the terrain's facets and small bumps don't rock
     * the view), eased; in the air, back toward level slowly (off a ramp the view doesn't snap).
     */
    private followSlopeWithCamera(parked: Parked, airborne: boolean, ease: (rate: number) => number): void {
        const p = this.host.controller.position;
        let slope = 0;
        if (!airborne) {
            const span = Math.max(0.5, CHASE_TILT.span);
            const [sin, cos] = [Math.sin(parked.heading), Math.cos(parked.heading)];
            // (As the wheels': looked for from a 45 degree slope's height that far out; nothing there or steeper: level.)
            const height = (forward: number) => {
                const y = this.host.ground(p.x + sin * forward, p.z + cos * forward, p.y + Math.abs(forward) + 0.2);
                return Number.isFinite(y) && Math.abs(y - p.y) <= Math.abs(forward) ? y : p.y;
            };
            slope = Math.atan2(height(span) - height(-span), 2 * span);
        }
        this.chasePitch += (slope - this.chasePitch) * ease(airborne ? CHASE_TILT.airRate : CHASE_TILT.rate);
        this.host.camera.rearPitch = this.chasePitch * CHASE_TILT.amount;
    }

    private readonly from = new THREE.Vector3();
    private readonly probe = new THREE.Vector3();
    private readonly pushed = new THREE.Vector3();

    /**
     * Its front and back ends (a circle as wide as it, at each end) pushed out of boxes and mesh walls (a ramp's side or
     * back), and the controller moved by the push, so a long vehicle doesn't drive its nose into a wall.
     */
    private keepEnds(parked: Parked): void {
        const { controller } = this.host;
        const { half } = parked.vehicle;
        const radius = half.x;
        const reach = half.z - radius;
        if (reach <= 0.02) return;
        const p = controller.position;
        const forwardX = Math.sin(parked.heading);
        const forwardZ = Math.cos(parked.heading);
        const low = p.y + controller.settings.stepHeight;
        const high = p.y + controller.height;
        for (let pass = 0; pass < 2; pass++) {
            for (const sign of [1, -1]) {
                const probe = this.probe.set(p.x + forwardX * reach * sign, p.y, p.z + forwardZ * reach * sign);
                // (Up or down a slope: the end on the slope there, so the slope isn't a wall to it. Looked for as high as a
                // step plus a 45 degree climb that far out: a long car's nose is well up a steep ramp's face.)
                const ground = controller.surfaces?.ground(probe.x, probe.z, low + reach) ?? -Infinity;
                if (ground > probe.y) probe.y = ground;
                const start = this.pushed.copy(probe);
                // (A wall to the end from where that end stands: a ramp running flush into a deck's face, the nose is
                // already up at its top, and that face isn't one to it.)
                const endLow = Math.max(low, probe.y + controller.settings.stepHeight);
                for (const box of this.host.physics.colliders()) {
                    if (box.max.y <= endLow || box.min.y >= high) continue;
                    const dx = probe.x - THREE.MathUtils.clamp(probe.x, box.min.x, box.max.x);
                    const dz = probe.z - THREE.MathUtils.clamp(probe.z, box.min.z, box.max.z);
                    const distance = Math.hypot(dx, dz);
                    if (distance >= radius) continue;
                    if (distance > 1e-6) {
                        probe.x += dx / distance * (radius - distance);
                        probe.z += dz / distance * (radius - distance);
                    } else {
                        // (The end's middle inside it: back out the way it came.)
                        probe.x -= forwardX * sign * radius;
                        probe.z -= forwardZ * sign * radius;
                    }
                }
                controller.surfaces?.resolve(probe, controller.height, radius, 0);
                p.x += probe.x - start.x;
                p.z += probe.z - start.z;
            }
        }
    }

    // ------------------------------------------------------------ rails

    /** Just caught by a rail: on it, facing along it, its lean and pitch let go (the grind pose takes over). */
    private ontoRail(parked: Parked): void {
        const { controller } = this.host;
        const result = this.grind.step(1e-4, false);
        // (Where it was and which way it faced, kept as the look's offset from the rail, fading (VEHICLE_GRIND.snap):
        // it slides onto it rather than snapping there.)
        this.railSnap.subVectors(controller.position, result.position);
        this.railSnapYaw = angleTo(result.heading, parked.heading);
        controller.carry(result.position, result.heading, 1e-4);
        parked.heading = this.travel = result.heading;
        this.climb = 0;
        this.host.sound('rail', 0.9);
    }
    /** The look's offset from the rail just caught (position, heading), fading to nothing. */
    private readonly railSnap = new THREE.Vector3();
    private railSnapYaw = 0;

    /**
     * On a rail: it slides it (RailGrind); jump (its hop) jumps off, with the steering pushed a way, across to a rail
     * that way. Off its end or a jump: flying on as it was going. The chase camera tilts with the rail's rise.
     */
    private stepGrind(parked: Parked, delta: number, steer: number): void {
        const { controller } = this.host;
        const h = parked.heading;
        // (The steering's push, world and flat: right of the way it faces.)
        this.railSide.set(-Math.cos(h) * steer, 0, Math.sin(h) * steer);
        const result = this.grind.step(delta, controller.takeJump(), this.railSide);
        controller.carry(result.position, result.heading, delta);
        parked.heading = this.travel = result.heading;
        this.speed = this.grind.speed;
        this.bars += (-steer * 0.2 - this.bars) * (1 - Math.exp(-10 * delta));
        // (Its lean and pitch let go on the rail (the grind pose takes over), easing, not snapping.)
        const settle = 1 - Math.exp(-VEHICLE_GRIND.ease * delta);
        this.roll -= this.roll * settle;
        this.pitch -= this.pitch * settle;
        if (result.landed) this.host.sound('rail', 0.9);
        // (The chase camera along the rail's rise, as up a slope.)
        const rise = Math.asin(THREE.MathUtils.clamp(this.grind.ahead(this.railAhead).y, -1, 1));
        this.chasePitch += ((this.grind.grinding ? rise : 0) - this.chasePitch) * (1 - Math.exp(-CHASE_TILT.rate * delta));
        this.host.camera.rearPitch = this.chasePitch * CHASE_TILT.amount;
        if (!result.left) return;
        // (Off it: flying on the way it was going, its heading that way across the ground.)
        const { velocity, jumped } = result.left;
        const flat = Math.hypot(velocity.x, velocity.z);
        if (flat > 0.5) parked.heading = this.travel = Math.atan2(velocity.x, velocity.z);
        this.speed = flat;
        controller.verticalVelocity = velocity.y;
        if (jumped) this.host.sound('jump');
    }
    private readonly railSide = new THREE.Vector3();
    private readonly railAhead = new THREE.Vector3();

    /**
     * In the air, stopped by something: if just ahead its top is a step up or less over the wheels (STEP_UP), it's an
     * edge, not a wall: up onto it, on the way it was going `step` m. Returns whether it was.
     */
    private ontoEdge(parked: Parked, step: number): boolean {
        const { controller } = this.host;
        const p = controller.position;
        const reach = parked.vehicle.half.z + 0.25;
        const [sin, cos] = [Math.sin(this.travel), Math.cos(this.travel) ];
        const top = this.host.ground(p.x + sin * reach, p.z + cos * reach, p.y + controller.settings.stepHeight + STEP_UP);
        if (!Number.isFinite(top) || top <= p.y - 0.02) return false;
        p.y = top + 0.01;
        p.x += sin * step;
        p.z += cos * step;
        controller.verticalVelocity = Math.max(0, Math.min(controller.verticalVelocity, 2));
        return true;
    }

    // ------------------------------------------------------------ boosts and loops

    /** On a boost pad the way it points (on the ground, going forward): pushed up to its speed. */
    private boostOn(parked: Parked): void {
        const { controller } = this.host;
        const pad = controller.mode === 'ground' && this.speed >= 0
            ? this.host.level.boosts.find(({ def }) => onBoost(def, controller.position.x, controller.position.z, controller.position.y)) : undefined;
        if (!pad) { this.boostedBy = undefined; return; }
        const angle = (pad.def.turns ?? 0) * Math.PI / 2;
        // (Its way, near enough (within ~55 degrees) the vehicle's.)
        if (Math.cos(parked.heading - angle) < 0.55) return;
        const speed = pad.def.speed ?? 22;
        if (this.speed < speed) this.speed = speed;
        this.overspeedFade = BOOST_FADE;
        if (this.boostedBy !== pad) this.host.sound('jump');
        this.boostedBy = pad;
    }

    /** Over a loop's way in (from before it, inside its rails, going its way): on its track. */
    private enterLoop(parked: Parked): boolean {
        const { controller } = this.host;
        if (controller.mode !== 'ground' || this.speed <= 0) return false;
        const p = controller.position;
        for (const loop of this.host.level.loops) {
            const { def } = loop;
            const { heading, side } = loopAxes(def);
            const along = (x: number, z: number) => (x - def.x) * heading[0] + (z - def.z) * heading[2];
            const across = (p.x - def.x) * side[0] + (p.z - def.z) * side[2];
            // (Over its way in, or anywhere on its first stretch (never driving up its curve as ground), between its rails.)
            const u = along(p.x, p.z);
            if (!(u >= 0 && u <= LOOP_CATCH) && !(along(this.from.x, this.from.z) < 0 && u >= 0)) continue;
            if (Math.abs(across) > def.w / 2 + 0.2 || Math.abs(p.y - (def.base ?? 0)) > 0.6) continue;
            const facing = Math.sin(parked.heading) * heading[0] + Math.cos(parked.heading) * heading[2];
            if (facing < 0.3) continue;
            parked.heading = Math.atan2(heading[0], heading[2]);
            const s = Math.max(0.01, Math.min(u, LOOP_CATCH));
            // (Across its track where it came on, kept between its rails.)
            const room = this.loopRoom(parked, loop);
            const offset = THREE.MathUtils.clamp(across, -room, room);
            this.looping = { loop, s, speed: this.speed * facing, previous: s, across: offset, previousAcross: offset };
            this.renderS = s;
            this.renderAcross = this.camAcross = offset;
            this.camLoop = loop;
            this.roll = this.pitch = this.bars = this.slopePitch = this.slopeRoll = this.chasePitch = 0;
            this.host.camera.rearPitch = 0;
            this.place(parked, sampleAt(loop.path, this.looping.s), 1 / 120);
            return true;
        }
        return false;
    }

    /**
     * Round the loop (gravity along it, the engine on gas: `throttle`); off its far end, back off its near end, or fallen
     * off over the top. Too slow on gas it climbs as steep as its engine holds and stays (stuck, steady); let go, it rolls
     * back out.
     */
    private stepLoop(parked: Parked, delta: number, throttle: number, steer: number): void {
        const ride = this.looping!;
        const { path, def } = ride.loop;
        const { drive } = parked.vehicle.def;
        ride.previous = ride.s;
        // (Steering: across its track (the rider's right +), more the faster it goes, between its rails; the bars turn.)
        ride.previousAcross = ride.across;
        const room = this.loopRoom(parked, ride.loop);
        const grip = THREE.MathUtils.clamp(Math.abs(ride.speed) / Math.max(0.1, drive.turnFrom), 0, 1);
        ride.across = THREE.MathUtils.clamp(ride.across + steer * LOOP_STEER * grip * Math.sign(ride.speed || 1) * delta, -room, room);
        this.bars += (-steer * 0.25 - this.bars) * (1 - Math.exp(-10 * delta));
        const was = ride.speed;
        // (Its engine: on up to its own top speed (not past it: a boost's extra only fades); braking pulls it back.)
        if (throttle > 0 && ride.speed < drive.speed) ride.speed += throttle * drive.accel * LOOP_ENGINE * delta;
        else if (throttle < 0) ride.speed += throttle * drive.accel * LOOP_ENGINE * delta;
        const { fell } = rideLoop(ride, path, def.radius, this.host.controller.settings.gravity, delta);
        const total = path[path.length - 1].s;
        const here = sampleAt(path, ride.s);
        if (ride.s >= total) this.leaveLoop(parked, path[path.length - 1], ride.speed, false);
        else if (ride.s <= 0) this.leaveLoop(parked, path[0], ride.speed, false);
        // (Stalled up its steep part: it loses its balance and falls off backwards.)
        else if (was > 0 && ride.speed <= 0 && here.ahead[1] >= LOOP_BALANCE) this.loseBalance(parked, here);
        else if (fell) this.leaveLoop(parked, sampleAt(path, ride.s), ride.speed, true);
        else this.place(parked, sampleAt(path, ride.s), delta);
    }

    /** Stalled on the loop's steep part: the rider tumbles off backwards, the vehicle falls apart (back on stable ground after). */
    private loseBalance(parked: Parked, here: LoopSample): void {
        this.looping = undefined;
        // (Back down the track and off it, away from its middle.)
        const velocity = new THREE.Vector3(-here.ahead[0] * 3 - here.up[0] * 1.5, 1.5 - here.up[1] * 1.5, -here.ahead[2] * 3 - here.up[2] * 1.5);
        this.crashOut(parked, 0, velocity);
    }

    /** The controller (the camera follows it) on the track at `here`, across it where it's steered. */
    private place(parked: Parked, here: LoopSample, delta: number): void {
        this.host.controller.carry(this.onTrack(here), parked.heading, delta);
    }

    /** A point of the track, `here` along it, across it where the ride is (the middle off it). */
    private onTrack(here: LoopSample): THREE.Vector3 {
        const across = this.looping?.across ?? 0;
        return this.loopPoint.set(here.pos[0] + here.right[0] * across, here.pos[1] + here.right[1] * across, here.pos[2] + here.right[2] * across);
    }

    /** How far either side of a loop's middle the vehicle's middle can go (m): its rails less half its width. */
    private loopRoom(parked: Parked, loop: BuiltLoop): number {
        return Math.max(0, loop.def.w / 2 - parked.vehicle.half.x - 0.15);
    }
    private readonly loopPoint = new THREE.Vector3();

    /** Off the loop: on the ground at an end (`speed` along the heading, back out if less than 0), or falling. */
    private leaveLoop(parked: Parked, here: LoopSample, speed: number, falling: boolean): void {
        const { controller } = this.host;
        controller.teleport(this.onTrack(here), parked.heading);
        this.looping = undefined;
        if (!falling) { this.speed = speed; return; }
        // (Flying on the way it was going: its heading the way that is across the ground.)
        const vx = here.ahead[0] * speed;
        const vz = here.ahead[2] * speed;
        const flat = Math.hypot(vx, vz);
        if (flat > 0.5) parked.heading = Math.atan2(vx, vz);
        this.speed = flat > 0.5 ? flat : 0;
        controller.verticalVelocity = here.ahead[1] * speed;
        // (Upside down, falling: it turns over as it drops.)
        this.pitch = 0;
    }

    // ------------------------------------------------------------ crashing

    /** The ground (and anything solid under) at x, z, at or below maxY (the ragdoll's and the flying parts' floor). */
    private readonly ground = (x: number, z: number, maxY: number): number => {
        let height = this.host.camera.surfaces?.ground(x, z, maxY) ?? 0;
        for (const box of this.host.physics.colliders()) {
            if (x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z && box.max.y <= maxY) height = Math.max(height, box.max.y);
        }
        return height;
    };

    /** `velocity`: how the rider and its parts fly (default: on along its heading at `speed`, the rider up). */
    private crashOut(parked: Parked, speed: number, velocity?: THREE.Vector3): void {
        const forward = new THREE.Vector3(Math.sin(parked.heading), 0, Math.cos(parked.heading));
        const thrown = velocity ?? forward.clone().multiplyScalar(speed);
        const rider = this.host.character();
        let ragdoll: Ragdoll | undefined;
        if (rider) {
            parked.vehicle.unseat(rider);
            try { ragdoll = new Ragdoll(rider.root, velocity ? thrown.clone() : thrown.clone().multiplyScalar(0.8).setY(3.5), this.ground); }
            catch (error) { this.host.report(error); }
        }
        if (VEHICLE_FX.breakApart) parked.vehicle.breakApart(thrown);
        this.crash = { remaining: CRASH_SECONDS, ragdoll };
        this.speed = 0;
        this.host.controller.speedModifiers.delete('vehicle');
        // (A car's crash; a bike's or a mower's: metal on the ground. The rider's body too.)
        this.host.sound(parked.vehicle.def.kind === 'car' ? 'crash-car' : 'crash-bike');
        this.host.sound('body', 0.9);
    }

    private stepCrash(delta: number): void {
        const crash = this.crash!;
        crash.ragdoll?.step(delta);
        this.ride?.vehicle.stepDebris(delta, this.ground);
        crash.remaining -= delta;
        if (crash.remaining <= 0) this.endCrash();
    }

    /**
     * Back together, the rider back on it: where it stopped if that's stable ground for it (level, all of it on it, not
     * a loop), else on the last stable ground; at rest.
     */
    private endCrash(): void {
        const crash = this.crash;
        const parked = this.ride;
        if (!crash) return;
        crash.ragdoll?.restore();
        this.crash = undefined;
        if (!parked) return;
        parked.vehicle.rebuild();
        const { controller } = this.host;
        let spot = controller.position.clone().setY(controller.position.y + 0.02);
        if (!this.host.stable(controller.position, this.reach)) {
            const safe = this.host.safeSpot();
            if (safe) { parked.heading = safe.heading; spot = safe.position.clone().setY(safe.position.y + 0.02); }
        }
        if (this.host.place) this.host.place(spot, parked.heading);
        else controller.teleport(spot, parked.heading);
        this.speed = this.steer = this.bars = this.roll = this.pitch = this.accel = this.climb = this.slopePitch = this.slopeRoll = this.chasePitch = 0;
        this.host.camera.rearPitch = 0;
        this.grind.reset();
        this.grindPose = this.railSnapYaw = 0;
        this.railSnap.set(0, 0, 0);
        Object.assign(this.spring, { front: 0, rear: 0, frontSpeed: 0, rearSpeed: 0 });
    }

    /** How far its footprint reaches from its middle (m): its half length (a stable spot must hold all of it). */
    public get reach(): number { return this.ride ? Math.max(this.ride.vehicle.half.z, this.ride.vehicle.half.x) : 0; }

    /** Each frame: the vehicle drawn where the controller is (`at`: its render position), the rider in its seat. */
    public update(at: THREE.Vector3, alpha = 1, delta = 1 / 60): void {
        const parked = this.ride;
        const rider = this.host.character();
        // (The blades: the ridden one running (fast while it cuts), the parked ones still.)
        this.cutting = Math.max(0, this.cutting - delta);
        for (const entry of this.parked) {
            const running = entry === parked && !this.crash;
            entry.vehicle.updateBlade(delta, running, running ? Math.max(this.cutting > 0 ? 1 : 0, Math.abs(this.speed) / Math.max(1, entry.vehicle.def.drive.speed)) : 0);
        }
        if (this.crash) { this.crash.ragdoll?.render(); return; }
        if (parked && this.looping) {
            // (On the loop: turned with its track, the wheels rolling along it.)
            const view = parked.vehicle.view;
            // (Between its last two fixed steps, as the controller's drawn: the frame's blend.)
            const { previous, s } = this.looping;
            this.renderS = previous + (s - previous) * THREE.MathUtils.clamp(alpha, 0, 1);
            const here = sampleAt(this.looping.loop.path, this.renderS);
            const { previousAcross, across } = this.looping;
            this.renderAcross = previousAcross + (across - previousAcross) * THREE.MathUtils.clamp(alpha, 0, 1);
            const moved = view.position.distanceTo(at) * Math.sign(this.looping.speed);
            if (Math.abs(moved) < 2) parked.vehicle.roll(moved);
            view.position.copy(at);
            const [ax, ay, az] = here.ahead;
            const [ux, uy, uz] = here.up;
            // (Its local x is up x ahead (the model faces +z, up +y).)
            this.basis.makeBasis(new THREE.Vector3(uy * az - uz * ay, uz * ax - ux * az, ux * ay - uy * ax), new THREE.Vector3(ux, uy, uz), new THREE.Vector3(ax, ay, az));
            view.quaternion.setFromRotationMatrix(this.basis);
            parked.vehicle.steer(VEHICLE_FX.steerBars ? this.bars : 0);
            if (rider) parked.vehicle.seat(rider);
            return;
        }
        if (parked) {
            // (On a rail: turned off its line, leaned over it, its pegs on it, the wheels still (VEHICLE_GRIND); eased in and out.)
            const grinding = this.grind.grinding;
            this.grindPose += ((grinding ? 1 : 0) - this.grindPose) * (1 - Math.exp(-VEHICLE_GRIND.ease * delta));
            const g = this.grindPose < 1e-3 ? 0 : this.grindPose;
            const fade = Math.exp(-VEHICLE_GRIND.snap * delta);
            this.railSnap.multiplyScalar(fade);
            this.railSnapYaw *= fade;
            if (this.railSnap.lengthSq() < 1e-6) this.railSnap.set(0, 0, 0);
            // (The wheels roll the way it went: along its heading, forward +.)
            const view = parked.vehicle.view;
            const moved = (at.x - view.position.x) * Math.sin(parked.heading) + (at.z - view.position.z) * Math.cos(parked.heading);
            if (Math.abs(moved) < 2 && !grinding) parked.vehicle.roll(moved);
            view.position.copy(at).add(this.railSnap);
            const { feet } = parked.vehicle.def;
            view.position.y -= (feet ? feet.y : parked.vehicle.half.y * 2 * VEHICLE_GRIND.drop) * g;
            const ride = 1 - g;
            view.rotation.set((this.slopePitch + (VEHICLE_FX.lean ? this.pitch : 0)) * ride + this.trick, parked.heading + this.railSnapYaw + VEHICLE_GRIND.yaw * g,
                (this.slopeRoll + (VEHICLE_FX.lean ? this.roll : 0)) * ride + VEHICLE_GRIND.lean * g, 'YXZ');
            if (this.trick !== 0) {
                // (Turned round its middle, not its wheels: that kept where it is.)
                const middle = parked.vehicle.half.y;
                const back = middle * Math.sin(this.trick);
                view.position.x -= Math.sin(parked.heading) * back;
                view.position.z -= Math.cos(parked.heading) * back;
                view.position.y += middle * (1 - Math.cos(this.trick));
            }
            parked.vehicle.steer(VEHICLE_FX.steerBars ? this.bars : 0);
            parked.vehicle.suspend(VEHICLE_FX.suspension ? this.spring.front : 0, VEHICLE_FX.suspension ? this.spring.rear : 0);
            if (rider) parked.vehicle.seat(rider);
            return;
        }
        // (The nearest one within reach of its side, on foot on the ground.)
        const controller = this.host.controller;
        this.near = undefined;
        if (controller.mode !== 'ground') return;
        let best = Infinity;
        for (const entry of this.parked) {
            const { collider } = entry;
            const p = controller.position;
            const dx = Math.max(collider.min.x - p.x, 0, p.x - collider.max.x);
            const dz = Math.max(collider.min.z - p.z, 0, p.z - collider.max.z);
            const distance = Math.hypot(dx, dz);
            if (distance < REACH && Math.abs(p.y - collider.min.y) < 0.6 && distance < best) { best = distance; this.near = entry; }
        }
    }

    /**
     * After the camera rig's update each frame: round a loop (eased in as it goes on, out after it's off), the camera
     * follows the track as the race game's does: behind along it, toward its middle, its up the track's.
     */
    public loopCamera(camera: THREE.Camera, delta: number): void {
        const on = !!this.looping;
        const target = on ? 1 : 0;
        this.camBlend += (target - this.camBlend) * (1 - Math.exp(-(on ? LOOP_CAM.easeIn : LOOP_CAM.easeOut) * delta));
        const loop = this.camLoop;
        if (!loop || this.camBlend < 0.002) {
            if (this.camBlend < 0.002) { this.camBlend = 0; this.camLoop = undefined; }
            camera.up.set(0, 1, 0);
            return;
        }
        // (On it: where it is; off it: on along the straight from its end, at the speed it goes.)
        if (this.looping) { this.camS = this.renderS; this.camAcross = this.renderAcross; }
        else this.camS += this.speed * delta;
        const point = (s: number, lift: number, out: THREE.Vector3, up?: THREE.Vector3) => {
            const total = loop.path[loop.path.length - 1].s;
            const end = s < 0 ? loop.path[0] : s > total ? loop.path[loop.path.length - 1] : sampleAt(loop.path, s);
            const past = s < 0 ? s : s > total ? s - total : 0;
            // (Across the track where the ride is: behind it, not behind the track's middle.)
            const side = this.camAcross;
            out.set(end.pos[0] + end.ahead[0] * past + end.up[0] * lift + end.right[0] * side,
                end.pos[1] + end.ahead[1] * past + end.up[1] * lift + end.right[1] * side,
                end.pos[2] + end.ahead[2] * past + end.up[2] * lift + end.right[2] * side);
            up?.set(...end.up);
        };
        const { pos, look, up, rigLook, dir } = this.cam;
        point(this.camS - LOOP_CAM.behind, LOOP_CAM.height, pos, up);
        point(this.camS + LOOP_CAM.lookAhead, LOOP_CAM.lookHeight, look);
        // (Blended with where the rig put it: its position, where it looks, the world's up.)
        rigLook.copy(camera.position).add(camera.getWorldDirection(dir).multiplyScalar(10));
        const k = this.camBlend;
        camera.position.lerp(pos, k);
        rigLook.lerp(look, k);
        camera.up.set(0, 1, 0).lerp(up, k).normalize();
        camera.lookAt(rigLook);
    }

    /** Respawned or knocked out: out of it, where it is (a crash over at once). */
    public interrupt(): void {
        if (this.looping) {
            this.host.controller.teleport(this.loopPoint.set(...this.looping.loop.path[0].pos), this.ride?.heading ?? 0);
            this.looping = undefined;
        }
        if (this.crash) this.endCrash();
        this.grind.reset();
        if (this.ride && this.locked) this.halt();
        else if (this.ride) this.getOut();
    }

    /** Still on it, stopped, its look at rest (a locked ride put back somewhere). */
    private halt(): void {
        this.speed = this.steer = this.bars = this.roll = this.pitch = this.accel = this.climb = this.slopePitch = this.slopeRoll = this.chasePitch = 0;
        this.reverseHeld = 0;
        this.host.camera.rearPitch = 0;
        this.grindPose = this.railSnapYaw = 0;
        this.railSnap.set(0, 0, 0);
        Object.assign(this.spring, { front: 0, rear: 0, frontSpeed: 0, rearSpeed: 0 });
        this.host.controller.speedModifiers.set('vehicle', 0);
        if (this.ride) this.travel = this.ride.heading;
    }

    /** A locked ride put back at a spot facing `heading` (its heading too, not only the controller's). */
    public faceTo(heading: number): void {
        if (this.ride) this.ride.heading = this.travel = heading;
    }

    public dispose(): void {
        this.disposed = true;
        this.interrupt();
        for (const { vehicle, collider } of this.parked) {
            vehicle.dispose();
            collider.min.set(0, -1e4, 0);
            collider.max.set(0, -1e4, 0);
        }
    }
}

/** The turn from `from` to `to` (radians, -π .. π). */
function angleTo(from: number, to: number): number {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
