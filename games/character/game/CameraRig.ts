import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Collider } from './Physics';
import { RearCamera } from './RearCamera';
import type { MeshCollision } from './MeshCollision';

export type CameraMode = 'third' | 'rear' | 'top' | 'iso' | 'side' | 'orbit';

export const CAMERA_MODES: readonly { id: CameraMode; label: string }[] = [
    { id: 'third', label: 'Third person (drag to look)' },
    { id: 'rear', label: 'Rear chase (auto behind)' },
    { id: 'top', label: 'Top-down' },
    { id: 'iso', label: 'Isometric' },
    { id: 'side', label: 'Side view' },
    { id: 'orbit', label: 'Orbit inspect (mesh check)' },
];

/** Fixed-angle views: heading the camera faces, height above and distance behind the player. */
const FIXED: Partial<Record<CameraMode, { heading: number; height: number; back: number }>> = {
    top: { heading: Math.PI, height: 13, back: 3.5 },
    iso: { heading: Math.PI * 1.25, height: 9, back: 10 },
    side: { heading: -Math.PI / 2, height: 2.6, back: 9 },
};

/** The third-person camera's limits and feel (all tunable at run time; the defaults are the package's original values). */
export interface CameraLimits {
    /** Pitch range (radians): below 0 the camera dips under the player and looks up. */
    minPitch: number;
    maxPitch: number;
    /** Wheel zoom range. */
    minDistance: number;
    maxDistance: number;
    /** Airborne vertical comfort zone: how far the player may drop below / rise above the framed height before it moves. */
    followBelow: number;
    followAbove: number;
    /** Hard frame: the framed height never lags further than this below / above the player. */
    frameBelow: number;
    frameAbove: number;
    /** On the ground, how far the framed height may trail the player (m): a step still eases, a long slope (a hill at
     *  speed) doesn't drag it down into the hill. (Landing from a fall eases down to it, no jolt.) */
    groundLag: number;
    /** How high over the ground (terrains, ramps: the mesh surfaces) under it the camera keeps (m). */
    groundClearance: number;
    /** How far over the camera that ground is looked for (m): a slope behind rising over it. Floors stacked over each
     *  other (a tower): less than the gap between them, or the floor above is taken for the ground. */
    groundReach: number;
    /** Over-the-shoulder offset to the side, and the look-at height above the feet. */
    shoulder: number;
    lookHeight: number;
    /** Easing rates (per second): the camera's position, its look-at point. */
    followRate: number;
    lookRate: number;
    /** Drag sensitivity (radians per pixel): yaw, pitch. */
    yawSpeed: number;
    pitchSpeed: number;
}

export const DEFAULT_CAMERA_LIMITS: Readonly<CameraLimits> = {
    minPitch: -0.35, maxPitch: 1.25, minDistance: 2, maxDistance: 12, followBelow: 1.6, followAbove: 0.4, frameBelow: 2.2,
    frameAbove: 1, groundLag: 0.35, groundClearance: 1.2, groundReach: 30, shoulder: 0.45, lookHeight: 1.45, followRate: 12, lookRate: 16, yawSpeed: 0.006, pitchSpeed: 0.004,
};

