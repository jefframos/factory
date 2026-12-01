// SprayCan.ts
//
// The paint gun as a spray can: held a little off the car over where the finger is (as the sponge is, further out), its
// nozzle at the spot; while it sprays, a soft cone of mist in the paint's colour from the nozzle to the paint, and drops of
// it drifting down the cone, spreading. It eases after the finger (the car's faces don't jerk it about). Its body's the
// paint's colour too: what's in it is what goes on.

import * as THREE from 'three';

/**
 * How far off the paint it's held, a little higher than that; its size; the cone's width at the paint; the mist (most
 * drops, a second's worth, how fast they cross, their size); how quickly it follows the finger.
 */
export const SPRAY = { off: 0.55, lift: 0.12, size: 1, cone: 0.17, most: 120, perSecond: 90, speed: 3.2, drop: 0.016, follow: 18 };

interface Mote {
    t: number;
    x: number;
    y: number;
}

export class SprayCan {
    /** The can (and its cone), for the scene to hold (world space). */
    public readonly group = new THREE.Group();
    private readonly can = new THREE.Group();
    private readonly body: THREE.MeshLambertMaterial;
    private readonly cone: THREE.Mesh;
    private readonly mist: THREE.InstancedMesh;
    private readonly motes: Mote[] = [];
    private readonly matrix = new THREE.Matrix4();
    private readonly aimAt = new THREE.Vector3();
    private readonly aimNormal = new THREE.Vector3(0, 1, 0);
    private readonly at = new THREE.Vector3();
    private readonly normal = new THREE.Vector3(0, 1, 0);
    /** The nozzle, in the can's own space (its front, +z). */
    private readonly nozzle = new THREE.Vector3(0, 0, 0.19);
    private on = false;
    private placed = false;
    private owed = 0;

    public constructor() {
        this.body = new THREE.MeshLambertMaterial({ color: 0xd8242a });
        const metal = new THREE.MeshLambertMaterial({ color: 0xd9dee6 });
        // The can lies along z (its nozzle forward), its body the paint's colour, a metal shoulder and cap, a white label.
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.26, 18), this.body);
        body.rotation.x = Math.PI / 2;
        const label = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.09, 18, 1, true), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }));
        label.rotation.x = Math.PI / 2;
        label.position.z = -0.03;
        const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.05, 18), metal);
        shoulder.rotation.x = Math.PI / 2;
        shoulder.position.z = 0.155;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.035, 12), metal);
        cap.rotation.x = Math.PI / 2;
        cap.position.z = 0.19;
        this.can.add(body, label, shoulder, cap);
        this.can.scale.setScalar(SPRAY.size);
        // The cone: a unit long along y from its tip (the nozzle), a unit wide at its far end (stretched to the paint).
        const cone = new THREE.ConeGeometry(1, 1, 20, 1, true);
        cone.rotateX(Math.PI);
        cone.translate(0, 0.5, 0);
        this.cone = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xd8242a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
        this.mist = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xd8242a, transparent: true, opacity: 0.75, depthWrite: false }), SPRAY.most);
        this.mist.frustumCulled = false;
        this.mist.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mist.count = 0;
        this.group.add(this.can, this.cone, this.mist);
        this.group.visible = false;
    }

    /** How wide its spray is at the paint (its cone; the brush's). */
    public setWidth(width: number): void {
        this.width = width;
    }
    private width: number = SPRAY.cone;

    /** Its paint's colour: the can, the cone, the mist. */
    public setColor(color: number): void {
        this.body.color.set(color);
        (this.cone.material as THREE.MeshBasicMaterial).color.set(color);
        (this.mist.material as THREE.MeshBasicMaterial).color.set(color);
    }

    /** No mesh of its own outside the group (the scene adds this too: nothing to add). */
    public get sprayMesh(): THREE.Object3D {
        return new THREE.Object3D();
    }

    /** Spraying the car at `point` (world), its face looking along `normal`. (`_camera`: as the washer's, unused.) */
    public aim(point: THREE.Vector3, normal: THREE.Vector3, _camera?: THREE.Camera): void {
        this.aimAt.copy(point);
        this.aimNormal.copy(normal);
        this.on = true;
        this.group.visible = true;
        if (!this.placed) {
            this.placed = true;
            this.at.copy(point);
            this.normal.copy(normal);
        }
    }

    /** Let go: put away. */
    public stop(): void {
        this.on = false;
        this.placed = false;
        this.group.visible = false;
        this.motes.length = 0;
    }

    /** Held, off the car: no spray. */
    public idle(): void {
        this.on = false;
    }

    public update(delta: number): void {
        if (!this.placed) return;
        const ease = 1 - Math.exp(-delta * SPRAY.follow);
        this.at.lerp(this.aimAt, ease);
        this.normal.lerp(this.aimNormal, ease).normalize();
        // The can: off the paint along its facing, a little up, pointing at the spot.
        this.can.position.copy(this.at).addScaledVector(this.normal, SPRAY.off);
        this.can.position.y += SPRAY.lift;
        this.can.lookAt(this.at);
        this.can.updateMatrixWorld();
        const from = this.can.localToWorld(this.nozzle.clone());
        const along = this.at.clone().sub(from);
        const length = Math.max(0.01, along.length());
        along.divideScalar(length);
        // The cone, nozzle to paint.
        this.cone.visible = this.on;
        if (this.on) {
            this.cone.position.copy(from);
            this.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
            this.cone.scale.set(this.width, length, this.width);
        }
        // The mist: drops down the cone, spreading as they go.
        if (this.on) {
            this.owed += delta * SPRAY.perSecond;
            while (this.owed >= 1) {
                this.owed -= 1;
                if (this.motes.length >= SPRAY.most) this.motes.shift();
                const angle = Math.random() * Math.PI * 2;
                const r = Math.sqrt(Math.random());
                this.motes.push({ t: 0, x: Math.cos(angle) * r, y: Math.sin(angle) * r });
            }
        }
        const side = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 1, 0));
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        const up = new THREE.Vector3().crossVectors(side, along).normalize();
        const p = new THREE.Vector3();
        let count = 0;
        for (let i = this.motes.length - 1; i >= 0; i--) {
            const mote = this.motes[i];
            mote.t += (delta * SPRAY.speed) / Math.max(0.3, length);
            if (mote.t >= 1) {
                this.motes.splice(i, 1);
                continue;
            }
            const spread = this.width * mote.t;
            p.copy(from).addScaledVector(along, length * mote.t).addScaledVector(side, mote.x * spread).addScaledVector(up, mote.y * spread);
            const size = SPRAY.drop * (0.5 + mote.t);
            this.matrix.makeScale(size, size, size).setPosition(p);
            this.mist.setMatrixAt(count++, this.matrix);
        }
        this.mist.count = count;
        this.mist.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
        });
    }
}
