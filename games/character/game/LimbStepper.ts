import * as THREE from 'three';

/** One planted hand or foot that moves to a new hold with a lifted arc. */
export class LimbStepper {
    public readonly position = new THREE.Vector3();
    public placed = false;
    private readonly from = new THREE.Vector3();
    private readonly to = new THREE.Vector3();
    private readonly lift = new THREE.Vector3();
    private t = 1;

    public constructor(private readonly duration: number) {}

    public get moving(): boolean { return this.t < 1; }
    public get target(): THREE.Vector3 { return this.to; }

    public reset(): void {
        this.placed = false;
        this.t = 1;
    }

    public place(point: THREE.Vector3): void {
        this.position.copy(point);
        this.from.copy(point);
        this.to.copy(point);
        this.t = 1;
        this.placed = true;
    }

    public start(point: THREE.Vector3, lift: THREE.Vector3): void {
        this.from.copy(this.position);
        this.to.copy(point);
        this.lift.copy(lift);
        this.t = 0;
    }

    public update(delta: number): void {
        if (this.t >= 1) {
            this.position.copy(this.to);
            return;
        }
        this.t = Math.min(1, this.t + delta / this.duration);
        this.position.lerpVectors(this.from, this.to, THREE.MathUtils.smoothstep(this.t, 0, 1))
            .addScaledVector(this.lift, Math.sin(Math.PI * this.t));
    }
}

/**
 * Hand-over-hand (or foot-over-foot) stepping: limbs stay planted until their ideal hold drifts
 * past `threshold`, then only one limb of the pair moves at a time, overshooting by `lead`.
 */
export function stepPair(
    a: LimbStepper, b: LimbStepper, idealA: THREE.Vector3, idealB: THREE.Vector3,
    threshold: number, lead: THREE.Vector3, lift: THREE.Vector3, delta: number,
): void {
    if (!a.placed) a.place(idealA);
    if (!b.placed) b.place(idealB);
    a.update(delta);
    b.update(delta);
    if (a.moving || b.moving) return;
    const distanceA = a.target.distanceTo(idealA);
    const distanceB = b.target.distanceTo(idealB);
    if (Math.max(distanceA, distanceB) <= threshold) return;
    if (distanceA >= distanceB) a.start(idealA.clone().add(lead), lift);
    else b.start(idealB.clone().add(lead), lift);
}
