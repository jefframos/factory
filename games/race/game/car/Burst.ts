// Burst.ts
//
// A burst of sparkles over a part of the car when it's done: white and gold stars all over it that pop, twinkle, drift
// up a little and go. One instanced mesh for them all.

import * as THREE from 'three';
import { starGeometry } from './Sponge';

/** Most at once, how long one lasts (s), its size, how fast it drifts up, how fast it twinkles and turns. */
export const BURST = { most: 160, life: 1.1, size: 0.12, rise: 0.35, twinkle: 22, turn: 2 };

interface Star {
    age: number;
    delay: number;
    at: THREE.Vector3;
    size: number;
    spin: number;
    phase: number;
}

export class Burst {
    public readonly mesh: THREE.InstancedMesh;
    private readonly stars: Star[] = [];
    private readonly matrix = new THREE.Matrix4();
    private readonly turn = new THREE.Quaternion();
    private readonly twist = new THREE.Quaternion();
    private readonly scale = new THREE.Vector3();
    private readonly forward = new THREE.Vector3(0, 0, 1);
    private readonly gold = new THREE.Color(0xfff0a0);
    private readonly white = new THREE.Color(0xffffff);

    public constructor() {
        this.mesh = new THREE.InstancedMesh(starGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), BURST.most);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for (let i = 0; i < BURST.most; i++) this.mesh.setColorAt(i, i % 3 === 0 ? this.gold : this.white);
        this.mesh.count = 0;
    }

    /** Sparkles at these points (world), a little after each other. */
    public at(points: THREE.Vector3[]): void {
        points.forEach((point, i) => {
            if (this.stars.length >= BURST.most) this.stars.shift();
            this.stars.push({ age: 0, delay: (i / Math.max(1, points.length)) * 0.35, at: point.clone(), size: BURST.size * (0.5 + Math.random()), spin: Math.random() * Math.PI, phase: Math.random() * Math.PI * 2 });
        });
    }

    /** `facing`: the camera's turn (each star faces it). */
    public update(delta: number, facing: THREE.Quaternion): void {
        let count = 0;
        for (let i = this.stars.length - 1; i >= 0; i--) {
            const star = this.stars[i];
            if (star.delay > 0) {
                star.delay -= delta;
                continue;
            }
            star.age += delta;
            if (star.age >= BURST.life) {
                this.stars.splice(i, 1);
                continue;
            }
            star.at.y += BURST.rise * delta;
            const t = star.age / BURST.life;
            const twinkle = 0.65 + 0.35 * Math.sin(star.age * BURST.twinkle + star.phase);
            const size = star.size * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * (1 - t) * twinkle;
            this.twist.setFromAxisAngle(this.forward, star.spin + star.age * BURST.turn);
            this.matrix.compose(star.at, this.turn.copy(facing).multiply(this.twist), this.scale.setScalar(Math.max(0.0001, size)));
            this.mesh.setMatrixAt(count++, this.matrix);
        }
        this.mesh.count = count;
        this.mesh.visible = count > 0;
        this.mesh.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as THREE.Material).dispose();
    }
}
