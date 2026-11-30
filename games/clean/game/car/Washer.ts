// Washer.ts
//
// The power washer: a yellow wand held low at the foot of the view (as if in the player's hands), a long jet of water from
// its nozzle up to where the finger is on the car (a cone widening as it goes, a bright core, drops streaming along it),
// and the spray that splashes off it (little drops flung out along the paint's facing, falling). It eases after the finger
// as the sponge does (the car's faces don't jerk it about).

import * as THREE from 'three';

/**
 * Where the wand's held (on screen: -1 to 1 across, up; how far in front of the camera, its size), the jet's width at the
 * car (it starts a third of that), the stream along it (most drops, a second's worth, how fast they cross, their size, how
 * far they spread), the spray (most drops, how long one lasts (s), its size, how many a second, how hard they're flung),
 * how quickly it follows the finger.
 */
export const WASHER = {
    screenX: 0.22, screenY: -0.82, hold: 1.3, wand: 0.9, jet: 0.035,
    streamMost: 90, streamPerSecond: 70, streamSpeed: 2.4, streamSize: 0.014, streamSpread: 0.05,
    most: 120, life: 0.45, size: 0.028, perSecond: 110, fling: 1.8, follow: 24,
};

interface Bead {
    t: number;
    x: number;
    y: number;
}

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
    private readonly core: THREE.Mesh;
    private readonly spray: THREE.InstancedMesh;
    /** The drops streaming along the jet. */
    private readonly stream: THREE.InstancedMesh;
    private readonly beads: Bead[] = [];
    private beadsOwed = 0;
    private camera: THREE.Camera | null = null;
    private readonly from = new THREE.Vector3();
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
        this.wand.scale.setScalar(WASHER.wand);
        // (A cone a unit long along y, narrow at its base (the nozzle), stretched from the nozzle to the car; a brighter
        // core inside it.)
        const jet = new THREE.CylinderGeometry(1, 0.3, 1, 12, 1, true);
        jet.translate(0, 0.5, 0);
        this.jet = new THREE.Mesh(jet, new THREE.MeshBasicMaterial({ color: look.jet, transparent: true, opacity: 0.45, depthWrite: false }));
        this.core = new THREE.Mesh(jet.clone(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
        this.stream = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: look.drop, transparent: true, opacity: 0.9 }), WASHER.streamMost);
        this.stream.frustumCulled = false;
        this.stream.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.stream.count = 0;
        this.group.add(this.wand, this.jet, this.core, this.stream);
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
        (this.stream.material as THREE.MeshBasicMaterial).color.set(color);
    }

    /** The spray, for the scene to hold (world space). */
    public get sprayMesh(): THREE.InstancedMesh {
        return this.spray;
    }

    /** Spraying the car at `point` (world), its face looking along `normal`, seen by `camera` (the wand held low in its view). */
    public aim(point: THREE.Vector3, normal: THREE.Vector3, camera: THREE.Camera): void {
        this.aimAt.copy(point);
        this.aimNormal.copy(normal);
        this.camera = camera;
        this.eye.copy(camera.position);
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
        this.jet.visible = this.core.visible = false;
    }

    public update(delta: number): void {
        this.time += delta;
        if (this.placed) {
            this.at.lerp(this.aimAt, 1 - Math.exp(-delta * WASHER.follow));
            // The wand: low in the view (as if held), in front of the camera (never past the spot), pointing at it.
            if (this.camera) {
                this.camera.updateMatrixWorld();
                const look = new THREE.Vector3(WASHER.screenX, WASHER.screenY, 0.5).unproject(this.camera).sub(this.eye).normalize();
                const hold = Math.min(WASHER.hold, this.eye.distanceTo(this.at) * 0.45);
                this.wand.position.copy(this.eye).addScaledVector(look, hold);
            }
            this.wand.lookAt(this.at);
            this.wand.updateMatrixWorld();
            const from = this.wand.localToWorld(this.tip.clone());
            this.from.copy(from);
            const along = this.at.clone().sub(from);
            const length = along.length();
            this.jet.visible = this.core.visible = this.on && length > 0.01;
            if (this.jet.visible) {
                const thick = WASHER.jet * (0.85 + Math.sin(this.time * 61) * 0.15);
                const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
                this.jet.position.copy(from);
                this.jet.quaternion.copy(turn);
                this.jet.scale.set(thick, length, thick);
                this.core.position.copy(from);
                this.core.quaternion.copy(turn);
                this.core.scale.set(thick * 0.4, length, thick * 0.4);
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
        this.updateStream(delta);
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

    /** Drops streaming along the jet, nozzle to car, spreading as they go. */
    private updateStream(delta: number): void {
        if (this.on && this.jet.visible) {
            this.beadsOwed += delta * WASHER.streamPerSecond;
            while (this.beadsOwed >= 1) {
                this.beadsOwed -= 1;
                if (this.beads.length >= WASHER.streamMost) this.beads.shift();
                this.beads.push({ t: Math.random() * 0.1, x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 });
            }
        }
        const along = this.at.clone().sub(this.from);
        const length = Math.max(0.01, along.length());
        along.divideScalar(length);
        const side = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 1, 0));
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        const up = new THREE.Vector3().crossVectors(side, along).normalize();
        const at = new THREE.Vector3();
        let count = 0;
        for (let i = this.beads.length - 1; i >= 0; i--) {
            const bead = this.beads[i];
            bead.t += (delta * WASHER.streamSpeed) / Math.max(0.6, length * 0.5);
            if (bead.t >= 1 || !this.on) {
                this.beads.splice(i, 1);
                continue;
            }
            const spread = WASHER.streamSpread * bead.t;
            at.copy(this.from).addScaledVector(along, length * bead.t).addScaledVector(side, bead.x * spread).addScaledVector(up, bead.y * spread);
            const size = WASHER.streamSize * (0.6 + bead.t * 0.9);
            this.matrix.makeScale(size, size, size).setPosition(at);
            this.stream.setMatrixAt(count++, this.matrix);
        }
        this.stream.count = count;
        this.stream.instanceMatrix.needsUpdate = true;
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
