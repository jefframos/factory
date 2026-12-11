import * as THREE from 'three';
import type { Collider } from './Physics';
import type { CharacterMetrics } from '../packs/types';
import type { MeshCollision } from './MeshCollision';

/** How far under a mesh's walkable top the controller is still put back on it (m; more: it's under it, not in it). */
const SINK_REACH = 0.5;

export const CONTROLLER_SETTINGS = {
    speed: 4.5,
    gravity: 20,
    jumpSpeed: 7,
    radius: Infinity,
    bodyRadius: 0.3,
    stepHeight: 0.36,
    shimmySpeed: 0.9,
    climbDuration: 0.85,
    ladderSpeed: 1.3,
    ladderDistance: 0.4,
    coyoteTime: 0.12,
    jumpBuffer: 0.14,
    /** Variable jump: letting go of jump while rising scales the rise speed by this (1 = off, every jump full height). */
    jumpCut: 1,
    /** Landing assist (0 = off): in the air, a platform edge within this reach (metres) the player is facing is homed in
     * on, so a jump that would just miss lands on it. */
    landAssist: 0,
    /** How fast the assist pulls sideways (metres a second), and how far off the facing it still counts (radians). */
    landAssistSpeed: 3.5,
    landAssistAngle: 0.8,
    /** How far in from the edge it aims (metres). */
    landAssistInset: 0.45,
    /** Jumps before landing again: 1 = no double jump, 2 = a double jump, 3 = a triple... Each one in the air jumps
     * `airJumpScale` of a jump's speed. */
    maxJumps: 1,
    airJumpScale: 0.9,
};

export interface MovementAbilities {
    jump: boolean;
    ledges: boolean;
    ladders: boolean;
    roll: boolean;
}

export type ControllerMode = 'ground' | 'air' | 'hang' | 'ladder' | 'climb';

/** Vertical ladder against a wall collider. */
export interface Ladder {
    collider: Collider;
    /** Center of the rails at the wall face, at the bottom rung's floor height. */
    base: THREE.Vector3;
    /** Horizontal outward normal of the wall face. */
    normal: THREE.Vector3;
    /** Height of the wall top the ladder leads to. */
    top: number;
    width: number;
    rungSpacing: number;
}

export interface Ledge {
    collider: Collider;
    /** Point on the top edge, at the top height. */
    point: THREE.Vector3;
    /** Horizontal outward face normal. */
    normal: THREE.Vector3;
    tangent: THREE.Vector3;
    /** Usable extent along the edge axis (world X or Z). */
    from: number;
    to: number;
}

const EDGE_MARGIN = 0.2;

export class FreeController {
    public readonly settings: typeof CONTROLLER_SETTINGS;
    public readonly abilities: MovementAbilities;
    public supportCollider?: Collider;
    private readonly supportCenter = new THREE.Vector3();
    private readonly platformDelta = new THREE.Vector3();
    private coyote = 0;
    private jumpBuffer = 0;
    /** Jump is held down (see releaseJump), and the current jump can still be cut short. */
    private jumpHeld = false;
    private jumpCuttable = false;
    /** Jumps made since last on something (a walk off an edge counts its ground jump once the coyote time's gone). */
    private jumpsUsed = 0;
    /** An outside shove (m/s, flat; launch()): carried along, fading (fast on the ground, slowly in the air). */
    private readonly shove = new THREE.Vector3();
    public surfaces?: MeshCollision;
    /** Which colliders the landing assist may aim for (default: any). */
    public landTargets?: (collider: Collider) => boolean;
    private readonly assistAim = new THREE.Vector3();

    public constructor(settings: Partial<typeof CONTROLLER_SETTINGS> = {}, abilities: Partial<MovementAbilities> = {}) {
        this.settings = { ...CONTROLLER_SETTINGS, ...settings };
        this.abilities = { jump: true, ledges: true, ladders: true, roll: true, ...abilities };
    }

