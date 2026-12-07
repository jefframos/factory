// WayArrows.ts
//
// Lava's way signs (core/three/Chevrons: rows of >>> as 3D pieces, their colours flowing the way they point):
//  - in the hub, by the start: <<< to the shop hall on the left, >>> to the portal hall on the right (there's more round
//    you than the way ahead);
//  - in every run, on both side walls every few metres, a little over the way's height there: >>> along the room, to its
//    way out.

import * as THREE from 'three';
import { ChevronRow, loadChevron } from 'core/three/Chevrons';
import { FRAMES, HUB_SPAWN, WINGS } from './House';
import { HALF, toLocal, toWorld, type RouteStep } from './Wing';

/** The runs' rows: every `every` metres along (none in the first and last `margin`), `above` the way's tops there. The
 * hub's: `hub` out to each side of the start, `hubHeight` up. */
export const WAY_ARROWS = { every: 8, margin: 4, above: 2.4, hub: 6.5, hubHeight: 2.6 };

export class WayArrows {
    public readonly view = new THREE.Group();
    private readonly rows: ChevronRow[] = [];
    private readonly wings = new Set<number>();
    private model?: THREE.Object3D;
    private readonly waiting: (() => void)[] = [];

    public constructor(report: (error: unknown) => void) {
        this.view.name = 'WayArrows';
        void loadChevron().then(model => {
            this.model = model;
            for (const add of this.waiting.splice(0)) add();
        }).catch(report);
        this.later(() => this.addHub());
    }

    /** Run `index`'s rows (once), its way (`route`) built. */
    public addWing(index: number, route: readonly RouteStep[]): void {
        if (this.wings.has(index) || WINGS[index]?.safe) return;
        this.wings.add(index);
        this.later(() => this.buildWing(index, route));
    }

    public update(delta: number): void { for (const row of this.rows) row.update(delta); }

    public dispose(): void {
        for (const row of this.rows) row.dispose();
        this.view.removeFromParent();
    }

    private later(add: () => void): void {
        if (this.model) add();
        else this.waiting.push(add);
    }

    private row(at: THREE.Vector3, direction: THREE.Vector3, facing: THREE.Vector3): void {
        const row = new ChevronRow(this.model!).place(at, direction, facing);
        this.rows.push(row);
        this.view.add(row.view);
    }

    private addHub(): void {
        const toCamera = new THREE.Vector3(0, 0, -1);
        const { hub, hubHeight } = WAY_ARROWS;
        this.row(new THREE.Vector3(HUB_SPAWN.x - hub, HUB_SPAWN.y + hubHeight, HUB_SPAWN.z + 3), new THREE.Vector3(-1, 0, 0), toCamera);
        this.row(new THREE.Vector3(HUB_SPAWN.x + hub, HUB_SPAWN.y + hubHeight, HUB_SPAWN.z + 3), new THREE.Vector3(1, 0, 0), toCamera);
    }

    private buildWing(index: number, route: readonly RouteStep[]): void {
        const frame = FRAMES[index], length = WINGS[index].length;
        const origin = toWorld(frame, 0, 0);
        const along = toWorld(frame, 0, 1).sub(origin);
        const across = toWorld(frame, 1, 0).sub(origin);
        const forward = new THREE.Vector3(along.x, 0, along.y);
        const steps = route.filter(step => step.wing === index + 1);
        const local = new THREE.Vector2();
        for (let z = WAY_ARROWS.margin; z <= length - WAY_ARROWS.margin; z += WAY_ARROWS.every) {
            // (Over the highest top of the way near here (its rows sit clear of it).)
            let top = (frame.y ?? 0) + 0.5;
            for (const step of steps) {
                toLocal(frame, (step.min.x + step.max.x) / 2, (step.min.y + step.max.y) / 2, local);
                if (Math.abs(local.y - z) < 4) top = Math.max(top, step.top);
            }
            for (const side of [-1, 1]) {
                // (On the wall's face (a hair off it), facing into the room.)
                const at = toWorld(frame, side * (HALF - 0.1), z);
                this.row(new THREE.Vector3(at.x, top + WAY_ARROWS.above, at.y), forward,
                    new THREE.Vector3(-across.x * side, 0, -across.y * side));
            }
        }
    }
}
