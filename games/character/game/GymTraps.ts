// GymTraps.ts: a level's traps (LevelTypes' `traps`, placed in the level editor), built with core/three/traps:
//  - axe: a swinging axe on a gantry, swinging across the way: time the run past;
//  - stomper: a slab slamming down under a beam: through when it's up;
//  - arrows: an arrow trap on a post shooting across the way, its line green when it's safe;
//  - spinner: striped bars sweeping round a hub; a bar throws you (no ragdoll: `fling`), the hub's top is safe;
//  - trampoline: bounces whoever lands on it (the game's step launches them).
// Their posts and beams come from level/TrapShapes (as the editor draws them; solid ones are physics statics). A touch:
// the boulder course's ragdoll, then back a few steps before that trap (BoulderCourse.addTraps).

import * as THREE from 'three';
import { ArrowTrap } from 'core/three/traps/ArrowTrap';
import { Pendulum, loadAxe } from 'core/three/traps/Pendulum';
import { Spinner } from 'core/three/traps/Spinner';
import { Stomper } from 'core/three/traps/Stomper';
import { Trampoline } from 'core/three/traps/Trampoline';
import type { CourseTrap } from './BoulderCourse';
import type { PhysicsWorld } from './Physics';
import type { LevelTrap } from '../level/LevelTypes';
import { TRAP_SIZE, trapBack, trapBoxes, trapFrame } from '../level/TrapShapes';

const POST = '#6b7282';

export interface GymTrapsBuilt {
    /** For the boulder course (addTraps): its knockouts and throws. */
    traps: CourseTrap[];
    /** For the game's step: launch whoever stands on one. */
    trampolines: Trampoline[];
}

/** Builds the traps: their posts and beams into `group` (the solid ones' colliders into `physics`). */
export function buildGymTraps(defs: readonly LevelTrap[], group: THREE.Group, physics: PhysicsWorld, report: (error: unknown) => void): GymTrapsBuilt {
    const material = new THREE.MeshStandardMaterial({ color: POST, roughness: 0.6, metalness: 0.3 });
    const traps: CourseTrap[] = [];
    const trampolines: Trampoline[] = [];
    for (const def of defs) {
        for (const { center, size, solid } of trapBoxes(def)) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
            mesh.position.set(...center);
            mesh.castShadow = mesh.receiveShadow = true;
            group.add(mesh);
            if (solid) physics.addStatic(new THREE.Vector3(center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2),
                new THREE.Vector3(center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2), false);
        }
        const { across } = trapFrame(def);
        const side = new THREE.Vector3(across[0], 0, across[1]);
        const backAt = trapBack(def);
        const back = backAt ? { back: new THREE.Vector3(backAt.x, 0, backAt.z), heading: backAt.heading } : undefined;
        if (def.kind === 'axe') {
            const { pivot, head, amplitude } = TRAP_SIZE.axe;
            const pendulum = new Pendulum({ length: pivot - head, amplitude, period: 2.8, hang: 0.2 })
                .place(new THREE.Vector3(def.x, pivot, def.z), side);
            void loadAxe().then(model => pendulum.setBlade(model)).catch(report);
            traps.push({ trap: pendulum, ...back! });
        } else if (def.kind === 'stomper') {
            const { slab, rise, top } = TRAP_SIZE.stomper;
            const slammer = new Stomper({ width: slab, depth: slab, rise, period: 3.2, ceiling: top }).place(new THREE.Vector3(def.x, 0, def.z));
            traps.push({ trap: slammer, ...back! });
        } else if (def.kind === 'arrows') {
            const { reach, height } = TRAP_SIZE.arrows;
            const from = new THREE.Vector3(def.x, height, def.z).addScaledVector(side, -reach);
            const shooter = new ArrowTrap({ range: reach * 2, period: 4.2 }).place(from, side);
            traps.push({ trap: shooter, ...back!, knock: [5, 3] });
        } else if (def.kind === 'spinner') {
            const spinner = new Spinner({ arms: 2, armLength: TRAP_SIZE.spinner.arm, speed: 1.3 }).place(new THREE.Vector3(def.x, 0, def.z));
            physics.addStatic(spinner.hubBox.min, spinner.hubBox.max, false);
            traps.push({ trap: spinner, back: new THREE.Vector3(def.x, 0, def.z - 7), knock: [9, 6], fling: true });
        } else if (def.kind === 'trampoline') {
            const { radius, height } = TRAP_SIZE.trampoline;
            const trampoline = new Trampoline({ radius, height, ...(def.bounce ? { bounce: def.bounce } : {}) }).place(new THREE.Vector3(def.x, def.base ?? 0, def.z));
            physics.addStatic(trampoline.box.min, trampoline.box.max, false);
            group.add(trampoline.view);
            trampolines.push(trampoline);
        }
    }
    return { traps, trampolines };
}