    /**
     * Named speed factors, multiplied together onto settings.speed (each system its own: shoes, a carried load, wading
     * in water...), so none overwrites another's. `speedModifiers.set('water', 0.78)`; delete (or 1) to clear.
     */
    public readonly speedModifiers = new Map<string, number>();
    /** All the speed modifiers multiplied. */
    public get speedFactor(): number {
        let factor = 1;
        for (const value of this.speedModifiers.values()) factor *= value;
        return factor;
    }
    public readonly position = new THREE.Vector3();
    /** Horizontal velocity actually travelled during the last step. */
    public readonly velocity = new THREE.Vector3();
    /** Horizontal velocity the player is asking for, even when blocked (used to push crates). */
    public readonly desired = new THREE.Vector3();
    public heading = Math.PI;
    public verticalVelocity = 0;
    /** Counters a game watches for sounds and effects (a change since last frame: it happened): jumps launched (a
     * buffered or coyote jump too), landings from a fall or jump, ledges grabbed. `landingSpeed`: the last landing's
     * fall speed (m/s, positive). */
    public jumps = 0;
    /** Of those, the ones off nothing (a double jump and on): a flip, a puff, a different sound. */
    public airJumps = 0;
    public landings = 0;
    public landingSpeed = 0;
    public grabs = 0;
    public grounded = true;
    public movement = 0;
    public mode: ControllerMode = 'ground';
    public ledge?: Ledge;
    public ladder?: Ladder;
    public climbProgress = 0;
    /** Signed hang shimmy speed along the ledge tangent, or ladder climb speed (up is positive). */
    public climbSpeed = 0;
    /** Scales jump height; zero disables jumping (two-handed carry). */
    public jumpScale = 1;
    public canGrab = true;
    public height = 1.7;
    private hangOffset = 1.85;
    private readonly hangDistance = 0.36;
    private climbClear = true;
    private grabCooldown = 0;
    private hangTime = 0;
    private readonly climbFrom = new THREE.Vector3();
    private readonly climbTo = new THREE.Vector3();
    private readonly previous = new THREE.Vector3();
    private previousHeading = Math.PI;
    private readonly direction = new THREE.Vector3();

    /** Samples the completed physics interval for display; never feeds back into collision state. */
    public sampleRenderPose(alpha: number, position: THREE.Vector3): number {
        const blend = THREE.MathUtils.clamp(alpha, 0, 1);
        position.lerpVectors(this.previous, this.position, blend);
        const turn = Math.atan2(Math.sin(this.heading - this.previousHeading), Math.cos(this.heading - this.previousHeading));
        return this.previousHeading + turn * blend;
    }

    /** True when hanging with standing room on top of the ledge. */
    public get canClimb(): boolean { return this.mode === 'hang' && this.climbClear; }
    public get hangHeight(): number { return this.hangOffset; }

    /** Fits hang height and body height to the character's proportions. */
    public configure(metrics: CharacterMetrics): void {
        this.height = Math.max(0.8, metrics.height);
        const reach = metrics.arm * 0.95;
        this.hangOffset = metrics.shoulder + Math.sqrt(Math.max(0.01, reach * reach - this.hangDistance ** 2));
        if (this.ledge) this.placeOnLedge(this.ledge);
    }

    /** Jumps from the ground; climbs when hanging. */
    public jump(): void {
        if (this.mode === 'hang' && this.hangTime > 0.15) this.climb();
        else if (this.abilities.jump && this.jumpScale > 0 && (this.mode === 'ground' || this.mode === 'air')) {
            this.jumpBuffer = this.settings.jumpBuffer;
            this.jumpHeld = true;
        }
    }

    /** A jump pressed (and still buffered) taken by something else moving the controller (a rail grind): true once. */
    public takeJump(): boolean {
        if (this.jumpBuffer <= 0) return false;
        this.jumpBuffer = 0;
        return true;
    }

    /** Jump let go: a jump still rising is cut short (settings.jumpCut), so a tap hops low and a hold jumps full height. */
    public releaseJump(): void {
        this.jumpHeld = false;
        this.cutJump();
    }

