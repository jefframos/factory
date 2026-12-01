import * as THREE from 'three';

export class RearCamera {
    public heading = Math.PI;
    public distance = 5.5;
    public height = 2.8;
    private readonly target = new THREE.Vector3();
    private readonly desired = new THREE.Vector3();

    public update(camera: THREE.PerspectiveCamera, position: THREE.Vector3, heading: number, delta: number, snap = false): void {
        const difference = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
        this.heading += difference * (snap ? 1 : 1 - Math.exp(-3 * delta));
        this.desired.set(
            position.x - Math.sin(this.heading) * this.distance,
            position.y + this.height,
            position.z - Math.cos(this.heading) * this.distance,
        );
        if (snap) camera.position.copy(this.desired);
        else camera.position.lerp(this.desired, 1 - Math.exp(-10 * delta));
        this.target.copy(position).y += 1.1;
        camera.lookAt(this.target);
    }
}
