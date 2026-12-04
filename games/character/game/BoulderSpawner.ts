import * as THREE from 'three';
import { closestSegments } from './MeshCollision';

export interface BoulderSpawnerOptions {
    path: THREE.Curve<THREE.Vector3>;
    lanes: readonly number[];
    interval: number;
    radius: number;
    initialSpeed: number;
    maxSpeed: number;
    maxAlive: number;
}
interface Boulder {
    mesh: THREE.Mesh;
    previous: THREE.Vector3;
    distance: number;
    speed: number;
    lane: number;
}

/** Squared separation of two finite segments, used for swept boulder/capsule hits. */
export function segmentDistanceSquared(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): number {
    const [left, right] = closestSegments(a, b, c, d);
    return left.distanceToSquared(right);
}

export class BoulderSpawner {
    public readonly view = new THREE.Group();
    public readonly boulders: Boulder[] = [];
    private clock = 0;
    private sequence = 0;
    private readonly length: number;
    private readonly geometry = new THREE.IcosahedronGeometry(1, 1);
    private readonly material = new THREE.MeshStandardMaterial({ color: '#687483', roughness: 0.95, flatShading: true });

    public constructor(public readonly options: BoulderSpawnerOptions) {
        if (!options.lanes.length || options.lanes.some(lane => !Number.isFinite(lane))
            || ![options.interval, options.radius, options.initialSpeed, options.maxSpeed].every(value => Number.isFinite(value) && value > 0)
            || options.maxSpeed < options.initialSpeed || !Number.isSafeInteger(options.maxAlive) || options.maxAlive < 1) throw new Error('Invalid boulder spawner options');
        this.length = options.path.getLength();
        if (!Number.isFinite(this.length) || this.length <= 0) throw new Error('Boulder path must have positive length');
        this.view.name = 'BoulderSpawner';
    }
    public get nextSpawn(): number { return Math.max(0, this.options.interval - this.clock); }
    public step(delta: number, player?: { position: THREE.Vector3; height: number; radius: number; previous: THREE.Vector3 }): THREE.Vector3 | undefined {
        if (!Number.isFinite(delta) || delta <= 0 || delta > 0.1) throw new Error('Boulder simulation requires a positive fixed step at most 0.1 seconds');
        this.clock += delta;
        while (this.clock >= this.options.interval) {
            this.clock -= this.options.interval;
            if (this.boulders.length < this.options.maxAlive) this.spawn();
        }
        let impulse: THREE.Vector3 | undefined;
        for (let index = this.boulders.length - 1; index >= 0; index--) {
            const boulder = this.boulders[index];
            boulder.previous.copy(boulder.mesh.position);
            const tangent = this.options.path.getTangentAt(Math.min(1, boulder.distance / this.length));
            // Solid-sphere rolling acceleration: 5/7 of gravity along the slope.
            boulder.speed = THREE.MathUtils.clamp(boulder.speed - tangent.y * 20 * 5 / 7 * delta, this.options.initialSpeed, this.options.maxSpeed);
            const travel = boulder.speed * delta;
            boulder.distance += travel;
            if (boulder.distance > this.length) {
                boulder.mesh.removeFromParent();
                this.boulders.splice(index, 1);
                continue;
            }
            this.place(boulder);
            const axis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent).normalize();
            boulder.mesh.rotateOnWorldAxis(axis, travel / this.options.radius);
            if (player && !impulse) {
                const motion = player.position.clone().sub(player.previous);
                const start = boulder.previous.clone().add(motion);
                const bottom = player.position.clone().add(new THREE.Vector3(0, player.radius, 0));
                const top = player.position.clone().add(new THREE.Vector3(0, player.height - player.radius, 0));
                if (segmentDistanceSquared(start, boulder.mesh.position, bottom, top) < (this.options.radius + player.radius) ** 2) {
                    impulse = tangent.clone().multiplyScalar(Math.min(9, boulder.speed)).add(new THREE.Vector3(0, 4, 0));
                }
            }
        }
        return impulse;
    }
    private place(boulder: Boulder): void {
        const t = Math.min(1, boulder.distance / this.length);
        const tangent = this.options.path.getTangentAt(t);
        const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
        boulder.mesh.position.copy(this.options.path.getPointAt(t)).addScaledVector(side, boulder.lane);
        boulder.mesh.position.y += this.options.radius / Math.max(0.25, Math.sqrt(1 - tangent.y * tangent.y));
    }
    public spawn(): void {
        if (this.boulders.length >= this.options.maxAlive) return;
        const mesh = new THREE.Mesh(this.geometry, this.material);
        mesh.scale.setScalar(this.options.radius);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const boulder = { mesh, previous: new THREE.Vector3(), distance: 0, speed: this.options.initialSpeed,
            lane: this.options.lanes[this.sequence++ % this.options.lanes.length] };
        this.place(boulder);
        boulder.previous.copy(mesh.position);
        this.boulders.push(boulder);
        this.view.add(mesh);
    }
    public clear(): void {
        for (const boulder of this.boulders) boulder.mesh.removeFromParent();
        this.boulders.length = 0;
        this.clock = this.sequence = 0;
    }
    public dispose(): void { this.clear(); this.geometry.dispose(); this.material.dispose(); this.view.removeFromParent(); }
}
