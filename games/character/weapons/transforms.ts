import * as THREE from 'three';
import type { ItemFit } from './catalog';

export function applyItemFit(target: THREE.Object3D, fit: ItemFit): void {
    target.position.fromArray(fit.position);
    target.rotation.set(
        THREE.MathUtils.degToRad(fit.rotation[0]),
        THREE.MathUtils.degToRad(fit.rotation[1]),
        THREE.MathUtils.degToRad(fit.rotation[2]),
    );
    target.scale.setScalar(fit.scale);
}

export function readItemFit(target: THREE.Object3D): ItemFit {
    return {
        position: [target.position.x, target.position.y, target.position.z],
        rotation: [
            THREE.MathUtils.radToDeg(target.rotation.x),
            THREE.MathUtils.radToDeg(target.rotation.y),
            THREE.MathUtils.radToDeg(target.rotation.z),
        ],
        scale: target.scale.x,
    };
}
