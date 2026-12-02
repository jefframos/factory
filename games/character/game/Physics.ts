import * as THREE from 'three';

/** Axis-aligned solid. `ledge: false` prevents grabbing its top edges. */
export interface Collider {
    readonly min: THREE.Vector3;
    readonly max: THREE.Vector3;
    ledge?: boolean;
}

export interface BodyOptions {
    half: THREE.Vector3;
    mass: number;
    /** Solid bodies block and support the player, who pushes them instead of walking through. */
    solid?: boolean;
    restitution?: number;
    friction?: number;
}

export class Body implements Collider {
    public readonly position = new THREE.Vector3();
    public readonly velocity = new THREE.Vector3();
    public readonly half: THREE.Vector3;
    public readonly min = new THREE.Vector3();
    public readonly max = new THREE.Vector3();
    public readonly mass: number;
    public readonly solid: boolean;
    public readonly restitution: number;
    public readonly friction: number;
    public ledge = true;
    public held = false;
    public grounded = false;

    public constructor(options: BodyOptions) {
        this.half = options.half.clone();
        this.mass = options.mass;
        this.solid = options.solid ?? false;
        this.restitution = options.restitution ?? 0.2;
        this.friction = options.friction ?? 6;
    }

    public sync(): void {
        this.min.copy(this.position).sub(this.half);
        this.max.copy(this.position).add(this.half);
    }
}

export interface PlayerProxy {
    position: THREE.Vector3;
    velocity: THREE.Vector3;
    radius: number;
    height: number;
}

const GRAVITY = 20;
const BOUNDS = 24.5;

/** Minimal-translation vector to push `a` out of `b`, or undefined when they do not overlap. */
function separation(a: Collider, b: Collider): THREE.Vector3 | undefined {
    const x = Math.min(a.max.x - b.min.x, b.max.x - a.min.x);
    const y = Math.min(a.max.y - b.min.y, b.max.y - a.min.y);
    const z = Math.min(a.max.z - b.min.z, b.max.z - a.min.z);
    if (x <= 0 || y <= 0 || z <= 0) return undefined;
    const center = (box: Collider, axis: 'x' | 'y' | 'z') => (box.min[axis] + box.max[axis]) / 2;
    if (y <= x && y <= z) return new THREE.Vector3(0, center(a, 'y') >= center(b, 'y') ? y : -y, 0);
    if (x <= z) return new THREE.Vector3(center(a, 'x') >= center(b, 'x') ? x : -x, 0, 0);
    return new THREE.Vector3(0, 0, center(a, 'z') >= center(b, 'z') ? z : -z);
}

/** Lightweight box physics: gravity, static collision, simple stacking and player pushing. No rotation dynamics. */
export class PhysicsWorld {
    public readonly statics: Collider[] = [];
    public readonly bodies: Body[] = [];
    private readonly solids: Collider[] = [];

    public addStatic(min: THREE.Vector3, max: THREE.Vector3, ledge = true): Collider {
        const collider: Collider = { min: min.clone(), max: max.clone(), ledge };
        this.statics.push(collider);
        return collider;
    }

    public add(body: Body): Body {
        body.sync();
        this.bodies.push(body);
        return body;
    }

    /** Statics plus solid, free bodies; the returned array is reused between calls. */
    public colliders(): readonly Collider[] {
        this.solids.length = 0;
        this.solids.push(...this.statics);
        for (const body of this.bodies) if (body.solid && !body.held) this.solids.push(body);
        return this.solids;
    }

