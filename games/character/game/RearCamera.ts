import * as THREE from 'three';

export class RearCamera {
    public heading = Math.PI;
    public distance = 5.5;
    public height = 2.8;
    private readonly target = new THREE.Vector3();
    private readonly desired = new THREE.Vector3();
    /** Where it sits from the player, eased (not its position: chasing a fast mover with a per-frame ease, its lag
     *  changed with each frame's length and the camera shook). */
    private readonly offset = new THREE.Vector3();
    private placed = false;

    /** Starts afresh (its offset placed at once next update, not eased from an old one). */
    public reset(): void { this.placed = false; }

    public update(camera: THREE.PerspectiveCamera, position: THREE.Vector3, heading: number, delta: number, snap = false): void {
        const difference = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
        this.heading += difference * (snap ? 1 : 1 - Math.exp(-3 * delta));
        this.desired.set(-Math.sin(this.heading) * this.distance, this.height, -Math.cos(this.heading) * this.distance);
        if (snap || !this.placed) this.offset.copy(this.desired);
        else this.offset.lerp(this.desired, 1 - Math.exp(-10 * delta));
        this.placed = true;
        camera.position.copy(position).add(this.offset);
        this.target.copy(position).y += 1.1;
        camera.lookAt(this.target);
    }
}
