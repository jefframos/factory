// CameraOcclusion.ts: what stands between the camera and the player fades out (an ordered dither, so it stays opaque:
// no blend sorting), instead of hiding them. Pizza's camera cutout (games/pizza/game/services/BendService.ts,
// applyOcclusionFadeToObject: its 'bounds' test), as a service of its own for any THREE game.
//
//   const occlusion = new CameraOcclusion();
//   occlusion.add([wallMesh]);                     // its box measured once (static or moved by its matrix)
//   occlusion.add([block, ...lips], colliderBox);  // or a live world box (moving platforms: the collider's own)
//   // each frame, before rendering:
//   occlusion.update(camera.position, playerTorso);
//
// Each object added gets its own copies of its materials (a level shares one per color: each object fades on its own).

import * as THREE from 'three';

export interface CameraOcclusionConfig {
    /** Distance (m) from the camera->player line within which an object is at its faintest. */
    radius: number;
    /** Further (m) over which it eases back to solid. */
    fadeWidth: number;
    /** Its opacity (dither coverage) when right on the line. */
    minOpacity: number;
    /** Objects less tall than this (m, their box) never fade: the camera looks over them. */
    minOccluderHeight: number;
    /** How far along the camera->player line (0..1) counts: short of 1, so a wall right behind the player never fades. */
    sampleEnd: number;
    /** Points tested along that line. */
    samples: number;
    /** Easing of each object's fade (/s; 0: at once). */
    rate: number;
}

/** Pizza's STRUCTURE_OCCLUSION_FADE (buildings, walls, gates), with a little easing. */
export const STRUCTURE_OCCLUSION: Readonly<CameraOcclusionConfig> = {
    radius: 0.2, fadeWidth: 0.8, minOpacity: 0.25, minOccluderHeight: 1.8, sampleEnd: 0.92, samples: 12, rate: 14,
};

interface Occluder {
    meshes: THREE.Mesh[];
    /** Each mesh's own materials before (restored by remove()). */
    originals: (THREE.Material | THREE.Material[])[];
    clones: THREE.Material[];
    /** Live world box (given), or measured once in the first object's frame (`local`). */
    box?: THREE.Box3;
    local?: THREE.Box3;
    alpha: { value: number };
}

export class CameraOcclusion {
    public readonly config: CameraOcclusionConfig;
    /** Off: everything solid (and update() does nothing more). */
    public enabled = true;
    private readonly occluders = new Map<THREE.Object3D, Occluder>();
    private readonly world = new THREE.Box3();
    private readonly size = new THREE.Vector3();
    private readonly sample = new THREE.Vector3();

    public constructor(config: Partial<CameraOcclusionConfig> = {}) {
        this.config = { ...STRUCTURE_OCCLUSION, ...config };
    }

    /**
     * Makes `objects` (and every mesh under them) fade together when in the way. `box`: their world box, read live each
     * frame (e.g. a collider's, built on its own min/max vectors); left out, it is measured now from `objects` and
     * carried by the first one's matrix after.
     */
    public add(objects: readonly THREE.Object3D[], box?: THREE.Box3): void {
        const key = objects[0];
        if (!key || this.occluders.has(key)) return;
        const occluder: Occluder = { meshes: [], originals: [], clones: [], box, alpha: { value: 1 } };
        if (!box) {
            // (Fresh matrices first: setFromObject doesn't refresh the parents'.)
            const local = new THREE.Box3();
            for (const object of objects) {
                object.updateWorldMatrix(true, true);
                local.union(new THREE.Box3().setFromObject(object));
            }
            if (local.isEmpty()) return;
            occluder.local = local.applyMatrix4(key.matrixWorld.clone().invert());
        }
        for (const object of objects) {
            object.traverse((child) => {
                if (!(child instanceof THREE.Mesh)) return;
                occluder.meshes.push(child);
                occluder.originals.push(child.material);
                const patch = (material: THREE.Material) => {
                    const clone = patchMaterial(material, occluder.alpha);
                    occluder.clones.push(clone);
                    return clone;
                };
                child.material = Array.isArray(child.material) ? child.material.map(patch) : patch(child.material);
            });
        }
        this.occluders.set(key, occluder);
    }

