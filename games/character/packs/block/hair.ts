import * as THREE from 'three';
import { loader, requiredAsset } from '../runtime';

export async function addHair(parent: THREE.Object3D, style: string, color: string, assets: Record<string, string>): Promise<void> {
    const hair = (await loader.loadAsync(requiredAsset(assets, `/hair/${style}.glb`))).scene;
    parent.add(hair);
    hair.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of [object.material].flat()) {
            if (!(material instanceof THREE.MeshStandardMaterial) || material.name !== 'hair') {
                throw new Error(`Unexpected hair material: ${material.name}`);
            }
            material.color.set(color);
        }
        object.castShadow = true;
        object.receiveShadow = true;
    });
}
