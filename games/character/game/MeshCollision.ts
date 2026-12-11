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

/** The spatial grid's cell (m, on x and z): each query looks only at the faces in the cells it touches. */
const CELL = 4;
/** A query wider than this many cells just walks every face. */
const MAX_QUERY_CELLS = 256;
const cellKey = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);

/** Snapshot of static world-space triangles; rebuild after editing a mesh or its transform. */
export class MeshCollision {
    private readonly faces: Face[] = [];
    /** The faces by grid cell (x, z: CELL m), each listed in every cell its bounds touch (terrains: thousands of faces). */
    private readonly cells = new Map<number, number[]>();
    /** Each face's last query (so one in several cells is seen once a query). */
    private marks = new Uint32Array(0);
    private query = 0;
    private readonly candidates: Face[] = [];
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
        this.cells.clear();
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
        this.faces.forEach((face, index) => {
            const { min, max } = face.bounds;
            for (let ix = Math.floor(min.x / CELL); ix <= Math.floor(max.x / CELL); ix++) {
                for (let iz = Math.floor(min.z / CELL); iz <= Math.floor(max.z / CELL); iz++) {
                    const key = cellKey(ix, iz);
                    const list = this.cells.get(key);
                    if (list) list.push(index);
                    else this.cells.set(key, [index]);
                }
            }
        });
        this.marks = new Uint32Array(this.faces.length);
        this.query = 0;
    }

    /** The faces whose cells touch the x-z rectangle (each once; reused array: use it before the next query). */
    private near(minX: number, minZ: number, maxX: number, maxZ: number): readonly Face[] {
        const [x0, x1, z0, z1] = [Math.floor(minX / CELL), Math.floor(maxX / CELL), Math.floor(minZ / CELL), Math.floor(maxZ / CELL)];
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_QUERY_CELLS) return this.faces;
        const out = this.candidates;
        out.length = 0;
        if (++this.query === 0xffffffff) { this.marks.fill(0); this.query = 1; }
        for (let ix = x0; ix <= x1; ix++) {
            for (let iz = z0; iz <= z1; iz++) {
                const list = this.cells.get(cellKey(ix, iz));
                if (!list) continue;
                for (const index of list) {
                    if (this.marks[index] === this.query) continue;
                    this.marks[index] = this.query;
                    out.push(this.faces[index]);
                }
            }
        }
        return out;
    }
    public ground(x: number, z: number, maxY: number): number {
        this.ray.origin.set(x, maxY + 0.001, z);
        let height = -Infinity;
        const point = new THREE.Vector3();
        for (const face of this.near(x, z, x, z)) {
            if (face.normal.y < this.walkableNormal || x < face.bounds.min.x || x > face.bounds.max.x || z < face.bounds.min.z || z > face.bounds.max.z) continue;
            if (this.ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, point) && point.y > height) height = point.y;
        }
        return height;
    }
    public rayDistance(ray: THREE.Ray, maxDistance: number): number {
        let nearest = maxDistance;
        const point = new THREE.Vector3();
        const end = ray.at(maxDistance, new THREE.Vector3());
        const faces = this.near(Math.min(ray.origin.x, end.x), Math.min(ray.origin.z, end.z), Math.max(ray.origin.x, end.x), Math.max(ray.origin.z, end.z));
        for (const face of faces) {
            if (!ray.intersectsBox(face.bounds)) continue;
            if (ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, point)) nearest = Math.min(nearest, ray.origin.distanceTo(point));
        }
        return nearest;
    }
    /** Walls/ceilings remain solid; walkable contact is resolved by the controller's foot support. */
    public resolve(position: THREE.Vector3, height: number, radius: number, verticalVelocity: number): number {
        for (let pass = 0; pass < 4; pass++) {
            let moved = false;
            // (The faces round the body this pass (a pass moves it a radius at most a face: a margin for that).)
            const reach = radius * 3;
            const faces = [...this.near(position.x - reach, position.z - reach, position.x + reach, position.z + reach)];
            for (const face of faces) {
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
