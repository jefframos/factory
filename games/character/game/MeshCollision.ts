import * as THREE from 'three';

interface Face { triangle: THREE.Triangle; bounds: THREE.Box3; normal: THREE.Vector3 }

export function closestSegments(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
    const ab = b.clone().sub(a), cd = d.clone().sub(c), ac = a.clone().sub(c);
    const aa = ab.lengthSq(), cc = cd.lengthSq(), cross = ab.dot(cd), alongA = ab.dot(ac), alongC = cd.dot(ac);
    const denominator = aa * cc - cross * cross;
    let s = denominator > 1e-12 ? THREE.MathUtils.clamp((cross * alongC - alongA * cc) / denominator, 0, 1)
        : aa > 1e-12 ? THREE.MathUtils.clamp(-alongA / aa, 0, 1) : 0;
    let t = cc > 1e-12 ? (cross * s + alongC) / cc : 0;
    if (t < 0) { t = 0; s = aa > 1e-12 ? THREE.MathUtils.clamp(-alongA / aa, 0, 1) : 0; }
    else if (t > 1) { t = 1; s = aa > 1e-12 ? THREE.MathUtils.clamp((cross - alongA) / aa, 0, 1) : 0; }
    return [a.clone().addScaledVector(ab, s), c.clone().addScaledVector(cd, t)];
}

/** Snapshot of static world-space triangles; rebuild after editing a mesh or its transform. */
export class MeshCollision {
    private readonly faces: Face[] = [];
    private readonly ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    public readonly meshes = new Set<THREE.Object3D>();
    public constructor(public readonly maxSlopeDegrees = 48) {
        if (!Number.isFinite(maxSlopeDegrees) || maxSlopeDegrees <= 0 || maxSlopeDegrees >= 90) throw new Error('Mesh slope limit must be between 0 and 90 degrees');
    }
    public get walkableNormal(): number { return Math.cos(THREE.MathUtils.degToRad(this.maxSlopeDegrees)); }
    public add(mesh: THREE.Object3D): void { this.meshes.add(mesh); this.rebuild(); }
    public remove(mesh: THREE.Object3D): void { this.meshes.delete(mesh); this.rebuild(); }
    public rebuild(): void {
        this.faces.length = 0;
        for (const mesh of this.meshes) {
            mesh.updateWorldMatrix(true, true);
            mesh.traverse(object => {
                if (!(object instanceof THREE.Mesh)) return;
                const geometry = object.geometry;
                const positions = geometry.getAttribute('position');
                if (!positions) throw new Error('Collision mesh requires vertex positions');
                const count = geometry.index?.count ?? positions.count;
                for (let i = 0; i < count; i += 3) {
                    const points = [0, 1, 2].map(offset => new THREE.Vector3().fromBufferAttribute(positions, geometry.index?.getX(i + offset) ?? i + offset).applyMatrix4(object.matrixWorld));
                    const triangle = new THREE.Triangle(points[0], points[1], points[2]);
                    if (triangle.getArea() < 1e-10) continue;
                    this.faces.push({ triangle, bounds: new THREE.Box3().setFromPoints(points), normal: triangle.getNormal(new THREE.Vector3()) });
                }
            });
        }
    }
    public ground(x: number, z: number, maxY: number): number {
        this.ray.origin.set(x, maxY + 0.001, z);
        let height = -Infinity;
        const point = new THREE.Vector3();
        for (const face of this.faces) {
            if (face.normal.y < this.walkableNormal || x < face.bounds.min.x || x > face.bounds.max.x || z < face.bounds.min.z || z > face.bounds.max.z) continue;
            if (this.ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, point) && point.y > height) height = point.y;
        }
        return height;
    }
    public rayDistance(ray: THREE.Ray, maxDistance: number): number {
        let nearest = maxDistance;
        const point = new THREE.Vector3();
        for (const face of this.faces) {
            if (!ray.intersectsBox(face.bounds)) continue;
            if (ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, point)) nearest = Math.min(nearest, ray.origin.distanceTo(point));
        }
        return nearest;
    }
    /** Walls/ceilings remain solid; walkable contact is resolved by the controller's foot support. */
    public resolve(position: THREE.Vector3, height: number, radius: number, verticalVelocity: number): number {
        for (let pass = 0; pass < 4; pass++) {
            let moved = false;
            for (const face of this.faces) {
                const start = position.clone().add(new THREE.Vector3(0, radius, 0));
                const end = position.clone().add(new THREE.Vector3(0, Math.max(radius, height - radius), 0));
                const bounds = new THREE.Box3().setFromPoints([start, end]).expandByScalar(radius);
                if (!bounds.intersectsBox(face.bounds)) continue;
                const triangle = face.triangle;
                const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(face.normal, triangle.a);
                // Internal tessellation edges on a walkable surface must not become capsule walls.
                if (face.normal.y >= this.walkableNormal && plane.distanceToPoint(start) >= 0) continue;
                const intersection = plane.intersectLine(new THREE.Line3(start, end), new THREE.Vector3());
                const pairs = [
                    [start, triangle.closestPointToPoint(start, new THREE.Vector3())],
                    [end, triangle.closestPointToPoint(end, new THREE.Vector3())],
                    closestSegments(start, end, triangle.a, triangle.b),
                    closestSegments(start, end, triangle.b, triangle.c),
                    closestSegments(start, end, triangle.c, triangle.a),
                ];
                if (intersection && triangle.containsPoint(intersection)) pairs.push([intersection, intersection]);
                let distance = Infinity;
                let normal = face.normal.clone();
                for (const [body, surface] of pairs) {
                    const gap = body.distanceTo(surface);
                    if (gap < distance) {
                        distance = gap;
                        normal = gap > 1e-8 ? body.clone().sub(surface).divideScalar(gap) : face.normal.clone();
                    }
                }
                if (distance >= radius || normal.y >= this.walkableNormal) continue;
                if (normal.y < -0.5) {
                    position.addScaledVector(normal, radius - distance + 0.0001);
                    verticalVelocity = Math.min(0, verticalVelocity);
                } else {
                    const horizontal = Math.hypot(normal.x, normal.z);
                    if (horizontal < 1e-8) continue;
                    position.x += normal.x / (horizontal * horizontal) * (radius - distance + 0.0001);
                    position.z += normal.z / (horizontal * horizontal) * (radius - distance + 0.0001);
                }
                moved = true;
            }
            if (!moved) break;
        }
        return verticalVelocity;
    }
}
