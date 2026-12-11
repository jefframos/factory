// RailGrind.ts: riding the level's rails (level/RailShape), shared by the player on foot and the vehicles that grind
// (GymVehicles): jumped (or fallen) onto from the air anywhere along one, it slides on along it the way it was going,
// on to its end and off it flying on, or jumps off it: straight up and on, or across to another rail near, the way the
// stick pushes (an arc that lands on it, still sliding the same way). Downhill along a rail it speeds up, uphill it
// slows, never below `minSpeed` (it never stalls on one).
//
// This only moves a point (the rider's feet on the rail's top) and says what happened: the host puts its controller
// there (FreeController.carry) and poses its rider.

import * as THREE from 'three';
import { RAIL_DEFAULTS, closestOnRail, railAt, railPath, type RailSample } from '../level/RailShape';
import type { LevelRail } from '../level/LevelTypes';

/** A rail built: its def, path and size, and a box round it (a quick no before looking closer). */
export interface BuiltRail {
    def: LevelRail;
    path: RailSample[];
    radius: number;
    length: number;
    min: THREE.Vector3;
    max: THREE.Vector3;
}

export function buildRail(def: LevelRail): BuiltRail | undefined {
    const path = railPath(def);
    if (path.length < 2) return undefined;
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (const { pos } of path) { min.min(new THREE.Vector3(...pos)); max.max(new THREE.Vector3(...pos)); }
    return { def, path, radius: def.radius ?? RAIL_DEFAULTS.radius, length: path[path.length - 1].s, min, max };
}

export interface RailGrindSettings {
    /** How far across from the rail's top (m, flat) the feet are still caught by it. */
    capture: number;
    /** How far over the rail's top (m) the feet are still caught (falling onto it), and under it (fallen a little past). */
    above: number;
    below: number;
    /** Caught only falling, or rising no faster than this (m/s): a jump up past a rail doesn't snag on it. */
    maxRise: number;
    /** Its speed along a rail (m/s): at least `minSpeed` (caught slower, it's sped up to it), at most `maxSpeed`. */
    minSpeed: number;
    maxSpeed: number;
    /** Gravity's share along a sloping rail (1: all of it): downhill faster, uphill slower. */
    slope: number;
    /** A jump off it (m/s up); off its end, a little hop (m/s up). */
    jump: number;
    exitUp: number;
    /** A jump across to another rail: how far across it can be (m), how long the arc takes (s), how high it rises over
     *  the higher end (m); how much the stick must push across (0..1). */
    transferRange: number;
    transferTime: number;
    transferArc: number;
    transferPush: number;
    /** Off a rail, not caught by it again for this long (s): its end, a jump off it. */
    recapture: number;
}

export const RAIL_GRIND: RailGrindSettings = {
    capture: 0.65, above: 0.9, below: 0.45, maxRise: 2, minSpeed: 7, maxSpeed: 24, slope: 0.7,
    jump: 7.5, exitUp: 1.5, transferRange: 7, transferTime: 0.5, transferArc: 1.3, transferPush: 0.45, recapture: 0.3,
};

interface Ride { rail: BuiltRail; s: number; dir: 1 | -1; speed: number }
interface Transfer { from: THREE.Vector3; rail: BuiltRail; s: number; dir: 1 | -1; speed: number; time: number; height: number }

/** What a step did: where the rider is and faces; `left`: off the rail (its velocity, m/s, world), and whether by a jump. */
export interface RailStep {
    position: THREE.Vector3;
    heading: number;
    left?: { velocity: THREE.Vector3; jumped: boolean };
    /** Landed on a rail this step (caught, or the end of a jump across). */
    landed: boolean;
}

export class RailGrind {
    private ride?: Ride;
    private transfer?: Transfer;
    /** Rails just left: not caught by them again until then (s left). */
    private readonly cooldown = new Map<BuiltRail, number>();
    private readonly out: RailStep = { position: new THREE.Vector3(), heading: 0, landed: false };
    private readonly point = new THREE.Vector3();

    public constructor(public readonly rails: readonly BuiltRail[], public readonly settings: RailGrindSettings = RAIL_GRIND) {}

    /** On a rail or jumping across to one: the host moves its rider with step(), not its own. */
    public get active(): boolean { return !!this.ride || !!this.transfer; }
    /** On a rail (posed for it), not mid-jump across. */
    public get grinding(): boolean { return !!this.ride; }
    /** Its speed along the rail (m/s). */
    public get speed(): number { return this.ride?.speed ?? this.transfer?.speed ?? 0; }
    /** The rail's way along (unit, world; the way it's sliding) while on one. */
    public ahead(target: THREE.Vector3): THREE.Vector3 {
        if (!this.ride) return target.set(0, 0, 1);
        const { ahead } = railAt(this.ride.rail.path, this.ride.s);
        return target.set(ahead[0], ahead[1], ahead[2]).multiplyScalar(this.ride.dir);
    }

    public reset(): void {
        this.ride = this.transfer = undefined;
        this.cooldown.clear();
    }