    private cutJump(): void {
        if (!this.jumpCuttable || this.mode !== 'air' || this.verticalVelocity <= 0) return;
        this.jumpCuttable = false;
        this.verticalVelocity *= this.settings.jumpCut;
    }

    /** Jump is being held down (a trampoline bounces higher for it, say). */
    public get holdingJump(): boolean { return this.jumpHeld; }

    /**
     * Thrown or bounced from outside (m/s, world): `y` up launches into the air (a trampoline, a throw: not cut short by
     * letting go of jump), x and z a shove that carries you and fades. Off a ledge or ladder first; never mid-climb.
     */
    public launch(velocity: Readonly<THREE.Vector3>): void {
        if (this.mode === 'climb') return;
        if (this.mode === 'hang' || this.mode === 'ladder') this.drop();
        this.shove.set(velocity.x, 0, velocity.z);
        if (velocity.y <= 0) return;
        this.verticalVelocity = velocity.y;
        this.mode = 'air';
        this.grounded = false;
        this.supportCollider = undefined;
        this.coyote = this.jumpBuffer = 0;
        this.jumpCuttable = false;
        // (A bounce counts as the ground jump: the rest still to come.)
        this.jumpsUsed = 1;
    }

    /**
     * Moved by something else this step (a vehicle round a loop): to `position`, facing `heading`, in the air with no
     * fall of its own; drawn between where it was and there as after a step. teleport() (or a step) takes it back.
     */
    public carry(position: THREE.Vector3, heading: number, delta: number): void {
        this.previous.copy(this.position);
        this.previousHeading = this.heading;
        this.velocity.subVectors(position, this.position).divideScalar(Math.max(delta, 1e-6)).setY(0);
        this.position.copy(position);
        this.heading = heading;
        this.verticalVelocity = 0;
        this.mode = 'air';
        this.grounded = false;
        this.supportCollider = undefined;
    }

    /** Lets go of a ledge or ladder. */
    public drop(): void {
        if (this.mode !== 'hang' && this.mode !== 'ladder') return;
        const push = this.mode === 'ladder' ? 0.2 : 0.08;
        this.mode = 'air';
        this.ledge = undefined;
        this.ladder = undefined;
        this.climbSpeed = 0;
        this.verticalVelocity = 0;
        this.grabCooldown = 0.45;
        this.coyote = this.jumpBuffer = 0;
        this.position.x -= Math.sin(this.heading) * push;
        this.position.z -= Math.cos(this.heading) * push;
    }

    /** Steps onto a ladder from the ground. */
    public mountLadder(ladder: Ladder): boolean {
        if (this.mode !== 'ground' || !this.abilities.ladders) return false;
        this.mode = 'ladder';
        this.ladder = ladder;
        this.climbSpeed = 0;
        this.movement = 0;
        this.verticalVelocity = 0;
        this.heading = Math.atan2(-ladder.normal.x, -ladder.normal.z);
        this.position.copy(ladder.base).addScaledVector(ladder.normal, this.settings.ladderDistance);
        this.position.y = ladder.base.y;
        this.previous.copy(this.position);
        this.previousHeading = this.heading;
        return true;
    }

    public reset(): void {
        this.position.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        this.heading = Math.PI;
        this.verticalVelocity = 0;
        this.grounded = true;
        this.mode = 'ground';
        this.ledge = undefined;
        this.ladder = undefined;
        this.climbSpeed = 0;
        this.movement = 0;
        this.jumpBuffer = this.coyote = 0;
        this.supportCollider = undefined;
        this.grabCooldown = 0;
        this.shove.set(0, 0, 0);
        this.jumpsUsed = 0;
        this.previous.copy(this.position);
        this.previousHeading = this.heading;
    }
    public teleport(position: THREE.Vector3, heading = Math.PI): void {
        this.reset();
        this.position.copy(position);
        this.previous.copy(position);
        this.heading = this.previousHeading = heading;
        this.mode = 'air';
        this.grounded = false;
    }

