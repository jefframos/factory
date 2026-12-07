// BoulderRamp.ts: a ramp with boulders rolling down it (the playroom's, and the generated runs'). Hidden steps under it
// (each a hair, so it walks like a slope) as one stretch of the way, a slab on them, rails and legs to see, and the
// Boulders hazard over it. Laid out in the wing's frame (the ramp runs along +z, up from its foot).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Boulders, type Ramp } from '../Boulders';
import { TOYS, type WingKit } from '../Wing';

export interface RampLook { slab?: string; rails?: string; legs?: number[] }

/** Builds `ramp`; `foot` (frame) is where a boulder's hit puts you back. `legs`: their z (default: about a quarter and
 * three quarters along). */
export function boulderRamp(w: WingKit, ramp: Ramp, foot: [number, number, number], look: RampLook = {}): Boulders {
    const count = 24;
    const run = (ramp.toZ - ramp.fromZ) / count;
    const rise = (ramp.toTop - ramp.fromTop) / count;
    const steps = [];
    for (let i = 0; i < count; i++) steps.push(w.hidden(ramp.x, ramp.fromZ + run * (i + 0.5), ramp.width, run, ramp.fromTop + rise * (i + 0.5)));
    const topAt = (z: number) => ramp.fromTop + THREE.MathUtils.clamp((z - ramp.fromZ) / (ramp.toZ - ramp.fromZ), 0, 1) * (ramp.toTop - ramp.fromTop);
    w.path(steps, (ramp.fromTop + ramp.toTop) / 2, (x, z) => topAt(w.local(x, z).y));
    const slabLength = Math.hypot(ramp.toZ - ramp.fromZ, ramp.toTop - ramp.fromTop);
    const slope = Math.atan2(ramp.toTop - ramp.fromTop, ramp.toZ - ramp.fromZ);
    const middle = { y: (ramp.fromTop + ramp.toTop) / 2, z: (ramp.fromZ + ramp.toZ) / 2 };
    const slab = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, 0.35, slabLength), w.kit.material(look.slab ?? TOYS.teal));
    slab.position.set(ramp.x, middle.y - 0.175, middle.z);
    slab.rotation.x = -slope;
    slab.castShadow = slab.receiveShadow = true;
    w.visual(slab);
    for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.3, slabLength, 2, 0.08), w.kit.material(look.rails ?? TOYS.yellow));
        rail.position.set(ramp.x + side * (ramp.width / 2 + 0.11), middle.y + 0.05, middle.z);
        rail.rotation.x = -slope;
        w.visual(rail);
    }
    const length = ramp.toZ - ramp.fromZ;
    for (const z of look.legs ?? [ramp.fromZ + length * 0.28, ramp.fromZ + length * 0.76]) {
        const height = topAt(z) - 0.3;
        const leg = new THREE.Mesh(new RoundedBoxGeometry(1.2, height, 1.2, 2, 0.2), w.kit.material(look.rails ?? TOYS.yellow));
        leg.position.set(ramp.x, height / 2, z);
        leg.castShadow = true;
        w.visual(leg);
    }
    return new Boulders(ramp, w.frame, w.world(...foot));
}
