// PropFit.ts: a level's props (its `props`: models placed about, a city's buildings): where each one's copy stands and
// what it blocks. Shared by the game that shows them (games/bike/game/Scenery.ts) and the level editor (web/public/
// editor.js imports this file as it is), so the editor shows exactly what the game builds.
//
// A prop: its model turned `rotationY` (radians), sized (`height` m tall if given, else `scale` times as modelled),
// its bottom on `y`, at (x, z) (its pivot, as modelled). Its collider: its bounds (default), `null` none, or a box
// `halfX` x `halfZ` round (x, z) as tall as it is.

import * as THREE from 'three';
import type { LevelProp } from './LevelTypes';

/** A copy of `source` placed as `prop` says (shares its geometry and materials). */
export function placeProp(source: THREE.Object3D, prop: LevelProp): THREE.Object3D {
    const view = source.clone(true);
    view.position.set(0, 0, 0);
    view.rotation.set(0, prop.rotationY ?? 0, 0);
    view.updateMatrixWorld(true);
    let scale = prop.scale ?? 1;
    if (prop.height && prop.height > 0) {
        const tall = new THREE.Box3().setFromObject(view).getSize(new THREE.Vector3()).y;
        if (tall > 1e-4) scale = prop.height / tall;
    }
    view.scale.multiplyScalar(scale);
    view.updateMatrixWorld(true);
    const bottom = new THREE.Box3().setFromObject(view).min.y;
    view.position.set(prop.x, (prop.y ?? 0) - bottom, prop.z);
    view.updateMatrixWorld(true);
    return view;
}

/** What a placed prop blocks (world box), if anything. `view`: placeProp's (its world matrices fresh). */
export function propCollider(view: THREE.Object3D, prop: LevelProp): THREE.Box3 | undefined {
    if (prop.collider === null) return undefined;
    const box = new THREE.Box3().setFromObject(view);
    if (box.isEmpty()) return undefined;
    if (prop.collider) {
        box.min.x = prop.x - prop.collider.halfX;
        box.max.x = prop.x + prop.collider.halfX;
        box.min.z = prop.z - prop.collider.halfZ;
        box.max.z = prop.z + prop.collider.halfZ;
    }
    return box;
}
