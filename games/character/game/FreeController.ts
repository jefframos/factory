import * as THREE from 'three';

export const CONTROLLER_SETTINGS = {
    speed: 4.5,
    gravity: 20,
    jumpSpeed: 7,
    radius: 24,
};

export class FreeController {
    public readonly position = new THREE.Vector3();
    public heading = Math.PI;
    public verticalVelocity = 0;
    public grounded = true;
    public movement = 0;
    private jumpQueued = false;

    public jump(): void {
        if (this.grounded) this.jumpQueued = true;
    }

    public reset(): void {
        this.position.set(0, 0, 0);
        this.heading = Math.PI;
        this.verticalVelocity = 0;
        this.grounded = true;
        this.movement = 0;
        this.jumpQueued = false;
    }

    public step(delta: number, input: Readonly<THREE.Vector2>, cameraHeading: number): void {
        const magnitude = Math.min(1, input.length());
        this.movement = magnitude < 0.08 ? 0 : magnitude;
        if (this.movement > 0) {
            const rightX = -Math.cos(cameraHeading);
            const rightZ = Math.sin(cameraHeading);
            const forwardX = Math.sin(cameraHeading);
            const forwardZ = Math.cos(cameraHeading);
            const x = (rightX * input.x - forwardX * input.y) / input.length();
            const z = (rightZ * input.x - forwardZ * input.y) / input.length();
            this.position.x += x * this.movement * CONTROLLER_SETTINGS.speed * delta;
            this.position.z += z * this.movement * CONTROLLER_SETTINGS.speed * delta;
            const target = Math.atan2(x, z);
            const difference = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
            this.heading += difference * (1 - Math.exp(-14 * delta));
        }
        if (this.jumpQueued && this.grounded) {
            this.verticalVelocity = CONTROLLER_SETTINGS.jumpSpeed;
            this.grounded = false;
        }
        this.jumpQueued = false;
        if (!this.grounded) {
            this.position.y += this.verticalVelocity * delta - 0.5 * CONTROLLER_SETTINGS.gravity * delta * delta;
            this.verticalVelocity -= CONTROLLER_SETTINGS.gravity * delta;
            if (this.position.y <= 0) {
                this.position.y = 0;
                this.verticalVelocity = 0;
                this.grounded = true;
            }
        }
        this.position.x = THREE.MathUtils.clamp(this.position.x, -CONTROLLER_SETTINGS.radius, CONTROLLER_SETTINGS.radius);
        this.position.z = THREE.MathUtils.clamp(this.position.z, -CONTROLLER_SETTINGS.radius, CONTROLLER_SETTINGS.radius);
    }
}
