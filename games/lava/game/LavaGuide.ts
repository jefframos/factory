// LavaGuide.ts
//
// The first rooms' guide: one gold arrowhead with a dark rim (Dig's look) on the ground by the player, pointing straight
// at the trophy. Drawn over everything (a block in front never hides it). No text.

import * as THREE from 'three';

/** How far out from the feet the arrow sits, how high, its size, its pulse's speed; how near the trophy it goes. */
export const GUIDE = { distance: 1.4, lift: 0.12, size: 2.4, wave: 4, near: 2.5, color: 0xffd23f, rim: 0x241d18 };

/** A flat arrowhead with rounded corners lying on the floor, its tip along +Z; `grow`: padded out evenly (its rim). */
function arrowhead(halfWidth: number, radius: number, grow = 0): THREE.ShapeGeometry {
    const corners = [new THREE.Vector2(0, 0.24), new THREE.Vector2(halfWidth, -0.16), new THREE.Vector2(-halfWidth, -0.16)];
    const shape = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
        const corner = corners[i], prev = corners[(i + 2) % 3], next = corners[(i + 1) % 3];
        const toPrev = prev.clone().sub(corner).normalize();
        const toNext = next.clone().sub(corner).normalize();
        const half = Math.acos(THREE.MathUtils.clamp(toPrev.dot(toNext), -1, 1)) / 2;
        const centre = corner.clone().addScaledVector(toPrev.clone().add(toNext).normalize(), radius / Math.sin(half));
        const along = radius / Math.tan(half);
        const from = corner.clone().addScaledVector(toPrev, along).sub(centre);
        const to = corner.clone().addScaledVector(toNext, along).sub(centre);
        const start = Math.atan2(from.y, from.x);
        let sweep = Math.atan2(to.y, to.x) - start;
        while (sweep > Math.PI) sweep -= Math.PI * 2;
        while (sweep <= -Math.PI) sweep += Math.PI * 2;
        const r = radius + grow;
        const point = new THREE.Vector2(centre.x + Math.cos(start) * r, centre.y + Math.sin(start) * r);
        if (i === 0) shape.moveTo(point.x, point.y);
        else shape.lineTo(point.x, point.y);
        shape.absarc(centre.x, centre.y, r, start, start + sweep, sweep < 0);
    }
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape, 6);
    geometry.rotateX(-Math.PI / 2);
    geometry.rotateY(Math.PI);
    return geometry;
}

export class LavaGuide {
    public readonly view = new THREE.Group();
    private readonly arrow: THREE.Mesh;
    private readonly geometries: THREE.BufferGeometry[];
    private time = 0;

    public constructor() {
        this.view.name = 'LavaGuide';
        const geometry = arrowhead(0.2, 0.03), rim = arrowhead(0.2, 0.03, 0.06);
        this.geometries = [geometry, rim];
        this.arrow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: GUIDE.color, transparent: true, depthWrite: false, depthTest: false }));
        this.arrow.renderOrder = 8;
        const outline = new THREE.Mesh(rim, new THREE.MeshBasicMaterial({ color: GUIDE.rim, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
        outline.renderOrder = 7;
        this.arrow.add(outline);
        this.arrow.visible = false;
        this.view.add(this.arrow);
    }

    /** Each frame: the arrow by `feet`, pointing at `target` (the trophy); none, or nearly there: hidden. */
    public update(delta: number, feet: THREE.Vector3, target: THREE.Vector3 | undefined): void {
        this.time += delta;
        const dx = (target?.x ?? 0) - feet.x, dz = (target?.z ?? 0) - feet.z;
        const distance = Math.hypot(dx, dz);
        if (!target || distance < GUIDE.near) { this.hide(); return; }
        const pulse = 0.5 + 0.5 * Math.sin(this.time * GUIDE.wave);
        const out = GUIDE.distance + pulse * 0.15;
        this.arrow.visible = true;
        this.arrow.position.set(feet.x + dx / distance * out, feet.y + GUIDE.lift, feet.z + dz / distance * out);
        this.arrow.rotation.y = Math.atan2(dx, dz);
        this.arrow.scale.setScalar(GUIDE.size);
    }

    public hide(): void { this.arrow.visible = false; }

    public dispose(): void {
        for (const geometry of this.geometries) geometry.dispose();
        this.view.traverse(child => { if (child instanceof THREE.Mesh) (child.material as THREE.Material).dispose(); });
        this.view.removeFromParent();
    }
}
