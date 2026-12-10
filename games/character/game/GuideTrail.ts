// GuideTrail.ts: the guide's arrows: yellow chevrons (a dark outline under each) flat on the ground from the player
// towards a goal, sliding along it, growing in at the player's end and fading out at the goal's; round a box in the way
// (Detour.ts): towards the corner to go by first. A bobbing arrow floats over the goal. Ported from Eggs' World.
//
//   const guide = new GuideTrail(scene);
//   guide.set(player, goal, obstacles);   // each frame (goal undefined: hidden)
//   guide.update(delta);

import * as THREE from 'three';
import { detour, type Rect } from './Detour';

const UP = new THREE.Vector3(0, 1, 0);

export const GUIDE_TRAIL = {
    /** Chevrons at most, and the gap between them (m); how fast they slide (m/s). */
    max: 24, gap: 1.4, speed: 1.6,
    /** Room left clear by the player and by the goal (m); how far out the way goes round a box (m). */
    fromGap: 1.3, toGap: 1.2, pad: 0.8,
    /** The arrow over the goal: its height (m) and bob. */
    marker: { height: 2.6, bob: 0.25 },
    colors: { fill: '#ffe066', outline: '#17120e', marker: '#ffd23f' },
};

/** The polygon grown outward by `width` (the chevron's outline). */
function outlinePolygon(points: THREE.Vector2[], width: number): THREE.Vector2[] {
    const area = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
    const side = area > 0 ? 1 : -1;
    const normal = (a: THREE.Vector2, b: THREE.Vector2) => new THREE.Vector2(b.y - a.y, a.x - b.x).normalize().multiplyScalar(side);
    return points.map((p, i) => {
        const before = points[(i + points.length - 1) % points.length], after = points[(i + 1) % points.length];
        const n1 = normal(before, p), n2 = normal(p, after);
        const miter = n1.clone().add(n2);
        const scale = width / Math.max(0.3, (1 + n1.dot(n2)) / 2) / 2;
        return p.clone().add(miter.multiplyScalar(scale));
    });
}

export class GuideTrail {
    public readonly view = new THREE.Group();
    /** Off: nothing shows (a debug switch). */
    public enabled = true;
    private readonly fill: THREE.InstancedMesh;
    private readonly outline: THREE.InstancedMesh;
    private readonly marker: THREE.Mesh;
    private readonly from = new THREE.Vector3();
    private readonly to = new THREE.Vector3();
    private readonly goal = new THREE.Vector3();
    private on = false;
    private time = 0;
    private readonly matrix = new THREE.Matrix4();
    private readonly quaternion = new THREE.Quaternion();
    private readonly point = new THREE.Vector3();
    private readonly scale = new THREE.Vector3();

    public constructor(parent: THREE.Object3D) {
        this.view.name = 'GuideTrail';
        const chevron = [new THREE.Vector2(-0.5, -0.2), new THREE.Vector2(0, 0.3), new THREE.Vector2(0.5, -0.2),
            new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0, 0), new THREE.Vector2(-0.5, -0.5)];
        // (Flat on the ground, pointing +z before it's turned.)
        const flat = (points: THREE.Vector2[]) => new THREE.ShapeGeometry(new THREE.Shape(points)).rotateX(-Math.PI / 2).scale(0.9, 1, -0.9);
        const outline = flat(outlinePolygon(chevron, 0.1));
        outline.translate(0, -0.005, 0);
        const { max, colors } = GUIDE_TRAIL;
        this.fill = new THREE.InstancedMesh(flat(chevron), new THREE.MeshBasicMaterial({ color: colors.fill, depthWrite: false, side: THREE.DoubleSide }), max);
        this.outline = new THREE.InstancedMesh(outline, new THREE.MeshBasicMaterial({ color: colors.outline, depthWrite: false, side: THREE.DoubleSide }), max);
        // (The fill shares the outline's matrices.)
        this.fill.instanceMatrix = this.outline.instanceMatrix;
        for (const [mesh, order] of [[this.outline, 1], [this.fill, 2]] as const) {
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.renderOrder = order;
            this.view.add(mesh);
        }
        this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4).rotateX(Math.PI),
            new THREE.MeshStandardMaterial({ color: colors.marker, emissive: '#6b4a00', roughness: 0.9, flatShading: true }));
        this.marker.visible = false;
        this.view.add(this.marker);
        parent.add(this.view);
    }

    /** The way from the player to a goal (undefined: none), round the boxes given. */
    public set(from: THREE.Vector3, to: THREE.Vector3 | undefined, obstacles: readonly Rect[] = []): void {
        this.on = !!to && this.enabled;
        this.marker.visible = this.on;
        if (!to || !this.on) { this.fill.count = this.outline.count = 0; return; }
        this.goal.copy(to);
        this.from.set(from.x, 0, from.z);
        const by = detour(from, to, obstacles, GUIDE_TRAIL.pad);
        this.to.set(by?.x ?? to.x, 0, by?.z ?? to.z);
    }

    public update(delta: number): void {
        this.time += delta;
        if (!this.on) return;
        const { gap, max, speed, fromGap, toGap, marker } = GUIDE_TRAIL;
        this.marker.position.set(this.goal.x, this.goal.y + marker.height + Math.sin(this.time * 4) * marker.bob, this.goal.z);
        this.marker.rotation.y += delta * 2;
        const length = this.from.distanceTo(this.to);
        // (Going round a corner: the chevrons run right up to it; to the goal, they stop short.)
        const end = length - (this.to.x === this.goal.x && this.to.z === this.goal.z ? toGap : 0);
        if (end <= fromGap) { this.fill.count = this.outline.count = 0; return; }
        const yaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
        this.quaternion.setFromAxisAngle(UP, yaw);
        const shift = (this.time * speed) % gap;
        let count = 0;
        for (let d = fromGap + shift; d < end && count < max; d += gap) {
            const size = Math.min(1, (d - fromGap) / 0.8, (end - d) / 0.8);
            this.point.lerpVectors(this.from, this.to, d / length).setY(0.05);
            this.scale.setScalar(Math.max(0.05, size));
            this.matrix.compose(this.point, this.quaternion, this.scale);
            this.outline.setMatrixAt(count++, this.matrix);
        }
        this.fill.count = this.outline.count = count;
        this.outline.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.view.removeFromParent();
        for (const mesh of [this.fill, this.outline, this.marker]) {
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
        }
    }
}
