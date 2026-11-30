// Sponge.ts
//
// A pad rubbed on the car (the sponge: a soft yellow block with a green scrubbing side; the glass cloth: a thin blue one;
// the wax: a round white applicator), on the car where the finger is, its rubbing side to the paint, wobbling as it's
// rubbed; and what it leaves (foam, a glint), little bubbles that swell and go.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Its size (world units), how far off the paint it sits, how much it wobbles; how quickly it follows the finger and turns
 * to the paint (higher: snappier; lower: smoother over the car's facets).
 */
export const SPONGE = { pad: 0.05, off: 0.1, wobble: 0.35, follow: 22, turn: 9 };
/** Each pad's look: its size (world units, at a reach of 0.38), its colours, how much it leaves (times FOAM.perUnit) and in what colour. */
export interface PadLook {
    width: number;
    depth: number;
    thick: number;
    body: number;
    face: number;
    foam: number;
    bubble: number;
    /** Sparkles (white stars that twinkle and go) instead of foam bubbles. */
    sparkle?: boolean;
}
export const PADS = {
    sponge: { width: 0.5, depth: 0.34, thick: 0.18, body: 0xffd23c, face: 0x3fb04a, foam: 1, bubble: 0xffffff },
    cloth: { width: 0.52, depth: 0.42, thick: 0.05, body: 0x3a8cff, face: 0x2a6ee0, foam: 0.5, bubble: 0xffffff, sparkle: true },
    wax: { width: 0.4, depth: 0.4, thick: 0.12, body: 0xf6f2e6, face: 0xf2c94c, foam: 0.45, bubble: 0xffffff, sparkle: true },
} satisfies Record<string, PadLook>;
/** The foam: how many bubbles at most, how long one lasts (s), its size, and how many come for a unit scrubbed. */
export const FOAM = { most: 90, life: 0.9, size: 0.07, perUnit: 26 };

interface Bubble {
    age: number;
    at: THREE.Vector3;
    size: number;
    /** A sparkle's turn (radians) and when in its twinkle it starts. */
    spin: number;
    phase: number;
}

/** Sparkles: bigger than bubbles by this, twinkling this fast, turning this fast (radians a second). */
const SPARKLE = { size: 1.5, twinkle: 26, turn: 2.5 };

/** A flat four-pointed star a unit across (its face to +z), thin points: a sparkle. */
export function starGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const points = 8;
    for (let i = 0; i <= points; i++) {
        const a = (i / points) * Math.PI * 2 + Math.PI / 2;
        const r = i % 2 === 0 ? 1 : 0.22;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    return new THREE.ShapeGeometry(shape);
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
    private readonly face = new THREE.Quaternion();
    private readonly twist = new THREE.Quaternion();
    private readonly scale = new THREE.Vector3();
    private readonly forward = new THREE.Vector3(0, 0, 1);
    private wobble = 0;
    /** Where it's headed and how it's headed to lie (it eases there each frame), and whether it's on the car yet. */
    private readonly aimAt = new THREE.Vector3();
    private readonly aimTurn = new THREE.Quaternion();
    private placed = false;
    private foamOwed = 0;

    public constructor(private readonly look: PadLook = PADS.sponge) {
        const round = Math.min(0.06, look.thick * 0.45);
        const sponge = new THREE.Mesh(new RoundedBoxGeometry(look.width, look.thick, look.depth, 3, round), new THREE.MeshLambertMaterial({ color: look.body }));
        sponge.position.y = SPONGE.pad + look.thick / 2;
        const pad = new THREE.Mesh(new RoundedBoxGeometry(look.width * 0.98, SPONGE.pad * 2, look.depth * 0.98, 2, 0.03), new THREE.MeshLambertMaterial({ color: look.face }));
        pad.position.y = SPONGE.pad / 2;
        this.body.add(sponge, pad);
        this.group.add(this.body);
        this.group.visible = false;
        this.foam = look.sparkle
            ? new THREE.InstancedMesh(starGeometry(), new THREE.MeshBasicMaterial({ color: look.bubble, transparent: true, depthWrite: false, side: THREE.DoubleSide }), FOAM.most)
            : new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: look.bubble, emissive: 0x8fb8d0, emissiveIntensity: 0.25 }), FOAM.most);
        this.foam.renderOrder = look.sparkle ? 2 : 0;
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
        this.foamOwed += moved * FOAM.perUnit * this.look.foam;
        while (this.foamOwed >= 1) {
            this.foamOwed -= 1;
            const at = point.clone().addScaledVector(normal, this.look.sparkle ? 0.06 : 0.03);
            at.x += (Math.random() - 0.5) * this.look.width * 0.8;
            at.z += (Math.random() - 0.5) * this.look.depth * 0.8;
            at.y += (Math.random() - 0.5) * 0.08;
            if (this.bubbles.length >= FOAM.most) this.bubbles.shift();
            const size = FOAM.size * (0.6 + Math.random() * 0.9) * (this.look.sparkle ? SPARKLE.size : 1);
            this.bubbles.push({ age: 0, at, size, spin: Math.random() * Math.PI, phase: Math.random() * Math.PI * 2 });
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

    /** Eased to where it's put, and the foam swelling and going (sparkles: turned to `facing`, the camera's turn). */
    public update(delta: number, facing?: THREE.Quaternion): void {
        if (facing) this.face.copy(facing);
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
            if (this.look.sparkle) {
                // A star facing the camera, popping in, twinkling, turning, gone.
                const twinkle = 0.65 + 0.35 * Math.sin(bubble.age * SPARKLE.twinkle + bubble.phase);
                const size = bubble.size * Math.sin(Math.min(1, t * 3) * Math.PI * 0.5) * (1 - t) * twinkle;
                this.twist.setFromAxisAngle(this.forward, bubble.spin + bubble.age * SPARKLE.turn);
                this.matrix.compose(bubble.at, this.spin.copy(this.face).multiply(this.twist), this.scale.setScalar(Math.max(0.0001, size)));
                this.foam.setMatrixAt(count++, this.matrix);
                continue;
            }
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
