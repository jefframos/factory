// GymTraps.ts
//
// The gym's trap lane (core/three/traps: every timed trap, to try out): down the east side from the moving platform
// towards the back wall, walked along +z:
//  - a swinging axe on a gantry, swinging across the lane: time the run past;
//  - a stomper on the lane: through when it's up;
//  - an arrow trap on a post, shooting across the lane, its line green when it's safe.
// A touch: the boulder course's ragdoll, then back a few steps before that trap (BoulderCourse.addTraps). The posts are
// solid (physics statics). The signs are the level's (levels/gym.json).
// And on the west side, the party-game pieces:
//  - a spinner: striped bars sweeping round a hub; a bar throws you (no ragdoll: `fling`), the hub's top is safe;
//  - two trampolines in a row, and a block too high to jump onto: bounce up to it.

import * as THREE from 'three';
import { ArrowTrap } from 'core/three/traps/ArrowTrap';
import { Pendulum, loadAxe } from 'core/three/traps/Pendulum';
import { Spinner } from 'core/three/traps/Spinner';
import { Stomper } from 'core/three/traps/Stomper';
import { Trampoline } from 'core/three/traps/Trampoline';
import type { CourseTrap } from './BoulderCourse';
import type { PhysicsWorld } from './Physics';

/** The lane: its middle's x, where each trap is along it (z); the axe's pivot height, its head's middle over the floor at
 * the bottom of its swing, its widest swing (rad: the 3 m blade stays inside the posts, `posts` out each side); the
 * arrows' reach out each side (`swing` x 1.6) and height. */
export const GYM_TRAPS = { x: 15, axe: 10, stomper: 14.5, arrows: 19, pivot: 6, head: 1.25, amplitude: 0.9, swing: 3.6, arrowHeight: 1.1,
    posts: 5.4 };

/** The west side's: the spinner's middle; the trampolines' line (x, each z) and the high block after them (z, its top). */
export const GYM_PLAY = { spinner: [-15, 15] as const, trampolines: { x: -6.5, at: [10, 14.5] }, high: { z: 19.5, top: 3 } };

const POST = '#6b7282';

export interface GymTrapsBuilt {
    /** For the boulder course (addTraps): its knockouts and throws. */
    traps: CourseTrap[];
    /** For the game's step: launch whoever stands on one. */
    trampolines: Trampoline[];
}

/** Builds the lane: its posts and beams into `group` (their colliders into `physics`); the traps to hand the course. */
export function buildGymTraps(group: THREE.Group, physics: PhysicsWorld, report: (error: unknown) => void): GymTrapsBuilt {
    const { x, axe, stomper, arrows, pivot, head, amplitude, swing, arrowHeight, posts } = GYM_TRAPS;
    const material = new THREE.MeshStandardMaterial({ color: POST, roughness: 0.6, metalness: 0.3 });
    const box = (cx: number, cy: number, cz: number, w: number, h: number, d: number, solid = true) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        mesh.position.set(cx, cy, cz);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        if (solid) physics.addStatic(new THREE.Vector3(cx - w / 2, cy - h / 2, cz - d / 2), new THREE.Vector3(cx + w / 2, cy + h / 2, cz + d / 2), false);
    };

    // (The axe's gantry: two posts either side of the lane, a beam across over the pivot.)
    const beamY = pivot + 0.35;
    for (const side of [-1, 1]) box(x + side * posts, beamY / 2, axe, 0.4, beamY, 0.4);
    box(x, beamY + 0.15, axe, posts * 2 + 0.4, 0.3, 0.4, false);
    const pendulum = new Pendulum({ length: pivot - head, amplitude, period: 2.8, hang: 0.2 })
        .place(new THREE.Vector3(x, pivot, axe), new THREE.Vector3(1, 0, 0));
    void loadAxe().then(model => pendulum.setBlade(model)).catch(report);

    // (The stomper, its rod up to a beam on two posts too.)
    const top = 5.4;
    for (const side of [-1, 1]) box(x + side * posts, top / 2, stomper, 0.4, top, 0.4);
    box(x, top + 0.15, stomper, posts * 2 + 0.4, 0.3, 0.4, false);
    const slammer = new Stomper({ width: 2.2, depth: 2.2, rise: 2.6, period: 3.2, ceiling: top }).place(new THREE.Vector3(x, 0, stomper));

    // (The arrows: from a post on the lane's left across to a backstop on its right.)
    const from = x - swing * 1.6, to = x + swing * 1.6;
    box(from - 0.35, 1.1, arrows, 0.6, 2.2, 0.8);
    box(to + 0.35, 1.1, arrows, 0.6, 2.2, 0.8);
    const shooter = new ArrowTrap({ range: to - from, period: 4.2 }).place(new THREE.Vector3(from, arrowHeight, arrows), new THREE.Vector3(1, 0, 0));

    // (The spinner: its hub solid (stand on it); a bar throws you.)
    const [sx, sz] = GYM_PLAY.spinner;
    const spinner = new Spinner({ arms: 2, armLength: 5, speed: 1.3 }).place(new THREE.Vector3(sx, 0, sz));
    physics.addStatic(spinner.hubBox.min, spinner.hubBox.max, false);

    // (The trampolines, and the high block they get you onto: too tall to jump, a bounce clears it.)
    const { trampolines: line, high } = GYM_PLAY;
    const trampolines = line.at.map(z => {
        const trampoline = new Trampoline().place(new THREE.Vector3(line.x, 0, z));
        physics.addStatic(trampoline.box.min, trampoline.box.max, false);
        group.add(trampoline.view);
        return trampoline;
    });
    const block = new THREE.Mesh(new THREE.BoxGeometry(2.4, high.top, 2.4), new THREE.MeshStandardMaterial({ color: '#61b9cf', roughness: 0.7 }));
    block.position.set(line.x, high.top / 2, high.z);
    block.castShadow = block.receiveShadow = true;
    group.add(block);
    physics.addStatic(new THREE.Vector3(line.x - 1.2, 0, high.z - 1.2), new THREE.Vector3(line.x + 1.2, high.top, high.z + 1.2));

    // (A hit: back on the lane a few steps before that trap, facing along it. The spinner's: thrown, play on.)
    return {
        traps: [
            { trap: pendulum, back: new THREE.Vector3(x, 0, axe - 3), heading: 0 },
            { trap: slammer, back: new THREE.Vector3(x, 0, stomper - 2.6), heading: 0 },
            { trap: shooter, back: new THREE.Vector3(x, 0, arrows - 2.4), heading: 0, knock: [5, 3] },
            { trap: spinner, back: new THREE.Vector3(sx, 0, sz - 7), knock: [9, 6], fling: true },
        ],
        trampolines,
    };
}