    /** Puts an object's own materials back (`key`: the first object it was added with). */
    public remove(key: THREE.Object3D): void {
        const occluder = this.occluders.get(key);
        if (!occluder) return;
        occluder.meshes.forEach((mesh, index) => { mesh.material = occluder.originals[index]; });
        for (const clone of occluder.clones) clone.dispose();
        this.occluders.delete(key);
    }

    /** Fades what is between `camera` and `target` (the player's torso, not their feet). Each frame, before rendering. */
    public update(camera: THREE.Vector3, target: THREE.Vector3, delta = 0): void {
        const { radius, fadeWidth, minOpacity, minOccluderHeight, sampleEnd, samples, rate } = this.config;
        const ease = rate > 0 && delta > 0 ? 1 - Math.exp(-rate * delta) : 1;
        for (const [key, occluder] of this.occluders) {
            let wanted = 1;
            if (this.enabled) {
                const world = occluder.box ?? this.world.copy(occluder.local!).applyMatrix4(key.matrixWorld);
                if (world.getSize(this.size).y >= minOccluderHeight) {
                    let closest = Infinity;
                    for (let i = 0; i <= samples && closest > 0; i++) {
                        this.sample.lerpVectors(camera, target, (i / samples) * sampleEnd);
                        closest = Math.min(closest, world.distanceToPoint(this.sample));
                    }
                    wanted = THREE.MathUtils.lerp(minOpacity, 1, THREE.MathUtils.smoothstep(closest, radius, radius + Math.max(fadeWidth, 1e-3)));
                }
            }
            occluder.alpha.value += (wanted - occluder.alpha.value) * ease;
        }
    }

    /** Whether an object (added under `key`) is faded at all now. */
    public faded(key: THREE.Object3D): boolean { return (this.occluders.get(key)?.alpha.value ?? 1) < 0.999; }

    public dispose(): void {
        for (const key of [...this.occluders.keys()]) this.remove(key);
    }
}

/** A copy of `source` whose fragments are dithered away below `alpha` (an ordered 4x4 Bayer threshold). */
function patchMaterial(source: THREE.Material, alpha: { value: number }): THREE.Material {
    const material = source.clone();
    // (clone() leaves out the shader hooks: keep the source's, then add ours.)
    const previous = source.onBeforeCompile.bind(material);
    // (The source's key as it is now (its hooks, as carried over), so later hooks on the source don't change this one's.)
    const key = `${source.customProgramCacheKey()}|camera-occlusion`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
        previous(shader, renderer);
        shader.uniforms.uOccAlpha = alpha;
        shader.fragmentShader = `uniform float uOccAlpha;
float _occBayer4x4(vec2 p) {
    int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
    if (i == 0) return 0.0 / 16.0;   if (i == 1) return 8.0 / 16.0;   if (i == 2) return 2.0 / 16.0;   if (i == 3) return 10.0 / 16.0;
    if (i == 4) return 12.0 / 16.0;  if (i == 5) return 4.0 / 16.0;   if (i == 6) return 14.0 / 16.0;  if (i == 7) return 6.0 / 16.0;
    if (i == 8) return 3.0 / 16.0;   if (i == 9) return 11.0 / 16.0;  if (i == 10) return 1.0 / 16.0;  if (i == 11) return 9.0 / 16.0;
    if (i == 12) return 15.0 / 16.0; if (i == 13) return 7.0 / 16.0;  if (i == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
}
` + shader.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
if (uOccAlpha < 0.999 && _occBayer4x4(gl_FragCoord.xy) >= uOccAlpha) discard;`);
    };
    material.needsUpdate = true;
    return material;
}