    /** Time passing off the rails (the cooldowns run down); call each step when not active. */
    public tick(delta: number): void {
        for (const [rail, left] of this.cooldown) {
            if (left - delta <= 0) this.cooldown.delete(rail);
            else this.cooldown.set(rail, left - delta);
        }
    }

    /**
     * After a step in the air: caught by a rail? The feet at `position` (were at `previous`), going `velocity` (flat,
     * m/s) and `rising` (m/s up), facing `heading`. True: now on it (step() moves it from here).
     */
    public capture(position: THREE.Vector3, previous: THREE.Vector3, velocity: THREE.Vector3, rising: number, heading: number): boolean {
        if (this.active || rising > this.settings.maxRise) return false;
        const { capture, above, below } = this.settings;
        let best: { rail: BuiltRail; s: number; flat: number } | undefined;
        for (const rail of this.rails) {
            if (this.cooldown.has(rail)) continue;
            const reach = capture + above + rail.radius;
            if (position.x < rail.min.x - reach || position.x > rail.max.x + reach || position.z < rail.min.z - reach || position.z > rail.max.z + reach
                || position.y < rail.min.y - reach || position.y > rail.max.y + reach) continue;
            const now = closestOnRail(rail.path, position.x, position.y, position.z);
            if (now.flat > capture) continue;
            const over = now.up - rail.radius;
            // (Within reach over or under its top now; or fallen through it since the last step (fast falls).)
            const was = closestOnRail(rail.path, previous.x, previous.y, previous.z);
            const crossed = was.up - rail.radius >= 0 && over < 0 && over > -below * 3;
            if (!(over <= above && over >= -below) && !crossed) continue;
            // (Not off its very ends: it's not caught by a stub of it.)
            if (now.s <= 0.05 || now.s >= rail.length - 0.05) continue;
            if (!best || now.flat < best.flat) best = { rail, s: now.s, flat: now.flat };
        }
        if (!best) return false;
        const { ahead } = railAt(best.rail.path, best.s);
        // (The way it was going along it: its velocity's, or its facing's when barely moving; at least minSpeed.)
        const flatSpeed = Math.hypot(velocity.x, velocity.z);
        const along = flatSpeed > 0.5 ? (velocity.x * ahead[0] + velocity.z * ahead[2]) / flatSpeed : Math.sin(heading) * ahead[0] + Math.cos(heading) * ahead[2];
        const dir: 1 | -1 = along >= 0 ? 1 : -1;
        const speed = THREE.MathUtils.clamp(Math.max(this.settings.minSpeed, flatSpeed), 0, this.settings.maxSpeed);
        this.ride = { rail: best.rail, s: best.s, dir, speed };
        return true;
    }

    /**
     * A step on the rail (or across to one): `jump` pressed (off it: up and on, or across to a rail near when `side`
     * (world, flat; the stick's push) points that way enough).
     */
    public step(delta: number, jump: boolean, side?: THREE.Vector3): RailStep {
        const out = this.out;
        out.landed = false;
        out.left = undefined;
        if (this.transfer) return this.stepTransfer(delta);
        const ride = this.ride;
        if (!ride) throw new Error('RailGrind.step: not on a rail');
        const { rail } = ride;
        const { settings } = this;
        let here = railAt(rail.path, ride.s);
        // (Gravity along it: its way's rise (sine) the way it slides.)
        ride.speed = THREE.MathUtils.clamp(ride.speed - 9.81 * settings.slope * here.ahead[1] * ride.dir * delta, settings.minSpeed, settings.maxSpeed);
        ride.s += ride.dir * ride.speed * delta;
        const ended = ride.s <= 0 || ride.s >= rail.length;
        here = railAt(rail.path, ride.s);
        this.place(rail, here.pos, here.ahead, ride.dir);
        const forward = new THREE.Vector3(here.ahead[0], here.ahead[1], here.ahead[2]).multiplyScalar(ride.dir);
        if (jump) {
            const across = side ? this.findTransfer(rail, out.position, forward, side, ride.speed) : undefined;
            if (across) {
                this.ride = undefined;
                this.transfer = { from: out.position.clone(), ...across, speed: ride.speed, time: 0 };
                this.cooldown.set(rail, settings.recapture);
                out.left = undefined;
                return out;
            }
            // (Its rise kept going up, never down: read before scaling forward to the velocity.)
            const rise = Math.max(0, forward.y * ride.speed);
            return this.leave(forward.multiplyScalar(ride.speed).setY(rise + settings.jump), true);
        }
        if (ended) {
            const rise = forward.y * ride.speed;
            return this.leave(forward.multiplyScalar(ride.speed).setY(rise + settings.exitUp), false);
        }
        return out;
    }

