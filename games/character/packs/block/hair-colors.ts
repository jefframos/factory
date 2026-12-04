import * as THREE from 'three';

/** Both hair pieces share one height range, so the dye stays continuous across their seam. */
export function colorHair(root: THREE.Object3D, topColor: string, tipColor: string): void {
    root.updateWorldMatrix(true, true);
    const inverse = root.matrixWorld.clone().invert();
    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[]>[] = [];
    const bounds = new THREE.Box3();
    root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        if (![object.material].flat().every((material) => material instanceof THREE.MeshStandardMaterial && material.name === 'hair')) {
            throw new Error('Hair dye encountered a non-hair material');
        }
        meshes.push(object);
        object.geometry.computeBoundingBox();
        if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(
            inverse.clone().multiply(object.matrixWorld),
        ));
    });
    if (!meshes.length) return;
    const top = new THREE.Color(topColor);
    const tip = new THREE.Color(tipColor);
    const color = new THREE.Color();
    const point = new THREE.Vector3();
    const height = Math.max(bounds.max.y - bounds.min.y, 0.001);
    for (const mesh of meshes) {
        const transform = inverse.clone().multiply(mesh.matrixWorld);
        const positions = mesh.geometry.getAttribute('position');
        const colors = new Float32Array(positions.count * 3);
        for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(transform);
            const blend = THREE.MathUtils.smoothstep((point.y - bounds.min.y) / height, 0.05, 0.9);
            color.copy(tip).lerp(top, blend).toArray(colors, i * 3);
        }
        mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        for (const material of [mesh.material].flat()) {
            material.color.set('#ffffff');
            material.vertexColors = true;
            material.needsUpdate = true;
        }
    }
}