    public step(delta: number, player: PlayerProxy): void {
        for (const body of this.bodies) {
            if (body.held) continue;
            body.velocity.y -= GRAVITY * delta;
            body.position.addScaledVector(body.velocity, delta);
            body.grounded = false;
            body.sync();
            for (const solid of this.statics) this.resolveStatic(body, solid);
            if (body.min.y < 0) {
                body.position.y = body.half.y;
                this.land(body);
            }
            body.position.x = THREE.MathUtils.clamp(body.position.x, -BOUNDS + body.half.x, BOUNDS - body.half.x);
            body.position.z = THREE.MathUtils.clamp(body.position.z, -BOUNDS + body.half.z, BOUNDS - body.half.z);
            body.sync();
        }
        for (let i = 0; i < this.bodies.length; i++) {
            const a = this.bodies[i];
            if (a.held) continue;
            for (let j = i + 1; j < this.bodies.length; j++) {
                const b = this.bodies[j];
                if (b.held) continue;
                const push = separation(a, b);
                if (!push) continue;
                const total = 1 / a.mass + 1 / b.mass;
                a.position.addScaledVector(push, (1 / a.mass) / total);
                b.position.addScaledVector(push, -(1 / b.mass) / total);
                const axis = push.x ? 'x' : push.y ? 'y' : 'z';
                if (axis === 'y') {
                    const top = push.y > 0 ? a : b;
                    const bottom = top === a ? b : a;
                    top.velocity.y = Math.max(top.velocity.y, bottom.velocity.y);
                    top.grounded = true;
                    // Riders follow the body they rest on, so stacked crates slide together.
                    top.velocity.x = THREE.MathUtils.lerp(top.velocity.x, bottom.velocity.x, 0.2);
                    top.velocity.z = THREE.MathUtils.lerp(top.velocity.z, bottom.velocity.z, 0.2);
                } else {
                    const average = (a.velocity[axis] * a.mass + b.velocity[axis] * b.mass) / (a.mass + b.mass);
                    a.velocity[axis] = average;
                    b.velocity[axis] = average;
                }
                a.sync();
                b.sync();
            }
        }
        for (const body of this.bodies) {
            if (body.held) continue;
            this.pushByPlayer(body, player);
            if (body.grounded) {
                const damping = Math.exp(-body.friction * delta);
                body.velocity.x *= damping;
                body.velocity.z *= damping;
            }
            body.sync();
        }
    }

    private land(body: Body): void {
        body.velocity.y = body.velocity.y < -2 ? -body.velocity.y * body.restitution : Math.max(0, body.velocity.y);
        body.grounded = true;
    }

    private resolveStatic(body: Body, solid: Collider): void {
        const push = separation(body, solid);
        if (!push) return;
        body.position.add(push);
        if (push.y > 0) this.land(body);
        else if (push.y < 0) body.velocity.y = Math.min(0, body.velocity.y);
        else if (push.x) body.velocity.x *= -body.restitution;
        else body.velocity.z *= -body.restitution;
        body.sync();
    }

    private pushByPlayer(body: Body, player: PlayerProxy): void {
        if (body.max.y <= player.position.y + 0.05 || body.min.y >= player.position.y + player.height) return;
        const closestX = THREE.MathUtils.clamp(player.position.x, body.min.x, body.max.x);
        const closestZ = THREE.MathUtils.clamp(player.position.z, body.min.z, body.max.z);
        let dx = closestX - player.position.x;
        let dz = closestZ - player.position.z;
        const distance = Math.hypot(dx, dz);
        const reach = player.radius + (body.solid ? 0.04 : 0);
        if (distance >= reach) return;
        if (distance < 1e-5) {
            dx = body.position.x - player.position.x;
            dz = body.position.z - player.position.z;
        }
        const length = Math.hypot(dx, dz) || 1;
        const nx = dx / length;
        const nz = dz / length;
        const into = player.velocity.x * nx + player.velocity.z * nz;
        if (body.solid) {
            // Heavy crates only slide while the player keeps walking into them.
            if (into > 0.2) {
                const speed = Math.min(into, 3.5) * Math.min(1, 6 / body.mass);
                body.velocity.x = nx * speed;
                body.velocity.z = nz * speed;
            }
            return;
        }
        body.position.x += nx * (reach - distance);
        body.position.z += nz * (reach - distance);
        const kick = Math.max(0.6, into) * Math.min(1.2, 2 / body.mass);
        body.velocity.x += nx * kick * 0.25;
        body.velocity.z += nz * kick * 0.25;
    }
}