    /** Mid-jump across: on an arc from where it left to the rail it lands on, landing still sliding its way. */
    private stepTransfer(delta: number): RailStep {
        const transfer = this.transfer!;
        const out = this.out;
        transfer.time += delta;
        const t = Math.min(1, transfer.time / this.settings.transferTime);
        const { pos, ahead } = railAt(transfer.rail.path, transfer.s);
        this.point.set(pos[0], pos[1] + transfer.rail.radius, pos[2]);
        out.position.lerpVectors(transfer.from, this.point, t);
        out.position.y += 4 * transfer.height * t * (1 - t);
        const dx = this.point.x - transfer.from.x, dz = this.point.z - transfer.from.z;
        // (Facing the way it flies, turning to the rail's way as it lands.)
        const flyHeading = Math.atan2(dx, dz);
        const railHeading = Math.atan2(ahead[0] * transfer.dir, ahead[2] * transfer.dir);
        out.heading = flyHeading + Math.atan2(Math.sin(railHeading - flyHeading), Math.cos(railHeading - flyHeading)) * t * t;
        if (t >= 1) {
            this.ride = { rail: transfer.rail, s: transfer.s, dir: transfer.dir, speed: transfer.speed };
            this.transfer = undefined;
            this.place(transfer.rail, pos, ahead, transfer.dir);
            out.landed = true;
        }
        return out;
    }

    /**
     * A rail to jump across to: one `side` of this one (the stick's push across the way it slides, enough of it), within
     * transferRange across and a few metres up or down; where it lands: on it level with where this one will be by then.
     */
    private findTransfer(from: BuiltRail, position: THREE.Vector3, forward: THREE.Vector3, side: THREE.Vector3, speed: number):
        { rail: BuiltRail; s: number; dir: 1 | -1; height: number } | undefined {
        const { transferRange, transferTime, transferArc, transferPush } = this.settings;
        const flatForward = new THREE.Vector3(forward.x, 0, forward.z).normalize();
        // (The push across the way it goes, only.)
        const across = side.clone().setY(0).addScaledVector(flatForward, -side.dot(flatForward));
        if (across.length() < transferPush) return undefined;
        across.normalize();
        const lead = position.clone().addScaledVector(flatForward, speed * transferTime);
        let best: { rail: BuiltRail; s: number; dir: 1 | -1; height: number; lateral: number } | undefined;
        for (const rail of this.rails) {
            if (rail === from) continue;
            const near = closestOnRail(rail.path, lead.x, lead.y, lead.z);
            if (near.s <= 0.3 || near.s >= rail.length - 0.3) continue;
            const { pos, ahead } = railAt(rail.path, near.s);
            const to = new THREE.Vector3(pos[0] - lead.x, pos[1] + rail.radius - position.y, pos[2] - lead.z);
            const lateral = to.x * across.x + to.z * across.z;
            const off = Math.hypot(to.x, to.z);
            if (lateral < 0.6 || lateral > transferRange || off > lateral * 1.4 || to.y > 4 || to.y < -6) continue;
            if (best && lateral >= best.lateral) continue;
            const dir: 1 | -1 = ahead[0] * flatForward.x + ahead[2] * flatForward.z >= 0 ? 1 : -1;
            best = { rail, s: near.s, dir, height: transferArc + Math.max(0, to.y), lateral };
        }
        if (!best) return undefined;
        const { lateral: _lateral, ...found } = best;
        return found;
    }

    /**
     * The pipes as solid, across only: a body (feet at `position`, `radius` round, `height` tall) overlapping one is put
     * back out beside it, flat. Not when its feet are near the pipe's top or over it: that's for capture (landing on it),
     * so it never stands on one. True if it was moved.
     */
    public pushOut(position: THREE.Vector3, radius: number, height: number): boolean {
        let moved = false;
        for (const rail of this.rails) {
            const reach = radius + rail.radius;
            if (position.x < rail.min.x - reach || position.x > rail.max.x + reach || position.z < rail.min.z - reach || position.z > rail.max.z + reach
                || position.y > rail.max.y + rail.radius || position.y + height < rail.min.y - rail.radius) continue;
            const near = closestOnRail(rail.path, position.x, position.y + height / 2, position.z);
            const { pos, ahead } = railAt(rail.path, near.s);
            // (Its feet near its top or over it, or its head under it: clear of it.)
            if (position.y > pos[1] + rail.radius - 0.12 || position.y + height < pos[1] - rail.radius) continue;
            let dx = position.x - pos[0], dz = position.z - pos[2];
            const flat = Math.hypot(dx, dz);
            if (flat >= reach) continue;
            if (flat < 1e-4) { dx = ahead[2]; dz = -ahead[0]; }
            const across = Math.hypot(dx, dz) || 1;
            position.x = pos[0] + (dx / across) * reach;
            position.z = pos[2] + (dz / across) * reach;
            moved = true;
        }
        return moved;
    }

    /** Off the rail at `velocity` (world): the host launches its rider with it. */
    private leave(velocity: THREE.Vector3, jumped: boolean): RailStep {
        const ride = this.ride!;
        this.cooldown.set(ride.rail, this.settings.recapture);
        this.ride = undefined;
        this.out.left = { velocity, jumped };
        return this.out;
    }

    /** The feet on the rail's top at `pos`, facing its way `dir`. */
    private place(rail: BuiltRail, pos: readonly number[], ahead: readonly number[], dir: number): void {
        this.out.position.set(pos[0], pos[1] + rail.radius, pos[2]);
        this.out.heading = Math.atan2(ahead[0] * dir, ahead[2] * dir);
    }
}
