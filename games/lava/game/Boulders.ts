// Boulders.ts
//
// The playroom's ramp: boulders drop out of dark holes in the ceiling over its top, land on it, roll down it (each in one of its lanes, one at a time so there's
// always a way past), drop off its foot into the lava and sink. One touching the player knocks them back to the
// ramp's foot (`hits`). Laid out in the wing's frame (the ramp runs along its +z). LAVA_FX.boulders off: none.

import * as THREE from 'three';
import { BOULDERS, LAVA_FX } from './LavaConfig';
import { CEILING, CEILING_HEIGHT, angleOf, directionToWorld, toLocal, type Frame, type Hazard, type HazardHit } from './Wing';

/** The ramp (the wing's frame): its middle and width across (x), its foot and top along (z), its heights there. */
export interface Ramp { x: number; width: number; fromZ: number; toZ: number; fromTop: number; toTop: number }

/** `drop`: still falling from the ceiling (its speed down); `fall`: off the ramp's foot, into the lava. */
interface Boulder { view: THREE.Mesh; lane: number; z: number; y: number; fall: number; drop: number }

export class Boulders implements Hazard {
    public readonly view = new THREE.Group();
    private readonly geometry: THREE.BufferGeometry;
    private readonly material = new THREE.MeshStandardMaterial({ color: '#8a7a6c', roughness: 0.95, flatShading: true });
    private readonly rolling: Boulder[] = [];
    private readonly hole = new THREE.CircleGeometry(BOULDERS.radius * 1.5, 24).rotateX(Math.PI / 2);
    private readonly dark = new THREE.MeshBasicMaterial({ color: '#000000', fog: false });
    private readonly spare: Boulder[] = [];
    private wait = 0.6;
    private lastLane = -1;
    private readonly closest = new THREE.Vector3();
    private readonly local = new THREE.Vector2();
    /** A hit: back to the foot, shoved down the ramp (the way they roll) and up. */
    private readonly hit: HazardHit;

