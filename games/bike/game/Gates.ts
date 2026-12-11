// Gates.ts: the climb's checkpoints and its finish (the level's `checkpoint` and `finish` markers): a glowing circle on
// the deck with a flag on its edge. Ridden anywhere into the circle (no lining up: the bike keeps its speed), a
// checkpoint is reached: it turns green and becomes where a fall puts the bike back. The finish is the last one.
//
// The checkpoints are in order of height (the climb only goes up): reaching one counts only past the one held.

import * as THREE from 'three';
import type { LevelMarker } from '../../character/level/LevelTypes';
import { GATE } from './BikeConfig';

export interface Gate {
    marker: LevelMarker;
    /** Where the bike is put back: its middle, on its ground, facing on through it. */
    position: THREE.Vector3;
    heading: number;
    finish: boolean;
    banner: THREE.MeshStandardMaterial;
    floor: THREE.MeshBasicMaterial;
    ring: THREE.Mesh;
    flag: THREE.Group;
}

const COLORS = { waiting: '#36d1ff', reached: '#3ee07a', finish: '#ff3df2' };
/** How far above and below its deck the bike still counts as in the circle (m: in the air over it counts). */
const ABOVE = 5, BELOW = 1.5;

export class Gates {
    public readonly group = new THREE.Group();
    /** Every gate, the checkpoints in order up, the finish last. */
    public readonly list: Gate[] = [];
    private readonly ringGeometry = new THREE.RingGeometry(GATE.radius - GATE.line, GATE.radius, 64).rotateX(-Math.PI / 2);
    private readonly discGeometry = new THREE.CircleGeometry(GATE.radius - GATE.line, 64).rotateX(-Math.PI / 2);
    private readonly pole = new THREE.CylinderGeometry(GATE.poleWidth, GATE.poleWidth, GATE.pole, 10).translate(0, GATE.pole / 2, 0);
    private readonly cloth = new THREE.PlaneGeometry(1.8, 1.1).translate(0.9, 0, 0);
    private readonly poleMaterial = new THREE.MeshStandardMaterial({ color: '#f4f6fb', roughness: 0.5 });
    private held = -1;
    private time = 0;

    public constructor(markers: readonly LevelMarker[]) {
        this.group.name = 'Gates';
        const checkpoints = markers.filter((m) => m.kind === 'checkpoint').sort((a, b) => a.y - b.y);
        const finish = markers.find((m) => m.kind === 'finish');
        for (const marker of [...checkpoints, ...(finish ? [finish] : [])]) this.list.push(this.build(marker, marker === finish));
    }

    /** The number of checkpoints (the finish not counted). */
    public get checkpoints(): number { return this.list.filter((g) => !g.finish).length; }
    public get finish(): Gate | undefined { return this.list.find((g) => g.finish); }

    private build(marker: LevelMarker, finish: boolean): Gate {
        const heading = (marker.turns ?? 0) * Math.PI / 2;
        const color = finish ? COLORS.finish : COLORS.waiting;
        const view = new THREE.Group();
        view.position.set(marker.x, marker.y, marker.z);
        // (The circle: a bright line, its inside a faint wash; drawn over the deck, never hidden in it.)
        const lineMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
        const ring = new THREE.Mesh(this.ringGeometry, lineMaterial);
        ring.position.y = 0.04;
        ring.renderOrder = 2;
        view.add(ring);
        const floor = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
        const disc = new THREE.Mesh(this.discGeometry, floor);
        disc.position.y = 0.035;
        disc.renderOrder = 1;
        view.add(disc);
        // (The flag: on the circle's outer corner, away from the way in (the heading a quarter back) and the way on.)
        const way = new THREE.Vector2(Math.sin(heading), Math.cos(heading));
        const before = new THREE.Vector2(Math.sin(heading - Math.PI / 2), Math.cos(heading - Math.PI / 2));
        const out = before.sub(way).normalize().multiplyScalar(GATE.radius - GATE.line / 2);
        const banner = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.35, side: THREE.DoubleSide });
        const stand = new THREE.Group();
        stand.position.set(out.x, 0, out.y);
        const pole = new THREE.Mesh(this.pole, this.poleMaterial);
        pole.castShadow = true;
        stand.add(pole);
        const flag = new THREE.Group();
        const cloth = new THREE.Mesh(this.cloth, banner);
        cloth.castShadow = true;
        flag.add(cloth);
        flag.position.y = GATE.pole - 0.6;
        stand.add(flag);
        view.add(stand);
        this.group.add(view);
        return { marker, position: new THREE.Vector3(marker.x, marker.y, marker.z), heading, finish, banner, floor, ring, flag };
    }

    /**
     * The gate whose circle the bike is in after this step (from `from` to `to`; checked along the move, so a fast
     * bike can't skip one), if any.
     */
    public crossed(from: THREE.Vector3, to: THREE.Vector3): number | undefined {
        const reach2 = GATE.reach * GATE.reach;
        for (let i = 0; i < this.list.length; i++) {
            const { position } = this.list[i];
            // (The move's closest point to its middle, across the ground.)
            const dx = to.x - from.x, dz = to.z - from.z;
            const length2 = dx * dx + dz * dz;
            const t = length2 > 1e-9 ? THREE.MathUtils.clamp(((position.x - from.x) * dx + (position.z - from.z) * dz) / length2, 0, 1) : 1;
            const x = from.x + dx * t - position.x, z = from.z + dz * t - position.z, y = from.y + (to.y - from.y) * t;
            if (x * x + z * z <= reach2 && y >= position.y - BELOW && y <= position.y + ABOVE) return i;
        }
        return undefined;
    }

    /** Shows which are reached: every gate up to `held` (its index) green. */
    public show(held: number): void {
        this.held = held;
        this.list.forEach((gate, i) => {
            if (gate.finish) return;
            const color = i <= held ? COLORS.reached : COLORS.waiting;
            gate.banner.color.set(color);
            gate.banner.emissive.set(color);
            gate.floor.color.set(color);
            (gate.ring.material as THREE.MeshBasicMaterial).color.set(color);
        });
    }

    public update(delta: number): void {
        this.time += delta;
        this.list.forEach((gate, i) => {
            gate.flag.rotation.y = Math.sin(this.time * 2.4 + i) * 0.5;
            // (The next one to reach (and the finish) breathes; the rest sit still.)
            const next = i === this.held + 1 || gate.finish;
            gate.ring.scale.setScalar(next ? 1 + Math.sin(this.time * 4) * 0.025 : 1);
            gate.floor.opacity = next ? 0.2 + Math.sin(this.time * 4) * 0.08 : 0.16;
        });
    }

    public dispose(): void {
        this.group.removeFromParent();
        this.ringGeometry.dispose();
        this.discGeometry.dispose();
        this.pole.dispose();
        this.cloth.dispose();
        this.poleMaterial.dispose();
        for (const gate of this.list) {
            gate.banner.dispose();
            gate.floor.dispose();
            (gate.ring.material as THREE.Material).dispose();
        }
    }
}
