import * as THREE from 'three';
import type { CustomizationOptions } from './Popup';

/** Non-blocking box sensor; closing inside the area never immediately opens the shop again. */
export class FocusShopArea {
    private inside = false;
    public readonly bounds: THREE.Box3;

    public constructor(
        bounds: THREE.Box3,
        public readonly section: NonNullable<CustomizationOptions['section']>,
        private readonly enter: (section: NonNullable<CustomizationOptions['section']>) => void,
        private readonly exit?: () => void,
    ) {
        if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)) {
            throw new Error('Focus shop needs finite, non-empty bounds');
        }
        this.bounds = bounds.clone();
    }

    public update(feet: THREE.Vector3, radius: number, height: number, enabled = true): void {
        if (!Number.isFinite(radius) || radius < 0 || !Number.isFinite(height) || height <= 0
            || !feet.toArray().every(Number.isFinite)) throw new Error('Invalid focus-shop player collider');
        const x = THREE.MathUtils.clamp(feet.x, this.bounds.min.x, this.bounds.max.x);
        const z = THREE.MathUtils.clamp(feet.z, this.bounds.min.z, this.bounds.max.z);
        const overlaps = feet.y <= this.bounds.max.y && feet.y + height >= this.bounds.min.y
            && (feet.x - x) ** 2 + (feet.z - z) ** 2 <= radius ** 2;
        if (!overlaps) {
            const leaving = this.inside;
            this.inside = false;
            if (leaving) this.exit?.();
        }
        else if (enabled && !this.inside) {
            this.inside = true;
            this.enter(this.section);
        }
    }
}