    /**
     * Debug flight (a game's dev panel): no gravity, no collisions. Moves along the camera's ground directions as step()
     * does, `vertical` up (+1) or down (-1), at `speed` m/s; never below the floor (y 0). teleport() lands it again.
     */
    public fly(delta: number, input: Readonly<THREE.Vector2>, cameraHeading: number, vertical: number, speed: number): void {
        this.previous.copy(this.position);
        this.previousHeading = this.heading;
        const magnitude = Math.min(1, input.length());
        if (magnitude >= 0.08) {
            const x = -Math.cos(cameraHeading) * input.x - Math.sin(cameraHeading) * input.y;
            const z = Math.sin(cameraHeading) * input.x - Math.cos(cameraHeading) * input.y;
            const length = Math.hypot(x, z) || 1;
            this.position.x += x / length * speed * magnitude * delta;
            this.position.z += z / length * speed * magnitude * delta;
            this.heading = Math.atan2(x, z);
        }
        this.position.y = Math.max(0, this.position.y + vertical * speed * delta);
        this.velocity.set(0, 0, 0);
        this.mode = 'air';
        this.grounded = false;
    }

    public step(delta: number, input: Readonly<THREE.Vector2>, cameraHeading: number, colliders: readonly Collider[] = []): void {
        if (!Number.isFinite(delta) || delta <= 0) throw new Error('Controller delta must be positive and finite');
        this.previous.copy(this.position);
        this.previousHeading = this.heading;
        if (this.mode === 'ground' && this.supportCollider && colliders.includes(this.supportCollider)) {
            this.platformDelta.copy(this.supportCollider.min).add(this.supportCollider.max).multiplyScalar(0.5).sub(this.supportCenter);
            this.position.add(this.platformDelta);
        }
        this.jumpBuffer = Math.max(0, this.jumpBuffer - delta);
        this.coyote = Math.max(0, this.coyote - delta);
        this.grabCooldown = Math.max(0, this.grabCooldown - delta);
        const magnitude = Math.min(1, input.length());
        const intent = magnitude < 0.08 ? 0 : magnitude;
        this.direction.set(0, 0, 0);
        if (intent > 0) {
            const rightX = -Math.cos(cameraHeading);
            const rightZ = Math.sin(cameraHeading);
            const forwardX = Math.sin(cameraHeading);
            const forwardZ = Math.cos(cameraHeading);
            this.direction.set(rightX * input.x - forwardX * input.y, 0, rightZ * input.x - forwardZ * input.y).normalize();
        }
        this.desired.set(0, 0, 0);
        if (this.mode === 'hang') this.stepHang(delta, intent, colliders);
        else if (this.mode === 'ladder') this.stepLadder(delta, input, colliders);
        else if (this.mode === 'climb') this.stepClimb(delta);
        else this.stepFree(delta, intent, colliders);
        this.velocity.subVectors(this.position, this.previous).divideScalar(delta).setY(0);
        this.grounded = this.mode === 'ground';
        // (On something (the ground, a ledge, a ladder): the jumps back.)
        if (this.mode !== 'air') this.jumpsUsed = 0;
        if (this.grounded) this.coyote = this.settings.coyoteTime;
        else this.supportCollider = undefined;
        if (this.supportCollider) this.supportCenter.copy(this.supportCollider.min).add(this.supportCollider.max).multiplyScalar(0.5);
    }

