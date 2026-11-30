// Washer.ts
//
// The power washer: a yellow wand held between the camera and the car, a jet of water from its nozzle to where the finger
// is on the car, and the spray that splashes off it (little drops flung out along the paint's facing, falling). It eases
// after the finger as the sponge does (the car's faces don't jerk it about).

import * as THREE from 'three';

/**
 * How far off the car the wand is (towards the camera) and how far below, the jet's thickness, the spray (most drops, how
 * long one lasts (s), its size, how many a second, how hard they're flung), how quickly it follows the finger.
 */
export const WASHER = { away: 0.95, below: 0.3, jet: 0.02, most: 120, life: 0.45, size: 0.028, perSecond: 110, fling: 1.8, follow: 24 };

interface Drop {
    age: number;
    at: THREE.Vector3;
    velocity: THREE.Vector3;
}

export class Washer {
    /** The wand (and the jet), for the scene to hold (world space). */
    public readonly group = new THREE.Group();
    private readonly wand = new THREE.Group();
    private readonly jet: THREE.Mesh;
    private readonly spray: THREE.InstancedMesh;
    private readonly drops: Drop[] = [];
    private readonly matrix = new THREE.Matrix4();
    private readonly aimAt = new THREE.Vector3();
    private readonly aimNormal = new THREE.Vector3(0, 1, 0);
    private readonly at = new THREE.Vector3();
    private readonly eye = new THREE.Vector3();
    private readonly tip = new THREE.Vector3(0, 0.02, 0.62);
    private on = false;
    private placed = false;
    private owed = 0;
    private time = 0;

    /** `look`: its body's colour, its jet's and its drops' (the paint gun: grey, in the paint's colour). */
    public constructor(look = { body: 0xffc21f, jet: 0xd9f1ff, drop: 0xe6f6ff }) {
        const yellow = new THREE.MeshLambertMaterial({ color: look.body });
        const grey = new THREE.MeshLambertMaterial({ color: 0x4b5563 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.32), yellow);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.09), grey);
        grip.position.set(0, -0.15, -0.08);
        grip.rotation.x = -0.35;
        const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 10), grey);
        lance.rotation.x = Math.PI / 2;
        lance.position.set(0, 0.02, 0.38);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.07, 10), yellow);
        nozzle.rotation.x = Math.PI / 2;
        nozzle.position.set(0, 0.02, 0.6);
        this.wand.add(body, grip, lance, nozzle);
        // (A cylinder a unit long along y, from its base: stretched from the nozzle to the car.)
        const jet = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
        jet.translate(0, 0.5, 0);
        this.jet = new THREE.Mesh(jet, new THREE.MeshBasicMaterial({ color: look.jet, transparent: true, opacity: 0.7, depthWrite: false }));
        this.group.add(this.wand, this.jet);
        this.group.visible = false;
        this.spray = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: look.drop, transparent: true, opacity: 0.85 }), WASHER.most);
        this.spray.frustumCulled = false;
        this.spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.spray.count = 0;
    }

    /** Its jet and drops this colour (the paint gun's paint). */
    public setColor(color: number): void {
        (this.jet.material as THREE.MeshBasicMaterial).color.set(color);
        (this.spray.material as THREE.MeshBasicMaterial).color.set(color);
    }

    /** The spray, for the scene to hold (world space). */
    public get sprayMesh(): THREE.InstancedMesh {
        return this.spray;
    }

    /** Spraying the car at `point` (world), its face looking along `normal`, seen from `eye` (the camera). */
    public aim(point: THREE.Vector3, normal: THREE.Vector3, eye: THREE.Vector3): void {
        this.aimAt.copy(point);
        this.aimNormal.copy(normal);
        this.eye.copy(eye);
        this.on = true;
        this.group.visible = true;
        if (!this.placed) {
            this.placed = true;
            this.at.copy(point);
        }
    }

    /** The trigger let go (the wand stays up while the finger's down, off the car). */
    public stop(): void {
        this.on = false;
        this.placed = false;
        this.group.visible = false;
    }

    /** Off the car but held: no jet. */
    public idle(): void {
        this.on = false;
        this.jet.visible = false;
    }

    public update(delta: number): void {
        this.time += delta;
        if (this.placed) {
            this.at.lerp(this.aimAt, 1 - Math.exp(-delta * WASHER.follow));
            // The wand: towards the camera from the spot, a little below, pointing at it.
            const toEye = this.eye.clone().sub(this.at).normalize();
            this.wand.position.copy(this.at).addScaledVector(toEye, WASHER.away);
            this.wand.position.y -= WASHER.below;
            this.wand.lookAt(this.at);
            this.wand.updateMatrixWorld();
            const from = this.wand.localToWorld(this.tip.clone());
            const along = this.at.clone().sub(from);
            const length = along.length();
            this.jet.visible = this.on && length > 0.01;
            if (this.jet.visible) {
                const thick = WASHER.jet * (0.85 + Math.sin(this.time * 61) * 0.15);
                this.jet.position.copy(from);
                this.jet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
                this.jet.scale.set(thick, length, thick);
            }
        }
        // Spray off the paint.
        if (this.on) {
            this.owed += delta * WASHER.perSecond;
            while (this.owed >= 1) {
                this.owed -= 1;
                const out = this.aimNormal.clone().multiplyScalar(0.6 + Math.random() * 0.8);
                out.add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(1.4));
                if (this.drops.length >= WASHER.most) this.drops.shift();
                this.drops.push({ age: 0, at: this.at.clone().addScaledVector(this.aimNormal, 0.03), velocity: out.multiplyScalar(WASHER.fling) });
            }
        }
        let count = 0;
        for (let i = this.drops.length - 1; i >= 0; i--) {
            const drop = this.drops[i];
            drop.age += delta;
            if (drop.age >= WASHER.life) {
                this.drops.splice(i, 1);
                continue;
            }
            drop.velocity.y -= 7 * delta;
            drop.at.addScaledVector(drop.velocity, delta);
            const size = WASHER.size * (1 - drop.age / WASHER.life);
            this.matrix.makeScale(size, size, size).setPosition(drop.at);
            this.spray.setMatrixAt(count++, this.matrix);
        }
        this.spray.count = count;
        this.spray.visible = count > 0;
        this.spray.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
        });
        this.spray.geometry.dispose();
        (this.spray.material as THREE.Material).dispose();
    }
}
