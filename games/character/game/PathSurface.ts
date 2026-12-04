import * as THREE from 'three';

export interface PathSurfaceOptions {
    width: number;
    segments?: number;
}

/** A ribbon sampled along an authored 3D curve, like Race's sampled track, without importing Race. */
export function pathSurface(curve: THREE.Curve<THREE.Vector3>, options: PathSurfaceOptions): THREE.BufferGeometry {
    const segments = options.segments ?? 80;
    if (!Number.isFinite(options.width) || options.width <= 0 || !Number.isSafeInteger(segments) || segments < 1) throw new Error('Invalid path surface dimensions');
    const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (let index = 0; index <= segments; index++) {
        const t = index / segments;
        const point = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t);
        const side = new THREE.Vector3(tangent.z, 0, -tangent.x);
        if (!Number.isFinite(point.lengthSq()) || side.lengthSq() < 1e-10) throw new Error('Walkable paths require finite points and a horizontal tangent');
        side.normalize().multiplyScalar(options.width / 2);
        for (const sign of [-1, 1]) {
            vertices.push(point.x + side.x * sign, point.y, point.z + side.z * sign);
            uvs.push((sign + 1) / 2, t * curve.getLength() / options.width);
        }
        if (index < segments) {
            const a = index * 2;
            indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    return geometry;
}
