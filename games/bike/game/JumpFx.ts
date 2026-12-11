// JumpFx.ts: a jump that reads as one. Off the ground: a white ring bursting out at the wheels (the camera left alone:
// a kick to it made the bike harder to follow). The double jump: a cyan ring where it is in the air, a higher whoosh, and the bike flips once round
// (its view only: the physics doesn't turn).

import * as THREE from 'three';
import { JUMP } from './BikeConfig';

interface Ring { mesh: THREE.Mesh; age: number }

export class JumpFx {
    private readonly rings: Ring[] = [];
    private readonly geometry = new THREE.RingGeometry(0.78, 1, 40);
    /** The flip's angle left to turn (radians; 0: none). */
    private flip = 0;

    public constructor(private readonly scene: THREE.Scene) {}

    /** A jump from `at` (the wheels): `air` the double jump. */
    public jump(at: THREE.Vector3, air: boolean): void {
        const material = new THREE.MeshBasicMaterial({ color: air ? '#5ff3ff' : '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
        const mesh = new THREE.Mesh(this.geometry, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.copy(at).y += 0.06;
        mesh.scale.setScalar(0.2);
        this.scene.add(mesh);
        this.rings.push({ mesh, age: 0 });
        if (air) this.flip = Math.PI * 2;
    }

    /** The flip's turn now (radians about the bike's own x, nose down first), to put on its view. */
    public get pitch(): number { return this.flip > 0 ? -(Math.PI * 2 - this.flip) : 0; }

    /** Landed (or crashed, put back): no flip left part way. */
    public land(): void { this.flip = 0; }

    public update(delta: number): void {
        for (let i = this.rings.length - 1; i >= 0; i--) {
            const ring = this.rings[i];
            ring.age += delta;
            const t = ring.age / JUMP.ringTime;
            if (t >= 1) {
                ring.mesh.removeFromParent();
                (ring.mesh.material as THREE.Material).dispose();
                this.rings.splice(i, 1);
                continue;
            }
            const eased = 1 - (1 - t) ** 3;
            ring.mesh.scale.setScalar(0.2 + eased * JUMP.ring / 2);
            (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
        }
        // (The flip: a full turn in about half a second, fast then easing into the landing.)
        if (this.flip > 0) this.flip = Math.max(0, this.flip - delta * Math.max(4, this.flip * 6));
    }

    public dispose(): void {
        for (const ring of this.rings) { ring.mesh.removeFromParent(); (ring.mesh.material as THREE.Material).dispose(); }
        this.rings.length = 0;
        this.geometry.dispose();
    }
}
