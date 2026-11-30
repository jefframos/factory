// Sponge.ts
//
// The sponge: a soft yellow block with a green scrubbing side, on the car where the finger is, its scrubbing side to the
// paint, wobbling as it's rubbed; and the foam it leaves, little white bubbles that swell and go.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Its size (world units), how far off the paint it sits, how much it wobbles; how quickly it follows the finger and turns
 * to the paint (higher: snappier; lower: smoother over the car's facets).
 */
export const SPONGE = { width: 0.5, depth: 0.34, thick: 0.18, pad: 0.05, off: 0.1, wobble: 0.35, follow: 22, turn: 9 };
/** The foam: how many bubbles at most, how long one lasts (s), its size, and how many come for a unit scrubbed. */
export const FOAM = { most: 90, life: 0.9, size: 0.07, perUnit: 26 };

interface Bubble {
    age: number;
    at: THREE.Vector3;
    size: number;
}

export class Sponge {
    public readonly group = new THREE.Group();
    private readonly body = new THREE.Group();
    private readonly foam: THREE.InstancedMesh;
    private readonly bubbles: Bubble[] = [];
    private readonly matrix = new THREE.Matrix4();
    private readonly up = new THREE.Vector3(0, 1, 0);
    private readonly turn = new THREE.Quaternion();
    private readonly spin = new THREE.Quaternion();
    private wobble = 0;
    /** Where it's headed and how it's headed to lie (it eases there each frame), and whether it's on the car yet. */
    private readonly aimAt = new THREE.Vector3();
    private readonly aimTurn = new THREE.Quaternion();
    private placed = false;
    private foamOwed = 0;

    public constructor() {
        const sponge = new THREE.Mesh(new RoundedBoxGeometry(SPONGE.width, SPONGE.thick, SPONGE.depth, 3, 0.06), new THREE.MeshLambertMaterial({ color: 0xffd23c }));
        sponge.position.y = SPONGE.pad + SPONGE.thick / 2;
        const pad = new THREE.Mesh(new RoundedBoxGeometry(SPONGE.width * 0.98, SPONGE.pad * 2, SPONGE.depth * 0.98, 2, 0.03), new THREE.MeshLambertMaterial({ color: 0x3fb04a }));
        pad.position.y = SPONGE.pad / 2;
        this.body.add(sponge, pad);
        this.group.add(this.body);
        this.group.visible = false;
        this.foam = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8fb8d0, emissiveIntensity: 0.25 }), FOAM.most);
        this.foam.frustumCulled = false;
        this.foam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.foam.count = 0;
    }

    /** The foam, for the scene to hold (in world space). */
    public get foamMesh(): THREE.InstancedMesh {
        return this.foam;
    }

    /** On the paint at `point` (world), its pad to it (`normal`, world); `moved`: how far it was rubbed since the last. */
    public place(point: THREE.Vector3, normal: THREE.Vector3, moved: number): void {
        this.group.visible = true;
        this.wobble += moved * 9;
        this.turn.setFromUnitVectors(this.up, normal);
        this.spin.setFromAxisAngle(this.up, Math.sin(this.wobble) * SPONGE.wobble);
        this.aimTurn.copy(this.turn).multiply(this.spin);
        this.aimAt.copy(point).addScaledVector(normal, SPONGE.off - SPONGE.pad);
        // (Just put on the car: straight there.)
        if (!this.placed) {
            this.placed = true;
            this.group.quaternion.copy(this.aimTurn);
            this.group.position.copy(this.aimAt);
        }
        // Squashed a little as it's pushed along.
        const squash = Math.min(0.25, moved * 3);
        this.body.scale.set(1 + squash * 0.4, 1 - squash, 1 + squash * 0.4);
        // Foam where it's been.
        this.foamOwed += moved * FOAM.perUnit;
        while (this.foamOwed >= 1) {
            this.foamOwed -= 1;
            const at = point.clone().addScaledVector(normal, 0.03);
            at.x += (Math.random() - 0.5) * SPONGE.width * 0.8;
            at.z += (Math.random() - 0.5) * SPONGE.depth * 0.8;
            at.y += (Math.random() - 0.5) * 0.08;
            if (this.bubbles.length >= FOAM.most) this.bubbles.shift();
            this.bubbles.push({ age: 0, at, size: FOAM.size * (0.6 + Math.random() * 0.9) });
        }
    }

    /** As big as the sponge's reach (its radius, world units): the block its width across at 0.38. */
    public setReach(radius: number): void {
        this.group.scale.setScalar(radius / 0.38);
    }

    /** Off the car (no finger, or not on it). */
    public lift(): void {
        this.group.visible = false;
        this.placed = false;
        this.body.scale.set(1, 1, 1);
    }

    /** Eased to where it's put, and the foam swelling and going. */
    public update(delta: number): void {
        // Easing after the finger, and turning to the paint smoothly (the car's faces don't flip it about).
        if (this.placed) {
            this.group.position.lerp(this.aimAt, 1 - Math.exp(-delta * SPONGE.follow));
            this.group.quaternion.slerp(this.aimTurn, 1 - Math.exp(-delta * SPONGE.turn));
        }
        let count = 0;
        for (let i = this.bubbles.length - 1; i >= 0; i--) {
            const bubble = this.bubbles[i];
            bubble.age += delta;
            if (bubble.age >= FOAM.life) {
                this.bubbles.splice(i, 1);
                continue;
            }
            const t = bubble.age / FOAM.life;
            const size = bubble.size * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * (1 - t * t);
            this.matrix.makeScale(size, size, size).setPosition(bubble.at);
            this.foam.setMatrixAt(count++, this.matrix);
        }
        this.foam.count = count;
        this.foam.visible = count > 0;
        this.foam.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
        });
        this.foam.geometry.dispose();
        (this.foam.material as THREE.Material).dispose();
    }
}