    private stepFree(delta: number, intent: number, colliders: readonly Collider[]): void {
        this.movement = intent;
        if (intent > 0) {
            this.desired.copy(this.direction).multiplyScalar(intent * this.settings.speed * this.speedFactor);
            this.position.addScaledVector(this.desired, delta);
            const target = Math.atan2(this.direction.x, this.direction.z);
            const difference = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
            this.heading += difference * (1 - Math.exp(-14 * delta));
        }
        if (this.shove.lengthSq() > 1e-4) {
            this.position.addScaledVector(this.shove, delta);
            this.shove.multiplyScalar(Math.exp(-(this.mode === 'ground' ? 7 : 1.2) * delta));
        } else this.shove.set(0, 0, 0);
        this.resolveHorizontal(colliders, this.mode === 'ground' ? this.settings.stepHeight : 0.02);
        if (this.surfaces) this.unsink(this.surfaces);
        if (this.surfaces) this.verticalVelocity = this.surfaces.resolve(this.position, this.height, this.settings.bodyRadius, this.verticalVelocity);
        const limit = this.settings.radius;
        this.position.x = THREE.MathUtils.clamp(this.position.x, -limit, limit);
        this.position.z = THREE.MathUtils.clamp(this.position.z, -limit, limit);
        this.consumeJump();
        if (this.mode === 'ground') {
            const support = this.support(colliders, this.position.y + this.settings.stepHeight);
            if (support < this.position.y - this.settings.stepHeight) {
                this.mode = 'air';
                this.verticalVelocity = 0;
            } else if (support > this.position.y) {
                // Ease up stairs instead of snapping the whole rise in one frame.
                this.position.y += (support - this.position.y) * (1 - Math.exp(-28 * delta));
                if (support - this.position.y < 0.004) this.position.y = support;
            } else this.position.y = support;
        }
        if (this.mode !== 'air') return;
        const before = this.position.y;
        this.position.y += this.verticalVelocity * delta - 0.5 * this.settings.gravity * delta * delta;
        this.verticalVelocity -= this.settings.gravity * delta;
        if (this.verticalVelocity > 0) {
            for (const box of colliders) {
                if (this.distanceTo(box).distance >= this.settings.bodyRadius * 0.9) continue;
                if (box.min.y >= before + this.height - 0.01 && box.min.y < this.position.y + this.height) {
                    this.position.y = box.min.y - this.height;
                    this.verticalVelocity = 0;
                }
            }
        }
        if (this.settings.landAssist > 0) this.assistLanding(delta, colliders);
        const support = this.support(colliders, before + 0.05);
        if (this.position.y <= support) {
            this.position.y = support;
            this.landingSpeed = Math.max(0, -this.verticalVelocity);
            this.landings++;
            this.verticalVelocity = 0;
            this.mode = 'ground';
            this.consumeJump();
            return;
        }
        if (this.canGrab && this.abilities.ledges && this.grabCooldown === 0 && this.verticalVelocity < 2.5 && intent > 0.1) this.tryGrab(colliders);
    }

    /** The landing assist: the nearest platform top in reach, ahead (by the facing), that the fall can still land on. */
    private assistLanding(delta: number, colliders: readonly Collider[]): void {
        const { landAssist: reach, landAssistAngle: angle, landAssistInset: inset, bodyRadius, gravity } = this.settings;
        // (Still rising: the highest it'll get.)
        const apex = this.position.y + Math.max(0, this.verticalVelocity) ** 2 / (2 * gravity);
        let best: Collider | undefined;
        let bestDistance = Infinity;
        for (const box of colliders) {
            const top = box.max.y;
            if (top > apex - 0.05 || top < this.position.y - 3) continue;
            if (this.landTargets && !this.landTargets(box)) continue;
            const { distance, dx, dz } = this.distanceTo(box);
            // (Already over it: it lands by itself.)
            if (distance < bodyRadius * 0.7) return;
            if (distance > reach) continue;
            const toward = Math.atan2(-dx, -dz);
            const off = Math.abs(Math.atan2(Math.sin(toward - this.heading), Math.cos(toward - this.heading)));
            if (off > angle) continue;
            // (Not one it'd land on anyway, or one it's passing under: a wide ledge above.)
            if (box.max.x - box.min.x < 0.3 || box.max.z - box.min.z < 0.3) continue;
            if (distance < bestDistance) { best = box; bestDistance = distance; }
        }
        if (!best) return;
        const inX = Math.min(inset, (best.max.x - best.min.x) / 2), inZ = Math.min(inset, (best.max.z - best.min.z) / 2);
        this.assistAim.set(THREE.MathUtils.clamp(this.position.x, best.min.x + inX, best.max.x - inX), 0,
            THREE.MathUtils.clamp(this.position.z, best.min.z + inZ, best.max.z - inZ));
        const ax = this.assistAim.x - this.position.x, az = this.assistAim.z - this.position.z;
        const length = Math.hypot(ax, az);
        if (length < 1e-4) return;
        const pull = Math.min(length, this.settings.landAssistSpeed * delta);
        this.position.x += ax / length * pull;
        this.position.z += az / length * pull;
        this.resolveHorizontal(colliders, 0.02);
    }

