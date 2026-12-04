import * as THREE from 'three';
import type { WeaponAction } from '../weapons/catalog';

export interface Impact {
    action: WeaponAction;
    point: THREE.Vector3;
    direction: THREE.Vector3;
}

/** Reusable hit target: a world-space volume and a host-provided impact response. */
export class Hittable {
    private readonly bounds = new THREE.Box3();
    public constructor(
        public readonly label: string,
        private readonly volume: () => THREE.Box3,
        private readonly onImpact: (impact: Impact) => void,
    ) {}

    public intersect(ray: THREE.Ray, maxDistance: number): THREE.Vector3 | undefined {
        this.bounds.copy(this.volume());
        const point = ray.intersectBox(this.bounds, new THREE.Vector3());
        return point && point.distanceTo(ray.origin) <= maxDistance ? point : undefined;
    }

    public hit(impact: Impact): void { this.onImpact(impact); }
}