export class CameraRig {
    public readonly limits: CameraLimits = { ...DEFAULT_CAMERA_LIMITS };
    public mode: CameraMode = 'third';
    public distance = 5.5;
    public height = 2.8;
    public yaw = Math.PI;
    public pitch = 0.32;
    public surfaces?: MeshCollision;
    /** The chase (rear) camera's tilt with the slope ridden (radians, nose up +; GymVehicles sets it): uphill it sits
     *  lower behind, downhill higher, as if behind the vehicle along the slope. 0: level. */
    public rearPitch = 0;
    /** Colliders the camera looks through rather than pulls in for: they fade out of its way (CameraOcclusion). */
    public seeThrough?: ReadonlySet<Collider>;
    /** Accepted manual look travel in pixels, excluding automatic camera turns. */
    public lookTravel = 0;
    private readonly rear = new RearCamera();
    private readonly target = new THREE.Vector3();
    private readonly look = new THREE.Vector3();
    private readonly desired = new THREE.Vector3();
    private readonly abort = new AbortController();
    private dragging?: number;
    /** Smoothed height the camera frames; see `followHeight`. */
    private followY = 0;
    private anchorY = 0;
    /** On the ground: how far the framed height may trail now (shrinks to groundLag, never grows; airborne: none). */
    private lagLimit = Infinity;
    private readonly framed = new THREE.Vector3();
    /**
     * A transition (getting in or out of a vehicle): from where the camera was (`from`) to where the rig puts it now,
     * eased over `seconds`; the rig's own pose (`own`) kept apart, so its smoothing goes on from that, not the blend.
     */
    private blend?: { from: THREE.Vector3; fromQuaternion: THREE.Quaternion; time: number; seconds: number };
    private readonly own = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };

    /** Eases from the camera's pose now to the rig's over `seconds` (call after changing its mode, distance or height). */
    public transition(seconds = 0.9): void {
        if (seconds <= 0) { this.blend = undefined; return; }
        this.blend = { from: this.camera.position.clone(), fromQuaternion: this.camera.quaternion.clone(), time: 0, seconds };
        this.own.position.copy(this.camera.position);
        this.own.quaternion.copy(this.camera.quaternion);
    }

    /** A transition is under way. */
    public get transitioning(): boolean { return !!this.blend; }

    public constructor(
        private readonly camera: THREE.PerspectiveCamera,
        private readonly canvas: HTMLCanvasElement,
        private readonly orbit: OrbitControls,
        blocked: (event?: PointerEvent) => boolean,
    ) {
        const options = { signal: this.abort.signal };
        canvas.addEventListener('pointerdown', (event) => {
            if (this.mouseCaptured || blocked(event) || this.mode !== 'third' || this.dragging !== undefined || (event.button !== 0 && event.button !== 2)) return;
            this.dragging = event.pointerId;
        }, options);
        window.addEventListener('pointermove', (event) => {
            if (this.mouseCaptured || event.pointerId !== this.dragging || blocked()) return;
            this.lookTravel += Math.hypot(event.movementX, event.movementY);
            this.yaw -= event.movementX * this.limits.yawSpeed;
            this.pitch = this.clampPitch(this.pitch + event.movementY * this.limits.pitchSpeed);
        }, options);
        document.addEventListener('mousemove', (event) => {
            if (!this.mouseCaptured || blocked()) return;
            this.lookTravel += Math.hypot(event.movementX, event.movementY);
            this.yaw -= event.movementX * this.limits.yawSpeed;
            this.pitch = this.clampPitch(this.pitch + event.movementY * this.limits.pitchSpeed);
        }, options);
        document.addEventListener('pointerlockchange', () => {
            this.dragging = undefined;
            if (this.mouseCaptured && (!this.canCaptureMouse || blocked())) this.releaseMouse();
        }, options);
        window.addEventListener('keydown', (event) => { if (event.code === 'Escape') this.releaseMouse(); }, options);
        window.addEventListener('blur', () => { this.dragging = undefined; this.releaseMouse(); }, options);
        for (const name of ['pointerup', 'pointercancel'] as const) {
            window.addEventListener(name, (event) => { if (event.pointerId === this.dragging) this.dragging = undefined; }, options);
        }
        canvas.addEventListener('contextmenu', (event) => { if (this.mode === 'third') event.preventDefault(); }, options);
        canvas.addEventListener('wheel', (event) => {
            if (blocked() || this.mode !== 'third' && this.mode !== 'rear') return;
            event.preventDefault();
            this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(event.deltaY * 0.001), this.limits.minDistance, this.limits.maxDistance);
        }, { ...options, passive: false });
    }

    private clampPitch(pitch: number): number { return THREE.MathUtils.clamp(pitch, this.limits.minPitch, this.limits.maxPitch); }

    public get canCaptureMouse(): boolean {
        return this.mode === 'third' && typeof this.canvas.requestPointerLock === 'function';
    }

    public get mouseCaptured(): boolean { return document.pointerLockElement === this.canvas; }

    public async toggleMouseCapture(): Promise<void> {
        if (this.mouseCaptured) {
            this.releaseMouse();
            return;
        }
        if (!this.canCaptureMouse) throw new Error('Mouse capture is available only in the third-person camera.');
        this.dragging = undefined;
        await this.canvas.requestPointerLock();
    }

    public releaseMouse(): void {
        if (this.mouseCaptured) document.exitPointerLock();
    }

    /** Camera-relative movement heading for the controller. */
    public get heading(): number {
        if (this.mode === 'orbit') return Math.atan2(this.orbit.target.x - this.camera.position.x, this.orbit.target.z - this.camera.position.z);
        if (this.mode === 'rear') return this.rear.heading;
        if (this.mode === 'third') return this.yaw;
        return FIXED[this.mode]!.heading;
    }

    public setMode(mode: CameraMode, position: THREE.Vector3, heading: number): void {
        const current = Math.atan2(position.x - this.camera.position.x, position.z - this.camera.position.z);
        this.mode = mode;
        if (!this.canCaptureMouse) this.releaseMouse();
        this.orbit.enabled = mode === 'orbit';
        this.dragging = undefined;
        if (mode === 'orbit') {
            this.orbit.target.copy(position).y += 1.1;
            this.orbit.update();
        } else if (mode === 'rear') { this.rear.heading = current; this.rear.reset(); this.reach = -1; this.lift = 0; }
        else if (mode === 'third') this.yaw = Number.isFinite(current) ? current : heading;
    }

    /**
     * Platformer-style vertical follow: while airborne the camera keeps the last ground height and only
     * moves when the player leaves a vertical comfort zone; on the ground it eases to the new floor height,
     * so stairs and small hops do not jolt the view.
     */
    private followHeight(y: number, grounded: boolean, delta: number, snap: boolean): number {
        if (snap) {
            this.followY = this.anchorY = y;
            this.lagLimit = this.limits.groundLag;
            return y;
        }
        if (grounded) this.anchorY = y;
        else this.anchorY = THREE.MathUtils.clamp(this.anchorY, y - this.limits.followBelow, y + this.limits.followAbove);
        this.followY += (this.anchorY - this.followY) * (1 - Math.exp(-(grounded ? 4 : 6) * delta));
        // Never let the player leave the frame, whatever the smoothing.
        this.followY = THREE.MathUtils.clamp(this.followY, y - this.limits.frameBelow, y + this.limits.frameAbove);
        // (On the ground the trail only shrinks, to groundLag: a landing eases in, a slope can't pull it further behind.)
        if (!grounded) this.lagLimit = Infinity;
        else {
            this.lagLimit = Math.max(this.limits.groundLag, Math.min(this.lagLimit, Math.abs(this.followY - y)));
            this.followY = THREE.MathUtils.clamp(this.followY, y - this.lagLimit, y + this.lagLimit);
        }
        return this.followY;
    }

    public update(
        source: THREE.Vector3, heading: number, delta: number, colliders: readonly Collider[], snap = false, grounded = true,
    ): void {
        const blend = this.blend;
        // (Transitioning: the rig goes on from its own pose (the camera was left at the blend).)
        if (blend) { this.camera.position.copy(this.own.position); this.camera.quaternion.copy(this.own.quaternion); }
        this.place(source, heading, delta, colliders, snap, grounded);
        if (!blend) return;
        if (snap) { this.blend = undefined; return; }
        this.own.position.copy(this.camera.position);
        this.own.quaternion.copy(this.camera.quaternion);
        blend.time += delta;
        const t = Math.min(1, blend.time / blend.seconds);
        // (Smooth in and out.)
        const k = t * t * (3 - 2 * t);
        this.camera.position.lerpVectors(blend.from, this.own.position, k);
        this.camera.quaternion.slerpQuaternions(blend.fromQuaternion, this.own.quaternion, k);
        if (t >= 1) this.blend = undefined;
    }

    private place(
        source: THREE.Vector3, heading: number, delta: number, colliders: readonly Collider[], snap: boolean, grounded: boolean,
    ): void {
        const position = this.framed.copy(source);
        position.y = this.followHeight(source.y, grounded, delta, snap);
        // (Never aimed under the ground right under the player: in the air the follow keeps the last ground's height,
        // and jumping up a ramp that's under the ramp ahead, which then reads as a wall between them (pulled in, lurching).)
        const under = this.surfaces?.ground(source.x, source.z, source.y + 0.3);
        if (under !== undefined && under !== null && under > position.y) position.y = this.followY = Math.min(under, source.y);
        if (this.mode === 'orbit') {
            this.target.copy(position).y += 1.1;
            this.camera.position.add(this.desired.copy(this.target).sub(this.orbit.target));
            this.orbit.target.copy(this.target);
            this.orbit.update();
            return;
        }
        if (this.mode === 'rear') {
            this.rear.distance = this.distance;
            this.rear.height = this.height;
            this.rear.update(this.camera, position, heading, delta, snap, this.rearPitch);
            this.target.copy(position).y += 1.1;
            this.aboveGround(this.camera.position);
            this.camera.position.copy(this.overBlock(this.target, this.camera.position, colliders, delta, snap));
            // (Aimed again from where it ended up: moved up or in, it still looks at the player.)
            this.camera.lookAt(this.target);
            return;
        }
        const fixed = FIXED[this.mode];
        let yaw: number;
        if (fixed) {
            yaw = fixed.heading;
            this.target.copy(position).y += 1;
            this.desired.set(-Math.sin(yaw) * fixed.back, fixed.height, -Math.cos(yaw) * fixed.back).add(this.target);
        } else {
            yaw = this.yaw;
            this.pitch = this.clampPitch(this.pitch);
            // Over-the-shoulder framing keeps the character slightly left of center.
            const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
            this.target.copy(position).addScaledVector(right, this.limits.shoulder).y += this.limits.lookHeight + (this.height - 2.8) * 0.3;
            const flat = Math.cos(this.pitch) * this.distance;
            this.desired.set(-Math.sin(yaw) * flat, Math.sin(this.pitch) * this.distance, -Math.cos(yaw) * flat).add(this.target);
            this.aboveGround(this.desired);
            this.desired.copy(this.shorten(this.target, this.desired, colliders));
        }
        const rate = snap ? 1 : 1 - Math.exp(-this.limits.followRate * delta);
        this.camera.position.lerp(this.desired, rate);
        this.look.lerp(this.target, snap ? 1 : 1 - Math.exp(-this.limits.lookRate * delta));
        if (snap) this.look.copy(this.target);
        this.camera.lookAt(this.look);
    }

    /**
     * Keeps a camera spot `groundClearance` over the ground (the mesh surfaces: terrains, ramps) right under it: on a
     * hill (riding down it, the slope behind is higher than the player) it rides up over the slope instead of being
     * buried in it (and pulled into the player's head, or swung overhead, to get out).
     */
    private aboveGround(point: THREE.Vector3): void {
        const floor = this.surfaces?.ground(point.x, point.z, point.y + this.limits.groundReach) ?? -Infinity;
        if (floor + this.limits.groundClearance > point.y) point.y = floor + this.limits.groundClearance;
    }

    /** The chase camera's rise over something in its way (0 its own height .. 1 nearly overhead), eased. */
    private lift = 0;
    private readonly lifted = new THREE.Vector3();
    /** How far from the player the chase camera is (m), eased: in fast, out slower, never at once (a jump off a ramp's
     *  lip is in its way for a few frames: a small dip, not a snap in and back). */
    private reach = -1;
    /** Easing the chase camera in front of what's in its way (/s): in, out. */
    public static readonly REACH_RATES = { pullIn: 9, letOut: 3 };

    /**
     * The chase camera kept out of the way of what's between it and the player: pulled in only a little, it rises up
     * over it instead (as steep as it needs, eased in and out), at its full distance, so it never ends up in the
     * player's head. Then pulled in front of what's still in the way.
     */
    private overBlock(target: THREE.Vector3, wanted: THREE.Vector3, colliders: readonly Collider[], delta: number, snap: boolean): THREE.Vector3 {
        const back = this.lifted.copy(wanted).sub(target);
        const length = back.length();
        const flat = Math.hypot(back.x, back.z);
        if (length < 1e-3 || flat < 1e-3) return this.shorten(target, wanted, colliders);
        const from = Math.atan2(back.y, flat);
        const at = (lift: number) => {
            const elevation = THREE.MathUtils.lerp(from, Math.max(from, 1.35), lift);
            return new THREE.Vector3(back.x / flat * Math.cos(elevation) * length, Math.sin(elevation) * length, back.z / flat * Math.cos(elevation) * length).add(target);
        };
        let need = 1;
        for (const lift of [0, 0.3, 0.55, 0.8]) {
            if (this.shorten(target, at(lift), colliders).distanceTo(target) >= length * 0.7) { need = lift; break; }
        }
        // (Up quickly, down slowly: no bobbing past a post.)
        this.lift = snap ? need : this.lift + (need - this.lift) * (1 - Math.exp(-(need > this.lift ? 8 : 2.5) * delta));
        const lifted = at(this.lift);
        const clear = this.shorten(target, lifted, colliders).distanceTo(target);
        const { pullIn, letOut } = CameraRig.REACH_RATES;
        if (snap || this.reach < 0) this.reach = clear;
        else this.reach += (clear - this.reach) * (1 - Math.exp(-(clear < this.reach ? pullIn : letOut) * delta));
        return lifted.sub(target).setLength(Math.min(Math.max(this.reach, CameraRig.MIN_REACH), length)).add(target);
    }
    /** The chase camera never comes closer than this (m): any closer it's in the rider's head. */
    public static readonly MIN_REACH = 1.8;

    /** Pulls the camera in front of walls between it and the player. */
    private shorten(from: THREE.Vector3, to: THREE.Vector3, colliders: readonly Collider[]): THREE.Vector3 {
        const ray = new THREE.Ray(from, to.clone().sub(from).normalize());
        const length = from.distanceTo(to);
        let nearest = this.surfaces?.rayDistance(ray, length) ?? length;
        const box = new THREE.Box3();
        const hit = new THREE.Vector3();
        for (const collider of colliders) {
            if (this.seeThrough?.has(collider)) continue;
            box.set(collider.min, collider.max).expandByScalar(0.15);
            if (box.containsPoint(from)) continue;
            if (ray.intersectBox(box, hit)) nearest = Math.min(nearest, from.distanceTo(hit));
        }
        return nearest < length ? ray.at(Math.max(0.8, nearest - 0.1), new THREE.Vector3()) : to;
    }

    public dispose(): void { this.releaseMouse(); this.abort.abort(); }
}