    private consumeJump(): void {
        if (!this.abilities.jump || this.jumpScale <= 0 || this.jumpBuffer <= 0) return;
        const fromGround = this.mode === 'ground' || this.coyote > 0;
        let speed = this.settings.jumpSpeed * Math.sqrt(this.jumpScale);
        if (fromGround) this.jumpsUsed = 1;
        else {
            // (In the air: another, while there are any left (off an edge, the ground's one is spent).)
            if (this.mode !== 'air' || Math.max(1, this.jumpsUsed) >= this.settings.maxJumps) return;
            this.jumpsUsed = Math.max(1, this.jumpsUsed) + 1;
            speed *= this.settings.airJumpScale;
            this.airJumps++;
        }
        this.verticalVelocity = speed;
        this.mode = 'air';
        this.jumps++;
        this.jumpBuffer = this.coyote = 0;
        this.supportCollider = undefined;
        this.jumpCuttable = this.settings.jumpCut < 1;
        // (Let go before the jump even left the ground (a buffered tap): a short hop.)
        if (!this.jumpHeld) this.cutJump();
    }

    private distanceTo(box: Collider): { distance: number; dx: number; dz: number } {
        const dx = this.position.x - THREE.MathUtils.clamp(this.position.x, box.min.x, box.max.x);
        const dz = this.position.z - THREE.MathUtils.clamp(this.position.z, box.min.z, box.max.z);
        return { distance: Math.hypot(dx, dz), dx, dz };
    }

    /**
     * Sunk into a mesh (a slope rose faster than the ground step followed it, or a fall carried it into one): back up
     * onto its top. Else the slope over it is a ceiling to the mesh walls and pins it inside the solid.
     */
    private unsink(surfaces: MeshCollision): void {
        const top = surfaces.ground(this.position.x, this.position.z, this.position.y + Math.max(this.settings.stepHeight, SINK_REACH));
        if (top <= this.position.y + 1e-4) return;
        this.position.y = top;
        if (this.mode === 'air' && this.verticalVelocity <= 0) {
            // (Falling into it: a landing on it.)
            this.landingSpeed = -this.verticalVelocity;
            this.landings++;
            this.verticalVelocity = 0;
            this.mode = 'ground';
            this.consumeJump();
        }
    }

    private support(colliders: readonly Collider[], maxTop: number): number {
        let top = this.surfaces?.ground(this.position.x, this.position.z, maxTop) ?? -Infinity;
        this.supportCollider = undefined;
        for (const box of colliders) {
            if (box.max.y <= maxTop && box.max.y > top && this.distanceTo(box).distance < this.settings.bodyRadius * 0.7) {
                top = box.max.y;
                this.supportCollider = box;
            }
        }
        return top;
    }

    private resolveHorizontal(colliders: readonly Collider[], stepAllowance: number): void {
        const radius = this.settings.bodyRadius;
        for (let pass = 0; pass < 3; pass++) {
            let moved = false;
            for (const box of colliders) {
                if (box.max.y <= this.position.y + stepAllowance || box.min.y >= this.position.y + this.height) continue;
                const { distance, dx, dz } = this.distanceTo(box);
                if (distance >= radius) continue;
                if (distance > 1e-6) {
                    this.position.x += dx / distance * (radius - distance);
                    this.position.z += dz / distance * (radius - distance);
                } else {
                    // Center is inside the footprint: leave through the nearest side.
                    const exits = [
                        { x: box.min.x - radius - this.position.x, z: 0 }, { x: box.max.x + radius - this.position.x, z: 0 },
                        { x: 0, z: box.min.z - radius - this.position.z }, { x: 0, z: box.max.z + radius - this.position.z },
                    ].sort((a, b) => Math.abs(a.x + a.z) - Math.abs(b.x + b.z));
                    this.position.x += exits[0].x;
                    this.position.z += exits[0].z;
                }
                moved = true;
            }
            if (!moved) break;
        }
    }