    /** `foot`: where a hit puts you back (world). */
    public constructor(private readonly ramp: Ramp, private readonly frame: Frame, foot: THREE.Vector3) {
        this.hit = { back: foot, push: directionToWorld(frame, 0, BOULDERS.knock[1], -BOULDERS.knock[0]) };
        this.view.name = 'Boulders';
        this.view.position.set(frame.x, frame.y ?? 0, frame.z);
        this.view.rotation.y = angleOf(frame);
        // (A lumpy rock: an icosphere, its points pushed in and out a little.)
        const geometry = new THREE.IcosahedronGeometry(BOULDERS.radius, 1);
        const position = geometry.getAttribute('position') as THREE.BufferAttribute;
        const point = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i);
            const bump = 1 + Math.sin(point.x * 7.1 + point.y * 3.3) * 0.06 + Math.cos(point.z * 5.7 - point.y * 2.1) * 0.05;
            point.multiplyScalar(bump);
            position.setXYZ(i, point.x, point.y, point.z);
        }
        geometry.computeVertexNormals();
        this.geometry = geometry;
        // (A dark hole in the ceiling over each lane's start, where they drop from: named as the ceiling (the map hides it).)
        const { hole, dark } = this;
        for (let lane = 0; lane < BOULDERS.lanes; lane++) {
            const mesh = new THREE.Mesh(hole, dark);
            mesh.name = CEILING;
            mesh.position.set(this.laneX(lane), CEILING_HEIGHT - 0.01, this.ramp.toZ - BOULDERS.radius);
            this.view.add(mesh);
        }
    }

    /** The ramp's surface height at `z`. */
    private top(z: number): number {
        const { fromZ, toZ, fromTop, toTop } = this.ramp;
        return fromTop + THREE.MathUtils.clamp((z - fromZ) / (toZ - fromZ), 0, 1) * (toTop - fromTop);
    }

    private laneX(lane: number): number {
        const { x, width } = this.ramp;
        const step = (width - BOULDERS.radius * 2) / (BOULDERS.lanes - 1);
        return x - width / 2 + BOULDERS.radius + lane * step;
    }

    public update(delta: number): void {
        this.view.visible = LAVA_FX.boulders;
        if (!LAVA_FX.boulders) return;
        this.wait -= delta;
        if (this.wait <= 0) {
            this.wait = BOULDERS.every * (0.8 + Math.random() * 0.4);
            this.spawn();
        }
        const radius = BOULDERS.radius;
        for (let i = this.rolling.length - 1; i >= 0; i--) {
            const boulder = this.rolling[i];
            if (boulder.drop >= 0) {
                // (Falling out of the hole onto the ramp's top.)
                boulder.drop += 20 * delta;
                boulder.y -= boulder.drop * delta;
                boulder.view.rotation.x -= delta * 1.5;
                const land = this.top(boulder.z) + radius;
                if (boulder.y <= land) { boulder.y = land; boulder.drop = -1; }
            } else if (boulder.z > this.ramp.fromZ) {
                // (Down the ramp, turning as it rolls.)
                boulder.z -= BOULDERS.speed * delta;
                boulder.y = this.top(boulder.z) + radius;
                boulder.view.rotation.x -= BOULDERS.speed * delta / radius;
            } else {
                // (Off the foot: nearly straight down (the gap's narrow), into the lava, sinking.)
                boulder.fall += 20 * delta;
                boulder.z -= BOULDERS.speed * 0.15 * delta;
                boulder.y -= boulder.fall * delta;
                boulder.view.rotation.x -= delta * 2;
            }
            boulder.view.position.set(this.laneX(boulder.lane), boulder.y, boulder.z);
            if (boulder.y < -radius * 1.5) {
                boulder.view.visible = false;
                this.rolling.splice(i, 1);
                this.spare.push(boulder);
            }
        }
    }

    private spawn(): void {
        // (Never the same lane twice running: there's always a way up.)
        let lane = Math.floor(Math.random() * BOULDERS.lanes);
        if (lane === this.lastLane) lane = (lane + 1 + Math.floor(Math.random() * (BOULDERS.lanes - 1))) % BOULDERS.lanes;
        this.lastLane = lane;
        let boulder = this.spare.pop();
        if (!boulder) {
            const view = new THREE.Mesh(this.geometry, this.material);
            view.castShadow = true;
            this.view.add(view);
            boulder = { view, lane, z: 0, y: 0, fall: 0, drop: 0 };
        }
        const z = this.ramp.toZ - BOULDERS.radius;
        // (Up in the hole, out of sight, then down.)
        Object.assign(boulder, { lane, z, y: CEILING_HEIGHT + BOULDERS.radius, fall: 0, drop: 0 });
        boulder.view.visible = true;
        boulder.view.rotation.set(Math.random() * 6, Math.random() * 6, 0);
        this.rolling.push(boulder);
    }

    /** A boulder touching the player (feet at `feet`, world; `height` tall, `radius` round): back to the ramp's foot. */
    public hits(feet: THREE.Vector3, height: number, radius: number): HazardHit | undefined {
        if (!LAVA_FX.boulders) return undefined;
        const at = toLocal(this.frame, feet.x, feet.z, this.local);
        for (const boulder of this.rolling) {
            const centre = boulder.view.position;
            const feetY = feet.y - (this.frame.y ?? 0);
            this.closest.set(at.x, THREE.MathUtils.clamp(centre.y, feetY + radius, feetY + height - radius), at.y);
            if (this.closest.distanceTo(centre) < BOULDERS.radius * 0.9 + radius) return this.hit;
        }
        return undefined;
    }

    public dispose(): void {
        this.geometry.dispose();
        this.material.dispose();
        this.hole.dispose();
        this.dark.dispose();
        this.view.removeFromParent();
    }
}
