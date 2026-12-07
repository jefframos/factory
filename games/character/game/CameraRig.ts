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
    frameAbove: 1, shoulder: 0.45, lookHeight: 1.45, followRate: 12, lookRate: 16, yawSpeed: 0.006, pitchSpeed: 0.004,
};

export class CameraRig {
    public readonly limits: CameraLimits = { ...DEFAULT_CAMERA_LIMITS };
    public mode: CameraMode = 'third';
    public distance = 5.5;
    public height = 2.8;
    public yaw = Math.PI;
    public pitch = 0.32;
    public surfaces?: MeshCollision;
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
    private readonly framed = new THREE.Vector3();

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
        } else if (mode === 'rear') this.rear.heading = current;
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
            return y;
        }
        if (grounded) this.anchorY = y;
        else this.anchorY = THREE.MathUtils.clamp(this.anchorY, y - this.limits.followBelow, y + this.limits.followAbove);
        this.followY += (this.anchorY - this.followY) * (1 - Math.exp(-(grounded ? 4 : 6) * delta));
        // Never let the player leave the frame, whatever the smoothing.
        this.followY = THREE.MathUtils.clamp(this.followY, y - this.limits.frameBelow, y + this.limits.frameAbove);
        return this.followY;
    }

    public update(
        source: THREE.Vector3, heading: number, delta: number, colliders: readonly Collider[], snap = false, grounded = true,
    ): void {
        const position = this.framed.copy(source);
        position.y = this.followHeight(source.y, grounded, delta, snap);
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
            this.rear.update(this.camera, position, heading, delta, snap);
            this.target.copy(position).y += 1.1;
            this.camera.position.copy(this.shorten(this.target, this.camera.position, colliders));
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
            this.desired.copy(this.shorten(this.target, this.desired, colliders));
        }
        const rate = snap ? 1 : 1 - Math.exp(-this.limits.followRate * delta);
        this.camera.position.lerp(this.desired, rate);
        this.look.lerp(this.target, snap ? 1 : 1 - Math.exp(-this.limits.lookRate * delta));
        if (snap) this.look.copy(this.target);
        this.camera.lookAt(this.look);
    }

    /** Pulls the camera in front of walls between it and the player. */
    private shorten(from: THREE.Vector3, to: THREE.Vector3, colliders: readonly Collider[]): THREE.Vector3 {
        const ray = new THREE.Ray(from, to.clone().sub(from).normalize());
        const length = from.distanceTo(to);
        let nearest = this.surfaces?.rayDistance(ray, length) ?? length;
        const box = new THREE.Box3();
        const hit = new THREE.Vector3();
        for (const collider of colliders) {
            box.set(collider.min, collider.max).expandByScalar(0.15);
            if (box.containsPoint(from)) continue;
            if (ray.intersectBox(box, hit)) nearest = Math.min(nearest, from.distanceTo(hit));
        }
        return nearest < length ? ray.at(Math.max(0.8, nearest - 0.1), new THREE.Vector3()) : to;
    }

    public dispose(): void { this.releaseMouse(); this.abort.abort(); }
}