    private blocked(min: THREE.Vector3, max: THREE.Vector3, colliders: readonly Collider[], ignore?: Collider): boolean {
        return colliders.some((box) => box !== ignore
            && box.max.x > min.x && box.min.x < max.x && box.max.y > min.y && box.min.y < max.y && box.max.z > min.z && box.min.z < max.z);
    }

    private tryGrab(colliders: readonly Collider[]): void {
        let best: Ledge | undefined;
        let bestDistance = Infinity;
        for (const box of colliders) {
            if (box.ledge === false) continue;
            const reach = box.max.y - this.position.y;
            if (reach < this.hangOffset - 0.7 || reach > this.hangOffset + 0.25) continue;
            const { distance, dx, dz } = this.distanceTo(box);
            if (distance === 0 || distance > this.settings.bodyRadius + 0.25 || distance >= bestDistance) continue;
            const normal = Math.abs(dx) >= Math.abs(dz) ? new THREE.Vector3(Math.sign(dx), 0, 0) : new THREE.Vector3(0, 0, Math.sign(dz));
            if (this.direction.dot(normal) > -0.3) continue;
            if (Math.sin(this.heading) * normal.x + Math.cos(this.heading) * normal.z > -0.4) continue;
            const alongX = normal.z !== 0;
            const from = (alongX ? box.min.x : box.min.z) + EDGE_MARGIN;
            const to = (alongX ? box.max.x : box.max.z) - EDGE_MARGIN;
            if (to <= from) continue;
            const coordinate = THREE.MathUtils.clamp(alongX ? this.position.x : this.position.z, from, to);
            const point = new THREE.Vector3(
                alongX ? coordinate : normal.x > 0 ? box.max.x : box.min.x,
                box.max.y,
                alongX ? (normal.z > 0 ? box.max.z : box.min.z) : coordinate,
            );
            const tangent = new THREE.Vector3(-normal.z, 0, normal.x);
            // A lip needs open space above it for the fingers; covered tops are not ledges.
            const a = point.clone().addScaledVector(tangent, -0.2);
            const b = point.clone().addScaledVector(tangent, 0.2).addScaledVector(normal, -0.3);
            const lipMin = a.clone().min(b).setY(box.max.y + 0.02);
            const lipMax = a.clone().max(b).setY(box.max.y + 0.5);
            if (this.blocked(lipMin, lipMax, colliders, box)) continue;
            best = { collider: box, point, normal, tangent, from, to };
            bestDistance = distance;
        }
        if (!best) return;
        this.mode = 'hang';
        this.grabs++;
        this.ledge = best;
        this.verticalVelocity = 0;
        this.hangTime = 0;
        this.heading = Math.atan2(-best.normal.x, -best.normal.z);
        this.placeOnLedge(best);
        this.updateClimbClearance(colliders);
    }

    private placeOnLedge(ledge: Ledge): void {
        this.position.copy(ledge.point).addScaledVector(ledge.normal, this.hangDistance);
        this.position.y = ledge.point.y - this.hangOffset;
    }

    private stepHang(delta: number, intent: number, colliders: readonly Collider[]): void {
        const ledge = this.ledge;
        if (!ledge || !colliders.includes(ledge.collider)) {
            this.drop();
            return;
        }
        this.hangTime += delta;
        this.movement = 0;
        const along = intent * this.direction.dot(ledge.tangent);
        this.climbSpeed = 0;
        if (Math.abs(along) > 0.2) {
            const axis = ledge.normal.z !== 0 ? 'x' : 'z';
            const before = ledge.point[axis];
            ledge.point[axis] = THREE.MathUtils.clamp(
                before + along * ledge.tangent[axis] * this.settings.shimmySpeed * delta, ledge.from, ledge.to,
            );
            this.climbSpeed = (ledge.point[axis] - before) * ledge.tangent[axis] / delta;
        }
        // A pushed crate carries its ledge; follow its top.
        ledge.point.y = ledge.collider.max.y;
        this.placeOnLedge(ledge);
        this.updateClimbClearance(colliders);
        // Letting go is an explicit action (drop), so pulling away never drops by accident.
    }

    private stepLadder(delta: number, input: Readonly<THREE.Vector2>, colliders: readonly Collider[]): void {
        const ladder = this.ladder;
        if (!ladder) {
            this.mode = 'air';
            return;
        }
        this.movement = 0;
        // Stick up / W climbs regardless of camera.
        const climb = Math.abs(input.y) > 0.15 ? THREE.MathUtils.clamp(-input.y, -1, 1) : 0;
        const before = this.position.y;
        const top = ladder.top - this.hangOffset;
        this.position.y = Math.min(top, this.position.y + climb * this.settings.ladderSpeed * delta);
        this.climbSpeed = (this.position.y - before) / delta;
        if (this.position.y <= ladder.base.y && climb < 0) {
            this.position.y = ladder.base.y;
            this.mode = 'ground';
            this.ladder = undefined;
            this.climbSpeed = 0;
            return;
        }
        this.position.y = Math.max(ladder.base.y, this.position.y);
        if (this.position.y >= top - 0.001 && climb > 0.3) {
            const tangent = new THREE.Vector3(-ladder.normal.z, 0, ladder.normal.x);
            const axis = ladder.normal.z !== 0 ? 'x' : 'z';
            this.ledge = {
                collider: ladder.collider, point: ladder.base.clone().setY(ladder.top), normal: ladder.normal.clone(), tangent,
                from: ladder.base[axis], to: ladder.base[axis],
            };
            this.updateClimbClearance(colliders);
            if (this.climbClear) {
                this.ladder = undefined;
                this.climbSpeed = 0;
                this.climb();
            } else this.ledge = undefined;
        }
    }

    private updateClimbClearance(colliders: readonly Collider[]): void {
        const ledge = this.ledge;
        if (!ledge) return;
        const stand = ledge.point.clone().addScaledVector(ledge.normal, -(this.settings.bodyRadius + 0.15));
        const radius = this.settings.bodyRadius * 0.9;
        this.climbClear = !this.blocked(
            new THREE.Vector3(stand.x - radius, ledge.point.y + 0.02, stand.z - radius),
            new THREE.Vector3(stand.x + radius, ledge.point.y + this.height, stand.z + radius), colliders, ledge.collider,
        );
    }

    private climb(): void {
        const ledge = this.ledge;
        if (!ledge || !this.climbClear) return;
        this.mode = 'climb';
        this.climbProgress = 0;
        this.climbFrom.copy(this.position);
        this.climbTo.copy(ledge.point).addScaledVector(ledge.normal, -(this.settings.bodyRadius + 0.15));
    }

    private stepClimb(delta: number): void {
        this.climbProgress = Math.min(1, this.climbProgress + delta / this.settings.climbDuration);
        const p = this.climbProgress;
        // Pull up beside the wall first, then roll the hips over the edge.
        const top = this.climbTo.y + 0.06;
        this.position.y = p < 0.6
            ? THREE.MathUtils.lerp(this.climbFrom.y, top, THREE.MathUtils.smoothstep(p, 0, 0.6))
            : THREE.MathUtils.lerp(top, this.climbTo.y, (p - 0.6) / 0.4);
        const over = THREE.MathUtils.smoothstep(p, 0.45, 1);
        this.position.x = THREE.MathUtils.lerp(this.climbFrom.x, this.climbTo.x, over);
        this.position.z = THREE.MathUtils.lerp(this.climbFrom.z, this.climbTo.z, over);
        this.verticalVelocity = p < 0.55 ? 3 : 0;
        this.movement = 0;
        if (p < 1) return;
        this.position.copy(this.climbTo);
        this.mode = 'ground';
        this.ledge = undefined;
        this.verticalVelocity = 0;
    }
}
